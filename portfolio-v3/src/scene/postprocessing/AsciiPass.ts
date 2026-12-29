import { CanvasTexture, Color, NearestFilter, Vector2 } from "three";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { ASCII_DENSITY_RAMP } from "../../utility/ascii-density-ramp";

// CHAR glyph size in percent. 100 keeps the original responsive sizes.
// Try 90 for smaller characters or 110 for larger ones.
const GLYPH_SCALE_PERCENT = 85;

const GLYPHS = ASCII_DENSITY_RAMP + "+*/\\^=uT[]";
const FONT = '700 16px "Iosevka Term Web"';

// Inline the atlas indices as GLSL floats when the shader is built.
function glyph(character: string) {
  return GLYPHS.indexOf(character).toFixed(1);
}

// Render at four times the target size, then average the strokes into
// whole device pixels once. The shader samples these exact cells at 1:1.
function drawGlyphs(canvas: HTMLCanvasElement, w: number, h: number) {
  canvas.width = w * GLYPHS.length;
  canvas.height = h;
  const source = document.createElement("canvas");
  const scale = 4;
  source.width = canvas.width * scale;
  source.height = h * scale;
  const ctx = source.getContext("2d");
  const target = canvas.getContext("2d");
  if (!ctx || !target) return;
  ctx.font = `700 ${2 * w * scale}px "Iosevka Term Web", monospace`;
  ctx.textAlign = "center";
  const metrics = ctx.measureText("H");
  const sy = Math.min(1, h / (w * 1.72));
  ctx.scale(1, sy);
  const y = Math.round(
    (source.height / sy + metrics.actualBoundingBoxAscent) / 2,
  );
  for (let i = 0; i < GLYPHS.length; i++) {
    ctx.fillText(GLYPHS[i], (i + 0.5) * w * scale, y, w * scale);
  }
  target.imageSmoothingQuality = "high";
  target.drawImage(source, 0, 0, canvas.width, h);
}

export default class AsciiPass extends ShaderPass {
  private glyphTexture?: CanvasTexture;

  constructor() {
    super({
      name: "PortfolioAsciiShader",
      uniforms: {
        backgroundColor: { value: new Color("#02040a") },
        cellSize: { value: new Vector2() },
        glyphCount: { value: GLYPHS.length },
        rampLength: { value: ASCII_DENSITY_RAMP.length },
        resolution: { value: new Vector2(1, 1) },
        tDiffuse: { value: null },
        tGlyphs: { value: null },
      },
      vertexShader: /* glsl */ `
        void main() {
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 backgroundColor;
        uniform vec2 cellSize;
        uniform float glyphCount;
        uniform float rampLength;
        uniform vec2 resolution;
        uniform sampler2D tDiffuse;
        uniform sampler2D tGlyphs;

        void main() {
          vec2 cell = floor(gl_FragCoord.xy / cellSize);
          vec2 localUv = fract(gl_FragCoord.xy / cellSize);
          vec2 uv = (cell + 0.5) * cellSize / resolution;
          vec2 d = vec2(0.25, 0.32) * cellSize / resolution;
          // All six samples are fixed for the entire cell. Only the glyph
          // atlas uses localUv, so a moving edge can never crop a character.
          vec3 tl = texture2D(tDiffuse, uv + vec2(-d.x, d.y)).rgb;
          vec3 tr = texture2D(tDiffuse, uv + d).rgb;
          vec3 bl = texture2D(tDiffuse, uv - d).rgb;
          vec3 br = texture2D(tDiffuse, uv + vec2(d.x, -d.y)).rgb;
          vec3 ml = texture2D(tDiffuse, uv - vec2(d.x, 0)).rgb;
          vec3 mr = texture2D(tDiffuse, uv + vec2(d.x, 0)).rgb;
          vec3 sourceColor = (tl + tr + ml + mr + bl + br) / 6.0;
          const vec3 luma = vec3(0.2126, 0.7152, 0.0722);
          vec4 corners = vec4(dot(tl, luma), dot(tr, luma), dot(bl, luma), dot(br, luma));
          float luminance = dot(sourceColor, luma);
          vec2 mid = vec2(dot(ml, luma), dot(mr, luma));
          float peak = max(max(max(corners.x, corners.y), max(corners.z, corners.w)), max(mid.x, mid.y));

          // Give thin strokes some weight without filling the empty sky.
          float tone = sqrt(clamp((mix(luminance, peak, 0.12) - 0.004) * 1.24, 0.0, 1.0));
          float index = floor(tone * (rampLength - 1.0) + 0.5);
          float chroma = max(max(sourceColor.r, sourceColor.g), sourceColor.b)
                       - min(min(sourceColor.r, sourceColor.g), sourceColor.b);
          bool star = chroma < 0.09 * luminance && tone > 0.09;
          bool gold = sourceColor.g > 0.51 * sourceColor.r && sourceColor.r > 2.4 * sourceColor.b;

          if (star) {
            index = luminance < 0.10 ? ${glyph(".")} : ${glyph("+")};
            if (cellSize.x > 4.0 && luminance >= 0.22) index = ${glyph("*")};
          } else if (gold && peak > 0.45 && luminance < 0.7) {
            // The little gold lights on the two dotted rules.
            index = luminance < 0.3 ? ${glyph("+")} : ${glyph("*")};
          } else if (peak < 0.25) {
            // Follow diagonal contours on the planets.
            float dx = dot(corners, vec4(-1, 1, -1, 1));
            float dy = dot(corners, vec4(1, 1, -1, -1));
            if (min(abs(dx), abs(dy)) > 1.35 * luminance && tone > 0.13) {
              index = dx * dy < 0.0 ? ${glyph("/")} : ${glyph("\\")};
            }
          } else {
            // Match the ink position to a bright stroke. A bracket hugs
            // one side, and u and T carry more ink low and high respectively.
            float side = (corners.x + mid.x + corners.z - corners.y - mid.y - corners.w) / 3.0;
            float top = (corners.x + corners.y) * 0.5;
            float center = (mid.x + mid.y) * 0.5;
            float bottom = (corners.z + corners.w) * 0.5;
            float contrast = max(max(top, bottom), center) - min(min(top, bottom), center);
            if (abs(side) > 0.46 && contrast < 0.32) {
              index = side > 0.0 ? ${glyph("[")} : ${glyph("]")};
            } else if (peak > 0.52 && contrast > 0.35) {
              if (top > max(center, bottom) + 0.3) index = ${glyph("^")};
              else if (bottom > max(top, center) + 0.3) index = ${glyph("u")};
              else if (center > max(top, bottom) + 0.3) index = ${glyph("=")};
              else if (top < min(center, bottom) - 0.28) index = ${glyph("u")};
              else if (bottom < min(center, top) - 0.28) index = ${glyph("T")};
            }
          }

          vec2 atlasUv = vec2((index + localUv.x) / glyphCount, localUv.y);
          float ink = texture2D(tGlyphs, atlasUv).a;
          float front = smoothstep(0.23, 0.57, luminance);
          float edge = smoothstep(0.45, 0.8, peak) * (1.0 - front);
          vec3 color = max(sourceColor * 1.55, vec3(luminance * 0.65));
          vec3 cellColor = color * mix(0.34, 1.10, front) * (1.0 - 0.27 * edge);
          float weight = mix(ink * ink, ink, front);
          gl_FragColor = vec4(mix(backgroundColor, cellColor, weight), 1.0);
        }
      `,
    });
  }

  override setSize(width: number, height: number) {
    this.uniforms.resolution.value.set(width, height);
    const baseWidth = Math.max(
      4,
      Math.min(12, Math.round(Math.min(width / 230, height / 145))),
    );
    const baseHeight =
      Math.min(width, height) < 530 ? 5 : Math.round(baseWidth * 1.45);

    // Scale both axes together, keeping the four-pixel minimum on phones.
    // Round only at the end so a width step doesn't also dictate the height.
    const scale = Math.max(4 / baseWidth, GLYPH_SCALE_PERCENT / 100);
    const w = Math.round(baseWidth * scale);
    const h = Math.round(baseHeight * scale);
    const size = this.uniforms.cellSize.value;
    if (size.x === w && size.y === h) return;
    this.uniforms.cellSize.value.set(w, h);

    this.glyphTexture?.dispose();
    const texture = new CanvasTexture(document.createElement("canvas"));
    texture.generateMipmaps = false;
    texture.minFilter = texture.magFilter = NearestFilter;
    this.glyphTexture = texture;
    this.uniforms.tGlyphs.value = texture;
    drawGlyphs(texture.image, w, h);

    // The fallback is usable immediately, including when the font fails.
    if (!document.fonts.check(FONT, GLYPHS)) {
      void document.fonts
        .load(FONT, GLYPHS)
        .then(() => {
          if (this.glyphTexture !== texture) return;
          drawGlyphs(texture.image, w, h);
          texture.needsUpdate = true;
        })
        .catch(() => {
          // Keep the system monospace atlas when Iosevka is unavailable.
        });
    }
  }

  override dispose() {
    super.dispose();
    this.glyphTexture?.dispose();
    this.glyphTexture = undefined;
  }
}

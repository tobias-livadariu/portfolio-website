import {
  CanvasTexture,
  Color,
  NearestFilter,
  ShaderMaterial,
  type Object3D,
  Vector2,
  HalfFloatType,
  WebGLRenderTarget,
  type WebGLRenderer,
  type Texture,
} from "three";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { ASCII_DENSITY_RAMP } from "../../utility/ascii-density-ramp";

// CHAR glyph size in percent. 100 keeps the original responsive sizes.
// Try 90 for smaller characters or 110 for larger ones.
const GLYPH_SCALE_PERCENT = 85;

const GLYPHS = ASCII_DENSITY_RAMP + "+*";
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

const vertexShader = /* glsl */ `
  void main() {
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// The mask stores front, hover, divider and total coverage in RGBA.
// Local normals distinguish the face from its extrusion at any camera angle.
function menuMaskMaterial(span: Vector2, highlight = false, divider = false) {
  return new ShaderMaterial({
    uniforms: {
      span: { value: span },
      highlight: { value: Number(highlight) },
      divider: { value: divider },
    },
    vertexShader: /* glsl */ `
      uniform bool divider;
      uniform vec2 span;
      varying float front;
      void main() {
        front = step(0.9, normal.z);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        if (divider) {
          // Anchor each dot to a cell so it can't split into two dim rows.
          vec4 center = projectionMatrix * modelViewMatrix[3];
          vec2 uv = 0.5 * center.xy / center.w + 0.5;
          vec2 snapped = (floor(uv / span) + 0.5) * span;
          gl_Position.xy += (snapped - uv) * 2.0 * gl_Position.w;
        }
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float highlight;
      uniform bool divider;
      varying float front;
      void main() {
        gl_FragColor = vec4(front, highlight, divider ? 1.0 : 0.0, 1.0);
      }
    `,
  });
}

// Evaluate the scene once per character, storing ink in RGB and the glyph
// index in alpha. This lets us sample a wider area without paying for that
// analysis at every display pixel.
const analyzeCells = /* glsl */ `
  const vec3 amber = vec3(1.6, 0.71, 0.31);
  const vec3 ember = vec3(0.22, 0.041, 0.015);
  const vec3 ivory = vec3(2.0, 1.6, 0.94);
  const vec3 dividerInk = vec3(0.85, 0.4, 0.17);
  uniform sampler2D tDiffuse;
  uniform sampler2D menuMask;
  uniform bool menuVisible;
  uniform vec2 span;
  uniform vec2 cellSize;

  void main() {
    vec2 center = gl_FragCoord.xy * span;
    vec3 sky = vec3(0.0);
    float peak = 0.0;
    vec4 coverage = vec4(0.0);
    const vec3 luma = vec3(0.2126, 0.7152, 0.0722);
    for (int j = 0; j < 4; ++j) {
      for (int i = 0; i < 4; ++i) {
        vec2 uv = center + (vec2(i, j) - 1.5) * 0.25 * span;
        vec3 color = texture2D(tDiffuse, uv).rgb;
        if (menuVisible) coverage += texture2D(menuMask, uv) / 16.0;
        sky += color / 16.0;
        peak = max(peak, dot(color, luma));
      }
    }

    if (coverage.b > 0.01) {
      float weight = smoothstep(0.29, 1.0, coverage.b);
      gl_FragColor = vec4(dividerInk * weight, weight > 0.72 ? ${glyph("#")} : ${glyph("+")});
      return;
    }

    if (coverage.a > 0.02) {
      float face = smoothstep(0.19, 0.57, coverage.r);
      vec3 lit = mix(amber, ivory, smoothstep(0.0, 0.25, coverage.g));
      vec3 side = ember * smoothstep(0.1, 0.75, coverage.a);
      float letter = face > 0.7 ? ${glyph("&")} : ${glyph("B")};
      if (face < 0.16) letter = coverage.a > 0.46 ? ${glyph("s")} : ${glyph(":")};
      gl_FragColor = vec4(mix(side, lit, face), letter);
      return;
    }

    // Leave a gutter of quiet cells around letters, even when a bright
    // planet moves through a counter or behind a narrow stroke.
    if (menuVisible) {
      float nearby = 0.0;
      for (int j = -1; j <= 1; ++j) {
        for (int i = -1; i <= 1; ++i) {
          vec2 offset = vec2(i,j) * span;
          nearby = max(nearby, texture2D(menuMask, center + offset).a);
          nearby = max(nearby, 0.58 * texture2D(menuMask, center + 1.65 * offset).a);
        }
      }
      sky *= 1.0 - 0.94 * nearby;
      peak *= 1.0 - 0.94 * nearby;
    }

    float light = dot(sky, luma);
    float detail = smoothstep(0.36, 0.82, peak) * 0.18;
    float tone = sqrt(clamp((mix(light, peak, 0.11 + detail) - 0.004) * 1.28, 0.0, 1.0));
    float index = floor(tone * ${(ASCII_DENSITY_RAMP.length - 1).toFixed(1)} + 0.5);
    float chroma = max(max(sky.r, sky.g), sky.b) - min(min(sky.r, sky.g), sky.b);
    if (chroma < 0.09 * light && tone > 0.09) {
      index = light < 0.10 ? ${glyph(".")} : ${glyph("+")};
      if (cellSize.x > 4.0 && light >= 0.22) index = ${glyph("*")};
    }
    gl_FragColor = vec4(max(sky * (0.57 + detail), vec3(light * 0.14)), index);
  }
`;

export default class AsciiPass extends ShaderPass {
  private glyphTexture?: CanvasTexture;
  private readonly cells = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType,
    magFilter: NearestFilter,
    minFilter: NearestFilter,
    depthBuffer: false,
  });
  private readonly analysis: ShaderPass;
  menuVisible = true;

  private readonly span = new Vector2();
  private readonly normal = menuMaskMaterial(this.span);
  private readonly highlight = menuMaskMaterial(this.span, true);
  private readonly divider = menuMaskMaterial(this.span, false, true);

  maskMaterialFor = (object: Object3D) => {
    if (object.userData.asciiSeparator) return this.divider;
    return object.userData.asciiHighlight ? this.highlight : this.normal;
  };

  setMenuMask(mask: Texture) {
    this.analysis.uniforms.menuMask.value = mask;
  }

  constructor() {
    super({
      name: "PortfolioAsciiShader",
      uniforms: {
        backgroundColor: { value: new Color("#02040a") },
        cellSize: { value: new Vector2() },
        grid: { value: new Vector2() },
        tDiffuse: { value: null },
        tGlyphs: { value: null },
      },
      vertexShader,
      fragmentShader: /* glsl */ `
        uniform vec3 backgroundColor;
        uniform vec2 cellSize;
        uniform vec2 grid;
        uniform sampler2D tDiffuse;
        uniform sampler2D tGlyphs;
        void main() {
          vec2 cell = gl_FragCoord.xy / cellSize;
          vec4 tile = texture2D(tDiffuse, (floor(cell) + 0.5) / grid);
          vec2 local = fract(cell);
          float ink = texture2D(tGlyphs, vec2((tile.a + local.x) / ${GLYPHS.length.toFixed(1)}, local.y)).a;
          float weight = mix(ink * ink, smoothstep(0.18, 0.74, ink), smoothstep(0.08, 0.47, tile.g));
          gl_FragColor = vec4(mix(backgroundColor, tile.rgb, weight), 1.0);
          #include <colorspace_fragment>
        }
      `,
    });
    this.analysis = new ShaderPass({
      name: "AsciiCells",
      uniforms: {
        tDiffuse: { value: null },
        menuMask: { value: null },
        menuVisible: { value: true },
        cellSize: { value: new Vector2() },
        span: { value: null },
      },
      vertexShader,
      fragmentShader: analyzeCells,
    });
    this.analysis.uniforms.span.value = this.span;
    this.analysis.uniforms.cellSize = this.uniforms.cellSize;
  }

  override render(
    renderer: WebGLRenderer,
    write: WebGLRenderTarget,
    read: WebGLRenderTarget,
    delta: number,
    maskActive: boolean,
  ) {
    this.analysis.uniforms.menuVisible.value = this.menuVisible;
    this.analysis.render(renderer, this.cells, read, delta, maskActive);
    super.render(renderer, write, this.cells, delta, maskActive);
  }

  private readonly display = new Vector2();
  private pixelRatio = 0;

  // Only the final draw uses the full display resolution. The sky and
  // coverage mask are both sampled in normalized screen coordinates.
  setDisplaySize(width: number, height: number, pixelRatio: number) {
    if (
      width === this.display.x &&
      height === this.display.y &&
      pixelRatio === this.pixelRatio
    )
      return;
    this.pixelRatio = pixelRatio;
    this.display.set(width, height);
    // Keep punctuation legible on high-density phones.
    const minWidth = pixelRatio >= 2 ? 5 : 4;
    const baseWidth = Math.max(
      minWidth,
      Math.min(12, Math.round(Math.min(width / 230, height / 145))),
    );
    const baseHeight =
      Math.min(width, height) < 530 ? 5 : Math.round(baseWidth * 1.45);

    // Scale both axes together, keeping the minimum on phones.
    // Round only at the end so a width step doesn't also dictate the height.
    const scale = Math.max(minWidth / baseWidth, GLYPH_SCALE_PERCENT / 100);
    const w = Math.round(baseWidth * scale);
    const h = Math.round(baseHeight * scale);
    this.span.set(w / width, h / height);
    this.cells.setSize(Math.ceil(width / w), Math.ceil(height / h));
    this.uniforms.grid.value.set(this.cells.width, this.cells.height);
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
    this.normal.dispose();
    this.highlight.dispose();
    this.divider.dispose();
    this.analysis.dispose();
    this.cells.dispose();
    super.dispose();
    this.glyphTexture?.dispose();
    this.glyphTexture = undefined;
  }
}

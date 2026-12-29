import { Color, DataTexture, RedFormat, Vector2 } from "three";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";

// Three columns of ink plus one of spacing. Sampling a normal font at
// this scale turns many letters into the same two horizontal stripes.
// Each row below is a three-bit mask, ordered top to bottom.
const GLYPHS = [
  [0, 0, 0, 0, 0], // space
  [0, 0, 0, 0, 2], // .
  [0, 2, 0, 2, 0], // :
  [0, 1, 2, 4, 0], // /
  [0, 2, 7, 2, 0], // +
  [2, 5, 2, 5, 2], // diamond
  [5, 5, 2, 5, 5], // X
  [5, 7, 2, 7, 5], // *
  [5, 7, 5, 7, 5], // #
  [7, 5, 7, 5, 7], // 8
  [7, 7, 5, 7, 7], // @
] as const;
// Preserve a blank row and column even on small render targets.
const COMPACT = [
  [0, 0, 0, 0],
  [0, 0, 0, 2],
  [0, 2, 0, 2],
  [0, 1, 2, 2],
  [0, 3, 0, 3],
  [2, 3, 2, 0],
  [1, 3, 2, 2],
  [2, 3, 2, 1],
  [3, 1, 2, 3],
  [3, 2, 3, 3],
  [3, 3, 3, 3],
] as const;

function createGlyphTexture(
  rows: readonly (readonly number[])[],
  cellWidth: number,
) {
  const width = rows.length * cellWidth;
  const height = rows[0].length + 1;
  const pixels = new Uint8Array(width * height);
  rows.forEach((glyph, index) =>
    glyph.forEach((bits, y) => {
      const start = (height - 1 - y) * width + index * cellWidth;
      for (let x = 0; x < cellWidth - 1; x++)
        pixels[start + x] = bits & (1 << (cellWidth - 2 - x)) ? 255 : 0;
    }),
  );
  const texture = new DataTexture(pixels, width, height, RedFormat);
  texture.needsUpdate = true;
  return texture;
}

export default class AsciiPass extends ShaderPass {
  private readonly glyphTexture: DataTexture;
  private readonly compactTexture = createGlyphTexture(COMPACT, 3);

  constructor() {
    const glyphTexture = createGlyphTexture(GLYPHS, 4);

    super({
      name: "PortfolioAsciiShader",
      uniforms: {
        backgroundColor: { value: new Color("#02040a") },
        cellSize: { value: new Vector2(4, 6) },
        glyphCount: { value: GLYPHS.length },
        resolution: { value: new Vector2(1, 1) },
        tDiffuse: { value: null },
        tGlyphs: { value: glyphTexture },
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

        uniform vec2 resolution;
        uniform sampler2D tDiffuse;
        uniform sampler2D tGlyphs;

        void main() {
          vec2 cell = floor(gl_FragCoord.xy / cellSize);
          vec2 localUv = fract(gl_FragCoord.xy / cellSize);
          vec2 uv = (cell + 0.5) * cellSize / resolution;
          // Average four bilinear samples across the cell so fine features
          // survive crossing the gap between consecutive cell centres.
          vec2 d = 0.25 * cellSize / resolution;
          vec3 sourceColor = 0.25 * (
            texture2D(tDiffuse, uv + d).rgb +
            texture2D(tDiffuse, uv - d).rgb +
            texture2D(tDiffuse, uv + vec2(-d.x, d.y)).rgb +
            texture2D(tDiffuse, uv + vec2(d.x, -d.y)).rgb
          );
          float luminance = dot(sourceColor, vec3(0.2126, 0.7152, 0.0722));
          float tone = sqrt(clamp((luminance - 0.0015) * 1.5, 0.0, 1.0));
          float index = floor(tone * (glyphCount - 1.0) + 0.5);
          float ink = texture2D(tGlyphs, vec2((index + localUv.x) / glyphCount, localUv.y)).r;
          vec3 cellColor = max(sourceColor * 1.45, vec3(luminance * 0.65));
          vec3 finalColor = mix(backgroundColor, cellColor, mix(ink, 1.0, tone * 0.055));
          gl_FragColor = vec4(finalColor, 1.0);
        }
      `,
    });

    this.glyphTexture = glyphTexture;
  }

  override setSize(width: number, height: number) {
    this.uniforms.resolution.value.set(width, height);
    const compact = width < 1100;
    this.uniforms.cellSize.value.set(compact ? 3 : 4, compact ? 5 : 6);
    this.uniforms.tGlyphs.value = compact
      ? this.compactTexture
      : this.glyphTexture;
  }

  override dispose() {
    super.dispose();
    this.glyphTexture.dispose();
    this.compactTexture.dispose();
  }
}

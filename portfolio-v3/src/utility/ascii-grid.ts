import { ASCII_DENSITY_RAMP } from "./ascii-density-ramp";

export const CHAR_DPR: [number, number] = [1, 2];

// CHAR glyph size in percent. 100 keeps the original responsive sizes.
// Try 90 for smaller characters or 110 for larger ones.
export const GLYPH_SCALE_PERCENT = 85;

export const GLYPHS = ASCII_DENSITY_RAMP + "+*";
export const GLYPH_FONT = '700 16px "Iosevka Term Web"';

// WebGL addresses rows from the bottom. In a top-down canvas the first
// row therefore begins at a negative offset when the height isn't divisible.
export function getAsciiGrid(
  width: number,
  height: number,
  pixelRatio: number,
) {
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

  const columns = Math.ceil(width / w);
  const rows = Math.ceil(height / h);
  return { w, h, columns, rows, pixelRatio, top: height - rows * h };
}

export type AsciiGrid = ReturnType<typeof getAsciiGrid>;

// Render at four times the target size, then average the strokes into
// whole device pixels once. The shader samples these exact cells at 1:1.
export function drawGlyphs(canvas: HTMLCanvasElement, w: number, h: number) {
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

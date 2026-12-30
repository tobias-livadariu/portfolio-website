import { drawGlyphs, GLYPHS, type AsciiGrid } from "../utility/ascii-grid";
import {
  ASCII_GRAPH_TRANSITION as timing,
  type AsciiTransitionField,
} from "./ascii-graph-transition";

// Each slot has exactly one owner. A tree branch replaces a shard's texture
// and a junction replaces a branch. Nothing moves between slots.
export function buildTransitionCells(
  field: AsciiTransitionField,
  grid: AsciiGrid,
  ratio: number,
  random = Math.random,
) {
  const { columns, rows, w, h, top } = grid;
  const count = columns * rows;
  const arrival = new Float32Array(count);
  const release = new Float32Array(count);
  const ink = new Uint8Array(count);
  const density = new Uint8Array(count);
  const strength = new Float32Array(count);
  const colors: string[] = [
    ...timing.fillColors,
    ...timing.colors.map((entry) => entry.color),
  ];
  const column = (x: number) =>
    Math.max(0, Math.min(columns - 1, Math.floor((x * ratio) / w)));
  const row = (y: number) =>
    Math.max(0, Math.min(rows - 1, Math.floor((y * ratio - top) / h)));
  let first = Infinity,
    last = 0;
  const span = timing.clearSpan * Math.min(1, field.responsiveScale);
  const diagonal = Math.hypot(field.width, field.height);
  const closeMs = timing.coverDurationMs / (1 + timing.facePopProgressSpan);

  for (const face of field.faces) {
    const a = field.nodes[face.a],
      b = field.nodes[face.b],
      c = field.nodes[face.c];
    const left = column(Math.min(a.x, b.x, c.x)),
      right = column(Math.max(a.x, b.x, c.x));
    const start = row(Math.min(a.y, b.y, c.y)),
      end = row(Math.max(a.y, b.y, c.y));
    const bx = b.x - a.x,
      by = b.y - a.y,
      cx = c.x - a.x,
      cy = c.y - a.y;
    const area = bx * cy - by * cx;
    if (!area) continue;
    const color = Math.floor(random() * timing.fillColors.length);
    const brightness = 0.09 + 0.09 * random();
    const closed = (face.coverProgress + timing.facePopProgressSpan) * closeMs;
    for (let y = start; y <= end; y++) {
      const dy =
        Math.max(0, Math.min(field.height, (top + (y + 0.5) * h) / ratio)) -
        a.y;
      for (let x = left; x <= right; x++) {
        const dx = Math.min(field.width, ((x + 0.5) * w) / ratio) - a.x;
        // Three times the smallest barycentric coordinate runs from 0
        // at any edge to 1 at the centroid. Use it for both wave timings.
        const u = (dx * cy - dy * cx) / area,
          v = (dy * bx - dx * by) / area;
        const depth = 3 * Math.min(u, v, 1 - u - v);
        if (depth < -1e-6) continue;
        const i = y * columns + x;
        arrival[i] = closed + depth * 22 + random() * 12;
        // Unwind from the goal. Blend the reverse search with distance so
        // the return wave stays connected, even on a very uneven graph.
        const wave =
          (1 - u - v) * a.startProgress +
          u * b.startProgress +
          v * c.startProgress;
        const time =
          (0.68 * Math.hypot(dx + a.x, dy + a.y)) / diagonal +
          0.32 * (1 - wave) +
          span * Math.max(0, depth);
        release[i] = time;
        first = Math.min(first, release[i]);
        last = Math.max(last, release[i]);
        ink[i] = color;
        strength[i] = depth < 0.18 ? 0 : brightness;
        density[i] = Math.floor(2 + depth * 12 + random() * 5);
      }
    }
  }

  // Normalize the occupied time range. The first and last cells now
  // leave on the endpoints even if the graph search ended early.
  for (let i = 0; i < count; i++) {
    const t = (release[i] - first) / Math.max(last - first, 1e-6);
    // Spend less time in the corners where only a few glyphs are moving.
    release[i] = t * (0.36 + 0.64 * t * (3 - 2 * t));
  }

  const path = new Set<number>();
  const fineGrid = w / ratio < 3.5;
  for (const edge of field.edges) {
    if (edge.isGoalPath) {
      path.add(edge.a);
      path.add(edge.b);
    }
    if (!edge.isTreeEdge) continue;
    let a = field.nodes[edge.a],
      b = field.nodes[edge.b];
    if (a.startProgress > b.startProgress) [a, b] = [b, a];
    const x = column(a.x),
      y = row(a.y),
      dx = column(b.x) - x,
      dy = row(b.y) - y;
    const steps = Math.max(Math.abs(dx), Math.abs(dy));
    for (let j = 1; j < steps; j++) {
      const t = j / steps;
      const i = (y + Math.round(t * dy)) * columns + x + Math.round(t * dx);
      arrival[i] =
        (edge.startProgress + t * (edge.endProgress - edge.startProgress)) *
        timing.coverDurationMs;
      // Give the route to the goal a continuous warm spine.
      ink[i] = edge.isGoalPath ? 1 : colors.indexOf(edge.color);
      const pattern = edge.isGoalPath ? "X#X" : "*:+:";
      density[i] = GLYPHS.indexOf(pattern[j % pattern.length]);
      strength[i] = edge.isGoalPath ? 0.96 : 0.74;
    }
  }
  // Make the junctions large enough to follow without changing the grid.
  // The shortest route carries the brightest, four-pointed stars.
  const small = ["  +  ", "+*@*+", "  +  "];
  const large = [
    "    +    ",
    "   *#*   ",
    "++X#@#X++",
    "   *#*   ",
    "    +    ",
  ];
  const beacon = [
    "      +      ",
    "     :*:     ",
    "    *X#X*    ",
    "++*X##@##X*++",
    "    *X#X*    ",
    "     :*:     ",
    "      +      ",
  ];
  for (const [index, node] of field.nodes.entries()) {
    const main = path.has(index);
    const star = main ? (fineGrid ? beacon : large) : fineGrid ? large : small;
    const cx = column(node.x),
      cy = row(node.y);
    for (let dy = 0; dy < star.length; dy++) {
      const y = cy + dy - (star.length >> 1);
      if (y < 0 || y >= rows) continue;
      for (let dx = 0; dx < star[dy].length; dx++) {
        const x = cx + dx - (star[dy].length >> 1);
        const char = star[dy][dx];
        if (x < 0 || x >= columns || char === " ") continue;
        const i = y * columns + x;
        arrival[i] =
          node.startProgress * timing.coverDurationMs +
          Math.hypot(x - cx, y - cy) * 8;
        ink[i] = char === "@" ? 0 : main ? 1 : colors.indexOf(node.color);
        density[i] = GLYPHS.indexOf(char);
        strength[i] = char === "@" ? 1 : char === "+" ? 0.67 : 0.94;
      }
    }
  }
  return { arrival, release, ink, density, strength, colors };
}

// Tint the same Iosevka atlas as the live scene once per palette entry.
// All subsequent blits are integer, one-to-one device pixels.
function createAtlas(grid: AsciiGrid, colors: string[]) {
  const row = document.createElement("canvas");
  drawGlyphs(row, grid.w, grid.h);
  const atlas = document.createElement("canvas");
  atlas.width = row.width;
  atlas.height = colors.length * grid.h;
  const ctx = atlas.getContext("2d");
  if (ctx) {
    colors.forEach((color, i) => {
      ctx.fillStyle = color;
      ctx.fillRect(0, i * grid.h, atlas.width, grid.h);
    });
    ctx.globalCompositeOperation = "destination-in";
    const pattern = ctx.createPattern(row, "repeat-y");
    if (pattern) {
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, atlas.width, atlas.height);
    }
  }
  return atlas;
}

export function createCellLayer(
  field: AsciiTransitionField,
  grid: AsciiGrid,
  ratio: number,
) {
  const { w, h, columns, rows, top } = grid;
  const { arrival, release, ink, density, strength, colors } =
    buildTransitionCells(field, grid, ratio);
  const atlas = createAtlas(grid, colors);
  const canvas = document.createElement("canvas");
  canvas.width = columns * w;
  canvas.height = rows * h + top;
  const layer = canvas.getContext("2d");
  const shown = new Uint8Array(arrival.length);

  function paint(
    ctx: CanvasRenderingContext2D,
    elapsed: number,
    progress = -1,
  ) {
    if (!layer) return;
    // The return pulse can start while WebGL prepares its first frame.
    // Keep every cell opaque underneath until that frame is ready.
    const pulse =
      progress >= 0
        ? progress
        : Math.min(
            0,
            (elapsed - timing.coverDurationMs - 72) / timing.clearDurationMs,
          );
    // Change ink density in place. Only redraw a cell when its glyph changes.
    for (let i = 0; i < arrival.length; i++) {
      if (!strength[i] || release[i] <= progress) continue;
      const age = (elapsed - arrival[i]) / timing.rampMs;
      if (age < 0) continue;
      const remaining = release[i] - pulse;
      const rail = strength[i] > 0.4;
      let stage = age >= 1 ? 3 : age >= 0.48 ? 2 : 1;
      if (remaining < 0.082) stage = 4;
      if (remaining < 0.027 && progress >= 0) stage = 5;
      if (stage === shown[i]) continue;
      const x = (i % columns) * w,
        y = top + Math.floor(i / columns) * h;
      if (shown[i]) layer.clearRect(x, y, w, h);
      shown[i] = stage;
      let glyph = density[i];
      let alpha = strength[i];
      if (stage === 5) {
        glyph = GLYPHS.indexOf(rail ? "+" : ".");
        alpha *= 0.58;
      } else if (stage === 4 || stage === 1) {
        // A short scramble only at the advancing edge. Stable slot choices
        // avoid flickering when the same frame is displayed more than once.
        glyph = rail ? GLYPHS.indexOf("#") : 10 + ((i * 7 + density[i]) % 13);
        alpha = rail ? 1 : strength[i] * (stage === 4 ? 3.9 : 2.8);
      } else if (stage === 2 && !rail) {
        glyph = Math.floor(glyph * 0.7);
        alpha *= 1.65;
      }
      layer.globalAlpha = alpha;
      layer.drawImage(atlas, glyph * w, ink[i] * h, w, h, x, y, w, h);
    }
    ctx.save();
    ctx.resetTransform();
    ctx.drawImage(canvas, 0, 0);
    ctx.restore();
  }

  return { paint, erase: createCellEraser(grid, release, layer) };
}

// Each value is the point at which its slot leaves the still. Direct
// integer clears avoid WebKit filtering a scaled mask across cell borders.
export function createCellEraser(
  grid: AsciiGrid,
  release: Float32Array,
  layer?: CanvasRenderingContext2D | null,
) {
  const { columns, rows, w, h, top } = grid;
  let previous = -1;
  return (still: CanvasRenderingContext2D, progress: number) => {
    // Batch adjacent cells on the same row, including partial boundary cells.
    still.save();
    still.resetTransform();
    for (let row = 0; row < rows; row++) {
      let start = -1;
      for (let col = 0; col <= columns; col++) {
        const at = release[row * columns + col];
        if (col < columns && at > previous && at <= progress) {
          if (start < 0) start = col;
        } else if (start >= 0) {
          const x = start * w,
            y = top + row * h,
            width = (col - start) * w;
          still.clearRect(x, y, width, h);
          layer?.clearRect(x, y, width, h);
          start = -1;
        }
      }
    }
    still.restore();
    previous = progress;
  };
}

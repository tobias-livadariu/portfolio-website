import { COLOR_PALETTE_STR } from "../theme/colors";
import {
  ASCII_GRAPH_TRANSITION,
  buildAsciiTransitionField,
  type AsciiTransitionFace,
  type AsciiTransitionField,
} from "./ascii-graph-transition";
import { getAsciiGrid, type AsciiGrid } from "../utility/ascii-grid";
import { createCellEraser, createCellLayer } from "./ascii-transition-cells";
import type { BackgroundMode, SeedPoint } from "./background-mode-core";
import {
  buildDiamondField,
  DIAMOND_TRANSITION,
  type DiamondTile,
} from "./diamond-lattice";

/* The three render-mode transitions.

   Every transition has the same three beats and never shows a blank screen:

   1. Cover. The outgoing scene keeps running and glides to rest while the
      front spreads across it. Behind the front the scene is "stopped": it
      dims and most of its colour drains away.
   2. Hold. The resting, stopped scene is kept as a still while the incoming
      scene starts underneath.
   3. Clear. The same front crosses again and erases the still, uncovering
      the incoming scene in full colour, already moving.

   The three share one visual language, taken from the site itself: hard
   stair-stepped edges like the planets and the menu lettering, square dots
   like the stars and the menu's dotted rules, and monospace characters.
   Each has a single clean leading edge that shows exactly where the change
   is, and none scatters loose blocks along it. On top of that each
   destination has its own geometry: a glyph network whose triangles fill
   with characters and break away for ASCII, a diamond lattice that
   subdivides the plane for 2D, and a heavy cross-hatched ring with layers
   of counter-rotating pixel planets on both sides of it for 3D. */

/* How a stopped scene looks: a quieter version of itself, not a different
   picture.

   Two layers. The tint swaps part of every pixel's hue and saturation for a
   near-neutral grey while keeping its brightness, which drains colour
   without softening any shape. The veil then pulls the picture toward the
   background colour. Because the sky already is that colour, the sky does
   not change at all: only the planets, stars and menu recede into it. That
   keeps the change small and local, so nothing flashes at the viewer, and it
   suits all three scenes, including ASCII's already muted one. */
export const TRANSITION_GRADE = {
  /* The colour a stopped scene's hues are drained toward. Nearly neutral,
     with a trace of the background's navy so it sits inside the palette. */
  tintColor: "#868b98",
  /* How much colour is drained. 0 leaves the scene's colours alone; 1 makes
     it fully monochrome. */
  tintAlpha: 0.55,
  /* Colour and strength of the dimming laid over the drained scene. Using
     the background colour leaves empty sky untouched. */
  veilColor: COLOR_PALETTE_STR.background,
  veilAlpha: 0.5,
} as const;

/* True when the browser can blend the tint layer with the live scene
   beneath it. Where it cannot, a stopped scene is only dimmed. */
export const SUPPORTS_TRANSITION_TINT =
  typeof CSS !== "undefined" && CSS.supports("mix-blend-mode", "color");

const IRIS_COLORS = {
  ash: COLOR_PALETTE_STR.campfireAsh,
  ashDark: COLOR_PALETTE_STR.campfireAshDark,
  campfire: COLOR_PALETTE_STR.campfire,
  dark: COLOR_PALETTE_STR.campfireDark,
} as const;

export const IRIS_TRANSITION = {
  /* How long the aperture takes to sweep over the outgoing scene. Close to
     the 2D cover, so the three transitions keep the same tempo. */
  coverDurationMs: 560,
  // How long the aperture takes to open onto the 3D scene.
  clearDurationMs: 780,
  /* Everything here is drawn on a grid of squares this many CSS px wide,
     the size of a pixel in the planet sprites. The aperture's edge is a
     staircase of them instead of a smooth curve. */
  stepPx: 4,
  /* The ring that marks the aperture's edge. It is centred on the edge and
     built from rows of squares one step thick, listed from the inside
     outward. It runs dark, orange, ash at its middle, then back out to
     dark, the way a sprite is shaded, so it reads as one heavy lit band.
     A row with a `dither` colour alternates the two colours square by
     square: the checkered rows are what give the band its cross-hatched,
     woven texture. More rows make a heavier ring without larger pixels. */
  ring: {
    alpha: 0.96,
    rows: [
      { color: IRIS_COLORS.dark },
      { color: IRIS_COLORS.dark, dither: IRIS_COLORS.campfire },
      { color: IRIS_COLORS.campfire },
      { color: IRIS_COLORS.campfire, dither: IRIS_COLORS.ashDark },
      { color: IRIS_COLORS.ashDark },
      { color: IRIS_COLORS.ash },
      { color: IRIS_COLORS.ash },
      { color: IRIS_COLORS.ashDark },
      { color: IRIS_COLORS.campfire, dither: IRIS_COLORS.ashDark },
      { color: IRIS_COLORS.campfire },
      { color: IRIS_COLORS.dark, dither: IRIS_COLORS.campfire },
      { color: IRIS_COLORS.dark },
    ],
  },
  /* Thin rings one step thick that echo the main ring on both sides, like
     ripples. `offsetSteps` is measured from the aperture's edge: positive
     is outside it, negative inside. A `dither` ripple is checkered. */
  ripples: [
    { offsetSteps: 9, color: IRIS_COLORS.campfire, alpha: 0.85, dither: false },
    { offsetSteps: 12, color: IRIS_COLORS.dark, alpha: 0.8, dither: true },
    {
      offsetSteps: -10,
      color: IRIS_COLORS.campfire,
      alpha: 0.85,
      dither: false,
    },
    { offsetSteps: -13, color: IRIS_COLORS.dark, alpha: 0.8, dither: true },
  ],
  /* Layers of pixel planets circle the control on both sides of the ring
     and travel with it. From the outside in: small planets turning
     clockwise, larger ones turning counter-clockwise, the ring, larger ones
     turning counter-clockwise, small ones turning clockwise. Each layer
     rides a dotted orbit, like the menu's dotted rules bent round.

     `leadPx` is the layer's distance from the aperture's edge (positive is
     outside, negative inside) and `leadShare` adds a share of the current
     radius, so the layers spread apart as the aperture grows. `radiusSteps`
     is a planet's radius in squares, `count` is how many share the orbit,
     and `turnsPerSecond` is how fast and which way they circle (positive
     is clockwise on screen). */
  planetLayers: [
    {
      leadPx: 150,
      leadShare: 0.16,
      radiusSteps: 1,
      count: 14,
      turnsPerSecond: 0.2,
      orbitAlpha: 0.4,
      orbitColor: IRIS_COLORS.ashDark,
    },
    {
      leadPx: 92,
      leadShare: 0.07,
      radiusSteps: 3,
      count: 8,
      turnsPerSecond: -0.13,
      orbitAlpha: 0.7,
      orbitColor: IRIS_COLORS.ash,
    },
    {
      leadPx: -96,
      leadShare: -0.05,
      radiusSteps: 3,
      count: 7,
      turnsPerSecond: -0.13,
      orbitAlpha: 0.7,
      orbitColor: IRIS_COLORS.ash,
    },
    {
      leadPx: -154,
      leadShare: -0.11,
      radiusSteps: 1,
      count: 11,
      turnsPerSecond: 0.2,
      orbitAlpha: 0.4,
      orbitColor: IRIS_COLORS.ashDark,
    },
  ],
  /* Smallest gap between neighbouring dots on an orbit, in CSS px. Close to
     the pitch of the menu's dotted rules, so an orbit reads as a rule and
     not as loose stars. */
  dotSpacingPx: 10,
  /* A layer only appears once its orbit is long enough to give each planet
     this many planet-widths of room, and then fades in over this many CSS
     px of further growth. */
  planetSpacingInSizes: 2.5,
  layerFadeInPx: 48,
  /* The ring, its ripples and every planet layer leave by travelling off
     the far side of the screen; none fades out on the way. A beat ends at
     the moment the last of them, the innermost planet layer, has left.

     The aperture's growth follows an easing curve that would glide to a
     standstill. Only this share of the curve is played, so the last layer
     still has speed as it leaves instead of creeping off the far corner.
     1 plays the whole curve; lower leaves faster. */
  exitEaseShare: 0.78,
  // The one square nearest the light on every planet big enough to have one.
  planetHighlightColor: IRIS_COLORS.ash,
  // Lit-side and shadow-side colour of each kind of planet.
  planetColors: [
    ["#5fa9b8", "#2f6676"],
    [IRIS_COLORS.campfire, IRIS_COLORS.dark],
    [IRIS_COLORS.ash, IRIS_COLORS.ashDark],
    ["#79bd9a", "#3f7a5c"],
    ["#b05a54", "#6e2f2c"],
    ["#a8a8b3", "#5a6a85"],
  ],
} as const;

export const STARTUP_REVEAL = {
  /* The cover that opens when the site first loads: a plain round aperture,
     with no rings. */
  durationMs: 720,
} as const;

const DIAMOND_EDGE = {
  // Stair-stepped outline that flashes on a diamond while it pops.
  color: COLOR_PALETTE_STR.campfireAshDark,
  alpha: 0.51,
  // Just shy of a whole stair to keep adjacent outlines separate.
  lineWidthPx: 3,
  /* Square dots mark the lattice's corners around a popping diamond, so the
     front of the flood is drawn as a dotted grid. */
  dotColor: COLOR_PALETTE_STR.campfireAsh,
  dotAlpha: 0.75,
} as const;

export interface TransitionFront {
  width: number;
  height: number;
  coverDurationMs: number;
  clearDurationMs: number;
  /* Fills everything the front has covered at `progress` (0 to 1), using the
     context's current fill style and opacity. The context must be clear. It
     is called once per layer of the grade, and at 1 it fills the screen. */
  fillCovered: (ctx: CanvasRenderingContext2D, progress: number) => void;
  // Draws the front's own marks for the cover beat, over the live scene.
  renderCoverDetail: (
    ctx: CanvasRenderingContext2D,
    progress: number,
    elapsedMs: number,
  ) => void;
  // True when the hold needs redrawing every frame (it has moving parts).
  animatesHold: boolean;
  // Draws whatever sits on top of the still during the hold.
  renderHold: (ctx: CanvasRenderingContext2D, elapsedMs: number) => void;
  /* Erases from the still everything the front has uncovered at `progress`.
     Only ever removes more, so the still is erased in place. */
  erase: (still: CanvasRenderingContext2D, progress: number) => void;
  // Draws whatever sits on top of the still during the clear beat.
  renderClear: (
    ctx: CanvasRenderingContext2D,
    progress: number,
    elapsedMs: number,
  ) => void;
}

function clamp01(value: number) {
  return Math.min(1, Math.max(0, value));
}

function easeOutCubic(value: number) {
  return 1 - (1 - value) ** 3;
}

function smoothstep(value: number) {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
}

function easeInQuad(value: number) {
  return value * value;
}

/* A CSS-style cubic-bezier easing curve as a function of time (0 to 1). */
function cubicBezier(x1: number, y1: number, x2: number, y2: number) {
  const sample = (a: number, b: number, t: number) =>
    3 * a * t * (1 - t) * (1 - t) + 3 * b * t * t * (1 - t) + t * t * t;

  return (time: number) => {
    const target = clamp01(time);
    let low = 0;
    let high = 1;

    for (let step = 0; step < 24; step += 1) {
      const middle = (low + high) / 2;

      if (sample(x1, x2, middle) < target) {
        low = middle;
      } else {
        high = middle;
      }
    }

    return sample(y1, y2, (low + high) / 2);
  };
}

/* A gentle ease: a prompt start and a soft landing, with a peak speed under
   twice the average. A sharper curve sends the aperture's edge across the
   screen faster than the eye can follow, so the change looks like a flash
   instead of a front leaving the control, and the orbits ahead of the edge
   have no time to announce it. */
const easeStandard = cubicBezier(0.35, 0.2, 0.45, 1);

/* ASCII: the glyph graph grows over the outgoing scene. Each triangle of
   the graph fills with characters once its three corners are joined, and
   the filled triangles then break away like shards of glass. */

/* Adds one face, scaled about its centre, to the current path. Faces are
   always wound the same way, so overlapping faces fill as one shape instead
   of cancelling where they overlap. */
function traceFace(
  ctx: CanvasRenderingContext2D,
  field: AsciiTransitionField,
  face: AsciiTransitionFace,
  scale: number,
) {
  const a = field.nodes[face.a];
  let b = field.nodes[face.b];
  let c = field.nodes[face.c];
  const isClockwise = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) < 0;

  if (isClockwise) {
    [b, c] = [c, b];
  }

  const centerX = (a.x + b.x + c.x) / 3;
  const centerY = (a.y + b.y + c.y) / 3;

  ctx.moveTo(
    centerX + (a.x - centerX) * scale,
    centerY + (a.y - centerY) * scale,
  );
  ctx.lineTo(
    centerX + (b.x - centerX) * scale,
    centerY + (b.y - centerY) * scale,
  );
  ctx.lineTo(
    centerX + (c.x - centerX) * scale,
    centerY + (c.y - centerY) * scale,
  );
  ctx.closePath();
}

function createAsciiFront(
  width: number,
  height: number,
  seed: SeedPoint,
  ratio: number,
): TransitionFront {
  const tuning = ASCII_GRAPH_TRANSITION;
  const field = buildAsciiTransitionField(width, height, seed.x, seed.y);
  const grid = getAsciiGrid(
    Math.floor(width * ratio),
    Math.floor(height * ratio),
    ratio,
  );
  const layer = createCellLayer(field, grid, ratio);
  return {
    width,
    height,
    coverDurationMs: tuning.coverDurationMs,
    clearDurationMs: tuning.clearDurationMs,
    fillCovered(ctx, progress) {
      if (progress >= 1) {
        ctx.fillRect(0, 0, width, height);
        return;
      }
      ctx.beginPath();
      for (const face of field.faces) {
        const pop = clamp01(
          (progress * (1 + tuning.facePopProgressSpan) - face.coverProgress) /
            tuning.facePopProgressSpan,
        );
        if (pop > 0)
          traceFace(
            ctx,
            field,
            face,
            easeInQuad(pop) * tuning.faceOverdrawScale,
          );
      }
      ctx.fill();
    },
    renderCoverDetail(ctx, _progress, elapsedMs) {
      layer.paint(ctx, elapsedMs);
    },
    animatesHold: true,
    renderHold: layer.paint,
    erase: layer.erase,
    renderClear(ctx, progress, elapsedMs) {
      layer.paint(ctx, elapsedMs, progress);
    },
  };
}

/* 2D: the plane subdivides into a lattice of diamonds along two diagonal
   axes. The lattice floods outward from the control in a branching order;
   each diamond pops in as the scene stops, and the old picture later
   shrinks away inside each diamond until nothing is left. A diamond in
   motion has stair-stepped edges and square dots on its corners. */

/* Adds a full-size diamond with straight edges to the current path. */
function traceDiamond(
  ctx: CanvasRenderingContext2D,
  tile: DiamondTile,
  halfDiagonal: number,
) {
  ctx.moveTo(tile.cx, tile.cy - halfDiagonal);
  ctx.lineTo(tile.cx + halfDiagonal, tile.cy);
  ctx.lineTo(tile.cx, tile.cy + halfDiagonal);
  ctx.lineTo(tile.cx - halfDiagonal, tile.cy);
  ctx.closePath();
}

/* Adds a diamond with stair-stepped edges to the current path. It is
   `steps` stairs from its centre to each point, each `stepPx` wide.
   `reverse` winds it the other way, so a reversed diamond inside another
   shape leaves a hole. */
function traceSteppedDiamond(
  ctx: CanvasRenderingContext2D,
  tile: DiamondTile,
  steps: number,
  stepPx: number,
  reverse = false,
) {
  if (steps <= 0) {
    return;
  }

  const points: number[] = [];
  const add = (stepsX: number, stepsY: number) => {
    points.push(tile.cx + stepsX * stepPx, tile.cy + stepsY * stepPx);
  };

  /* Clockwise from the top: down the right side, then back up the left. */
  add(-1, -steps);
  add(1, -steps);
  for (let stair = 1; stair < steps; stair += 1) {
    add(stair, stair - steps);
    add(stair + 1, stair - steps);
  }
  add(steps, 0);
  for (let stair = steps; stair > 1; stair -= 1) {
    add(stair, steps - stair + 1);
    add(stair - 1, steps - stair + 1);
  }
  add(1, steps);
  add(-1, steps);
  for (let stair = 1; stair < steps; stair += 1) {
    add(-stair, steps - stair);
    add(-stair - 1, steps - stair);
  }
  add(-steps, 0);
  for (let stair = steps; stair > 1; stair -= 1) {
    add(-stair, stair - steps - 1);
    add(1 - stair, stair - steps - 1);
  }

  const count = points.length / 2;

  for (let index = 0; index < count; index += 1) {
    const point = reverse ? count - 1 - index : index;

    if (index === 0) {
      ctx.moveTo(points[point * 2], points[point * 2 + 1]);
    } else {
      ctx.lineTo(points[point * 2], points[point * 2 + 1]);
    }
  }

  ctx.closePath();
}

function createDiamondFront(
  width: number,
  height: number,
  seed: SeedPoint,
  grid?: AsciiGrid,
): TransitionFront {
  const tuning = DIAMOND_TRANSITION;
  const tiles = buildDiamondField(width, height, seed.x, seed.y);
  const halfDiagonal = tuning.tileHalfDiagonalPx;
  const fullHalfDiagonal = halfDiagonal * tuning.overdraw;
  const fullSteps = Math.round(halfDiagonal / tuning.stepPx);
  const coverDurationMs = tuning.growMs * tuning.coverGrowScale + tuning.popMs;
  const clearDurationMs = tuning.growMs + tuning.popMs;
  const isErased = new Uint8Array(tiles.length);

  // The tint and veil use the same mask. Merge the stepped silhouettes
  // into runs before either fill to avoid tessellating overlapping paths.
  const columns = Math.ceil(width / tuning.stepPx);
  const rows = Math.ceil(height / tuning.stepPx);
  const covered = new Uint8Array(columns * rows);
  let coverPath = new Path2D();
  let lastProgress = -1;

  /* How far a diamond is through its pop (0 to 1) during each beat. At a
     progress of 1 every diamond has finished, whatever the rounding. */
  const getCoverPop = (tile: DiamondTile, progress: number) =>
    progress >= 1
      ? 1
      : clamp01(
          (progress * coverDurationMs - tile.startMs * tuning.coverGrowScale) /
            tuning.popMs,
        );
  const getClearPop = (tile: DiamondTile, progress: number) =>
    progress >= 1
      ? 1
      : clamp01((progress * clearDurationMs - tile.startMs) / tuning.popMs);
  // Size, in stairs, of a diamond growing in or of the picture shrinking out.
  const getCoverSteps = (pop: number) =>
    Math.round(fullSteps * (1 - (1 - pop) ** 2));
  /* A remnant of the old picture is dropped once it would be a single
     stair: a speck that small reads as a dead pixel, not as a tile. */
  const getClearSteps = (pop: number) => {
    const steps = Math.round(fullSteps * (1 - smoothstep(pop)));

    return steps > 1 ? steps : 0;
  };

  // When departing CHAR, assign each cell to the diamond containing
  // its center. Find once when each stair of the outline disappears.
  function diamondEraser(grid: AsciiGrid) {
    const { w, h, columns, rows, top, pixelRatio } = grid;
    const release = new Float32Array(columns * rows);
    const exits = Array.from({ length: fullSteps }, (_, stair) => {
      let lo = 0,
        hi = 1;
      for (let i = 0; i < 12; i++) {
        const mid = (lo + hi) / 2;
        if (getClearSteps(mid) > stair) lo = mid;
        else hi = mid;
      }
      return hi * tuning.popMs;
    });
    for (const tile of tiles) {
      const left = Math.max(
        0,
        Math.floor(((tile.cx - halfDiagonal) * pixelRatio) / w),
      );
      const right = Math.min(
        columns,
        Math.ceil(((tile.cx + halfDiagonal) * pixelRatio) / w),
      );
      const first = Math.max(
        0,
        Math.floor(((tile.cy - halfDiagonal) * pixelRatio - top) / h),
      );
      const end = Math.min(
        rows,
        Math.ceil(((tile.cy + halfDiagonal) * pixelRatio - top) / h),
      );
      for (let y = first; y < end; y++) {
        const dy = Math.abs(((y + 0.5) * h + top) / pixelRatio - tile.cy);
        for (let x = left; x < right; x++) {
          const dx = Math.abs(((x + 0.5) * w) / pixelRatio - tile.cx);
          if (dx + dy > halfDiagonal) continue;
          const stair = Math.min(
            fullSteps - 1,
            Math.floor(dx / tuning.stepPx) + Math.floor(dy / tuning.stepPx),
          );
          release[y * columns + x] =
            (tile.startMs + exits[stair]) / clearDurationMs;
        }
      }
    }
    return createCellEraser(grid, release);
  }
  const eraseGlyphs = grid && diamondEraser(grid);

  /* Draws what marks a diamond in motion: its stair-stepped outline, and a
     square dot on each corner of its lattice cell. Both fade as it lands. */
  const drawPoppingMarks = (
    ctx: CanvasRenderingContext2D,
    getPop: (tile: DiamondTile) => number,
    getSteps: (pop: number) => number,
    clearing: boolean,
  ) => {
    const dot = tuning.stepPx;

    ctx.fillStyle = DIAMOND_EDGE.dotColor;
    ctx.lineWidth = DIAMOND_EDGE.lineWidthPx;
    ctx.lineJoin = "miter";

    for (const tile of tiles) {
      const pop = getPop(tile);

      if (pop <= 0 || pop >= 1) {
        continue;
      }

      const steps = getSteps(pop);
      if (!steps) continue;
      // A single warm crest runs across the lattice. As the diamonds
      // collapse, their four highlights follow the stepped tips inward.
      const crest =
        smoothstep(pop / 0.24) * (1 - smoothstep((pop - 0.58) / 0.42));
      ctx.globalAlpha =
        DIAMOND_EDGE.alpha *
        (clearing ? 0.34 + crest * 0.66 : (1 - pop) * 0.8 + crest * 0.25);
      ctx.strokeStyle = clearing ? IRIS_COLORS.campfire : DIAMOND_EDGE.color;
      ctx.beginPath();
      traceSteppedDiamond(ctx, tile, steps, tuning.stepPx);
      ctx.stroke();
      const tip = steps * tuning.stepPx;
      ctx.globalAlpha = DIAMOND_EDGE.dotAlpha * crest;
      for (const [cornerX, cornerY] of [
        [0, -tip],
        [tip, 0],
        [0, tip],
        [-tip, 0],
      ]) {
        ctx.fillRect(
          tile.cx + cornerX - dot * 0.5,
          tile.cy + cornerY - dot * 0.5,
          dot,
          dot,
        );
      }
    }

    ctx.globalAlpha = 1;
  };

  return {
    width,
    height,
    coverDurationMs,
    clearDurationMs,
    fillCovered(ctx, progress) {
      if (progress !== lastProgress) {
        lastProgress = progress;
        const step = tuning.stepPx;
        coverPath = new Path2D();
        covered.fill(0);
        for (const tile of tiles) {
          const steps = getCoverSteps(getCoverPop(tile, progress));
          const cx = tile.cx / step,
            cy = tile.cy / step;
          for (let i = 0; i < steps; i++) {
            const left = Math.max(0, cx - steps + i);
            const right = Math.min(columns, cx + steps - i);
            if (right <= left) continue;
            const above = (cy - i - 1) * columns,
              below = (cy + i) * columns;
            if (above >= 0 && above < covered.length)
              covered.fill(1, above + left, above + right);
            if (below >= 0 && below < covered.length)
              covered.fill(1, below + left, below + right);
          }
        }
        for (let y = 0; y < rows; y++) {
          let start = -1;
          for (let x = 0; x <= columns; x++) {
            if (x < columns && covered[y * columns + x]) {
              if (start < 0) start = x;
            } else if (start >= 0) {
              coverPath.rect(start * step, y * step, (x - start) * step, step);
              start = -1;
            }
          }
        }
      }
      ctx.fill(coverPath);
    },
    renderCoverDetail(ctx, progress) {
      drawPoppingMarks(
        ctx,
        (tile) => getCoverPop(tile, progress),
        getCoverSteps,
        false,
      );
    },
    animatesHold: false,
    renderHold() {},
    erase(still, progress) {
      if (eraseGlyphs) return eraseGlyphs(still, progress);
      still.save();
      still.globalCompositeOperation = "destination-out";
      still.fillStyle = "#000000";
      still.beginPath();

      tiles.forEach((tile, index) => {
        if (isErased[index]) {
          return;
        }

        const pop = getClearPop(tile, progress);

        if (pop <= 0) {
          return;
        }

        /* The old picture survives in a stepped diamond that shrinks to
           nothing, so everything between the tile's edge and that diamond
           is erased. */
        traceDiamond(still, tile, fullHalfDiagonal);

        if (pop >= 1) {
          isErased[index] = 1;
        } else {
          traceSteppedDiamond(
            still,
            tile,
            getClearSteps(pop),
            tuning.stepPx,
            true,
          );
        }
      });

      still.fill();
      still.restore();
    },
    renderClear(ctx, progress) {
      // Keep an outline around the smallest remnants over bright planets.
      drawPoppingMarks(
        ctx,
        (tile) => getClearPop(tile, progress),
        getClearSteps,
        true,
      );
    },
  };
}

/* 3D: an aperture opening from the control like a gravity well. A heavy,
   cross-hatched pixel ring marks its edge, thin ripples echo it on both
   sides, and layers of pixel planets circle the control inside and outside
   the ring, neighbouring layers turning opposite ways. */

function getFarthestCornerDistance(
  width: number,
  height: number,
  seed: SeedPoint,
) {
  return Math.max(
    Math.hypot(seed.x, seed.y),
    Math.hypot(width - seed.x, seed.y),
    Math.hypot(seed.x, height - seed.y),
    Math.hypot(width - seed.x, height - seed.y),
    1,
  );
}

/* The squares that make up a planet of the given radius: a stepped disc,
   as offsets in steps from its centre. A radius of 1 is a plus shape. */
function getPlanetCells(radiusSteps: number) {
  const cells: Array<[number, number]> = [];
  const reach = radiusSteps * radiusSteps + (radiusSteps > 1 ? 1 : 0);

  for (let offsetY = -radiusSteps; offsetY <= radiusSteps; offsetY += 1) {
    for (let offsetX = -radiusSteps; offsetX <= radiusSteps; offsetX += 1) {
      if (offsetX * offsetX + offsetY * offsetY <= reach) {
        cells.push([offsetX, offsetY]);
      }
    }
  }

  return cells;
}

function createIrisFront(
  width: number,
  height: number,
  seed: SeedPoint,
  grid?: AsciiGrid,
): TransitionFront {
  const tuning = IRIS_TRANSITION;
  const step = tuning.stepPx;
  const rowCount = Math.ceil(height / step);
  const ringRows = tuning.ring.rows;
  // The ring is centred on the aperture's edge.
  const ringInnerSteps = -ringRows.length / 2;
  const farthestCorner = getFarthestCornerDistance(width, height, seed);
  /* The aperture radius at which the last part of the front has left the
     screen: the ring, every ripple and every planet layer is past the
     farthest corner. The innermost layer trails the edge the most, so it
     usually decides this. */
  const maxRadius = Math.max(
    farthestCorner + step * (ringRows.length / 2 + 2),
    ...tuning.ripples.map(
      (ripple) => farthestCorner + step * (2 - ripple.offsetSteps),
    ),
    ...tuning.planetLayers.map(
      (layer) =>
        (farthestCorner + step * (layer.radiusSteps + 2) - layer.leadPx) /
        (1 + layer.leadShare),
    ),
  );
  const easedExit = easeStandard(tuning.exitEaseShare);
  const getRadius = (progress: number) =>
    (maxRadius * easeStandard(clamp01(progress) * tuning.exitEaseShare)) /
    easedExit;
  const eraseGlyphs =
    grid &&
    createCellEraser(
      grid,
      Float32Array.from({ length: grid.columns * grid.rows }, (_, i) => {
        const x = (((i % grid.columns) + 0.5) * grid.w) / grid.pixelRatio;
        const y =
          (grid.top + (Math.floor(i / grid.columns) + 0.5) * grid.h) /
          grid.pixelRatio;
        return Math.hypot(x - seed.x, y - seed.y);
      }),
    );
  // Each layer's planets start from their own random angle.
  const layers = tuning.planetLayers.map((layer) => ({
    ...layer,
    cells: getPlanetCells(layer.radiusSteps),
    phase: Math.random() * Math.PI * 2,
  }));

  /* The left and right ends, snapped to the step grid, of a disc of the
     given radius on one row of steps. Null when the disc misses the row. */
  const getRowSpan = (row: number, radius: number) => {
    const offsetY = (row + 0.5) * step - seed.y;

    if (radius <= 0 || Math.abs(offsetY) >= radius) {
      return null;
    }

    const halfChord = Math.sqrt(radius * radius - offsetY * offsetY);
    const left = Math.max(0, Math.round((seed.x - halfChord) / step) * step);
    const right = Math.min(
      Math.ceil(width / step) * step,
      Math.round((seed.x + halfChord) / step) * step,
    );

    return right > left ? { left, right } : null;
  };

  /* Adds the stepped disc to the current path, one rectangle per row. */
  const traceAperture = (ctx: CanvasRenderingContext2D, radius: number) => {
    ctx.beginPath();
    for (let row = 0; row < rowCount; row += 1) {
      const span = getRowSpan(row, radius);

      if (span) {
        ctx.rect(span.left, row * step, span.right - span.left, step);
      }
    }
  };

  /* Draws one stepped ring, a single step thick, whose inner edge is at
     `innerRadius`: the part of a disc one step larger that the disc inside
     it does not cover. With a `dither` colour its squares alternate between
     the two colours like a checkerboard. */
  const drawRingRow = (
    ctx: CanvasRenderingContext2D,
    innerRadius: number,
    color: string,
    dither: string | null,
  ) => {
    const fillRun = (row: number, left: number, right: number) => {
      if (right <= left) {
        return;
      }

      if (!dither) {
        ctx.fillStyle = color;
        ctx.fillRect(left, row * step, right - left, step);
        return;
      }

      for (let x = left; x < right; x += step) {
        ctx.fillStyle = (Math.round(x / step) + row) % 2 === 0 ? color : dither;
        ctx.fillRect(x, row * step, step, step);
      }
    };

    for (let row = 0; row < rowCount; row += 1) {
      const outer = getRowSpan(row, innerRadius + step);

      if (!outer) {
        continue;
      }

      const inner = getRowSpan(row, innerRadius);

      if (!inner) {
        fillRun(row, outer.left, outer.right);
        continue;
      }

      fillRun(row, outer.left, inner.left);
      fillRun(row, inner.right, outer.right);
    }
  };

  const isOnScreen = (x: number, y: number, margin: number) =>
    x >= -margin && y >= -margin && x <= width + margin && y <= height + margin;

  const drawRingAndPlanets = (
    ctx: CanvasRenderingContext2D,
    progress: number,
    elapsedMs: number,
  ) => {
    const radius = getRadius(progress);
    /* Everything fades in as the aperture leaves the control, so nothing
       pops on. Nothing fades out: each part leaves by crossing the far
       side of the screen. */
    const presence = Math.min(1, progress * 10);

    if (presence <= 0) {
      return;
    }

    /* The planet layers and their dotted orbits go down first, so the ring
       and its ripples always sit on top of them. Dots sit at fixed angles:
       as an orbit grows, the gaps between its dots widen until a new dot
       fits halfway between each pair, so dots only ever fly straight
       outward or appear; none slides along. */
    const seconds = elapsedMs / 1000;

    layers.forEach((layer, layerIndex) => {
      const orbitRadius = radius * (1 + layer.leadShare) + layer.leadPx;
      const planetSize = step * (layer.radiusSteps + 1);

      /* A layer fades in once its orbit is large enough for its planets to
         sit well apart. An inner layer therefore never pops on as a tight
         cluster beside the control; it grows in as the aperture makes room. */
      const roomyRadius = Math.max(
        planetSize * 2,
        (layer.count * planetSize * tuning.planetSpacingInSizes) /
          (Math.PI * 2),
      );
      const layerPresence =
        presence * clamp01((orbitRadius - roomyRadius) / tuning.layerFadeInPx);

      if (layerPresence <= 0) {
        return;
      }

      // Use an exact number of evenly spaced spokes. Fade in only the
      // odd spokes as spacing doubles, keeping existing dots on course.
      const divisions = Math.max(
        1,
        (2 * Math.PI * orbitRadius) / tuning.dotSpacingPx,
      );
      const count = 2 ** Math.floor(Math.log2(divisions));
      const subdots = smoothstep(divisions / count - 1);
      ctx.fillStyle = layer.orbitColor;

      for (let i = 0; i < count * 2; i++) {
        const angle = (Math.PI * i) / count;
        ctx.globalAlpha =
          layer.orbitAlpha * layerPresence * (i % 2 === 0 ? 1 : subdots);
        const x = seed.x + Math.cos(angle) * orbitRadius;
        const y = seed.y + Math.sin(angle) * orbitRadius;

        if (isOnScreen(x, y, step)) {
          ctx.fillRect(
            Math.round(x / step) * step - step * 0.5,
            Math.round(y / step) * step - step * 0.5,
            step,
            step,
          );
        }
      }

      /* The planets are solid, like the scene's sprites, and turn with the ring. */
      ctx.globalAlpha = layerPresence;

      for (let planet = 0; planet < layer.count; planet += 1) {
        const angle =
          layer.phase +
          (planet / layer.count + seconds * layer.turnsPerSecond) * Math.PI * 2;
        const centerX =
          Math.round((seed.x + Math.cos(angle) * orbitRadius) / step) * step;
        const centerY =
          Math.round((seed.y + Math.sin(angle) * orbitRadius) / step) * step;

        if (!isOnScreen(centerX, centerY, planetSize)) {
          continue;
        }

        const [litColor, shadowColor] =
          tuning.planetColors[
            (layerIndex * 3 + planet) % tuning.planetColors.length
          ];
        // The moving rim lights the side of each satellite facing it.
        const direction = layer.leadPx > 0 ? -1 : 1;
        const lightX = direction * Math.cos(angle),
          lightY = direction * Math.sin(angle);
        const highlightX = Math.round(lightX * layer.radiusSteps * 0.64);
        const highlightY = Math.round(lightY * layer.radiusSteps * 0.64);

        for (const [offsetX, offsetY] of layer.cells) {
          ctx.fillStyle =
            layer.radiusSteps > 1 &&
            offsetX === highlightX &&
            offsetY === highlightY
              ? tuning.planetHighlightColor
              : offsetX * lightX + offsetY * lightY >= -0.22 * layer.radiusSteps
                ? litColor
                : shadowColor;
          ctx.fillRect(
            centerX + offsetX * step - step * 0.5,
            centerY + offsetY * step - step * 0.5,
            step,
            step,
          );
        }
      }
    });

    // The ripples on both sides of the ring.
    for (const ripple of tuning.ripples) {
      ctx.globalAlpha = ripple.alpha * presence;
      drawRingRow(
        ctx,
        radius + ripple.offsetSteps * step,
        ripple.color,
        ripple.dither ? "rgba(0, 0, 0, 0)" : null,
      );
    }

    /* The ring itself. It turns solid twice as fast as everything else
       fades in, so nothing shows through it. */
    ctx.globalAlpha = tuning.ring.alpha * Math.min(1, presence * 2);
    ringRows.forEach((ringRow, rowIndex) => {
      drawRingRow(
        ctx,
        radius + (ringInnerSteps + rowIndex) * step,
        ringRow.color,
        "dither" in ringRow ? ringRow.dither : null,
      );
    });

    ctx.globalAlpha = 1;
  };

  return {
    width,
    height,
    coverDurationMs: tuning.coverDurationMs,
    clearDurationMs: tuning.clearDurationMs,
    fillCovered(ctx, progress) {
      traceAperture(ctx, getRadius(progress));
      ctx.fill();
    },
    renderCoverDetail: drawRingAndPlanets,
    animatesHold: false,
    renderHold() {},
    erase(still, progress) {
      if (eraseGlyphs) return eraseGlyphs(still, getRadius(progress));
      still.save();
      still.globalCompositeOperation = "destination-out";
      still.fillStyle = "#000000";
      traceAperture(still, getRadius(progress));
      still.fill();
      still.restore();
    },
    renderClear: drawRingAndPlanets,
  };
}

/* The cover that opens when the site first loads. It is not a render-mode
   transition: there is no outgoing scene, only the solid startup cover, and
   it opens with a plain round aperture. */
export function createStartupFront(
  width: number,
  height: number,
  seed: SeedPoint,
): TransitionFront {
  const maxRadius = getFarthestCornerDistance(width, height, seed) + 2;

  return {
    width,
    height,
    coverDurationMs: 0,
    clearDurationMs: STARTUP_REVEAL.durationMs,
    fillCovered() {},
    renderCoverDetail() {},
    animatesHold: false,
    renderHold() {},
    erase(still, progress) {
      still.save();
      still.globalCompositeOperation = "destination-out";
      still.fillStyle = "#000000";
      still.beginPath();
      still.arc(
        seed.x,
        seed.y,
        maxRadius * easeOutCubic(progress),
        0,
        Math.PI * 2,
      );
      still.fill();
      still.restore();
    },
    renderClear() {},
  };
}

export function createTransitionFront(
  targetMode: BackgroundMode,
  width: number,
  height: number,
  seed: SeedPoint,
  pixelRatio: number,
  outgoingGrid?: AsciiGrid,
): TransitionFront {
  if (targetMode === "ascii") {
    return createAsciiFront(width, height, seed, pixelRatio);
  }

  return targetMode === "3d"
    ? createIrisFront(width, height, seed, outgoingGrid)
    : createDiamondFront(width, height, seed, outgoingGrid);
}

import { useEffect, useLayoutEffect, useRef } from "react";
import { CHAR_DPR, getAsciiGrid } from "../utility/ascii-grid";
import { COLOR_PALETTE_STR } from "../theme/colors";
import { useBackgroundMode } from "./background-mode-core";
import {
  captureSceneStill,
  getSceneCanvasPlacement,
  type SceneStill,
} from "./scene-snapshot";
import {
  createStartupFront,
  createTransitionFront,
  SUPPORTS_TRANSITION_TINT,
  TRANSITION_GRADE,
  type TransitionFront,
} from "./transition-fronts";
import type { BackgroundMode } from "./background-mode-core";
import "./background-mode.css";

interface CanvasFit {
  height: number;
  pixelRatio: number;
  width: number;
}

/* Sizes the overlay's bitmap. Use CHAR's resolution in either direction so the
   overlay and its destination agree. Keep the ratio across phase changes
   so switching renderers does not clear the bitmap. */
function fitCanvas(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  matchChar = false,
): CanvasFit {
  let pixelRatio = Number(canvas.dataset.pixelRatio);

  if (!(pixelRatio > 0)) {
    pixelRatio = matchChar
      ? Math.max(CHAR_DPR[0], Math.min(window.devicePixelRatio, CHAR_DPR[1]))
      : (getSceneCanvasPlacement()?.pixelRatio ??
        Math.min(window.devicePixelRatio || 1, 2));
    canvas.dataset.pixelRatio = String(pixelRatio);
  }

  const width = window.innerWidth;
  const height = window.innerHeight;
  const round = matchChar ? Math.floor : Math.round;
  const pixelWidth = Math.max(1, round(width * pixelRatio));
  const pixelHeight = Math.max(1, round(height * pixelRatio));

  /* Assigning either canvas dimension clears its bitmap, even when the value
     is unchanged. Preserve the drawn frame across React phase handoffs. */
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);

  return { height, pixelRatio, width };
}

/* Builds the picture the overlay holds while the scenes are swapped: the
   resting outgoing scene, graded exactly as the cover beat left it (tinted,
   then veiled). Without a capture (startup, or a scene that could not be
   copied) it is the plain background colour, which is the old solid cover.
   The returned context draws in CSS pixels, so a front can erase from it
   directly. */
function createStill(
  canvas: HTMLCanvasElement,
  pixelRatio: number,
  capture: SceneStill | null,
  veilAlpha: number,
) {
  const stillCanvas = document.createElement("canvas");

  stillCanvas.width = canvas.width;
  stillCanvas.height = canvas.height;

  const still = stillCanvas.getContext("2d");

  if (!still) {
    return null;
  }

  const width = stillCanvas.width / pixelRatio;
  const height = stillCanvas.height / pixelRatio;

  still.fillStyle = COLOR_PALETTE_STR.background;
  still.fillRect(0, 0, stillCanvas.width, stillCanvas.height);
  still.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);

  if (capture) {
    const { placement } = capture;

    still.drawImage(
      capture.image,
      placement.left,
      placement.top,
      placement.width,
      placement.height,
    );

    if (SUPPORTS_TRANSITION_TINT) {
      still.globalCompositeOperation = "color";
      still.globalAlpha = TRANSITION_GRADE.tintAlpha;
      still.fillStyle = TRANSITION_GRADE.tintColor;
      still.fillRect(0, 0, width, height);
      still.globalCompositeOperation = "source-over";
    }

    still.globalAlpha = veilAlpha;
    still.fillStyle = TRANSITION_GRADE.veilColor;
    still.fillRect(0, 0, width, height);
    still.globalAlpha = 1;
  }

  return still;
}

/* What one transition carries from phase to phase. The effect below is torn
   down and rebuilt on every phase change, so this lives in a ref. */
interface TransitionRuntime {
  front: TransitionFront | null;
  frontMode: BackgroundMode | "startup" | null;
  leavingChar: boolean;
  startedAt: number | null;
  still: CanvasRenderingContext2D | null;
}

/* Full-screen canvas that carries a render-mode change. See
   `transition-fronts.ts` for the three beats and each destination's look. */
export default function DiamondTransitionOverlay() {
  const {
    isInitialRevealComplete,
    notifyCleared,
    notifyCovered,
    phase,
    seedPoint,
    targetMode,
    visualMode,
  } = useBackgroundMode();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tintCanvasRef = useRef<HTMLCanvasElement>(null);
  const runtimeRef = useRef<TransitionRuntime>({
    front: null,
    frontMode: null,
    startedAt: null,
    leavingChar: false,
    still: null,
  });

  /* Paint the startup cover before the browser can present the React tree.
     The CSS background is a pre-canvas fallback; this bitmap fill is what the
     opening aperture cuts through. Repeating it for the clearing commit
     prevents a transparent frame between phases. */
  useLayoutEffect(() => {
    if (isInitialRevealComplete || phase === "idle") {
      return;
    }

    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");

    if (!canvas || !ctx) {
      return;
    }

    const { height, width } = fitCanvas(canvas, ctx);

    ctx.fillStyle = COLOR_PALETTE_STR.background;
    ctx.fillRect(0, 0, width, height);
  }, [isInitialRevealComplete, phase]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const runtime = runtimeRef.current;

    if (!canvas || phase === "idle") {
      runtime.front = null;
      runtime.frontMode = null;
      runtime.startedAt = null;
      runtime.still = null;
      return;
    }

    const ctx = canvas.getContext("2d");

    if (!ctx) {
      /* No 2D context: never strand the state machine. */
      if (phase === "covering") {
        notifyCovered();
      } else if (phase === "clearing") {
        notifyCleared();
      }
      return;
    }

    // Keep CHAR's pixel rounding through the swap. A one-pixel resize
    // on a fractional-DPR display would clear the captured frame.
    const starting = phase === "covering" || runtime.startedAt === null;
    if (starting) runtime.leavingChar = visualMode === "ascii";
    const matchChar = targetMode === "ascii" || runtime.leavingChar;
    let fit = fitCanvas(canvas, ctx, matchChar);
    /* The tint layer sits under this canvas and blends with the live scene.
       It is only painted during the cover beat; the still carries the same
       grade baked in, so the layer is emptied for the hold and the clear. */
    const tintCanvas = tintCanvasRef.current;
    const tint = SUPPORTS_TRANSITION_TINT
      ? (tintCanvas?.getContext("2d") ?? null)
      : null;
    const fitTint = () => {
      if (!tintCanvas || !tint) {
        return;
      }

      tintCanvas.width = canvas.width;
      tintCanvas.height = canvas.height;
      tint.setTransform(fit.pixelRatio, 0, 0, fit.pixelRatio, 0, 0);
    };

    fitTint();
    let animationFrame: number | null = null;
    let cancelCapture: (() => void) | null = null;
    const phaseStart = performance.now();

    if (starting) runtime.startedAt = phaseStart;

    /* Milliseconds since the transition began; keeps slow glyph pulses
       continuous across the three phases. */
    const getElapsed = (now: number) => now - (runtime.startedAt ?? phaseStart);

    /* The first reveal after load opens the startup cover; every later
       transition uses the front that belongs to its destination. */
    const frontMode = isInitialRevealComplete ? targetMode : "startup";

    const getFront = (rebuild = false) => {
      const existing = runtime.front;

      if (
        !rebuild &&
        existing &&
        runtime.frontMode === frontMode &&
        existing.width === fit.width &&
        existing.height === fit.height
      ) {
        return existing;
      }

      const seed = seedPoint ?? { x: fit.width, y: fit.height };
      const front =
        frontMode === "startup"
          ? createStartupFront(fit.width, fit.height, seed)
          : createTransitionFront(
              frontMode,
              fit.width,
              fit.height,
              seed,
              fit.pixelRatio,
              runtime.leavingChar
                ? getAsciiGrid(canvas.width, canvas.height, fit.pixelRatio)
                : undefined,
            );

      runtime.front = front;
      runtime.frontMode = frontMode;
      return front;
    };

    // Give CHAR's fine strokes more contrast over the departing scene.
    // The same grade must be baked into the still at the swap.
    const veilAlpha =
      targetMode === "ascii" ? 0.71 : TRANSITION_GRADE.veilAlpha;
    const getStill = () => {
      const existing = runtime.still;

      if (
        existing &&
        existing.canvas.width === canvas.width &&
        existing.canvas.height === canvas.height
      ) {
        return existing;
      }

      runtime.still = createStill(canvas, fit.pixelRatio, null, veilAlpha);
      return runtime.still;
    };

    const clearCanvas = () => {
      ctx.clearRect(0, 0, fit.width, fit.height);
    };

    const drawStill = () => {
      const still = getStill();

      if (!still) {
        ctx.fillStyle = COLOR_PALETTE_STR.background;
        ctx.fillRect(0, 0, fit.width, fit.height);
        return;
      }

      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(still.canvas, 0, 0);
      ctx.restore();
    };

    const renderHold = (front: TransitionFront, now: number) => {
      clearCanvas();
      drawStill();
      front.renderHold(ctx, getElapsed(now));
    };

    let front = getFront(phase === "covering");

    if (phase === "covering") {
      runtime.still = null;
    }

    const handleResize = () => {
      fit = fitCanvas(canvas, ctx, matchChar);
      fitTint();
      /* A resize invalidates both the front's geometry and the still. The
         rest of the transition runs over the plain background colour. */
      front = getFront(true);
      runtime.still = null;

      if (phase === "covered") {
        renderHold(front, performance.now());
      }
    };

    window.addEventListener("resize", handleResize);

    const stop = () => {
      window.removeEventListener("resize", handleResize);
      cancelCapture?.();

      if (animationFrame !== null) {
        cancelAnimationFrame(animationFrame);
      }
    };

    if (phase === "covered") {
      const renderCovered = (now: number) => {
        renderHold(front, now);

        /* A still with nothing moving on it is drawn once. */
        if (front.animatesHold) {
          animationFrame = requestAnimationFrame(renderCovered);
        }
      };

      animationFrame = requestAnimationFrame(renderCovered);
      return stop;
    }

    if (phase === "covering") {
      const renderCovering = (now: number) => {
        const progress = Math.min(
          1,
          Math.max(0, (now - phaseStart) / front.coverDurationMs),
        );

        if (tint) {
          tint.clearRect(0, 0, fit.width, fit.height);
          tint.fillStyle = TRANSITION_GRADE.tintColor;
          tint.globalAlpha = TRANSITION_GRADE.tintAlpha;
          front.fillCovered(tint, progress);
          tint.globalAlpha = 1;
        }

        clearCanvas();
        ctx.fillStyle = TRANSITION_GRADE.veilColor;
        ctx.globalAlpha = veilAlpha;
        front.fillCovered(ctx, progress);
        ctx.globalAlpha = 1;
        front.renderCoverDetail(ctx, progress, getElapsed(now));

        if (progress >= 1) {
          /* The scene is at rest and fully dimmed. Copy it, show the copy,
             and only then let the scenes be swapped underneath. Stop here:
             a queued cover frame could overwrite the opaque still with a
             translucent veil while the renderer changes resolution. */
          cancelCapture = captureSceneStill((capture) => {
            cancelCapture = null;
            runtime.still = createStill(
              canvas,
              fit.pixelRatio,
              capture,
              veilAlpha,
            );
            renderHold(front, performance.now());
            tint?.clearRect(0, 0, fit.width, fit.height);
            notifyCovered();
          });
          return;
        }

        animationFrame = requestAnimationFrame(renderCovering);
      };

      animationFrame = requestAnimationFrame(renderCovering);
      return stop;
    }

    const renderClearing = (now: number) => {
      const progress = Math.min(
        1,
        Math.max(0, (now - phaseStart) / front.clearDurationMs),
      );
      const still = getStill();

      if (still) {
        front.erase(still, progress);
      }

      clearCanvas();
      drawStill();
      front.renderClear(ctx, progress, getElapsed(now));

      if (progress >= 1 || !still) {
        clearCanvas();
        notifyCleared();
        return;
      }

      animationFrame = requestAnimationFrame(renderClearing);
    };

    animationFrame = requestAnimationFrame(renderClearing);
    return stop;
  }, [
    isInitialRevealComplete,
    notifyCleared,
    notifyCovered,
    phase,
    seedPoint,
    targetMode,
    visualMode,
  ]);

  if (phase === "idle") {
    return null;
  }

  return (
    <>
      <canvas
        aria-hidden="true"
        className="bg-transition-tint"
        ref={tintCanvasRef}
      />
      <canvas
        aria-hidden="true"
        className="bg-transition-overlay"
        data-phase={phase}
        data-startup={!isInitialRevealComplete ? "true" : undefined}
        data-target-mode={targetMode}
        ref={canvasRef}
      />
    </>
  );
}

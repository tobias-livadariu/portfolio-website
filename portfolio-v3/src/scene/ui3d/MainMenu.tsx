import { useLayoutEffect, useRef, useState } from "react";
import { useThree } from "@react-three/fiber";
import { useFont } from "@react-three/drei";
import type { Group } from "three";
import useTopLeftPosition from "../hooks/useTopLeftPosition";
import {
  CAMERA_PROPS,
  getTwoDimensionalVisibleHeight,
  getTwoDimensionalWorldPerPixel,
} from "../canvas.constants";
import {
  LAYOUT,
  MODE_MENU_LAYOUT,
  getMainMenuLayout,
  UI_HALO,
} from "./main-menu.constants";
import { useAnimatedMainMenuRotation } from "./hooks/useMainMenuAnimation";
import getCameraFacingRotation from "./utils/getCameraFacingRotation";
import Title from "./Title.tsx";
import HorizontalDottedLine from "./HorizontalDottedLine.tsx";
import Nav from "./Nav.tsx";
import { useBackgroundMode } from "../../background/background-mode-core";
import { THREE_FONTS } from "../../theme/fonts";

/* The title and the nav suspend on different typefaces, and Text3D only asks
   for a font when it renders, so the second request used to wait for the
   first to resolve. Starting both as soon as this module evaluates lets them
   download together; index.html preloads them even earlier. */
useFont.preload(THREE_FONTS.pressStart2p);
useFont.preload(THREE_FONTS.pixelEmulator);

function useRenderRailCorner() {
  const [corner, setCorner] = useState<{ left: number; top: number } | null>(
    null,
  );
  useLayoutEffect(() => {
    const anchor = document.querySelector<HTMLElement>(
      ".bg-mode-switch-anchor",
    );
    if (!anchor) return;
    // The anchor translates up by its own height. Layout offsets stay fixed
    // while the page scrolls or the rail slides out during a mode change.
    const measure = () => {
      const left = anchor.offsetLeft;
      const top = anchor.offsetTop - anchor.offsetHeight;
      setCorner((old) =>
        old?.left === left && old.top === top ? old : { left, top },
      );
    };
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(anchor);
    if (anchor.offsetParent) observer.observe(anchor.offsetParent);
    return () => observer.disconnect();
  }, []);
  return corner;
}

export default function MainMenu() {
  const { visualMode } = useBackgroundMode();
  const menuRef = useRef<Group>(null);
  const { camera, size, viewport } = useThree();
  const rail = useRenderRailCorner();
  const {
    flat: twoDimensionalLayout,
    perspective,
    troughRotation,
  } = getMainMenuLayout(size.width, size.height, rail);

  const visibleViewport = viewport.getCurrentViewport(
    camera,
    [CAMERA_PROPS.position[0], CAMERA_PROPS.position[1], LAYOUT.z],
    size,
  );
  // Give the render selector room for camera drift and the rotating
  // separator. Keep CHAR centred wherever both lower corners are clear.
  const unit = visibleViewport.height / Math.max(1, size.height);
  const gap = Math.max(16 * unit, visibleViewport.height * 0.055);
  const beside = rail ? rail.left * unit - gap : Infinity;
  const above = rail ? rail.top * unit - gap : Infinity;
  const fitBeside = (beside - gap) / MODE_MENU_LAYOUT.localWidth;
  const fitAbove = (above - gap) / MODE_MENU_LAYOUT.localHeight;
  const asciiScale = Math.min(
    Math.max(0.01, fitBeside, fitAbove),
    (visibleViewport.width * (1 - MODE_MENU_LAYOUT.asciiMarginRatioX * 2)) /
      MODE_MENU_LAYOUT.localWidth,
    (visibleViewport.height * (1 - MODE_MENU_LAYOUT.asciiMarginRatioY * 2)) /
      MODE_MENU_LAYOUT.localHeight,
  );
  const twoDimensionalScale = twoDimensionalLayout.menuScale;
  /* Derive the orthographic bounds directly instead of reading camera.zoom
     during the same resize commit in which SceneCamera updates it. This keeps
     2D placement deterministic when switching modes or resizing quickly. */
  const twoDimensionalVisibleHeight = getTwoDimensionalVisibleHeight();
  const twoDimensionalVisibleWidth =
    twoDimensionalVisibleHeight * (size.width / Math.max(1, size.height));
  const twoDimensionalWorldPerPixel = getTwoDimensionalWorldPerPixel(
    size.height,
  );
  const scale =
    visualMode === "ascii"
      ? asciiScale
      : visualMode === "2d"
        ? twoDimensionalScale
        : perspective.scale;

  const topLeftPosition = useTopLeftPosition({
    cameraPosition: CAMERA_PROPS.position,
    marginX: perspective.marginX,
    marginY: perspective.marginY,
    z: LAYOUT.z,
  });
  const asciiMenuWidth = MODE_MENU_LAYOUT.localWidth * asciiScale;
  const asciiMenuHeight = MODE_MENU_LAYOUT.localHeight * asciiScale;
  const asciiCenteredTopWhitespace = Math.max(
    0,
    (visibleViewport.height - asciiMenuHeight) / 2,
  );
  const asciiHorizontalSideWhitespace = Math.max(
    0,
    (visibleViewport.width - asciiMenuWidth) / 2,
  );
  const asciiMinimumTopWhitespace =
    (MODE_MENU_LAYOUT.asciiMinimumTopWhitespacePx / Math.max(1, size.height)) *
    visibleViewport.height;
  const asciiTopWhitespace = Math.min(
    asciiCenteredTopWhitespace,
    Math.max(
      asciiMinimumTopWhitespace,
      asciiHorizontalSideWhitespace *
        MODE_MENU_LAYOUT.asciiTopWhitespaceSideGapMultiplier,
    ),
  );
  const overlapX = asciiHorizontalSideWhitespace + asciiMenuWidth - beside;
  const overlapY = asciiTopWhitespace + asciiMenuHeight - above;
  const intersects = overlapX > 0 && overlapY > 0;
  const shiftLeft = intersects && fitBeside >= fitAbove ? overlapX : 0;
  const shiftUp = intersects && fitBeside < fitAbove ? overlapY : 0;
  const twoDimensionalMarginLeft =
    twoDimensionalLayout.marginLeftPx * twoDimensionalWorldPerPixel;
  const twoDimensionalMarginTop =
    twoDimensionalLayout.marginTopPx * twoDimensionalWorldPerPixel;
  const twoDimensionalMenuPosition = [
    CAMERA_PROPS.position[0] -
      twoDimensionalVisibleWidth / 2 +
      twoDimensionalMarginLeft -
      MODE_MENU_LAYOUT.localLeftX * twoDimensionalScale,
    CAMERA_PROPS.position[1] +
      twoDimensionalVisibleHeight / 2 -
      twoDimensionalMarginTop -
      MODE_MENU_LAYOUT.localTopY * twoDimensionalScale,
    LAYOUT.z,
  ] as const;
  const menuPosition =
    visualMode === "ascii"
      ? ([
          CAMERA_PROPS.position[0] -
            MODE_MENU_LAYOUT.localCenterX * scale -
            shiftLeft,
          CAMERA_PROPS.position[1] +
            visibleViewport.height / 2 -
            asciiTopWhitespace +
            shiftUp -
            MODE_MENU_LAYOUT.localTopY * scale,
          LAYOUT.z,
        ] as const)
      : visualMode === "2d"
        ? twoDimensionalMenuPosition
        : topLeftPosition;
  const rotationFocusPosition = [
    menuPosition[0] + LAYOUT.rotationFocusOffset[0] * scale,
    menuPosition[1] + LAYOUT.rotationFocusOffset[1] * scale,
    menuPosition[2] + LAYOUT.rotationFocusOffset[2] * scale,
  ] as const;
  const cameraFacingPeakRotation = getCameraFacingRotation(
    rotationFocusPosition,
    CAMERA_PROPS.position,
  );

  useAnimatedMainMenuRotation(
    menuRef,
    troughRotation,
    cameraFacingPeakRotation,
    visualMode !== "2d",
  );

  return (
    <group
      ref={menuRef}
      name={UI_HALO.rootName}
      position={menuPosition}
      rotation={visualMode === "2d" ? [0, 0, 0] : troughRotation}
      scale={scale}
    >
      <Title offset={[0, 0, 0]} />
      <HorizontalDottedLine
        startOffset={LAYOUT.upperSeparatorStartOffset}
        endOffset={LAYOUT.upperSeparatorEndOffset}
        animationIndex={LAYOUT.upperSeparatorAnimationIndex}
      />
      <Nav />
      <HorizontalDottedLine
        startOffset={LAYOUT.lowerSeparatorStartOffset}
        endOffset={LAYOUT.lowerSeparatorEndOffset}
        animationIndex={LAYOUT.lowerSeparatorAnimationIndex}
      />
    </group>
  );
}

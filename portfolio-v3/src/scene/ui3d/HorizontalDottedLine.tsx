import { getSceneElapsedSeconds } from "../scene-time";
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { BoxGeometry, MeshStandardMaterial, type Mesh } from "three";
import type { ReadonlyVec3 } from "../../types/geometry";
import { COLOR_PALETTE_STR } from "../../theme/colors";
import { useBackgroundMode } from "../../background/background-mode-core";
import { ASCII_MENU, LAYOUT, UI_HALO } from "./main-menu.constants";
import {
  getAnimatedMenuYOffset,
  getAnimatedSeparatorDotYOffset,
  getSeparatorSegmentSize,
} from "./hooks/useMainMenuAnimation";

interface Props {
  startOffset: ReadonlyVec3;
  endOffset: ReadonlyVec3;
  animationIndex: number;
}

// Each separator dot historically created its own BoxGeometry and material.
// Every face has the same appearance, so one material also lets
// Three draw the cube without issuing a separate draw for each geometry group.
// The only per-dot difference is its transform and halo radius.
const SEGMENT_GEOMETRY = new BoxGeometry(1, 1, 1);

const SEGMENT_MATERIAL = new MeshStandardMaterial({
  color: COLOR_PALETTE_STR.campfireAsh,
  roughness: 0.9,
});

export default function HorizontalDottedLine(props: Props) {
  const { startOffset, endOffset, animationIndex } = props;
  const { visualMode } = useBackgroundMode();
  const segmentRefs = useRef<Array<Mesh | null>>([]);
  const ascii = visualMode === "ascii";
  const count = ascii ? ASCII_MENU.dividerCount : LAYOUT.separatorSegmentCount;
  const lastIndex = count - 1;
  const segmentLayout = useMemo(
    () =>
      Array.from({ length: count }, (_, index) => {
        const progress = lastIndex === 0 ? 0 : index / lastIndex;
        return {
          position: [
            startOffset[0] + (endOffset[0] - startOffset[0]) * progress,
            startOffset[1] + (endOffset[1] - startOffset[1]) * progress,
            startOffset[2] + (endOffset[2] - startOffset[2]) * progress,
          ] as const,
          progress,
        };
      }),
    [count, endOffset, lastIndex, startOffset],
  );

  useFrame(() => {
    const elapsedSeconds = getSceneElapsedSeconds();
    const lineYOffset = getAnimatedMenuYOffset(animationIndex, elapsedSeconds);

    segmentRefs.current.forEach((segment, index) => {
      if (!segment) {
        return;
      }

      const { position, progress } = segmentLayout[index];
      const dotYOffset = getAnimatedSeparatorDotYOffset(
        progress,
        elapsedSeconds,
      );

      segment.position.y =
        position[1] +
        lineYOffset +
        (ascii ? dotYOffset * ASCII_MENU.dividerWaveScale : dotYOffset);
    });
  });

  return (
    <group>
      {segmentLayout.map(({ position, progress }, index) => {
        const segmentSize = getSeparatorSegmentSize(progress);
        const haloRadiusScale = segmentSize / LAYOUT.separatorMaxSegmentSize;

        return (
          <mesh
            key={index}
            ref={(segment) => {
              segmentRefs.current[index] = segment;
            }}
            geometry={SEGMENT_GEOMETRY}
            material={SEGMENT_MATERIAL}
            position={position}
            scale={
              ascii ? ASCII_MENU.dividerSizeBoost + segmentSize : segmentSize
            }
            userData={{
              asciiSeparator: ascii,
              [UI_HALO.radiusScaleUserDataKey]: haloRadiusScale,
            }}
          />
        );
      })}
    </group>
  );
}

import { useCallback, useRef, useState } from "react";
import { useCursor } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import type { ReadonlyVec3 } from "../../types/geometry";
import type { Group } from "three";
import { useModalController } from "../../modals/modal-context-core";
import type { ModalSectionKey } from "../../modals/modal.types";
import BlockyArrow from "./BlockyArrow";
import {
  ARROW_GEOMETRY,
  LAYOUT,
  NAV_HITBOX,
  TEXT_GEOMETRY,
  UI_HALO,
} from "./main-menu.constants";
import { useAnimatedMenuPosition } from "./hooks/useMainMenuAnimation";
import MenuText, { type TextBounds } from "./text/MenuText";
import { useLandingMenuFocus } from "../../landing/landing-menu-store";

interface Props {
  navKey: ModalSectionKey;
  label: string;
  offset: ReadonlyVec3;
  animationIndex: number;
}

export default function NavItem(props: Props) {
  const { navKey, label, offset, animationIndex } = props;
  const groupRef = useRef<Group>(null);
  const canvas = useThree((state) => state.gl.domElement);
  const { openSection } = useModalController();
  const [isHovered, setIsHovered] = useState(false);
  /* The page's HTML menu takes keyboard focus on this entry's behalf. While
     its button for this section has focus, the entry lights up exactly as it
     does under the mouse. */
  const hasKeyboardFocus = useLandingMenuFocus() === navKey;
  const isHighlighted = isHovered || hasKeyboardFocus;
  const [textBounds, setTextBounds] = useState<TextBounds | null>(null);
  const arrowWidth = ARROW_GEOMETRY.columnCount * ARROW_GEOMETRY.blockSize;
  const arrowHeight = ARROW_GEOMETRY.rowCount * ARROW_GEOMETRY.blockSize;
  const textCenterY = textBounds ? -textBounds.centerY : 0;
  const leftArrowX = textBounds
    ? LAYOUT.navTextCenterX -
      textBounds.width / 2 -
      ARROW_GEOMETRY.leftArrowMargin -
      arrowWidth / 2
    : LAYOUT.navTextCenterX;
  const rightArrowX = textBounds
    ? LAYOUT.navTextCenterX +
      textBounds.width / 2 +
      ARROW_GEOMETRY.rightArrowMargin +
      arrowWidth / 2
    : LAYOUT.navTextCenterX;
  const hitboxBounds = textBounds
    ? {
        centerX: (leftArrowX + rightArrowX) / 2,
        height:
          Math.max(textBounds.height, arrowHeight) + NAV_HITBOX.paddingY * 2,
        width: rightArrowX - leftArrowX + arrowWidth + NAV_HITBOX.paddingX * 2,
      }
    : null;

  const handleBoundsChange = useCallback((nextBounds: TextBounds) => {
    setTextBounds((previousBounds) => {
      if (
        previousBounds &&
        Math.abs(previousBounds.width - nextBounds.width) < 0.001 &&
        Math.abs(previousBounds.height - nextBounds.height) < 0.001 &&
        Math.abs(previousBounds.centerY - nextBounds.centerY) < 0.001
      ) {
        return previousBounds;
      }

      return nextBounds;
    });
  }, []);

  useAnimatedMenuPosition(groupRef, offset, animationIndex);
  // Leaving a 3D item should only reset the canvas cursor.
  useCursor(isHovered, "pointer", "auto", canvas);

  return (
    <group
      ref={groupRef}
      position={offset}
      onClick={(event) => {
        event.stopPropagation();
        openSection(navKey);
      }}
      onPointerOver={(event) => {
        event.stopPropagation();
        setIsHovered(true);
      }}
      onPointerOut={(event) => {
        event.stopPropagation();
        setIsHovered(false);
      }}
    >
      {hitboxBounds && (
        <mesh
          position={[hitboxBounds.centerX, 0, TEXT_GEOMETRY.height / 2]}
          userData={{ [UI_HALO.skipUserDataKey]: true }}
        >
          <boxGeometry
            args={[hitboxBounds.width, hitboxBounds.height, NAV_HITBOX.depth]}
          />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      )}
      {isHighlighted && textBounds && (
        <BlockyArrow offset={[leftArrowX, 0, 0]} flipped />
      )}
      <MenuText
        offset={[LAYOUT.navTextCenterX, textCenterY, 0]}
        size={TEXT_GEOMETRY.navItemSize}
        isHovered={isHighlighted}
        onBoundsChange={handleBoundsChange}
      >
        {label}
      </MenuText>
      {isHighlighted && textBounds && (
        <BlockyArrow offset={[rightArrowX, 0, 0]} />
      )}
    </group>
  );
}

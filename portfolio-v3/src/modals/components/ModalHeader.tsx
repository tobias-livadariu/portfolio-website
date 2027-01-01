import { memo } from "react";
import { modalHeaderArt } from "./modal-header-art.generated";
import { modalDividers } from "./ascii-divider-pattern";
import AsciiDivider from "./AsciiDivider";
import AsciiImage from "./AsciiImage";
import { STATIC_ASCII_PROFILES } from "./ascii-image-profiles";

interface SpriteConfig {
  alt: string;
  atlasKey: string;
  columns: number;
  flipX?: boolean;
  flipY?: boolean;
  imagePath: string;
  jsonPath: string;
  rotateQuarterTurns?: number;
  rows: number;
}

interface Props {
  title: keyof typeof modalHeaderArt;
  leftSprite: SpriteConfig;
  rightSprite: SpriteConfig;
}

// Extrude down and right on the same grid, skipping occupied face cells.
// Pale outline punctuation shouldn't cast a solid stroke.
function depthRow(row: string, above = "") {
  const solid = (g: string | undefined) => (g && !".' ".includes(g) ? g : "");
  return Array.from(
    { length: Math.max(row.length + 1, above.length + 2) },
    (_, x) =>
      row[x]?.trim()
        ? " "
        : solid(row[x - 1]) ||
          solid(above[x - 1]) ||
          solid(above[x - 2]) ||
          " ",
  )
    .join("")
    .trimEnd();
}

function Lettering({
  rows,
  size,
}: {
  rows: readonly string[];
  size: "wide" | "narrow";
}) {
  // A multiple of four keeps the title and both planets centered on whole columns.
  const width =
    4 * Math.ceil((Math.max(...rows.map((row) => row.length)) + 2) / 4);
  return (
    <pre
      style={{ width: `${width}ch` }}
      className={`modal-ascii-title-piece modal-ascii-title-${size}`}
    >
      {[...rows, ""].map((line, index) => (
        <span
          key={index}
          className="modal-ascii-title-line"
          data-depth={depthRow(line, rows[index - 1])}
        >
          {line}
        </span>
      ))}
    </pre>
  );
}

function ModalHeader({ title, leftSprite, rightSprite }: Props) {
  const art = modalHeaderArt[title];
  const divider = <AsciiDivider block={modalDividers[title]} />;
  return (
    <header className="modal-section-header">
      {divider}
      <div className="modal-section-title-row" aria-hidden="true">
        <AsciiImage
          className="modal-header-sprite"
          profile={STATIC_ASCII_PROFILES.modalHeaderPlanet}
          {...leftSprite}
        />
        <div className="modal-ascii-title">
          <Lettering rows={art.wide} size="wide" />
          <Lettering rows={art.narrow} size="narrow" />
        </div>
        <AsciiImage
          className="modal-header-sprite"
          profile={STATIC_ASCII_PROFILES.modalHeaderPlanet}
          {...rightSprite}
        />
      </div>
      {divider}
    </header>
  );
}
export default memo(ModalHeader);

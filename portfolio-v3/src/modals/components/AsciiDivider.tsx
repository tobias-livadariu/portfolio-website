import { memo, useCallback, useEffect, useRef, useState } from "react";
import { observeWithRaf } from "./observeWithRaf";

interface Props {
  block: readonly string[];
}

function AsciiDivider({ block }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLPreElement>(null);
  const [repeats, setRepeats] = useState(1);
  const updateLayout = useCallback(() => {
    const width = containerRef.current?.getBoundingClientRect().width;
    const pitch = measureRef.current?.getBoundingClientRect().width;
    if (!width || !pitch) return;

    // All motifs share the same pitch, including the space between links.
    const capacity = Math.floor(width / pitch);
    setRepeats(Math.max(1, Math.min(24, capacity - (capacity % 2))));
  }, []);

  useEffect(() => {
    updateLayout();

    const container = containerRef.current;

    if (!container) {
      return;
    }

    void document.fonts?.ready.then(updateLayout);

    return observeWithRaf(container, updateLayout);
  }, [updateLayout]);

  return (
    <div className="modal-ascii-divider" aria-hidden="true" ref={containerRef}>
      {Array.from({ length: repeats }, (_, index) => {
        const accent =
          index === 0 ||
          index === repeats - 1 ||
          Math.abs(index - (repeats - 1) / 2) <= 0.5;
        return (
          <pre
            ref={index === 0 ? measureRef : undefined}
            className="modal-ascii-divider-unit"
            data-accent={accent || undefined}
            key={index}
          >
            {block.map((line, lineIndex) => (
              <span className="modal-ascii-divider-line" key={lineIndex}>
                {line}
              </span>
            ))}
          </pre>
        );
      })}
    </div>
  );
}

export default memo(AsciiDivider);

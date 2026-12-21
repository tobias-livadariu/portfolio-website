import {
  Suspense,
  lazy,
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import type { CSSProperties } from "react";
import publicPath from "../../utility/public-path";
import ModalHeader from "../components/ModalHeader";
import Terminal from "../components/Terminal";
import { useModalController } from "../modal-context-core";
import preloadResumePdfViewer from "./preload-resume-pdf-viewer";
import {
  RESUME_ASCII_TITLE_PIECES,
  RESUME_DIVIDER,
  RESUME_DRIVE_ID,
  RESUME_PREVIEW_MARGIN,
  RESUME_SPRITE,
  RESUME_TERMINAL_CONTEXT,
} from "./resume.constants";

const RESUME_LEFT_SPRITE = {
  ...RESUME_SPRITE,
  alt: "Mirrored ASCII asteroid",
  flipX: true,
} as const;

const RESUME_RIGHT_SPRITE = {
  ...RESUME_SPRITE,
  alt: "ASCII asteroid",
} as const;

const OPEN_SRC = `https://drive.google.com/file/d/${RESUME_DRIVE_ID}/view`;
const DOWNLOAD_SRC = `https://drive.google.com/uc?export=download&id=${RESUME_DRIVE_ID}`;
const ResumePdfViewer = lazy(preloadResumePdfViewer);

function ProgressiveResumePdfViewer({ src }: { src: string }) {
  const { isOpen } = useModalController();
  const previewRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<"poster" | "loading" | "ready">(
    "poster",
  );
  const handlePdfReady = useCallback(() => setStatus("ready"), []);

  // Opening About shouldn't start a PDF worker. Keep the SVG during quick
  // trips past the résumé, then retain the viewer until the documents close.
  useEffect(() => {
    const preview = previewRef.current;
    if (!isOpen || !preview) return;

    let timer: number | undefined;
    const observer =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(([entry]) => {
            window.clearTimeout(timer);
            if (entry.isIntersecting) {
              timer = window.setTimeout(() => {
                observer?.disconnect();
                setStatus("loading");
              }, 160);
            }
          });
    observer?.observe(preview);
    return () => {
      window.clearTimeout(timer);
      observer?.disconnect();
      setStatus("poster");
    };
  }, [isOpen]);

  return (
    <div className="modal-resume-pdf-deferred" ref={previewRef}>
      <img
        alt=""
        aria-hidden="true"
        className="modal-resume-svg-poster"
        data-pdf-ready={status === "ready" ? "true" : undefined}
        src={publicPath("/resume.svg")}
      />
      {isOpen &&
      (status !== "poster" || typeof IntersectionObserver === "undefined") ? (
        <Suspense fallback={null}>
          <ResumePdfViewer onReady={handlePdfReady} src={src} />
        </Suspense>
      ) : null}
    </div>
  );
}

function ResumeOpenPanel() {
  return (
    <div
      className="modal-open-panel modal-resume-viewer"
      style={
        {
          "--modal-resume-preview-margin": RESUME_PREVIEW_MARGIN,
        } as CSSProperties
      }
    >
      <div className="modal-action-row">
        <a href={publicPath("/resume.pdf")} rel="noreferrer" target="_blank">
          [ OPEN PDF ]
        </a>
        <a href={DOWNLOAD_SRC}>[ DOWNLOAD PDF ]</a>
        <a href={OPEN_SRC} rel="noreferrer" target="_blank">
          [ OPEN IN GOOGLE DRIVE ]
        </a>
      </div>
      <div className="modal-resume-shell">
        <div className="modal-resume-document">
          <ProgressiveResumePdfViewer src={publicPath("/resume.pdf")} />
        </div>
      </div>
    </div>
  );
}

function ResumeModal() {
  return (
    <article className="modal-section-content">
      <ModalHeader
        dividerBlock={RESUME_DIVIDER}
        leftSprite={RESUME_LEFT_SPRITE}
        rightSprite={RESUME_RIGHT_SPRITE}
        titleGapFirstCh={3}
        titleGapSecondCh={1}
        titlePieces={RESUME_ASCII_TITLE_PIECES}
      />

      <Terminal
        context={RESUME_TERMINAL_CONTEXT}
        commands={[
          {
            command: "open resume.html",
            output: [
              {
                kind: "block",
                lineCount: 0,
                render: () => <ResumeOpenPanel />,
              },
            ],
          },
        ]}
      />
    </article>
  );
}

export default memo(ResumeModal);

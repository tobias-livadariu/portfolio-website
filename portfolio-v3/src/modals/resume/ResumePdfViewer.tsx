import { memo, useEffect, useRef } from "react";
import {
  AnnotationLayer,
  GlobalWorkerOptions,
  TextLayer,
  getDocument,
} from "pdfjs-dist";
import type {
  PDFDocumentLoadingTask,
  PDFDocumentProxy,
} from "pdfjs-dist/types/src/display/api";
import PdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import ResumeLinkService from "./resume-link-service";
/* The text-layer and link-layer rules from pdf.js's stylesheet; see
   scripts/extract-pdf-layer-styles.mjs. */
import "./pdf-layers.css";

GlobalWorkerOptions.workerSrc = PdfWorkerUrl;

// The SVG is the only visible page. PDF.js supplies selectable text and
// links, so starting the worker or resizing never replaces the artwork.
function ResumePdfViewer({ src }: { src: string }) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    let cancelled = false;
    let loadingTask: PDFDocumentLoadingTask | null = null;
    let pdf: PDFDocumentProxy | null = null;
    let lastRenderedWidth = 0;
    let isRendering = false;
    let pendingRender = false;

    /* pdf.js types this as its full viewer link service; the link layer only
       calls the handful of methods ResumeLinkService provides. */
    const linkService = new ResumeLinkService() as unknown as Parameters<
      AnnotationLayer["render"]
    >[0]["linkService"];

    const renderAll = async () => {
      if (isRendering) {
        pendingRender = true;
        return;
      }
      isRendering = true;

      try {
        const targetWidth = container.getBoundingClientRect().width;
        if (targetWidth <= 0 || targetWidth === lastRenderedWidth) {
          return;
        }

        if (!pdf) {
          loadingTask = getDocument({ url: src });
          pdf = await loadingTask.promise;
          if (cancelled) return;
        }

        container.replaceChildren();

        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
          const page = await pdf.getPage(pageNumber);
          if (cancelled) return;

          const baseViewport = page.getViewport({ scale: 1 });
          const scale = targetWidth / baseViewport.width;
          const viewport = page.getViewport({ scale });

          const pageEl = document.createElement("div");
          pageEl.className = "modal-resume-pdf-page";
          pageEl.style.width = `${viewport.width}px`;
          pageEl.style.height = `${viewport.height}px`;
          /* pdfjs sizes text/annotation layers via
             `round(down, var(--total-scale-factor) * <pageWidth>px, var(--scale-round-x))`
             in browsers that support CSS round(). Without ALL four custom
             properties set, the round() becomes invalid → layers collapse to
             zero → text selection misaligns and link <section> percentage
             boxes resolve to 0×0, making hyperlinks unclickable. This mirrors
             the `.pdfViewer .page` rule from pdf_viewer.css. */
          pageEl.style.setProperty("--scale-factor", String(scale));
          pageEl.style.setProperty("--user-unit", "1");
          pageEl.style.setProperty("--total-scale-factor", String(scale));
          pageEl.style.setProperty("--scale-round-x", "1px");
          pageEl.style.setProperty("--scale-round-y", "1px");
          container.appendChild(pageEl);

          const textLayerDiv = document.createElement("div");
          textLayerDiv.className = "textLayer";
          pageEl.appendChild(textLayerDiv);

          const textLayer = new TextLayer({
            textContentSource: page.streamTextContent(),
            container: textLayerDiv,
            viewport,
          });
          await textLayer.render();
          if (cancelled) return;

          const annotations = await page.getAnnotations({ intent: "display" });
          if (annotations.length > 0) {
            const annotationLayerDiv = document.createElement("div");
            annotationLayerDiv.className = "annotationLayer";
            pageEl.appendChild(annotationLayerDiv);

            const annotationLayer = new AnnotationLayer({
              div: annotationLayerDiv,
              accessibilityManager: null,
              annotationCanvasMap: null,
              annotationEditorUIManager: null,
              page,
              viewport: viewport.clone({ dontFlip: true }),
              structTreeLayer: null,
              commentManager: null,
              linkService,
              annotationStorage: pdf.annotationStorage,
            });
            await annotationLayer.render({
              annotations,
              div: annotationLayerDiv,
              page,
              viewport: viewport.clone({ dontFlip: true }),
              linkService,
              imageResourcesPath: "",
              renderForms: false,
              enableScripting: false,
              hasJSActions: false,
            });
          }
        }

        lastRenderedWidth = targetWidth;
      } catch (err) {
        if (!cancelled) {
          console.error("Could not load résumé selection and links:", err);
        }
      } finally {
        isRendering = false;
        if (pendingRender && !cancelled) {
          pendingRender = false;
          void renderAll();
        }
      }
    };

    const handleResize = () => {
      void renderAll();
    };
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(handleResize);

    if (observer) {
      observer.observe(container);
    } else {
      /* Older embedded web views may not expose ResizeObserver. Render once
         immediately and retain viewport-resize support instead of leaving the
         resume permanently stuck in its loading state. */
      handleResize();
      window.addEventListener("resize", handleResize);
    }

    return () => {
      cancelled = true;
      observer?.disconnect();
      window.removeEventListener("resize", handleResize);
      void loadingTask?.destroy();
    };
  }, [src]);

  return <div className="modal-resume-pdf-viewer" ref={containerRef} />;
}

export default memo(ResumePdfViewer);

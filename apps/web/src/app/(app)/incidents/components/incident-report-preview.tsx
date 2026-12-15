'use client';

import { UnifiedSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { useEffect, useRef, useState } from 'react';

const PAGE_SCALE = 1.5;

export function IncidentReportPreview({ blob }: { blob: Blob }) {
  const [document, setDocument] = useState<PDFDocumentProxy>();
  const [pageNumber, setPageNumber] = useState(1);
  const [renderedPage, setRenderedPage] = useState(0);
  const [failed, setFailed] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let closed = false;
    let loading: PDFDocumentLoadingTask | undefined;
    async function open() {
      const [pdfjs, data] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), blob.arrayBuffer()]);
      if (closed) return;
      // The legacy build polyfills Map.prototype.getOrInsertComputed, which the modern one calls and the
      // desktop shell's system WebKit lacks on older macOS. Promise.withResolvers is still required (Safari 17.4+).
      pdfjs.GlobalWorkerOptions.workerSrc = new URL(
        'pdfjs-dist/legacy/build/pdf.worker.min.mjs',
        import.meta.url,
      ).toString();
      loading = pdfjs.getDocument({ data, enableXfa: false });
      const opened = await loading.promise;
      if (!closed) setDocument(opened);
    }

    void open().catch(() => {
      if (!closed) setFailed(true);
    });
    return () => {
      closed = true;
      void loading?.destroy().catch(() => {});
    };
  }, [blob]);

  useEffect(() => {
    const currentCanvas = canvas.current;
    const canRenderPage = document != null && currentCanvas != null;
    if (!canRenderPage) return undefined;

    let closed = false;
    let rendering: RenderTask | undefined;
    async function renderPage(pdf: PDFDocumentProxy, surface: HTMLCanvasElement) {
      const page = await pdf.getPage(pageNumber);
      if (closed) return;
      const viewport = page.getViewport({ scale: PAGE_SCALE });
      surface.setAttribute('width', String(Math.ceil(viewport.width)));
      surface.setAttribute('height', String(Math.ceil(viewport.height)));
      rendering = page.render({ canvas: surface, viewport });
      await rendering.promise;
      if (!closed) setRenderedPage(pageNumber);
    }

    void renderPage(document, currentCanvas).catch(() => {
      if (!closed) setFailed(true);
    });
    return () => {
      closed = true;
      rendering?.cancel();
    };
  }, [document, pageNumber]);

  if (failed) {
    return (
      <p role="alert" className="text-ods-text-primary">
        Could not display the preview. Download the PDF to open it.
      </p>
    );
  }
  const pageCount = document?.numPages ?? 0;
  const loading = renderedPage !== pageNumber;
  return (
    <section aria-label="Insurance report PDF preview" aria-busy={loading}>
      <div className="flex h-[55vh] justify-center overflow-auto rounded-md border border-ods-border bg-ods-card">
        {!document && <UnifiedSkeleton className="h-full w-full" />}
        {document && (
          <canvas
            ref={canvas}
            role="img"
            aria-label={`PDF page ${pageNumber} of ${pageCount}`}
            className={`h-auto max-w-full self-start ${loading ? 'invisible' : ''}`}
          />
        )}
      </div>
      {pageCount > 1 && (
        <div className="mt-[var(--spacing-system-s)] flex items-center justify-between gap-[var(--spacing-system-s)]">
          <Button
            type="button"
            variant="outline"
            size="small"
            disabled={pageNumber === 1}
            onClick={() => setPageNumber(pageNumber - 1)}
          >
            Previous page
          </Button>
          <span aria-live="polite" className="text-ods-text-secondary text-h6">
            Page {pageNumber} of {pageCount}
          </span>
          <Button
            type="button"
            variant="outline"
            size="small"
            disabled={pageNumber === pageCount}
            onClick={() => setPageNumber(pageNumber + 1)}
          >
            Next page
          </Button>
        </div>
      )}
    </section>
  );
}

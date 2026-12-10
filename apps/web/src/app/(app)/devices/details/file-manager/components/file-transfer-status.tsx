'use client';

import { Button, Progress } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { FileTransferProgress } from '@/lib/meshcentral/file-manager-types';

const CARD = 'w-full rounded-lg border border-ods-border bg-ods-card p-[var(--spacing-system-mf)] shadow-lg';
const CLOSE = 'h-6 w-6 p-0 text-ods-text-secondary hover:bg-ods-bg-hover hover:text-ods-text-primary';

interface FileTransferStatusProps {
  uploadProgress: FileTransferProgress | null;
  downloadProgress: FileTransferProgress | null;
  clipboard: { fileIds: string[]; operation: 'copy' | 'cut' } | null;
  onCancelUpload: () => void;
  onCancelDownload: () => void;
  onClearClipboard: () => void;
}

/**
 * The upload, download and clipboard cards, one stack in the bottom-right corner of what is in view of the page.
 *
 * Not `fixed` to the window: the composer docked under the page covered that corner (CU-17tkuw6e2d7). The page's
 * `<main>` ends at the dock's top edge, so this zero-height row, rendered after the page, sticks to `<main>`'s visible
 * bottom: above the dock, inside the page column beside an open chat, and in view when a short window scrolls the page.
 * z-30, the ODS level for a page's sticky bar, lifts it over the list; drawers, the composer sheet and modals cover it.
 */
export function FileTransferStatus({
  uploadProgress,
  downloadProgress,
  clipboard,
  onCancelUpload,
  onCancelDownload,
  onClearClipboard,
}: FileTransferStatusProps) {
  if (!uploadProgress && !downloadProgress && !clipboard) return null;

  return (
    <div data-file-transfer-status="" className="pointer-events-none sticky bottom-0 z-30 h-0">
      <div className="pointer-events-auto absolute bottom-[var(--spacing-system-l)] right-[var(--spacing-system-l)] flex w-80 max-w-[calc(100%-2*var(--spacing-system-l))] flex-col items-end gap-[var(--spacing-system-xs)]">
        {uploadProgress && (
          <div className={CARD}>
            <div className="mb-[var(--spacing-system-xsf)] flex items-center justify-between">
              <div className="text-ods-text-primary text-h6">
                {uploadProgress.phase === 'preparing' ? 'Preparing upload' : 'Uploading'}: {uploadProgress.file}
              </div>
              <Button
                variant="transparent"
                size="small-legacy"
                onClick={onCancelUpload}
                className={CLOSE}
                aria-label={`Cancel upload of ${uploadProgress.file}`}
              >
                x
              </Button>
            </div>
            <Progress
              value={uploadProgress.progress}
              className="h-2"
              indicatorClassName="bg-ods-accent"
              aria-label={`Upload of ${uploadProgress.file}`}
            />
            <div className="mt-[var(--spacing-system-xxs)] text-ods-text-secondary text-h6">
              {uploadProgress.progress}% complete
            </div>
          </div>
        )}

        {downloadProgress && (
          <div className={CARD}>
            <div className="mb-[var(--spacing-system-xsf)] flex items-center justify-between">
              <div className="text-ods-text-primary text-h6">Downloading: {downloadProgress.file}</div>
              <Button
                variant="transparent"
                size="small-legacy"
                onClick={onCancelDownload}
                className={CLOSE}
                aria-label={`Cancel download of ${downloadProgress.file}`}
              >
                x
              </Button>
            </div>
            <Progress
              value={downloadProgress.progress}
              className="h-2"
              indicatorClassName="bg-ods-accent"
              aria-label={`Download of ${downloadProgress.file}`}
            />
            <div className="mt-[var(--spacing-system-xxs)] text-ods-text-secondary text-h6">
              {downloadProgress.progress}% complete
            </div>
          </div>
        )}

        {clipboard && (
          <div className="rounded-lg border border-ods-border bg-ods-card p-[var(--spacing-system-sf)] shadow-lg">
            <div className="flex items-center gap-[var(--spacing-system-xsf)]">
              <div className="text-ods-text-primary text-h6">
                {clipboard.fileIds.length} item(s) {clipboard.operation === 'copy' ? 'copied' : 'cut'}
              </div>
              <Button
                variant="transparent"
                size="small-legacy"
                onClick={onClearClipboard}
                aria-label="Clear the copied items"
                className="h-5 w-5 p-0 text-ods-text-secondary hover:bg-ods-bg-hover hover:text-ods-text-primary"
              >
                x
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

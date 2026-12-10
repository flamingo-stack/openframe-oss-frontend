import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FileTransferProgress } from '@/lib/meshcentral/file-manager-types';
import { FileTransferStatus } from './file-transfer-status';

let container: HTMLDivElement;
let root: Root;

const progress = (file: string, value: number, extra: Partial<FileTransferProgress> = {}): FileTransferProgress => ({
  file,
  progress: value,
  bytesTransferred: value,
  totalBytes: 100,
  ...extra,
});

function renderStatus(props: Partial<Parameters<typeof FileTransferStatus>[0]>) {
  act(() =>
    root.render(
      <FileTransferStatus
        uploadProgress={null}
        downloadProgress={null}
        clipboard={null}
        onCancelUpload={() => {}}
        onCancelDownload={() => {}}
        onClearClipboard={() => {}}
        {...props}
      />,
    ),
  );
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('FileTransferStatus', () => {
  it('draws nothing while nothing is moving or copied', () => {
    renderStatus({});
    expect(container.innerHTML).toBe('');
  });

  // CU-17tkuw6e2d7: `fixed bottom-4 right-4` put the cards under the composer docked below the page.
  it('sticks to the bottom of the page in view instead of the window corner', () => {
    renderStatus({ uploadProgress: progress('report.pdf', 40, { type: 'upload' }) });

    const row = container.querySelector('[data-file-transfer-status]');
    expect(row?.className).toContain('sticky');
    expect(row?.className).toContain('bottom-0');
    expect(container.querySelector('.fixed')).toBeNull();
  });

  it('stacks the upload, download and clipboard cards, each readable', () => {
    renderStatus({
      uploadProgress: progress('report.pdf', 40, { type: 'upload' }),
      downloadProgress: progress('logs.zip', 70, { type: 'download' }),
      clipboard: { fileIds: ['/a.txt'], operation: 'copy' },
    });

    const stack = container.querySelector('[data-file-transfer-status] > div');
    expect(stack?.className).toContain('flex-col');
    expect(Array.from(stack?.children ?? []).map(card => card.textContent)).toEqual([
      expect.stringContaining('Uploading: report.pdf'),
      expect.stringContaining('Downloading: logs.zip'),
      expect.stringContaining('1 item(s) copied'),
    ]);
  });

  it('names each button and progress bar for screen readers', () => {
    renderStatus({
      uploadProgress: progress('report.pdf', 40, { type: 'upload' }),
      downloadProgress: progress('logs.zip', 70, { type: 'download' }),
      clipboard: { fileIds: ['/a.txt'], operation: 'copy' },
    });

    expect(Array.from(container.querySelectorAll('button')).map(b => b.getAttribute('aria-label'))).toEqual([
      'Cancel upload of report.pdf',
      'Cancel download of logs.zip',
      'Clear the copied items',
    ]);
    expect(
      Array.from(container.querySelectorAll('[role="progressbar"]')).map(bar => bar.getAttribute('aria-label')),
    ).toEqual(['Upload of report.pdf', 'Download of logs.zip']);
  });

  it('says the upload is being prepared while the file is hashed', () => {
    renderStatus({ uploadProgress: progress('report.pdf', 0, { type: 'upload', phase: 'preparing' }) });

    expect(container.textContent).toContain('Preparing upload: report.pdf');
    expect(container.textContent).toContain('0% complete');
  });
});

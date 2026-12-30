import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IncidentReportPreview } from './incident-report-preview';

const getDocument = vi.hoisted(() => vi.fn());

vi.mock('pdfjs-dist/legacy/build/pdf.mjs', () => ({ getDocument, GlobalWorkerOptions: {} }));

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  getDocument.mockReset();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('IncidentReportPreview', () => {
  it('draws its loading form in the PDF frame while there is no file yet, and opens nothing', async () => {
    await act(async () => root.render(<IncidentReportPreview />));

    const frame = container.querySelector('section[aria-label="Insurance report PDF preview"]');
    expect(frame?.querySelector('[role="status"]')?.getAttribute('aria-label')).toBe('Loading report preview');
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(getDocument).not.toHaveBeenCalled();
    expect(container.querySelector('nav[aria-label="pagination"]')).toBeNull();
  });

  it('turns the pages of the report with the shared pager, and leaves the address alone', async () => {
    const getPage = vi.fn(async () => ({
      getViewport: () => ({ width: 10, height: 10 }),
      render: () => ({ promise: Promise.resolve(), cancel: vi.fn() }),
    }));
    getDocument.mockReturnValue({ promise: Promise.resolve({ numPages: 3, getPage }), destroy: async () => {} });
    const blob = Object.assign(new Blob(['pdf']), { arrayBuffer: async () => new ArrayBuffer(3) });
    await act(async () => root.render(<IncidentReportPreview blob={blob} />));

    const page = (n: number) => container.querySelector<HTMLButtonElement>(`button[aria-label="Page ${n}"]`);
    await vi.waitFor(() => expect(page(3)).not.toBeNull());
    await act(async () => page(3)?.click());

    expect(getPage).toHaveBeenLastCalledWith(3);
    expect(container.querySelector('canvas')?.getAttribute('aria-label')).toBe('PDF page 3 of 3');
    expect(window.location.search).toBe('');
  });
});

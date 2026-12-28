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
  });
});

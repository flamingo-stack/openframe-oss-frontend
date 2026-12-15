import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INCIDENT_INSURANCE_PDF_FLAG } from '@/lib/feature-flags';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import { useInsuranceReportMenu } from '../hooks/use-insurance-report-menu';

const requestBlob = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => vi.fn());
const GROUP_ID = 'incident/one';
const REPORT_PATH = '/api/v1/incidents/incident%2Fone/insurance-report';
const SNAPSHOT_ID = '1'.repeat(64);
const REPLACEMENT_SNAPSHOT_ID = '2'.repeat(64);
const MENU_LABEL = 'Create Cyber Insurance Incident Report';
const DOWNLOAD_LABEL = 'Download PDF';
const RELOAD_LABEL = 'Reload preview';

vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({ useToast: () => ({ toast }) }));
vi.mock('@/lib/api-client', () => ({ apiClient: { requestBlob } }));
vi.mock('@/lib/platform', () => ({ isMobileShell: () => false }));
// Records what each preview instance was first drawn with: a PDF must never land in one that was showing another.
vi.mock('./incident-report-preview', async () => {
  const { useState } = await vi.importActual<{ useState: <S>(initial: () => S) => [S, unknown] }>('react');
  return {
    IncidentReportPreview: ({ blob }: { blob?: Blob }) => {
      const [mountedWith] = useState(() => (blob ? 'pdf' : 'loading'));
      return <div data-preview={blob ? 'pdf' : 'loading'} data-mounted-with={mountedWith} />;
    },
  };
});
vi.mock('@/app/components/shared/simple-modal', () => ({
  SimpleModal: ({ children, footer }: { children: ReactNode; footer: ReactNode }) => (
    <>
      {children}
      {footer}
    </>
  ),
}));

function ReportMenu({ onDownloaded }: { onDownloaded: (groupId: string) => void }) {
  const { menuActions, dialog } = useInsuranceReportMenu(GROUP_ID, onDownloaded);
  const reportAction = menuActions?.flatMap(group => group.items).find(item => item.id === 'insurance-report');
  return (
    <>
      {reportAction && (
        <button type="button" onClick={reportAction.onClick}>
          {reportAction.label}
        </button>
      )}
      {dialog}
    </>
  );
}

function reportResponse(snapshotId = SNAPSHOT_ID) {
  return {
    ok: true,
    status: 200,
    data: new Blob(['%PDF-fixture'], { type: 'application/pdf' }),
    headers: new Headers({ 'X-Incident-Report-Id': snapshotId }),
  };
}

let root: Root;
let container: HTMLDivElement;
let queryClient: QueryClient;
const onDownloaded = vi.fn();
const createObjectURL = vi.fn();

const previews = () =>
  [...container.querySelectorAll('[data-preview]')].map(
    item => `${item.getAttribute('data-preview')} (mounted ${item.getAttribute('data-mounted-with')})`,
  );

function reportButton(label: string) {
  return [...container.querySelectorAll('button')].find(button => button.textContent?.trim() === label);
}

async function clickReportButton(label: string) {
  const button = reportButton(label);
  expect(button).toBeDefined();
  await act(async () => button?.click());
}

function setReportFlag(enabled: boolean) {
  act(() => useFeatureFlagsStore.getState().setFlags([{ name: INCIDENT_INSURANCE_PDF_FLAG, enabled }]));
}

async function openReportPreview() {
  setReportFlag(true);
  await clickReportButton(MENU_LABEL);
  await vi.waitFor(() => expect(reportButton(DOWNLOAD_LABEL)?.disabled).toBe(false));
}

beforeEach(() => {
  requestBlob.mockReset();
  toast.mockReset();
  createObjectURL.mockReset();
  onDownloaded.mockClear();
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = createObjectURL;
    },
  );
  useFeatureFlagsStore.getState().reset();
  queryClient = new QueryClient();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <ReportMenu onDownloaded={onDownloaded} />
      </QueryClientProvider>,
    ),
  );
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  queryClient.clear();
  useFeatureFlagsStore.getState().reset();
  vi.unstubAllGlobals();
});

describe('incident insurance report flag', () => {
  it('hides the report until the flag is explicitly enabled', () => {
    expect(reportButton(MENU_LABEL)).toBeUndefined();
    act(() => useFeatureFlagsStore.getState().setFlags([]));
    expect(reportButton(MENU_LABEL)).toBeUndefined();
    setReportFlag(false);
    expect(reportButton(MENU_LABEL)).toBeUndefined();
    expect(reportButton(DOWNLOAD_LABEL)).toBeUndefined();
    expect(requestBlob).not.toHaveBeenCalled();

    setReportFlag(true);
    expect(reportButton(MENU_LABEL)).toBeDefined();
  });

  it('cancels the pending download when the flag is disabled even if re-enabled before the response', async () => {
    const pending = Promise.withResolvers<ReturnType<typeof reportResponse>>();
    requestBlob.mockResolvedValueOnce(reportResponse()).mockReturnValueOnce(pending.promise);
    await openReportPreview();
    await clickReportButton(DOWNLOAD_LABEL);
    expect(requestBlob).toHaveBeenLastCalledWith(`${REPORT_PATH}/${SNAPSHOT_ID}/download`, {
      method: 'POST',
      signal: expect.any(AbortSignal),
      timeoutMs: 0,
      headers: { Accept: 'application/pdf' },
    });

    setReportFlag(false);
    expect(reportButton(MENU_LABEL)).toBeUndefined();
    expect(reportButton(DOWNLOAD_LABEL)).toBeUndefined();
    expect(requestBlob.mock.lastCall?.[1]?.signal?.aborted).toBe(true);

    setReportFlag(true);
    expect(reportButton(MENU_LABEL)).toBeDefined();
    expect(reportButton(DOWNLOAD_LABEL)).toBeUndefined();
    await act(async () => pending.resolve(reportResponse()));
    await vi.waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(onDownloaded).not.toHaveBeenCalled();

    expect(requestBlob).toHaveBeenCalledTimes(2);
  });
});

describe('incident insurance report snapshot', () => {
  it('lets the preview draw its own loading form while the snapshot is read', async () => {
    const snapshot = Promise.withResolvers<ReturnType<typeof reportResponse>>();
    requestBlob.mockReturnValueOnce(snapshot.promise);
    setReportFlag(true);
    await clickReportButton(MENU_LABEL);

    expect(previews()).toEqual(['loading (mounted loading)']);
    await act(async () => snapshot.resolve(reportResponse()));
    await vi.waitFor(() => expect(previews()).toEqual(['pdf (mounted pdf)']));
  });

  it('lets the technician reload the preview when the snapshot has expired', async () => {
    const replacement = Promise.withResolvers<ReturnType<typeof reportResponse>>();
    requestBlob
      .mockResolvedValueOnce(reportResponse())
      .mockResolvedValueOnce({ ok: false, status: 404 })
      .mockReturnValueOnce(replacement.promise);

    await openReportPreview();
    await clickReportButton(DOWNLOAD_LABEL);
    await vi.waitFor(() => expect(reportButton(RELOAD_LABEL)).toBeDefined());
    expect(reportButton(DOWNLOAD_LABEL)).toBeUndefined();
    expect(createObjectURL).not.toHaveBeenCalled();

    await clickReportButton(RELOAD_LABEL);
    expect(requestBlob).toHaveBeenLastCalledWith(REPORT_PATH, expect.objectContaining({ method: 'GET' }));
    // The expired snapshot stays cached while the new one is read: a fresh preview waits instead of the old PDF.
    await vi.waitFor(() => expect(previews()).toEqual(['loading (mounted loading)']));
    await act(async () => replacement.resolve(reportResponse(REPLACEMENT_SNAPSHOT_ID)));
    await vi.waitFor(() => expect(reportButton(DOWNLOAD_LABEL)?.disabled).toBe(false));
    expect(previews()).toEqual(['pdf (mounted pdf)']);
  });

  it('saves the PDF under the server filename, confirms it and reports the download', async () => {
    requestBlob.mockResolvedValueOnce(reportResponse()).mockResolvedValueOnce({
      ...reportResponse(),
      headers: new Headers({
        'X-Incident-Report-Id': SNAPSHOT_ID,
        'Content-Disposition': 'attachment; filename="incident-one.pdf"',
      }),
    });
    createObjectURL.mockReturnValue('blob:report');
    const saved: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      saved.push(this.download);
    });
    try {
      await openReportPreview();
      await clickReportButton(DOWNLOAD_LABEL);

      await vi.waitFor(() => expect(onDownloaded).toHaveBeenCalledTimes(1));
      expect(requestBlob).toHaveBeenLastCalledWith(
        `${REPORT_PATH}/${SNAPSHOT_ID}/download`,
        expect.objectContaining({ method: 'POST' }),
      );
      expect(saved).toEqual(['incident-one.pdf']);
      expect(onDownloaded).toHaveBeenCalledWith(GROUP_ID);
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Report downloaded', variant: 'success' }));
    } finally {
      click.mockRestore();
    }
  });

  it.each([
    ['a body that is not a PDF', { data: new Blob(['<html>'], { type: 'text/html' }) }],
    ['an empty PDF', { data: new Blob([], { type: 'application/pdf' }) }],
    ['no snapshot id', { headers: new Headers() }],
    [
      'a snapshot id that is not 64 hex characters',
      { headers: new Headers({ 'X-Incident-Report-Id': 'Z'.repeat(64) }) },
    ],
  ])('refuses a preview with %s and offers to reload it', async (_case, override) => {
    requestBlob.mockResolvedValueOnce({ ...reportResponse(), ...override });
    setReportFlag(true);
    await clickReportButton(MENU_LABEL);

    await vi.waitFor(() =>
      expect(container.querySelector('[role="alert"]')?.textContent).toBe(
        'The server did not return a valid PDF report.',
      ),
    );
    expect(previews()).toEqual([]);
    expect(reportButton(RELOAD_LABEL)).toBeDefined();
    expect(reportButton(DOWNLOAD_LABEL)).toBeUndefined();
  });

  it('reports a snapshot mismatch without saving the PDF', async () => {
    requestBlob.mockResolvedValueOnce(reportResponse()).mockResolvedValueOnce(reportResponse(REPLACEMENT_SNAPSHOT_ID));

    await openReportPreview();
    await clickReportButton(DOWNLOAD_LABEL);

    await vi.waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ description: 'The server returned a different report snapshot.' }),
      ),
    );
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(onDownloaded).not.toHaveBeenCalled();
  });
});

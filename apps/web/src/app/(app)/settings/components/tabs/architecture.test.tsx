/**
 * RBAC (CU-17tkuw6b73x): Architecture is mounted until `/me` answers, then its layout takes it away from someone without
 * View on Settings. Its request goes with it, so its refusal never shows over the access message.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ArchitectureTab } from './architecture';

type Answer = { ok: boolean; status: number; data?: unknown; error?: string };

const api = vi.hoisted(() => ({
  post: vi.fn<(url: string, body?: unknown, options?: { signal?: AbortSignal }) => Promise<Answer>>(),
}));
vi.mock('@/lib/api-client', () => ({ apiClient: api }));
vi.mock('@/app/components/shared', () => ({ NO_ITEMS: [] }));
vi.mock('@/app/hooks/use-safe-back', () => ({ useSafeBack: () => () => {} }));
const toast = vi.hoisted(() => vi.fn());
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast, dismiss: vi.fn() }),
}));

let container: HTMLDivElement;
let root: Root;
let answer: (value: Answer) => void;

beforeEach(async () => {
  api.post.mockReturnValue(
    new Promise<Answer>(resolve => {
      answer = resolve;
    }),
  );
  container = document.createElement('div');
  root = createRoot(container);
  await act(async () => root.render(<ArchitectureTab />));
});

afterEach(() => {
  act(() => root.unmount());
  vi.clearAllMocks();
});

describe('ArchitectureTab', () => {
  it('draws the tools it reads', async () => {
    const tool = { id: '1', name: 'Fleet', description: 'MDM', layer: 'Devices', category: 'mdm', toolUrls: [] };
    await act(async () => answer({ ok: true, status: 200, data: { data: { integratedTools: { tools: [tool] } } } }));
    expect(container.textContent).toContain('Fleet');
    expect(toast).not.toHaveBeenCalled();
  });

  it('says that the tools could not be read while the page is there', async () => {
    await act(async () => answer({ ok: false, status: 500, error: 'Down' }));
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Error fetching tools', description: 'Down' }));
  });

  it('cancels its request with the page, and says nothing', async () => {
    const signal = api.post.mock.calls[0]?.[2]?.signal;
    expect(signal?.aborted).toBe(false);

    act(() => root.unmount());
    expect(signal?.aborted).toBe(true);

    await act(async () => answer({ ok: false, status: 0, error: 'Request aborted' }));
    expect(toast).not.toHaveBeenCalled();
    root = createRoot(container);
  });
});

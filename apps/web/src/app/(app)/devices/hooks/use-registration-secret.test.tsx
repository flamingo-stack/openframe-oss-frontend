/**
 * Pins the registration secret's read as the install command reads it (CU-17tkuw6e5x3): a failed request leaves no
 * key and an error, and a retry clears the error while it asks again, so the command goes back to loading until the
 * key arrives instead of staying refused for the life of the page.
 */

import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useRegistrationSecret } from './use-registration-secret';

type Answer = { ok: boolean; status: number; data?: { key?: string }; error?: string };

const api = vi.hoisted(() => ({ get: vi.fn<(url: string) => Promise<Answer>>() }));
vi.mock('@/lib/api-client', () => ({ apiClient: api }));
const toast = vi.hoisted(() => vi.fn());
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast, dismiss: vi.fn() }),
}));

let latest: ReturnType<typeof useRegistrationSecret> | undefined;
let root: Root | undefined;

function Probe() {
  const result = useRegistrationSecret();
  useEffect(() => {
    latest = result;
  });
  return null;
}

async function mount() {
  root = createRoot(document.createElement('div'));
  await act(async () => root?.render(<Probe />));
}

afterEach(() => {
  if (root) act(() => root?.unmount());
  root = undefined;
  latest = undefined;
  vi.clearAllMocks();
});

describe('useRegistrationSecret', () => {
  it('reads the active key on mount', async () => {
    api.get.mockResolvedValue({ ok: true, status: 200, data: { key: 'secret-1' } });
    await mount();
    expect(api.get).toHaveBeenCalledWith('/api/agent/registration-secret/active');
    expect(latest).toMatchObject({ initialKey: 'secret-1', error: null });
  });

  it('keeps no key and an error after a failed request, then a retry reads the key', async () => {
    api.get.mockResolvedValueOnce({ ok: false, status: 401, error: 'Unauthorized' });
    await mount();
    expect(latest).toMatchObject({ initialKey: '', error: 'Unauthorized' });
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Failed to load registration secret' }));

    let answer!: (value: Answer) => void;
    api.get.mockReturnValueOnce(
      new Promise<Answer>(resolve => {
        answer = resolve;
      }),
    );
    await act(async () => {
      void latest?.refetch();
    });
    // Asking again: no error, no key yet, so the command is back to loading.
    expect(latest).toMatchObject({ initialKey: '', error: null });

    await act(async () => answer({ ok: true, status: 200, data: { key: 'secret-2' } }));
    expect(latest).toMatchObject({ initialKey: 'secret-2', error: null });
  });
});

/**
 * Force Delete: one PATCH that marks the device DELETED, without the uninstall Delete waits for. A refused PATCH
 * changes nothing on the page and says why.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDeviceActions } from './use-device-actions';

const { spies } = vi.hoisted(() => ({
  spies: {
    patch: vi.fn(),
    toast: vi.fn<(options: Record<string, unknown>) => void>(),
    invalidate: vi.fn(),
    onSuccess: vi.fn(),
  },
}));

vi.mock('@/lib/api-client', () => ({ apiClient: { patch: spies.patch, post: vi.fn() } }));
vi.mock('../utils/query-keys', () => ({ invalidateDeviceQueries: spies.invalidate }));
// The real module carries a graphql tag, which needs the Relay babel plugin vitest does not run.
vi.mock('@/graphql/devices/update-device-nickname-mutation', () => ({ updateDeviceNicknameMutation: {} }));
vi.mock('react-relay', () => ({ useMutation: () => [vi.fn(), false] }));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast: spies.toast, dismiss: vi.fn() }),
}));

let container: HTMLDivElement;
let root: Root;
let actions: ReturnType<typeof useDeviceActions>;

function Harness() {
  const result = useDeviceActions({ onSuccess: spies.onSuccess });
  useEffect(() => {
    actions = result;
  });
  return null;
}

beforeEach(() => {
  vi.clearAllMocks();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <Harness />
      </QueryClientProvider>,
    ),
  );
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function forceDelete(): Promise<boolean> {
  let result = false;
  await act(async () => {
    result = await actions.forceDeleteDevice('machine-1', 'Reception 1');
  });
  return result;
}

describe('useDeviceActions forceDeleteDevice', () => {
  it('marks the device DELETED with one PATCH and says it was force deleted', async () => {
    spies.patch.mockResolvedValue({ ok: true, status: 204 });

    expect(await forceDelete()).toBe(true);

    expect(spies.patch).toHaveBeenCalledTimes(1);
    expect(spies.patch).toHaveBeenCalledWith('/api/devices/machine-1', { status: 'DELETED' });
    expect(spies.toast).toHaveBeenCalledWith({
      title: 'Device deleted',
      description: 'Reception 1 was force deleted. Its record stays in the archive, read-only.',
    });
    expect(spies.invalidate).toHaveBeenCalledTimes(1);
    expect(spies.onSuccess).toHaveBeenCalledTimes(1);
    expect(actions.isForceDeleting).toBe(false);
  });

  it('reports a refused PATCH with the server message and refreshes nothing', async () => {
    spies.patch.mockResolvedValue({ ok: false, status: 404, error: 'Device not found: machine-1' });

    expect(await forceDelete()).toBe(false);

    expect(spies.toast).toHaveBeenCalledWith({
      title: 'Force delete failed',
      description: 'Device not found: machine-1',
      variant: 'destructive',
    });
    expect(spies.invalidate).not.toHaveBeenCalled();
    expect(spies.onSuccess).not.toHaveBeenCalled();
    expect(actions.isForceDeleting).toBe(false);
  });
});

/**
 * Delete schedules the agent's uninstall; Force Delete is one PATCH that marks the device DELETED without waiting for
 * it. Each answers true only when its request went through, and a refused request changes nothing on the page and
 * says why.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDeviceActions } from './use-device-actions';

const { spies } = vi.hoisted(() => ({
  spies: {
    patch: vi.fn(),
    post: vi.fn(),
    toast: vi.fn<(options: Record<string, unknown>) => void>(),
    invalidate: vi.fn(),
    onSuccess: vi.fn(),
  },
}));

vi.mock('@/lib/api-client', () => ({ apiClient: { patch: spies.patch, post: spies.post } }));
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

async function deleteDevice(): Promise<boolean> {
  let result = false;
  await act(async () => {
    result = await actions.deleteDevice('machine-1', 'Reception 1');
  });
  return result;
}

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
      description: 'Reception 1 was force deleted. Its record stays in Trash, read-only.',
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

describe('useDeviceActions deleteDevice', () => {
  it('schedules the uninstall and says the device is deleted when it comes online', async () => {
    spies.post.mockResolvedValue({ ok: true, status: 200 });

    expect(await deleteDevice()).toBe(true);

    expect(spies.post).toHaveBeenCalledWith('/api/force/client/uninstall', { machineIds: ['machine-1'] });
    expect(spies.patch).not.toHaveBeenCalled();
    expect(spies.toast).toHaveBeenCalledWith({
      title: 'Device moved to Trash',
      description: 'Reception 1 is pending deletion. Its agents are uninstalled when the device comes online.',
    });
    expect(spies.invalidate).toHaveBeenCalledTimes(1);
    expect(spies.onSuccess).toHaveBeenCalledTimes(1);
    expect(actions.isDeleting).toBe(false);
  });

  it('reports a refused uninstall with the server message and refreshes nothing', async () => {
    spies.post.mockResolvedValue({ ok: false, status: 500, error: 'Uninstall could not be queued' });

    expect(await deleteDevice()).toBe(false);

    expect(spies.toast).toHaveBeenCalledWith({
      title: 'Delete failed',
      description: 'Uninstall could not be queued',
      variant: 'destructive',
    });
    expect(spies.invalidate).not.toHaveBeenCalled();
    expect(spies.onSuccess).not.toHaveBeenCalled();
  });
});

describe('useDeviceActions pending state', () => {
  it('holds isForceDeleting while the PATCH is in flight, and only that flag', async () => {
    let answer: (value: { ok: boolean; status: number }) => void = () => {};
    spies.patch.mockReturnValue(new Promise(resolve => (answer = resolve)));

    let pending: Promise<boolean> = Promise.resolve(false);
    await act(async () => {
      pending = actions.forceDeleteDevice('machine-1', 'Reception 1');
      // TanStack publishes mutation state on its notify tick (a setTimeout), not synchronously.
      await new Promise(resolve => setTimeout(resolve, 0));
    });

    expect(actions.isForceDeleting).toBe(true);
    expect(actions.isDeleting).toBe(false);
    expect(actions.isProcessing).toBe(true);

    await act(async () => {
      answer({ ok: true, status: 204 });
      await pending;
      await new Promise(resolve => setTimeout(resolve, 0));
    });

    expect(actions.isForceDeleting).toBe(false);
    expect(actions.isProcessing).toBe(false);
  });
});

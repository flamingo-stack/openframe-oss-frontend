/** The customers list's device counts (RBAC, CU-17tkuw6b73x): read only for rows on screen and with View on Devices. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ view: 'allowed', read: vi.fn() }));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionGate: (permission: string) => (permission === 'DEVICES_VIEW' ? state.view : 'allowed'),
}));
vi.mock('@/app/(app)/devices/queries/devices-api', () => ({ fetchDeviceOrganizationCounts: state.read }));

import { useCustomerDeviceCounts } from './use-customer-device-counts';

let container: HTMLDivElement;
let root: Root;
let latest: ReadonlyMap<string, number> | null;

beforeEach(() => {
  latest = null;
  state.read.mockReset().mockResolvedValue(new Map([['org-1', 4]]));
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function Probe({ ids }: { ids: string[] }) {
  const { deviceCounts } = useCustomerDeviceCounts(ids);
  // Recorded after the commit, never during render (react-hooks/globals).
  useEffect(() => {
    latest = deviceCounts;
  });
  return null;
}

async function render(view: string, ids: string[]) {
  state.view = view;
  await act(async () => {
    root.render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <Probe ids={ids} />
      </QueryClientProvider>,
    );
    await new Promise(resolve => setTimeout(resolve, 0));
  });
}

describe('useCustomerDeviceCounts', () => {
  it('reads the counts for the rows on screen', async () => {
    await render('allowed', ['org-1']);
    await act(() => vi.waitFor(() => expect(latest?.get('org-1')).toBe(4)));
    expect(state.read).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['without View on Devices', 'denied', ['org-1']],
    ['until the permission is known', 'loading', ['org-1']],
    ['with no rows', 'allowed', []],
  ])('asks for nothing %s', async (_, view, ids) => {
    await render(view, ids);
    expect(latest?.size).toBe(0);
    expect(state.read).not.toHaveBeenCalled();
  });
});

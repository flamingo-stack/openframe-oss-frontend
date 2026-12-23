/**
 * RBAC (CU-17tkuw6b73x): the dashboard's customers with View on Customers but not on Devices. The device counts are the
 * Devices area's: not asked for, and not drawn as zeroes, which would say the customers have no devices.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { everythingBut, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { routes } from '@/lib/routes';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import { CustomersOverviewSection } from '../components/customers-overview';

// The real permission gates over a person whose `/me` the test sets.
const person = vi.hoisted((): TestPerson => ({ me: null }));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);
const api = vi.hoisted(() => ({ organizations: 0, counts: 0 }));
vi.mock('@/app/(auth)/auth/stores/auth-store', () => ({
  useAuthStore: (select: (state: { isAuthenticated: boolean }) => unknown) => select({ isAuthenticated: true }),
}));
// The modules under the page carry Relay tags, which need the Babel transform vitest does not run.
vi.mock('react-relay', async importOriginal => ({ ...(await importOriginal<object>()), graphql: () => ({}) }));
vi.mock('@/lib/api-client', () => ({
  REQUEST_TIMEOUT_MS: 30_000,
  apiClient: {
    post: async () => {
      api.organizations += 1;
      const node = { id: 'node-1', organizationId: 'org-1', name: 'Acme' };
      return { ok: true, data: { data: { organizations: { edges: [{ node }], filteredCount: 1 } } } };
    },
  },
}));
vi.mock('../../devices/queries/devices-api', () => ({
  fetchDeviceOrganizationCounts: async () => {
    api.counts += 1;
    return new Map([['org-1', 2]]);
  },
}));
vi.mock('./use-dashboard-stats', () => ({ useDevicesOverview: () => undefined }));

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  person.me = everythingBut();
  useFeatureFlagsStore.setState({ flags: { roles: true }, isLoaded: true });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  useFeatureFlagsStore.getState().reset();
});

const client = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
async function render(me: TestPerson['me'], queries = client()) {
  person.me = me;
  await act(async () => {
    root.render(
      <QueryClientProvider client={queries}>
        <CustomersOverviewSection />
      </QueryClientProvider>,
    );
  });
  // The three reads and the render of their answer.
  await act(async () => new Promise(resolve => setTimeout(resolve, 0)));
}
const links = () => [...container.querySelectorAll('a')].map(a => a.getAttribute('href'));

beforeEach(() => {
  api.organizations = 0;
  api.counts = 0;
});

describe('the customers overview without View on Devices', () => {
  it('draws the counts, and a card per device status, for a person with it', async () => {
    await render(everythingBut());
    expect(api).toEqual({ organizations: 1, counts: 2 });
    expect(container.textContent).toContain('(4 devices)');
    expect(links()).toHaveLength(3);
  });

  it('asks for the customers alone, and draws no device figure', async () => {
    await render(everythingBut('DEVICES_VIEW'));
    expect(api).toEqual({ organizations: 1, counts: 0 });
    expect(container.textContent).toContain('Acme');
    expect(container.textContent).not.toMatch(/device/i);
    expect(links()).toEqual([routes.customers.details('org-1')]);
  });

  it('asks for nothing until it is known, then once', async () => {
    const queries = client();
    await render(null, queries);
    expect(api).toEqual({ organizations: 0, counts: 0 });
    expect(container.querySelector('[data-loading-item]')).not.toBeNull();
    await render(everythingBut('DEVICES_VIEW'), queries);
    expect(api).toEqual({ organizations: 1, counts: 0 });
  });

  it('reads the counts once the person is given View on Devices, not the answer kept without them', async () => {
    const queries = client();
    await render(everythingBut('DEVICES_VIEW'), queries);
    await render(everythingBut(), queries);
    expect(container.textContent).toContain('(4 devices)');
  });
});

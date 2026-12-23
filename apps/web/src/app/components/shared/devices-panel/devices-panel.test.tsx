/**
 * The panel's wiring of the directory gate, over the real gate and facet hooks and a fake network. What matters:
 * - Tenant Management Phase 2's panel only with `tenant-management-v2` on; off and while the flags are out, main's, which
 *   never selects or asks for anything of the directory (the off backend has none of it)
 * - the rows never depend on the directory: they are asked for at once and a failing count cannot strand them
 * - a table does not change shape under its rows on the common path, and rows are never pulled away once drawn
 * - USER and SOURCES filters in the address apply only where their columns are drawn, and can always be cleared there
 * - a tenant whose only devices are PENDING gets the pending state, never "No devices connected" (CU-17tkuw6edqb)
 * - a pick that matches nothing keeps every funnel the list offers, its values at 0 (CU-17tkuw6erma)
 * - Add Device needs Manage on Devices and on Settings, Add Customer Manage on Customers (RBAC, CU-17tkuw6b73x)
 */

import { TRASH_STATUSES } from '@flamingo-stack/openframe-frontend-core/components/features';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, Network, RecordSource, Store } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';

const env = vi.hoisted(() => ({
  // One object per address, as Next hands out: a new one per render would never let a deferred filter settle.
  searchParams: new URLSearchParams(),
  router: { push: () => undefined, replace: () => undefined, back: () => undefined },
  listFilters: [] as Record<string, unknown>[],
  /** Which list each request went to: main's (`useDevicesV1`) or Tenant Management Phase 2's (`useDevices`). */
  listsAsked: [] as ('main' | 'tm2')[],
  /** Set while the list is out: the list suspends on it, as its Relay query does. */
  listOut: null as Promise<void> | null,
  /** Set to answer the list with no devices. */
  noDevices: false,
  fleetFacets: null as unknown as Record<string, unknown>,
  /** Set to fail the fleet facet query: the panel is drawn without facets. */
  facetsFail: false,
  /** The facets' silent refetch (`useRefetchDeviceFilters`), the auto-refresh tick's on an empty page. */
  refetchFacets: async (): Promise<void> => undefined,
  /** The auto-refresh tick's refetch, as the panel last handed it to the timer. */
  tick: null as (() => Promise<unknown>) | null,
  /** The permissions the signed-in role lacks. */
  denied: new Set<string>(),
}));

vi.mock('@/app/hooks/use-permission-gate', async () => ({
  ...(await import('@/app/hooks/permission-gate.fixtures')).rolesOff(),
  usePermissionRequirement: (permission: string) => ({
    met: !env.denied.has(permission),
    reason: `Needs ${permission}`,
  }),
}));

const FLEET_FACETS = {
  statuses: [{ value: 'ONLINE', label: 'Online', count: 1 }],
  deviceTypes: [],
  osTypes: [{ value: 'WINDOWS', label: 'Windows', count: 1 }],
  organizationIds: [{ value: 'o1', label: 'Org', count: 1 }],
  tagKeys: [],
  filteredCount: 1,
};

vi.mock('@/lib/runtime-config', async importOriginal => {
  const actual = await importOriginal<{ runtimeEnv: object }>();
  return { ...actual, runtimeEnv: { ...actual.runtimeEnv, appMode: () => 'saas-tenant' } };
});

vi.mock('next/navigation', () => ({
  useRouter: () => env.router,
  usePathname: () => '/devices',
  useSearchParams: () => env.searchParams,
}));

// Vitest runs no Relay Babel transform, so the tags resolve to their compiled artifacts, as the transform makes them.
vi.mock('react-relay', async importOriginal => {
  const gate = (await import('@/__generated__/useDirectoryGateQuery.graphql')).default;
  const facets = (await import('@/__generated__/useDirectoryFacetsQuery.graphql')).default;
  const outdated = (await import('@/__generated__/outdatedClientCountRelayQuery.graphql')).default;
  const scope = (await import('@/__generated__/useDeviceFacetScopeQuery.graphql')).default;
  const rowMdm = (await import('@/__generated__/useRowMdmQuery.graphql')).default;
  const mdmFacet = (await import('@/__generated__/useMdmFacetQuery.graphql')).default;
  const actual = await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>();
  return {
    ...actual.default,
    ...actual,
    graphql: (strings: TemplateStringsArray) => {
      if (strings[0].includes('useDirectoryGateQuery')) return gate;
      if (strings[0].includes('outdatedClientCountRelayQuery')) return outdated;
      if (strings[0].includes('useDeviceFacetScopeQuery')) return scope;
      if (strings[0].includes('useRowMdmQuery')) return rowMdm;
      if (strings[0].includes('useMdmFacetQuery')) return mdmFacet;
      return strings[0].includes('useDirectoryFacetsQuery') ? facets : {};
    },
  };
});

// The lists and the fleet facets suspend through Relay; what is under test is what the panel does around them.
vi.mock('@/app/(app)/devices/hooks/use-devices', () => ({
  useDevices: (filters: Record<string, unknown>) => fakeList('tm2', filters),
}));
vi.mock('@/app/(app)/devices/hooks/v1/use-devices-v1', () => ({
  useDevicesV1: (filters: Record<string, unknown>) => fakeList('main', filters),
}));
vi.mock('@/app/(app)/devices/hooks/use-device-filters', () => ({
  useDeviceFilters: () => {
    if (env.facetsFail) throw new Error('facets failed');
    return env.fleetFacets;
  },
  useRefetchDeviceFilters: () => env.refetchFacets,
}));
// The real timer, with the refetch it is handed kept, so a test can run a tick without waiting for one.
vi.mock('@/app/hooks/use-auto-refresh', async importOriginal => {
  const actual = await importOriginal<{
    useAutoRefresh: (options: { refetch?: () => Promise<unknown> }) => unknown;
  }>();
  return {
    ...actual,
    useAutoRefresh: (options: { refetch?: () => Promise<unknown> }) => {
      if (options.refetch) env.tick = options.refetch;
      return actual.useAutoRefresh(options);
    },
  };
});
// The pager row's auto-refresh (30s by default) waits for the subscription's answer: no guard is mounted here.
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => false }));
vi.mock('@/app/(app)/devices/components/device-actions-dropdown', () => ({ DeviceActionsDropdown: () => null }));
vi.mock('@/app/(app)/devices/hooks/use-remote-access-policy', () => ({ useRowRemoteAccessPolicies: () => undefined }));

import { DevicesPanel, type DevicesPanelProps } from './devices-panel';

function fakeList(list: 'main' | 'tm2', filters: Record<string, unknown>) {
  env.listsAsked.push(list);
  env.listFilters.push(filters);
  if (env.listOut) throw env.listOut;
  const devices = env.noDevices ? [] : [{ id: 'd1', machineId: 'm1', status: 'ONLINE', hostname: 'host-1' }];
  // One page, the only one (`useDevices` / `useDevicesV1` read a page per request).
  return {
    devices,
    filteredCount: devices.length,
    pageInfo: { hasNextPage: false, hasPreviousPage: false, startCursor: null, endCursor: null },
    rowCount: devices.length,
    refetch: async () => undefined,
  };
}

/** What `useDeviceFacetScope` answers: the fleet values of the list with nothing picked. */
const SCOPE_FACETS = {
  statuses: [{ value: 'MANAGED', count: 3 }],
  connectivity: [{ value: 'ONLINE', count: 3 }],
  osTypes: [{ value: 'WINDOWS', count: 3 }],
  organizationIds: [{ value: 'o1', label: 'Org', count: 3 }],
};

const DIRECTORY_FACETS = {
  directorySources: [{ value: 'MICROSOFT_365', count: 1 }],
  userLinks: [{ value: 'SHARED', count: 1 }],
};

let container: HTMLDivElement;
let root: Root;
let environment: Environment;
let fetchFn: ReturnType<typeof vi.fn>;
let countAnswer: () => Promise<unknown>;
let facetsAnswer: (variables: { filter?: Record<string, unknown> }) => Promise<unknown>;
/** The fleet facets over the list's whole scope (`useDeviceFacetScope`). */
let scopeAnswer: () => Promise<unknown>;
const outdatedAnswer = async () => ({
  data: {
    deviceFilters: {
      clientOutdated: [
        { value: 'true', count: 2 },
        { value: 'false', count: 5 },
      ],
    },
  },
});

const settle = async () => {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 10));
  });
};
const funnels = () =>
  [...container.querySelectorAll('[aria-label^="Filter by"]')].map(node => node.getAttribute('aria-label'));
const text = () => container.textContent ?? '';
/** The lib's grid table: its root, the gear of its saved column settings, and the scroll area of a table that fills the height. */
const gridTable = () => ({
  drawn: container.querySelector('[data-grid-root]') !== null,
  settings: container.querySelector('[aria-label="Table settings"]') !== null,
  ownScroll: container.querySelector('[data-grid-root] [style*="--data-table-max-height"]') !== null,
});
const GRID_TABLE = { drawn: true, settings: true, ownScroll: true };
const CARD_ROWS = { drawn: false, settings: false, ownScroll: false };
const countAsked = () => fetchFn.mock.calls.filter(call => call[0].name === 'useDirectoryGateQuery').length;
/** What the panel asked of the directory: every request but the Agent version counts and the fleet scope's. */
const directoryCalls = () =>
  fetchFn.mock.calls.filter(
    call => call[0].name !== 'outdatedClientCountRelayQuery' && call[0].name !== 'useDeviceFacetScopeQuery',
  );
const flagsOn = () =>
  useFeatureFlagsStore.getState().setFlags([
    { name: 'tenant-management', enabled: true },
    { name: 'tenant-management-v2', enabled: true },
  ]);
const hasDirectory = (totalCount: number) => async () => ({ data: { directoryConnections: { totalCount } } });

function setAddress(search: string) {
  env.searchParams = new URLSearchParams(search);
  window.history.replaceState(null, '', `/devices${search}`);
}

function render(props: DevicesPanelProps = {}) {
  act(() => {
    root.render(
      <RelayEnvironmentProvider environment={environment}>
        <DevicesPanel {...props} />
      </RelayEnvironmentProvider>,
    );
  });
}

describe('DevicesPanel and the directory gate', () => {
  beforeEach(() => {
    window.localStorage.clear();
    setAddress('');
    env.listFilters = [];
    env.listsAsked = [];
    env.listOut = null;
    env.noDevices = false;
    env.fleetFacets = FLEET_FACETS;
    env.facetsFail = false;
    env.refetchFacets = async () => undefined;
    env.tick = null;
    env.denied.clear();
    const Observer = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    globalThis.ResizeObserver = Observer as never;
    globalThis.IntersectionObserver = Observer as never;
    window.matchMedia = ((query: string) => ({
      matches: true,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
    })) as never;
    useFeatureFlagsStore.getState().reset();
    countAnswer = hasDirectory(1);
    facetsAnswer = async () => ({ data: { deviceFilters: DIRECTORY_FACETS } });
    scopeAnswer = async () => ({ data: { deviceFilters: SCOPE_FACETS } });
    fetchFn = vi.fn((request: { name: string }, variables: { filter?: Record<string, unknown> }) => {
      if (request.name === 'outdatedClientCountRelayQuery') return outdatedAnswer();
      if (request.name === 'useDeviceFacetScopeQuery') return scopeAnswer();
      return request.name === 'useDirectoryGateQuery' ? countAnswer() : facetsAnswer(variables);
    });
    environment = new Environment({ network: Network.create(fetchFn as never), store: new Store(new RecordSource()) });
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('disables Add Device for a role without Manage on Devices, whatever it has on Settings, and Add Customer without Manage on Customers', async () => {
    const addDevice = () =>
      [...container.querySelectorAll('button')].find(each => each.textContent?.trim() === 'Add Device');
    // A link: the lib draws it disabled as `aria-disabled`, out of the tab order and the pointer's reach.
    const addCustomer = () =>
      [...container.querySelectorAll('a')].find(each => each.textContent?.trim() === 'Add Customer');
    flagsOn();
    render();
    await settle();
    expect(addDevice()?.disabled).toBe(false);

    env.denied.add('SETTINGS_MANAGE');
    render({ isCheckingOrganizations: false });
    await settle();
    expect(addDevice()?.disabled).toBe(false);

    env.denied.add('DEVICES_MANAGE').add('CUSTOMERS_MANAGE');
    render({ isCheckingOrganizations: false });
    await settle();
    expect(addDevice()?.disabled).toBe(true);

    // With no customer Add Device is disabled whatever the role: Add Customer beside it is the way on.
    render({ noOrganizations: true });
    await settle();
    expect(addCustomer()?.getAttribute('aria-disabled')).toBe('true');
  });

  it("draws main's panel in its loading form while the flags are out, and asks for nothing", async () => {
    render();
    await settle();
    expect(useFeatureFlagsStore.getState().isLoaded).toBe(false);
    expect(env.listsAsked).toEqual([]);
    expect(text()).not.toContain('host-1');
    expect(text()).not.toContain('USER');
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('asks for the list at once, and draws it only when the count answers', async () => {
    let answerCount: (value: unknown) => void = () => undefined;
    countAnswer = () => new Promise(resolve => (answerCount = resolve));
    flagsOn();
    render();
    await settle();
    expect(env.listFilters.length).toBeGreaterThan(0);
    expect(text()).not.toContain('host-1');

    await act(async () => {
      answerCount({ data: { directoryConnections: { totalCount: 1 } } });
    });
    await settle();
    expect(text()).toContain('host-1');
    expect(text()).toContain('USER');
    expect(text()).toContain('SOURCES');
    expect(countAsked()).toBe(1);
  });

  it('holds the rows for the count when the flags answer during a cold load and the list is still out', async () => {
    setAddress('?userLinks=SHARED');
    let answerList = () => undefined as void;
    env.listOut = new Promise<void>(resolve => {
      answerList = () => {
        env.listOut = null;
        resolve();
      };
    });
    let answerCount: (value: unknown) => void = () => undefined;
    countAnswer = () => new Promise(resolve => (answerCount = resolve));
    render();
    await settle();
    act(() => flagsOn());
    await settle();
    await act(async () => answerList());
    await settle();
    expect(text()).not.toContain('host-1');

    await act(async () => {
      answerCount({ data: { directoryConnections: { totalCount: 1 } } });
    });
    await settle();
    expect(text()).toContain('host-1');
    expect(text()).toContain('USER');
    expect(env.listFilters.at(-1)).toMatchObject({ userLinks: ['SHARED'] });
  });

  describe('the columns of the loading table', () => {
    const SHOWN_LAST = 'openframe:devices-directory-columns-v1';

    /** How many columns the table's header holds while its count is out, in a browser that remembers `shownLast`. */
    const loadingColumns = async (shownLast: 'true' | 'false' | null) => {
      if (shownLast === null) window.localStorage.removeItem(SHOWN_LAST);
      else window.localStorage.setItem(SHOWN_LAST, shownLast);
      countAnswer = () => new Promise(() => undefined);
      flagsOn();
      render({ tableLayout: 'grid' });
      await settle();
      expect(text()).not.toContain('host-1');
      const { length } = container.querySelectorAll('[data-grid-header-loading]');
      act(() => root.render(null));
      return length;
    };

    it('are the ones this browser last saw: USER and SOURCES only where it had them', async () => {
      const without = await loadingColumns('false');
      expect(without).toBeGreaterThan(0);
      expect(await loadingColumns('true')).toBe(without + 2);
      expect(await loadingColumns(null)).toBe(without);
    });

    it.each([1, 0])('are remembered from the answer (%i synced connections)', async synced => {
      countAnswer = hasDirectory(synced);
      flagsOn();
      render();
      await settle();
      expect(window.localStorage.getItem(SHOWN_LAST)).toBe(String(synced > 0));
    });

    it('keep what this browser remembered when the count fails: a failure says nothing about the tenant', async () => {
      window.localStorage.setItem(SHOWN_LAST, 'true');
      countAnswer = async () => {
        throw new Error('down');
      };
      flagsOn();
      render();
      await settle();
      expect(text()).toContain('host-1');
      expect(window.localStorage.getItem(SHOWN_LAST)).toBe('true');
    });
  });

  it('draws USER and SOURCES only where a connection has synced', async () => {
    countAnswer = hasDirectory(0);
    flagsOn();
    render();
    await settle();
    expect(text()).toContain('host-1');
    expect(text()).not.toContain('USER');
    expect(text()).not.toContain('SOURCES');
    expect(directoryCalls().every(call => call[0].name === 'useDirectoryGateQuery')).toBe(true);
  });

  it('draws the rows with no directory columns when the count fails, and asks once', async () => {
    countAnswer = async () => {
      throw new Error('down');
    };
    flagsOn();
    render();
    await settle();
    expect(text()).toContain('host-1');
    expect(text()).not.toContain('USER');
    expect(countAsked()).toBe(1);
  });

  it("swaps main's panel for Tenant Management Phase 2's when the flags turn on after main's rows are drawn", async () => {
    useFeatureFlagsStore.getState().setLoaded();
    let answerCount: (value: unknown) => void = () => undefined;
    countAnswer = () => new Promise(resolve => (answerCount = resolve));
    render();
    await settle();
    expect(text()).toContain('host-1');
    expect(env.listsAsked).not.toContain('tm2');

    act(() => flagsOn());
    await settle();
    expect(env.listsAsked).toContain('tm2');

    await act(async () => {
      answerCount({ data: { directoryConnections: { totalCount: 1 } } });
    });
    await settle();
    expect(text()).toContain('host-1');
    expect(text()).toContain('USER');
  });

  it('keeps every other funnel when the directory facets fail', async () => {
    facetsAnswer = async () => {
      throw new Error('PINOT_QUERY_ERROR');
    };
    flagsOn();
    render();
    await settle();
    expect(text()).toContain('host-1');
    expect(funnels()).toEqual(expect.arrayContaining(['Filter by Management', 'Filter by OS', 'Filter by CUSTOMER']));
    expect(funnels()).not.toContain('Filter by USER');
  });

  it('offers USER and SOURCES funnels once the facets answer', async () => {
    flagsOn();
    render();
    await settle();
    expect(funnels()).toEqual(expect.arrayContaining(['Filter by USER', 'Filter by SOURCES', 'Filter by Management']));
  });

  it('keeps a funnel for a USER filter in the address, even with the facets failing', async () => {
    setAddress('?userLinks=SHARED');
    facetsAnswer = async () => {
      throw new Error('PINOT_QUERY_ERROR');
    };
    flagsOn();
    render();
    await settle();
    expect(env.listFilters.at(-1)).toMatchObject({ userLinks: ['SHARED'] });
    expect(funnels()).toContain('Filter by USER');
  });

  it('ignores USER and SOURCES filters in the address where no connection has synced', async () => {
    setAddress('?userLinks=SHARED&directorySources=MICROSOFT_365');
    countAnswer = hasDirectory(0);
    flagsOn();
    render();
    await settle();
    expect(text()).toContain('host-1');
    for (const filter of env.listFilters) {
      expect(filter).not.toHaveProperty('userLinks');
      expect(filter).not.toHaveProperty('directorySources');
    }
  });

  describe('the filter window on a desktop', () => {
    const openWindow = () =>
      act(() => {
        [...container.querySelectorAll('button')].find(button => button.textContent === 'Device Tags')?.click();
      });
    const dialog = () => document.querySelector('[role="dialog"]');

    it('keeps the header filters when Device Tags are applied', async () => {
      setAddress('?statuses=PENDING');
      flagsOn();
      render();
      await settle();
      openWindow();
      const apply = [...(dialog()?.querySelectorAll('button') ?? [])].find(b => b.textContent === 'Apply Filters');
      expect(apply).toBeDefined();
      // The list params go through the History API (no Next router is registered with the lib here).
      const replace = vi.spyOn(window.history, 'replaceState');
      const push = vi.spyOn(window.history, 'pushState');
      await act(async () => {
        apply?.click();
      });
      await settle();
      const written = [...replace.mock.calls, ...push.mock.calls].map(call => String(call[2]));
      replace.mockRestore();
      push.mockRestore();
      // Apply ran (it closes the window); the params it sent equal the address's, so nothing need be written.
      expect(dialog()?.getAttribute('data-state')).toBe('closed');
      expect(written.every(url => url.includes('statuses=PENDING'))).toBe(true);
      expect(window.location.search).toContain('statuses=PENDING');
    });

    it('carries SOURCES from lg until xl, where beside the customer column its header has no funnel', async () => {
      const everyStep = window.matchMedia;
      // A 1280-1439px window: every step up to lg, not xl (1440px).
      window.matchMedia = ((query: string) => ({ ...everyStep(query), matches: !query.includes('1440px') })) as never;
      flagsOn();
      render();
      await settle();
      openWindow();
      expect(dialog()?.textContent).toContain('SOURCES');
      expect(dialog()?.textContent).not.toContain('STATUS');
    });

    it('leaves SOURCES to the header from xl, where its funnel is back', async () => {
      flagsOn();
      render();
      await settle();
      openWindow();
      expect(dialog()).not.toBeNull();
      expect(dialog()?.textContent).not.toContain('SOURCES');
    });

    it("leaves SOURCES to the header on one customer's list", async () => {
      flagsOn();
      render({ hideColumns: ['organization'] });
      await settle();
      openWindow();
      expect(dialog()).not.toBeNull();
      expect(dialog()?.textContent).not.toContain('SOURCES');
    });

    it('leaves SOURCES to the grid, which draws a dropdown of its own', async () => {
      setAddress('?viewMode=grid');
      flagsOn();
      render();
      await settle();
      openWindow();
      expect(dialog()).not.toBeNull();
      expect(dialog()?.textContent).not.toContain('SOURCES');
    });
  });

  describe("with tenant-management-v2 off: main's panel", () => {
    const flagsOff = () =>
      useFeatureFlagsStore.getState().setFlags([
        { name: 'tenant-management', enabled: true },
        { name: 'tenant-management-v2', enabled: false },
      ]);

    it("draws main's list with no USER or SOURCES, and asks nothing of the directory", async () => {
      flagsOff();
      render();
      await settle();
      expect(text()).toContain('host-1');
      expect(env.listsAsked.length).toBeGreaterThan(0);
      expect(env.listsAsked.every(list => list === 'main')).toBe(true);
      expect(text()).not.toContain('USER');
      expect(text()).not.toContain('SOURCES');
      expect(funnels()).toEqual(expect.arrayContaining(['Filter by Management', 'Filter by OS', 'Filter by CUSTOMER']));
      expect(funnels()).not.toContain('Filter by USER');
      expect(funnels()).not.toContain('Filter by SOURCES');
      expect(directoryCalls()).toEqual([]);
    });

    it('ignores USER and SOURCES filters in the address', async () => {
      setAddress('?userLinks=SHARED&directorySources=MICROSOFT_365');
      flagsOff();
      render();
      await settle();
      expect(text()).toContain('host-1');
      for (const filter of env.listFilters) {
        expect(filter).not.toHaveProperty('userLinks');
        expect(filter).not.toHaveProperty('directorySources');
      }
    });

    it('keeps the toolbar, not the empty state, when only a connectivity filter in the address matches nothing', async () => {
      setAddress('?connectivity=ONLINE');
      env.noDevices = true;
      flagsOff();
      render({ emptyState: <div>No devices yet</div> });
      await settle();
      expect(text()).not.toContain('No devices yet');
      expect(funnels()).toContain('Filter by Management');
    });

    it('keeps the toolbar, not the empty state, when only an Agent version pick matches nothing (CU-17tkuw6ax0v)', async () => {
      setAddress('?agentVersion=OUTDATED');
      env.noDevices = true;
      flagsOff();
      render({ emptyState: <div>No devices yet</div> });
      await settle();
      expect(env.listFilters.at(-1)).toMatchObject({ clientOutdated: true });
      expect(text()).not.toContain('No devices yet');
      expect(funnels()).toContain('Filter by Management');
    });

    it('is the panel when the flags fail, as they then read off', async () => {
      useFeatureFlagsStore.getState().setLoaded();
      render();
      await settle();
      expect(text()).toContain('host-1');
      expect(env.listsAsked.every(list => list === 'main')).toBe(true);
      expect(directoryCalls()).toEqual([]);
    });
  });

  it('holds nothing and ignores those filters on the Trash, whatever the tenant has', async () => {
    setAddress('?userLinks=SHARED');
    countAnswer = () => new Promise(() => undefined);
    flagsOn();
    render({ withoutDirectory: true });
    await settle();
    expect(text()).toContain('host-1');
    expect(text()).not.toContain('USER');
    expect(env.listFilters.at(-1)).not.toHaveProperty('userLinks');
  });

  describe.each([
    ['Tenant Management Phase 2', true],
    ["main's", false],
  ])('a tenant whose only devices are PENDING, %s panel (CU-17tkuw6edqb)', (_panel, v2) => {
    const flags = () =>
      useFeatureFlagsStore.getState().setFlags([
        { name: 'tenant-management', enabled: true },
        { name: 'tenant-management-v2', enabled: v2 },
      ]);
    const withPending = (count: number) => ({
      ...FLEET_FACETS,
      statuses: [
        { value: 'PENDING', label: 'Pending', count },
        { value: 'MANAGED', label: 'Managed', count: 0 },
      ],
    });
    const props = (): DevicesPanelProps => ({
      emptyState: <div>No devices yet</div>,
      pendingEmptyState: count => <div>{`${count} still connecting`}</div>,
    });
    /** The header's Add Device button is the accented one (`buildDevicePanelActions`'s `accent`). */
    const addDeviceAccented = () => {
      const button = [...container.querySelectorAll('button, a')].find(node =>
        node.textContent?.includes('Add Device'),
      );
      expect(button).toBeDefined();
      return button?.querySelector('.text-ods-text-on-accent') !== null;
    };

    beforeEach(() => {
      env.noDevices = true;
    });

    it('draws the pending state with their count, not the empty state, and no accented Add Device', async () => {
      env.fleetFacets = withPending(2);
      flags();
      render(props());
      await settle();
      expect(text()).toContain('2 still connecting');
      expect(text()).not.toContain('No devices yet');
      expect(addDeviceAccented()).toBe(false);
    });

    it('keeps the empty state and its accented Add Device where the tenant has no PENDING device', async () => {
      env.fleetFacets = withPending(0);
      flags();
      render(props());
      await settle();
      expect(text()).toContain('No devices yet');
      expect(text()).not.toContain('still connecting');
      expect(addDeviceAccented()).toBe(true);
    });

    it('keeps the empty state when the facet query fails: the count is unknown', async () => {
      env.facetsFail = true;
      flags();
      render(props());
      await settle();
      expect(text()).toContain('No devices yet');
      expect(text()).not.toContain('still connecting');
    });

    it('keeps the empty state where the host draws no pending state (the Trash, a customer tab)', async () => {
      env.fleetFacets = withPending(2);
      flags();
      render({ emptyState: <div>No devices yet</div> });
      await settle();
      expect(text()).toContain('No devices yet');
    });

    it('draws neither, but the toolbar, when a filter in the address matches nothing', async () => {
      setAddress('?osTypes=WINDOWS');
      env.fleetFacets = withPending(2);
      flags();
      render(props());
      await settle();
      expect(text()).not.toContain('still connecting');
      expect(text()).not.toContain('No devices yet');
      expect(funnels()).toContain('Filter by OS');
    });

    it('turns "No devices connected" into the pending state on the tick after a device registers', async () => {
      env.fleetFacets = withPending(0);
      let facetReads = 0;
      env.refetchFacets = async () => {
        facetReads += 1;
        env.fleetFacets = withPending(1);
      };
      flags();
      render(props());
      await settle();
      expect(text()).toContain('No devices yet');

      await act(async () => {
        await env.tick?.();
      });
      // The refetched facets land in the store, which draws the panel again.
      render(props());
      await settle();
      expect(facetReads).toBe(1);
      expect(text()).toContain('1 still connecting');
      expect(text()).not.toContain('No devices yet');
    });

    it('reads only the page on the tick of a list with rows', async () => {
      env.noDevices = false;
      let facetReads = 0;
      env.refetchFacets = async () => {
        facetReads += 1;
      };
      flags();
      render(props());
      await settle();
      expect(text()).toContain('host-1');
      await act(async () => {
        await env.tick?.();
      });
      expect(env.tick).not.toBeNull();
      expect(facetReads).toBe(0);
    });
  });

  describe.each([
    ['Tenant Management Phase 2', true],
    ["main's", false],
  ])('a pick that matches nothing, %s panel (CU-17tkuw6erma)', (_panel, v2) => {
    const flags = () =>
      useFeatureFlagsStore.getState().setFlags([
        { name: 'tenant-management', enabled: true },
        { name: 'tenant-management-v2', enabled: v2 },
      ]);
    /** The fleet facets counted under a pick that matches nothing. */
    const NOTHING = {
      statuses: [],
      connectivity: [],
      deviceTypes: [],
      osTypes: [],
      organizationIds: [],
      tagKeys: [],
      filteredCount: 0,
    };
    const DIRECTORY_FUNNELS = v2 ? ['Filter by USER', 'Filter by SOURCES'] : [];
    /** What the scope was asked under: the list with nothing picked. */
    const scopeFilter = () =>
      fetchFn.mock.calls.find(call => call[0].name === 'useDeviceFacetScopeQuery')?.[1].filter as
        Record<string, unknown> | undefined;
    /** What an opened funnel offers (its dropdown is drawn outside the panel). */
    const openFunnel = async (label: string) => {
      act(() => container.querySelector<HTMLElement>(`[aria-label="Filter by ${label}"]`)?.click());
      await settle();
      return document.body.textContent ?? '';
    };

    beforeEach(() => {
      env.noDevices = true;
      env.fleetFacets = NOTHING;
      // Counted under a pick, the directory facets are as empty as the fleet's; with none, they are the scope's.
      facetsAnswer = async ({ filter }) => ({
        data: {
          deviceFilters:
            filter?.clientOutdated || filter?.osTypes ? { directorySources: [], userLinks: [] } : DIRECTORY_FACETS,
        },
      });
    });

    it('keeps every funnel of the Devices list, Outdated picked where no device is outdated', async () => {
      setAddress('?agentVersion=OUTDATED');
      flags();
      render();
      await settle();
      expect(text()).toContain('No devices found');
      expect(funnels()).toEqual(
        expect.arrayContaining(['Filter by Management', 'Filter by OS', 'Filter by CUSTOMER', ...DIRECTORY_FUNNELS]),
      );
      expect(scopeFilter()?.statuses).toEqual(expect.arrayContaining(['PENDING']));
      expect(scopeFilter()?.clientOutdated ?? null).toBeNull();
      const management = await openFunnel('Management');
      expect(management).toContain('Managed');
      expect(management).toContain('Agent version');
    });

    it('offers the scope values at 0 in each funnel, the Agent version group too', async () => {
      setAddress('?osTypes=MACOS');
      flags();
      render();
      await settle();
      expect(funnels()).toEqual(
        expect.arrayContaining(['Filter by Management', 'Filter by OS', 'Filter by CUSTOMER', ...DIRECTORY_FUNNELS]),
      );
      const management = await openFunnel('Management');
      expect(management).toContain('Agent version');
      expect(management).toContain('Connectivity');
      act(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
      expect(await openFunnel('OS')).toContain('WINDOWS');
    });

    it('draws the funnels as before while the scope is out: the list waits for nothing', async () => {
      scopeAnswer = () => new Promise(() => undefined);
      setAddress('?agentVersion=OUTDATED');
      flags();
      render();
      await settle();
      expect(text()).toContain('No devices found');
      expect(funnels()).not.toContain('Filter by OS');
    });

    it("keeps the Trash's funnels, over the Trash's own statuses", async () => {
      setAddress('?osTypes=MACOS');
      scopeAnswer = async () => ({
        data: { deviceFilters: { ...SCOPE_FACETS, statuses: [{ value: 'DELETED', count: 2 }] } },
      });
      flags();
      render({ statusOptions: TRASH_STATUSES, withoutDirectory: true, emptyMessage: 'No devices in Trash.' });
      await settle();
      expect(text()).toContain('No devices in Trash.');
      expect(funnels()).toEqual(expect.arrayContaining(['Filter by Management', 'Filter by OS', 'Filter by CUSTOMER']));
      expect(funnels()).not.toContain('Filter by USER');
      expect(scopeFilter()?.statuses).toEqual(expect.arrayContaining(['PENDING_DELETION', 'DELETED']));
    });

    it("keeps a customer's Devices tab funnels, over that customer's devices", async () => {
      setAddress('?devicesAgentVersion=OUTDATED');
      flags();
      render({
        lockedFilters: { organizationIds: ['o1'] },
        hideColumns: ['organization'],
        hideFilters: ['organization'],
        paramPrefix: 'devices',
      });
      await settle();
      expect(text()).toContain('No devices found');
      expect(funnels()).toEqual(expect.arrayContaining(['Filter by Management', 'Filter by OS', ...DIRECTORY_FUNNELS]));
      expect(scopeFilter()).toMatchObject({ organizationIds: ['o1'] });
    });
  });

  describe('the grid table (`tableLayout`)', () => {
    const mainsFlags = () =>
      useFeatureFlagsStore.getState().setFlags([
        { name: 'tenant-management', enabled: true },
        { name: 'tenant-management-v2', enabled: false },
      ]);
    /** Holds the list out, as a cold load does: the panel draws its loading form. */
    const listOut = () => {
      env.listOut = new Promise<void>(() => undefined);
    };

    it("is main's panel's table once its rows are in, with its column settings and its own scroll", async () => {
      mainsFlags();
      render({ tableLayout: 'grid' });
      await settle();
      expect(text()).toContain('host-1');
      expect(gridTable()).toEqual(GRID_TABLE);
    });

    it("is Tenant Management Phase 2's panel's table once its rows are in", async () => {
      flagsOn();
      render({ tableLayout: 'grid' });
      await settle();
      expect(text()).toContain('host-1');
      expect(text()).toContain('USER');
      expect(gridTable()).toEqual(GRID_TABLE);
    });

    it("is the loading form's table too, under both panels: the rows arrive in the table already drawn", async () => {
      listOut();
      mainsFlags();
      render({ tableLayout: 'grid' });
      await settle();
      expect(text()).not.toContain('host-1');
      expect(gridTable()).toEqual(GRID_TABLE);

      act(() => flagsOn());
      await settle();
      expect(text()).not.toContain('host-1');
      expect(gridTable()).toEqual(GRID_TABLE);
    });

    it('is the table while the flags are out', async () => {
      render({ tableLayout: 'grid' });
      await settle();
      expect(useFeatureFlagsStore.getState().isLoaded).toBe(false);
      expect(gridTable()).toEqual(GRID_TABLE);
    });

    it('stays card rows where no layout is asked for, loaded and loading', async () => {
      mainsFlags();
      render();
      await settle();
      expect(text()).toContain('host-1');
      expect(gridTable()).toEqual(CARD_ROWS);

      act(() => flagsOn());
      await settle();
      expect(text()).toContain('host-1');
      expect(gridTable()).toEqual(CARD_ROWS);

      listOut();
      setAddress('?statuses=ONLINE');
      render();
      await settle();
      expect(gridTable()).toEqual(CARD_ROWS);
    });
  });
});

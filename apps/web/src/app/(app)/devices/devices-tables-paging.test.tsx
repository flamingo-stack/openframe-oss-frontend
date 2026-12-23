/**
 * The Devices list reads one page per request, the cursor in the URL: the Devices page (table and tiles), the Trash
 * and a customer's Devices tab, under both panels (`tenant-management-v2` on: Tenant Management Phase 2's list; off:
 * main's). Over the real panels, the real pager and a fake network.
 *
 * What matters:
 * - the row above the rows holds the page's range over the server's total, in the table and in the tiles
 * - Next writes the cursor and the page index, and the next page is read with `first: 20, after`
 * - a change to the narrowing (filters, tags, search, sort) drops the cursor in the same URL write; a switch between
 *   the table and the tiles keeps it (both show the same page)
 * - the customer's tab reads and writes its keys under `devices` (`devicesCursor`), never the page's own
 * - in SaaS mode a shared link's Previous asks the server for the page before (`last` / `before`); on the OSS tenant no
 *   request carries `before` (its list answers `before` with the next page)
 * - a cursor the server ignores (an empty page 2) or refuses drops to page 1, with no error screen
 */

import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, Network, RecordSource, Store } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';

const env = vi.hoisted(() => ({
  router: { push: () => undefined, replace: () => undefined, back: () => undefined },
  appMode: 'saas-tenant' as 'saas-tenant' | 'oss-tenant',
}));

// RBAC (CU-17tkuw6b73x): roles off, as before; who may see what is not under test here.
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).rolesOff(),
);
// The page's own router. The core library's hooks (the URL params, the pager, the auto-refresh) read and write the
// document's location through the library's navigation shim, so a test puts the URL there (`openAt`) and reads it back.
vi.mock('next/navigation', () => ({
  useRouter: () => env.router,
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
// SaaS mode pages back on the server; the OSS tenant never sends `before` (`PAGED_LISTS.devices`).
vi.mock('@/lib/runtime-config', async importOriginal => {
  const actual = await importOriginal<{ runtimeEnv: object }>();
  return { ...actual, runtimeEnv: { ...actual.runtimeEnv, appMode: () => env.appMode } };
});
// The auto-refresh (30s by default) waits for the subscription's answer: no guard is mounted here.
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => false }));
// The fleet facets, the row menus and their remote-access policies read their own data: not what these tests are about.
vi.mock('@/app/(app)/devices/hooks/use-device-filters', () => ({
  useDeviceFilters: () => ({
    statuses: [{ value: 'MANAGED', label: 'Managed', count: 2 }],
    deviceTypes: [],
    osTypes: [{ value: 'WINDOWS', label: 'Windows', count: 2 }],
    organizationIds: [{ value: 'org-1', label: 'Acme', count: 2 }],
    tagKeys: [],
    filteredCount: 2,
  }),
  useRefetchDeviceFilters: () => async () => undefined,
}));
vi.mock('@/app/(app)/devices/components/device-actions-dropdown', () => ({ DeviceActionsDropdown: () => null }));
vi.mock('@/app/(app)/devices/hooks/use-remote-access-policy', () => ({ useRowRemoteAccessPolicies: () => undefined }));
// A customer's Trash names the customer in the header's breadcrumbs (a TanStack read): not what this file pages.
vi.mock('@/app/(app)/customers/hooks/use-customer-details', () => ({
  useCustomerDetails: () => ({ organization: null, isLoading: false, error: null }),
}));

// Vitest runs no Relay Babel transform, so the tags resolve to their compiled artifacts, as the transform makes them.
vi.mock('react-relay', async importOriginal => {
  const load = async (modules: Promise<{ default: unknown }>[]) => (await Promise.all(modules)).map(m => m.default);
  const loaded = await load([
    import('@/__generated__/useDevicesQuery.graphql'),
    import('@/__generated__/useDevicesV1Query.graphql'),
    import('@/__generated__/deviceFields_machine.graphql'),
    import('@/__generated__/deviceSelectorFields_machine.graphql'),
    import('@/__generated__/deviceRowFields_machine.graphql'),
    import('@/__generated__/deviceDirectoryFields_machine.graphql'),
    import('@/__generated__/useDirectoryGateQuery.graphql'),
    import('@/__generated__/useDirectoryFacetsQuery.graphql'),
    import('@/__generated__/outdatedClientCountRelayQuery.graphql'),
    import('@/__generated__/useDeviceFacetScopeQuery.graphql'),
    import('@/__generated__/useRowMdmQuery.graphql'),
    import('@/__generated__/useMdmFacetQuery.graphql'),
  ]);
  const names = [
    'useDevicesQuery',
    'useDevicesV1Query',
    'deviceFields_machine',
    'deviceSelectorFields_machine',
    'deviceRowFields_machine',
    'deviceDirectoryFields_machine',
    'useDirectoryGateQuery',
    'useDirectoryFacetsQuery',
    'outdatedClientCountRelayQuery',
    'useDeviceFacetScopeQuery',
    'useRowMdmQuery',
    'useMdmFacetQuery',
  ];
  const artifacts = Object.fromEntries(names.map((name, index) => [name, loaded[index]]));
  const actual = await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>();
  return {
    // CommonJS: the provider is only on `default`.
    ...actual.default,
    ...actual,
    graphql: (strings: TemplateStringsArray) => {
      const name = /(?:fragment|query|mutation)\s+(\w+)/.exec(strings.join(''))?.[1] ?? '';
      return artifacts[name] ?? {};
    },
  };
});

import { DevicesPanel } from '@/app/components/shared/devices-panel';
import { CustomerDevicesTab } from '../customers/components/details-tabs/customer-devices-tab';
import DevicesTrash from './trash/page';

/** A device as the list selects it (the full ladder step, the directory cells, the unread count, the outdated flag). */
function machine(key: string) {
  return {
    id: `m-${key}`,
    machineId: `machine-${key}`,
    hostname: `host-${key}`,
    displayName: null,
    nickname: null,
    osType: 'WINDOWS',
    status: 'MANAGED',
    connectivity: 'ONLINE',
    lastSeen: null,
    type: 'DESKTOP',
    organization: {
      id: 'org-node-1',
      organizationId: 'org-1',
      name: 'Acme',
      image: null,
      contactInformation: null,
    },
    tagAssignments: [],
    manufacturer: null,
    model: null,
    serialNumber: null,
    ip: null,
    macAddress: null,
    osUuid: null,
    agentVersion: null,
    osVersion: null,
    osBuild: null,
    timezone: null,
    registeredAt: null,
    updatedAt: null,
    toolConnections: [],
    directorySources: [],
    directoryUserLink: 'NONE',
    directoryUserIds: [],
    directoryUserName: null,
    unreadNotificationCount: 0,
    clientOutdated: false,
  };
}

const TOTAL = 42;

/**
 * The server's page for the variables: the first two rows, the two after a cursor, the two before one, or nothing
 * for a cursor it ignores (`c-gone`).
 */
function devicesPage(variables: Record<string, unknown>) {
  const { after, before } = variables as { after?: string | null; before?: string | null };
  if (after === 'c-gone') {
    return {
      filteredCount: TOTAL,
      edges: [],
      pageInfo: { hasNextPage: false, hasPreviousPage: false, startCursor: null, endCursor: null },
    };
  }
  const key = before ? `before-${before}` : (after ?? 'first');
  return {
    filteredCount: TOTAL,
    edges: [{ node: machine(`${key}-a`) }, { node: machine(`${key}-b`) }],
    pageInfo: {
      hasNextPage: true,
      hasPreviousPage: !!(after || before),
      startCursor: `${key}-start`,
      endCursor: `${key}-end`,
    },
  };
}

/** What the fake server answers, by operation. */
function answer(name: string, variables: Record<string, unknown>) {
  if (name === 'useDevicesQuery' || name === 'useDevicesV1Query') {
    // A cursor changed by hand: the list refuses it with an error and no data.
    if (variables.after === 'c-bogus')
      return { errors: [{ message: 'Invalid cursor', extensions: { code: 'INVALID_CURSOR' } }] };
    return { data: { devices: devicesPage(variables) } };
  }
  if (name === 'useDirectoryGateQuery') return { data: { directoryConnections: { totalCount: 0 } } };
  if (name === 'outdatedClientCountRelayQuery') return { data: { deviceFilters: { clientOutdated: [] } } };
  if (name === 'useDeviceFacetScopeQuery') {
    return { data: { deviceFilters: { statuses: [], connectivity: [], osTypes: [], organizationIds: [] } } };
  }
  return { data: {} };
}

interface SeenRequest {
  name: string;
  variables: Record<string, unknown>;
}

/** The operations the environment was asked for, in order, with their variables. */
let requests: SeenRequest[] = [];
let container: HTMLDivElement;
let root: Root;

const settle = async (ms = 10) => {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, ms));
  });
};

async function render(element: ReactElement) {
  const environment = new Environment({
    network: Network.create(async (request, variables) => {
      requests.push({ name: request.name, variables });
      return answer(request.name, variables) as never;
    }),
    store: new Store(new RecordSource()),
  });
  act(() => root.render(<RelayEnvironmentProvider environment={environment}>{element}</RelayEnvironmentProvider>));
  await settle();
}

/** The page's URL, as the browser shows it. */
const openAt = (path: string, search = '') => window.history.replaceState(null, '', `${path}${search}`);
const urlParams = () => new URLSearchParams(window.location.search);
const pagerRow = () => container.querySelector('[data-table-meta]')?.textContent ?? '';
const text = () => container.textContent ?? '';
/**
 * The query of every history entry the page pushed while `run` ran. The library's navigation shim writes the URL with
 * `history.pushState` / `replaceState`; a filter change is ONE push that already has no cursor.
 */
async function pushedWhile(run: () => Promise<void>): Promise<URLSearchParams[]> {
  const pushState = vi.spyOn(window.history, 'pushState');
  try {
    await run();
    return pushState.mock.calls.map(([, , url]) => new URL(String(url), window.location.href).searchParams);
  } finally {
    pushState.mockRestore();
  }
}
const click = async (element: Element | null | undefined) => {
  expect(element).toBeTruthy();
  act(() => (element as HTMLElement).click());
  await settle();
};
const button = (label: string) =>
  [...container.querySelectorAll('button')].find(
    element => element.getAttribute('aria-label') === label || element.textContent === label,
  );
/** The header's table / tiles switch: its two buttons, in that order. */
const viewSwitch = () => [...container.querySelectorAll('button[aria-pressed]')].slice(0, 2);
/** Types into the search box as a person does, then waits out its debounce into the URL. */
async function typeSearch(value: string) {
  const input = container.querySelector<HTMLInputElement>('input[placeholder^="Search"]');
  expect(input).toBeTruthy();
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  act(() => {
    setValue?.call(input, value);
    input?.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await settle(600);
}

const listReads = () =>
  requests.filter(request => request.name === 'useDevicesQuery' || request.name === 'useDevicesV1Query');

/** jsdom has no layout APIs; every media query matches, so the page is wide enough for the tiles. */
function stubWideLayout() {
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
}

const PANELS = [
  { name: "Tenant Management Phase 2's panel (tenant-management-v2 on)", v2: true, query: 'useDevicesQuery' },
  { name: "main's panel (tenant-management-v2 off)", v2: false, query: 'useDevicesV1Query' },
];

describe.each(PANELS)('$name', ({ v2, query }) => {
  beforeEach(() => {
    stubWideLayout();
    env.appMode = 'saas-tenant';
    useFeatureFlagsStore.getState().reset();
    useFeatureFlagsStore.getState().setFlags([
      { name: 'tenant-management', enabled: true },
      { name: 'tenant-management-v2', enabled: v2 },
      { name: 'data-table-grid', enabled: false },
    ]);
    openAt('/devices');
    requests = [];
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    useFeatureFlagsStore.getState().reset();
  });

  describe('the Devices page', () => {
    it("reads the first page and puts its range over the server's total in the row above the table", async () => {
      await render(<DevicesPanel />);

      expect(text()).toContain('host-first-a');
      expect(listReads().every(request => request.name === query)).toBe(true);
      expect(listReads()[0]?.variables).toMatchObject({ first: 20, after: null, last: null, before: null });
      expect(pagerRow()).toContain('1–2 of 42 devices');
    });

    it('pages forward with Next: the cursor and the page go to the URL, the page is read with first / after', async () => {
      await render(<DevicesPanel />);

      const pushed = await pushedWhile(() => click(button('Go to next page')));

      expect(pushed.map(params => params.toString())).toEqual(['cursor=first-end&page=2']);
      expect(listReads().at(-1)?.variables).toMatchObject({ first: 20, after: 'first-end', last: null, before: null });
      expect(text()).toContain('host-first-end-a');
      expect(pagerRow()).toContain('21–22 of 42 devices');
    });

    it('draws the range and the pager above the tiles too', async () => {
      openAt('/devices', '?viewMode=grid&cursor=c-20&page=2');
      await render(<DevicesPanel />);

      expect(text()).toContain('host-c-20-a');
      expect(pagerRow()).toContain('21–22 of 42 devices');
      expect(button('Go to next page')).toBeTruthy();
    });

    it('keeps the cursor when the view switches between the table and the tiles', async () => {
      openAt('/devices', '?cursor=c-40&page=3');
      await render(<DevicesPanel />);
      const before = listReads().length;

      await click(viewSwitch()[1]);

      expect(urlParams().get('viewMode')).toBe('grid');
      expect(urlParams().get('cursor')).toBe('c-40');
      expect(urlParams().get('page')).toBe('3');
      expect(
        listReads()
          .slice(before)
          .every(request => request.variables.after === 'c-40'),
      ).toBe(true);
      expect(pagerRow()).toContain('41–42 of 42 devices');
    });

    it('drops the cursor in the same URL write that changes the tags (one history entry)', async () => {
      openAt('/devices', '?tags=env:prod&cursor=c-40&page=3');
      await render(<DevicesPanel />);

      const pushed = await pushedWhile(() => click(button('Clear all')));

      expect(pushed.map(params => params.toString())).toEqual(['']);
      expect(listReads().at(-1)?.variables).toMatchObject({ first: 20, after: null });
      expect(pagerRow()).toContain('1–2 of 42 devices');
    });

    it('drops the cursor in the same URL write that carries a new search, and reads the URL search', async () => {
      openAt('/devices', '?cursor=c-40&page=3');
      await render(<DevicesPanel />);

      const pushed = await pushedWhile(() => typeSearch('vpn'));

      expect(pushed.map(params => params.toString())).toEqual(['search=vpn']);
      expect(listReads().at(-1)?.variables).toMatchObject({ search: 'vpn', first: 20, after: null });
      expect(listReads().some(request => request.variables.search === 'vpn' && request.variables.after)).toBe(false);
    });

    it('drops an empty page 2 to page 1 (the server ignored the cursor)', async () => {
      openAt('/devices', '?cursor=c-gone&page=2');
      await render(<DevicesPanel />);
      await settle();

      expect(urlParams().has('cursor')).toBe(false);
      expect(listReads().at(-1)?.variables).toMatchObject({ first: 20, after: null });
      expect(text()).toContain('host-first-a');
      expect(pagerRow()).toContain('1–2 of 42 devices');
    });

    it('drops a cursor the server refuses to page 1, with no error screen', async () => {
      openAt('/devices', '?cursor=c-bogus&page=3');
      await render(<DevicesPanel />);
      await settle();

      expect(urlParams().has('cursor')).toBe(false);
      expect(text()).not.toContain("Couldn't load devices.");
      expect(text()).toContain('host-first-a');
    });

    it("in SaaS mode a shared link's Previous asks the server for the page before (last / before)", async () => {
      openAt('/devices', '?cursor=c-40&page=3');
      await render(<DevicesPanel />);

      await click(button('Go to previous page'));

      expect(urlParams().get('cursor')).toBe('c-40-start');
      expect(urlParams().get('page')).toBe('2');
      expect(urlParams().get('dir')).toBe('before');
      expect(listReads().at(-1)?.variables).toMatchObject({ first: null, after: null, last: 20, before: 'c-40-start' });
      expect(text()).toContain('host-before-c-40-start-a');
      expect(pagerRow()).toContain('21–22 of 42 devices');
    });

    it('on the OSS tenant no request carries before: Previous is off on a shared link, a backward link reads forward', async () => {
      env.appMode = 'oss-tenant';
      openAt('/devices', '?cursor=c-40&page=3');
      await render(<DevicesPanel />);

      expect((button('Go to previous page') as HTMLButtonElement | undefined)?.disabled).toBe(true);

      act(() => root.unmount());
      root = createRoot(container);
      openAt('/devices', '?cursor=c-40&page=2&dir=before');
      await render(<DevicesPanel />);

      expect(listReads().at(-1)?.variables).toMatchObject({ first: 20, after: 'c-40' });
      expect(listReads().every(request => request.variables.before == null && request.variables.last == null)).toBe(
        true,
      );
    });
  });

  describe('the Trash', () => {
    it("pages with its own organizationId kept, the pager's keys unprefixed", async () => {
      openAt('/devices/trash', '?organizationId=org-1');
      await render(<DevicesTrash />);

      expect(pagerRow()).toContain('1–2 of 42 devices');
      await click(button('Go to next page'));

      expect(urlParams().get('organizationId')).toBe('org-1');
      expect(urlParams().get('cursor')).toBe('first-end');
      expect(listReads().at(-1)?.variables).toMatchObject({
        filter: expect.objectContaining({ statuses: ['PENDING_DELETION', 'DELETED', 'ARCHIVED'] }),
        first: 20,
        after: 'first-end',
      });
      expect(pagerRow()).toContain('21–22 of 42 devices');
    });
  });

  describe("a customer's Devices tab", () => {
    const PATH = '/customers/details';

    it("pages into devicesCursor and devicesPage, and leaves the unprefixed and other tabs' keys alone", async () => {
      openAt(PATH, '?id=org-1&tab=devices&cursor=c-other&page=7&ticketsCursor=t-9');
      await render(<CustomerDevicesTab organizationId="org-1" />);

      expect(listReads()[0]?.variables).toMatchObject({
        filter: expect.objectContaining({ organizationIds: ['org-1'] }),
        first: 20,
        after: null,
      });
      expect(pagerRow()).toContain('1–2 of 42 devices');

      await click(button('Go to next page'));

      expect(urlParams().get('devicesCursor')).toBe('first-end');
      expect(urlParams().get('devicesPage')).toBe('2');
      expect(urlParams().get('cursor')).toBe('c-other');
      expect(urlParams().get('page')).toBe('7');
      expect(urlParams().get('ticketsCursor')).toBe('t-9');
      expect(listReads().at(-1)?.variables).toMatchObject({ first: 20, after: 'first-end' });
      expect(pagerRow()).toContain('21–22 of 42 devices');
    });

    it("reads devicesSearch, devicesViewMode and devicesCursor, never the page's own", async () => {
      openAt(
        PATH,
        '?id=org-1&tab=devices&search=other&viewMode=grid&devicesSearch=vpn&devicesCursor=c-40&devicesPage=3',
      );
      await render(<CustomerDevicesTab organizationId="org-1" />);

      expect(listReads()[0]?.variables).toMatchObject({ search: 'vpn', first: 20, after: 'c-40' });
      expect(pagerRow()).toContain('41–42 of 42 devices');
      // The page's unprefixed `viewMode` is not the tab's: the tab draws its table.
      expect(viewSwitch().map(element => element.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
    });

    it('draws its tiles for devicesViewMode, and the switch writes devicesViewMode with the cursor kept', async () => {
      openAt(PATH, '?id=org-1&tab=devices&devicesViewMode=grid&devicesCursor=c-40&devicesPage=3');
      await render(<CustomerDevicesTab organizationId="org-1" />);

      expect(viewSwitch().map(element => element.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
      await click(viewSwitch()[0]);

      // The table is the default view: its key leaves the URL.
      expect(urlParams().has('devicesViewMode')).toBe(false);
      expect(viewSwitch().map(element => element.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
      expect(urlParams().has('viewMode')).toBe(false);
      expect(urlParams().get('devicesCursor')).toBe('c-40');
      expect(pagerRow()).toContain('41–42 of 42 devices');
    });

    it('drops devicesCursor in the same URL write that carries a new search, under its own key', async () => {
      openAt(PATH, '?id=org-1&tab=devices&search=other&devicesCursor=c-40&devicesPage=3');
      await render(<CustomerDevicesTab organizationId="org-1" />);

      const pushed = await pushedWhile(() => typeSearch('vpn'));

      expect(pushed.map(params => params.toString())).toEqual(['id=org-1&tab=devices&search=other&devicesSearch=vpn']);
      expect(listReads().at(-1)?.variables).toMatchObject({ search: 'vpn', after: null });
    });
  });
});

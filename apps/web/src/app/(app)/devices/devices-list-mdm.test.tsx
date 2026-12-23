/**
 * A Windows device's lock or wipe on the device table (Figma 6158:250911, 6158:256829): the lib's mark after its name,
 * and the row menu's MDM state from the same read. Over the real panels (`tenant-management-v2` on and off) and a fake
 * network; the row menu is a probe of the MDM state it is given.
 *
 * What matters:
 * - with windows-mdm on, one read of the page's Windows rows (never the macOS one), apart from the list's query
 * - LOCKED draws the lock, WIPE_PENDING the eraser; an enrolled PC draws nothing
 * - a Lock answer landing in the store turns the row's mark, with no new read
 * - the auto-refresh tick reads the marks again with the page
 * - nothing is read with windows-mdm off, in the tiles, or on the Trash
 *
 * And the MDM group of the Device funnel (Figma 6158:252565), over the real address:
 * - Locked and Wiped with the facet's counts, read apart from the other funnels' counts, so a failure costs only them
 * - a pick narrows the list and lives in the address: a reload keeps it, Reset clears it
 * - with windows-mdm off, or on the Trash: no group, no request for it, and a pick in the address narrows nothing
 */

import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { createOperationDescriptor, Environment, Network, RecordSource, Store } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import lockDeviceDialogMutation from '@/__generated__/lockDeviceDialogMutation.graphql';
import { MdmStatus } from '@/generated/schema-enums';
import { toGlobalId } from '@/lib/relay-id';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';

const env = vi.hoisted(() => ({
  router: { push: () => undefined, replace: () => undefined, back: () => undefined },
  tick: null as (() => Promise<unknown>) | null,
}));

// RBAC (CU-17tkuw6b73x): roles off, as before; who may see what is not under test here.
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).rolesOff(),
);
vi.mock('next/navigation', () => ({
  useRouter: () => env.router,
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
// Windows MDM is SaaS only.
vi.mock('@/lib/runtime-config', async importOriginal => {
  const actual = await importOriginal<{ runtimeEnv: object }>();
  return { ...actual, runtimeEnv: { ...actual.runtimeEnv, appMode: () => 'saas-tenant' } };
});
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => false }));
// The auto-refresh's tick, called by hand: its timer waits for the subscription's answer, and no guard is mounted.
vi.mock('@/app/hooks/use-auto-refresh', async importOriginal => {
  const actual = await importOriginal<{ useAutoRefresh: (options: { refetch?: () => Promise<unknown> }) => unknown }>();
  return {
    ...actual,
    useAutoRefresh: (options: { refetch?: () => Promise<unknown> }) => {
      if (options.refetch) env.tick = options.refetch;
      return actual.useAutoRefresh(options);
    },
  };
});
vi.mock('@/app/(app)/devices/hooks/use-device-filters', () => ({
  useDeviceFilters: () => ({
    statuses: [{ value: 'MANAGED', label: 'Managed', count: 4 }],
    deviceTypes: [],
    osTypes: [],
    organizationIds: [],
    tagKeys: [],
    filteredCount: 4,
  }),
  useRefetchDeviceFilters: () => async () => undefined,
}));
vi.mock('@/app/(app)/devices/hooks/use-remote-access-policy', () => ({ useRowRemoteAccessPolicies: () => undefined }));
// The row menu draws what its MDM group would be drawn from (`device-actions-dropdown.test.tsx` draws the group).
vi.mock('@/app/(app)/devices/components/device-actions-dropdown', async () => {
  const { useRowMdmSource } = await import('@/app/(app)/devices/mdm/hooks/use-row-mdm');
  return {
    DeviceActionsDropdown: ({ device }: { device: { machineId: string } }) => (
      <span data-row-menu={device.machineId} data-row-mdm={useRowMdmSource(device)?.status ?? 'none'} />
    ),
  };
});

// Vitest runs no Relay Babel transform, so the tags resolve to their compiled artifacts, as the transform makes them.
vi.mock('react-relay', async importOriginal => {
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
    'deviceMdmMenuFields_machine',
  ];
  const loaded = await Promise.all(names.map(name => import(`@/__generated__/${name}.graphql.ts`)));
  const artifacts = Object.fromEntries(names.map((name, index) => [name, loaded[index].default]));
  const actual = await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>();
  return {
    ...actual.default,
    ...actual,
    graphql: (strings: TemplateStringsArray) => {
      const name = /(?:fragment|query|mutation)\s+(\w+)/.exec(strings.join(''))?.[1] ?? '';
      return artifacts[name] ?? {};
    },
  };
});

import { DevicesPanel } from '@/app/components/shared/devices-panel';
import DevicesTrash from './trash/page';

const ROWS = [
  { key: 'locked', osType: 'WINDOWS' },
  { key: 'wiping', osType: 'WINDOWS' },
  { key: 'enrolled', osType: 'WINDOWS' },
  { key: 'mac', osType: 'MACOS' },
];

const machineId = (key: string) => `machine-${key}`;
const nodeId = (key: string) => toGlobalId('Machine', machineId(key));

/** A device as the list selects it. */
function machine({ key, osType }: (typeof ROWS)[number]) {
  return {
    id: nodeId(key),
    machineId: machineId(key),
    hostname: `host-${key}`,
    displayName: null,
    nickname: null,
    osType,
    status: 'MANAGED',
    connectivity: 'OFFLINE',
    lastSeen: null,
    type: 'DESKTOP',
    organization: null,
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

/** What the server says of each Windows row's MDM. */
let mdm: Record<string, string>;
/** Set to fail the MDM group's counts. */
let mdmFacetFails = false;

function answer(name: string, variables: Record<string, unknown>) {
  if (name === 'useDevicesQuery' || name === 'useDevicesV1Query') {
    return {
      data: {
        devices: {
          filteredCount: ROWS.length,
          edges: ROWS.map(row => ({ node: machine(row) })),
          pageInfo: { hasNextPage: false, hasPreviousPage: false, startCursor: null, endCursor: null },
        },
      },
    };
  }
  if (name === 'useRowMdmQuery') {
    const keys = ROWS.map(row => row.key);
    return {
      data: {
        nodes: (variables.ids as string[]).map(id => {
          const key = keys.find(candidate => nodeId(candidate) === id) ?? '';
          const status = mdm[key];
          return {
            __typename: 'Machine',
            id,
            machineId: machineId(key),
            mdm: status ? { status, notSupportedReason: null, actions: [] } : null,
          };
        }),
      },
    };
  }
  if (name === 'useMdmFacetQuery') {
    if (mdmFacetFails) throw new Error('facet failed');
    return {
      data: {
        deviceFilters: {
          mdmStatuses: [
            { value: MdmStatus.ENROLLED, count: 9 },
            { value: MdmStatus.WIPE_PENDING, count: 8 },
            { value: MdmStatus.LOCKED, count: 2 },
          ],
        },
      },
    };
  }
  if (name === 'useDirectoryGateQuery') return { data: { directoryConnections: { totalCount: 0 } } };
  if (name === 'outdatedClientCountRelayQuery') return { data: { deviceFilters: { clientOutdated: [] } } };
  if (name === 'useDeviceFacetScopeQuery') {
    return { data: { deviceFilters: { statuses: [], connectivity: [], osTypes: [], organizationIds: [] } } };
  }
  return { data: {} };
}

let requests: { name: string; variables: Record<string, unknown> }[] = [];
let environment: Environment;
let container: HTMLDivElement;
let root: Root;

const settle = async () => {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 10));
  });
};

async function render(element: ReactElement) {
  environment = new Environment({
    network: Network.create(async (request, variables) => {
      requests.push({ name: request.name, variables });
      return answer(request.name, variables) as never;
    }),
    store: new Store(new RecordSource()),
  });
  act(() => root.render(<RelayEnvironmentProvider environment={environment}>{element}</RelayEnvironmentProvider>));
  await settle();
}

const openAt = (path: string, search = '') => window.history.replaceState(null, '', `${path}${search}`);
const mdmReads = () => requests.filter(request => request.name === 'useRowMdmQuery');
const facetReads = () => requests.filter(request => request.name === 'useMdmFacetQuery');
/** The filter of each list request, in order. */
const listFilters = () =>
  requests
    .filter(request => request.name === 'useDevicesQuery' || request.name === 'useDevicesV1Query')
    .map(request => request.variables.filter as Record<string, unknown>);
const button = (name: RegExp) =>
  [...document.body.querySelectorAll('button')].find(candidate => name.test(candidate.textContent ?? ''));
const click = async (target: HTMLElement | null | undefined) => {
  if (!target) throw new Error('nothing to click');
  act(() => target.click());
  await settle();
};
const openFunnel = () => click(container.querySelector<HTMLElement>('[aria-label="Filter by Management"]'));
const groups = () => [...document.body.querySelectorAll('h1,h2,h3,h4,h5,h6')].map(heading => heading.textContent);
/** The marks after the names, in row order. */
const marks = () =>
  [...container.querySelectorAll('[data-device-mdm]')].map(mark => mark.getAttribute('data-device-mdm'));
/** What each row menu's MDM group reads, by row. */
const rowMenus = () =>
  Object.fromEntries(
    [...container.querySelectorAll('[data-row-menu]')].map(menu => [
      menu.getAttribute('data-row-menu'),
      menu.getAttribute('data-row-mdm'),
    ]),
  );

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

function setFlags({ v2, windowsMdm }: { v2: boolean; windowsMdm: boolean }) {
  useFeatureFlagsStore.getState().reset();
  useFeatureFlagsStore.getState().setFlags([
    { name: 'tenant-management', enabled: true },
    { name: 'tenant-management-v2', enabled: v2 },
    { name: 'data-table-grid', enabled: false },
    { name: 'windows-mdm', enabled: windowsMdm },
  ]);
}

describe.each([
  { name: "Tenant Management Phase 2's panel", v2: true },
  { name: "main's panel", v2: false },
])('$name', ({ v2 }) => {
  beforeEach(() => {
    stubWideLayout();
    setFlags({ v2, windowsMdm: true });
    mdm = {
      locked: MdmStatus.LOCKED,
      wiping: MdmStatus.WIPE_PENDING,
      enrolled: MdmStatus.ENROLLED,
    };
    env.tick = null;
    mdmFacetFails = false;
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

  it("reads the page's Windows rows once and marks the locked and the wiping one", async () => {
    await render(<DevicesPanel />);

    expect(mdmReads()).toHaveLength(1);
    expect(mdmReads()[0]?.variables.ids).toEqual([nodeId('locked'), nodeId('wiping'), nodeId('enrolled')]);
    expect(marks()).toEqual([MdmStatus.LOCKED, MdmStatus.WIPE_PENDING]);
    expect(rowMenus()).toEqual({
      [machineId('locked')]: MdmStatus.LOCKED,
      [machineId('wiping')]: MdmStatus.WIPE_PENDING,
      [machineId('enrolled')]: MdmStatus.ENROLLED,
      [machineId('mac')]: 'none',
    });
  });

  it("turns a row's mark from a Lock answer in the store, without reading again", async () => {
    await render(<DevicesPanel />);

    act(() =>
      environment.commitPayload(
        createOperationDescriptor(lockDeviceDialogMutation, { input: { machineId: machineId('enrolled') } }),
        {
          lockWindowsDevice: {
            id: nodeId('enrolled'),
            machineId: machineId('enrolled'),
            mdm: { status: MdmStatus.LOCK_PENDING, notSupportedReason: null, enrollmentError: null, actions: [] },
            lock: null,
            wipe: null,
          },
        },
      ),
    );

    expect(marks()).toEqual([MdmStatus.LOCKED, MdmStatus.WIPE_PENDING, MdmStatus.LOCK_PENDING]);
    expect(rowMenus()[machineId('enrolled')]).toBe(MdmStatus.LOCK_PENDING);
    expect(mdmReads()).toHaveLength(1);
  });

  it('reads the marks again on the auto-refresh tick', async () => {
    await render(<DevicesPanel />);
    mdm.wiping = MdmStatus.WIPED;

    await act(async () => {
      await env.tick?.();
    });

    expect(mdmReads()).toHaveLength(2);
    expect(marks()).toEqual([MdmStatus.LOCKED, MdmStatus.WIPED]);
  });

  it('reads nothing and marks nothing with Windows MDM off', async () => {
    setFlags({ v2, windowsMdm: false });
    await render(<DevicesPanel />);

    expect(container.textContent).toContain('host-locked');
    expect(mdmReads()).toHaveLength(0);
    expect(marks()).toEqual([]);
    expect(Object.values(rowMenus())).toEqual(['none', 'none', 'none', 'none']);
  });

  it('offers Locked and Wiped in the Device funnel, with the counts of its own read', async () => {
    await render(<DevicesPanel />);
    await openFunnel();

    expect(groups()).toContain('MDM');
    expect(button(/^Locked/)?.textContent).toMatch(/^Locked\s*2$/);
    expect(button(/^Wiped/)?.textContent).toMatch(/^Wiped\s*0$/);
    expect(facetReads()).toHaveLength(1);
  });

  it('lists what is picked, through the address, and everything again after Reset', async () => {
    await render(<DevicesPanel />);
    expect(listFilters().at(-1)).not.toHaveProperty('mdmStatuses');

    await openFunnel();
    await click(button(/^Locked/));
    await click(button(/^Apply$/));
    expect(window.location.search).toBe('?mdmStatuses=LOCKED');
    // The mocked router reads the address on a render.
    await render(<DevicesPanel />);
    expect(listFilters().at(-1)).toMatchObject({ mdmStatuses: [MdmStatus.LOCKED] });

    const narrowed = listFilters().length;
    await openFunnel();
    await click(button(/^Reset$/));
    expect(window.location.search).toBe('');
    await render(<DevicesPanel />);
    for (const filter of listFilters().slice(narrowed)) expect(filter).not.toHaveProperty('mdmStatuses');
  });

  it('keeps the pick through a reload: the first request already has it', async () => {
    openAt('/devices', '?mdmStatuses=LOCKED');
    await render(<DevicesPanel />);

    expect(listFilters().map(filter => filter.mdmStatuses)).toEqual([[MdmStatus.LOCKED]]);
  });

  it('keeps the other funnels when its counts fail, and the group only to untick a pick', async () => {
    mdmFacetFails = true;
    await render(<DevicesPanel />);
    await openFunnel();
    expect(groups()).toContain('Management');
    expect(groups()).not.toContain('MDM');
    act(() => root.render(null));

    openAt('/devices', '?mdmStatuses=WIPED');
    await render(<DevicesPanel />);
    await openFunnel();
    expect(groups()).toContain('MDM');
    expect(button(/^Wiped/)?.textContent).toMatch(/^Wiped\s*0$/);
  });

  it('has no MDM group, asks for none and ignores a pick in the address with Windows MDM off', async () => {
    setFlags({ v2, windowsMdm: false });
    openAt('/devices', '?mdmStatuses=LOCKED');
    await render(<DevicesPanel />);
    await openFunnel();

    expect(groups()).toContain('Management');
    expect(groups()).not.toContain('MDM');
    expect(facetReads()).toHaveLength(0);
    expect(listFilters().length).toBeGreaterThan(0);
    for (const filter of listFilters()) expect(filter).not.toHaveProperty('mdmStatuses');
  });

  it('has none on the Trash either', async () => {
    openAt('/devices/trash', '?mdmStatuses=LOCKED');
    await render(<DevicesTrash />);

    expect(facetReads()).toHaveLength(0);
    for (const filter of listFilters()) expect(filter).not.toHaveProperty('mdmStatuses');
  });

  // The panel is mounted, in its loading form, while the flags are out: the address's pick must be in the first request.
  it.each([
    { windowsMdm: true, expected: MdmStatus.LOCKED },
    { windowsMdm: false, expected: undefined },
  ])(
    'asks once, with what the address narrows to, when windows-mdm answers $windowsMdm late',
    async ({ windowsMdm, expected }) => {
      useFeatureFlagsStore.getState().reset();
      openAt('/devices', '?mdmStatuses=LOCKED');
      await render(<DevicesPanel />);
      expect(requests).toEqual([]);

      act(() => setFlags({ v2, windowsMdm }));
      await settle();
      expect(listFilters().map(filter => filter.mdmStatuses?.toString())).toEqual([expected]);
    },
  );

  it('reads nothing for the tiles, which draw no mark', async () => {
    openAt('/devices', '?viewMode=grid');
    await render(<DevicesPanel />);

    expect(container.textContent).toContain('host-locked');
    expect(mdmReads()).toHaveLength(0);
  });

  it('reads nothing on the Trash, whose rows take no command', async () => {
    openAt('/devices/trash');
    await render(<DevicesTrash />);

    expect(container.textContent).toContain('host-locked');
    expect(mdmReads()).toHaveLength(0);
  });
});

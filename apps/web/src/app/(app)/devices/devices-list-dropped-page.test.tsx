/**
 * A customer's Devices tab, left while its list was being read in the background and shown again after the store
 * dropped that page: it draws the customer's devices, not "Couldn't load devices." Under both panels
 * (`tenant-management-v2` on: Tenant Management Phase 2's list; off: main's). Over the real panels, a real Relay store
 * and a fake network.
 *
 * Why it could fail: the list is read `store-and-network`, so a visit draws the stored page and reads it again behind
 * it. When that read answers after the tab is gone, react-relay's `QueryResource` keeps the answer in a cache entry
 * that nothing retains. The store's garbage collection then drops the page, and the next visit with the same
 * variables takes that entry as it is, without checking the store: `devices` read `undefined`, and
 * `data.devices.edges` threw into the panel's boundary (CU-17tkuw6h6dc's live check, 2026-12-22). A read that failed
 * after the tab was gone came back the same way, as an error nobody had asked for. The panel's boundary now gives every
 * visit its own `fetchKey` (`content-error-boundary.tsx`), so no visit finds the entry an earlier one left behind.
 *
 * In the app the store keeps the last 20 released queries (`lib/relay/environment.ts`), so the page survives a quick
 * look elsewhere and goes after a few more pages. Here the store keeps none (`gcReleaseBufferSize: 0`) and the test
 * holds the page itself between the visits (`keepListPage`), then lets go of it. The app's shell always holds queries
 * of its own, so the store's root record is never collected; one held query stands in for them.
 */

import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import {
  createOperationDescriptor,
  type Disposable,
  Environment,
  type GraphQLResponse,
  Network,
  RecordSource,
  Store,
} from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';

const env = vi.hoisted(() => ({
  router: { push: () => undefined, replace: () => undefined, back: () => undefined },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => env.router,
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock('@/lib/runtime-config', async importOriginal => {
  const actual = await importOriginal<{ runtimeEnv: object }>();
  return { ...actual, runtimeEnv: { ...actual.runtimeEnv, appMode: () => 'saas-tenant' } };
});
// Who may see and change this is not what this file is about: roles off, as every environment is today.
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).rolesOff(),
);
// The auto-refresh waits for the subscription's answer: no guard is mounted here.
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => false }));
// The fleet facets, the row menus and their remote-access policies read their own data: not what this file is about.
vi.mock('@/app/(app)/devices/hooks/use-device-filters', () => ({
  useDeviceFilters: () => ({
    statuses: [{ value: 'MANAGED', label: 'Managed', count: 2 }],
    deviceTypes: [],
    osTypes: [{ value: 'WINDOWS', label: 'Windows', count: 2 }],
    organizationIds: [{ value: 'org-1', label: 'Acme', count: 2 }],
    tagKeys: [],
    filteredCount: 2,
  }),
  useRefetchDeviceFilters: () => () => Promise.resolve(undefined),
}));
vi.mock('@/app/(app)/devices/components/device-actions-dropdown', () => ({ DeviceActionsDropdown: () => null }));
vi.mock('@/app/(app)/devices/hooks/use-remote-access-policy', () => ({ useRowRemoteAccessPolicies: () => undefined }));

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

import useDevicesQueryArtifact from '@/__generated__/useDevicesQuery.graphql';
import useDevicesV1QueryArtifact from '@/__generated__/useDevicesV1Query.graphql';
import useDirectoryGateQueryArtifact from '@/__generated__/useDirectoryGateQuery.graphql';
import { CustomerDevicesTab } from '../customers/components/details-tabs/customer-devices-tab';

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

/** The customer's three devices. */
const LIST_PAGE = {
  devices: {
    filteredCount: 3,
    edges: ['a', 'b', 'c'].map(key => ({ node: machine(key) })),
    pageInfo: { hasNextPage: false, hasPreviousPage: false, startCursor: 's', endCursor: 'e' },
  },
};

const isListRead = (name: string) => name === 'useDevicesQuery' || name === 'useDevicesV1Query';

/** While set, a list read answers with no `devices` at all (a server that never does: the page stays missing). */
let listAnswersWithoutDevices = false;

/** What the fake server answers, by operation. */
function answer(name: string): GraphQLResponse {
  if (isListRead(name)) return { data: listAnswersWithoutDevices ? {} : LIST_PAGE };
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

let requests: SeenRequest[] = [];
/** While set, a list read waits here for `answerHeldReads` instead of answering at once. */
let holdListReads = false;
/** While set, a held list read fails when it is let go. */
let failHeldReads = false;
let heldReads: (() => void)[] = [];
let environment: Environment;
let container: HTMLDivElement;
let root: Root;

const settle = async (ms = 10) => {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, ms));
  });
};

/** One page of the app at a time, as the router swaps them: the tab, or the page the user went to instead. */
async function show(element: ReactElement | null) {
  act(() =>
    root.render(<RelayEnvironmentProvider environment={environment}>{element ?? <div />}</RelayEnvironmentProvider>),
  );
  await settle();
}

/**
 * Settles until `done` holds, for at most a second: React reveals a boundary whose fallback was shown up to 300ms
 * later, and a reread suspends the tab twice (its own wait, then its request).
 */
async function settleUntil(done: () => boolean) {
  for (let waited = 0; waited < 1000 && !done(); waited += 50) await settle(50);
}

async function answerHeldReads() {
  const held = heldReads;
  heldReads = [];
  for (const release of held) release();
  await settle();
}

const listReads = () => requests.filter(request => isListRead(request.name));
const text = () => container.textContent ?? '';

const PANELS = [
  { name: "Tenant Management Phase 2's panel (tenant-management-v2 on)", v2: true, artifact: useDevicesQueryArtifact },
  { name: "main's panel (tenant-management-v2 off)", v2: false, artifact: useDevicesV1QueryArtifact },
];

describe.each(PANELS)('$name', ({ v2, artifact }) => {
  /** The store holds the tab's page between two visits, as the app's release buffer does; dispose to let it go. */
  const keepListPage = (): Disposable => {
    const variables = listReads()[0]?.variables;
    expect(variables).toBeTruthy();
    return environment.retain(createOperationDescriptor(artifact, variables ?? {}));
  };

  beforeEach(() => {
    const Observer = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    globalThis.ResizeObserver = Observer;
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
    useFeatureFlagsStore.getState().setFlags([
      { name: 'tenant-management', enabled: true },
      { name: 'tenant-management-v2', enabled: v2 },
      { name: 'data-table-grid', enabled: false },
    ]);
    window.history.replaceState(null, '', '/customers/details?id=org-1&tab=devices');
    requests = [];
    holdListReads = false;
    heldReads = [];
    failHeldReads = false;
    listAnswersWithoutDevices = false;
    environment = new Environment({
      network: Network.create(async (request, variables) => {
        requests.push({ name: request.name, variables });
        const response = answer(request.name);
        if (!holdListReads || !isListRead(request.name)) return response;
        return new Promise<GraphQLResponse>((resolve, reject) =>
          heldReads.push(() => (failHeldReads ? reject(new Error('Bad gateway')) : resolve(response))),
        );
      }),
      // Nothing released is kept: what leaves the screen goes at the next collection (see the file's comment).
      store: new Store(new RecordSource(), { gcReleaseBufferSize: 0 }),
    });
    // The shell's own queries (here one that reads nothing) keep the store's root record for the whole session.
    environment.retain(createOperationDescriptor(useDirectoryGateQueryArtifact, { list: false }));
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    useFeatureFlagsStore.getState().reset();
  });

  /**
   * The customer's Devices tab is drawn twice; the second time the user leaves (the Devices crumb) before its
   * background read answers. Ends on the page the user went to instead, the read answered, the tab's page held.
   */
  async function leaveDuringTheBackgroundRead(): Promise<Disposable> {
    await show(<CustomerDevicesTab organizationId="org-1" />);
    expect(text()).toContain('host-a');
    const kept = keepListPage();
    await show(null);

    holdListReads = true;
    await show(<CustomerDevicesTab organizationId="org-1" />);
    // The stored page is drawn at once, while it is read again behind it.
    expect(text()).toContain('host-a');
    expect(heldReads).toHaveLength(1);
    await show(null);
    holdListReads = false;
    await answerHeldReads();
    expect(listReads()).toHaveLength(2);
    return kept;
  }

  /** The same, and a few pages later the store has dropped the tab's page. */
  async function loseTheTabsPage() {
    const kept = await leaveDuringTheBackgroundRead();
    kept.dispose();
    await settle();
  }

  it("draws the customer's devices when the tab is shown again after the store dropped its page", async () => {
    await loseTheTabsPage();

    await show(<CustomerDevicesTab organizationId="org-1" />);
    await settleUntil(() => text().includes('host-a'));

    expect(text()).not.toContain("Couldn't load devices.");
    expect(text()).toContain('host-a');
    expect(text()).toContain('host-c');
    // The page the store lost was read again, once.
    expect(listReads()).toHaveLength(3);
  });

  it("shows Couldn't load devices. when the page is still missing after it was read again, and asks once", async () => {
    await loseTheTabsPage();
    listAnswersWithoutDevices = true;

    await show(<CustomerDevicesTab organizationId="org-1" />);
    await settleUntil(() => text().includes("Couldn't load devices."));

    expect(text()).toContain("Couldn't load devices.");
    expect(listReads()).toHaveLength(3);

    // Try Again asks once more, and draws the devices once the server answers with them.
    listAnswersWithoutDevices = false;
    const tryAgain = [...container.querySelectorAll('button')].find(button => button.textContent === 'Try Again');
    act(() => tryAgain?.click());
    await settleUntil(() => text().includes('host-a'));
    expect(text()).toContain('host-a');
    expect(listReads()).toHaveLength(4);
  });

  it('reads the list again on the next visit while the store still has its page', async () => {
    await leaveDuringTheBackgroundRead();

    await show(<CustomerDevicesTab organizationId="org-1" />);
    await settleUntil(() => listReads().length === 3);

    expect(text()).toContain('host-a');
    expect(listReads()).toHaveLength(3);
  });

  it('does not show a background read that failed after the tab was left', async () => {
    failHeldReads = true;
    await leaveDuringTheBackgroundRead();

    await show(<CustomerDevicesTab organizationId="org-1" />);
    await settleUntil(() => text().includes('host-a'));

    expect(text()).not.toContain("Couldn't load devices.");
    expect(text()).toContain('host-a');
    expect(listReads()).toHaveLength(3);
  });
});

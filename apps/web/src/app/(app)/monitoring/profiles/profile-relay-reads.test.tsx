/**
 * The Windows profile reads that run on Relay, over a fake network:
 * - a profile's page draws "unavailable" for a profile that is gone, keeping its back button
 * - a profile's devices: the URL's customer and status filters reach the server, a new filter reads the first page, the
 *   total is the server's, a retry reads the page again, and Open Incident leads where the Incident cell does
 * - Mingo's profile picker searches on the server and asks for the next page there
 */

import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, Network, RecordSource, Store } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CustomerLimit } from '@/app/hooks/use-customer-limit';
import { answerTableFlag, stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import { toGlobalId } from '@/lib/relay-id';
import { routes } from '@/lib/routes';

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }));
/** Whether the signed-in person is limited to some customers (RBAC customer scope, CU-17tkuw6b742). */
const customers = vi.hoisted(() => ({ limit: 'every' as CustomerLimit }));
vi.mock('@/app/hooks/use-customer-limit', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).customersOf(customers),
);
// RBAC (CU-17tkuw6b73x): roles off, every action's requirement met, as before.
vi.mock('@/app/hooks/use-permission-gate', async importOriginal => ({
  ...(await importOriginal<object>()),
  usePermissionRequirement: () => ({ met: true, reason: '' }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
// The auto-refresh waits for the subscription's answer: no guard is mounted here.
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => false }));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast: vi.fn() }),
}));
// The profile page's ticket summary, which reads ticket statuses and people of its own.
vi.mock('@/app/(app)/tickets/statuses/hooks/use-ticket-statuses-query', () => ({
  useTicketStatusesQuery: () => ({ data: undefined }),
}));
vi.mock('@/app/hooks/use-users-by-id', () => ({ useUsersById: () => ({ users: new Map() }) }));
// The row menu as plain buttons, so a test can choose an action.
vi.mock('@flamingo-stack/openframe-frontend-core/components/ui', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ActionsMenuDropdown: ({ groups }: { groups: { items: { id: string; label: string; onClick?: () => void }[] }[] }) => (
    <>
      {groups
        .flatMap(group => group.items)
        .map(item => (
          <button key={item.id} type="button" onClick={item.onClick}>
            {item.label}
          </button>
        ))}
    </>
  ),
}));
// Vitest runs no Relay Babel transform, so the tags resolve to their compiled artifacts, as the transform makes them.
vi.mock('react-relay', async importOriginal => {
  const names = [
    'profileDetailQuery',
    'profileRecord_profile',
    'profileRecord_rule',
    'profileDeviceTableQuery',
    'profileResultRow_machine',
    'useProfileCustomersQuery',
    'useProfileIncidentsQuery',
    'useProfileMutationsRetryMutation',
    'mdmProfileItemsList_query',
    'mdmProfileItemsListQuery',
  ];
  const loaded = await Promise.all([
    import('@/__generated__/profileDetailQuery.graphql'),
    import('@/__generated__/profileRecord_profile.graphql'),
    import('@/__generated__/profileRecord_rule.graphql'),
    import('@/__generated__/profileDeviceTableQuery.graphql'),
    import('@/__generated__/profileResultRow_machine.graphql'),
    import('@/__generated__/useProfileCustomersQuery.graphql'),
    import('@/__generated__/useProfileIncidentsQuery.graphql'),
    import('@/__generated__/useProfileMutationsRetryMutation.graphql'),
    import('@/__generated__/mdmProfileItemsList_query.graphql'),
    import('@/__generated__/mdmProfileItemsListQuery.graphql'),
  ]);
  const artifacts = Object.fromEntries(names.map((name, index) => [name, loaded[index].default]));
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

import { MdmProfileItemsList } from '@/app/(app)/mingo/context/mdm-profile-items-list';
import { ProfileDetail } from './profile-detail';
import { ProfileDeviceResults } from './profile-device-results';
import { ProfileDeviceTable } from './profile-device-table';

const failedDevice = {
  machine: {
    id: 'machine-global-1',
    machineId: 'PC-1',
    nickname: null,
    hostname: 'pc-1',
    displayName: 'Reception PC',
    organization: { id: 'org-global-1', organizationId: 'customer-1', name: 'Alpha' },
  },
  status: 'FAILED',
  detail: 'The setting was refused.',
  updatedAt: '2026-12-08T10:00:00Z',
  incidentId: null,
};

const CUSTOMERS = [
  { __typename: 'Organization', id: 'org-global-1', organizationId: 'customer-1', name: 'Alpha', image: null },
  { __typename: 'Organization', id: 'org-global-2', organizationId: 'customer-2', name: 'Beta', image: null },
];

const deviceOf = (index: number) => ({
  ...failedDevice,
  machine: { ...failedDevice.machine, id: `machine-global-${index}`, machineId: `PC-${index}` },
});

/** 45 devices, 20 a page; Beta has one of them. */
function devicesPage({ organizationIds, after }: Record<string, unknown>) {
  if (organizationIds)
    return { edges: [{ node: deviceOf(45) }], pageInfo: { endCursor: 'b-1', hasNextPage: false }, filteredCount: 1 };
  const first = after ? 21 : 1;
  return {
    edges: Array.from({ length: 20 }, (_, index) => ({ node: deviceOf(first + index) })),
    pageInfo: { endCursor: after ? 'c-40' : 'c-20', hasNextPage: true },
    filteredCount: 45,
  };
}

const pickerPage = (search: unknown, after: unknown) => ({
  mdmProfilesConnection: {
    edges: [
      {
        cursor: `${after ?? 'start'}-1`,
        node: {
          __typename: 'MdmProfile',
          id: `profile-${search ?? 'all'}-${after ?? 1}`,
          name: `Profile ${after ?? 1}`,
        },
      },
    ],
    pageInfo: { endCursor: 'c-1', hasNextPage: after == null, hasPreviousPage: false, startCursor: null },
  },
});

/** The devices of every profile but `profile-many`. */
let devices: (typeof failedDevice | (Omit<typeof failedDevice, 'incidentId'> & { incidentId: string }))[];

/** What the fake server answers, by operation and variables. */
function answer(name: string, variables: Record<string, unknown>): unknown {
  switch (name) {
    case 'profileDetailQuery':
      return { mdmProfile: null };
    case 'profileDeviceTableQuery':
      return {
        mdmProfileDevices:
          variables.id === 'profile-many'
            ? devicesPage(variables)
            : {
                edges: devices.map(node => ({ node })),
                pageInfo: { endCursor: 'c-1', hasNextPage: false },
                filteredCount: devices.length,
              },
      };
    case 'useProfileCustomersQuery':
      return { nodes: CUSTOMERS };
    // The incidents' status is not under test: without it the cell reads "Open".
    case 'useProfileIncidentsQuery':
      return { insights: { edges: [] } };
    case 'useProfileMutationsRetryMutation':
      return { retryMdmProfile: { status: 'PENDING' } };
    case 'mdmProfileItemsListQuery':
    case 'mdmProfileItemsListPaginationQuery':
      return pickerPage(variables.search, variables.after);
    default:
      return {};
  }
}

let requests: { name: string; variables: Record<string, unknown>; text: string | null }[] = [];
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
      requests.push({ name: request.name, variables, text: request.text });
      return { data: answer(request.name, variables) as never };
    }),
    store: new Store(new RecordSource()),
  });
  act(() => root.render(<RelayEnvironmentProvider environment={environment}>{element}</RelayEnvironmentProvider>));
  await settle();
}

const reads = (name: string) => requests.filter(request => request.name === name);
const button = (label: string) =>
  [...document.querySelectorAll('button')].find(
    element => element.getAttribute('aria-label') === label || element.textContent?.trim() === label,
  );
const click = async (label: string) => {
  const element = button(label);
  expect(element, label).toBeTruthy();
  act(() => element?.click());
  await settle();
};

beforeEach(() => {
  stubLayoutApis();
  answerTableFlag('off');
  requests = [];
  devices = [failedDevice];
  router.push.mockClear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  answerTableFlag('loading');
});

describe("a profile's page", () => {
  it('says the profile is unavailable when it is gone, and keeps the way back', async () => {
    window.history.replaceState(null, '', '/monitoring/profiles/details?id=gone');
    await render(<ProfileDetail id="gone" />);

    expect(reads('profileDetailQuery')[0]?.variables).toEqual({ id: 'gone' });
    expect(container.textContent).toContain('Configuration profile unavailable.');
    expect(container.textContent).toContain('Configuration Profiles');
  });

  it('says "not found" to a person limited to some customers: the profile is not in their reach', async () => {
    customers.limit = 'limited';
    window.history.replaceState(null, '', '/monitoring/profiles/details?id=gone');
    await render(<ProfileDetail id="gone" />);
    customers.limit = 'every';

    expect(container.textContent).toContain('Configuration profile not found');
    expect(container.textContent).not.toContain('unavailable');
  });
});

describe("a profile's devices", () => {
  it("sends the profile ID and the URL's customer and status filters to the server", async () => {
    window.history.replaceState(
      null,
      '',
      '/monitoring/profiles/details?id=profile-1&customers=customer-1&status=FAILED',
    );
    await render(<ProfileDeviceTable profileId="profile-1" customerIds={['customer-1']} />);

    expect(reads('profileDeviceTableQuery')[0]?.variables).toEqual({
      id: 'profile-1',
      organizationIds: ['customer-1'],
      statuses: ['FAILED'],
      first: 20,
      after: null,
    });
    expect(container.textContent).toContain('Reception PC');
    expect(container.textContent).toContain('Alpha');
  });

  it('reads the first page of a chosen customer from any page, and counts what the server counts', async () => {
    window.history.replaceState(null, '', '/monitoring/profiles/details?id=profile-many');
    await render(<ProfileDeviceTable profileId="profile-many" customerIds={['customer-1', 'customer-2']} />);
    expect(container.textContent).toContain('1–20 of 45 results');

    await click('Go to next page');
    expect(reads('profileDeviceTableQuery').at(-1)?.variables).toMatchObject({ organizationIds: null, after: 'c-20' });
    expect(container.textContent).toContain('21–40 of 45 results');

    await click('Filter by Customer');
    await click('Beta');
    await click('Apply');

    expect(reads('profileDeviceTableQuery').at(-1)?.variables).toEqual({
      id: 'profile-many',
      organizationIds: ['customer-2'],
      statuses: null,
      first: 20,
      after: null,
    });
    expect(container.textContent).toContain('1–1 of 1 result');
    const url = new URLSearchParams(window.location.search);
    expect(url.getAll('customers')).toEqual(['customer-2']);
    expect(url.has('devicesCursor')).toBe(false);
  });

  it('opens the incident of a row that has one, where its Incident cell leads', async () => {
    window.history.replaceState(null, '', '/monitoring/profiles/details?id=profile-1');
    devices = [{ ...failedDevice, incidentId: 'insight-1' }];
    await render(<ProfileDeviceTable profileId="profile-1" customerIds={['customer-1']} />);

    const href = routes.incidents.details(toGlobalId('Insight', 'insight-1'));
    expect(container.querySelector(`a[href="${href}"]`)?.textContent).toBe('Open');
    expect(['Retry Profile', 'Open Device', 'Open Incident'].map(label => Boolean(button(label)))).toEqual([
      true,
      true,
      true,
    ]);
    await click('Open Incident');
    expect(router.push).toHaveBeenCalledExactlyOnceWith(href);
  });

  it('offers no Open Incident on a row without one', async () => {
    window.history.replaceState(null, '', '/monitoring/profiles/details?id=profile-1');
    await render(<ProfileDeviceTable profileId="profile-1" customerIds={['customer-1']} />);

    expect(button('Open Device')).toBeTruthy();
    expect(button('Open Incident')).toBeUndefined();
  });

  it('keeps the Devices heading above the table and above the empty state', async () => {
    window.history.replaceState(null, '', '/monitoring/profiles/details?id=profile-1');
    await render(<ProfileDeviceResults profileId="profile-1" customerIds={['customer-1']} deviceTotal={0} />);
    expect(container.querySelector('h2')?.textContent).toBe('Devices');
    expect(container.textContent).toContain('No devices yet');
    expect(reads('profileDeviceTableQuery')).toHaveLength(0);

    await render(<ProfileDeviceResults profileId="profile-1" customerIds={['customer-1']} deviceTotal={1} />);
    expect([...container.querySelectorAll('h2')].map(heading => heading.textContent)).toEqual(['Devices']);
    expect(container.textContent).toContain('Reception PC');
  });

  it('sends a failed profile to the device again, and reads the page again', async () => {
    window.history.replaceState(null, '', '/monitoring/profiles/details?id=profile-1');
    await render(<ProfileDeviceTable profileId="profile-1" customerIds={['customer-1']} />);
    const before = reads('profileDeviceTableQuery').length;

    act(() => button('Retry Profile')?.click());
    await settle();

    const retryRequests = reads('useProfileMutationsRetryMutation');
    expect(retryRequests).toHaveLength(1);
    expect(retryRequests[0]?.variables).toEqual({ id: 'profile-1', machineId: 'PC-1' });
    expect(retryRequests[0]?.text).toContain('retryMdmProfile(profileId: $id, machineId: $machineId)');
    expect(reads('profileDeviceTableQuery').length).toBe(before + 1);
  });
});

describe("Mingo's profile picker", () => {
  const props = { selectedKeys: new Set<string>(), onToggle: vi.fn(), atLimit: false };

  it('searches on the server, by the trimmed text', async () => {
    await render(<MdmProfileItemsList {...props} query="  USB " />);

    expect(reads('mdmProfileItemsListQuery')[0]?.variables).toEqual({ search: 'USB', first: 10 });
    expect(container.textContent).toContain('Profile 1');
  });
});

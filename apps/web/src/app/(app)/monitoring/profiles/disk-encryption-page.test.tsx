/**
 * The built-in Disk encryption profile's page (`/monitoring/profiles/disk-encryption`), over a fake network: what it
 * does, which customers must encrypt (Edit Customers) and their PCs, failed first, filtered by customer and BitLocker
 * state from the URL, and whether this environment runs Windows MDM. Only with Windows MDM on (`windows-mdm`): off, the
 * route is not found.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, Network, RecordSource, Store } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerTableFlag, stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import type { FeatureFlagGate } from '@/lib/feature-flags';

// RBAC (CU-17tkuw6b73x): every action's requirement met unless a test denies its permission.
const denied = vi.hoisted(() => new Set<string>());
vi.mock('@/app/hooks/use-customer-limit', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).customersOf(),
);
vi.mock('@/app/hooks/use-permission-gate', async importOriginal => ({
  ...(await importOriginal<object>()),
  usePermissionRequirement: (permission: string) => ({ met: !denied.has(permission), reason: `Needs ${permission}` }),
}));
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }));
const { gate, subscription, content, notFound, toast } = vi.hoisted(() => ({
  /** Whether the page has the width of a tablet or more. */
  content: { mdUp: true },
  /** The auto-refresh runs only while it is open. */
  subscription: { open: false },
  gate: { current: 'on' as FeatureFlagGate },
  notFound: vi.fn(),
  toast: vi.fn(),
}));

vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast }),
  useContentMdUp: () => content.mdUp,
}));
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  notFound,
}));
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({
  useSubscriptionOpen: () => subscription.open,
}));
vi.mock('@/app/(app)/devices/mdm/hooks/use-windows-mdm-gate', () => ({ useWindowsMdmGate: () => gate.current }));
// The customer picker's search goes over REST: the chosen customers' names come from the Relay read below.
vi.mock('@/app/(app)/tickets/hooks/use-ticket-options', () => ({
  useOrganizationOptions: () => ({ options: [], isLoading: false }),
}));

// Vitest runs no Relay Babel transform, so the tags resolve to their compiled artifacts.
vi.mock('react-relay', async importOriginal => {
  const names = [
    'diskEncryptionPageQuery',
    'diskEncryptionPagePlatformsQuery',
    'diskEncryptionSummary_counts',
    'diskEncryptionDeviceTableQuery',
    'profileResultRow_machine',
    'diskEncryptionCustomersDialogMutation',
    'useProfileCustomersQuery',
    'useProfileCustomersDeviceCountsQuery',
  ];
  const loaded = await Promise.all([
    import('@/__generated__/diskEncryptionPageQuery.graphql'),
    import('@/__generated__/diskEncryptionPagePlatformsQuery.graphql'),
    import('@/__generated__/diskEncryptionSummary_counts.graphql'),
    import('@/__generated__/diskEncryptionDeviceTableQuery.graphql'),
    import('@/__generated__/profileResultRow_machine.graphql'),
    import('@/__generated__/diskEncryptionCustomersDialogMutation.graphql'),
    import('@/__generated__/useProfileCustomersQuery.graphql'),
    import('@/__generated__/useProfileCustomersDeviceCountsQuery.graphql'),
  ]);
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

import DiskEncryptionRoute from './disk-encryption/page';

const NORTHWIND = { id: 'org-n', organizationId: 'org-n', name: 'Northwind Logistics' };
const HARBOR = { id: 'org-h', organizationId: 'org-h', name: 'Harbor Logistics' };

const machine = (machineId: string, hostname: string, organization: typeof NORTHWIND) => ({
  id: `machine-node-${machineId}`,
  machineId,
  nickname: null,
  hostname,
  displayName: null,
  organization,
});

type DevicesPage = {
  edges: { node: { machine: ReturnType<typeof machine>; state: string } & Record<string, unknown> }[];
  pageInfo: { endCursor: string | null; hasNextPage: boolean };
  filteredCount: number;
};

const DEVICES: DevicesPage = {
  edges: [
    {
      node: {
        machine: machine('m-12', 'NW-LT-012', NORTHWIND),
        state: 'FAILED',
        error: 'No TPM found',
        updatedAt: '2026-11-27T10:00:00Z',
        incidentId: null,
      },
    },
    {
      node: {
        machine: machine('m-205', 'HL-WS-205', HARBOR),
        state: 'ENCRYPTED',
        error: null,
        updatedAt: '2026-11-02T10:00:00Z',
        incidentId: null,
      },
    },
  ],
  pageInfo: { endCursor: 'c-2', hasNextPage: false },
  filteredCount: 2,
};

const NO_DEVICES: DevicesPage = { edges: [], pageInfo: { endCursor: null, hasNextPage: false }, filteredCount: 0 };

/** The same PCs before Fleet reports back on a customer added a moment ago: none of the five counts holds them. */
const NOT_REQUIRED_DEVICES: DevicesPage = {
  ...DEVICES,
  edges: DEVICES.edges.map(({ node }) => ({ node: { ...node, state: 'NOT_REQUIRED', error: null } })),
};
const NO_COUNTS = { encrypted: 0, encrypting: 0, verifying: 0, pending: 0, failed: 0 };

let summary: Record<string, unknown>;
/** The page `windowsDiskEncryptionDevices` answers. */
let devices: DevicesPage;
/** What `mdmPlatforms` answers: the Windows entry, or a GraphQL error (Fleet's config could not be read). */
let platforms: { connected: boolean; enrolledDevices: number } | 'fleet-error';
/** What the save of the customers waits for: rejected, the save fails. */
let saveAnswer: Promise<void> | undefined;
let requests: { name: string; variables: Record<string, unknown> }[];
let environment: Environment;
let container: HTMLDivElement;
let root: Root;

const settle = async (ms = 10) => {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, ms));
  });
};

/** Mounts the route; `reuse` keeps the last environment and its store, as a return to the page does. */
async function render({ reuse = false } = {}) {
  if (!reuse)
    environment = new Environment({
      network: Network.create(async (request, variables) => {
        requests.push({ name: request.name, variables });
        if (request.name === 'diskEncryptionPageQuery') return { data: { windowsDiskEncryption: summary } };
        if (request.name === 'diskEncryptionPagePlatformsQuery') {
          if (platforms === 'fleet-error')
            return {
              data: null as never,
              errors: [{ message: 'Fleet answered its config without "mdm.windows_enabled_and_configured"' }],
            };
          return { data: { mdmPlatforms: [{ platform: 'WINDOWS', ...platforms }] } };
        }
        if (request.name === 'diskEncryptionDeviceTableQuery')
          return { data: { windowsDiskEncryptionDevices: devices } };
        if (request.name === 'diskEncryptionCustomersDialogMutation') {
          await saveAnswer;
          summary = { ...summary, organizationIds: (variables.input as { organizationIds: string[] }).organizationIds };
          return { data: { updateWindowsDiskEncryption: summary } };
        }
        if (request.name === 'useProfileCustomersQuery')
          return {
            data: {
              nodes: [NORTHWIND, HARBOR].map(org => ({ __typename: 'Organization', ...org, image: null })),
            },
          };
        return {
          data: {
            nodes: [NORTHWIND, HARBOR].map(org => ({
              __typename: 'Organization',
              id: org.id,
              organizationId: org.organizationId,
              windowsMdmEnrolledDeviceCount: 2,
            })),
          },
        };
      }),
      store: new Store(new RecordSource()),
    });
  act(() =>
    root.render(
      <RelayEnvironmentProvider environment={environment}>
        <DiskEncryptionRoute />
      </RelayEnvironmentProvider>,
    ),
  );
  await settle();
}

const openAt = (search = '') => window.history.replaceState(null, '', `/monitoring/profiles/disk-encryption${search}`);
const text = () => container.textContent ?? '';
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
const named = (name: string) => requests.filter(request => request.name === name);
const button = (label: string, scope: ParentNode = document) =>
  [...scope.querySelectorAll('button')].find(
    element => element.getAttribute('aria-label') === label || element.textContent?.trim() === label,
  );
const click = async (element: HTMLElement | undefined) => {
  expect(element).toBeTruthy();
  act(() => element?.click());
  await settle();
};

beforeEach(() => {
  denied.clear();
  vi.clearAllMocks();
  stubLayoutApis();
  answerTableFlag('off');
  gate.current = 'on';
  content.mdUp = true;
  subscription.open = false;
  requests = [];
  saveAnswer = undefined;
  devices = DEVICES;
  platforms = { connected: true, enrolledDevices: 24 };
  summary = {
    organizationIds: ['org-n', 'org-h'],
    encrypted: 3,
    encrypting: 0,
    verifying: 0,
    pending: 0,
    failed: 1,
  };
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  answerTableFlag('loading');
});

describe('the Disk encryption page', () => {
  it('says what it does and lists the PCs with their BitLocker state, failed first', async () => {
    openAt();
    await render();

    expect(text()).toContain('Disk encryption');
    expect(text()).toContain('Built in');
    expect(text()).toContain('Turns BitLocker on for C: and stores the recovery key here.');
    expect(text()).toContain("Incident · High · Drive C: isn't encrypted");
    expect(text()).toContain(
      'If you remove a customer here, their devices stay encrypted and OpenFrame keeps the recovery keys.',
    );
    const body = text().slice(text().indexOf('Incident' + 'NW-LT-012') + 'Incident'.length);
    expect(body.indexOf('NW-LT-012')).toBeGreaterThanOrEqual(0);
    expect(body.indexOf('NW-LT-012')).toBeLessThan(body.indexOf('HL-WS-205'));
    for (const value of ['Northwind Logistics', 'Failed', 'No TPM found', 'Harbor Logistics', 'Encrypted'])
      expect(body).toContain(value);
  });

  it("draws a customer's name as a link to the customer, the text in the colour of its underline", async () => {
    openAt();
    await render();

    const link = [...container.querySelectorAll('a')].find(a => a.textContent === 'Northwind Logistics');
    expect(link?.getAttribute('href')).toBe('/customers/details?id=org-n');
    expect(link?.className).toContain('text-ods-accent underline');
    expect(link?.innerHTML).toContain('text-inherit');
    expect(link?.innerHTML).not.toContain('text-ods-text-primary');
  });

  it('reads the Customer and BitLocker filters from the URL', async () => {
    openAt('?customers=org-n&states=FAILED&states=PENDING');
    await render();

    expect(named('diskEncryptionDeviceTableQuery')[0]?.variables).toMatchObject({
      organizationIds: ['org-n'],
      states: ['FAILED', 'PENDING'],
      first: 20,
    });
  });

  it('asks for customers before there are any, and says when they have no PC in MDM', async () => {
    summary = { ...summary, organizationIds: [] };
    openAt();
    await render();
    expect(text()).toContain('No customers yet');
    expect(named('diskEncryptionDeviceTableQuery')).toHaveLength(0);

    act(() => root.unmount());
    root = createRoot(container);
    summary = { organizationIds: ['org-n'], ...NO_COUNTS };
    devices = NO_DEVICES;
    await render();
    expect(text()).toContain('No devices yet');
  });

  it('shows the first PC to enroll by itself, in place of the empty state', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      subscription.open = true;
      devices = NO_DEVICES;
      openAt();
      await render();
      expect(text()).toContain('No devices yet');

      devices = NOT_REQUIRED_DEVICES;
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30_000);
      });
      expect(text()).not.toContain('No devices yet');
      expect(text()).toContain('NW-LT-012');
    } finally {
      vi.useRealTimers();
    }
  });

  it('says a filter found nothing, not that there are no devices, and keeps the filter to change', async () => {
    devices = NO_DEVICES;
    openAt('?states=NOT_REQUIRED');
    await render();

    expect(named('diskEncryptionDeviceTableQuery')[0]?.variables).toMatchObject({ states: ['NOT_REQUIRED'] });
    expect(text()).not.toContain('No devices yet');
    expect(button('Filter by BitLocker')).toBeTruthy();
  });

  it('filters by Not required, the state of a PC Fleet has not reported on', async () => {
    openAt();
    await render();
    await click(button('Filter by BitLocker'));
    await click(button('Not required'));
    await click(button('Apply'));

    expect(named('diskEncryptionDeviceTableQuery').at(-1)?.variables).toMatchObject({ states: ['NOT_REQUIRED'] });
  });

  it('lists the PCs of a customer added a moment ago, before Fleet reports back on them', async () => {
    summary = { organizationIds: ['org-n', 'org-h'], ...NO_COUNTS };
    devices = NOT_REQUIRED_DEVICES;
    openAt();
    await render();

    expect(text()).not.toContain('No devices yet');
    expect(text()).toContain('NW-LT-012');
    expect(text()).toContain('Not required');
  });

  it('gives Edit Customers an icon where a narrow page shows no label', async () => {
    const icons = () => container.querySelectorAll('button[aria-label="Edit Customers"] svg').length;
    openAt();
    await render();
    expect(icons()).toBe(0);

    content.mdUp = false;
    await render();
    expect(icons()).toBe(1);
  });

  it('saves the customers and reads the PCs again', async () => {
    openAt();
    await render();
    await click(button('Edit Customers'));

    expect(dialog()?.textContent).toContain('Disk encryption · customers');
    expect(dialog()?.textContent).toContain('BitLocker is required on every device in MDM of these customers.');
    expect(button('Save', dialog() ?? document)?.disabled).toBe(true);

    await click(button('Remove Northwind Logistics', dialog() ?? document));
    await click(button('Save', dialog() ?? document));

    expect(named('diskEncryptionCustomersDialogMutation').map(request => request.variables)).toEqual([
      { input: { organizationIds: ['org-h'] } },
    ]);
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: 'success' }));
    expect(dialog()).toBeNull();
    expect(named('diskEncryptionDeviceTableQuery').length).toBeGreaterThan(1);
  });

  // The old dialog grew to the width of the customers in its field: Cancel and Save were cut off (CU-17tkuw6je24).
  it('opens Edit Customers in the frame of the MDM dialogs: 600 px, Cancel and Save half of it each', async () => {
    openAt();
    await render();
    await click(button('Edit Customers'));

    expect(dialog()?.className).toContain('md:max-w-[600px]');
    for (const label of ['Cancel', 'Save'])
      expect(button(label, dialog() ?? document)?.className.split(' ')).toContain('flex-1');
  });

  it('closes on Cancel and on Escape, saving nothing', async () => {
    openAt();
    await render();
    for (const close of [
      () => button('Cancel', dialog() ?? document)?.click(),
      () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
    ]) {
      await click(button('Edit Customers'));
      await click(button('Remove Northwind Logistics', dialog() ?? document));
      act(() => void close());
      await settle();
      expect(dialog()).toBeNull();
    }
    expect(named('diskEncryptionCustomersDialogMutation')).toHaveLength(0);
  });

  it('stays open while the customers are being saved, and keeps the choice when they could not be', async () => {
    let refuse = () => {};
    saveAnswer = new Promise((_, reject) => {
      refuse = () => reject(new Error('Fleet did not answer'));
    });
    openAt();
    await render();
    await click(button('Edit Customers'));
    await click(button('Remove Northwind Logistics', dialog() ?? document));
    await click(button('Save', dialog() ?? document));

    expect(button('Cancel', dialog() ?? document)?.disabled).toBe(true);
    expect(dialog()?.querySelectorAll('button[disabled]').length).toBeGreaterThanOrEqual(2);
    act(() => void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    await settle();
    expect(dialog()).toBeTruthy();

    refuse();
    await settle();
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: 'destructive' }));
    expect(button('Remove Northwind Logistics', dialog() ?? document)).toBeUndefined();
    expect(button('Save', dialog() ?? document)?.disabled).toBe(false);
  });

  it('draws Edit Customers disabled without Manage on Devices', async () => {
    denied.add('DEVICES_MANAGE');
    openAt();
    await render();
    expect(button('Edit Customers')?.disabled).toBe(true);
  });

  it('says whether Windows MDM is connected here and how many PCs it manages', async () => {
    openAt();
    await render();
    expect(text()).toContain('Windows MDM');
    expect(text()).toContain('Connected · 24 PCs enrolled');

    act(() => root.unmount());
    root = createRoot(container);
    platforms = { connected: true, enrolledDevices: 1 };
    await render();
    expect(text()).toContain('Connected · 1 PC enrolled');

    act(() => root.unmount());
    root = createRoot(container);
    platforms = { connected: false, enrolledDevices: 0 };
    await render();
    expect(text()).toContain('Not connected');
  });

  it('asks again on a return to the page, not from the store', async () => {
    openAt();
    await render();
    act(() => root.render(<div />));
    platforms = { connected: true, enrolledDevices: 25 };
    await render({ reuse: true });

    expect(named('diskEncryptionPagePlatformsQuery')).toHaveLength(2);
    expect(text()).toContain('Connected · 25 PCs enrolled');
  });

  it('keeps the page when Fleet cannot say whether Windows MDM is connected', async () => {
    platforms = 'fleet-error';
    openAt();
    await render();

    expect(named('diskEncryptionPagePlatformsQuery')).toHaveLength(1);
    expect(text()).not.toContain("Couldn't load disk encryption.");
    expect(text()).toContain('Built in');
    expect(text()).toContain('NW-LT-012');
    expect(text()).toContain('Windows MDM');
    expect(text()).not.toContain('Connected');
  });

  it('is not found with Windows MDM off', async () => {
    gate.current = 'off';
    openAt();
    await render();

    expect(notFound).toHaveBeenCalled();
    expect(requests).toEqual([]);
  });
});

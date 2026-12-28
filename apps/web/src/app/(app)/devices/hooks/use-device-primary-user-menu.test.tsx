/**
 * The primary user on the device's page (17tkuw6hr64): the header menu's group and what the card draws, from one read
 * behind `client-identity`. Remove Primary User on a device that has one, Mark as Spare / Shared on one that has none;
 * every change redraws both from its own answer, without asking for it. Items need Manage on Devices (RBAC), and a
 * device the backend calls gone has none. An open page reads it again on a timer.
 */
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, Network, Observable, RecordSource, type RequestParameters, Store } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FeatureFlagGate } from '@/lib/feature-flags';
import type { Device } from '../types/device.types';

// Vitest runs no Relay Babel transform: the tags the hooks read resolve to their compiled artifacts.
vi.mock('react-relay', async importOriginal => {
  const artifacts: Record<string, unknown> = {
    useDevicePrimaryUserMenuQuery: (await import('@/__generated__/useDevicePrimaryUserMenuQuery.graphql')).default,
    devicePrimaryUserFields_machine: (await import('@/__generated__/devicePrimaryUserFields_machine.graphql')).default,
    useClearPrimaryUserMutation: (await import('@/__generated__/useClearPrimaryUserMutation.graphql')).default,
    useSetMachineUseMutation: (await import('@/__generated__/useSetMachineUseMutation.graphql')).default,
  };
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

const { gate, polls, denied, toast, refreshProfile, markListChanged } = vi.hoisted(() => ({
  gate: { current: 'on' as FeatureFlagGate },
  polls: { subscriptionOpen: true, sessionHealthy: true },
  denied: new Set<string>(),
  toast: vi.fn(),
  refreshProfile: vi.fn(),
  markListChanged: vi.fn(),
}));
vi.mock('@/app/(app)/cloud-tenant-management/components/shared/use-tenant-management-gate', () => ({
  useClientIdentityGate: () => gate.current,
}));
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({
  useSubscriptionOpen: () => polls.subscriptionOpen,
}));
vi.mock('@/lib/session-poll', () => ({ sessionPollsAllowed: () => polls.sessionHealthy }));
vi.mock('@/lib/list-refresh', () => ({ markListChanged }));
vi.mock('@/app/(app)/users/components/profile-detail/use-refresh-profile', () => ({
  useRefreshProfile: () => refreshProfile,
}));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionRequirement: (permission: string) => ({ met: !denied.has(permission), reason: `Needs ${permission}` }),
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast }),
}));

import { PRIMARY_USER_POLL_MS, useDevicePrimaryUserMenu } from './use-device-primary-user-menu';

const account = (system: string, state = 'ACTIVE') => ({ id: `link-${system}-${state}`, system, state });
const PRIYA = {
  source: 'TECHNICIAN',
  setAt: '2026-09-02T09:41:00Z',
  setBy: { id: 'u-kai', firstName: 'Kai', lastName: 'Novak', email: 'kai@msp.test' },
  person: { id: 'p-priya', displayName: 'Priya Raman', linkedAccounts: [] as ReturnType<typeof account>[] },
};
/** The directory's own choice: no technician and no time. */
const byDirectory = (...linkedAccounts: ReturnType<typeof account>[]) => ({
  ...PRIYA,
  source: 'DIRECTORY',
  setBy: null,
  setAt: null,
  person: { ...PRIYA.person, linkedAccounts },
});

const machine = (use: string, primaryUser: unknown = null, machineId = 'm-1') => ({
  id: `node-${machineId}`,
  machineId,
  spareSince: null,
  use,
  primaryUser,
});
const WITH_PRIYA = machine('PRIMARY_USER', PRIYA);

const device = (overrides: Partial<Device> = {}) =>
  ({ id: 'node-m-1', machineId: 'm-1', hostname: 'NW-LT-0455', status: 'MANAGED', ...overrides }) as unknown as Device;

type Answer = { data: unknown } | Error;
/** What the server says, by the operation's name; one without an answer stays in flight. */
let server: Record<string, Answer | undefined>;
/** The devices the read knows, by id. */
let machines: Record<string, ReturnType<typeof machine>>;
let requests: { name: string; variables: Record<string, unknown> }[];
let environment: Environment;
let container: HTMLDivElement;
let root: Root;
let menu: ReturnType<typeof useDevicePrimaryUserMenu>;

function answerFor(request: RequestParameters, variables: Record<string, unknown>): Answer | undefined {
  if (request.name !== 'useDevicePrimaryUserMenuQuery' || server[request.name]) return server[request.name];
  const found = machines[variables.machineId as string];
  return found && { data: { device: found } };
}

function Harness({ machineId, target }: { machineId: string; target: Device | null }) {
  const result = useDevicePrimaryUserMenu(machineId, target, { iconSize: 'h-6 w-6' });
  useEffect(() => {
    menu = result;
  });
  return null;
}

async function render(target: Device | null = device(), machineId = 'm-1') {
  await act(async () => {
    root.render(
      <RelayEnvironmentProvider environment={environment}>
        <Harness machineId={machineId} target={target} />
      </RelayEnvironmentProvider>,
    );
  });
}
const labels = () => menu.items.map(item => item.label);
async function run(label: string) {
  const item = menu.items.find(candidate => candidate.label === label);
  if (!item) throw new Error(`No item "${label}"`);
  await act(async () => item.onClick?.());
}

beforeEach(() => {
  gate.current = 'on';
  polls.subscriptionOpen = true;
  polls.sessionHealthy = true;
  denied.clear();
  toast.mockReset();
  refreshProfile.mockReset();
  markListChanged.mockReset();
  server = {};
  machines = { 'm-1': WITH_PRIYA };
  requests = [];
  environment = new Environment({
    network: Network.create((request, variables) => {
      requests.push({ name: request.name, variables });
      const answer = answerFor(request, variables);
      if (!answer) return Observable.create(() => undefined);
      if (answer instanceof Error) return Observable.create(sink => sink.error(answer));
      return Observable.from(answer as never);
    }),
    store: new Store(new RecordSource()),
  });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('what the menu offers', () => {
  it('Remove Primary User, and no mark, on a device with a primary user', async () => {
    await render();

    expect(menu.items.map(item => [item.label, item.description, item.disabled])).toEqual([
      ['Remove Primary User', 'NW-LT-0455 becomes a spare.', false],
    ]);
  });

  it.each([
    ['a spare', 'SPARE', ['Mark as Shared']],
    ['a shared device', 'SHARED', ['Mark as Spare']],
    ['a device nobody decided on', 'UNASSIGNED', ['Mark as Spare', 'Mark as Shared']],
    ['a use this build does not know', 'LOANED', []],
  ])('on %s: only the marks it can take', async (_name, use, expected) => {
    machines = { 'm-1': machine(use) };
    await render();

    expect(labels()).toEqual(expected);
  });

  it('says what each mark does', async () => {
    machines = { 'm-1': machine('UNASSIGNED') };
    await render();

    expect(menu.items.map(item => item.description)).toEqual([
      'Offered first when a technician assigns a device.',
      'On new tickets, nobody is suggested as the requester for this device.',
    ]);
  });

  it('requires Manage on Devices for every item', async () => {
    denied.add('DEVICES_MANAGE');
    const unmet = { met: false, reason: 'Needs DEVICES_MANAGE' };
    await render();
    expect(menu.items.map(item => item.requires)).toEqual([unmet]);

    machines = { 'm-2': machine('UNASSIGNED', null, 'm-2') };
    await render(device({ machineId: 'm-2' }), 'm-2');
    expect(menu.items.map(item => item.requires)).toEqual([unmet, unmet]);
  });

  it.each(['ARCHIVED', 'DELETED', 'PENDING_DELETION', 'DECOMMISSIONED'])(
    'nothing on a device the backend calls gone (%s), whose card still names the person',
    async status => {
      await render(device({ status }));

      expect(menu.items).toEqual([]);
      expect(menu.card).toMatchObject({ person: { name: 'Priya Raman' } });
    },
  );
});

describe('what the card draws', () => {
  it('the person, the technician who chose them and when', async () => {
    await render();

    expect(menu.card).toEqual({
      use: 'PRIMARY_USER',
      person: { id: 'p-priya', name: 'Priya Raman' },
      addedBy: 'Kai Novak',
      addedOn: '2026-09-02T09:41:00Z',
    });
  });

  it.each([
    ['Microsoft 365', [account('MICROSOFT_365')]],
    ['Google Workspace', [account('GOOGLE_WORKSPACE', 'BLOCKED_IN_SYSTEM')]],
    // The directory names a user through a live account only, so it was not the one that is gone.
    ['Microsoft 365', [account('MICROSOFT_365'), account('GOOGLE_WORKSPACE', 'GONE')]],
  ])('the directory that chose the person, by name: %s', async (addedBy, accounts) => {
    machines = { 'm-1': machine('PRIMARY_USER', byDirectory(...accounts)) };
    await render();

    expect(menu.card).toMatchObject({ addedBy, addedOn: null });
  });

  it.each([
    ['the person is in two', [account('MICROSOFT_365'), account('GOOGLE_WORKSPACE')]],
    ['no account of theirs is live', [account('MICROSOFT_365', 'UNLINKED')]],
  ])('"From the directory" when it cannot be told which: %s', async (_name, accounts) => {
    machines = { 'm-1': machine('PRIMARY_USER', byDirectory(...accounts)) };
    await render();

    expect(menu.card).toMatchObject({ addedBy: 'From the directory', addedOn: null });
  });

  it('where the choice came from, not the directory, for a person who came with a join', async () => {
    const joined = { ...byDirectory(account('MICROSOFT_365')), source: 'JOIN' };
    machines = { 'm-1': machine('PRIMARY_USER', joined) };
    await render();

    expect(menu.card).toMatchObject({ addedBy: 'From a join' });
  });

  // A ticket's device picker reads the same device and person, without the accounts.
  it('"From the directory" for a person another read put on the device without their accounts', async () => {
    machines = { 'm-1': machine('PRIMARY_USER', byDirectory(account('MICROSOFT_365'))) };
    await render();
    act(() => {
      environment.commitUpdate(store => {
        const max = store.create('p-max', 'Profile');
        max.setValue('p-max', 'id').setValue('Max Ode', 'displayName');
        store.get('node-m-1')?.getLinkedRecord('primaryUser')?.setLinkedRecord(max, 'person');
      });
    });

    expect(menu.card).toMatchObject({ person: { name: 'Max Ode' }, addedBy: 'From the directory' });
  });

  it('asks for the device in the address before the device itself is read, and offers nothing until it is', async () => {
    await render(null);

    expect(requests.map(request => request.variables.machineId)).toEqual(['m-1']);
    expect(menu.card).toMatchObject({ person: { name: 'Priya Raman' } });
    expect(menu.items).toEqual([]);
  });

  it('that it is loading, with no items, until the answer lands', async () => {
    machines = {};
    await render();

    expect(menu).toEqual({ items: [], card: 'loading' });
  });

  it('nothing, and asks nothing, while the gate is off', async () => {
    gate.current = 'off';
    await render();

    expect(requests).toEqual([]);
    expect(menu).toEqual({ items: [], card: null });
  });

  it('that the flag has not said, and asks nothing, until it does', async () => {
    gate.current = 'loading';
    await render();
    expect(requests).toEqual([]);
    expect(menu).toEqual({ items: [], card: 'unanswered' });

    gate.current = 'on';
    await render();
    expect(requests).toHaveLength(1);
    expect(menu.card).toMatchObject({ person: { name: 'Priya Raman' } });
  });

  it('never the previous device’s person or items on the next device', async () => {
    await render();
    expect(labels()).toEqual(['Remove Primary User']);

    await render(device({ machineId: 'm-2', hostname: 'NW-LT-0507' }), 'm-2');
    expect(menu).toEqual({ items: [], card: 'loading' });
  });
});

describe('Remove Primary User', () => {
  it('takes the device from the person at once and redraws from the answer', async () => {
    server.useClearPrimaryUserMutation = {
      data: { clearMachinePrimaryUser: { machine: machine('SPARE'), userErrors: [] } },
    };
    await render();
    await run('Remove Primary User');

    expect(requests.map(request => request.name)).toEqual([
      'useDevicePrimaryUserMenuQuery',
      'useClearPrimaryUserMutation',
    ]);
    expect(requests[1]?.variables).toEqual({ input: { machineId: 'm-1' } });
    expect(menu.card).toEqual({ use: 'SPARE', person: null, addedBy: null, addedOn: null });
    expect(labels()).toEqual(['Mark as Shared']);
    expect(toast).toHaveBeenCalledWith({
      title: 'Primary user removed',
      description: 'Priya Raman is no longer the primary user. NW-LT-0455 is a spare now.',
      variant: 'success',
    });
    // The person's page and a ticket's suggestions read the person's devices.
    expect(refreshProfile).toHaveBeenCalledWith('p-priya');
    expect(markListChanged).toHaveBeenCalledWith('directoryUsers');
  });

  it('is disabled while it runs', async () => {
    await render();
    await run('Remove Primary User');

    expect(menu.items.map(item => [item.label, item.disabled])).toEqual([['Remove Primary User', true]]);
  });

  it('says why it was refused, and leaves the card as it was', async () => {
    server.useClearPrimaryUserMutation = {
      data: {
        clearMachinePrimaryUser: {
          machine: null,
          userErrors: [{ code: 'MACHINE_NOT_FOUND', message: '', field: null }],
        },
      },
    };
    await render();
    await run('Remove Primary User');

    expect(toast).toHaveBeenCalledWith({
      title: 'Could not change the device',
      description: 'This device no longer exists.',
      variant: 'destructive',
    });
    expect(menu.card).toMatchObject({ person: { name: 'Priya Raman' } });
    expect(labels()).toEqual(['Remove Primary User']);
  });

  it('says that it failed', async () => {
    server.useClearPrimaryUserMutation = new Error('unreachable');
    await render();
    await run('Remove Primary User');

    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Could not change the device', variant: 'destructive' }),
    );
    expect(labels()).toEqual(['Remove Primary User']);
  });
});

describe('the marks', () => {
  it('mark the device and redraw from the answer', async () => {
    machines = { 'm-1': machine('UNASSIGNED') };
    server.useSetMachineUseMutation = { data: { setMachineUse: { machine: machine('SPARE'), userErrors: [] } } };
    await render();
    await run('Mark as Spare');

    expect(requests[1]?.variables).toEqual({ input: { machineId: 'm-1', use: 'SPARE' } });
    expect(menu.card).toMatchObject({ use: 'SPARE' });
    expect(labels()).toEqual(['Mark as Shared']);
    expect(toast).toHaveBeenCalledWith({
      title: 'Marked as spare',
      description: 'NW-LT-0455 waits for a person now.',
      variant: 'success',
    });
  });

  it('say why one was refused, and leave the device as it was', async () => {
    machines = { 'm-1': machine('SPARE') };
    server.useSetMachineUseMutation = {
      data: {
        setMachineUse: {
          machine: null,
          userErrors: [{ code: 'MACHINE_HAS_PRIMARY_USER', message: '', field: null }],
        },
      },
    };
    await render();
    await run('Mark as Shared');

    expect(toast).toHaveBeenCalledWith({
      title: 'Could not change the device',
      description: 'This device already belongs to someone else.',
      variant: 'destructive',
    });
    expect(menu.card).toMatchObject({ use: 'SPARE' });
  });
});

const tick = () => act(async () => vi.advanceTimersByTimeAsync(PRIMARY_USER_POLL_MS));

describe('a page that stays open', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it('follows a change somebody else makes', async () => {
    await render();
    machines = {
      'm-1': machine('PRIMARY_USER', { ...PRIYA, person: { ...PRIYA.person, id: 'p-max', displayName: 'Max Ode' } }),
    };
    await tick();
    expect(menu.card).toMatchObject({ person: { id: 'p-max', name: 'Max Ode' } });

    machines = { 'm-1': machine('SHARED') };
    await tick();
    expect(menu.card).toMatchObject({ use: 'SHARED', person: null });
    expect(labels()).toEqual(['Mark as Spare']);
  });

  it('keeps the last answer while a later read fails', async () => {
    await render();
    server.useDevicePrimaryUserMenuQuery = new Error('unreachable');
    await tick();

    expect(requests).toHaveLength(2);
    expect(menu.card).toMatchObject({ person: { name: 'Priya Raman' } });
    expect(labels()).toEqual(['Remove Primary User']);
  });

  it('corrects itself after a refusal, which says nothing of the device', async () => {
    machines = { 'm-1': machine('SPARE') };
    server.useSetMachineUseMutation = {
      data: {
        setMachineUse: {
          machine: null,
          userErrors: [{ code: 'MACHINE_HAS_PRIMARY_USER', message: '', field: null }],
        },
      },
    };
    await render();
    await run('Mark as Shared');
    machines = { 'm-1': WITH_PRIYA };
    await tick();

    expect(menu.card).toMatchObject({ person: { name: 'Priya Raman' } });
    expect(labels()).toEqual(['Remove Primary User']);
  });

  // Read before the change and landing after it, the answer would put the old state back.
  it('does not read beside a change that has not answered', async () => {
    await render();
    await run('Remove Primary User');
    await tick();

    expect(requests.map(request => request.name)).toEqual([
      'useDevicePrimaryUserMenuQuery',
      'useClearPrimaryUserMutation',
    ]);
  });

  it.each([
    ['the subscription is locked', () => Object.assign(polls, { subscriptionOpen: false })],
    ['the session is not healthy', () => Object.assign(polls, { sessionHealthy: false })],
    ['the tab is hidden', () => vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')],
  ])('is not read again while %s', async (_name, arrange) => {
    arrange();
    await render();
    await tick();

    expect(requests).toHaveLength(1);
  });
});

describe('a read that failed', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    server.useDevicePrimaryUserMenuQuery = new Error('unreachable');
  });

  it('is told, and asked again until it answers', async () => {
    await render();
    expect(menu).toEqual({ items: [], card: 'unread' });

    await tick();
    expect(requests).toHaveLength(2);
    expect(menu.card).toBe('unread');

    server = {};
    await tick();
    expect(menu.card).toMatchObject({ person: { name: 'Priya Raman' } });
    expect(labels()).toEqual(['Remove Primary User']);
    expect(toast).not.toHaveBeenCalled();
  });

  it('is told too when the server answers without the device', async () => {
    server.useDevicePrimaryUserMenuQuery = { data: { device: null } };
    await render();

    expect(menu).toEqual({ items: [], card: 'unread' });
  });

  it('is not asked again on a page that has no device: there is none to answer', async () => {
    server.useDevicePrimaryUserMenuQuery = { data: { device: null } };
    await render(null);
    await tick();

    expect(requests).toHaveLength(1);
  });

  // The page's other reads write the same record: one that failed leaves `device: null` in it.
  it('keeps the last answer when another read of the device empties it, and asks again', async () => {
    server = {};
    await render();
    act(() => {
      environment.commitUpdate(store => store.getRoot().setValue(null, 'device', { machineId: 'm-1' }));
    });

    expect(menu.card).toMatchObject({ person: { name: 'Priya Raman' } });
    machines = { 'm-1': machine('SPARE') };
    await tick();
    expect(menu.card).toMatchObject({ use: 'SPARE' });
  });
});

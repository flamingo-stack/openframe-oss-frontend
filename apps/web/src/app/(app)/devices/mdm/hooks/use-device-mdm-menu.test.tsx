/**
 * The device menu's MDM group: read only for a Windows device while Windows MDM is on, drawn from `DeviceMdm.actions`,
 * and greyed from the store once a Lock or Wipe answer lands, without asking again. On an open page the state is read
 * again on a timer, so an unlock or a finished wipe shows without a reload. View Recovery Key asks for the key on its
 * click only. Every item needs Manage on Devices, and the state itself View on Devices (RBAC).
 */
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import {
  createOperationDescriptor,
  Environment,
  Network,
  Observable,
  RecordSource,
  type RequestParameters,
  Store,
} from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import lockDeviceDialogMutation from '@/__generated__/lockDeviceDialogMutation.graphql';
import mdmProfilesTabQuery from '@/__generated__/mdmProfilesTabQuery.graphql';
import wipeDeviceDialogMutation from '@/__generated__/wipeDeviceDialogMutation.graphql';
import { MdmActionUnavailableReason, MdmDeviceAction, MdmStatus } from '@/generated/schema-enums';
import type { FeatureFlagGate } from '@/lib/feature-flags';
import type { Device } from '../../types/device.types';

// Vitest runs no Relay Babel transform: the tags the hook reads resolve to their compiled artifacts.
vi.mock('react-relay', async importOriginal => {
  const artifacts: Record<string, unknown> = {
    useDeviceMdmMenuQuery: (await import('@/__generated__/useDeviceMdmMenuQuery.graphql')).default,
    deviceMdmMenuFields_machine: (await import('@/__generated__/deviceMdmMenuFields_machine.graphql')).default,
    recoveryKeyDialogRevealMutation: (await import('@/__generated__/recoveryKeyDialogRevealMutation.graphql')).default,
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

type DialogProps = { open: boolean; onClose: () => void };
type MachineDialogProps = DialogProps & { machineId: string; name: string };
type KeyDialogProps = DialogProps & { recoveryKey: { key: string } | null };

const { gate, polls, dialogs, mounts, denied, toast } = vi.hoisted(() => ({
  toast: vi.fn(),
  gate: { current: 'on' as FeatureFlagGate },
  polls: { subscriptionOpen: true, sessionHealthy: true },
  denied: new Set<string>(),
  dialogs: {} as { lock?: DialogProps; unlock?: MachineDialogProps; wipe?: MachineDialogProps; key?: KeyDialogProps },
  mounts: { unlock: 0 },
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<object>()),
  useToast: () => ({ toast }),
}));
vi.mock('./use-windows-mdm-gate', () => ({ useWindowsMdmGate: () => gate.current }));
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({
  useSubscriptionOpen: () => polls.subscriptionOpen,
}));
vi.mock('@/lib/session-poll', () => ({ sessionPollsAllowed: () => polls.sessionHealthy }));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionRequirement: (permission: string) => ({ met: !denied.has(permission), reason: `Needs ${permission}` }),
  usePermissionGate: (permission: string) => (denied.has(permission) ? 'denied' : 'allowed'),
}));
vi.mock('../components/lock-device-dialog', () => ({
  LockDeviceDialog: (props: DialogProps) => {
    dialogs.lock = props;
    return null;
  },
}));
vi.mock('../components/unlock-device-dialog', async () => {
  const react = await import('react');
  return {
    UnlockDeviceDialog: (props: MachineDialogProps) => {
      dialogs.unlock = props;
      react.useEffect(() => {
        mounts.unlock += 1;
      }, []);
      return null;
    },
  };
});
vi.mock('../components/wipe-device-dialog', () => ({
  WipeDeviceDialog: (props: MachineDialogProps) => {
    dialogs.wipe = props;
    return null;
  },
}));
vi.mock('../components/recovery-key-dialog', async importOriginal => ({
  ...(await importOriginal<object>()),
  RecoveryKeyDialog: (props: KeyDialogProps) => {
    dialogs.key = props;
    return null;
  },
}));

import { MDM_STATE_POLL_MS, useDeviceMdmMenu } from './use-device-mdm-menu';

type Availability = { action: string; available: boolean; unavailableReason: string | null };

const available = (action: string): Availability => ({ action, available: true, unavailableReason: null });
const unavailable = (action: string, reason: string): Availability => ({
  action,
  available: false,
  unavailableReason: reason,
});

function machine(status: string, actions: Availability[], machineId = 'machine-7', otherMdmName: string | null = null) {
  const mdm = {
    status,
    notSupportedReason: null,
    otherMdmName,
    actions,
    enrollmentError: null,
    lastCheckInAt: null,
    lock: null,
    wipe: null,
  };
  return { id: `node-${machineId}`, machineId, mdm };
}

const ENROLLED = machine(MdmStatus.ENROLLED, [
  available(MdmDeviceAction.LOCK),
  unavailable(MdmDeviceAction.UNLOCK, MdmActionUnavailableReason.NOT_IN_MDM),
  available(MdmDeviceAction.WIPE),
]);

/** The next device a page moves to. */
const NEXT_ENROLLED = { ...ENROLLED, id: 'node-machine-8', machineId: 'machine-8' };

const PENDING_ACTIONS = [
  unavailable(MdmDeviceAction.LOCK, MdmActionUnavailableReason.ACTION_PENDING),
  unavailable(MdmDeviceAction.UNLOCK, MdmActionUnavailableReason.NOT_IN_MDM),
  unavailable(MdmDeviceAction.WIPE, MdmActionUnavailableReason.ACTION_PENDING),
];
const LOCK_SENT = machine(MdmStatus.LOCK_PENDING, PENDING_ACTIONS);
const WIPE_SENT = machine(MdmStatus.WIPE_PENDING, PENDING_ACTIONS);

const LOCKED = machine(MdmStatus.LOCKED, [
  unavailable(MdmDeviceAction.LOCK, MdmActionUnavailableReason.LOCKED),
  available(MdmDeviceAction.UNLOCK),
  unavailable(MdmDeviceAction.WIPE, MdmActionUnavailableReason.LOCKED),
]);

const KEY_STORED = machine(MdmStatus.ENROLLED, [...ENROLLED.mdm.actions, available(MdmDeviceAction.VIEW_RECOVERY_KEY)]);
const NEXT_KEY_STORED = { ...KEY_STORED, id: 'node-machine-8', machineId: 'machine-8' };
const LOCKED_KEY_STORED = machine(MdmStatus.LOCKED, [
  ...LOCKED.mdm.actions,
  available(MdmDeviceAction.VIEW_RECOVERY_KEY),
]);
const KEY = '123456-234567-345678-456789-567890-678901-789012-890123';

const device = (osType: string, machineId = 'machine-7') =>
  ({ id: `node-${machineId}`, machineId, hostname: 'NW-LT-007', osType, status: 'MANAGED' }) as unknown as Device;

let container: HTMLDivElement;
let root: Root;
let environment: Environment;
let requests: RequestParameters[];
/** The recovery key requests on their way. */
let reveals: { land: () => void; refuse: () => void }[];
let menu: ReturnType<typeof useDeviceMdmMenu>;

function createEnvironment(
  answer: ReturnType<typeof machine>,
  others: Record<string, ReturnType<typeof machine>> = {},
) {
  requests = [];
  reveals = [];
  environment = new Environment({
    network: Network.create((request, variables) => {
      requests.push(request);
      if (request.name === 'recoveryKeyDialogRevealMutation') {
        const revealRecoveryKey = { key: KEY, keyProtectorId: null, drive: 'C:', storedAt: '2026-11-20T17:02:00Z' };
        return Observable.create(sink => {
          reveals.push({
            land: () => {
              sink.next({ data: { revealRecoveryKey } });
              sink.complete();
            },
            refuse: () => sink.error(new Error('No recovery key stored')),
          });
        });
      }
      // machine-7 and the `others` answer: any other device's request stays in flight.
      const found = variables.machineId === 'machine-7' ? answer : others[variables.machineId as string];
      return found ? Observable.from({ data: { device: found } }) : Observable.create(() => undefined);
    }),
    store: new Store(new RecordSource()),
  });
}

function Harness({ target }: { target: Device }) {
  const result = useDeviceMdmMenu(target, { iconSize: 'h-6 w-6' });
  useEffect(() => {
    menu = result;
  });
  return result.dialogs;
}

async function render(target: Device) {
  await act(async () => {
    root.render(
      <RelayEnvironmentProvider environment={environment}>
        <Harness target={target} />
      </RelayEnvironmentProvider>,
    );
  });
}

const landLockAnswer = () =>
  act(async () => {
    environment.commitPayload(
      createOperationDescriptor(lockDeviceDialogMutation, { input: { machineId: 'machine-7' } }),
      { lockWindowsDevice: LOCK_SENT },
    );
  });

const landWipeAnswer = () =>
  act(async () => {
    environment.commitPayload(
      createOperationDescriptor(wipeDeviceDialogMutation, {
        input: { machineId: 'machine-7', confirmation: 'NW-LT-007' },
      }),
      { wipeWindowsDevice: WIPE_SENT },
    );
  });

beforeEach(() => {
  gate.current = 'on';
  polls.subscriptionOpen = true;
  polls.sessionHealthy = true;
  denied.clear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('useDeviceMdmMenu', () => {
  it('offers Lock Device and Wipe Device on an enrolled Windows PC', async () => {
    createEnvironment(ENROLLED);
    await render(device('WINDOWS'));

    expect(requests).toHaveLength(1);
    expect(menu.items.map(item => [item.label, item.disabled])).toEqual([
      ['Lock Device', false],
      ['Wipe Device', false],
    ]);
    expect(menu.commandsBlockedReason).toBeNull();
  });

  it('requires Manage on Devices for Lock Device and Wipe Device', async () => {
    denied.add('DEVICES_MANAGE');
    createEnvironment(ENROLLED);
    await render(device('WINDOWS'));

    expect(menu.items.map(item => [item.label, item.requires])).toEqual([
      ['Lock Device', { met: false, reason: 'Needs DEVICES_MANAGE' }],
      ['Wipe Device', { met: false, reason: 'Needs DEVICES_MANAGE' }],
    ]);
  });

  it('puts How to Unlock in Lock’s place on a locked PC, greys Wipe and blocks the commands', async () => {
    createEnvironment(LOCKED);
    await render(device('WINDOWS'));

    expect(menu.items.map(item => [item.label, item.disabled, item.description])).toEqual([
      ['How to Unlock', false, undefined],
      ['Wipe Device', true, "Commands can't reach a locked device."],
    ]);
    expect(menu.commandsBlockedReason).toBe("Commands can't reach a locked device.");
  });

  it('hands the state it read to the page, another MDM by its name', async () => {
    createEnvironment(machine(MdmStatus.OTHER_MDM, [], 'machine-7', 'Microsoft Intune'));
    await render(device('WINDOWS'));

    expect(menu.source).toMatchObject({ status: MdmStatus.OTHER_MDM, otherMdmName: 'Microsoft Intune' });
  });

  it('draws no group for the next device until its own answer lands', async () => {
    createEnvironment(LOCKED);
    await render(device('WINDOWS'));
    expect(menu.commandsBlockedReason).toBe("Commands can't reach a locked device.");

    await render(device('WINDOWS', 'machine-8'));

    expect(requests).toHaveLength(2);
    expect(menu.items).toEqual([]);
    expect(menu.commandsBlockedReason).toBeNull();
  });

  it('opens How to Unlock for the locked PC on screen, and closes it', async () => {
    createEnvironment(LOCKED);
    await render(device('WINDOWS'));

    await act(async () => menu.items[0]?.onClick?.());
    expect(dialogs.unlock).toMatchObject({ open: true, machineId: 'machine-7', name: 'NW-LT-007' });
    expect(dialogs.lock?.open).toBe(false);
    expect(dialogs.wipe?.open).toBe(false);

    await act(async () => dialogs.unlock?.onClose());
    expect(dialogs.unlock?.open).toBe(false);
  });

  it('a Lock answer landing after its dialog was dismissed leaves the dialog opened since', async () => {
    createEnvironment(ENROLLED);
    await render(device('WINDOWS'));

    await act(async () => menu.items[0]?.onClick?.());
    const closeLock = dialogs.lock?.onClose;
    expect(dialogs.lock?.open).toBe(true);

    await act(async () => closeLock?.());
    await act(async () => menu.items[1]?.onClick?.());
    await act(async () => closeLock?.());

    expect(dialogs.lock?.open).toBe(false);
    expect(dialogs.wipe?.open).toBe(true);
  });

  it('a Lock answer from the previous device leaves the Lock dialog opened on this one', async () => {
    createEnvironment(ENROLLED, { 'machine-8': NEXT_ENROLLED });
    await render(device('WINDOWS'));
    await act(async () => menu.items[0]?.onClick?.());
    const closeLockOnPrevious = dialogs.lock?.onClose;

    await render(device('WINDOWS', 'machine-8'));
    await act(async () => menu.items[0]?.onClick?.());
    await act(async () => closeLockOnPrevious?.());

    expect(dialogs.lock?.open).toBe(true);
  });

  // The Unlock dialog holds a revealed recovery key in its own state: only a new dialog keeps it off the next device.
  it('starts the dialogs afresh on the next device, even one whose answer is already in the store', async () => {
    createEnvironment(ENROLLED, { 'machine-8': NEXT_ENROLLED });
    await render(device('WINDOWS', 'machine-8'));
    await render(device('WINDOWS'));
    const before = mounts.unlock;

    await render(device('WINDOWS', 'machine-8'));

    expect(menu.items.map(item => item.label)).toEqual(['Lock Device', 'Wipe Device']);
    expect(mounts.unlock).toBe(before + 1);
  });

  it('drops an open dialog when the page moves to another device', async () => {
    createEnvironment(ENROLLED, { 'machine-8': NEXT_ENROLLED });
    await render(device('WINDOWS'));
    await act(async () => menu.items[1]?.onClick?.());
    expect(dialogs.wipe?.open).toBe(true);

    await render(device('WINDOWS', 'machine-8'));

    expect(menu.items.map(item => item.label)).toEqual(['Lock Device', 'Wipe Device']);
    expect(dialogs.wipe?.open).toBe(false);
  });

  it.each<[string, FeatureFlagGate, string]>([
    ['Windows MDM is off', 'off', 'WINDOWS'],
    ['the flag is still read', 'loading', 'WINDOWS'],
    ['the device is a Mac', 'on', 'MACOS'],
  ])('asks nothing and draws no group while %s', async (_case, flag, osType) => {
    gate.current = flag;
    createEnvironment(ENROLLED);
    await render(device(osType));

    expect(requests).toHaveLength(0);
    expect(menu.source).toBeNull();
    expect(menu.items).toEqual([]);
    expect(menu.commandsBlockedReason).toBeNull();
  });

  // A disabled query keeps showing its last answer: turning the flag off must still take the lock off the page.
  it('takes the group and the command block away when Windows MDM turns off on the open page', async () => {
    createEnvironment(LOCKED);
    await render(device('WINDOWS'));
    expect(menu.commandsBlockedReason).toBe("Commands can't reach a locked device.");

    gate.current = 'off';
    await render(device('WINDOWS'));

    expect(requests).toHaveLength(1);
    expect(menu.source).toBeNull();
    expect(menu.items).toEqual([]);
    expect(menu.commandsBlockedReason).toBeNull();
  });

  it('greys Wipe from the wipe’s answer in the store, without asking again', async () => {
    createEnvironment(ENROLLED);
    await render(device('WINDOWS'));

    await landWipeAnswer();

    expect(requests).toHaveLength(1);
    expect(menu.items.map(item => [item.label, item.disabled, item.description])).toEqual([
      ['Lock Device', true, 'NW-LT-007 is about to be wiped.'],
      ['Wipe Device', true, 'Already sent. It resets at its next check-in.'],
    ]);
  });
});

describe('View Recovery Key', () => {
  const item = () => menu.items.find(({ label }) => label === 'View Recovery Key');
  const state = () => menu.items.map(({ label, disabled }) => [label, disabled]);
  const asked = () => requests.filter(({ name }) => name === 'recoveryKeyDialogRevealMutation').length;

  it('asks for the key on its click only, greyed until it lands, and again on the next one', async () => {
    createEnvironment(KEY_STORED);
    await render(device('WINDOWS'));
    expect(state()).toEqual([
      ['Lock Device', false],
      ['View Recovery Key', false],
      ['Wipe Device', false],
    ]);
    expect(asked()).toBe(0);

    await act(async () => item()?.onClick?.());
    expect(asked()).toBe(1);
    expect(state()).toEqual([
      ['Lock Device', false],
      ['View Recovery Key', true],
      ['Wipe Device', false],
    ]);
    expect(dialogs.key?.open).toBe(false);

    await act(async () => reveals[0]?.land());
    expect(dialogs.key).toMatchObject({ open: true, recoveryKey: { key: KEY } });
    expect(item()?.disabled).toBe(false);

    await act(async () => dialogs.key?.onClose());
    expect(dialogs.key).toMatchObject({ open: false, recoveryKey: null });
    await act(async () => item()?.onClick?.());
    expect(asked()).toBe(2);
  });

  it('says why a refused key does not show, opens nothing and can be asked for again', async () => {
    toast.mockReset();
    createEnvironment(KEY_STORED);
    await render(device('WINDOWS'));
    await act(async () => item()?.onClick?.());
    await act(async () => reveals[0]?.refuse());

    expect(toast).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ title: "Couldn't show the recovery key", variant: 'destructive' }),
    );
    expect(dialogs.key).toMatchObject({ open: false, recoveryKey: null });
    expect(item()?.disabled).toBe(false);
  });

  it('stays beside How to Unlock on a locked PC, which opens its own dialog and asks for nothing', async () => {
    createEnvironment(LOCKED_KEY_STORED);
    await render(device('WINDOWS'));
    expect(menu.items.map(({ label }) => label)).toEqual(['How to Unlock', 'View Recovery Key', 'Wipe Device']);

    await act(async () => menu.items[0]?.onClick?.());
    expect(dialogs.unlock?.open).toBe(true);
    expect(asked()).toBe(0);
  });

  it('never shows a key on the device the page moved to before it landed', async () => {
    createEnvironment(KEY_STORED, { 'machine-8': NEXT_KEY_STORED });
    await render(device('WINDOWS'));
    await act(async () => item()?.onClick?.());

    await render(device('WINDOWS', 'machine-8'));
    await act(async () => reveals[0]?.land());

    expect(dialogs.key).toMatchObject({ open: false, recoveryKey: null });
  });

  it('requires Manage on Devices', async () => {
    denied.add('DEVICES_MANAGE');
    createEnvironment(KEY_STORED);
    await render(device('WINDOWS'));

    expect(item()?.requires).toEqual({ met: false, reason: 'Needs DEVICES_MANAGE' });
  });
});

describe('the MDM state of an open page', () => {
  /** What the server says now: a device, an HTTP 200 whose device or its `mdm` failed, or null for a failed request. */
  let server: ReturnType<typeof machine> | { device: null } | { id: string; machineId: string; mdm: null } | null;
  /** While a list: the server answers a request at once, and the answer lands when the test calls it. */
  let onTheWay: (() => void)[] | null;

  beforeEach(() => {
    vi.useFakeTimers();
    requests = [];
    onTheWay = null;
    environment = new Environment({
      network: Network.create(request => {
        requests.push(request);
        if (!server) return Observable.create(sink => sink.error(new Error('unreachable')));
        const answer = { data: { device: 'device' in server ? null : server } };
        return Observable.create(sink => {
          const land = () => {
            sink.next(answer);
            sink.complete();
          };
          if (onTheWay) onTheWay.push(land);
          else land();
        });
      }),
      store: new Store(new RecordSource()),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const tick = () => act(async () => vi.advanceTimersByTimeAsync(MDM_STATE_POLL_MS));

  const reopen = async () => {
    act(() => root.unmount());
    root = createRoot(container);
    await render(device('WINDOWS'));
  };

  /** The MDM tab's own query: the same record, without the actions. */
  const landTabAnswer = (status: string) =>
    act(async () => {
      environment.commitPayload(createOperationDescriptor(mdmProfilesTabQuery, { machineId: 'machine-7' }), {
        device: {
          id: 'node-machine-7',
          mdm: {
            state: 'MANAGED',
            status,
            notSupportedReason: null,
            otherMdmName: null,
            enrolledAt: null,
            lastCheckInAt: null,
            profiles: [],
          },
        },
      });
    });

  const landWaiting = () =>
    act(async () => {
      const waiting = onTheWay ?? [];
      onTheWay = null;
      for (const land of waiting) land();
    });

  it('gives the commands back once a locked PC is unlocked', async () => {
    server = LOCKED;
    await render(device('WINDOWS'));
    expect(menu.commandsBlockedReason).toBe("Commands can't reach a locked device.");

    server = ENROLLED;
    await tick();

    expect(menu.commandsBlockedReason).toBeNull();
    expect(menu.items.map(item => item.label)).toEqual(['Lock Device', 'Wipe Device']);
  });

  it.each([
    ['a wipe on its way', machine(MdmStatus.WIPE_PENDING, [])],
    ['one another technician sent since', ENROLLED],
  ])('shows a wipe that finished: %s', async (_name, before) => {
    server = before;
    await render(device('WINDOWS'));
    expect(menu.source?.status).toBe(before.mdm.status);

    server = machine(MdmStatus.WIPED, []);
    await tick();

    expect(menu.source?.status).toBe(MdmStatus.WIPED);
    expect(menu.commandsBlockedReason).toBe("Can't reach a wiped device.");
  });

  it('draws the stored state on a return to the page and asks for the one now', async () => {
    server = LOCKED;
    await render(device('WINDOWS'));

    server = ENROLLED;
    await reopen();

    expect(requests).toHaveLength(2);
    expect(menu.commandsBlockedReason).toBeNull();
  });

  it('keeps the last state through a failed read and recovers from a failed first one', async () => {
    server = null;
    await render(device('WINDOWS'));
    expect(menu.source).toBeNull();

    server = LOCKED;
    await tick();
    expect(menu.source?.status).toBe(MdmStatus.LOCKED);

    server = null;
    await tick();
    expect(menu.source?.status).toBe(MdmStatus.LOCKED);
  });

  it.each([
    ['device', { device: null }],
    ['MDM state', { id: 'node-machine-7', machineId: 'machine-7', mdm: null }],
  ])('keeps the state and an open dialog through an answer without the %s', async (_name, failed) => {
    server = LOCKED;
    await render(device('WINDOWS'));
    await act(async () => menu.items[0]?.onClick?.());
    expect(dialogs.unlock?.open).toBe(true);
    const mounted = mounts.unlock;

    server = failed;
    await tick();

    expect(menu.source?.status).toBe(MdmStatus.LOCKED);
    expect(menu.commandsBlockedReason).toBe("Commands can't reach a locked device.");
    expect(menu.items.map(item => item.label)).toEqual(['How to Unlock', 'Wipe Device']);

    server = LOCKED;
    await tick();
    // The same dialog all along: a new one would have lost the key it shows.
    expect(dialogs.unlock?.open).toBe(true);
    expect(mounts.unlock).toBe(mounted);

    // The next device never gets the state kept for this one.
    server = null;
    await render(device('WINDOWS', 'machine-8'));
    expect(menu.source).toBeNull();
  });

  it('takes back a tab refresh answered before a Lock and landing after it, and settles', async () => {
    server = ENROLLED;
    await render(device('WINDOWS'));
    server = LOCK_SENT;
    await landLockAnswer();
    expect(requests).toHaveLength(1);

    await landTabAnswer(MdmStatus.ENROLLED);

    expect(menu.source?.status).toBe(MdmStatus.LOCK_PENDING);
    expect(menu.items.map(item => item.disabled)).toEqual([true, true]);
    expect(requests).toHaveLength(2);
    await act(async () => vi.advanceTimersByTimeAsync(MDM_STATE_POLL_MS - 1));
    expect(requests).toHaveLength(2);
  });

  it.each([
    ['the first read of a page that drew a stored answer', reopen],
    ['a poll', tick],
  ])('takes back %s, answered before a Lock and landing after it', async (_name, read) => {
    server = ENROLLED;
    await render(device('WINDOWS'));
    onTheWay = [];
    await read();
    expect(menu.source?.status).toBe(MdmStatus.ENROLLED);

    server = LOCK_SENT;
    await landLockAnswer();
    expect(requests).toHaveLength(2);
    await landWaiting();

    expect(menu.source?.status).toBe(MdmStatus.LOCK_PENDING);
    expect(requests).toHaveLength(3);
  });

  it('reads a device once as the page opens on it, the next one with the same status too', async () => {
    server = ENROLLED;
    await render(device('WINDOWS'));
    expect(requests).toHaveLength(1);

    server = NEXT_ENROLLED;
    await render(device('WINDOWS', 'machine-8'));
    expect(menu.source?.status).toBe(MdmStatus.ENROLLED);
    expect(requests).toHaveLength(2);
  });

  it.each([
    ['Lock', LOCK_SENT, landLockAnswer],
    ['Wipe', WIPE_SENT, landWipeAnswer],
  ])('keeps a %s sent again after a failed one, with the server still behind', async (_name, sent, landAnswer) => {
    server = sent;
    await render(device('WINDOWS'));
    server = ENROLLED;
    await tick();
    expect(menu.source?.status).toBe(MdmStatus.ENROLLED);

    await landAnswer();

    expect(menu.source?.status).toBe(sent.mdm.status);
    expect(requests).toHaveLength(2);
  });

  // The read that checks the first late answer joins the second one, which says the same: nothing changes to ask about.
  it('leaves two late answers at once to the next poll', async () => {
    server = ENROLLED;
    await render(device('WINDOWS'));
    onTheWay = [];
    await tick();
    server = LOCK_SENT;
    await landLockAnswer();

    await landTabAnswer(MdmStatus.ENROLLED);
    expect(requests).toHaveLength(2);
    await landWaiting();
    expect(menu.source?.status).toBe(MdmStatus.ENROLLED);

    await tick();
    expect(menu.source?.status).toBe(MdmStatus.LOCK_PENDING);
  });

  it.each([
    ['behind a lock', () => void (polls.subscriptionOpen = false)],
    ['in an unhealthy session', () => void (polls.sessionHealthy = false)],
    ['in a hidden tab', () => void vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')],
  ])('does not check a status that went back %s', async (_name, close) => {
    server = ENROLLED;
    await render(device('WINDOWS'));
    await landLockAnswer();

    close();
    await landTabAnswer(MdmStatus.ENROLLED);
    vi.restoreAllMocks();

    expect(requests).toHaveLength(1);
  });

  // The MDM tab's query reads the same record and does not ask for the actions.
  it('reads nothing from a record only the MDM tab has filled', async () => {
    server = { id: 'node-machine-7', machineId: 'machine-7', mdm: null };
    await render(device('WINDOWS'));

    await landTabAnswer(MdmStatus.LOCKED);
    expect(menu.source).toBeNull();

    server = LOCKED;
    await tick();
    expect(menu.source?.status).toBe(MdmStatus.LOCKED);
  });

  it('asks nothing more behind a lock, in an unhealthy session, in a hidden tab or after the page is left', async () => {
    server = LOCKED;
    polls.subscriptionOpen = false;
    await render(device('WINDOWS'));
    await tick();
    expect(requests).toHaveLength(1);

    polls.subscriptionOpen = true;
    polls.sessionHealthy = false;
    await render(device('WINDOWS'));
    await tick();
    expect(requests).toHaveLength(1);

    polls.sessionHealthy = true;
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await tick();
    visibility.mockRestore();
    expect(requests).toHaveLength(1);

    await tick();
    expect(requests).toHaveLength(2);

    act(() => root.unmount());
    await tick();
    expect(requests).toHaveLength(2);
    root = createRoot(container);
  });

  // A ticket's page keeps the device it has read, so a role that loses View on Devices must stop this read by itself.
  it('stops asking and lets the state go once the role has no View on Devices', async () => {
    server = LOCKED;
    await render(device('WINDOWS'));
    expect(menu.commandsBlockedReason).toBe("Commands can't reach a locked device.");

    denied.add('DEVICES_VIEW');
    await render(device('WINDOWS'));
    await tick();

    expect(requests).toHaveLength(1);
    expect(menu.source).toBeNull();
  });

  it.each<[string, FeatureFlagGate, string]>([
    ['Windows MDM is off', 'off', 'WINDOWS'],
    ['the device is a Mac', 'on', 'MACOS'],
  ])('never asks while %s', async (_case, flag, osType) => {
    gate.current = flag;
    server = LOCKED;
    await render(device(osType));
    await tick();

    expect(requests).toHaveLength(0);
  });
});

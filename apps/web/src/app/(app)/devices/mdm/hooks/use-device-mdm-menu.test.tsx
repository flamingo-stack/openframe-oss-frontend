/**
 * The device menu's MDM group: read only for a Windows device while Windows MDM is on, drawn from `DeviceMdm.actions`,
 * and greyed from the store once a Lock or Wipe answer lands, without asking again. On an open page the state is read
 * again on a timer, so an unlock or a finished wipe shows without a reload.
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

const { gate, polls, dialogs, mounts } = vi.hoisted(() => ({
  gate: { current: 'on' as FeatureFlagGate },
  polls: { subscriptionOpen: true, sessionHealthy: true },
  dialogs: {} as { lock?: DialogProps; unlock?: MachineDialogProps; wipe?: MachineDialogProps },
  mounts: { unlock: 0 },
}));
vi.mock('./use-windows-mdm-gate', () => ({ useWindowsMdmGate: () => gate.current }));
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({
  useSubscriptionOpen: () => polls.subscriptionOpen,
}));
vi.mock('@/lib/session-poll', () => ({ sessionPollsAllowed: () => polls.sessionHealthy }));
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

const LOCKED = machine(MdmStatus.LOCKED, [
  unavailable(MdmDeviceAction.LOCK, MdmActionUnavailableReason.LOCKED),
  available(MdmDeviceAction.UNLOCK),
  unavailable(MdmDeviceAction.WIPE, MdmActionUnavailableReason.LOCKED),
]);

const device = (osType: string, machineId = 'machine-7') =>
  ({ id: `node-${machineId}`, machineId, hostname: 'NW-LT-007', osType, status: 'MANAGED' }) as unknown as Device;

let container: HTMLDivElement;
let root: Root;
let environment: Environment;
let requests: RequestParameters[];
let menu: ReturnType<typeof useDeviceMdmMenu>;

function createEnvironment(
  answer: ReturnType<typeof machine>,
  others: Record<string, ReturnType<typeof machine>> = {},
) {
  requests = [];
  environment = new Environment({
    network: Network.create((request, variables) => {
      requests.push(request);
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

beforeEach(() => {
  gate.current = 'on';
  polls.subscriptionOpen = true;
  polls.sessionHealthy = true;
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
    createEnvironment(ENROLLED, { 'machine-8': { ...ENROLLED, id: 'node-machine-8', machineId: 'machine-8' } });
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
    createEnvironment(ENROLLED, { 'machine-8': { ...ENROLLED, id: 'node-machine-8', machineId: 'machine-8' } });
    await render(device('WINDOWS', 'machine-8'));
    await render(device('WINDOWS'));
    const before = mounts.unlock;

    await render(device('WINDOWS', 'machine-8'));

    expect(menu.items.map(item => item.label)).toEqual(['Lock Device', 'Wipe Device']);
    expect(mounts.unlock).toBe(before + 1);
  });

  it('drops an open dialog when the page moves to another device', async () => {
    createEnvironment(ENROLLED, { 'machine-8': { ...ENROLLED, id: 'node-machine-8', machineId: 'machine-8' } });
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

    await act(async () => {
      environment.commitPayload(
        createOperationDescriptor(wipeDeviceDialogMutation, {
          input: { machineId: 'machine-7', confirmation: 'NW-LT-007' },
        }),
        {
          wipeWindowsDevice: machine(MdmStatus.WIPE_PENDING, [
            unavailable(MdmDeviceAction.LOCK, MdmActionUnavailableReason.ACTION_PENDING),
            unavailable(MdmDeviceAction.UNLOCK, MdmActionUnavailableReason.NOT_IN_MDM),
            unavailable(MdmDeviceAction.WIPE, MdmActionUnavailableReason.ACTION_PENDING),
          ]),
        },
      );
    });

    expect(requests).toHaveLength(1);
    expect(menu.items.map(item => [item.label, item.disabled, item.description])).toEqual([
      ['Lock Device', true, 'NW-LT-007 is about to be wiped.'],
      ['Wipe Device', true, 'Already sent. It resets at its next check-in.'],
    ]);
  });
});

describe('the MDM state of an open page', () => {
  /** What the server says now: a device, an HTTP 200 whose device or its `mdm` failed, or null for a failed request. */
  let server: ReturnType<typeof machine> | { device: null } | { id: string; machineId: string; mdm: null } | null;

  beforeEach(() => {
    vi.useFakeTimers();
    requests = [];
    environment = new Environment({
      network: Network.create(request => {
        requests.push(request);
        if (!server) return Observable.create(sink => sink.error(new Error('unreachable')));
        return Observable.from({ data: { device: 'device' in server ? null : server } });
      }),
      store: new Store(new RecordSource()),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const tick = () => act(async () => vi.advanceTimersByTimeAsync(MDM_STATE_POLL_MS));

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
    act(() => root.unmount());

    server = ENROLLED;
    root = createRoot(container);
    await render(device('WINDOWS'));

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

  // The MDM tab's query reads the same record and does not ask for the actions.
  it('reads nothing from a record only the MDM tab has filled', async () => {
    server = { id: 'node-machine-7', machineId: 'machine-7', mdm: null };
    await render(device('WINDOWS'));

    await act(async () => {
      environment.commitPayload(createOperationDescriptor(mdmProfilesTabQuery, { machineId: 'machine-7' }), {
        device: {
          id: 'node-machine-7',
          mdm: {
            state: 'MANAGED',
            status: MdmStatus.LOCKED,
            notSupportedReason: null,
            otherMdmName: null,
            enrolledAt: null,
            lastCheckInAt: null,
            profiles: [],
          },
        },
      });
    });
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

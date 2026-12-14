/**
 * The device menu's MDM group: read only for a Windows device while Windows MDM is on, drawn from `DeviceMdm.actions`,
 * and greyed from the store once a Lock or Wipe answer lands, without asking again.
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

const { gate } = vi.hoisted(() => ({ gate: { current: 'on' as FeatureFlagGate } }));
vi.mock('./use-windows-mdm-gate', () => ({ useWindowsMdmGate: () => gate.current }));
vi.mock('../components/lock-device-dialog', () => ({ LockDeviceDialog: () => null }));
vi.mock('../components/unlock-device-dialog', () => ({ UnlockDeviceDialog: () => null }));
vi.mock('../components/wipe-device-dialog', () => ({ WipeDeviceDialog: () => null }));

import { type DeviceMdmMenu, useDeviceMdmMenu } from './use-device-mdm-menu';

type Availability = { action: string; available: boolean; unavailableReason: string | null };

const available = (action: string): Availability => ({ action, available: true, unavailableReason: null });
const unavailable = (action: string, reason: string): Availability => ({
  action,
  available: false,
  unavailableReason: reason,
});

function machine(status: string, actions: Availability[]) {
  return { id: 'node-7', mdm: { status, notSupportedReason: null, actions } };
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

const device = (osType: string) =>
  ({ id: 'node-7', machineId: 'machine-7', hostname: 'NW-LT-007', osType, status: 'MANAGED' }) as unknown as Device;

let container: HTMLDivElement;
let root: Root;
let environment: Environment;
let requests: RequestParameters[];
let menu: DeviceMdmMenu;

function createEnvironment(answer: ReturnType<typeof machine>) {
  requests = [];
  environment = new Environment({
    network: Network.create(request => {
      requests.push(request);
      return Observable.from({ data: { device: answer } });
    }),
    store: new Store(new RecordSource()),
  });
}

function Harness({ target }: { target: Device }) {
  const result = useDeviceMdmMenu(target, { iconSize: 'h-6 w-6' });
  useEffect(() => {
    menu = result;
  });
  return null;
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

  it.each<[string, FeatureFlagGate, string]>([
    ['Windows MDM is off', 'off', 'WINDOWS'],
    ['the flag is still read', 'loading', 'WINDOWS'],
    ['the device is a Mac', 'on', 'MACOS'],
  ])('asks nothing and draws no group while %s', async (_case, flag, osType) => {
    gate.current = flag;
    createEnvironment(ENROLLED);
    await render(device(osType));

    expect(requests).toHaveLength(0);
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

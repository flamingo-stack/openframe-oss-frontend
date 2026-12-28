/**
 * The Force Delete confirmation: it says the device is deleted before its agent confirms the uninstall, deletes only on
 * its confirm button, and reports success to the caller only when the delete went through. The Delete confirmation
 * says where the device goes: the Trash. On a Windows PC both add what MDM loses with it, asked for when the dialog
 * opens; a device table's row shows what the table read until the answer lands.
 */
import { act, type ReactNode, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, Network, Observable, RecordSource, Store } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MdmDeviceAction, MdmStatus } from '@/generated/schema-enums';
import type { FeatureFlagGate } from '@/lib/feature-flags';
import { toGlobalId } from '@/lib/relay-id';
import { RowMdmContext, useRowMdm } from '../mdm/hooks/use-row-mdm';
import type { MdmMenuSource } from '../mdm/utils/mdm-presentation';
import type { Device } from '../types/device.types';
import { useDeviceConfirmationDialogs } from './use-device-confirmation-dialogs';

// Vitest runs no Relay Babel transform: the tags the warning reads resolve to their compiled artifacts.
vi.mock('react-relay', async importOriginal => {
  const artifacts: Record<string, unknown> = {
    useDeviceMdmMenuQuery: (await import('@/__generated__/useDeviceMdmMenuQuery.graphql')).default,
    useRowMdmQuery: (await import('@/__generated__/useRowMdmQuery.graphql')).default,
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

const { gate, spies } = vi.hoisted(() => ({
  gate: { current: 'on' as FeatureFlagGate },
  spies: {
    forceDeleteDevice: vi.fn<(deviceId: string, deviceName?: string) => Promise<boolean>>(),
    onForceDeleted: vi.fn(),
  },
}));

vi.mock('./use-device-actions', () => ({
  useDeviceActions: () => ({
    deleteDevice: vi.fn(),
    forceDeleteDevice: spies.forceDeleteDevice,
    isDeleting: false,
    isForceDeleting: false,
  }),
}));
vi.mock('../mdm/hooks/use-windows-mdm-gate', () => ({ useWindowsMdmGate: () => gate.current }));
vi.mock('./use-reboot-device', () => ({ useRebootDevice: () => ({ rebootDevice: vi.fn(), isRebooting: false }) }));

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;

const pendingDevice = {
  id: 'node-4',
  machineId: 'machine-4',
  hostname: 'RV-WS-004',
  displayName: 'RV-WS-004',
  status: 'PENDING_DELETION',
} as Device;

let container: HTMLDivElement;
let root: Root;
let openForceDelete: () => void;
let openDelete: () => void;
/** The machine ids the network was asked for, and the answer each is waiting for. */
let asked: string[];
let answer: (mdm: MdmMenuSource | null) => void;
let refuse: () => void;
/** What a device table's own read of its rows answers (`TableRow`). */
let tableRead: MdmMenuSource | null;
/** The table's auto-refresh tick, which reads its rows again. */
let refreshTable: () => Promise<void>;

function Harness({ device }: { device: Device }) {
  const dialogs = useDeviceConfirmationDialogs(device, { onForceDeleted: spies.onForceDeleted });
  useEffect(() => {
    openForceDelete = dialogs.openForceDelete;
    openDelete = dialogs.openDelete;
  });
  return <>{dialogs.dialogs}</>;
}

/** The device's row in a real table: its MDM state sits in the store the dialog's own read writes to. */
function TableRow({ device }: { device: Device }) {
  const { page, sources } = useRowMdm({ devices: [device], refetch: () => Promise.resolve() }, true);
  useEffect(() => {
    refreshTable = page.refetch;
  });
  return (
    <RowMdmContext value={sources}>
      <Harness device={device} />
    </RowMdmContext>
  );
}

const button = (label: string) =>
  Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find(b => b.textContent?.trim() === label);
const dialogOpen = () => document.body.textContent?.includes('Force Delete Device') ?? false;

const machine = (machineId: string, mdm: MdmMenuSource | null) => ({
  __typename: 'Machine',
  id: toGlobalId('Machine', machineId),
  machineId,
  mdm,
});

function mount(children: ReactNode) {
  const environment = new Environment({
    network: Network.create((request, variables) => {
      if (request.name === 'useRowMdmQuery') {
        return Observable.from({ data: { nodes: [machine('machine-4', tableRead)] } });
      }
      const machineId = variables.machineId as string;
      asked.push(machineId);
      return Observable.create(sink => {
        answer = mdm => {
          sink.next({ data: { device: machine(machineId, mdm) } });
          sink.complete();
        };
        refuse = () => sink.error(new Error('Service Unavailable'));
      });
    }),
    store: new Store(new RecordSource()),
  });
  act(() => root.render(<RelayEnvironmentProvider environment={environment}>{children}</RelayEnvironmentProvider>));
}

function render(device: Device, rows: ReadonlyMap<string, MdmMenuSource> = new Map()) {
  mount(
    <RowMdmContext value={rows}>
      <Harness device={device} />
    </RowMdmContext>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  gate.current = 'on';
  asked = [];
  const nothingAsked = () => {
    throw new Error('nothing was asked');
  };
  answer = nothingAsked;
  refuse = nothingAsked;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  render(pendingDevice);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

/** The modal keeps its content mounted while its exit animation runs, so closing settles over a few ticks. */
async function closed(): Promise<boolean> {
  for (let tick = 0; tick < 50 && dialogOpen(); tick++) {
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 20));
    });
  }
  return !dialogOpen();
}

async function confirm() {
  await act(async () => {
    button('Force Delete')?.click();
  });
}

describe('useDeviceConfirmationDialogs Force Delete', () => {
  it('says the record stays in Trash before anything is deleted', () => {
    expect(dialogOpen()).toBe(false);

    act(() => openForceDelete());

    expect(dialogOpen()).toBe(true);
    expect(document.body.textContent).toContain(
      'RV-WS-004 is deleted now, without waiting for its agent to confirm the uninstall. If the device comes online ' +
        'later, the agent uninstalls itself. The record stays in Trash, read-only.',
    );
    expect(spies.forceDeleteDevice).not.toHaveBeenCalled();
  });

  it('deletes the device on confirm, closes and tells the caller', async () => {
    spies.forceDeleteDevice.mockResolvedValue(true);
    act(() => openForceDelete());

    await confirm();

    expect(spies.forceDeleteDevice).toHaveBeenCalledWith('machine-4', 'RV-WS-004');
    expect(spies.onForceDeleted).toHaveBeenCalledTimes(1);
    expect(await closed()).toBe(true);
  });

  it('closes without telling the caller when the delete failed', async () => {
    spies.forceDeleteDevice.mockResolvedValue(false);
    act(() => openForceDelete());

    await confirm();

    expect(spies.forceDeleteDevice).toHaveBeenCalledTimes(1);
    expect(spies.onForceDeleted).not.toHaveBeenCalled();
    expect(await closed()).toBe(true);
  });
});

describe('useDeviceConfirmationDialogs Delete', () => {
  it('says the device moves to Trash, with no promise of when it is deleted', () => {
    act(() => openDelete());

    expect(document.body.textContent).toContain(
      'RV-WS-004 moves to Trash, and OpenFrame uninstalls its agent the next time the device comes online. To manage ' +
        'it again later, install OpenFrame on it again.',
    );
    expect(document.body.textContent).not.toContain('archive');
  });
});

describe('useDeviceConfirmationDialogs on a Windows PC', () => {
  const windowsPc = { ...pendingDevice, osType: 'WINDOWS' } as Device;
  const LOCKED_WITH_KEY: MdmMenuSource = {
    status: MdmStatus.LOCKED,
    notSupportedReason: null,
    actions: [{ action: MdmDeviceAction.VIEW_RECOVERY_KEY, available: true, unavailableReason: null }],
  };
  const KEY_WARNING =
    'BitLocker recovery key is deleted from OpenFrame. Save the key first: the drive stays encrypted.';
  const UNREAD =
    "OpenFrame couldn't check whether it holds this PC's BitLocker recovery key. If it does, the key is deleted too.";
  const text = () => document.body.textContent;
  const liveRegion = () => document.querySelector('[role="status"]');

  it('Delete says what the table read of the row at once, then what the server says now', async () => {
    render(windowsPc, new Map([['machine-4', { ...LOCKED_WITH_KEY, actions: [] }]]));

    act(() => openDelete());
    expect(text()).toContain('install OpenFrame on it again.');
    expect(liveRegion()?.textContent).toBe("The PC also leaves MDM. Its data isn't erased.");
    expect(asked).toEqual(['machine-4']);

    await act(async () => answer(LOCKED_WITH_KEY));
    expect(liveRegion()?.textContent).toBe(`The PC also leaves MDM. Its data isn't erased, but its ${KEY_WARNING}`);
  });

  it('takes the key warning back when the server says there is no key any more', async () => {
    render(windowsPc, new Map([['machine-4', LOCKED_WITH_KEY]]));
    act(() => openForceDelete());
    expect(liveRegion()?.textContent).toBe(`Its ${KEY_WARNING}`);

    await act(async () => answer({ ...LOCKED_WITH_KEY, actions: [] }));

    expect(liveRegion()?.childElementCount).toBe(0);
  });

  it('keeps what the table read when the server does not answer', async () => {
    render(windowsPc, new Map([['machine-4', LOCKED_WITH_KEY]]));
    act(() => openForceDelete());

    await act(async () => refuse());

    expect(liveRegion()?.textContent).toBe(`Its ${KEY_WARNING}`);
  });

  it.each<[string, () => void]>([
    ['the request failed', () => refuse()],
    ['the backend answered null', () => answer(null)],
  ])('stays silent on a PC the table read as having no key when %s', async (_case, settle) => {
    render(windowsPc, new Map([['machine-4', { ...LOCKED_WITH_KEY, actions: [] }]]));
    act(() => openForceDelete());

    await act(async () => settle());

    expect(liveRegion()?.childElementCount).toBe(0);
  });

  it('keeps it too when a null answer takes the state out of the store the row reads', async () => {
    tableRead = LOCKED_WITH_KEY;
    mount(<TableRow device={windowsPc} />);
    act(() => openForceDelete());
    expect(liveRegion()?.textContent).toBe(`Its ${KEY_WARNING}`);

    await act(async () => answer(null));

    expect(liveRegion()?.textContent).toBe(`Its ${KEY_WARNING}`);
  });

  it('keeps what the server said when a later table refresh reads null', async () => {
    tableRead = { ...LOCKED_WITH_KEY, actions: [] };
    mount(<TableRow device={windowsPc} />);
    act(() => openForceDelete());
    await act(async () => answer(LOCKED_WITH_KEY));
    expect(liveRegion()?.textContent).toBe(`Its ${KEY_WARNING}`);

    tableRead = null;
    await act(async () => refreshTable());

    expect(liveRegion()?.textContent).toBe(`Its ${KEY_WARNING}`);
  });

  it("does not show one PC's state for the next when the row under the open dialog changes", () => {
    render(windowsPc, new Map([['machine-4', LOCKED_WITH_KEY]]));
    act(() => openForceDelete());
    expect(liveRegion()?.textContent).toBe(`Its ${KEY_WARNING}`);

    render({ ...windowsPc, machineId: 'machine-5' });

    expect(asked).toEqual(['machine-4', 'machine-5']);
    expect(liveRegion()?.textContent).toBe('');
  });

  it.each<[string, () => void]>([
    ['the request failed', () => refuse()],
    ['the backend answered null', () => answer(null)],
  ])('says the key could not be checked when %s', async (_case, settle) => {
    render(windowsPc);
    act(() => openForceDelete());

    await act(async () => settle());

    expect(liveRegion()?.textContent).toBe(UNREAD);
    expect(button('Force Delete')?.disabled).toBe(false);
  });

  it('Force Delete asks when it opens where nobody read the row, and warns once the answer lands', async () => {
    render(windowsPc);
    expect(asked).toEqual([]);

    act(() => openForceDelete());
    expect(asked).toEqual(['machine-4']);
    const waiting = liveRegion();
    expect(waiting?.textContent).toBe('');
    expect(waiting?.getAttribute('aria-busy')).toBe('true');

    await act(async () => answer(LOCKED_WITH_KEY));
    expect(text()).toContain('The record stays in Trash, read-only.');
    expect(liveRegion()).toBe(waiting);
    expect(waiting?.hasAttribute('aria-busy')).toBe(false);
    expect(waiting?.textContent).toBe(`Its ${KEY_WARNING}`);
  });

  it('asks again each time it opens, and does not show the stored answer meanwhile', async () => {
    render(windowsPc);
    act(() => openForceDelete());
    await act(async () => answer({ ...LOCKED_WITH_KEY, actions: [] }));
    act(() => button('Cancel')?.click());
    expect(await closed()).toBe(true);

    act(() => openForceDelete());
    expect(asked).toEqual(['machine-4', 'machine-4']);
    expect(liveRegion()?.getAttribute('aria-busy')).toBe('true');

    await act(async () => answer(LOCKED_WITH_KEY));
    expect(liveRegion()?.textContent).toBe(`Its ${KEY_WARNING}`);
  });

  it('waits while the flags load, then asks once Windows MDM is on', async () => {
    gate.current = 'loading';
    render(windowsPc);
    act(() => openDelete());
    expect(asked).toEqual([]);
    expect(liveRegion()?.getAttribute('aria-busy')).toBe('true');

    gate.current = 'on';
    render(windowsPc);
    expect(asked).toEqual(['machine-4']);
    expect(liveRegion()?.getAttribute('aria-busy')).toBe('true');

    await act(async () => answer(LOCKED_WITH_KEY));
    expect(liveRegion()?.textContent).toBe(`The PC also leaves MDM. Its data isn't erased, but its ${KEY_WARNING}`);
  });

  it('stops waiting and adds nothing once the flags say Windows MDM is off', () => {
    gate.current = 'loading';
    render(windowsPc);
    act(() => openDelete());

    gate.current = 'off';
    render(windowsPc);

    expect(asked).toEqual([]);
    expect(liveRegion()?.childElementCount).toBe(0);
  });

  it('fills the live region it already had when a key turns up that the table did not know of', async () => {
    render(windowsPc, new Map([['machine-4', { ...LOCKED_WITH_KEY, actions: [] }]]));
    act(() => openForceDelete());
    const empty = liveRegion();
    expect(empty?.childElementCount).toBe(0);

    await act(async () => answer(LOCKED_WITH_KEY));
    expect(liveRegion()).toBe(empty);
    expect(empty?.textContent).toBe(`Its ${KEY_WARNING}`);
  });

  it('adds nothing for a PC that was never in MDM and has no key', async () => {
    render(windowsPc);
    act(() => openDelete());
    expect(asked).toEqual(['machine-4']);

    await act(async () => answer({ status: MdmStatus.NOT_SUPPORTED, notSupportedReason: null, actions: [] }));
    expect(liveRegion()?.childElementCount).toBe(0);
  });

  it.each<[string, Device, FeatureFlagGate]>([
    ['with Windows MDM off', windowsPc, 'off'],
    ['for a Mac', { ...pendingDevice, osType: 'MAC_OS' }, 'on'],
    ['for a Mac while the flags load', { ...pendingDevice, osType: 'MAC_OS' }, 'loading'],
  ])('asks nothing and adds nothing %s', (_case, device, flag) => {
    gate.current = flag;
    render(device);

    act(() => openDelete());

    expect(asked).toEqual([]);
    expect(liveRegion()?.childElementCount).toBe(0);
    expect(text()).not.toMatch(/MDM|BitLocker/);
  });
});

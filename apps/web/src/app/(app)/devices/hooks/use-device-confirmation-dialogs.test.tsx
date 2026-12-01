/**
 * The Force Delete confirmation: it warns that the agent may stay installed, deletes only on its confirm button, and
 * reports success to the caller only when the delete went through.
 */
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Device } from '../types/device.types';
import { useDeviceConfirmationDialogs } from './use-device-confirmation-dialogs';

const { spies } = vi.hoisted(() => ({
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

function Harness() {
  const dialogs = useDeviceConfirmationDialogs(pendingDevice, { onForceDeleted: spies.onForceDeleted });
  useEffect(() => {
    openForceDelete = dialogs.openForceDelete;
  });
  return <>{dialogs.dialogs}</>;
}

const button = (label: string) =>
  Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find(b => b.textContent?.trim() === label);
const dialogOpen = () => document.body.textContent?.includes('Force Delete Device') ?? false;

beforeEach(() => {
  vi.clearAllMocks();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(<Harness />));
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
  it('warns that the agent may remain installed before anything is deleted', () => {
    expect(dialogOpen()).toBe(false);

    act(() => openForceDelete());

    expect(dialogOpen()).toBe(true);
    expect(document.body.textContent).toContain(
      'RV-WS-004 is deleted now, without waiting for OpenFrame to be uninstalled from it. The agent may remain ' +
        'installed on the device. The record stays in the archive, read-only.',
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

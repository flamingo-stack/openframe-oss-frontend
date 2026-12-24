/**
 * The device page's primary user (17tkuw6hr64): its items are a group of the header menu, after the device's own actions
 * and before Delete, and the open tab gets what the card draws. Over the real page view and the real core `PageLayout`,
 * with the reads mocked.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { InColumn } from '@/app/components/shared/column-crumbs.fixtures';
import type { DevicePrimaryUserMenu } from '../hooks/use-device-primary-user-menu';

const { DEVICE, page, seen, remove } = vi.hoisted(() => ({
  DEVICE: { machineId: 'machine-1', hostname: 'NW-LT-0455', osType: 'WINDOWS', status: 'MANAGED' },
  page: { primaryUser: { items: [], card: null } as DevicePrimaryUserMenu },
  seen: { asked: [] as string[], card: undefined as unknown },
  remove: vi.fn(),
}));

function Nothing() {
  return null;
}

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => '/devices/details',
  useSearchParams: () => new URLSearchParams('id=machine-1'),
}));
// Not about roles: today's UI, every gate allowed.
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).rolesOff(),
);
vi.mock('@/app/(app)/mingo/context/use-track-open-view', () => ({ useTrackOpenView: () => undefined }));
vi.mock('../hooks/use-device-details', () => ({
  useDeviceDetails: () => ({ deviceDetails: DEVICE, isLoading: false, error: null, refreshError: null }),
}));
vi.mock('../hooks/use-directory-gate', () => ({ useDirectoryGate: () => 'off' }));
vi.mock('../hooks/use-device-actions-menu', () => ({
  useDeviceActionsMenu: () => ({
    items: {
      remoteShell: { id: 'remote-shell', label: 'Remote Shell' },
      runScript: { id: 'run', label: 'Run Script' },
      reboot: { id: 'reboot', label: 'Reboot Device' },
      delete: { id: 'delete', label: 'Delete Device' },
    },
    dialogs: null,
    actionAvailability: null,
  }),
}));
vi.mock('../mdm/hooks/use-device-mdm-menu', () => ({
  useDeviceMdmMenu: () => ({
    items: [{ id: 'mdm-lock', label: 'Lock Device' }],
    commandsBlockedReason: null,
    dialogs: null,
    source: null,
  }),
}));
vi.mock('../hooks/use-device-primary-user-menu', () => ({
  useDevicePrimaryUserMenu: (machineId: string) => {
    seen.asked.push(machineId);
    return page.primaryUser;
  },
}));
// Below the header: not what is under test, and their modules read the network.
vi.mock('./tabs/device-tabs', async () => {
  const { createContext } = await import('react');
  return {
    DeviceDirectoryGateContext: createContext('off'),
    resolveDeviceTab: () => 'overview',
    useDeviceTabs: () => [
      {
        id: 'overview',
        label: 'Overview',
        icon: () => null,
        component: ({ primaryUser }: { primaryUser: unknown }) => {
          seen.card = primaryUser;
          return null;
        },
      },
    ],
  };
});
vi.mock('./outdated-client-banner', () => ({ OutdatedClientBanner: Nothing }));
vi.mock('./remote-sessions/recording-storage-banner', () => ({ RecordingStorageBanner: Nothing }));
vi.mock('./run-script/run-script-modal', () => ({ RunScriptModal: Nothing }));

import { DeviceDetailsView } from './device-details-view';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  seen.asked = [];
  seen.card = undefined;
  remove.mockReset();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

async function render(primaryUser: DevicePrimaryUserMenu) {
  page.primaryUser = primaryUser;
  await act(async () =>
    root.render(
      <InColumn>
        <DeviceDetailsView deviceId="machine-1" />
      </InColumn>,
    ),
  );
}

async function openMenu(): Promise<HTMLElement[]> {
  const trigger = container.querySelector<HTMLElement>('[aria-haspopup="menu"]');
  if (!trigger) throw new Error('No menu button');
  await act(async () => {
    trigger.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
    trigger.click();
  });
  return [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')];
}

it('puts Remove Primary User between the device’s own actions and MDM, with its hint', async () => {
  const card = { use: 'PRIMARY_USER', person: { id: 'p-1', name: 'Priya Raman' }, addedBy: null, addedOn: null };
  await render({
    items: [
      { id: 'remove', label: 'Remove Primary User', description: 'NW-LT-0455 becomes a spare.', onClick: remove },
    ],
    card,
  });

  expect(seen.asked[0]).toBe('machine-1');
  expect(seen.card).toBe(card);

  const items = await openMenu();
  const texts = items.map(item => item.textContent ?? '');
  const order = ['Reboot Device', 'Remove Primary User', 'Lock Device', 'Delete Device'].map(label =>
    texts.findIndex(text => text.includes(label)),
  );
  expect(order.every(index => index >= 0)).toBe(true);
  expect(order).toEqual([...order].sort((a, b) => a - b));

  const own = items[order[1] ?? -1];
  expect(own?.textContent).toContain('NW-LT-0455 becomes a spare.');
  await act(async () => own?.click());
  expect(remove).toHaveBeenCalledTimes(1);
});

it('has the menu as it was while client identity is not on', async () => {
  await render({ items: [], card: null });

  expect(seen.card).toBeNull();
  const texts = (await openMenu()).map(item => item.textContent ?? '');
  expect(texts.some(text => text.includes('Delete Device'))).toBe(true);
  expect(texts.some(text => /Primary User|Mark as/.test(text))).toBe(false);
});

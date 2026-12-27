/**
 * The device page of a PC MDM wiped: its header says Wiped where a managed device says Managed (Figma 6158:257187), and
 * the open tab gets the MDM state the page read, so no tab asks for it again. Over the real page view and the real core
 * `PageLayout`, with the reads mocked.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { InColumn } from '@/app/components/shared/column-crumbs.fixtures';
import { MdmStatus } from '@/generated/schema-enums';
import type { MdmMenuSource } from '../mdm/utils/mdm-presentation';

const { DEVICE, page, seen } = vi.hoisted(() => ({
  DEVICE: {
    machineId: 'machine-1',
    hostname: 'NW-LT-007',
    osType: 'WINDOWS',
    status: 'MANAGED',
    updatedAt: new Date(Date.now() - 16 * 3_600_000).toISOString(),
  },
  page: { mdm: null as MdmMenuSource | null },
  seen: { mdm: undefined as MdmMenuSource | null | undefined },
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
    },
    dialogs: null,
    actionAvailability: null,
  }),
}));
vi.mock('../mdm/hooks/use-device-mdm-menu', () => ({
  useDeviceMdmMenu: () => ({ items: [], commandsBlockedReason: null, dialogs: null, source: page.mdm }),
}));
vi.mock('../hooks/use-device-primary-user-menu', () => ({
  useDevicePrimaryUserMenu: () => ({ items: [], card: null }),
}));
// Below the header: not what is under test, and their modules read the network.
vi.mock('./tabs/device-tabs', async () => {
  const { createContext } = await import('react');
  return {
    DeviceDirectoryGateContext: createContext('off'),
    resolveDeviceTab: () => 'tools',
    useDeviceTabs: () => [
      {
        id: 'tools',
        label: 'Tools',
        icon: () => null,
        component: ({ mdm }: { mdm: MdmMenuSource | null }) => {
          seen.mdm = mdm;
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

const mdm = (status: string): MdmMenuSource => ({ status, notSupportedReason: null, actions: [] });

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
  seen.mdm = undefined;
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

function render(source: MdmMenuSource | null) {
  page.mdm = source;
  act(() =>
    root.render(
      <InColumn>
        <DeviceDetailsView deviceId="machine-1" />
      </InColumn>,
    ),
  );
}

it('says Wiped, not Managed, over a wiped PC, and hands its MDM state to the open tab', () => {
  const wiped = mdm(MdmStatus.WIPED);
  render(wiped);

  expect(container.textContent).toContain('Wiped · Updated 16h ago');
  expect(container.textContent).not.toContain('Managed');
  expect(seen.mdm).toBe(wiped);
});

// With Windows MDM off the page reads no MDM state.
it.each<[string, MdmMenuSource | null]>([
  ['locked', mdm(MdmStatus.LOCKED)],
  ['enrolled', mdm(MdmStatus.ENROLLED)],
  ['not read, or Windows MDM is off', null],
])('says Managed over a PC that is %s', (_name, source) => {
  render(source);

  expect(container.textContent).toContain('Managed · Updated 16h ago');
  expect(container.textContent).not.toContain('Wiped');
});

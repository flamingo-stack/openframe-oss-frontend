/**
 * A device's page whose device failed to load or is not there (CU-17tkuw6egnj): the error card under "Device", so the
 * column's header keeps the section as a link back to the list and draws the page's crumb after it. Over the real page
 * view and the real core `PageLayout`, with the reads mocked.
 */

import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InColumn, readCrumbs } from '@/app/components/shared/column-crumbs.fixtures';
import { routes } from '@/lib/routes';

const record = vi.hoisted(() => ({
  current: {
    deviceDetails: null as unknown,
    isLoading: false,
    error: null as string | null,
    missing: false,
    refreshError: null,
  },
}));

/** Every fallback a `useSafeBack` on the page was given: where its Back goes when nothing is behind. */
const safeBack = vi.hoisted(() => ({ fallbacks: [] as string[] }));

function Nothing() {
  return null;
}

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => '/devices/details',
  useSearchParams: () => new URLSearchParams('id=missing'),
}));
vi.mock('@/app/hooks/use-safe-back', () => ({
  useSafeBack: (fallback: string) => {
    safeBack.fallbacks.push(fallback);
    return () => {};
  },
}));
vi.mock('@/app/(app)/mingo/context/use-track-open-view', () => ({ useTrackOpenView: () => undefined }));
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).rolesOff(),
);
vi.mock('../hooks/use-device-details', () => ({ useDeviceDetails: () => record.current }));
vi.mock('../hooks/use-directory-gate', () => ({ useDirectoryGate: () => 'off' }));
vi.mock('../hooks/use-device-actions-menu', () => ({
  useDeviceActionsMenu: () => ({ items: {}, dialogs: null, actionAvailability: null }),
}));
vi.mock('../mdm/hooks/use-device-mdm-menu', () => ({
  useDeviceMdmMenu: () => ({ items: [], commandsBlockedReason: null, dialogs: null }),
}));
vi.mock('../hooks/use-device-primary-user-menu', () => ({
  useDevicePrimaryUserMenu: () => ({ items: [], card: null }),
}));
// The tabs, the banners and the modal are not drawn in the failed state; their modules read the network.
vi.mock('./tabs/device-tabs', async () => {
  const { createContext } = await import('react');
  return {
    DeviceDirectoryGateContext: createContext('off'),
    resolveDeviceTab: (_requested: string, _visible: readonly string[], fallback: string) => fallback,
    useDeviceTabs: () => [],
  };
});
vi.mock('./outdated-client-banner', () => ({ OutdatedClientBanner: Nothing }));
vi.mock('./remote-sessions/recording-storage-banner', () => ({ RecordingStorageBanner: Nothing }));
vi.mock('./run-script/run-script-modal', () => ({ RunScriptModal: Nothing }));

import { DeviceDetailsView } from './device-details-view';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  safeBack.fallbacks = [];
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render(view: ReactNode) {
  act(() => root.render(<InColumn>{view}</InColumn>));
}

describe("a device's page that failed to load (CU-17tkuw6egnj)", () => {
  it('the error under "Device": the header keeps the section and its crumb, Back to the devices', () => {
    record.current = {
      deviceDetails: null,
      isLoading: false,
      error: 'Request failed with status 500',
      missing: false,
      refreshError: null,
    };
    render(<DeviceDetailsView deviceId="missing" />);
    expect(readCrumbs(container)).toEqual({ title: 'Device', titleLoading: false, parents: [] });
    expect(container.textContent).toContain('Error loading device: Request failed with status 500');
    expect(new Set(safeBack.fallbacks)).toEqual(new Set([routes.devices.list]));
  });

  it('a device out of a limited person\'s reach: "Device not found", not the refusal (CU-17tkuw6b742)', () => {
    record.current = {
      deviceDetails: null,
      isLoading: false,
      error: 'Access denied',
      missing: true,
      refreshError: null,
    };
    render(<DeviceDetailsView deviceId="missing" />);
    expect(container.textContent).toContain('Device not found');
    expect(container.textContent).not.toContain('Access denied');
  });

  it('a device that is not there: "Device not found" under "Device"', () => {
    record.current = { deviceDetails: null, isLoading: false, error: null, missing: false, refreshError: null };
    render(<DeviceDetailsView deviceId="missing" />);
    expect(readCrumbs(container)).toEqual({ title: 'Device', titleLoading: false, parents: [] });
    expect(container.textContent).toContain('Device not found');
    expect(new Set(safeBack.fallbacks)).toEqual(new Set([routes.devices.list]));
  });
});

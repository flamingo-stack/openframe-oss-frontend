/**
 * A device's header breadcrumbs (CU-17tkuw6gf4e): Devices / <customer> / <device> for a device opened over its
 * customer's page, so a technician going through one customer's devices is one click from that customer's list; from
 * anywhere else Devices / <device> (CU-17tkuw6gty9). Over the real page view and the real core `PageLayout`, with the
 * reads mocked.
 */

import { stepsBackToCrumb } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InColumn, readCrumbs } from '@/app/components/shared/column-crumbs.fixtures';
import { historyOf, noHistory } from '@/lib/history-entries.fixtures';
import { routes } from '@/lib/routes';

const record = vi.hoisted(() => ({
  current: { deviceDetails: null as unknown, isLoading: false, error: null as string | null, refreshError: null },
}));

function Nothing() {
  return null;
}

// RBAC (CU-17tkuw6b73x): roles off, as before; who may see what is not under test here.
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).rolesOff(),
);
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => '/devices/details',
  useSearchParams: () => new URLSearchParams('id=machine-1'),
}));
vi.mock('@/app/(app)/mingo/context/use-track-open-view', () => ({ useTrackOpenView: () => undefined }));
vi.mock('../hooks/use-device-details', () => ({ useDeviceDetails: () => record.current }));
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
  useDeviceMdmMenu: () => ({ items: [], commandsBlockedReason: null, dialogs: null }),
}));
vi.mock('../hooks/use-device-primary-user-menu', () => ({
  useDevicePrimaryUserMenu: () => ({ items: [], card: null }),
}));
// Below the header: not what is under test, and their modules read the network.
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

const DEVICE = { machineId: 'machine-1', nickname: null, hostname: 'flamingo-mac', status: 'ACTIVE' };
const ACME = { organizationId: 'org-1', organization: 'Acme' };
const DEVICE_PAGE = '/devices/details/?id=machine-1';
const ACME_PAGE = '/customers/details/?id=org-1';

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
  record.current = { deviceDetails: null, isLoading: false, error: null, refreshError: null };
  historyOf(ACME_PAGE, DEVICE_PAGE);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  noHistory();
  vi.unstubAllGlobals();
});

function render() {
  act(() =>
    root.render(
      <InColumn>
        <DeviceDetailsView deviceId="machine-1" />
      </InColumn>,
    ),
  );
}

describe("a device's header breadcrumbs (CU-17tkuw6gf4e)", () => {
  it("opened from the customer's page: the customer above the device, linking to its page", () => {
    record.current.deviceDetails = { ...DEVICE, ...ACME };
    render();
    expect(readCrumbs(container)).toEqual({
      title: 'flamingo-mac',
      titleLoading: false,
      parents: [{ label: 'Acme', href: routes.customers.details('org-1') }],
    });
  });

  it.each([
    ['the Devices list', ['/customers/details/?id=org-1', '/devices/?search=hp', DEVICE_PAGE]],
    ["another customer's page", ['/customers/details/?id=org-2', DEVICE_PAGE]],
    ['a ticket', ['/tickets/dialog/?id=7', DEVICE_PAGE]],
    ['a direct link', [DEVICE_PAGE]],
  ])('opened from %s: no customer (CU-17tkuw6gty9)', (_name, pages) => {
    historyOf(...pages);
    record.current.deviceDetails = { ...DEVICE, ...ACME };
    render();
    expect(readCrumbs(container)).toEqual({ title: 'flamingo-mac', titleLoading: false, parents: [] });
  });

  it('a browser that does not list its history: the customer, wherever the device was opened from', () => {
    noHistory();
    record.current.deviceDetails = { ...DEVICE, ...ACME };
    render();
    expect(readCrumbs(container)?.parents).toEqual([{ label: 'Acme', href: routes.customers.details('org-1') }]);
  });

  it("the customer is a bar while the device is read, only over a customer's page", () => {
    record.current.isLoading = true;
    render();
    expect(readCrumbs(container)?.parents).toEqual([{ label: '', href: routes.customers.list(), loading: true }]);
  });

  it('no bar while a device opened from the Devices list is read', () => {
    historyOf('/devices/', DEVICE_PAGE);
    record.current.isLoading = true;
    render();
    expect(readCrumbs(container)?.parents).toEqual([]);
  });

  it('a device with no customer has no level of its own for one', () => {
    record.current.deviceDetails = DEVICE;
    render();
    expect(readCrumbs(container)).toEqual({ title: 'flamingo-mac', titleLoading: false, parents: [] });
  });

  it('a customer whose name did not come with the device has no level, not an empty link', () => {
    record.current.deviceDetails = { ...DEVICE, organizationId: 'org-1', organization: '' };
    render();
    expect(readCrumbs(container)?.parents).toEqual([]);
  });

  it("finds the customer's device list the device was opened from, its search and filters with it", () => {
    record.current.deviceDetails = { ...DEVICE, ...ACME };
    render();
    const customer = readCrumbs(container)?.parents[0]?.href ?? '';
    const base = 'https://tenant.example/';
    const stepsFrom = (...pages: string[]) => {
      const entries = [...pages, '/devices/details/?id=machine-1'].map(page => ({ url: new URL(page, base).href }));
      return stepsBackToCrumb(customer, entries, entries.length - 1, base);
    };
    // Opened from the customers list the page has no `tab`; once a tab is clicked it has one.
    expect(stepsFrom('/customers/details/?id=org-1&devicesSearch=hp')).toBe(1);
    expect(stepsFrom('/customers/details/?id=org-1&tab=devices&devicesSearch=hp')).toBe(1);
    // Opened from elsewhere, the crumb opens the customer's page.
    expect(stepsFrom('/devices/?search=hp')).toBeNull();
    expect(stepsFrom('/customers/details/?id=org-2')).toBeNull();
  });
});

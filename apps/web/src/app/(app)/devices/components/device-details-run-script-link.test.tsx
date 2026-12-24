/**
 * RBAC (CU-17tkuw6b73x): a link to a device with `?action=runScript` (the devices table's Run Script, a bookmark, a
 * shared link) opens the Run Script modal only for a person with Manage on Script runs, as the page's own Run Script
 * does. It waits for `/me`, and the param is cleared either way.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { everythingBut, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';

// The real permission gates over a person whose `/me` the test sets.
const person = vi.hoisted((): TestPerson => ({ me: null }));
const replace = vi.hoisted(() => vi.fn());
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);
function Nothing() {
  return null;
}
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace, back: () => {} }),
  usePathname: () => '/devices/details',
  useSearchParams: () => new URLSearchParams('id=machine-1&action=runScript'),
}));
vi.mock('@/app/(app)/mingo/context/use-track-open-view', () => ({ useTrackOpenView: () => undefined }));
vi.mock('../hooks/use-device-details', () => ({
  useDeviceDetails: () => ({
    deviceDetails: { machineId: 'machine-1', hostname: 'flamingo-mac', status: 'ACTIVE' },
    isLoading: false,
    error: null,
    refreshError: null,
  }),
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
  useDeviceMdmMenu: () => ({ items: [], commandsBlockedReason: null, dialogs: null }),
}));
vi.mock('../hooks/use-device-primary-user-menu', () => ({
  useDevicePrimaryUserMenu: () => ({ items: [], card: null }),
}));
vi.mock('./tabs/device-tabs', async () => {
  const { createContext } = await import('react');
  return {
    DeviceDirectoryGateContext: createContext('off'),
    resolveDeviceTab: (_: string, __: readonly string[], fallback: string) => fallback,
    useDeviceTabs: () => [{ id: 'overview', label: 'Overview', component: Nothing }],
  };
});
vi.mock('./outdated-client-banner', () => ({ OutdatedClientBanner: Nothing }));
vi.mock('./remote-sessions/recording-storage-banner', () => ({ RecordingStorageBanner: Nothing }));
vi.mock('./run-script/run-script-modal', () => ({
  RunScriptModal: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <div role="dialog">Run Script</div> : null),
}));

import { DeviceDetailsView } from './device-details-view';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  replace.mockReset();
  useFeatureFlagsStore.setState({ flags: { roles: true }, isLoaded: true });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  useFeatureFlagsStore.getState().reset();
});

const render = (me: TestPerson['me']) => {
  person.me = me;
  act(() => root.render(<DeviceDetailsView deviceId="machine-1" />));
};
const modalOpen = () => container.querySelector('[role="dialog"]') !== null;

describe('a link to a device with ?action=runScript', () => {
  it('opens Run Script with Manage on Script runs, and clears the param', () => {
    render(everythingBut());
    expect(modalOpen()).toBe(true);
    expect(replace).toHaveBeenCalledWith('/devices/details?id=machine-1');
  });

  it('opens nothing without Manage on Script runs, and still clears the param', () => {
    render(everythingBut('SCRIPT_RUNS_MANAGE'));
    expect(modalOpen()).toBe(false);
    expect(replace).toHaveBeenCalledWith('/devices/details?id=machine-1');
  });

  it('waits while /me is read, then opens it for a person who may run scripts', () => {
    render(null);
    expect(modalOpen()).toBe(false);
    expect(replace).not.toHaveBeenCalled();
    render(everythingBut());
    expect(modalOpen()).toBe(true);
  });
});

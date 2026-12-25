/**
 * RBAC (CU-17tkuw6b73x): a link to a device's tab over another area's data. The tab's panel is mounted only once the
 * person is known to have that area's View, so nothing on it sends a read the backend refuses; without it the page
 * opens Overview.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { everythingBut, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';

// The real permission gates over a person whose `/me` the test sets.
const person = vi.hoisted((): TestPerson => ({ me: null }));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);
function Nothing() {
  return null;
}
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => '/devices/details',
  useSearchParams: () => new URLSearchParams('id=machine-1&tab=tickets'),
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
// Two tabs, one of them over Tickets: which tabs there are by permission is `device-tabs.test.tsx`'s.
vi.mock('./tabs/device-tabs', async () => {
  const { createContext } = await import('react');
  const { useLoadingScope } = await import('@flamingo-stack/openframe-frontend-core/components/ui');
  const { usePermissionGate } = await import('@/app/hooks/use-permission-gate');
  const tab = (id: string) => ({
    id,
    label: id,
    component: function Panel() {
      return <output>{useLoadingScope() ? `${id}, loading` : id}</output>;
    },
  });
  return {
    DeviceDirectoryGateContext: createContext('off'),
    resolveDeviceTab: (requested: string, visible: readonly string[], fallback: string) =>
      visible.includes(requested) ? requested : fallback,
    useDeviceTabs: () =>
      usePermissionGate('TICKETS_VIEW') === 'denied' ? [tab('overview')] : [tab('overview'), tab('tickets')],
  };
});
vi.mock('./outdated-client-banner', () => ({ OutdatedClientBanner: Nothing }));
vi.mock('./remote-sessions/recording-storage-banner', () => ({ RecordingStorageBanner: Nothing }));
vi.mock('./run-script/run-script-modal', () => ({ RunScriptModal: Nothing }));

import { DeviceDetailsView } from './device-details-view';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  person.me = everythingBut();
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
  return container.querySelector('output')?.textContent;
};

describe("a link to a device's Tickets tab", () => {
  it('draws it loading while /me is read, then live', () => {
    expect(render(null)).toBe('tickets, loading');
    expect(render(everythingBut())).toBe('tickets');
  });

  it('opens Overview without View on Tickets', () => {
    expect(render(everythingBut('TICKETS_VIEW'))).toBe('overview');
  });

  it('mounts no panel for a person who may not see it while only the roles flag is out', () => {
    useFeatureFlagsStore.getState().reset();
    expect(render(everythingBut('TICKETS_VIEW'))).toBeUndefined();
  });
});

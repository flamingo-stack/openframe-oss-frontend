/**
 * The remote desktop's header breadcrumbs (CU-17tkuw6dnq7): Devices / <device> / Remote Desktop over each of its three
 * pages (the session, the approval flow's own page, the phone's dead end), and a crumb that ends the session the way
 * Back does, without navigating itself.
 */

import type { ReactNode } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InColumn, leaveByCrumb, readCrumbs } from '@/app/components/shared/column-crumbs.fixtures';
import { routes } from '@/lib/routes';

const page = vi.hoisted(() => ({
  gate: 'off' as 'off' | 'on' | 'loading',
  phone: false,
  deviceLoading: false,
  endSession: vi.fn(),
  safeBack: vi.fn(),
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn() },
}));

type Back = { label?: string; onClick: () => void } | undefined;

vi.mock('@flamingo-stack/openframe-frontend-core', async () => {
  const { useHandColumnBack } = await import('@flamingo-stack/openframe-frontend-core/components/navigation');
  return {
    ActionsMenuDropdown: () => null,
    Button: ({ children }: { children?: ReactNode }) => <button type="button">{children}</button>,
    NoData: () => null,
    // Hands its Back and title to the column's header, as the real one's `TitleBlock` does (the header is hidden in
    // fullscreen, and so is the title block).
    PageLayout: ({
      children,
      title,
      backButton,
      showHeader = true,
    }: {
      children?: ReactNode;
      title?: string;
      backButton?: Back;
      showHeader?: boolean;
    }) => (
      <div>
        {showHeader && <TitleBlockMock title={title} backButton={backButton} handBack={useHandColumnBack} />}
        {children}
      </div>
    ),
  };
});

function TitleBlockMock({
  title,
  backButton,
  handBack,
}: {
  title?: string;
  backButton: Back;
  handBack: (back: Back, page: { title?: string }) => boolean;
}) {
  handBack(backButton, { title });
  return <h1>{title}</h1>;
}

vi.mock('@flamingo-stack/openframe-frontend-core/chat-protocol', () => ({
  OPENFRAME_RECORD_KIND: { DEVICE: 'DEVICE' },
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components', () => ({ MediaSkeleton: { Icon: () => null } }));
vi.mock('@flamingo-stack/openframe-frontend-core/components/features', () => ({
  getDeviceName: (device?: { hostname?: string } | null) => device?.hostname ?? '',
  RemoteDesktopChatPanel: () => null,
  RemoteSessionViewers: () => null,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/ui', () => ({
  LIVE_PULSE_CLASS: '',
  LoadingWhen: ({ children }: { children?: ReactNode }) => <>{children}</>,
  useLoadingScope: () => false,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({
  useLocalStorage: <T,>(_key: string, initial: T) => [initial, () => {}],
  useMediaQuery: () => page.phone,
  useToast: () => ({ toast: () => {} }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => page.router,
  useSearchParams: () => new URLSearchParams('id=machine-1'),
}));

const DEVICE = {
  nickname: null,
  hostname: 'flamingo-mac',
  organization: 'Acme',
  toolConnections: [{ toolType: 'MESHCENTRAL', agentToolId: 'node//agent-1', status: 'CONNECTED' }],
};
vi.mock('@/app/(app)/devices/hooks/use-device-details', () => ({
  useDeviceDetails: () =>
    page.deviceLoading
      ? { deviceDetails: null, isLoading: true, error: null }
      : { deviceDetails: DEVICE, isLoading: false, error: null },
}));
vi.mock('@/app/(app)/devices/hooks/use-remote-access-approval-gate', () => ({
  useRemoteAccessApprovalGate: () => page.gate,
}));
vi.mock('@/app/(app)/devices/hooks/use-remote-access-approval', () => ({
  // Waiting for the end user: the gate draws its own page and sends nothing.
  useRemoteAccessApproval: () => ({
    state: 'awaiting',
    request: null,
    errorCode: null,
    error: null,
    requestAccess: () => {},
    cancel: () => {},
    reset: () => {},
  }),
}));
vi.mock('@/app/(app)/devices/hooks/use-busy-device-live-session', () => ({
  useBusyDeviceLiveSession: () => ({ looking: false }),
}));
vi.mock('@/app/(app)/devices/hooks/use-remote-session', () => ({
  useRemoteSession: () => ({ session: null, ended: null, endSession: () => {} }),
}));
vi.mock('@/app/(app)/devices/components/remote-access/remote-access-session-context', () => ({
  RemoteAccessSessionProvider: ({ children }: { children?: ReactNode }) => <>{children}</>,
  useRemoteAccessSession: () => ({
    requestId: null,
    session: null,
    ended: null,
    endSession: page.endSession,
    requestAgain: null,
  }),
}));
vi.mock('@/app/(app)/devices/components/remote-desktop/remote-desktop-device-info', () => ({
  RemoteDesktopDeviceInfo: () => null,
}));
vi.mock('@/app/(app)/devices/components/remote-sessions/recording-storage-banner', () => ({
  RecordingWarningAlert: () => null,
}));
vi.mock('@/app/(app)/devices/hooks/use-remote-control-viewers', () => ({ useRemoteControlViewers: () => [] }));
vi.mock('@/app/(app)/devices/hooks/use-remote-session-action-reporter', () => ({
  useRemoteSessionActionReporter: () => () => {},
}));
vi.mock('@/app/(app)/devices/hooks/use-remote-session-chat', () => ({
  useRemoteSessionChat: () => ({
    messages: [],
    isLoading: false,
    technician: null,
    sending: false,
    send: () => {},
    hasUnread: false,
    markRead: () => {},
  }),
  useRemoteSessionDialogId: () => null,
}));
vi.mock('@/app/(app)/mingo/context/use-track-open-view', () => ({ useTrackOpenView: () => {} }));
vi.mock('@/app/components/shared', () => ({ NO_ITEMS: [] }));
vi.mock('@/app/hooks/use-is-mobile-shell', () => ({ useIsMobileShell: () => false }));
vi.mock('@/app/hooks/use-safe-back', () => ({ useSafeBack: () => page.safeBack }));
vi.mock('@/lib/meshcentral/meshcentral-control', () => ({
  MeshControlClient: class {
    // The authcookie never comes: no tunnel is opened.
    getAuthCookies() {
      return new Promise(() => {});
    }
    close() {}
  },
}));
vi.mock('@/lib/meshcentral/meshcentral-desktop', () => ({
  MeshDesktop: class {
    onFirstFrame() {}
    onDisplayListChange() {}
    attach() {}
    detach() {}
    setViewOnly() {}
    setClipboardInterceptor() {}
  },
}));
vi.mock('@/lib/meshcentral/meshcentral-tunnel', () => ({ MeshTunnel: class {} }));
vi.mock('@/lib/meshcentral/remote-settings', () => ({ DEFAULT_SETTINGS: {}, RemoteDesktopSettings: class {} }));
vi.mock('./actions-menu-config', () => ({ createActionsMenuGroups: () => [] }));
vi.mock('./remote-settings-modal', () => ({ RemoteSettingsModal: () => null }));
vi.mock('./session-toolbar', () => ({ SessionToolbar: () => null }));
vi.mock('./shortcuts-settings-modal', () => ({ ShortcutsSettingsModal: () => null }));
vi.mock('./use-auto-hide-toolbar', () => ({
  REMOTE_TOOLBAR_AUTO_HIDE_STORAGE_KEY: 'remote-toolbar-auto-hide',
  useAutoHideToolbar: () => ({ visible: true, hold: false, onPointerMove: () => {}, onPointerLeave: () => {} }),
}));
vi.mock('./use-document-fullscreen', () => ({ leaveDocumentFullscreen: () => {}, useDocumentFullscreen: () => false }));

import RemoteDesktopPage from './page';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  page.gate = 'off';
  page.phone = false;
  page.deviceLoading = false;
  page.endSession.mockClear();
  page.safeBack.mockClear();
  for (const fn of Object.values(page.router)) fn.mockClear();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render() {
  act(() =>
    root.render(
      <InColumn>
        <RemoteDesktopPage />
      </InColumn>,
    ),
  );
}

const DEVICE_LEVEL = { label: 'flamingo-mac', href: routes.devices.details('machine-1') };

describe('RemoteDesktopPage header breadcrumbs (CU-17tkuw6dnq7)', () => {
  it('the session: the device above Remote Desktop', () => {
    render();
    expect(readCrumbs(container)).toEqual({ title: 'Remote Desktop', titleLoading: false, parents: [DEVICE_LEVEL] });
  });

  it('the session: the device is a bar while it is read', () => {
    page.deviceLoading = true;
    render();
    expect(readCrumbs(container)?.parents).toEqual([
      { label: '', href: routes.devices.details('machine-1'), loading: true },
    ]);
  });

  it('a crumb ends the session as Back does, and leaves the navigating to the crumb', () => {
    render();
    leaveByCrumb(container);
    expect(page.endSession).toHaveBeenCalledOnce();
    expect(page.safeBack).not.toHaveBeenCalled();
    expect(page.router.push).not.toHaveBeenCalled();
    expect(page.router.replace).not.toHaveBeenCalled();
  });

  it("the approval flow's own page: the same trail, and nothing to end on leaving", () => {
    page.gate = 'on';
    render();
    expect(readCrumbs(container)).toEqual({ title: 'Remote Desktop', titleLoading: false, parents: [DEVICE_LEVEL] });
    leaveByCrumb(container);
    expect(page.endSession).not.toHaveBeenCalled();
  });

  it("the phone's dead end: the same trail", () => {
    page.gate = 'on';
    page.phone = true;
    render();
    expect(readCrumbs(container)).toEqual({ title: 'Remote Desktop', titleLoading: false, parents: [DEVICE_LEVEL] });
  });
});

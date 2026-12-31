/**
 * The remote desktop's header breadcrumbs (CU-17tkuw6dnq7): Devices / <customer> / <device> / Remote Desktop over each
 * of its three pages (the session, the approval flow's own page, the phone's dead end), and a crumb that ends the session the way
 * Back does, without navigating itself. "Back to Device Details" lands on that page whatever is behind in history, and a
 * refused fullscreen says so in words (CU-17tkuw6e11n). In fullscreen a toolbar that never hides is a row above the
 * stream; only "Auto-hide toolbar" floats it over the remote screen (CU-17tkuw6ft8u).
 */

import type { PageBreadcrumbParent } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import type { ReactNode } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InColumn, leaveByCrumb, readCrumbs } from '@/app/components/shared/column-crumbs.fixtures';
import { historyOf, noHistory } from '@/lib/history-entries.fixtures';
import { routes } from '@/lib/routes';

const page = vi.hoisted(() => ({
  gate: 'off' as 'off' | 'on' | 'loading',
  approval: 'awaiting' as 'awaiting' | 'idle',
  subscriptionOpen: true,
  /** In a loading scope: not known yet whether this person may open the page (`RemoteToolsGate`). */
  waiting: false,
  requestAccess: vi.fn(),
  phone: false,
  deviceLoading: false,
  /** The device is out of a limited person's reach. */
  deviceMissing: false,
  fullscreen: false,
  autoHideToolbar: false,
  endSession: vi.fn(),
  toDevice: vi.fn(),
  leavePage: vi.fn(),
  toast: vi.fn(),
  ended: null as { endReason: string } | null,
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn() },
}));

vi.mock('@flamingo-stack/openframe-frontend-core', async () => {
  const { useHandPageTrail } = await import('@flamingo-stack/openframe-frontend-core/components/navigation');
  return {
    ActionsMenuDropdown: () => null,
    Button: ({
      children,
      onClick,
      'aria-label': ariaLabel,
    }: {
      children?: ReactNode;
      onClick?: () => void;
      'aria-label'?: string;
    }) => (
      <button type="button" aria-label={ariaLabel} onClick={onClick}>
        {children}
      </button>
    ),
    NoData: ({ title, button }: { title?: string; button?: ReactNode }) => (
      <div>
        <p>{title}</p>
        {button}
      </div>
    ),
    // Hands its title and levels to the column's header, as the real one's `TitleBlock` does (the header is hidden in
    // fullscreen, and so is the title block).
    PageLayout: ({
      children,
      title,
      breadcrumbs,
      showHeader = true,
    }: {
      children?: ReactNode;
      title?: string;
      breadcrumbs?: readonly PageBreadcrumbParent[];
      showHeader?: boolean;
    }) => (
      <div>
        {showHeader && <TitleBlockMock title={title} breadcrumbs={breadcrumbs} handTrail={useHandPageTrail} />}
        {children}
      </div>
    ),
  };
});

function TitleBlockMock({
  title,
  breadcrumbs,
  handTrail,
}: {
  title?: string;
  breadcrumbs?: readonly PageBreadcrumbParent[];
  handTrail: (levels: readonly PageBreadcrumbParent[] | undefined, page: { title?: string }) => boolean;
}) {
  handTrail(breadcrumbs, { title });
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
  useLoadingScope: () => page.waiting,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({
  useLocalStorage: <T,>(key: string, initial: T) => [
    key === 'remote-toolbar-auto-hide' ? page.autoHideToolbar : initial,
    () => {},
  ],
  useMediaQuery: () => page.phone,
  useToast: () => ({ toast: page.toast }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => page.router,
  useSearchParams: () => new URLSearchParams('id=machine-1'),
}));

const DEVICE = {
  nickname: null,
  hostname: 'flamingo-mac',
  organizationId: 'org-1',
  organization: 'Acme',
  toolConnections: [{ toolType: 'MESHCENTRAL', agentToolId: 'node//agent-1', status: 'CONNECTED' }],
};
// The page of a device out of a limited person's reach (RBAC customer scope): its own parts are not under test here.
vi.mock('@/app/(app)/devices/components/device-missing-page', () => ({
  DeviceMissingPage: ({ title }: { title: string }) => <p>{`${title}: device not found`}</p>,
}));
vi.mock('@/app/(app)/devices/hooks/use-device-details', () => ({
  useDeviceDetails: () =>
    page.deviceLoading
      ? { deviceDetails: null, isLoading: true, error: null }
      : page.deviceMissing
        ? { deviceDetails: null, isLoading: false, error: 'Access denied', missing: true }
        : { deviceDetails: DEVICE, isLoading: false, error: null },
}));
vi.mock('@/app/(app)/devices/hooks/use-remote-access-approval-gate', () => ({
  useRemoteAccessApprovalGate: () => page.gate,
}));
vi.mock('@/app/(app)/devices/hooks/use-remote-access-approval', () => ({
  // Waiting for the end user: the gate draws its own page and sends nothing. Idle: nothing was asked yet.
  useRemoteAccessApproval: () => ({
    state: page.approval,
    request: null,
    errorCode: null,
    error: null,
    requestAccess: page.requestAccess,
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
    ended: page.ended,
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
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({
  useSubscriptionOpen: () => page.subscriptionOpen,
}));
vi.mock('@/app/(app)/mingo/context/use-track-open-view', () => ({ useTrackOpenView: () => {} }));
vi.mock('@/app/components/shared', () => ({ NO_ITEMS: [] }));
vi.mock('@/app/hooks/use-is-mobile-shell', () => ({ useIsMobileShell: () => false }));
vi.mock('@flamingo-stack/openframe-frontend-core/components/navigation', async importOriginal => ({
  ...(await importOriginal<object>()),
  leavePage: page.leavePage,
  useLeavePage: () => page.toDevice,
}));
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
vi.mock('./session-toolbar', () => ({
  SessionToolbar: ({ placement = 'overlay' }: { placement?: string }) => <div data-session-toolbar={placement} />,
}));
vi.mock('./shortcuts-settings-modal', () => ({ ShortcutsSettingsModal: () => null }));
vi.mock('./use-auto-hide-toolbar', () => ({
  REMOTE_TOOLBAR_AUTO_HIDE_STORAGE_KEY: 'remote-toolbar-auto-hide',
  useAutoHideToolbar: () => ({ visible: true, hold: false, onPointerMove: () => {}, onPointerLeave: () => {} }),
}));
vi.mock('./use-document-fullscreen', () => ({
  leaveDocumentFullscreen: () => {},
  useDocumentFullscreen: () => page.fullscreen,
}));

import RemoteDesktopPage from './page';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  page.gate = 'off';
  page.approval = 'awaiting';
  page.subscriptionOpen = true;
  page.waiting = false;
  page.requestAccess.mockClear();
  page.phone = false;
  page.deviceLoading = false;
  page.deviceMissing = false;
  page.fullscreen = false;
  page.autoHideToolbar = false;
  page.ended = null;
  page.endSession.mockClear();
  page.toDevice.mockClear();
  page.leavePage.mockClear();
  page.toast.mockClear();
  for (const fn of Object.values(page.router)) fn.mockClear();
  historyOf(
    '/customers/details/?id=org-1',
    '/devices/details/?id=machine-1',
    routes.devices.remoteDesktop('machine-1'),
  );
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  noHistory();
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

const LEVELS = [
  { label: 'Acme', href: routes.customers.details('org-1') },
  { label: 'flamingo-mac', href: routes.devices.details('machine-1') },
];

it("a device out of a limited person's reach is not there, and nothing connects to it (CU-17tkuw6b742)", () => {
  page.deviceMissing = true;
  render();
  expect(container.textContent).toBe('Remote Desktop: device not found');
});

describe('RemoteDesktopPage header breadcrumbs (CU-17tkuw6dnq7)', () => {
  it('the session: the customer and the device above Remote Desktop', () => {
    render();
    expect(readCrumbs(container)).toEqual({ title: 'Remote Desktop', titleLoading: false, parents: LEVELS });
  });

  it('the session: the customer and the device are bars while the device is read', () => {
    page.deviceLoading = true;
    render();
    expect(readCrumbs(container)?.parents).toEqual([
      { label: '', href: routes.customers.list(), loading: true },
      { label: '', href: routes.devices.details('machine-1'), loading: true },
    ]);
  });

  it.each([
    ['the session', 'off' as const, false],
    ["the approval flow's own page", 'on' as const, false],
    ["the phone's dead end", 'on' as const, true],
  ])('%s: the device alone when it was opened from the Devices list (CU-17tkuw6gty9)', (_name, gate, phone) => {
    historyOf('/devices/', '/devices/details/?id=machine-1', routes.devices.remoteDesktop('machine-1'));
    page.gate = gate;
    page.phone = phone;
    render();
    expect(readCrumbs(container)?.parents).toEqual(LEVELS.slice(1));
  });

  it('a crumb ends the session as Back does, and leaves the navigating to the crumb', () => {
    render();
    leaveByCrumb(container);
    expect(page.endSession).toHaveBeenCalledOnce();
    expect(page.toDevice).not.toHaveBeenCalled();
    expect(page.router.push).not.toHaveBeenCalled();
    expect(page.router.replace).not.toHaveBeenCalled();
  });

  it("the approval flow's own page: the same trail, and nothing to end on leaving", () => {
    page.gate = 'on';
    render();
    expect(readCrumbs(container)).toEqual({ title: 'Remote Desktop', titleLoading: false, parents: LEVELS });
    leaveByCrumb(container);
    expect(page.endSession).not.toHaveBeenCalled();
  });

  it("the phone's dead end: the same trail", () => {
    page.gate = 'on';
    page.phone = true;
    render();
    expect(readCrumbs(container)).toEqual({ title: 'Remote Desktop', titleLoading: false, parents: LEVELS });
  });
});

describe('RemoteDesktopPage access request', () => {
  it('asks for access only once the subscription answered open: a locked workspace never prompts the end user', () => {
    page.gate = 'on';
    page.approval = 'idle';
    page.subscriptionOpen = false;
    render();
    expect(page.requestAccess).not.toHaveBeenCalled();

    page.subscriptionOpen = true;
    render();
    expect(page.requestAccess).toHaveBeenCalledTimes(1);
  });

  it('asks nobody in a loading scope (RBAC): a role that may not connect never prompts the end user', () => {
    page.gate = 'on';
    page.approval = 'idle';
    page.waiting = true;
    render();
    expect(page.requestAccess).not.toHaveBeenCalled();

    page.waiting = false;
    render();
    expect(page.requestAccess).toHaveBeenCalledTimes(1);
  });

  it('mounts no session in a loading scope, the approval flow off too', () => {
    page.waiting = true;
    render();
    leaveByCrumb(container);
    expect(page.endSession).not.toHaveBeenCalled();

    page.waiting = false;
    render();
    leaveByCrumb(container);
    expect(page.endSession).toHaveBeenCalledOnce();
  });
});

describe('RemoteDesktopPage leaving and fullscreen (CU-17tkuw6e11n)', () => {
  function button(name: string): HTMLButtonElement {
    const found = [...container.querySelectorAll('button')].find(
      b => b.textContent === name || b.getAttribute('aria-label') === name,
    );
    if (!found) throw new Error(`no button "${name}"`);
    return found;
  }

  it('"Back to Device Details" on an ended session ends it and lands on the device, not on the page behind', () => {
    page.ended = { endReason: 'client' };
    render();
    expect(container.textContent).toContain('Session ended');
    act(() => button('Back to Device Details').click());
    expect(page.endSession).toHaveBeenCalledOnce();
    expect(page.leavePage).toHaveBeenCalledWith(page.router, routes.devices.details('machine-1'), { exactly: true });
    expect(page.toDevice).not.toHaveBeenCalled();
  });

  it("a refused fullscreen says the browser blocked it, not the browser's own error text", async () => {
    const requestFullscreen = vi.fn().mockRejectedValue(new TypeError('Permissions check failed'));
    const original = document.documentElement.requestFullscreen;
    document.documentElement.requestFullscreen = requestFullscreen;
    render();
    await act(async () => button('Enter fullscreen').click());
    document.documentElement.requestFullscreen = original;
    expect(requestFullscreen).toHaveBeenCalledOnce();
    expect(page.toast).toHaveBeenCalledWith({
      title: 'Fullscreen failed',
      description: 'Your browser blocked fullscreen.',
      variant: 'destructive',
    });
  });
});

describe('RemoteDesktopPage session toolbar placement (CU-17tkuw6ft8u)', () => {
  function toolbars(): HTMLElement[] {
    return [...container.querySelectorAll<HTMLElement>('[data-session-toolbar]')];
  }

  function stream(): HTMLElement {
    const canvas = container.querySelector('canvas');
    if (!canvas?.parentElement) throw new Error('no stream');
    return canvas.parentElement;
  }

  it('fullscreen, auto-hide off: one bar pinned above the stream, none over it', () => {
    page.fullscreen = true;
    render();
    const [bar, ...rest] = toolbars();
    expect(rest).toEqual([]);
    expect(bar?.dataset.sessionToolbar).toBe('pinned');
    expect(stream().contains(bar ?? null)).toBe(false);
    expect(bar?.compareDocumentPosition(stream())).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('fullscreen, auto-hide on: one bar floating over the stream', () => {
    page.fullscreen = true;
    page.autoHideToolbar = true;
    render();
    const [bar, ...rest] = toolbars();
    expect(rest).toEqual([]);
    expect(bar?.dataset.sessionToolbar).toBe('overlay');
    expect(stream().contains(bar ?? null)).toBe(true);
  });

  it('windowed, auto-hide off: the header card, no session toolbar', () => {
    render();
    expect(toolbars()).toEqual([]);
    expect(container.querySelector('[aria-label="Enter fullscreen"]')).not.toBeNull();
  });

  it('windowed, auto-hide on: one bar floating over the stream in place of the header card', () => {
    page.autoHideToolbar = true;
    render();
    const [bar, ...rest] = toolbars();
    expect(rest).toEqual([]);
    expect(bar?.dataset.sessionToolbar).toBe('overlay');
    expect(stream().contains(bar ?? null)).toBe(true);
    expect(container.querySelector('[aria-label="Enter fullscreen"]')).toBeNull();
  });
});

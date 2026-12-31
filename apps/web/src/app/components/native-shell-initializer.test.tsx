/**
 * The desktop shell's two page-startup seams. The links that open the app: the initializer takes in
 * what the shell hands over, then offers the one-time download hand-off. An OS notification click: the initializer
 * follows the payload the shell forwards, the click that started the app included. What the shell
 * holds, whether the hand-off opens and how the signup sends the id are tested on their own sides;
 * verified here is the seam.
 *
 * And the mobile shell's one: the report that this bundle booted, which its over-the-air updater
 * waits for, goes out after the synchronous shell setup and before the tokens are hydrated.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const shell = vi.hoisted(() => ({
  desktop: true,
  mobile: false,
  boot: [] as string[],
  backFails: false,
  pending: [] as (string | null)[],
  heldTake: null as Promise<string | null> | null,
  receive: vi.fn<(address: string) => void>(),
  handoff: vi.fn<() => boolean>(),
  hydration: Promise.resolve(),
  clickTransport: false,
  click: null as ((payload: unknown) => void) | null,
  startupClick: null as unknown,
  push: vi.fn<(route: string) => void>(),
  markRead: vi.fn<(id: string) => void>(),
  tenantHost: '',
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: shell.push }) }));
vi.mock('@/graphql/notifications/mark-notification-read-mutation', () => ({
  markNotificationReadById: shell.markRead,
}));
vi.mock('@/lib/client-identity', () => ({ primeShellVersion: vi.fn() }));
vi.mock('@/lib/keyboard-inset', () => ({ initKeyboardInset: vi.fn() }));
vi.mock('@/lib/native-back', () => ({
  initNativeBack: () => {
    if (shell.backFails) throw new Error('no back bridge');
    shell.boot.push('hardware back');
  },
}));
vi.mock('@/lib/token-store', () => ({
  initTokenStore: () => {
    shell.boot.push('hydrate tokens');
    return shell.hydration;
  },
}));
vi.mock('@/lib/native-update', () => ({
  confirmBundleBooted: () => {
    shell.boot.push('confirm bundle');
    return Promise.resolve();
  },
}));
vi.mock('@/lib/desktop-download-handoff', () => ({ startDownloadHandoff: shell.handoff }));
// The tenant host decides whether an announcement's link is a page of the app.
vi.mock('@/lib/runtime-config', () => ({
  runtimeEnv: { tenantHostUrl: () => shell.tenantHost, sharedHostUrl: () => 'https://openframe.ai' },
}));
vi.mock('@/lib/platform', () => ({
  isAppShell: () => shell.desktop || shell.mobile,
  isDesktopShell: () => shell.desktop,
  isMobileShell: () => shell.mobile,
  shellKind: () => (shell.desktop ? 'desktop' : shell.mobile ? 'mobile' : 'web'),
}));
vi.mock('@/lib/app-links/waiting-app-link', () => ({ receiveAppLink: shell.receive }));
vi.mock('@/lib/native-shell', () => ({
  hideSplashScreen: () => Promise.resolve(),
  initNativeChrome: () => {
    shell.boot.push('native chrome');
    return Promise.resolve();
  },
  // Without a transport the notification half stops before it takes anything.
  onNativeNotificationClick: (callback: (payload: unknown) => void) => {
    if (!shell.clickTransport) return Promise.resolve(false);
    shell.click = callback;
    return Promise.resolve(true);
  },
  takeNativeStartupNotificationClick: () => Promise.resolve(shell.startupClick),
  receiveShellAppLinks: async (receive: (address: string) => void) => {
    const address = await (shell.heldTake ?? Promise.resolve(shell.pending.shift() ?? null));
    if (address) receive(address);
  },
}));

let container: HTMLDivElement;
let root: Root;

/** A fresh module per test: the initializer runs its shell setup once per page, held at module scope. */
async function mount() {
  const { NativeShellInitializer } = await import('./native-shell-initializer');
  await act(async () => root.render(<NativeShellInitializer />));
}

// The first import transforms the module graph, the core library's barrel included: seconds
// on a loaded machine, against a 5 s test timeout. Paid once here, so each test's fresh
// import below only evaluates it again.
beforeAll(async () => {
  await import('./native-shell-initializer');
}, 60_000);

beforeEach(() => {
  vi.resetModules();
  shell.desktop = true;
  shell.mobile = false;
  shell.boot = [];
  shell.backFails = false;
  shell.pending = [];
  shell.heldTake = null;
  shell.receive.mockReset();
  shell.handoff.mockReset();
  shell.hydration = Promise.resolve();
  shell.clickTransport = false;
  shell.click = null;
  shell.startupClick = null;
  shell.push.mockReset();
  shell.markRead.mockReset();
  shell.tenantHost = '';
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

describe('the links that open the app', () => {
  it('are taken in as the shell hands them over', async () => {
    shell.pending = ['openframe-console://download?id=0f8fad5b-d9cb-469f-a165-70867728950e'];
    await mount();
    await vi.waitFor(() => expect(shell.receive).toHaveBeenCalledWith(expect.stringContaining('//download?id=')));
  });

  it('reach the phone app too, with no download hand-off', async () => {
    shell.desktop = false;
    shell.mobile = true;
    shell.pending = ['https://hub.openframe.ai/open/ai/playbook?name=%2Fa'];
    await mount();
    await vi.waitFor(() => expect(shell.receive).toHaveBeenCalledTimes(1));
    expect(shell.handoff).not.toHaveBeenCalled();
  });
});

describe('the download hand-off', () => {
  it('is offered after the link that started the app is in', async () => {
    shell.pending = ['0f8fad5b-d9cb-469f-a165-70867728950e'];
    await mount();
    await vi.waitFor(() => expect(shell.handoff).toHaveBeenCalledTimes(1));
    expect(shell.receive.mock.invocationCallOrder[0]).toBeLessThan(shell.handoff.mock.invocationCallOrder[0]);
  });

  it('waits for the take even when the token store hydrated first', async () => {
    let release = (_id: string | null) => {};
    shell.heldTake = new Promise(resolve => {
      release = resolve;
    });
    await mount();
    await act(async () => {});
    expect(shell.handoff).not.toHaveBeenCalled();

    await act(async () => release('0f8fad5b-d9cb-469f-a165-70867728950e'));
    await vi.waitFor(() => expect(shell.handoff).toHaveBeenCalledTimes(1));
    expect(shell.receive.mock.invocationCallOrder[0]).toBeLessThan(shell.handoff.mock.invocationCallOrder[0]);
  });

  it('waits for the token store to hydrate', async () => {
    let hydrated = () => {};
    shell.hydration = new Promise<void>(resolve => {
      hydrated = resolve;
    });
    await mount();
    await act(async () => {});
    expect(shell.handoff).not.toHaveBeenCalled();

    await act(async () => hydrated());
    await vi.waitFor(() => expect(shell.handoff).toHaveBeenCalledTimes(1));
  });

  it('is offered once per page, however many times the initializer mounts', async () => {
    await mount();
    await vi.waitFor(() => expect(shell.handoff).toHaveBeenCalledTimes(1));
    act(() => root.unmount());
    root = createRoot(container);
    const { NativeShellInitializer } = await import('./native-shell-initializer');
    await act(async () => root.render(<NativeShellInitializer />));
    expect(shell.handoff).toHaveBeenCalledTimes(1);
  });
});

describe('a desktop notification click', () => {
  const LINK = 'https://www.flamingo.run/releases/v1-5-81';
  const announcement = {
    type: 'ANNOUNCEMENT',
    category: 'GENERIC',
    notificationId: 'n-1',
    attributes: { link: LINK },
  };

  it("opens an announcement's link in the system browser, leaves the app where it is, and reads it", async () => {
    shell.clickTransport = true;
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    await mount();
    await vi.waitFor(() => expect(shell.click).not.toBeNull());

    act(() => shell.click?.(announcement));

    expect(open).toHaveBeenCalledWith(LINK, '_blank', 'noopener,noreferrer');
    expect(shell.push).not.toHaveBeenCalled();
    expect(shell.markRead.mock.calls).toEqual([['n-1']]);
  });

  it('routes any other click inside the app, and one it cannot place to the notifications page', async () => {
    shell.clickTransport = true;
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    await mount();
    await vi.waitFor(() => expect(shell.click).not.toBeNull());

    act(() => shell.click?.({ type: 'TICKET_ASSIGNED', notificationId: 'n-3', attributes: { ticketId: 't-1' } }));
    act(() => shell.click?.({ type: 'ANNOUNCEMENT', category: 'GENERIC', notificationId: 'n-4' }));

    expect(shell.push.mock.calls).toEqual([['/tickets/dialog?id=t-1'], ['/notifications']]);
    expect(open).not.toHaveBeenCalled();
    // The ticket is read where it lands; an announcement without a link opens nothing to read.
    expect(shell.markRead).not.toHaveBeenCalled();
  });

  it("navigates inside the app for a link on the tenant's origin, and reads it", async () => {
    shell.tenantHost = 'https://acme.openframe.ai';
    shell.clickTransport = true;
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    await mount();
    await vi.waitFor(() => expect(shell.click).not.toBeNull());

    act(() =>
      shell.click?.({
        type: 'ANNOUNCEMENT',
        category: 'GENERIC',
        notificationId: 'n-5',
        attributes: { link: 'https://acme.openframe.ai/devices' },
      }),
    );

    expect(shell.push.mock.calls).toEqual([['/devices']]);
    expect(open).not.toHaveBeenCalled();
    expect(shell.markRead.mock.calls).toEqual([['n-5']]);
  });

  it('follows the click that started the app', async () => {
    shell.clickTransport = true;
    shell.startupClick = announcement;
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    await mount();

    await vi.waitFor(() => expect(open).toHaveBeenCalledWith(LINK, '_blank', 'noopener,noreferrer'));
  });
});

describe('the report that this bundle booted', () => {
  // A release whose back setup throws stops there, unconfirmed, and the shell reverts it.
  // Hydration can wait on a biometric prompt, so the report cannot come after it.
  it('goes out on the mobile shell after the chrome and back setup, and before the tokens are hydrated', async () => {
    shell.desktop = false;
    shell.mobile = true;
    await mount();
    expect(shell.boot).toEqual(['native chrome', 'hardware back', 'confirm bundle', 'hydrate tokens']);
  });

  it('is withheld from a bundle whose back setup throws', async () => {
    shell.desktop = false;
    shell.mobile = true;
    shell.backFails = true;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(mount()).rejects.toThrow('no back bridge');
    expect(shell.boot).toEqual(['native chrome']);
  });

  it('goes out once per document, however often the initializer mounts', async () => {
    shell.desktop = false;
    shell.mobile = true;
    await mount();
    act(() => root.unmount());
    root = createRoot(container);
    await mount();
    expect(shell.boot.filter(step => step === 'confirm bundle')).toHaveLength(1);
    expect(shell.boot.filter(step => step === 'hydrate tokens')).toHaveLength(2);
  });

  it('is not made on the desktop shell or in the browser', async () => {
    await mount();
    // The desktop's download hand-off awaits the same (memoized) hydration a second time.
    expect(shell.boot.filter(step => step !== 'hydrate tokens')).toEqual([]);
    expect(shell.boot).toContain('hydrate tokens');

    act(() => root.unmount());
    root = createRoot(container);
    shell.desktop = false;
    shell.boot = [];
    await mount();
    expect(shell.boot).toEqual([]);
  });
});

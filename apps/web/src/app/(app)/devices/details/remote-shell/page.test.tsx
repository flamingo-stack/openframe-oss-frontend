import type { ComponentType, ReactNode } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { historyOf, noHistory } from '@/lib/history-entries.fixtures';
import { routes } from '@/lib/routes';
// Loaded once while the file is collected, where no test timeout runs: `renderPage` imports both again after a
// module reset, and their first load (the page's graph and the lib transformed cold) took 15 s on a loaded machine.
// Inside a test that timed out at 5 s and mounted a page no test unmounted, which failed the tests after it.
import './page';
import '@/app/components/shared/column-crumbs.fixtures';

const shell = vi.hoisted(() => {
  function gate<T>() {
    let resolve!: (value: T) => void;
    let reject!: (error: Error) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  }
  return {
    gate,
    /** Holds back the `@xterm/xterm` chunk, as a cold cache does. */
    xterm: gate<void>(),
    authCookie: gate<{ authCookie: string }>(),
    openSession: gate<void>(),
    toasts: [] as Array<{ title?: string; description?: string; variant?: string }>,
    tunnels: [] as Array<{
      params: {
        authCookie: string;
        options?: unknown;
        onStateChange: (state: number, tunnelKey: string) => void;
        onData: (data: string) => void;
        onFailed: () => void;
      };
      started: boolean;
      stopped: boolean;
      state: number;
      sent: string[];
      /** The relay's state as the real tunnel reports it, through `onStateChange`. */
      move: (state: number) => void;
    }>,
    deviceLoading: false,
    /** The device is out of a limited person's reach. */
    deviceMissing: false,
    /** In a loading scope: not known yet whether this person may open the page (`RemoteToolsGate`). */
    waiting: false,
    controls: 0,
    /** Terminals built, and whether the next one fails to. */
    terminals: 0,
    terminalFails: false,
    /** The page's query string: `shellType=powershell` opens the PowerShell mode. */
    search: 'id=machine-1',
    /**
     * The lib's column-slot hook the `PageLayout` mock calls, from the module registry of the page's render: a mock
     * factory runs once, and `renderPage` resets the registry, so a copy taken there would be another slot's.
     */
    useHandColumnBack: null as null | ((back: unknown, page: { title?: string }) => boolean),
  };
});

vi.mock('@xterm/xterm', async () => {
  await shell.xterm.promise;
  return {
    Terminal: class {
      cols = 120;
      rows = 30;
      loadAddon() {}
      open() {
        if (shell.terminalFails) throw new Error('Failed to load the terminal');
        shell.terminals += 1;
      }
      focus() {}
      write() {}
      onData() {
        return { dispose() {} };
      }
      dispose() {}
    },
  };
});

vi.mock('@xterm/addon-fit', () => ({
  FitAddon: class {
    fit() {}
  },
}));

vi.mock('@/lib/meshcentral/meshcentral-control', () => ({
  MeshControlClient: class {
    constructor() {
      shell.controls += 1;
    }
    getAuthCookies() {
      return shell.authCookie.promise;
    }
    openSession() {
      return shell.openSession.promise;
    }
    getCachedAuthCookie() {
      return null;
    }
    forgetTunnel() {}
    close() {
      shell.authCookie.reject(new Error('Client closing'));
      shell.openSession.reject(new Error('Failed to establish control connection'));
    }
  },
}));

vi.mock('@/lib/meshcentral/meshcentral-tunnel', () => ({
  MeshTunnel: class {
    started = false;
    stopped = false;
    state = 0;
    /** What the page typed into the shell, decoded. */
    sent: string[] = [];
    constructor(readonly params: (typeof shell.tunnels)[number]['params']) {
      shell.tunnels.push(this);
    }
    start() {
      this.started = true;
    }
    stop() {
      this.stopped = true;
    }
    sendBinary(data: Uint8Array) {
      this.sent.push(new TextDecoder().decode(data));
    }
    sendCtrl() {}
    isConnected() {
      return this.state === 3;
    }
    move(state: number) {
      this.state = state;
      this.params.onStateChange(state, 'key-1');
    }
  },
}));

vi.mock('@flamingo-stack/openframe-frontend-core', () => ({
  Button: ({ children }: { children?: ReactNode }) => <button>{children}</button>,
  // Hands its Back and title to the column's header, as the real one's `TitleBlock` does.
  PageLayout: ({ children, title, backButton }: { children?: ReactNode; title?: string; backButton?: unknown }) => {
    shell.useHandColumnBack?.(backButton, { title });
    return <div>{children}</div>;
  },
}));
vi.mock('@flamingo-stack/openframe-frontend-core/chat-protocol', () => ({
  OPENFRAME_RECORD_KIND: { DEVICE: 'DEVICE' },
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/features', () => ({
  getDeviceName: () => 'FlamingoMacBook.local',
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/ui', () => ({
  LoadingWhen: ({ children }: { children?: ReactNode }) => <>{children}</>,
  useLoadingScope: () => shell.waiting,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({
  useToast: () => ({ toast: (t: (typeof shell.toasts)[number]) => shell.toasts.push(t) }),
}));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(shell.search),
}));

const DEVICE = {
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
    shell.deviceLoading
      ? { deviceDetails: null, isLoading: true, error: null }
      : shell.deviceMissing
        ? { deviceDetails: null, isLoading: false, error: 'Access denied', missing: true }
        : { deviceDetails: DEVICE, isLoading: false, error: null },
}));
vi.mock('@/app/(app)/devices/components/remote-shell/remote-shell-device-bar', () => ({
  RemoteShellDeviceBar: ({ status, onRetry }: { status: ReactNode; onRetry?: () => void }) => (
    <div>
      <p data-testid="status">{status}</p>
      {onRetry && (
        <button data-testid="retry" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  ),
}));
vi.mock('@/app/(app)/mingo/context/use-track-open-view', () => ({ useTrackOpenView: () => {} }));
vi.mock('@/app/hooks/use-safe-back', () => ({ useSafeBack: () => () => {} }));

let root: Root;
let mounted = false;

async function settle() {
  for (let i = 0; i < 5; i++) {
    await act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));
  }
}

async function renderPage({ inColumn = false }: { inColumn?: boolean } = {}) {
  vi.resetModules();
  const { default: RemoteShellPage } = (await import('./page')) as { default: ComponentType };
  // After the reset, like the page: one copy of the lib's column slot for all three.
  const { InColumn } = await import('@/app/components/shared/column-crumbs.fixtures');
  shell.useHandColumnBack = (await import('@flamingo-stack/openframe-frontend-core/components/navigation'))
    .useHandColumnBack as typeof shell.useHandColumnBack;
  const container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  mounted = true;
  act(() =>
    root.render(
      inColumn ? (
        <InColumn>
          <RemoteShellPage />
        </InColumn>
      ) : (
        <RemoteShellPage />
      ),
    ),
  );
  await settle();
  return container;
}

beforeEach(() => {
  shell.xterm = shell.gate<void>();
  shell.authCookie = shell.gate<{ authCookie: string }>();
  shell.openSession = shell.gate<void>();
  shell.openSession.resolve();
  shell.toasts.length = 0;
  shell.tunnels.length = 0;
  shell.deviceLoading = false;
  shell.deviceMissing = false;
  shell.waiting = false;
  shell.controls = 0;
  shell.terminals = 0;
  shell.terminalFails = false;
  shell.search = 'id=machine-1';
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  if (mounted) act(() => root.unmount());
  mounted = false;
  noHistory();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('RemoteShellPage', () => {
  it('connects when the authcookie arrives before the terminal is created', async () => {
    await renderPage();

    shell.authCookie.resolve({ authCookie: 'cookie-1' });
    await settle();
    expect(shell.toasts).toEqual([]);
    expect(shell.tunnels).toEqual([]);

    shell.xterm.resolve();
    await settle();

    expect(shell.toasts).toEqual([]);
    expect(shell.tunnels).toHaveLength(1);
    expect(shell.tunnels[0].started).toBe(true);
    expect(shell.tunnels[0].params).toMatchObject({ authCookie: 'cookie-1', options: { cols: 120, rows: 30 } });
  });

  it("a device out of a limited person's reach is not there, and nothing connects to it (CU-17tkuw6b742)", async () => {
    shell.deviceMissing = true;
    const container = await renderPage();
    expect(container.textContent).toBe('Remote Shell: device not found');
    expect(shell.controls).toBe(0);
  });

  it('connects to nothing in a loading scope, the device already read (RBAC): the role is not known yet', async () => {
    shell.waiting = true;
    const container = await renderPage();
    shell.xterm.resolve();
    shell.authCookie.resolve({ authCookie: 'cookie-1' });
    await settle();

    expect(shell.controls).toBe(0);
    expect(shell.tunnels).toEqual([]);
    // The page's own loading form, not "not available" for a device that is connected.
    expect(container.querySelector('button')).toBeNull();
  });

  it('reports nothing and starts no tunnel when the page closes while connecting', async () => {
    await renderPage();

    act(() => root.unmount());
    mounted = false;
    shell.xterm.resolve();
    await settle();

    expect(shell.toasts).toEqual([]);
    expect(shell.tunnels).toEqual([]);
  });

  it('starts no tunnel when the page closes while the control session opens', async () => {
    shell.openSession = shell.gate<void>();
    await renderPage();

    shell.authCookie.resolve({ authCookie: 'cookie-1' });
    shell.xterm.resolve();
    await settle();
    expect(shell.tunnels).toHaveLength(1);
    expect(shell.tunnels[0].started).toBe(false);

    act(() => root.unmount());
    mounted = false;
    await settle();

    expect(shell.tunnels[0].started).toBe(false);
    expect(shell.toasts).toEqual([]);
  });

  it('reports why the connection failed', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    await renderPage();

    shell.authCookie.reject(new Error('Timed out waiting for authcookie'));
    await settle();

    expect(shell.toasts).toEqual([
      { title: 'Remote Shell failed', description: 'Timed out waiting for authcookie', variant: 'destructive' },
    ]);
    expect(logged).toHaveBeenCalledWith('[RemoteShell] connection failed:', expect.any(Error));
  });
});

describe('RemoteShellPage when the connection fails (CU-17tkuw6jbb6)', () => {
  const statusOf = (page: HTMLElement) => page.querySelector('[data-testid="status"]')?.textContent;
  const retryOf = (page: HTMLElement) => page.querySelector<HTMLButtonElement>('[data-testid="retry"]');

  async function openShell() {
    const page = await renderPage();
    shell.authCookie.resolve({ authCookie: 'cookie-1' });
    shell.xterm.resolve();
    await settle();
    return page;
  }

  it('offers Retry once the tunnel gives up, and Retry connects with a new session and tunnel', async () => {
    const page = await openShell();
    const [first] = shell.tunnels;
    act(() => first.move(1));
    act(() => first.move(0));
    expect(retryOf(page)).toBeNull();

    act(() => first.params.onFailed());
    expect(statusOf(page)).toBe('Connection failed');
    expect(shell.toasts).toEqual([expect.objectContaining({ title: 'Remote Shell failed', variant: 'destructive' })]);

    // Closing the first session rejects the gates it waited on: the second gets its own.
    const { authCookie, openSession } = shell;
    shell.authCookie = shell.gate<{ authCookie: string }>();
    shell.authCookie.resolve({ authCookie: 'cookie-2' });
    shell.openSession = shell.gate<void>();
    shell.openSession.resolve();
    authCookie.promise.catch(() => {});
    openSession.promise.catch(() => {});
    act(() => retryOf(page)?.click());
    await settle();

    expect(first.stopped).toBe(true);
    expect(shell.controls).toBe(2);
    // The terminal stays, with its output.
    expect(shell.terminals).toBe(1);
    expect(shell.tunnels).toHaveLength(2);
    expect(shell.tunnels[1].started).toBe(true);
    expect(shell.tunnels[1].params.authCookie).toBe('cookie-2');
    expect(retryOf(page)).toBeNull();
  });

  it('takes Retry back when the tunnel dials again by itself', async () => {
    const page = await openShell();
    act(() => shell.tunnels[0].params.onFailed());
    expect(retryOf(page)).not.toBeNull();

    act(() => shell.tunnels[0].move(1));
    expect(retryOf(page)).toBeNull();
    expect(statusOf(page)).toBe('Connecting');
  });

  it('builds the terminal again on Retry when it could not load', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    shell.terminalFails = true;
    const page = await openShell();
    expect(shell.tunnels).toEqual([]);
    expect(statusOf(page)).toBe('Connection failed');

    shell.terminalFails = false;
    shell.authCookie = shell.gate<{ authCookie: string }>();
    shell.authCookie.resolve({ authCookie: 'cookie-2' });
    act(() => retryOf(page)?.click());
    await settle();

    expect(shell.terminals).toBe(1);
    expect(shell.tunnels).toHaveLength(1);
    expect(shell.tunnels[0].started).toBe(true);
    expect(retryOf(page)).toBeNull();
  });

  it('offers Retry when the session never opened', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const page = await renderPage();
    shell.authCookie.reject(new Error('Timed out waiting for authcookie'));
    await settle();

    expect(retryOf(page)).not.toBeNull();
  });
});

describe('RemoteShellPage PowerShell mode after a reconnect (CU-17tkuw6f5up)', () => {
  /** The tunnel through its own callbacks: a relay that connects (or reconnects) and the new shell's banner. */
  async function connect(tunnel: (typeof shell.tunnels)[number]) {
    act(() => tunnel.move(1));
    act(() => tunnel.move(3));
    await settle();
    act(() => tunnel.params.onData('Microsoft Windows [Version 10.0.19045]\r\nC:\\Windows\\system32>'));
    // The page types the start command 100 ms after the shell's first output.
    await act(() => new Promise<void>(resolve => setTimeout(resolve, 150)));
  }

  async function openShell(search: string) {
    shell.search = search;
    await renderPage();
    shell.authCookie.resolve({ authCookie: 'cookie-1' });
    shell.xterm.resolve();
    await settle();
    expect(shell.tunnels).toHaveLength(1);
    return shell.tunnels[0];
  }

  const powershellStarts = (tunnel: (typeof shell.tunnels)[number]) =>
    tunnel.sent.filter(text => text.startsWith('powershell -NoLogo')).length;

  it('starts PowerShell again on every new connection, after the new shell answers', async () => {
    const tunnel = await openShell('id=machine-1&shellType=powershell');

    await connect(tunnel);
    expect(powershellStarts(tunnel)).toBe(1);

    // The agent restarts (a client reinstall stops it): the relay reconnects into a new CMD.
    act(() => tunnel.move(1));
    await act(() => new Promise<void>(resolve => setTimeout(resolve, 150)));
    expect(powershellStarts(tunnel)).toBe(1);

    await connect(tunnel);
    expect(powershellStarts(tunnel)).toBe(2);
  });

  it('types nothing in CMD mode, across reconnects too', async () => {
    const tunnel = await openShell('id=machine-1');

    await connect(tunnel);
    await connect(tunnel);
    expect(tunnel.sent).toEqual([]);
  });
});

describe('RemoteShellPage header breadcrumbs (CU-17tkuw6dnq7)', () => {
  const openedOver = (page: string) =>
    historyOf(page, '/devices/details/?id=machine-1', routes.devices.remoteShell('machine-1'));

  beforeEach(() => openedOver('/customers/details/?id=org-1'));

  it('hands the header the device alone when it was opened from the Devices list (CU-17tkuw6gty9)', async () => {
    openedOver('/devices/');
    const container = await renderPage({ inColumn: true });
    const { readCrumbs } = await import('@/app/components/shared/column-crumbs.fixtures');

    expect(readCrumbs(container)?.parents).toEqual([
      { label: 'FlamingoMacBook.local', href: routes.devices.details('machine-1') },
    ]);
  });

  it('hands the header the customer and the device as the levels above Remote Shell', async () => {
    const container = await renderPage({ inColumn: true });
    const { readCrumbs } = await import('@/app/components/shared/column-crumbs.fixtures');

    expect(readCrumbs(container)).toEqual({
      title: 'Remote Shell',
      titleLoading: false,
      parents: [
        { label: 'Acme', href: routes.customers.details('org-1') },
        { label: 'FlamingoMacBook.local', href: routes.devices.details('machine-1') },
      ],
    });
  });

  it('draws the customer and the device as bars while the device is read', async () => {
    shell.deviceLoading = true;
    const container = await renderPage({ inColumn: true });
    const { readCrumbs } = await import('@/app/components/shared/column-crumbs.fixtures');

    expect(readCrumbs(container)?.parents).toEqual([
      { label: '', href: routes.customers.list(), loading: true },
      { label: '', href: routes.devices.details('machine-1'), loading: true },
    ]);
  });
});

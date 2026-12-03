import type { ComponentType, ReactNode } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
    tunnels: [] as Array<{ params: { authCookie: string; options?: unknown }; started: boolean }>,
  };
});

vi.mock('@xterm/xterm', async () => {
  await shell.xterm.promise;
  return {
    Terminal: class {
      cols = 120;
      rows = 30;
      loadAddon() {}
      open() {}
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
    getAuthCookies() {
      return shell.authCookie.promise;
    }
    openSession() {
      return shell.openSession.promise;
    }
    getCachedAuthCookie() {
      return null;
    }
    close() {
      shell.authCookie.reject(new Error('Client closing'));
      shell.openSession.reject(new Error('Failed to establish control connection'));
    }
  },
}));

vi.mock('@/lib/meshcentral/meshcentral-tunnel', () => ({
  MeshTunnel: class {
    started = false;
    constructor(readonly params: { authCookie: string; options?: unknown }) {
      shell.tunnels.push(this);
    }
    start() {
      this.started = true;
    }
    stop() {}
  },
}));

vi.mock('@flamingo-stack/openframe-frontend-core', () => ({
  Button: ({ children }: { children?: ReactNode }) => <button>{children}</button>,
  PageLayout: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/chat-protocol', () => ({
  OPENFRAME_RECORD_KIND: { DEVICE: 'DEVICE' },
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/features', () => ({
  getDeviceName: () => 'FlamingoMacBook.local',
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/ui', () => ({
  LoadingWhen: ({ children }: { children?: ReactNode }) => <>{children}</>,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({
  useToast: () => ({ toast: (t: (typeof shell.toasts)[number]) => shell.toasts.push(t) }),
}));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams('id=machine-1'),
}));

const DEVICE = { toolConnections: [{ toolType: 'MESHCENTRAL', agentToolId: 'node//agent-1', status: 'CONNECTED' }] };
vi.mock('@/app/(app)/devices/hooks/use-device-details', () => ({
  useDeviceDetails: () => ({ deviceDetails: DEVICE, isLoading: false, error: null }),
}));
vi.mock('@/app/(app)/devices/components/remote-shell/remote-shell-device-bar', () => ({
  RemoteShellDeviceBar: () => null,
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

async function renderPage() {
  vi.resetModules();
  const { default: RemoteShellPage } = (await import('./page')) as { default: ComponentType };
  const container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  mounted = true;
  act(() => root.render(<RemoteShellPage />));
  await settle();
}

beforeEach(() => {
  shell.xterm = shell.gate<void>();
  shell.authCookie = shell.gate<{ authCookie: string }>();
  shell.openSession = shell.gate<void>();
  shell.openSession.resolve();
  shell.toasts.length = 0;
  shell.tunnels.length = 0;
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

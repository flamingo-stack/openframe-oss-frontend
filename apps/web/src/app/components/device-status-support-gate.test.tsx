// Pins what the device status gate does with the page. On SaaS it never holds it: the page is drawn at once, in the
// server's HTML too, and the backend is not asked (CU-17tkuw6g5tv). On a self-hosted tenant it draws the shell's
// stand-in for the page (a landing route's skeleton, CU-17tkuw69uzq, the shell's loader elsewhere), or nothing outside a
// shell, until the MANAGED answer is in. The probe gets 10 s, and a probe that answers MANAGED after the page went on
// without it remounts the page once, so its device queries ask for MANAGED (CU-17tkuw6e5x4).

import { act, type ReactNode, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  DeviceStatusSupportGate as GateComponent,
  useDeviceStatusReady as UseDeviceStatusReady,
  useManagedStatusSupported as UseManagedStatusSupported,
} from './device-status-support-gate';
import type { PageFallbackProvider as FallbackProviderComponent } from './page-fallback-context';

const { state } = vi.hoisted(() => ({
  state: {
    saas: false,
    managed: null as boolean | null,
    probe: null as null | { promise: Promise<boolean>; resolve: (supported: boolean) => void },
  },
}));

vi.mock('@/lib/app-mode', () => ({ isSaasTenantMode: () => state.saas }));
vi.mock('@/lib/device-status-support', () => ({
  isManagedStatusSupported: () => state.managed ?? state.saas,
  isManagedStatusSupportKnown: () => state.managed !== null || state.saas,
  readStoredManagedStatusSupport: () => null,
  setManagedStatusSupported: (value: boolean | null) => {
    state.managed = value;
  },
}));
// The real probe stores its answer before it resolves; this one does the same when the test answers it.
vi.mock('@/lib/device-status-probe', () => ({
  resolveManagedStatusSupport: () => {
    let resolve!: (supported: boolean) => void;
    const promise = new Promise<boolean>(r => {
      resolve = r;
    });
    state.probe = {
      promise,
      resolve: supported => {
        state.managed = supported;
        resolve(supported);
      },
    };
    return promise;
  },
}));

let Gate: typeof GateComponent;
let useDeviceStatusReady: typeof UseDeviceStatusReady;
let useManagedStatusSupported: typeof UseManagedStatusSupported;
let FallbackProvider: typeof FallbackProviderComponent;
let container: HTMLDivElement;
let root: Root;
let mounts: number;

beforeEach(async () => {
  vi.useFakeTimers();
  state.saas = false;
  state.managed = null;
  state.probe = null;
  mounts = 0;
  // The gate asks once per tab (a module-level promise): each test is a new tab.
  vi.resetModules();
  ({
    DeviceStatusSupportGate: Gate,
    useDeviceStatusReady,
    useManagedStatusSupported,
  } = await import('./device-status-support-gate'));
  ({ PageFallbackProvider: FallbackProvider } = await import('./page-fallback-context'));
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

/** The page, counting its mounts: a remount is a new mount, a re-render is not. */
function Page() {
  useEffect(() => {
    mounts += 1;
  }, []);
  return <p data-page="" />;
}

const skeleton = <p data-skeleton="" />;

function renderGate(children: ReactNode = <Page />) {
  act(() =>
    root.render(
      <FallbackProvider value={skeleton}>
        <Gate>{children}</Gate>
      </FallbackProvider>,
    ),
  );
}

const drawsPage = () => container.querySelector('[data-page]') !== null;
const drawsStandIn = () => container.querySelector('[data-skeleton]') !== null;

/** Answers the probe and lets its `finally` run. */
async function answer(supported: boolean) {
  await act(async () => {
    state.probe?.resolve(supported);
    await Promise.resolve();
  });
}

describe('DeviceStatusSupportGate on SaaS', () => {
  /** What renders above the gate and asks for devices reads the same two answers. */
  function Answers() {
    return <p>{`ready=${useDeviceStatusReady()} managed=${useManagedStatusSupported()}`}</p>;
  }

  beforeEach(() => {
    state.saas = true;
  });

  it('draws the page at once, never the stand-in, and does not ask the backend (CU-17tkuw6g5tv)', () => {
    renderGate();
    expect(drawsPage()).toBe(true);
    expect(drawsStandIn()).toBe(false);
    act(() => vi.advanceTimersByTime(20_000));
    expect(state.probe).toBeNull();
    expect(mounts).toBe(1);
  });

  it('has the page in the server’s HTML (CU-17tkuw6g5tv)', () => {
    const html = renderToString(
      <FallbackProvider value={skeleton}>
        <Gate>
          <Page />
        </Gate>
      </FallbackProvider>,
    );
    expect(html).toContain('data-page');
    expect(html).not.toContain('data-skeleton');
  });

  it('knows on the server and in the first render that the backend has MANAGED', () => {
    expect(renderToString(<Answers />)).toContain('ready=true managed=true');
    act(() => root.render(<Answers />));
    expect(container.textContent).toBe('ready=true managed=true');
  });
});

describe('DeviceStatusSupportGate on a self-hosted tenant', () => {
  it('draws the shell’s stand-in while it waits', () => {
    renderGate();
    expect(drawsStandIn()).toBe(true);
    expect(drawsPage()).toBe(false);
  });

  it('draws nothing while it waits outside a shell', () => {
    act(() => root.render(<Gate>{<Page />}</Gate>));
    expect(container.innerHTML).toBe('');
  });

  it('keeps the stand-in in the server’s HTML, which cannot know the tab’s answer', () => {
    state.managed = true;
    const html = renderToString(
      <FallbackProvider value={skeleton}>
        <Gate>
          <Page />
        </Gate>
      </FallbackProvider>,
    );
    expect(html).toContain('data-skeleton');
    expect(html).not.toContain('data-page');
  });

  it('draws the page once the answer is in, without waiting for the feature flags (CU-17tkuw6g5tv)', () => {
    state.managed = true;
    renderGate();
    expect(drawsPage()).toBe(true);
    expect(drawsStandIn()).toBe(false);
  });

  it('waits for the probe, not for 3 s only, and builds the page with its answer', async () => {
    renderGate();
    act(() => vi.advanceTimersByTime(5_000));
    expect(drawsStandIn()).toBe(true);
    expect(state.managed).toBeNull();

    await answer(true);
    expect(drawsPage()).toBe(true);
    expect(mounts).toBe(1);
  });

  it('goes on without MANAGED when the probe has not answered in 10 s', () => {
    renderGate();
    act(() => vi.advanceTimersByTime(9_999));
    expect(drawsStandIn()).toBe(true);
    act(() => vi.advanceTimersByTime(1));
    expect(drawsPage()).toBe(true);
    expect(state.managed).toBe(false);
  });

  it('remounts the page once when the probe answers MANAGED after the page went on without it (CU-17tkuw6e5x4)', async () => {
    renderGate();
    act(() => vi.advanceTimersByTime(10_000));
    expect(mounts).toBe(1);

    await answer(true);
    expect(state.managed).toBe(true);
    expect(drawsPage()).toBe(true);
    expect(mounts).toBe(2);

    // A later render of the shell keeps the page as it is.
    renderGate();
    expect(mounts).toBe(2);
  });

  it('keeps the page when a late answer agrees with what the page went on with', async () => {
    renderGate();
    act(() => vi.advanceTimersByTime(10_000));
    await answer(false);
    expect(drawsPage()).toBe(true);
    expect(mounts).toBe(1);
  });
});

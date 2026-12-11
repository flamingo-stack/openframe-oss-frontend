// Pins what the device status gate draws while it waits: the shell's stand-in for the page (a landing route's skeleton,
// CU-17tkuw69uzq, the shell's loader elsewhere) or nothing outside a shell, and the page itself once the flags and the
// MANAGED answer are in. The probe gets as long as the flags (10 s), and a probe that answers MANAGED after the page went
// on without it remounts the page once, so its device queries ask for MANAGED (CU-17tkuw6e5x4).

import { act, type ReactNode, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeviceStatusSupportGate as GateComponent } from './device-status-support-gate';
import type { PageFallbackProvider as FallbackProviderComponent } from './page-fallback-context';

const { state } = vi.hoisted(() => ({
  state: {
    flagsReady: false,
    managed: null as boolean | null,
    probe: null as null | { promise: Promise<boolean>; resolve: (supported: boolean) => void },
  },
}));

vi.mock('@/app/hooks/use-feature-flag', () => ({ useFeatureFlagsReady: () => state.flagsReady }));
vi.mock('@/lib/device-status-support', () => ({
  isManagedStatusSupported: () => state.managed === true,
  isManagedStatusSupportKnown: () => state.managed !== null,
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
let FallbackProvider: typeof FallbackProviderComponent;
let container: HTMLDivElement;
let root: Root;
let mounts: number;

beforeEach(async () => {
  vi.useFakeTimers();
  state.flagsReady = false;
  state.managed = null;
  state.probe = null;
  mounts = 0;
  // The gate asks once per tab (a module-level promise): each test is a new tab.
  vi.resetModules();
  ({ DeviceStatusSupportGate: Gate } = await import('./device-status-support-gate'));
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

describe('DeviceStatusSupportGate', () => {
  it('draws the shell’s stand-in while it waits', () => {
    renderGate();
    expect(drawsStandIn()).toBe(true);
    expect(drawsPage()).toBe(false);
  });

  it('draws nothing while it waits outside a shell', () => {
    act(() => root.render(<Gate>{<Page />}</Gate>));
    expect(container.innerHTML).toBe('');
  });

  it('draws the page once the flags and the answer are in', () => {
    state.flagsReady = true;
    state.managed = true;
    renderGate();
    expect(drawsPage()).toBe(true);
    expect(drawsStandIn()).toBe(false);
  });

  it('draws the page when the flags never answer, once the fail-open window has passed (CU-17tkuw69v8q)', () => {
    state.managed = true;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    renderGate();
    act(() => vi.advanceTimersByTime(9_999));
    expect(drawsStandIn()).toBe(true);
    act(() => vi.advanceTimersByTime(1));
    expect(drawsPage()).toBe(true);
    expect(drawsStandIn()).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('waits for the probe as long as for the flags, not 3 s, and builds the page with its answer', async () => {
    state.flagsReady = true;
    renderGate();
    act(() => vi.advanceTimersByTime(5_000));
    expect(drawsStandIn()).toBe(true);
    expect(state.managed).toBeNull();

    await answer(true);
    expect(drawsPage()).toBe(true);
    expect(mounts).toBe(1);
  });

  it('goes on without MANAGED when the probe has not answered in 10 s', () => {
    state.flagsReady = true;
    renderGate();
    act(() => vi.advanceTimersByTime(9_999));
    expect(drawsStandIn()).toBe(true);
    act(() => vi.advanceTimersByTime(1));
    expect(drawsPage()).toBe(true);
    expect(state.managed).toBe(false);
  });

  it('remounts the page once when the probe answers MANAGED after the page went on without it (CU-17tkuw6e5x4)', async () => {
    state.flagsReady = true;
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
    state.flagsReady = true;
    renderGate();
    act(() => vi.advanceTimersByTime(10_000));
    await answer(false);
    expect(drawsPage()).toBe(true);
    expect(mounts).toBe(1);
  });
});

/**
 * The first device as the tour's chips wait for it: read once the subscription answers open, then again only while a
 * step with device chips is open and the device has not resolved, in a visible tab and a healthy session, and never
 * once it resolved.
 */
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TOUR_DEVICE_POLL_MS, type TourDeviceState, useTourDevice } from './use-tour-device';

const { environment, fetchFirstDevice, gate, session } = vi.hoisted(() => ({
  // One environment, as the app's provider gives: a new one each render would read again each render.
  environment: {},
  fetchFirstDevice: vi.fn(),
  gate: { open: true },
  session: { healthy: true },
}));
vi.mock('react-relay', () => ({ useRelayEnvironment: () => environment }));
vi.mock('@/app/(app)/setup/hooks/use-first-device-enrollment', () => ({ fetchFirstDevice }));
vi.mock('@/lib/session-poll', () => ({ sessionPollsAllowed: () => session.healthy }));
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => gate.open }));

const MAC = { machineId: 'm-1', mentionId: 'm-1', name: 'mac' };

let container: HTMLDivElement;
let root: Root;
const probe = { state: { status: 'loading' } as TourDeviceState };
function Probe({ active }: { active: boolean }) {
  const state = useTourDevice(active);
  useEffect(() => {
    probe.state = state;
  });
  return null;
}
const render = async (active: boolean) => {
  await act(async () => root.render(<Probe active={active} />));
};
const tick = async (ms = TOUR_DEVICE_POLL_MS) => {
  await act(async () => {
    vi.advanceTimersByTime(ms);
  });
};
let visibility: DocumentVisibilityState = 'visible';

beforeEach(() => {
  // Only the poll's interval: React's `act` waits on real timeouts.
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  fetchFirstDevice.mockReset();
  fetchFirstDevice.mockResolvedValue(null);
  session.healthy = true;
  gate.open = true;
  visibility = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('useTourDevice', () => {
  it('is loading until the first answer, then ready with the device its record link names', async () => {
    let answer: (device: typeof MAC) => void = () => {};
    fetchFirstDevice.mockReturnValueOnce(new Promise(resolve => (answer = resolve)));
    await render(false);
    expect(probe.state).toEqual({ status: 'loading' });
    await act(async () => answer(MAC));
    expect(probe.state).toEqual({ status: 'ready', device: { mentionId: 'm-1', name: 'mac' } });
  });

  it('is none without a device, without a record link id, or when the read fails', async () => {
    for (const read of [
      () => Promise.resolve(null),
      () => Promise.resolve({ ...MAC, mentionId: null }),
      () => Promise.reject(new Error('down')),
    ]) {
      fetchFirstDevice.mockImplementationOnce(read);
      act(() => root.unmount());
      root = createRoot(container);
      await render(false);
      expect(probe.state).toEqual({ status: 'none' });
    }
  });

  it('asks the network again while active, until the device resolves, then never again', async () => {
    fetchFirstDevice.mockResolvedValue(null);
    await render(true);
    expect(fetchFirstDevice).toHaveBeenCalledTimes(1);

    await tick();
    expect(fetchFirstDevice).toHaveBeenCalledTimes(2);
    expect(fetchFirstDevice).toHaveBeenLastCalledWith(environment, 'network-only');
    expect(probe.state).toEqual({ status: 'none' });

    fetchFirstDevice.mockResolvedValue(MAC);
    await tick();
    expect(probe.state).toEqual({ status: 'ready', device: { mentionId: 'm-1', name: 'mac' } });
    const calls = fetchFirstDevice.mock.calls.length;
    await tick(TOUR_DEVICE_POLL_MS * 3);
    expect(fetchFirstDevice).toHaveBeenCalledTimes(calls);
  });

  it('asks nothing before the subscription answers or while the workspace is locked, then reads once it opens', async () => {
    fetchFirstDevice.mockResolvedValue(MAC);
    gate.open = false;
    await render(true);
    await tick(TOUR_DEVICE_POLL_MS * 3);
    window.dispatchEvent(new Event('focus'));
    expect(fetchFirstDevice).not.toHaveBeenCalled();
    expect(probe.state).toEqual({ status: 'loading' });

    gate.open = true;
    await render(true);
    expect(fetchFirstDevice).toHaveBeenCalledTimes(1);
    expect(probe.state).toEqual({ status: 'ready', device: { mentionId: 'm-1', name: 'mac' } });
  });

  it('asks nothing more while no step with device chips is open', async () => {
    fetchFirstDevice.mockResolvedValue(null);
    await render(false);
    await tick(TOUR_DEVICE_POLL_MS * 3);
    window.dispatchEvent(new Event('focus'));
    expect(fetchFirstDevice).toHaveBeenCalledTimes(1);
  });

  it('asks nothing in a hidden tab or a paused session, and asks again when the tab comes back', async () => {
    fetchFirstDevice.mockResolvedValue(null);
    await render(true);
    visibility = 'hidden';
    await tick(TOUR_DEVICE_POLL_MS * 2);
    expect(fetchFirstDevice).toHaveBeenCalledTimes(1);

    visibility = 'visible';
    session.healthy = false;
    await tick(TOUR_DEVICE_POLL_MS * 2);
    expect(fetchFirstDevice).toHaveBeenCalledTimes(1);

    session.healthy = true;
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(fetchFirstDevice).toHaveBeenCalledTimes(2);
    await act(async () => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(fetchFirstDevice).toHaveBeenCalledTimes(3);
  });

  it('keeps a device a poll found when the first read answers after it', async () => {
    let answer: (device: null) => void = () => {};
    fetchFirstDevice.mockReturnValueOnce(new Promise(resolve => (answer = resolve))).mockResolvedValue(MAC);
    await render(true);
    await tick();
    expect(probe.state.status).toBe('ready');
    await act(async () => answer(null));
    expect(probe.state.status).toBe('ready');
  });
});

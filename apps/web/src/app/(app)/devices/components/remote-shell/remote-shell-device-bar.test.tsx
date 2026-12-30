import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RemoteShellDeviceBar } from './remote-shell-device-bar';
import { RemoteShellStatus } from './remote-shell-status';

// Not under test, and its shared barrel brings in the Relay queries of the whole app.
vi.mock('../device-identity', () => ({ DeviceIdentity: () => null }));

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render({
  failed,
  onRetry,
  onDisconnect = () => {},
}: {
  failed: boolean;
  onRetry?: () => void;
  onDisconnect?: () => void;
}) {
  act(() =>
    root.render(
      <RemoteShellDeviceBar
        title="Mac"
        subtitle="Terminal"
        status={<RemoteShellStatus state={failed ? 0 : 3} connecting={false} failed={failed} />}
        onDisconnect={onDisconnect}
        disconnectDisabled={failed}
        onRetry={onRetry}
      />,
    ),
  );
  return [...container.querySelectorAll('button')];
}

describe('RemoteShellDeviceBar', () => {
  it('offers Disconnect while connected', () => {
    const onDisconnect = vi.fn();
    const buttons = render({ failed: false, onDisconnect });
    expect(buttons.map(b => b.textContent)).toEqual(['Disconnect']);

    act(() => buttons[0].click());
    expect(onDisconnect).toHaveBeenCalledTimes(1);
  });

  it('puts Retry in place of Disconnect once the connection failed, and announces it (CU-17tkuw6jbb6)', () => {
    render({ failed: false });
    const status = container.querySelector('[role="status"]');
    expect(status?.textContent).toBe('Connected');

    const onRetry = vi.fn();
    const buttons = render({ failed: true, onRetry });
    expect(buttons.map(b => b.textContent)).toEqual(['Retry']);
    // The same live region, its text changed: a new one would not be read out.
    expect(container.querySelector('[role="status"]')).toBe(status);
    expect(status?.textContent).toBe('Connection failed');

    act(() => buttons[0].click());
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

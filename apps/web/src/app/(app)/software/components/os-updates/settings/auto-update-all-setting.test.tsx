/**
 * "Auto-update all devices": the stored setting is on by default, so it reads on only once there is a policy for the
 * devices to join; until then a press opens Turn On for All instead of saving.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AutoUpdateAllSetting } from './auto-update-all-setting';

const env = vi.hoisted(() => ({ stored: true, policies: [] as { id: string }[], save: vi.fn() }));

// vitest runs without the Relay transform: the query's graphql tag must not run.
vi.mock('react-relay', () => ({
  graphql: () => null,
  useLazyLoadQuery: () => ({
    osUpdateSettings: { addNewDevicesAutomatically: env.stored },
    osUpdatePolicies: env.policies,
  }),
}));
// Who may see and change this is not what this file is about: roles off, as every environment is today.
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).rolesOff(),
);
vi.mock('@/app/hooks/use-customer-limit', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).customersOf(),
);
vi.mock('@/app/components/shared', () => ({ useRetryKey: () => 0 }));
vi.mock('./use-add-new-devices-setting', () => ({
  useAddNewDevicesSetting: () => ({ save: env.save, saving: false }),
}));

let container: HTMLDivElement;
let root: Root;
const onTurnOn = vi.fn();

async function render(stored: boolean, policies: { id: string }[]) {
  env.stored = stored;
  env.policies = policies;
  await act(async () => {
    root.render(<AutoUpdateAllSetting onTurnOn={onTurnOn} revision={0} loading={false} />);
  });
}

const theSwitch = () => container.querySelector<HTMLButtonElement>('[role="switch"]');
const isOn = () => theSwitch()?.getAttribute('aria-checked') === 'true';

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.clearAllMocks();
});

describe('AutoUpdateAllSetting', () => {
  it('reads off with no policy, and a press opens Turn On for All', async () => {
    await render(true, []);
    expect(isOn()).toBe(false);
    act(() => theSwitch()?.click());
    expect(onTurnOn).toHaveBeenCalledOnce();
    expect(env.save).not.toHaveBeenCalled();
  });

  it('reads on with a policy, and a press saves it off', async () => {
    await render(true, [{ id: 'p-1' }]);
    expect(isOn()).toBe(true);
    act(() => theSwitch()?.click());
    expect(env.save).toHaveBeenCalledWith(false);
    expect(onTurnOn).not.toHaveBeenCalled();
  });

  it('reads off when it was turned off', async () => {
    await render(false, [{ id: 'p-1' }]);
    expect(isOn()).toBe(false);
  });
});

/**
 * Pins the onboarding Device Management step's install command against its registration secret (CU-17tkuw6e5x3):
 * the command is drawn only with its key, a skeleton stands in while the key is read, and a failed read says so in
 * the command's place and offers a retry. A click on the box copies the command only once the key is there.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  secretStatus: 'ready' as 'loading' | 'ready' | 'failed',
  retrySecret: vi.fn(),
  copy: vi.fn(),
  toast: vi.fn<(options: Record<string, unknown>) => void>(),
}));

const COMMAND = 'sudo ./openframe-client install --serverUrl tenant.example.com --initialKey secret-1 --orgId org-1';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/onboarding' }));
// The barrel reaches the devices panel and its Relay queries, which do not compile under vitest.
vi.mock('@/app/components/shared', () => ({ OrgAvatar: () => null }));
vi.mock('@/app/(app)/dashboard/hooks/use-dashboard-stats', () => ({ useDevicesOverview: () => ({ total: 0 }) }));
vi.mock('../onboarding-coach-marks', () => ({ onboardingHintUrl: (path: string) => path }));
vi.mock('../../devices/hooks/use-device-organizations', () => ({
  useDeviceOrganizations: () => [{ organizationId: 'org-1', name: 'Acme', isDefault: true }],
}));
vi.mock('../../devices/hooks/use-install-command', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useInstallCommand: () => ({ command: COMMAND, secretStatus: state.secretStatus, retrySecret: state.retrySecret }),
}));
vi.mock('@/app/hooks/use-copy-to-clipboard', () => ({
  useCopyToClipboard: () => ({ copy: state.copy, copied: false }),
}));
vi.mock('@/lib/analytics', () => ({ EVENT_SUBTYPE: { ADD_DEVICE: 'add-device' }, trackDashboardActivity: vi.fn() }));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast: state.toast, dismiss: vi.fn() }),
}));

import { DeviceSetupStep } from './device-setup-step';

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  state.secretStatus = 'ready';
  vi.clearAllMocks();
});

function render() {
  act(() => root.render(<DeviceSetupStep />));
}

/** The box the command is drawn in: a click on it copies. */
const commandBox = () =>
  [...container.querySelectorAll('button')].find(element => element.textContent?.includes('Click on the command'));

describe('DeviceSetupStep install command', () => {
  it('shows the command with its key and copies it on a click', () => {
    render();
    expect(container.textContent).toContain(COMMAND);
    act(() => commandBox()?.click());
    expect(state.copy).toHaveBeenCalledWith(COMMAND);
  });

  it('draws no command while the registration secret loads, and a click says it is not loaded yet', () => {
    state.secretStatus = 'loading';
    render();
    expect(container.textContent).not.toContain('openframe-client install');
    act(() => commandBox()?.click());
    expect(state.copy).not.toHaveBeenCalled();
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Secret unavailable', description: 'Registration secret not loaded yet' }),
    );
  });

  it('says the registration secret could not be loaded in place of the command, and asks for it again', () => {
    state.secretStatus = 'failed';
    render();
    expect(container.textContent).not.toContain('openframe-client install');
    expect(commandBox()).toBeUndefined();
    expect(container.textContent).toContain('Registration secret could not be loaded.');
    const retry = [...container.querySelectorAll('button')].find(element => element.textContent === 'Try Again');
    act(() => retry?.click());
    expect(state.retrySecret).toHaveBeenCalledTimes(1);
  });
});

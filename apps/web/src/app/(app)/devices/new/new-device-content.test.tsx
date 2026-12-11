/**
 * Pins the New Device page's install command against its registration secret (CU-17tkuw6e5x3): the command is drawn
 * only with its key, a skeleton stands in while the key is read, and a failed read says so in the command's place and
 * offers a retry. A copy without the key is refused with the reason, and never copies a keyless command.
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
const REGISTER = 'openframe-client auth --serverUrl tenant.example.com --initialKey secret-1 --orgId org-1';

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));
// The barrel reaches the devices panel and its Relay queries, which do not compile under vitest: the two names the
// page reads from it.
vi.mock('@/app/components/shared', () => ({ NO_ITEMS: [], OrgAvatar: () => null }));
// Same for the tags barrel (its tag mutations): no tags are typed here.
vi.mock('@/app/components/shared/tags', () => ({ TagsEditor: () => null, isValidTag: () => true }));
vi.mock('../hooks/use-device-organizations', () => ({
  useDeviceOrganizations: () => [{ organizationId: 'org-1', name: 'Acme', isDefault: true }],
}));
vi.mock('../hooks/use-install-command', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useInstallCommand: () => ({
    command: COMMAND,
    registerCommand: REGISTER,
    secretStatus: state.secretStatus,
    retrySecret: state.retrySecret,
    rotateMachineId: vi.fn(),
  }),
}));
vi.mock('../hooks/use-remote-access-approval-gate', () => ({ useRemoteAccessApprovalGate: () => 'off' }));
vi.mock('../hooks/use-remote-access-policy', () => ({
  useOrganizationRemoteAccessPolicy: () => ({ data: undefined }),
}));
vi.mock('@/app/hooks/use-feature-flag', () => ({ useFeatureFlag: () => false }));
vi.mock('@/app/hooks/use-safe-back', () => ({ useSafeBack: () => vi.fn() }));
vi.mock('@/app/hooks/use-copy-to-clipboard', () => ({
  useCopyToClipboard: () => ({ copy: state.copy, copied: false }),
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast: state.toast, dismiss: vi.fn() }),
}));

import { NewDeviceContent } from './new-device-content';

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
  act(() => root.render(<NewDeviceContent />));
}

const button = (label: string) =>
  [...container.querySelectorAll('button')].find(element => element.textContent?.trim() === label);

async function click(label: string) {
  const target = button(label);
  if (!target) throw new Error(`no ${label} button in: ${container.textContent}`);
  await act(async () => target.click());
}

describe('NewDeviceContent install command', () => {
  it('shows the command with its key and copies it', async () => {
    render();
    expect(container.textContent).toContain(COMMAND);
    await click('Copy Install Command');
    expect(state.copy).toHaveBeenCalledWith(COMMAND);
    expect(state.toast).not.toHaveBeenCalled();
  });

  it('draws no command while the registration secret loads, and a copy says it is not loaded yet', async () => {
    state.secretStatus = 'loading';
    render();
    expect(container.textContent).not.toContain('openframe-client install');
    expect(container.textContent).toContain('OpenFrame Installation Script');
    await click('Copy Install Command');
    expect(state.copy).not.toHaveBeenCalled();
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Secret unavailable', description: 'Registration secret not loaded yet' }),
    );
  });

  it('says the registration secret could not be loaded in place of the command, and asks for it again', async () => {
    state.secretStatus = 'failed';
    render();
    expect(container.textContent).not.toContain('openframe-client install');
    expect(container.textContent).toContain('Registration secret could not be loaded.');
    await click('Copy Install Command');
    expect(state.copy).not.toHaveBeenCalled();
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Secret unavailable', description: 'Registration secret could not be loaded' }),
    );
    await click('Try Again');
    expect(state.retrySecret).toHaveBeenCalledTimes(1);
  });
});

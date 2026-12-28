/**
 * Pins the New Device page's install command against its registration secret (CU-17tkuw6e5x3): the command is drawn
 * only with its key, a skeleton stands in while the key is read, and a failed read says so in the command's place and
 * offers a retry. A copy without the key is refused with the reason, and never copies a keyless command.
 *
 * And its Installer File method (CU-17tkuw6ddrx): offered first on Windows and macOS only on a SaaS tenant with the
 * `installer-file` flag on (the field waits for the flag there), and when chosen it puts the download, send and revoke
 * panel where the command was. The Remote Access Permission selector stays in its place, disabled at Customer Default,
 * so the row does not reflow. Send to Client has a flag of its own: with it off the mobile app, which cannot download,
 * is not offered the method.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FeatureFlagGate } from '@/lib/feature-flags';

const state = vi.hoisted(() => ({
  secretStatus: 'ready' as 'loading' | 'ready' | 'failed',
  retrySecret: vi.fn(),
  copy: vi.fn(),
  toast: vi.fn<(options: Record<string, unknown>) => void>(),
  approval: 'off' as FeatureFlagGate,
  v2: 'off' as FeatureFlagGate,
  /** Whether the customer's remote access policy is asked for. */
  policyEnabled: null as boolean | null,
  saas: true,
  installerFile: 'off' as FeatureFlagGate,
  sendToClient: 'off' as FeatureFlagGate,
  mobile: false,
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
vi.mock('../hooks/use-remote-access-approval-gate', () => ({ useRemoteAccessApprovalGate: () => state.approval }));
vi.mock('../hooks/use-remote-access-policy', () => ({
  useOrganizationRemoteAccessPolicy: (_: string, options: { enabled: boolean }) => {
    state.policyEnabled = options.enabled;
    return { data: undefined };
  },
}));
vi.mock('@/app/hooks/use-feature-flag', () => ({
  useFeatureFlagGate: (name: string) => {
    if (name === 'installer-file') return state.installerFile;
    return name === 'installer-file-send-to-client' ? state.sendToClient : state.v2;
  },
}));
vi.mock('@/app/hooks/use-is-mobile-shell', () => ({ useIsMobileShell: () => state.mobile }));
vi.mock('@/lib/app-mode', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  isSaasTenantMode: () => state.saas,
}));
// The panel's own requests are its tests' business: here only what the page hands it.
vi.mock('../components/installer-file-panel', () => ({
  InstallerFilePanel: (props: { organizationId: string; customerName: string; platform: string; canSend: boolean }) => (
    <div data-testid="installer-panel" data-can-send={props.canSend}>
      {`panel ${props.organizationId} ${props.customerName} ${props.platform}`}
    </div>
  ),
}));
vi.mock('@/app/hooks/use-safe-back', () => ({ useSafeBack: () => vi.fn() }));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast: state.toast, dismiss: vi.fn() }),
  useCopyToClipboard: () => ({ copy: state.copy, copied: false }),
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
  state.approval = 'off';
  state.v2 = 'off';
  state.saas = true;
  state.installerFile = 'off';
  state.sendToClient = 'off';
  state.mobile = false;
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

describe('NewDeviceContent remote access permission', () => {
  const LABEL = 'Remote Access Permission';
  const gates = (
    approval: FeatureFlagGate,
    v2: FeatureFlagGate,
    mode: 'saas-tenant' | 'oss-tenant' = 'saas-tenant',
  ) => {
    state.approval = approval;
    state.v2 = v2;
    state.saas = mode === 'saas-tenant';
  };

  it('keeps the selector in its place on SaaS while the flags load, and asks for no policy', () => {
    gates('loading', 'loading');
    render();
    expect(container.textContent).toContain(LABEL);
    expect(state.policyEnabled).toBe(false);

    gates('on', 'on');
    render();
    expect(container.textContent).toContain(LABEL);
    expect(state.policyEnabled).toBe(true);
  });

  it.each([
    { name: 'one flag is off', approval: 'on', v2: 'off', mode: 'saas-tenant' },
    { name: 'the flags load on a self-hosted tenant', approval: 'loading', v2: 'loading', mode: 'oss-tenant' },
  ] as const)('draws no selector while $name', ({ approval, v2, mode }) => {
    gates(approval, v2, mode);
    render();
    expect(container.textContent).not.toContain(LABEL);
    expect(state.policyEnabled).toBe(false);
  });
});

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

/** A select's trigger, found by the choices it can show. */
function selectTrigger(name: string, choices: readonly string[]) {
  const trigger = [...container.querySelectorAll<HTMLButtonElement>('button[role="combobox"]')].find(element =>
    choices.includes(element.textContent?.trim() ?? ''),
  );
  if (!trigger) throw new Error(`no ${name} select in: ${container.textContent}`);
  return trigger;
}

const installMethodTrigger = () => selectTrigger('Install Method', ['Script', 'Installer File']);
const remoteAccessTrigger = () => selectTrigger('Remote Access Permission', ['Customer Default', 'Notify Only']);

function openOptions(trigger: HTMLButtonElement) {
  act(() => {
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  });
  return [...document.querySelectorAll<HTMLElement>('[role="option"]')];
}

const openInstallMethods = () => openOptions(installMethodTrigger());

function choose(options: HTMLElement[], label: string) {
  const option = options.find(element => element.textContent?.startsWith(label));
  if (!option) throw new Error(`no ${label} option in: ${options.map(element => element.textContent).join(', ')}`);
  act(() => option.click());
}

describe('NewDeviceContent installer file', () => {
  it('offers Installer File first on a SaaS tenant with the flag on, and keeps Script the default', () => {
    state.installerFile = 'on';
    render();
    expect(installMethodTrigger().textContent).toBe('Script');
    expect(openInstallMethods().map(option => option.textContent)).toEqual([
      'Installer File',
      'Script',
      'Winget',
      'Chocolatey',
    ]);
  });

  it.each([
    { saas: true, flag: 'off' as const, case: 'the flag is off' },
    { saas: false, flag: 'on' as const, case: 'the tenant is self-hosted' },
  ])('does not offer Installer File when $case', ({ saas, flag }) => {
    state.saas = saas;
    state.installerFile = flag;
    render();
    expect(openInstallMethods().map(option => option.textContent)).not.toContain('Installer File');
  });

  it.each(['on', 'off'] as const)('hands the panel Send to Client as its own flag says: %s', flag => {
    state.installerFile = 'on';
    state.sendToClient = flag;
    render();
    choose(openInstallMethods(), 'Installer File');
    const panel = container.querySelector<HTMLElement>('[data-testid="installer-panel"]');
    expect(panel?.dataset.canSend).toBe(String(flag === 'on'));
  });

  it.each([
    { flag: 'on' as const, offered: true },
    { flag: 'off' as const, offered: false },
  ])('offers Installer File in the mobile app only with Send to Client: $flag', ({ flag, offered }) => {
    state.mobile = true;
    state.installerFile = 'on';
    state.sendToClient = flag;
    render();
    expect(
      openInstallMethods()
        .map(option => option.textContent)
        .includes('Installer File'),
    ).toBe(offered);
  });

  it('draws Install Method as loading, with nothing to choose, until the flag answers on a SaaS tenant', () => {
    state.installerFile = 'loading';
    render();
    const region = [...container.querySelectorAll('[aria-busy="true"]')].find(element =>
      element.textContent?.includes('Install Method'),
    );
    expect(region?.hasAttribute('inert')).toBe(true);
    expect(region?.querySelector('button[role="combobox"]')?.textContent).toBe('');
    expect(container.textContent).toContain('Loading install methods');
  });

  it('does not wait for the flag on a self-hosted tenant', () => {
    state.saas = false;
    state.installerFile = 'loading';
    render();
    expect(container.textContent).not.toContain('Loading install methods');
    expect(installMethodTrigger().textContent).toBe('Script');
  });

  it('puts the installer panel, for the chosen customer and platform, where the command was', () => {
    state.installerFile = 'on';
    render();
    choose(openInstallMethods(), 'Installer File');
    expect(container.querySelector('[data-testid="installer-panel"]')?.textContent).toBe('panel org-1 Acme windows');
    expect(container.textContent).not.toContain('openframe-client install');
    expect(button('Copy Install Command')).toBeUndefined();
  });

  it('keeps Installer File, with the panel on the new platform, when the platform changes', async () => {
    state.installerFile = 'on';
    render();
    choose(openInstallMethods(), 'Installer File');
    await click('macOS');
    expect(installMethodTrigger().textContent).toBe('Installer File');
    expect(container.querySelector('[data-testid="installer-panel"]')?.textContent).toBe('panel org-1 Acme macos');
    await click('Windows');
    expect(container.querySelector('[data-testid="installer-panel"]')?.textContent).toBe('panel org-1 Acme windows');
  });

  it('keeps Remote Access Permission in the row, disabled at Customer Default, and gives the choice back with Script', () => {
    state.installerFile = 'on';
    state.approval = 'on';
    state.v2 = 'on';
    render();
    const row = remoteAccessTrigger().closest('.grid');
    const rowClass = row?.className;
    choose(openOptions(remoteAccessTrigger()), 'Notify Only');
    expect(remoteAccessTrigger().textContent).toBe('Notify Only');

    choose(openInstallMethods(), 'Installer File');
    expect(remoteAccessTrigger().disabled).toBe(true);
    expect(remoteAccessTrigger().textContent).toBe('Customer Default');
    expect(remoteAccessTrigger().closest('.grid')?.className).toBe(rowClass);

    choose(openInstallMethods(), 'Script');
    expect(remoteAccessTrigger().disabled).toBe(false);
    expect(remoteAccessTrigger().textContent).toBe('Notify Only');
  });
});

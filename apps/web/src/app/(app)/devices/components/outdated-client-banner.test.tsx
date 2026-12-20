/**
 * Pins the device page's outdated-client banner: shown only when the server flags the client
 * (`clientOutdated`; the threshold is the server's, never compared here), with an
 * install command for the device's own customer and platform that leaves out the viewer (a
 * re-install keeps who added the device), and copied with a fresh download id each time.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Device } from '../types/device.types';
import { MACHINE_ID_HEADER } from '../utils/device-command-utils';
import { OutdatedClientBanner } from './outdated-client-banner';

const { secret, toast, refetch } = vi.hoisted(() => ({
  secret: { initialKey: 'secret-1', error: null as string | null },
  toast: vi.fn<(options: Record<string, unknown>) => void>(),
  refetch: vi.fn(),
}));

vi.mock('../hooks/use-registration-secret', () => ({
  useRegistrationSecret: () => ({
    initialKey: secret.initialKey,
    isLoading: false,
    error: secret.error,
    refetch,
  }),
}));
vi.mock('../hooks/use-agent-log-key', () => ({ useAgentLogKey: () => undefined }));

type AuthSlice = { user: { id: string } };
vi.mock('@/stores', () => ({
  selectUser: (state: AuthSlice) => state.user,
  useAuthStore: (selector: (state: AuthSlice) => unknown) => selector({ user: { id: 'viewer-1' } }),
}));
vi.mock('@/lib/platform', () => ({ isAppShell: () => false }));
vi.mock('@/lib/runtime-config', () => ({ runtimeEnv: { tenantHostUrl: () => '' } }));

vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast, dismiss: vi.fn() }),
}));

function device(overrides: Partial<Device>): Device {
  return {
    id: 'node-1',
    machineId: 'm-1',
    hostname: 'workstation-23',
    nickname: null,
    organizationId: 'org-7',
    osType: 'WINDOWS',
    agentVersion: '1.5.2',
    clientOutdated: true,
    ...overrides,
  } as Device;
}

let root: Root | undefined;
let container: HTMLElement;
const writeText = vi.fn<(text: string) => Promise<void>>();

function render(value: Device) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root?.render(<OutdatedClientBanner device={value} />));
}

/** The command as the box draws it: the element whose own text is the whole command. */
/** The command a person reads: the loading box's held text (transparent, hidden from assistive technology) is not one. */
function shownCommand(): string {
  const box = [...container.querySelectorAll('*')].find(
    el =>
      el.childElementCount === 0 &&
      !el.closest('[aria-hidden="true"]') &&
      /^(Set-Location|cd ~)/.test(el.textContent ?? ''),
  );
  if (!box?.textContent) throw new Error(`no install command in: ${container.textContent}`);
  return box.textContent;
}

function machineIdOf(command: string): string {
  const match = command.match(new RegExp(`'${MACHINE_ID_HEADER}' = '([^']*)'`));
  if (!match) throw new Error(`no ${MACHINE_ID_HEADER} header in: ${command}`);
  return match[1];
}

function copyButton(): HTMLButtonElement {
  const button = [...container.querySelectorAll('button')].find(b => b.textContent?.includes('Copy Install Command'));
  if (!button) throw new Error('no Copy Install Command button');
  return button;
}

/** The copy icon in the command box's corner. */
function boxCopyButton(): HTMLButtonElement {
  const button = container.querySelector<HTMLButtonElement>('button[aria-label="Copy installation script"]');
  if (!button) throw new Error('no copy button in the command box');
  return button;
}

beforeEach(() => {
  secret.initialKey = 'secret-1';
  secret.error = null;
  writeText.mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
});

afterEach(() => {
  if (root) act(() => root?.unmount());
  root = undefined;
  document.body.innerHTML = '';
  vi.clearAllMocks();
});

describe('OutdatedClientBanner', () => {
  it("shows the banner and an install command for the device's customer, without the viewer", () => {
    render(device({}));
    expect(container.textContent).toContain('OpenFrame client is outdated');
    expect(container.textContent).toContain('OpenFrame Installation Script');
    const command = shownCommand();
    expect(command).toContain("& '.\\openframe-client.exe' install");
    expect(command).toContain('--initialKey secret-1 --orgId org-7');
    expect(command).not.toContain('--userId');
    expect(command).not.toContain('--tag');
  });

  it('builds the macOS command for a Mac', () => {
    render(device({ osType: 'MAC_OS' }));
    expect(shownCommand()).toContain('sudo ./openframe-client install');
  });

  // CU-17tkuw6f5up: the Windows command is PowerShell only, and pasted into CMD it fails.
  it('names PowerShell for the Windows command, and only for Windows', () => {
    render(device({}));
    expect(container.textContent).toContain('Run it in PowerShell as Local Administrator.');
    act(() => root?.unmount());
    root = undefined;
    render(device({ osType: 'MAC_OS' }));
    expect(container.textContent).not.toContain('PowerShell');
  });

  it('renders nothing for a client the server does not flag, a device without a customer or an archive record', () => {
    for (const value of [
      ...['ARCHIVED', 'DELETED', 'PENDING_DELETION', 'DECOMMISSIONED'].map(status => device({ status })),
      // The flag alone decides: an old version string the server does not flag is not outdated here.
      device({ clientOutdated: false, agentVersion: '1.5.2' }),
      device({ clientOutdated: undefined }),
      device({ organizationId: undefined }),
    ]) {
      render(value);
      expect(container.innerHTML).toBe('');
      act(() => root?.unmount());
      root = undefined;
    }
  });

  it.each([
    ['the Copy Install Command button', copyButton],
    ["the command box's copy icon", boxCopyButton],
  ])('%s copies the command on screen, then shows a fresh download id', async (_, button) => {
    render(device({}));
    const before = shownCommand();
    await act(async () => button().click());
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith(before);
    expect(machineIdOf(shownCommand())).not.toBe(machineIdOf(before));
  });

  it('draws the box as loading and refuses to copy before the install key arrives', async () => {
    secret.initialKey = '';
    render(device({}));
    expect(() => shownCommand()).toThrow();
    await act(async () => copyButton().click());
    expect(writeText).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Secret unavailable', description: 'Registration secret not loaded yet' }),
    );
  });

  it('says the install key could not be loaded in place of the command, refuses to copy, and asks for it again', async () => {
    secret.initialKey = '';
    secret.error = 'Request failed with status 503';
    render(device({}));
    // No command without its key, not even the box: a keyless command copies nothing that enrolls.
    expect(() => shownCommand()).toThrow();
    expect(container.querySelector('button[aria-label="Copy installation script"]')).toBeNull();
    expect(container.textContent).toContain('Registration secret could not be loaded.');
    await act(async () => copyButton().click());
    expect(writeText).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Secret unavailable', description: 'Registration secret could not be loaded' }),
    );
    const retry = [...container.querySelectorAll('button')].find(b => b.textContent === 'Try Again');
    await act(async () => retry?.click());
    expect(refetch).toHaveBeenCalledTimes(1);
  });
});

/**
 * Pins the client download step of the install and uninstall commands: every
 * platform variant fetches the bundle with the `x-machine-id` header, and the
 * id handed to it is a fresh v4 UUID each time.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AgentInstallRequest } from '@/lib/native-shell';
import {
  buildDoctorCommand,
  buildInstallCommand,
  type InstallCommandOptions,
  type InstallMethod,
  buildRegisterCommand,
  buildRemoteAccessModeArgs,
  buildUninstallCommand,
  installerPlatformOf,
  installMethodLabel,
  installMethodsForPlatform,
  isInstallMethodEnabled,
  isPackageManagerMethod,
  MACHINE_ID_HEADER,
  newDownloadMachineId,
  PACKAGE_MANAGER_METHODS,
} from './device-command-utils';

const BASE = 'https://tenant.example.com';
const MACHINE_ID = 'a1b2c3d4-0000-4000-8000-000000000001';
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const WINDOWS_DOWNLOAD =
  `Set-Location ~; Remove-Item -Path 'openframe-client.zip','openframe-client.exe' -Force -ErrorAction SilentlyContinue; ` +
  `try { Invoke-WebRequest -Uri '${BASE}/v0/api/assets/download?agent=client&platform=windows' -Headers @{ '${MACHINE_ID_HEADER}' = '${MACHINE_ID}' } -OutFile 'openframe-client.zip' -ErrorAction Stop; ` +
  `Expand-Archive -Path 'openframe-client.zip' -DestinationPath '.' -Force -ErrorAction Stop; ` +
  `if (-not (Test-Path '.\\openframe-client.exe')) { throw 'openframe-client.exe is missing from the download' } } ` +
  `catch { throw ('OpenFrame client download failed or was blocked, please retry. ' + $_.Exception.GetBaseException().Message) }`;

const MAC_DOWNLOAD =
  `cd ~ && rm -f openframe-client_macos.tar.gz openframe-client 2>/dev/null; ` +
  `curl -fL -H '${MACHINE_ID_HEADER}: ${MACHINE_ID}' -o openframe-client_macos.tar.gz '${BASE}/v0/api/assets/download?agent=client&platform=macos' && ` +
  `tar -xzf openframe-client_macos.tar.gz && sudo chmod +x ./openframe-client`;

describe('newDownloadMachineId', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns a v4 uuid that differs on every call', () => {
    const ids = Array.from({ length: 50 }, newDownloadMachineId);
    for (const id of ids) expect(id).toMatch(UUID_V4);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('still returns a v4 uuid where crypto.randomUUID is unavailable (insecure context)', () => {
    const real = globalThis.crypto;
    vi.stubGlobal('crypto', { getRandomValues: real.getRandomValues.bind(real) });
    expect(typeof globalThis.crypto.randomUUID).toBe('undefined');
    const ids = Array.from({ length: 50 }, newDownloadMachineId);
    for (const id of ids) expect(id).toMatch(UUID_V4);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('buildInstallCommand', () => {
  const common = {
    serverUrl: 'tenant.example.com',
    initialKey: 'secret-1',
    orgId: 'org-1',
    downloadBaseUrl: BASE,
    machineId: MACHINE_ID,
    userId: 'user-1',
  };
  const tail = 'install --serverUrl tenant.example.com --initialKey secret-1 --orgId org-1 --userId user-1';

  it('windows: downloads through Invoke-WebRequest with the machine-id header', () => {
    expect(buildInstallCommand({ ...common, platform: 'windows', additionalArgs: ['--tag "env=prod"'] })).toBe(
      `${WINDOWS_DOWNLOAD}; & '.\\openframe-client.exe' ${tail} --tag "env=prod"`,
    );
  });

  it('darwin: downloads through curl with the machine-id header', () => {
    expect(buildInstallCommand({ ...common, platform: 'darwin', additionalArgs: ["--tag 'env=prod'"] })).toBe(
      `${MAC_DOWNLOAD} && sudo ./openframe-client ${tail} --tag 'env=prod'`,
    );
  });

  it('linux: shares the macos bundle and the same header', () => {
    expect(buildInstallCommand({ ...common, platform: 'linux' })).toBe(
      `${MAC_DOWNLOAD} && sudo ./openframe-client ${tail}`,
    );
  });

  it('passes the log key right after the install key, and no flag without one', () => {
    const keyed =
      'install --serverUrl tenant.example.com --initialKey secret-1 --logKey log-1 --orgId org-1 --userId user-1';
    expect(buildInstallCommand({ ...common, platform: 'windows', logKey: 'log-1' })).toBe(
      `${WINDOWS_DOWNLOAD}; & '.\\openframe-client.exe' ${keyed}`,
    );
    expect(buildInstallCommand({ ...common, platform: 'darwin', logKey: 'log-1' })).toBe(
      `${MAC_DOWNLOAD} && sudo ./openframe-client ${keyed}`,
    );
    expect(buildInstallCommand({ ...common, platform: 'darwin', logKey: '' })).toBe(
      `${MAC_DOWNLOAD} && sudo ./openframe-client ${tail}`,
    );
  });

  it('stamps whatever id it is given, so two commands never share one by construction', () => {
    const a = buildInstallCommand({ ...common, platform: 'darwin', machineId: newDownloadMachineId() });
    const b = buildInstallCommand({ ...common, platform: 'darwin', machineId: newDownloadMachineId() });
    expect(a).not.toBe(b);
    expect(a).toMatch(new RegExp(`-H '${MACHINE_ID_HEADER}: [0-9a-f-]{36}'`));
  });
});

/**
 * A failed, blocked or corrupt download stops the Windows command with one
 * clear line, and nothing after the unpack runs (CU-17tkuw6e5x5). The text is
 * pinned above; these are the properties the text has to keep.
 */
describe('the Windows download stops on a failed download', () => {
  const windows = {
    install: buildInstallCommand({
      platform: 'windows',
      serverUrl: 'tenant.example.com',
      initialKey: 'secret-1',
      orgId: 'org-1',
      downloadBaseUrl: BASE,
      machineId: MACHINE_ID,
    }),
    uninstall: buildUninstallCommand({ platform: 'windows', downloadBaseUrl: BASE, machineId: MACHINE_ID }),
    doctor: buildDoctorCommand({ platform: 'windows', downloadBaseUrl: BASE, machineId: MACHINE_ID }),
  };

  it.each(Object.entries(windows))('%s: the download and the unpack each stop on their own error', (_, command) => {
    expect(command).toMatch(/Invoke-WebRequest [^;]* -ErrorAction Stop;/);
    expect(command).toMatch(/Expand-Archive [^;]* -ErrorAction Stop;/);
  });

  it.each(Object.entries(windows))('%s: the agent runs only after the guarded step', (_, command) => {
    const guardEnd = command.indexOf('+ $_.Exception.GetBaseException().Message) }');
    expect(guardEnd).toBeGreaterThan(command.indexOf('try {'));
    expect(command.indexOf("'.\\openframe-client.exe'", guardEnd)).toBeGreaterThan(guardEnd);
  });

  it.each(Object.entries(windows))(
    '%s: throws a clear message, never exits the window or changes its error preference',
    (_, command) => {
      expect(command).toContain("throw ('OpenFrame client download failed or was blocked, please retry. '");
      expect(command).not.toMatch(/\bexit\b/);
      expect(command).not.toContain('$ErrorActionPreference');
      expect(command).not.toContain('"');
    },
  );
});

describe('buildUninstallCommand', () => {
  it('sends the header on both platform variants', () => {
    expect(buildUninstallCommand({ platform: 'windows', downloadBaseUrl: BASE, machineId: MACHINE_ID })).toBe(
      `${WINDOWS_DOWNLOAD}; Start-Process -FilePath '.\\openframe-client.exe' -ArgumentList 'uninstall' -Verb RunAs -Wait`,
    );
    expect(buildUninstallCommand({ platform: 'darwin', downloadBaseUrl: BASE, machineId: MACHINE_ID })).toBe(
      `${MAC_DOWNLOAD} && sudo ./openframe-client uninstall`,
    );
  });
});

describe('buildDoctorCommand', () => {
  // CU-17tkuw6f2ab: the doctor command of Add device fetches the real client from the tenant, the same
  // download as the install command, instead of a placeholder address, and runs its health check.
  it('windows: downloads the client like the install command, then runs doctor from it', () => {
    expect(buildDoctorCommand({ platform: 'windows', downloadBaseUrl: BASE, machineId: MACHINE_ID })).toBe(
      `${WINDOWS_DOWNLOAD}; & '.\\openframe-client.exe' doctor`,
    );
  });

  it('darwin: downloads the client like the install command, then runs doctor under sudo', () => {
    expect(buildDoctorCommand({ platform: 'darwin', downloadBaseUrl: BASE, machineId: MACHINE_ID })).toBe(
      `${MAC_DOWNLOAD} && sudo ./openframe-client doctor`,
    );
  });

  it('linux: shares the macos bundle', () => {
    expect(buildDoctorCommand({ platform: 'linux', downloadBaseUrl: BASE, machineId: MACHINE_ID })).toBe(
      `${MAC_DOWNLOAD} && sudo ./openframe-client doctor`,
    );
  });
});

describe('install methods per platform', () => {
  it('offers the commands alone where installer files are not made', () => {
    expect(installMethodsForPlatform('windows')).toEqual(['script', 'winget', 'chocolatey']);
    expect(installMethodsForPlatform('darwin')).toEqual(['script', 'brew']);
    expect(installMethodsForPlatform('linux')).toEqual(['script']);
  });

  it('puts Installer File first on Windows and macOS, and never offers it on Linux', () => {
    expect(installMethodsForPlatform('windows', { installerFile: true })).toEqual([
      'installer',
      'script',
      'winget',
      'chocolatey',
    ]);
    expect(installMethodsForPlatform('darwin', { installerFile: true })).toEqual(['installer', 'script', 'brew']);
    expect(installMethodsForPlatform('linux', { installerFile: true })).toEqual(['script']);
    expect(installMethodLabel('installer')).toBe('Installer File');
    expect(isInstallMethodEnabled('installer')).toBe(true);
  });

  it('names the installer platform the endpoints take, and none for Linux', () => {
    expect(installerPlatformOf('windows')).toBe('windows');
    expect(installerPlatformOf('darwin')).toBe('macos');
    expect(installerPlatformOf('linux')).toBeNull();
  });

  it('tells the package manager methods from the script and the installer file', () => {
    const methods: InstallMethod[] = ['installer', 'script', 'winget', 'chocolatey', 'brew'];
    expect(methods.filter(isPackageManagerMethod)).toEqual(['winget', 'chocolatey', 'brew']);
  });
});

describe('package manager install methods', () => {
  it('offers every published method: the script, Winget, Chocolatey and Brew', () => {
    expect(isInstallMethodEnabled('script')).toBe(true);
    expect(isInstallMethodEnabled('winget')).toBe(true);
    expect(isInstallMethodEnabled('chocolatey')).toBe(true);
    expect(isInstallMethodEnabled('brew')).toBe(true);
  });

  it('installs the published packages under their published names', () => {
    // winget by the package's moniker, which the OpenFrame Console package will not match
    expect(PACKAGE_MANAGER_METHODS.winget.installCommand()).toBe('winget install openframe-client');
    expect(PACKAGE_MANAGER_METHODS.chocolatey.installCommand()).toBe('choco install openframe-client -y');
    expect(PACKAGE_MANAGER_METHODS.brew.installCommand()).toBe(
      'brew install --cask flamingo-stack/openframe/openframe-client',
    );
  });

  it("installs the environment's own Homebrew cask, read when the command is built", () => {
    vi.stubEnv('NEXT_PUBLIC_BREW_CASK', 'openframe-client@stage');
    expect(PACKAGE_MANAGER_METHODS.brew.installCommand()).toBe(
      'brew install --cask flamingo-stack/openframe/openframe-client@stage',
    );
    vi.unstubAllEnvs();
    expect(PACKAGE_MANAGER_METHODS.brew.installCommand()).toBe(
      'brew install --cask flamingo-stack/openframe/openframe-client',
    );
  });

  // The Windows install puts the agent's folder on the machine PATH only, which the PowerShell that ran step 1
  // never re-reads: step 2 calls the agent by its install path, so it runs in that same window.
  const WINDOWS_CLIENT = `& "$env:ProgramFiles\\OpenFrame\\bin\\openframe-client.exe"`;

  it('registers through the installed agent: by its install path on Windows, from PATH with sudo on macOS', () => {
    const options = { serverUrl: 'tenant.example.com', initialKey: 'key', orgId: 'org', userId: 'user' };
    const args = 'auth --serverUrl tenant.example.com --initialKey key --orgId org --userId user';
    expect(buildRegisterCommand({ platform: 'windows', ...options })).toBe(`${WINDOWS_CLIENT} ${args}`);
    expect(buildRegisterCommand({ platform: 'darwin', ...options })).toBe(`sudo openframe-client ${args}`);
  });

  it('registers with the log key right after the install key when the tenant has one', () => {
    const options = { serverUrl: 'tenant.example.com', initialKey: 'key', logKey: 'log', orgId: 'org', userId: 'user' };
    const args = 'auth --serverUrl tenant.example.com --initialKey key --logKey log --orgId org --userId user';
    expect(buildRegisterCommand({ platform: 'windows', ...options })).toBe(`${WINDOWS_CLIENT} ${args}`);
    expect(buildRegisterCommand({ platform: 'darwin', ...options })).toBe(`sudo openframe-client ${args}`);
  });

  it('keeps extra arguments after the registration values on both platforms', () => {
    const options = {
      serverUrl: 'tenant.example.com',
      initialKey: 'key',
      orgId: 'org',
      additionalArgs: ['--tag "env=prod"'],
    };
    const args = 'auth --serverUrl tenant.example.com --initialKey key --orgId org --tag "env=prod"';
    expect(buildRegisterCommand({ platform: 'windows', ...options })).toBe(`${WINDOWS_CLIENT} ${args}`);
    expect(buildRegisterCommand({ platform: 'darwin', ...options })).toBe(`sudo openframe-client ${args}`);
  });
});

describe('buildRemoteAccessModeArgs', () => {
  it("passes an explicit mode in the client's kebab-case", () => {
    expect(buildRemoteAccessModeArgs('APPROVAL_REQUIRED')).toEqual(['--remote-access-mode approval-required']);
    expect(buildRemoteAccessModeArgs('NOTIFY_ONLY')).toEqual(['--remote-access-mode notify-only']);
    expect(buildRemoteAccessModeArgs('SILENT_ACCESS')).toEqual(['--remote-access-mode silent-access']);
    expect(buildRemoteAccessModeArgs('DENY_ACCESS')).toEqual(['--remote-access-mode deny-access']);
  });

  it('adds nothing when the device follows its customer', () => {
    expect(buildRemoteAccessModeArgs(null)).toEqual([]);
    expect(buildRemoteAccessModeArgs(undefined)).toEqual([]);
  });
});

/**
 * The desktop shell writes this command itself instead of running one from the
 * page (`install_command` in installer.rs), and its own test reads the same file.
 * A change to the command here fails until the shell makes it too.
 */
describe('the command the desktop shell runs', () => {
  const { cases } = JSON.parse(
    readFileSync(resolve(import.meta.dirname, '../../../../../../desktop/src-tauri/src/install-command.json'), 'utf8'),
  ) as {
    cases: (Pick<InstallCommandOptions, 'serverUrl' | 'downloadBaseUrl' | 'machineId'> & {
      name: string;
      request: AgentInstallRequest;
      commands: Record<'darwin' | 'windows', string>;
    })[];
  };

  describe.each(cases)('with $name', ({ serverUrl, downloadBaseUrl, machineId, request, commands }) => {
    it.each(['darwin', 'windows'] as const)('is the one offered for copying on %s', platform => {
      expect(buildInstallCommand({ serverUrl, downloadBaseUrl, machineId, ...request, platform })).toBe(
        commands[platform],
      );
    });
  });
});

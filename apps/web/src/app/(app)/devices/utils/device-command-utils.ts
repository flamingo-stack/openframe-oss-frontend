/**
 * Device Command Utilities
 * Unified logic for building device installation and uninstallation commands
 */

import type { OSPlatformId } from '@flamingo-stack/openframe-frontend-core/utils';
import { runtimeEnv } from '@/lib/runtime-config';
import type { RemoteAccessMode } from '../types/remote-access';

const ASSETS_DOWNLOAD_PATH = '/v0/api/assets/download';

/**
 * Sent with every client download so each one is identifiable on the
 * gateway side. The value is a fresh UUID per handed-out command, never a
 * constant: see `newDownloadMachineId` and `useInstallCommand`.
 */
export const MACHINE_ID_HEADER = 'x-machine-id';

/**
 * Fresh, random id for one download command. A v4 UUID - the same shape the
 * agent uses for its own machine id - and only hex plus dashes, so it is safe
 * inside the single-quoted header value on both shells.
 *
 * `crypto.randomUUID` is only defined in secure contexts; the manual v4 path
 * covers an origin that is not one (a plain-http self-hosted console).
 */
export function newDownloadMachineId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Origin the downloads live on (the agent assets, the installer files): the
 * tenant gateway this bundle talks to (`NEXT_PUBLIC_TENANT_HOST_URL`, backed
 * by the host a native shell learned at login), without a trailing slash.
 * When unset the browser origin fronts the same gateway.
 * '' during prerender — the hydrated client corrects it, which is why
 * `use-install-command` reads this through its store.
 */
export function assetsDownloadBase(): string {
  const tenantHost = runtimeEnv.tenantHostUrl();
  if (tenantHost) return tenantHost.replace(/\/+$/, '');
  return typeof window !== 'undefined' ? window.location.origin : '';
}

/**
 * The endpoint publishes exactly two bundles, so every non-Windows platform
 * (darwin and linux alike) downloads the macos one. No version in the URL —
 * the endpoint always redirects to the latest release.
 */
export function buildAssetsDownloadUrl(baseUrl: string, platform: OSPlatformId): string {
  const assetPlatform = platform === 'windows' ? 'windows' : 'macos';
  return `${baseUrl}${ASSETS_DOWNLOAD_PATH}?agent=client&platform=${assetPlatform}`;
}

/**
 * The download-and-unpack step shared by the install and uninstall commands:
 * fetch the bundle for `platform` from `downloadBaseUrl` with the machine-id
 * header, and leave an executable `openframe-client` in the home directory.
 * The command-specific tail (`install …` / `uninstall`) is appended by the
 * caller.
 *
 * Windows statements are joined by `;`, which runs the next one whatever
 * happened, so the download and unpack stop the command themselves: a failed,
 * blocked or corrupt download ends it with one clear line instead of the
 * tail's "not recognized as the name of a cmdlet" (CU-17tkuw6e5x5).
 * - `-ErrorAction Stop` on each cmdlet, never a global
 *   `$ErrorActionPreference`: that would outlive the command in the person's
 *   own window, and Windows PowerShell 5.1 turns a native program's stderr
 *   into a terminating error under it.
 * - `throw`, never `exit`: `exit` closes the window the command was pasted
 *   into, message and all. The desktop shell's script catches the throw and
 *   exits 1 (`windows_script_body` in installer.rs).
 * - `$_.Exception.GetBaseException().Message`, not `$_`: for an HTTP error
 *   the record's text is the response body, a whole HTML page when an edge or
 *   a proxy blocks it. The base exception, because Expand-Archive on
 *   PowerShell 7 leaves its own message empty and keeps the reason ("End of
 *   Central Directory record could not be found.") in an inner one.
 * - Only single quotes, like the rest of the command.
 */
function buildDownloadStep(platform: OSPlatformId, downloadBaseUrl: string, machineId: string): string {
  const url = buildAssetsDownloadUrl(downloadBaseUrl, platform);

  if (platform === 'windows') {
    return `Set-Location ~; Remove-Item -Path 'openframe-client.zip','openframe-client.exe' -Force -ErrorAction SilentlyContinue; try { Invoke-WebRequest -Uri '${url}' -Headers @{ '${MACHINE_ID_HEADER}' = '${machineId}' } -OutFile 'openframe-client.zip' -ErrorAction Stop; Expand-Archive -Path 'openframe-client.zip' -DestinationPath '.' -Force -ErrorAction Stop; if (-not (Test-Path '.\\openframe-client.exe')) { throw 'openframe-client.exe is missing from the download' } } catch { throw ('OpenFrame client download failed or was blocked, please retry. ' + $_.Exception.GetBaseException().Message) }`;
  }

  // macOS / darwin (and linux - same bundle, see buildAssetsDownloadUrl)
  return `cd ~ && rm -f openframe-client_macos.tar.gz openframe-client 2>/dev/null; curl -fL -H '${MACHINE_ID_HEADER}: ${machineId}' -o openframe-client_macos.tar.gz '${url}' && tar -xzf openframe-client_macos.tar.gz && sudo chmod +x ./openframe-client`;
}

/** The client's `--remote-access-mode` values: clap's kebab-case of the mode, upper case is rejected. */
const REMOTE_ACCESS_MODE_ARG: Record<RemoteAccessMode, string> = {
  APPROVAL_REQUIRED: 'approval-required',
  NOTIFY_ONLY: 'notify-only',
  SILENT_ACCESS: 'silent-access',
  DENY_ACCESS: 'deny-access',
};

/**
 * The install/register argument that sets the device's own remote access
 * mode once it registers. No mode (Customer Default) adds nothing: the device
 * follows its customer, exactly as a command without the flag always did.
 */
export function buildRemoteAccessModeArgs(mode: RemoteAccessMode | null | undefined): string[] {
  return mode ? [`--remote-access-mode ${REMOTE_ACCESS_MODE_ARG[mode]}`] : [];
}

/**
 * The install key, then the logs-stream key when the tenant has one. No key,
 * no flag: the device then streams logs with the install key until it fetches
 * the log key itself after registering.
 */
function buildKeyArgs(initialKey: string, logKey: string | undefined): string {
  const logKeyArg = logKey ? ` --logKey ${logKey}` : '';
  return `--initialKey ${initialKey}${logKeyArg}`;
}

export interface InstallCommandOptions {
  platform: OSPlatformId;
  serverUrl: string;
  initialKey: string;
  /** Key for the device's logs stream; see `useAgentLogKey`. */
  logKey?: string;
  orgId: string;
  downloadBaseUrl: string;
  /** Value of the download's machine-id header; see `newDownloadMachineId`. */
  machineId: string;
  userId?: string;
  additionalArgs?: string[];
}

/**
 * Build the device installation command
 */
export function buildInstallCommand(options: InstallCommandOptions): string {
  const {
    platform,
    serverUrl,
    initialKey,
    logKey,
    orgId,
    downloadBaseUrl,
    machineId,
    userId,
    additionalArgs = [],
  } = options;

  const userArg = userId ? ` --userId ${userId}` : '';
  const baseArgs = `install --serverUrl ${serverUrl} ${buildKeyArgs(initialKey, logKey)} --orgId ${orgId}${userArg}`;
  const extras = additionalArgs.length ? ' ' + additionalArgs.join(' ') : '';
  const download = buildDownloadStep(platform, downloadBaseUrl, machineId);

  if (platform === 'windows') {
    return `${download}; & '.\\openframe-client.exe' ${baseArgs}${extras}`;
  }

  // macOS / darwin
  return `${download} && sudo ./openframe-client ${baseArgs}${extras}`;
}

/**
 * How New Device adds a device. `installer` is a file per customer (Download Installer, Send to Client) rather than a
 * command, offered only where the backend makes those files: see `installMethodsForPlatform`.
 */
export type InstallMethod = 'installer' | 'script' | 'winget' | 'chocolatey' | 'brew';

/** The methods that install through a package manager, each with its own install command. */
export type PackageManagerInstallMethod = Exclude<InstallMethod, 'installer' | 'script'>;

interface PackageManagerMethod {
  /** Option label in the Install Method dropdown */
  label: string;
  /** Title above the step-1 command block */
  commandTitle: string;
  /** Step 1: install the agent through the package manager. Read on use: Brew's comes from the runtime env. */
  installCommand: () => string;
}

/** Package names/commands come from DevOps packaging and may change before release. */
export const PACKAGE_MANAGER_METHODS: Record<PackageManagerInstallMethod, PackageManagerMethod> = {
  winget: {
    label: 'Winget',
    commandTitle: 'Winget Install Command',
    // The package's moniker: a bare `openframe` would also match the Console once it is in winget
    installCommand: () => 'winget install openframe-client',
  },
  chocolatey: {
    label: 'Chocolatey',
    commandTitle: 'Chocolatey Install Command',
    installCommand: () => 'choco install openframe-client -y',
  },
  brew: {
    label: 'Brew',
    commandTitle: 'Brew Install Command',
    // One cask per environment in the tap, so a dev/stage device installs its own build
    installCommand: () => `brew install --cask flamingo-stack/openframe/${runtimeEnv.brewCask()}`,
  },
};

export function isPackageManagerMethod(method: InstallMethod): method is PackageManagerInstallMethod {
  return Object.hasOwn(PACKAGE_MANAGER_METHODS, method);
}

export function installMethodLabel(method: InstallMethod): string {
  if (method === 'installer') return 'Installer File';
  return method === 'script' ? 'Script' : PACKAGE_MANAGER_METHODS[method].label;
}

/** Methods whose package is published; the rest are pending DevOps publishing. */
const ENABLED_INSTALL_METHODS: ReadonlySet<InstallMethod> = new Set([
  'installer',
  'script',
  'winget',
  'chocolatey',
  'brew',
]);

/**
 * A method whose package is not live yet is shown disabled in the Install
 * Method dropdown until it ships.
 */
export function isInstallMethodEnabled(method: InstallMethod): boolean {
  return ENABLED_INSTALL_METHODS.has(method);
}

/**
 * The Install Method choices for a platform, in the dropdown's order. `installerFile`: the tenant can make installer
 * files (a SaaS tenant with the `installer-file` flag on); they exist for Windows and macOS only, and come first.
 */
export function installMethodsForPlatform(
  platform: OSPlatformId,
  { installerFile = false }: { installerFile?: boolean } = {},
): InstallMethod[] {
  const installer: InstallMethod[] = installerFile ? ['installer'] : [];
  if (platform === 'windows') return [...installer, 'script', 'winget', 'chocolatey'];
  if (platform === 'darwin') return [...installer, 'script', 'brew'];
  return ['script'];
}

/** The platform names the installer endpoints take. */
export type InstallerPlatform = 'windows' | 'macos';

/** The installer file a device platform runs, or null where there is none (Linux). */
export function installerPlatformOf(platform: OSPlatformId): InstallerPlatform | null {
  if (platform === 'windows') return 'windows';
  if (platform === 'darwin') return 'macos';
  return null;
}

export interface RegisterCommandOptions {
  platform: OSPlatformId;
  serverUrl: string;
  initialKey: string;
  /** Key for the device's logs stream; see `useAgentLogKey`. */
  logKey?: string;
  orgId: string;
  userId?: string;
  additionalArgs?: string[];
}

/**
 * Where `openframe-client install` puts the agent on Windows (`%ProgramFiles%\OpenFrame\bin`). The install adds
 * that folder to the machine PATH only, which a PowerShell already open never re-reads, so step 2 calls the agent
 * by this path: it then works in the window that ran step 1 and in the one-paste copy of both steps.
 */
const WINDOWS_INSTALLED_CLIENT = '"$env:ProgramFiles\\OpenFrame\\bin\\openframe-client.exe"';

/** Step 2 after a package-manager install: enroll the already-installed agent. */
export function buildRegisterCommand(options: RegisterCommandOptions): string {
  const { platform, serverUrl, initialKey, logKey, orgId, userId, additionalArgs = [] } = options;

  const userArg = userId ? ` --userId ${userId}` : '';
  const extras = additionalArgs.length ? ' ' + additionalArgs.join(' ') : '';
  const args = `auth --serverUrl ${serverUrl} ${buildKeyArgs(initialKey, logKey)} --orgId ${orgId}${userArg}${extras}`;
  return platform === 'windows' ? `& ${WINDOWS_INSTALLED_CLIENT} ${args}` : `sudo openframe-client ${args}`;
}

export interface UninstallCommandOptions {
  platform: OSPlatformId;
  downloadBaseUrl: string;
  /** Value of the download's machine-id header; see `newDownloadMachineId`. */
  machineId: string;
}

/**
 * Build the device uninstallation command
 */
export function buildUninstallCommand(options: UninstallCommandOptions): string {
  const { platform, downloadBaseUrl, machineId } = options;
  const download = buildDownloadStep(platform, downloadBaseUrl, machineId);

  if (platform === 'windows') {
    return `${download}; Start-Process -FilePath '.\\openframe-client.exe' -ArgumentList 'uninstall' -Verb RunAs -Wait`;
  }

  // macOS / darwin
  return `${download} && sudo ./openframe-client uninstall`;
}

export interface DoctorCommandOptions {
  platform: OSPlatformId;
  downloadBaseUrl: string;
  /** Value of the download's machine-id header; see `newDownloadMachineId`. */
  machineId: string;
}

/**
 * The doctor command of Add device's "Device not appearing or stuck pending?":
 * fetch the client exactly as the install command does, then run its health
 * check. `doctor` stops at its first check without admin rights, so macOS runs
 * it under sudo like `install`; on Windows the window is already the
 * administrator PowerShell the install instructions ask for.
 */
export function buildDoctorCommand(options: DoctorCommandOptions): string {
  const { platform, downloadBaseUrl, machineId } = options;
  const download = buildDownloadStep(platform, downloadBaseUrl, machineId);

  if (platform === 'windows') {
    return `${download}; & '.\\openframe-client.exe' doctor`;
  }

  // macOS / darwin (and linux - same bundle, see buildAssetsDownloadUrl)
  return `${download} && sudo ./openframe-client doctor`;
}

/**
 * Normalize OS type from various device fields to OSPlatformId
 */
export function normalizeDevicePlatform(platform?: string, osType?: string, operatingSystem?: string): OSPlatformId {
  const osValue = (platform || osType || operatingSystem || '').toLowerCase();

  if (osValue.includes('windows') || osValue === 'win' || osValue === 'win32' || osValue === 'win64') {
    return 'windows';
  }

  if (osValue.includes('darwin') || osValue.includes('mac') || osValue.includes('osx')) {
    return 'darwin';
  }

  if (
    osValue.includes('linux') ||
    osValue.includes('ubuntu') ||
    osValue.includes('debian') ||
    osValue.includes('centos') ||
    osValue.includes('redhat') ||
    osValue.includes('fedora')
  ) {
    return 'linux';
  }

  // Default to darwin if unknown
  return 'darwin';
}

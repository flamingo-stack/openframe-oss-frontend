# Command And Installer Construction

The Command And Installer Construction module centralizes the commands and installation-method metadata used by the device onboarding experience. It converts tenant, device, platform, credential, and remote-access settings into copyable shell commands for installing, registering, diagnosing, and uninstalling the OpenFrame client.

The module is implemented in `apps/web/src/app/(app)/devices/utils/device-command-utils.ts`. It is a utility layer: it does not execute commands, download files, or call the backend itself. The caller supplies the command inputs and presents the resulting strings to an operator or passes them to the appropriate installer workflow.

## Responsibilities

The module has five closely related responsibilities:

- Resolve the gateway origin and construct the latest-client asset URL.
- Generate a per-command machine identifier for download attribution.
- Build platform-specific download and extraction steps.
- Assemble install, register, uninstall, and diagnostic commands.
- Describe which installation methods are available for each operating system.

It also normalizes operating-system values received from device records and maps remote-access policy values to the command-line spelling expected by the client.

## Module Boundaries

The module constructs strings and exposes types and predicates. Execution remains outside the module.

```mermaid
flowchart LR
    Caller["Device onboarding caller"] --> Inputs["Command options and platform data"]
    Inputs --> Builder["Command And Installer Construction"]
    Builder --> Command["Copyable shell command"]
    Command --> Operator["Operator or installer workflow"]
    Builder --> Metadata["Installation method metadata"]
    Metadata --> Selector["Install method selector"]
```

The module depends on three inputs from surrounding code:

| Dependency | Role | Use In This Module |
| --- | --- | --- |
| `OSPlatformId` from `@flamingo-stack/openframe-frontend-core/utils` | Canonical platform union | Selects Windows, macOS, or Linux behavior. |
| `runtimeEnv` from `@/lib/runtime-config` | Runtime tenant and packaging configuration | Supplies the tenant host URL and Brew cask name. |
| `RemoteAccessMode` from the device types | Remote-access policy union | Maps policy values to client command-line arguments. |

The module uses the browser origin as a fallback when the tenant host is not configured. During server-side rendering, the origin fallback is an empty string until the hydrated client can resolve `window.location.origin`.

## Architecture Overview

The implementation is organized around a shared download step and command-specific tails. This keeps installation, uninstallation, and diagnostics aligned on the same asset source, attribution header, extraction behavior, and platform rules.

```mermaid
flowchart TD
    Platform["OS platform"] --> PlatformNormalization["normalizeDevicePlatform"]
    PlatformNormalization --> DownloadUrl["buildAssetsDownloadUrl"]
    DownloadBase["assetsDownloadBase"] --> DownloadUrl
    MachineId["newDownloadMachineId"] --> DownloadStep["buildDownloadStep"]
    DownloadUrl --> DownloadStep
    DownloadStep --> Install["buildInstallCommand"]
    DownloadStep --> Uninstall["buildUninstallCommand"]
    DownloadStep --> Doctor["buildDoctorCommand"]
    InstallArgs["Keys, tenant, user, and extras"] --> Install
    RegisterArgs["Keys, tenant, user, and extras"] --> Register["buildRegisterCommand"]
    InstallMethodData["Install method metadata"] --> MethodChoices["installMethodsForPlatform"]
    Mode["Remote access mode"] --> ModeArgs["buildRemoteAccessModeArgs"]
    ModeArgs --> InstallArgs
```

## Platform Model

The module treats the canonical platform identifiers as follows:

| Input platform | Asset platform | Shell family | Client invocation |
| --- | --- | --- | --- |
| `windows` | `windows` | PowerShell | `openframe-client.exe` |
| `darwin` | `macos` | POSIX shell | `./openframe-client` or `openframe-client` |
| `linux` | `macos` bundle | POSIX shell | `./openframe-client` or `openframe-client` |

The asset endpoint publishes two bundles. Consequently, both macOS and Linux use the `macos` asset selector even though their normalized platform identifiers remain distinct. Linux has no installer-file option and uses the script method only.

Unknown platform text is normalized to `darwin`. This default preserves the historical macOS behavior, but callers that need strict platform validation should validate before invoking the builders.

## Download Origin And URL Construction

### Download Origin

`assetsDownloadBase()` chooses the origin in this order:

1. Read `runtimeEnv.tenantHostUrl()`.
2. If configured, remove trailing slashes and return the result.
3. Otherwise, return `window.location.origin` in a browser.
4. Return an empty string during prerendering when `window` is unavailable.

The function intentionally returns an origin without a trailing slash because the asset path begins with `/v0/api/assets/download`.

### Asset URL

`buildAssetsDownloadUrl(baseUrl, platform)` creates a URL with the following shape:

```text
{baseUrl}/v0/api/assets/download?agent=client&platform={windows-or-macos}
```

The endpoint does not include a version. It is expected to redirect to the latest available release. Windows selects `platform=windows`; every other canonical platform selects `platform=macos`.

### Machine Identification

`newDownloadMachineId()` creates a fresh version-four UUID for each handed-out download command. It uses `crypto.randomUUID()` when available and a `crypto.getRandomValues()` fallback for non-secure origins. The generated value is placed in the `x-machine-id` request header so the gateway can identify an individual client download.

The fallback sets the UUID version and variant bits explicitly, then formats the bytes as the standard five-group hexadecimal UUID string. It does not use a constant identifier, which prevents separate command handouts from being conflated.

## Shared Download Step

`buildDownloadStep()` is private, but it is the central implementation detail for three public command builders. It downloads and unpacks the client into the operator's home directory, leaving an executable named `openframe-client` on POSIX systems or `openframe-client.exe` on Windows.

### Windows Behavior

The generated PowerShell statement:

1. Changes to the home directory.
2. Removes stale ZIP and executable files, ignoring removal errors.
3. Calls `Invoke-WebRequest` with the machine identifier header.
4. Stops on request errors with `-ErrorAction Stop`.
5. Expands the ZIP archive into the home directory.
6. Verifies that `openframe-client.exe` exists.
7. Throws a concise error that includes the base exception message when download or extraction fails.

Statements are joined with semicolons, but the `try` block throws on failures before a command tail can run. The implementation uses `throw` rather than `exit` so a pasted command does not close the operator's PowerShell window. It also scopes `-ErrorAction Stop` to individual cmdlets rather than changing the user's global error preference.

### macOS And Linux Behavior

The generated POSIX statement:

1. Changes to the home directory.
2. Removes an old archive and executable.
3. Uses `curl -fL` to follow redirects and fail on HTTP errors.
4. Sends the machine identifier in the `x-machine-id` header.
5. Writes `openframe-client_macos.tar.gz`.
6. Extracts the archive with `tar -xzf`.
7. Marks the extracted client executable with `sudo chmod +x`.

The `&&` chain prevents extraction or execution when an earlier step fails.

## Command Builders

### Install Command

`buildInstallCommand(options)` creates a complete first-install command. The required `InstallCommandOptions` fields are:

| Field | Purpose |
| --- | --- |
| `platform` | Selects the shell, bundle, and executable syntax. |
| `serverUrl` | Server endpoint passed to the client. |
| `initialKey` | Enrollment key passed to the client. |
| `orgId` | Organization used during enrollment. |
| `downloadBaseUrl` | Origin used for the asset download. |
| `machineId` | Per-command download attribution value. |

Optional fields are `logKey`, `userId`, and `additionalArgs`. When present, `logKey` is emitted as `--logKey`, `userId` as `--userId`, and each additional argument is appended in order.

The client argument shape is:

```text
install --serverUrl {serverUrl} --initialKey {initialKey} [--logKey {logKey}] --orgId {orgId} [--userId {userId}] [additional arguments]
```

On Windows, the downloaded executable is invoked with `& '.\\openframe-client.exe'`. On macOS and Linux, it is invoked with `sudo ./openframe-client`.

### Register Command

`buildRegisterCommand(options)` creates the second step for package-manager installation. Unlike the install command, it does not download a client. It authenticates an already-installed client using the `auth` subcommand.

On Windows, the command uses the absolute installation location:

```text
& "$env:ProgramFiles\\OpenFrame\\bin\\openframe-client.exe" auth ...
```

This is necessary because an already-open PowerShell session does not reread the machine `PATH` after installation. On POSIX systems, the command invokes `sudo openframe-client auth ...`.

The `RegisterCommandOptions` fields mirror the enrollment fields in `InstallCommandOptions`, except that no download origin or machine identifier is required.

### Uninstall Command

`buildUninstallCommand(options)` reuses the shared download and extraction step, then runs the client uninstall operation. Windows starts the executable with `Start-Process`, requests elevation with `-Verb RunAs`, and waits for completion. POSIX systems run `sudo ./openframe-client uninstall`.

This design means uninstall uses a freshly downloaded client rather than relying on a possibly missing or outdated installed binary.

### Doctor Command

`buildDoctorCommand(options)` downloads the client using the same attribution and extraction logic, then runs `doctor`. Windows invokes the executable in the current administrator PowerShell. macOS and Linux use `sudo ./openframe-client doctor` because the health check stops at its first privileged check without administrator rights.

The command is intended for the add-device recovery path when a device does not appear or remains pending.

## Enrollment Arguments

### Initial And Log Keys

`buildKeyArgs()` always emits `--initialKey` with the enrollment key. If a log-stream key exists, it adds `--logKey`. If no log key is supplied, the device initially uses the install key for log streaming and can fetch its dedicated log key after registration.

### Remote-Access Mode

`buildRemoteAccessModeArgs()` converts the typed remote-access policy to the client's kebab-case argument:

| Remote-access mode | Client argument |
| --- | --- |
| `APPROVAL_REQUIRED` | `--remote-access-mode approval-required` |
| `NOTIFY_ONLY` | `--remote-access-mode notify-only` |
| `SILENT_ACCESS` | `--remote-access-mode silent-access` |
| `DENY_ACCESS` | `--remote-access-mode deny-access` |

A null or undefined mode produces no argument. That represents customer default behavior rather than an explicit override.

## Installation Method Metadata

The module separates the install-method choice from the command that follows it.

### Supported Methods

`InstallMethod` can be `installer`, `script`, `winget`, `chocolatey`, or `brew`. Package-manager methods are represented by `PackageManagerMethod` records containing a dropdown label, a command title, and a lazy `installCommand()` function.

| Method | Platform | Display label | Generated package command |
| --- | --- | --- | --- |
| `installer` | Windows and macOS when enabled | Installer File | Supplied installer file, not generated here |
| `script` | Windows, macOS, and Linux | Script | Built by the command builders |
| `winget` | Windows | Winget | `winget install openframe-client` |
| `chocolatey` | Windows | Chocolatey | `choco install openframe-client -y` |
| `brew` | macOS | Brew | `brew install --cask flamingo-stack/openframe/{runtime cask}` |

`PACKAGE_MANAGER_METHODS` is the source of package-manager labels, titles, and commands. The Brew command reads the cask name at call time from `runtimeEnv.brewCask()`, allowing the environment to select the appropriate development, staging, or production package.

### Method Selection By Platform

`installMethodsForPlatform(platform, { installerFile })` preserves the dropdown order:

- Windows: optional installer file, script, Winget, then Chocolatey.
- macOS: optional installer file, script, then Brew.
- Linux: script only.

The installer-file option defaults to false and is only included when the tenant can create customer-specific installer files. `installerPlatformOf()` returns `windows` for Windows, `macos` for macOS, and `null` for Linux, matching the availability of file-based installers.

`isPackageManagerMethod()` safely narrows an `InstallMethod` to the package-manager method union. `installMethodLabel()` returns `Installer File` and `Script` for their special cases and otherwise reads the package-manager label. `isInstallMethodEnabled()` checks the currently enabled set, allowing future methods to remain visible but disabled until their packages are published.

## End-To-End Process Flows

### Script Installation

```mermaid
sequenceDiagram
    participant Operator
    participant Console
    participant Gateway
    participant Client
    Operator->>Console: Select platform and installation settings
    Console->>Console: Generate machine id
    Console->>Console: Build download and install command
    Console-->>Operator: Display copyable command
    Operator->>Gateway: Run download request with x-machine-id
    Gateway-->>Operator: Redirect to latest client bundle
    Operator->>Operator: Extract client and apply executable permissions
    Operator->>Client: Run install with server, keys, and organization
    Client-->>Gateway: Register device
```

### Package-Manager Installation

```mermaid
flowchart TD
    SelectMethod["Select package manager"] --> PackageCommand["Run package install command"]
    PackageCommand --> Installed["Client installed in standard location"]
    Installed --> RegisterCommand["Build register command"]
    RegisterCommand --> Auth["Run client auth command"]
    Auth --> Registered["Device enrolled"]
```

### Recovery With Doctor

```mermaid
flowchart TD
    Pending["Device missing or pending"] --> BuildDoctor["Build doctor command"]
    BuildDoctor --> Download["Download latest client bundle"]
    Download --> HealthCheck["Run client doctor"]
    HealthCheck --> Diagnose["Expose health-check result"]
```

## Data And Error Handling

The primary data flow is pure string assembly:

```mermaid
flowchart LR
    Tenant["Tenant runtime configuration"] --> Origin["Download base URL"]
    Device["Device and organization data"] --> Options["Command options"]
    Policy["Remote-access policy"] --> PolicyArgs["CLI policy argument"]
    Origin --> Download["Download step"]
    Options --> Download
    PolicyArgs --> Install["Install command"]
    Download --> Install
    Download --> Uninstall["Uninstall command"]
    Download --> Doctor["Doctor command"]
```

The builders do not catch errors because they do not perform I/O. Runtime command failures are handled by the generated shell statements:

- PowerShell uses terminating errors, archive validation, and `throw`.
- POSIX shell uses `curl -fL` and `&&` short-circuiting.
- The download URL and machine identifier are included in generated commands, so the caller should obtain them from trusted application state.

Because command values are interpolated into shell strings, callers should not pass untrusted, unescaped values as `serverUrl`, keys, organization IDs, user IDs, or `additionalArgs`. The module assumes these values have already been validated for the target command context.

## Public API Summary

| Export | Kind | Purpose |
| --- | --- | --- |
| `MACHINE_ID_HEADER` | Constant | Header name used for download attribution. |
| `newDownloadMachineId` | Function | Generates a fresh UUID-shaped download identifier. |
| `assetsDownloadBase` | Function | Resolves the tenant or browser download origin. |
| `buildAssetsDownloadUrl` | Function | Builds the latest asset endpoint URL. |
| `buildRemoteAccessModeArgs` | Function | Maps remote-access policy to CLI arguments. |
| `buildInstallCommand` | Function | Builds a complete script-based installation command. |
| `buildRegisterCommand` | Function | Builds package-manager enrollment command. |
| `buildUninstallCommand` | Function | Builds an elevated uninstall command. |
| `buildDoctorCommand` | Function | Builds an elevated diagnostic command. |
| `PACKAGE_MANAGER_METHODS` | Constant | Package-manager labels, titles, and commands. |
| `isPackageManagerMethod` | Function | Type guard for package-manager methods. |
| `installMethodLabel` | Function | Returns the UI label for an install method. |
| `isInstallMethodEnabled` | Function | Reports whether a method's package is currently live. |
| `installMethodsForPlatform` | Function | Returns ordered method choices for a platform. |
| `installerPlatformOf` | Function | Maps a device platform to an installer endpoint platform. |
| `normalizeDevicePlatform` | Function | Converts varied OS text to `OSPlatformId`. |

## Maintenance Considerations

- Keep asset naming synchronized with the gateway endpoint, especially the two-bundle Windows versus macOS contract.
- Keep `REMOTE_ACCESS_MODE_ARG` synchronized with the client's Clap argument values; uppercase values are intentionally not emitted.
- Preserve the Windows absolute executable path in registration commands unless the installer's PATH-refresh behavior changes.
- Treat package-manager strings as release-sensitive packaging contracts. Their comments explicitly identify that DevOps packaging may change before release.
- Preserve per-command machine identifiers so download attribution remains one-to-one with handed-out commands.
- When adding a new platform, update normalization, asset selection, shell download behavior, command invocation, install-method selection, and installer-platform mapping together.
- When adding a new install method, update the `InstallMethod` union, package-manager metadata if applicable, enabled-method set, platform choices, and UI handling that consumes the metadata.

## Source Reference

Implementation source: `apps/web/src/app/(app)/devices/utils/device-command-utils.ts`.

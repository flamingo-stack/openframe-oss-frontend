# Command And Installer Construction

## Purpose

This utility builds copyable commands for installing, registering, diagnosing, and uninstalling the OpenFrame client. It assembles strings only; it does not execute downloads or commands.

## Platform Behavior

Windows uses PowerShell, ZIP extraction, `openframe-client.exe`, and an elevated uninstall process. macOS and Linux use the macOS asset bundle, POSIX shell commands, `tar`, and `./openframe-client`. Unknown platform text normalizes to Darwin. The asset endpoint maps every non-Windows platform to `platform=macos`.

`assetsDownloadBase` prefers the tenant host from runtime configuration and otherwise uses the browser origin. `newDownloadMachineId` creates a fresh UUID for the `x-machine-id` download header.

## Builders

- `buildInstallCommand` downloads the client and invokes `install` with server URL, initial key, optional log key, organization, user, remote-access mode, and extra arguments.
- `buildRegisterCommand` runs `auth` against an already package-manager-installed client.
- `buildUninstallCommand` downloads the latest client and invokes `uninstall`.
- `buildDoctorCommand` downloads the same client and invokes `doctor` for pending or missing devices.
- `installMethodsForPlatform` returns ordered installer, script, Winget, Chocolatey, or Brew choices according to platform and tenant capability.

Remote-access values are mapped to kebab-case CLI values. Package-manager commands are Winget, Chocolatey, and environment-selected Brew casks.

## Flow

```mermaid
flowchart LR
    Runtime["Tenant runtime configuration"] --> Origin["Download origin"]
    Platform["Platform"] --> Download["Download and extract step"]
    Origin --> Download
    Machine["Machine UUID"] --> Download
    Download --> Install["Install command"]
    Download --> Uninstall["Uninstall command"]
    Download --> Doctor["Doctor command"]
    Enrollment["Keys and organization"] --> Install
    Enrollment --> Register["Register command"]
```

## Safety Properties

Windows uses scoped `-ErrorAction Stop` and `throw` so a pasted command reports failure without closing the shell. POSIX commands use `curl -fL` and `&&` to prevent extraction or execution after a failed download. Callers must provide trusted or already validated interpolated values.

## Source

[Implementation](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/utils/device-command-utils.ts)
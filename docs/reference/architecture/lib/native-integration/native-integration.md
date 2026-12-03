# Native Integration

The Native Integration module is the web application's typed boundary to the OpenFrame mobile and desktop shells. It lets the same web bundle run in a browser, a Capacitor-based mobile application, and a Tauri desktop application while preserving platform-specific behavior for authentication, file transfer, notifications, updates, window chrome, and device lifecycle events.

The module is organized around three responsibilities:

- **Native Shell** defines the bridge contracts, platform-gated accessors, event transports, shell update operations, desktop installer operations, and mobile chrome helpers.
- **Native Login** implements browser-based OAuth hand-off, native Apple sign-in, token exchange, tenant-host discovery, and account-registration completion.
- **Native Files** adapts native file paths and native download behavior to the web application's upload and download abstractions.

## Purpose and Scope

A browser cannot directly provide several capabilities required by the application shell. Examples include receiving a custom-scheme OAuth callback, reading tokens from a platform keychain, streaming a file from native storage to a presigned URL, controlling safe-area insets, receiving OS notification events, or applying a shell-managed update. Native Integration keeps those concerns out of feature components and exposes narrow TypeScript contracts instead.

The module follows two compatibility principles:

1. **Platform detection happens at the bridge boundary.** Consumers ask for a typed plugin through an accessor rather than inspecting `window` or Capacitor globals themselves.
2. **Optional capabilities are probed.** Older installed shell binaries can load a newer web bundle because shell-specific methods are optional and unsupported capabilities fall back to browser behavior or no-op safely.

## Architecture Overview

```mermaid
flowchart LR
    Browser["Browser Web Runtime"] --> Platform["Platform Detection"]
    Mobile["Capacitor Mobile Shell"] --> Platform
    Desktop["Tauri Desktop Shell"] --> Platform
    Platform --> Accessors["Typed Native Accessors"]
    Accessors --> Files["Native Files"]
    Accessors --> Login["Native Login"]
    Accessors --> Events["Shell Events"]
    Accessors --> Chrome["Mobile Chrome"]
    Accessors --> Updates["Update and Installer APIs"]
    Files --> Features["Application Features"]
    Login --> AuthState["Tokens and Tenant Host"]
    Events --> Features
    Chrome --> WebView["WebView Layout"]
    Updates --> Features
```

### Runtime Environments

| Environment | Bridge transport | Native Integration behavior |
| --- | --- | --- |
| Browser | No shell bridge | Uses browser downloads, browser file inputs, and normal web APIs; native-only operations return `null`, `undefined`, or no-op as documented. |
| Mobile | `window.Capacitor.Plugins` | Uses Capacitor plugins supplied by the mobile shell. Plugin availability is checked at runtime to support older binaries. |
| Desktop | `window.__OPENFRAME_SHELL__` and Tauri APIs | Uses the Tauri authentication bridge, Tauri commands, and Tauri event listeners. Mobile-only plugins are not queried. |

The shared application scheme for mobile authentication is `com.openframe.app`. The mobile shell completes OAuth on that scheme, while the desktop shell uses its own registered scheme and a shared-host hand-off page.

## Component Responsibilities

### Native Shell

`apps/web/src/lib/native-shell.ts` is the central bridge adapter. It contains the interfaces and accessors for the two shell families, plus shared helpers that convert shell events and commands into application-friendly operations.

Its responsibilities include:

- Defining the shared `NativeAuthPlugin` contract for browser login, token exchange, token storage, refresh, tenant-host persistence, token updates, and optional biometric and safe-area operations.
- Defining mobile plugin contracts for files, Firebase messaging, splash screen, status bar, app lifecycle, keyboard, network, and over-the-air updates.
- Defining desktop update, download hand-off, notification, and local-agent-install contracts.
- Reading Tauri commands and events without requiring desktop APIs in browser bundles.
- Normalizing synchronous and asynchronous Capacitor listener handles with `Promise.resolve`.
- Publishing shell-provided safe-area values as CSS custom properties for mobile layout code.
- Providing safe fallbacks when the web runtime, an older shell binary, or a missing bridge does not support a capability.

### Native Login

`apps/web/src/lib/native-login.ts` owns end-to-end shell authentication. It coordinates the authentication plugin, runtime configuration, token storage, tenant discovery, and registration flows.

It supports:

- Known-tenant and identity-first SSO login.
- Mobile browser authentication through an app custom scheme.
- Desktop authentication through the default browser and a shared-host return page.
- Native Sign in with Apple on iOS when the shell exposes the optional Apple methods.
- Dev-ticket exchange over native HTTP, avoiding WebView CORS limitations.
- Tenant-host learning from the callback origin or from the authenticated token identity.
- SSO registration and native Apple registration without forcing the user through the provider a second time.
- Structured errors for cancellation, incomplete browser callbacks, missing accounts, Apple credential reuse, and tenant-host resolution failures.

### Native Files

`apps/web/src/lib/native-files.ts` adapts native file operations to the application's normal upload and download flows.

It provides:

- `NativePickedFile`, a path-based file metadata shape compatible with the core upload validation model.
- Native download behavior that distinguishes a silent device save from a share sheet.
- Native file picking that returns paths rather than copying file bytes through the WebView.
- Metadata normalization for browser `File` values and native picked files.
- Presigned-upload handling that streams native paths through the shell and browser `File` objects through `fetch`.
- Browser fallbacks for downloads and file selection when no native plugin is present.

## Authentication Flow

The login path is deliberately split between browser authorization and native token handling. OAuth occurs in a system browser or the desktop default browser, while the shell performs the ticket exchange over native HTTP and stores the resulting tokens in protected shell storage.

```mermaid
sequenceDiagram
    participant User
    participant App as "Web Application"
    participant Shell as "Native Shell"
    participant Browser as "System Browser"
    participant Gateway as "Gateway BFF"
    participant Store as "Token Storage"

    User->>App: Start sign-in
    App->>Shell: start(login URL, callback scheme)
    Shell->>Browser: Open OAuth flow
    Browser->>Gateway: Authenticate identity
    Gateway-->>Browser: Redirect with dev ticket or outcome
    Browser-->>Shell: Deliver callback URL
    Shell-->>App: Return callback URL
    App->>Shell: exchangeTicket over native HTTP
    Shell->>Gateway: Exchange ticket
    Gateway-->>Shell: Access and refresh tokens
    App->>App: Resolve tenant host
    App->>Store: Store tokens
    App->>Shell: Persist tenant host
    App-->>User: Continue into the application
```

### Known and Unknown Tenants

When a tenant is already known, the login request uses that tenant's SSO configuration. When no tenant is known, the shared onboarding flow identifies the tenant from the authenticated identity. After ticket exchange, the module obtains the canonical tenant gateway from the HTTPS callback origin or by discovering the email represented by the access token.

The learned host is persisted in both the web layer and, when supported, the shell. The returned `NativeLoginResult.tenantHostChanged` flag tells callers to perform a full navigation when the host differs from the boot host; a full navigation ensures every client is initialized against the new tenant.

### Native Apple Sign-In

On iOS, native Apple authentication is selected only when both `signInWithApple` and `exchangeApple` are present. The module creates a fresh raw nonce, sends its SHA-256 digest to Apple, and sends the raw nonce to the gateway. The gateway can therefore verify that the identity token belongs to the current sign-in attempt.

If the verified identity has no account, the gateway returns a registration-required response. The module raises `AppleRegistrationRequiredError` with the still-spendable credential so the application can collect organization details and call `appleNativeRegister` without opening another Apple sheet.

### Registration Outcomes

Two pending-registration representations are supported:

- `PendingSsoSignup` with `kind: 'ticket'` for browser SSO identities.
- `PendingSsoSignup` with `kind: 'apple'` for native Apple credentials.

Both are memory-only hand-off values. Successful completion exchanges a server-issued ticket or Apple credential, stores tokens, and persists the tenant origin.

## File Transfer Flow

The native file path exists because WebView download and upload behavior is not equivalent to browser behavior on the supported shells.

```mermaid
flowchart TD
    Start["File Operation"] --> Kind{"Upload or download?"}
    Kind -->|"Download"| DownloadPlugin{"Native files plugin available?"}
    DownloadPlugin -->|"Yes"| NativeDownload["Native fetch and save or share"]
    DownloadPlugin -->|"No"| BrowserDownload["Fetch blob and trigger browser download"]
    Kind -->|"Upload"| Source["Browser File or Native Picked File"]
    Source --> UploadKind{"Source has native path?"}
    UploadKind -->|"Yes"| NativeUpload["Native stream to presigned URL"]
    UploadKind -->|"No"| BrowserUpload["Browser PUT to presigned URL"]
```

### Downloads

`downloadFileToDevice` uses the native `downloadFile` method when available. The result is represented as one of three `DownloadOutcome` values:

- `saved` means the shell silently wrote the file to device storage.
- `shared` means the shell handed the file to a share flow.
- `browser` means the browser blob-download path was used.

The distinction is important to user-facing notifications: a share sheet is visible confirmation, whereas a silent save requires the caller to announce completion.

### Uploads

`pickNativeFiles` returns paths staged in app storage and metadata such as name, MIME type, and size. `putUploadSource` uses the native plugin for a `NativePickedFile`, avoiding CORS requirements and avoiding base64 transfer across the bridge. A browser `File` continues through a normal `PUT` request.

The content type is normalized once by `uploadSourceMeta` and must match the content type used when the backend signed the presigned URL. An empty MIME type becomes `application/octet-stream`.

## Shell Events and Platform Services

### Authentication and Session Events

The shell may own token refresh, especially when refresh-token rotation must not race a WebView refresh. `onNativeTokenUpdate` receives the full token set after shell-side changes, including an empty set when the session ends. Desktop events arrive through Tauri; mobile events arrive through the native authentication plugin.

The module also persists the learned tenant origin under its shell storage key. This value is available synchronously during startup and lets a shell-side refresher or notification action target the correct tenant before the application has completed all initialization.

### Notifications

Mobile notification operations are represented by the Firebase messaging contract. It covers permission state, registration-token acquisition and rotation, notification receipt, notification taps, delivered-notification inspection, and removal.

Desktop notification clicks use the Tauri `notification:click` event. A startup click can occur before React mounts, so the application first installs the listener with `onNativeNotificationClick` and then drains the shell's parked payload with `takeNativeStartupNotificationClick`.

### Application Lifecycle and Connectivity

The mobile `AppPlugin` exposes foreground transitions and Android back-button events. `onAppResume` uses `appStateChange` rather than WebView `visibilitychange`, because iOS WebView visibility is not reliable when the application is backgrounded.

`NetworkPlugin` supplies operating-system connectivity status and change events. The accessor is mobile-only and callers can fall back to `navigator.onLine` when the plugin is absent.

### Mobile Chrome and Layout

`initNativeChrome` configures an overlaid status bar and publishes safe-area insets as:

- `--native-safe-top`
- `--native-safe-bottom`
- `--native-safe-left`
- `--native-safe-right`

Insets are refreshed on rotation and fullscreen transitions. While an element is fullscreen, publication is skipped because system-bar measurements describe the fullscreen presentation rather than application chrome. Android keyboard handling can suppress the bottom inset while the keyboard owns the bottom navigation band.

The splash screen remains visible until `hideSplashScreen` is called after token hydration and any cold-start biometric prompt. This prevents a partially initialized screen from appearing during startup.

## Update and Local Installation Services

### Mobile Over-the-Air Updates

The `NativeUpdatePlugin` contract represents shell-owned bundle management. The shell discovers, verifies, downloads, trials, activates, and rolls back web bundles. The web application only reports readiness, reads state, checks for updates, and applies a pending bundle.

`REQUIRED_BRIDGE_LEVEL` is the compatibility level expected by the web bundle. Optional plugin probing allows an older shell to keep running its built-in bundle rather than attempting an unsupported operation.

### Desktop Updates

Desktop updates are request-response and event-driven:

- `checkDesktopUpdate` asks whether an update is available.
- `onDesktopUpdateAvailable` reports releases found by background polling.
- `onDesktopUpdateProgress` reports cumulative download progress.
- `onDesktopUpdateInstalling` identifies the installer phase.
- `onDesktopUpdateError` reports classified failures.
- `applyDesktopUpdate` downloads, installs, and restarts the shell.

Errors are classified by stable kinds such as `network`, `signature`, `disk`, `permission`, `location`, and `unavailable`. UI code should branch on the kind and display the message as detail text rather than matching shell-generated error strings.

### Local Agent Installation

Only the desktop shell can install an agent on the local machine. `canInstallAgentLocally` checks for both the desktop platform and an available Tauri invoke transport. `startLocalAgentInstall` sends structured organization and key data; the shell owns the command construction, confirmation, elevation, and execution.

Installer output is delivered in batches through `onLocalAgentInstallOutput`, and completion is delivered through `onLocalAgentInstallDone` as an `AgentInstallDone` value. The result separates success, exit code, and classified errors such as cancellation, unsupported platform, busy state, or failed execution.

## Compatibility and Error Handling

Native Integration is designed for mixed-version deployments where the web bundle and shell binary may not be released simultaneously.

- Accessors return `null` when the current runtime does not own a plugin.
- Optional methods are feature-checked before use.
- Missing desktop commands become typed `unknown` errors rather than uncaught IPC shapes.
- Native error codes are read defensively because desktop and mobile transports serialize failures differently.
- Listener registration absorbs both synchronous handles and promises.
- Browser fallbacks remain available for file selection and downloads.
- Native login errors distinguish quiet cancellation from actionable failures.
- Tenant tokens are stored only after a reachable tenant host has been resolved.

Consumers should use the module's exported accessors and helpers rather than accessing `window.Capacitor`, `window.__OPENFRAME_SHELL__`, or Tauri directly. That keeps platform branching centralized and makes browser rendering and prerendering safe.

## Core Types and APIs

### Authentication Types

- `NativeAuthPlugin` describes the shared shell authentication bridge.
- `NativeTokens` represents optional access and refresh tokens.
- `NativeLoginResult` reports whether the tenant host changed.
- `AppleCredential` carries the Apple identity token, authorization code, nonce, and optional name.
- `PendingSsoSignup` models ticket-based and Apple-based registration continuation.
- `SsoRegistrationRequiredError`, `AppleRegistrationRequiredError`, `AppleRegisterError`, and `NativeLoginError` preserve actionable flow state.

### File Types

- `NativePickedFile` is a path-based upload candidate.
- `NativePickedFilePayload` is the raw shell response before MIME normalization.
- `UploadSource` is either a browser `File` or a native picked file.
- `DownloadOutcome` tells callers how a download reached the user.

### Shell Service Types

- `FirebaseMessagingPlugin`, `AppPlugin`, `KeyboardPlugin`, and `NetworkPlugin` describe mobile services.
- `NativeUpdatePlugin` and `NativeUpdateState` describe mobile OTA behavior.
- `DesktopUpdateAvailability`, `DesktopUpdateProgress`, and `DesktopUpdateError` describe desktop updating.
- `AgentInstallRequest`, `AgentInstallDone`, and `AgentInstallError` describe desktop agent installation.
- `DeliveredNotification` describes notification records returned by the mobile messaging plugin.

## Operational Guidance

When adding a native capability:

1. Add the smallest typed interface to `native-shell.ts`.
2. Add a platform-gated accessor that returns `null` when unsupported.
3. Make newly introduced methods optional when an older installed shell may lack them.
4. Keep platform-specific transport and error normalization inside Native Integration.
5. Provide a browser fallback or an explicit no-op where the feature is meaningful outside a shell.
6. Persist or broadcast state only after the native operation has completed successfully.
7. Keep native file paths inside native upload operations; do not pass them to browser `fetch`.
8. Preserve stable error categories for UI decisions and avoid matching volatile shell messages.

## Summary

Native Integration gives the OpenFrame web application one compatibility layer for three execution environments. Native Shell provides the contracts and transport adapters, Native Login coordinates secure shell-aware authentication and tenant discovery, and Native Files makes uploads and downloads work across browser and WebView constraints. Together they isolate platform differences, support older shell binaries, and keep feature modules focused on application behavior rather than native lifecycle details.

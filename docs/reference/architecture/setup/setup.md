# Setup

The Setup module coordinates the first-device onboarding experience in the OpenFrame web application. It combines three concerns:

- **Enrollment observation**: discovers the first usable device and tracks its progression from registration to AI readiness.
- **Local agent installation**: exposes the desktop shell's privileged installer through React state and preserves streamed installer output for the setup screen.
- **Onboarding tour handoff**: records the short-lived, per-user transition from the setup wizard to the Mingo tour while the durable onboarding record is created by the server.

The module is implemented under `apps/web/src/app/(app)/setup/` and is client-side because enrollment polling, native-shell events, browser storage, and authenticated user state all depend on runtime APIs.

## Architecture Overview

```mermaid
flowchart TD
    SetupScreen["Setup Screen"] --> Enrollment["First Device Enrollment"]
    SetupScreen --> Installer["Local Agent Installer"]
    SetupScreen --> Tour["Mingo Tour Handoff"]
    Enrollment --> Relay["Relay Device Query"]
    Relay --> Fleet["Device Enrollment State"]
    Installer --> NativeShell["Native Shell Bridge"]
    NativeShell --> InstallOutput["Installer Output Events"]
    InstallOutput --> LogParser["Install Log Parser"]
    LogParser --> AgentLogs["Agent Log Rows"]
    Tour --> BrowserStorage["Per-User Local Storage"]
    Tour --> AuthStore["Authenticated User"]
    BrowserStorage --> Dashboard["Dashboard Redirect"]
    Dashboard --> Mingo["Mingo Panel"]
```

The Setup module does not own the underlying device, authentication, or native installation services. It adapts those services into UI-facing contracts and handles transient state that is specific to the setup journey.

## Responsibilities

### First Device Enrollment

The enrollment hook selects the first non-terminal device by querying devices with `PENDING`, `ACTIVE`, `INACTIVE`, `MAINTENANCE`, or `MANAGED` status. Results are sorted by `lastSeen` descending, so the most recently active eligible device is treated as the first device for the setup experience.

The hook exposes a normalized `FirstDevice` record containing:

- `machineId`, for device-page navigation when available.
- `mentionId`, derived from the decoded Relay global ID and falling back to `machineId`.
- `name`, using display name, hostname, and finally `your device` as fallbacks.
- `online`, based on the shared device-connectivity predicate.
- `registeredAt`, converted from an API instant to epoch milliseconds.
- `stages`, a monotonic view of enrollment progress.

The stages are deliberately separate because registration, NATS connectivity, inventory availability, and AI readiness can occur at different times:

1. `enrolled`: a device node exists.
2. `connected`: the enrollment has a `connectedAt` timestamp.
3. `inventoryReceived`: the enrollment has an `inventoryConnectedAt` timestamp.
4. `aiReady`: the enrollment reports `ready`.

A first read uses Relay's `store-and-network` policy. When polling is enabled, the hook refreshes the Relay store every five seconds with a network-only query. The component continues rendering from Relay's store, allowing all readers of the query to update consistently.

### Local Agent Installation

The local installation hook adapts the native-shell bridge into a stable page-level state machine:

```text
idle -> running -> succeeded
idle -> running -> failed
```

The hook determines desktop-shell support once per mount through `canInstallAgentLocally`. On supported shells it subscribes to output and completion events. Output is appended in arrival order as `InstallOutputLine` values, each stamped with the time the web layer received the batch.

Calling `start` clears the previous output and failure, marks the run as `running`, and delegates the request to `startLocalAgentInstall`. A resolved completion event produces `succeeded`; an unsuccessful completion or rejected start produces `failed` and stores the associated `AgentInstallError`. `settledAt` records when a successful or failed run became final.

The effect uses a `live` guard rather than removing native listeners. This prevents a run that outlives the current screen from attempting to update unmounted React state while respecting the lifetime of the shell bridge.

### Install Log Normalization

Installer output is heterogeneous. The log utility converts raw output lines into `InstallLogRow` values suitable for an Agent Logs table with `time`, `level`, and `message` columns.

The parser recognizes formats in this order:

1. **JSON agent logs**: requires string `message` and `level`; uses a valid `timestamp` when present and normalizes the level with the shared device-log-level utility.
2. **Compact tracing logs**: recognizes an ISO-like timestamp followed by `TRACE`, `DEBUG`, `INFO`, `WARN`, or `ERROR`. `TRACE` is presented as `DEBUG`.
3. **Doctor checks**: maps `[+]`, `[x]`, `[!]`, and `[i]` markers to informational, error, warning, and informational levels.
4. **Indented continuation lines**: preserves the previous row's level for indented detail beneath a check or message.
5. **Shell and free-form output**: uses arrival time and `INFO`, except messages beginning with `curl` failures, `error`, `fatal`, or `failed` are classified as `ERROR`.

Blank output is discarded. Invalid JSON, invalid timestamps, and unrecognized log formats do not cause parsing to fail; they fall back to the arrival-time and severity rules.

### Mingo Tour Handoff

The tour state is a browser-only bridge between the setup wizard and the Mingo panel. Starting the tour writes a per-user record containing `startedAt` under a key derived from the authenticated user's ID. The marker exists because the wizard can redirect to the dashboard before the Mingo panel has created the durable server-side `tourDialogId`.

`useTourState` exposes the marker through `useSyncExternalStore`, which gives React a consistent subscription model for both same-tab writes and browser `storage` events. The server snapshot is always `null`, preventing browser storage from being read during server rendering. `useTourStarted` provides the boolean form used by route or onboarding decisions.

The marker is intentionally not the source of truth for completed tours. Once the Mingo panel creates its conversation, the server's onboarding progress becomes authoritative. `clearTourStarted` removes the local bridge marker when onboarding is reset.

## Component Contracts

### `EnrollmentStages`

`EnrollmentStages` is the normalized progress contract for the first device. Each boolean represents a completed milestone and is intended to be monotonic during a setup session. The hook retains the last successful stage snapshot when a later response contains a device without readable enrollment data.

### `FirstDevice`

`FirstDevice` is the setup-facing device projection. It separates navigation identity (`machineId` and `mentionId`) from display identity (`name`) and operational status (`online`). A missing enrollment object does not erase a previously observed registration time or stage state for the same machine.

### `LocalAgentInstall`

`LocalAgentInstall` contains shell capability, current status, accumulated output, the last error, settlement time, and the imperative `start` operation. The contract allows the setup UI to render consistently on the web, phone, and desktop: unsupported clients report `supported: false` and do not subscribe to native events.

### `InstallOutputLine` and `InstallLogRow`

`InstallOutputLine` preserves raw text plus its receipt time. `InstallLogRow` is the presentation-ready form after parsing. Keeping these contracts separate allows the UI to retain original installer output while recalculating display rows deterministically.

### `TourState`

`TourState` currently contains only the ISO timestamp `startedAt`. The intentionally small shape makes the storage marker easy to validate and prevents arbitrary values from being treated as an active tour.

## Enrollment Flow

```mermaid
sequenceDiagram
    participant Screen as "Setup Screen"
    participant Hook as "Enrollment Hook"
    participant Relay as "Relay Store"
    participant Fleet as "Fleet API"

    Screen->>Hook: Render with polling enabled
    Hook->>Relay: Read eligible first-device query
    Relay->>Fleet: Request device enrollment data
    Fleet-->>Relay: Return sorted device connection
    Relay-->>Hook: Provide first device and stages
    Hook-->>Screen: Render enrollment checklist
    loop Every five seconds while polling
        Hook->>Fleet: Refresh query with network-only policy
        Fleet-->>Relay: Update device enrollment
        Relay-->>Screen: Re-render from store
    end
```

A failed polling request is intentionally silent. The next interval retries, and the last good enrollment snapshot remains visible rather than regressing the checklist.

## Local Installation Flow

```mermaid
sequenceDiagram
    participant Screen as "Setup Screen"
    participant Hook as "Local Install Hook"
    participant Shell as "Native Shell"
    participant Parser as "Install Log Parser"

    Screen->>Hook: Call start with install request
    Hook->>Shell: Start elevated local installation
    Shell-->>Hook: Emit output batch
    Hook-->>Screen: Append received lines
    Screen->>Parser: Convert lines to log rows
    Parser-->>Screen: Return time, level, and message rows
    alt Installation succeeds
        Shell-->>Hook: Emit successful completion
        Hook-->>Screen: Set status to succeeded
    else Installation fails
        Shell-->>Hook: Emit failure and error
        Hook-->>Screen: Set status to failed
    end
```

The native shell owns elevation, process execution, and its log file. The web hook owns only the screen-scoped projection of that run.

## Tour State Flow

```mermaid
flowchart LR
    Start["Start with Mingo"] --> Mark["markTourStarted"]
    Mark --> Storage["User-Scoped Storage Marker"]
    Storage --> Redirect["Leave Setup for Dashboard"]
    Redirect --> Panel["Mingo Panel Creates Conversation"]
    Panel --> Server["Server Onboarding Progress"]
    Server --> Clear["clearTourStarted During Reset"]
```

`markTourStarted` is idempotent for a user: an existing valid marker is preserved, including its original start time. Storage failures are tolerated, so blocked or private browser storage does not prevent the rest of onboarding from operating.

## Error And Resilience Behavior

- **Enrollment read errors**: a response with no enrollment data does not clear the last known stage state for the same machine.
- **Enrollment polling errors**: network errors are swallowed for the individual poll and retried at the next five-second tick.
- **Malformed timestamps**: invalid timestamps become `null` for enrollment data or use the line receipt time for installer logs.
- **Malformed JSON logs**: invalid or incomplete JSON is treated as ordinary installer output.
- **Native start rejection**: a rejected install request becomes a failed local-install run with the thrown value stored as the install error.
- **Unsupported clients**: web and phone clients expose no local-install capability and do not register native listeners.
- **Unmounted screens**: the local-install hook ignores late native events after its screen is no longer live.
- **Storage restrictions**: local-storage exceptions are caught; the tour marker simply does not persist.
- **Server rendering**: the tour hook returns a null server snapshot and reads storage only in the browser.

## Data And Dependency Boundaries

The Setup module consumes the following repository-local boundaries visible in its component sources:

- Relay enrollment query and device filter conversion for first-device discovery.
- Generated `DeviceStatus` and `SortDirection` enums for query variables.
- Relay global-ID decoding for mention identity.
- Shared device connectivity and log-level normalization utilities.
- The native-shell bridge for local installation capability, output, completion, and start operations.
- The authenticated-user store for per-user tour storage.

The module does not define the device API, the native installer, the authentication store, or the durable onboarding schema. Changes to those contracts should be reflected in the adapters described above rather than duplicated inside Setup.

## Source Map

The following source files define the documented Setup contracts:

- [`use-first-device-enrollment.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/setup/hooks/use-first-device-enrollment.ts) — first-device selection, enrollment normalization, polling, and last-good-state retention.
- [`use-local-agent-install.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/setup/hooks/use-local-agent-install.ts) — native installer capability, lifecycle state, output subscription, and completion handling.
- [`install-log-line.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/setup/lib/install-log-line.ts) — installer-output parsing and severity mapping.
- [`tour-state.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/setup/lib/tour-state.ts) — per-user local tour marker and React external-store subscription.

## Maintenance Guidance

When extending Setup, preserve the distinction between durable server state and transient client state. Enrollment stages should remain monotonic across recoverable read failures, installer output should remain lossless before presentation parsing, and the tour marker should remain a bridge rather than a replacement for server onboarding progress. Any new browser-only behavior should also provide a safe server snapshot and tolerate unavailable storage or native capabilities.

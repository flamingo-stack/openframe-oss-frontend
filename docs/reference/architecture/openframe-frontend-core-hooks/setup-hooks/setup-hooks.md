# Setup Hooks

## Purpose

The Setup Hooks module coordinates the first-device onboarding experience in the authenticated web application. It exposes two client-side hooks and the data contracts needed by the setup wizard:

- `useFirstDeviceEnrollment` observes the first eligible device as it moves from registration through connectivity, inventory, and AI readiness.
- `useLocalAgentInstall` coordinates a desktop-shell installation of the local agent and exposes installation output and completion state to the page that started the run.

The module is intentionally split between two sources of truth. Device enrollment is read from Relay and refreshed from the platform, while local installation is owned by the native shell and delivered to React through bridge events.

## Module Location and Scope

The implementation is in:

- `apps/web/src/app/(app)/setup/hooks/use-first-device-enrollment.ts`
- `apps/web/src/app/(app)/setup/hooks/use-local-agent-install.ts`

The module belongs to the application's setup hook family under `openframe-frontend-core-hooks`. Its three documented public contracts are `EnrollmentStages`, `FirstDevice`, and `LocalAgentInstall`.

## Architecture Overview

```mermaid
flowchart LR
    SetupWizard["Setup Wizard"] --> EnrollmentHook["useFirstDeviceEnrollment"]
    SetupWizard --> InstallHook["useLocalAgentInstall"]
    EnrollmentHook --> RelayQuery["Relay Enrollment Query"]
    RelayQuery --> GraphQL["Device GraphQL API"]
    EnrollmentHook --> DeviceMapper["Device and Enrollment Mapper"]
    InstallHook --> NativeBridge["Native Shell Bridge"]
    NativeBridge --> Installer["Elevated Local Agent Installer"]
    NativeBridge --> InstallEvents["Output and Completion Events"]
    InstallEvents --> InstallHook
```

### Runtime Boundaries

| Boundary | Responsibility | Module contract |
| --- | --- | --- |
| Setup wizard | Renders progress, device identity, installation controls, and error states | Consumes hook return values without owning transport details |
| Relay | Queries and caches the first eligible device | Supplies enrollment timestamps, connectivity, identity, and readiness |
| Enrollment hook | Maps Relay data to stable setup-facing values and optionally polls | Returns `FirstDevice` or `null` |
| Native shell | Performs local installation, elevation, process management, and log batching | Emits install output and completion events |
| Installation hook | Converts bridge events into page state and exposes a start command | Returns `LocalAgentInstall` |

## Device Enrollment Flow

### Eligible Device Selection

The enrollment query is built by `enrollmentVariables`. It filters out devices that represent a previous workspace lifecycle and includes only these statuses:

- `PENDING`
- `ACTIVE`
- `INACTIVE`
- `MAINTENANCE`
- `MANAGED`

Results are sorted by `lastSeen` in descending order, so the first edge is treated as the current first device. The status list is created when the variables are requested rather than at module initialization, allowing runtime enum behavior to be resolved after the application starts.

### Enrollment Stages

`EnrollmentStages` records monotonic progress for one device:

| Stage | Meaning | Source field |
| --- | --- | --- |
| `enrolled` | A device record exists | Always `true` for a mapped node |
| `connected` | The agent has reached the platform over NATS | `enrollment.connectedAt` is present |
| `inventoryReceived` | Fleet inventory is available for the host | `enrollment.inventoryConnectedAt` is present |
| `aiReady` | The device is connected and inventoried for Mingo operation | `enrollment.ready` |

The stages are stamps from the enrollment record, not a client-side timer. A missing `enrollment` object is treated as a transient read problem rather than as regression.

```mermaid
stateDiagram-v2
    [*] --> NotEnrolled
    NotEnrolled --> Enrolled: device record appears
    Enrolled --> Connected: connectedAt is present
    Connected --> InventoryReceived: inventoryConnectedAt is present
    InventoryReceived --> AiReady: ready is true
    Connected --> Connected: transient read failure
    InventoryReceived --> InventoryReceived: transient read failure
    AiReady --> AiReady: later reads
```

### Mapping a Device

The private `toFirstDevice` function converts the Relay node to `FirstDevice`:

1. A missing node maps to `null`.
2. `machineId` is trimmed and becomes `null` when empty.
3. `mentionId` uses the raw portion of the Relay global ID, falling back to `machineId`.
4. `name` prefers trimmed display name, then hostname, then `your device`.
5. `online` is derived by `isDeviceConnected(node.connectivity)`.
6. `registeredAt` converts an ISO instant to epoch milliseconds; missing or invalid values become `null`.
7. Enrollment timestamps and readiness populate the four stage flags.

This creates a UI-oriented read model and prevents setup screens from depending directly on Relay node structure.

### Imperative and Suspense Reads

The module offers two read modes for different consumers:

- `fetchFirstDevice(environment, fetchPolicy)` is an imperative read for code that cannot suspend, such as device chips used by the onboarding tour. It defaults to `store-or-network` and can be explicitly `network-only`.
- `useFirstDeviceEnrollment(polling)` is the component-facing read. It uses `useLazyLoadQuery` with `store-and-network`, suspends on its initial read, and should be mounted beneath the wizard's Suspense boundary.

Both paths use the same variables and the same node mapper, keeping imperative and rendered views consistent.

### Polling and Error Tolerance

When `polling` is enabled, the hook starts a five-second interval. Each tick performs a `network-only` Relay query to refresh the store. The hook then re-renders from the Relay store rather than maintaining a second device cache. Poll errors are intentionally ignored for that tick; the next interval retries the read.

The hook keeps the last good enrollment snapshot in `lastGood`. If a later read returns the same machine but has a null `enrollment`, the hook preserves the previous registration time and stages. This prevents a transient response from changing a completed step back to an incomplete step or from re-showing a connection warning.

The `sameEnrollment` comparison checks the machine ID, registration time, and the three progressive stage values. It does not compare display-only fields, allowing a name or online indicator to change without replacing the enrollment milestone snapshot.

```mermaid
sequenceDiagram
    participant Wizard as "Setup Wizard"
    participant Hook as "Enrollment Hook"
    participant Store as "Relay Store"
    participant API as "Device GraphQL API"

    Wizard->>Hook: mount with polling enabled
    Hook->>Store: read with store-and-network
    Store-->>Hook: current first device
    Hook-->>Wizard: FirstDevice or null
    loop every five seconds
        Hook->>API: network-only enrollment query
        API-->>Store: refreshed device record
        Store-->>Hook: re-render with current data
    end
    API-->>Hook: transient null enrollment
    Hook-->>Wizard: preserve last good stages
```

## Local Agent Installation Flow

### State Contract

`LocalAgentInstall` exposes a complete page-level installation model:

| Field | Description |
| --- | --- |
| `supported` | Whether the current shell can run a local installation |
| `status` | `idle`, `running`, `succeeded`, or `failed` |
| `lines` | Ordered installer output lines, each stamped when received |
| `error` | The last `AgentInstallError`, or `null` |
| `settledAt` | Epoch milliseconds when the last run succeeded or failed |
| `start` | Async command that begins an installation request |

`LocalInstallStatus` is deliberately separate from the enrollment stages. An installation attempt describes a local process; it does not prove that the resulting device has connected or reached inventory and AI readiness.

### Supported Environment Detection

`canInstallAgentLocally` is evaluated once per hook mount. The result is stored as `supported`, so the page uses a stable capability decision for its lifetime. Web and phone surfaces can render an unavailable or alternative setup path without attempting to invoke the native bridge.

### Event-Driven Installation

When supported, the hook registers two native-shell listeners:

1. `onLocalAgentInstallOutput` receives batches of output text. Each batch is appended in arrival order and receives a shared `Date` timestamp representing the approximate arrival time.
2. `onLocalAgentInstallDone` settles the run, setting `succeeded` or `failed`, storing the bridge error when present, and recording `Date.now()` in `settledAt`.

The bridge owns elevation, process execution, and log-file management. The hook owns only the React view state for the screen that initiated the run.

```mermaid
flowchart TD
    Start["User starts installation"] --> Reset["Clear previous lines and error"]
    Reset --> Running["Set status to running"]
    Running --> Native["startLocalAgentInstall request"]
    Native --> Output["Native output batches"]
    Output --> Append["Append stamped lines"]
    Append --> Output
    Native --> Done["Native completion event"]
    Done --> Success{{"Installation succeeded?"}}
    Success -->|"yes"| Succeeded["Set succeeded and settledAt"]
    Success -->|"no"| Failed["Set failed, error, and settledAt"]
    Native --> Rejected["Start promise rejects"]
    Rejected --> Failed
```

### Start and Reset Semantics

Calling `start(request)` immediately:

1. clears output from the preceding run,
2. clears the previous error,
3. clears `settledAt`,
4. changes status to `running`, and
5. delegates the request to `startLocalAgentInstall`.

If the bridge rejects, the hook settles locally as `failed`. This covers failures that occur before a completion event is emitted. Completion events cover the normal native success and failure paths.

### Unmount Safety

The native bridge retains listeners for the lifetime of the document. The hook therefore uses a `live` flag in its effect. Cleanup marks the listener as inactive, preventing late output or completion events from updating state after the originating screen has unmounted. The underlying native run is not cancelled by unmounting; it continues under shell ownership.

## Component Responsibilities

### `EnrollmentStages`

The `EnrollmentStages` interface is the compact progress contract for the setup checklist. It makes each milestone independently renderable and allows the hook to preserve already-observed progress during a transient read failure.

### `FirstDevice`

The `FirstDevice` interface is the normalized first-device view model. It carries route identity (`machineId`), record-link identity (`mentionId`), display identity (`name`), live connectivity (`online`), registration time, and enrollment stages.

### `fetchFirstDevice`

This exported function supports imperative consumers that need a one-time device read without mounting a suspending component. It accepts a Relay `Environment` and an explicit fetch policy.

### `useFirstDeviceEnrollment`

This exported hook owns Relay-backed first-device observation, optional polling, normalization, and last-good-state preservation. It returns `FirstDevice | null` and delegates query caching to Relay.

### `LocalAgentInstall`

The `LocalAgentInstall` interface is the page-facing contract for native installation. It keeps capability, process status, output, failure information, settlement time, and the start action together.

### `useLocalAgentInstall`

This exported hook bridges native-shell events into React state and exposes a stable start callback. It does not query device enrollment and does not infer platform readiness from local process completion.

## Data and Failure Semantics

| Situation | Enrollment behavior | Installation behavior |
| --- | --- | --- |
| No device record | Return `null` | Unchanged |
| Device record without enrollment | Preserve last good stages for the same machine, when available | Unchanged |
| Invalid registration timestamp | Use `registeredAt: null` | Unchanged |
| Poll request fails | Ignore this tick and retry on the next interval | Unchanged |
| Native shell unavailable | Enrollment remains independent | `supported: false`; no listeners are registered |
| Native start rejects | Enrollment remains independent | Set `failed`, store the error, and set `settledAt` |
| Screen unmounts during install | Enrollment lifecycle is independent | Ignore late bridge events for that hook instance |

## Integration Guidance

- Render enrollment progress from `stages`; do not derive milestones from elapsed time or from `online` alone.
- Use `online` as a current connectivity indicator, not as a replacement for the monotonic enrollment stamps.
- Use `mentionId` for record references and `machineId` for device-page routing, respecting the distinction documented by `FirstDevice`.
- Mount `useFirstDeviceEnrollment` under Suspense because its initial Relay read can suspend.
- Turn polling off when the setup screen no longer needs live progress; the hook clears its interval during cleanup.
- Treat local installation success as completion of the shell process only. Continue to the enrollment checklist to confirm that the device connects and becomes ready.
- Display `lines` in arrival order and preserve the distinction between `idle`, `running`, `succeeded`, and `failed`.
- Do not assume a browser can invoke the installer. Check `supported` before presenting a local-install action.

## Source References

- [First-device enrollment hook](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/setup/hooks/use-first-device-enrollment.ts)
- [Local agent installation hook](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/setup/hooks/use-local-agent-install.ts)

## Summary

Setup Hooks provides the narrow coordination layer between the setup wizard and two independent runtimes. Relay-backed enrollment turns platform device records into resilient checklist progress, while the native-shell hook turns an elevated local process into observable installation state. Keeping those lifecycles separate lets the wizard report accurate progress: installation can be running or complete locally while platform enrollment is still pending, polling can recover from transient reads without losing milestones, and unsupported clients can avoid native operations altogether.

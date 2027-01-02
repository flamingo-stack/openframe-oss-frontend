# Setup Lib

## Overview

The Setup Lib module contains the small, stateful utilities that support the application setup and onboarding experience. It has two focused responsibilities:

- Convert mixed installer output into normalized Agent Logs rows through `toInstallLogRows`.
- Bridge the transition from the setup wizard to the Mingo tour through a per-user browser marker and the `useTourState` and `useTourStarted` hooks.

The module is intentionally narrow. It does not execute installation commands, create the Mingo conversation, or persist the authoritative onboarding record. Instead, it normalizes data produced by those systems and coordinates the short-lived client-side handoff between them.

## Module Structure

| Source file | Responsibility | Core components |
| --- | --- | --- |
| `apps/web/src/app/(app)/setup/lib/install-log-line.ts` | Defines installer-line contracts and parses installer output into log rows. | `InstallOutputLine`, `InstallLogRow`, `toInstallLogRows` |
| `apps/web/src/app/(app)/setup/lib/tour-state.ts` | Stores and observes the local onboarding-tour bridge marker for the authenticated user. | `TourState`, `markTourStarted`, `clearTourStarted`, `useTourState`, `useTourStarted` |

## Architecture Overview

Setup Lib sits between setup UI flows and the application services that produce or consume setup state. Installer output arrives as timestamped shell lines and leaves as typed log rows. The tour marker is written by the setup flow, observed by dashboard or Mingo UI, and later superseded by the server-side onboarding progress record once the conversation exists.

```mermaid
flowchart LR
    Installer["Installer Output"] --> LogParser["Install Log Parser"]
    LogParser --> AgentLogs["Agent Logs Rows"]
    SetupWizard["Setup Wizard"] --> TourMarker["Per User Local Storage Marker"]
    TourMarker --> Dashboard["Dashboard Redirect"]
    TourMarker --> MingoPanel["Mingo Panel"]
    MingoPanel --> Conversation["Tour Conversation"]
    Conversation --> ServerProgress["Server Onboarding Progress"]
    AuthStore["Authenticated User Store"] --> TourMarker
```

## Log Normalization

### Input Contract

`InstallOutputLine` represents one line received from an installer process:

- `text` is the unmodified line content.
- `receivedAt` is the time the shell or transport delivered the line to the frontend.

`toInstallLogRows` accepts a read-only array of these values and returns `InstallLogRow` objects with the columns used by Agent Logs:

- `time` — the timestamp associated with the message.
- `level` — a generated `DeviceLogLevel` value.
- `message` — the displayable message text.

Blank or whitespace-only lines are discarded because they represent terminal spacing rather than log events.

### Recognition Order

Each non-blank line is classified in a deterministic order. The first matching format wins:

1. **JSON log lines** — Lines beginning with `{` are parsed as JSON. A valid entry must contain string `message` and `level` properties. Its `timestamp` is used when it parses as a valid date; otherwise `receivedAt` is used.
2. **Compact tracing lines** — Lines with an ISO-like timestamp followed by `TRACE`, `DEBUG`, `INFO`, `WARN`, or `ERROR` use the embedded timestamp and level. `TRACE` is intentionally mapped to `DEBUG` because the application log-level enum does not preserve a separate trace level.
3. **Doctor check lines** — Lines such as `[+] Admin privileges` use the check marker to determine the level.
4. **Indented continuations** — A line indented by at least four spaces becomes its own row, inherits the preceding row's level, and uses the arrival time. This preserves multi-line diagnostics while keeping the Agent Logs row model flat.
5. **Shell output fallback** — All other lines use `receivedAt`. Lines beginning with `curl: (<number>)`, `error`, `fatal`, or `failed` are classified as errors; other unrecognized output is classified as informational.

### Doctor Check Mapping

| Marker | Meaning | Resulting level |
| --- | --- | --- |
| `+` | Passed check | `INFO` |
| `x` | Failed check | `ERROR` |
| `!` | Warning | `WARN` |
| `i` | Information | `INFO` |

Doctor text after the marker is retained as the row message. Leading and trailing whitespace is removed from fallback and continuation messages, while structured messages are retained as parsed.

### Log Parsing Flow

```mermaid
flowchart TD
    Start["Receive Installer Line"] --> Blank{{"Blank Line?"}}
    Blank -->|"Yes"| Drop["Drop Line"]
    Blank -->|"No"| Json{{"Valid JSON Log?"}}
    Json -->|"Yes"| JsonRow["Use JSON Message, Level, and Timestamp"]
    Json -->|"No"| Tracing{{"Compact Tracing Format?"}}
    Tracing -->|"Yes"| TracingRow["Use Embedded Timestamp and Level"]
    Tracing -->|"No"| Doctor{{"Doctor Check Format?"}}
    Doctor -->|"Yes"| DoctorRow["Map Check Marker to Level"]
    Doctor -->|"No"| Continuation{{"Indented Continuation?"}}
    Continuation -->|"Yes"| ContinuationRow["Inherit Previous Level"]
    Continuation -->|"No"| Failure{{"Failure Prefix?"}}
    Failure -->|"Yes"| ErrorRow["Use ERROR and Arrival Time"]
    Failure -->|"No"| InfoRow["Use INFO and Arrival Time"]
```

### Timestamp and Level Fallbacks

The parser keeps the timestamp that the source line can safely provide:

- Structured JSON and tracing lines use their embedded timestamp when it is valid.
- Doctor lines, continuations, and shell fallback lines use `receivedAt`.
- Invalid or missing JSON timestamps fall back to `receivedAt`.
- Unknown structured levels are normalized by `normalizeDeviceLogLevel`, which falls back to `INFO`.

This gives the UI a complete row for every meaningful installer line without allowing malformed timestamps or levels to escape into the display model.

## Tour State

### Purpose

`TourState` is a temporary client-side bridge for the “Start with Mingo” action. The setup wizard may navigate away before the Mingo panel creates the tour conversation. The marker lets the redirected dashboard and panel recognize that the tour has begun during that gap.

The server's `userOnboardingProgress.tourDialogId` remains the lasting onboarding record. The local marker is not a replacement for that record and should not be treated as proof that the conversation already exists.

### Storage Model

The marker is stored in browser `localStorage` using a user-scoped key:

```text
openframe:onboarding-tour:<userId>
```

The stored JSON has one required property:

```json
{
  "startedAt": "2026-10-23T10:00:00.000Z"
}
```

User scoping prevents one authenticated user's setup state from being read as another user's state on the same browser profile. The implementation does not expose a storage migration or expiration policy; clearing the marker is an explicit operation performed by `clearTourStarted`.

### Public Operations

| API | Behavior |
| --- | --- |
| `markTourStarted(userId)` | Writes the current ISO timestamp when the user has no existing marker. Existing markers are preserved. |
| `clearTourStarted(userId)` | Removes the user's marker and notifies subscribers. |
| `useTourState()` | Returns the parsed `TourState` for the current authenticated user or `null`. |
| `useTourStarted()` | Returns whether `useTourState()` has a marker. |

All storage access is guarded. Missing user IDs, server-side execution, unavailable storage, malformed JSON, private browsing restrictions, and blocked storage resolve to `null` or a no-op rather than throwing into the setup UI.

### React Subscription Behavior

The hook uses `useSyncExternalStore` to make local storage observable by React:

- The module maintains a set of in-process listeners.
- Writes call `notify()` after attempting the storage operation.
- Subscriptions also listen for the browser `storage` event, allowing another document to trigger reevaluation.
- The server snapshot is always `null`, which keeps server rendering deterministic and avoids reading browser storage during SSR.
- Parsed values are cached by their raw JSON string so unchanged storage content retains object identity across reads.

The `useAuthStore` selector supplies the current user ID. When the user is absent, the hook returns `null` and does not access storage.

### Tour Handoff Flow

```mermaid
sequenceDiagram
    participant User
    participant Wizard as "Setup Wizard"
    participant Storage as "Browser Local Storage"
    participant Dashboard
    participant Mingo as "Mingo Panel"
    participant Server as "Onboarding Progress"

    User->>Wizard: Start with Mingo
    Wizard->>Storage: Store user-scoped startedAt marker
    Wizard->>Dashboard: Navigate away from setup
    Dashboard->>Storage: Observe marker through useSyncExternalStore
    Dashboard->>Mingo: Allow tour handoff
    Mingo->>Server: Create tour conversation
    Server-->>Mingo: Persist tourDialogId
    Mingo->>Storage: Clear temporary marker when onboarding is reset
```

## Error Handling and Edge Cases

### Installer Output

- Malformed JSON is treated as ordinary text and continues through the remaining recognition rules.
- JSON without string `message` or `level` is not considered a structured log line.
- Invalid embedded timestamps never produce an invalid `Date` in the result.
- A continuation line with no prior row is treated as ordinary shell output because there is no level to inherit.
- The parser preserves every non-blank line as one or more output rows; it does not concatenate continuation text into the previous row.

### Tour Marker

- Calling marker functions without a user ID has no effect.
- Calling browser-only operations during server rendering has no effect.
- Invalid stored JSON is ignored.
- A storage exception does not prevent the in-memory notification from being attempted.
- `markTourStarted` is idempotent for an existing readable marker and does not refresh `startedAt`.

## Responsibilities and Boundaries

Setup Lib is a translation and coordination layer rather than a transport or persistence service:

- It does not start or monitor the installer process.
- It does not define the `DeviceLogLevel` enum; it consumes the generated enum and the device log-level normalizer.
- It does not own authentication; it reads the current user ID from the authentication store.
- It does not create the Mingo conversation or write server onboarding progress.
- It does own the local marker format, local storage key construction, parsing, and React subscription lifecycle.

## Maintenance Guidance

When adding installer formats, preserve the existing recognition order and add a narrowly scoped classifier before the generic fallback. Every new format should define its timestamp and level fallback behavior. When changing tour state, keep the local marker user-scoped and maintain a `null` server snapshot so the hook remains safe for SSR. Changes to the marker shape should also account for malformed or older values because local storage can outlive application deployments.

## Source Location

The module is implemented under `apps/web/src/app/(app)/setup/lib/` in the OpenFrame OSS Frontend repository. The module currently consists of `install-log-line.ts` and `tour-state.ts` and has no child sub-modules.
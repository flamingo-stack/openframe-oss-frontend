# Schedule Archive Types

The Schedule Archive Types module defines the option contract used when archiving or restoring a schedule and documents the schedule archive workflow exposed by the schedule archive hook. The implementation is part of the web application's schedule scripts area and coordinates Relay mutations, local record updates, list refresh signaling, and user-facing toast feedback.

The module's core type is `SetArchivedOptions`. It is consumed by `useScheduleArchiveMutations`, while `useScheduleArchive` provides a record-oriented toggle that chooses the archive direction from the schedule's current status.

## Module Location and Scope

The module is implemented in [`use-schedule-archive.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/scripts/schedule/hooks/use-schedule-archive.ts).

It belongs to the schedule functionality under the web application and is represented in the shared type index as `schedule-archive-types`. The extracted core component is:

- `SetArchivedOptions`

The source file also exports the runtime hooks that use this contract:

- `useScheduleArchiveMutations`
- `useScheduleArchive`

The module does not define a schedule model. It receives schedule detail data from the schedule domain and uses the `ScriptStatus.ARCHIVED` value to determine the current state.

## Responsibilities

Schedule Archive Types supports four related responsibilities:

1. **Mutation configuration** — allows callers to provide a Relay store updater and completion or error callbacks.
2. **Archive direction selection** — selects the archive or unarchive GraphQL mutation from a boolean flag or the schedule's current status.
3. **Cache and list consistency** — marks the `scriptSchedules` list as changed after a successful mutation so the visible paged list can read its page again.
4. **User feedback** — reports successful archive and restore operations, and converts Relay errors into a destructive toast message.

## Architecture Overview

```mermaid
flowchart LR
    Consumer["Schedule page or schedules table"] --> Hook["useScheduleArchive"]
    Hook --> Mutations["useScheduleArchiveMutations"]
    Mutations --> Archive["Archive schedule mutation"]
    Mutations --> Unarchive["Unarchive schedule mutation"]
    Archive --> Relay["Relay store and server"]
    Unarchive --> Relay
    Relay --> Status["Schedule status record"]
    Mutations --> Refresh["scriptSchedules list changed"]
    Hook --> Toast["Success or error toast"]
```

The module separates record-level and list-level responsibilities. The schedule detail record receives the returned `id` and `status` fields through Relay. Lists are not manually rearranged by the hook; instead, successful operations mark the schedule list as changed, allowing the list view to request the appropriate page again.

## Core Type: `SetArchivedOptions`

`SetArchivedOptions` is an internal interface used by `useScheduleArchiveMutations().setArchived`.

```typescript
interface SetArchivedOptions {
  /** Runs on the store with the answer. */
  updater?: (store: RecordSourceSelectorProxy) => void;
  onCompleted?: () => void;
  onError?: (error: Error) => void;
}
```

### Option Reference

| Property | Type | Purpose |
|---|---|---|
| `updater` | `(store: RecordSourceSelectorProxy) => void` | Optional Relay updater that can make additional changes to the normalized store after the mutation response is received. |
| `onCompleted` | `() => void` | Optional callback invoked after a successful archive or unarchive operation and after the schedule list is marked changed. |
| `onError` | `(error: Error) => void` | Optional callback invoked when Relay reports a mutation failure. |

The options object is optional. A caller can invoke the mutation operation without supplying it, and each callback is optional independently.

## Public Hook APIs

### `useScheduleArchiveMutations`

`useScheduleArchiveMutations` exposes the low-level mutation operation:

```typescript
const {
  setArchived,
  isArchiving,
  isUnarchiving,
} = useScheduleArchiveMutations();
```

#### Returned Values

| Value | Meaning |
|---|---|
| `setArchived` | Starts an archive or unarchive operation for a schedule ID. |
| `isArchiving` | Relay mutation state for the archive operation. |
| `isUnarchiving` | Relay mutation state for the unarchive operation. |

`setArchived` accepts the following arguments:

```typescript
setArchived(
  id: string,
  archive: boolean,
  options?: SetArchivedOptions,
): void;
```

When `archive` is `true`, the hook commits `archiveScriptSchedule`. When it is `false`, it commits `unarchiveScriptSchedule`. Both mutations send an `id` variable and request the resulting `id` and `status` fields.

### `useScheduleArchive`

`useScheduleArchive` is the record-oriented convenience hook:

```typescript
const {
  isArchived,
  isArchiving,
  isPending,
  toggleArchive,
} = useScheduleArchive(schedule);
```

It accepts a `ScheduleDetailData` value, or `null` or `undefined` when no schedule is selected.

| Returned value | Meaning |
|---|---|
| `isArchived` | `true` when the schedule status is `ScriptStatus.ARCHIVED`; otherwise `false` for a supplied schedule. |
| `isArchiving` | Indicates that the archive mutation is active. |
| `isPending` | Indicates that either archive or unarchive mutation is active. |
| `toggleArchive` | Starts the direction implied by the current schedule status and optionally invokes a settled callback. |

When no schedule is supplied, `toggleArchive` returns without starting a mutation. This protects callers that render the action before schedule detail data is available.

## Mutation Contracts

The module declares two Relay GraphQL mutations.

```graphql
mutation useScheduleArchiveArchiveMutation($id: ID!) {
  archiveScriptSchedule(id: $id) {
    id
    status
  }
}

mutation useScheduleArchiveUnarchiveMutation($id: ID!) {
  unarchiveScriptSchedule(id: $id) {
    id
    status
  }
}
```

Both operations use the same minimal response shape. The returned `status` updates the schedule detail record, allowing a mounted schedule page to switch its action from Archive to Restore without an additional detail refetch.

## Archive and Restore Flow

```mermaid
flowchart TD
    Start["Caller invokes toggleArchive"] --> HasSchedule{{"Schedule available?"}}
    HasSchedule -->|"No"| Stop["Return without mutation"]
    HasSchedule -->|"Yes"| CheckStatus{{"Current status is ARCHIVED?"}}
    CheckStatus -->|"No"| CommitArchive["Commit archiveScriptSchedule"]
    CheckStatus -->|"Yes"| CommitUnarchive["Commit unarchiveScriptSchedule"]
    CommitArchive --> Result["Relay receives id and status"]
    CommitUnarchive --> Result
    Result --> MarkChanged["Mark scriptSchedules changed"]
    MarkChanged --> Complete["Run completion callback"]
    Complete --> SuccessToast["Show success toast"]
```

The boolean passed to `setArchived` is derived as `!isArchived` by the convenience hook. Callers therefore do not need to maintain a second piece of state describing which operation should run.

## Store and List Consistency

The module uses two complementary update paths:

1. **Record update:** the Relay mutation payload writes the returned `status` into the schedule record. This is sufficient for a schedule detail page that remains mounted.
2. **Paged-list refresh:** `markListChanged('scriptSchedules')` is called after either mutation succeeds. The schedules list then reads its page again because archiving changes which paged list contains the schedule.

This distinction is important: a schedule moving between active and archived lists cannot be reliably modeled as only a local field update. The server determines the resulting list membership and page contents.

```mermaid
sequenceDiagram
    participant User as "Schedule action"
    participant Hook as "Schedule archive hook"
    participant Relay as "Relay mutation"
    participant Server as "Schedule API"
    participant Lists as "Schedule lists"

    User->>Hook: Toggle archive state
    Hook->>Relay: Commit mutation with schedule ID
    Relay->>Server: archive or unarchive schedule
    Server-->>Relay: Return ID and status
    Relay-->>Hook: Update normalized schedule record
    Hook->>Lists: Mark scriptSchedules changed
    Lists->>Server: Read current list page
    Server-->>Lists: Return list membership and page data
```

## Completion and Error Behavior

`useScheduleArchive` supplies user-facing behavior around the low-level mutation:

- On success, it invokes `onSettled` first and then displays a success toast.
- On failure, it invokes `onSettled` first and then displays a destructive error toast.
- The error description is produced by `getRelayErrorMessage`, with an archive- or unarchive-specific fallback message.
- The success message includes the schedule name and identifies whether the schedule moved to Archived Schedules or back to Scripts Schedules.

The settled callback is intentionally called for both outcomes. A confirmation dialog can use it to close itself even when the server rejects the operation, preventing a failed action from leaving stale modal state on screen.

## Loading-State Semantics

The two Relay mutations expose separate loading flags:

- `isArchiving` tracks only `archiveScriptSchedule`.
- `isUnarchiving` tracks only `unarchiveScriptSchedule`.
- `isPending` combines both flags for consumers that only need a single busy state.

The convenience hook returns `isArchiving` but not `isUnarchiving` directly. Consumers that need to distinguish both directions can use `useScheduleArchiveMutations` instead.

## Dependencies and Integration Points

| Dependency | Role in the module |
|---|---|
| `useToast` from `@flamingo-stack/openframe-frontend-core/hooks` | Displays success and failure feedback. |
| React `useCallback` | Stabilizes the `toggleArchive` callback for consumers. |
| Relay `graphql` and `useMutation` | Defines and commits the archive and unarchive mutations. |
| `RecordSourceSelectorProxy` from `relay-runtime` | Types the optional Relay store updater. |
| Generated Relay mutation types | Provide type-safe mutation variables and responses. |
| `ScriptStatus` | Identifies whether the schedule is archived. |
| `getRelayErrorMessage` | Converts a Relay error into a user-readable message. |
| `markListChanged` | Signals that the `scriptSchedules` list must be refreshed. |
| `ScheduleDetailData` | Supplies the schedule ID, name, and status used by the convenience hook. |

The frontend consumes `@flamingo-stack/openframe-frontend-core` through the pinned frontend core dependency documented for the repository. The archive mutations themselves are application GraphQL operations defined in this source file.

## Usage Guidance

Use `useScheduleArchive` when a component has one schedule record and needs a single Archive or Restore action:

```typescript
const { isArchived, isPending, toggleArchive } = useScheduleArchive(schedule);

const actionLabel = isArchived ? 'Restore schedule' : 'Archive schedule';

function handleAction() {
  toggleArchive(closeConfirmation);
}
```

Use `useScheduleArchiveMutations` when a component needs direct control over the mutation direction, Relay store updates, or separate archive and unarchive loading states:

```typescript
const { setArchived, isArchiving, isUnarchiving } = useScheduleArchiveMutations();

setArchived(scheduleId, true, {
  updater: store => {
    // Apply an additional Relay store update when the caller needs one.
  },
  onCompleted: () => {
    // React to a successful archive.
  },
  onError: error => {
    // Handle the mutation failure.
  },
});
```

## Operational Invariants

The following invariants should remain true when modifying this module:

- A missing schedule must not start a mutation.
- The archive direction must match the schedule's current `ScriptStatus` value.
- Both mutation payloads must continue returning `id` and `status` so the detail record can update.
- Successful archive and unarchive operations must mark `scriptSchedules` as changed.
- Completion callbacks must run only after a successful mutation.
- The settled callback exposed by `toggleArchive` must run on both success and failure.
- User-facing failures must use the Relay error conversion helper and a direction-specific fallback.

## Summary

Schedule Archive Types provides the type contract and integration behavior for moving schedules between active and archived views. `SetArchivedOptions` gives callers controlled hooks into Relay mutation completion, failure, and store updates. `useScheduleArchiveMutations` exposes direct archive and restore operations, while `useScheduleArchive` derives the operation from the schedule status and adds consistent toast feedback. Relay updates the mounted schedule record, and `markListChanged` ensures paginated schedule lists reflect the server's authoritative membership.

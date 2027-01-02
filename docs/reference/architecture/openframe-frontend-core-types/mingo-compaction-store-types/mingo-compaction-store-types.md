# Mingo Compaction Store Types

The Mingo Compaction Store Types module defines the client-side Zustand store used to coordinate manual context compaction for Mingo dialogs. It tracks which dialog IDs currently have a compaction turn in flight and exposes idempotent start, completion, and recovery operations.

The module contains one primary contract, `MingoCompactionStore`, and one exported store hook, `useMingoCompactionStore`. It is implemented in `apps/web/src/app/(app)/mingo/stores/mingo-compaction-store.ts`.

## Purpose And Scope

The Mingo Compaction Store Types module provides a small coordination boundary between UI actions and the watcher responsible for a dialog's compaction stream:

- It records active compaction operations by dialog ID.
- It prevents duplicate compaction watchers for the same dialog.
- It removes a dialog when its compaction turn finishes.
- It provides a global reset for recovery when no watcher remains to perform cleanup.
- It exposes Zustand DevTools metadata under the name `mingo-compaction-store`.

The store does not perform compaction itself, open a stream, send a request, or interpret stream messages. Those responsibilities belong to the surrounding Mingo compaction workflow. The store only owns shared in-flight state and its transitions.

## Architecture Overview

The implementation is a Zustand store created with `create` and wrapped with the `devtools` middleware. Its state is intentionally narrow: an array of dialog IDs plus three actions.

```mermaid
flowchart LR
    UI["Mingo UI or compaction action"] --> Store["useMingoCompactionStore"]
    Store --> State["compactingDialogIds"]
    Watcher["MingoCompactionWatchers"] --> Store
    Store --> Devtools["Zustand DevTools"]
    Watcher --> Stream["Dialog chunk stream"]
```

`MingoCompactionWatchers` is described by the store's source comment as the consumer that runs one watcher per dialog ID, opens the dialog chunk stream, sends the request after the stream is live, and finishes the ID when the compaction turn ends. The store does not directly depend on a stream implementation in this file.

## Module Boundary

### Public Export

The module exports `useMingoCompactionStore`, a Zustand hook whose state shape is `MingoCompactionStore`.

### Store Contract

The `MingoCompactionStore` interface contains the following members:

| Member | Type | Responsibility |
| --- | --- | --- |
| `compactingDialogIds` | `string[]` | Dialog IDs with manual context compaction in flight. |
| `startCompaction` | `(dialogId: string) => boolean` | Attempts to register a dialog and reports whether it was newly registered. |
| `finishCompaction` | `(dialogId: string) => void` | Removes a dialog ID from the active set. |
| `resetCompactions` | `() => void` | Clears all active dialog IDs. |

The interface is local to the module. Consumers interact with the inferred Zustand store through `useMingoCompactionStore` rather than constructing `MingoCompactionStore` values directly.

## State Model

The store models active work as a list of IDs:

```text
MingoCompactionStore
  compactingDialogIds: string[]
  startCompaction(dialogId): boolean
  finishCompaction(dialogId): void
  resetCompactions(): void
```

The initial state is an empty array, meaning that no dialog has a manual compaction in flight. A dialog ID is present only while its corresponding compaction watcher is responsible for the operation.

The implementation treats the array as a set at the behavioral level: `startCompaction` rejects an existing ID, and `finishCompaction` removes every occurrence of the requested ID. The representation remains an array, preserving insertion order for active IDs.

## State Transitions

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Compacting: startCompaction(newId) returns true
    Compacting --> Compacting: startCompaction(existingId) returns false
    Compacting --> Compacting: startCompaction(newId) returns true
    Compacting --> Idle: finishCompaction(lastId)
    Compacting --> Compacting: finishCompaction(activeId)
    Compacting --> Idle: resetCompactions()
```

### Starting Compaction

`startCompaction` reads the current `compactingDialogIds` value through Zustand's `get` function. If the requested dialog ID is already present, it returns `false` and does not update state. Otherwise, it performs a functional state update that appends the ID and returns `true`.

This return value is the coordination signal for callers:

- `true` means the caller may proceed as the watcher for that dialog.
- `false` means another compaction watcher is already registered for that dialog, so the caller should not start a duplicate operation.

### Finishing Compaction

`finishCompaction` performs a functional state update and filters the requested ID from `compactingDialogIds`. Calling it for an ID that is not present is safe: the resulting array is unchanged.

### Resetting Compactions

`resetCompactions` replaces the active ID list with an empty array. It is intended for recovery situations in which no watcher remains available to call `finishCompaction` for its dialog.

## Data Flow

A typical manual compaction flow is coordinated as follows:

```mermaid
sequenceDiagram
    participant User as User
    participant Action as Compaction Action
    participant Store as Compaction Store
    participant Watcher as Compaction Watcher
    participant Stream as Dialog Chunk Stream
    User->>Action: Request manual compaction
    Action->>Store: startCompaction(dialogId)
    alt dialog is not already compacting
        Store-->>Action: true
        Action->>Watcher: Start one watcher for dialogId
        Watcher->>Stream: Open chunk stream
        Stream-->>Watcher: Stream is live
        Watcher->>Stream: Send compaction request once
        Stream-->>Watcher: Compaction turn ends
        Watcher->>Store: finishCompaction(dialogId)
    else dialog is already compacting
        Store-->>Action: false
        Action-->>User: Do not start a duplicate watcher
    end
```

The store does not prescribe how the request is sent or how the stream signals completion. It supplies the registration and cleanup points around that workflow.

## Component Interaction

The principal interaction is a single-dialog ownership handshake:

```mermaid
flowchart TD
    Request["Manual compaction request"] --> Claim["startCompaction(dialogId)"]
    Claim --> Decision{{"ID already active?"}}
    Decision -->|"Yes"| Reject["Return false"]
    Decision -->|"No"| Register["Append dialog ID"]
    Register --> Watch["Watcher owns compaction lifecycle"]
    Watch --> Complete["finishCompaction(dialogId)"]
    Complete --> Remove["Filter dialog ID"]
    Remove --> Ready["Dialog may be compacted again"]
    Reject --> Ready
    Recovery["No watcher remains"] --> Reset["resetCompactions()"]
    Reset --> Ready
```

This design keeps ownership decisions centralized. A caller does not need to inspect and mutate `compactingDialogIds` separately, which avoids a check-then-update sequence spread across multiple components.

## Implementation Details

### Zustand Store Creation

The store is created with Zustand's curried `create<MingoCompactionStore>()` form. The initializer receives:

- `set`, used to apply state updates.
- `get`, used by `startCompaction` to inspect the current active IDs.

The store is wrapped with `devtools`, using the explicit name `mingo-compaction-store`. This makes the store identifiable during development without changing its public state contract.

### Functional Updates

Both registration and cleanup use functional updates:

- Registration derives the next array from the latest state.
- Cleanup derives the filtered array from the latest state.

This is important when multiple dialogs start or finish close together because each update is based on the current store state rather than a stale value captured by a caller.

### Duplicate Prevention

Duplicate prevention occurs before registration:

1. Read `compactingDialogIds`.
2. Test membership with `includes(dialogId)`.
3. Return `false` without calling `set` when the ID is already present.
4. Otherwise append the ID and return `true`.

The store therefore provides a simple per-dialog claim operation. It does not prevent different dialog IDs from compacting concurrently.

## Invariants And Behavioral Guarantees

The implementation establishes these practical invariants:

- A successful `startCompaction` adds exactly one requested dialog ID.
- A repeated `startCompaction` for an active dialog returns `false` and does not add another entry.
- `finishCompaction` leaves no matching ID in the resulting array.
- Finishing an unknown ID is harmless.
- `resetCompactions` leaves the store with no active IDs.
- Active compactions for different dialog IDs can coexist.
- The store contains identifiers only; compaction payloads, stream handles, errors, and results are not stored here.

The module does not persist state across page reloads, and the supplied implementation does not define asynchronous actions, subscriptions, or error state.

## Usage Pattern

A caller that wants to claim responsibility for a dialog should use the boolean result of `startCompaction` before starting its watcher:

```typescript
const claimed = useMingoCompactionStore.getState().startCompaction(dialogId);

if (!claimed) {
  return;
}

try {
  await watchCompaction(dialogId);
} finally {
  useMingoCompactionStore.getState().finishCompaction(dialogId);
}
```

The example illustrates the store's intended lifecycle. The actual watcher function and its stream behavior are outside this module and are not defined by the supplied source.

For reactive UI state, consumers can use the hook selector form to observe the active IDs or derive whether one dialog is currently compacting:

```typescript
const isCompacting = useMingoCompactionStore(state =>
  state.compactingDialogIds.includes(dialogId),
);
```

## Failure Recovery

A watcher should normally call `finishCompaction` in its completion path, including cleanup after an error or cancellation. If a watcher is removed before it can finish, `resetCompactions` provides a coarse-grained recovery operation that clears all registrations.

Because reset is global, it should be used only when the caller knows that the remaining IDs no longer have active watchers. Clearing the list while a real watcher is still running would allow a duplicate watcher to claim the same dialog.

## Testing Considerations

Tests for the Mingo Compaction Store Types module should focus on observable state transitions rather than implementation details:

1. The initial active ID list is empty.
2. Starting a new dialog returns `true` and adds its ID.
3. Starting the same dialog twice returns `false` on the second call and preserves one registration.
4. Starting two different dialogs permits both IDs.
5. Finishing one dialog removes only that ID.
6. Finishing an unknown dialog does not disturb existing IDs.
7. Resetting clears all IDs.
8. The store can be inspected under the DevTools name `mingo-compaction-store` when development tooling is enabled.

No test components were included with the supplied module source, so the specific test runner and existing test file locations are not documented here.

## Source Reference

The implementation is available in [the Mingo Compaction Store source](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/stores/mingo-compaction-store.ts).

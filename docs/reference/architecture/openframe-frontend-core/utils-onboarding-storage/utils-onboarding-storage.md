# Utils Onboarding Storage

The Utils Onboarding Storage module provides a small persistence layer for onboarding walkthrough state. It stores completed and skipped step identifiers, a dismissal flag, and an update timestamp in browser `localStorage`. The module is delivered by the `@flamingo-stack/openframe-frontend-core` artifact and is used by applications built on the OpenFrame frontend core library.

The implementation is intentionally framework-independent. Callers supply the storage key and step identifiers, while the module owns state normalization at creation time, JSON serialization, state transitions, and browser synchronization notifications.

**Source:** [onboarding-storage.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/onboarding-storage.ts)

## Purpose And Scope

Utils Onboarding Storage is responsible for:

- Persisting onboarding state per caller-provided key.
- Loading state safely in browser and server-rendered environments.
- Marking one or more steps complete.
- Marking a step skipped while removing it from the completed set.
- Dismissing and resetting a walkthrough.
- Answering read-only questions about step and walkthrough status.
- Emitting a `localStorageUpdate` custom event after successful writes so application code can coordinate cross-tab or cross-context updates.

It does not render walkthrough UI, define the walkthrough steps, validate step identifiers, or communicate with a server. Those concerns remain with the consuming application or a higher-level onboarding hook.

## Architecture Overview

The module is a state-transition wrapper around browser storage. Every public operation that changes state follows the same read, transform, persist, and return pattern. Predicate functions reuse the loader and therefore inherit its server-side and malformed-data behavior.

```mermaid
flowchart TD
    Caller["Onboarding UI or Hook"] --> Operations["State Operations"]
    Operations --> Loader["loadOnboardingState"]
    Loader --> Storage["Browser localStorage"]
    Operations --> Transition["Create Updated State"]
    Transition --> Saver["saveOnboardingState"]
    Saver --> Storage
    Saver --> Event["localStorageUpdate Event"]
    Event --> Sync["Application Synchronization"]
    Loader --> Default["Default Onboarding State"]
```

## State Model

`OnboardingState` is the public state contract:

| Field | Type | Meaning |
| --- | --- | --- |
| `completedSteps` | `string[]` | Step identifiers that the user has completed. |
| `skippedSteps` | `string[]` | Step identifiers that the user has explicitly skipped. |
| `dismissed` | `boolean` | Whether the walkthrough itself has been dismissed. |
| `lastUpdated` | `string` | ISO timestamp written when a transition is persisted. |

The module-level default state contains empty completed and skipped arrays, `false` for `dismissed`, and an ISO timestamp created when the module is initialized. A missing key, server-side invocation, or storage parsing failure returns this default state.

### State Invariants Maintained By Transitions

The write helpers maintain the following relationships:

- Completing a step removes the same identifier from `skippedSteps`.
- Skipping a step removes the same identifier from `completedSteps`.
- Completion and skip arrays are deduplicated when a step is added.
- Dismissal does not alter completed or skipped steps.
- Reset clears both step arrays and clears the dismissal flag.
- All state-changing operations update `lastUpdated` immediately before persistence.

The loader does not validate the shape of parsed JSON. Data written by this module is well-formed, but callers should treat externally modified storage as trusted only after checking the expected fields.

## Component Responsibilities

### OnboardingState

`OnboardingState` is the TypeScript interface consumed and returned by the module. It makes the persisted schema explicit without introducing a runtime validator.

### saveOnboardingState

`saveOnboardingState(key, state)` persists a complete state object under the supplied key.

Behavior:

1. It returns without writing when `window` is unavailable, which makes the function safe to call during server rendering.
2. It serializes the state once for the storage write and again for the event payload.
3. It calls `localStorage.setItem` with the caller-provided key.
4. After a successful write, it dispatches a `CustomEvent` named `localStorageUpdate` on `window`.
5. The event detail contains `key` and `newValue`, where `newValue` is the serialized state.
6. Storage and serialization errors are caught and reported with a warning; they are not rethrown.

The event is application-specific. Consumers that listen for it should inspect `event.detail.key` before reloading state.

### loadOnboardingState

`loadOnboardingState(key)` reads and parses the state stored under the supplied key.

- On the server, it returns the default state.
- When the key is absent, it returns the default state.
- When the stored value is valid JSON, it returns the parsed value.
- When reading or parsing fails, it logs a warning and returns the default state.

Because the parsed value is cast to `OnboardingState` rather than runtime-validated, the function assumes that stored JSON follows the interface.

### markMultipleComplete

`markMultipleComplete(key, stepIds)` is the primary completion transition. It loads the current state, unions `stepIds` with `completedSteps`, removes those identifiers from `skippedSteps`, refreshes `lastUpdated`, saves the result, and returns the resulting state.

The union is implemented with a `Set`, so duplicate identifiers in the existing or incoming arrays are removed. An empty `stepIds` array still creates and persists a new state object with a refreshed timestamp.

### markStepComplete

`markStepComplete(key, stepId)` is a convenience wrapper around `markMultipleComplete(key, [stepId])`. It has the same deduplication, conflict resolution, persistence, and return behavior as the multi-step operation.

### markStepSkipped

`markStepSkipped(key, stepId)` loads the current state, adds the identifier to `skippedSteps` without duplication, removes it from `completedSteps`, refreshes `lastUpdated`, persists the result, and returns it.

Skipping therefore takes precedence over completion for the same step.

### dismissOnboarding

`dismissOnboarding(key)` sets `dismissed` to `true` while preserving all step progress. It updates `lastUpdated`, persists the state, and returns the new state.

Dismissal is independent of step completion. A dismissed walkthrough may therefore retain partially completed progress until it is reset or reopened by application logic.

### resetOnboardingState

`resetOnboardingState(key)` creates a fresh state with no completed steps, no skipped steps, and `dismissed: false`. It assigns a new ISO timestamp, persists the state, and returns it.

This is the mechanism for bringing a dismissed or partially completed walkthrough back to its initial state.

### isStepComplete, isStepSkipped, And isOnboardingDismissed

These read-only helpers load the state and evaluate one property:

- `isStepComplete(key, stepId)` checks membership in `completedSteps`.
- `isStepSkipped(key, stepId)` checks membership in `skippedSteps`.
- `isOnboardingDismissed(key)` returns the `dismissed` flag.

They do not write state and do not update `lastUpdated`.

## State Transition Flow

The following flow shows the completion and skip conflict rules.

```mermaid
flowchart LR
    Current["Current State"] --> Action{{"Which Action?"}}
    Action -->|"Complete"| Complete["Add to completedSteps"]
    Complete --> RemoveSkipped["Remove from skippedSteps"]
    Action -->|"Skip"| Skip["Add to skippedSteps"]
    Skip --> RemoveCompleted["Remove from completedSteps"]
    RemoveSkipped --> Timestamp["Update lastUpdated"]
    RemoveCompleted --> Timestamp
    Timestamp --> Persist["Persist JSON and Emit Event"]
```

## Persistence And Synchronization

### Storage Key Ownership

The module does not define a global key. Each caller supplies `key`, allowing separate walkthroughs to have independent state. Applications should use stable, namespaced keys to avoid collisions with other features in the same origin.

A key should identify the walkthrough scope rather than an individual transient render. If a walkthrough is tenant-specific, user-specific, or product-specific, that scope should be reflected in the key by the caller.

### Serialization Format

The stored value is JSON representing the complete `OnboardingState` object. A conceptual value looks like this:

```json
{
  "completedSteps": ["welcome", "connect-account"],
  "skippedSteps": ["invite-team"],
  "dismissed": false,
  "lastUpdated": "2026-01-15T12:00:00.000Z"
}
```

The example describes the schema only; step identifiers are application-defined.

### Cross-Context Event

After a successful call to `saveOnboardingState`, the module dispatches `localStorageUpdate` with this detail shape:

```typescript
{
  key: string;
  newValue: string;
}
```

This event supplements the browser storage mechanism for consumers that need an application-level notification. It is not a subscription API by itself, and the module does not register listeners or automatically update in-memory UI state.

## Runtime And Failure Behavior

### Server Rendering

Every public operation eventually reaches `loadOnboardingState` or `saveOnboardingState`. The `window` guard means reads return defaults and writes are ignored when executed outside a browser. This prevents direct access to browser globals during server rendering.

Applications should account for hydration differences: a server-rendered view may initially see the default state, while a browser-side load may find previously persisted progress.

### Storage Failures

`localStorage` may be unavailable, blocked, full, or restricted by browser privacy settings. Read and write failures are caught, logged with `console.warn`, and converted into default or no-op behavior. Callers do not receive an exception from these storage failures.

### Concurrent Updates

Each transition reads the current value and then writes a complete replacement. The resulting write is a single `localStorage.setItem` operation and is described by the implementation as an atomic update. Callers coordinating multiple browser contexts should still use the emitted event and reload the latest state rather than assuming that independently interleaved read-modify-write operations cannot overwrite one another.

## Typical Integration Sequence

A walkthrough integration generally follows this sequence:

1. Choose a stable storage key for the walkthrough.
2. Load the state when the walkthrough or its controller initializes.
3. Render step status using the read-only predicates or the loaded state.
4. Call `markStepComplete` when a user finishes a step.
5. Call `markStepSkipped` when a user skips a step.
6. Call `dismissOnboarding` when the user closes the walkthrough.
7. Listen for `localStorageUpdate` if another tab or application surface must refresh.
8. Call `resetOnboardingState` when the user explicitly restarts onboarding.

The module does not impose a step ordering or determine whether a skipped step should be revisited. Those policies belong to the caller.

## Maintenance Considerations

- Preserve the serialized field names because existing browser data depends on them.
- Keep step identifiers stable when possible; renaming an identifier makes previously stored progress appear lost for that step.
- If the schema gains fields, update the default state and every state-construction path, especially reset and transition helpers.
- If runtime validation is introduced, preserve the current safe fallback behavior for malformed values unless callers are deliberately migrated to error handling.
- Keep the `localStorageUpdate` event detail compatible with existing listeners.
- Test both browser and server-rendered execution paths, including unavailable storage, malformed JSON, duplicate step identifiers, completion-after-skip, skip-after-completion, dismissal, and reset.

## Summary

Utils Onboarding Storage is a focused browser persistence utility for onboarding progress. Its public contract consists of one state interface, one loader, one saver, five state-changing helpers, and three predicates. The core design keeps transitions immutable at the object level, deduplicates step collections, resolves completion-versus-skip conflicts consistently, tolerates server execution and storage failures, and exposes successful writes through a custom synchronization event.

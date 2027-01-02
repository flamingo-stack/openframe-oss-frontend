# Onboarding Storage

The Onboarding Storage module provides a small, browser-safe persistence layer for onboarding walkthrough state. It stores completed and skipped step identifiers, records whether a walkthrough was dismissed, and emits an application-level update event after writes so other parts of the frontend can react to changes.

The implementation is supplied by the OpenFrame frontend core library and is consumed at runtime by applications in the OpenFrame OSS Frontend repository. The source file is [`onboarding-storage.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/onboarding-storage.ts).

## Purpose and Scope

Onboarding Storage separates persistence mechanics from walkthrough presentation. UI components and onboarding hooks can use the module to:

- Load a walkthrough's state by a caller-provided local storage key.
- Mark one or more steps complete.
- Mark a step as skipped.
- Dismiss the entire walkthrough.
- Restore a dismissed walkthrough to its initial state.
- Query completion, skip, and dismissal status.
- Remain safe during server-side rendering or other environments without a browser `window`.
- Notify the current browser context after a successful write.

The module does not define the steps themselves, render onboarding UI, validate step identifiers, or synchronize with a remote service. The caller owns the storage key and the meaning of each step identifier.

## Architectural Position

Onboarding Storage is a utility-layer module in the frontend core library. It sits between onboarding presentation logic and the browser's local storage API.

```mermaid
flowchart TD
    OnboardingUi["Onboarding UI"] --> OnboardingController["Onboarding Controller or Hook"]
    OnboardingController --> StorageApi["Onboarding Storage API"]
    StorageApi --> BrowserGuard["Browser Environment Guard"]
    BrowserGuard --> LocalStorage["Browser localStorage"]
    StorageApi --> UpdateEvent["localStorageUpdate CustomEvent"]
    UpdateEvent --> OtherConsumers["Other Same-Tab Consumers"]
```

The module is intentionally independent of a particular framework component. Any application code that can provide a key and step identifiers can use it.

## State Model

The `OnboardingState` interface is the persisted contract:

| Field | Type | Meaning |
| --- | --- | --- |
| `completedSteps` | `string[]` | Step identifiers that have been completed. |
| `skippedSteps` | `string[]` | Step identifiers that have been skipped. |
| `dismissed` | `boolean` | Whether the complete walkthrough has been dismissed. |
| `lastUpdated` | `string` | ISO timestamp generated when a state-changing operation writes state. |

A new or unavailable state uses the following logical defaults:

```typescript
const defaultState = {
  completedSteps: [],
  skippedSteps: [],
  dismissed: false,
  lastUpdated: "<current ISO timestamp>"
};
```

The implementation does not enforce mutual exclusion between the two arrays when loading arbitrary stored data. Its state-changing operations do enforce the expected relationship for the step being changed:

- Completing steps removes those identifiers from `skippedSteps`.
- Skipping a step removes that identifier from `completedSteps`.
- Resetting clears both arrays and sets `dismissed` to `false`.

## Public API

### `OnboardingState`

`OnboardingState` is the TypeScript interface used by `saveOnboardingState` and returned by state-changing helpers. It is also the shape expected from parsed local storage data.

### `saveOnboardingState(key, state)`

Serializes `state` with `JSON.stringify` and writes it under `key` using `localStorage.setItem`.

After a successful write, it dispatches a `localStorageUpdate` custom event on `window`. The event detail contains:

```typescript
type LocalStorageUpdateDetail = {
  key: string;
  newValue: string;
};
```

The event is dispatched only after the local storage write succeeds. Serialization or storage failures are caught and logged with a module-prefixed warning; the function does not rethrow the error.

### `loadOnboardingState(key)`

Reads and parses the JSON value stored under `key`.

It returns the default state when:

- `window` is unavailable, such as during server-side rendering.
- No value exists for the key.
- The stored value cannot be parsed as JSON.
- A local storage access error is thrown.

A parse or access failure is logged with a module-prefixed warning. The function does not validate individual fields after parsing, so callers should treat persisted data as application-owned data and use stable schemas and keys.

### `markMultipleComplete(key, stepIds)`

Loads the current state, merges `stepIds` into `completedSteps`, removes the same identifiers from `skippedSteps`, updates `lastUpdated`, persists the resulting state, and returns it.

The merge uses a `Set`, so duplicate identifiers are removed. Existing completion order is retained before newly introduced identifiers are appended.

This is the batch operation used by `markStepComplete` and is useful when a single user action completes several logically related steps.

### `markStepComplete(key, stepId)`

Convenience wrapper around `markMultipleComplete(key, [stepId])`. It returns the newly persisted state.

### `markStepSkipped(key, stepId)`

Loads the current state, adds `stepId` to `skippedSteps` without duplicates, removes it from `completedSteps`, updates `lastUpdated`, persists the result, and returns the new state.

### `dismissOnboarding(key)`

Loads the current state, sets `dismissed` to `true`, updates `lastUpdated`, persists the result, and returns the new state. It does not alter either step array.

### `resetOnboardingState(key)`

Creates a fresh state with no completed or skipped steps and `dismissed: false`, then persists and returns it. This is the operation used to make a dismissed walkthrough available again.

### `isStepComplete(key, stepId)`

Loads the state and returns whether `completedSteps` includes `stepId`.

### `isStepSkipped(key, stepId)`

Loads the state and returns whether `skippedSteps` includes `stepId`.

### `isOnboardingDismissed(key)`

Loads the state and returns the `dismissed` flag.

## Write And Read Flow

Every state-changing helper follows the same read, transform, write, and return pattern. The query helpers perform only the read and predicate evaluation portions.

```mermaid
sequenceDiagram
    participant UI as "Onboarding UI"
    participant Store as "Onboarding Storage"
    participant Browser as "Browser localStorage"
    participant Listeners as "Same-Tab Listeners"
    UI->>Store: "Call state-changing helper with key"
    Store->>Browser: "Read JSON state"
    Browser-->>Store: "Stored value or no value"
    Store->>Store: "Apply step or dismissal transition"
    Store->>Browser: "Write serialized state"
    Browser-->>Store: "Write succeeds or throws"
    Store-->>Listeners: "Dispatch localStorageUpdate"
    Store-->>UI: "Return resulting state"
```

For a read-only query, the flow ends after loading and evaluating the relevant field:

```mermaid
flowchart LR
    Query["Status Query"] --> Load["loadOnboardingState"]
    Load --> State["OnboardingState"]
    State --> Predicate["includes or boolean check"]
    Predicate --> Result["Boolean Result"]
```

## State Transitions

The state transitions are deterministic for a given stored state and input identifier.

```mermaid
flowchart TD
    Initial["Initial State"] --> Complete["Mark Step Complete"]
    Initial --> Skip["Mark Step Skipped"]
    Initial --> Dismiss["Dismiss Walkthrough"]
    Complete --> Completed["Step in completedSteps"]
    Skip --> Skipped["Step in skippedSteps"]
    Dismiss --> Dismissed["dismissed is true"]
    Completed --> CompleteAnother["Complete More Steps"]
    Skipped --> CompleteSkipped["Complete Previously Skipped Step"]
    Dismissed --> Reset["Reset Onboarding State"]
    CompleteAnother --> Completed
    CompleteSkipped --> Completed
    Reset --> Initial
```

The important transition rules are:

| Operation | `completedSteps` | `skippedSteps` | `dismissed` |
| --- | --- | --- | --- |
| Mark complete | Add the requested identifiers | Remove those identifiers | Preserve existing value |
| Mark skipped | Remove the requested identifier | Add the identifier | Preserve existing value |
| Dismiss | Preserve existing values | Preserve existing values | Set to `true` |
| Reset | Set to `[]` | Set to `[]` | Set to `false` |

## Persistence And Synchronization

### Storage Key Ownership

The module accepts a `key` argument for every operation rather than defining a global key. This allows an application to isolate multiple walkthroughs, products, tenants, or versions by choosing distinct keys. The module does not namespace, normalize, or migrate keys.

A caller should use a stable, intentionally scoped key. For example:

```typescript
const onboardingKey = "openframe-onboarding-v1";
const state = loadOnboardingState(onboardingKey);
```

The key is part of the persistence contract. Changing it starts a new walkthrough state unless the application performs its own migration.

### Same-Tab Update Event

After a successful write, `saveOnboardingState` dispatches a `CustomEvent` named `localStorageUpdate` on `window`. The event detail includes the affected key and the serialized new value. Consumers can filter events by `detail.key` when several walkthroughs share the same page.

This event is an application-level notification. It is not the browser's native `storage` event and is not itself a cross-tab transport. Cross-tab behavior requires a separate listener or adapter that bridges browser storage events into the application's update mechanism.

### Atomic Update Intent

The module performs each state change as one serialized write and emits one update event. `markMultipleComplete` also ensures that a batch of step identifiers is represented by one resulting state. However, the read-modify-write sequence cannot provide distributed locking between independent browser tabs. If multiple tabs update the same key concurrently, the last write can overwrite an earlier write.

## Runtime And Error Behavior

### Server-Side Rendering Safety

Every public operation ultimately uses `loadOnboardingState` or `saveOnboardingState`, both of which guard access to `window`. In a non-browser environment:

- Reads return the default state.
- Writes return without attempting persistence.
- State-changing helpers still return the calculated state, but no browser storage is modified.

This makes the module safe to call during rendering, provided the caller understands that server-side changes are not persisted.

### Local Storage Failures

Browser storage can fail because of disabled storage, quota limits, privacy settings, malformed data, or other browser-specific conditions. The module catches failures during reads, parsing, serialization, and writes, logs a warning, and falls back where applicable.

Because write failures are not thrown back to the caller, an application that needs to distinguish persisted state from in-memory state should provide its own observability or verify the result with a subsequent load.

### Malformed Stored Values

If a key contains invalid JSON, loading returns the default state. If it contains valid JSON with an unexpected shape, the current implementation casts the parsed value to `OnboardingState` without field-level validation. Applications should avoid sharing onboarding keys with unrelated data and should consider versioned keys when changing the state schema.

## Typical Usage Pattern

A walkthrough controller can combine the helpers as follows:

```typescript
const key = "openframe-onboarding-v1";

const state = loadOnboardingState(key);

if (isOnboardingDismissed(key)) {
  // Keep the walkthrough hidden until the user explicitly resets it.
}

if (!isStepComplete(key, "connect-agent") && !isStepSkipped(key, "connect-agent")) {
  // Present the step to the user.
}

markStepComplete(key, "connect-agent");
markStepSkipped(key, "invite-technician");
dismissOnboarding(key);

// A settings action can make the walkthrough available again.
resetOnboardingState(key);
```

For multi-step actions, prefer the batch operation so the transition is represented by one state object and one write:

```typescript
markMultipleComplete(key, ["create-account", "connect-agent", "invite-technician"]);
```

## Integration Guidance

- Keep step identifiers stable across renders and sessions.
- Use a dedicated key for each logically independent walkthrough.
- Use `markMultipleComplete` when one action completes several steps.
- Treat `dismissed` as a walkthrough-level preference, not as evidence that every step was completed.
- Filter `localStorageUpdate` notifications by storage key.
- Do not depend on local storage for authoritative, security-sensitive, or server-required workflow state.
- Consider a versioned key when changing the persisted state contract.
- Do not assume that a successful helper return means the browser persisted the value, because storage failures are intentionally swallowed.

## Responsibilities And Boundaries

| Concern | Onboarding Storage | Owning Application Code |
| --- | --- | --- |
| Persist JSON state in browser storage | Yes | No |
| Define walkthrough steps | No | Yes |
| Choose storage keys | No | Yes |
| Render cards, dialogs, or progress UI | No | Yes |
| Enforce application-specific step permissions | No | Yes |
| Provide remote persistence or migration | No | Yes |
| Notify same-tab listeners after writes | Yes | Consumers decide how to react |
| Validate arbitrary stored schema fields | No | Yes, if required |

## Operational Considerations

Onboarding state is client-local and can be cleared by browser settings, private browsing behavior, storage eviction, or a user clearing site data. It should therefore be treated as a convenience and personalization layer rather than a durable record of user activity.

The persisted state contains step identifiers and a timestamp, but no user-entered onboarding payload is defined by this module. Applications should still avoid placing secrets or sensitive data in the state object and should remember that local storage is readable by JavaScript running on the same origin.

## Source And Ownership

Onboarding Storage is implemented in the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. Refer to the verified source file for the authoritative implementation:

- [`onboarding-storage.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/onboarding-storage.ts)

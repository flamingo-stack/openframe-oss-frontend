# Ui Onboarding State Hooks

The Ui Onboarding State Hooks module provides the React state layer for multi-step onboarding experiences. It combines local component state with the persistent onboarding storage utilities from the OpenFrame frontend core library, allowing a client application to mark steps complete or skipped, dismiss or reset an onboarding flow, and react to updates made in another browser tab.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. Its implementation is in [`use-onboarding-state.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-onboarding-state.ts).

## Module Scope

Ui Onboarding State Hooks contains two public TypeScript definitions:

- `OnboardingStepConfig`, the presentation and behavior contract for one onboarding step.
- `useOnboardingState`, the React hook that reads and mutates persisted onboarding progress.

The hook delegates persistence to the library's onboarding storage functions rather than writing to `localStorage` directly. It also consumes the library's local-storage event parser so that changes can be synchronized across browser contexts.

## Architecture Overview

```mermaid
flowchart LR
    Consumer["Onboarding Component"] --> Hook["useOnboardingState"]
    Hook --> React["React State and Effects"]
    Hook --> Storage["Onboarding Storage Utilities"]
    Hook --> Events["Local Storage Event Parser"]
    Storage --> Browser["Browser Local Storage"]
    Events --> Browser
    Browser --> Events
    Events --> Hook
```

The consumer supplies a storage key and uses the returned state and callbacks to render the onboarding UI. The hook owns the synchronization boundary: storage utilities perform persistence, while React state ensures the consumer re-renders immediately after each mutation.

## Core Components

### Onboarding Step Config

`OnboardingStepConfig` describes the data and actions needed to render an onboarding step:

```typescript
interface OnboardingStepConfig {
  id: string;
  title: string;
  description: string;
  actionIcon: (color?: string) => ReactNode;
  actionText: string;
  completedText: string;
  onAction: () => void | Promise<void>;
  onSkip?: () => void;
  checkComplete?: () => boolean | Promise<boolean>;
}
```

The interface intentionally separates display metadata from progress state:

- `id` is the stable identifier used by `isStepComplete`, `isStepSkipped`, and `allStepsComplete`.
- `title`, `description`, `actionText`, and `completedText` support consistent step presentation.
- `actionIcon` produces a renderable icon and may receive a color chosen by the caller.
- `onAction` supports synchronous and asynchronous work performed by the step.
- `onSkip` is optional because not every step can be skipped.
- `checkComplete` is optional and lets a consumer derive completion from external or asynchronous conditions before persisting it.

The hook does not invoke `onAction`, `onSkip`, or `checkComplete`. Those callbacks are configuration for the consuming onboarding UI; the hook only evaluates step identifiers against persisted completion and skip lists.

### useOnboardingState

`useOnboardingState` is a client-side React hook with the following usage shape:

```typescript
const onboarding = useOnboardingState(storageKey?: string);
```

The default storage key is `openframe-onboarding-state`. Passing a custom key allows multiple independent onboarding flows to coexist in the same browser storage area.

The returned object contains:

| Member | Purpose |
| --- | --- |
| `state` | The current persisted `OnboardingState` snapshot. |
| `markComplete(stepId)` | Persists one completed step and updates the hook immediately. |
| `markSkipped(stepId)` | Persists one skipped step and updates the hook immediately. |
| `dismissOnboarding()` | Persists dismissal of the onboarding flow. |
| `resetOnboarding()` | Clears or resets persisted onboarding progress through the storage utility. |
| `markMultipleComplete(stepIds)` | Persists completion for several steps in one operation. |
| `isStepComplete(stepId)` | Returns whether the step identifier is in the completed-step collection. |
| `isStepSkipped(stepId)` | Returns whether the step identifier is in the skipped-step collection. |
| `allStepsComplete(steps)` | Returns `true` when every supplied step is complete or skipped. |

## Initialization And Persistence

On the initial render, the hook initializes its `state` by calling `loadOnboardingState(storageKey)`. This gives the onboarding UI a storage-backed snapshot without requiring a separate loading phase in the hook.

Mutation callbacks use the corresponding storage utility and then replace local state with the returned snapshot:

```mermaid
flowchart TD
    Start["User Action"] --> Decision{{"Which Mutation?"}}
    Decision -->|"Complete"| Complete["markStepComplete"]
    Decision -->|"Skip"| Skip["markStepSkipped"]
    Decision -->|"Dismiss"| Dismiss["dismissOnboarding"]
    Decision -->|"Reset"| Reset["resetOnboardingState"]
    Decision -->|"Several Steps"| Multiple["markMultipleComplete"]
    Complete --> Snapshot["Return New Onboarding State"]
    Skip --> Snapshot
    Dismiss --> Snapshot
    Reset --> Snapshot
    Multiple --> Snapshot
    Snapshot --> Render["Update React State and Re-render"]
```

This pattern keeps persistence atomic from the hook's perspective: each action receives the new snapshot from storage and uses that snapshot as the source for the next render. The hook does not maintain a second, independently merged progress model.

## Cross-Tab Synchronization

The hook registers a `localStorageUpdate` listener in an effect. The listener performs three checks and actions:

1. It parses the event with `readLocalStorageUpdateDetail`.
2. It ignores events whose storage key does not equal the hook's current `storageKey`.
3. For a matching key, it reloads the state from storage and updates React state.

The event listener is removed when the component unmounts or when `storageKey` changes. This prevents stale listeners from responding to a previous onboarding flow.

```mermaid
sequenceDiagram
    participant TabA as "Current Tab"
    participant Storage as "Browser Storage"
    participant TabB as "Other Tab"
    TabA->>Storage: Persist onboarding mutation
    Storage-->>TabB: Emit localStorageUpdate
    TabB->>TabB: Parse event detail
    alt matching storage key
        TabB->>Storage: Reload onboarding state
        Storage-->>TabB: Return current snapshot
        TabB->>TabB: Update React state
        TabB-->>TabB: Re-render onboarding UI
    else different storage key
        TabB-->>TabB: Ignore event
    end
```

The event protocol is intentionally narrower than a generic storage listener. Only events that identify the configured key can affect a hook instance, so unrelated persisted data does not cause onboarding state changes.

## Completion Semantics

`isStepComplete` checks membership in `state.completedSteps`. `isStepSkipped` checks membership in `state.skippedSteps`. Both callbacks are memoized with the relevant state collection as a dependency, which keeps their identities stable until that collection changes.

`allStepsComplete` applies an inclusive completion rule:

```typescript
const complete = steps.every(
  step => isStepComplete(step.id) || isStepSkipped(step.id),
);
```

Therefore, a step is considered resolved when it is either completed or skipped. The method does not inspect titles, callbacks, or `checkComplete`; callers must invoke their own checks and persist the result when external work proves a step complete.

## State Update Behavior

Every mutation updates two React state paths:

- `setState(newState)` replaces the observable onboarding snapshot.
- An internal counter is incremented to force an additional render.

The same two updates are performed after a matching cross-tab event. The counter is not part of the public API and does not represent onboarding data. It acts as an explicit render invalidation mechanism alongside the storage snapshot, which is useful when consumers rely on hook-derived callback values or storage-backed state transitions being reevaluated immediately.

## Typical Integration Flow

A consumer generally follows this sequence:

1. Define a stable array of `OnboardingStepConfig` objects.
2. Call `useOnboardingState` with the default key or a flow-specific key.
3. Render each step using `isStepComplete` and `isStepSkipped`.
4. Run the step's `onAction` callback in the UI layer.
5. Call `markComplete(step.id)` after the action succeeds, or `markSkipped(step.id)` when the user skips it.
6. Use `allStepsComplete(steps)` to decide whether the flow is resolved.
7. Call `dismissOnboarding()` when the user closes the flow without completing every step.
8. Offer `resetOnboarding()` when the user needs to replay the walkthrough.

```mermaid
flowchart TD
    Configure["Configure Onboarding Steps"] --> Load["Load Persisted State"]
    Load --> Render["Render Current Step Status"]
    Render --> Action{{"User Chooses Action"}}
    Action -->|"Finish Step"| Complete["Mark Complete"]
    Action -->|"Skip Step"| Skipped["Mark Skipped"]
    Action -->|"Close Flow"| Dismiss["Dismiss Onboarding"]
    Complete --> More{{"All Steps Resolved?"}}
    Skipped --> More
    More -->|"No"| Render
    More -->|"Yes"| Finished["Show Completed Experience"]
    Dismiss --> End["Hide Onboarding"]
```

## Dependency Boundaries

The hook's direct dependencies are all provided by `@flamingo-stack/openframe-frontend-core`:

- React supplies `useState`, `useEffect`, and `useCallback`.
- The onboarding storage utility supplies `OnboardingState`, state loading, and mutation operations. Its implementation is documented in [`onboarding-storage.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/onboarding-storage.ts).
- The storage-event utility parses the custom update event. Its implementation is documented in [`storage-event.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/storage-event.ts).

The hook has no network, NATS, or server-side persistence responsibility. Its state is browser-local and keyed by the caller-provided storage key.

## Operational Considerations

### Storage Key Stability

Use a stable key for the lifetime of a particular onboarding flow. Changing the key selects a different persisted state and also causes the synchronization effect and mutation callbacks to bind to the new key.

### Step Identifier Stability

Step identifiers are the persistence contract. Changing an identifier makes an existing completion or skip entry appear unrelated, so identifiers should remain stable across UI copy or layout changes.

### Browser Context

The module is marked as a client module and relies on browser storage and `window` event APIs. It should be used from client-rendered components rather than code that executes exclusively on the server.

### Dismissal Versus Completion

Dismissal is a flow-level state transition, while completion and skipping are step-level transitions. A dismissed flow should not be interpreted as every step being complete; use `allStepsComplete` when the distinction matters.

## Testing Guidance

Tests for consumers of this hook should verify:

- A custom storage key is passed consistently to the hook and its callbacks.
- Completing, skipping, dismissing, resetting, and bulk-completing steps update the rendered state.
- `allStepsComplete` returns `false` for unresolved steps and `true` when every step is either complete or skipped.
- An update event for another storage key is ignored.
- An update event for the active storage key reloads the latest persisted state.
- The event listener is removed when the component unmounts or the storage key changes.
- `onAction`, `onSkip`, and `checkComplete` remain the responsibility of the consuming component.

The persistence implementation has its own test surface in the OpenFrame frontend core library, while this hook should focus on React lifecycle behavior, delegation, and derived completion semantics.

## Summary

Ui Onboarding State Hooks is a small coordination layer between onboarding UI and browser-backed persistence. `OnboardingStepConfig` standardizes the step contract, while `useOnboardingState` provides immediate React updates, explicit mutation operations, derived completion checks, reset and dismissal controls, and synchronization for matching local-storage update events. The result is a reusable client-side state model that can support multiple independently keyed onboarding flows without coupling the consuming UI to storage details.

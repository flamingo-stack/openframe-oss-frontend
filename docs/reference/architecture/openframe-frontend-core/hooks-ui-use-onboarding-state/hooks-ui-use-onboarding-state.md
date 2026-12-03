# Hooks Ui Use Onboarding State

The Hooks Ui Use Onboarding State module provides a React hook for managing a multi-step onboarding experience. It keeps completion, skip, dismissal, and reset state in browser `localStorage`, exposes stable action callbacks, and refreshes its state when another part of the application publishes a matching `localStorageUpdate` event.

The module is implemented by the `useOnboardingState` hook and the `OnboardingStepConfig` type in the OpenFrame Frontend Core artifact. The application consumes that artifact at runtime through `@flamingo-stack/openframe-frontend-core`.

## Module Responsibilities

The Hooks Ui Use Onboarding State module is responsible for:

- Loading persisted onboarding state when the hook initializes.
- Updating one or more completed steps.
- Marking steps as skipped while removing them from the completed set.
- Marking the entire onboarding experience as dismissed.
- Resetting completion, skip, and dismissal state.
- Determining whether individual steps or all configured steps are complete.
- Reacting to application-level local-storage update events from another tab or application surface.
- Remaining safe during server-side rendering by delegating initial loading to a storage utility that returns a default state when `window` is unavailable.

It does not render UI, invoke step actions, validate step identifiers, or itself call the optional callbacks declared by `OnboardingStepConfig`. Those responsibilities belong to the consuming component.

## Architecture Overview

The hook is a stateful adapter between React components, the onboarding storage utilities, and the browser event channel used to notify other consumers of persistence changes.

```mermaid
flowchart LR
    Consumer["Onboarding UI Consumer"] --> Hook["useOnboardingState"]
    Hook --> ReactState["React State"]
    Hook --> Storage["Onboarding Storage Utilities"]
    Storage --> LocalStorage["Browser localStorage"]
    LocalStorage -.-> Event["localStorageUpdate Event"]
    Event --> Hook
    Config["OnboardingStepConfig"] --> Consumer
```

The hook is part of the OpenFrame Frontend Core library rather than application-specific UI. In this repository, it is an upstream dependency supplied by the `openframe-oss-lib` repository.

Source implementation: [use-onboarding-state.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-onboarding-state.ts)

## Core Components

### `OnboardingStepConfig`

`OnboardingStepConfig` describes the presentation and behavior metadata a consumer can associate with one onboarding step.

| Property | Type | Purpose |
| --- | --- | --- |
| `id` | `string` | Stable identifier used for persistence and completion checks. |
| `title` | `string` | Step heading for the consuming UI. |
| `description` | `string` | Explanatory text for the step. |
| `actionIcon` | `(color?: string) => ReactNode` | Produces the step action icon. |
| `actionText` | `string` | Label for the action that starts or performs the step. |
| `completedText` | `string` | Label shown after completion. |
| `onAction` | `() => void | Promise<void>` | Consumer-provided action handler. |
| `onSkip` | `() => void`, optional | Consumer-provided skip handler. |
| `checkComplete` | `() => boolean | Promise<boolean>`, optional | Consumer-provided completion check. |

The hook uses only the `id` field when evaluating `allStepsComplete`. The remaining fields allow a UI layer to keep step configuration and state handling together, but the hook does not automatically execute `onAction`, `onSkip`, or `checkComplete`.

### `useOnboardingState`

```typescript
useOnboardingState(storageKey?: string)
```

The optional `storageKey` defaults to `openframe-onboarding-state`. Supplying a different key isolates onboarding state, which is useful when an application has separate onboarding flows or independent experiences.

The hook returns the following values:

| Return value | Signature | Behavior |
| --- | --- | --- |
| `state` | `OnboardingState` | Current persisted onboarding snapshot. |
| `markComplete` | `(stepId: string) => void` | Marks one step complete. |
| `markSkipped` | `(stepId: string) => void` | Marks one step skipped and removes it from completion. |
| `dismissOnboarding` | `() => void` | Sets the dismissed flag. |
| `resetOnboarding` | `() => void` | Clears completed and skipped steps and clears dismissal. |
| `isStepComplete` | `(stepId: string) => boolean` | Checks membership in `completedSteps`. |
| `isStepSkipped` | `(stepId: string) => boolean` | Checks membership in `skippedSteps`. |
| `allStepsComplete` | `(steps: OnboardingStepConfig[]) => boolean` | Returns true when every supplied step is complete or skipped. |
| `markMultipleComplete` | `(stepIds: string[]) => void` | Marks several steps complete in one storage update. |

## Persisted State Model

The storage layer supplies the `OnboardingState` shape consumed by the hook:

```typescript
interface OnboardingState {
  completedSteps: string[];
  skippedSteps: string[];
  dismissed: boolean;
  lastUpdated: string;
}
```

The hook does not maintain a separate domain model. Each mutating operation reads the current storage snapshot, creates a new snapshot through the storage utility, persists it, and then places that returned snapshot into React state.

### State Invariants

The storage operations establish these practical invariants:

- Completed step identifiers are deduplicated.
- Skipped step identifiers are deduplicated.
- Completing a step removes that identifier from `skippedSteps`.
- Skipping a step removes that identifier from `completedSteps`.
- Resetting produces empty completion and skip lists and sets `dismissed` to `false`.
- Mutations update `lastUpdated` with an ISO timestamp.
- Loading invalid or absent storage data falls back to the default state in the storage utility.

The hook itself does not enforce a fixed onboarding step list. Unknown identifiers can be stored if a caller supplies them, so consumers should keep step IDs stable and centrally defined.

## State Transition Flow

Every local mutation follows the same read, transform, persist, and publish-to-React sequence.

```mermaid
flowchart TD
    Start["Consumer Invokes Hook Action"] --> Read["Load Current Onboarding State"]
    Read --> Transform["Apply Step or Flow Mutation"]
    Transform --> Persist["Persist New Snapshot"]
    Persist --> Update["Set React State"]
    Update --> Render["Re-render Consumer"]
```

### Completing Steps

`markComplete(stepId)` delegates to the multiple-step operation with a one-item array. `markMultipleComplete(stepIds)` adds the supplied identifiers using set semantics and removes those same identifiers from the skipped list.

This makes completion idempotent: completing an already completed step does not add a duplicate identifier.

### Skipping Steps

`markSkipped(stepId)` adds the identifier to `skippedSteps`, removes it from `completedSteps`, and updates the timestamp. A skipped step counts as resolved for `allStepsComplete`, but remains distinguishable from a completed step through `isStepSkipped`.

### Dismissing and Resetting

`dismissOnboarding()` sets `state.dismissed` to `true` without changing the step lists. `resetOnboarding()` clears all step decisions and sets `dismissed` to `false`, allowing the consumer to show the onboarding flow again.

## Cross-Tab And Cross-Surface Synchronization

The hook installs an effect that listens for the application-level `localStorageUpdate` event. When an event is received, it is parsed by `readLocalStorageUpdateDetail`. Events for other keys are ignored; events for the hook's `storageKey` cause the hook to reload the persisted state and update React state.

```mermaid
sequenceDiagram
    participant SurfaceA as "Onboarding Surface A"
    participant Storage as "Onboarding Storage"
    participant Browser as "Browser Storage"
    participant EventBus as "localStorageUpdate Event"
    participant SurfaceB as "Onboarding Surface B"

    SurfaceA->>Storage: Mutate onboarding state
    Storage->>Browser: Save snapshot under storageKey
    Storage->>EventBus: Publish matching update event
    EventBus-->>SurfaceB: Deliver event
    SurfaceB->>Browser: Reload snapshot
    SurfaceB->>SurfaceB: Replace React state and render
```

The event listener is attached on mount and removed during cleanup. Its effect depends on `storageKey`, so changing the key removes the old listener and installs a listener for the new key.

The event parser accepts only events with an object `detail` containing a string `key`. An optional `newValue` must be a string, `null`, or `undefined`; however, the hook uses the key as the synchronization filter and reloads from storage rather than trusting the event payload.

## Completion Evaluation

`allStepsComplete(steps)` evaluates each supplied configuration with this rule:

```text
step is resolved when isStepComplete(step.id) or isStepSkipped(step.id)
all steps are resolved when every supplied step is resolved
```

An empty array satisfies `every`, so `allStepsComplete([])` returns `true`. This is standard array semantics and should be considered when a consumer builds its list conditionally.

The function depends on the current `completedSteps` and `skippedSteps` arrays through the hook's memoized predicates. It does not call `checkComplete`; asynchronous or external completion checks must be performed by the consuming component before it calls `markComplete`.

## Lifecycle And Rendering Behavior

### Initialization

The initial React state is created by calling `loadOnboardingState(storageKey)`. During server-side rendering, the storage utility returns its default state because browser storage is unavailable. In a browser, it reads and parses the configured key.

### Mutation

Each returned mutator is wrapped in `useCallback` and depends on `storageKey`. The mutator invokes the corresponding storage operation, stores the returned snapshot in React state, and increments an internal update counter.

The internal counter is not part of the public API. It provides an explicit re-render signal alongside `setState`, which is useful when storage-backed updates need to force consumers to observe a fresh snapshot.

### Subscription Cleanup

The effect registers one `localStorageUpdate` listener and returns a cleanup function that removes that exact listener. This prevents stale listeners when the component unmounts or changes its storage key.

## Usage Pattern

A consuming component typically defines stable step configurations, reads the hook state, and chooses which action to render. The hook handles persistence and resolution checks; the component handles visual presentation and action execution.

```typescript
const onboarding = useOnboardingState('workspace-onboarding');

const steps: OnboardingStepConfig[] = [
  {
    id: 'connect-device',
    title: 'Connect a device',
    description: 'Connect the first device to begin monitoring.',
    actionIcon: color => <DeviceIcon color={color} />,
    actionText: 'Connect device',
    completedText: 'Device connected',
    onAction: async () => {
      await openDeviceConnectionFlow();
      onboarding.markComplete('connect-device');
    },
    onSkip: () => onboarding.markSkipped('connect-device'),
  },
];

const finished = onboarding.allStepsComplete(steps);
```

The example illustrates the intended separation: the component performs the action and explicitly records the outcome, while the hook supplies the state transition and persistence behavior.

## Operational Considerations

### Storage Scope

State is scoped to the browser origin and the supplied storage key. It is not server-backed and does not automatically follow a user across browsers or devices.

### Key Changes

Changing `storageKey` switches both the initial state source for the hook's callbacks and the event subscription filter. Consumers should avoid deriving the key from unstable values because doing so can switch onboarding flows unexpectedly.

### Invalid Storage Data

The storage utility catches JSON parsing failures and returns the default state. The hook therefore starts from a usable state when the stored value is absent or malformed, while the malformed value's cleanup or replacement remains the responsibility of the storage layer or application.

### Dismissal Versus Completion

Dismissal is independent of step resolution. A dismissed onboarding flow can still contain completed or skipped steps, and resetting clears both the dismissal flag and all step decisions.

### Accessibility And UI Responsibilities

The hook exposes no markup, focus management, announcements, or keyboard behavior. Consumers must provide accessible labels and controls using the text and icons described by `OnboardingStepConfig`.

## Testing Guidance

Tests for consumers of this module should cover:

- Initial rendering with no stored state.
- Loading a previously completed, skipped, or dismissed state.
- Completing one step and completing several steps together.
- Confirming that completion removes a step from the skipped set.
- Confirming that skipping removes a step from the completed set.
- Treating skipped steps as resolved in `allStepsComplete`.
- Resetting the flow to its default state.
- Ignoring `localStorageUpdate` events for another key.
- Reloading state after a matching `localStorageUpdate` event.
- Removing the event listener when the component unmounts.
- Rendering safely when browser globals are unavailable during server-side rendering.

Because `OnboardingStepConfig` contains React nodes and callbacks, tests can keep those fields minimal and focus assertions on stable step IDs and the returned `OnboardingState`.

## Dependency Summary

| Dependency | Role | Origin |
| --- | --- | --- |
| `loadOnboardingState` | Reads the persisted snapshot and provides the default state during server rendering or parse failure. | OpenFrame Frontend Core, onboarding storage utilities |
| `markStepComplete` | Implements single-step completion through the multiple-step update path. | OpenFrame Frontend Core, onboarding storage utilities |
| `markStepSkipped` | Persists a skipped step and removes conflicting completion. | OpenFrame Frontend Core, onboarding storage utilities |
| `dismissOnboarding` | Persists the flow-level dismissal flag. | OpenFrame Frontend Core, onboarding storage utilities |
| `markMultipleComplete` | Persists deduplicated completion for multiple identifiers. | OpenFrame Frontend Core, onboarding storage utilities |
| `resetOnboardingState` | Restores empty step lists and an active flow. | OpenFrame Frontend Core, onboarding storage utilities |
| `readLocalStorageUpdateDetail` | Validates the custom event payload used for synchronization. | OpenFrame Frontend Core, storage event utilities |
| React `useState`, `useEffect`, `useCallback` | Provides state, lifecycle subscription, and memoized actions. | React |

## Source And Ownership

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the `flamingo-stack/openframe-oss-lib` repository. This frontend repository consumes that package; it does not define the hook locally.

For implementation details and source-level changes, consult the verified upstream file: [OpenFrame Frontend Core `use-onboarding-state.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-onboarding-state.ts).

# Shared Onboarding

The Shared Onboarding module provides reusable React components for presenting a guided, stateful onboarding experience. It is published by the OpenFrame frontend core library and consumed by this repository's web application through the `@flamingo-stack/openframe-frontend-core` artifact.

The module has two responsibilities:

- **Walkthrough orchestration:** coordinate steps, persistence, completion checks, skipping, dismissal, restart, and loading states.
- **Step presentation:** render an individual step with its description, action, completion state, skip state, and progress feedback.

The implementation is client-side and is designed to remain reusable across pages that have different onboarding steps and completion criteria.

## Module Contents

| Component | Responsibility | Source |
| --- | --- | --- |
| `OnboardingWalkthrough` | Coordinates the complete walkthrough and its persisted state. | [onboarding-walkthrough.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/onboarding/onboarding-walkthrough.tsx) |
| `OnboardingWalkthroughProps` | Defines the walkthrough configuration and host integration points. | [onboarding-walkthrough.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/onboarding/onboarding-walkthrough.tsx) |
| `OnboardingStepCard` | Displays one onboarding step and its current action controls. | [onboarding-step-card.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/onboarding/onboarding-step-card.tsx) |
| `OnboardingStepCardProps` | Defines the step model, status flags, and action callbacks. | [onboarding-step-card.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244/openframe-frontend-core/src/components/shared/onboarding/onboarding-step-card.tsx) |

## Architecture Overview

`OnboardingWalkthrough` is the stateful container. It obtains persisted onboarding state from `useOnboardingState`, optionally merges externally supplied completion checks, and passes a normalized view of each step to `OnboardingStepCard`. The card is intentionally presentational: it owns only transient action-processing state while the walkthrough owns durable status transitions.

```mermaid
flowchart TD
    Host["Page or feature host"] --> Walkthrough["OnboardingWalkthrough"]
    Walkthrough --> StateHook["useOnboardingState"]
    StateHook --> Storage["Onboarding state storage"]
    Host --> Completion["Optional completion checks"]
    Completion --> Walkthrough
    Walkthrough --> StepCard["OnboardingStepCard"]
    StepCard --> UI["Button, badge, skeleton, and interactive card"]
    Walkthrough --> Heading["Page heading styling"]
```

The module is not an API client and does not define a backend persistence protocol. Completion checks and step actions are supplied by the host. Durable onboarding state is delegated to the shared onboarding-state hook and its storage implementation.

## Core Concepts

### Step Configuration

The walkthrough receives an array of `OnboardingStepConfig` values. Each step has an identifier and user-facing content, plus the behavior needed to start the step and, when applicable, verify that the requested work completed.

The component uses the step identifier as the stable key for:

- persisted completed and skipped state;
- completion-status synchronization;
- duplicate-action protection;
- rendering and status lookup.

Step identifiers should therefore be stable across renders and releases. Changing an identifier creates a new logical step from the persistence layer's perspective.

### Local State and External Completion State

The walkthrough supports two complementary status sources:

1. **Persisted local state**, managed by `useOnboardingState`, records completed steps, skipped steps, dismissal, and reset behavior.
2. **External completion status**, supplied through `completionStatus`, allows a page to verify work performed elsewhere and automatically mark matching steps complete.

The external status is treated as a synchronization input rather than a replacement for local state. Only `true` entries that are not already completed are sent to `markMultipleComplete`.

### Dismissal and Restart

A walkthrough can be dismissed at any time:

- before all steps are complete, the header action is labeled **Skip Onboarding**;
- after every configured step is complete, it is labeled **Close Onboarding**.

Once dismissed, the walkthrough renders nothing unless `renderDismissed` is provided. When that renderer is provided, it receives a `restart` callback. Restarting resets completed and skipped step state and makes the walkthrough visible again.

## Walkthrough Lifecycle

The following sequence describes the normal lifecycle from initial render through completion or dismissal.

```mermaid
sequenceDiagram
    participant Host as "Page host"
    participant Walkthrough as "OnboardingWalkthrough"
    participant State as "Onboarding state"
    participant Card as "Onboarding step card"

    Host->>Walkthrough: Provide steps and optional completion status
    Walkthrough->>State: Load state using storage key
    Walkthrough->>Walkthrough: Combine loading scope and completion loading
    Walkthrough->>State: Mark externally verified steps complete
    Walkthrough->>Card: Render each step with derived flags
    Card->>Walkthrough: Request action or skip
    Walkthrough->>Host: Run step action
    Host-->>Walkthrough: Action resolves
    Walkthrough->>Host: Run checkComplete when configured
    Host-->>Walkthrough: Return completion result
    Walkthrough->>State: Mark step complete or skipped
    Host->>Walkthrough: Dismiss walkthrough
    Walkthrough->>State: Persist dismissal
```

## `OnboardingWalkthrough`

### Responsibilities

`OnboardingWalkthrough` performs the following work:

- establishes the default title, storage key, and card spacing;
- loads and updates persisted onboarding state;
- combines page loading scope with explicit completion loading;
- synchronizes verified completion status without duplicate updates;
- prevents concurrent action handling for the same step;
- rechecks completion after a step action when `checkComplete` exists;
- provides the correct card status flags;
- renders the dismissed view or no output after dismissal;
- renders the appropriate skip or close action at the top of the walkthrough.

### Important Properties

| Property | Purpose |
| --- | --- |
| `steps` | Ordered step definitions rendered as cards. |
| `title` | Heading above the steps. Defaults to `Get Started`. |
| `renderDismissed` | Optional content shown after dismissal. Receives a restart callback. |
| `onDismiss` | Optional host callback invoked after dismissal is recorded. |
| `storageKey` | Persistence namespace. Defaults to `openframe-onboarding-state`. |
| `className` | Additional class names for the outer container. |
| `spacing` | Class names applied between step cards. Defaults to `space-y-4`. |
| `completionStatus` | Map from step IDs to externally verified completion values. |
| `isLoadingCompletion` | Explicit flag indicating that completion checks are still running. |

### Loading Behavior

Completion loading is true when either the surrounding loading scope reports loading or the host passes `isLoadingCompletion`. During this period:

- the header action is replaced by a skeleton;
- every step card renders action-shaped skeletons;
- external completion synchronization is paused;
- the loading state is reset so a later completion result can be processed.

This prevents the UI from presenting an actionable step while its completion status is still unknown.

### Completion Synchronization

The synchronization effect uses several safeguards:

- a serialized completion-status key detects meaningful input changes;
- the persisted `lastUpdated` value differentiates a fresh state after restart;
- an in-progress ref prevents concurrent bulk updates;
- the current state arrays are read directly when finding incomplete steps;
- a short release delay prevents rapid duplicate updates.

These safeguards matter when completion checks resolve asynchronously or when a restart causes the same completion map to be supplied again.

### Action Handling

Each step action is guarded by an in-flight set keyed by step ID. The sequence is:

1. Ignore a second action for the same step while the first is running.
2. Run the step's `onAction` callback.
3. Avoid marking the step twice if external synchronization completed it while the action was running.
4. Mark the `knowledge-base` step complete immediately after its action.
5. For other steps, call `checkComplete` when supplied.
6. Mark the step complete only when the check resolves to `true`.
7. Always remove the step ID from the in-flight set in a `finally` block.

Completion-check failures are logged and do not automatically mark the step complete. The user can retry the action.

## `OnboardingStepCard`

### Responsibilities

`OnboardingStepCard` renders one step in a responsive card layout. It displays the title and description on the left and a status-dependent control group on the right. The card itself is explicitly non-clickable; users interact through its buttons.

The card owns `isProcessing`, a transient flag that disables the primary action while its asynchronous callback runs. It does not persist state or decide whether a step is complete.

### Rendering States

The card chooses one of four mutually exclusive control states:

| State | Rendered controls | Behavior |
| --- | --- | --- |
| Checking completion | Two skeleton controls | Hides actions while status is loading. |
| Completed | Success badge and completed-action button | Shows that the step is complete and permits the configured follow-up action. |
| Skipped | Default skipped badge | Indicates that the user skipped the step. |
| Available | `Skip Step` and primary action buttons | Allows the user to skip or start the step. |

```mermaid
stateDiagram-v2
    [*] --> Checking
    Checking --> Available: completion loading ends
    Checking --> Completed: verified complete
    Available --> Completed: action and check succeed
    Available --> Skipped: user skips step
    Completed --> Completed: completed action runs
    Skipped --> Skipped: status remains skipped
    Available --> Available: action fails or is incomplete
```

### Action Semantics

The card stops event propagation for both action and skip interactions. This protects the control group from parent click handlers and keeps interaction local to the buttons.

The primary action:

- sets `isProcessing` before invoking the callback;
- awaits both synchronous and asynchronous callbacks;
- disables itself during processing;
- clears processing in a `finally` block, including when the callback rejects.

The skip action is synchronous from the card's perspective. The walkthrough callback is responsible for invoking any step-specific `onSkip` behavior and persisting the skipped state.

## Data and Control Flow

```mermaid
flowchart LR
    Config["Step configuration"] --> Render["Walkthrough render"]
    Persisted["Persisted state"] --> Render
    Verified["Verified completion map"] --> Sync["Completion synchronization"]
    Sync --> Persisted
    Render --> Flags["Completed, skipped, and loading flags"]
    Flags --> Card["Step card"]
    Card --> Action["User action"]
    Card --> Skip["User skip"]
    Action --> Callback["Host onAction"]
    Callback --> Check["Optional checkComplete"]
    Check --> Persisted
    Skip --> Persisted
```

The key design boundary is that the host supplies domain behavior while the shared module supplies interaction and state coordination. A host can therefore use the same presentation for different onboarding journeys without coupling the module to feature-specific APIs.

## Dependency Roles

The source files use shared library primitives for the following concerns:

- `useOnboardingState` manages onboarding state transitions and persistence.
- `OnboardingStepConfig` describes the step contract used by the walkthrough.
- `cn` combines conditional class names.
- `UnifiedSkeleton` represents loading controls.
- `Button` supplies the action and dismissal controls.
- `InteractiveCard` supplies the card surface.
- `StatusBadge` communicates completed and skipped states.
- Page-heading utilities provide the heading class and accent treatment.
- `useLoadingScope` allows a page-level loading boundary to control completion loading.

These dependencies are imported from the OpenFrame frontend core library. The Shared Onboarding module does not duplicate their implementations.

## Integration Guidance

### Defining Steps

When integrating the module, define a stable ID and provide an action that moves the user toward the desired state. Add `checkComplete` for steps whose completion can be verified after the action or from a separate data source.

A step should have:

- concise title and description text suitable for truncation;
- an action label and icon;
- a completed-state action label;
- an id that remains stable for the life of the onboarding journey;
- an action that is safe to retry.

### Choosing a Storage Key

Use the default storage key when there is only one onboarding journey for the relevant application surface. Supply a distinct `storageKey` when multiple independent journeys could otherwise share completion or dismissal state.

### Handling Completion Checks

Use `completionStatus` when completion is already known from host data or a hook. Set `isLoadingCompletion` while those checks are unresolved. Do not treat an unavailable or failed check as completed; the walkthrough intentionally requires an explicit `true` result before marking a step complete.

### Dismissed Rendering

Use `renderDismissed` when the page should preserve a compact entry point or a restart affordance after dismissal. Omit it when a dismissed walkthrough should disappear entirely.

## Accessibility and Responsive Behavior

The implementation supports compact layouts without changing the state model:

- the card switches from a stacked mobile layout to a horizontal desktop layout;
- action controls use the shared button components, preserving their standard interaction behavior;
- title and description text use truncation with the full value available through the `title` attribute;
- the loading state preserves the approximate dimensions of the action controls;
- the walkthrough header stacks the heading and dismissal action on smaller screens.

The host remains responsible for ensuring that step titles, descriptions, and action labels are meaningful and that custom action icons are understandable in context.

## Failure Modes and Recovery

| Situation | Result | Recovery |
| --- | --- | --- |
| Completion check is still loading | Skeletons replace actions. | Resolve the check and clear the loading flag. |
| Action callback rejects | Processing state clears; the step is not automatically completed. | Show host-level feedback if needed and allow retry. |
| Completion check rejects | Error is logged; the step remains incomplete. | Retry the action or provide updated completion status. |
| User skips a step | Step is marked skipped and remains visibly skipped. | Reset the walkthrough to clear status, or provide another host-level path. |
| Walkthrough is dismissed | It renders the dismissed content or nothing. | Invoke the supplied restart callback when a restart control is displayed. |
| Completion status arrives repeatedly | Duplicate bulk updates are suppressed. | Continue supplying the status map; only new true statuses are applied. |

## Maintenance Notes

- Preserve hook ordering in `OnboardingWalkthrough`; all refs, effects, and callbacks are declared before the dismissed conditional return.
- Keep action de-duplication keyed by stable step IDs.
- Keep completion synchronization idempotent. External status may arrive more than once as data hooks revalidate.
- Avoid moving persistence logic into `OnboardingStepCard`; the card should remain a reusable view component.
- When changing the step contract, update both the host configuration and the completion synchronization assumptions.
- Keep the source artifact version and source commit in sync when documenting behavior from the external library.

## Summary

Shared Onboarding is a reusable presentation and orchestration layer for guided setup journeys. `OnboardingWalkthrough` owns persistence, synchronization, dismissal, restart, and asynchronous coordination. `OnboardingStepCard` renders the resulting state and safely invokes user actions. Together they provide a consistent onboarding experience while leaving domain-specific navigation and verification to the consuming page.

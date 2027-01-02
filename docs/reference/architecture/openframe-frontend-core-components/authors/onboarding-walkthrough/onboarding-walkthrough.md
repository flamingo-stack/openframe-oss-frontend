# Onboarding Walkthrough

The Onboarding Walkthrough module provides a reusable client-side React experience for guiding users through a set of onboarding steps. It renders a responsive heading, completion-aware step cards, loading placeholders, and a dismiss or restart path. The component is published by the OpenFrame Frontend Core library and consumed by applications such as `apps/web`.

The implementation is defined in [`onboarding-walkthrough.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/onboarding/onboarding-walkthrough.tsx).

## Purpose and Scope

`OnboardingWalkthrough` coordinates three concerns:

- Presenting a list of configured onboarding tasks.
- Persisting completed, skipped, and dismissed state through `useOnboardingState`.
- Reconciling locally persisted state with completion checks supplied by the host application.

The module is a presentation and orchestration component. It does not define the business operation performed by an onboarding task. Instead, each step supplies its own `onAction`, optional `checkComplete`, optional `onSkip`, labels, description, and icon.

## Module Position

The component belongs to the shared onboarding area of the OpenFrame Frontend Core component library. Its direct UI child is `OnboardingStepCard`; its state and persistence behavior comes from `useOnboardingState`.

```mermaid
flowchart LR
    HostApp["Host Application"] --> Walkthrough["OnboardingWalkthrough"]
    Walkthrough --> StateHook["useOnboardingState"]
    Walkthrough --> StepCard["OnboardingStepCard"]
    Walkthrough --> LoadingScope["useLoadingScope"]
    Walkthrough --> SharedUI["Shared UI Primitives"]
    StateHook --> Storage["Onboarding Storage"]
    StateHook --> TabEvents["Local Storage Update Events"]
    HostApp --> Completion["Completion Status Checks"]
    Completion --> Walkthrough
```

## Public API

### `OnboardingWalkthroughProps`

The props interface configures the walkthrough and its integration with host application state.

| Property | Type | Default | Description |
|---|---|---:|---|
| `steps` | `OnboardingStepConfig[]` | Required | Ordered step definitions rendered as cards. |
| `title` | `string` | `Get Started` | Heading displayed above the step list. |
| `renderDismissed` | `(restart: () => void) => React.ReactNode` | Omitted | Replacement content rendered after dismissal. Receives a restart callback. |
| `onDismiss` | `() => void` | Omitted | Host callback invoked after the walkthrough is dismissed. |
| `storageKey` | `string` | `openframe-onboarding-state` | Local-storage namespace used for persisted state. |
| `className` | `string` | Omitted | Additional class names for the outer container. |
| `spacing` | `string` | `space-y-4` | Class names controlling vertical spacing between cards. |
| `completionStatus` | `Record<string, boolean>` | Omitted | External completion results keyed by step ID. |
| `isLoadingCompletion` | `boolean` | `false` | Indicates that external completion checks are still loading. |

### `OnboardingStepConfig`

Each step is supplied by the host application through the shared onboarding state contract.

| Property | Type | Description |
|---|---|---|
| `id` | `string` | Stable identifier used for persistence and completion matching. |
| `title` | `string` | Short visible step title. |
| `description` | `string` | Supporting step text. |
| `actionIcon` | `(color?: string) => ReactNode` | Produces the action button icon for its current color context. |
| `actionText` | `string` | Label for an incomplete step's primary action. |
| `completedText` | `string` | Label for the action shown after completion. |
| `onAction` | `() => void \| Promise<void>` | Performs the step's application-specific action. |
| `onSkip` | `() => void` | Optional callback invoked before the step is marked skipped. |
| `checkComplete` | `() => boolean \| Promise<boolean>` | Optional post-action verification callback. |

Step IDs should remain stable across renders and application releases. They are the join key between `steps`, `completionStatus`, and persisted `completedSteps` or `skippedSteps` arrays.

## Rendering Architecture

The component renders one outer container with a responsive header and a direct list of `OnboardingStepCard` instances. The header changes according to loading and aggregate state.

```mermaid
flowchart TD
    Props["Walkthrough Props"] --> Loading["Resolve Completion Loading"]
    Props --> Steps["Step Definitions"]
    Loading --> Header["Render Responsive Header"]
    Steps --> Cards["Map Steps to OnboardingStepCard"]
    State["Persisted Onboarding State"] --> Header
    State --> Cards
    Header --> Skeleton["Completion Skeleton"]
    Header --> Close["Close Onboarding"]
    Header --> Skip["Skip Onboarding"]
    Cards --> CardState["Completed, Skipped, or Actionable Card"]
```

### Header States

The header always renders the configured title through the shared section-heading styling and accent-mark formatting. Its action area has three modes:

1. **Loading:** A skeleton replaces the header action while completion checks are pending.
2. **All steps resolved:** `Close Onboarding` is shown when every step is either complete or skipped.
3. **Work remains:** `Skip Onboarding` is shown when at least one step is unresolved.

The aggregate check treats skipped steps as resolved for dismissal purposes. A skipped step is not counted as complete, but it does allow the walkthrough to reach its resolved state.

### Step Card States

Each `OnboardingStepCard` receives the step definition, completion state, skipped state, loading state, and action handlers. The card presents:

- Completion skeleton buttons while checks are loading.
- A `COMPLETED` badge and the completed action when complete.
- A `SKIPPED` badge when skipped.
- `Skip Step` and the configured primary action when unresolved.

The card owns its local processing flag, disabling the action button while the configured action is running. The walkthrough separately guards against duplicate handlers for the same step.

## State and Persistence Model

`useOnboardingState(storageKey)` loads the initial state from storage and exposes mutations for individual steps, multiple steps, dismissal, and reset. The walkthrough uses these operations as follows:

```mermaid
stateDiagram-v2
    [*] --> Visible
    Visible --> Visible: Complete or skip a step
    Visible --> Dismissed: Close or skip onboarding
    Dismissed --> Visible: Restart from renderDismissed
    Visible --> Visible: External completion status sync
    Visible --> Resolved: All steps complete or skipped
    Resolved --> Dismissed: Close onboarding
```

The hook also listens for `localStorageUpdate` events associated with the configured storage key. This lets another tab or another part of the application update the walkthrough and have the component reload its state.

The walkthrough does not write storage directly. All persistence is delegated to the state hook, which keeps storage formatting and update behavior centralized.

## Completion Synchronization

The optional `completionStatus` prop allows host-provided checks to mark steps complete automatically. Synchronization follows these rules:

1. Completion synchronization is skipped while `isLoadingCompletion` is true.
2. Loading is combined with the current loading scope, so a surrounding loading scope can suppress completion writes.
3. Only entries whose value is `true` and whose IDs are absent from the current completed-step list are selected.
4. Selected IDs are written in one `markMultipleComplete` operation.
5. A serialized status key prevents the same status from being processed repeatedly.
6. An empty local state includes `lastUpdated` in that key so a restart can apply the same external status again.
7. A short in-flight guard prevents concurrent auto-marking calls during rapid state changes.

```mermaid
sequenceDiagram
    participant Host as Host Application
    participant Walk as Onboarding Walkthrough
    participant Scope as Loading Scope
    participant Store as Onboarding State

    Host->>Walk: Provide completionStatus
    Walk->>Scope: Read loading state
    Scope-->>Walk: Loading or ready
    alt Completion checks still loading
        Walk-->>Walk: Reset auto-mark guard
    else Completion checks ready
        Walk->>Walk: Compare status with persisted completedSteps
        alt New completed step IDs exist
            Walk->>Store: markMultipleComplete(step IDs)
            Store-->>Walk: Updated state
        else No new IDs
            Walk-->>Walk: Record processed status key
        end
    end
```

## Action and Verification Flow

A step action is asynchronous-safe and idempotence-oriented:

1. The walkthrough checks whether that step ID is already in the in-flight action set.
2. If not, it records the ID and awaits `step.onAction()`.
3. If the step became complete during the action, no additional write is made.
4. The `knowledge-base` step is marked complete immediately after its action, because this path intentionally does not require verification.
5. Other steps with `checkComplete` invoke that callback after the action.
6. A successful check marks the step complete unless it was completed concurrently.
7. Verification errors are logged and do not crash the walkthrough.
8. The step ID is removed from the in-flight set in a `finally` block.

```mermaid
flowchart TD
    Action["User Selects Step Action"] --> Guard{{"Action Already In Progress?"}}
    Guard -->|"Yes"| Ignore["Ignore Duplicate Request"]
    Guard -->|"No"| Begin["Track Step as In Flight"]
    Begin --> Execute["Await step.onAction()"]
    Execute --> Already{{"Already Complete?"}}
    Already -->|"Yes"| Release["Release In-Flight Guard"]
    Already -->|"No"| Knowledge{{"Knowledge Base Step?"}}
    Knowledge -->|"Yes"| Complete["markComplete(step.id)"]
    Knowledge -->|"No"| Verify{{"checkComplete Provided?"}}
    Verify -->|"No"| Release
    Verify -->|"Yes"| Check["Await Completion Check"]
    Check --> Result{{"Check Returns True?"}}
    Result -->|"Yes"| Complete
    Result -->|"No"| Release
    Complete --> Release
```

### Skip Flow

Skipping is synchronous from the walkthrough's perspective. The component first calls the optional `step.onSkip()` callback and then calls `markSkipped(step.id)`. A callback exception is not converted into a completed or skipped state by the component, so host callbacks should handle their own failure behavior when necessary.

### Dismissal and Restart

`handleDismiss` persists dismissal through `dismissOnboarding()` and then invokes `onDismiss`, if supplied. Once the stored state reports `dismissed`, the normal walkthrough is not rendered.

- Without `renderDismissed`, the component renders nothing.
- With `renderDismissed`, the component renders the host-provided replacement content and passes `resetOnboarding` as `restart`.
- Calling `restart` clears completed and skipped state through the storage hook and makes the walkthrough visible again.

## Loading Behavior

The effective completion-loading value is the logical OR of:

- `useLoadingScope()`, representing a surrounding page or UI loading scope.
- The explicit `isLoadingCompletion` prop.

While effective loading is true:

- Completion synchronization does not write state.
- The header action becomes a full-width mobile or fixed-width desktop skeleton.
- Every step card shows two action skeletons.
- The user cannot accidentally act on a card based on stale or incomplete completion information.

## Responsive and Styling Behavior

The outer layout uses full width and vertical spacing. The header stacks title and action controls on smaller screens and changes to a row at the medium breakpoint. Header buttons are full width on mobile and size to their content on larger screens.

Cards similarly switch from a vertical mobile arrangement to a horizontal desktop arrangement. Titles and descriptions are truncated to preserve the compact card height. The `className` prop extends the outer container, while `spacing` controls only the step-list spacing and can be used to adapt the list to a host layout.

The component composes shared primitives rather than defining a separate visual system:

- `Button` for actions.
- `UnifiedSkeleton` for loading placeholders.
- `SECTION_HEADING_CLASS` and `accentSentenceMarks` for the heading.
- `cn` for class-name composition.
- `OnboardingStepCard` for individual step presentation.

## Integration Guidance

A host application should:

1. Define a stable array of `OnboardingStepConfig` objects.
2. Use unique, durable step IDs.
3. Make each `onAction` perform the navigation or mutation required by the step.
4. Provide `checkComplete` when completion must be verified after an action.
5. Provide `completionStatus` when completion can be derived from host hooks or fetched data.
6. Keep `isLoadingCompletion` true until those checks are trustworthy.
7. Choose a distinct `storageKey` when multiple independent walkthroughs share the same application origin.
8. Provide `renderDismissed` if users should be able to restart or review the dismissed experience.

A minimal configuration shape is:

```typescript
const steps: OnboardingStepConfig[] = [
  {
    id: 'connect-service',
    title: 'Connect a service',
    description: 'Connect the service needed for the next setup step.',
    actionIcon: color => <ServiceIcon color={color} />,
    actionText: 'Connect',
    completedText: 'Review',
    onAction: async () => {
      // Navigate or perform the host-specific setup action.
    },
    checkComplete: async () => {
      // Return the authoritative completion result.
      return false;
    },
  },
];
```

The example describes the contract only; the actual service action, icon, and completion source are owned by the host application.

## Operational Considerations

### Stable Identity

Changing a step ID creates a new persisted step from the walkthrough's perspective. Renaming visible text does not affect persistence, but changing IDs can make previously completed work appear unresolved.

### Multiple Walkthroughs

Use separate storage keys for separate onboarding journeys. Reusing the default key for unrelated journeys causes their completed, skipped, and dismissed state to overlap.

### External Completion Authority

When `completionStatus` is provided, it should represent authoritative or sufficiently fresh application state. The walkthrough only marks `true` entries complete; it does not mark steps incomplete when a later status becomes `false` and does not remove skipped entries.

### Concurrency Protection

The component uses refs for auto-marking and action handling because these guards must survive renders without causing additional renders. The state arrays are read again before writes to reduce duplicate completion updates when an action and an external completion check finish close together.

### Client-Only Execution

The module is marked `'use client'` because it uses React state and effects, local storage-backed behavior, browser events, and interactive callbacks. It must be rendered in a client-capable application boundary.

## Source Components

The implementation and its directly related contracts are supplied by the OpenFrame Frontend Core artifact:

- [`OnboardingWalkthrough`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/onboarding/onboarding-walkthrough.tsx) — orchestration, rendering, synchronization, and dismissal.
- [`OnboardingStepCard`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/onboarding/onboarding-step-card.tsx) — individual step presentation and local action-processing state.
- `useOnboardingState` — persisted state operations and cross-tab update handling used by the walkthrough.
- `OnboardingStepConfig` — the step definition contract consumed by the walkthrough and step cards.

The last two items are referenced by the supplied component implementation; their source files were not included in the provided component excerpt, so this document describes only the behavior visible through the walkthrough's usage of their public contract.

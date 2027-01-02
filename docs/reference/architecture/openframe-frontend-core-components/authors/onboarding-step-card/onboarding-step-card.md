# Onboarding Step Card

The Onboarding Step Card module provides a reusable React card for presenting one onboarding task, its description, current completion state, and the action available to the user. It is implemented in the OpenFrame frontend component library and is consumed at runtime by applications such as `apps/web`.

The component is intentionally presentational. The parent owns onboarding state, completion checks, navigation, and the actual task operation. The card translates that state into a responsive row of content, buttons, status badges, or loading placeholders.

## Source and Ownership

- **Library:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** [`onboarding-step-card.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/onboarding/onboarding-step-card.tsx)
- **Exported symbols:** `OnboardingStepCard` and `OnboardingStepCardProps`
- **Execution model:** Client-side React component
- **Current repository role:** The OpenFrame OSS Frontend application consumes the component library; the card itself is defined in the upstream OpenFrame OSS Library.

## Purpose

An onboarding flow generally needs to show several tasks while allowing each task to be started, skipped, revisited, or recognized as complete. Onboarding Step Card centralizes the visual and interaction rules for one task:

1. Render the task title and description.
2. Show skeleton controls while completion status is being determined.
3. Show an action and a completion badge after the task is complete.
4. Show a skipped badge when the task has been skipped.
5. Show skip and primary action controls while the task is incomplete.
6. Prevent repeated action submissions while an asynchronous action is in progress.

The card does not fetch data, persist state, infer completion, or decide what an onboarding action does.

## Architecture Overview

```mermaid
flowchart LR
    Parent["Onboarding Parent"] -->|"status and callbacks"| Props["OnboardingStepCardProps"]
    Props --> Card["OnboardingStepCard"]
    Card --> Content["Title and Description"]
    Card --> Controls["State-dependent Controls"]
    Controls --> Skeleton["UnifiedSkeleton"]
    Controls --> Badge["StatusBadge"]
    Controls --> Button["Button"]
    Card --> Surface["InteractiveCard"]
    Card --> Styling["cn and ODS Utility Classes"]
```

The component sits at the boundary between onboarding orchestration and shared UI primitives. The parent supplies a `step` model and the current state. The card selects the appropriate control branch and invokes parent callbacks when the user interacts with it.

## Component API

### `OnboardingStepCard`

`OnboardingStepCard` accepts an `OnboardingStepCardProps` object and returns a non-clickable `InteractiveCard`. Its layout and controls are derived from the supplied state flags.

### `OnboardingStepCardProps`

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `step` | object | Yes | Describes the onboarding task and its display/action metadata. |
| `isCompleted` | `boolean` | Yes | Selects the completed branch when true, unless completion is still being checked. |
| `isSkipped` | `boolean` | Yes | Selects the skipped branch when true and the task is not in the completion-checking branch. |
| `isCheckingCompletion` | `boolean` | Yes | Takes precedence over the completed, skipped, and active branches and displays skeleton controls. |
| `onAction` | `() => void \| Promise<void>` | Yes | Callback invoked by the action button. |
| `onSkip` | `() => void` | Yes | Callback invoked by the skip button. |
| `className` | `string` | No | Additional classes merged with the card's default classes. |

The nested `step` object has the following shape:

| Property | Type | Description |
| --- | --- | --- |
| `id` | `string` | Stable identifier for the onboarding task. The card accepts it but does not render or otherwise use it directly. |
| `title` | `string` | Heading displayed in the card. |
| `description` | `string` | Supporting text displayed below the heading. |
| `actionIcon` | `(color?: string) => React.ReactNode` | Factory used to render the action icon with a branch-specific color. |
| `actionText` | `string` | Label for the action button while the task is active. |
| `completedText` | `string` | Label for the action button after completion, typically representing a revisit or follow-up action. |
| `onAction` | `() => void \| Promise<void>` | Callback stored in the step model. The current card implementation invokes the top-level `onAction` prop instead. |
| `onSkip` | `() => void` | Optional callback stored in the step model. The current card implementation invokes the top-level `onSkip` prop instead. |

The duplicated callbacks in the nested `step` model are part of the accepted type, but the component's event handlers use the top-level `onAction` and `onSkip` props. Callers should keep those values consistent or treat the top-level callbacks as the authoritative integration point.

## State Rendering

The rendering priority is ordered and explicit:

```mermaid
flowchart TD
    Start["Render Card"] --> Checking{{"Checking completion?"}}
    Checking -->|"Yes"| Loading["Render two skeleton controls"]
    Checking -->|"No"| Completed{{"Completed?"}}
    Completed -->|"Yes"| CompleteView["Render completed badge and revisit action"]
    Completed -->|"No"| Skipped{{"Skipped?"}}
    Skipped -->|"Yes"| SkippedView["Render skipped badge"]
    Skipped -->|"No"| ActiveView["Render skip and action buttons"]
```

### Completion Checking

When `isCheckingCompletion` is true, the card renders two `UnifiedSkeleton` elements instead of interactive controls:

- A `100px`-wide placeholder for the status area.
- A `120px`-wide placeholder for the action area.
- Both placeholders are `32px` high with `6px` rounded corners.

This branch has highest priority. It prevents the card from briefly exposing an inaccurate completed, skipped, or active state while the parent resolves completion information.

### Completed

When completion checking is finished and `isCompleted` is true, the card renders:

- A success `StatusBadge` with the text `COMPLETED`.
- An outline `Button` labeled with `step.completedText`.
- The icon returned by `step.actionIcon('white')`.

The completed action remains available so a user can revisit or repeat the associated task. It is disabled while its callback is processing.

### Skipped

When the task is not being checked, is not completed, and `isSkipped` is true, the card renders a default `StatusBadge` with the text `SKIPPED`. No action or unskip control is rendered by this component.

### Active

When none of the previous branches apply, the card renders:

- An outline `Button` labeled `Skip Step`.
- An accent `Button` labeled with `step.actionText`.
- The action icon returned by `step.actionIcon('black')`.

The skip button invokes `onSkip`. The accent action button invokes `onAction` and is disabled while processing.

## Interaction and Async Behavior

```mermaid
sequenceDiagram
    participant User
    participant Card as Onboarding Step Card
    participant Parent as Onboarding Parent
    participant Task as Onboarding Task

    User->>Card: Click action button
    Card->>Card: Stop event propagation
    Card->>Card: Set processing true
    Card->>Parent: Invoke onAction
    Parent->>Task: Start or revisit task
    Task-->>Parent: Resolve or reject
    Parent-->>Card: Return from callback
    Card->>Card: Set processing false
```

The action handler is asynchronous even when the callback is synchronous:

1. Stop propagation on the mouse event.
2. Set local `isProcessing` to `true`.
3. Await the top-level `onAction` callback.
4. Reset `isProcessing` to `false` in a `finally` block.

Using `finally` guarantees that the button is re-enabled after both successful and failed callbacks. The component does not display an error message or change completion state itself; error handling remains the responsibility of the parent.

The skip handler also stops event propagation before invoking `onSkip`, but it does not maintain a local processing state. If skipping is asynchronous, the parent must manage any loading or disabled-state behavior around the card.

## Component Interaction

```mermaid
classDiagram
    class OnboardingStepCard {
        +step: OnboardingStep
        +isCompleted: boolean
        +isSkipped: boolean
        +isCheckingCompletion: boolean
        +onAction(): void or Promise
        +onSkip(): void
        +className?: string
        -isProcessing: boolean
        -handleAction(event): Promise
        -handleSkip(event): void
    }

    class OnboardingStepCardProps {
        +step
        +isCompleted
        +isSkipped
        +isCheckingCompletion
        +onAction
        +onSkip
        +className
    }

    class InteractiveCard {
        +clickable: false
    }

    class Button {
        +variant: outline or accent
        +disabled: boolean
    }

    class StatusBadge {
        +text: COMPLETED or SKIPPED
        +colorScheme: success or default
    }

    class UnifiedSkeleton {
        +loading placeholder
    }

    OnboardingStepCard --> OnboardingStepCardProps
    OnboardingStepCard --> InteractiveCard
    OnboardingStepCard --> Button
    OnboardingStepCard --> StatusBadge
    OnboardingStepCard --> UnifiedSkeleton
```

The card uses the following shared primitives:

- **`InteractiveCard`:** Provides the card surface. It is explicitly configured with `clickable={false}`, so the card itself is not an action target.
- **`Button`:** Provides the skip, active-action, and completed-action controls. The active action uses the `accent` variant; skip and completed actions use `outline`.
- **`StatusBadge`:** Communicates completed and skipped states with distinct text and color schemes.
- **`UnifiedSkeleton`:** Reserves control space during completion-status checks.
- **`cn`:** Combines default layout classes with the optional caller-provided `className`.

## Layout and Styling

The card uses utility classes from the shared design system:

- Rounded `6px` border with ODS border and card background tokens.
- Column layout on small screens and row layout from the medium breakpoint upward.
- Minimum height of `80px` on small screens and fixed height of `80px` on medium and larger screens.
- Fourteen-pixel horizontal padding on medium and larger screens, with vertical padding on small screens.
- Flexible, truncating content column so long titles and descriptions do not push controls out of the card.
- Full-width controls on small screens and content-width controls aligned to the right on medium and larger screens.

The title and description both use truncation and expose the complete value through the native `title` attribute. The description is constrained to a `20px` line box, making the card height predictable.

## Data Flow

```mermaid
flowchart TD
    State["Parent onboarding state"] --> Flags["Completion and skip flags"]
    Model["Step display model"] --> Text["Title, description, labels, icon"]
    Callbacks["Parent callbacks"] --> Events["Action and skip handlers"]
    Flags --> Branch["Render branch selection"]
    Text --> CardView["Card content"]
    Events --> CardView
    Branch --> CardView
    CardView --> User["User interaction"]
    User --> Events
    Events --> ParentUpdate["Parent updates onboarding state"]
    ParentUpdate --> State
```

The parent should treat the card as a controlled view:

1. Build or retrieve the step model.
2. Resolve whether the task is complete or skipped.
3. Set `isCheckingCompletion` while that resolution is pending.
4. Provide callbacks that start, revisit, or skip the task.
5. Update the flags after the callback completes.
6. Render the card again with the new state.

## Integration Guidance

### Minimal Integration Shape

```tsx
<OnboardingStepCard
  step={{
    id: 'connect-service',
    title: 'Connect a service',
    description: 'Connect a service to continue setup.',
    actionIcon: color => <ServiceIcon color={color} />,
    actionText: 'Connect',
    completedText: 'Review',
    onAction: handleConnect,
  }}
  isCompleted={isConnected}
  isSkipped={isSkipped}
  isCheckingCompletion={isChecking}
  onAction={handleConnect}
  onSkip={handleSkip}
/>
```

The example illustrates the expected contract. The icon component and callbacks are application concerns and should be replaced with the integration's actual implementations.

### Callback Responsibilities

The parent callback should own work that can outlive the card render, including:

- Navigation to the setup screen.
- API or command execution.
- Completion verification.
- Persistence of skipped state.
- Notifications and error presentation.
- Refreshing the onboarding checklist after a task changes.

The card only guards its action button during the lifetime of the returned promise. It does not cancel an in-flight operation or coordinate processing across multiple cards.

## Accessibility and Interaction Notes

- The task title is rendered as an `h3`, providing a semantic heading within the surrounding onboarding section.
- The title and description retain their full text in `title` attributes when visual truncation occurs.
- Buttons receive their visible labels from the supplied action text or fixed `Skip Step` text.
- The action button's disabled state prevents repeated activation while `onAction` is processing.
- Click propagation is stopped both in the action handlers and on the controls container. This protects the controls if the card is nested inside a larger interactive context, even though the card itself is configured as non-clickable.

The component does not add custom ARIA labels, focus management, keyboard handlers, or error announcements. Those concerns should be supplied by the shared button implementation or the parent flow where necessary.

## Edge Cases and Invariants

- `isCheckingCompletion` wins over both `isCompleted` and `isSkipped`. A checking card never renders a status badge or active action.
- If both `isCompleted` and `isSkipped` are true after checking finishes, completion wins because it is evaluated first.
- `isProcessing` is local to one card instance. It does not disable other onboarding cards.
- If `onAction` throws or rejects, the processing state resets, but the error is not handled by the card.
- `onSkip` is typed as synchronous. An asynchronous skip operation is not awaited by the component.
- `step.id` is accepted for model compatibility but is not used as a DOM identifier or rendered value.
- `step.onAction` and `step.onSkip` are accepted in the nested model but are not called by the current implementation. Use the top-level callbacks as the effective event contract.
- The card does not render a control to undo a skip.

## Testing Considerations

Tests for consumers or the shared component should cover the state matrix below:

| Completion check | Completed | Skipped | Expected output |
| --- | --- | --- | --- |
| `true` | Any | Any | Two skeleton controls |
| `false` | `true` | Any | Completed badge and completed action |
| `false` | `false` | `true` | Skipped badge |
| `false` | `false` | `false` | Skip and active action buttons |

Interaction tests should additionally verify that:

- The active action calls the top-level `onAction` callback.
- The completed action also calls the top-level `onAction` callback.
- The skip button calls `onSkip`.
- The action button becomes disabled while a pending promise is unresolved.
- The action button becomes enabled after both resolution and rejection.
- Button clicks do not bubble to an enclosing interactive surface.
- Long titles and descriptions remain visually truncated while preserving their full `title` values.

## Related Onboarding Responsibilities

Onboarding Step Card is the single-step presentation layer. A walkthrough or checklist container should coordinate ordering, aggregate progress, persistence, and navigation between steps. Onboarding storage and onboarding state hooks should remain outside this component so that the card stays reusable and deterministic.

For implementation details, consult the verified upstream source file linked in [Source and Ownership](#source-and-ownership).
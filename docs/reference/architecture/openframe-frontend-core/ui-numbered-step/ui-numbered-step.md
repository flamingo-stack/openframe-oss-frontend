# Ui Numbered Step

The Ui Numbered Step module provides a small, reusable React presentation component for numbered flows. It renders a step number in a circular ring alongside a title and an optional description, with visual treatment for the current step and a server-safe loading state.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend. Its implementation is maintained in the [numbered-step.tsx source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/numbered-step.tsx).

## Purpose And Scope

Ui Numbered Step standardizes the visual language for ordered instructions, onboarding sequences, multi-step flows, and step-oriented layouts. It separates the reusable number marker from the complete step row so callers can use either the complete presentation or only the marker.

The module is presentational. It does not manage step state, navigation, data fetching, or persistence. A host supplies the step number, current-state flag, optional accent color, text, and loading switch.

## Architecture Overview

The module has two public rendering units and one internal loading implementation:

- `StepNumber` renders the numbered circular marker.
- `NumberedStep` composes `StepNumber` with a title and optional description.
- `NumberedStepSkeleton` is an internal fallback used by `NumberedStep` when its `loading` prop is enabled.
- `cn` composes conditional class names.
- `TextLineSkeleton` supplies the title and description loading bars.

```mermaid
flowchart TD
    Host["Feature or page host"] --> NumberedStep["NumberedStep"]
    Host --> StepNumber["StepNumber"]
    NumberedStep --> StepNumber
    NumberedStep --> LoadingDecision{"Loading enabled?"}
    LoadingDecision -->|"No"| Content["Title and description"]
    LoadingDecision -->|"Yes"| Skeleton["NumberedStepSkeleton"]
    Skeleton --> StepNumber
    Skeleton --> TextSkeleton["TextLineSkeleton"]
    NumberedStep --> ClassNames["cn class-name utility"]
    StepNumber --> ClassNames
```

## Component Relationships

`NumberedStep` is the primary component. It forwards the shared number-related inputs to `StepNumber`, chooses the title element, and applies the current-state styling to the text column. When loading is enabled, it preserves the real step number while replacing textual content with skeleton bars.

`StepNumber` is independently usable when a page needs a marker without the title and description layout. Both components accept the same state and accent inputs because the marker is the visual anchor for the step.

```mermaid
flowchart LR
    Props["Shared step props"] --> Marker["StepNumber"]
    Props --> Row["NumberedStep"]
    Row --> Marker
    Row --> Title["Configured title element"]
    Row --> Description["Optional description"]
    Row --> SkeletonBranch["Loading branch"]
    SkeletonBranch --> Marker
    SkeletonBranch --> Bars["Title and description bars"]
```

## Public Components

### `StepNumber`

`StepNumber` renders the step's 1-based number in a six-by-six circular marker. The marker is non-growing in a flex row, uses a bold number, and transitions its border and text color when the current state changes.

At rest, the border and number use the secondary text color. When `current` is true, the marker uses the platform accent unless an explicit `accent` CSS color is provided. An explicit accent is applied through inline `borderColor` and `color` styles.

### `NumberedStep`

`NumberedStep` renders a horizontal step row with:

1. A `StepNumber` marker.
2. A title rendered as the configured element.
3. An optional description below the title.

The default title element is `h3`. Callers can select `h3`, `h4`, or `p` with `titleAs` to fit the surrounding document hierarchy.

When the step is current, the title uses the accent color and the description uses the primary text color. When the step is not current, the title uses the primary text color and the description uses the secondary text color.

### Internal Loading Presentation

The internal `NumberedStepSkeleton` keeps the number visible because the number communicates the step's position even while its words are loading. It renders a title bar and, by default, a description bar using `TextLineSkeleton`.

The description bar can be omitted by passing an object such as `{ description: false }` to `loading`. Passing `true` requests both title and description bars.

## Props And State

### `StepNumberProps`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `number` | `number` | Required | The 1-based number displayed inside the marker. |
| `current` | `boolean` | `false` | Marks the step as the current step and enables accent styling. |
| `accent` | `string` | Platform accent | CSS color applied to the current marker when supplied. |
| `className` | `string` | None | Additional class names for the marker. |

### `NumberedStepProps`

`NumberedStepProps` extends `StepNumberProps` with the following fields:

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `title` | `string` | Required | Text displayed as the step heading. |
| `description` | `string` | None | Optional supporting text below the title. |
| `titleAs` | `'h3' \| 'h4' \| 'p'` | `'h3'` | Element used for the title. |
| `loading` | `boolean \| { description?: boolean }` | None | Selects the loading presentation. |

Because `NumberedStepProps` extends `StepNumberProps`, `number`, `current`, `accent`, and `className` are also available on `NumberedStep`.

## Rendering And Styling Flow

The component's state model is intentionally small. The host decides whether the step is current and whether its content is loading. The component then derives its presentation without side effects.

```mermaid
flowchart TD
    Input["Host supplies props"] --> LoadingCheck{"loading value"}
    LoadingCheck -->|"true or loading object"| LoadingView["Render real number and skeleton bars"]
    LoadingCheck -->|"false or omitted"| CurrentCheck{"current?"}
    CurrentCheck -->|"Yes"| AccentCheck{"accent supplied?"}
    CurrentCheck -->|"No"| RestView["Secondary marker, primary title, secondary description"]
    AccentCheck -->|"Yes"| ExplicitAccent["Inline accent color"]
    AccentCheck -->|"No"| PlatformAccent["ODS accent classes"]
    ExplicitAccent --> ActiveView["Current marker and title use accent"]
    PlatformAccent --> ActiveView
```

The layout uses two shared class groups:

- The step row aligns the marker and text at the start with a system extra-small gap.
- The text column is a minimum-width-zero vertical flex column with an extra-extra-small gap.

The marker and text use color transitions with a reduced-motion override. This allows current-step changes to animate while disabling the transition when the user prefers reduced motion.

## Loading Behavior

The loading branch is selected before the normal content branch. This means a loading step does not render its supplied title or description. Instead, it renders:

- The real step number in its resting state.
- A half-width `h3` skeleton bar for the title.
- A three-quarter-width `h4` skeleton bar for the description when the loading configuration requests one.

The implementation comment identifies the reason for the explicit `loading` prop: the component is server-renderable and cannot read a loading scope directly. A host is expected to combine its own loading-scope state with any local loading condition before passing the result.

## Data And Interaction Flow

Ui Numbered Step has no network or persistence boundary. Its runtime data flow is a single direction from the host into a deterministic render.

```mermaid
sequenceDiagram
    participant Host as "Host component"
    participant Step as "NumberedStep"
    participant Marker as "StepNumber"
    participant Skeleton as "TextLineSkeleton"
    Host->>Step: "Pass number, text, state, and loading"
    alt "Loading is enabled"
        Step->>Marker: "Render the step number"
        Step->>Skeleton: "Render title bar and optional description bar"
        Skeleton-->>Host: "Loading row"
    else "Content is ready"
        Step->>Marker: "Render number with current styling"
        Step-->>Host: "Render title and optional description"
    end
```

## Usage Patterns

### Complete Step Row

```tsx
import { NumberedStep } from '@flamingo-stack/openframe-frontend-core';

export function SetupStep() {
  return (
    <NumberedStep
      number={1}
      title="Connect your workspace"
      description="Choose the workspace that should receive OpenFrame activity."
      current
    />
  );
}
```

### Custom Title Semantics

```tsx
import { NumberedStep } from '@flamingo-stack/openframe-frontend-core';

export function CompactStep() {
  return (
    <NumberedStep
      number={2}
      title="Review permissions"
      titleAs="h4"
      description="Confirm that the required access is available."
    />
  );
}
```

### Explicit Identity Accent

```tsx
import { NumberedStep } from '@flamingo-stack/openframe-frontend-core';

export function AccentedStep() {
  return (
    <NumberedStep
      number={3}
      title="Finish configuration"
      current
      accent="#7C3AED"
    />
  );
}
```

### Loading A Step With A Description

```tsx
import { NumberedStep } from '@flamingo-stack/openframe-frontend-core';

export function LoadingStep() {
  return (
    <NumberedStep
      number={4}
      title="Loading"
      loading={{ description: true }}
    />
  );
}
```

## Accessibility And Semantics

The component supports semantic title selection rather than hard-coding one heading level. Hosts should select `titleAs` according to the surrounding heading hierarchy and should provide meaningful title text when the content is loaded.

The loading row is marked `aria-hidden` because its skeleton is decorative and should not be announced as actual content. The number remains visually present during loading, but the implementation does not add an explicit accessible label around it; hosts that require a spoken step position should provide the appropriate surrounding semantics.

The component does not create interactive controls, focus targets, click handlers, or keyboard behavior. Any interaction belongs to the containing flow or page.

## Integration Boundaries

Ui Numbered Step belongs to the shared UI layer of `@flamingo-stack/openframe-frontend-core`. The OpenFrame OSS Frontend application consumes that package at the pinned package preview reference recorded for the repository:

`https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`

The module's direct implementation dependencies are:

- `cn`, the shared class-name composition utility from the same frontend core library.
- `TextLineSkeleton`, the shared loading skeleton component from the same frontend core library.
- ODS design-token classes such as `text-ods-accent`, `text-ods-text-primary`, and `text-ods-text-secondary`.
- ODS spacing and typography utility classes used by the step row, marker, title, and description.

```mermaid
flowchart LR
    Frontend["OpenFrame OSS Frontend"] --> Package["Frontend core package"]
    Package --> Numbered["Ui Numbered Step"]
    Numbered --> ClassUtility["cn utility"]
    Numbered --> LoadingUtility["TextLineSkeleton"]
    Numbered --> DesignTokens["ODS color, spacing, and typography classes"]
```

## Extension And Maintenance Guidance

When changing this module:

- Preserve the distinction between the reusable `StepNumber` marker and the composed `NumberedStep` row.
- Keep `current` presentation deterministic and ensure explicit `accent` values remain scoped to current steps.
- Keep the loading path server-safe by accepting a host-provided switch rather than reading client-only state inside the component.
- Preserve the real number in the skeleton so the ordered context remains visible.
- Use `titleAs` for document hierarchy rather than adding separate heading components.
- Retain reduced-motion behavior for color transitions.
- Reuse shared class and skeleton utilities instead of introducing local equivalents.

## Summary

Ui Numbered Step is a focused shared UI primitive for presenting ordered content. `StepNumber` provides the independent marker, while `NumberedStep` adds semantic title and description content, current-step accents, configurable title levels, and a server-compatible skeleton state. Its behavior is controlled entirely by props, making it suitable for onboarding, guided flows, setup instructions, and other step-based interfaces.

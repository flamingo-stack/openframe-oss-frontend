# Numbered Step Ui

The Numbered Step Ui module provides a small, reusable presentation pattern for ordered instructions and walkthroughs. It renders a numbered circle beside a title and optional description, highlights the active step with the platform accent, and supports a server-compatible loading state with skeleton text.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. The source of truth is [`numbered-step.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/numbered-step.tsx).

## Purpose and Scope

Numbered Step Ui standardizes the visual and semantic treatment of a step wherever an application presents an ordered flow, such as an onboarding sequence, a multi-part explanation, or a list alongside a demonstration. The module intentionally focuses on one step rather than owning the complete sequence.

Its responsibilities are to:

- Display a 1-based step number in a circular ring.
- Present a title using a caller-selected heading or paragraph element.
- Present an optional description beneath the title.
- Visually distinguish the current step from steps at rest.
- Apply a caller-provided accent color when the step is current.
- Render a stable numbered placeholder while step text is loading.
- Preserve the step number during loading so the overall sequence remains scannable.

It does not manage active-step state, navigation, sequencing, data fetching, or loading-scope state. The host application supplies those concerns through props and surrounding orchestration.

## Package and Source Boundary

The module belongs to the shared frontend component library rather than application-specific code.

| Layer | Responsibility | Source |
| --- | --- | --- |
| OpenFrame OSS Frontend | Consumes the shared artifact in its application surfaces | `@flamingo-stack/openframe-frontend-core` dependency |
| OpenFrame OSS Library | Defines `NumberedStep`, `StepNumber`, their props, and the internal skeleton | [`numbered-step.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/numbered-step.tsx) |
| Shared utility | Combines conditional and caller-supplied class names | `cn` imported from the library's utilities |
| Shared loading UI | Draws title and description placeholder bars | `TextLineSkeleton` imported from the library's unified skeleton implementation |

The module has no network, storage, event-bus, or business-domain dependency. Its runtime behavior is local to React rendering and CSS styling.

## Architecture Overview

The component is composed of a public step wrapper and a public number primitive. The loading branch uses a private skeleton implementation while reusing the public number primitive.

```mermaid
flowchart LR
    Host["Host Application"] --> Props["NumberedStepProps"]
    Props --> NumberedStep["NumberedStep"]
    NumberedStep --> LoadingDecision{{"Loading?"}}
    LoadingDecision -->|"No"| StepNumber["StepNumber"]
    LoadingDecision -->|"No"| StepText["Title And Description"]
    LoadingDecision -->|"Yes"| Skeleton["NumberedStepSkeleton"]
    Skeleton --> StepNumber
    Skeleton --> TextSkeleton["TextLineSkeleton"]
    NumberedStep --> Cn["cn Class Utility"]
    StepNumber --> Cn
```

### Public Components

#### StepNumber

`StepNumber` is the visual number primitive. It renders a `span` with a fixed 24 by 24 pixel layout, a circular border, bold typography, and a transition for color changes. It is useful on its own when a caller needs the number without the accompanying text column.

The number is rendered exactly as provided. The component documents the expected value as 1-based, but it does not validate, clamp, or otherwise transform the value.

#### NumberedStep

`NumberedStep` is the complete row. It combines `StepNumber` with a text column containing the title and, when supplied, the description. Its default title element is `h3`; callers can select `h3`, `h4`, or `p` through `titleAs` to fit the surrounding document hierarchy.

#### NumberedStepSkeleton

`NumberedStepSkeleton` is an internal implementation detail. It retains the real step number and replaces text with loading bars. The number remains visible because the step's position is meaningful even while its words are unavailable.

## Component Relationships

```mermaid
classDiagram
    class StepNumberProps {
        number: number
        current: boolean
        accent: string
        className: string
    }
    class NumberedStepProps {
        title: string
        description: string
        titleAs: h3_or_h4_or_p
        loading: boolean_or_description_flag
    }
    class StepNumber {
        renders_number_ring()
    }
    class NumberedStep {
        renders_step_row()
        selects_content_or_skeleton()
    }
    class NumberedStepSkeleton {
        renders_number_and_text_bars()
    }
    class TextLineSkeleton {
        renders_loading_bar()
    }
    NumberedStepProps --|> StepNumberProps
    NumberedStep --> StepNumber
    NumberedStep --> NumberedStepSkeleton
    NumberedStepSkeleton --> StepNumber
    NumberedStepSkeleton --> TextLineSkeleton
```

`NumberedStepProps` extends `StepNumberProps`, so the number, current-state, accent, and class-name inputs have the same meaning on both public components. `NumberedStep` passes those shared values to `StepNumber` in its loaded branch and passes only the number to the skeleton branch.

## Props Reference

### StepNumberProps

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `number` | `number` | Required | The displayed step number. The intended convention is 1-based numbering. |
| `current` | `boolean` | `false` | Marks the step as current and changes its ring and number to the accent treatment. |
| `accent` | `string` | Platform accent | CSS color used for the current ring and number. A value such as a hexadecimal color is accepted. |
| `className` | `string` | None | Additional classes merged with the component's base classes. |

### NumberedStepProps

`NumberedStepProps` includes every `StepNumberProps` field plus the following values:

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `title` | `string` | Required | Text rendered as the selected title element. |
| `description` | `string` | None | Optional supporting text rendered below the title. An empty or missing value omits the paragraph. |
| `titleAs` | `h3`, `h4`, or `p` | `h3` | Controls the semantic element used for the title without changing the visual typography class. |
| `loading` | `boolean` or `{ description?: boolean }` | None | Selects the loading branch. `true` shows both title and description bars; an object controls whether the description bar is shown. |

## Rendering and State Flow

The component has two top-level rendering paths. The `loading` prop is tested before the loaded row is created.

```mermaid
flowchart TD
    Start["Receive Numbered Step Props"] --> LoadingCheck{{"Loading Enabled?"}}
    LoadingCheck -->|"Yes"| LoadingShape{{"Boolean Or Object?"}}
    LoadingShape -->|"true"| LoadingDescription["Show Description Bar"]
    LoadingShape -->|"object"| ObjectDescription["Use Object Description Flag"]
    LoadingDescription --> Skeleton["Render Numbered Step Skeleton"]
    ObjectDescription --> Skeleton
    LoadingCheck -->|"No"| CurrentCheck{{"Current Step?"}}
    CurrentCheck -->|"Yes"| AccentCheck{{"Custom Accent?"}}
    AccentCheck -->|"Yes"| CustomCurrent["Inline Accent Ring And Title"]
    AccentCheck -->|"No"| DefaultCurrent["Platform Accent Ring And Title"]
    CurrentCheck -->|"No"| Resting["Secondary Number And Description"]
    CustomCurrent --> LoadedRow["Render Loaded Step Row"]
    DefaultCurrent --> LoadedRow
    Resting --> LoadedRow
```

### Loaded State

The loaded row uses these visual rules:

- The row is a flex container aligned at the start with a small system-defined gap.
- The number has a neutral secondary-text border and color when not current.
- The current number uses the platform accent classes when `accent` is absent.
- The current number uses inline `borderColor` and `color` styles when `accent` is provided.
- The non-current title uses primary text, while the current title uses the platform accent or the custom accent.
- The description is secondary text at rest and primary text for the current step.
- Title and description colors transition over 200 milliseconds, with transitions disabled for reduced-motion users.

### Loading State

When `loading` is truthy, the component does not render the supplied title or description. It renders:

1. The real step number using `StepNumber` in its resting state.
2. A title skeleton with `h3` sizing and half-width presentation.
3. A description skeleton with `h4` sizing and three-quarter width when the description flag is enabled.

`loading={true}` enables the description bar. `loading={{ description: false }}` omits it. The object form is intended for hosts that know whether the eventual step has a description.

The skeleton root is marked `aria-hidden`, preventing placeholder content from being announced while the text is unavailable.

## Data Flow and Styling Decisions

```mermaid
sequenceDiagram
    participant Host as Host Application
    participant Step as NumberedStep
    participant Ring as StepNumber
    participant Skeleton as TextLineSkeleton
    Host->>Step: Pass number, title, current, accent, loading
    Step->>Step: Choose loaded row or skeleton
    alt Loaded row
        Step->>Ring: Pass number, current, accent
        Ring-->>Step: Render numbered ring
        Step-->>Host: Render title and optional description
    else Loading row
        Step->>Ring: Pass number with resting defaults
        Ring-->>Step: Render stable step position
        Step->>Skeleton: Request h3 title bar
        Step->>Skeleton: Request optional h4 description bar
        Skeleton-->>Host: Render aria-hidden placeholders
    end
```

The implementation deliberately uses CSS classes for standard design-system states and inline styles only for a caller-supplied accent. This keeps default colors aligned with platform tokens while allowing identity-specific or contextual colors when needed.

## Layout and Visual Contract

The module exposes a compact visual contract rather than a layout container for the entire step sequence:

- `STEP_CLASS` establishes a horizontal row with start alignment and the system extra-small gap.
- `STEP_TEXT_CLASS` establishes a minimum-width-zero vertical text column with the system extra-extra-small gap.
- The number uses `shrink-0`, so long titles cannot compress or distort the ring.
- The text column uses `min-w-0`, allowing its content to participate correctly in constrained flex layouts.
- The title and description reset default margins with `m-0` so spacing comes exclusively from the component contract.
- The loading text column adds `flex-1`, allowing skeleton bars to use the available row width.
- Callers may append `className` to the row or number, but they should preserve enough width for the fixed number ring.

## Accessibility and Semantics

The component leaves page-level semantics to its host while providing useful local defaults:

- The default title is an `h3`, and `titleAs` allows the host to maintain a valid heading hierarchy.
- A paragraph title can be selected with `titleAs="p"` when the visual step label should not introduce a heading.
- The number is exposed as ordinary text in the rendered `span`, so assistive technology can read the step position with the title.
- Loading placeholders are hidden from assistive technology with `aria-hidden`.
- No interactive behavior, keyboard handling, focus management, or click affordance is built into this module.
- The number and title do not automatically expose a formal current-step ARIA state. If the surrounding flow requires that state, the host should provide the appropriate semantics at the sequence level.

## Integration Guidance

A host should treat Numbered Step Ui as a controlled view of external state:

1. Keep the active step index in the parent flow or page state.
2. Pass `current` only to the active step.
3. Pass a 1-based `number` for each rendered step.
4. Use `accent` only when the standard platform accent is insufficient.
5. Select `titleAs` according to the surrounding heading hierarchy.
6. Pass the host's loading result into `loading`; the component does not read a loading scope itself.
7. Set the object form of `loading` when the host knows whether the loaded step includes a description.

The component is suitable for rendering a list because it contains no list state and has no assumptions about how adjacent steps are connected. Connectors, navigation controls, animation, and responsive arrangement belong to the parent composition.

## Example Usage Shape

The following example shows the intended data flow without prescribing a specific application layout:

```tsx
<NumberedStep
  number={2}
  title="Connect your workspace"
  description="Choose the workspace that should receive synchronized activity."
  current={activeStep === 2}
  accent={workspaceAccent}
  titleAs="h3"
  loading={isStepLoading ? { description: true } : false}
/>
```

For a number-only treatment, a host can use the primitive directly:

```tsx
<StepNumber number={2} current={activeStep === 2} accent={workspaceAccent} />
```

These examples show the public API shape. The surrounding application remains responsible for `activeStep`, `workspaceAccent`, and `isStepLoading`.

## Failure Modes and Boundaries

The implementation is intentionally permissive. Several expectations are conventions rather than runtime validations:

- A non-integer, zero, or negative `number` is rendered as supplied; callers must enforce valid numbering.
- A custom `accent` is assigned directly to CSS color properties; callers should provide a valid CSS color.
- `title` is required by the type but is not runtime-validated.
- `description` is omitted when it is falsy, so an empty string does not create an empty paragraph.
- `loading` takes precedence over title and description, even if those values are present.
- The component does not infer whether a description exists when the object form of `loading` is used; the host supplies that flag.

## Performance and Motion

Numbered Step Ui performs only local conditional rendering and class-name composition. It has no effects, subscriptions, asynchronous work, or memoized state. Color transitions are limited to 200 milliseconds, and the transition is explicitly removed under reduced-motion preferences. Skeleton rendering adds only the shared text-line placeholders requested by the selected loading shape.

## Maintenance Notes

When changing this module, preserve the following contracts:

- Keep `StepNumber` usable independently of `NumberedStep`.
- Keep the number visible in the skeleton branch so sequence position remains stable.
- Maintain the distinction between platform-accent defaults and custom inline accent colors.
- Preserve the `titleAs` choices unless the surrounding heading policy changes.
- Keep placeholder content hidden from assistive technology.
- Update the shared source implementation in `openframe-oss-lib` and verify the consuming artifact version before expecting OpenFrame OSS Frontend applications to receive the change.

## Summary

Numbered Step Ui is a presentation-focused building block for ordered flows. `StepNumber` owns the stable numbered ring, `NumberedStep` adds semantic text and current-state styling, and the internal skeleton keeps the number visible while text loads. Its state is entirely controlled by callers, its styling follows shared design tokens by default, and its only external implementation dependencies are the shared class-name utility and unified skeleton component.

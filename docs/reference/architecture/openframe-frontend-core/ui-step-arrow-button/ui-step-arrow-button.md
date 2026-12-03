# Ui Step Arrow Button

The Ui Step Arrow Button module provides the shared glyph-only control for moving between adjacent steps, slides, or presentation states. It is implemented by the `StepArrowButton` component and its `StepArrowButtonProps` contract in the OpenFrame frontend core library.

The component standardizes the round, 36-pixel `stepper` button used by carousel controls and presentation navigation. Consumers choose the movement direction, provide an accessible label, and may optionally replace the default chevron with a different glyph.

## Module Scope

The Ui Step Arrow Button module is a presentational control. It does not own a slide index, navigation state, animation timer, or data-fetching lifecycle. The parent supplies those behaviors through ordinary button attributes such as `onClick`, `disabled`, and `aria-*` properties.

The component is published by the `@flamingo-stack/openframe-frontend-core` artifact and consumed by this application through the pinned frontend-core dependency.

## Architecture Overview

```mermaid
flowchart TD
    Consumer["Carousel or presentation consumer"] --> StepArrow["StepArrowButton"]
    StepArrow --> Direction["Direction selection"]
    StepArrow --> Glyph["Default chevron or custom glyph"]
    StepArrow --> Button["Shared Button with stepper variant"]
    Button --> Native["Native HTML button"]
    Consumer --> Handler["Parent-owned click and navigation state"]
```

### Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `StepArrowButton` | Selects the directional or custom glyph and renders the shared button surface. |
| `StepArrowButtonProps` | Defines direction, accessibility, optional glyph, and inherited button attributes. |
| Shared `Button` | Supplies the standard `stepper` visual treatment and native button behavior. |
| Parent consumer | Owns the current step, boundary conditions, click handlers, loading state, and disabled state. |
| Chevron icon components | Provide the default left or right directional glyph. |

The shared `Button` and generated chevron icons are implementation dependencies from the same frontend core library. They are not reimplemented by this module.

## Public API

### `StepArrowButton`

`StepArrowButton` is a client-side React component created with `forwardRef`. It renders a button and forwards a caller-provided ref to the underlying HTML button.

Its behavior is determined by the following inputs:

| Prop | Type | Required | Description |
| --- | --- | --- | --- |
| `direction` | `'previous' \| 'next'` | Yes | Determines which default chevron is rendered. `previous` selects the left chevron; `next` selects the right chevron. |
| `aria-label` | `string` | Yes | Accessible name for the glyph-only button. The component requires this label because it has no visible text label. |
| `glyph` | `ReactNode` | No | Replaces the default chevron. This supports alternate actions such as skipping to the end of a deck. |
| `type` | `"button" \| "submit" \| "reset"` | No | Inherited from `ButtonHTMLAttributes`. Defaults to `button` to avoid accidental form submission. |
| `className` | `string` | No | Inherited button attribute used by consumers for layout. The component owns the stepper appearance. |
| `disabled` | `boolean` | No | Inherited button attribute for preventing interaction at a boundary or during loading. |
| `onClick` | Function | No | Inherited event handler used to advance or reverse the parent-owned state. |
| `...button attributes` | React button attributes | No | Other supported native button properties are forwarded to the shared `Button`. |

`children` is intentionally omitted from the public props. Callers use `glyph` when they need to replace the default icon rather than supplying arbitrary button content.

### Rendering Contract

The component resolves its icon before rendering:

- `direction="previous"` selects `Chevron02LeftIcon`.
- `direction="next"` selects `Chevron02RightIcon`.
- When `glyph` is provided, it takes precedence over the selected chevron.
- When `glyph` is absent, the selected chevron is rendered.
- The `type` attribute defaults to `button` and can be explicitly overridden.
- Remaining props are passed to the shared `Button`.
- The shared button receives `variant="stepper"`.

## Data Flow

The module has a deliberately small data flow. Navigation state remains outside the control, while the control translates a direction into a visual affordance and forwards user interaction to the parent.

```mermaid
flowchart LR
    State["Parent step state"] --> Boundary["Boundary or loading decision"]
    Boundary --> Props["direction, disabled, aria-label, onClick"]
    Props --> Control["StepArrowButton"]
    Control --> Select["Select previous or next chevron"]
    Control --> Override["Use custom glyph when supplied"]
    Select --> Surface["Stepper button surface"]
    Override --> Surface
    Surface --> Event["User click"]
    Event --> Callback["Parent onClick"]
    Callback --> State
```

### Interaction Sequence

```mermaid
sequenceDiagram
    participant Parent as Parent consumer
    participant Arrow as StepArrowButton
    participant Button as Shared Button
    participant User as User
    Parent->>Arrow: Render direction, label, and handler
    Arrow->>Arrow: Select default or custom glyph
    Arrow->>Button: Render stepper button
    User->>Button: Activate control
    Button->>Parent: Invoke onClick
    Parent->>Parent: Update step or navigation state
```

## Usage Pattern

A carousel or presentation component should own its index and provide labels that describe the action in the current context.

```tsx
import { StepArrowButton } from '@flamingo-stack/openframe-frontend-core';

function SlideControls({ index, count, onPrevious, onNext }: Props) {
  return (
    <nav aria-label="Slide controls">
      <StepArrowButton
        direction="previous"
        aria-label="Previous slide"
        disabled={index === 0}
        onClick={onPrevious}
      />
      <StepArrowButton
        direction="next"
        aria-label="Next slide"
        disabled={index === count - 1}
        onClick={onNext}
      />
    </nav>
  );
}
```

The import path above describes the package-level usage. The component implementation itself lives in the source file referenced in the source section below.

### Custom Glyph Pattern

Use `glyph` when the action is still a stepper control but the default directional chevron does not communicate the action precisely.

```tsx
<StepArrowButton
  direction="next"
  aria-label="Skip to the final slide"
  glyph={<SkipToEndIcon />}
  onClick={onSkipToEnd}
/>
```

The custom glyph changes only the visual content. It does not change button semantics, event forwarding, focus behavior, or the `stepper` variant.

## Accessibility

The component enforces an `aria-label` prop because the control is glyph-only. Labels should describe the result of activation rather than the icon shape:

- Prefer `Previous slide` over `Left arrow`.
- Prefer `Next step` over `Right arrow`.
- For custom actions, describe the action, such as `Skip to the final slide`.

Consumers are responsible for the surrounding semantics and state communication:

- Group related controls in a meaningful container, such as a navigation region with an accessible label.
- Set `disabled` when the requested movement is unavailable or temporarily blocked.
- Keep the label accurate if the control changes meaning by context.
- Provide parent-level announcements or visible state when a step change is not otherwise apparent.
- Preserve normal keyboard operation by using the component as a button rather than replacing it with a non-interactive element.

## State And Boundary Handling

`StepArrowButton` does not calculate whether a previous or next step exists. The parent must derive that condition and pass `disabled` when appropriate. This keeps the control reusable for finite carousels, looping decks, asynchronous flows, and other step-based experiences.

A typical parent-owned state flow is:

```mermaid
stateDiagram-v2
    [*] --> Ready
    Ready --> PreviousDisabled: At first step
    Ready --> NextDisabled: At final step
    Ready --> Loading: Navigation begins
    Loading --> Ready: Navigation completes
    Loading --> Ready: Navigation fails
    PreviousDisabled --> Ready: Step changes away from start
    NextDisabled --> Ready: Step changes away from end
```

The module itself has no loading state and does not automatically disable the button. Consumers should combine their boundary state with request or transition state before rendering.

## Integration With Frontend Core

The module is assembled from three frontend-core layers:

1. `StepArrowButtonProps` extends native button attributes while removing `children` and adding the direction, accessibility, and glyph contract.
2. `StepArrowButton` selects one of the generated Chevron 02 icons, or uses the caller's `glyph`.
3. The shared `Button` renders the result with `variant="stepper"`, preserving the library's common button styling and interaction behavior.

This composition means visual consistency is centralized in the shared button implementation. A caller should use `className` for placement or layout only, rather than recreating the stepper styling.

## Design Constraints

- The control is a round 36-pixel stepper control, as defined by the component's design contract.
- The default visual is a directional Chevron 02 icon.
- The component is glyph-only and therefore requires an accessible label.
- `glyph` is an override, not additional content alongside the default icon.
- `type="button"` is the safe default, preventing unintended form submission.
- The component forwards refs and native button properties.
- Navigation behavior is intentionally delegated to the parent.
- It is distinct from floating outline arrows used over card strips; those are a separate interaction pattern.

## Testing And Maintenance Guidance

When changing this module, verify the following behavior:

1. `previous` renders the left chevron by default.
2. `next` renders the right chevron by default.
3. A supplied `glyph` replaces the default chevron.
4. An omitted `type` produces `button`.
5. Explicit button attributes, including `disabled`, `className`, and event handlers, reach the shared button.
6. The ref points to the underlying HTML button.
7. The required `aria-label` remains present in every consumer.
8. The shared `stepper` variant remains intact.

Because the module delegates navigation to consumers, integration tests should also cover the parent's boundary and loading decisions, while component tests should focus on rendering and prop forwarding.

## Source And Ownership

The implementation is maintained in the OpenFrame frontend core library:

- [Step Arrow Button source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/step-arrow-button.tsx)

The source file defines both `StepArrowButton` and `StepArrowButtonProps`. This application consumes the library artifact rather than defining a second local implementation.

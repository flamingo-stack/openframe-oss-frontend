# Step Arrow Button Ui

The Step Arrow Button Ui module provides the shared previous and next control used to move through stepped visual content such as slides, carousel items, and presentation panels. It standardizes the control's circular 36-pixel presentation, keyboard-facing button behavior, direction-specific chevron, and optional replacement glyph.

The implementation is published by the OpenFrame Frontend Core library and consumed by applications in this repository through that library's package surface.

## Module Scope

Step Arrow Button Ui contains two public definitions:

- `StepArrowButton`: a client-side React button component.
- `StepArrowButtonProps`: the TypeScript contract for configuring the component.

The implementation is intentionally narrow. It selects the directional icon and delegates button rendering, styling, ref forwarding, and native button attributes to the shared `Button` component.

## Architecture Overview

```mermaid
flowchart TD
    Consumer["Carousel or Presentation Consumer"] --> StepArrow["StepArrowButton"]
    StepArrow --> Direction["Direction Selection"]
    Direction --> PreviousIcon["Chevron02LeftIcon"]
    Direction --> NextIcon["Chevron02RightIcon"]
    StepArrow --> Button["Shared Button"]
    Button --> StepperStyle["Stepper Variant"]
    StepArrow --> Glyph["Optional Custom Glyph"]
    StepperStyle --> Control["Round 36px Control"]
    PreviousIcon --> Control
    NextIcon --> Control
    Glyph --> Control
```

### Ownership And Source

The module is defined in the OpenFrame OSS Library rather than in the application repository:

- Package: `@flamingo-stack/openframe-frontend-core`
- Source file: [`step-arrow-button.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/step-arrow-button.tsx)
- Source repository: [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib)

The frontend application consumes the library artifact at the pinned package version recorded for this repository's dependency graph.

## Public API

### StepArrowButton

`StepArrowButton` is a `forwardRef` React component that renders a shared `Button` with the `stepper` variant. It accepts all native `HTMLButtonElement` attributes except `children` and adds the following module-specific properties:

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `direction` | `'previous' \| 'next'` | Yes | Determines which way the control moves and which chevron is rendered. |
| `aria-label` | `string` | Yes | Accessible name for the glyph-only button. |
| `glyph` | `ReactNode` | No | Replaces the default chevron with a custom glyph for a non-standard step action. |
| `type` | Native button type | No | Defaults to `button` when not supplied. |
| `ref` | `Ref<HTMLButtonElement>` | No | Forwarded to the underlying shared button. |
| `className` | `string` | No | Passed through for layout use. The component's documentation identifies this as layout-only. |

The component omits `children` from its public props because its content is controlled by `direction` or `glyph`. This prevents callers from accidentally replacing the control content through the ordinary button children API.

### StepArrowButtonProps

`StepArrowButtonProps` extends `ButtonHTMLAttributes<HTMLButtonElement>` with `children` omitted. Consequently, native button attributes such as `disabled`, `onClick`, `onKeyDown`, `name`, and `value` remain available and are forwarded to the shared `Button`.

The required `aria-label` is part of the type contract. Because the visual control is glyph-only, callers must provide an accessible label such as `Previous slide` or `Next slide`.

## Rendering Behavior

The rendering algorithm is deterministic:

1. Read `direction`, `glyph`, and `type` from the incoming props.
2. Default `type` to `button` when the caller does not provide it.
3. Select `Chevron02LeftIcon` for `previous` or `Chevron02RightIcon` for `next`.
4. Render the shared `Button` with `variant="stepper"`.
5. Render `glyph` when it is provided; otherwise render the selected directional icon.
6. Forward the remaining native button props and the ref to `Button`.

```mermaid
flowchart TD
    Input["Receive StepArrowButton Props"] --> TypeDefault{"Button type supplied?"}
    TypeDefault -->|"No"| DefaultType["Use button"]
    TypeDefault -->|"Yes"| ProvidedType["Keep supplied type"]
    DefaultType --> DirectionCheck{"Direction is previous?"}
    ProvidedType --> DirectionCheck
    DirectionCheck -->|"Yes"| LeftChevron["Choose left chevron"]
    DirectionCheck -->|"No"| RightChevron["Choose right chevron"]
    LeftChevron --> GlyphCheck{"Custom glyph supplied?"}
    RightChevron --> GlyphCheck
    GlyphCheck -->|"Yes"| CustomGlyph["Render custom glyph"]
    GlyphCheck -->|"No"| Chevron["Render selected chevron"]
    CustomGlyph --> Render["Render shared stepper button"]
    Chevron --> Render
```

## Direction And Glyph Selection

By default, `direction` determines the visible chevron:

| `direction` | Default icon | Intended meaning |
| --- | --- | --- |
| `previous` | `Chevron02LeftIcon` | Move to the preceding slide, item, or step. |
| `next` | `Chevron02RightIcon` | Move to the following slide, item, or step. |

The optional `glyph` prop takes precedence over the selected chevron. This supports actions that participate in the same stepper control row but are not strictly previous or next, such as a presentation action that skips to the end. The `direction` value is still required because it remains part of the component contract, even when a custom glyph is displayed.

## Integration With Consumers

The component is designed for controls that already own navigation state. It does not calculate a current index, determine whether a step exists, or perform navigation itself. Consumers provide the event handler and any disabled state.

The source documentation identifies two intended integration points:

- `SnapCarouselControls`, where the control moves through carousel slides.
- A presentation navbar, where the control advances or reverses presentation steps.

Floating arrows layered over cards are intentionally outside this module's scope. Those controls use a different outline icon-button treatment and should not be substituted with `StepArrowButton` merely because they also move horizontally.

```mermaid
sequenceDiagram
    participant User as User
    participant Control as StepArrowButton
    participant Owner as Navigation Owner
    participant View as Carousel or Presentation View
    User->>Control: Activate previous or next control
    Control->>Owner: Invoke forwarded onClick handler
    Owner->>Owner: Update navigation state
    Owner->>View: Render selected step
    View-->>User: Show new slide or presentation step
```

## Usage Pattern

A consumer supplies an accessible label and owns the navigation callback. The component defaults to a non-submitting button, which is appropriate when it is placed inside a form unless a different native button type is explicitly required.

```tsx
import { StepArrowButton } from '@flamingo-stack/openframe-frontend-core'

function StepControls({ goPrevious, goNext }: {
  goPrevious: () => void
  goNext: () => void
}) {
  return (
    <div className="controls">
      <StepArrowButton
        direction="previous"
        aria-label="Previous slide"
        onClick={goPrevious}
      />
      <StepArrowButton
        direction="next"
        aria-label="Next slide"
        onClick={goNext}
      />
    </div>
  )
}
```

When a consumer needs a stepper-styled action with a different visual glyph, it can provide `glyph` while retaining the same button contract:

```tsx
<StepArrowButton
  direction="next"
  aria-label="Skip to final slide"
  glyph={<SkipToEndIcon />}
  onClick={skipToEnd}
/>
```

The custom icon in this example is illustrative of the `ReactNode` contract. The actual glyph should come from the application's approved icon set.

## Accessibility And Interaction

- Always provide `aria-label`; the component does not infer one from `direction`.
- Use a label that describes the resulting action, such as `Previous slide`, `Next step`, or `Skip to final slide`.
- Use `disabled` when the owning navigation model cannot move in the requested direction. The native attribute is forwarded to the shared button.
- Keep click and keyboard behavior in the owning navigation component. `StepArrowButton` supplies a button, not a link or a custom clickable container.
- Preserve the forwarded ref when a consumer needs to focus or measure the control.
- Avoid supplying children. The type contract omits them, and the component determines its content from `glyph` or the selected chevron.

## Styling And Layout Contract

The component delegates visual treatment to `Button` with `variant="stepper"`. This keeps the size, shape, focus behavior, and button surface consistent across carousel and presentation controls. Callers may pass `className` for layout placement, but should not use it to recreate the component's button styling.

The documented visual contract is a round 36-pixel control. The module is therefore a reusable control primitive, not a complete controls row: spacing, alignment, positioning, and responsive layout belong to the consuming carousel or presentation component.

## Dependency And Data Flow

```mermaid
flowchart LR
    App["Application Consumer"] --> CorePackage["OpenFrame Frontend Core"]
    CorePackage --> StepModule["StepArrowButton Module"]
    StepModule --> SharedButton["Button Component"]
    StepModule --> LeftIcon["Left Chevron Icon"]
    StepModule --> RightIcon["Right Chevron Icon"]
    App --> NativeProps["Click, Disabled, Ref, Label"]
    NativeProps --> StepModule
    SharedButton --> Output["Accessible Stepper Control"]
    LeftIcon --> Output
    RightIcon --> Output
```

The module has no direct data, network, storage, or navigation-service dependency. Its runtime inputs are React props and its runtime output is a button element produced by the shared UI layer. Navigation state remains in the caller.

## Error Prevention And Maintenance Notes

- Treat `aria-label` as mandatory even if a caller uses a custom glyph.
- Do not add a `children` escape hatch without revisiting the component's accessibility and consistency guarantees.
- Keep the `stepper` variant as the styling source of truth rather than duplicating button classes in this component.
- Preserve `type = 'button'` to avoid accidental form submission when the control is rendered inside a form.
- Keep direction-to-icon mapping explicit so the visual direction remains easy to audit.
- Use the component for inline step navigation, not for unrelated floating card overlays.

## Summary

Step Arrow Button Ui is a small, shared navigation primitive with a deliberate boundary: it renders a consistent directional button while leaving navigation state and behavior to its consumer. Its public contract combines a required direction, an explicit accessible name, optional custom glyph content, native button attributes, and ref forwarding. The shared `stepper` button variant and generated chevron icons provide the visual consistency needed across carousel and presentation experiences.

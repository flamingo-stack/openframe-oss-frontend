# Ui Field Value Skeleton

The Ui Field Value Skeleton module provides the loading placeholder used in a field's value slot while the field is being read or populated. It is a small presentation component from the OpenFrame Frontend Core library. The component standardizes the shape, height, accessibility behavior, and placement of a value placeholder across field controls.

The module contains one core component:

- `FieldValueSkeleton`, implemented in `field-value-skeleton.tsx`.

## Purpose and Scope

`FieldValueSkeleton` represents the value portion of a field that has not finished loading. It renders a single `h4`-sized text-line skeleton and applies the shared field-value skeleton class so the placeholder occupies the same visual slot as the eventual value.

The component is intentionally presentation-only. It does not fetch data, manage loading state, interpret field values, or submit updates. A surrounding field or loading scope decides when to render it.

## Module Position

The Ui Field Value Skeleton module belongs to the `ui` component family of the OpenFrame Frontend Core artifact. Its implementation composes a generic loading primitive with field-specific styling.

```mermaid
flowchart TD
    App["Application Field"] --> Scope["Loading Scope"]
    Scope --> Field["Field Control"]
    Field --> Value["FieldValueSkeleton"]
    Value --> Text["TextLineSkeleton"]
    Value --> Style["FIELD_VALUE_SKELETON_CLASS"]
    Text --> Unified["Unified Skeleton Surface"]
```

The application supplies the surrounding field and loading behavior. `FieldValueSkeleton` supplies only the value placeholder. `TextLineSkeleton` supplies the geometry and accessible hidden state, while `FIELD_VALUE_SKELETON_CLASS` supplies the field-specific visual placement.

## Architecture Overview

The component has a single rendering path:

1. A field control is rendered in a loading scope.
2. The field control invokes `FieldValueSkeleton` for its value slot.
3. `FieldValueSkeleton` selects the `h4` text-line skeleton variant.
4. The shared `FIELD_VALUE_SKELETON_CLASS` is passed as an additional class.
5. `TextLineSkeleton` renders the skeleton bar with `aria-hidden="true"` and the geometry associated with the selected text-line type.

```mermaid
flowchart LR
    Loading["Loading State"] --> Render["Render FieldValueSkeleton"]
    Render --> Configure["type = h4"]
    Configure --> Compose["Compose TextLineSkeleton and Field Style"]
    Compose --> Placeholder["Value Slot Placeholder"]
    Placeholder -.-> Loaded["Loaded Field Value"]
```

The dashed relationship indicates replacement over time: the placeholder is shown during loading and the real value is shown after the field's data is ready.

## Core Component

### FieldValueSkeleton

`FieldValueSkeleton` is a parameterless function component. It returns a `TextLineSkeleton` configured for the standard field-value presentation.

```tsx
export function FieldValueSkeleton() {
  return <TextLineSkeleton type="h4" className={FIELD_VALUE_SKELETON_CLASS} />;
}
```

#### Rendering Contract

| Aspect | Behavior |
| --- | --- |
| Inputs | No component props are accepted. |
| Text-line type | Always uses the `h4` text-line variant. |
| Number of lines | Uses the `TextLineSkeleton` default of one line. |
| Width | Does not provide an explicit width; the shared style controls placement and sizing. |
| CSS integration | Adds `FIELD_VALUE_SKELETON_CLASS` to the text-line skeleton. |
| Accessibility | Inherits `aria-hidden="true"` from `TextLineSkeleton`. |
| Data behavior | Performs no fetching, transformation, validation, or state management. |

## Dependency Details

### TextLineSkeleton

`FieldValueSkeleton` imports `TextLineSkeleton` from the loading and unified skeleton implementation in the same library. The imported primitive accepts a text-line type and optional layout properties. When used here, its defaults provide one line and no explicit width.

The `TextLineSkeleton` implementation:

- Maps the requested type to a text-line height class.
- Creates a flex column containing the requested number of line rows.
- Renders a `UnifiedSkeleton` bar inside each row.
- Marks the skeleton as hidden from assistive technology with `aria-hidden="true"`.
- Preserves the expected line-height geometry so content can replace the placeholder without unnecessary layout movement.

For this module, the effective configuration is a single `h4` line with the field-specific class applied to its outer text-line element.

### FIELD_VALUE_SKELETON_CLASS

`FIELD_VALUE_SKELETON_CLASS` is imported from the library's input-style definitions. The supplied component source does not define the constant locally, so the value should be treated as a shared styling contract rather than duplicated in application code.

Its role is to align the skeleton with the field value slot and preserve consistent spacing relative to real field adornments. Consumers should use `FieldValueSkeleton` instead of recreating this class combination manually.

## Component Interaction

The source documentation states that `Input`, `SelectTrigger`, and `InputTrigger` draw this placeholder in a loading scope. These controls can therefore use the same component while retaining their own adornments and field-specific structure.

```mermaid
sequenceDiagram
    participant Control as Field Control
    participant Skeleton as FieldValueSkeleton
    participant Text as TextLineSkeleton
    participant Surface as Unified Skeleton

    Control->>Skeleton: Render value placeholder
    Skeleton->>Text: Request one h4 text line
    Skeleton->>Text: Apply field value style
    Text->>Surface: Render skeleton bar
    Surface-->>Control: Paint loading value slot
    Control-->>Control: Replace placeholder when value is ready
```

This interaction keeps loading presentation at the component boundary. The field control owns the decision to display loading content, while the skeleton owns the consistent visual representation.

## Data and State Flow

The Ui Field Value Skeleton module has no application data flow. Its flow is entirely render-time configuration:

```mermaid
flowchart TD
    State["Parent Loading State"] --> Control["Input, SelectTrigger, or InputTrigger"]
    Control --> Component["FieldValueSkeleton"]
    Component --> Type["h4 Text-Line Type"]
    Component --> Class["Shared Field-Value Class"]
    Type --> TextLine["TextLineSkeleton"]
    Class --> TextLine
    TextLine --> Output["Accessible Layout Placeholder"]
```

There is no network request, cache, event handler, local state, or callback in the component. The parent component's loading state is the only condition that determines whether this output appears.

## Layout and Visual Stability

The component is designed for a value slot rather than a whole field. That distinction is important:

- Labels, leading icons, trailing icons, and surrounding field chrome remain owned by the parent control.
- The skeleton occupies the value location between the control's real adornments.
- The `h4` text-line configuration gives the placeholder a consistent vertical footprint.
- The shared field-value class keeps the placeholder aligned with the loaded value.
- The underlying text-line primitive is intended to preserve layout while the real value is unavailable.

This design avoids a common loading-state problem in which a generic block skeleton changes the field's dimensions or displaces its adornments.

## Accessibility Behavior

`FieldValueSkeleton` does not expose meaningful content to assistive technology. Because it delegates to `TextLineSkeleton`, the rendered skeleton is marked with `aria-hidden="true"`.

The surrounding loading scope or field control remains responsible for communicating loading status when that status needs to be announced. The skeleton itself should not be used as the sole accessible loading announcement.

## Usage Pattern

A field control should render the component only while its value is unavailable and render the normal value afterward. The exact loading scope API is owned by the consuming control and is not defined in this module.

```tsx
{isLoading ? <FieldValueSkeleton /> : <span>{value}</span>}
```

When a control has leading or trailing adornments, keep those elements in the control and use `FieldValueSkeleton` only for the value slot.

```mermaid
flowchart TD
    Begin["Field Render"] --> Check{{"Value Ready?"}}
    Check -->|"No"| Skeleton["FieldValueSkeleton"]
    Check -->|"Yes"| Value["Real Field Value"]
    Skeleton --> Slot["Value Slot"]
    Value --> Slot
    Slot --> End["Field Layout"]
```

## Extension and Maintenance Guidance

When changing this module:

1. Preserve the parameterless public API unless all consuming field controls are updated together.
2. Keep the `h4` text-line choice aligned with the design system's field-value geometry.
3. Reuse the shared field-value class rather than introducing a local duplicate.
4. Preserve the delegated accessibility behavior from `TextLineSkeleton`.
5. Verify that the placeholder does not alter the position of field adornments or cause a layout shift when replaced.
6. Test the component in each consuming control that renders it, especially controls with different leading and trailing adornments.

Avoid adding data fetching or field-specific business logic here. Those responsibilities belong to the parent control or its data layer.

## Testing Considerations

Because the component has no props and no internal state, its tests should focus on rendered structure and integration behavior:

- It renders a text-line skeleton.
- The text-line skeleton receives the `h4` type.
- The field-value skeleton class is applied.
- The output is hidden from assistive technology through the delegated `aria-hidden` attribute.
- The placeholder fits the value slot when used by input-like controls.
- Replacing the placeholder with a real value does not change the surrounding field layout unexpectedly.

The module does not require tests for network behavior, value parsing, validation, or user interaction because none of those behaviors are implemented here.

## Source Reference

The implementation is maintained in the OpenFrame Frontend Core library:

- [Field Value Skeleton source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/field-value-skeleton.tsx)

The consuming application receives this component through the pinned `@flamingo-stack/openframe-frontend-core` artifact used by OpenFrame OSS Frontend.

# Field Value Skeleton Ui

The Field Value Skeleton Ui module provides the shared loading placeholder for a field's displayed value. It renders a consistent `h4` text-line skeleton with the field-value styling used by the OpenFrame frontend component library.

The module contains one exported component, `FieldValueSkeleton`. It is implemented in the OpenFrame OSS Library and consumed at runtime through the pinned `@flamingo-stack/openframe-frontend-core` dependency used by this repository's applications.

## Module Scope

Field Value Skeleton Ui is intentionally small and presentation-focused:

- It does not accept props.
- It does not own loading state.
- It does not fetch or transform data.
- It does not render the eventual field value.
- It delegates skeleton rendering to `TextLineSkeleton`.
- It applies the shared `FIELD_VALUE_SKELETON_CLASS` style contract.

The component is designed for read-only field-value slots. Its parent controls when the loading placeholder is shown, typically through a loading scope used by field controls such as `Input`, `SelectTrigger`, and `InputTrigger`.

## Architecture Overview

Field Value Skeleton Ui is an adapter between field-level loading presentation and the library's generic text-line skeleton primitive.

```mermaid
flowchart LR
    ParentField["Field Loading Scope"] --> FieldValueSkeleton["FieldValueSkeleton"]
    FieldValueSkeleton --> TextLineSkeleton["TextLineSkeleton"]
    FieldValueSkeleton --> FieldStyle["FIELD_VALUE_SKELETON_CLASS"]
    TextLineSkeleton --> RenderedBar["Rendered h4 Value Bar"]
    FieldStyle --> RenderedBar
```

### Component Responsibilities

| Component or symbol | Responsibility | Ownership |
| --- | --- | --- |
| `FieldValueSkeleton` | Composes the field-value loading placeholder | OpenFrame OSS Library |
| `TextLineSkeleton` | Supplies the generic text-line skeleton rendering primitive | OpenFrame OSS Library loading module |
| `FIELD_VALUE_SKELETON_CLASS` | Supplies the field-value-specific styling hook | OpenFrame OSS Library input styles module |
| Field loading scope | Determines when the placeholder replaces the real value | Parent field components |

## Exported API

### `FieldValueSkeleton`

`FieldValueSkeleton` is a zero-argument function component:

```typescript
export function FieldValueSkeleton() {
  return <TextLineSkeleton type="h4" className={FIELD_VALUE_SKELETON_CLASS} />;
}
```

#### Inputs

The component has no public props. Consumers configure its behavior through placement and conditional rendering rather than through per-instance options.

#### Output Contract

The component returns a `TextLineSkeleton` configured with:

- `type="h4"`, selecting the h4-sized text-line shape.
- `className={FIELD_VALUE_SKELETON_CLASS}`, preserving the common field-value layout and visual treatment.

The resulting placeholder is a text bar intended to occupy the field's value slot between the field's existing adornments.

## Rendering Flow

The loading decision remains outside the module. Once a parent field determines that its value is loading, it renders `FieldValueSkeleton`; the component then produces the standardized skeleton bar.

```mermaid
flowchart TD
    Start["Field value is loading"] --> Parent["Parent field enters loading scope"]
    Parent --> Render["Render FieldValueSkeleton"]
    Render --> Configure["Configure TextLineSkeleton as h4"]
    Configure --> Style["Apply FIELD_VALUE_SKELETON_CLASS"]
    Style --> Placeholder["Display value-slot placeholder"]
    Placeholder --> Loaded{{"Value available?"}}
    Loaded -->|"No"| Placeholder
    Loaded -->|"Yes"| Value["Render real field value"]
```

## Component Interaction

The component is shared by field controls rather than being coupled to a particular input implementation. The source documentation identifies `Input`, `SelectTrigger`, and `InputTrigger` as controls that draw this placeholder in a loading scope.

```mermaid
sequenceDiagram
    participant Scope as Loading Scope
    participant Control as Field Control
    participant Skeleton as FieldValueSkeleton
    participant Line as TextLineSkeleton
    Scope->>Control: Value is still loading
    Control->>Skeleton: Render placeholder
    Skeleton->>Line: Pass type h4 and field-value class
    Line-->>Control: Return text-line skeleton
    Control-->>Scope: Show placeholder in value slot
```

This separation keeps the placeholder consistent while allowing each field control to preserve its own labels, icons, prefixes, suffixes, and other adornments.

## Layout and Styling Contract

`FieldValueSkeleton` does not define inline dimensions or visual styles. Instead, it composes the shared class constant `FIELD_VALUE_SKELETON_CLASS`. This provides a stable styling boundary for the field-value position and allows the library's input styles to evolve without changing every field control.

The documented visual contract is:

1. Render a text-line skeleton rather than real content.
2. Use the `h4` skeleton variant.
3. Place the bar in the field's value slot.
4. Keep the bar aligned with the field's normal value content.
5. Preserve surrounding field adornments supplied by the parent control.

Because the class constant and skeleton primitive are implementation dependencies, consumers should not duplicate their class names or recreate the placeholder with custom markup.

## Dependency Relationships

The module has two direct source-level dependencies:

- `TextLineSkeleton` from `../loading/unified-skeleton`.
- `FIELD_VALUE_SKELETON_CLASS` from `./input-styles`.

At the repository level, the component is supplied by the OpenFrame OSS Library's `@flamingo-stack/openframe-frontend-core` package. This repository consumes that package from the pinned preview version recorded for the frontend application.

```mermaid
flowchart TD
    Frontend["OpenFrame OSS Frontend"] --> Package["openframe-frontend-core package"]
    Package --> Module["Field Value Skeleton Ui"]
    Module --> Skeleton["TextLineSkeleton"]
    Module --> Styles["FIELD_VALUE_SKELETON_CLASS"]
    Skeleton --> Unified["Unified skeleton implementation"]
    Styles --> InputStyles["Input styles"]
```

The module does not directly depend on NATS, application data services, hooks, or domain-specific types. Those concerns belong to the parent field and its surrounding application flow.

## Usage Pattern

Use the component in the loading branch of a field-value presentation, leaving the loading-state decision to the parent:

```tsx
function FieldValueSlot({ isLoading, value }: { isLoading: boolean; value: string }) {
  if (isLoading) {
    return <FieldValueSkeleton />;
  }

  return value;
}
```

The example illustrates the component contract rather than a required wrapper API. In the library, field controls can place the skeleton between their own adornments so the loading state preserves the final field geometry.

## State Model

Field Value Skeleton Ui represents a single presentation state: the value is not yet ready to display. It is not a state machine and does not retain state.

```mermaid
stateDiagram-v2
    [*] --> LoadingValue
    LoadingValue --> LoadingValue: Parent continues loading
    LoadingValue --> ReadyValue: Parent supplies value
    ReadyValue --> [*]
```

The transition from `LoadingValue` to `ReadyValue` is controlled by the parent. `FieldValueSkeleton` is mounted or unmounted as a consequence of that transition.

## Accessibility and Content Behavior

The component renders a visual loading placeholder instead of user-facing field content. The provided implementation contains no labels, values, event handlers, or accessibility properties of its own. Accessibility semantics for the loading region, including any busy-state announcement or fallback text, must therefore be supplied by the surrounding field control when needed.

The skeleton should not be used as a replacement for a loaded value, validation message, or empty-state treatment. It is appropriate only while the field's value is being resolved.

## Maintenance Guidance

When changing this module:

- Preserve the exported name `FieldValueSkeleton` unless all consumers are migrated together.
- Keep the component prop-free unless a concrete cross-field requirement justifies a new API.
- Reuse `TextLineSkeleton` instead of duplicating skeleton markup.
- Continue to apply `FIELD_VALUE_SKELETON_CLASS` so field controls share the same geometry.
- Keep data loading and loading-state orchestration in parent components.
- Verify that the h4 skeleton remains aligned with the loaded field-value typography.

## Source Reference

The implementation is maintained in the OpenFrame OSS Library:

- [Field Value Skeleton source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/field-value-skeleton.tsx)

The source reference is pinned to the revision supplied with the component metadata. The frontend repository consumes the library artifact; it does not duplicate this component locally.

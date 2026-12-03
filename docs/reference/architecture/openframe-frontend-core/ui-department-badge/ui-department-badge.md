# Ui Department Badge

The Ui Department Badge module provides the shared visual representation of a department name and its associated badge colour. It is implemented in the `@flamingo-stack/openframe-frontend-core` library and consumed by this repository's web application through the pinned frontend-core artifact.

The module has two public exports:

- `DepartmentBadge`, the rendering component.
- `DepartmentBadgeProps`, the TypeScript contract for the component.

The implementation is intentionally small: it selects the department name or an empty-state label, forwards the department colour to `PaletteBadge`, and leaves palette validation and status styling to shared UI primitives.

## Module Location And Ownership

The implementation is maintained in the OpenFrame OSS Library rather than directly in this application:

- [Department Badge source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/department-badge.tsx)
- Library artifact: `@flamingo-stack/openframe-frontend-core`
- Consumed version: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`

This ownership boundary matters when changing behaviour. Application code supplies department data and presentation options; the reusable badge behaviour belongs in the library component and its shared dependencies.

## Purpose And Responsibilities

`DepartmentBadge` is responsible for four presentation decisions:

1. Display the department name when a department object exists and has a truthy `name`.
2. Display `emptyLabel` when the department is missing or its name is empty.
3. Pass the department's stored `color` value to `PaletteBadge` only for a named department.
4. Preserve optional `className` and `variant` values for downstream styling.

It does not fetch department data, mutate department records, choose a colour at render time, or navigate to a department page. Department creation assigns the stored colour elsewhere through the department data model and badge-palette utilities.

## Architecture Overview

The module is a thin adapter between department data and the shared badge system.

```mermaid
flowchart TD
    DepartmentData["Department Reference"] --> DepartmentBadge["DepartmentBadge"]
    DepartmentBadge -->|"name or emptyLabel"| PaletteBadge["PaletteBadge"]
    DepartmentBadge -->|"stored color"| PaletteBadge
    PaletteBadge -->|"validated palette key"| StatusBadge["StatusBadge"]
    StatusBadge --> OdsTokens["ODS Colour Tokens"]
    DepartmentTypes["DepartmentRef Type"] --> DepartmentBadge
    BadgePalette["BADGE_PALETTE"] --> PaletteBadge
```

### Component Boundaries

| Component | Role | Module Behaviour |
|---|---|---|
| `DepartmentRef` | Defines the department fields used by the badge | Supplies `name` and optional `color` types |
| `DepartmentBadge` | Department-specific presentation adapter | Resolves text and forwards colour and styling props |
| `PaletteBadge` | Generic palette-aware badge | Validates the colour against `BADGE_PALETTE` |
| `StatusBadge` | Shared status badge renderer | Applies the selected badge variant and colour scheme |
| ODS colour tokens | Design-system colour source | Provide the final rendered colour values |

## Public API

### DepartmentBadge

`DepartmentBadge` accepts a nullable department reference and optional presentation settings.

```typescript
interface DepartmentBadgeProps {
  department: {
    name: DepartmentRef['name'];
    color?: DepartmentRef['color'];
  } | null | undefined;
  emptyLabel?: string;
  className?: string;
  variant?: PaletteBadgeProps['variant'];
}
```

#### `department`

The department to display. It may be an object, `null`, or `undefined`. Only the `name` and optional `color` fields are required by this component, so callers can pass a full `DepartmentRef` or a smaller compatible object.

When `department?.name` is truthy, the component displays that name and forwards `department.color`. When the department is absent or its name is empty, the component displays the empty-state label and passes `null` as the colour.

#### `emptyLabel`

Text displayed when there is no named department. It defaults to `No department`.

#### `className`

An optional CSS class string passed unchanged to `PaletteBadge`. The component does not merge or reinterpret this value.

#### `variant`

An optional `PaletteBadge` variant passed unchanged to the shared badge implementation. If omitted, `PaletteBadge` uses its default `button` variant.

### DepartmentBadge Rendering Contract

The component's effective mapping is:

| Input condition | Badge text | Badge colour input |
|---|---|---|
| `department` has a truthy `name` | `department.name` | `department.color` |
| `department` is `null` or `undefined` | `emptyLabel` | `null` |
| `department` exists but `name` is empty | `emptyLabel` | `null` |

The colour is data-driven. The component does not infer a colour from the department name and does not generate a random colour during rendering.

## Data And Colour Flow

Department colours are stored as palette keys. The badge consumes the stored value and delegates validation to `PaletteBadge`.

```mermaid
flowchart LR
    CreateDepartment["Department Created"] --> PickColour["pickBadgePaletteColor"]
    PickColour --> StoreColour["Store color on Department"]
    StoreColour --> ReadReference["Read DepartmentRef"]
    ReadReference --> RenderBadge["Render DepartmentBadge"]
    RenderBadge --> ValidateColour["Validate with isBadgePaletteKey"]
    ValidateColour -->|"Known key"| PaletteScheme["Use palette colour scheme"]
    ValidateColour -->|"Missing or unknown"| DefaultScheme["Use default unfilled scheme"]
```

The supported palette keys are:

- `cyan`
- `cyanSoft`
- `pink`
- `pinkSoft`
- `openYellow`
- `warning`
- `green`
- `success`
- `red`
- `error`

The palette is an allowlist, not a set of arbitrary CSS colours. Hex values, unknown strings, and missing values do not become direct CSS colours. `PaletteBadge` falls back to the standard `default` badge scheme for values that are not recognized palette keys.

## Rendering Process

The following process describes one render from input normalization through final styling.

```mermaid
sequenceDiagram
    participant Caller
    participant DepartmentBadge
    participant PaletteBadge
    participant StatusBadge
    Caller->>DepartmentBadge: Provide department and optional presentation props
    DepartmentBadge->>DepartmentBadge: Resolve name or emptyLabel
    DepartmentBadge->>DepartmentBadge: Use colour only for a named department
    DepartmentBadge->>PaletteBadge: Pass text, colour, className, and variant
    PaletteBadge->>PaletteBadge: Check colour against BADGE_PALETTE
    PaletteBadge->>StatusBadge: Pass validated colour scheme and variant
    StatusBadge-->>Caller: Render department badge
```

## Usage Guidance

Use the component when the UI needs a consistent department label rather than implementing badge markup locally.

```tsx
<DepartmentBadge department={department} />
```

Provide an application-specific empty label when the surrounding context needs different wording.

```tsx
<DepartmentBadge
  department={department}
  emptyLabel="Unassigned"
/>
```

Pass styling and density choices through the component instead of bypassing the shared badge primitive.

```tsx
<DepartmentBadge
  department={department}
  className="department-cell-badge"
  variant="compact"
/>
```

The exact set of accepted `variant` values is inherited from `StatusBadgeProps['variant']` through `PaletteBadgeProps`; callers should use the variant values exposed by the installed frontend-core artifact.

## Null, Empty, And Invalid Values

### Missing Department

For `null` or `undefined`, the badge remains renderable and displays `No department` by default. It is visually uncoloured because the component passes `null` to `PaletteBadge`.

### Empty Department Name

The implementation uses a truthiness check rather than checking only for object presence. A department object with an empty `name` therefore behaves like a missing department and uses `emptyLabel`.

### Missing Department Colour

A named department may have no colour. In that case, `PaletteBadge` receives an undefined colour and renders the default unfilled badge scheme.

### Unknown Colour

If data contains a colour string outside the known palette, `PaletteBadge` treats it as invalid for presentation and uses the default scheme. This prevents arbitrary values from bypassing the design-system palette.

## Integration And Dependencies

The module has no network, storage, event, or state-management responsibilities. Its runtime dependencies are local library components and types:

- `DepartmentRef` from the shared department type definitions.
- `PaletteBadge` and `PaletteBadgeProps` from the shared UI layer.
- `BADGE_PALETTE` validation indirectly through `PaletteBadge`.
- `StatusBadge` and ODS colour tokens indirectly through `PaletteBadge`.

```mermaid
flowchart TD
    App["Web Application"] --> FrontendCore["openframe-frontend-core"]
    FrontendCore --> DepartmentBadgeModule["Ui Department Badge"]
    DepartmentBadgeModule --> DepartmentTypes["Department Types"]
    DepartmentBadgeModule --> PaletteModule["Palette Badge"]
    PaletteModule --> StatusModule["Status Badge"]
    StatusModule --> DesignTokens["ODS Design Tokens"]
```

Because the module is part of the shared library, application-level changes should remain compatible with the published `DepartmentBadgeProps` contract. Changes to the department colour representation should be coordinated with the department type definitions, palette validation, and the code that assigns colours when departments are created.

## Behavioural Invariants

Maintainers should preserve these invariants when modifying the module:

- A named department's visible text is its `name`.
- A missing or unnamed department uses the configured empty label.
- A department colour is treated as a palette key, never as arbitrary CSS.
- Missing or invalid colours fall back safely through `PaletteBadge`.
- Rendering is deterministic for the same props.
- The component does not assign or persist department colours.
- `className` and `variant` remain pass-through presentation options.

## Testing Considerations

Tests for this module should focus on the adapter contract and boundary behaviour:

1. A named department renders its name.
2. `null` and `undefined` departments render the default empty label.
3. A custom `emptyLabel` replaces the default text.
4. An empty department name uses the empty label.
5. A valid palette key reaches the palette-aware badge path.
6. A missing or invalid colour uses the default badge scheme through `PaletteBadge`.
7. `className` and `variant` are forwarded without modification.
8. Rendering does not call colour selection or perform side effects.

The colour-selection utility belongs to department creation and should be tested separately for palette coverage, avoidance of already-used colours, and fallback behaviour when every palette key is already used.

## Operational Notes

This module has no configuration, environment variables, API endpoints, or asynchronous lifecycle. Runtime failures are therefore most likely to come from incompatible library versions, invalid prop shapes, or styling changes in the shared badge primitives rather than from network or persistence issues.

When diagnosing a visual issue, inspect the flow in this order:

1. Confirm that the caller supplied a department name.
2. Confirm that the stored colour is one of the supported palette keys.
3. Confirm that the selected `variant` is supported by the installed `StatusBadge` implementation.
4. Inspect `PaletteBadge` and `StatusBadge` styling before adding module-specific CSS.

## Summary

Ui Department Badge is a focused presentation adapter for department references. It converts department data into a consistent shared badge, provides a safe empty state, and relies on palette validation and ODS tokens for colour safety and visual consistency. Its small surface area makes it suitable for reuse across tables, detail views, filters, and other department-aware interfaces without duplicating badge logic.

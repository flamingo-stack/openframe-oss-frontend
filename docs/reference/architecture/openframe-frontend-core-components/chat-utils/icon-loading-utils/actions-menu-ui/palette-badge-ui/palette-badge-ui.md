# Palette Badge Ui

The Palette Badge Ui module provides a small, data-driven badge wrapper for values that carry a palette color, such as a department label. It validates the supplied color against the shared ODS badge palette and delegates rendering to the standard `StatusBadge` component.

The module is implemented in the OpenFrame OSS Library and consumed through the `@flamingo-stack/openframe-frontend-core` package. The published component source is available in [`palette-badge.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/palette-badge.tsx).

## Purpose and Scope

Palette Badge Ui standardizes inline badges whose color originates in application data. It provides three guarantees:

- Only recognized `BADGE_PALETTE` keys select a colored badge scheme.
- Unknown values, missing values, `null`, and hexadecimal colors fall back to the unfilled `default` scheme.
- The badge uses the same sizing, casing, weight, height, and ODS token-based styling as other `StatusBadge` instances.

The module does not define a new visual system, persist color choices, or perform network requests. Its responsibility is validation and delegation at the component boundary.

## Architecture Overview

Palette Badge Ui has one public component and one public props interface. The component sits between data containing an optional color and the shared status-badge implementation.

```mermaid
flowchart LR
    Consumer["Feature Component"] --> PaletteBadge["PaletteBadge"]
    PaletteBadge --> PaletteCheck["isBadgePaletteKey"]
    PaletteCheck --> Palette["BADGE_PALETTE"]
    PaletteBadge --> StatusBadge["StatusBadge"]
    StatusBadge --> OdsStyles["ODS Palette Tokens"]
```

The module is part of the `openframe-frontend-core` component library. In this repository, it is available as an upstream npm dependency rather than as application-local rendering code.

## Public API

### PaletteBadge

`PaletteBadge` renders the supplied text with a validated palette color.

```tsx
<PaletteBadge text="Operations" color="blue" />
```

The component accepts the following props through `PaletteBadgeProps`:

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `text` | `string` | Required | Text displayed in the badge. |
| `color` | `string \| null` | `undefined` | Candidate `BADGE_PALETTE` key. Invalid, absent, `null`, and hexadecimal values use `default`. |
| `className` | `string` | `undefined` | Additional class name passed to `StatusBadge`. |
| `variant` | `StatusBadgeProps['variant']` | `button` | Status-badge size or presentation variant. The default is the dense inline `button` stamp. |

`PaletteBadge` returns a `StatusBadge` with three important mappings:

```tsx
<StatusBadge
  text={text}
  colorScheme={isBadgePaletteKey(color) ? color : 'default'}
  variant={variant}
  className={className}
/>
```

The `colorScheme` expression is the module's central behavior. It prevents arbitrary strings from becoming styling inputs and ensures that the rendered badge remains within the ODS palette.

## Component Relationships

The component relationships are intentionally shallow. `PaletteBadge` owns the input normalization, while `StatusBadge` owns the rendered badge structure and presentation variants.

```mermaid
flowchart TD
    Input["PaletteBadgeProps"] --> Text["text"]
    Input --> Color["color"]
    Input --> Variant["variant"]
    Input --> ClassName["className"]
    Color --> Validator["isBadgePaletteKey"]
    Validator -->|"recognized key"| Scheme["Original palette key"]
    Validator -->|"unknown or missing value"| DefaultScheme["default scheme"]
    Text --> Render["StatusBadge"]
    Scheme --> Render
    DefaultScheme --> Render
    Variant --> Render
    ClassName --> Render
```

### Supporting Palette Validation

`isBadgePaletteKey` is a type guard from the shared badge-palette utility. At runtime, it checks that the value is a string and that the string occurs in the `BADGE_PALETTE` collection. When the check succeeds, TypeScript can treat the value as a valid `BadgePaletteKey` for the `colorScheme` property.

This validation is deliberately strict:

- A valid palette key is accepted.
- An arbitrary color name is rejected.
- A hexadecimal value is rejected.
- `undefined` and `null` are rejected.

The resulting fallback is not an error state. It is the normal compatibility behavior for data that does not contain a recognized palette key.

## Rendering and Data Flow

The runtime path is synchronous and has no external side effects.

```mermaid
sequenceDiagram
    participant Consumer as Consumer
    participant PaletteBadge as PaletteBadge
    participant Validator as isBadgePaletteKey
    participant StatusBadge as StatusBadge
    Consumer->>PaletteBadge: Provide text, color, variant, className
    PaletteBadge->>Validator: Validate color
    Validator-->>PaletteBadge: Valid key or false
    PaletteBadge->>StatusBadge: Pass text, scheme, variant, className
    StatusBadge-->>Consumer: Render standardized badge
```

## Color Resolution Process

The color resolution process can be described as a two-branch decision:

```mermaid
flowchart TD
    Start["Receive color"] --> IsKey{{"Recognized palette key?"}}
    IsKey -->|"Yes"| UseKey["Use supplied palette key"]
    IsKey -->|"No"| UseDefault["Use default scheme"]
    UseKey --> Render["Render StatusBadge"]
    UseDefault --> Render
```

Because the validator checks membership in the shared palette, the component does not need to understand individual colors or duplicate palette definitions. Palette changes remain centralized in the badge-palette utility and the ODS styling layer.

## Usage Guidance

### Use Recognized Palette Keys

Pass a value produced by the shared badge-palette contract when a badge should communicate a data-owned color.

```tsx
<PaletteBadge text="Support" color="green" variant="button" />
```

The exact accepted key set belongs to `BADGE_PALETTE`; callers should not assume that every CSS color name or hex value is valid.

### Allow the Safe Default

If the source data may be incomplete or may come from an older producer, pass it directly. The component safely renders the default badge when the value is not recognized.

```tsx
<PaletteBadge text={department.name} color={department.color} />
```

This is preferable to converting arbitrary values into inline styles or manually selecting classes in each consumer.

### Preserve the Standard Variant

The default `button` variant is intended for dense inline badges. Supply another `StatusBadge` variant only when the surrounding layout requires it, while retaining `PaletteBadge` for palette validation.

## Error Handling and Fallbacks

Palette Badge Ui does not throw for invalid color data. The fallback matrix is:

| Input | Resulting `colorScheme` | Behavior |
| --- | --- | --- |
| Recognized `BADGE_PALETTE` key | Supplied key | Render the corresponding ODS palette scheme. |
| Unknown string | `default` | Render the standard unfilled badge. |
| Hexadecimal string | `default` | Do not apply arbitrary color styling. |
| `null` | `default` | Render the standard unfilled badge. |
| `undefined` | `default` | Render the standard unfilled badge. |

This makes the component suitable for partially populated or externally sourced records without requiring every caller to implement defensive color handling.

## Styling and Accessibility Considerations

Palette Badge Ui inherits its visual and semantic behavior from `StatusBadge`. It does not add interactive behavior, keyboard handling, or a separate accessibility contract. Consumers should therefore:

- Use concise `text` values that remain legible at the selected variant.
- Avoid relying on color alone to convey meaning; the text should remain informative.
- Pass `className` only for layout or approved presentation adjustments.
- Keep palette values within the shared ODS contract rather than introducing ad hoc colors.

## Testing Implications

Tests for this module should focus on the boundary between arbitrary input and the shared badge renderer:

1. A recognized palette key is forwarded as `colorScheme`.
2. Unknown strings use `default`.
3. Hexadecimal values use `default`.
4. `null` and omitted colors use `default`.
5. `text`, `variant`, and `className` are forwarded unchanged.
6. The default variant is `button` when no variant is supplied.

The library's related badge tests include coverage for the shared palette behavior and status-badge rendering. Palette Badge Ui itself remains intentionally small, so behavior-focused tests provide more value than tests of implementation details.

## Dependency Summary

```mermaid
flowchart TD
    App["OpenFrame Application"] --> Package["openframe-frontend-core package"]
    Package --> PaletteBadge["PaletteBadge"]
    PaletteBadge --> BadgePalette["badge-palette utility"]
    PaletteBadge --> StatusBadge["StatusBadge"]
    StatusBadge --> Ods["ODS styling tokens"]
```

The module has no direct data-service, state-store, or transport dependency. Its only functional dependencies are the shared palette validator and the shared status-badge component supplied by `@flamingo-stack/openframe-frontend-core`.

## Maintenance Notes

When changing Palette Badge Ui, preserve the following invariants:

- Do not bypass `isBadgePaletteKey` with arbitrary style values.
- Keep the fallback as `default` unless the shared badge contract changes deliberately.
- Continue delegating visual consistency to `StatusBadge`.
- Keep the default variant aligned with dense inline badge usage.
- Update the shared palette utility rather than duplicating accepted color keys in this component.

These constraints keep data-owned badges visually consistent with the rest of the OpenFrame interface while allowing palette definitions to evolve in one place.

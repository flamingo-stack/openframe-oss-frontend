# Ui Palette Badge

The Ui Palette Badge module provides a small, consistent presentation component for labels whose color is supplied as data. It validates the supplied color against the shared OpenFrame badge palette and delegates rendering to `StatusBadge`. Invalid, missing, or arbitrary color values safely fall back to the standard unfilled `default` badge.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend. The documented implementation is maintained in the [palette badge source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/palette-badge.tsx).

## Purpose And Scope

Ui Palette Badge standardizes inline badges for values that carry a palette key, such as a department or another categorized record. It is intentionally a thin adapter rather than an independent visual system:

- It accepts display text and an optional data-driven color.
- It recognizes only keys from the shared `BADGE_PALETTE`.
- It maps unknown, missing, null, and hex-like values to `default`.
- It uses `StatusBadge` for badge sizing, casing, typography, height, and ODS token-based color styles.
- It defaults to the dense `button` variant used by inline badges.

It does not fetch data, generate colors, interpret arbitrary CSS colors, or maintain local state.

## Module Architecture

Ui Palette Badge sits between callers that own colored data and the shared status badge renderer. Palette validation remains in the shared badge-palette utility, while visual rendering remains in `StatusBadge`.

```mermaid
flowchart LR
    Caller["Feature Or Data Record"] --> PaletteBadge["PaletteBadge"]
    PaletteBadge --> Validator["isBadgePaletteKey"]
    Validator --> Palette["BADGE_PALETTE"]
    PaletteBadge --> StatusBadge["StatusBadge"]
    StatusBadge --> ODS["ODS Palette Tokens"]
```

### Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `PaletteBadge` | Public adapter that normalizes the color input and forwards rendering options. |
| `PaletteBadgeProps` | TypeScript contract for badge text, optional palette color, class name, and variant. |
| `isBadgePaletteKey` | Runtime type guard that accepts only recognized shared palette keys. |
| `BADGE_PALETTE` | Allowlist of supported palette schemes. |
| `StatusBadge` | Shared badge renderer responsible for the final markup and visual treatment. |

## Public API

### `PaletteBadge`

`PaletteBadge` is a client component that renders one `StatusBadge`.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `text` | `string` | Required | Text displayed inside the badge. |
| `color` | `string \| null` | `undefined` | Candidate `BADGE_PALETTE` key. Invalid values use `default`. |
| `className` | `string` | `undefined` | Additional class name forwarded to `StatusBadge`. |
| `variant` | `StatusBadgeProps['variant']` | `'button'` | Badge density and presentation variant forwarded to `StatusBadge`. |

`PaletteBadgeProps` does not extend the full HTML attribute surface. Consumers should use the props exposed by this module and use `className` for additional styling hooks.

### Supported Palette Keys

The shared allowlist contains the following values:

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

These values are scheme identifiers, not CSS color strings. A value such as `#22c55e`, `rgb(34, 197, 94)`, or an unknown string is not accepted as a palette key.

## Rendering And Data Flow

The component performs one normalization step before rendering. A valid palette key is preserved; every other value becomes `default`.

```mermaid
flowchart TD
    Input["Caller Supplies Text And Color"] --> Check["Check Candidate With isBadgePaletteKey"]
    Check -->|"Valid Palette Key"| Preserve["Use Supplied Color Scheme"]
    Check -->|"Missing, Null, Or Unknown"| Fallback["Use default Color Scheme"]
    Preserve --> Render["Render StatusBadge"]
    Fallback --> Render
    Render --> Output["Consistent Inline Badge"]
```

The effective rendering contract is equivalent to:

```typescript
<StatusBadge
  text={text}
  colorScheme={isBadgePaletteKey(color) ? color : 'default'}
  variant={variant}
  className={className}
/>
```

The expression above describes the delegation behavior; it is not a separate component or an alternate implementation.

## Processing Flow

```mermaid
sequenceDiagram
    participant Consumer as Consumer
    participant Badge as PaletteBadge
    participant Guard as isBadgePaletteKey
    participant Renderer as StatusBadge
    Consumer->>Badge: Provide text, color, variant, and className
    Badge->>Guard: Validate color candidate
    Guard-->>Badge: Return valid key or false
    Badge->>Renderer: Forward text, normalized colorScheme, variant, and className
    Renderer-->>Consumer: Render the standardized badge
```

## Color Validation Rules

Validation is deliberately restrictive. `isBadgePaletteKey` first requires a string and then checks membership in `BADGE_PALETTE`. This prevents arbitrary values from becoming styling inputs.

| Input | Effective scheme |
| --- | --- |
| `"green"` | `green` |
| `"success"` | `success` |
| `undefined` | `default` |
| `null` | `default` |
| `"unknown"` | `default` |
| `"#22c55e"` | `default` |
| `"Green"` | `default` |

This behavior gives callers a safe boundary when color values originate from APIs, persisted records, or user-configurable metadata.

## Relationship To Status Badge

`PaletteBadge` is a specialized entry point for data-owned colors; `StatusBadge` remains the single rendering primitive. This keeps palette badges aligned with other status-oriented badges in the product.

The inherited status badge contract includes support for a text label and a presentation variant. The shared renderer also defines behaviors for generation badges, loading states, and static text. Ui Palette Badge does not expose those additional controls directly; it only forwards the variant and class name while supplying the normalized color scheme.

The default `button` variant is intentional. It gives department-style and other inline data badges the dense size used beside neighboring inline content. Callers may select another supported `StatusBadge` variant when the surrounding layout requires it.

## Usage Pattern

A caller should pass a palette key when the source record contains one and allow the module to handle fallback behavior.

```tsx
<PaletteBadge
  text={department.name}
  color={department.color}
/>
```

A caller can override the density when the badge is used outside the usual inline context.

```tsx
<PaletteBadge
  text="Operations"
  color="cyanSoft"
  variant="default"
  className="custom-badge-hook"
/>
```

Do not pass arbitrary CSS colors expecting them to render. If a record contains a hex value or another color format, convert it to an approved palette key before calling `PaletteBadge`, or accept the intentional `default` fallback.

## Design And Accessibility Considerations

- Keep `text` concise enough for the surrounding row, table, or inline layout.
- Treat the color as a visual supplement; the text must remain meaningful without color perception.
- Prefer the shared variants rather than adding one-off size or typography rules.
- Avoid using `className` to replace the ODS palette contract with arbitrary color values.
- When the underlying value is still loading, coordinate loading behavior at the parent or use the shared `StatusBadge` API if loading-specific rendering is required.

## Failure And Fallback Behavior

Ui Palette Badge has no network or asynchronous failure path. Its main defensive behavior is normalization:

1. The caller supplies a value.
2. The shared type guard checks whether the value is an approved palette key.
3. Invalid values are mapped to `default`.
4. `StatusBadge` renders the badge using its normal default scheme.

As a result, malformed color data should produce a visually valid neutral badge rather than an invalid CSS class or an exception.

## Dependency And Distribution Context

OpenFrame OSS Frontend consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library at the pinned package reference recorded for this application:

`https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`

The module's implementation and its immediate rendering dependency are therefore owned by the shared frontend-core library, while applications decide where to place the badge and which record fields supply `text` and `color`.

## Maintenance Guidance

When changing Ui Palette Badge:

1. Preserve the fallback to `default` for any value outside the shared palette.
2. Keep palette membership centralized in `BADGE_PALETTE` and `isBadgePaletteKey`.
3. Continue delegating visual output to `StatusBadge` rather than creating a parallel badge renderer.
4. Keep the default `button` variant unless the product-wide inline badge convention changes.
5. Update the shared palette utility when adding or removing supported keys so all palette-aware consumers use the same allowlist.

## Summary

Ui Palette Badge is a safe, reusable adapter for data-driven badge colors. Its small surface area hides the important policy: only approved ODS palette keys reach the shared `StatusBadge`; every other color input becomes a neutral `default` scheme. This provides consistent sizing and styling across OpenFrame while protecting the interface from arbitrary or malformed color data.

# Pricing Display

The Pricing Display module provides a shared React component for rendering vendor or product pricing consistently across OpenFrame surfaces. It accepts structured pricing records or legacy pricing strings, separates the primary price from its unit or billing-cycle information, and applies context-specific typography and color classes.

The implementation is supplied by the OpenFrame Frontend Core library and consumed by applications in the OpenFrame OSS Frontend repository. The source file is [`pricing-display.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/pricing-display.tsx).

## Module Scope

Pricing Display is a presentation-only module. It does not fetch pricing, calculate totals, choose a currency, or persist user state. Callers provide the pricing value and, optionally, a style configuration. The module then produces inline `span` elements with the selected CSS utility classes.

The module has three public exports:

- `PRICING_STYLES`, the built-in style presets.
- `PricingDisplay`, the React component.
- `formatPricingForDisplay`, a compatibility utility that currently returns its input unchanged.

The component relies on the shared `StructuredPricingSummary` type from the library's comparison utility module. The current source imports that type under the local alias `StructuredPricingItem`.

## Architecture Overview

Pricing Display sits between pricing data supplied by comparison or vendor-facing features and the rendered inline price text. Structured data takes the preferred path, while legacy strings are routed through a compatibility renderer.

```mermaid
flowchart LR
    Source["Pricing Source"] --> Input["PricingDisplay Input"]
    Input --> Decision{"Input Is A String?"}
    Decision -->|"Yes"| Legacy["Legacy Pricing Renderer"]
    Decision -->|"No"| Structured["Structured Pricing Renderer"]
    Structured --> Formatter["Price Value Formatter"]
    Legacy --> Parser["Legacy Pricing Parser"]
    Formatter --> Output["Inline Price Markup"]
    Parser --> Output
    Styles["PRICING_STYLES Or Custom Style"] --> Structured
    Styles --> Legacy
```

### Library Ownership

The component is not implemented in the application repository itself. It is part of the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. This separation allows comparison tables, vendor selectors, and cards to share the same rendering behavior while choosing different visual presets.

## Public API

### `PRICING_STYLES`

`PRICING_STYLES` is a constant object containing three style configurations:

| Preset | Intended Context | Tilde Prefix | Primary Color | Secondary Color |
| --- | --- | --- | --- | --- |
| `comparison` | Comparison tables and the default rendering path | No | `text-ods-text-primary` | `text-ods-text-secondary` |
| `compact` | Compact vendor dropdown presentations | Yes | `text-ods-text-secondary` | `text-ods-text-secondary` |
| `card` | Vendor cards | Yes | `text-ods-text-primary` | `text-ods-text-secondary` |

All built-in presets use `text-h6` for both price and secondary text and `font-body` for the font family. A custom configuration can replace any of these values and can omit `fontFamily`.

Each style configuration contains the following fields:

| Field | Type | Purpose |
| --- | --- | --- |
| `priceTextSize` | `string` | CSS class for the primary price text. |
| `priceTextColor` | `string` | CSS class for the primary price color. |
| `secondaryTextSize` | `string` | CSS class for the unit or legacy suffix. |
| `secondaryTextColor` | `string` | CSS class for the unit or legacy suffix color. |
| `showTildePrefix` | `boolean` | Adds `~` before numeric prices when enabled. |
| `fontFamily` | `string` | Optional CSS class applied to the outer wrapper. |

### `PricingDisplay`

The component accepts these props:

| Prop | Accepted Value | Default | Description |
| --- | --- | --- | --- |
| `pricing` | `StructuredPricingSummary[]`, one `StructuredPricingSummary`, or `string` | Required | Structured pricing data or a legacy display string. |
| `className` | `string` | `''` | Additional class names applied to the rendered wrapper. |
| `styleConfig` | Pricing style configuration | `PRICING_STYLES.comparison` | Controls typography, colors, font family, and tilde behavior. |

A representative structured-data usage looks like this:

```tsx
<PricingDisplay
  pricing={{
    ranges: [{ min: 29, unit: 'device/month' }],
  }}
  styleConfig={PRICING_STYLES.card}
  className="pricing-value"
/>
```

The exact `StructuredPricingSummary` shape is owned by the comparison utility type imported by the library. Pricing Display reads the first range's `min` and `unit` fields; callers should therefore provide a compatible `ranges` collection when using structured input.

### `formatPricingForDisplay`

`formatPricingForDisplay(pricing: string): string` is a public compatibility utility. At present, it returns the supplied string without transformation. It exists as a stable pre-processing seam for callers that want to normalize pricing before passing it to `PricingDisplay`.

## Rendering Behavior

The component selects one of three paths based on the input value:

1. **Legacy string input** is rendered by the internal legacy renderer.
2. **A single structured item** is rendered from its first range.
3. **Multiple structured items** are rendered as a pipe-separated list, with one shared unit suffix when any item supplies a unit.

```mermaid
flowchart TD
    Start["Receive Pricing"] --> Kind{"Structured Or Legacy?"}
    Kind -->|"Legacy String"| StringCase["Parse Legacy String"]
    Kind -->|"Single Structured Item"| SingleCase["Read First Range"]
    Kind -->|"Structured Array"| ArrayCase["Read Each First Range"]
    StringCase --> StringParts["Primary Value And Secondary Suffix"]
    SingleCase --> Numeric["Format Price And Optional Unit"]
    ArrayCase --> Joined["Join Prices With Pipe"]
    Joined --> SharedUnit["Use First Available Unit"]
    Numeric --> Render["Render Inline Markup"]
    SharedUnit --> Render
    StringParts --> Render
```

### Structured Pricing Values

For each structured item, the renderer reads `ranges?.[0]?.min` and defaults a missing minimum to `0`. It reads the unit from `ranges?.[0]?.unit`.

The numeric formatter applies these rules:

| Input | Output With Tilde Disabled | Output With Tilde Enabled |
| --- | --- | --- |
| `'Free'` | `Free` | `Free` |
| `'Contact'` | `Contact` | `Contact` |
| `0` | `Free` | `Free` |
| Positive number such as `29` | `$29` | `~$29` |

For one structured item, the unit is appended as secondary text in the form `/unit`, for example `$29/device/month`. For multiple items, prices are joined with ` | `, and the first available unit is appended after the joined values.

If a structured array is empty, the component renders `No pricing data` using the configured primary text classes. In normal typed usage, an empty array is the relevant empty state; missing ranges within a non-empty item instead resolve to the `0` and therefore `Free` behavior described above.

### Legacy String Values

Legacy strings are parsed to preserve older pricing formats while improving visual separation between the main price and billing details. The parser recognizes the following forms:

- **Free state:** `Free` and `No pricing data` remain entirely primary text.
- **Comma-separated cycles:** a string such as `$10/device/month, $120/device/year` renders the price portions as primary text and uses the first suffix as secondary text.
- **Pipe-separated alternatives:** a string such as `$529/site/year | Free` keeps the alternatives together as primary text.
- **Multi-cycle values:** a string containing `/$`, such as `$10/$120/device/month/year`, uses the end of the last detected price as the boundary between primary and secondary text.
- **Single-price values:** a string such as `$529/site/year` or `$0-$529/site/year` separates the recognized price prefix from its suffix.
- **Fallback values:** unrecognized strings are rendered entirely as primary text.

The legacy parser recognizes dollar-prefixed or unprefixed integer ranges, plus the literal `Free`. It does not perform currency conversion or general-purpose numeric localization.

## Component Interaction

The following diagram shows the internal interaction between the exported component, the two rendering paths, and the formatting helpers.

```mermaid
sequenceDiagram
    participant Caller
    participant Display as PricingDisplay
    participant Legacy as LegacyRenderer
    participant Structured as StructuredRenderer
    participant Format as PriceFormatter
    Caller->>Display: Provide pricing and styleConfig
    alt pricing is a string
        Display->>Legacy: Forward legacy value
        Legacy->>Legacy: Parse price and suffix
        Legacy-->>Display: Return styled inline markup
    else pricing is structured
        Display->>Structured: Normalize item to array
        Structured->>Format: Format each minimum price
        Format-->>Structured: Return display value
        Structured-->>Display: Add unit when available
    end
    Display-->>Caller: Render inline price markup
```

## Data Flow and State Handling

Pricing Display has no internal state, effects, event handlers, network requests, or asynchronous operations. Every render is derived from its props and the selected style configuration.

```mermaid
flowchart LR
    Data["Caller Pricing Data"] --> Normalize["Input Normalization"]
    Config["Style Configuration"] --> Normalize
    Normalize --> Extract["Extract Minimum And Unit"]
    Extract --> Format["Format Primary Value"]
    Format --> Compose["Compose Primary And Secondary Text"]
    Compose --> Classes["Apply CSS Utility Classes"]
    Classes --> Markup["Rendered Inline Markup"]
```

Because the module is stateless, a change to pricing or `styleConfig` produces a new presentation directly during React rendering. There is no cache, subscription, loading state, or error state managed by this component.

## Styling Model

The component emits class names rather than defining CSS rules. The outer wrapper receives the optional `fontFamily` class and caller-provided `className`. The primary value receives the configured price color and size. Units and legacy suffixes receive the configured secondary color and size.

This produces a consistent visual hierarchy:

- Primary values communicate the amount or alternatives.
- Secondary values communicate units, cycles, or other suffix information.
- Context-specific presets control whether approximate numeric values use a tilde.

A custom style configuration should provide valid classes for all required string fields. Since the component concatenates values directly into `className`, callers should avoid untrusted or unsanitized class-name input.

## Integration Guidance

### Prefer Structured Pricing

New integrations should pass structured pricing data. This keeps extraction of the minimum value and unit in one place and avoids depending on string parsing conventions.

### Use A Preset For Common Contexts

Use `PRICING_STYLES.comparison` for default or comparison-table presentation, `PRICING_STYLES.compact` for dense selector layouts, and `PRICING_STYLES.card` for vendor-card layouts. Choose a custom configuration only when the surrounding design system requires different classes or tilde behavior.

### Preserve Legacy Compatibility

Existing callers can continue to pass strings. When migrating a caller, validate the resulting output for comma-separated, pipe-separated, and multi-cycle formats because each format has distinct parsing behavior.

### Keep Business Logic Upstream

Currency selection, range calculation, localization, tax treatment, and billing-period normalization belong upstream. Pricing Display only formats the values it receives and should not become the source of pricing truth.

## Edge Cases and Limitations

- A missing first range or missing minimum is treated as `0`, which displays as `Free`.
- A structured item with no unit displays only the primary value.
- Multiple structured items use the first available unit rather than displaying a unit for every item.
- Empty structured arrays display `No pricing data`.
- The literal strings `Free` and `Contact` are preserved by the structured formatter.
- The legacy parser supports integer-style dollar values and ranges, not decimal amounts or arbitrary currencies.
- `formatPricingForDisplay` currently performs no transformation despite its name.
- The component renders inline `span` elements, so layout and wrapping behavior are controlled by the surrounding page.

## Testing Considerations

Tests for consumers or the shared library should cover the observable rendering contract rather than implementation details:

1. The default comparison style is applied when no `styleConfig` is supplied.
2. Each built-in preset applies its expected color, size, font, and tilde settings.
3. Numeric structured values render as `$value` or `~$value` according to configuration.
4. Zero and explicit `Free` values render as `Free`.
5. Explicit `Contact` values remain `Contact`.
6. Single-item units render with a slash separator.
7. Multiple structured values join with ` | ` and use the first available unit.
8. Empty arrays render `No pricing data`.
9. Legacy comma-, pipe-, multi-cycle, single-price, and fallback formats retain their intended primary and secondary text boundaries.
10. `className` is included without replacing the configured classes.

## Dependency and Delivery Context

Pricing Display is one component in the `openframe-frontend-core` portion of the OpenFrame OSS Frontend module tree. The application consumes the published frontend-core artifact at the pinned package URL recorded for this repository: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

The source implementation itself is maintained in the separate OpenFrame OSS Library repository. Changes to the component therefore require coordination between the library version and the consuming application dependency. The component has no direct dependency on network services or the repository's Rust and NATS runtime layers.

## Maintenance Notes

When changing this module:

- Preserve the string-input branch unless all legacy consumers have been migrated.
- Keep the structured path's zero-to-`Free` behavior explicit and tested.
- Treat `PRICING_STYLES` as a shared visual contract; update all affected contexts when changing a preset.
- Keep source links pointed to the library repository because that is where the implementation lives.
- Update the public API and edge-case documentation when adding supported pricing shapes or parsing rules.

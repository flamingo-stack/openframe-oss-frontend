# Status Badge Ui

The Status Badge Ui module provides a compact, accessible status label for OpenFrame interfaces. It renders a single-line badge with controlled density, semantic color schemes, optional icons, loading-state skeletons, and a specialized generation mode for ClickUp Target Version labels.

The implementation is supplied by the OpenFrame OSS Library and consumed at runtime by applications such as `apps/web` in this repository. The source analyzed for this documentation is [`status-badge.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/status-badge.tsx).

## Purpose And Scope

Status Badge Ui standardizes how short state, category, urgency, and generation labels appear throughout OpenFrame. Its responsibilities are presentation-focused:

- Constrain badges to the width of their content while allowing truncation in narrow containers.
- Apply the OpenFrame Design System density and color tokens.
- Render a layout-compatible skeleton when badge text is loading.
- Keep static copy visible while a loading scope is active.
- Provide a unified generation badge rather than allowing separate generation-specific implementations.
- Preserve the complete label as a native tooltip through the `title` attribute.
- Support an optional glyph so meaning does not depend on color alone.

The module does not fetch status data, interpret domain status values, or manage asynchronous state. Callers provide the final display text and presentation options.

## Architecture Overview

Status Badge Ui is a leaf-level UI component in the OpenFrame frontend component library. It combines a local variant definition with shared loading and class-name utilities.

```mermaid
flowchart LR
    App["OpenFrame Application"] --> Package["OpenFrame Frontend Core Package"]
    Package --> Badge["StatusBadge"]
    Badge --> Variants["statusBadgeVariants"]
    Badge --> Loading["useLoadingScope"]
    Badge --> Skeleton["UnifiedSkeleton"]
    Badge --> Classes["cn Utility"]
    Badge --> Tokens["ODS Color And Typography Tokens"]
```

The component is deliberately self-contained at runtime. Its only external inputs are React properties, the ambient loading scope, and the design-system CSS variables and utility classes used by the source package.

## Component Inventory

| Component or Symbol | Kind | Responsibility |
| --- | --- | --- |
| `StatusBadge` | React component | Renders the final badge, generation badge, or loading skeleton. |
| `StatusBadgeProps` | TypeScript interface | Defines badge content, variants, loading behavior, generation mode, icon, and HTML span attributes. |
| `statusBadgeVariants` | Class variant configuration | Produces the shared structural, density, and color classes. |
| `StatusBadgeSkeleton` | Internal React component | Preserves badge density while showing a loading placeholder. |
| `genBadgeBgOpacity` | Function | Maps a generation number to an accent-background opacity. |
| `generationTierFromLabel` | Function | Extracts a positive whole-number generation tier from a label. |

The source exports `StatusBadge`, `statusBadgeVariants`, `genBadgeBgOpacity`, and `generationTierFromLabel`. The three core symbols identified for this module are the props interface and the two generation helpers.

## Rendering Structure

A loaded badge is an outer `span` containing an optional decorative icon and a truncating text span. A loading badge is a `UnifiedSkeleton` rendered as a `span` with the same density classes.

```mermaid
flowchart TD
    Input["StatusBadge Props"] --> Scope["Read Loading Scope"]
    Scope --> Decision{{"Badge Is Loading?"}}
    Decision -->|"Yes"| LoadingBadge["StatusBadgeSkeleton"]
    Decision -->|"No"| Mode["Check Generation Mode"]
    Mode -->|"gen Provided"| Generation["Accent Text And Progressive Background"]
    Mode -->|"gen Absent"| Standard["Variant And Color Scheme Classes"]
    Generation --> Outer["Outer Span"]
    Standard --> Outer
    Outer --> Icon["Optional Decorative Icon"]
    Outer --> Text["Truncating Text Span"]
```

## Public API

### `StatusBadgeProps`

`StatusBadgeProps` extends the standard React attributes for an `HTMLSpanElement` and the variant properties generated from the component's class-variance configuration.

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `text` | `string` | Required | Label rendered inside the badge and exposed through the `title` attribute. |
| `variant` | `"card" \| "button"` | `"card"` | Selects the badge density and typography scale. |
| `colorScheme` | Supported color scheme name | `"default"` | Selects the ODS background, border, and text treatment. Ignored when `gen` is provided. |
| `gen` | `number` | Not set | Enables generation mode and controls the accent-background opacity. |
| `loading` | `boolean` | `false` | Forces the loading skeleton regardless of the loading scope. |
| `staticText` | `boolean` | `false` | Keeps the badge rendered while a loading scope is active. Explicit `loading` still takes precedence. |
| `icon` | `React.ReactNode` | Not set | Decorative glyph placed before the text. The wrapper is marked `aria-hidden`. |
| `className` | `string` | Not set | Additional classes merged with the generated classes. |
| `style` | `React.CSSProperties` | Not set | Inline styles applied to the final badge. In generation mode, caller styles are merged after generated styles. |
| Other span attributes | React span attributes | Not set | Forwarded to the outer badge `span` when the badge is loaded. |

### Density Variants

The `card` and `button` variants are intentionally different density treatments rather than the same badge with different padding.

| Variant | Intended use | Main treatment |
| --- | --- | --- |
| `card` | Standalone or card-level badge | `px-3 py-1.5 text-h5` with the ODS caption treatment. |
| `button` | Dense inline stamp | `px-2 py-0.5`, h5 family and weight, uppercase tracking, and the smaller `text-badge` scale. |

Both variants share the structural behavior of an inline-flex, content-width, rounded, non-wrapping element. The `min-w-0` and `max-w-full` classes allow the text child to shrink and truncate instead of widening its parent.

### Color Schemes

The color schemes use ODS utility tokens rather than hard-coded hexadecimal values.

| Scheme | Visual treatment | Typical meaning |
| --- | --- | --- |
| `cyan` | Solid Flamingo cyan with accent text contrast | Informational or branded state. |
| `pink` | Solid Flamingo pink with accent text contrast | Branded or highlighted state. |
| `yellow` | Accent border and solid accent fill | Attention or action-oriented state. |
| `green` | Solid success fill | Positive or healthy state. |
| `purple` | Flamingo pink token treatment | Legacy or product-specific purple name mapped to the current palette. |
| `cyanSoft` | Secondary cyan fill with cyan text | Low-emphasis informational state. |
| `pinkSoft` | Secondary pink fill with pink text | Low-emphasis branded state. |
| `openYellow` | Open yellow fill | Yellow status distinct from the accent action treatment. |
| `red` | Error fill | Strong error or critical state. |
| `success` | Secondary success fill with success text | Low-emphasis positive state. |
| `error` | Secondary error fill with error text | Low-emphasis error state. |
| `warning` | Secondary warning fill with warning text | Low-emphasis warning state. |
| `orangeSoft` | Secondary orange fill with orange text | Attention without visually reading as an action yellow. |
| `default` | Surface background with primary text | Neutral state. |
| `accentBorder` | Accent border with transparent background | Border-only task-type or classification badge. |
| `errorBorder` | Error border with transparent background | Border-only error classification. |
| `whiteBorder` | Primary-text border with transparent background | Border-only badge on a dark or colored surface. |

## Loading Behavior

The component combines two loading sources:

```mermaid
flowchart TD
    ScopeState["Loading Scope Active"] --> StaticCheck{{"staticText Is True?"}}
    StaticCheck -->|"Yes"| ScopeIgnored["Render Real Badge"]
    StaticCheck -->|"No"| ScopeLoading["Loading"]
    Explicit["loading Prop"] --> ExplicitCheck{{"Explicit Loading Is True?"}}
    ExplicitCheck -->|"Yes"| Forced["Loading"]
    ExplicitCheck -->|"No"| ScopeState
    ScopeLoading --> Skeleton["Render UnifiedSkeleton"]
    Forced --> Skeleton
```

The effective loading condition is equivalent to:

```typescript
const loading = (inScope && !staticText) || !!loadingProp;
```

When loading, `StatusBadge` returns early and does not render the supplied text, icon, title, or forwarded span attributes. The internal skeleton uses the selected density variant, `box-content`, a one-line height, a fixed placeholder width, transparent borders, and `align-top`. These choices keep the placeholder aligned with the eventual badge and prevent an empty inline box from adding line-descent height.

`staticText` is intended for copy that is not data-backed, such as a content-type label or `Beta`. It does not disable an explicit `loading={true}` prop.

## Generation Mode

Generation mode is a specialized rendering path for labels such as `Gen1`, `Gen1.5`, and `Gen2`. It is enabled by passing `gen`, while `text` remains the source-of-truth casing displayed to the user.

When enabled, the component:

1. Uses the full ODS accent color for text.
2. Uses a transparent accent mix for the background.
3. Sets `textTransform` to `none`, preventing the button variant's uppercase rule from changing ClickUp casing.
4. Ignores `colorScheme` classes.
5. Allows the caller's `style` properties to override generated inline styles because caller styles are merged last.

### `genBadgeBgOpacity`

`genBadgeBgOpacity` produces the percentage of accent color mixed into a transparent background.

| Input generation | Resulting opacity |
| --- | ---: |
| `gen <= 1` | `10%` |
| `gen === 2` | `7%` |
| `gen === 3` | `4%` |
| `gen === 4` | `3%` |
| `gen >= 5` | `2%` |

The text color remains constant while later generations become visually fainter through the background only. This provides a single generation treatment and keeps the text legible across the ramp.

### `generationTierFromLabel`

`generationTierFromLabel` extracts the first run of digits from a nullable label:

| Label | Result |
| --- | ---: |
| `Gen1` | `1` |
| `Gen1.5` | `1` |
| `Gen2` | `2` |
| `null`, `undefined`, or text without digits | `1` |
| A non-positive or non-finite parsed value | `1` |

Fractional generations therefore share the tint of their whole-number tier. The helper uses the first digit sequence, not a decimal parser, so `Gen1.5` intentionally resolves to tier `1`.

## Data And Interaction Flow

Status Badge Ui has no network or state-management edge. A parent resolves domain data and passes presentation values into the component.

```mermaid
sequenceDiagram
    participant Parent as "Parent UI"
    participant Badge as "StatusBadge"
    participant Scope as "Loading Scope"
    participant CSS as "ODS CSS Tokens"
    Parent->>Badge: "Pass text and presentation props"
    Badge->>Scope: "Read current loading state"
    Scope-->>Badge: "Loading or ready"
    alt "Loading and not static text"
        Badge-->>Parent: "Render UnifiedSkeleton span"
    else "Ready"
        Badge->>CSS: "Resolve utility classes and variables"
        Badge-->>Parent: "Render status span with text and title"
    end
```

The component is synchronous from the caller's perspective. Loading scope changes cause the component to render the skeleton or the real badge on the next React render; there is no internal request, timer, subscription, or mutation.

## Layout And Accessibility Characteristics

- The outer element is a `span`, making the badge valid in inline contexts such as links and paragraph content.
- `whitespace-nowrap` keeps words on one line.
- `w-fit` prevents a stretching grid cell or flex parent from widening the badge unnecessarily.
- `min-w-0 max-w-full` lets the badge fit narrow containers.
- The inner text span uses `truncate`, producing an ellipsis when constrained.
- The complete text is assigned to `title`, so truncated labels remain discoverable through the browser tooltip.
- Icons are wrapped in an `aria-hidden` span because the badge's text is the accessible meaning and the glyph is decorative.
- The component does not add a semantic role or interactive behavior. Callers should provide an appropriate surrounding control when a badge participates in an action.
- The icon is not the sole semantic channel; the component's intended usage supports text labels alongside any color treatment.

## Styling And Override Rules

The class composition order is important:

1. `statusBadgeVariants` establishes structural, density, and color classes.
2. `className` is merged with those classes through `cn`.
3. In standard mode, the supplied `style` is forwarded unchanged.
4. In generation mode, generated styles are created first and then merged with the supplied `style`.

Consequently, generation mode controls its required default appearance without preventing an intentional caller override. In contrast, `colorScheme` is not applied in generation mode, so callers should customize generation appearance through `style` or `className` only when that is deliberate.

The module relies on CSS variables such as `--ods-accent`, `--font-h5-family`, and `--font-h5-weight`. The source uses ODS utility tokens for colors and does not embed palette hex values.

## Dependency Relationships

```mermaid
flowchart TD
    Props["StatusBadgeProps"] --> Component["StatusBadge"]
    VariantConfig["class-variance-authority"] --> VariantClasses["statusBadgeVariants"]
    VariantClasses --> Component
    ClassUtil["cn Utility"] --> Component
    LoadingHook["useLoadingScope"] --> Component
    SkeletonComponent["UnifiedSkeleton"] --> SkeletonPath["StatusBadgeSkeleton"]
    SkeletonPath --> Component
    ODS["OpenFrame Design System Tokens"] --> VariantClasses
    ODS --> GenerationStyle["Generation Inline Style"]
    GenerationHelpers["Generation Helpers"] --> GenerationStyle
    GenerationHelpers --> Component
```

The module is part of the `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository. The pinned dependency is the prerelease package reference recorded for OpenFrame OSS Library, at `@flamingo-stack/openframe-frontend-core@0.0.1124`. The upstream implementation source is maintained in the OpenFrame OSS Library rather than duplicated in this application repository.

## Usage Guidance

Use Status Badge Ui when the UI needs a compact, read-only label whose content may need loading treatment or a standard OpenFrame palette. Prefer the following practices:

- Pass the exact user-facing text through `text`; do not rely on CSS text transformation for domain labels.
- Use `staticText` for labels that remain valid while surrounding data loads.
- Use `icon` when a status meaning should be reinforced with a glyph, while retaining explanatory text.
- Use `gen` for generation labels instead of creating another generation badge implementation.
- Choose `button` only for genuinely dense inline contexts and `card` for standalone badges.
- Select soft schemes for secondary information and border-only schemes for classification where a filled badge would be too strong.
- Avoid using color as the only distinction between states; retain meaningful text and, where useful, an icon.

## Operational Limitations

- The component does not validate that `text` matches a particular status vocabulary.
- It does not localize labels; callers provide localized text.
- It does not calculate contrast dynamically. The ODS tokens and documented generation ramp are expected to provide the intended contrast.
- It does not expose a separate tooltip component. Truncation is supplemented by the native `title` tooltip.
- Loading behavior depends on the ambient loading scope supplied by the shared loading infrastructure.
- The generation parser intentionally treats fractional labels as their whole-number tier and defaults missing or invalid input to tier `1`.

## Source Reference

Implementation and comments for this module are maintained in the OpenFrame OSS Library:

- [`openframe-frontend-core/src/components/ui/status-badge.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/status-badge.tsx)

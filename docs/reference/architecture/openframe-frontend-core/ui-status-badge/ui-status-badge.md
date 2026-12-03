# Ui Status Badge

The Ui Status Badge module provides the shared status-chip primitive used by OpenFrame frontends. It renders compact, single-line labels with a controlled density, an ODS color scheme, optional loading behavior, and a specialized generation tint. The module is implemented in the upstream `@flamingo-stack/openframe-frontend-core` package and consumed by this repository through the pinned package preview dependency.

Source implementation: [status-badge.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/status-badge.tsx)

## Purpose And Scope

Ui Status Badge separates badge presentation from the domain logic that supplies status text. It is responsible for:

- Applying consistent one-line sizing and truncation behavior.
- Selecting a visual density through the `card` or `button` variant.
- Mapping semantic color schemes to ODS design tokens.
- Rendering a width-matched skeleton when the label is loading.
- Preserving authored copy for static labels during a loading scope.
- Rendering OpenFrame generation labels with a progressive accent-background tint.
- Exposing the shared class-variance configuration for consumers that need the same badge classes.

It does not fetch status data, decide business status, or manage asynchronous requests. Consumers provide the final label and presentation options.

## Architecture Overview

The module is a small presentation boundary. `StatusBadge` coordinates loading state and generation mode, while `statusBadgeVariants` owns the static class combinations. The generation helpers provide deterministic formatting inputs for the specialized generation mode.

```mermaid
flowchart TD
    Consumer["Feature Or Page"] --> Badge["StatusBadge"]
    Badge --> LoadingScope["useLoadingScope"]
    Badge --> Variants["statusBadgeVariants"]
    Badge --> GenHelper["genBadgeBgOpacity"]
    Badge --> Skeleton["StatusBadgeSkeleton"]
    Skeleton --> UnifiedSkeleton["UnifiedSkeleton"]
    Badge --> Span["HTML Span With Tooltip"]
    GenHelper --> ODS["ODS Accent Tokens"]
```

## Component Relationships

| Component | Kind | Responsibility |
| --- | --- | --- |
| `StatusBadge` | React component | Resolves loading and generation behavior, then renders the badge or its skeleton. |
| `StatusBadgeProps` | TypeScript interface | Defines HTML span attributes plus badge text, density, color, loading, static-copy, and generation inputs. |
| `statusBadgeVariants` | CVA configuration | Produces shared classes for density and color combinations. |
| `StatusBadgeSkeleton` | Internal React component | Preserves badge density while showing a fixed-width loading surface. |
| `genBadgeBgOpacity` | Utility function | Converts a generation number into an accent opacity percentage. |
| `generationTierFromLabel` | Utility function | Extracts a positive whole-number generation tier from a label. |
| `UnifiedSkeleton` | Upstream UI dependency | Supplies the loading surface used by the internal skeleton. |
| `useLoadingScope` | Upstream UI dependency | Allows an enclosing loading scope to control data-backed badge loading. |

## Rendering Flow

The component evaluates loading before any normal badge styling is rendered. An enclosing loading scope takes effect unless the label is marked as static copy; the explicit `loading` prop always takes effect. If loading is active, the component returns a skeleton. Otherwise, it renders a span with the requested color and optional generation style.

```mermaid
flowchart TD
    Start["Receive StatusBadge Props"] --> Scope["Read Loading Scope"]
    Scope --> Loading{"Loading Scope Or Explicit Loading?"}
    Loading -->|"Yes, And Not Static Copy"| Skeleton["Render StatusBadgeSkeleton"]
    Loading -->|"No"| Generation{"Generation Number Present?"}
    Loading -->|"Explicit Loading"| Skeleton
    Generation -->|"Yes"| GenerationStyle["Use Accent Text And Computed Background Opacity"]
    Generation -->|"No"| StandardStyle["Use Color Scheme Classes"]
    GenerationStyle --> Render["Render Span And Truncated Text"]
    StandardStyle --> Render
```

## Public API

### `StatusBadgeProps`

`StatusBadgeProps` extends `React.HTMLAttributes<HTMLSpanElement>` and the variant properties inferred from the CVA configuration. The principal fields are:

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `text` | `string` | Required | Label displayed inside the badge and used as the tooltip title. |
| `variant` | `card` or `button` | `card` | Selects the standalone or dense inline density. |
| `colorScheme` | Supported color key | `default` | Selects ODS background, text, and border treatment. Ignored when `gen` is provided. |
| `gen` | `number` | Unset | Enables generation mode and controls background opacity. |
| `loading` | `boolean` | `false` | Forces the badge to render its skeleton. |
| `staticText` | `boolean` | `false` | Prevents an enclosing loading scope from replacing authored copy with a skeleton. |
| `className` | `string` | Unset | Adds consumer classes to the outer span or loading skeleton. |
| `style` | `React.CSSProperties` | Unset | Adds inline styles. In generation mode, supplied styles are merged after generated styles. |
| Other span attributes | React HTML attributes | Unset | Forwarded to the outer span after the component's own attributes. |

The `text` value is not transformed by the component except for the normal CSS casing associated with a color badge variant. Generation mode explicitly disables uppercase transformation so labels retain their SSOT casing, such as `Gen1`.

## Density Variants

The module provides two intentionally different densities rather than one style with different padding values:

- `card`: A standalone badge using the ODS caption treatment with `px-3 py-1.5 text-h5`.
- `button`: A dense inline stamp using the h5 family and weight, uppercase tracking, and the smaller `text-badge` scale with `px-2 py-0.5`.

Both variants are inline-flex, fit their content, stay on one line, and cannot exceed their container width. Narrow labels use an inner truncation span and expose the complete label through the outer span's `title` attribute.

## Color Schemes

The color scheme classes use ODS semantic tokens rather than hard-coded colors.

| Scheme | Visual treatment | Typical intent |
| --- | --- | --- |
| `cyan` | Solid flamingo-cyan background with accent text color | Cyan status or category. |
| `pink` | Solid flamingo-pink background with accent text color | Pink status or category. |
| `yellow` | Accent border and accent background treatment | Highlighted or cautionary status. |
| `green` | Solid success background | Positive status. |
| `purple` | Flamingo-pink token treatment | Purple-named compatibility option backed by the current ODS palette. |
| `cyanSoft` | Cyan secondary background and cyan text | Soft cyan status. |
| `pinkSoft` | Pink secondary background and pink text | Soft pink status. |
| `openYellow` | Open-yellow background with accent text | Open-yellow product status. |
| `red` | Solid error background | Strong error status. |
| `success` | Success secondary background and success text | Soft success status. |
| `error` | Error secondary background and error text | Soft error status. |
| `warning` | Warning secondary background and warning text | Soft warning status. |
| `default` | Surface background and primary text | Neutral status, and the default selection. |
| `accentBorder` | Two-pixel accent border with transparent background | Border-only task type. |
| `errorBorder` | Two-pixel error border with transparent background | Border-only error or task type. |
| `whiteBorder` | Two-pixel primary-text border with transparent background | Border-only treatment on contrasting surfaces. |

Generation mode overrides `colorScheme`, so callers should not use both as competing sources of visual meaning.

## Generation Mode

Passing `gen` turns the badge into the unified OpenFrame generation chip. The component uses:

- Constant full `var(--ods-accent)` text color.
- A background produced with CSS `color-mix`, using the accent and a transparent color.
- The opacity returned by `genBadgeBgOpacity`.
- `textTransform: none`, preserving the supplied generation label casing.

The opacity ramp is intentionally non-linear at the beginning and then gradually fades:

| Generation input | Background accent percentage |
| --- | ---: |
| `1` or less | `10%` |
| `2` | `7%` |
| `3` | `4%` |
| `4` | `3%` |
| `5` and later | At least `2%`, decreasing until clamped at `2%` |

```mermaid
flowchart LR
    Input["Generation Number"] --> Opacity["genBadgeBgOpacity"]
    Opacity --> Mix["CSS color-mix With ODS Accent"]
    Mix --> Text["Constant Accent Text"]
    Mix --> Background["Generation-Specific Background"]
    Text --> Chip["Generation Badge"]
    Background --> Chip
```

### `genBadgeBgOpacity`

`genBadgeBgOpacity(gen: number): number` returns the percentage used in the generation background. Values at or below one use the strongest supported tint, generation two is slightly lighter, and later generations fade toward a two-percent floor. The function is pure and does not access browser state.

### `generationTierFromLabel`

`generationTierFromLabel(label: string | null | undefined): number` extracts the first sequence of digits from a label. This makes fractional labels share their whole-number tier:

| Input | Result |
| --- | ---: |
| `Gen1` | `1` |
| `Gen1.5` | `1` |
| `Gen2` | `2` |
| `null`, `undefined`, or text without digits | `1` |
| Non-positive parsed values | `1` |

This helper only parses the tier. It does not produce display text, and the caller remains responsible for passing the desired SSOT label to `StatusBadge`.

## Loading Behavior

There are two loading inputs:

1. `loading={true}` explicitly requests a skeleton.
2. `useLoadingScope()` supplies an inherited loading state. Inherited loading applies when `staticText` is false.

`staticText` is intended for labels whose copy is authored rather than fetched, such as a content-type chip or `Beta`. Such a label remains visible while surrounding data loads. Explicit `loading` still wins, so `staticText` does not disable an intentional local loading state.

The skeleton uses the same density classes as the badge, adds `box-content`, uses one line of the selected type step, and fixes its content width to `w-12`. It is rendered as a span to preserve inline layout and uses `align-top` to avoid an empty inline element adding extra descent below the visual badge.

## Layout And Accessibility Characteristics

- The outer element is a `span`, making the badge valid inside inline contexts such as paragraphs and links.
- `w-fit` prevents stretched grid or flex parents from widening the badge unnecessarily.
- `min-w-0 max-w-full` permits the badge to shrink within narrow layouts.
- `whitespace-nowrap` prevents multi-line status labels.
- The inner `truncate` span applies ellipsis behavior when the available width is insufficient.
- The complete label is available through the outer span's `title` attribute.
- Color communicates status, but the supplied text remains present, so consumers should choose labels that remain understandable without color perception.
- Forwarded span attributes can be used for additional semantics or test selectors without changing badge layout.

## Data And Dependency Flow

Ui Status Badge has no network or persistence path. Its runtime inputs are props and context, and its output is DOM plus ODS classes and inline generation styles.

```mermaid
flowchart TD
    Props["StatusBadge Props"] --> Decision["Presentation Decision"]
    Scope["Loading Scope Context"] --> Decision
    Decision --> Classes["CVA Classes"]
    Decision --> Inline["Optional Generation Inline Styles"]
    Classes --> DOM["Badge Span Or Skeleton Span"]
    Inline --> DOM
    ODS["ODS Semantic Tokens"] --> Classes
    ODS --> Inline
    DOM --> User["Visible Status Label"]
```

The repository consumes this implementation through `@flamingo-stack/openframe-frontend-core` version `0.0.977` from the package preview URL recorded in the repository ecosystem metadata. The source file belongs to the OpenFrame OSS Library, not to the application repository; changes to behavior should therefore be coordinated at the library source.

## Usage Guidance

Use the module when a short status, category, task type, or generation label needs a consistent badge treatment. Prefer the following approach:

1. Pass the display-ready label through `text`.
2. Select `card` for standalone presentation and `button` for compact inline presentation.
3. Select a semantic `colorScheme` when the badge is not a generation chip.
4. Pass `gen` only for generation labels, and preserve their source casing in `text`.
5. Use `staticText` for authored copy that should remain visible inside a loading scope.
6. Let the badge truncate naturally rather than adding a parallel badge implementation.

Avoid:

- Building another generation badge with a separate opacity ramp.
- Passing a domain status object as `text` instead of formatting it first.
- Relying on color alone to convey meaning.
- Combining `gen` and `colorScheme` expecting the color scheme to win.
- Applying a separate tooltip that duplicates the label unless the surrounding interaction requires richer content.

## Maintenance Considerations

When modifying this module, preserve the following contracts:

- Keep the outer badge element as a span so it remains valid in inline content.
- Keep one-line sizing and truncation behavior intact for tables, cards, and flex layouts.
- Continue using ODS tokens instead of literal color values.
- Treat the generation opacity function as the single source of truth for generation tinting.
- Preserve the distinction between data-backed loading and static authored copy.
- Keep generation text casing unmodified while maintaining normal variant casing for other badges.
- Ensure loading skeleton dimensions continue to match the corresponding badge density.

## Testing Focus

Tests or visual checks for Ui Status Badge should cover:

- Default card rendering and each supported density.
- Representative solid, soft, neutral, and border-only color schemes.
- Long text in a constrained container, including ellipsis and the full `title` value.
- Explicit loading for both `card` and `button` variants.
- Loading scope behavior with and without `staticText`.
- Generation values at the boundaries `1`, `2`, `3`, and large values.
- Fractional or missing generation labels through `generationTierFromLabel`.
- Preservation of caller-provided styles and forwarded span attributes.
- Generation mode overriding a supplied `colorScheme` while retaining caller style precedence where styles overlap.

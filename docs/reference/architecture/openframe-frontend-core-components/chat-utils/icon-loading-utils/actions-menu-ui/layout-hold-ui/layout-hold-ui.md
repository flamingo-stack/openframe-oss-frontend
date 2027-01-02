# Layout Hold Ui

The Layout Hold Ui module provides layout-preserving loading primitives for React interfaces. Its primary component, `TextHold`, reserves the space occupied by real text and can render a skeleton bar for each wrapped line. Its legacy `LayoutHold` component keeps an already-rendered layout in the document flow while making it invisible and inert.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is used by applications in this repository through that shared library.

## Purpose and Scope

Layout Hold Ui addresses a common loading-state problem: fixed-size placeholders match only the viewport widths for which they were designed. Text wraps differently as the available width changes, so a loading placeholder based on guessed dimensions can shift the page when real content arrives.

The module instead uses the real children passed to the component to preserve their natural dimensions:

- `TextHold` remains inline, allowing the browser to wrap the supplied words exactly as it would wrap the eventual content.
- The `bar` variant paints one skeleton bar per wrapped line.
- The `blank` variant preserves the text's space without painting a visible bar.
- `LayoutHold` preserves a block layout but is deprecated in favor of loading scopes whose individual parts draw their own skeletons.

## Module Architecture

```mermaid
flowchart TD
    Consumer["React Consumer"] --> TextHold["TextHold"]
    Consumer --> LayoutHold["LayoutHold"]
    TextHold --> TextMetrics["Natural Text Wrapping"]
    TextHold --> SkeletonSurface["Skeleton Surface Class"]
    TextHold --> ClassMerge["cn Class Merger"]
    LayoutHold --> InvisibleBlock["Invisible Inert Block"]
    TextMetrics --> BarMask["Rounded Line Mask"]
    SkeletonSurface --> BarMask
```

The module has two independent rendering paths:

1. `TextHold` composes text layout, CSS masking, the shared skeleton surface class, and the shared `cn` utility.
2. `LayoutHold` renders a block wrapper with visibility and interaction disabled. It does not use the skeleton surface or line-mask logic.

## Public API

### TextHold

`TextHold` accepts `TextHoldProps`:

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `children` | `ReactNode` | Required | The page's real static words whose natural width and wrapping should be preserved. |
| `variant` | `'bar' \| 'blank'` | `'bar'` | Selects painted skeleton bars or space-only preservation. |
| `className` | `string` | Not set | Adds consumer-defined classes to the inline hold. |

The children are intentionally not invented placeholder text. The component uses the supplied words as hidden layout content so line breaks remain tied to the page's actual copy.

### LayoutHold

`LayoutHold` accepts `LayoutHoldProps`:

| Property | Type | Description |
| --- | --- | --- |
| `children` | `ReactNode` | The real layout rendered with the currently available data. |
| `className` | `string` | Optional classes applied to the block wrapper. |

`LayoutHold` is deprecated. The source documentation recommends rendering the layout itself inside a `LoadingScope`, allowing each part to draw its own skeleton. The component remains available for hosts compiled against an older library release, but the library does not use it internally.

### TextHoldProps

`TextHoldProps` is the shared TypeScript contract for `TextHold`. Its `children` property is a `ReactNode`, so the component can preserve text-like inline content without restricting callers to a plain string. The visual behavior depends on the resulting inline layout rather than on measuring the content in JavaScript.

## TextHold Rendering Model

The default `bar` mode uses the supplied children as transparent text on top of the shared skeleton surface. Because the span remains inline, normal browser wrapping determines how many lines exist and how wide each line is. `box-decoration-clone` ensures the decoration is repeated for each line box.

The line decoration is controlled by two CSS values:

- `ROUNDED_BAR` is a data-URI SVG rectangle with a rounded corner radius.
- `BAR_MASK` applies that rectangle as a centered mask whose height is the smaller of one em and the line height minus six pixels.

This produces a text-height band in the middle of each line rather than a full-height block. Wrapped lines therefore appear as separate rounded bars with a gap between them.

```mermaid
flowchart TD
    Input["Real Static Words"] --> InlineLayout["Inline Browser Layout"]
    InlineLayout --> WrappedLines["Natural Wrapped Lines"]
    WrappedLines --> TransparentText["Transparent Text"]
    TransparentText --> Surface["Skeleton Surface"]
    Surface --> Mask["Rounded Centered Mask"]
    Mask --> PaintedBars["One Bar Per Line"]
```

### Bar Variant

With `variant="bar"`, `TextHold` applies:

- The shared `SKELETON_SURFACE_CLASS`.
- `rounded-md` for the rounded surface.
- `box-decoration-clone` so each wrapped line receives its own decoration.
- `text-transparent` so the source words affect layout but are not visible.
- The `BAR_STYLE` object containing both standard `mask` and `WebkitMask` declarations.
- `pointer-events-none` and `select-none` to make the hold non-interactive.

The component does not measure text, schedule effects, or wait for client-side JavaScript. The browser can paint the layout from the server-rendered markup before hydration.

### Blank Variant

With `variant="blank"`, the component omits the skeleton surface and mask. It applies `invisible`, preserving the children’s layout space while hiding their visual output. The same `pointer-events-none` and `select-none` safeguards remain in place.

This mode is useful when the layout should not shift but a painted loading bar would be visually inappropriate or redundant.

## LayoutHold Rendering Model

`LayoutHold` is a compatibility component for older hosts. It wraps the real children in a block and applies:

- `aria-hidden`, excluding the held content from the accessibility tree.
- `inert`, preventing interaction with the held subtree.
- `invisible`, preserving layout dimensions while hiding the rendered content.
- An optional caller-provided class name.

It does not remove the children from layout calculation. It also does not create a skeleton representation, inspect the children, or apply line-level masking.

```mermaid
flowchart TD
    RealLayout["Real Layout With Available Data"] --> HoldWrapper["LayoutHold Wrapper"]
    HoldWrapper --> PreserveSpace["Preserve Block Dimensions"]
    HoldWrapper --> HideVisuals["Hide Visuals"]
    HoldWrapper --> DisableAccess["Hide From Assistive Technology"]
    HoldWrapper --> DisableInput["Disable Interaction"]
```

## Component Interaction and State Flow

The module is stateless. It has no loading state, effects, event handlers, network requests, context providers, or subscriptions. The parent decides when to render a hold and when to replace it with the loaded presentation.

```mermaid
sequenceDiagram
    participant Parent as "Parent Component"
    participant Hold as "Layout Hold Ui"
    participant Browser as "Browser Layout Engine"
    Parent->>Hold: Render real children in loading state
    Hold->>Browser: Preserve natural dimensions
    Browser-->>Hold: Compute inline wrapping or block size
    Hold-->>Parent: Paint bars, blank space, or invisible block
    Parent->>Hold: Replace hold with loaded presentation
```

## Accessibility and Interaction Behavior

Both primitives deliberately suppress the held content while loading:

- `TextHold` uses `aria-hidden`, so the source words used only for measurement are not announced.
- `LayoutHold` uses `aria-hidden`, so its compatibility content is not announced.
- `LayoutHold` also uses `inert`, preventing interaction with descendants.
- `TextHold` explicitly disables pointer events and text selection in both variants.

Consumers should provide meaningful loading semantics at the surrounding component or page level when required. The module itself is concerned with visual layout stability and does not expose a live-region announcement or loading status.

## Dependencies

The implementation imports only React types and two shared utilities from the frontend core library:

| Dependency | Role |
| --- | --- |
| `ReactNode` from React | Types the children accepted by both public components. |
| `cn` from `../../utils/cn` | Merges the conditional and caller-provided class names. |
| `SKELETON_SURFACE_CLASS` from `./skeleton-surface` | Supplies the shared skeleton surface styling for painted text bars. |

The module is part of the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend. The dependency is pinned in this repository through the package preview reference recorded for that artifact.

## Usage Guidance

Use `TextHold` when the loading representation is text-shaped and the final copy is already known. Pass the same static words that the loaded view will display so wrapping remains accurate at every width.

Use `variant="bar"` when a visible skeleton treatment is appropriate:

```tsx
<TextHold>Device synchronization is in progress</TextHold>
```

Use `variant="blank"` when only the layout reservation is needed:

```tsx
<TextHold variant="blank">Device synchronization is in progress</TextHold>
```

Avoid replacing the children with arbitrary strings chosen only to approximate a width. The component's central guarantee depends on using the page's own words.

Do not introduce new uses of `LayoutHold` in application code. For new loading states, follow the source component's recommendation to render the actual layout within a loading-scope pattern and let each visual part provide its own skeleton.

## Runtime and Server-Rendering Characteristics

Layout Hold Ui is deliberately CSS-first:

1. The server can emit the real text children immediately.
2. The browser computes their natural wrapping without a measurement pass.
3. The `bar` mask is present through inline style declarations and the shared skeleton class.
4. Hydration does not need to recalculate dimensions.
5. The parent replaces the hold when its data-driven presentation is ready.

This design avoids layout guesses tied to a particular viewport, avoids measuring text in an effect, and reduces the opportunity for loading-to-loaded content shifts.

## Source Reference

The implementation documented here is maintained in the upstream OpenFrame OSS Library:

[Layout Hold Ui source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/layout-hold.tsx)

The source file is the authority for exact class names, mask values, deprecation status, and TypeScript signatures.

# Ui Layout Hold

The Ui Layout Hold module provides layout-preserving loading placeholders for OpenFrame interfaces. It is published by the `@flamingo-stack/openframe-frontend-core` artifact and consumed by this repository's web application through the OpenFrame frontend core library.

The module contains two React components:

- `TextHold` preserves the geometry of static text while content is loading.
- `LayoutHold` preserves the rendered geometry of an entire block for compatibility with older hosts. It is deprecated and should not be used in new code.

The implementation is intentionally CSS-first. Text geometry is produced from the actual words supplied by the caller, allowing wrapping to follow the same font and width constraints as the final content rather than relying on a fixed-width placeholder.

## Module Position

The source is implemented in the OpenFrame frontend core library at [`layout-hold.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/layout-hold.tsx). In this repository, it runs as part of the web application's shared UI component layer.

The module depends directly on the library's class-name composition utility and skeleton surface class:

```text
TextHold or LayoutHold
        |
        +--> cn: conditional class-name composition
        |
        +--> SKELETON_SURFACE_CLASS: shared skeleton appearance
```

## Architecture Overview

The module separates loading geometry from loading content. `TextHold` retains the real text nodes in the layout but makes them unavailable to users, while CSS paints skeleton bars over the same line boxes. `LayoutHold` retains the complete child layout but hides and disables it.

```mermaid
flowchart TD
    Caller["Application component"] --> TextHold["TextHold"]
    Caller --> LayoutHold["LayoutHold"]
    TextHold --> Words["Caller supplied words"]
    TextHold --> Surface["Shared skeleton surface"]
    TextHold --> Mask["Rounded line mask"]
    LayoutHold --> RealLayout["Rendered child layout"]
    Words --> LineWrap["Browser line wrapping"]
    LineWrap --> MaskedBars["One bar per visual line"]
    Surface --> MaskedBars
    Mask --> MaskedBars
    RealLayout --> HiddenBlock["Invisible inert block"]
```

## Core Components

### TextHold

`TextHold` is the preferred component for holding text geometry during loading. It accepts the same words that will eventually be shown and renders them in an inline span. The text is transparent, and the component uses a CSS mask to paint a rounded skeleton surface over each line.

#### Props

| Prop | Type | Default | Purpose |
| --- | --- | --- | --- |
| `children` | `ReactNode` | Required | The real static words whose width and wrapping should be preserved. |
| `variant` | `'bar' \| 'blank'` | `'bar'` | Chooses between visible skeleton bars and space-only layout preservation. |
| `className` | `string` | None | Adds caller-provided classes to the holding span. |

#### Bar Variant

The default `bar` variant combines the shared `SKELETON_SURFACE_CLASS` with `rounded-md`, `box-decoration-clone`, and `text-transparent`. Because the element remains inline, the browser wraps the supplied words normally. Each visual line receives its own decoration, so line lengths match the actual text at the current width.

A mask is applied to make each line a rounded rectangle whose height is the smaller of one em and the line height minus six pixels. This creates a text-height band with a gap between wrapped lines. The same mask is assigned to both the standard `mask` and WebKit-specific `WebkitMask` properties.

#### Blank Variant

The `blank` variant uses the supplied words only to reserve their layout space. It applies the `invisible` class instead of painting a skeleton surface and does not apply the mask style. This is useful when a loading state should preserve geometry without displaying a placeholder bar.

#### Rendering Flow

```mermaid
sequenceDiagram
    participant Host as "Host component"
    participant Hold as "TextHold"
    participant Browser as "Browser layout engine"
    participant User as "Assistive technology"
    Host->>Hold: Supply final static words and variant
    Hold->>Browser: Render an inline span with the words
    Browser->>Browser: Wrap words using the active font and width
    alt bar variant
        Hold->>Browser: Apply skeleton surface and line mask
        Browser-->>Host: Paint one rounded bar per wrapped line
    else blank variant
        Hold->>Browser: Apply invisible text styling
        Browser-->>Host: Preserve space without a visible bar
    end
    Hold-->>User: Hide the hold with aria-hidden
```

### LayoutHold

`LayoutHold` is a compatibility component that renders its children inside an invisible, inert block. It preserves the block's measured height and layout while preventing the held content from being visible or interactive.

#### Props

| Prop | Type | Purpose |
| --- | --- | --- |
| `children` | `ReactNode` | The real layout rendered with the data available to the caller. |
| `className` | `string` | Optional classes added to the wrapper. |

The wrapper applies `aria-hidden`, `inert`, and `invisible`. The combination removes the content from the accessibility tree, prevents interaction, and keeps the layout participating in document geometry.

`LayoutHold` is marked deprecated in the library. The documented replacement is to render the real layout inside a `LoadingScope`, allowing each part of the layout to draw its own skeleton. The current library does not use `LayoutHold` internally, but it remains available so applications on older releases continue to compile.

## Layout Preservation Strategy

The module's central design choice is to preserve the final layout rather than approximate it with guessed dimensions.

```mermaid
flowchart LR
    Input["Actual static words"] --> Font["Active font and letter spacing"]
    Font --> Wrap["Responsive line wrapping"]
    Wrap --> Geometry["Final line geometry"]
    Geometry --> Bar["Masked skeleton bars"]
    Geometry --> Blank["Invisible reserved space"]
```

This approach avoids a common failure mode of fixed placeholder dimensions: a bar tuned for one viewport may be too short, too long, or the wrong height at another viewport. Since `TextHold` uses the page's own words, the browser performs the same wrapping calculation that it will perform when the text becomes visible.

## Accessibility And Interaction

Both components are designed to be inert loading affordances rather than alternate content:

- `TextHold` sets `aria-hidden`, so the hidden words are not announced.
- `TextHold` applies `pointer-events-none` and `select-none`, so the hold cannot be clicked or selected.
- `LayoutHold` sets `aria-hidden` and `inert`, hiding the subtree from assistive technology and disabling interaction.
- The `blank` variant is invisible and reserves space without exposing placeholder content.

The caller remains responsible for exposing an appropriate loading status through the surrounding loading pattern. These components only preserve visual layout and do not announce progress or provide fallback content.

## Integration Guidance

### Prefer TextHold For Text

Use `TextHold` when the loading state contains known static labels, headings, descriptions, or other text whose final words are already available. Pass the final words as `children`; do not invent representative text merely to obtain a particular bar width.

```tsx
<TextHold>Customer activity</TextHold>
<TextHold variant="blank">A longer description that wraps with the final layout</TextHold>
```

The examples above show the intended API shape. The words should come from the same copy that the completed state will render.

### Prefer Component-Level Skeletons For Full Layouts

For a complete page or card, prefer the application's loading scope pattern and let each child render its own skeleton. This keeps loading behavior local to the component that understands the shape of its data and avoids the deprecated `LayoutHold` wrapper.

### Preserve Real Geometry

When adding a new loading state:

1. Identify the final static words or real layout that must remain stable.
2. Use `TextHold` for text geometry and choose `bar` or `blank` based on the desired visual treatment.
3. Keep the hold inert and non-selectable; do not add click handlers to it.
4. Use component-level skeletons for dynamic or complex content rather than guessing fixed dimensions.
5. Remove the hold when the loaded content is ready, without changing the surrounding layout unnecessarily.

## State And Data Flow

The module has no network calls, local persistence, timers, or internal React state. All content and styling decisions are derived synchronously from props.

```mermaid
flowchart TD
    Props["React props"] --> Variant{"Selected variant?"}
    Variant -->|"bar"| BarClasses["Skeleton surface classes"]
    Variant -->|"blank"| BlankClasses["Invisible class"]
    Props --> Children["Children"]
    Children --> InlineLayout["Inline text or block child layout"]
    BarClasses --> BarStyle["CSS mask style"]
    InlineLayout --> BrowserPaint["Browser paints preserved geometry"]
    BlankClasses --> BrowserPaint
    BarStyle --> BrowserPaint
```

For `TextHold`, `children`, `variant`, and `className` are the only inputs. For `LayoutHold`, `children` and `className` are the only inputs. The `cn` utility combines the conditional classes with the shared interaction-safety classes.

## Maintenance Notes

- Keep `TextHold` inline. Changing it to a block element would alter how wrapped lines are decorated and could break the one-bar-per-line behavior.
- Preserve the supplied words as the geometry source. Replacing them with arbitrary placeholder copy defeats the responsive layout guarantee.
- If the skeleton surface design changes, update the shared skeleton styling rather than duplicating a new surface treatment inside this module.
- Treat the CSS mask as a cross-browser concern. Both `mask` and `WebkitMask` are intentionally assigned.
- Do not expand `LayoutHold` for new use cases. Its compatibility role is retained for older hosts, while newer loading implementations should use component-level skeleton rendering.

## Public API Summary

| Export | Role | Status |
| --- | --- | --- |
| `LayoutHold` | Invisible, inert block that preserves a child layout. | Deprecated compatibility API. |
| `LayoutHoldProps` | Props for `LayoutHold`. | Public type. |
| `TextHold` | Inline text geometry holder with bar or blank rendering. | Preferred API for text loading states. |
| `TextHoldProps` | Props for `TextHold`. | Public type. |

The authoritative implementation and source history are available in [`layout-hold.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/layout-hold.tsx).

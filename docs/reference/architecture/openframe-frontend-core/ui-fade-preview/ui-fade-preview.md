# Ui Fade Preview

The Ui Fade Preview module provides the shared progressive-disclosure primitive for long lists and sections in OpenFrame frontend applications. It renders content in a height-constrained wrapper, applies a transparent bottom fade while collapsed, and optionally provides a compact **Show more** or **Show less** action.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository. Its implementation is maintained in the [Fade Preview source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/fade-preview.tsx).

## Module Scope

The module contains two public TypeScript exports:

| Export | Kind | Purpose |
| --- | --- | --- |
| `FadePreview` | React component | Clamps, fades, measures, and expands projected content. |
| `FadePreviewProps` | TypeScript interface | Describes the component's configuration and content contract. |

The implementation is a client component because it uses React state, DOM references, layout effects, and `ResizeObserver` measurements.

## Architectural Role

`FadePreview` sits at the UI primitive layer. Feature-level surfaces provide the content and decide whether the disclosure is count-based, height-based, item-based, or tied to a containing grid cell. The component owns the presentation mechanics so callers do not duplicate the mask, height clamp, toggle, measurement, and accessibility behavior.

```mermaid
flowchart TD
    Caller["Feature or Page Caller"] --> Props["FadePreviewProps"]
    Props --> Preview["FadePreview"]
    Preview --> Content["Height-Clamped Content"]
    Preview --> Mask["CSS Bottom Fade Mask"]
    Preview --> Toggle["Shared Button Toggle"]
    Preview --> Measurements["Layout and Resize Measurements"]
    Measurements --> Content
    Measurements --> Toggle
```

The component imports and composes the following implementation dependencies:

- React state and refs manage expansion, measurement results, and the content element.
- `useIsomorphicLayoutEffect` performs DOM reads and writes before browser paint while remaining compatible with server rendering.
- `cn` combines conditional utility classes.
- The shared `Button` provides the link-style disclosure control.
- `ChevronDown` supplies the toggle affordance and rotates when expanded.

## Rendering Modes

The component supports several related modes. The mode is selected by the presence of `visibleItems`, `fill`, and `fixedHeight`.

| Mode | Activation | Collapsed behavior | Disclosure source |
| --- | --- | --- | --- |
| Counted height | Default, with `hiddenCount > 0` | Uses `max-height` and `collapsedHeight`; expanded height is measured when opened. | `hiddenCount` |
| Fixed height | `fixedHeight` | Uses an explicit `height`, including when content is shorter than the collapsed box. | Measured overflow |
| Visible items | `visibleItems > 0` | Measures the bottom of item N and hides later items before the first measurement. | Items after N or `hiddenCount` |
| Fill | `fill={true}`, `fill="md"`, or `fill="lg"` | Positions content inside the parent cell and clips it at the parent-provided height. | Measured overflow |
| Fade-only | `toggle={false}` | Applies the fade without rendering the disclosure action. | `hiddenCount` or measured overflow |

The modes can overlap. Visible-item mode implies fixed-height behavior, and fill mode participates in fixed measurement behavior while obtaining its height from the containing cell.

## Component Interaction

```mermaid
sequenceDiagram
    participant Caller
    participant Preview as FadePreview
    participant DOM
    participant Reader

    Caller->>Preview: Render children and configuration
    Preview->>DOM: Attach content ref
    Preview->>DOM: Apply initial height or max-height
    Preview->>DOM: Read layout and overflow
    DOM-->>Preview: Dimensions and item boundaries
    Preview->>DOM: Apply height, mask, and inert state
    Preview-->>Caller: Render collapsed preview
    Reader->>Preview: Activate disclosure button
    Preview->>DOM: Measure scrollHeight
    Preview->>DOM: Expand content and remove fade
    DOM-->>Preview: Resize or layout updates
    Preview->>DOM: Keep expanded or collapsed dimensions current
```

## Public API

### `FadePreview`

`FadePreview` accepts the following props:

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `children` | `React.ReactNode` | Required | Content displayed inside the preview. |
| `hiddenCount` | `number` | `0` | Number of visually hidden items used in the default **Show N more** label. Values less than or equal to zero disable counted disclosure. |
| `collapsedHeight` | `number \| string` | `120` in counted mode | Collapsed CSS height. Numeric values are converted to pixels; strings may contain any CSS length. In item mode, the initial value is `auto` until item measurement completes. |
| `resetKey` | `unknown` | Not set | Resets the component to collapsed whenever the value changes. Callers commonly pass a list or item count. |
| `fixedHeight` | `boolean` | `false` | Holds the collapsed height even when content is shorter and determines disclosure from measured overflow. |
| `labels` | `{ more: string; less: string }` | Generated labels | Replaces the default **Show N more** and **Show less** text. |
| `toggleClassName` | `string` | Not set | Adds classes to the shared toggle button. |
| `visibleItems` | `number` | Not set | Treats the single child as a list and keeps the first N child items visible while collapsed. This implies fixed-height behavior. |
| `fill` | `boolean \| 'md' \| 'lg'` | `false` | Makes content fill and clip within the parent cell. Breakpoint values activate the behavior from the specified breakpoint upward. |
| `toggle` | `boolean` | `true` | Controls whether the **Show more / Show less** row is rendered. Set to `false` for fade-only surfaces. |

### `FadePreviewProps`

`FadePreviewProps` is the public contract for the component. It deliberately accepts generic `children` rather than a list-specific data type, allowing the same primitive to wrap changelog entries, tables, command boxes, or other long sections.

### `previewFadeMask`

The source file also defines `previewFadeMask`, a utility that returns `maskImage` and `WebkitMaskImage` styles for a bottom-to-transparent linear gradient. It is used internally by `FadePreview` with a fade start at `30%`. The utility is not listed as a core component for this module, so consumers should treat `FadePreview` as the supported surface-level API.

### `FADE_PREVIEW_MAX_UNMEASURED_ITEMS`

The source file exports `FADE_PREVIEW_MAX_UNMEASURED_ITEMS` with a value of `12`. It documents the largest visible-item count for which the first paint can hide later items using generated utility classes before the first DOM measurement.

## Counted-Height Flow

In the default mode, `hiddenCount` determines whether disclosure is needed. The wrapper uses `collapsedHeight` while closed and uses the content's measured `scrollHeight` after expansion. The button's wording is derived from `hiddenCount`, unless custom labels are supplied.

```mermaid
flowchart TD
    Start["Receive children and hiddenCount"] --> Count{"hiddenCount greater than zero?"}
    Count -->|"No"| Plain["Render children without clamp"]
    Count -->|"Yes"| Closed["Render collapsed max-height and fade"]
    Closed --> Action{"Reader activates toggle?"}
    Action -->|"No"| Closed
    Action -->|"Yes"| Measure["Measure scrollHeight"]
    Measure --> Open["Set expanded state and open height"]
    Open --> NoFade["Remove fade and show less label"]
    NoFade --> Reset{"resetKey changed?"}
    Reset -->|"Yes"| Closed
    Reset -->|"No"| NoFade
```

When no fixed behavior is active and no fade is required, the component returns the children directly. This avoids introducing a wrapper that could clip content before a ref measurement is available.

## Fixed-Height Flow

Fixed mode is intended for content whose surrounding layout should not move while content is loading, changing, or initially shorter than the preview height. The component writes `height`, not only `max-height`, and measures overflow while collapsed.

The component does not create an internal scrolling surface. Expansion changes the block's height so the page remains the only scroll surface.

```mermaid
flowchart TD
    FixedStart["Render fixed-height preview"] --> SetHeight["Set collapsed height"]
    SetHeight --> ReadOverflow["Compare scrollHeight with clientHeight"]
    ReadOverflow --> Overflow{"Content overflows?"}
    Overflow -->|"No"| HiddenToggle["Keep toggle reserved but invisible"]
    Overflow -->|"Yes"| VisibleToggle["Show toggle and bottom fade"]
    HiddenToggle --> Resize["Observe content resize"]
    VisibleToggle --> Resize
    Resize --> ReadOverflow
    VisibleToggle --> Expand["Reader activates toggle"]
    Expand --> ExpandedHeight["Set height from scrollHeight"]
    ExpandedHeight --> RemoveFade["Remove mask and show less label"]
```

The toggle row is reserved in fixed mode even when there is no overflow. This keeps the surrounding layout stable. In the no-overflow case, the button is made invisible and removed from the tab order with `aria-hidden` and `tabIndex` behavior.

## Visible-Item Mode

`visibleItems` is designed for a single child that contains the list. The component measures the bottom edge of item N and adds the list's bottom border and padding. This lets a bordered list show exactly the requested number of items without cutting through the visible item's box.

Before the first measurement, explicit utility classes hide items after N for values from 1 through 12. This prevents the server-rendered or pre-hydration page from briefly displaying the entire list and then shrinking it after hydration.

While collapsed, items after the visible boundary receive the `inert` attribute. This keeps clipped items out of the tab order and accessibility tree and prevents focus from scrolling the clipped content unexpectedly. On expansion, the attributes are removed.

```mermaid
flowchart TD
    ItemStart["Receive visibleItems N"] --> FirstPaint["Hide items after N for supported initial counts"]
    FirstPaint --> MeasureList["Measure item N and list inset"]
    MeasureList --> Enough{"List contains N items?"}
    Enough -->|"No"| Fallback["Keep collapsedHeight or last measured height"]
    Enough -->|"Yes"| ItemHeight["Use measured item boundary as height"]
    Fallback --> Inert["Keep later items inert while collapsed"]
    ItemHeight --> Inert
    Inert --> WidthChange["ResizeObserver detects rewrap"]
    WidthChange --> MeasureList
    Inert --> ExpandItems["Expand and restore item interaction"]
```

If `hiddenCount` is not supplied or is non-positive in item mode, the component derives the hidden count as `itemCount - visibleItems`. This keeps the default label meaningful for lists that have been loaded or changed after the initial render.

## Fill Mode

Fill mode is intended for a column that should occupy the height established by a neighboring, taller card. The content is positioned absolutely inside the cell and clipped there, so it does not make the grid row taller.

- `fill={true}` applies the behavior at every width.
- `fill="md"` applies it from the medium breakpoint upward.
- `fill="lg"` applies it from the large breakpoint upward.
- Below an enabled breakpoint, stacked content is shown normally and does not fade.

The parent layout supplies the effective cell height. `FadePreview` only determines whether content overflows and uses the measured overflow to decide whether to fade and show the toggle.

## State And Measurement

The component maintains these internal state values:

| State | Role |
| --- | --- |
| `expanded` | Tracks whether the reader has opened the preview. |
| `collapsedFor` | Stores the last `resetKey` and performs the prop-driven collapse reset. |
| `itemsHeight` | Stores the measured collapsed height in visible-item mode. |
| `itemCount` | Tracks the current number of children in the wrapped list. |
| `openHeight` | Captures the content height when counted mode is opened so the initial expansion can transition to a concrete value. |
| `overflows` | Records whether fixed or fill mode has content beyond its collapsed box. |

The layout effect runs on every commit to keep DOM-derived dimensions current. This is important when content grows after expansion, such as when an image loads or a lazy row is rendered. Reading the DOM only during render would use dimensions from the previous commit and could leave content clipped.

A `ResizeObserver` is installed for fixed modes. It rechecks overflow when the content width changes and re-measures the visible-item boundary when text wraps differently. The observer is disconnected during cleanup.

## Accessibility And Interaction

The disclosure control uses the shared `Button` component with a button type, compact size, link-style variant, and `aria-expanded` state. The chevron rotates through a transition when the preview expands.

The component also protects interaction in clipped states:

- Hidden visible-item rows are marked `inert` while collapsed.
- A toggle that is not needed is hidden and removed from keyboard navigation.
- The component does not introduce an inner scrollbar, preserving normal page scrolling.
- The fade is a mask rather than a solid overlay, allowing the surface behind the content to show through.

## Styling And Animation

The content wrapper always uses overflow clipping and transitions `max-height` and `height` over 500 milliseconds. The transition uses a cubic-bezier easing curve equivalent to an ease-out motion. The collapsed mask starts at `30%` and becomes transparent at the bottom.

The `cn` utility combines the base classes with mode-specific classes:

- Fill positioning classes for the requested breakpoint.
- Pre-measure item-hiding classes for supported `visibleItems` values.
- Caller-provided classes on the toggle button.
- Chevron rotation classes while expanded.

## Data And Layout Flow

```mermaid
flowchart LR
    Input["Children and props"] --> Mode["Resolve rendering mode"]
    Mode --> Height["Resolve collapsed height"]
    Mode --> Need["Resolve fade and toggle need"]
    Height --> Layout["Apply DOM height or max-height"]
    Layout --> Observe["Read scrollHeight, clientHeight, and item bounds"]
    Observe --> State["Update measurement state"]
    State --> Layout
    Need --> Visuals["Apply mask and toggle visibility"]
    State --> Visuals
    Visuals --> Reader["Reader sees stable preview"]
```

## Integration Guidance

Use `FadePreview` when a surface needs progressive disclosure of content that is already available in the client. Prefer the mode that matches the layout requirement:

1. Use counted mode when the caller knows how many entries are hidden and a simple collapsed height is sufficient.
2. Use fixed mode when the block must reserve a stable height or when overflow must be determined from actual rendered content.
3. Use visible-item mode for lists where the boundary must fall after a particular item rather than at an arbitrary pixel height.
4. Use fill mode when a grid cell should match a neighboring card's height.
5. Set `toggle={false}` only when another verified navigation affordance provides access to the remaining content.
6. Pass a changing `resetKey` when the wrapped collection can be replaced, refetched, or reduced while the preview is open.
7. Pass a larger `collapsedHeight` for rows taller than the component's default 120-pixel preview.

## Operational Constraints

- The component requires a browser-capable client runtime for measurement and resize observation.
- Numeric heights are interpreted as pixel values; CSS length strings are passed through.
- Visible-item mode measures the first child as the list. Wrapping multiple sibling nodes directly is not the supported item-mode shape.
- The pre-measure CSS hiding optimization is defined for visible-item counts from 1 through 12. Larger values still use measurement and clipping after layout.
- Content should not rely on an internal scrollbar because the component intentionally keeps the page as the scroll surface.
- The implementation depends on the shared UI `Button`; replacing it requires preserving button semantics, keyboard behavior, and `aria-expanded` state.

## Summary

Ui Fade Preview centralizes a recurring progressive-disclosure interaction into one measured, reusable UI primitive. It supports height-based previews, fixed layout blocks, item-aware list previews, responsive fill behavior, fade-only presentation, stable server markup, resize-aware measurement, and accessible disclosure controls. Feature modules should supply content and configuration while leaving clamping, masking, expansion, and interaction-state management to `FadePreview`.

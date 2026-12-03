# Ui Scroll Fade

The Ui Scroll Fade module provides reusable React and CSS helpers for making scroll continuation visible without adding controls or obscuring content. It detects whether a scrollable region has content beyond each tracked edge, then exposes either a CSS mask or theme-aware gradient overlays to communicate that more content is available.

The module is implemented in the shared `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this application through the frontend-core dependency. Its source is [`scroll-fade.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/scroll-fade.tsx).

## Purpose And Scope

Ui Scroll Fade addresses three related presentation problems:

- Determining whether a scrollable element is away from its top, bottom, left, or right edge.
- Re-measuring when the viewport or scrollable content changes, including dynamically appended content.
- Rendering an edge treatment that works either independently of the surface color or as a fade into a known surface.

The module does not fetch data, manage list contents, or perform scrolling itself. It observes the DOM and reports visual state to the rendering layer.

## Architecture Overview

The implementation has three layers:

1. **Scroll state tracking** — `useScrollFade` owns the scroll element reference and derives four edge flags.
2. **Surface-independent masking** — `scrollFadeMask` creates a CSS mask that fades the content itself and therefore does not need to know the background color.
3. **Surface-aware overlays** — `ScrollFadeOverlay` paints a gradient into a specified surface color, while `ScrollShadow` composes the hook and four possible overlays into a drop-in wrapper.

```mermaid
flowchart TD
    Consumer["Scrollable UI Consumer"] --> Shadow["ScrollShadow"]
    Consumer --> Hook["useScrollFade"]
    Hook --> State["Edge Visibility State"]
    State --> Overlay["ScrollFadeOverlay"]
    State --> Mask["scrollFadeMask"]
    Scroll["Scroll Event"] --> Hook
    Resize["ResizeObserver"] --> Hook
    Mutation["MutationObserver"] --> Hook
    Hook --> Ref["Scrollable Element Ref"]
```

## Core Components And Types

### `ScrollFadeAxis`

`ScrollFadeAxis` selects the edges that are meaningful for a scrollable region:

- `vertical` — tracks top and bottom edges. This is the default.
- `horizontal` — tracks left and right edges.
- `both` — tracks all four edges.

The axis controls both measurement and rendering. For example, a horizontal `ScrollShadow` enables horizontal overflow and renders left and right fades, but does not create vertical fades.

### `useScrollFade`

`useScrollFade<T extends HTMLElement = HTMLDivElement>(axis = 'vertical')` is the stateful foundation of the module. It returns:

| Return value | Description |
| --- | --- |
| `scrollRef` | React ref to attach to the scrollable element. |
| `fadeTop` | `true` when vertical content continues above the current position. |
| `fadeBottom` | `true` when vertical content continues below the current viewport. |
| `fadeLeft` | `true` when horizontal content continues to the left. |
| `fadeRight` | `true` when horizontal content continues to the right. |
| `update` | Recalculates edge visibility; attach it to the element's `onScroll`. |

The hook stores the four flags in one state object. State is only replaced when at least one flag changes, preventing unnecessary re-renders for scroll events that do not change the visible edge state.

### `scrollFadeMask`

`scrollFadeMask(axis, start, end, size = SCROLL_FADE_PX)` returns CSS properties for a mask, or `undefined` when neither edge is active. The `start` and `end` arguments correspond to the selected axis:

- For `horizontal`, `start` is the left edge and `end` is the right edge.
- For `vertical`, `start` is the top edge and `end` is the bottom edge.

The generated gradient uses transparent at active continuation edges and black through the main content area. Both `maskImage` and `WebkitMaskImage` are returned for browser compatibility.

This approach fades the content into transparency rather than painting a color over it. It is appropriate when the surface behind the scroller is unknown, variable, or itself gradient-based.

### `ScrollFadeOverlay`

`ScrollFadeOverlay` renders one absolutely positioned, pointer-events-free gradient for a named edge. Its props are:

| Prop | Description |
| --- | --- |
| `edge` | One of `top`, `bottom`, `left`, or `right`. |
| `visible` | Whether content continues beyond the edge. |
| `color` | Surface color used at the solid end of the gradient. Defaults to `var(--color-bg)`. |
| `className` | Optional classes for sizing or visual customization. |

The component is intentionally marked `aria-hidden` because it is decorative. Its opacity transitions over 150 milliseconds when `visible` changes.

Vertical overlays are 64 pixels tall through the default `h-16` class. Horizontal overlays are 40 pixels wide through the default `w-10` class, matching the module's ODS scroll-gradient sizing convention.

### `ScrollShadow`

`ScrollShadow` is the primary drop-in component. It creates a `relative` wrapper, places the children in an overflow-enabled inner element, connects `useScrollFade` to that element, and renders only the overlays relevant to the selected axis.

Important props include:

| Prop | Default | Description |
| --- | --- | --- |
| `axis` | `vertical` | Scroll direction or directions to track. |
| `color` | `var(--color-bg)` | Surface color used by the overlays. |
| `scrollClassName` | None | Classes applied to the inner scrollable element. Use this for dimensions, padding, and additional overflow styling. |
| `overlayClassName` | None | Classes applied to every generated overlay. |
| `className` | None | Classes applied to the outer relative wrapper. |
| Other `HTMLAttributes<HTMLDivElement>` | — | Standard attributes forwarded to the outer wrapper. |

A horizontal usage pattern is:

```tsx
<ScrollShadow axis="horizontal" color="var(--color-bg-card)">
  <WideTable />
</ScrollShadow>
```

The inner element receives `overflow-x-auto` for horizontal tracking, `overflow-y-auto` for vertical tracking, or both when `axis` is `both`.

## Measurement And State Flow

The hook determines continuation from native element geometry rather than from child-specific assumptions.

- Top continuation is active when `scrollTop > 0`.
- Bottom continuation is active when `scrollHeight - scrollTop - clientHeight > 1`.
- Left continuation is active when `scrollLeft > 0`.
- Right continuation is active when `scrollWidth - scrollLeft - clientWidth > 1`.

The one-pixel threshold on bottom and right checks avoids showing a fade for insignificant subpixel rounding differences. Edges on an axis that is not selected are forced to `false`.

```mermaid
flowchart TD
    Start["Measure Scroll Element"] --> Axis["Apply Selected Axis"]
    Axis --> Vertical["Read scrollTop, scrollHeight, clientHeight"]
    Axis --> Horizontal["Read scrollLeft, scrollWidth, clientWidth"]
    Vertical --> Top["Compute Top Flag"]
    Vertical --> Bottom["Compute Bottom Flag"]
    Horizontal --> Left["Compute Left Flag"]
    Horizontal --> Right["Compute Right Flag"]
    Top --> Compare["Compare With Previous State"]
    Bottom --> Compare
    Left --> Compare
    Right --> Compare
    Compare -->|"Changed"| Render["Render Updated Fade"]
    Compare -->|"Unchanged"| Stable["Keep Existing State"]
```

## Lifecycle And Observation Model

`useLayoutEffect` performs an initial measurement after the ref is available, then installs observers on the scroll element.

### Scroll Events

`ScrollShadow` attaches `update` to `onScroll`. Consumers using `useScrollFade` directly should do the same. This provides immediate updates as the user moves through the scrollable region.

### Resize Events

When available, `ResizeObserver` watches the scroll element. It catches changes to the container's box, such as layout changes or viewport resizing.

### Content Mutations

When available, `MutationObserver` watches child-list changes, descendants, and character-data changes. This is necessary because appending or changing list content can increase `scrollHeight` or `scrollWidth` without changing the container's own box size.

### Cleanup

The effect disconnects every installed observer during cleanup. The cleanup logic is assembled as a list of functions, so unsupported browser APIs simply result in fewer active observers rather than a failure.

```mermaid
sequenceDiagram
    participant View as Scrollable View
    participant Hook as useScrollFade
    participant Browser as Browser Observers
    participant UI as Fade Presentation
    View->>Hook: Attach scrollRef
    Hook->>Hook: Initial update in useLayoutEffect
    Hook->>Browser: Observe resize and mutations
    View->>Hook: onScroll(update)
    Hook->>UI: Publish edge flags when changed
    Browser->>Hook: Notify content or size change
    Hook->>UI: Recalculate and publish edge flags
    View->>Hook: Unmount
    Hook->>Browser: Disconnect observers
```

## Rendering Strategies

### Use A Mask When The Surface Is Unknown

Use `scrollFadeMask` when the scrollable content may sit over different surfaces. The mask does not encode a background color, so it remains visually correct over themes, gradients, menus, and translucent surfaces.

```tsx
const { scrollRef, fadeTop, fadeBottom, update } = useScrollFade('vertical');
const maskStyle = scrollFadeMask('vertical', fadeTop, fadeBottom);

return (
  <div ref={scrollRef} onScroll={update} style={maskStyle}>
    {children}
  </div>
);
```

### Use An Overlay When The Surface Is Known

Use `ScrollFadeOverlay` or `ScrollShadow` when the fade should visibly blend into a specific surface. Pass the matching surface token, such as `var(--color-bg-card)`, rather than relying on the page background when the scroller is inside a card or panel.

```tsx
<ScrollFadeOverlay
  edge="bottom"
  visible={hasMoreBelow}
  color="var(--color-bg-card)"
/>
```

The overlay must be positioned inside a `relative` wrapper around the scrollable content. `ScrollShadow` establishes that positioning context automatically.

## Component Interaction

```mermaid
flowchart LR
    Wrapper["ScrollShadow Wrapper"] --> ScrollElement["Inner Scrollable Element"]
    ScrollElement -->|"onScroll"| Update["update()"]
    Update --> Flags["Top, Bottom, Left, Right Flags"]
    Flags --> TopOverlay["Top Overlay"]
    Flags --> BottomOverlay["Bottom Overlay"]
    Flags --> LeftOverlay["Left Overlay"]
    Flags --> RightOverlay["Right Overlay"]
    Color["Surface Color Token"] --> TopOverlay
    Color --> BottomOverlay
    Color --> LeftOverlay
    Color --> RightOverlay
```

## Integration Guidance

### Vertical Lists

The default configuration is intended for long lists, chat histories, menus, and other vertically scrollable regions. Supply a height or max-height through `scrollClassName` or a parent layout so the inner element has a constrained viewport.

```tsx
<ScrollShadow scrollClassName="max-h-96">
  <ActivityList />
</ScrollShadow>
```

### Horizontal Tables

Set `axis="horizontal"` for wide tables and strips. The child content must be wider than the inner scroll element for the left and right flags to become active.

```tsx
<ScrollShadow axis="horizontal" scrollClassName="max-w-full">
  <WideTable />
</ScrollShadow>
```

### Both Directions

Set `axis="both"` for a two-dimensional canvas or grid. The wrapper enables both overflow directions and can display all four edge fades simultaneously.

```tsx
<ScrollShadow axis="both" scrollClassName="max-h-[32rem] max-w-full">
  <ScrollableGrid />
</ScrollShadow>
```

### Theme-Aware Colors

The default overlay color is `var(--color-bg)`, allowing the active theme to determine the surface. Override `color` only when the scrollable region visually sits on another surface. A mismatched color can create a visible rectangle at the edge of the fade.

## Accessibility And Interaction Considerations

- Fade elements are decorative and use `aria-hidden`, so they do not add noise to assistive technology output.
- Overlays use `pointer-events-none`, so they do not block scrolling, clicking, dragging, or text selection in the underlying region.
- The fades are visual affordances only. The scrollable element remains the actual interaction target and must retain an accessible structure, focus behavior, and appropriate labeling supplied by its consumer.
- Do not use the fade as the only indication of critical information. Content must remain discoverable through ordinary scrolling and accessible semantics.

## Performance Characteristics

The hook performs inexpensive geometry reads during updates and avoids a state write when all four flags remain unchanged. Observer callbacks are limited to the scroll element and its descendants, and all observers are disconnected on unmount.

For highly dynamic content, prefer stable list rendering and avoid unnecessary character-data mutations. The hook intentionally observes text changes because they can alter overflow, but applications with continuously changing text should consider the resulting measurement frequency when choosing where to apply the component.

## Browser Behavior And Fallbacks

The hook guards both observer APIs with runtime checks. In environments without `ResizeObserver` or `MutationObserver`, scroll events and the initial layout measurement still work. The mask helper returns standard and WebKit-prefixed mask properties so consumers can apply the same style object directly.

Because the source is a client-side React module, it should be rendered in a browser-capable component tree. The visual behavior depends on DOM layout values such as `clientHeight`, `scrollHeight`, `clientWidth`, and `scrollWidth`.

## Testing And Troubleshooting

When validating an integration, check the following states:

1. At the initial top or left edge, the corresponding start fade is hidden.
2. After scrolling away from the start, the start fade becomes visible.
3. Before reaching the bottom or right edge, the corresponding end fade is visible.
4. At the final edge, the end fade hides.
5. Adding children or changing text updates the end-state without requiring a manual remount.
6. Resizing the container recalculates the visible edges.
7. The fade color matches the surface behind the content.
8. Overlay layers do not intercept pointer input.

If a fade never appears, verify that the inner element is actually constrained and that its scroll dimension is larger than its client dimension. If a fade appears on the wrong side, verify the selected axis and the element's writing/layout assumptions. If a colored seam is visible, pass the actual card, panel, or page surface token through `color`.

## Public API Summary

| Export | Kind | Responsibility |
| --- | --- | --- |
| `ScrollFadeAxis` | Type | Selects vertical, horizontal, or two-dimensional tracking. |
| `useScrollFade` | Hook | Measures scroll continuation and exposes edge flags plus an update callback. |
| `SCROLL_FADE_PX` | Constant | Default 40-pixel mask reach for the ODS scroll-gradient pattern. |
| `scrollFadeMask` | Function | Builds surface-independent CSS mask properties. |
| `ScrollFadeEdge` | Type | Identifies a top, bottom, left, or right edge. |
| `ScrollFadeOverlayProps` | Interface | Describes a single surface-aware overlay. |
| `ScrollFadeOverlay` | Component | Renders one animated edge gradient. |
| `ScrollShadowProps` | Interface | Describes the drop-in wrapper configuration. |
| `ScrollShadow` | Component | Combines measurement, overflow, and edge overlays. |

## Dependency Boundary

Ui Scroll Fade is a UI module from the external OpenFrame frontend-core library rather than an application-local implementation. The application consumes that library through the pinned frontend-core artifact version recorded for this repository. The module itself depends on React DOM APIs and the shared `cn` class-name utility within the library; it has no network, storage, or backend dependency.

# Scroll Fade Ui

The Scroll Fade Ui module provides a reusable React scroll container and scroll-state hook for showing edge fades only when additional content exists. It is implemented in the OpenFrame frontend core component library and consumed by this application through the pinned `@flamingo-stack/openframe-frontend-core` artifact.

The module covers two related responsibilities:

- `useScrollFade` measures scroll position and reports whether content continues beyond each tracked edge.
- `ScrollShadow` turns that state into a scrollable wrapper whose visible content fades at the appropriate edges.

Source implementation: [scroll-fade.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/scroll-fade.tsx).

## Purpose And Scope

Scroll Fade Ui is a presentation utility, not a data-fetching or navigation module. It does not own the content placed inside the scroller. Instead, it observes the host element's geometry and scroll position, then applies a shared CSS mask when content is available outside the viewport.

The design supports three tracking modes:

- `vertical`: track the top and bottom edges. This is the default.
- `horizontal`: track the left and right edges.
- `both`: track all four edges.

This makes the same abstraction suitable for long lists, horizontally wide tables, and containers that can overflow in both directions.

## Architecture Overview

```mermaid
flowchart LR
    Consumer["Application Consumer"] --> Wrapper["ScrollShadow"]
    Consumer --> Hook["useScrollFade"]
    Wrapper --> Hook
    Hook --> Element["Scrollable Element"]
    Element --> ScrollEvents["Scroll Events"]
    Element --> ResizeObserverNode["ResizeObserver"]
    Element --> MutationObserverNode["MutationObserver"]
    Hook --> Flags["Edge Flags"]
    Flags --> Mask["edgeFadeMask"]
    Mask --> Element
```

`ScrollShadow` is the high-level component. It creates an outer positioning container and an inner scrollable element. The inner element is registered with `useScrollFade`, and the resulting flags are converted into mask styles through `edgeFadeMask`.

Consumers that need custom markup or custom rendering can use `useScrollFade` directly and apply the flags themselves.

## Component Inventory

### `useScrollFade`

`useScrollFade<T extends HTMLElement = HTMLDivElement>(axis = 'vertical')` returns the following values:

| Value | Description |
| --- | --- |
| `scrollRef` | Ref assigned to the element whose scroll position and dimensions are measured. |
| `fadeTop` | `true` when vertical content exists above the current position. |
| `fadeBottom` | `true` when more vertical content exists below the current viewport. |
| `fadeLeft` | `true` when horizontal content exists to the left. |
| `fadeRight` | `true` when more horizontal content exists to the right. |
| `update` | Recomputes all enabled edge flags. Attach it to the element's `onScroll` handler. |

The generic element type allows callers to use a scrollable element other than a `HTMLDivElement` while retaining a typed ref.

### `ScrollShadow`

`ScrollShadow` extends `HTMLAttributes<HTMLDivElement>` and adds these properties:

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `axis` | `ScrollFadeAxis` | `vertical` | Selects the overflow direction or directions to track. |
| `fadeSize` | `number` | `SCROLL_FADE_PX` | Mask reach in pixels for each active edge. |
| `scrollClassName` | `string` | — | Classes applied to the inner scrollable element. |
| `children` | `ReactNode` | required | Content rendered inside the scroller. |

Standard outer `HTMLDivElement` attributes, including `className`, `style`, and other forwarded attributes, are accepted by the wrapper. The outer element always receives `relative`; overflow classes are applied to the inner element according to `axis`.

## Data And Event Flow

```mermaid
sequenceDiagram
    participant Consumer as Consumer
    participant Shadow as ScrollShadow
    participant Hook as useScrollFade
    participant Element as Scrollable Element
    participant Observers as Browser Observers
    participant Mask as edgeFadeMask

    Consumer->>Shadow: Provide axis, fadeSize, and children
    Shadow->>Hook: Create scroll state and ref
    Hook->>Element: Attach scrollRef
    Hook->>Element: Measure initial geometry
    Element-->>Hook: Return scroll dimensions and offsets
    Hook->>Mask: Convert active flags into edge mask styles
    Mask-->>Element: Apply maskImage styles
    Element->>Hook: Emit onScroll
    Hook->>Element: Recalculate active edges
    Element->>Observers: Report resize or content mutation
    Observers->>Hook: Invoke update
    Hook->>Mask: Recompute mask styles
```

The initial measurement occurs in `useLayoutEffect`, which lets the component establish the correct edge state before the browser paints the layout. Subsequent scroll events call `update` directly.

## Scroll State Calculation

The hook reads the scroll container using four browser properties:

- `scrollTop` and `clientHeight` for vertical position and viewport height.
- `scrollHeight` for the total vertical content height.
- `scrollLeft`, `clientWidth`, and `scrollWidth` for horizontal position and width.

The logical checks are:

```typescript
const top = vertical && element.scrollTop > 0;
const bottom = vertical && element.scrollHeight - element.scrollTop - element.clientHeight > 1;
const left = horizontal && element.scrollLeft > 0;
const right = horizontal && element.scrollWidth - element.scrollLeft - element.clientWidth > 1;
```

The one-pixel tolerance on the bottom and right checks avoids displaying a fade for insignificant rounding differences at the end of a scroll range. Disabled directions always produce `false` for their corresponding flags.

State is updated only when at least one flag changes. This avoids unnecessary rerenders during repeated scroll events when the user remains within the same edge state.

## Change Detection And Lifecycle

The hook responds to three kinds of changes:

1. **Initial layout**: `useLayoutEffect` calls `update` after the ref is available.
2. **Scrolling**: `ScrollShadow` wires `update` to the inner element's `onScroll`; direct hook consumers are expected to do the same.
3. **Layout or content changes**:
   - `ResizeObserver` watches changes to the scroll container's box.
   - `MutationObserver` watches descendant additions, removals, subtree changes, and character-data changes.

The mutation observer is important because appending list items can increase `scrollHeight` without changing the container's own box size. Both observers are feature-detected, so the hook remains safe in environments where either browser API is unavailable. Cleanup disconnects every observer created by the effect.

```mermaid
flowchart TD
    Start["Measure Scroll Container"] --> Direction["Evaluate Selected Axis"]
    Direction --> Position["Read Scroll Offsets"]
    Position --> Compare["Compare With Previous Flags"]
    Compare -->|"Changed"| State["Update React State"]
    Compare -->|"Unchanged"| Stable["Keep Existing State"]
    State --> Mask["Rebuild Edge Mask"]
    Stable --> Wait["Wait For Next Event"]
    Mask --> Wait
    Wait --> Scroll["Scroll Event"]
    Wait --> Resize["Resize Event"]
    Wait --> Mutation["Content Mutation"]
    Scroll --> Position
    Resize --> Position
    Mutation --> Position
```

## Mask Rendering

The wrapper delegates visual behavior to `edgeFadeMask`, shared by the library's scroll-fade consumers. The helper builds one mask layer for vertical edges and one for horizontal edges:

- A vertical layer fades toward the top and bottom edges.
- A horizontal layer fades toward the left and right edges.
- When both layers are present, the masks are intersected so both directions remain active.
- When no edge is active, the helper returns no mask style.

`ScrollShadow` passes either the configured `fadeSize` or `false` for each edge. Consequently, a fade is rendered only while the corresponding flag is true, and the content returns to its normal full visibility when the user reaches that edge.

The component supplies both `maskImage` and `WebkitMaskImage` for browser compatibility. When two directional masks are combined, it also supplies the corresponding standard and WebKit composite properties.

## Rendering Structure

At runtime, `ScrollShadow` produces a two-level structure:

```tsx
<ScrollShadow axis="horizontal" fadeSize={24} scrollClassName="min-w-0">
  <WideTable />
</ScrollShadow>
```

The outer element:

- establishes a `relative` positioning context;
- receives caller-provided wrapper classes, styles, and standard attributes;
- does not itself own scrolling.

The inner element:

- receives `scrollRef`;
- receives `onScroll={update}`;
- receives `overflow-x-auto` unless tracking is vertical-only;
- receives `overflow-y-auto` unless tracking is horizontal-only;
- receives `scrollClassName`;
- receives the computed edge mask;
- renders `children`.

The wrapper intentionally leaves sizing, padding, and additional layout concerns to `scrollClassName` and the caller's content. This keeps the utility usable in panels, tables, lists, and responsive layouts.

## Usage Patterns

### Vertical List

```tsx
<ScrollShadow className="h-full" scrollClassName="h-full">
  <MessageList />
</ScrollShadow>
```

Use the default axis when the content is a vertically scrollable list. The top fade appears after the user moves down, and the bottom fade remains while more messages are available below.

### Horizontal Content

```tsx
<ScrollShadow axis="horizontal" scrollClassName="max-w-full whitespace-nowrap">
  <WideTable />
</ScrollShadow>
```

Use horizontal tracking for wide tables or chip rows. The left and right fades indicate that content continues outside the visible viewport.

### Two-Dimensional Content

```tsx
<ScrollShadow axis="both" scrollClassName="max-h-screen overflow-auto">
  <LargeGrid />
</ScrollShadow>
```

Use `both` when the content can exceed the viewport in both dimensions. The hook tracks all four edges and the mask combines the directional layers.

### Custom Hook Integration

```tsx
function CustomScroller({ children }: { children: ReactNode }) {
  const { scrollRef, update, fadeTop, fadeBottom } = useScrollFade<HTMLDivElement>('vertical');

  return (
    <section className="relative">
      <div ref={scrollRef} onScroll={update} className="overflow-y-auto">
        {children}
      </div>
      {fadeTop && <TopEdgeIndicator />}
      {fadeBottom && <BottomEdgeIndicator />}
    </section>
  );
}
```

Direct hook consumers are responsible for rendering their own visual treatment. The hook still performs initial measurement and observer-driven updates, but it does not apply a mask by itself.

## Integration With The Frontend

The application consumes this module from the OpenFrame frontend core library rather than defining a local implementation. The dependency is pinned in the repository ecosystem data to the prerelease package reference `@flamingo-stack/openframe-frontend-core@0.0.1124`.

Within the broader frontend component collection, Scroll Fade Ui is a low-level visual primitive. It can be composed by higher-level list, table, modal, chat, and panel components without coupling those components to a particular content model or transport. Its only runtime inputs are DOM measurements, scroll events, observer notifications, and caller-supplied children.

## Accessibility And Interaction Considerations

The fades are visual affordances and do not replace semantic structure or keyboard access:

- Keep the scroll container usable with keyboard scrolling and assistive technology.
- Preserve meaningful labels and roles on the content rendered inside the wrapper.
- Do not rely on the fade alone to communicate that content exists outside the viewport.
- Ensure the scroll container has an appropriate size so overflow can occur predictably.
- Test both pointer and keyboard scrolling, especially for horizontally overflowing tables.

The implementation does not add focus management, announcements, keyboard handlers, or interaction controls. Those concerns remain with the consuming component.

## Performance Characteristics

The hook minimizes React work by comparing the newly calculated flags with the previous state before calling `setFade`. Observer callbacks and scroll events still perform synchronous DOM reads, so consumers should avoid nesting unnecessarily large or rapidly mutating subtrees in a single observed container.

The implementation observes the scroll element's full subtree for mutations because content growth can change `scrollHeight` without resizing the container. This is useful for streaming or incrementally rendered lists, but consumers should avoid unrelated high-frequency DOM mutations inside the scroller when a simpler layout strategy is possible.

## Failure Modes And Troubleshooting

| Symptom | Likely cause | Corrective action |
| --- | --- | --- |
| No fade appears | The element has no overflow, or the selected axis does not match the overflow direction. | Confirm the container has constrained dimensions and select `vertical`, `horizontal`, or `both` correctly. |
| Fade is visible at the end | The content or container is changing after measurement. | Verify that scroll events are wired and that the relevant browser observers are available. |
| Horizontal content is clipped unexpectedly | The inner element is missing an appropriate width or overflow class. | Supply sizing through `scrollClassName` and use `axis="horizontal"` or `axis="both"`. |
| Newly appended items do not change the fade | The content is not a descendant of the observed scroll element, or mutation observation is unavailable. | Keep changing content inside the scroller and provide an explicit `update` call when integrating with a nonstandard environment. |
| Custom visuals do not update | A direct hook consumer is not calling `update` from its scroll handler. | Attach `update` to the scrollable element's `onScroll`. |

## Extension Guidelines

When changing this module:

1. Preserve the distinction between the outer wrapper and the inner scrollable element.
2. Keep axis semantics consistent: vertical means top and bottom, horizontal means left and right, and both enables all edges.
3. Retain observer cleanup so detached components do not keep browser observers alive.
4. Avoid setting state when the four edge flags have not changed.
5. Keep mask construction centralized in `edgeFadeMask` rather than duplicating CSS mask rules in `ScrollShadow`.
6. Validate vertical, horizontal, and two-dimensional overflow, including content added after the initial render.

## Summary

Scroll Fade Ui is a small, reusable boundary between DOM measurement and scroll affordance rendering. `useScrollFade` computes directional continuation state, while `ScrollShadow` packages that state into a masked, scrollable container. Resize and mutation observers keep the result accurate as layouts and content change, and the shared `edgeFadeMask` keeps visual behavior consistent across the frontend.
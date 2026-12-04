# Hooks Ui Use Horizontal Scrollbar

The Hooks Ui Use Horizontal Scrollbar module provides a React hook for replacing or supplementing the browser's native horizontal scrollbar with a plain-DOM track and thumb. It coordinates a scrollable container, a visual thumb, edge-fade indicators, track interactions, wheel input, and pointer dragging.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. The source file is [`use-horizontal-scrollbar.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-horizontal-scrollbar.ts).

## Purpose And Scope

The Hooks Ui Use Horizontal Scrollbar module solves several UI problems in one hook:

- Measures the relationship between the visible scroll container and its full scrollable width.
- Exposes a thumb width ratio that can be rendered by the caller.
- Positions the thumb as the container scrolls without requiring React state for every scroll event.
- Reports whether content can scroll farther left or right, enabling edge fades.
- Supports clicking the track to move toward a requested horizontal position.
- Converts wheel movement over the track into horizontal scrolling of the content.
- Supports pointer-based thumb dragging, including pointer cancellation.
- Re-measures when the container, its children, or their dimensions change.
- Cleans up observers and scheduled animation frames when the callback ref changes or unmounts.

The hook is presentation-oriented. It does not render markup, choose CSS classes, or provide icons. The consuming component owns the DOM structure and visual styling.

## Architecture Overview

The hook separates measurement, direct DOM synchronization, React-visible state, and input handling. A callback ref binds the lifecycle of the scrollable element to the observer setup.

```mermaid
flowchart LR
    Consumer["Consuming React Component"] --> Hook["useHorizontalScrollbar"]
    Hook --> Scroll["Scrollable Container"]
    Hook --> Track["Scrollbar Track"]
    Hook --> Thumb["Scrollbar Thumb"]
    Scroll --> Measure["Measurement And Observers"]
    Measure --> State["Thumb Ratio And Edge State"]
    Scroll --> Sync["Direct Thumb Position Sync"]
    Track --> Input["Track Click And Wheel"]
    Thumb --> Drag["Pointer Drag Lifecycle"]
    Input --> Scroll
    Drag --> Scroll
    Scroll --> Sync
```

### Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `useHorizontalScrollbar` | Owns measurements, event handlers, observers, drag state, and synchronization. |
| Scrollable container | Provides `clientWidth`, `scrollWidth`, and `scrollLeft`; receives `scrollRef` and `onScroll`. |
| Track | Provides the visual scrollbar region; receives `trackRef`, `onTrackClick`, and `onTrackWheel`. |
| Thumb | Represents the current scroll position; receives `thumbRef` and pointer handlers. |
| Consumer | Renders the elements, applies styles, and uses `thumbRatio` and edge state to control presentation. |

## Core Component

### `useHorizontalScrollbar`

`useHorizontalScrollbar` is a parameterless client-side React hook. It returns refs, state, and event handlers rather than a component.

```typescript
const {
  scrollRef,
  trackRef,
  thumbRef,
  thumbRatio,
  canScrollLeft,
  canScrollRight,
  onScroll,
  onTrackClick,
  onTrackWheel,
  onThumbPointerDown,
  onThumbPointerMove,
  onThumbPointerUp,
  onThumbPointerCancel,
} = useHorizontalScrollbar()
```

The returned callback ref should be attached to the scrollable element. This is important because measurement and observers are initialized when the element actually mounts, including when it appears after asynchronous data loading.

## Returned Interface

| Return value | Shape | Meaning |
| --- | --- | --- |
| `scrollRef` | Callback ref for `HTMLDivElement` | Attaches the scroll container and initializes or tears down observers. |
| `trackRef` | Ref for `HTMLDivElement` | Identifies the scrollbar track used for click, wheel, and drag calculations. |
| `thumbRef` | Ref for `HTMLDivElement` | Identifies the thumb whose `left` style is synchronized directly. |
| `thumbRatio` | Number | Visible-width-to-content-width ratio. It is `0` when no horizontal scrolling is necessary. |
| `canScrollLeft` | Boolean | `true` when the container is not at its left edge. |
| `canScrollRight` | Boolean | `true` when the container is not at its right edge. |
| `onScroll` | React scroll handler | Schedules thumb and edge synchronization through `requestAnimationFrame`. |
| `onTrackClick` | React mouse handler | Moves the content so the clicked track position is centered under the thumb. |
| `onTrackWheel` | React wheel handler | Converts horizontal or vertical wheel deltas into horizontal container scrolling. |
| `onThumbPointerDown` | React pointer handler | Starts dragging and captures the pointer. |
| `onThumbPointerMove` | React pointer handler | Maps pointer movement to a bounded `scrollLeft` value. |
| `onThumbPointerUp` | React pointer handler | Ends dragging, releases pointer capture, and restores the cursor. |
| `onThumbPointerCancel` | React pointer handler | Ends dragging when the browser cancels the pointer sequence. |

## Measurement Model

The hook uses the following browser measurements:

- `clientWidth`: the visible width of the scroll container.
- `scrollWidth`: the complete width of the scrollable content.
- `scrollLeft`: the current horizontal offset.
- `maxScroll`: `scrollWidth - clientWidth`.
- `ratio`: `clientWidth / scrollWidth`.

When `ratio` is at least `1`, all content fits within the viewport. The hook then sets `thumbRatio` to `0`, places the thumb at `0%`, and disables both edge fades.

When `ratio` is less than `1`, the consumer can use `thumbRatio` as the thumb's proportional width. For example, a track with width `400px` and a ratio of `0.25` can render a thumb approximately `100px` wide.

```mermaid
flowchart TD
    Start["Measure Scroll Container"] --> Dimensions["Read Client Width And Scroll Width"]
    Dimensions --> Decision{{"Content Overflows?"}}
    Decision -->|"No"| Hidden["Set Thumb Ratio To Zero"]
    Hidden --> EdgesOff["Disable Both Edge Fades"]
    Decision -->|"Yes"| Ratio["Compute Visible Width Ratio"]
    Ratio --> ThumbSize["Consumer Uses Ratio For Thumb Width"]
    Ratio --> Position["Compute Thumb Position From Scroll Left"]
    Position --> Edges["Compute Left And Right Scrollability"]
```

## Synchronization And Performance

### Direct Thumb Position Updates

`syncThumbToDOM` updates `thumb.style.left` directly. The position is derived from the clamped scroll fraction and the amount of track travel available after accounting for the thumb width:

```text
thumbLeftPercent = scrollFraction * (1 - visibleWidthRatio) * 100
```

Direct DOM updates avoid a React render for every scroll position. React state is reserved for values the consuming component needs to render: `thumbRatio`, `canScrollLeft`, and `canScrollRight`.

### RAF-Throttled Scroll Handling

The `onScroll` handler schedules synchronization through `requestAnimationFrame`. If several scroll events arrive before the next animation frame, the earlier scheduled frame is canceled. This limits layout and style work to approximately one synchronization pass per frame.

While a pointer drag is active, `onScroll` returns early because the pointer-move handler synchronizes the thumb and edge state directly.

### State Change Suppression

The hook keeps previous edge-fade values in refs. `setCanScrollLeft` and `setCanScrollRight` are called only when the corresponding boolean changes. This prevents unnecessary React updates during continuous scrolling.

The thresholds are intentionally tolerant:

- Left scrolling becomes available when the normalized scroll fraction is greater than `0.001`.
- Right scrolling remains available while the normalized scroll fraction is less than `0.999`.

## Lifecycle And Observation

The callback ref performs both setup and teardown.

```mermaid
stateDiagram-v2
    [*] --> Detached
    Detached --> Attached: scrollRef receives node
    Attached --> Observing: create ResizeObserver and MutationObserver
    Observing --> Measuring: resize, child mutation, or animation frame
    Measuring --> Observing: update ratio, thumb, and edge state
    Observing --> Detached: scrollRef receives null
    Detached --> [*]
```

When a node is attached, the hook:

1. Disconnects any observers associated with a previous node.
2. Cancels a pending animation frame.
3. Stores the new node.
4. Computes an initial thumb ratio.
5. Creates a `ResizeObserver`.
6. Observes the scroll container and each current child.
7. Creates a `MutationObserver` for child-list changes.
8. Schedules an initial animation-frame synchronization.

The `ResizeObserver` catches changes to the container or observed children, such as responsive layout changes or content resizing. The `MutationObserver` re-registers the resize observations and measures again when direct children are added or removed.

When the node is detached, the hook resets the thumb ratio and edge state. Previous observers are disconnected, and a pending animation frame is canceled.

## Interaction Flows

### Track Click

A click on the track is ignored when it originates inside an element matching `[data-scrollbar-thumb]`. Otherwise, the hook calculates the thumb's proportional width and the maximum distance the thumb can travel. It centers the thumb on the click location, clamps the resulting fraction to the track, and calls `scrollTo` with smooth scrolling.

```mermaid
sequenceDiagram
    participant User as User
    participant Track as Track
    participant Hook as Hook
    participant Content as Scroll Container
    User->>Track: Click track
    Track->>Hook: onTrackClick event
    Hook->>Hook: Read ratio and track geometry
    Hook->>Hook: Clamp target fraction
    Hook->>Content: scrollTo left with smooth behavior
    Content-->>Hook: Scroll event
    Hook->>Hook: RAF sync thumb and edge state
```

### Track Wheel Input

The track wheel handler calls `preventDefault` and adds `deltaX`, or `deltaY` when no horizontal delta exists, to `scrollLeft`. This allows users to scroll horizontally while the pointer is over the custom track.

### Thumb Dragging

Dragging is based on the ratio between pointer travel across the usable thumb path and the full content scroll range.

```mermaid
flowchart TD
    Down["Pointer Down On Thumb"] --> Capture["Capture Pointer And Store Start Position"]
    Capture --> Move["Pointer Move"]
    Move --> Delta["Compute Pointer Delta"]
    Delta --> Map["Map Track Travel To Scroll Range"]
    Map --> Clamp["Clamp Scroll Left To Valid Range"]
    Clamp --> Sync["Synchronize Thumb And Edge State"]
    Sync --> Move
    Move -->|"Pointer Up"| Release["Release Capture And Stop Dragging"]
    Move -->|"Pointer Cancel"| Cancel["Stop Dragging And Restore Cursor"]
```

On pointer down, the hook stores the starting pointer coordinate and starting `scrollLeft`, captures the pointer, and changes the cursor to `grabbing`. On pointer move, it recalculates the current thumb ratio and maps movement to the scroll range. On pointer up, it releases pointer capture and restores `grab`.

Pointer cancellation is handled separately. This matters for touch interactions and other cases where the browser ends a pointer sequence without dispatching `pointerup`. Clearing the drag flag prevents later scroll events from remaining permanently suppressed.

## Consumer Integration

A consuming component normally renders three coordinated elements:

```tsx
function HorizontalContentStrip() {
  const scrollbar = useHorizontalScrollbar()

  return (
    <section>
      <div ref={scrollbar.scrollRef} onScroll={scrollbar.onScroll}>
        {/* Horizontally scrollable content */}
      </div>
      <div
        ref={scrollbar.trackRef}
        onClick={scrollbar.onTrackClick}
        onWheel={scrollbar.onTrackWheel}
      >
        <div
          ref={scrollbar.thumbRef}
          data-scrollbar-thumb
          style={{ width: `${scrollbar.thumbRatio * 100}%` }}
          onPointerDown={scrollbar.onThumbPointerDown}
          onPointerMove={scrollbar.onThumbPointerMove}
          onPointerUp={scrollbar.onThumbPointerUp}
          onPointerCancel={scrollbar.onThumbPointerCancel}
        />
      </div>
      {scrollbar.canScrollLeft ? <span aria-hidden="true" /> : null}
      {scrollbar.canScrollRight ? <span aria-hidden="true" /> : null}
    </section>
  )
}
```

The exact markup and styling are consumer-defined. A production implementation should also ensure that the thumb has an appropriate touch-action policy, a visible focus treatment if it is keyboard interactive, and accessible labeling for the custom scrollbar surface.

## Dependency And Runtime Context

The module has no application-specific data dependency and does not make network requests. Its runtime dependencies are:

- React client hooks: `useRef`, `useState`, and `useCallback`.
- React event types for mouse, pointer, and wheel handlers.
- Browser APIs: `ResizeObserver`, `MutationObserver`, `requestAnimationFrame`, `cancelAnimationFrame`, pointer capture, and smooth scrolling.
- A DOM structure supplied by the consuming application.

In OpenFrame OSS Frontend, this implementation is obtained from the pinned `@flamingo-stack/openframe-frontend-core` package version `0.0.977` through the package preview URL recorded for the repository's dependency graph. The frontend application supplies the rendering context; the library supplies the hook implementation.

## Edge Cases And Invariants

- No scrollable element: synchronization functions return without doing work.
- No overflow: `thumbRatio` is `0`, the thumb is placed at the start, and both edge indicators are disabled.
- Missing track or thumb DOM nodes: scroll-container measurement remains safe; track and drag operations return without acting.
- Track clicks on the thumb: ignored to avoid starting a track seek while dragging or interacting with the thumb.
- Out-of-range scroll positions: thumb position and drag results are clamped to valid bounds.
- Empty or not-yet-laid-out content: the initial frame and later observers allow measurement to settle after layout changes.
- Child replacement: the mutation observer re-observes current children and re-measures.
- Pointer cancellation: drag state is cleared even when no pointer-up event follows.
- Ref replacement: old observers and scheduled frames are disposed before the new node is registered.

## Testing And Maintenance Guidance

Changes to this module should preserve the following behavioral contracts:

1. A newly attached scroll container is measured without requiring a manual call from the consumer.
2. A container whose content fits does not display a thumb or edge fades.
3. A resized container recalculates the ratio and synchronizes the thumb.
4. Adding or removing direct children causes resize observation to be refreshed.
5. Scrolling updates the thumb without causing an update for every raw scroll event.
6. Track clicks produce bounded, smooth horizontal scrolling.
7. Wheel input is prevented on the track and forwarded to the content container.
8. Dragging maps pointer distance to the complete scroll range and never exceeds either edge.
9. Pointer cancel restores the non-dragging state.
10. Detaching the ref disconnects observers, cancels scheduled work, and resets exposed state.

Because the hook relies on browser observers and animation frames, tests should provide controlled mocks for `ResizeObserver`, `MutationObserver`, `requestAnimationFrame`, and pointer-capture methods. Geometry-dependent tests should explicitly set `clientWidth`, `scrollWidth`, `scrollLeft`, and track dimensions rather than relying on a default test DOM layout.

## Summary

The Hooks Ui Use Horizontal Scrollbar module is a small interaction and measurement layer for custom horizontal scrolling. Its callback-ref lifecycle makes it resilient to delayed rendering, its observers keep dimensions current, and its direct DOM synchronization keeps scrolling responsive. Consumers retain control over markup and styling while receiving the state and handlers required to build a complete custom scrollbar experience.

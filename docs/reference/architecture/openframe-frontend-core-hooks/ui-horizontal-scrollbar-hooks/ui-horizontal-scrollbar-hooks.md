# Ui Horizontal Scrollbar Hooks

The Ui Horizontal Scrollbar Hooks module provides a React hook for replacing or augmenting a browser's native horizontal scrollbar with a plain-DOM track and thumb. It keeps the custom thumb aligned with a scrollable element, exposes edge-fade state, and supports track clicks, wheel interaction, and pointer dragging.

The implementation is supplied by the OpenFrame OSS Library package `@flamingo-stack/openframe-frontend-core` and is consumed at runtime by this repository's web application. The source of truth for the hook is [`use-horizontal-scrollbar.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-horizontal-scrollbar.ts).

## Purpose and Scope

Ui Horizontal Scrollbar Hooks centralizes the behavior required for a custom horizontal scrollbar:

- Attaches to a scrollable `HTMLDivElement` through a callback ref.
- Measures the visible-to-total content ratio and exposes it as `thumbRatio`.
- Positions the thumb directly in the DOM to avoid a React render for every scroll event.
- Reports whether content can scroll farther left or right for edge fades or affordances.
- Recalculates measurements when the container, its children, or their dimensions change.
- Supports smooth track navigation, wheel forwarding, pointer dragging, and pointer cancellation.
- Tears down observers and pending animation frames when the scroll element changes or unmounts.

The hook does not render markup or styles. The consuming component owns the scroll container, track, thumb, visual edge fades, and CSS behavior.

## Module Architecture

The hook sits between a React component and three browser-managed surfaces: the scroll container, the custom scrollbar track, and the custom scrollbar thumb. React state communicates layout and edge status, while mutable refs and direct DOM writes handle high-frequency interaction.

```mermaid
flowchart LR
    AppComponent["React Component"] --> Hook["useHorizontalScrollbar"]
    Hook --> ScrollContainer["Scrollable Container"]
    Hook --> ScrollTrack["Scrollbar Track"]
    Hook --> ScrollThumb["Scrollbar Thumb"]
    ResizeObserverNode["ResizeObserver"] --> Hook
    MutationObserverNode["MutationObserver"] --> Hook
    ScrollContainer --> ScrollEvents["Scroll and Content Changes"]
    ScrollEvents --> Hook
```

### Core State and References

| Member | Role | Update Strategy |
|---|---|---|
| `scrollRef` | Callback ref for the scrollable container | Connects or disconnects observers and initializes measurements |
| `trackRef` | Ref to the custom scrollbar track | Used for track geometry and click translation |
| `thumbRef` | Ref to the custom scrollbar thumb | Receives direct `style.left` updates |
| `thumbRatio` | Visible width divided by total scroll width, or `0` when no overflow exists | React state, updated during measurement |
| `canScrollLeft` | Whether the container is meaningfully away from its left edge | React state with change detection |
| `canScrollRight` | Whether the container is meaningfully before its right edge | React state with change detection |
| `isDraggingRef` | Whether a pointer drag is active | Mutable ref to avoid render-driven pointer tracking |
| `dragStartRef` | Pointer X coordinate and starting scroll position | Mutable ref captured on pointer down |
| `rafIdRef` | Pending animation-frame identifier | Mutable ref used to throttle scroll synchronization |
| `roRef` | Active resize observer | Mutable ref for lifecycle cleanup |
| `moRef` | Active mutation observer | Mutable ref for lifecycle cleanup |

## Public Hook Contract

`useHorizontalScrollbar()` takes no arguments and returns an object containing refs, state, and event handlers. The returned callbacks are intended to be wired directly to the corresponding DOM elements.

| Return Value | Expected Attachment or Use |
|---|---|
| `scrollRef` | Assign to the scrollable container's `ref` prop |
| `trackRef` | Assign to the custom track's `ref` prop |
| `thumbRef` | Assign to the custom thumb's `ref` prop |
| `thumbRatio` | Use to size the thumb, commonly as a width fraction or percentage |
| `canScrollLeft` | Use to show or enable a left edge fade or navigation affordance |
| `canScrollRight` | Use to show or enable a right edge fade or navigation affordance |
| `onScroll` | Attach to the scrollable container's `onScroll` prop |
| `onTrackClick` | Attach to the track's `onClick` prop |
| `onTrackWheel` | Attach to the track's `onWheel` prop |
| `onThumbPointerDown` | Attach to the thumb's `onPointerDown` prop |
| `onThumbPointerMove` | Attach to the thumb's `onPointerMove` prop |
| `onThumbPointerUp` | Attach to the thumb's `onPointerUp` prop |
| `onThumbPointerCancel` | Attach to the thumb's `onPointerCancel` prop |

The hook relies on the track thumb being identifiable by the `data-scrollbar-thumb` attribute. Track clicks that originate inside that element are ignored so they do not compete with dragging.

## Measurement and Synchronization

The hook models overflow using two related quantities:

- `maxScroll = scrollWidth - clientWidth`, the maximum horizontal scroll offset.
- `ratio = clientWidth / scrollWidth`, the visible portion of the content.

When `ratio >= 1`, the content fits in the viewport. The hook sets `thumbRatio` to `0`, places the thumb at the beginning, and disables both edge-fade states.

When overflow exists, `thumbRatio` contains the visible-content ratio. The thumb's left position is derived from the normalized scroll position and the available thumb travel:

```text
fraction = clamped(scrollLeft, 0, maxScroll) / maxScroll
thumbLeft = fraction * (1 - ratio) * 100%
```

`syncThumbToDOM` writes the calculated position directly to `thumbRef.current.style.left`. This avoids scheduling a React update on every scroll tick. The consumer remains responsible for applying the thumb width from `thumbRatio`.

### Measurement Triggers

The `measure` callback performs a complete synchronization of ratio, thumb position, and edge state. It runs through the following paths:

1. The callback ref receives a scroll element.
2. A `ResizeObserver` reports a container or direct-child size change.
3. A `MutationObserver` reports a child-list change and re-observes the current children.
4. The callback ref schedules an initial animation-frame synchronization after mounting.

The resize observer watches both the scroll element and each current direct child. The mutation observer watches `childList` changes on the scroll element, which allows the resize-observer set to be refreshed when children are added or removed.

## Edge-Fade Behavior

`syncEdgeFades` derives the two edge states from the normalized scroll fraction:

- `canScrollLeft` becomes `true` after the scroll position passes `0.1%` of the scroll range.
- `canScrollRight` remains `true` until the position reaches `99.9%` of the scroll range.
- Both states are `false` when there is no horizontal overflow.

Previous values are stored in refs before state updates. This prevents redundant React state updates during repeated scroll events while preserving renderable state for visual edge effects.

```mermaid
flowchart TD
    ScrollPosition["Current scrollLeft"] --> Normalize["Normalize against maxScroll"]
    Normalize --> LeftDecision{{"Past left threshold?"}}
    Normalize --> RightDecision{{"Before right threshold?"}}
    LeftDecision -->|"Yes"| LeftVisible["canScrollLeft = true"]
    LeftDecision -->|"No"| LeftHidden["canScrollLeft = false"]
    RightDecision -->|"Yes"| RightVisible["canScrollRight = true"]
    RightDecision -->|"No"| RightHidden["canScrollRight = false"]
```

## User Interaction Flows

### Native Scrolling

The `onScroll` handler ignores events during pointer dragging because the drag path synchronizes immediately. For ordinary scrolling, it cancels any previously scheduled frame and schedules one new frame. The frame updates the thumb position and edge states together.

```mermaid
sequenceDiagram
    participant User as User
    participant Container as Scroll Container
    participant Hook as Hook
    participant Frame as Animation Frame
    User->>Container: Scroll horizontally
    Container->>Hook: onScroll
    Hook->>Frame: Schedule synchronization
    Frame->>Hook: Run syncThumbToDOM and syncEdgeFades
    Hook->>Container: Read scrollLeft and dimensions
    Hook->>Hook: Write thumb position and edge state
```

### Track Click

A click on the track translates the pointer location into a target thumb fraction. The click is centered under the thumb by subtracting half of the thumb width. The target is clamped to the track's usable thumb travel, converted into a scroll offset, and applied with smooth scrolling.

Clicks originating from the thumb are ignored. This separation prevents a track click from initiating a competing scroll while the thumb is being dragged.

### Track Wheel

Wheel input on the track is prevented from performing its default action and forwarded to the scroll container. Horizontal wheel delta is preferred; when it is zero, vertical delta is used. The resulting assignment changes `scrollLeft`, after which the container's normal scroll event path updates the custom thumb.

### Pointer Dragging

Pointer dragging uses pointer capture so movement continues to be delivered to the thumb even when the pointer leaves its visual bounds.

```mermaid
stateDiagram-v2
    state "Idle" as Idle
    state "Dragging" as Dragging
    Idle --> Dragging: pointerdown
    Dragging --> Dragging: pointermove
    Dragging --> Idle: pointerup
    Dragging --> Idle: pointercancel
    Idle --> Idle: track click or wheel
```

On pointer down, the hook records the pointer's X coordinate and the starting `scrollLeft`, captures the pointer, and changes the cursor to `grabbing`. On pointer move, it converts pointer movement into scroll movement using the ratio between the scroll range and the thumb's maximum travel. The resulting position is clamped to the valid scroll range.

On pointer up, the hook releases pointer capture and restores the `grab` cursor. On pointer cancel, it clears the dragging flag and restores the cursor without attempting to release capture, because the browser has already taken the pointer away.

## Lifecycle and Cleanup

The callback-ref design is important for layouts where the scroll element is rendered after asynchronous data arrives. It initializes the hook when the element actually mounts rather than relying on an earlier render-time measurement.

When the callback ref receives a new node, it:

1. Disconnects the previous `ResizeObserver` and `MutationObserver`.
2. Cancels a pending animation frame.
3. Stores the new node.
4. Computes the initial thumb ratio.
5. Observes the container and its current direct children.
6. Installs a child-list mutation observer.
7. Schedules an initial thumb and edge synchronization.

When the callback ref receives `null`, it clears the ratio, edge states, and previous edge-state refs. This prevents stale visual state from surviving after the scroll element has been removed.

```mermaid
flowchart TD
    RefChange["Callback ref receives node"] --> Cleanup["Disconnect observers and cancel frame"]
    Cleanup --> StoreNode["Store scroll element"]
    StoreNode --> InitialMeasure["Measure ratio"]
    InitialMeasure --> ObserveResize["Observe container and children"]
    ObserveResize --> ObserveMutations["Observe child-list changes"]
    ObserveMutations --> InitialFrame["Synchronize on next animation frame"]
    RefChange -->|"null"| Reset["Reset ratio and edge state"]
```

## Integration Pattern

A consuming component normally renders three DOM layers: the horizontally scrollable content, the track, and the thumb. The hook does not prescribe class names or layout styles, so the component must provide the visual relationship between `thumbRatio` and thumb width.

```tsx
import { useHorizontalScrollbar } from '@flamingo-stack/openframe-frontend-core'

export function HorizontalContent() {
  const scrollbar = useHorizontalScrollbar()

  return (
    <>
      <div ref={scrollbar.scrollRef} onScroll={scrollbar.onScroll}>
        {/* Horizontally overflowing content */}
      </div>
      <div
        ref={scrollbar.trackRef}
        onClick={scrollbar.onTrackClick}
        onWheel={scrollbar.onTrackWheel}
      >
        <div
          ref={scrollbar.thumbRef}
          data-scrollbar-thumb
          onPointerDown={scrollbar.onThumbPointerDown}
          onPointerMove={scrollbar.onThumbPointerMove}
          onPointerUp={scrollbar.onThumbPointerUp}
          onPointerCancel={scrollbar.onThumbPointerCancel}
          style={{ width: `${scrollbar.thumbRatio * 100}%` }}
        />
      </div>
    </>
  )
}
```

The import path above identifies the library artifact that supplies the hook. The exact package export arrangement should be confirmed against the consuming application's configured package entry point before copying the example into application code.

## Dependency and Runtime Context

Ui Horizontal Scrollbar Hooks is part of the `openframe-frontend-core` hook library supplied by the OpenFrame OSS Library. In this repository, the library dependency is consumed from the pinned package preview reference recorded for the frontend core artifact:

`https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`

At runtime, the hook depends on:

- React hooks: `useRef`, `useState`, and `useCallback`.
- React event types for mouse, pointer, and wheel interactions.
- Browser layout properties: `clientWidth`, `scrollWidth`, and `scrollLeft`.
- Browser observers: `ResizeObserver` and `MutationObserver`.
- Browser scheduling and scrolling APIs: `requestAnimationFrame`, `cancelAnimationFrame`, and `scrollTo`.
- Pointer capture APIs on the thumb element.

Because the source declares `'use client'` and accesses browser APIs, it must execute in a client-side environment. It is not suitable for server-only rendering without a client boundary and a browser-compatible runtime.

```mermaid
flowchart LR
    FrontendApp["OpenFrame OSS Frontend"] --> CorePackage["openframe-frontend-core"]
    CorePackage --> HorizontalHook["useHorizontalScrollbar"]
    HorizontalHook --> ReactRuntime["React Runtime"]
    HorizontalHook --> BrowserDom["Browser DOM APIs"]
    BrowserDom --> Observers["ResizeObserver and MutationObserver"]
    BrowserDom --> InputApis["Pointer, wheel, scroll, and animation APIs"]
```

## Performance Characteristics

- Scroll synchronization is throttled to one pending animation frame.
- Thumb positioning is written directly to the DOM rather than stored in React state.
- Edge state updates are guarded by previous-value refs.
- Dragging updates the scroll position and thumb directly during pointer movement.
- Observer setup is refreshed only when the callback ref changes or the child list mutates.

These choices reduce unnecessary component renders while keeping layout-sensitive calculations close to the browser's rendering cycle.

## Accessibility and Interaction Considerations

The hook provides mechanics, not accessibility semantics. A consuming component should ensure that:

- The thumb and track have an understandable accessible name when they are interactive controls.
- Keyboard users have an alternative to pointer dragging and track clicking.
- Focus styles remain visible on interactive scrollbar elements.
- The custom scrollbar does not remove access to the native scroll container's keyboard and touch behavior.
- Reduced-motion preferences are considered before relying on smooth track scrolling.
- Contrast and hit-area sizing meet the application's accessibility requirements.

The hook's `data-scrollbar-thumb` attribute is an interaction marker, not an accessibility label.

## Edge Cases and Maintenance Notes

- If `scrollWidth` is equal to or less than `clientWidth`, the hook treats the content as non-scrollable and reports a zero ratio.
- Scroll positions are clamped before thumb placement and during dragging to tolerate browser rounding and overscroll values.
- A child-list mutation causes all current direct children to be re-observed, preventing stale observer coverage after dynamic content changes.
- Pointer cancellation explicitly resets the dragging flag. Without that reset, later scroll events would be ignored indefinitely.
- The track click handler reads the current ratio from the DOM instead of relying solely on React state, so it can respond correctly to a recently changed layout.
- The hook assumes a `ResizeObserver` and `MutationObserver` implementation are available. Applications targeting environments without them need compatible browser support or a polyfill strategy.

## Verification Checklist

When integrating or modifying Ui Horizontal Scrollbar Hooks, verify the following behavior:

1. The callback ref is attached to the actual horizontally scrollable element.
2. The track and thumb refs point to the elements whose geometry is used by the hook.
3. The thumb has `data-scrollbar-thumb` so track clicks on it are excluded.
4. The thumb width reflects `thumbRatio` and never becomes visible when the ratio is zero.
5. Scrolling content updates the thumb and both edge states.
6. Adding, removing, or resizing content recalculates the ratio.
7. Track clicks scroll smoothly to the intended position.
8. Track wheel input moves the scroll container without browser page scrolling from that event.
9. Pointer up and pointer cancel both restore a non-dragging state.
10. Removing the scroll element disconnects observers and clears visual state.

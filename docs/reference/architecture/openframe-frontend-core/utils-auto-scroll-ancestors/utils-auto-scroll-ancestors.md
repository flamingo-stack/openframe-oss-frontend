# Utils Auto Scroll Ancestors

The Utils Auto Scroll Ancestors module provides drag-and-drop scrolling helpers for nested layout regions. It adapts Atlassian Pragmatic Drag and Drop auto-scroll behavior to the application's scroll model by registering the scrollable ancestors of a dragged element, supporting overflow beyond container edges, and adding window scrolling as a final fallback.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library and is consumed by this frontend application at runtime.

## Purpose And Scope

The Utils Auto Scroll Ancestors module addresses three related problems:

- A drag should continue scrolling a container when the pointer moves just outside that container's edge.
- A board lane should scroll independently instead of causing adjacent lanes to scroll together.
- A page may use a layout element such as `main` as its real scroller, so registering only the browser window is insufficient.

The public helpers are intentionally small and return cleanup functions. Registration is passive: calling a helper does not immediately scroll anything. The registered scrollers respond only while an active drag approaches an eligible edge.

## Module Architecture

The module is a thin composition layer over Pragmatic Drag and Drop and the local scroll-parent utility. It does not implement drag sensors, pointer tracking, or scrolling physics itself.

```mermaid
flowchart LR
    DragRegion["Dragged Element"] --> AncestorLookup["scrollableAncestorsOf"]
    AncestorLookup --> BothWays["autoScrollBothWays"]
    BothWays --> PragmaticInside["autoScrollForElements"]
    BothWays --> PragmaticOverflow["unsafeOverflowAutoScrollForElements"]
    DragRegion --> Column["autoScrollColumn"]
    Column --> PragmaticInside
    Column --> VerticalOverflow["Vertical Overflow Policy"]
    PageRegion["Page Region"] --> WindowRegistration["autoScrollWindowForElements"]
    AncestorLookup --> Cleanup["Combined Cleanup"]
    WindowRegistration --> Cleanup
```

### Runtime Dependency

The implementation comes from the OpenFrame OSS Library source file [`auto-scroll-ancestors.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/auto-scroll-ancestors.ts). The frontend consumes it through the pinned `@flamingo-stack/openframe-frontend-core` package version recorded for this application.

The module uses these runtime building blocks:

| Building Block | Role |
| --- | --- |
| `autoScrollForElements` | Handles auto-scroll while the drag is within the normal edge band of an element. |
| `unsafeOverflowAutoScrollForElements` | Extends auto-scroll beyond an element's edge according to an overflow policy. |
| `autoScrollWindowForElements` | Registers the browser window as a scroll target. |
| `combine` | Combines registration cleanup functions into one cleanup function. |
| `scrollableAncestorsOf` | Finds the scrollable ancestor chain for a dragged element. |

## Core Components

### `autoScrollBothWays`

`autoScrollBothWays(element: HTMLElement): () => void` registers two behaviors for one scroller:

1. Normal element auto-scroll through `autoScrollForElements`.
2. Overflow auto-scroll through `unsafeOverflowAutoScrollForElements`.

The two registrations are combined into one cleanup function. Normal scrolling covers the area immediately inside the edge; overflow scrolling preserves the behavior after the pointer has already moved outside the container.

The overflow reach is configured by the module-wide `OVERFLOW_REACH` value of `5000` pixels. The value is deliberately large so that a clear drag beyond a container remains an unambiguous request to scroll that container.

The general overflow policy reaches beyond each relevant edge and also includes the perpendicular directions:

| Edge | Overflow Reach |
| --- | --- |
| Top | Top, left, and right |
| Bottom | Bottom, left, and right |
| Left | Left, top, and bottom |
| Right | Right, top, and bottom |

This policy is useful for ordinary containers where movement around the edge should still be treated as intent to scroll.

### `autoScrollColumn`

`autoScrollColumn(element: HTMLElement): () => void` is the lane-specific variant of `autoScrollBothWays`.

It keeps the normal inside-edge behavior, but its overflow policy includes only the vertical direction:

- Top edge: `top: 5000`
- Bottom edge: `bottom: 5000`

The restricted policy prevents a pointer below a row of side-by-side lanes from falling into the overflow region of every lane at once. Only the lane aligned with the pointer should move.

```mermaid
flowchart TD
    Pointer["Pointer Near Lane Edge"] --> InsideBand{{"Inside Edge Band?"}}
    InsideBand -->|"Yes"| NormalScroll["Normal Element Auto Scroll"]
    InsideBand -->|"No"| VerticalReach{{"Within Vertical Reach?"}}
    VerticalReach -->|"Yes"| LaneScroll["Scroll This Lane"]
    VerticalReach -->|"No"| NoLaneScroll["Do Not Scroll This Lane"]
    NormalScroll --> Result["Lane Moves Independently"]
    LaneScroll --> Result
    NoLaneScroll --> Result
```

### `autoScrollAncestors`

`autoScrollAncestors(element: HTMLElement): () => void` registers auto-scroll for a page region in two stages:

1. It calls `scrollableAncestorsOf(element)` to obtain the element's scrollable ancestors.
2. It applies `autoScrollBothWays` to every discovered ancestor.
3. It additionally registers the browser window through `autoScrollWindowForElements`.
4. It combines every cleanup function into one returned cleanup function.

This chain matters because the application's effective page scroller may be a layout element such as `main`, rather than the document. Window registration alone cannot scroll that layout region.

```mermaid
flowchart TD
    Element["Dragged Element"] --> FindAncestors["Find Scrollable Ancestors"]
    FindAncestors --> AncestorOne["Nearest Scrollable Ancestor"]
    FindAncestors --> AncestorTwo["Outer Scrollable Ancestor"]
    FindAncestors --> AncestorMore["Additional Scrollable Ancestors"]
    AncestorOne --> RegisterOne["Register Both-Way Scrolling"]
    AncestorTwo --> RegisterTwo["Register Both-Way Scrolling"]
    AncestorMore --> RegisterMore["Register Both-Way Scrolling"]
    Element --> Window["Register Window Scrolling"]
    RegisterOne --> Combined["Combined Cleanup"]
    RegisterTwo --> Combined
    RegisterMore --> Combined
    Window --> Combined
```

## Registration Lifecycle

The helpers follow a registration-and-cleanup lifecycle rather than an imperative scroll lifecycle.

```mermaid
sequenceDiagram
    participant Region as Page Region
    participant Ancestors as Scrollable Ancestors
    participant AutoScroll as Auto Scroll Registry
    participant Drag as Active Drag
    Region->>Ancestors: Discover scrollable ancestor chain
    Ancestors-->>Region: Return matching elements
    Region->>AutoScroll: Register each ancestor and the window
    AutoScroll-->>Region: Return combined cleanup
    Drag->>AutoScroll: Move near an edge
    AutoScroll->>AutoScroll: Scroll eligible target
    Region->>AutoScroll: Invoke cleanup on unmount or disposal
    AutoScroll-->>Region: Remove registrations
```

A typical integration should:

1. Call `autoScrollAncestors` once for a page region or drag context.
2. Retain the returned cleanup function.
3. Invoke the cleanup when that region is unmounted or no longer participates in dragging.

The registration should not be repeated for every draggable item. Each registration creates an independent auto-scroll entry; registering the same layout scroller from multiple lanes can multiply its scroll speed.

## Data And Control Flow

The following flow describes what happens when a drag approaches a boundary:

```mermaid
flowchart TD
    Start["Drag Moves"] --> Registered["Registered Scrollers Exist"]
    Registered --> Candidate["Determine Candidate Edge"]
    Candidate --> Inside["Normal Inside-Edge Handler"]
    Candidate --> Outside["Overflow Handler"]
    Inside --> Target["Scroll Eligible Element"]
    Outside --> Policy["Apply Overflow Policy"]
    Policy --> General["General Container Reach"]
    Policy --> Vertical["Column Vertical Reach"]
    General --> Target
    Vertical --> Target
    Target --> Continue["Continue Until Drag Leaves Reach or Cleanup Runs"]
```

The module therefore separates concerns as follows:

- Ancestor discovery determines *which* elements can scroll.
- The normal Pragmatic handler determines how to scroll near an element's inner edge.
- The unsafe overflow handler determines whether scrolling remains active outside the edge.
- The column policy narrows the eligible area for side-by-side lanes.
- The combined cleanup controls the lifetime of all registrations.

## Behavioral Invariants

The implementation relies on several invariants that should be preserved when changing it:

- Every public helper returns a cleanup function.
- `autoScrollBothWays` always combines normal and overflow scrolling for the same element.
- `autoScrollColumn` uses the normal handler plus vertical-only overflow reach.
- `autoScrollAncestors` registers all discovered scrollable ancestors and the window.
- Registration is passive and safe to perform once for a page region.
- A shared scroller is registered once per region, not once per draggable or lane.
- The overflow reach remains large enough to cover an intentional drag beyond a container edge.

## Usage Guidance

### Use `autoScrollAncestors` For Nested Page Regions

Use `autoScrollAncestors` when a dragged item may need to scroll any container between itself and the page, including a layout-level scroller. This is the default choice for a page or composite drag region.

### Use `autoScrollBothWays` For One General Scroller

Use `autoScrollBothWays` when the caller already knows the exact scroller to register and the scroller should respond to overflow in multiple directions.

### Use `autoScrollColumn` For Side-By-Side Lanes

Use `autoScrollColumn` for kanban-style or board-style lanes. The vertical-only overflow boundary is essential to avoid simultaneous scrolling across neighboring lanes.

### Manage Cleanup Explicitly

Do not discard the returned cleanup function. Cleanup is needed when the containing page region is removed, when a drag context is replaced, or when registration conditions change.

## Edge Cases And Maintenance Notes

- **No scrollable ancestors:** The helper still registers window scrolling. This is useful when the document itself is scrollable.
- **A non-document page scroller:** Window registration does not replace ancestor registration; the ancestor chain must remain intact.
- **Nested scrollers:** Each discovered ancestor receives its own registration and can respond when the drag reaches its boundary.
- **Adjacent lanes:** Use `autoScrollColumn`, not the general overflow policy, when only one lane should respond.
- **Repeated registration:** Re-registering the same element can cause accelerated scrolling because registrations are independent.
- **Overflow behavior:** The unsafe API is intentionally used here. “Unsafe” means that the pointer may be outside the element whose overflow region is being evaluated; this is required to preserve scrolling after the drag leaves the container.
- **Constant changes:** Reducing `OVERFLOW_REACH` changes the interaction model and may make scrolling stop unexpectedly after the pointer crosses an edge.

## Testing Considerations

Tests and manual verification should cover:

1. A drag near the inside edge of a scrollable element.
2. A drag that moves outside the element while scrolling should continue.
3. A nested layout where the real scroller is `main` or another ancestor rather than the window.
4. A row of lanes where only the lane below the pointer scrolls.
5. Cleanup followed by another drag, confirming that stale registrations do not continue to move content.
6. A page with no scrollable ancestor, confirming that window registration remains harmless.

The most important regression check is to distinguish the two boundary cases: normal edge-band scrolling and overflow scrolling after leaving the container. Both are required for the intended drag experience.

## Summary

Utils Auto Scroll Ancestors provides the registration policy that connects drag interactions to the application's nested scrolling layout. `autoScrollBothWays` adds robust overflow-aware scrolling for a known element, `autoScrollColumn` constrains that behavior for side-by-side board lanes, and `autoScrollAncestors` composes the behavior across the ancestor chain and browser window. Together, these helpers preserve continuous, targeted scrolling without requiring callers to implement pointer tracking or scroll mechanics themselves.

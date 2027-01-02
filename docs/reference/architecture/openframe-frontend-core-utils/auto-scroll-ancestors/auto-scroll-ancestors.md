# Auto Scroll Ancestors

The Auto Scroll Ancestors module provides drag-and-drop auto-scrolling for nested scroll containers and the browser window. It is implemented in the OpenFrame frontend core library and consumed by the web application through the `@flamingo-stack/openframe-frontend-core` artifact.

The module adapts Atlassian Pragmatic Drag and Drop auto-scroll behavior to the application's layout. It registers scrolling both when a dragged item is near a scroller's edge and, when appropriate, after the pointer has moved beyond that edge. It also walks the scrollable ancestor chain because the application's effective page scroller may be a layout container rather than the document itself.

## Source And Ownership

The implementation is supplied by the OpenFrame OSS Library rather than defined directly in this repository:

- **Source file:** [`auto-scroll-ancestors.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/auto-scroll-ancestors.ts)
- **Library artifact:** `@flamingo-stack/openframe-frontend-core`
- **Consumed version:** `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`
- **Runtime role:** frontend utility used by applications in OpenFrame OSS Frontend

The module delegates ancestor discovery to the library's `scrollableAncestorsOf` utility. That utility is the boundary between DOM ancestor discovery and the registration logic documented here.

## Responsibilities

The module has four closely related responsibilities:

1. Define a large overflow reach so dragging beyond an edge continues to express scroll intent.
2. Combine standard in-edge scrolling with unsafe overflow scrolling for an individual element.
3. Narrow overflow reach to the vertical axis for board lanes that sit beside one another.
4. Register scrolling for every scrollable ancestor of a dragged element and for the window.

It does not move elements directly, inspect drag payloads, or manage application state. Pragmatic Drag and Drop owns the active drag lifecycle and invokes the registered scrolling behavior only while a drag is in progress.

## Architecture Overview

```mermaid
flowchart LR
    Caller["Drag region setup"] --> Ancestors["autoScrollAncestors"]
    Caller --> Element["autoScrollBothWays or autoScrollColumn"]
    Ancestors --> Discovery["scrollableAncestorsOf"]
    Discovery --> Scrollers["Scrollable ancestor elements"]
    Ancestors --> Window["Browser window"]
    Element --> Standard["autoScrollForElements"]
    Element --> Overflow["unsafeOverflowAutoScrollForElements"]
    Standard --> Pragmatic["Pragmatic Drag and Drop"]
    Overflow --> Pragmatic
    Window --> WindowScroll["autoScrollWindowForElements"]
    WindowScroll --> Pragmatic
    Scrollers --> Element
```

### Dependency Boundaries

| Dependency | Role in this module |
| --- | --- |
| `@atlaskit/pragmatic-drag-and-drop-auto-scroll/element` | Provides standard auto-scroll for an individual element and window-level auto-scroll. |
| `@atlaskit/pragmatic-drag-and-drop-auto-scroll/unsafe-overflow/element` | Extends element scrolling beyond the element's edge according to an overflow policy. |
| `@atlaskit/pragmatic-drag-and-drop/combine` | Combines multiple registration cleanup functions into one cleanup function. |
| `scrollableAncestorsOf` from `scroll-parent` | Finds the scrollable ancestors that must be registered individually. |

## Public API

### `autoScrollBothWays`

```typescript
function autoScrollBothWays(element: HTMLElement): () => void
```

Registers two behaviors for one element:

- `autoScrollForElements({ element })` handles the normal band just inside the element's edges.
- `unsafeOverflowAutoScrollForElements({ element, getOverflow: overflow })` keeps the element eligible when the pointer has moved beyond an edge.

The returned function cleans up both registrations.

The overflow policy is symmetric. It provides a reach of `5000` pixels in the direction of the relevant edge and also allows reach across the other two axes. This is intentionally generous: once a pointer is past a scroller, the meaningful signal is the direction of the drag rather than precise pointer placement.

### `autoScrollColumn`

```typescript
function autoScrollColumn(element: HTMLElement): () => void
```

Registers the same standard and overflow behaviors as `autoScrollBothWays`, but uses a vertical-only overflow policy:

- top-edge reach contains only `top: 5000`;
- bottom-edge reach contains only `bottom: 5000`.

This policy is designed for adjacent board lanes. A horizontal overflow region around every lane could make one pointer position qualify for several lanes at once. Restricting overflow to the lane's vertical extent keeps the pointer associated with the lane it is actually below or above.

### `autoScrollAncestors`

```typescript
function autoScrollAncestors(element: HTMLElement): () => void
```

Registers `autoScrollBothWays` for every scrollable ancestor returned by `scrollableAncestorsOf(element)`. It then adds a window-level registration through `autoScrollWindowForElements()` and combines all cleanup functions into one returned cleanup function.

This is the page-region entry point. It is intended to be called once for a page region or drag surface, not once for every draggable item or lane.

## Scroll Registration Flow

```mermaid
flowchart TD
    Start["Receive HTMLElement"] --> Find["Find scrollable ancestors"]
    Find --> Each["Register each ancestor"]
    Each --> Inside["Register in-edge scrolling"]
    Each --> Outside["Register overflow scrolling"]
    Inside --> Collect["Collect cleanup functions"]
    Outside --> Collect
    Find --> AddWindow["Register window scrolling"]
    AddWindow --> Collect
    Collect --> Combined["Return combined cleanup"]
    Combined --> Drag["Drag approaches an edge"]
    Drag --> Move["Matching scroller moves"]
```

### Why Ancestor Discovery Matters

Pragmatic Drag and Drop requires each element to opt in explicitly. Registering only the window is insufficient when the application layout uses an internal scroller, such as a `main` region with its own overflow. The ancestor walk ensures that nested panels and the layout scroller can participate in the same drag operation.

The registration is passive. Calling `autoScrollAncestors` does not immediately scroll every ancestor; the registered handlers become active when a drag is near a relevant edge.

## Edge Policies

The module defines two policy factories.

### General Overflow Policy

The general `overflow` policy applies the constant `OVERFLOW_REACH = 5000` to the relevant edge and to both perpendicular axes. For example, a top-edge registration accepts a large region above the top edge and across the element's horizontal span.

This policy supports free-form nested scrolling, where the pointer may leave the element's visible rectangle while the user continues dragging toward that element's boundary.

### Vertical Overflow Policy

The `verticalOverflow` policy applies reach only to the top and bottom edges. It intentionally omits left and right reach.

This policy is appropriate when several scrollers share a horizontal row, such as board columns. Without the restriction, a pointer below the board could fall within the overflow region of several neighboring columns and cause simultaneous scrolling.

## Component Interaction

```mermaid
sequenceDiagram
    participant Setup as Drag region setup
    participant Module as Auto Scroll Ancestors
    participant Parent as Scroll parent utility
    participant Dnd as Pragmatic auto-scroll
    participant Dom as Scrollable elements

    Setup->>Module: Call autoScrollAncestors(element)
    Module->>Parent: Find scrollable ancestors
    Parent-->>Module: Return ancestor elements
    loop Each ancestor
        Module->>Dnd: Register standard element scrolling
        Module->>Dnd: Register overflow element scrolling
    end
    Module->>Dnd: Register window scrolling
    Dnd-->>Module: Return registration cleanups
    Module-->>Setup: Return combined cleanup
    Setup->>Dnd: Keep registration active during drag
    Dnd->>Dom: Scroll matching ancestor near an edge
    Setup->>Module: Invoke cleanup when region unmounts
```

## Usage Patterns

### Page-Level Drag Region

Use `autoScrollAncestors` for a drag surface whose element may be nested inside several scroll containers. Register it once for the region lifecycle and retain the returned cleanup function until that region is removed.

```typescript
const cleanup = autoScrollAncestors(dragRegion)

// Invoke cleanup when the drag region is unmounted or deregistered.
```

The exact lifecycle mechanism depends on the host framework. The important invariant is one registration per page region.

### A Single Free-Form Scroller

Use `autoScrollBothWays` when one known scroller should continue responding after the pointer crosses any of its edges. This is useful for a container that is not being discovered through an ancestor walk or for a deliberately scoped registration.

```typescript
const cleanup = autoScrollBothWays(scrollContainer)
```

### Adjacent Board Lanes

Use `autoScrollColumn` for a lane that stands beside other independently scrollable lanes. Its vertical-only overflow reach avoids cross-lane activation.

```typescript
const cleanup = autoScrollColumn(boardLane)
```

These examples describe the module's registration contract; they do not prescribe a particular component framework or drag-item implementation.

## Registration Invariants

### Register Once Per Region

`autoScrollAncestors` should be registered once per page region. Registering the same layout scroller from several lanes creates several independent registrations. When all are active, the scroller can move multiple times per update, producing accelerated scrolling.

This is especially important for a board: register the board-level region once, and use the column-specific helper only when a lane needs isolated vertical overflow behavior.

### Cleanup Is Part of the Contract

Every public function returns a cleanup function. Hosts should invoke it when the corresponding drag region or element leaves the active lifecycle. Failing to clean up can leave registrations associated with detached or obsolete DOM elements.

### Keep the Element Stable

The registration API accepts an `HTMLElement`, not a selector or a ref object. The caller is responsible for passing a mounted element and for re-registering when the intended scroll region changes.

## Process Behavior

```mermaid
stateDiagram-v2
    [*] --> Unregistered
    Unregistered --> Registered: Setup calls a helper
    Registered --> Idle: Registration is passive
    Idle --> EdgeCandidate: Drag approaches an edge
    EdgeCandidate --> Scrolling: Edge policy matches
    EdgeCandidate --> Idle: No matching edge
    Scrolling --> Scrolling: Drag remains in reach
    Scrolling --> Idle: Drag leaves reach
    Idle --> Unregistered: Cleanup is invoked
    Unregistered --> [*]
```

The module does not own the transition into or out of a drag. It only supplies registrations to the Pragmatic Drag and Drop auto-scroll system, which evaluates edge proximity during the drag.

## Failure Modes And Diagnostics

| Symptom | Likely cause | Diagnostic direction |
| --- | --- | --- |
| Dragging near the screen edge does not scroll the page | Only an internal element was registered, or the window registration is absent | Use `autoScrollAncestors` so the window is registered in addition to discovered ancestors. |
| Dragging outside a container stops scrolling it | Only standard in-edge auto-scroll is registered | Use `autoScrollBothWays` or the ancestor helper, both of which add unsafe overflow scrolling. |
| Several board lanes scroll together | Horizontal overflow reach overlaps neighboring lanes | Use `autoScrollColumn` for lane-level overflow behavior. |
| Scrolling accelerates after repeated setup | The same scroller was registered multiple times | Move registration to the page-region lifecycle and invoke each returned cleanup. |
| A nested panel does not move | It was not identified as scrollable by `scrollableAncestorsOf`, or the wrong element was supplied | Verify the element hierarchy, overflow configuration, and registration target. |

## Testing Considerations

Tests for this module should focus on registration composition and policy selection rather than reimplementing browser scrolling:

- verify that `autoScrollBothWays` registers standard and overflow element scrolling for the supplied element;
- verify that `autoScrollColumn` uses the vertical-only overflow policy;
- verify that `autoScrollAncestors` discovers each scrollable ancestor, registers each one, and also registers the window;
- verify that the returned cleanup invokes all constituent cleanups;
- verify that the intended call site registers a page region once rather than registering a shared ancestor once per draggable item.

Browser or integration tests should additionally cover nested scroll containers, internal layout scrolling, pointer positions beyond an edge, and adjacent board lanes.

## Related Library Context

The module belongs to the utility layer of the OpenFrame frontend core library. The closest library-level collaborators named by the implementation are:

- the `scroll-parent` utility, which supplies `scrollableAncestorsOf`;
- Atlassian Pragmatic Drag and Drop element auto-scroll;
- Atlassian Pragmatic Drag and Drop window auto-scroll;
- Atlassian Pragmatic Drag and Drop's unsafe overflow element auto-scroll.

For implementation details and the authoritative source, see the [OpenFrame OSS Library source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/auto-scroll-ancestors.ts).

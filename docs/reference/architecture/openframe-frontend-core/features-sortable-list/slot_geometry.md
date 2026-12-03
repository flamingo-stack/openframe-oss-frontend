# Slot Geometry

The Slot Geometry module is the pure geometric engine behind vertical sortable-list drag behavior. It captures a list's layout once when a drag begins, converts every later pointer movement into numeric calculations, chooses the slot nearest to the dragged item, and reports the displacement required from the other items.

The implementation is published by the OpenFrame Frontend Core library and consumed by applications in this repository through the pinned `@flamingo-stack/openframe-frontend-core` artifact. The source of truth is [`slot-geometry.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/sortable-list/slot-geometry.ts).

## Purpose and Scope

Slot Geometry isolates sortable-list arithmetic from browser rendering and drag-event orchestration. Its design has four important properties:

- **Single layout read:** `measureSlots` is the only function that accesses the DOM, and it runs at drag start.
- **Stable coordinates:** measurements are relative to the list's own top edge, not to the viewport or document.
- **Deterministic resolution:** `resolveSlot` compares the dragged item's current centre with the resting centre of every possible slot.
- **Predictable displacement:** `shiftFor` describes how far each non-dragged item moves aside for the resolved destination.

This separation prevents a moving card from changing the measurements used to decide its own movement. It also makes the rules straightforward to test without a browser.

## Architecture Overview

The module sits below the sortable-list feature. A drag controller supplies the initial DOM elements and pointer offset, while the module returns geometry and displacement values for rendering or state updates.

```mermaid
flowchart LR
    DragStart["Drag start"] --> Measure["measureSlots"]
    Measure --> Snapshot["DragSlots snapshot"]
    Pointer["Pointer movement"] --> Resolve["resolveSlot"]
    Snapshot --> Resolve
    Resolve --> Destination["Resolved destination"]
    Snapshot --> Shift["shiftFor"]
    Destination --> Shift
    Shift --> Layout["Sortable-list layout"]
    Destination --> Drop["Drop or reorder state"]
```

The module does not own drag state, DOM mutation, animation, persistence, or item identity. It operates on array positions and numeric geometry supplied by its caller.

## Core Data Model

### `DragSlots`

`DragSlots` is the immutable-style measurement record passed between the functions. It contains:

| Field | Type | Meaning |
| --- | --- | --- |
| `tops` | `number[]` | Each item's top edge relative to the list origin. |
| `bottoms` | `number[]` | Each item's bottom edge relative to the list origin. |
| `height` | `number` | Height of the item being dragged. |
| `from` | `number` | Original index of the dragged item. |
| `step` | `number` | The dragged item's height plus the row gap. |

The `tops` and `bottoms` arrays preserve the original layout. They are intentionally not recomputed after other items move.

### `SLOT_STICKINESS`

`SLOT_STICKINESS` is the exported constant `0.25`. It gives the slot currently held by the dragged item a handicap equal to one quarter of `step` when candidates are compared. In practical terms, the current slot retains a dead band around its boundary. Small pointer jitter therefore does not immediately reverse a just-completed move.

## Measurement Phase

### `measureSlots`

```typescript
measureSlots(
  items: readonly HTMLElement[],
  from: number,
  gap: number,
  origin: number,
): DragSlots
```

`measureSlots` maps each element to `getBoundingClientRect()` exactly once per element. It stores the top and bottom edges after subtracting `origin`, then records the dragged item's height and displacement step.

The coordinate conversion is:

```text
relativeTop    = viewportTop    - origin
relativeBottom = viewportBottom - origin
step           = draggedHeight + gap
```

`origin` should be the list's top edge in viewport coordinates at the time of measurement. Because all positions are converted into the list's local frame, scrolling an ancestor during the drag moves the list and pointer together without invalidating the snapshot.

#### Measurement Flow

```mermaid
sequenceDiagram
    participant Controller as Drag controller
    participant DOM as List elements
    participant Geometry as Slot Geometry
    Controller->>DOM: Read bounding rectangles
    DOM-->>Geometry: Top, bottom, and height values
    Geometry->>Geometry: Subtract list origin
    Geometry-->>Controller: Return DragSlots snapshot
```

### Measurement Assumptions

Callers should ensure that:

1. `items` is in the same visual order as the sortable list.
2. `from` identifies an existing item in `items`.
3. `origin` is measured in the same viewport coordinate system as `getBoundingClientRect()`.
4. `gap` represents the layout gap between adjacent rows.
5. The list does not change its item membership during the active drag unless the caller intentionally starts a new measurement cycle.

## Slot Resolution

### Resting Centres

`resolveSlot` uses an internal `restingCentre` calculation to find where the dragged item's centre would rest at each candidate index:

- For a candidate at or above the original index, the dragged item takes over that item's top edge.
- For a candidate below the original index, the dragged item backs up against that item's bottom edge.

The resulting centre is not calculated from a neighbour's centre. This distinction matters when rows have different heights.

Conceptually:

```text
if index <= from:
    restingCentre = tops[index] + draggedHeight / 2
else:
    restingCentre = bottoms[index] - draggedHeight / 2
```

### `resolveSlot`

```typescript
resolveSlot(slots: DragSlots, held: number, offset: number): number
```

The function first computes the dragged item's current centre from its original centre and the drag offset:

```text
currentCentre = tops[from] + height / 2 + offset
```

It then evaluates every slot. The currently held slot starts with an effective distance reduced by `step * SLOT_STICKINESS`. Every other slot uses its ordinary absolute distance. The index with the smallest effective distance is returned.

```mermaid
flowchart TD
    Start["Receive snapshot, held index, and offset"] --> Centre["Compute dragged centre"]
    Centre --> Held["Score currently held slot with stickiness"]
    Held --> Candidates["Compare every other resting centre"]
    Candidates --> Nearest{{"Is candidate closer?"}}
    Nearest -->|"Yes"| Replace["Make candidate the best slot"]
    Nearest -->|"No"| Continue["Keep current best slot"]
    Replace --> More{{"More slots?"}}
    Continue --> More
    More -->|"Yes"| Candidates
    More -->|"No"| Return["Return nearest slot"]
```

This is a nearest-slot algorithm rather than a boundary-crossing algorithm. The list can therefore open when the dragged item's centre is nearer to the next resting position, rather than waiting until the dragged item's full rectangle crosses a neighbour.

### Stickiness and Hysteresis

Without stickiness, a centre exactly near a boundary can alternate between two slots when pointer movement contains small reversals. The current slot's effective distance is reduced by a quarter of the displacement step, creating hysteresis:

1. The current slot remains preferred through a small region around the boundary.
2. A new slot must be meaningfully nearer before it is selected.
3. Once selected, the new slot receives the same protection against immediate reversal.

The constant is deliberately expressed as a fraction of `step`, so the dead band scales with the dragged item's height and row gap.

## Displacement Calculation

### `shiftFor`

```typescript
shiftFor(slots: DragSlots, index: number, to: number): number
```

`shiftFor` returns the translation for the item currently at `index` while the dragged item is aimed at destination `to`:

| Condition | Returned shift |
| --- | ---: |
| `index === from` | `0` |
| `from < index <= to` | `-step` |
| `to <= index < from` | `step` |
| Otherwise | `0` |

The dragged item itself is never shifted by this function. Items between the original and destination positions move one `step` in the direction that makes room.

```mermaid
flowchart TD
    Input["Item index, original index, and destination"] --> Origin{{"Is item the dragged item?"}}
    Origin -->|"Yes"| Zero["Return 0"]
    Origin -->|"No"| Down{{"Moved toward a later index?"}}
    Down -->|"Yes, from < index <= to"| UpSpace["Return -step"]
    Down -->|"No"| Up{{"Moved toward an earlier index?"}}
    Up -->|"Yes, to <= index < from"| DownSpace["Return step"]
    Up -->|"No"| Still["Return 0"]
```

### Example

Suppose the dragged item starts at index `1` and resolves to index `4`. The items at indices `2`, `3`, and `4` each receive `-step`; the dragged item and all other items receive `0`. If the item instead moves from index `4` to index `1`, the items at indices `1`, `2`, and `3` each receive `step`.

The calculation is based on index ranges, so it remains constant-time for each item and does not mutate the snapshot.

## End-to-End Drag Lifecycle

```mermaid
sequenceDiagram
    participant User as User
    participant Sortable as Sortable list
    participant Geometry as Slot Geometry
    User->>Sortable: Begin dragging item
    Sortable->>Geometry: measureSlots(items, from, gap, origin)
    Geometry-->>Sortable: Stable DragSlots snapshot
    loop Pointer updates
        User->>Sortable: Move pointer
        Sortable->>Geometry: resolveSlot(snapshot, held, offset)
        Geometry-->>Sortable: Destination index
        Sortable->>Geometry: shiftFor(snapshot, each index, destination)
        Geometry-->>Sortable: Per-item translation
        Sortable-->>User: Render displaced rows
    end
    User->>Sortable: Release item
    Sortable->>Sortable: Commit or cancel reorder
```

The loop performs numeric work only. No layout reads occur during pointer updates, and the module does not decide whether a release commits the reorder.

## Complexity and Performance

Let `n` be the number of list items:

- `measureSlots` performs `n` DOM rectangle reads and creates arrays of length `n`, so its measurement work is `O(n)`.
- `resolveSlot` evaluates each candidate once, so each call is `O(n)` with `O(1)` additional working memory.
- `shiftFor` performs a fixed number of comparisons, so each call is `O(1)`.

The important performance boundary is that the potentially expensive DOM measurement happens once per drag, while pointer updates use the stored numeric snapshot.

## Integration Guidance

A sortable-list integration should generally follow this order:

1. Identify the dragged item's original index.
2. Measure the list origin and row gap.
3. Call `measureSlots` once at drag start.
4. Maintain the currently held slot in the drag controller.
5. On each movement, call `resolveSlot` with the unchanged snapshot and current offset.
6. Apply `shiftFor` to each row for the returned destination.
7. On release, use the held or resolved index to update application state.
8. Discard the snapshot when the drag ends or the list's membership changes.

The caller owns the mapping between array indices and item IDs. The module does not reorder arrays, render transforms, or validate item identity.

## Edge Cases and Invariants

- The original slot always returns a shift of `0` for its own index.
- A destination equal to `from` produces no displaced range.
- Moving downward displaces only the contiguous range after `from` through `to`.
- Moving upward displaces only the contiguous range from `to` through the item before `from`.
- A zero gap is valid; `step` then equals the dragged item's height.
- Mixed row heights are supported because candidate positions use the relevant top or bottom edge rather than assuming a uniform row size.
- The algorithm assumes that the arrays in `DragSlots` are aligned and that `from` is a valid index. Those are caller-established preconditions rather than conditions checked by the module.
- A snapshot is intentionally stale with respect to later layout changes. This is a feature during a drag: animated displacement cannot feed back into slot resolution.

## Testing Strategy

Because the resolution and displacement logic is pure, tests can construct `DragSlots` directly and cover behavior without mounting a list. Useful cases include:

- A uniform-height list with equal gaps.
- Mixed-height rows above and below the original index.
- Offsets before, at, and after a nearest-slot midpoint.
- Jitter near a boundary to verify `SLOT_STICKINESS` prevents immediate reversal.
- Moves from an earlier index to a later index and the reverse.
- The original index, first index, and last index.
- A zero-gap list.
- A single-item list.

`measureSlots` can be tested separately with mocked `getBoundingClientRect()` results to verify coordinate normalization and `step` calculation.

## Source and Ownership

Slot Geometry is implemented in the OpenFrame Frontend Core dependency rather than in the application repository. For implementation details and changes, consult [`slot-geometry.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/sortable-list/slot-geometry.ts) in the OpenFrame OSS Library.

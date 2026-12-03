# Slot Geometry

The Slot Geometry sub-module is the pure arithmetic layer for vertical sorting. It is implemented in `slot-geometry.ts` in the OpenFrame OSS Library.

## Responsibilities

- `DragSlots` stores the original top and bottom edges, dragged-item height, source index, and displacement step.
- `measureSlots` performs the only DOM reads, normalizing `getBoundingClientRect()` values to the list's local top edge.
- `resolveSlot` calculates the dragged item's centre and selects the nearest resting slot, using `SLOT_STICKINESS` to prevent boundary jitter.
- `shiftFor` returns `-step`, `step`, or `0` for rows that must move aside.

## Geometry Model

```mermaid
flowchart LR
    Measure["measureSlots"] --> Snapshot["DragSlots snapshot"]
    Pointer["Pointer offset"] --> Resolve["resolveSlot"]
    Snapshot --> Resolve
    Resolve --> Destination["Destination index"]
    Snapshot --> Shift["shiftFor"]
    Destination --> Shift
    Shift --> Transforms["Row transforms"]
```

The snapshot is deliberately stable throughout a drag. The dragged item's current centre is its original centre plus the pointer offset. Candidate resting centres use the candidate top edge for positions at or above the source and the candidate bottom edge for positions below it, which supports mixed row heights.

## Stickiness and Displacement

`SLOT_STICKINESS` is `0.25`. The held slot receives a quarter-step distance advantage, creating hysteresis around slot boundaries. This prevents small pointer reversals from making the list oscillate.

For a move from `from` to `to`, rows crossed while moving later shift by `-step`; rows crossed while moving earlier shift by `step`. The dragged row itself always receives `0` from `shiftFor`.

## Performance and Testing

Measurement is `O(n)` and occurs once per drag. Slot resolution is `O(n)` per pointer update, while each displacement calculation is `O(1)`. Since resolution and displacement are pure, tests can cover mixed heights, zero gaps, boundary jitter, first and last positions, and reverse moves without mounting a browser UI.

Source: [slot-geometry.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/sortable-list/slot-geometry.ts)

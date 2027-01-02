# Openframe Limit Refill Hooks

The Openframe Limit Refill Hooks module restores attachment uploads that were previously refused by file or chat limits when capacity becomes available. It is a React hook adapter from the OpenFrame attachment tray to the pure refill and tray-update utilities in the OpenFrame frontend library.

The module is implemented by `useOpenFrameLimitRefill` and its `OpenFrameLimitRefillOptions` contract in the shared OpenFrame frontend library. The consuming application supplies the tray state, current limits, upload scheduling, preview creation, and serialized execution boundary.

## Purpose and Scope

A file can remain in the attachment tray after a pick is refused because the message or chat has reached a configured limit. Later, an upload can finish or an attachment can otherwise leave the counted set. The caller represents that possible capacity change by incrementing `freed`.

On each later `freed` value, the hook:

1. Finds tray entries still marked `limitRefused`.
2. Calculates current staged and sent counts.
3. Determines which refused files fit under the latest message and chat limits, in tray order.
4. Clears the refusal state for admitted entries.
5. Commits the tray transition.
6. Enqueues admitted files for upload as if they had just been picked.

The hook does not decide limits itself. It delegates admission and tray transformation to pure utilities, while coordinating React lifecycle, current refs, and upload sequencing.

## Source And Ownership

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by this application:

[Source: use-openframe-limit-refill.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-openframe-limit-refill.ts)

The module belongs to the chat attachment flow. Its neighboring responsibilities are represented by the attachment profile and tray utilities imported by the implementation:

- Attachment profiles provide the latest `maxFilesPerMessage` and `maxFilesPerChat` limits.
- Attachment tray utilities count staged and chat-held files, select files that fit, and apply the resulting tray update.
- Attachment upload orchestration signals that capacity may have freed and accepts admitted files through `enqueue`.

Those supporting modules are not duplicated here because this module only consumes their contracts.

## Architecture Overview

```mermaid
flowchart LR
    Caller["Chat attachment flow"] --> Hook["useOpenFrameLimitRefill"]
    Caller --> Freed["freed counter"]
    Freed --> Hook
    Hook --> Snapshot["Current refs and tray snapshot"]
    Snapshot --> Counts["Count staged and sent files"]
    Counts --> Decision["openFrameLimitRefills"]
    Decision --> Apply["applyOpenFrameLimitRefill"]
    Apply --> Commit["commit tray change"]
    Decision --> Admit["Admitted files"]
    Admit --> Preview["makePreview"]
    Admit --> Enqueue["enqueue upload"]
    Enqueue --> Uploads["Attachment upload flow"]
```

The hook is intentionally narrow. It coordinates state that must remain current without owning the tray store, upload implementation, or limit policy.

## Public Contract

### OpenFrameLimitRefillOptions

`OpenFrameLimitRefillOptions` supplies the mutable inputs and callbacks required to perform a refill.

| Field | Role |
| --- | --- |
| `entries` | Ref to a map of tray IDs to `OpenFrameTrayEntry` values. A waiting file is identified by `entry.limitRefused`. |
| `itemsRef` | Ref to the tray items as of the last change. The hook uses this snapshot for staged counts and refill selection. |
| `runInLine` | Serializes the refill after the pick operation before it. This prevents a pick check and a refill from consuming the same capacity concurrently. |
| `mounted` | Ref indicating whether the consuming component is still mounted. |
| `latest` | Ref containing the latest attachment profile, chat attachment IDs, and chat tally. |
| `uncountedIds` | Function returning thread file IDs excluded from the chat count. |
| `commit` | Applies a functional tray update to the current immutable item list. |
| `makePreview` | Creates a local preview URL for accepted images. It returns no preview for unsupported types. |
| `enqueue` | Schedules an admitted file for upload using the same path as a newly picked file. |

The hook itself receives `freed`, a number that changes whenever the caller believes a slot may have become available.

## Refill Lifecycle

The hook creates a memoized `refill` callback and installs an effect that invokes it only when `freed` differs from the last handled value. The first value is normally zero, so the hook does not refill on initial mount.

```mermaid
sequenceDiagram
    participant Upload as Upload flow
    participant Caller as Chat attachment caller
    participant Hook as useOpenFrameLimitRefill
    participant Utils as Tray limit utilities
    participant Tray as Tray state

    Upload->>Caller: A slot may have freed
    Caller->>Hook: Increment freed
    Hook->>Hook: Compare freed with handled ref
    Hook->>Caller: runInLine(refill)
    Hook->>Hook: Verify mounted
    Hook->>Hook: Collect limit-refused entries
    Hook->>Utils: Count staged and sent files
    Hook->>Utils: Select files that fit
    Utils-->>Hook: fit and remaining results
    Hook->>Hook: Clear refusal and build previews
    Hook->>Utils: Apply tray refill
    Utils-->>Hook: Updated tray items
    Hook->>Tray: commit updated items
    Hook->>Upload: enqueue each admitted ID
```

### Trigger And De-duplication

The effect maintains `handled` with `useRef(0)`:

- If the incoming `freed` value equals `handled.current`, no work is performed.
- Otherwise, the value is recorded before the refill is scheduled.
- A changed callback dependency creates a new refill function, but the effect does not run an additional refill unless `freed` also changes.

This prevents an options change from replaying the last capacity event.

## Detailed Processing

### 1. Serialize The Refill

The hook passes its work to `runInLine`. This is a required ordering boundary. A refill must run after the pick operation immediately before it, and the two operations must not claim the same slot.

The callback may be synchronous or asynchronous from the caller's perspective, but the refill body itself performs synchronous reads and writes through the supplied callbacks.

### 2. Stop After Unmount

The first operation inside the serialized callback checks `mounted.current`. If the component has unmounted, the hook returns without reading the tray, committing state, or enqueueing uploads.

This protects against post-unmount work caused by a delayed capacity signal.

### 3. Find Refused Entries

The hook scans `entries.current` and collects IDs whose entry has a truthy `limitRefused` value. Entries that are not currently refused are ignored.

If no refused entries exist, the refill ends without calculating counts or committing a no-op update.

### 4. Calculate Current Capacity

The latest profile, chat attachment IDs, and tally are read from `latest.current`.

The hook computes:

- `staged`: the number of files currently staged in `itemsRef.current`, using `openFrameStagedCount`.
- `sent`: the number of chat-held files that count toward the chat limit, using `openFrameChatFileCount(chatAttachmentIds, uncountedIds(), tally)`.
- `message` capacity: `profile.maxFilesPerMessage - staged`.
- `chat` capacity: `profile.maxFilesPerChat - sent - staged`.

The staged files are subtracted from both limits because the refill is evaluating tray files that would become staged or admitted in the same operation.

### 5. Select Files In Tray Order

`openFrameLimitRefills` receives the current items, refused IDs, and the two remaining capacities. It returns a result with at least:

- `fit`: refused IDs that can be admitted now.
- The remaining refused entries, which retain the limit state applied by the pure utility.

The selection is deliberately delegated to the utility so the hook does not duplicate ordering or limit policy. The implementation comment specifies that the first eligible files in tray order are treated as if they were just picked.

### 6. Admit Files And Build Previews

For every ID in `found.fit`, the hook looks up the current tray entry. An entry without a `mediaType` is skipped.

For an admitted entry with a media type, the hook:

1. Clears `entry.limitRefused`.
2. Adds the ID to an `admitted` map.
3. Stores its media type.
4. Stores the result of `makePreview(entry.file, entry.mediaType)` as `thumbnailUrl` when a preview is available.

The local preview is created only for accepted image-like content according to the caller's `makePreview` implementation. The refill hook does not determine media support itself.

### 7. Commit And Enqueue

The hook calls `commit` with a functional update that applies `applyOpenFrameLimitRefill(prev, found, admitted)`. This lets the tray utility update admitted and still-refused items against the latest state supplied to `commit`.

After the commit callback is submitted, the hook iterates over `admitted.keys()` and calls `enqueue` for each ID. Enqueueing occurs only for files that were both selected by the limit utility and found with a media type.

## State And Data Flow

```mermaid
flowchart TD
    Event["Capacity may have freed"] --> Counter["freed changes"]
    Counter --> Guard["freed differs from handled"]
    Guard -->|"No"| Idle["No refill"]
    Guard -->|"Yes"| Inline["runInLine"]
    Inline --> Mounted{{"Mounted?"}}
    Mounted -->|"No"| Stop["Stop"]
    Mounted -->|"Yes"| Refused["Collect limit-refused IDs"]
    Refused --> Empty{{"Any refused IDs?"}}
    Empty -->|"No"| Idle
    Empty -->|"Yes"| Snapshot["Read latest refs"]
    Snapshot --> Capacity["Calculate message and chat capacity"]
    Capacity --> Fit["Select fit in tray order"]
    Fit --> Entries["Clear refusal for admitted entries"]
    Entries --> Commit["Commit applied tray change"]
    Entries --> Queue["Enqueue admitted uploads"]
```

The principal mutable sources are refs rather than render-time values. This is important because the capacity event may be processed after the render that installed the hook, while the latest tray and limit state must still be used.

## Invariants And Ordering Guarantees

### Capacity Is Evaluated At Refill Time

The hook reads `entries.current`, `itemsRef.current`, and `latest.current` inside the serialized callback. It does not capture their values when the callback is created. This avoids making an admission decision from stale render data.

### A Refused File Is Not Enqueued Before Admission

Only IDs in `admitted` are passed to `enqueue`. Files that remain over the message or chat limit are left for a later `freed` event.

### Admission And Refusal Updates Are Applied Together

The tray transition is delegated to `applyOpenFrameLimitRefill` in one functional `commit`. This keeps the selected and unselected results from `openFrameLimitRefills` aligned with the item update.

### Preview Creation Is Best Effort

A missing preview does not prevent admission. The admitted map records the media type and includes a thumbnail only when `makePreview` returns one.

### Upload Scheduling Follows Tray Admission

The hook updates refusal markers and submits the tray change before calling `enqueue`. The upload scheduler therefore receives only files that have passed the refill decision.

### Capacity Events Are Monotonic By Caller Convention

The hook only compares numeric values. The caller is responsible for incrementing `freed` when a slot may have freed and for not reusing an already-handled value as a new event.

## Dependency Boundaries

```mermaid
classDiagram
    class OpenFrameLimitRefillOptions {
        +entries
        +itemsRef
        +runInLine
        +mounted
        +latest
        +uncountedIds()
        +commit(change)
        +makePreview(file, mediaType)
        +enqueue(id)
    }
    class useOpenFrameLimitRefill {
        +useOpenFrameLimitRefill(freed, options)
    }
    class TrayLimitUtilities {
        +openFrameStagedCount(items)
        +openFrameChatFileCount(ids, uncounted, tally)
        +openFrameLimitRefills(items, holding, limits)
        +applyOpenFrameLimitRefill(items, found, admitted)
    }
    class AttachmentFlow {
        +increment freed
        +provide latest refs
        +commit tray
        +enqueue upload
    }
    OpenFrameLimitRefillOptions <.. useOpenFrameLimitRefill : accepts
    useOpenFrameLimitRefill --> TrayLimitUtilities : delegates policy
    AttachmentFlow --> useOpenFrameLimitRefill : supplies callbacks
```

The module does not own:

- The attachment tray data structure.
- Limit configuration or server-side policy.
- Chat attachment counting semantics.
- Upload transport, retry behavior, or completion handling.
- Preview URL lifetime management.
- The event that increments `freed`.

Changes to those responsibilities should be made in their owning modules or supplied callbacks rather than by expanding this hook.

## Usage Pattern

A consumer should keep the required mutable snapshots current and bump `freed` when an upload completion, removal, or equivalent event may release capacity. The exact component and state store are outside this module's source contract.

```typescript
const [freed, setFreed] = useState(0);

useOpenFrameLimitRefill(freed, {
  entries: entriesRef,
  itemsRef,
  runInLine,
  mounted,
  latest,
  uncountedIds,
  commit,
  makePreview,
  enqueue,
});
```

The example shows the shape of the integration only. The refs and callbacks must use the attachment flow's established state and scheduling implementations.

## Failure And Edge Cases

| Condition | Behavior |
| --- | --- |
| Component is unmounted | The serialized refill returns immediately. |
| No entries are marked `limitRefused` | No counts, commit, preview creation, or enqueue calls occur. |
| No file currently fits | The utility result is applied, but the admitted map is empty and no upload is enqueued. |
| A selected ID has no current entry | That ID is skipped while other selected IDs continue to be processed. |
| A selected entry has no `mediaType` | It is not admitted or enqueued by this hook. |
| `makePreview` returns `undefined` | The file is still admitted without a thumbnail URL. |
| Capacity is still insufficient | The utility leaves the remaining files subject to the current limit decision for a future event. |
| Refill callback dependencies change without a new `freed` value | The effect does not run an additional refill. |

The hook assumes that the supplied refs and callbacks obey their contracts. In particular, it assumes that `latest.current` describes the same logical chat and that `commit` can safely apply a functional update.

## Testing Considerations

Tests for this module should focus on coordination and lifecycle behavior, while the pure limit calculations remain covered by the tray utility tests.

Recommended scenarios include:

1. A `freed` change admits the first refused file in tray order.
2. Multiple refused files are admitted only up to both message and chat capacity.
3. A refused file that does not fit remains unqueued.
4. `runInLine` receives the refill callback and controls ordering.
5. The callback performs no work when `mounted.current` is false.
6. An empty refused set produces no commit.
7. An entry without a media type is not admitted or enqueued.
8. An accepted image receives the preview returned by `makePreview`.
9. A non-previewable file is admitted without a thumbnail URL.
10. `enqueue` is called once for each admitted ID after the commit is submitted.
11. Re-rendering with changed options but the same `freed` value does not trigger another refill.
12. A second distinct `freed` value causes the hook to re-evaluate current refs rather than stale captured values.

## Maintenance Notes

When modifying this module:

- Preserve `runInLine`; removing it can allow a pick and refill to claim the same capacity.
- Keep the mounted guard inside the serialized callback, where delayed work can actually execute.
- Read mutable snapshots inside the callback so delayed refills use current state.
- Keep limit policy in `openFrameLimitRefills` and tray mutation in `applyOpenFrameLimitRefill`.
- Preserve the distinction between admitted files and files merely considered by the utility.
- Update the `freed` contract if callers need a different event model, because the hook intentionally does not infer capacity changes itself.

## Summary

Openframe Limit Refill Hooks is the lifecycle and scheduling layer for retrying attachment files refused by current limits. It reacts to explicit capacity-change events, evaluates the latest chat and tray state, delegates admission to pure utilities, commits a consistent tray update, and resumes uploads for files that now fit. Its small boundary keeps React concerns separate from attachment counting and limit policy while providing the ordering and unmount protections required by the chat upload flow.

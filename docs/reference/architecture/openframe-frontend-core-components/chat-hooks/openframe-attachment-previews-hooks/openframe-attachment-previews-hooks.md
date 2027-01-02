# Openframe Attachment Previews Hooks

## Overview

The Openframe Attachment Previews Hooks module resolves short-lived preview URLs for sent image attachments that do not already contain a `thumbnailUrl` or `previewUrl`. It is implemented in the OpenFrame frontend core library and executed by this repository's web application.

The module combines a React hook with a process-wide, attachment-ID-keyed external store. The store coordinates requests across mounted chat threads, reuses fresh URLs, renews stale URLs before lightbox navigation, and distinguishes recoverable image-load failures from terminal failures.

Source implementation: [use-openframe-attachment-previews.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-openframe-attachment-previews.ts)

## Module Placement

The module belongs to the chat hooks area of the `@flamingo-stack/openframe-frontend-core` package. The OpenFrame frontend consumes that package at the pinned preview-package URL recorded for this application. The hook is used by chat attachment presentation code, while the host application supplies the resolver that knows how to obtain a preview URL.

```mermaid
flowchart LR
    ChatThread["Chat Thread"] --> AttachmentView["Attachment Presentation"]
    AttachmentView --> PreviewHook["useOpenFrameAttachmentPreviews"]
    PreviewHook --> PreviewStore["Shared Preview Store"]
    PreviewStore --> HostResolver["Host Preview Resolver"]
    HostResolver --> PreviewStore
    PreviewStore --> AttachmentView
    AttachmentView --> Lightbox["Lightbox Viewer"]
```

The module does not upload files, poll upload status, or create attachment records. Those responsibilities belong to neighboring attachment features. This module starts after the application has an attachment identity and needs a displayable image address.

## Responsibilities And Boundaries

### Responsibilities

- Identify attachments that require host-provided preview resolution.
- Keep one shared entry per attachment ID.
- Share an in-flight resolution request between all consumers of the same attachment.
- Reuse a successfully resolved address for ten minutes of wall-clock time.
- Preserve a stale URL for thumbnails that are already displaying it.
- Renew stale URLs before a lightbox opens or advances to an attachment.
- Retry when an image fails to load, with different behavior for stale and fresh URLs.
- Expose stable React snapshots through `useSyncExternalStore`.
- Keep server-rendered snapshots pending and let the client resolve previews after hydration.

### Non-Responsibilities

- Generating or storing permanent attachment URLs.
- Uploading attachment bytes.
- Determining whether an attachment is an image.
- Rendering thumbnails, file fallbacks, or the lightbox itself.
- Refreshing URLs on a timer while an attachment is unused.
- Returning stale URLs to the lightbox.

## Public API

### `OPENFRAME_ATTACHMENT_PREVIEW_TTL_MS`

The freshness interval for a resolved preview address. Its value is `10 * 60_000`, or ten minutes. The backend links are described as living for up to fifteen minutes, so the client renews before that backend lifetime is reached.

Freshness is measured with `Date.now()`. This is intentional: browser timers can pause while a device sleeps, but the URL's lifetime continues to elapse.

### `OpenFrameAttachmentPreview`

The public state union represents the state held for one attachment ID:

| State | Meaning | Consumer behavior |
| --- | --- | --- |
| `pending` | A resolver request has not completed yet, or no usable URL has been returned. | Show a loading or neutral attachment state. |
| `ready` | A preview URL is available. | Draw the URL in a thumbnail or lightbox when it is fresh. |
| `ready` with `renewal: 'asking'` | A prior URL remains usable for thumbnails while a replacement URL is being requested. | Keep thumbnails on the current URL; do not give it to the lightbox. |
| `ready` with `renewal: 'failed'` | Renewal did not produce a usable replacement, but the existing URL can remain visible for thumbnails. | Keep the thumbnail visible and prevent lightbox use of the stale URL. |
| `failed` | Resolution or retry has failed terminally for the current lifecycle. | Render the attachment as a file or other fallback. |

### `useOpenFrameAttachmentPreviews`

```typescript
useOpenFrameAttachmentPreviews(
  attachments: readonly OpenFrameMessageAttachment[],
  resolve: ((attachment: OpenFrameMessageAttachment) => Promise<string>) | undefined,
): ReadonlyMap<string, OpenFrameAttachmentPreview>
```

The hook accepts the attachments shown by a thread and an optional resolver. It returns a read-only map keyed by attachment ID.

Important behavior:

- When `resolve` is absent, the hook returns an empty map and makes no requests.
- The hook tracks IDs rather than attachment object identity. Re-reading attachment objects does not release and reacquire entries.
- The resolver is captured through a ref so a later retry uses the newest resolver without changing the mounted-ID lifecycle.
- Only the IDs present in the input are included in the encoded snapshot.
- Server rendering uses a pending snapshot because preview resolution is client-owned.

### `viewOpenFrameAttachmentPreview`

```typescript
viewOpenFrameAttachmentPreview(id: string): void
```

Call this from the user interaction that is about to open an image or move the lightbox to an image. If the stored address is stale, the function begins renewal before the lightbox renders. Fresh addresses and entries already renewing are left unchanged.

### `retryOpenFrameAttachmentPreview`

```typescript
retryOpenFrameAttachmentPreview(id: string, failedUrl: string): void
```

Call this when an image element fails to load. The URL argument prevents a late failure from affecting a newer URL. A stale URL is renewed on each failure. A fresh URL receives one retry; a second failure for that fresh address transitions the entry to `failed`.

## Architecture

The implementation has four layers:

1. **Public React layer** — subscribes to the store and returns a decoded map.
2. **Entry store** — keeps one `Entry` per attachment ID and tracks references, URL age, retry state, and timers.
3. **Resolution layer** — calls the host resolver and settles entries for initial requests or renewals.
4. **Consumer event layer** — exposes explicit lightbox-renewal and image-load-retry events.

```mermaid
flowchart TD
    Inputs["Attachments And Resolver"] --> Hook["useOpenFrameAttachmentPreviews"]
    Hook --> Snapshot["useSyncExternalStore Snapshot"]
    Snapshot --> Decode["Decode Snapshot To Readonly Map"]
    Hook --> Acquire["Acquire IDs On Mount"]
    Acquire --> Store["Entries Map By Attachment ID"]
    Store --> Ask["Initial Ask"]
    Store --> Renew["Renew Stale Or Failed URL"]
    ViewEvent["Lightbox View Event"] --> ViewAPI["viewOpenFrameAttachmentPreview"]
    ViewAPI --> Renew
    LoadEvent["Image Load Failure"] --> RetryAPI["retryOpenFrameAttachmentPreview"]
    RetryAPI --> Renew
    Ask --> Settle["Settle Entry And Notify"]
    Renew --> Settle
    Settle --> Snapshot
```

### Shared Entry Model

Each entry stores:

- `state`: the public preview state.
- `load`: the current resolver callback.
- `refs`: the number of mounted consumers showing the attachment.
- `resolvedAt`: the wall-clock time of the latest non-renewal URL resolution.
- `retried`: whether the current fresh URL has already had its permitted retry.
- `failedUrl`: the URL associated with the latest image-load failure.
- `timer`: a cleanup timer used only to discard an unused entry after its fresh URL becomes stale.

The store is module-scoped, so separate thread mounts share entries and in-flight work. A request is not duplicated merely because an image appears twice or a thread remounts.

## Preview State Lifecycle

```mermaid
stateDiagram-v2
    [*] --> pending
    pending --> ready: resolver returns URL
    pending --> failed: resolver rejects or returns empty URL
    ready --> readyAsking: stale view or load failure requests renewal
    readyAsking --> ready: new URL returned
    readyAsking --> readyFailed: no replacement URL and thumbnail may remain
    readyAsking --> failed: failed URL cannot be replaced
    readyFailed --> readyAsking: next explicit view or load failure
    ready --> failed: fresh URL fails after allowed retry
    failed --> pending: next mount creates a new entry
```

`readyAsking` and `readyFailed` are diagram labels for the `ready` state with `renewal: 'asking'` and `renewal: 'failed'`, respectively. They are not additional TypeScript status values.

## Initial Resolution Flow

An initial request is made only when all of the following are true:

- A resolver was provided.
- The attachment ID is present in the hook input.
- No reusable entry already exists for that ID.
- The entry is acquired by at least one mounted consumer.

The request is wrapped in `Promise.resolve().then(...)`, which normalizes synchronous throws and rejected promises into the same failure path.

```mermaid
flowchart TD
    Mount["Thread Mounts"] --> HasResolver{{"Resolver Provided?"}}
    HasResolver -->|"No"| Empty["Return Empty Map"]
    HasResolver -->|"Yes"| Existing{{"Reusable Entry Exists?"}}
    Existing -->|"Yes"| Reuse["Increment Reference Count"]
    Existing -->|"No"| Create["Create Pending Entry"]
    Create --> Ask["Call Host Resolver"]
    Ask --> Answer{{"Nonempty URL?"}}
    Answer -->|"Yes"| Ready["Set Ready And Record resolvedAt"]
    Answer -->|"No"| Failed["Set Failed"]
    Ask --> Rejected["Reject Or Throw"]
    Rejected --> Failed
    Ready --> Notify["Notify Subscribers"]
    Failed --> Notify
```

An entry with a fresh address is reused even when no thread currently references it. An entry that is stale and unused is discarded before a new mount acquires it. An entry with a renewal in flight is retained so its eventual answer is not lost when all current consumers temporarily unmount.

## Freshness And Cleanup

A URL is stale when:

```text
Date.now() - resolvedAt >= OPENFRAME_ATTACHMENT_PREVIEW_TTL_MS
```

The store does not proactively request a replacement when the TTL expires. Instead, expiry changes what a later event is allowed to do:

- A thumbnail can continue drawing the URL it already loaded.
- A new mount can request a new URL when no consumer is holding the stale entry.
- A lightbox view must renew before using the URL.
- An image-load failure triggers renewal.

After a successful non-renewal resolution, the store schedules cleanup at the TTL boundary. The timer removes the entry only if no consumer references it and it is still a non-renewing ready entry. This timer is cleanup, not a background refresh mechanism.

## Lightbox Safety

`viewOpenFrameAttachmentPreview` protects the lightbox from expired links. It checks that the entry is ready, not already renewing, and stale. It then changes the state to `ready` with `renewal: 'asking'` while retaining the old URL for thumbnail consumers.

The lightbox integration should treat an entry in either renewal state as unavailable for opening. The lightbox can render its container while the renewal is pending, but it must wait for a fresh `ready` state without a renewal marker before loading the image.

```mermaid
sequenceDiagram
    participant User as User
    participant Lightbox as Lightbox
    participant Hook as Preview Hook
    participant Store as Shared Store
    participant Host as Host Resolver

    User->>Lightbox: Open or advance to attachment
    Lightbox->>Hook: viewOpenFrameAttachmentPreview(id)
    Hook->>Store: Check freshness
    alt Address is fresh
        Store-->>Hook: No action
        Hook-->>Lightbox: Existing ready address may be used
    else Address is stale
        Store->>Store: Mark renewal as asking
        Store->>Host: Request replacement URL
        Store-->>Lightbox: Keep box visible, do not use stale URL
        alt Replacement succeeds
            Host-->>Store: Fresh URL
            Store->>Store: Set ready and notify
            Store-->>Lightbox: Fresh address becomes available
        else Replacement fails
            Host-->>Store: Rejection or empty result
            Store->>Store: Mark renewal as failed
            Store-->>Lightbox: Keep stale address unavailable
        end
    end
```

## Image-Load Retry Behavior

The image element should report its failed URL to `retryOpenFrameAttachmentPreview`. The function first verifies that the failure belongs to the currently stored URL. This avoids a late error from an older `<img>` instance changing the state of a newer preview.

### Stale URL

A stale URL is renewed every time the current image fails. The retry flag is reset for each stale renewal because the failure indicates that the link may have lapsed while a thread remained open.

### Fresh URL

A fresh URL is retried once. If the same fresh address fails again, the entry becomes `failed`. If the resolver returns the same failed URL during renewal, the renewal is treated as unsuccessful. A renewal can preserve the old URL for thumbnails as `renewal: 'failed'` when the image had not already failed at that URL; when it had failed, the entry becomes terminally failed for its current lifecycle.

```mermaid
flowchart TD
    LoadFailure["Image Fails To Load"] --> Matches{{"Failure Matches Current URL?"}}
    Matches -->|"No"| Ignore["Ignore Late Failure"]
    Matches -->|"Yes"| Renewing{{"Renewal Already Asking?"}}
    Renewing -->|"Yes"| Wait["Wait For In-Flight Answer"]
    Renewing -->|"No"| Stale{{"Current URL Stale?"}}
    Stale -->|"Yes"| RenewStale["Renew And Reset Retry State"]
    Stale -->|"No"| Retried{{"Fresh URL Already Retried?"}}
    Retried -->|"No"| RenewFresh["Renew Once"]
    Retried -->|"Yes"| Terminal["Set Failed"]
    RenewStale --> Result{{"New URL?"}}
    RenewFresh --> Result
    Result -->|"Yes"| NewReady["Set Ready With New URL"]
    Result -->|"No"| RenewalFailed["Keep Thumbnail Or Set Failed"]
```

## Subscription And Snapshot Design

The store uses `useSyncExternalStore` rather than component-local state because multiple independent consumers must observe the same entry transitions consistently.

- `listeners` contains active React store subscribers.
- `notify` copies the listener set before invoking callbacks, so notification is not disrupted by listener changes.
- `encode` serializes only the requested IDs and their meaningful state fields.
- The serialized string is used as the external-store snapshot, giving React a stable value when no preview state changed.
- `decode` reconstructs a read-only map for the hook result.
- `useMemo` creates one map per snapshot, so consumers can derive values without receiving a new map on every render.

The server snapshot always contains `pending` values. No host resolver is called during server rendering, and client acquisition begins from the effect that runs after hydration.

## Reference Counting And Mount Behavior

The hook derives an ID key by joining attachment IDs with newline characters. The acquire/release effect depends on that key, not on attachment object identity. This prevents unnecessary release and request cycles when the chat layer supplies equivalent attachment objects on later renders.

On effect setup:

1. The latest attachment list and resolver are read.
2. Each attachment ID is acquired.
3. The existing entry is reused when fresh or currently renewing.
4. Otherwise, a pending entry is created and its resolver is started.

On cleanup:

1. Each attachment ID is released.
2. The reference count is decremented but never below zero.
3. Unused failed entries are removed immediately.
4. Unused stale ready entries are removed.
5. Unused fresh ready entries remain until their cleanup timer expires.

A resolver response that arrives after an entry was dropped is ignored because `settle` verifies that the map still points to the same entry object.

## Consumer Integration Guidance

A chat attachment renderer should use the returned map approximately as follows:

1. Keep attachments with their own thumbnail or preview URL on the normal attachment path.
2. Pass only attachments requiring host resolution, or pass the complete attachment list if the resolver and host contract safely ignore non-target items.
3. Use the map entry keyed by attachment ID to select pending, image, or file fallback presentation.
4. Attach an image-load failure handler that supplies the URL that failed.
5. Invoke `viewOpenFrameAttachmentPreview` before opening or advancing the lightbox.
6. Do not open a URL while its state has `renewal: 'asking'` or `renewal: 'failed'`.

The hook deliberately leaves visual decisions to the consumer. It does not prescribe skeletons, error copy, alt text, dimensions, or lightbox layout.

## Dependency Relationships

The module depends on the following concepts visible in the supplied source:

- `OpenFrameMessageAttachment` from the chat attachment protocol, which provides the attachment ID and the input shape passed to the resolver.
- React client hooks, especially `useEffect`, `useMemo`, `useRef`, and `useSyncExternalStore`.
- A host-provided asynchronous resolver, supplied by the application or an integration layer.

It is adjacent to, but distinct from, the attachment upload and status-polling hooks. Uploading establishes the attachment; status polling observes processing; preview resolution obtains a display URL after the attachment exists.

```mermaid
flowchart LR
    FileIntake["File Intake"] --> Uploads["Attachment Uploads"]
    Uploads --> Status["Attachment Status Poll"]
    Status --> Protocol["Chat Attachment Protocol"]
    Protocol --> Previews["Openframe Attachment Previews Hooks"]
    Previews --> Presentation["Thumbnail And Lightbox Presentation"]
```

The neighboring module names in the module tree describe those responsibilities, but no source link for them was supplied here. This document therefore links only to the verified implementation source for the current module.

## Operational Invariants

- At most one active store entry exists for a given attachment ID.
- At most one initial request or renewal is active for an entry at a time.
- A stale URL is never intentionally handed to the lightbox by the preview API.
- Thumbnails may continue using a stale URL they already rendered while renewal is in progress.
- Resolver failures are converted into state; they are not thrown through the React render path.
- A resolver response cannot mutate an entry that has been replaced or dropped.
- No request occurs solely because time elapsed.
- Entries are shared by attachment ID, not by attachment object identity.
- A failure from an obsolete image URL cannot fail a newer URL.

## Failure Modes And Troubleshooting

| Symptom | Likely state or cause | Expected behavior |
| --- | --- | --- |
| The map is empty | No resolver was supplied, or the input contains no IDs. | No requests are made. |
| A preview remains pending | The resolver is still in flight, or the client has not hydrated. | The entry remains pending until the resolver settles. |
| A file fallback appears | The resolver returned an empty value, rejected, or a fresh URL failed after its retry. | The entry is `failed`. A later mount starts a new lifecycle. |
| A thumbnail remains visible but lightbox opening is blocked | Renewal is asking or failed. | This preserves the existing thumbnail while preventing stale-link use. |
| The same attachment is requested twice across threads | The entries were dropped between lifecycles, the first request failed and all consumers released it, or the ID changed. | Verify stable attachment IDs and resolver behavior. |
| A late image error changes the wrong preview | The consumer passed an incorrect URL to the retry function. | Pass the exact URL used by the failing image element. |
| A URL appears to expire sooner after sleep | Wall-clock freshness correctly advanced while browser timers paused. | A view or load failure triggers renewal; no background timer refresh is expected. |

## Testing Considerations

Tests should cover both state transitions and cross-consumer behavior:

- Resolver success, rejection, synchronous throw, and empty-string results.
- Two consumers acquiring the same ID while the first request is in flight.
- Reuse of a fresh URL across remounts.
- Removal of unused stale or failed entries.
- Renewal before lightbox viewing of a stale URL.
- Preservation of thumbnail state during renewal.
- Renewal failure with and without a failed thumbnail URL.
- One retry for a fresh URL and repeated retries for stale URLs.
- Ignoring failures whose URL no longer matches the current entry.
- Ignoring resolver results after an entry was dropped.
- Stable server snapshots and client takeover after hydration.
- Resolver replacement during an existing mount, ensuring later retries use the newest resolver.

## Summary

The Openframe Attachment Previews Hooks module is a small coordination layer between chat attachment presentation and a host's short-lived preview resolver. Its central design choice is to separate thumbnail continuity from lightbox safety: thumbnails may retain a URL that was already loaded, while lightbox navigation must obtain a fresh URL whenever the stored address is stale. A shared external store, reference counting, explicit renewal events, and URL-aware retry handling make that policy consistent across threads and remounts.

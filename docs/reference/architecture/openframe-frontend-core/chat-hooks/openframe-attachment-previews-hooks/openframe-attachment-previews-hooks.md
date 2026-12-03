# Openframe Attachment Previews Hooks

The Openframe Attachment Previews Hooks module resolves short-lived preview URLs for sent images that do not already contain a thumbnail or preview URL. It is implemented in the OpenFrame frontend core library and consumed by this repository's web application through the `@flamingo-stack/openframe-frontend-core` package.

The module exposes a React hook, a preview-state type, and a retry operation. Its external store deduplicates requests by attachment ID, shares in-flight work between mounted message threads, retains successfully resolved URLs for a bounded period, and limits image-load retries to one per stored entry.

**Implementation source:** [use-openframe-attachment-previews.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/hooks/use-openframe-attachment-previews.ts)

## Purpose and Scope

Chat messages may contain sent images without an embedded `thumbnailUrl` or `previewUrl`. For those attachments, the host application supplies a resolver that obtains a temporary preview address. The Openframe Attachment Previews Hooks module coordinates that resolution so attachment-rendering components can consume a stable map keyed by attachment ID.

The module is responsible for:

- Identifying the attachment IDs requested by the current render.
- Sharing one resolver call for the same ID while an attachment is visible or a request is pending.
- Publishing `pending`, `ready`, and `failed` states through React's external-store subscription model.
- Retaining a resolved URL for 10 minutes, shorter than the backend's stated 15-minute link lifetime.
- Releasing expired or failed entries when no mounted consumer still references them.
- Retrying a URL once when the image itself fails to load.
- Rejecting a retry result that returns the same failed URL.

It does not upload files, poll attachment processing status, or render the attachment. Those responsibilities belong to neighboring attachment intake, upload, status, and presentation layers in the host application or frontend core library.

## Module Architecture

The module is a small, process-local cache shared by all hook instances in the browser. React components acquire references when their attachment IDs become visible and release them when those IDs leave the hook's dependency set or the component unmounts.

```mermaid
flowchart LR
    HostResolver["Host Preview Resolver"] --> Hook["useOpenFrameAttachmentPreviews"]
    Hook --> Store["Module-Level Attachment Store"]
    Store --> Snapshot["Encoded External-Store Snapshot"]
    Snapshot --> Consumer["Attachment Rendering Consumer"]
    Consumer --> Retry["retryOpenFrameAttachmentPreview"]
    Retry --> Store
```

### Core Components

| Component | Responsibility |
| --- | --- |
| `OpenFrameAttachmentPreview` | Describes the observable state of one attachment preview. |
| `useOpenFrameAttachmentPreviews` | Subscribes to the shared store, acquires and releases attachment IDs, and returns decoded states. |
| `retryOpenFrameAttachmentPreview` | Re-asks the resolver after a ready URL fails to load, at most once for the current entry. |
| `OPENFRAME_ATTACHMENT_PREVIEW_TTL_MS` | Sets the cache handout lifetime to `10 * 60_000` milliseconds. |
| `Entry` | Internal cache record containing state, resolver, reference count, expiry flags, retry state, and timer. |

## State Model

`OpenFrameAttachmentPreview` is a discriminated union with three states:

| State | Meaning | Consumer behavior |
| --- | --- | --- |
| `pending` | No usable URL is currently available, or resolution is in progress. | Keep the preview loading or use a placeholder. |
| `ready` | Resolution returned a non-empty URL that differs from the URL rejected by a prior image-load retry. | Attempt to display the image at `url`. |
| `failed` | Resolution rejected, threw, returned an empty URL, or exhausted the permitted retry behavior. | Render the attachment as a file rather than as an image preview. |

The hook returns a `ReadonlyMap<string, OpenFrameAttachmentPreview>`. The map contains only IDs supplied while a resolver exists. When no resolver is supplied, the hook returns an empty map and does not ask the host to resolve anything.

## Request and Cache Lifecycle

The store uses attachment IDs as its identity boundary. New attachment object instances do not cause a new request if their IDs remain the same. A resolver is captured for the initial acquisition, while later retry calls use the latest resolver held by the hook.

```mermaid
stateDiagram-v2
    [*] --> Pending
    Pending --> Ready: resolver returns non-empty URL
    Pending --> Failed: resolver rejects, throws, or returns empty URL
    Ready --> Expired: TTL elapses while referenced
    Expired --> [*]: final reference releases
    Ready --> Pending: image load fails and retry is unused
    Pending --> Ready: retry returns a different URL
    Pending --> Failed: retry rejects, is empty, or repeats failed URL
    Failed --> [*]: final reference releases
```

### Acquisition

When the hook's ID list changes, it acquires each ID:

1. If an entry already exists, the store increments its `refs` count and shares the existing state or request.
2. Otherwise, it creates a `pending` entry with `refs` set to one and starts the resolver asynchronously.
3. The resolver is wrapped in `Promise.resolve().then(...)`, so synchronous throws follow the same failure path as rejected promises.
4. Resolution is accepted only if the entry is still the current entry for that ID. This prevents a late response from repopulating an entry that was dropped and replaced.

### Successful Resolution

A non-empty URL creates a `ready` state, clears any previous expiry marker, and schedules expiration after `OPENFRAME_ATTACHMENT_PREVIEW_TTL_MS`.

The ten-minute TTL controls how long a newly mounted consumer can receive the URL. If an attachment is still being displayed when the timer fires, the entry is marked expired but remains available to existing consumers. Once the final consumer releases it, the entry is removed. This avoids invalidating an image that is already loaded while ensuring that a later mount obtains a fresh short-lived URL.

### Failed Resolution

A rejection, thrown error, empty string, or otherwise unusable result becomes `failed`. If no consumer references the entry, it is dropped immediately. If consumers still reference it, they continue to observe `failed`; after the final release, a future mount can ask again.

### Release

Each acquired ID is released during the cleanup of the hook effect. The reference count is clamped at zero. An entry is dropped when it has no references and either:

- Its ready URL has passed the TTL, or
- Its state is `failed`.

A non-expired ready entry with no references remains in the store until its timer expires, allowing a nearby remount to reuse the URL.

## Image-Load Retry Behavior

A resolver can return a URL that has expired while a thread remains open. The consumer should call `retryOpenFrameAttachmentPreview(id, failedUrl)` when the image at that URL fails to load.

The retry function is deliberately guarded:

1. It does nothing unless the current entry is `ready` and its URL exactly equals `failedUrl`.
2. It permits one retry by setting `retried` to `true` and asking the host again while excluding the failed URL.
3. A different non-empty URL becomes `ready` and receives a fresh TTL.
4. The same URL becomes `failed`, preventing an ineffective loop.
5. A second image-load failure invokes the function with an already retried entry and settles it as `failed`.

```mermaid
sequenceDiagram
    participant View as Attachment View
    participant Hook as Preview Hook
    participant Store as Shared Store
    participant Host as Host Resolver

    View->>Hook: observe attachment ID
    Hook->>Store: acquire ID
    Store->>Host: resolve attachment preview
    Host-->>Store: temporary URL
    Store-->>View: ready URL
    View->>Host: load image URL
    Host-->>View: image load failure
    View->>Store: retry with failed URL
    Store->>Host: resolve a replacement URL
    Host-->>Store: replacement URL or failure
    Store-->>View: ready replacement or failed state
```

## React Subscription and Snapshot Design

The module uses `useSyncExternalStore` rather than component-local state. This provides a consistent subscription mechanism for multiple consumers sharing the same module-level store.

- `listeners` contains active hook subscriptions.
- `notify` invokes a snapshot update for every listener after a state change.
- `encode` serializes the requested IDs and their observable state into a string.
- `decode` converts that string into a new read-only map.
- The client snapshot reads the store, while the server snapshot reports every requested ID as `pending` because the host resolver is not invoked during server rendering.
- When there are no IDs, `subscribeNothing` avoids registering an unnecessary global listener.
- `useMemo` ensures the returned map remains stable until the encoded snapshot changes.

The snapshot includes the URL for `ready` states and omits it for `pending` and `failed` states. This makes equivalent state snapshots compare by value even though the returned map is reconstructed after a change.

## Data Flow

```mermaid
flowchart TD
    Attachments["Sent Message Attachments"] --> Filter["IDs Selected When Resolver Exists"]
    Filter --> Snapshot["useSyncExternalStore Snapshot"]
    Snapshot --> Read["Read Existing Entry or Pending"]
    Read --> Acquire["Acquire IDs in Effect"]
    Acquire --> Existing{"Entry Already Exists?"}
    Existing -->|"Yes"| Share["Increment Reference Count"]
    Existing -->|"No"| Create["Create Pending Entry"]
    Create --> Resolve["Call Host Resolver"]
    Resolve --> Result{"Usable URL?"}
    Result -->|"Yes"| Ready["Publish Ready and Schedule TTL"]
    Result -->|"No"| Failed["Publish Failed"]
    Share --> Consumer["Return Map to Consumer"]
    Ready --> Consumer
    Failed --> Consumer
    Consumer --> Release["Release on Effect Cleanup"]
```

## Integration Contract

A host or attachment view integrates with the module by providing:

```typescript
const previews = useOpenFrameAttachmentPreviews(attachments, resolveAttachmentPreview);
```

The resolver has the conceptual contract below:

```typescript
(attachment: OpenFrameMessageAttachment) => Promise<string>
```

The returned string should be a usable, short-lived URL. The hook does not validate URL syntax or perform the image request itself. An empty result is treated as failure, and an exception or rejected promise is also treated as failure.

A consumer should:

1. Select the preview state by attachment ID.
2. Render a loading state for `pending`.
3. Render an image for `ready`.
4. Call `retryOpenFrameAttachmentPreview` from the image error path, passing the ID and the URL that failed.
5. Render a file-style fallback for `failed`.

When an attachment already has its own thumbnail or preview URL, the consumer should use that existing address rather than adding it to this resolver-driven flow. The hook itself expects the caller to provide the appropriate attachment collection.

## Dependencies and Runtime Boundaries

The module is part of the `@flamingo-stack/openframe-frontend-core` artifact, consumed by OpenFrame OSS Frontend at the pinned package source recorded for this application. Its direct source-level dependencies are:

- React hooks: `useEffect`, `useMemo`, `useRef`, and `useSyncExternalStore`.
- The `OpenFrameMessageAttachment` type from the frontend core chat protocol attachment profiles.
- A host-provided preview resolver, supplied at runtime by the embedding application.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend"] --> Core["openframe-frontend-core"]
    Core --> Preview["Openframe Attachment Previews Hooks"]
    Preview --> Protocol["Chat Protocol Attachment Types"]
    Preview --> Runtime["Host Preview Resolver"]
    Preview --> React["React External Store APIs"]
```

The module does not publish a network endpoint, own persistent storage, or depend on a server-side cache. Its cache exists only in the current JavaScript runtime and is discarded when the page or application runtime is reloaded.

## Concurrency and Staleness Guarantees

The implementation accounts for several lifecycle races:

- **Duplicate mounts:** Existing entries are reference-counted, so duplicate displays share one request.
- **Unmount during resolution:** A late resolver result is ignored if its entry was dropped or replaced.
- **Resolver changes:** The latest resolver is stored in a ref for later retries without making every resolver identity change reacquire all IDs.
- **Thread remounts:** A ready, non-expired entry can be reused while retained by the module cache.
- **Expired visible images:** Expiration marks the entry rather than immediately dropping it when references remain.
- **Repeated image failures:** The `retried` flag prevents unbounded resolver calls for one entry.
- **Same-URL retry:** The failed URL is passed to the resolver result check, so returning the same address cannot produce another ready state.

## Operational Considerations

### URL Lifetime

The cache hands out a resolved address for ten minutes, while the implementation comment identifies a backend lifetime of fifteen minutes. This safety margin allows a new consumer to avoid receiving a URL too close to backend expiry. Existing consumers are not forcibly refreshed when the timer expires; they are refreshed only after all consumers release the entry and a later consumer acquires it.

### Failure Presentation

A failed preview is an expected UI state, not an exception surfaced by the hook. Attachment views should preserve access to the file attachment and provide a file-style representation rather than repeatedly trying to display an image.

### Memory and Cleanup

The store retains unreferenced ready entries only until their TTL timer runs. Failed and expired entries are removed at the last release. Timers are cleared when entries are dropped, and listeners are removed through the unsubscribe function returned by `subscribe`.

## Testing Guidance

Tests for consumers or future changes should cover:

- No resolver: the returned map is empty and no resolver call occurs.
- First acquisition: the ID is initially `pending`, then becomes `ready` or `failed`.
- Multiple consumers for one ID: only one resolver call is made and references are released independently.
- Resolver rejection, synchronous throw, and empty URL: all produce `failed`.
- TTL expiration while referenced versus after the final release.
- Remount before expiration: the existing ready URL is reused.
- Image-load retry with a different URL: the replacement becomes `ready`.
- Image-load retry with the same URL: the entry becomes `failed`.
- A second retry after the first retry: no further resolver call is made.
- A late resolver result after an entry has been dropped: the stale result does not update the store.
- Server snapshot behavior: requested IDs are `pending` and no host resolution occurs during server rendering.

## Summary

Openframe Attachment Previews Hooks provides the coordination layer between chat attachment views and the host's temporary-preview resolver. Its ID-keyed external store deduplicates work, maintains predictable React snapshots, protects consumers from stale or repeated URLs, and degrades failed previews to file presentation. The central contract is intentionally narrow: provide the attachments and a resolver, observe the state map, and invoke the retry operation when a ready image URL fails to load.

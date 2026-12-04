# Hooks Use Downloads

The Hooks Use Downloads module provides a shared client-side data layer for public desktop-app download metadata. It retrieves the server-owned download projection, makes the result available to React components, and selects the installer appropriate for the visitor's desktop operating system.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. Its implementation is maintained in [`openframe-frontend-core/src/hooks/use-downloads.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/use-downloads.ts).

## Purpose And Scope

Hooks Use Downloads is intended for public download surfaces, such as a download button or an application-install prompt. It deliberately keeps installer URLs, package names, and platform availability on the server rather than duplicating them in browser code.

The module has two responsibilities:

- `useDownloads` loads and exposes the complete public download projection.
- `useVisitorDesktopDownload` combines that projection with visitor operating-system detection and returns the first matching binary installer.

The module does not install applications, download bytes itself, or define the server's catalog. It only discovers and selects links that the server publishes.

## Architectural Position

The frontend application consumes the hook from the shared OpenFrame OSS frontend-core library. The hook uses the content-fetching utility supplied by that library and reads the download data model from the shared downloads types.

```mermaid
flowchart LR
    App["Frontend Application"] --> Hook["Hooks Use Downloads"]
    Hook --> Fetch["contentFetch"]
    Fetch --> Endpoint["Public Downloads Endpoint"]
    Endpoint --> Projection["DownloadsPublic"]
    Hook --> Visitor["Visitor OS Detection"]
    Projection --> Selector["Desktop Installer Selection"]
    Visitor --> Selector
    Selector --> Button["Download Button"]
```

### Runtime Dependencies

| Dependency | Role |
| --- | --- |
| `contentFetch` | Requests the configured public endpoint using the shared content-fetching path. |
| `DOWNLOADS_API_PATH` | Default endpoint used when a caller does not provide a proxy or embed endpoint. |
| `DownloadsPublic` | Shape of the server response exposed by the hook. |
| `AppDownload` | Shape of an individual desktop or mobile download entry. |
| `desktopOsOf` | Converts the detected visitor operating-system value into the desktop OS value used by download entries. |
| `useVisitorOs` | Supplies visitor OS detection state and the detected OS. |
| `useLoadingScope` | Temporarily holds requests while a surrounding loading scope is active. |
| `useSyncExternalStore` | Connects React components to the module-level shared store. |

The download-related types and constants are part of the shared frontend-core library's downloads type module. The OS and fetch helpers are also provided by that library; this module coordinates them rather than reimplementing their behavior.

## Shared Store Design

The hook maintains one store entry per endpoint in a module-level `Map`. Each entry contains the current state, an in-flight request, and a set of React listeners.

```mermaid
flowchart TD
    CallerA["Download Button A"] --> Store["Endpoint Entry"]
    CallerB["Download Button B"] --> Store
    CallerC["Download Prompt C"] --> Store
    Store --> Request["One In-Flight Request"]
    Request --> Answer["One Shared Answer"]
    Answer --> CallerA
    Answer --> CallerB
    Answer --> CallerC
```

This design provides the following guarantees:

- Components using the same endpoint share one request.
- Components using the same endpoint observe one answer.
- A populated answer is reused for the life of the page.
- A caller can supply server-rendered `initialData` without triggering a client request.
- Calling `resetDownloadsStore` clears all endpoint entries, primarily for tests or explicit lifecycle boundaries.

The cache is keyed by the complete endpoint string. Two semantically equivalent URLs are treated as different keys unless callers normalize them before passing them to the hook.

## State Model

`DownloadsState` is the public state shape used by the store:

| Field | Type | Meaning |
| --- | --- | --- |
| `data` | `DownloadsPublic \| null` | The server response, or `null` before a response has landed. |
| `isLoading` | `boolean` | Whether the store is actively loading or an enabled request is expected to start. |
| `error` | `boolean` | Whether the most recent request failed. Existing data is retained when a reload fails. |

The initial store value is `{ data: null, isLoading: false, error: false }`. For an enabled caller with no data and no error, the hook reports `isLoading: true` until its effect has initiated or completed the request. This avoids presenting a temporary empty state during the first render.

## Data Loading Lifecycle

```mermaid
flowchart TD
    Start["Hook Renders"] --> Enabled{{"Enabled?"}}
    Enabled -->|"No"| Idle["No Request"]
    Enabled -->|"Yes"| Held{{"Loading Scope Holds Requests?"}}
    Held -->|"Yes"| Idle
    Held -->|"No"| Cached{{"Cached Data Exists?"}}
    Cached -->|"Yes"| Reuse["Reuse Shared Data"]
    Cached -->|"No"| MarkLoading["Publish Loading State"]
    MarkLoading --> Fetch["Fetch Endpoint"]
    Fetch --> Response{{"Response OK?"}}
    Response -->|"Yes"| Publish["Publish DownloadsPublic"]
    Response -->|"No"| Failure["Publish Error"]
    Publish --> Ready["Notify Subscribers"]
    Failure --> Ready
    Reuse --> Ready
```

The request path is as follows:

1. `entryFor` obtains or creates the entry for the configured endpoint.
2. If `initialData` is supplied and the entry is not currently requesting, it becomes the shared answer immediately.
3. `useSyncExternalStore` subscribes the component to changes in that entry.
4. After render, an enabled caller invokes `load` unless data is already cached or a request is already in flight.
5. `load` publishes a loading state and calls `contentFetch`.
6. A successful HTTP response is parsed as `DownloadsPublic` and published to every subscriber.
7. A non-OK response or fetch failure publishes `error: true` while preserving any existing data.
8. The request reference is cleared in `finally`, allowing a later explicit reload.

## `useDownloads` API

### Options

`UseDownloadsOptions` controls the endpoint, hydration, and request policy.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `endpoint` | `string` | `DOWNLOADS_API_PATH` | GET endpoint for the public download projection. Embedders can supply a proxy path. |
| `initialData` | `DownloadsPublic` | `undefined` | Server-provided data. When present, it is used as the answer and avoids an initial request. |
| `enabled` | `boolean` | `true` | When `false`, no request is made and the hook does not select a download. |

The hook returns:

```typescript
{
  data: DownloadsPublic | null;
  isLoading: boolean;
  error: boolean;
  reload: () => void;
}
```

`reload` forces a request even when cached data exists. It does not clear existing data first, so consumers can continue rendering the last known catalog while the replacement request is pending. If the replacement request fails, the old data remains available and `error` becomes `true`.

### Request Suppression

A request is suppressed in any of these situations:

- `enabled` is `false`.
- A surrounding loading scope is holding requests.
- The endpoint already has an in-flight request.
- The endpoint already has data and the call is not an explicit reload.
- `initialData` has populated the endpoint entry before the loading effect runs.

A loading scope affects the request trigger, not the store's ability to hold or publish server-provided data.

## `useVisitorDesktopDownload` API

`VisitorDesktopDownload` is the visitor-focused result:

| Field | Type | Meaning |
| --- | --- | --- |
| `known` | `boolean` | `true` only when the visitor OS is known and the download state has settled enough to decide. |
| `download` | `AppDownload \| null` | The first matching binary installer, or `null` when no installer is available. |

The selection algorithm is:

1. Read `enabled` from the options, defaulting to `true`.
2. Detect the visitor OS with `useVisitorOs`.
3. Load the shared downloads state through `useDownloads`.
4. Return `{ known: false, download: null }` while disabled, while visitor OS detection is unresolved, or while data is still loading without an error.
5. Convert the detected OS with `desktopOsOf`.
6. Search `data.desktop` for the first row satisfying all of the following:
   - `kind === 'binary'`;
   - the row has a truthy `url`;
   - the row's `os` equals the normalized visitor desktop OS.
7. Return the matching row, or `{ known: true, download: null }` if no installer matches.

```mermaid
sequenceDiagram
    participant Button as Download Button
    participant Hook as Visitor Desktop Hook
    participant OS as Visitor OS Detector
    participant Store as Shared Downloads Store
    participant API as Public Downloads Endpoint
    Button->>Hook: Request visitor installer
    Hook->>OS: Read detected OS
    Hook->>Store: Subscribe to endpoint entry
    Store->>API: Fetch catalog when needed
    API-->>Store: DownloadsPublic
    Store-->>Hook: Shared state update
    Hook->>Hook: Normalize OS and select first binary
    Hook-->>Button: known and download
```

## Server Rendering And Hydration

`initialData` is intended for a host that already read the public projection during server rendering. Supplying it has two effects:

- The current caller can render the server answer on its first paint.
- Other callers already subscribed to the same endpoint are notified after commit and re-read the shared answer.

Because the server answer is installed into the shared entry before the subscription is read, the hydrated client does not need to issue a duplicate request for that endpoint. If multiple callers provide different `initialData` values for the same endpoint, the last render that writes a value before a request begins can replace the entry. Hosts should therefore provide a consistent projection for a given endpoint.

## Error And Empty-State Semantics

The module distinguishes unresolved state, failure, and a valid catalog with no matching installer:

| Situation | `useDownloads` | `useVisitorDesktopDownload` |
| --- | --- | --- |
| Request has not completed | `data: null`, `isLoading: true`, `error: false` | `known: false` |
| Request failed without previous data | `data: null`, `isLoading: false`, `error: true` | `known: true`, `download: null` |
| Request failed with previous data | Previous `data`, `isLoading: false`, `error: true` | `known: true`, selects from previous data |
| Request succeeded, no matching binary | Catalog data, `error: false` | `known: true`, `download: null` |
| Matching binary exists | Catalog data, `error: false` | `known: true`, matching `AppDownload` |
| Disabled | No request | `known: false`, `download: null` |

A consumer should not interpret `download: null` as a transient loading state when `known` is `true`. It means the settled server catalog does not expose a usable binary for the visitor's normalized desktop OS, or the catalog request failed.

## Usage Guidance

Use `useDownloads` when a component needs to render the full catalog, platform labels, mobile links, or custom download choices. Use `useVisitorDesktopDownload` when a component needs one visitor-specific desktop installer.

Recommended integration behavior:

- Disable the hook when the host does not offer a desktop application.
- Render a loading treatment while `isLoading` is true or while `known` is false.
- Treat `download: null` with `known: true` as an unavailable-platform state rather than as a loading state.
- Use the returned server URL instead of reconstructing an installer URL in the client.
- Use `reload` only when the UI explicitly needs to refresh the catalog; ordinary callers should rely on the shared cache.
- Preserve a useful UI when `error` is true and prior data remains available.

## Testing And Reset Behavior

`resetDownloadsStore` is an explicit test seam. It clears every endpoint entry, including cached data, in-flight request references, and listeners held by the entries. Tests that mock endpoint responses should call it between cases when they need isolation across renders or endpoint requests.

Useful scenarios to cover include:

- Multiple components sharing one endpoint and producing one request.
- Different endpoints maintaining independent entries.
- `initialData` preventing an initial fetch.
- `enabled: false` suppressing requests.
- A loading scope delaying the request.
- Successful response publication to all subscribers.
- Non-OK responses setting `error` while retaining prior data.
- Explicit `reload` bypassing the cache.
- Unknown visitor OS returning `known: false`.
- A matching binary being selected before non-binary or URL-less rows.
- A known visitor with no compatible installer returning `known: true` and `download: null`.

## Operational Considerations

The download catalog is intentionally server-owned. Updating installer URLs, package names, or available platforms requires changing the server-side projection or its environment and redeploying that service. A page keeps its shared answer until it is reloaded or a consumer calls `reload`; this prevents a page from changing download choices unexpectedly while it is open.

The endpoint must return a public, JSON-compatible `DownloadsPublic` projection. Since `contentFetch` is used for the request, endpoint behavior should remain compatible with the shared content-fetching and embedding environment used by the host application.

## Summary

Hooks Use Downloads is a small coordination layer around a server-published download catalog. Its external-store cache prevents duplicate requests, `initialData` supports server-rendered hydration, loading scopes can defer network work, and visitor OS detection turns a general catalog into a single installer choice. The module leaves policy and installer metadata on the server while giving application surfaces a stable, React-friendly API.

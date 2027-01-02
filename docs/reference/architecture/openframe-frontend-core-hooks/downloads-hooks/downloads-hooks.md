# Downloads Hooks

The Downloads Hooks module provides the client-side data access layer for OpenFrame desktop application downloads. It exposes a shared, endpoint-keyed downloads store and a visitor-aware hook that selects the first installer matching the visitor's operating system.

The implementation is supplied by the OpenFrame OSS Library artifact and runs in this repository's web application through the `@flamingo-stack/openframe-frontend-core` dependency. The source implementation is [`use-downloads.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/use-downloads.ts).

## Purpose and Scope

Downloads Hooks solves two related problems:

- Fetching the server-owned public downloads projection without duplicating requests between download buttons.
- Deriving the installer intended for the current visitor after both visitor operating-system detection and server data availability are known.

The module does not embed installer URLs, package names, or release metadata in the client. Those values come from the server response. This lets deployment configuration control the available installers while the frontend remains reusable across hosts and embedded contexts.

## Module Architecture

The module is a small React integration around a process-local external store. `useDownloads` owns endpoint loading and subscription behavior. `useVisitorDesktopDownload` composes it with visitor operating-system detection and the download type contract.

```mermaid
flowchart TD
    Consumer["Download Button or Page"] --> VisitorHook["useVisitorDesktopDownload"]
    Consumer --> DownloadsHook["useDownloads"]
    VisitorHook --> DownloadsHook
    DownloadsHook --> Store["Endpoint-Keyed Downloads Store"]
    DownloadsHook --> LoadingScope["Loading Scope"]
    Store --> ContentFetch["contentFetch"]
    ContentFetch --> Server["Downloads Public Endpoint"]
    VisitorHook --> VisitorOs["useVisitorOs"]
    VisitorHook --> OsMapper["desktopOsOf"]
    Server --> DownloadsData["DownloadsPublic"]
    DownloadsData --> Installer["Matching AppDownload"]
```

### Runtime Ownership

| Concern | Owner | Responsibility |
| --- | --- | --- |
| Public download list | Server endpoint | Supplies the current desktop installer rows and metadata. |
| Transport | `contentFetch` | Requests the configured endpoint, including embed or proxy behavior provided by the shared library. |
| Request deduplication | Downloads Hooks | Ensures one in-flight request and one cached answer per endpoint for the page lifetime. |
| Subscription updates | React external-store integration | Re-renders all consumers when the shared entry changes. |
| Visitor selection | `useVisitorDesktopDownload` | Maps the detected visitor system to the first compatible binary installer. |
| Loading suppression | `useLoadingScope` | Prevents fetching while a surrounding loading scope holds the consumer. |

## Core Contracts

### `DownloadsState`

`DownloadsState` describes the shared state exposed by `useDownloads`:

- `data`: The latest `DownloadsPublic` server projection, or `null` before a response is available.
- `isLoading`: Whether a request is currently being loaded.
- `error`: Whether the most recent request failed.

The initial shared state is empty and non-loading. The hook derives a temporary loading state for enabled consumers before the loading effect has started, so an enabled consumer does not briefly appear empty on its first render.

### `UseDownloadsOptions`

The hook accepts these options:

| Option | Type | Default | Behavior |
| --- | --- | --- | --- |
| `endpoint` | `string` | `DOWNLOADS_API_PATH` | GET endpoint for the public downloads projection. Embedders can provide a proxy path. |
| `initialData` | `DownloadsPublic` | Not set | Server-provided data used immediately during the first render. It avoids a client request when the host already fetched the data. |
| `enabled` | `boolean` | `true` | Disables loading when `false`. Loading is also suppressed by an active loading scope. |

The return value has `data`, `isLoading`, `error`, and `reload` members. `reload` forces a request even when the entry already has data.

### `VisitorDesktopDownload`

`useVisitorDesktopDownload` returns:

- `known`: `false` until visitor operating-system detection is complete and either data or an error is known. It is also `false` when the hook is disabled.
- `download`: The first compatible binary `AppDownload`, or `null` when no installer matches.

A compatible row must have `kind === 'binary'`, a non-empty `url`, and an operating-system value equal to the result of `desktopOsOf(visitor.os)`.

## Shared Store Design

The store is held in a module-level `Map` keyed by endpoint. Each entry contains:

- The current `DownloadsState`.
- The active request promise, if one exists.
- A set of subscribers registered by `useSyncExternalStore`.

This design gives every consumer using the same endpoint one answer and one request. A second endpoint receives an independent entry, allowing an embedded host or proxy to use a different downloads source without contaminating the default endpoint.

```mermaid
flowchart LR
    FirstConsumer["First Consumer"] --> Entry["Entry for Endpoint"]
    SecondConsumer["Second Consumer"] --> Entry
    Entry --> OneRequest["One In-Flight Request"]
    OneRequest --> OneAnswer["Shared Server Answer"]
    OneAnswer --> FirstConsumer
    OneAnswer --> SecondConsumer
    AlternateConsumer["Consumer with Alternate Endpoint"] --> AlternateEntry["Separate Entry"]
```

The cache lasts for the life of the page because entries are not removed after a successful request. `resetDownloadsStore` is the explicit reset seam and clears every endpoint entry, primarily for tests or controlled lifecycle boundaries.

## Request Lifecycle

The request path is intentionally conservative:

1. `useDownloads` resolves the configured endpoint entry.
2. `initialData`, when supplied and no request is active, is written into that entry during render so the current consumer can use it immediately.
3. The subscription effect notifies consumers that rendered before the server data was installed.
4. The loading effect calls `load` when the hook is enabled and not held by a loading scope.
5. `load` skips work if a request is already in flight or if cached data exists, unless forced.
6. The endpoint is fetched through `contentFetch`.
7. A non-successful response is treated as an error.
8. A successful JSON response replaces the entry state with the received `DownloadsPublic` value.
9. A failed response preserves any previous data and sets `error` to `true`.
10. The request reference is cleared in `finally`, allowing a later forced reload.

```mermaid
flowchart TD
    Start["Hook Renders"] --> InitialData{{"Initial Data Provided?"}}
    InitialData -->|"Yes"| Seed["Seed Shared Entry"]
    InitialData -->|"No"| EnabledCheck{{"Enabled and Not Held?"}}
    Seed --> EnabledCheck
    EnabledCheck -->|"No"| Idle["Return Current State"]
    EnabledCheck -->|"Yes"| Existing{{"Request or Cached Data Exists?"}}
    Existing -->|"Yes"| Idle
    Existing -->|"No"| Loading["Publish Loading State"]
    Loading --> Fetch["Call contentFetch"]
    Fetch --> Response{{"Response Successful?"}}
    Response -->|"Yes"| Success["Parse JSON and Publish Data"]
    Response -->|"No"| Failure["Preserve Data and Publish Error"]
    Success --> Clear["Clear Request Reference"]
    Failure --> Clear
    Clear --> Idle
```

## Server Data and Caching Semantics

The server is the source of truth for download links and package names. The client does not maintain a separate list of installers. Because the module assumes the server's list changes only when the server is redeployed, a successful answer is reused for the remainder of the page session.

`initialData` is treated as an authoritative server copy for the entry at render time. It is not followed by an automatic request. This is useful when a host read the endpoint during server-side rendering or when an embed proxy has already supplied the projection.

A failed refresh does not discard existing data. The returned state can therefore contain both a previous `data` value and `error: true`, allowing a UI to keep an existing download option while reporting that the refresh failed.

## Visitor Installer Selection

`useVisitorDesktopDownload` combines two asynchronous facts:

- `useVisitorOs` must determine the visitor's operating system.
- `useDownloads` must receive data or finish with an error.

Until those facts are resolved, the hook returns `{ known: false, download: null }`. Once the result is known, it converts the visitor system with `desktopOsOf` and searches `data.desktop`. The search returns the first row that is a binary installer, has a URL, and targets the mapped operating system.

If the server response is known but contains no compatible installer, the result is `{ known: true, download: null }`. The same result is returned when loading ended in an error without usable data, because no installer can safely be offered.

```mermaid
flowchart TD
    Visitor["Visitor System"] --> Detected["useVisitorOs"]
    Detected --> VisitorKnown{{"Visitor Known?"}}
    VisitorKnown -->|"No"| Unknown["known false, download null"]
    VisitorKnown -->|"Yes"| MapOs["desktopOsOf"]
    ServerState["Downloads State"] --> ServerKnown{{"Data or Error Known?"}}
    ServerKnown -->|"No"| Unknown
    ServerKnown -->|"Yes"| Match["Find First Binary Row with URL and Matching OS"]
    MapOs --> Match
    Match --> Result["known true, Compatible Download or null"]
```

## React Integration

The hook is a client-side module and uses React's `useSyncExternalStore` rather than component-local state. This has several important effects:

- Multiple components observe the same entry consistently.
- Subscribers are notified when a request publishes loading, success, or failure state.
- The server snapshot callback reads the same entry state, supporting server-rendered consumers when `initialData` is available.
- Subscription cleanup removes listeners when consumers unmount.

The `entry` object is resolved by endpoint on each render. The subscription callback is memoized against that entry, and the loading effect is memoized against `enabled` and `endpoint`.

### Loading Scope Interaction

`useLoadingScope` acts as a fetch gate. When the current consumer is held by a loading scope, the effective enabled state is false and no request is initiated by that consumer. Once the scope is released, the normal loading effect can request the endpoint.

This gate is separate from the explicit `enabled` option: a consumer must be explicitly enabled and must not be held by a loading scope before it can load.

## Operational Flow

The following sequence shows the interaction between a download button, the shared hook, and the server.

```mermaid
sequenceDiagram
    participant Button as Download Button
    participant Hook as Downloads Hook
    participant Store as Shared Store
    participant Fetch as Content Fetch
    participant Api as Downloads Endpoint
    Button->>Hook: Request visitor desktop download
    Hook->>Hook: Detect visitor operating system
    Hook->>Store: Resolve entry by endpoint
    Store-->>Hook: Return cached state or empty state
    Hook->>Fetch: Load when enabled and not held
    Fetch->>Api: GET public downloads projection
    Api-->>Fetch: JSON DownloadsPublic response
    Fetch-->>Store: Publish data or error
    Store-->>Hook: Notify subscribers
    Hook->>Hook: Select first compatible binary installer
    Hook-->>Button: Return known state and download
```

## Usage Guidance

Use `useDownloads` when a page needs the complete public projection, such as a download list or a release selector. Use `useVisitorDesktopDownload` when the UI should offer one installer tailored to the current visitor.

Recommended practices:

- Pass `initialData` when the host already obtained the server projection during rendering.
- Pass a proxy `endpoint` for embedded deployments instead of duplicating fetch logic in the consuming application.
- Set `enabled: false` for hosts that do not provide desktop downloads or for UI that should not initiate network work.
- Use `reload` for an explicit user-driven refresh, not for every render.
- Treat `known: false` as a pending state and `download: null` with `known: true` as a valid no-compatible-installer state.
- Keep download-button behavior defensive because a valid server response can contain no installer for a particular operating system.

## Failure Modes and Recovery

| Condition | Hook behavior | Consumer implication |
| --- | --- | --- |
| Request is pending | `isLoading` is true and the request is shared. | Show loading UI without issuing another request. |
| HTTP response is not successful | Existing data is retained and `error` becomes true. | Keep safe prior data if available and show an error indicator. |
| JSON parsing or fetch failure | The promise enters the same error path. | Do not offer a new installer unless usable data already exists. |
| No compatible installer | Visitor result is known with `download: null`. | Show a fallback or hide the desktop download action. |
| Consumer disabled | No request is made by that consumer. | Treat the result as not known for visitor selection. |
| Consumer held by loading scope | Effective loading is suppressed. | Wait for the surrounding loading scope to release. |
| Multiple consumers use one endpoint | They share the entry, request, and response. | Network traffic is deduplicated. |
| Explicit reload | A forced request replaces or preserves the current answer depending on outcome. | Refresh on demand while retaining old data on failure. |

## Testing Seam

`resetDownloadsStore` clears the module-level endpoint map. Tests can use it to isolate cases involving cached data, request deduplication, initial data, alternate endpoints, reloads, and error recovery. Since the store is deliberately page-lifetime scoped in production, tests should reset it between cases that expect an empty entry.

## Dependencies and Boundaries

Downloads Hooks is part of the `openframe-frontend-core` library consumed by OpenFrame OSS Frontend. Its direct implementation boundaries are:

- React for hooks and external-store subscriptions.
- The shared loading-scope component for request gating.
- Downloads type definitions for `DownloadsPublic` and `AppDownload`.
- `contentFetch` for endpoint access.
- Visitor operating-system hooks and mapping utilities for installer selection.

The module does not own server deployment configuration, installer publishing, operating-system detection internals, or UI presentation. Those concerns remain in their respective host, shared-library, and consuming-component layers.

## Source Reference

- [OpenFrame OSS Library `use-downloads.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/use-downloads.ts)

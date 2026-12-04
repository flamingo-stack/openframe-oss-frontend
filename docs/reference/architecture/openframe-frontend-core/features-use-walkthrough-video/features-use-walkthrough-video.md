# Features Use Walkthrough Video

The Features Use Walkthrough Video module provides the client-side data hook for retrieving a platform-specific walkthrough video and making it available to a video widget. It is implemented in the shared `@flamingo-stack/openframe-frontend-core` library and consumed by client-only embedders in this application.

The module centralizes request behavior, React Query caching, loading-scope coordination, initial-data hydration, error handling, and captions URL rebasing. Server-rendered hosts resolve the video on the server and pass it directly to the widget instead of using this hook.

## Module Scope

The module contains three public definitions in `use-walkthrough-video.ts`:

- `UseWalkthroughVideoOptions` describes the endpoint, optional initial seed, enablement, and captions URL transformation options.
- `UseWalkthroughVideoResult` exposes the resolved video and loading state.
- `useWalkthroughVideo` performs the client-side query and applies the per-observer captions URL transformation.

The implementation belongs to the shared library rather than this repository:

- [Source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/use-walkthrough-video.ts)
- Consumed artifact: `@flamingo-stack/openframe-frontend-core`
- Consumed version: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`

## Responsibilities

The hook has a deliberately narrow responsibility boundary:

1. Accept the public video endpoint and optional host configuration.
2. Decide whether the query is enabled.
3. Fetch the raw response body from the endpoint.
4. Normalize a successful response to either a walkthrough video or `null`.
5. Preserve real HTTP failures as errors so React Query can retry them.
6. Cache raw video data by endpoint.
7. Rewrite captions URLs only for the current observer.
8. Return the video and React Query's loading state to the widget.

It does not render a floating card, manage dismissal cookies, control playback, or resolve server-side data. Those concerns belong to the consuming widget and adjacent video modules.

## Architecture Overview

The hook sits between a host application, the shared runtime configuration, React Query, and the public walkthrough-video endpoint.

```mermaid
flowchart LR
    Host["Client-only host"] --> Hook["useWalkthroughVideo"]
    Hook --> Scope["Loading scope"]
    Hook --> Query["React Query"]
    Hook --> Captions["useCaptions"]
    Query --> Endpoint["Public walkthrough endpoint"]
    Captions --> Runtime["Chat runtime endpoints"]
    Query --> Result["Video and loading state"]
    Hook --> Result
```

### Library Boundary

The frontend repository consumes the hook from the shared OpenFrame frontend-core artifact. The shared library supplies the hook implementation and related video and captions contracts; the host supplies the endpoint and, when needed, a proxy-specific captions transformation.

The module tree also identifies a separate `features-walkthrough-video` component with `FloatingWalkthroughVideoProps`. That component is the presentation layer for a floating walkthrough card. This documentation covers the data hook, not the widget's rendering or dismissal behavior.

## Public API

### `UseWalkthroughVideoOptions`

```typescript
interface UseWalkthroughVideoOptions {
  endpoint: string;
  initialData?: WalkthroughVideoData | null;
  enabled?: boolean;
  transformCaptionsUrl?: (relativeUrl: string) => string;
}
```

#### `endpoint`

The absolute or proxied URL used by the browser for the public GET request. It is also part of the React Query cache key, so different endpoints receive separate cache entries.

#### `initialData`

An optional server-rendered or host-provided seed. A non-null seed can prevent a loading flash while the client query is established. Although the option accepts `null`, the implementation treats `null` as absent by passing `undefined` to React Query; this prevents a null seed from suppressing the network request during the stale window.

#### `enabled`

Defaults to `true`. The hook combines this value with the loading-scope state. A query is enabled only when the caller enables it and the hook is not inside a loading scope.

#### `transformCaptionsUrl`

An optional host override for relative captions paths. It is applied only when the video has a captions URL and that URL starts with `/`. This is useful for embedders that expose the captions API through a content or proxy prefix.

When the override is omitted, the hook delegates to `useCaptions().rebase`, which uses the captions URL prefix from the chat runtime when one is configured.

### `UseWalkthroughVideoResult`

```typescript
interface UseWalkthroughVideoResult {
  video: WalkthroughVideoData | null;
  isLoading: boolean;
}
```

`video` is normalized to `null` when React Query has no data or when the endpoint reports that no walkthrough exists. `isLoading` is the query's loading state and does not represent every possible error or refetch state.

### `useWalkthroughVideo`

```typescript
function useWalkthroughVideo(
  opts: UseWalkthroughVideoOptions,
): UseWalkthroughVideoResult;
```

The function is a client hook and must run in a client-rendered component. A server-rendered host should resolve the data outside this hook and pass it to the presentation widget.

## Request And Response Contract

The hook expects the endpoint to return the raw response body, not a `{ success, data }` envelope:

```json
{
  "walkthroughVideo": {
    "captionsUrl": "/api/captions/..."
  }
}
```

The video object is typed as `WalkthroughVideoData`, supplied by the shared library. The hook only relies directly on the optional `captionsUrl` field while shaping the response.

The endpoint contract is interpreted as follows:

| Response | Hook result | Behavior |
| --- | --- | --- |
| Successful response containing a video | Video object | Cached under the endpoint key |
| Successful response with `walkthroughVideo: null` | `video: null` | Represents no walkthrough for the platform |
| HTTP 404 | `video: null` | Supports proxies that represent a missing video as not found |
| Other non-2xx response | Query error | Throws and allows React Query retry/error handling |
| Malformed or rejected JSON request | Query error | The rejected query is not converted into a fake empty result |

The normal hub route uses `200` with `walkthroughVideo: null` when a platform has no walkthrough. The explicit `404` branch exists for embedders whose proxy uses a missing-resource response instead.

## Query Lifecycle

The query key is:

```text
["walkthrough-video", endpoint]
```

The cache entry has a five-minute stale time. This avoids repeatedly requesting the same platform endpoint during the stale window while still allowing the data to refresh later.

The query function performs these steps:

1. Call `fetch(endpoint)`.
2. Convert status `404` to `null`.
3. Throw for other non-OK responses.
4. Parse the raw JSON body.
5. Return `body.walkthroughVideo`, defaulting to `null` when it is absent.

```mermaid
flowchart TD
    Start["Hook invoked"] --> Enabled{{"Query enabled?"}}
    Enabled -->|"No"| Idle["No request"]
    Enabled -->|"Yes"| Fetch["GET endpoint"]
    Fetch --> NotFound{{"Status 404?"}}
    NotFound -->|"Yes"| Empty["Return null"]
    NotFound -->|"No"| Ok{{"Response OK?"}}
    Ok -->|"No"| Error["Throw request error"]
    Ok -->|"Yes"| Parse["Parse raw JSON"]
    Parse --> Shape["Read walkthroughVideo"]
    Shape --> Cache["Cache by endpoint"]
    Empty --> Cache
    Cache --> Select["Apply observer captions transform"]
    Select --> Return["Return video and loading state"]
```

## Enablement And Loading Scope

The caller's `enabled` option is combined with `useLoadingScope()`:

```text
enabled = enabledGiven && !inScope
```

This means a hook rendered inside a loading scope performs no fetch, even when the caller leaves `enabled` at its default. The behavior prevents background data loading while a parent loading region controls the current UI state.

When the hook is disabled, React Query owns the idle or previously cached state. Consumers should use `isLoading` and `video` rather than assuming that an endpoint request occurred.

## Captions URL Handling

The endpoint may return a relative captions path such as `/api/captions/...`. The hook transforms this value in React Query's `select` function rather than in `queryFn`.

This separation is important:

- The cache retains the raw video data.
- Each observer can apply its own proxy or runtime configuration.
- One consumer cannot contaminate another consumer's cached `captionsUrl`.
- Initial data receives the same transformation as fetched data.

The selection logic is:

1. If there is no video or no `captionsUrl`, return the value unchanged.
2. If `transformCaptionsUrl` exists and the URL is relative, return a shallow copy with the transformed URL.
3. Otherwise, call `captions.rebase`.
4. If rebasing changes the URL, return a shallow copy; otherwise reuse the original video object.

```mermaid
flowchart TD
    Video["Selected video"] --> HasUrl{{"Has captions URL?"}}
    HasUrl -->|"No"| Same["Return unchanged"]
    HasUrl -->|"Yes"| Override{{"Custom transform and relative URL?"}}
    Override -->|"Yes"| Custom["Apply host transform"]
    Override -->|"No"| Rebase["Rebase with captions runtime"]
    Rebase --> Changed{{"URL changed?"}}
    Changed -->|"No"| Same
    Changed -->|"Yes"| Copy["Return shallow copy"]
    Custom --> Copy
```

### Runtime Rebase

`useCaptions` reads the optional chat runtime endpoint configuration and exposes `rebase`. If `ChatRuntime.endpoints.captionsUrlPrefix` is configured, a relative captions URL is rebased onto that prefix. Same-origin hosts can leave the prefix unset, in which case the relative URL remains unchanged.

The explicit `transformCaptionsUrl` option takes precedence over the runtime rebase for relative URLs. It is intended for hosts outside a runtime provider or hosts with a specialized proxy path.

## Data Flow In Client Embedders

```mermaid
sequenceDiagram
    participant Host as Client host
    participant Hook as useWalkthroughVideo
    participant Scope as Loading scope
    participant Query as React Query
    participant API as Walkthrough endpoint
    participant Runtime as Captions runtime

    Host->>Hook: Pass endpoint and optional seed
    Hook->>Scope: Read loading-scope state
    Hook->>Query: Build endpoint-keyed query
    alt Query disabled
        Query-->>Hook: No network request
    else Query enabled
        Query->>API: GET endpoint
        API-->>Query: Raw walkthroughVideo body
        Query-->>Hook: Cached raw video or null
    end
    Hook->>Runtime: Rebase captions URL when needed
    Runtime-->>Hook: Host-compatible captions URL
    Hook-->>Host: video and isLoading
```

## Server-Rendered Hosts

The hook's source documentation distinguishes server-rendered hosts from client-only embedders:

- A server-rendered host resolves the walkthrough video on the server and passes it directly to the widget.
- A client-only embedder calls `useWalkthroughVideo` and may use `initialData` to hydrate the first render.

This division avoids making the client hook responsible for server data loading and allows the server-rendered path to control its own endpoint and authorization behavior.

## Error And Empty-State Semantics

A missing walkthrough is a valid product state, represented by `video: null`. It is not treated as an error when returned as either a normal `200` response with a null payload or a `404` response from a proxy.

Transport and parsing failures remain errors. The query function deliberately throws for non-OK responses other than `404`, allowing React Query to apply its retry and error-state behavior. Consumers should therefore distinguish:

- `video === null`: no walkthrough is available, or no query data is currently present.
- `isLoading === true`: the query is loading.
- React Query's internal error state: the request failed and should be handled by the consuming integration if it needs an explicit failure UI.

## Integration Guidance

A typical client embedder supplies an endpoint and renders the returned data through its own video presentation component:

```tsx
const { video, isLoading } = useWalkthroughVideo({
  endpoint: walkthroughEndpoint,
  initialData: serverSeed,
});

if (isLoading) {
  return <WalkthroughPlaceholder />;
}

if (!video) {
  return null;
}

return <WalkthroughVideo video={video} />;
```

When the host has a content proxy outside the shared runtime, provide an explicit relative-path transform:

```tsx
const result = useWalkthroughVideo({
  endpoint: walkthroughEndpoint,
  transformCaptionsUrl: relativeUrl => `/content${relativeUrl}`,
});
```

The examples show integration shape only. The hook does not prescribe a placeholder, a video player, or a no-content layout.

## Related Shared Capabilities

The hook's directly relevant shared capabilities are:

- `useCaptions`, which provides entity caption URL construction and runtime-aware rebasing.
- `FloatingWalkthroughVideoProps`, which describes presentation concerns for the floating walkthrough widget.
- `useVideoWarmup`, which is a separate performance-oriented video warmup capability and is not called by this hook.
- `withWalkthroughOpenParam`, which appends the walkthrough-open query parameter for deep-link flows and is separate from data retrieval.

These capabilities are intentionally not folded into the hook: fetching, URL shaping, presentation, playback preparation, and navigation signaling remain separate concerns.

## Testing And Maintenance Considerations

Changes to this module should preserve the following invariants:

- The endpoint response is read as the raw `{ walkthroughVideo }` body.
- A normal missing-video response remains a successful empty result.
- Non-404 HTTP failures throw instead of being cached as no-video results.
- The query key includes the endpoint.
- The stale time remains aligned with the intended five-minute cache policy unless product requirements change.
- Loading scopes prevent network fetching.
- Captions URL rewriting occurs in `select`, not in `queryFn`.
- Cached objects are not mutated during captions rebasing.
- Initial data and fetched data follow the same captions transformation path.
- Explicit host transformation takes precedence over runtime rebasing for relative URLs.

The most important regression cases are endpoint changes, initial hydration with and without a video, a null initial seed, 404 and non-404 failures, loading-scope suppression, same-origin captions URLs, runtime-prefixed captions URLs, and custom proxy transformations.

## Summary

Features Use Walkthrough Video is a focused client data boundary for platform walkthrough media. It combines React Query's endpoint-scoped cache with loading-scope awareness and observer-local captions URL shaping. The result is a reusable hook that supports both hydrated client embeds and runtime-configured proxies without mutating shared cache data or disguising transport failures as an empty state.

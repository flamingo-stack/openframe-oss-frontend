# Hooks Use Self Fetch

The Hooks Use Self Fetch module provides a small, dependency-light React data-fetching hook for content views that load JSON from a same-application or embedded-content URL. It is implemented by the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend, rather than directly in this repository.

The hook combines URL-keyed fetching, server-rendered hydration, loading-scope coordination, cancellation, manual retry, optimistic state updates, and optional visibility-driven revalidation. Its design avoids a query-cache provider, making it suitable for standalone or embedded views.

**Source:** [`use-self-fetch.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/use-self-fetch.ts) in the OpenFrame OSS Library.

## Module Role

OpenFrame OSS Frontend consumes this module from the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core`, pinned to `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`. The hook is intended to be the shared fetch implementation for four content-oriented views:

- Product releases.
- Roadmap content.
- The onboarding catalog.
- Onboarding detail content.

The source comments also identify `DeliveryLists` as an older hand-rolled implementation that may be migrated to a two-URL variant in the future. That migration is not part of this module.

## Architecture Overview

The module has three responsibilities:

1. Convert the caller's configured URL into the fetch key, with all query parameters folded into the URL string.
2. Coordinate asynchronous request state with React state and a loading scope.
3. Expose fetched data and controlled mutation or retry operations to the consuming view.

```mermaid
flowchart LR
    Caller["Content View"] --> Hook["useSelfFetch"]
    Scope["Loading Scope"] --> Hook
    Hook --> Fetch["contentFetch"]
    Fetch --> Endpoint["Configured Content URL"]
    Endpoint --> Hook
    Hook --> State["React State"]
    State --> Caller
    Caller --> Patch["setData or reload"]
    Patch --> Hook
```

`contentFetch` is supplied by the library's embed-content-fetch utility. The hook does not define the transport, authentication, or content endpoint; it supplies an abort signal and interprets the response as JSON.

## Public API

### useSelfFetch

```typescript
function useSelfFetch<T>(
  givenUrl: string | null,
  options?: {
    initialData?: T;
    revalidateOnVisibleAfterMs?: number;
  },
): UseSelfFetchResult<T>;
```

The `givenUrl` value is the request identity. Changing it starts a fetch unless the hook already holds data for that exact URL. Callers should include every query parameter that affects the response in the URL string.

### UseSelfFetchResult

```typescript
interface UseSelfFetchResult<T> {
  data: T | null;
  dataUrl: string | null;
  setData: Dispatch<SetStateAction<T | null>>;
  isLoading: boolean;
  error: boolean;
  reload: () => void;
}
```

| Field | Meaning |
| --- | --- |
| `data` | The latest accepted payload, or `null` when no payload is available. Previous data remains visible while a new URL is loading. |
| `dataUrl` | The URL associated with `data`. It remains `null` until data is seeded or a fetch completes. Compare this value with the current URL before treating retained data as current. |
| `setData` | A React state setter for imperative or optimistic updates. |
| `isLoading` | Whether the active URL is waiting for its request to settle. A loading scope can suppress the actual request while preserving the view's loading state. |
| `error` | `true` after a non-abort request failure. It is reset when a subsequent request begins. |
| `reload` | Forces a new request for the current URL, including when the same URL previously completed or failed. |

## Request Lifecycle

The hook treats the URL as its cache key, but it does not implement a shared cache. The held URL is stored locally in a ref so the current component instance can skip redundant requests.

```mermaid
stateDiagram-v2
    [*] --> Ready
    Ready --> Loading: URL changes or reload
    Loading --> Ready: JSON accepted
    Loading --> Error: Non-abort failure
    Error --> Loading: reload
    Ready --> Loading: Visible and data is stale
    Loading --> Ready: Request completes
    Loading --> Ready: Request is aborted during cleanup
```

### Initial State

- Without `initialData`, `data` is `null`, `dataUrl` is `null`, and `isLoading` is true when `givenUrl` is non-null.
- With `initialData`, the hook returns that value immediately and associates it with `givenUrl` through `dataUrl`.
- The initial-data URL is remembered by value, not through a one-time boolean. This allows the hydration skip to survive React 18 StrictMode's development remount behavior.

### URL Changes

When the effective URL changes, the effect starts a new request. The previous payload is not automatically discarded, so consumers can continue rendering it while checking `dataUrl` to avoid presenting stale content as if it belonged to the new URL.

If the effective URL becomes `null`, the hook disables fetching and clears the loading state. The data itself is retained unless the caller changes controlled `initialData` or otherwise patches it with `setData`.

### Successful Fetches

A successful response must have an `ok` status. The JSON body is cast to `T` and accepted only if the request is still current. On acceptance, the hook:

1. Stores the payload in `data`.
2. Stores the request URL in `dataUrl`.
3. Records the URL in the held-data ref.
4. Records the completion timestamp for visibility revalidation.
5. Clears `isLoading` in the request's `finally` path.

### Failed Fetches

A non-OK response is converted into an error. Real failures set `error` to true and are logged with the `useSelfFetch:` prefix. The hook does not reject the asynchronous operation to its caller; consumers observe failure through the returned `error` flag.

Abort errors are intentionally ignored. They occur during unmount, URL replacement, StrictMode cleanup, or another request becoming authoritative. Aborted requests do not overwrite data, set an error, or leave the hook loading.

## Hydration And Controlled Modes

`initialData` supports server-rendered or host-provided content:

```typescript
const result = useSelfFetch('/content/roadmap', {
  initialData: serverRoadmap,
});
```

The seeded value is rendered immediately and the first mount does not issue a duplicate request for the same URL. A later URL change does fetch, as does an explicit `reload`.

Passing `null` as the URL disables fetching. This supports controlled views, server-only rendering modes, and cases where the host has not supplied enough configuration to construct a request. When a controlled `initialData` value changes while the component remains mounted, the hook updates `data` and `dataUrl` during render so an obsolete frame is not committed first.

The effective URL also becomes `null` while `useLoadingScope` reports that the view is held. This prevents network activity inside a loading scope. If no data was supplied, `isLoading` remains aligned with the original `givenUrl`, allowing consumers to render a skeleton until the scope is released and the request can settle.

## Cancellation And Race Protection

Each request creates an `AbortController` and a local `cancelled` flag. Cleanup sets the flag and aborts the controller. Both protections are intentional:

- The abort signal stops work in the underlying fetch implementation where supported.
- The flag prevents late asynchronous writes even if a response or error reaches the JavaScript continuation after cleanup.

```mermaid
sequenceDiagram
    participant View as Content View
    participant Hook as useSelfFetch
    participant Fetch as contentFetch
    participant Server as Content Endpoint

    View->>Hook: Change URL
    Hook->>Fetch: Request URL with AbortSignal
    Fetch->>Server: GET current URL
    View->>Hook: Change URL again or unmount
    Hook->>Fetch: Abort stale request
    Fetch-->>Hook: AbortError or late response
    Hook->>Hook: Ignore because request is cancelled
    Server-->>Fetch: JSON for current request
    Fetch-->>Hook: JSON response
    Hook-->>View: Update data and dataUrl
```

This prevents a slower response for an older pagination, section, or detail URL from replacing a newer result.

## Reload And Visibility Revalidation

`reload` and visibility revalidation use the same force-reload mechanism. The mechanism clears the held URL ref and increments `reloadKey`, which causes the fetch effect to run again for the current URL.

### Manual Reload

Manual reload is intended for an error-retry affordance:

```typescript
if (result.error) {
  // Connect a retry button to result.reload.
}
```

Reloading retains the existing payload while the replacement request is in progress. Consumers that need an empty state during retry must clear the payload explicitly with `setData`.

### Visibility-Driven Revalidation

Set `revalidateOnVisibleAfterMs` to opt into event-driven freshness checks:

```typescript
const result = useSelfFetch('/content/releases', {
  revalidateOnVisibleAfterMs: 300_000,
});
```

The listener is registered only when fetching is enabled and the option is truthy. On `visibilitychange`, it:

1. Ignores events where the document is not visible.
2. Compares the current time with the last completed fetch, or the mount timestamp for seeded data.
3. Does nothing while the held data is younger than the configured threshold.
4. Forces a reload when the held data is old enough.

This avoids `setInterval` polling and therefore produces no background requests while the page is hidden or while data remains fresh. The listener is removed during effect cleanup and is safe for server rendering because effects do not run on the server.

## Data Flow

```mermaid
flowchart TD
    Input["givenUrl and options"] --> ScopeCheck{"Loading scope held?"}
    ScopeCheck -->|"Yes"| Disabled["Effective URL is null"]
    ScopeCheck -->|"No"| UrlKey["Effective URL is givenUrl"]
    Disabled --> Render["Return current state"]
    UrlKey --> HydrationCheck{"Held data URL matches?"}
    HydrationCheck -->|"Yes"| Render
    HydrationCheck -->|"No"| Start["Create AbortController"]
    Start --> Request["contentFetch with signal"]
    Request --> Response{"Response OK?"}
    Response -->|"No"| Failure["Set error"]
    Response -->|"Yes"| Parse["Parse JSON as T"]
    Parse --> Current{"Request still current?"}
    Current -->|"No"| Ignore["Ignore stale result"]
    Current -->|"Yes"| Commit["Set data, dataUrl, and timestamp"]
    Failure --> Render
    Ignore --> Render
    Commit --> Render
```

## Integration Guidance

### URL Construction

Construct one stable URL containing all response-shaping parameters. Because the URL is the request key, changing a filter, page, section, or slug should produce a different URL string.

```typescript
const url = slug
  ? `/api/onboarding/${encodeURIComponent(slug)}?section=${encodeURIComponent(section)}`
  : null;

const { data, dataUrl, isLoading, error, reload } = useSelfFetch<ResponseShape>(url);
```

The hook itself does not merge query parameters, normalize URLs, or compare request bodies.

### Stale Data Handling

`data` intentionally remains available during URL transitions. A view should use `dataUrl` when it must distinguish current data from retained data:

```typescript
const showingCurrentData = data !== null && dataUrl === url;
const showSkeleton = isLoading && !showingCurrentData;
```

This pattern lets a view choose between a smooth retained-data transition and a strict URL-matched presentation.

### Optimistic Updates

Use `setData` for local patches such as an optimistic vote count. A later successful fetch can replace that patch with server data.

```typescript
setData(previous => {
  if (!previous) return previous;
  return {
    ...previous,
    voteCount: previous.voteCount + 1,
  };
});
```

The setter follows React's `Dispatch<SetStateAction<T | null>>` contract, so callers may provide either a value or an updater function.

### Error And Loading UI

The hook separates loading and error state from the payload. Consumers should decide whether to:

- Show an initial skeleton when `isLoading` is true and no usable data exists.
- Keep retained data visible during a URL transition.
- Show an error affordance and connect it to `reload`.
- Render an empty state when a successful payload contains no records.

A failed request does not automatically erase previously accepted data.

## Dependency Boundaries

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend"] --> Package["openframe-frontend-core 0.0.977"]
    Package --> Hook["useSelfFetch"]
    Hook --> Loading["useLoadingScope"]
    Hook --> Content["contentFetch"]
    Content --> Transport["Embed Content Transport"]
```

The hook assembles behavior from two library-local dependencies:

- `useLoadingScope` determines whether the content view is currently held and should avoid fetching.
- `contentFetch` performs the configured content request and receives the hook's abort signal.

The hook does not depend on React Query, a `QueryClient`, a global cache, or a polling scheduler. This keeps the package boundary convenient for embedders that render only a subset of the application.

## Operational Considerations

- **StrictMode:** The URL-value hydration check and cancellation guard are designed for React 18 development remounts.
- **SSR:** Effects do not run during server rendering. `initialData` is the mechanism for rendering server-provided content immediately.
- **Freshness:** The age clock advances on completed fetches and starts at mount for seeded data. An SSR seed is therefore treated as newly available when the client mounts.
- **Visibility:** Revalidation is opt-in. Omitting `revalidateOnVisibleAfterMs` means no visibility listener is installed.
- **Request races:** A stale URL cannot commit data after cleanup, even if its network response arrives late.
- **Transport errors:** Abort failures are expected control flow; other failures are exposed through `error` and logged.
- **Payload validation:** The hook checks HTTP success but does not validate the JSON shape at runtime. Consumers or endpoint-specific schemas must provide that guarantee if needed.
- **Retention:** Data is retained across loading and failure transitions unless the caller explicitly replaces it.

## Testing Focus

Tests or integration checks for consumers should cover:

1. A non-null URL fetches JSON and records the URL in `dataUrl`.
2. `initialData` renders immediately and skips the matching first fetch.
3. A changed URL fetches even when the previous URL was hydrated.
4. `null` disables fetching and clears the loading state.
5. A stale request is aborted and cannot overwrite a newer request.
6. `reload` fetches the same URL again.
7. Non-OK responses set `error`, while aborts do not.
8. Visibility revalidation waits for the configured age and only runs while the document is visible.
9. `setData` supports optimistic updates without changing the held URL.
10. Loading-scope hold prevents a request while preserving the appropriate loading presentation.

## Summary

Hooks Use Self Fetch is the shared, local-state fetch primitive for selected OpenFrame content views. Its central invariant is that the URL identifies the data: URL changes trigger requests, matching held URLs avoid duplicate requests, and stale requests are prevented from committing. Around that invariant, the hook provides hydration, cancellation, retry, optimistic mutation, loading-scope integration, and optional visibility-based freshness without requiring a global query runtime.

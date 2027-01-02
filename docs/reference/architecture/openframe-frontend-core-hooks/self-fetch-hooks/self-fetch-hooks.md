# Self Fetch Hooks

The Self Fetch Hooks module provides a small, dependency-light React data-fetching primitive for content views that load their own JSON representation. It is implemented in the OpenFrame Frontend Core library and consumed by applications in this repository through the published frontend-core artifact.

The module has two public exports:

- `useSelfFetch`, the generic fetching hook.
- `UseSelfFetchResult`, the TypeScript contract for the hook result.

The implementation is deliberately based on `fetch` and React effects rather than a query-cache library. This lets embedders use self-fetching views without configuring a query client.

## Module Location And Ownership

The implementation is supplied by the OpenFrame OSS Library:

- Artifact: `@flamingo-stack/openframe-frontend-core`
- Source file: `openframe-frontend-core/src/hooks/use-self-fetch.ts`
- Verified source: [use-self-fetch.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/use-self-fetch.ts)

In this application, the hook belongs to the `openframe-frontend-core-hooks` area of the frontend module tree. It is a shared hook rather than a page-specific data service.

## Purpose And Design Goals

Self Fetch Hooks standardizes the lifecycle for content views that need to fetch a single URL and render the resulting JSON. Its design addresses several practical requirements:

1. **Optional fetching**: a `null` URL disables network activity.
2. **Server-rendered hydration**: supplied `initialData` is displayed immediately and is not fetched again for the same URL.
3. **Stale-response protection**: an old request cannot overwrite state after the URL changes.
4. **Retry support**: callers can explicitly reload the current URL.
5. **Visibility revalidation**: callers can opt into freshness checks when the document becomes visible without background polling.
6. **Embedding compatibility**: the hook uses the shared `contentFetch` utility and does not require React Query or another global query provider.

## Architecture Overview

The hook coordinates React state, a loading-scope gate, an authenticated content-fetch utility, and the browser visibility event.

```mermaid
flowchart TD
    Caller["Content View"] --> Hook["useSelfFetch"]
    Hook --> Scope["useLoadingScope"]
    Hook --> Fetcher["contentFetch"]
    Fetcher --> Endpoint["Configured Content URL"]
    Hook --> State["Data and Status State"]
    Hook --> Visibility["Document Visibility Event"]
    Visibility --> Reload["Force Reload"]
    Reload --> Hook
    State --> Caller
```

The hook itself owns request coordination and result state. Consumers decide how to render loading, not-found, error, and successful data states.

## Public API

### `useSelfFetch`

```typescript
useSelfFetch<T>(
  givenUrl: string | null,
  options?: {
    initialData?: T;
    revalidateOnVisibleAfterMs?: number;
  },
): UseSelfFetchResult<T>
```

#### URL Argument

`givenUrl` is both the fetch target and the identity of the data currently being requested. Callers should include all query parameters in the URL string. When any query parameter changes, the resulting URL changes and the hook starts a new request.

Passing `null` disables fetching. This supports controlled rendering, server-only data, missing configuration, and loading-scope suppression.

#### Options

| Option | Purpose |
| --- | --- |
| `initialData` | Seeds the result immediately and skips the initial request when it corresponds to the supplied URL. |
| `revalidateOnVisibleAfterMs` | Enables a visibility-driven refetch after the held data becomes older than the specified number of milliseconds. |

### `UseSelfFetchResult<T>`

| Field | Type | Meaning |
| --- | --- | --- |
| `data` | `T \| null` | Current payload. Previous data remains available while a replacement URL is loading. |
| `dataUrl` | `string \| null` | URL associated with `data`; `null` means no payload has landed. |
| `setData` | `Dispatch<SetStateAction<T \| null>>` | Imperatively patches or replaces data, including optimistic UI updates. |
| `isLoading` | `boolean` | Indicates an active or pending fetch for the current enabled URL. |
| `error` | `boolean` | Indicates a non-404 request failure that can be retried. |
| `notFound` | `boolean` | Indicates that the server returned HTTP 404. |
| `reload` | `() => void` | Forces a new request for the current URL. |

### Data And URL Pairing

`data` and `dataUrl` must be interpreted together. During a URL transition, `data` may contain the previous payload while `dataUrl` still identifies its origin. A consumer that must avoid displaying mismatched content should compare `dataUrl` with the current URL before trusting the payload.

## Fetch Lifecycle

The normal request path starts when fetching is enabled and the hook does not already hold data for the exact URL.

```mermaid
flowchart TD
    Start["Render with URL"] --> Enabled{{"URL enabled?"}}
    Enabled -->|"No"| Disabled["Return initial or null data"]
    Enabled -->|"Yes"| Held{{"Held data matches URL?"}}
    Held -->|"Yes"| Reuse["Reuse held data"]
    Held -->|"No"| Request["Create AbortController"]
    Request --> Loading["Set loading and clear prior status"]
    Loading --> Fetch["Call contentFetch"]
    Fetch --> Status{{"Response status"}}
    Status -->|"404"| Missing["Set notFound"]
    Status -->|"Other failure"| Failure["Set error"]
    Status -->|"Success"| Decode["Decode JSON"]
    Decode --> Commit{{"Request still current?"}}
    Commit -->|"No"| Ignore["Ignore stale result"]
    Commit -->|"Yes"| Store["Store data, URL, and timestamp"]
    Missing --> Finish["Stop loading"]
    Failure --> Finish
    Store --> Finish
```

### Disabled Mode

When the effective URL is `null`, the hook performs no request. It returns `initialData` if supplied, otherwise `null`. If a previously enabled URL becomes disabled, the hook synchronizes `isLoading` to `false` because no request remains that can settle it.

### Initial Data And Hydration

When `initialData` is defined, the hook:

- initializes `data` with that value;
- associates it with `givenUrl` through `dataUrl`;
- records the mount time as the data timestamp; and
- skips the first fetch for the same URL.

This is intended for server-rendered or host-provided data. A later URL change still fetches. A later controlled change to `initialData` updates the held data without requiring a remount.

The URL comparison is value-based rather than a one-shot hydration flag. That preserves the hydration skip across React 18 development StrictMode mount and remount cycles.

### URL Changes

The URL is a dependency of the fetch effect. When it changes, the hook starts a request for the new URL while retaining the previous `data` until replacement data arrives. The `dataUrl` field allows consumers to distinguish the old payload from the requested payload.

Every URL change also gets a fresh cancellation boundary. The cleanup function marks the old request as cancelled and aborts its `AbortController`.

### Successful Responses

A successful response is parsed as JSON and committed only if its request is still current. The hook then updates:

- `data` with the decoded payload;
- `dataUrl` with the URL that produced it;
- the internal held-URL marker, preventing an unnecessary repeat fetch; and
- the data timestamp used for visibility revalidation.

### Errors And Not Found

A 404 response sets `notFound` before the response is treated as unsuccessful. Other non-OK responses become ordinary errors. The distinction lets a view render a missing-record state for 404 while presenting retry affordances for transient failures.

Aborted requests are intentionally ignored. Aborts occur during unmount, URL replacement, StrictMode cleanup, or another cancellation path and are not reported as user-visible errors.

## Loading Scope Integration

The hook calls `useLoadingScope`. While a loading scope is active, the effective URL is forced to `null`, so the hook does not fetch. This allows a parent loading boundary to control whether a view should use supplied data or remain in its loading presentation.

The initial loading state is based on `givenUrl`, not the temporarily held URL. Consequently, a view with no initial data can still render its skeleton while it is inside a loading scope. When the scope ends, the effective URL becomes available and the normal fetch effect resolves the state.

```mermaid
stateDiagram-v2
    [*] --> ReadyToFetch
    ReadyToFetch --> ScopeHeld: Loading scope active
    ScopeHeld --> ReadyToFetch: Scope released
    ReadyToFetch --> Fetching: URL enabled and not held
    Fetching --> Loaded: Successful response
    Fetching --> Failed: Non-404 failure
    Fetching --> Missing: 404 response
    Fetching --> ReadyToFetch: URL changed or unmounted
    Loaded --> Fetching: URL changed or reload
    Failed --> Fetching: reload
    Missing --> Fetching: reload
```

## Reload And Revalidation

### Explicit Reload

`reload()` and visibility revalidation share one internal mechanism:

1. Clear the held-URL marker.
2. Increment `reloadKey`.
3. Re-run the fetch effect for the current URL.

Clearing the marker is important because the current URL may already have successful data. It ensures that a retry actually requests the same URL again.

### Visibility-Driven Revalidation

When `revalidateOnVisibleAfterMs` is set and the URL is enabled, the hook registers a `visibilitychange` listener. On a transition to visible, it compares the current time with the timestamp of the last seeded or completed payload.

A refetch occurs only when the payload age reaches the configured threshold. The hook does not use `setInterval`, so hidden tabs do not generate background requests. The listener is installed and removed through an effect, making it safe for server rendering and React StrictMode lifecycle checks.

```mermaid
sequenceDiagram
    participant View as Content View
    participant Hook as Self Fetch Hook
    participant Browser as Browser Visibility
    participant Server as Content Endpoint

    View->>Hook: Configure URL and freshness threshold
    Hook->>Server: Fetch URL when no matching data is held
    Server-->>Hook: JSON payload
    Hook-->>View: Data and completed timestamp
    Browser-->>Hook: visibilitychange to visible
    alt Data is fresh
        Hook-->>View: Keep current data
    else Data is stale
        Hook->>Server: Refetch current URL
        Server-->>Hook: Replacement JSON
        Hook-->>View: Updated data and timestamp
    end
```

## Concurrency And Cancellation

The implementation uses two complementary protections:

- An `AbortController` asks the browser to cancel the old network request.
- A local `cancelled` flag gates every state write from the old request.

The flag remains necessary because cancellation and response delivery can race. A response from an obsolete URL therefore cannot replace newer data, set an outdated error, or turn off loading for the current request.

The same guard handles unmount cleanup and React StrictMode's development-only effect replay. Expected aborts are excluded from error reporting.

## Consumer Rendering Guidance

A typical consumer should treat the returned fields as separate concerns:

1. Render a skeleton when `isLoading` is true and no usable data is available.
2. Render a not-found state when `notFound` is true.
3. Render a retry affordance when `error` is true.
4. Compare the current URL with `dataUrl` when stale data must not be shown for a new URL.
5. Use `setData` only when an optimistic or local patch is intentional.
6. Call `reload` from an error-retry control or another explicit refresh action.

The hook does not impose a UI, cache policy, schema validator, or retry backoff strategy. Those policies remain with the consuming view.

## Data Flow Summary

```mermaid
flowchart LR
    Input["URL and Options"] --> Normalize["Apply Loading Scope"]
    Normalize --> Identity["URL as Data Identity"]
    Identity --> Decision{{"Matching Data Held?"}}
    Decision -->|"Yes"| Present["Present Existing Data"]
    Decision -->|"No"| Network["contentFetch with Abort Signal"]
    Network --> Guard{{"Current Request?"}}
    Guard -->|"Yes"| Commit["Commit Payload and Timestamp"]
    Guard -->|"No"| Drop["Drop Stale Result"]
    Commit --> Present
    Retry["reload or Stale Visibility"] --> Network
```

## Integration Boundaries

### `contentFetch`

`contentFetch` is the transport boundary used by the hook. It receives the URL and an abort signal, allowing the shared content-fetch implementation to provide the application’s configured request behavior while the hook remains generic.

### `useLoadingScope`

`useLoadingScope` supplies the parent-controlled suppression signal. The hook does not own the loading scope; it only converts an active scope into disabled fetching.

### React Runtime

The hook relies on React state, effects, refs, and dispatch types. Effects are also the reason visibility listeners and network activity remain client-only; no effect executes during server rendering.

## Operational Considerations

- **Cache identity**: the complete URL is the identity. Query parameters must be folded into the URL before calling the hook.
- **Stale data**: previous data is intentionally retained during replacement fetches. Use `dataUrl` when strict URL/data alignment is required.
- **404 handling**: `notFound` is distinct from `error`; consumers should not assume every failed request is retryable in the same way.
- **Freshness**: visibility revalidation is opt-in and event-driven. It is not a general-purpose polling mechanism.
- **Optimistic updates**: `setData` changes local state only. A consumer must perform any server mutation separately and decide when to reload or reconcile.
- **Request cancellation**: callers do not need to manage an `AbortController`; URL changes and unmounts are handled internally.
- **Embedding**: no query-client provider is required, which keeps the hook suitable for embedded views.

## Testing And Maintenance Focus

Changes to this module should preserve the following observable behaviors:

- `null` URLs never issue a request.
- Initial data is rendered immediately and does not refetch for the same URL.
- Changing the URL cannot allow the old response to overwrite the new request.
- Aborts do not set `error` or log a failure.
- 404 responses set `notFound`.
- Other non-OK responses set `error` and stop loading.
- `reload()` refetches even when the current URL already has data.
- Visibility revalidation fetches only when visible data is older than the configured threshold.
- Listener and request cleanup is safe under unmount and StrictMode effect replay.
- A controlled `initialData` change updates the displayed payload without leaving a stale loading state.

## Summary

Self Fetch Hooks is the shared, generic fetch lifecycle for self-contained content views in OpenFrame Frontend Core. It combines URL-keyed data ownership, SSR hydration, loading-scope suppression, cancellation-safe effects, explicit retry, and optional visibility freshness into one small result contract. The consuming view remains responsible for presentation and mutations, while the hook provides predictable request coordination and status reporting.

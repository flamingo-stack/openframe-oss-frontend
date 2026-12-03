# Hooks Use Agent Identities

The Hooks Use Agent Identities module provides the client-side read path for AI-agent identity icons. It is supplied by the `@flamingo-stack/openframe-frontend-core` library and consumed by this repository's web application. The module combines a server-backed identity lookup with React Query caching, authenticated embed transport, credential-change notifications, cancellation, and failure-aware retry behavior.

Its primary purpose is to let agent marks and other UI surfaces resolve a stable icon for an agent slug without repeatedly requesting the same endpoint during a page lifetime.

## Module Scope

The module exports two core identities:

- `AgentIdentityIcon`, the shape of one agent's icon and accent metadata.
- `useAgentIdentities`, the React hook that retrieves and caches icons keyed by agent slug.

The implementation is defined in the upstream library source file [`use-agent-identities.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/use-agent-identities.ts). In this application, it runs as part of the `@flamingo-stack/openframe-frontend-core` dependency.

## Architectural Position

The hook sits between UI identity consumers and the hub's public AI-agent identity endpoint. It does not render the icon itself and does not fetch individual images. Instead, it retrieves the complete set of identities once, normalizes the response into a slug-keyed map, and leaves presentation to callers such as agent-mark or agent-identity components.

```mermaid
flowchart LR
    Caller["Agent identity consumer"] --> Hook["useAgentIdentities"]
    Hook --> Query["React Query cache"]
    Hook --> Auth["Authenticated embed transport"]
    Auth --> Fetch["contentFetch"]
    Fetch --> Endpoint["GET /api/ai-agents"]
    Endpoint --> Normalize["Slug-keyed icon map"]
    Normalize --> Query
    Query --> Caller
```

### Dependency Responsibilities

| Dependency | Responsibility |
| --- | --- |
| React Query | Shares requests by endpoint, stores the result indefinitely, manages retries, focus and reconnect events, and exposes query state. |
| `contentFetch` | Performs the content request through the library's embed-aware transport. |
| `hasEmbedAuthAdapter` | Identifies whether the host has registered a request-signing adapter before an attempt is sent. |
| `subscribeEmbedCredentialSource` | Notifies mounted callers when an adapter or credential becomes available. |
| `isRetryableStatus` | Classifies statuses such as transient server or throttling responses. |
| `answeredAfterRefresh` | Prevents a 401 that already followed credential refresh from entering another retry cycle. |
| React effects | Cancel inactive timed requests, respond to credential reports, and log terminal failures. |

## Data Model

### Agent Identity Icon

`AgentIdentityIcon` represents the identity data returned for one agent:

| Property | Type | Meaning |
| --- | --- | --- |
| `name` | `string \| null \| undefined` | A library glyph name, when the identity uses a standard icon. |
| `url` | `string \| null \| undefined` | An uploaded picture URL, when the identity uses an image. |
| `props` | `Record<string, unknown> \| null \| undefined` | Additional icon properties supplied by the server. |
| `accent` | `string \| null \| undefined` | The server-stored accent color, normally a hexadecimal value. An unset accent allows the platform accent to be used by presentation code. |

The module also defines an internal map type equivalent to a read-only record from an agent slug to an icon, `null`, or `undefined`. The hook itself returns the normalized map rather than the original array response.

### API Path

The default endpoint is:

```text
/api/ai-agents
```

The endpoint is described as the hub path. Embedders can pass a different endpoint so that their proxy can prefix or rewrite the request while retaining the same cache and retry behavior for that endpoint.

The expected response shape is an object containing an optional `agents` array. Each array item may contain a `slug` and an `icon`:

```json
{
  "agents": [
    {
      "slug": "mingo",
      "icon": {
        "name": "sparkles",
        "url": null,
        "props": null,
        "accent": "#5efaf0"
      }
    }
  ]
}
```

Only entries with both a truthy slug and a truthy icon are inserted into the returned map. Missing, null, or malformed entries are ignored rather than represented as map entries.

## Hook API

```typescript
useAgentIdentities(
  endpoint?: string,
  enabled?: boolean,
): Readonly<Record<string, AgentIdentityIcon | null | undefined>> | undefined
```

### Parameters

- `endpoint` defaults to `/api/ai-agents`. It is part of the React Query key, so different endpoints have independent cached results.
- `enabled` defaults to `true`. When `false`, the query does not issue a request and any inactive timed request for the endpoint is cancelled.

### Return Value

- Before a successful response, the hook returns `undefined`.
- After a successful response, it returns a read-only slug-keyed icon map. Because the map is normalized from the server response, a missing slug should be treated as an identity that was not returned.
- When the request fails, the hook continues returning the last available query data if React Query has any; otherwise it returns `undefined`. The implementation logs the failure to the console, including the endpoint and the retry policy explanation.

## Request And Cache Flow

Every request is keyed as `['agent-identities', endpoint]`. Consequently, callers using the same endpoint share one query and one result. The cache is configured with both an infinite stale time and an infinite garbage-collection time:

- A successful identity read is never considered stale during the page lifetime.
- A cached result is not discarded merely because observers temporarily unmount.
- An administrator changing an identity does not automatically update an already open page; a new page lifetime or an explicit query invalidation is required.

```mermaid
flowchart TD
    Start["Caller mounts"] --> Enabled{"Enabled?"}
    Enabled -->|"No"| Held["No request is sent"]
    Enabled -->|"Yes"| Key["Build endpoint query key"]
    Key --> Cached{"Cached result exists?"}
    Cached -->|"Yes"| Return["Return shared icon map"]
    Cached -->|"No"| Request["Fetch the identities endpoint"]
    Request --> Status{"Response succeeds?"}
    Status -->|"Yes"| Map["Filter and normalize agents"]
    Map --> Store["Store indefinitely"]
    Store --> Return
    Status -->|"No"| Failure["Classify read failure"]
    Failure --> Retry["Apply failure-specific policy"]
```

## Authentication And Credential Coordination

The hook is designed for hosts that may register an embed authentication adapter after the component tree has mounted. Before each request, it records:

- Whether no embed adapter was registered, as `unsigned`.
- The number of credential or adapter reports observed before the request, as `reports`.

Credential reports are counted once per synchronous event turn, even if several mounted hook instances receive the same notification. This lets a later 401 distinguish between two situations:

1. The request was sent before the host had a credential or adapter, and the host now has one.
2. The request was sent with the current credential and the same credential still exists.

When `subscribeEmbedCredentialSource` reports a new credential source, the hook:

- Records the report.
- Leaves an in-flight request alone, allowing its response to classify itself.
- Refetches an idle query unless its previous failure is terminal.
- Avoids repeatedly refetching a terminal 401, which could trigger an unnecessary refresh cycle during sign-in.

This behavior is especially important for embedded applications: the identities provider can mount once for the whole page, while authentication becomes available later.

## Failure Classification

The internal error classification is based on what could make the next request succeed:

| Classification | Meaning | Timer Retry | Focus Or Reconnect | Credential Report |
| --- | --- | ---: | ---: | ---: |
| `transient` | The request failed because of a temporary network or retryable server condition. | Yes | Yes | Yes, through normal query behavior |
| `stale` | A 401 was returned by a request that was sent without the credential the host holds now. | Yes | No, unless the resulting failure becomes transient | Yes |
| `unauthorized` | The request was refused and no newer credential is known. | No | No | Yes |
| `final` | The host refused to send, the response is a non-retryable 4xx, the refreshed credential still failed, or the response shape is not usable. | No | No | No automatic refetch |

A network `TypeError` from the fetch operation or response-body read is converted to `transient`. Other thrown errors are treated as terminal because they may represent a host transport refusal or an invalid response rather than a condition that another request can fix.

## Retry Policy

The hook permits three additional timed attempts for transient and stale failures. The retry delay grows geometrically:

| Attempt | Delay |
| ---: | ---: |
| First retry | 2 seconds |
| Second retry | 6 seconds |
| Third retry | 18 seconds |

React Query holds retry work while the page is hidden or offline. After timed attempts are exhausted:

- A transient failure may be requested again when the window regains focus.
- A transient failure may be requested again when the browser reconnects.
- A credential-source notification may cause a refetch when the query is idle and not terminal.
- A stale failure receives its timed retry, but it does not use focus or reconnect as a generic retry trigger.
- An unauthorized or final failure is not retried on a timer.

The implementation specifically treats a 401 after a refresh as final. This prevents a failed refreshed credential from causing repeated refresh and sign-in rotation. A non-401 response that is not classified as retryable is also final.

## Lifecycle And Cancellation

The hook listens to changes in `endpoint` and `enabled` through an effect:

- When disabled, it checks whether the exact endpoint query is inactive and cancels it if so.
- When enabled, it subscribes to credential-source reports.
- On cleanup, it unsubscribes and schedules a microtask that cancels a timed request if no observer still needs that endpoint.

The active-observer check matters when multiple callers use the same endpoint. Disabling one caller must not cancel a request still needed by another caller.

The request receives React Query's `AbortSignal`, so cancellation can terminate the underlying `contentFetch` operation.

## End-To-End Process Flow

```mermaid
sequenceDiagram
    participant View as "Identity consumer"
    participant Hook as "useAgentIdentities"
    participant Query as "React Query"
    participant Host as "Embed auth host"
    participant Hub as "AI-agent endpoint"
    View->>Hook: Mount with endpoint and enabled
    Hook->>Query: Observe agent-identities query
    Query->>Hook: Provide AbortSignal
    Hook->>Host: Check adapter and credential report count
    Hook->>Hub: GET /api/ai-agents
    Hub-->>Hook: Response with agent records
    Hook->>Hook: Filter records and key icons by slug
    Hook->>Query: Store icon map indefinitely
    Query-->>View: Return shared icon map
    Host-->>Hook: Report credential source change
    Hook->>Query: Refetch only when idle and eligible
```

## Integration Guidance

### Choosing The Endpoint

Use the default path when the host exposes the hub endpoint directly. Pass a proxy endpoint when the embedding host owns the route or needs to add a path prefix. Because the endpoint is part of the cache key, changing it intentionally switches to a separate identity cache.

### Choosing The Enabled State

Set `enabled` to `false` until a host-managed session is ready when the application knows that requests must be authenticated. This avoids sending an unsigned request that could initiate an unwanted refresh. Once the session or adapter is ready, set it to `true`; the hook can then perform the read.

### Consuming The Map

Callers should treat the result as asynchronous and tolerate missing identities:

```typescript
const icons = useAgentIdentities('/api/ai-agents', sessionReady);
const icon = icons?.[agentSlug];
```

Presentation code can use `icon.name`, `icon.url`, `icon.props`, and `icon.accent` according to the icon rendering contract. The hook does not select a fallback glyph, download an image, or apply the accent; those are responsibilities of the consuming identity or mark component.

### Handling Missing Data

An absent map before the request completes is expected. An absent slug after success means the server did not return a usable icon for that slug. The documented terminal-error behavior is an empty identity box for marks without a held identity, with the detailed reason available through the console error emitted by the hook.

## Operational Considerations

- The endpoint serves the whole identity set, so one failed read affects all identity consumers using that endpoint.
- Infinite freshness is deliberate: identity edits are expected to take effect on a later page lifetime rather than interrupting the current page.
- Credential events are the authoritative trigger for authentication-related recovery; generic focus and reconnect events must not repeatedly refresh a session.
- A terminal error is logged in production as well as development because an empty mark otherwise provides no visible explanation.
- Query cancellation is observer-aware, preserving shared work for other mounted consumers.

## Testing And Troubleshooting

When diagnosing identity loading:

1. Confirm that the hook is enabled only after the required host session or adapter is ready.
2. Verify that the endpoint returns an object with an `agents` array and that each usable record has both a slug and an icon.
3. Check the console for the `[AgentIdentity]` error emitted after a query enters an error state.
4. Distinguish a transient network or retryable status from a terminal 401 or other 4xx response using the failure classification.
5. If multiple endpoint values are being passed, verify that the variation is intentional because each value creates a separate cache entry.
6. If an identity was edited while the page was open, remember that infinite stale time prevents automatic refresh; invalidate or refetch the corresponding query through the application's query policy, or load a new page lifetime.

## Summary

Hooks Use Agent Identities is a small but stateful integration layer around the AI-agent identity endpoint. It provides a shared, page-lifetime cache of slug-keyed icons, coordinates delayed embed authentication, retries only failures that can plausibly recover, and avoids destructive refresh loops for stable authorization failures. Its output is intentionally presentation-neutral: consumers receive identity metadata and decide how to render the mark, image, glyph, and accent.

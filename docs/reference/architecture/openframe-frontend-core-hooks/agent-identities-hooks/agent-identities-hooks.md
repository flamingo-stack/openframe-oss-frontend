# Agent Identities Hooks

The Agent Identities Hooks module provides the client-side identity lookup used by OpenFrame agent marks and related UI surfaces. It reads the public identities of AI agents from the hub, normalizes the response into a slug-keyed icon map, and coordinates caching, retrying, credential changes, and request cancellation through TanStack Query.

The implementation is supplied by the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core` and is consumed at runtime by this repository's web application.

## Purpose and Scope

The module solves a narrow but important problem: agent identity data must be available to visual components without causing duplicate requests or repeatedly refreshing an authentication session.

It provides:

- `AgentIdentityIcon`, the data contract for an agent's glyph, uploaded image, accent, and display name.
- `AgentIdentityIcons`, a read-only map keyed by agent slug.
- `AGENT_IDENTITIES_API_PATH`, the default hub endpoint, `/api/ai-agents`.
- `useAgentIdentities`, the React hook that fetches, caches, exposes, and conditionally re-fetches identity data.

The hook does not render marks, resolve agent-specific colors, or upload identity assets. It supplies the identity data required by those presentation layers.

## Source and Ownership

The implementation is defined in [`use-agent-identities.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/use-agent-identities.ts) in the OpenFrame OSS Library. In this frontend repository, the module is part of the `openframe-frontend-core-hooks` area and is represented by the `agent-identities-hooks` module.

## Architecture Overview

The module sits between agent-mark consumers, the authenticated content-fetch layer, and TanStack Query. The hook owns request policy, while lower-level utilities own the mechanics of embedding credentials and fetching content.

```mermaid
flowchart TD
    Consumer["Agent mark or identity-aware UI"] --> Hook["useAgentIdentities"]
    Hook --> Query["TanStack Query cache"]
    Hook --> Fetch["contentFetch"]
    Fetch --> Auth["Embed-authenticated fetch utilities"]
    Auth --> Endpoint["/api/ai-agents"]
    Endpoint --> Normalize["Slug-keyed identity map"]
    Normalize --> Query
    Query --> Hook
    Hook --> Consumer
    Credential["Credential source events"] --> Hook
```

## Core Contracts

### Agent Identity Icon

`AgentIdentityIcon` describes the visual and descriptive identity associated with an agent:

| Property | Type | Meaning |
|---|---|---|
| `name` | `string \| null \| undefined` | Library glyph name, when the identity uses a built-in icon. |
| `url` | `string \| null \| undefined` | Uploaded image URL, when the identity uses an image. |
| `props` | `Record<string, unknown> \| null \| undefined` | Additional icon properties passed through from the identity definition. |
| `accent` | `string \| null \| undefined` | Server-provided accent color, normally represented as a hexadecimal value. |
| `agentName` | `string \| null \| undefined` | The agent's display name. This is added from the response's top-level agent name when present. |

An identity can carry a glyph name, an uploaded image URL, both, or neither. The hook preserves the icon payload and does not select the final rendering strategy.

### Agent Identity Icons

`AgentIdentityIcons` is a read-only record:

```typescript
Readonly<Record<string, AgentIdentityIcon | null | undefined>>
```

Each key is an agent slug. Entries are only created for response records that have both a truthy `slug` and a truthy `icon`. A missing response body, missing agents array, malformed record, or agent without an icon therefore contributes no entry rather than an empty placeholder.

### Endpoint

`AGENT_IDENTITIES_API_PATH` is `/api/ai-agents`. The endpoint is described as the hub path; embedding hosts can provide a proxy-prefixed endpoint by passing a different `endpoint` argument to the hook.

## Request and Normalization Flow

The server response is expected to have this general shape:

```json
{
  "agents": [
    {
      "slug": "mingo",
      "name": "Mingo AI",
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

The implementation performs the following steps:

1. Capture whether an embed authentication adapter exists and the current credential-report count.
2. Call `contentFetch(endpoint, { signal })`, allowing the query's abort signal to cancel the request.
3. Convert network-level `TypeError` failures, including offline and interrupted body reads, into transient read failures.
4. Reject non-success HTTP responses using a failure classification based on status and credential state.
5. Parse the JSON response.
6. Iterate over `body.agents`, ignoring records without a slug or icon.
7. Add the response-level `name` to the copied icon as `agentName` when a name is present.
8. Return the resulting slug-keyed map.

```mermaid
flowchart TD
    Start["Fetch agent identities"] --> Capture["Capture adapter and credential state"]
    Capture --> Read["Call contentFetch with AbortSignal"]
    Read --> Network{{"Network or body TypeError?"}}
    Network -->|"Yes"| Transient["Classify as transient"]
    Network -->|"No"| Status{{"HTTP response successful?"}}
    Status -->|"No"| Refusal["Classify HTTP refusal"]
    Status -->|"Yes"| Parse["Parse JSON body"]
    Parse --> Records["Read agents array"]
    Records --> Filter["Keep records with slug and icon"]
    Filter --> Map["Copy icon and attach agentName"]
    Map --> Result["Return slug-keyed map"]
    Transient --> Retry["Apply query retry policy"]
    Refusal --> Retry
```

## Query Identity and Cache Lifetime

The query key is a two-element tuple containing the literal `agent-identities` and the requested endpoint:

```typescript
['agent-identities', endpoint]
```

This has several consequences:

- All callers using the same endpoint share one query and one in-flight request.
- Different endpoints receive independent cache entries.
- Successful identity data is treated as immutable for the page lifetime through `staleTime: Infinity`.
- Cached entries are retained for the page lifetime through `gcTime: Infinity`.
- An administrator changing an identity does not automatically update an already-open page; a new page or an explicit enable cycle is required.
- A later caller can re-trigger an unresolved or failed query according to TanStack Query's mount behavior.

The hook returns `undefined` while the request has not produced data and when the query cannot currently provide a result. A successful response returns the normalized map, including an empty map when the server returns no usable identity records.

## Authentication and Credential Coordination

The hook is designed for both direct and embedded hosts. `contentFetch` and the embed-authenticated fetch utilities determine how a request is sent, while this module determines when it is safe or useful to ask again.

### Enabled State

The `enabled` argument defaults to `true`. A host with a session that is still being established can pass `false` to prevent the request from being sent. When disabled, the effect cancels an active or scheduled query if no enabled observer remains.

When `enabled` becomes true, the hook subscribes to `subscribeEmbedCredentialSource`. A credential report represents either a newly reported credential or adapter registration. The report is counted once per synchronous event even if several hook instances receive the same event.

### Stale 401 Detection

Each attempt records:

- Whether it was sent without an authentication adapter.
- The credential-report count at send time.

A 401 is classified as `stale` when the host now has authentication information that the request did not carry. This covers an unsigned request sent before adapter registration and a request sent before a newly reported credential. The next attempt can then use the newer host state.

A 401 is classified as `unauthorized` when no new credential or adapter registration explains it. It is not retried on a timer or on generic focus and reconnect events, because asking again could trigger another refresh and rotate or disrupt an in-progress session.

A 401 returned after an authentication refresh has already been attempted is classified as `final`, since repeating the read is not expected to change the result.

## Failure Classification and Retry Policy

The module uses four internal failure categories:

| Failure | Meaning | Automatic action |
|---|---|---|
| `transient` | The same request may succeed later, such as a network interruption, 408, 429, or 5xx response. | Retry on a timer, then on focus or reconnect. |
| `stale` | The request was sent with less authentication state than the host now holds. | Retry on a timer so the next request carries the newer state. |
| `unauthorized` | Authentication is still refused and no new credential explains the response. | Wait for a credential report. |
| `final` | Repeating the request is not expected to change the result. | Do not retry automatically. |

Retryable HTTP status codes are delegated to `isRetryableStatus`. Network and body-read `TypeError` failures are also transient. Other thrown errors, including host-side refusal to send and an unexpected response shape, are final.

The timed retry policy allows three additional attempts. The delay is exponential with a base of two seconds and a multiplier of three, producing delays of two, six, and eighteen seconds based on the retry count used by the query configuration. TanStack Query holds retries while the page is hidden or offline when its focus and online managers indicate that condition.

```mermaid
stateDiagram-v2
    [*] --> Initial
    Initial --> TimedRetry: transient or stale failure
    TimedRetry --> TimedRetry: retry budget remains
    TimedRetry --> EventWait: retry budget exhausted and transient
    TimedRetry --> CredentialWait: retry budget exhausted and unauthorized
    Initial --> CredentialWait: unauthorized failure
    Initial --> Final: final failure
    EventWait --> Fetching: window focus or reconnect
    CredentialWait --> Fetching: credential report
    Fetching --> Success: successful response
    Fetching --> TimedRetry: transient or stale failure
    Fetching --> Final: final failure
    Success --> [*]
    Final --> [*]
```

## Event-Driven Re-Fetching

The hook intentionally distinguishes events that can change a response from events that merely repeat the same request.

### Credential Reports

On a credential report, the hook:

1. Increments the shared report counter once for the event.
2. Leaves an in-flight request alone so its recorded send state can classify a possible 401.
3. Re-fetches an idle query unless its last failure was final.

This permits a stale or unauthorized read to recover when the host obtains usable credentials without causing duplicate requests from every mounted consumer.

### Window Focus and Reconnect

`refetchOnWindowFocus` and `refetchOnReconnect` are enabled only when the current error is transient. These events can help after a temporary network failure, but they do not retry authorization failures or final protocol errors.

### Disabling the Hook

When `enabled` is false, the hook cancels the query if it has no active enabled observer. Cleanup also performs the same check in a microtask so a query is not left running after the last caller switches endpoint or becomes disabled.

## Component Interaction

```mermaid
sequenceDiagram
    participant UI as Identity-aware UI
    participant Hook as useAgentIdentities
    participant Cache as TanStack Query
    participant Fetch as contentFetch
    participant Host as Embed auth host
    participant API as Agent identities endpoint

    UI->>Hook: Mount with endpoint and enabled state
    Hook->>Cache: Find or create endpoint query
    Cache->>Fetch: Start request with abort signal
    Fetch->>Host: Ask host to prepare authenticated request
    Host->>API: Send GET request
    API-->>Fetch: Return agents and icons
    Fetch-->>Cache: Return normalized icon map
    Cache-->>Hook: Publish shared data
    Hook-->>UI: Return slug-keyed identities
    Host-->>Hook: Report credential change
    Hook->>Cache: Re-fetch idle failed query when eligible
```

## Integration Guidance

### Choosing an Endpoint

Use the default endpoint when the application can reach the hub path directly. Pass a proxy-prefixed endpoint when an embedding host routes hub requests through its own origin. Because the endpoint is part of the query key, use one stable string for all consumers that should share data.

### Choosing `enabled`

Keep `enabled` false until the host's authentication setup has completed when requests must be signed. Switch it to true after the session or embed adapter is ready. Avoid toggling it repeatedly as a substitute for ordinary polling; toggling is primarily the explicit recovery mechanism for final failures.

### Consuming the Result

Treat `undefined` as loading or unavailable data. Treat an empty object as a successful response with no usable identities. Consumers should use the agent slug to look up an icon and should provide a deliberate visual fallback when the slug is absent from the map.

The hook does not guarantee that `url` is accessible without additional authentication. Image rendering should use the application's authenticated asset or image utilities where required.

## Operational Behavior

A failure is logged in production as well as development. The message identifies the endpoint and explains that an agent mark whose identity is not held will appear as an empty box. The error object includes the internal failure classification, which helps diagnose whether the issue was transient, authentication-related, or final.

The module deliberately favors session stability over aggressive retrying:

- It retries temporary transport and server failures.
- It retries a request that was demonstrably sent with stale credentials.
- It waits for a credential event rather than repeatedly provoking authentication refreshes.
- It never treats successful identity data as stale during the page lifetime.

## Dependencies and Related Runtime Areas

The module's direct implementation dependencies are:

- TanStack Query's `useQuery`, `useQueryClient`, query cache, retry callbacks, focus handling, reconnect handling, and cancellation.
- The OpenFrame OSS Library embed-authenticated fetch utilities: `answeredAfterRefresh`, `hasEmbedAuthAdapter`, `isRetryableStatus`, and `subscribeEmbedCredentialSource`.
- The OpenFrame OSS Library content-fetch utility, `contentFetch`.
- React's `useEffect` for credential subscriptions, cancellation cleanup, and error reporting.

The module is adjacent to agent identity presentation components such as Agent Identity and Agent Mark in the component library. Those components consume identity information, while Agent Identities Hooks remains responsible for obtaining and retaining the server-backed identity map.

## Design Invariants

Maintainers should preserve these invariants when modifying the module:

1. The endpoint must remain part of the query key so proxy and direct-host data cannot collide.
2. Successful data must remain infinitely fresh unless the product explicitly adds an identity invalidation mechanism.
3. A credential event must not cause duplicate fetches from multiple hook instances.
4. In-flight requests must retain their send-time credential snapshot for correct stale-401 classification.
5. Final authentication failures must not be retried on a timer or on ordinary focus and reconnect events.
6. Disabled callers must not leave a query retrying after the last enabled observer is gone.
7. Records without both a slug and icon must not enter the returned map.
8. The abort signal supplied by TanStack Query must be passed to `contentFetch`.

## Summary

Agent Identities Hooks is the identity-data boundary for agent-aware frontend UI. It converts the hub's agent list into a stable slug-keyed map and uses TanStack Query to share that map across callers. Its retry and credential logic is intentionally conservative: temporary failures can recover automatically, stale credentials can be replaced, and persistent authorization or protocol failures wait for an explicit state change instead of destabilizing the host session.

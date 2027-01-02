# Ticket Engagements Hooks

The Ticket Engagements Hooks module provides the client-side timeline query for a single ticket. It retrieves ticket engagements and their attachments only when a ticket's conversation drawer needs them, rather than loading this relatively expensive data with the ticket list. The module is implemented in the OpenFrame Frontend Core library and is consumed at runtime by the OpenFrame OSS Frontend web application.

Source implementation: [use-ticket-engagements.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/tickets/hooks/use-ticket-engagements.ts)

## Purpose and Scope

Ticket Engagements Hooks is responsible for:

- Fetching the conversation timeline for one real ticket.
- Representing notes, customer messages, and their file attachments in a common shape.
- Deferring the request until the caller has enabled it and an authenticated identity is available.
- Avoiding requests for optimistic tickets whose identifiers begin with `temp-`.
- Exposing loading, fetching, success, error, and manual-refetch state to the drawer or another timeline consumer.
- Re-reading a timeline when attachment URLs are temporarily absent, allowing the hub to sign those files on a later read.
- Coordinating cache and retry behavior through TanStack Query.

The module does not manage the ticket list, create engagements, upload files, or render the drawer. It is a focused read hook and data contract for the ticket timeline.

## Position in the System

The hook belongs to the `ticket-hooks-and-engagements` area of the OpenFrame Frontend Core component library. The frontend application calls the library hook, while the hook delegates authenticated transport to the shared embed fetch utility and receives endpoint configuration from the chat runtime.

```mermaid
flowchart LR
    TicketDrawer["Ticket timeline drawer"] --> TicketHook["useTicketEngagements"]
    TicketHook --> Runtime["Chat runtime endpoint config"]
    TicketHook --> Identity["useChatIdentity"]
    TicketHook --> Query["TanStack Query"]
    TicketHook --> Fetch["embedAuthedFetch"]
    Fetch --> Endpoint["POST /api/chat/agent/list-engagements"]
    Endpoint --> Hub["Ticket engagement services"]
    Query --> TicketDrawer
```

The request uses the runtime's `endpoints.listEngagementsUrl` when configured. If that value is absent, the hook falls back to `/api/chat/agent/list-engagements`.

## Public API

### `TicketEngagementFile`

`TicketEngagementFile` describes a file attached to an engagement:

| Property | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Stable file identifier used to track missing links. |
| `name` | `string \| null` | Display name supplied by the service. |
| `url` | `string \| null` | Signed or otherwise usable file URL. It can initially be absent. |
| `mime` | `string \| null` | MIME type when known. |
| `size` | `number \| null` | File size when known. |

### `TicketEngagement`

`TicketEngagement` is the normalized timeline item returned by the hook:

| Property | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Engagement identifier. |
| `body` | `string \| null` | Engagement text, when present. |
| `authorId` | `string \| null` | Source author identifier. |
| `authorRole` | `'customer' \| 'support'` | Whether the item is customer-authored or support-authored. |
| `authorName` | `string \| null` | Resolved display name. Support names can come from a matched employee profile; customer names can be absent for new messages. |
| `authorEmail` | `string \| null` | Resolved author email, useful for identifying the current user. |
| `authorAvatarUrl` | `string \| null` | Support avatar URL when a matching employee profile exists. Customer avatars are resolved live for the current user. |
| `createdAt` | `string` | Creation timestamp. |
| `attachments` | `TicketEngagementFile[]` | Files associated with the engagement. |

The `authorRole`, `authorName`, `authorEmail`, and `authorAvatarUrl` fields allow the drawer to use one timeline model for both HubSpot notes and customer-channel messages. The hook itself does not resolve these values; it passes through the server response.

### `UseTicketEngagementsReturn`

`useTicketEngagements` returns:

| Property | Type | Meaning |
| --- | --- | --- |
| `engagements` | `TicketEngagement[]` | Timeline data, or an empty array before data is available. |
| `isLoading` | `boolean` | Whether the caller should show the initial timeline loading state. |
| `isFetching` | `boolean` | Whether any query request is currently in flight, including background reads. |
| `hasLoaded` | `boolean` | Whether at least one successful read has produced query data, including an empty timeline. |
| `error` | `Error \| null` | The latest query error, if any. |
| `refetch` | `() => void` | Starts a manual query refetch and intentionally does not expose the promise. |

## Hook Inputs and Eligibility

```typescript
useTicketEngagements(
  externalTicketId: string | null | undefined,
  enabled = true,
): UseTicketEngagementsReturn
```

The hook evaluates eligibility in two stages:

1. **Fetchable ticket:** `enabled` is true, the external ticket ID is present, and the ID does not start with `temp-`.
2. **Query-enabled ticket:** the ticket is fetchable, the identity is not anonymous, and the identity has a user email.

This distinction is important. A real ticket can be considered loading while identity resolution is still in progress, even though the TanStack Query request cannot begin yet. Optimistic, disabled, or resolved-anonymous tickets do not issue a timeline request.

```mermaid
flowchart TD
    Start["Hook receives ticket ID and enabled flag"] --> Fetchable{"Enabled, ID present, and not temp?"}
    Fetchable -->|"No"| Ineligible["No timeline request"]
    Fetchable -->|"Yes"| IdentityReady{"Authenticated identity with email?"}
    IdentityReady -->|"No, identity loading"| InitialLoading["Report initial loading state"]
    IdentityReady -->|"No, anonymous"| Anonymous["Remain inactive and not loading"]
    IdentityReady -->|"Yes"| QueryEnabled["Enable TanStack Query"]
    QueryEnabled --> Request["POST ticket_id to engagements endpoint"]
    Request --> Result["Return timeline state"]
```

## Query Identity and Isolation

Each query uses the key:

```typescript
['ticket-engagements', externalTicketId, identityKey]
```

`identityKey` is the current user's email, or `anon` when no email is available. Including identity in the key prevents timeline state from being shared accidentally between different authenticated identities. The hook also computes the query hash so its cache subscription reacts only to the corresponding ticket-and-identity query.

The hook configures the query with the following behavior:

- `staleTime: 0`: every mounted read is treated as immediately stale.
- `gcTime: 0`: query data is not retained for later reuse after the query is no longer observed.
- `refetchOnMount: 'always'`: opening the timeline reads current service state.
- `refetchOnWindowFocus: true`: returning to the page can refresh the timeline.
- No interval polling: live ticket updates are expected to invalidate the query through the ticket live provider; mount and focus refetches remain the fallback when no stream event is available.

This deliberately favors current HubSpot truth over long-lived client caching. A newly arrived support response should not remain hidden because an older timeline is still considered fresh.

## Request and Response Flow

The query function performs an authenticated `POST` request with the ticket ID in the JSON body. A non-OK response becomes an `Error` containing the HTTP status and up to the first 200 characters of the response text. A successful JSON response is accepted only when `engagements` is an array; otherwise the hook returns an empty timeline.

```mermaid
sequenceDiagram
    participant Drawer as Timeline drawer
    participant Hook as useTicketEngagements
    participant Query as TanStack Query
    participant Fetch as embedAuthedFetch
    participant Service as Engagement endpoint

    Drawer->>Hook: Provide ticket ID and enabled state
    Hook->>Query: Resolve query key and eligibility
    Query->>Fetch: POST with ticket_id
    Fetch->>Service: Authenticated request through embed proxy
    Service-->>Fetch: JSON response or HTTP error
    Fetch-->>Query: Response
    Query-->>Hook: Data, fetching, and error state
    Hook-->>Drawer: Engagements and timeline state
```

The server-side route described by the implementation comment is expected to enforce ticket ownership for self-scoped sources before reading notes. This protects against enumerating another customer's notes by guessing a ticket ID. The client hook relies on that server-side authorization and does not attempt to reproduce it locally.

## Loading and Error Semantics

`isLoading` is intentionally broader than TanStack Query's raw `isLoading` state. For a fetchable ticket, it remains true while identity is resolving and while the first enabled query has no data. This prevents a drawer from briefly rendering the ticket body, then switching to a skeleton when identity becomes available.

The initial loading state ends when one of the following occurs:

- A successful query returns data, including an empty array.
- The query has failed after its retries are exhausted and no request is currently running.
- The ticket is not fetchable.
- The viewer is resolved as anonymous.

Once data exists, a background refetch does not re-display the initial skeleton. `isFetching` remains available for a smaller background activity indicator. `hasLoaded` is based on the presence of query data, so an empty but successful timeline is distinguishable from a timeline that has never succeeded.

```mermaid
stateDiagram-v2
    [*] --> WaitingForIdentity: Fetchable ticket
    WaitingForIdentity --> FirstRead: Authenticated identity ready
    FirstRead --> ShowingTimeline: Successful read
    FirstRead --> FailedRead: Retries exhausted
    ShowingTimeline --> BackgroundRead: Focus, mount, stream invalidation, or manual refetch
    BackgroundRead --> ShowingTimeline: Read succeeds
    BackgroundRead --> ShowingTimeline: Read fails and prior data remains
    FailedRead --> FirstRead: Manual refetch
    ShowingTimeline --> [*]: Ticket is no longer observed
```

## Attachment Relinking

Attachment URLs can be missing on an otherwise successful read because the hub signs a ticket's files during a short window. The module detects those files and schedules bounded follow-up reads.

The `unlinkedFiles` helper collects IDs for attachments whose `url` is falsy. After every query success or error, a cache subscription calls `scheduleRelink` for the matching query. `nextRelink` from the sibling relink-budget implementation determines whether another read is needed and when it should occur.

The relink schedule is bounded to up to three follow-up requests at approximately 2, 4, and 8 seconds. The budget is held in a `WeakMap` keyed by the query, so multiple drawers observing the same query share the same run. A new missing link can start a new run after a previous run has ended.

A scheduled relink is sent only when all of these conditions hold:

- The query is still active.
- No other fetch is in progress.
- The browser is focused.
- The browser is online.

If one of those conditions is false when the timer fires, no immediate request is sent. A later query result gets another opportunity to schedule the next read. This avoids background traffic while preserving the chance to obtain signed URLs when the timeline is visible and connected.

```mermaid
flowchart TD
    Result["Query success or error"] --> Missing["Find attachments without URLs"]
    Missing --> Budget["Compute next relink budget"]
    Budget -->|"No relink needed"| Done["Delete query relink state"]
    Budget -->|"Delay selected"| Timer["Wait approximately 2, 4, or 8 seconds"]
    Timer --> Conditions{"Active, idle, focused, and online?"}
    Conditions -->|"No"| Defer["Wait for a later query result"]
    Conditions -->|"Yes"| Relink["Fetch with relink metadata"]
    Relink --> Result
```

Relink requests carry the `RELINK_META` marker. The retry callback recognizes this marker and disables the host retry policy for those requests, ensuring that the bounded relink schedule does not multiply into an unbounded series of retries. Normal reads retain the host query retry behavior.

## Retry Behavior

Normal reads use the host's configured TanStack Query retry setting. `hostRetries` reads the query client's default options and supports:

- A retry function, called with the failure count and error.
- A numeric retry limit, interpreted as `failureCount < retry`.
- A boolean retry value.

The hook's retry callback first checks the query's fetch metadata. Normal reads use the host policy. Relink reads marked with `RELINK_META` do not retry, because their retries are controlled by the three-step attachment relink budget.

A failed normal read still participates in relink scheduling. This matters when a failed read is part of a query that previously exposed unlinked attachments or when the budget state needs to advance consistently across query results.

## Cache Subscription and Lifecycle

The hook subscribes to the query cache in an effect. The subscription filters for:

- An `updated` cache event.
- The exact query hash for this ticket and identity.
- A `success` or `error` action.

The effect returns TanStack Query's unsubscribe function. This prevents subscriptions from accumulating as ticket IDs, identities, or component instances change.

The relink `WeakMap` also avoids keeping discarded query objects alive. When no further relink is required, the query's entry is removed and any previous timer is cleared before a new schedule is considered.

## Integration Considerations

Consumers should treat the returned values as separate signals:

- Use `engagements` to render the timeline.
- Use `isLoading` for the first-load skeleton.
- Use `isFetching` for background activity.
- Use `hasLoaded` to distinguish an empty successful timeline from an uninitialized one.
- Use `error` to show a recoverable failure state.
- Use `refetch` for an explicit retry or refresh action.

Consumers should pass the real external ticket identifier when available and leave optimistic ticket identifiers disabled or unchanged. Calling the hook with a `temp-` identifier is safe, but it intentionally does not fetch.

The runtime must provide the appropriate `listEngagementsUrl` when the application does not use the default route. Authentication is inherited from `embedAuthedFetch`, using the same proxy credentials as the chat runtime rather than accepting credentials from the hook caller.

## Operational Summary

The module's behavior can be summarized as follows:

1. Identify the ticket and current user.
2. Mark a real, enabled ticket as initially loading while identity settles.
3. Enable a query only for an authenticated identity with an email.
4. Fetch the timeline through the configured authenticated endpoint.
5. Return normalized engagement and attachment data to the drawer.
6. Refetch on mount and focus, while relying on stream-driven invalidation for live updates.
7. Re-read up to three times when attachment URLs are absent.
8. Preserve useful prior data during background failures and expose the error separately.

This design keeps the ticket list lightweight, avoids unauthorized client-side enumeration assumptions, prevents loading-state flashes, and gives signed attachment links a bounded opportunity to become available.

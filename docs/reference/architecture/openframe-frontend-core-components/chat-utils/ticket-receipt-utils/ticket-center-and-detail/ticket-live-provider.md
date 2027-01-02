# Ticket Live Provider

The Ticket Live Provider is the client-side realtime coordination layer for support tickets in the OpenFrame frontend. It is implemented in the OpenFrame OSS Library and consumed by applications such as `apps/web` in this repository.

The provider gives ticket surfaces one shared context for connection state, unread-ticket state, read receipts, drawer state, and ticket-query invalidation. It deliberately keeps transport lifecycle in the shared SSE client rather than implementing connection management itself.

**Source:** [ticket-live-provider.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/tickets/ticket-live-provider.tsx)

## Purpose and Scope

Ticket Live Provider owns the domain behavior around ticket realtime:

- Subscribing to the ticket stream when the host is enabled and the viewer is authenticated.
- Receiving server-pushed unread summaries and ticket events.
- Invalidating ticket-list and ticket-engagement queries after relevant events.
- Applying low-latency optimistic unread changes while treating server summaries as authoritative.
- Posting ticket read receipts.
- Masking the ticket currently open in the drawer from unread indicators.
- Reconnecting after a ticket is created or after a stream reports that the viewer owns no tickets.

It does **not** own generic SSE connection policy, authentication transport, ticket data fetching, or a polling loop. The common `createSseSubscription` client owns transport lifecycle, visibility handling, online recovery, and transport-level retry behavior.

## Architectural Position

Ticket Live Provider sits between the application shell and ticket UI surfaces. It consumes chat runtime configuration, chat identity, the authenticated embed fetch helper, the common SSE subscription utility, and React Query's query client. Ticket rows, header indicators, and ticket drawers consume the provider through `useTicketLive` or the nullable `useOptionalTicketLive` hook.

```mermaid
flowchart TD
    AppShell["Application Shell"] --> Provider["Ticket Live Provider"]
    Runtime["Chat Runtime"] --> Provider
    Identity["Chat Identity"] --> Provider
    Provider --> SseClient["Common SSE Client"]
    Provider --> AuthFetch["Authenticated Fetch"]
    Provider --> QueryClient["React Query Client"]
    SseClient --> StreamEndpoint["Ticket Stream Endpoint"]
    AuthFetch --> ReadEndpoint["Ticket Read Endpoint"]
    QueryClient --> TicketList["Ticket List Queries"]
    QueryClient --> TicketDrawer["Ticket Engagement Queries"]
    Provider --> Header["Header Unread Indicator"]
    Provider --> Rows["Ticket Rows"]
    Provider --> Drawer["Ticket Detail Drawer"]
```

The provider is part of the `openframe-frontend-core` artifact rather than a local frontend-only implementation. Its runtime dependency is pinned by this repository through the OpenFrame OSS Library frontend-core package.

## Core Components

### `TicketLiveProvider`

`TicketLiveProvider` is a client component that creates the ticket-live context and manages the stream subscription. It accepts `children` and an optional `enabled` flag.

The provider should normally remain mounted even when ticket realtime is unavailable. Pass `enabled: false` instead of conditionally adding or removing the provider from the tree. This preserves the element type and prevents React from remounting the application subtree when a feature flag or entitlement becomes available.

When disabled, the provider is intentionally silent:

- It exposes `null` through `useOptionalTicketLive`.
- `useTicketLive` throws because no context is published.
- It does not resolve an active identity for stream use.
- It makes no stream or read request.
- It reports no unread state.

The surrounding application must still provide `ChatRuntime` above the provider. Identity resolution is performed through the chat runtime context even when the provider is disabled.

### `TicketLiveContextValue`

`TicketLiveContextValue` is the shared contract exposed to ticket surfaces.

| Property | Type | Meaning |
| --- | --- | --- |
| `authed` | `boolean` | `true` when the provider is enabled and identity has a non-anonymous auth tier plus an email address. |
| `connected` | `boolean` | `true` only after the SSE client reports a server-confirmed realtime connection. |
| `unreadTotal` | `number` | Derived unread count after masking the currently open ticket. |
| `unreadByTicket` | `Record<string, number>` | Per-ticket unread counts after masking the currently open ticket. Missing keys represent zero. |
| `nextUnreadTicketId` | `string \| null` | Ticket with the newest unread timestamp, excluding the open ticket. |
| `markRead` | `(ticketExternalId: string) => Promise<void>` | Posts a read receipt, performs an optimistic local zero, and reconciles with the response summary. |
| `setOpenTicketId` | `(ticketExternalId: string \| null) => void` | Registers the ticket open in the drawer. |
| `notifyTicketCreated` | `() => void` | Requests a fresh stream connection after the viewer creates a ticket. |

### `useTicketLive`

`useTicketLive` returns the non-null context value. It throws the following error when called outside an enabled provider context:

```typescript
useTicketLive must be used within <TicketLiveProvider>
```

Use this hook for surfaces that require ticket realtime behavior.

### `useOptionalTicketLive`

`useOptionalTicketLive` returns the context value or `null`. It is intended for surfaces that can render without ticket realtime, including hosts where the provider is disabled.

## Configuration and Endpoints

The provider chooses endpoints from chat runtime configuration when available:

- Stream URL: `runtime.endpoints.ticketStreamUrl`
- Read URL: `runtime.endpoints.ticketReadUrl`

If runtime configuration does not provide an endpoint, the provider uses these verified defaults:

```text
Stream endpoint: /api/tickets/stream
Read endpoint:   /api/tickets/read
```

The ticket API is intentionally separate from the chat agent API. Ticket stream and read-receipt traffic must not be placed under the `/api/chat/agent/*` namespace because that namespace represents the chat agent tool surface.

## Activation and Authentication

The stream is enabled only when all of the following are true:

1. `enabled` is true.
2. The chat identity auth tier is not `anon`.
3. The identity contains an email address.
4. A stream URL is available.
5. Code is running in a browser environment.

The provider computes the surface predicate as follows:

```typescript
const authed = enabled && identity.authTier !== 'anon' && Boolean(identity.user?.email);
const streamEnabled = authed && Boolean(streamUrl);
```

`authed` is also published to consumers so that UI surfaces share the provider's single authentication decision rather than independently resolving identity.

## State Model

The provider maintains four primary state areas:

### Connection State

`connected` begins as `false` and is updated by the SSE client's consolidated `onConnectedChange` signal. It represents a server-confirmed subscription, not merely an open HTTP connection.

A connection becoming active also heals a possible event gap:

- The server is expected to send a fresh `ticket-summary` frame on connect.
- The currently open ticket's engagement query is invalidated so its detail view can refresh through the normal access-controlled query path.

### Unread Summary

The internal summary has this shape:

```typescript
interface TicketUnreadSummary {
  totalUnread: number;
  tickets: Record<string, number>;
  latestUnreadAt: Record<string, string>;
}
```

The initial and reset value is an empty summary:

```typescript
const EMPTY_SUMMARY = {
  totalUnread: 0,
  tickets: {},
  latestUnreadAt: {},
};
```

Server-computed summaries are the source of truth. They arrive from `ticket-summary` stream frames and successful `markRead` responses. Two optimistic operations temporarily modify local state for responsiveness:

- A qualifying `ticket-message` event increments the affected ticket.
- A successful read request immediately zeros the affected ticket.

The next server summary reconciles either optimistic change.

### Open Drawer State

The provider stores the open ticket ID in both React state and a ref:

- State recalculates the context value and masks the open ticket from unread output.
- The ref allows asynchronous stream callbacks to read the current ticket without recreating the subscription.

This prevents an open ticket from displaying a transient unread badge if a summary arrives during the read-receipt operation.

### Pending Invalidations

Ticket IDs are collected in a `Set` and flushed with a trailing debounce of 1,500 milliseconds. One flush invalidates the ticket list and invalidates each affected ticket's engagement query.

This batching is important for event bursts, such as an agent posting several messages in quick succession. It avoids one list refetch per message while preserving live updates.

## Event Processing

The stream handler recognizes four domain events.

| Event | Provider behavior |
| --- | --- |
| `ticket-summary` | Validates the summary payload and replaces local unread state with the server-computed values. |
| `ticket-resync` | Schedules a general ticket-list refresh. A fresh summary is expected to follow from the server. |
| `ticket-status` | Extracts the ticket ID, schedules invalidation, and lets the query surface render the new status. |
| `ticket-message` | Always schedules invalidation. If the payload is valid and `countsAsUnread` is true, increments unread unless the ticket drawer is open. |

Malformed message payloads do not crash the provider. They schedule a general invalidation so query-backed surfaces can recover through their normal data path.

```mermaid
flowchart TD
    Event["SSE Ticket Event"] --> Kind{{"Event Type?"}}
    Kind -->|"ticket-summary"| Summary["Replace Summary From Server"]
    Kind -->|"ticket-resync"| Resync["Invalidate Ticket List"]
    Kind -->|"ticket-status"| Status["Invalidate List And Engagements"]
    Kind -->|"ticket-message"| Message["Invalidate Affected Surfaces"]
    Message --> Valid{{"Valid Message Payload?"}}
    Valid -->|"No"| General["Schedule General Invalidation"]
    Valid -->|"Yes"| Counts{{"Counts As Unread And Drawer Closed?"}}
    Counts -->|"Yes"| Bump["Optimistically Bump Unread"]
    Counts -->|"No"| Wait["Await Server Summary"]
    Summary --> Reconcile["Server Summary Is Authoritative"]
    Bump --> Reconcile
```

## Query Invalidation Strategy

The provider deliberately calls `invalidateQueries` instead of patching cached records with `setQueryData`.

This choice reflects two constraints in the ticket data layer:

- Ticket hooks use a zero garbage-collection time, so a cache entry may not exist when an event arrives.
- Existing `TicketsCacheSlot` shape rules make arbitrary cache patches unsafe.

The invalidation targets are:

```text
List queries:        ['tickets']
Engagement queries:  ['ticket-engagements', ticketExternalId]
```

A ticket event with an ID invalidates both the ticket list and the affected ticket's engagement data. A resync or malformed message without a usable ID invalidates the list only. A connection becoming active invalidates the open ticket's engagement query to heal gaps.

## Unread Derivation

The context value is derived from the internal summary and the open-ticket state.

1. Start with the server or optimistic summary.
2. If a ticket is open and has unread messages, remove it from `unreadByTicket`.
3. Subtract its count from `unreadTotal`, never allowing the result below zero.
4. Scan remaining unread tickets.
5. Select the ticket whose `latestUnreadAt` has the greatest parsed epoch timestamp.
6. If timestamps are missing or invalid, treat them as oldest and fall back to the first unread key encountered.

The provider parses timestamps with `Date.parse`. It does not compare timestamp strings lexicographically because server timestamps may use `+00:00` while optimistic local timestamps use `Z`; those representations can describe the same instant while sorting differently as strings.

The resulting `nextUnreadTicketId` is intended for a header or navigation surface that routes the viewer to the newest unread ticket using the application's established ticket-link builder.

## Read Receipt Flow

`markRead` sends an authenticated `POST` request to the configured read endpoint with the external ticket identifier:

```typescript
await embedAuthedFetch(readUrl, {
  method: 'POST',
  body: JSON.stringify({ ticket_id: ticketExternalId }),
});
```

The behavior is:

1. Attempt the authenticated request.
2. If the HTTP response is not successful, return without changing local unread state.
3. On success, immediately zero the ticket locally.
4. Parse the response body defensively.
5. If the body contains a valid server summary, replace local state with that summary.
6. Swallow network and parsing failures as non-fatal; the next server summary can reconcile the display.

The response summary remains authoritative because it can account for closure state and unread changes on other tickets while the receipt is being processed.

```mermaid
sequenceDiagram
    participant Surface as Ticket Surface
    participant Provider as Ticket Live Provider
    participant API as Read Endpoint
    participant Stream as Ticket Stream

    Surface->>Provider: markRead(ticketExternalId)
    Provider->>API: POST ticket_id
    API-->>Provider: Success and server summary
    Provider->>Provider: Zero ticket locally
    Provider->>Provider: Apply server summary
    Stream-->>Provider: Later ticket-summary
    Provider->>Provider: Reconcile authoritative state
```

## Stream Lifecycle and Retry Behavior

The provider creates one `SseSubscription` when `streamEnabled` becomes true and closes it when the provider is disabled, the URL changes, or the component unmounts.

The common SSE client receives:

- The selected stream URL.
- Event, transport-status, and connected-state callbacks.
- `pauseWhenHidden: true`, allowing the client to suspend a long-lived stream while the browser is hidden and resume it when visible or online.

The provider consumes only the domain-significant transport status `no-stream`:

- `open` clears the no-stream marker.
- `no-stream` marks that the server returned the ticket contract's 204 response, meaning the viewer currently owns zero tickets.
- A browser `focus` event retries only when the no-stream marker is set.
- `notifyTicketCreated` clears the marker and reconnects immediately, refreshing ownership and the server-pushed summary.

Other terminal or unauthorized retry behavior remains inside the common SSE client. The provider does not duplicate it.

```mermaid
stateDiagram-v2
    [*] --> Disabled
    Disabled --> Connecting: enabled and authenticated
    Connecting --> Connected: server confirms subscription
    Connecting --> NoStream: server returns 204
    Connected --> Connected: ticket event or summary
    Connected --> Connecting: transport reconnect
    NoStream --> Connecting: window focus
    NoStream --> Connecting: ticket created
    Connected --> Disabled: disabled or unavailable
    Connecting --> Disabled: disabled or unavailable
    Disabled --> [*]
```

## Ticket Creation Reconnection

A newly created ticket can change the viewer's ownership set. The existing stream may have been established before that ticket existed, so the provider exposes `notifyTicketCreated` to force a fresh connection.

A fresh connection serves two purposes:

- It refreshes the server-side set of tickets owned by the viewer.
- It causes the server to push a fresh unread summary.

This behavior covers both a stream waiting in the 204 no-stream state and a live stream whose ownership set predates the new ticket.

## Component Interaction Flow

```mermaid
flowchart LR
    Identity["Resolved Chat Identity"] --> AuthCheck["Enabled And Authenticated"]
    Runtime["Chat Runtime Endpoints"] --> AuthCheck
    AuthCheck --> Subscribe["Create SSE Subscription"]
    Subscribe --> EventHandler["Domain Event Handler"]
    EventHandler --> SummaryState["Unread Summary State"]
    EventHandler --> Debounce["Trailing Invalidation Debounce"]
    Debounce --> ListQueries["Ticket List Queries"]
    Debounce --> EngagementQueries["Ticket Engagement Queries"]
    SummaryState --> Derived["Mask Open Ticket And Derive Counts"]
    Derived --> Surfaces["Header, Rows, And Drawer"]
    Surfaces --> Read["markRead"]
    Read --> ReadEndpoint["Authenticated Read Request"]
    ReadEndpoint --> SummaryState
```

## Integration Guidance

A host integrating the provider should follow these principles:

- Mount the provider at a stable application-shell position.
- Keep `ChatRuntime` above it, including when ticket realtime is disabled.
- Pass `enabled` rather than conditionally mounting the provider.
- Use `useOptionalTicketLive` for optional UI and `useTicketLive` for required ticket-live UI.
- Register the currently open ticket with `setOpenTicketId` when the detail drawer opens and clear it when the drawer closes.
- Call `notifyTicketCreated` after the viewer successfully creates a ticket.
- Treat `connected` as the realtime status indicator and `authed` as the visibility predicate for ticket-live surfaces.
- Use the provider's unread values rather than creating an additional summary fetch or polling mechanism.

A minimal consumer pattern is:

```typescript
function TicketHeaderIndicator() {
  const ticketLive = useOptionalTicketLive();

  if (!ticketLive?.authed || ticketLive.unreadTotal === 0) {
    return null;
  }

  return renderUnreadIndicator(
    ticketLive.unreadTotal,
    ticketLive.nextUnreadTicketId,
  );
}
```

The example intentionally uses a nullable consumer because a host may disable ticket realtime while keeping the provider mounted.

## Operational Invariants

The implementation relies on these invariants:

- There is one provider-level stream subscription for the mounted provider.
- There is no polling path and no client-side unread-summary endpoint.
- Every connection is expected to receive a server-pushed summary.
- Server summaries replace local summaries rather than being merged blindly.
- Optimistic unread changes are temporary and must be reconciled by a later summary.
- The open ticket is excluded from displayed unread counts.
- Ticket events invalidate query surfaces even when they do not change unread state.
- Query invalidation is debounced to protect the backend during event bursts.
- The provider never treats a merely open HTTP stream as connected.
- A missing or 404ing stream endpoint produces no unread indication; realtime unread state is an available feature, not a fallback polling feature.

## Failure and Edge Cases

### Anonymous or Missing Identity

The provider publishes `authed: false`, does not create a stream subscription, and leaves the unread summary empty.

### Disabled Feature

The provider returns `null` through the context provider. Optional consumers can continue rendering without ticket realtime, while required consumers fail fast through `useTicketLive`.

### No Owned Tickets

The server's 204 no-stream response is remembered as a domain state. The provider waits for browser focus or explicit ticket creation before asking the SSE client to reconnect.

### Malformed Stream Data

Invalid summary data is ignored. Invalid message data still causes general invalidation. The provider avoids throwing from stream callbacks so one malformed frame cannot tear down ticket UI.

### Read Request Failure

A non-success response leaves the current local unread state unchanged. A network exception is swallowed, and a later stream summary remains responsible for reconciliation.

### Mixed Timestamp Offsets

Unread recency is computed from parsed epoch milliseconds, not raw strings. Missing or unparseable timestamps are treated as oldest.

### Component Teardown

Unmount cleanup removes the focus listener, clears the pending invalidation timer, closes the subscription, resets the subscription reference, resets connection state, and clears the unread summary.

## Testing Considerations

Tests and host-level verification should cover:

- Disabled versus enabled provider behavior.
- Anonymous and authenticated identity states.
- Stream endpoint overrides from chat runtime configuration.
- Summary replacement on connect and after events.
- Optimistic message bumps and reconciliation.
- Open-ticket masking for both per-ticket and total counts.
- `nextUnreadTicketId` selection with mixed timezone offsets.
- Debounced list and engagement invalidation.
- `ticket-resync` and `ticket-status` behavior.
- Malformed message and summary payloads.
- Successful, unsuccessful, and rejected read-receipt requests.
- Focus-triggered retry after `no-stream`.
- Reconnection after `notifyTicketCreated`.
- Cleanup on URL changes, disablement, and unmount.

## Summary

Ticket Live Provider is the single domain home for support-ticket realtime in the frontend. It combines one SSE subscription with server-authoritative unread summaries, optimistic read and event feedback, debounced React Query invalidation, drawer-aware unread derivation, and an explicit retry path for newly owned tickets. Keeping transport policy in the shared SSE client and ticket semantics in this provider gives ticket surfaces a consistent, low-latency contract without polling or duplicated identity and summary logic.

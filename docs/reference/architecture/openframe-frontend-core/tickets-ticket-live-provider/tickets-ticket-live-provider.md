# Tickets Ticket Live Provider

The Tickets Ticket Live Provider is the client-side coordination layer for ticket realtime behavior in `@flamingo-stack/openframe-frontend-core`. It gives an authenticated application a single context for live ticket events, unread indicators, read receipts, query invalidation, and stream lifecycle signals.

The implementation is provided by the OpenFrame OSS Library and is consumed at runtime by the frontend application. The source file is [ticket-live-provider.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/tickets/ticket-live-provider.tsx).

## Purpose and Scope

The provider deliberately keeps ticket-domain behavior separate from transport behavior:

- The provider interprets ticket SSE events and updates ticket-related state.
- The shared `createSseSubscription` utility owns connection, reconnection, visibility, authentication, liveness, and parsing policies.
- React Query remains the source of ticket and engagement records; realtime events invalidate those queries rather than patching arbitrary cache entries.
- Unread summaries come from server-pushed `ticket-summary` frames and successful read responses. There is no polling and no client-side summary fetch endpoint.

The result is one mounted provider per application tree rather than separate stream connections for the header, ticket list, and ticket drawer.

## Architecture Overview

```mermaid
flowchart LR
    Runtime["Chat Runtime"] --> Provider["Tickets Ticket Live Provider"]
    Identity["Chat Identity"] --> Provider
    Provider --> SSE["Shared SSE Subscription"]
    SSE --> Stream["Ticket Stream Endpoint"]
    Provider --> Read["Ticket Read Endpoint"]
    Provider --> Query["React Query Client"]
    Query --> List["Ticket List"]
    Query --> Drawer["Ticket Drawer"]
    Provider --> Context["Ticket Live Context"]
    Context --> Header["Unread Header Surface"]
    Context --> Rows["Ticket Row Indicators"]
```

The provider reads the optional chat runtime to obtain host-specific ticket endpoint URLs. If those URLs are not configured, it uses the ticket-specific defaults:

- Stream: `/api/tickets/stream`
- Read receipt: `/api/tickets/read`

These endpoints intentionally do not use the chat-agent URL namespace. Ticket streaming and read receipts are separate from chat-agent tool traffic.

## Public Components and Types

### `TicketLiveProvider`

`TicketLiveProvider` accepts `children` and an optional `enabled` flag. It establishes the context and, when enabled and authenticated, creates one SSE subscription.

The provider should normally remain mounted even when ticket realtime is unavailable. Pass `enabled={false}` instead of conditionally changing the provider element type. This preserves the React tree and avoids remounting application layout and page descendants when a feature flag resolves.

When disabled, the provider is intentionally silent:

- It does not resolve a usable identity for streaming.
- It does not create a stream request.
- It exposes `null` through the optional context hook.
- It causes the required hook to throw if a descendant incorrectly assumes ticket realtime is available.

Because the provider is always mounted, `ChatRuntime` must be available above it. The identity hook is called consistently to satisfy the Rules of Hooks; `enabled` gates the resulting stream behavior.

### `TicketLiveProviderProps`

```typescript
interface TicketLiveProviderProps {
  children: React.ReactNode;
  enabled?: boolean;
}
```

`enabled` defaults to `true`.

### `TicketLiveContextValue`

```typescript
interface TicketLiveContextValue {
  authed: boolean;
  connected: boolean;
  unreadTotal: number;
  unreadByTicket: Record<string, number>;
  nextUnreadTicketId: string | null;
  markRead: (ticketExternalId: string) => Promise<void>;
  setOpenTicketId: (ticketExternalId: string | null) => void;
  notifyTicketCreated: () => void;
}
```

Field semantics:

| Field | Meaning |
| --- | --- |
| `authed` | The provider is enabled and has a non-anonymous identity with an email address. |
| `connected` | The server has confirmed the realtime subscription, not merely that HTTP is open. |
| `unreadTotal` | The unread count after masking the currently open ticket. |
| `unreadByTicket` | Per-ticket unread counts after masking the currently open ticket. A missing key means zero. |
| `nextUnreadTicketId` | The unread ticket with the newest server timestamp, excluding the open ticket. |
| `markRead` | Posts a read receipt, performs an immediate local zero, and reconciles with the server summary. |
| `setOpenTicketId` | Registers the ticket currently shown by a drawer. |
| `notifyTicketCreated` | Requests a fresh stream connection after a ticket is created. |

### Context Hooks

`useOptionalTicketLive()` returns the context value or `null`. It is appropriate for surfaces that can disappear when realtime is disabled.

`useTicketLive()` returns the context value and throws `useTicketLive must be used within <TicketLiveProvider>` when no provider context exists. This catches missing provider placement and invalid use beneath a disabled provider.

## Realtime Data Model

The stream uses an envelope represented by `TicketStreamEvent`. Its `data` field varies by event type:

- `ticket-message` carries message data, including the external ticket identifier, unread eligibility, and the server-created timestamp.
- `ticket-status` carries the affected ticket identifier and represents status or pipeline changes.
- `ticket-summary` carries a complete `TicketUnreadSummary`.
- `ticket-resync` carries no summary data and signals that ownership or stream availability changed.

`TicketUnreadSummary` has three coordinated maps:

```typescript
type TicketUnreadSummary = {
  totalUnread: number;
  tickets: Record<string, number>;
  latestUnreadAt: Record<string, string>;
};
```

`latestUnreadAt` is used to route the header surface to the most recently updated unread ticket. Timestamp values are parsed to epoch milliseconds before comparison. This avoids incorrect ordering when server timestamps use `+00:00` and optimistic local timestamps use `Z`.

## Event Flow

```mermaid
sequenceDiagram
    participant Server as Ticket Server
    participant Stream as SSE Client
    participant Provider as Tickets Ticket Live Provider
    participant Queries as React Query
    participant UI as Ticket Surfaces
    Server-->>Stream: status subscribed
    Stream-->>Provider: connected true
    Server-->>Stream: ticket-summary
    Stream-->>Provider: replace unread summary
    Provider-->>UI: expose unread counts
    Server-->>Stream: ticket-message or ticket-status
    Stream-->>Provider: deliver event
    Provider-->>Queries: debounce ticket invalidation
    Queries-->>UI: refresh list or drawer data
    Server-->>Stream: ticket-summary
    Stream-->>Provider: reconcile unread state
```

A summary frame replaces the provider's summary rather than merging individual entries. This makes the server authoritative after initial connection, reconnection, event bursts, and read receipts.

## Event Handling Behavior

### `ticket-summary`

The provider validates the summary shape and replaces its local summary with the server values. Missing ticket and timestamp maps are normalized to empty objects.

Every connection is therefore also a resynchronization boundary. The provider does not need a separate summary request after reconnecting.

### `ticket-resync`

The provider schedules a general ticket-list invalidation. The server is expected to follow with a fresh summary frame. This event is useful when the viewer gains or loses ownership of tickets.

### `ticket-status`

The provider schedules invalidation for the affected ticket and the general ticket list. This allows status badges and pipeline placement to update without locally reconstructing the ticket object.

### `ticket-message`

The provider always invalidates the affected ticket's engagement query, including messages authored in another browser tab. It performs an optimistic unread bump only when:

1. The payload passes the message-data shape check.
2. The server marks the message as `countsAsUnread`.
3. The ticket is not currently open in the drawer.

The next server summary reconciles the optimistic bump. Malformed message payloads still trigger a general invalidation so that the visible ticket data can recover through the normal query path.

## Query Invalidation Strategy

Invalidation is trailing-debounced for `1,500` milliseconds. Each event burst produces at most one general ticket-list invalidation and one engagement invalidation per affected ticket.

The provider uses `invalidateQueries`, not `setQueryData`, for two reasons:

- Ticket hooks use a zero cache lifetime, so a cache entry may not exist when an event arrives.
- Ticket cache records have shape rules represented by `TicketsCacheSlot`; partial patches could produce incomplete or invalid records.

The pending ticket identifier set deduplicates engagement invalidations during a burst. On cleanup, the debounce timer is cleared before the stream is closed.

## Unread State and Drawer Masking

The provider keeps one unread summary state. It can be changed by:

- A server-computed `ticket-summary` frame.
- A server-computed summary returned by `markRead`.
- An optimistic message bump.
- An optimistic zero after a read receipt succeeds.

The open ticket is masked in the derived context value. Masking is separate from the underlying summary, which prevents a summary arriving during the read operation from briefly reintroducing an unread badge for the visible drawer.

The open ticket identifier is kept both in React state and a ref:

- State recalculates the derived context value.
- The ref lets long-lived SSE callbacks read the current drawer identifier without recreating the subscription effect.

## Read Receipt Flow

```mermaid
flowchart TD
    Start["User Opens or Reads Ticket"] --> Mark["Call markRead(ticketExternalId)"]
    Mark --> Post["POST Ticket Read Endpoint"]
    Post --> Response{{"Response Successful?"}}
    Response -->|"No"| Recover["Keep Current State and Await Future Summary"]
    Response -->|"Yes"| Zero["Zero Ticket Locally"]
    Zero --> Body["Read Server Summary"]
    Body --> Summary{{"Valid Summary?"}}
    Summary -->|"Yes"| Replace["Replace Local Summary"]
    Summary -->|"No"| Done["Finish With Optimistic State"]
    Replace --> Done
    Recover --> Done
```

`markRead` sends `{ ticket_id: ticketExternalId }` using `embedAuthedFetch`. A successful response first zeroes the ticket for immediate visual feedback, then applies the response's server-computed summary when present. The server summary remains authoritative because it includes closure accounting and unread changes for other tickets.

Network and parsing failures are non-fatal. The function resolves without throwing, allowing later stream summaries or read operations to reconcile state.

## Connection Lifecycle

The subscription is created only when all of the following are true:

- The provider is enabled.
- The resolved identity is non-anonymous.
- The identity has an email address.
- A stream URL is available.
- The code is running in a browser.

The provider passes `pauseWhenHidden: true` to `createSseSubscription`. The shared SSE client handles browser visibility, online state, credential changes, reconnect backoff, stream silence, server subscription confirmation, terminal responses, and cleanup.

`connected` is updated only from the SSE client's `onConnectedChange` callback. Consequently, an HTTP-open stream is not presented as connected until the server confirms the subscription.

On confirmed connection, the provider invalidates the currently open ticket's engagement query. This heals event gaps across reconnects while preserving the drawer's ACL-controlled refresh path.

## The `no-stream` Contract

A `204` response means that the authenticated viewer currently owns no tickets. The shared SSE client reports this as `no-stream` and does not retry continuously.

The provider records that state and retries only after a domain-level presence signal:

- Browser focus after an idle `204` state.
- `notifyTicketCreated()` after the viewer creates a ticket.

This avoids polling empty accounts while allowing a newly created ticket to become streamable without a page reload. Hosts with an absent or `404` stream endpoint receive no unread indication; unread indication is a realtime capability rather than a separately fetched feature.

## Ticket Creation Flow

```mermaid
sequenceDiagram
    participant Surface as Ticket Creation Surface
    participant Provider as Tickets Ticket Live Provider
    participant Stream as SSE Client
    participant Server as Ticket Server
    Surface->>Server: Create ticket
    Surface->>Provider: notifyTicketCreated()
    Provider->>Stream: reconnectNow()
    Stream->>Server: Open ticket stream
    Server-->>Stream: Fresh ownership and summary
    Stream-->>Provider: ticket-summary
    Provider-->>Surface: Updated realtime context
```

`notifyTicketCreated` clears the remembered `no-stream` state and invokes `reconnectNow`. This refreshes both the server-side ownership set and the unread summary, whether the previous stream was idle or already active.

## Lifecycle Cleanup

When the stream effect is disabled, its URL changes, or the provider unmounts, the provider:

1. Removes its focus listener.
2. Clears a pending invalidation timer.
3. Closes the SSE subscription.
4. Clears the subscription reference.
5. Sets `connected` to `false`.
6. Resets the summary to an empty summary.

The shared SSE client separately removes its visibility, online, and credential listeners when closed.

## Integration Guidance

### Mounting

Mount the provider above ticket surfaces and below the required runtime providers, including `ChatRuntime` and the React Query client.

Keep the provider mounted across feature-flag resolution:

```tsx
<TicketLiveProvider enabled={ticketRealtimeEnabled}>
  <AppLayout />
</TicketLiveProvider>
```

Avoid conditionally adding or removing the provider around the application layout. Changing the element type can remount descendants and replay UI effects such as drawer animations.

### Consuming Optional Realtime

Use the optional hook when the surface should render a normal non-realtime state when disabled:

```tsx
const ticketLive = useOptionalTicketLive();

const unreadCount = ticketLive?.unreadTotal ?? 0;
```

Use the required hook only in a subtree where the provider is guaranteed to be enabled and present:

```tsx
const { connected, markRead, setOpenTicketId } = useTicketLive();
```

A drawer should call `setOpenTicketId` when it opens and pass `null` when it closes. A ticket creation flow should call `notifyTicketCreated` after successful creation.

## Operational Characteristics

- **Transport:** Server-sent events through the shared SSE subscription utility.
- **Connection count:** One subscription per enabled, authenticated provider instance.
- **Unread synchronization:** Server-pushed summaries and read-response summaries.
- **Polling:** None.
- **Event-burst control:** Trailing debounce of `1,500` milliseconds.
- **Visibility behavior:** Long-lived streams pause while the document is hidden and resume on visibility return through the shared client.
- **Data freshness:** Ticket and engagement records refresh through React Query invalidation.
- **Optimistic behavior:** Message events increment unread locally; read receipts zero a ticket locally. Both paths are reconciled by server summaries.
- **Failure handling:** Stream lifecycle failures belong to the SSE client; read-receipt failures are non-fatal and recover through later synchronization.

## Design Invariants

The following invariants are central to maintaining this module:

1. Do not add a client summary fetch. The server pushes the complete summary on every confirmed connection and after relevant events.
2. Do not add polling for `no-stream`. Retry only from focus or an explicit domain signal such as ticket creation.
3. Do not treat HTTP-open as connected. The server-confirmed subscription signal is the contract exposed to consumers.
4. Do not patch ticket query data directly from event payloads. Invalidate the relevant queries instead.
5. Do not create separate ticket streams for individual UI surfaces.
6. Preserve the disabled-provider behavior: no stream request, no identity request for streaming, and `null` from the optional hook.
7. Compare unread timestamps after parsing them, never by raw string ordering.
8. Keep the currently open ticket masked from derived unread indicators.

## Dependency Summary

```mermaid
flowchart TD
    Provider["Tickets Ticket Live Provider"] --> Identity["useChatIdentity"]
    Provider --> Runtime["useChatRuntime"]
    Provider --> Fetch["embedAuthedFetch"]
    Provider --> SSE["createSseSubscription"]
    Provider --> QueryClient["React Query Query Client"]
    Provider --> TicketTypes["Ticket Stream and Unread Types"]
    SSE --> Lifecycle["Reconnect and Visibility Policies"]
    Fetch --> ReadEndpoint["Ticket Read Endpoint"]
    SSE --> StreamEndpoint["Ticket Stream Endpoint"]
```

The provider owns domain decisions and derived UI state. Identity resolution, authenticated fetch behavior, SSE transport policy, and query execution remain delegated to their respective shared dependencies.

## Source and Ownership

This module is part of the `@flamingo-stack/openframe-frontend-core` artifact consumed by the OpenFrame OSS Frontend application. The implementation and its source history are maintained in the OpenFrame OSS Library at [ticket-live-provider.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/tickets/ticket-live-provider.tsx).

# Tickets Hooks

The Tickets Hooks module is the data and mutation boundary for the ticket experience provided by `@flamingo-stack/openframe-frontend-core`. It supplies React hooks for three complementary concerns:

- Loading a customer-scoped, paginated ticket list.
- Loading the conversation timeline for one ticket.
- Creating tickets and applying ticket mutations such as replies, closing, and reopening.

The module is implemented in the upstream OpenFrame frontend core library and consumed at runtime by this repository's web application. The source files are maintained in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/tree/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/tickets/hooks).

## Module Scope

Tickets Hooks deliberately separates list data, expanded-ticket timeline data, and writes. This keeps expensive engagement retrieval out of the list query, lets a drawer refresh independently, and centralizes mutation safety and error handling.

| Responsibility | Hook | Primary server operation |
| --- | --- | --- |
| Browse the current user's tickets | `useTicketsList` | `POST /api/chat/agent/find-ticket` |
| Read a ticket timeline | `useTicketEngagements` | `POST /api/chat/agent/list-engagements` |
| Create and update tickets | `useTicketActions` | `POST /api/chat/agent/ticket-action` |

## Architecture Overview

```mermaid
flowchart TD
    Consumer["Ticket UI Consumer"] --> ListHook["useTicketsList"]
    Consumer --> EngagementHook["useTicketEngagements"]
    Consumer --> ActionHook["useTicketActions"]
    ListHook --> QueryCache["TanStack Query Cache"]
    EngagementHook --> QueryCache
    ActionHook --> QueryCache
    ListHook --> FindEndpoint["find-ticket Endpoint"]
    EngagementHook --> EngagementEndpoint["list-engagements Endpoint"]
    ActionHook --> ActionEndpoint["ticket-action Endpoint"]
    ActionHook --> OptimisticCache["Optimistic Ticket Cache"]
    LiveProvider["Ticket Live Provider"] --> QueryCache
    LiveProvider --> ActionHook
    AuthFetch["embedAuthedFetch"] --> FindEndpoint
    AuthFetch --> EngagementEndpoint
    AuthFetch --> ActionEndpoint
```

The hooks share the runtime endpoint configuration and authenticated embedded fetch mechanism. Live ticket events invalidate the relevant query keys rather than requiring interval polling. The action hook additionally coordinates optimistic rows, cache updates, and first-ticket stream subscription recovery.

## Data Flow

### Ticket List Flow

`useTicketsList` receives the already-resolved customer email from its parent. It normalizes search, status, page, and page size, then uses all of those values plus the identity as the query key. Each filter and page combination therefore has an independent cache slot.

The hook sends a self-scoped request: the client does not provide an arbitrary customer scope. The server returns ticket rows, count metadata, pagination values, and optional mirror synchronization metadata. The hook exposes normalized pagination values and distinguishes initial loading from background fetching so an empty state is not shown before the first response.

### Ticket Timeline Flow

`useTicketEngagements` is enabled only for a real external ticket identifier, a non-anonymous authenticated identity, and an enabled consumer. Optimistic placeholders are excluded because they do not yet have a server ticket. The hook fetches notes and customer messages only when a ticket is expanded, and keys the result by ticket and identity.

Timeline queries have no cache retention and refetch on mount and focus. Live events can invalidate the ticket-specific engagement key, while focus and mount refetches provide the fallback when no stream is available. The hook reports loading while identity is still resolving, preventing a ticket body from flashing before the timeline skeleton.

### Ticket Mutation Flow

`useTicketActions` sends create and update actions through one JSON endpoint. It uses the local mirror UUID for React-side locking and cache operations, while sending the HubSpot `external_id` to the server. This distinction prevents both incorrect HubSpot lookups and ineffective row locking.

```mermaid
sequenceDiagram
    participant UI as "Ticket UI"
    participant Actions as "useTicketActions"
    participant Queue as "Depth One Mutation Queue"
    participant API as "ticket-action Endpoint"
    participant Cache as "TanStack Query Cache"
    participant Live as "Ticket Live Provider"
    UI->>Actions: Submit or update ticket
    Actions->>Cache: Add or update optimistic row
    Actions->>Queue: Enqueue mutation
    Queue->>API: Authenticated POST
    API-->>Queue: JSON result or mapped failure
    Queue->>Cache: Invalidate or patch ticket data
    Queue->>Cache: Refresh engagement data when needed
    Actions->>Live: Re-subscribe after first ticket creation
    Actions-->>UI: Success state, toast, or inline error
```

## Query And Cache Contracts

### Ticket List Key

The list hook uses the following key shape:

```text
["tickets", "self", identity, search, status, page, pageSize]
```

The response is an object containing a nested `tickets` array, not a bare array. Mutation code updates that nested array across every `tickets` cache slot when a status changes. This preserves the drawer and avoids unmounting a row merely because a close action changes its filter membership.

### Engagement Key

The engagement hook uses this shape:

```text
["ticket-engagements", externalTicketId, identity]
```

Engagement data is treated as live conversation state. It is not retained after the query is unused, and it is refreshed on mount, focus, and stream-driven invalidation.

### Mutation Invalidation

Creating a ticket invalidates the ticket list after the server confirms mirror synchronization. Updating a ticket patches status in place and invalidates only the affected engagement query family. This narrower update avoids replacing the row while its detail drawer is open.

## Authentication And Ownership

All three hooks use the runtime-configured endpoint when one is available and otherwise fall back to the documented route path. Requests use `embedAuthedFetch`, which supplies the same embedded authentication context as chat operations.

The list endpoint self-scopes by the authenticated session email. The engagement endpoint performs server-side ownership checks before returning notes. The action endpoint reuses the ticket action execution path, including authorization rebinding, auditing, and the support-system integration. Client code must therefore pass the local and external identifiers in their intended roles and must not use a client-provided customer scope to broaden access.

## Error And Freshness Model

The hooks distinguish `isLoading` from `isFetching`:

- `isLoading` means the current query slot has no usable data yet, including identity resolution when a timeline is fetchable.
- `isFetching` includes background refreshes while existing data remains displayable.
- `error` exposes a query failure without converting it into an empty successful result.
- `refetch` provides an explicit refresh operation.

Mutation failures are translated into user-facing categories. Ticket-not-found removes the local row, a disconnected support system raises the parent system-down signal, rate limits preserve retry information, and reply-specific HubSpot failures populate a persistent inline banner in addition to a toast.

## Sub-Modules

The implementation details are split into the following verified child pages:

- [Ticket Action Hook](tickets-hooks/use-ticket-actions/use-ticket-actions.md) coordinates creation, replies, status changes, serialization, optimistic updates, retries, and error presentation.
- [Ticket Engagements Hook](tickets-hooks/use-ticket-engagements/use-ticket-engagements.md) loads the authenticated conversation timeline for an expanded ticket.
- [Tickets List Hook](tickets-hooks/use-tickets-list/use-tickets-list.md) loads the customer-scoped ticket list and exposes normalized pagination and synchronization metadata.

## Dependency Relationships

The module depends on shared library infrastructure rather than owning transport or authentication primitives. Its notable collaborators are:

- `useRequiredChatRuntime` for endpoint overrides in embedded deployments.
- `embedAuthedFetch` for authenticated requests.
- TanStack Query for query state, cache slots, invalidation, and mutation serialization support.
- `useChatIdentity` for identity readiness and identity-keyed timeline queries.
- `useOptionalTicketLive` for stream-driven freshness and first-ticket subscription recovery.
- Ticket domain types such as `TicketData`, `OptimisticTicket`, `TicketsCacheSlot`, and mapped action error codes.

These collaborators belong to the upstream library or the host application; this module documentation does not assume additional local files beyond the generated sub-module pages above.

## Source Files

The implementation is supplied by the pinned `@flamingo-stack/openframe-frontend-core` artifact. The verified source files are:

- [use-ticket-actions.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/tickets/hooks/use-ticket-actions.ts)
- [use-ticket-engagements.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/tickets/hooks/use-ticket-engagements.ts)
- [use-tickets-list.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/tickets/hooks/use-tickets-list.ts)

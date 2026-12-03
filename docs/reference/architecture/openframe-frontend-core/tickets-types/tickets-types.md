# Tickets Types

The Tickets Types module defines the shared TypeScript contracts used by OpenFrame ticket-list, ticket-detail, ticket-action, and live-update surfaces. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by the frontend application as part of the Tickets feature family.

The module is intentionally contract-focused. It does not render UI or perform network requests. Instead, it describes ticket rows, optimistic state, cache envelopes, action failures, server-sent event frames, unread state, timing constants, and user-visible toast copy. These definitions keep the ticket center, ticket drawer, action hooks, and server-side ticket endpoints aligned.

**Source:** [`src/components/tickets/types.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/tickets/types.ts) in the OpenFrame OSS Library.

## Module Role

Tickets Types sits at the boundary between ticket data producers and ticket data consumers:

- **Server and API contracts** provide ticket projections, action results, and live-stream frames.
- **State and cache helpers** use `TicketsCacheSlot`, optimistic ticket variants, and unread summaries.
- **Ticket surfaces** use `TicketData`, ClickUp delivery metadata, assigned-owner data, and toast copy.
- **Live-update infrastructure** uses the stream event and unread-summary contracts to update badges and rows without a separate unread-summary request.

```mermaid
flowchart LR
    Server["Ticket API and SSE producer"] --> Contracts["Tickets Types contracts"]
    Contracts --> List["Ticket list and rows"]
    Contracts --> Drawer["Ticket detail drawer"]
    Contracts --> Actions["Ticket action helpers"]
    Contracts --> Live["Live provider and unread state"]
    Contracts --> Delivery["Linked delivery presentation"]
```

## Architecture Overview

The module groups its contracts into six related areas:

1. **Ticket projection:** `TicketData`, `TicketAssignedOwner`, and `TicketClickupSummary` describe the server-projected ticket row.
2. **Optimistic and cache state:** `OptimisticTicket`, `AnyTicket`, `isOptimistic`, and `TicketsCacheSlot` describe client-side list behavior.
3. **Action failures:** `TicketActionErrorCode` and `MappedTicketActionError` normalize errors for forms, banners, cache mutation, and retry hints.
4. **Live events:** `TicketStreamEvent`, `TicketMessageStreamData`, and `TicketStatusStreamData` define metadata-only SSE frames.
5. **Unread state:** `TicketUnreadSummary` is the authoritative stream-delivered unread model.
6. **Presentation constants:** `TICKET_TEXT_MAX_CHARS`, `TICKET_MARK_READ_DEBOUNCE_MS`, and `TOAST_COPY` centralize shared behavior and wording.

```mermaid
flowchart TD
    Projection["Ticket projection"] --> Ticket["TicketData"]
    Projection --> Owner["TicketAssignedOwner"]
    Projection --> ClickUp["TicketClickupSummary"]
    Ticket --> Optimistic["OptimisticTicket and AnyTicket"]
    Ticket --> Cache["TicketsCacheSlot"]
    Actions["Ticket actions"] --> Errors["MappedTicketActionError"]
    Errors --> Toasts["TOAST_COPY and action feedback"]
    Stream["Ticket live stream"] --> Message["TicketMessageStreamData"]
    Stream --> Status["TicketStatusStreamData"]
    Stream --> Summary["TicketUnreadSummary"]
    Message --> LiveState["Live provider state"]
    Status --> LiveState
    Summary --> LiveState
```

## Ticket Data Contract

### `TicketData`

`TicketData` is the wire shape returned by the ticket lookup endpoint. It mirrors the server projection used by `POST /api/chat/agent/find-ticket`. The duplication with the server-side projection is deliberate: the frontend library is independently published and cannot import the server implementation.

The contract contains the following groups of fields:

| Group | Fields | Purpose |
| --- | --- | --- |
| Identity | `id`, `external_id` | Internal row identity and the HubSpot display identifier. |
| Content | `subject`, `preview`, `body` | List-card text and sanitized drawer content. The body includes appended comment addenda separated by the server-defined delimiter. |
| Status | `status`, `pipeline_stage_label`, `priority` | Canonical status, human-readable pipeline stage, and priority presentation. |
| Customer | `customer_emails`, `customer_company`, `customer_name` | Customer attribution and session-scoped contact information. |
| Assignment | `assigned_to`, `assignedOwner` | Raw HubSpot owner identifier and resolved display profile. |
| Delivery | `clickup_task_id`, `clickup` | Optional linked ClickUp delivery task and its compact presentation projection. |
| Synchronization | `hubspot_updated_at` | Timestamp used to represent the latest HubSpot-side update. |

The `customer_emails` field is an array, not a singular email. The server scopes this array to the caller's session email while retaining an array shape for administrative and staff surfaces.

The `body` field is intentionally different from `preview`. `preview` is a short, HTML-stripped list subtitle, while `body` is the longer sanitized description used by the drawer and includes comments appended through the ticket update flow.

### Assigned-owner Projection

`TicketAssignedOwner` is a rendering-oriented subset of the server's owner profile. It contains `name`, `email`, and `avatarUrl`. The value is `null` when the ticket is unassigned or when the owner cannot be resolved during reconciliation.

The raw `assigned_to` value remains available for diagnostics, but UI attribution should use `assignedOwner` so the drawer can display the resolved profile consistently.

### Linked Delivery Projection

`TicketClickupSummary` carries the data needed to render a linked delivery card without loading the complete ClickUp task. It includes:

- Task identity and display fields: `external_id`, `title`, `description`, and `clickup_url`.
- Status presentation: `status`, `status_color`, and fallback `status_category`.
- Classification: `task_type` and `custom_item_id`.
- Placement and activity: `list_names`, `date_opened`, `date_updated`, and `date_closed`.
- Internal navigation: `delivery_href` and `delivery_target_platform`.
- Release context: `target_version`.

`delivery_href` is composed server-side and carries the task filter needed to land on the corresponding delivery row. Consumers should use that field rather than reconstructing a delivery URL locally.

## Optimistic Ticket State

`OptimisticTicket` extends `TicketData` with `_optimistic: true`. It represents a newly submitted ticket before the server has returned its definitive identifier. `AnyTicket` is the union of real and optimistic rows.

The `isOptimistic` type guard narrows an `AnyTicket` to `OptimisticTicket`. Consumers use this state to keep a newly submitted ticket visible in the list while preventing detail-drawer behavior that requires a real server ID. The ticket-row wrapper removes `_optimistic` before passing props to presentation components, preventing the marker from reaching the rendered DOM.

```mermaid
stateDiagram-v2
    [*] --> Optimistic
    Optimistic --> Confirmed: server returns real ticket
    Optimistic --> Failed: submission fails
    Confirmed --> [*]
    Failed --> [*]
```

## Cache Envelope

`TicketsCacheSlot` describes the wrapper stored in TanStack Query slots whose key begins with `['tickets']`. The wrapper may contain:

- `tickets`: the ticket rows.
- `count` and `totalCount`: result counts.
- `page`, `pageSize`, and `totalPages`: pagination metadata.
- `scope`: whether the result represents `self` or `all` tickets.

This is not interchangeable with `TicketData[]`. Cache readers and writers must project and reassemble the `tickets` property explicitly when using query-client methods. Treating the cache value as a bare array causes failures during close and reopen operations because pagination metadata is part of the stored value.

## Ticket Action Errors

### Error Classification

`TicketActionErrorCode` provides stable categories for action failures. The categories cover ownership and claimability, missing tickets, HubSpot availability, rate limiting, invalid tool arguments, reply-specific failures, and an `UNKNOWN` fallback.

Reply-specific HubSpot codes are distinct from whole-system or terminal-row failures:

- `HUBSPOT_5XX` and `HUBSPOT_400_VALIDATION` represent retryable reply attempts.
- `HUBSPOT_404_THREAD` indicates that the reply thread cannot be found and is not an ordinary retry case.
- `HUBSPOT_REPLY_UNKNOWN` represents an otherwise unmapped reply failure.
- `HUBSPOT_DISCONNECTED` indicates a broader support-system outage.
- `TICKET_NOT_FOUND` indicates that the affected row is terminally unavailable.

### `MappedTicketActionError`

`MappedTicketActionError` converts a server failure into UI-safe behavior:

| Field | Meaning |
| --- | --- |
| `code` | Stable classification for branching and diagnostics. |
| `message` | Human-readable text safe for a toast. |
| `supportSystemDown` | Disables submission and shows the support-down banner when true. Intended for `HUBSPOT_DISCONNECTED`. |
| `removeRowFromCache` | Requests optimistic removal of a missing ticket row. Intended for `TICKET_NOT_FOUND`. |
| `retryAfterSeconds` | Optional delay hint from a rate-limited response. |

The action helper decides how to combine this normalized result with the current drawer, form, and cache state. The type itself does not perform retries or mutations.

## Live Ticket Stream

The live contract models the metadata-only SSE stream exposed by the ticket service. Frames never contain message bodies. Consumers must refetch engagement content through the ACL-protected engagement path when message metadata indicates that a ticket changed.

### Event Types

`TicketStreamEventType` supports four domain events:

| Event | Payload | Consumer behavior |
| --- | --- | --- |
| `ticket-message` | `TicketMessageStreamData` | Update the affected ticket's message and unread indicators; refetch content through the authorized engagement path. |
| `ticket-status` | `TicketStatusStreamData` | Invalidate and refetch the ticket summary because status, pipeline stage, or closure changed. |
| `ticket-summary` | `TicketUnreadSummary` | Replace the authoritative unread map. Sent on connect and after delivered events. |
| `ticket-resync` | No payload | Treat the frame as degraded information and wait for the following summary while invalidating relevant queries. |

The shared SSE utility can also emit transport status frames such as `subscribed`, `retrying`, and `reconnect_failed`. Those frames are not represented by `TicketStreamEventType`; connection state should be derived from the transport status rather than from the HTTP stream's open state.

### Message and Status Payloads

`TicketMessageStreamData` includes the ticket's external identifier, the mirrored message identifier, server-classified author role, the server-computed `countsAsUnread` flag, and the HubSpot creation timestamp. Clients must not re-derive author classification or unread eligibility.

`TicketStatusStreamData` includes the external ticket identifier, canonical status, pipeline-stage label, and `closed_at`. Closure changes participate in unread behavior through the server's read-receipt rules.

```mermaid
sequenceDiagram
    participant Stream as Ticket SSE
    participant Live as Ticket live provider
    participant Cache as Ticket query cache
    participant Drawer as Ticket drawer
    Stream-->>Live: ticket-message metadata
    Live->>Cache: update unread state and invalidate ticket data
    Cache->>Drawer: refetch authorized content when needed
    Stream-->>Live: ticket-status metadata
    Live->>Cache: invalidate ticket summary
    Stream-->>Live: ticket-summary
    Live->>Live: replace total and per-ticket unread maps
    Stream-->>Live: ticket-resync
    Live->>Cache: invalidate queries and await fresh summary
```

## Unread Summary

`TicketUnreadSummary` is the single unread source for the ticket experience. There is no separate summary-fetch contract in this module. The summary arrives through `ticket-summary` frames on initial connection and after delivered events, and it is also returned by ticket-read responses.

Its fields are:

- `totalUnread`: total unread count for the header badge.
- `tickets`: per-ticket unread counts keyed by ticket identifier.
- `latestUnreadAt`: ISO timestamps for the newest unread message on each ticket.

The live provider can derive row dots from `tickets` and route the next-unread action by selecting the ticket with the greatest timestamp in `latestUnreadAt`. Missing keys represent zero unread messages.

## Shared Constants

### `TICKET_TEXT_MAX_CHARS`

The client-side ticket text limit is `5000` characters. It covers initial ticket content and comment addenda. Both ticket opening and per-row comment inputs should use this value so validation remains consistent and future server hardening has one client-side source of truth.

### `TICKET_MARK_READ_DEBOUNCE_MS`

The mark-read debounce is `2000` milliseconds. It allows the drawer to remain responsive while new messages arrive, then flushes the read receipt when the drawer closes. This also ensures a quick open-and-close interaction still persists the receipt.

### `TOAST_COPY`

`TOAST_COPY` centralizes successful user-visible wording for ticket operations:

- Opening a ticket successfully.
- Opening a ticket while the mirror is still synchronizing.
- Closing and reopening a ticket.
- Adding a comment.
- Attaching files.

Failure wording is intentionally constructed from `MappedTicketActionError`, so error-specific messages remain connected to normalized action behavior.

## Data Flow Through the Ticket Experience

```mermaid
flowchart TD
    OpenForm["Ticket open form"] --> OptimisticRow["OptimisticTicket"]
    OptimisticRow --> CacheSlot["TicketsCacheSlot"]
    CacheSlot --> TicketList["Ticket list and row"]
    ServerConfirm["Server confirmation"] --> TicketDataNode["TicketData"]
    TicketDataNode --> TicketList
    TicketDataNode --> TicketDrawer["Ticket detail drawer"]
    TicketDataNode --> OwnerNode["Assigned owner"]
    TicketDataNode --> DeliveryNode["Linked delivery card"]
    StreamNode["Ticket stream"] --> SummaryNode["TicketUnreadSummary"]
    StreamNode --> MessageNode["Message metadata"]
    StreamNode --> StatusNode["Status metadata"]
    SummaryNode --> HeaderBadge["Header unread badge"]
    SummaryNode --> RowDots["Per-row unread dots"]
    MessageNode --> TicketDrawer
    StatusNode --> CacheSlot
    ActionError["Action failure"] --> ErrorModel["MappedTicketActionError"]
    ErrorModel --> Toast["Toast or support banner"]
```

## Integration Guidance

### When Adding a Ticket Field

Update the `TicketData` contract whenever the server adds a column to the `find-ticket` projection. Keep names and nullability aligned with the wire response. Pay particular attention to projections that are resolved server-side, such as owner profiles and ClickUp summaries.

### When Mutating the Ticket Cache

Type the cache value as `TicketsCacheSlot`. Preserve pagination and scope metadata, and update only the `tickets` collection unless the operation intentionally changes counts. Do not cast the cache slot to a bare array.

### When Handling Stream Events

Use the event type as the discriminator and narrow `data` according to the event. Trust server-provided author and unread decisions. Treat `ticket-resync` as incomplete information and wait for a new summary rather than attempting to reconstruct unread state locally.

### When Adding Action Failures

Add a stable `TicketActionErrorCode` before adding UI branching. Then map it to `MappedTicketActionError` with explicit support-outage and cache-removal semantics. Keep retry behavior in the action helper instead of embedding side effects in the type module.

### When Changing User-visible Wording

Update `TOAST_COPY` rather than duplicating strings in ticket forms, rows, or drawers. This keeps QA and localization discovery centralized.

## Dependency and Ownership Boundaries

Tickets Types is published by the OpenFrame OSS Library and consumed by this repository's frontend application. Its source is therefore outside this repository, while its runtime consumers belong to the Tickets feature family listed in the module tree.

The module deliberately does not own:

- Ticket fetching or engagement retrieval.
- Query invalidation and cache mutation algorithms.
- SSE connection lifecycle or reconnect policy.
- Ticket form rendering and validation UI.
- ClickUp navigation URL construction.
- Toast rendering or notification delivery.

Those responsibilities consume the contracts defined here. Keeping the boundary narrow prevents transport, presentation, and server projection logic from diverging across ticket surfaces.

## Testing Considerations

Tests around this module should focus on contract behavior and integration assumptions:

- Confirm optimistic rows are recognized only when `_optimistic` is `true`.
- Verify cache helpers preserve the `TicketsCacheSlot` wrapper.
- Exercise each mapped action error's banner, retry, and cache-removal flags.
- Confirm stream consumers update unread state only when `countsAsUnread` is true.
- Verify status and resync events trigger invalidation rather than local reconstruction.
- Confirm `ticket-summary` replaces, rather than incrementally guesses, unread state.
- Check that ticket text validation uses `TICKET_TEXT_MAX_CHARS`.
- Verify toast consumers use the centralized success copy.

## Summary

Tickets Types is the shared schema layer for the OpenFrame ticket experience. It keeps server projections, optimistic list state, query-cache envelopes, action errors, live metadata events, unread indicators, and user-facing feedback consistent. The most important invariants are that ticket cache values remain wrapped, live frames contain metadata rather than bodies, unread state comes from server summaries, and all ticket surfaces use the same published contracts.

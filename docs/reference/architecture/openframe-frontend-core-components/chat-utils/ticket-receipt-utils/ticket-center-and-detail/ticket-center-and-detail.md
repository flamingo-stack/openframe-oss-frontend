# Ticket Center And Detail

The Ticket Center And Detail module provides the customer-facing support-ticket experience used by OpenFrame and embeddable hosts. It combines ticket creation, ticket-list rendering, expandable ticket conversations, replies with attachments, close and reopen actions, linked delivery visibility, and realtime unread-state synchronization.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository. The source files are maintained in [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/tree/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/tickets).

## Purpose and Scope

Ticket Center And Detail is deliberately a composition layer rather than a data-service implementation. It expects the host to provide the surrounding chat runtime, query client, identity capability, and ticket action hooks. Within that environment it supplies:

- An authentication-gated ticket center with loading and empty states.
- A form for opening tickets with subject, message, and file attachments.
- A compact ticket row with status, pipeline-stage, customer-company, update-time, and linked-work summaries.
- An expandable detail drawer containing assignment, linked delivery, conversation history, attachments, and status actions.
- A reply composer that preserves failed drafts and supports attachments-only replies.
- Close and reopen workflows with optional resolution notes.
- Push-driven ticket invalidation and unread counts through an SSE-backed live provider.

## Architecture Overview

```mermaid
flowchart TD
    Host["OpenFrame Host or Embedder"] --> Runtime["Chat Runtime and Query Client"]
    Runtime --> Center["Ticket Center"]
    Runtime --> Live["Ticket Live Provider"]
    Center --> Identity["Chat Identity Gate"]
    Identity --> Form["Ticket Open Form"]
    Identity --> List["Ticket List"]
    List --> Row["Ticket Row"]
    Row --> Drawer["Ticket Detail Drawer"]
    Drawer --> Timeline["Conversation Timeline"]
    Drawer --> Reply["Reply Composer"]
    Drawer --> Delivery["Linked Delivery Card"]
    Live --> List
    Live --> Timeline
    Live --> Unread["Unread Summary and Read Receipts"]
```

## Component Responsibilities

| Area | Responsibility | Primary source |
| --- | --- | --- |
| Ticket Center | Coordinates identity gating, ticket queries, optimistic rows, expansion, refresh, and action callbacks. | [ticket-center.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/tickets/ticket-center.tsx) |
| Ticket Open Form | Validates and submits a new ticket, including staged attachments and text-length limits. | [ticket-open-form.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/tickets/ticket-open-form.tsx) |
| Ticket Row | Renders the compact summary tile and controls expansion of the detail drawer. | [ticket-row.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/tickets/ticket-row.tsx) |
| Ticket Detail Drawer | Displays assignment, linked work, timeline, reply or reopen actions, and persistent reply errors. | [ticket-detail-drawer.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/tickets/ticket-detail-drawer.tsx) |
| Ticket Reply Composer | Sends replies and confirms close operations while preserving drafts across failures. | [ticket-reply-composer.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/tickets/ticket-reply-composer.tsx) |
| Ticket Linked Delivery Card | Converts the ticket's ClickUp summary into the shared delivery-row presentation and deep link. | [ticket-linked-delivery-card.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/tickets/ticket-linked-delivery-card.tsx) |
| Ticket Live Provider | Owns SSE lifecycle, event-driven invalidation, unread summaries, read receipts, and stream retry behavior. | [ticket-live-provider.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/tickets/ticket-live-provider.tsx) |

## Ticket Center Lifecycle

`TicketCenter` first checks the host loading scope, then resolves chat identity. Anonymous users receive only a sign-in empty state. Authenticated users pass their resolved email into `useTicketsList`, avoiding a first-render identity race and preventing unauthenticated ticket requests.

While identity or ticket data is loading, the module preserves the final layout: the form is rendered inert, the list heading remains visible, the synchronization line can show loading state, and a full page of ticket-row skeletons is displayed. Once loaded, optimistic placeholders are prepended to server tickets and remain visible until the action layer removes them or the server result replaces them.

```mermaid
flowchart TD
    Start["Render Ticket Center"] --> Scope{{"Host loading scope?"}}
    Scope -->|"Yes"| Pending["Render inert form and ticket skeletons"]
    Scope -->|"No"| Identity["Resolve chat identity"]
    Identity --> IdentityLoading{{"Identity loading?"}}
    IdentityLoading -->|"Yes"| Pending
    IdentityLoading -->|"No"| Auth{{"Authenticated email available?"}}
    Auth -->|"No"| SignIn["Render sign-in empty state"]
    Auth -->|"Yes"| Query["Read tickets for session email"]
    Query --> Loaded["Merge optimistic rows with server rows"]
    Loaded --> Render["Render ticket rows and actions"]
```

## Ticket Row and Detail Flow

A row is a compact `ChatTicketItem` summary. Its status label prefers the pipeline-stage label while the canonical status controls the visual completion state. A linked ClickUp task is surfaced before expansion. Clicking the summary toggles the drawer and scrolls the selected row into position, compensating for a drawer above it that may collapse at the same time.

The drawer owns local composer, attachment, and close-dialog state. The parent retains ticket data and mutations, so the drawer does not modify the query cache directly. Optimistic tickets do not open a drawer because they do not yet have a real external identifier.

```mermaid
sequenceDiagram
    participant User
    participant Row as "Ticket Row"
    participant Drawer as "Ticket Detail Drawer"
    participant Engagements as "Ticket Engagement Hook"
    participant Live as "Ticket Live Provider"

    User->>Row: Select ticket summary
    Row->>Drawer: Expand selected ticket
    Drawer->>Engagements: Read engagement timeline
    Drawer->>Live: Register open ticket
    Live-->>Drawer: Mask unread count and mark read
    Engagements-->>Drawer: Return messages and attachments
    Drawer-->>User: Show conversation and status action
    Live-->>Engagements: Invalidate on ticket message event
    Engagements-->>Drawer: Refresh open conversation
```

## Conversation and Action Semantics

The detail drawer renders the original ticket body followed by engagement messages. Legacy bodies separated by `---` are split into turns. If the first body turn duplicates a customer engagement, it is suppressed to avoid duplicate content. Support attribution uses resolved employee name and avatar when available, otherwise it falls back to a generic support-team label.

The conversation feed has a fixed responsive height and uses a single internal scroll surface with automatic tailing. A cold read shows a full-height skeleton; a failed first read shows a retry state; an empty successful read explains that the user can reply to start the thread. Background refetches retain existing content instead of flashing a second skeleton.

For open tickets, the reply composer sends text and ready attachments as one action. Failed replies retain the typed draft and files, while a persistent error banner remains above the composer. Closing opens a confirmation dialog with an optional resolution note. The note is retained when close fails and cleared after a successful close or a successfully posted note. Closed tickets replace the composer with a reopen action.

## Realtime and Read State

`TicketLiveProvider` is the single client home for ticket realtime. It uses the common SSE subscription client and does not poll or fetch a separate unread-summary endpoint. Stream events invalidate ticket-list and engagement queries, while a server-pushed summary supplies the authoritative unread counts.

- `ticket-summary` replaces the local summary with server-computed values.
- `ticket-status` invalidates ticket queries so status and pipeline changes appear live.
- `ticket-message` invalidates the affected ticket and optimistically bumps unread when the server marks the message unread.
- `ticket-resync` invalidates ticket surfaces after ownership changes.
- Event bursts are trailing-debounced to avoid repeated refetches.
- Opening a drawer masks that ticket's unread count and posts a read receipt.
- A `204` no-stream response is remembered and retried on focus or after a newly created ticket.

The provider is silent when disabled: it makes no identity or stream request and exposes no context. When enabled, it requires a chat runtime above it even if the host feature flag is currently false.

## Data and Dependency Boundaries

Ticket Center And Detail consumes the following published artifact and runtime facilities:

- `@flamingo-stack/openframe-frontend-core`, pinned in this repository through the OpenFrame OSS Library preview package recorded by the repository ecosystem metadata.
- TanStack Query for ticket-list and engagement invalidation.
- The host chat runtime for authenticated fetches, navigation, attachment handling, and identity.
- The OpenFrame ticket hooks for list, engagement, and mutation behavior.
- Shared UI primitives for cards, loading states, dialogs, buttons, message rows, and delivery rows.
- `/api/tickets/stream` and `/api/tickets/read` by default, unless the host supplies runtime endpoint overrides.

This module does not create a `QueryClientProvider` or chat runtime provider. The embedding application must mount those dependencies at its application root.

## Loading, Error, and Empty States

| State | Rendered behavior |
| --- | --- |
| Host or identity loading | Same center layout with inert open form and full ticket-row skeletons. |
| Anonymous identity | Sign-in empty state with no ticket query or form interaction. |
| Ticket query loading | Real list heading and synchronization affordance with a full page of row skeletons. |
| No tickets | Empty card explaining that a ticket can be opened above. |
| Engagement loading | Fixed-height message skeleton. |
| Engagement read failure | Alert with the read error and a retry button. |
| No conversation | Empty state inviting the first reply. |
| Support system unavailable | Form and actions disabled with an explanatory message. |
| Failed reply | Persistent inline failure banner plus preserved draft for retry. |

## Host Integration Requirements

1. Mount a TanStack Query client and chat runtime above the ticket components.
2. Provide the identity capability used by `useChatIdentity`.
3. Wire `TicketCenter` to the ticket action and list hooks supplied by the frontend core artifact.
4. Mount `TicketLiveProvider` consistently when ticket realtime is supported and pass `enabled` for entitlement or feature gating.
5. Ensure the host's runtime endpoint configuration, authenticated fetch adapter, and navigation shim are available when overriding defaults.
6. Keep the host responsible for server authentication and authorization. The module only gates its own reads and presents the server responses.

## Sub-Module Documentation

Detailed component documentation is available in the generated sub-module references:

- [Ticket Center](ticket-center.md)
- [Ticket Detail Drawer](ticket-detail-drawer.md)
- [Ticket Live Provider](ticket-live-provider.md)
- [Ticket Composers](ticket-composers.md)
- [Ticket Row and Delivery](ticket-row-and-delivery.md)

## Source Reference

All seven source files documented here are supplied by [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/tree/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/tickets). The repository consuming them is [OpenFrame OSS Frontend](https://github.com/flamingo-stack/openframe-oss-frontend).

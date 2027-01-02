# Tickets Email

The Tickets Email module adds email-to-ticket behavior to the ticket conversation experience. It keeps email-specific data separate from the general ticket query, derives whether chat and email replies are available, selects the active composer channel, sends email replies through the ticket service, and reconciles inbound email events with the live chat history.

The module is feature-flagged by `email-to-ticket`. When the flag is not enabled, the ticket page does not request email-only fields and the email side remains inactive. This avoids sending a GraphQL document containing fields that may not be supported by the connected agent.

## Responsibilities

- Read the ticket's email origin, matched requester, recipient choices, mailbox choices, and reply capabilities.
- Present stable user-facing explanations when a reply channel is unavailable.
- Select a default and active reply channel without carrying a channel choice between tickets.
- Build the route used by the `sendTicketReply` mutation.
- Preserve drafts when the server refuses a send before storing it.
- Represent provider delivery state, including `SENDING` and provider failure reasons.
- Convert inbound live email chunks into persisted email messages by rereading history when necessary.
- Provide email rows, requester presentation data, and an optimistic outbound email envelope to the ticket chat surface.

## Architecture Overview

```mermaid
flowchart LR
    TicketPage["Ticket page"] --> SideHook["useTicketEmailSide"]
    SideHook --> Flag["email-to-ticket flag"]
    SideHook --> QueryHook["useTicketEmail"]
    QueryHook --> EmailQuery["Ticket email GraphQL query"]
    EmailQuery --> EmailData["TicketEmail"]
    EmailData --> Channels["Reply channel derivation"]
    Channels --> Composer["Reply composer state"]
    Channels --> Send["sendTicketEmailReply"]
    Send --> TicketService["Ticket service runCommand"]
    TicketService --> Agent["AI agent GraphQL endpoint"]
    LiveTail["Live chat tail"] --> Reread["useLiveEmailReread"]
    Reread --> History["History reread with held emails"]
    History --> ChatEngine["Chat engine history"]
```

The module has four cooperating layers:

1. **Data contract** — `ticket-email-query.ts` defines the email-only GraphQL document and response types.
2. **Channel policy** — `reply-channels.ts` turns server capability data and ticket state into composer-facing availability and routes.
3. **Mutation and delivery** — `send-ticket-reply.ts` sends email replies and distinguishes pre-storage refusals from delivery outcomes.
4. **Live reconciliation and orchestration** — `use-live-email-reread.ts` and `use-ticket-email-side.ts` integrate email behavior with the ticket chat UI.

## Data Flow

```mermaid
sequenceDiagram
    participant Page as "Ticket page"
    participant Side as "Email side hook"
    participant API as "AI agent GraphQL"
    participant Composer as "Reply composer"
    participant Send as "Reply mutation"
    participant Mailbox as "Support mailbox"

    Page->>Side: Enable email side when flag is on
    Side->>API: Query ticket email fields
    API-->>Side: Origin, requester, routes, capabilities
    Side->>Composer: Expose channels and selected route
    Composer->>Send: Submit content and email route
    Send->>API: sendTicketReply with channel EMAIL
    API->>Mailbox: Store and deliver reply
    Mailbox-->>API: Delivery state and failure reason
    API-->>Send: Stored message or user errors
    Send-->>Composer: Delivery result or refusal
```

## Sub-Modules

The implementation is documented by responsibility rather than by duplicating the source files:

- [Email Reply Flow](email-reply-flow.md) — query contracts, channel selection, send semantics, optimistic envelopes, and live rereads.

## Core Components

### Ticket Email Query

`GET_TICKET_EMAIL_QUERY` requests only email-side fields from the ticket endpoint: the originating mailbox and sender, copied recipients, the matched requester and linked devices, server-selected recipient and mailbox options, and chat availability. `TicketEmail` models the response. `emailReply` is nullable for callers that are not technicians, while `emailOrigin` is nullable for tickets that were not created from email.

`TicketEmailReply` deliberately contains only mailbox identifiers and routing addresses. The frontend does not infer mailbox policy; the server supplies `available`, `unavailableReason`, suggested mailbox choices, suggested recipient choices, and read-only CC addresses.

### Reply Channels

`replyChannelsOf` produces a `ReplyChannels` value containing:

- `chat`, which is either available or accompanied by a reason derived from ticket closure, requester matching, and linked devices;
- `email`, which is either available with an `EmailReplyRoute` and CC list or unavailable with a presentation message; and
- `fromEmail`, which records whether the ticket has an email origin.

When multiple mailboxes can send, the suggested mailbox is selected and its identifier is included in the route. When recipient choices exist, the suggested address is selected. A missing suggestion is treated as unavailable rather than silently choosing an arbitrary recipient.

`defaultReplyChannel` prefers the only available channel. If both are available, an email-origin ticket opens on email and other tickets open on chat. `activeReplyChannel` preserves a user's selection only while that channel remains available. `emailRouteOf` returns a route only for an active email composer.

### Sending and Delivery

`sendTicketEmailReply` calls `sendTicketReply` with `channel: EMAIL`, the ticket identifier, message content, and the selected route. It maps GraphQL user errors to `EmailReplyRefusedError`, which means the server refused the message before storing it. The returned message is inspected for an email part and normalized into `EmailReplyDelivery`.

A missing delivery part defaults to `SENDING`, reflecting the case where the mailbox accepted the message but did not answer within the mutation window. A provider failure is represented by the delivery state and `failureReason`; it is not treated as a pre-storage refusal.

`sendRestoringRefusedDraft` lets the composer restore its draft only when `isTicketSendRefusal` identifies a refusal. Other failures keep the draft out of the composer because the message might have been stored or because the failure occurred after the relevant send boundary.

### Live Email Reread

`useLiveEmailReread` detects inbound live chunks whose email owner and message identifier identify an email. It records those identifiers per dialog and queues one reread microtask for a burst of events. The reread calls `readHoldingEmails` so the first history page waits until the newly stored email is visible, avoiding a temporary plain chat bubble caused by replica lag.

Technician outbound email chunks are intentionally not reread by this hook. Their optimistic rendering remains in the sending state until normal stored-message handling replaces it. The hook also removes per-dialog waiting state when a dialog is left.

### Ticket Email Side

`useTicketEmailSide` is the orchestration boundary for the ticket page. It gates `useTicketEmail` with the `email-to-ticket` flag, resets a channel pick when the ticket identifier changes, derives rows and reply channels, and exposes chat integration data.

For an outbound email that is still sending, `sendingEnvelopeOf` builds a `ChatEmailEnvelope` with the originating mailbox as `from`, the selected recipient or original sender as `to`, and the server-provided CC addresses. The stored message is expected to replace this optimistic envelope after rereading.

## Reply Availability

```mermaid
flowchart TD
    Start["Ticket and email data"] --> Closed{{"Ticket closed?"}}
    Closed -->|"Yes"| ClosedReasons["Chat and email explain that the ticket must be reopened"]
    Closed -->|"No"| ChatCheck{{"Chat available?"}}
    ChatCheck -->|"No"| ChatReason["Explain missing match or linked device"]
    ChatCheck -->|"Yes"| ChatReady["Chat channel available"]
    Closed --> EmailCheck{{"Email reply available?"}}
    EmailCheck -->|"No"| EmailReason["Present server unavailable reason"]
    EmailCheck -->|"Yes"| RouteCheck{{"Suggested route complete?"}}
    RouteCheck -->|"No"| RouteReason["Wait for a recipient or mailbox selection"]
    RouteCheck -->|"Yes"| EmailReady["Email channel available"]
```

The module uses explicit copy for closed tickets, missing recipients, disconnected mailboxes, mailboxes that cannot send, and missing linked-device context. The email settings destination is presented as `Settings → Email to ticket`; this is display copy, not a generated documentation route.

## Failure and State Semantics

| Situation | Frontend result |
| --- | --- |
| Email feature flag is off | No email-only query; email side is inactive. |
| Caller cannot access technician email reply data | `emailReply` is null and email is unavailable. |
| Ticket is closed | Chat and email availability explanations direct the user to reopen it. |
| Server refuses an email reply | Throw `EmailReplyRefusedError`; restore the draft. |
| Provider accepts but responds slowly | Return `SENDING`. |
| Provider reports a failure | Return the provider state and failure reason. |
| Inbound live email arrives before history is consistent | Hold its identifier and reread the first page with `readHoldingEmails`. |
| User changes tickets | Ignore the previous ticket's channel pick. |

## Integration Boundaries

- **Feature flags:** `useFeatureFlagGate('email-to-ticket')` controls whether email behavior is queried and rendered.
- **Ticket service:** `runCommand` transports the `sendTicketReply` mutation.
- **Chat protocol:** `ChatEmailEnvelope`, email message identifiers, and delivery fields describe optimistic and persisted email messages.
- **Chat engine:** the live reread hook supplies a chunk transformer and a history reader compatible with the engine's message APIs.
- **AI agent GraphQL:** owns email-to-ticket fields, recipient and mailbox policy, message storage, and provider delivery results.

The module does not select arbitrary mailboxes, derive server recipient policy, or promise that a `SENDING` message has completed delivery. Those decisions remain at the service boundary.

## Maintenance Notes

When changing the email GraphQL contract, update `TicketEmail`, `TicketEmailReply`, and the field-specific query together. Preserve the distinction between a refusal before storage and a provider failure after storage because it controls draft restoration. When changing live message handling, retain the per-dialog hold set and the burst coalescing behavior so replica lag does not render inbound emails as permanent chat messages.

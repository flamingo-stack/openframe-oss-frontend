# Email Reply Flow

The Email Reply Flow module integrates email-to-ticket behavior into the ticket conversation experience. It determines whether a technician can reply by email or chat, selects the route for an email reply, sends the reply through the ticket command API, renders delivery state, and reconciles inbound email events with the chat history.

The module is implemented in the ticket email area of the OpenFrame OSS Frontend and is primarily coordinated by `useTicketEmailSide`. The feature is gated by the `email-to-ticket` flag, so the ticket page can remain mounted while email-specific data is unavailable or while the user changes tickets.

## Responsibilities

The module has five closely related responsibilities:

1. Read the ticket's email origin, requester, available mailboxes, recipient choices, and chat availability.
2. Convert server availability and refusal codes into user-facing reply-channel state.
3. Maintain the selected composer channel and derive the route used by an email send.
4. Submit an email reply and distinguish a pre-storage refusal from a delivery failure.
5. Re-read history when an inbound email arrives through the live stream so the message is rendered as an email rather than a plain chat bubble.

## Architecture Overview

```mermaid
flowchart TD
    FlagGate["email-to-ticket Feature Flag"] --> TicketSide["Ticket Email Side"]
    TicketSide --> EmailQuery["Ticket Email Query"]
    TicketSide --> ChannelRules["Reply Channel Rules"]
    TicketSide --> EmailRows["Email Thread Rows"]
    TicketSide --> ComposerState["Reply Composer State"]
    ComposerState --> SendReply["Send Ticket Email Reply"]
    SendReply --> TicketCommand["Ticket Command Service"]
    TicketCommand --> Delivery["Email Delivery State"]
    LiveStream["Live Email Stream"] --> LiveReread["Live Email Re-read"]
    LiveReread --> ChatHistory["Chat History"]
    ChatHistory --> EmailRows
```

The module does not decide mailbox policy itself. The email query returns the server's decision, including the suggested mailbox and recipient. The frontend presents that decision, derives a safe route, and reports the server's refusal or delivery state.

## Component Inventory

| Component | Responsibility |
| --- | --- |
| `TicketEmail` | Type describing the email side of a ticket, including origin, requester, email reply capability, and chat capability. |
| `TicketEmailReply` | Type describing mailbox choices, recipient choices, copied addresses, and unavailability reasons. |
| `replyChannelsOf` | Builds the available chat and email channels and their display reasons. |
| `defaultReplyChannel` | Chooses the initial composer channel. |
| `activeReplyChannel` | Preserves a valid user selection or falls back to the default channel. |
| `emailRouteOf` | Returns the route used for an email send, or `null` for chat. |
| `useTicketEmailSide` | Coordinates feature gating, query data, channel state, email rows, and the outgoing envelope. |
| `sendTicketEmailReply` | Executes the `sendTicketReply` mutation and extracts delivery information. |
| `sendRestoringRefusedDraft` | Tells the composer whether a failed send should restore its draft. |
| `useLiveEmailReread` | Converts inbound live email events into a history re-read with replica-wait protection. |

Source files:

- [`reply-channels.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/(app)/tickets/email/reply-channels.ts)
- [`ticket-email-query.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/(app)/tickets/email/ticket-email-query.ts)
- [`use-ticket-email-side.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/(app)/tickets/email/use-ticket-email-side.ts)
- [`send-ticket-reply.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/(app)/tickets/email/send-ticket-reply.ts)
- [`use-live-email-reread.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/(app)/tickets/email/use-live-email-reread.ts)

## Ticket Email Data Contract

The module uses a separate `GetTicketEmail` query rather than adding email fields to the general ticket query. This keeps email-to-ticket fields isolated to the backend capability that serves them. `useTicketEmailSide` only enables the query when the `email-to-ticket` feature flag is on.

### Ticket Origin

`TicketEmail.emailOrigin` is either `null` or an object containing:

- `mailboxAddress`: the support address that received the original email.
- `senderAddress`: the address that sent the original email.
- `cc`: addresses copied on the original email.

The presence of `emailOrigin` determines the `fromEmail` channel preference when both chat and email are available.

### Requester Matching

`TicketEmail.requester` identifies the directory user matched to the sender. It contains the matched reply address and linked OpenFrame devices. A missing requester means that the sender is not matched to a directory user. In that case, the module exposes the sender address as `unmatchedSender` so the surrounding ticket UI can offer contact-related behavior.

A requester with no linked devices can still be answered by email, but cannot be reached through chat.

### Email Reply Availability

`TicketEmailReply` contains the server's routing decision:

- `available`: whether email reply is currently possible.
- `unavailableReason`: one of `NO_MAILBOX`, `MAILBOX_CANNOT_SEND`, `NO_RECIPIENT`, or `TICKET_CLOSED` when unavailable.
- `cc`: read-only addresses copied on the reply.
- `toOptions`: possible recipient addresses, with one optional suggested address.
- `mailboxes`: possible sending mailboxes, with one optional suggested mailbox.

The frontend does not expose mailbox details beyond the mailbox identifier. Mailbox policy and provider behavior remain behind the ticket command service.

## Reply Channel Resolution

`replyChannelsOf` produces the channel contract consumed by the composer:

```text
chat:  { available: true }
email: { available: true, route, cc }
fromEmail: boolean
```

When a channel is unavailable, it contains a reason suitable for display. Email refusal reasons are mapped to stable copy:

| Server reason | User-facing meaning |
| --- | --- |
| `NO_MAILBOX` | No support mailbox is connected, with a link target pointing to Email to ticket settings. |
| `MAILBOX_CANNOT_SEND` | No one is signed in to send from the ticket's mailbox. |
| `NO_RECIPIENT` | No email address is available for the reply. |
| `TICKET_CLOSED` | The ticket must be reopened before replying. |

Chat availability is evaluated separately. A closed ticket cannot receive chat. An email-origin ticket without a matched requester has no device to chat with, and a matched requester without linked devices also cannot receive chat.

### Email Route Selection

The server supplies the choice set, while the frontend creates the route passed to the send command:

1. If there is one mailbox, its identifier is not required in the route.
2. If there are multiple mailboxes, the suggested mailbox identifier is required.
3. If there are no mailbox choices or no suggested mailbox among multiple choices, email is marked unavailable rather than sent from an unselected mailbox.
4. If `toOptions` is empty, the server determines the recipient.
5. If `toOptions` contains choices, the suggested address is required.
6. If recipient choices exist without a suggestion, the email channel is unavailable until a supported recipient-selection flow exists.

The resulting route has this shape:

```typescript
interface EmailReplyRoute {
  mailboxId?: string;
  to?: string;
}
```

The `cc` list is intentionally separate from the route. It is displayed as server-provided read-only information and is not selected by the technician.

## Composer Channel State

The `useTicketEmailSide` hook stores a channel pick together with the ticket identifier. This prevents a channel selected on one ticket from leaking into another ticket while the page remains mounted.

Channel selection follows these rules:

- If only email is available, the composer opens on email.
- If only chat is available, it opens on chat.
- If both are available, an email-origin ticket opens on email.
- If both are available on a non-email ticket, it opens on chat.
- A user selection is retained only while that channel remains available.
- If the selected channel becomes unavailable, the composer falls back to the default channel.

```mermaid
flowchart TD
    Start["Resolve Composer Channel"] --> EmailOnly{{"Only Email Available?"}}
    EmailOnly -->|"Yes"| UseEmail["Use Email"]
    EmailOnly -->|"No"| ChatOnly{{"Only Chat Available?"}}
    ChatOnly -->|"Yes"| UseChat["Use Chat"]
    ChatOnly -->|"No"| Origin{{"Ticket Came From Email?"}}
    Origin -->|"Yes"| UseEmail
    Origin -->|"No"| UseChat
```

`emailRouteOf` returns the selected email route only when the active channel is email and email remains available. Chat sends therefore receive `null` and continue through the normal chat path.

## Outgoing Email Envelope

While an email reply is being sent, `useTicketEmailSide` creates a `ChatEmailEnvelope` for optimistic rendering. The envelope contains:

- `direction: 'OUTBOUND'`.
- The original inbound mailbox as `from`, when available.
- The selected route recipient, when one was selected.
- Otherwise, the original sender address or matched requester email.
- The server-provided copied addresses.

The stored reply replaces this temporary envelope after history reflects the message. If there is no active email route, no envelope is created.

## Sending A Reply

`sendTicketEmailReply` sends the following command input:

```text
{
  ticketId,
  channel: "EMAIL",
  content,
  mailboxId?,
  to?
}
```

The command requests the stored message identifier and the `EmailData` delivery fields. The returned delivery state is normalized to `SENDING` when the response does not contain a delivery state.

```mermaid
sequenceDiagram
    participant Composer
    participant Sender as "Email Reply Sender"
    participant Service as "Ticket Command Service"
    participant Mailbox as "Support Mailbox"
    participant History as "Ticket History"
    Composer->>Sender: "Send content and email route"
    Sender->>Service: "sendTicketReply with EMAIL channel"
    Service->>Mailbox: "Store and deliver reply"
    Mailbox-->>Service: "Delivery state or failure reason"
    Service-->>Sender: "Message and user errors"
    Sender-->>Composer: "Email delivery result"
    History-->>Composer: "Stored message replaces optimistic envelope"
```

### Refusal Versus Delivery Failure

The module distinguishes two failure classes:

- **Refusal before storage:** The API returns user errors. The sender throws `EmailReplyRefusedError`, and no message was stored or sent. The composer can restore the draft.
- **Provider or delivery failure after storage:** The stored message reports a failed delivery state and a failure reason. The message remains in history and the composer does not treat it as a pre-storage refusal.

`asChatReplyRefusal` maps the special chat-not-available code to `EmailReplyRefusedError`, allowing chat and email refusal behavior to share the same draft-restoration decision. `isTicketSendRefusal` also recognizes chat input refusals, including the existing send-message limit refusal.

`sendRestoringRefusedDraft` returns `false` only for a refusal. Other failures return `true`, leaving the draft outside the restoration path because the request may have reached storage or because chat failure semantics require the existing behavior.

## Live Inbound Email Reconciliation

An inbound email can arrive through the live chat stream before the history replica contains its full email envelope. If the live chunk were rendered directly, it could appear as a plain chat bubble. `useLiveEmailReread` prevents that mismatch.

The hook performs the following steps:

1. Inspect a raw live chunk with `emailMessageIdOf`.
2. Accept it as an inbound email only when its owner type is the email owner type.
3. Record the message identifier for the currently open dialog.
4. Queue one microtask for a burst of inbound email chunks.
5. Trigger the chat engine's thread reload and notify the email side that an email arrived.
6. On the first history page, use `readHoldingEmails` so the read waits until the recorded email identifiers are present.
7. Remove identifiers after the page includes them.

Only inbound email chunks trigger this process. A technician's outbound email remains untouched because no follow-up live chunk is guaranteed after delivery, and rereading it could leave the message incorrectly stuck in `SENDING`.

```mermaid
flowchart TD
    Chunk["Raw Live Chunk"] --> Enabled{{"Email Feature Enabled?"}}
    Enabled -->|"No"| ReturnRaw["Return Chunk Unchanged"]
    Enabled -->|"Yes"| Inbound{{"Inbound Email?"}}
    Inbound -->|"No"| ReturnRaw
    Inbound -->|"Yes"| Remember["Remember Email Identifier"]
    Remember --> Queue["Queue One Re-read"]
    Queue --> Reload["Reload Thread and Notify Email Side"]
    Reload --> ReadPage["Read First History Page"]
    ReadPage --> Hold["Wait Until Email Is Present"]
    Hold --> Render["Render Stored Email Envelope"]
```

The pending identifier map is scoped by dialog. It is cleared when a dialog is left, because a later visit is expected to read the message from history normally.

## Feature Flag And Loading Behavior

The email side is enabled only when the `email-to-ticket` gate is on:

- When the gate is on, `useTicketEmail` reads the email query.
- While the query has no data, the email side remains `null` and the composer defaults to chat.
- When the gate is off, no email query is requested and email-specific state is not exposed as active.
- Email rows, requester details, reply channels, and live email behavior are all derived from the same gated side.

This arrangement prevents the page from naming or requesting email-specific backend fields when the email-to-ticket capability is not available.

## State And Edge Cases

| Situation | Result |
| --- | --- |
| Closed ticket | Email and chat availability resolve to closed-ticket reasons. |
| No connected mailbox | Email is unavailable and points users to Email to ticket settings. |
| Mailbox exists but cannot send | Email is unavailable with a sign-in explanation. |
| No recipient | Email is unavailable because there is no address to answer. |
| Multiple mailboxes without a suggestion | Email is unavailable instead of using an arbitrary mailbox. |
| Multiple recipient choices without a suggestion | Email is unavailable until a recipient can be chosen. |
| Unmatched email sender | Chat is unavailable because there is no linked directory device; the sender address remains available to the ticket side. |
| Matched requester without devices | Chat is unavailable, while email may still be available. |
| Email provider failure after storage | The message remains visible with its delivery failure reason. |
| User-error refusal before storage | The send throws `EmailReplyRefusedError` and the draft is eligible for restoration. |
| Inbound email races history replication | The first history read waits for the live email message before rendering it. |
| Ticket changes while the page is mounted | A prior channel pick is ignored unless its ticket identifier matches the current ticket. |

## Operational Flow Summary

```mermaid
flowchart LR
    Ticket["Open Ticket"] --> Gate["Check Email Feature Flag"]
    Gate --> Query["Read Email Side"]
    Query --> Resolve["Resolve Channels and Route"]
    Resolve --> Compose["Compose Reply"]
    Compose --> Choice{{"Email Channel?"}}
    Choice -->|"Yes"| Mutation["Send EMAIL Command"]
    Choice -->|"No"| Chat["Use Chat Send Path"]
    Mutation --> Result{{"Stored or Refused?"}}
    Result -->|"Refused"| Restore["Restore Draft"]
    Result -->|"Stored"| Delivery["Show Delivery State"]
    Delivery --> History["Reconcile Ticket History"]
    Chat --> History
```

## Maintenance Guidance

When changing this module, preserve these boundaries:

- Keep server policy in the email query contract and avoid inventing client-side mailbox or recipient selection rules.
- Keep display reasons centralized in `reply-channels.ts` so email and chat availability use consistent copy.
- Treat `EmailReplyRefusedError` as a pre-storage condition. Do not classify provider delivery failures as refusals.
- Keep route data separate from copied addresses because `cc` is read-only server output.
- Preserve ticket scoping for channel picks and dialog scoping for pending live email identifiers.
- Do not trigger a live reread for outbound technician replies unless the backend provides a reliable post-delivery event.
- Keep the email query isolated from the general ticket query so feature-gated deployments do not request unsupported fields.

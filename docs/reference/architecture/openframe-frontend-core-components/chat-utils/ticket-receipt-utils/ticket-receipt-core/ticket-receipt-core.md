# Ticket Receipt Core

Ticket Receipt Core defines the shared rules for representing the first chat message associated with a ticket. It belongs to the OpenFrame frontend core library and is consumed at runtime by this repository's web application through the `@flamingo-stack/openframe-frontend-core` artifact.

The module gives ticket-originated chats a deterministic assistant-authored receipt when the ticket was created through a supported request flow. It also deliberately excludes email-created tickets, because those conversations begin with the email itself rather than a generated receipt.

## Purpose And Scope

Ticket Receipt Core has four responsibilities:

- Identify the supported ticket creation sources.
- Distinguish technician-created tickets from end-user requests.
- Decide whether a ticket should receive a synthetic first chat message.
- Build the receipt text and wrap it in the chat protocol's `ChatMessage` shape.

The module is a pure utility layer. It does not fetch tickets, publish messages, mutate chat state, or render UI. Hosts can call it while assembling a chat thread and can memoize the resulting message because the generated message ID is stable for a given ticket ID.

## Library Ownership And Source

The implementation is supplied by the OpenFrame OSS Library rather than defined locally in the frontend application.

- Library: `@flamingo-stack/openframe-frontend-core`
- Pinned package source: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`
- Source file: [ticket-receipt.ts in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/ticket-receipt.ts)
- Local runtime consumer: `apps/web`

The source link is intentionally directed to the library repository because that repository owns the implementation.

## Architecture Overview

Ticket Receipt Core sits between ticket data and the chat protocol. A host supplies a ticket-shaped object and an assistant author. The module applies source-based policy, formats the receipt, and returns either a protocol-compatible assistant message or `null`.

```mermaid
flowchart LR
    TicketData["Ticket Data"] --> ReceiptPolicy["Ticket Receipt Core"]
    AssistantAuthor["Assistant Author"] --> ReceiptPolicy
    ReceiptPolicy --> SourceCheck["Creation Source Check"]
    ReceiptPolicy --> TextBuilder["Receipt Text Builder"]
    ReceiptPolicy --> MessageBuilder["Chat Message Builder"]
    SourceCheck --> MessageBuilder
    TextBuilder --> MessageBuilder
    MessageBuilder --> ChatProtocol["Chat Protocol ChatMessage"]
    MessageBuilder --> NoReceipt["Null For Unsupported Source"]
```

## Public API

The module exports one constant, one interface, and four functions.

| Export | Kind | Role |
| --- | --- | --- |
| `TICKET_CREATION_SOURCE` | Constant | Canonical creation-source values used by the receipt policy. |
| `ChatTicketReceipt` | Interface | Minimal ticket data required to evaluate and format a receipt. |
| `isTechnicianCreated` | Function | Tests whether a ticket was created by a technician. |
| `ticketHasReceipt` | Function | Tests whether a ticket should open with a receipt. |
| `ticketReceiptText` | Function | Produces the Markdown receipt body. |
| `ticketReceiptMessage` | Function | Produces the first assistant chat message or `null`. |

### TICKET_CREATION_SOURCE

`TICKET_CREATION_SOURCE` is a constant object with four string values:

| Key | Value | Meaning | Receipt Behavior |
| --- | --- | --- | --- |
| `FAE_FORM` | `FAE_FORM` | The end user submitted a request form in the Fae client. | Creates a receipt. |
| `ADMIN_DASHBOARD` | `ADMIN_DASHBOARD` | A technician created a ticket from the dashboard for the user's device. | Creates a technician-authored-context receipt. |
| `EMAIL` | `EMAIL` | The end user emailed the support mailbox. | Does not create a receipt. The email starts the chat. |
| `API` | `API` | A technician created a ticket through an external integration. | Creates a technician-authored-context receipt. |

The values are defined as a TypeScript `as const` object. This preserves the literal string values for consumers while keeping the API compatible with backend `creationSource` strings.

### ChatTicketReceipt

`ChatTicketReceipt` describes the ticket information needed by the module:

| Field | Type | Required | Use |
| --- | --- | --- | --- |
| `id` | `string` | Yes | Identifies the ticket and determines the synthetic message ID. |
| `creationSource` | `string \| null` | No | Selects the receipt policy. |
| `title` | `string \| null` | No | Becomes the bold subject line, or `Untitled` when absent. |
| `description` | `string \| null` | No | Becomes the request body, or `(No description provided)` when absent. |
| `createdAt` | `string \| null` | No | Is normalized to an ISO timestamp in message metadata when present. |
| `creatorName` | `string \| null` | No | Names the technician for dashboard-created tickets. |

Optional fields are intentionally nullable. The formatting functions provide user-facing fallbacks rather than emitting `undefined` values.

## Creation Source Policy

The central policy is source-based:

- A ticket from `FAE_FORM` has a receipt.
- A ticket from `ADMIN_DASHBOARD` has a receipt.
- A ticket from `API` has a receipt.
- A ticket from `EMAIL` has no receipt.
- A missing, `null`, or unrecognized source has no receipt.

Technician-created status is narrower than receipt eligibility. `isTechnicianCreated` returns `true` only for `ADMIN_DASHBOARD` and `API`. `ticketHasReceipt` additionally accepts `FAE_FORM`, so the end-user form receives a receipt even though it is not classified as technician-created.

```mermaid
flowchart TD
    Ticket["Ticket"] --> Source["Read creationSource"]
    Source --> IsForm{"FAE_FORM?"}
    IsForm -->|"Yes"| Receipt["Receipt Eligible"]
    IsForm -->|"No"| IsTechnician{"ADMIN_DASHBOARD or API?"}
    IsTechnician -->|"Yes"| Receipt
    IsTechnician -->|"No"| NoReceipt["No Receipt"]
    Receipt --> RoleText["Choose Request or Technician Lead"]
    NoReceipt --> ExistingStart["Use Existing Conversation Start"]
```

## Function Behavior

### isTechnicianCreated

`isTechnicianCreated(source: string | null | undefined): boolean` returns `true` for `ADMIN_DASHBOARD` and `API`. It returns `false` for `FAE_FORM`, `EMAIL`, `null`, `undefined`, and any other string.

This function is also used by `ticketReceiptText` to choose the lead sentence. For technician-created tickets, the creator name is included when available. If it is absent, the text uses `Your technician`.

### ticketHasReceipt

`ticketHasReceipt(ticket: Pick<ChatTicketReceipt, 'creationSource'> | null | undefined): boolean` safely accepts a missing ticket. It returns `true` only when the creation source is `FAE_FORM` or a technician-created source.

Because the parameter uses `Pick`, callers do not need to construct a complete ticket just to perform the policy check.

### ticketReceiptText

`ticketReceiptText(ticket: Omit<ChatTicketReceipt, 'id'>): string` produces a four-line Markdown-oriented body:

1. A lead sentence describing receipt acknowledgement or technician creation.
2. A blank line.
3. The ticket title in bold followed by a Markdown hard break.
4. The ticket description.

For an end-user request, the lead is:

```text
Your request has been received. We will contact you shortly.
```

For a technician-created ticket, the lead is based on `creatorName`:

```text
Alex created a ticket for an issue affecting your device. We'll keep you updated here.
```

When no creator name is available, `Your technician` is used. Missing title and description values become `Untitled` and `(No description provided)` respectively.

The title line uses two trailing spaces before the newline. This is a Markdown hard break, ensuring the description begins on the next rendered line.

### ticketReceiptMessage

`ticketReceiptMessage(ticket: ChatTicketReceipt | null | undefined, assistant: ChatMessageAuthor): ChatMessage | null` is the composition entry point for chat hosts.

It follows this sequence:

1. Return `null` when the ticket is missing or fails `ticketHasReceipt`.
2. Normalize `createdAt` with `new Date(...).toISOString()` when a timestamp is present.
3. Create an ID in the form `ticket-receipt-{ticket.id}`.
4. Set the message role to `assistant`.
5. Add the assistant author to message metadata.
6. Add normalized `createdAt` to metadata only when it was supplied.
7. Put the generated text in one text part.

```mermaid
sequenceDiagram
    participant Host as Chat Host
    participant Receipt as Ticket Receipt Core
    participant Policy as Receipt Policy
    participant Protocol as Chat Protocol
    Host->>Receipt: ticketReceiptMessage(ticket, assistant)
    Receipt->>Policy: ticketHasReceipt(ticket)
    alt receipt is not eligible
        Policy-->>Receipt: false
        Receipt-->>Host: null
    else receipt is eligible
        Policy-->>Receipt: true
        Receipt->>Receipt: Normalize createdAt
        Receipt->>Receipt: Build stable receipt ID
        Receipt->>Receipt: Format receipt text
        Receipt->>Protocol: Assemble assistant ChatMessage
        Protocol-->>Receipt: ChatMessage
        Receipt-->>Host: ChatMessage
    end
```

## Message Shape And Identity

An eligible ticket produces a message with this conceptual shape:

```typescript
{
  id: `ticket-receipt-${ticket.id}`,
  role: 'assistant',
  metadata: {
    createdAt: normalizedCreatedAt,
    author: assistant,
  },
  parts: [
    {
      type: 'text',
      text: formattedReceipt,
    },
  ],
}
```

`createdAt` is omitted from metadata when the ticket does not provide it. The `author` metadata is always supplied from the `assistant` argument. The receipt is represented as one text part rather than separate title and description parts.

The ID is deterministic and tied to the ticket ID. This means the same ticket produces the same logical row whenever the host recomputes the receipt. The implementation comments note that hosts can memoize the message and compare parts by reference to avoid unnecessary chat updates.

## End-To-End Data Flow

```mermaid
flowchart TD
    BackendTicket["Backend Ticket"] --> TicketFields["Ticket Fields"]
    TicketFields --> ReceiptFunction["ticketReceiptMessage"]
    ReceiptFunction --> Eligibility["ticketHasReceipt"]
    Eligibility -->|"Eligible"| CreatedTime["ISO Timestamp Normalization"]
    CreatedTime --> Lead["Select Lead Sentence"]
    Lead --> Subject["Format Bold Title"]
    Subject --> Description["Append Description"]
    Description --> Message["Assistant ChatMessage"]
    Eligibility -->|"Not Eligible"| NullResult["null"]
    Message --> Thread["Chat Thread Assembly"]
    NullResult --> Thread
```

## Integration Guidance

A chat host should treat `ticketReceiptMessage` as an optional synthetic first row:

1. Obtain the ticket and the assistant author identity.
2. Call `ticketReceiptMessage` once while constructing the thread's initial messages.
3. Insert the result before ordinary conversation messages when it is not `null`.
4. Leave the initial message list unchanged when the result is `null`.
5. Preserve the generated ID when reconciling or memoizing thread rows.

The module does not define how a host obtains the ticket, how it identifies the assistant, or how it stores the resulting message. Those concerns remain in the surrounding chat and ticket integration layers.

## Edge Cases And Defensive Behavior

| Situation | Result |
| --- | --- |
| `ticket` is `null` or `undefined` | `ticketReceiptMessage` returns `null`. |
| `creationSource` is absent | No receipt is generated. |
| `creationSource` is unknown | No receipt is generated. |
| `creationSource` is `EMAIL` | No receipt is generated because the email is the conversation start. |
| Technician source with no `creatorName` | Uses `Your technician`. |
| Missing `title` | Uses `Untitled`. |
| Missing `description` | Uses `(No description provided)`. |
| Missing `createdAt` | Omits `metadata.createdAt`. |
| Present `createdAt` | Converts it to an ISO string with `toISOString()`. |
| Repeated calls for the same ticket | Produce the same receipt ID. |

A supplied but invalid date string is not specially handled by the module. As with the underlying JavaScript `Date` API, normalization can fail when `toISOString()` is called on an invalid date. Callers should provide valid timestamp values from the ticket contract.

## Relationship To Chat Processing

Ticket Receipt Core uses `ChatMessage` and `ChatMessageAuthor` from the chat protocol. It therefore supplies a protocol-level message, not a ticket-domain record. The chat host remains responsible for combining this message with streamed messages, persisted history, citations, attachments, and other thread events.

The module's output is intentionally small: one assistant message, one text part, and optional creation metadata. This keeps receipt generation independent from rendering components and allows different clients to display the same ticket acknowledgement consistently.

## Testing Considerations

Tests for this module should focus on policy and exact output contracts:

- Verify all four creation-source constants.
- Verify only `ADMIN_DASHBOARD` and `API` return `true` from `isTechnicianCreated`.
- Verify `FAE_FORM`, `ADMIN_DASHBOARD`, and `API` are receipt-eligible.
- Verify `EMAIL`, missing sources, unknown sources, and missing tickets return no receipt.
- Verify end-user and technician lead sentences.
- Verify creator-name fallback behavior.
- Verify title and description fallbacks.
- Verify Markdown bolding and the hard break after the title.
- Verify message role, ID, author metadata, text part, and timestamp normalization.
- Verify the timestamp metadata is omitted when `createdAt` is absent.

Because the functions are pure and have no I/O, these cases can be tested with plain object inputs without a browser, network connection, or chat transport.

## Operational Boundaries

Ticket Receipt Core does not:

- Create or update tickets.
- Send messages to a server or message bus.
- Decide whether an email should be rendered as a chat message.
- Validate ticket permissions or ownership.
- Sanitize ticket title or description content.
- Render Markdown.
- Manage message ordering beyond generating a stable receipt message.

Those responsibilities belong to the ticket, chat, transport, and presentation layers that call this utility.

## Summary

Ticket Receipt Core provides one consistent representation of a ticket acknowledgement across OpenFrame chat surfaces. Its source policy ensures that form-created and technician-created tickets begin with a clear receipt, while email-created tickets retain the email as their natural first message. The deterministic ID, optional timestamp metadata, defensive fallbacks, and protocol-compatible output make the utility safe to compose into chat thread assembly without introducing side effects.

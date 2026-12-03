# Ticket Receipt

The Ticket Receipt module creates the initial assistant-authored message for chat threads that represent support tickets. It turns ticket creation metadata into a consistent, user-facing receipt containing who raised the issue, the ticket subject, and its description.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is implemented in [`ticket-receipt.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/ticket-receipt.ts).

## Purpose And Scope

Ticket Receipt is a small, deterministic formatting and adaptation layer between ticket data and the chat protocol. It provides three related capabilities:

- Identifies whether a ticket should begin with a receipt.
- Formats the receipt text using the ticket's creation source, title, and description.
- Builds a `ChatMessage` suitable for insertion as the first message in a chat thread.

It does not create tickets, call an API, persist messages, or render Markdown. The returned text contains Markdown formatting for the consuming chat renderer to display.

## Architecture Overview

The module has one ticket-shaped input, a source classification step, and two output forms: plain receipt text and a chat-protocol message.

```mermaid
flowchart LR
    TicketData["Ticket Data"] --> SourceCheck["Receipt Eligibility"]
    SourceCheck -->|"FAE_FORM or ADMIN_DASHBOARD"| Formatter["Receipt Text Formatter"]
    Formatter --> Text["Markdown Receipt Text"]
    Text --> MessageBuilder["Chat Message Builder"]
    Assistant["Assistant Author"] --> MessageBuilder
    MessageBuilder --> Receipt["Initial Assistant Message"]
    SourceCheck -->|"Other source or missing ticket"| NoReceipt["No Receipt"]
```

The implementation is intentionally free of external side effects. Given the same ticket data and assistant author, it produces equivalent message content and the same ticket-derived message identifier.

## Core Types And Constants

### `ChatTicketReceipt`

`ChatTicketReceipt` is the input shape used by the module:

| Field | Type | Description |
| --- | --- | --- |
| `id` | `string` | Stable ticket identifier used to construct the message identifier. |
| `creationSource` | `string \| null \| undefined` | Backend source describing how the ticket was created. |
| `title` | `string \| null \| undefined` | Ticket subject displayed in bold. |
| `description` | `string \| null \| undefined` | Request details displayed after the subject. |
| `createdAt` | `string \| null \| undefined` | Optional timestamp normalized into an ISO string in message metadata. |
| `creatorName` | `string \| null \| undefined` | Technician name used for dashboard-created tickets. |

Most descriptive fields are optional so the receipt can still be generated when a backend response is incomplete. The required `id` is the only field needed to identify the resulting message.

### `TICKET_CREATION_SOURCE`

`TICKET_CREATION_SOURCE` is a literal-value map containing the two sources that receive a chat receipt:

- `FAE_FORM`: a request submitted through the Fae client's end-user form.
- `ADMIN_DASHBOARD`: a ticket created by a technician from the dashboard for an end user's device.

The helper compares the backend's source string to these values exactly. Unknown, missing, or differently cased values do not qualify for a receipt.

## Public Functions

### `ticketHasReceipt`

```typescript
function ticketHasReceipt(
  ticket: Pick<ChatTicketReceipt, 'creationSource'> | null | undefined,
): boolean
```

`ticketHasReceipt` returns `true` only when `creationSource` is `FAE_FORM` or `ADMIN_DASHBOARD`. It safely returns `false` for `null`, `undefined`, and unsupported sources.

This function is the module's eligibility boundary. Consumers can use it when they need to decide whether a ticket thread should show an initial receipt without constructing a complete message.

### `ticketReceiptText`

```typescript
function ticketReceiptText(ticket: Omit<ChatTicketReceipt, 'id'>): string
```

`ticketReceiptText` produces the user-facing Markdown text. The first paragraph depends on the creation source:

- For `ADMIN_DASHBOARD`, it identifies the technician using `creatorName`. When that value is empty or absent, it uses `Your technician`.
- For every other source, it uses the end-user confirmation: `Your request has been received. We will contact you shortly.`

The formatted body then contains:

1. A blank line.
2. The title in Markdown bold, followed by two spaces to create a Markdown hard break.
3. The description on the following rendered line.

Missing content is represented explicitly:

- Missing or empty `title`: `Untitled`.
- Missing or empty `description`: `(No description provided)`.

The function does not validate or escape the title and description. It treats them as Markdown-compatible content, so the downstream renderer is responsible for applying the application's Markdown safety and rendering policy.

### `ticketReceiptMessage`

```typescript
function ticketReceiptMessage(
  ticket: ChatTicketReceipt | null | undefined,
  assistant: ChatMessageAuthor,
): ChatMessage | null
```

`ticketReceiptMessage` adapts an eligible ticket into a `ChatMessage`:

- Returns `null` when the ticket is absent or its creation source is not receipt-eligible.
- Sets `role` to `assistant` because the chat creates the receipt rather than a user or technician typing it.
- Uses `ticket-receipt-${ticket.id}` as the message identifier.
- Places the supplied `assistant` author in `metadata.author`.
- Places the normalized creation timestamp in `metadata.createdAt` when a timestamp is provided.
- Stores one text part containing the output of `ticketReceiptText`.

The message identifier is derived solely from the ticket identifier. This makes the same ticket produce the same logical receipt row, supporting host-side memoization and preventing duplicate identity for the same ticket.

## Receipt Creation Flow

```mermaid
flowchart TD
    Start["Ticket Loaded"] --> Present{"Ticket Present?"}
    Present -->|"No"| NullResult["Return null"]
    Present -->|"Yes"| Source{"Eligible Creation Source?"}
    Source -->|"No"| NullResult
    Source -->|"Yes"| NormalizeTime["Normalize createdAt when present"]
    NormalizeTime --> Format["Format lead, title, and description"]
    Format --> Build["Build assistant ChatMessage"]
    Build --> StableId["Use ticket-receipt-ticket-id"]
    StableId --> ReturnMessage["Return receipt message"]
```

The flow separates eligibility from formatting. This means an unsupported ticket source never reaches message construction, while incomplete but eligible tickets still receive a readable fallback receipt.

## Message Structure

For an eligible ticket, the resulting protocol object has this conceptual shape:

```typescript
{
  id: `ticket-receipt-${ticket.id}`,
  role: 'assistant',
  metadata: {
    author: assistant,
    createdAt: normalizedCreatedAt,
  },
  parts: [
    {
      type: 'text',
      text: ticketReceiptText(ticket),
    },
  ],
}
```

`createdAt` is omitted from `metadata` when the ticket does not provide a timestamp. When present, it is parsed with the JavaScript `Date` constructor and emitted with `toISOString()`, giving the message a normalized UTC representation.

## Example Outputs

### End-User Form Ticket

Given `creationSource: 'FAE_FORM'`, title `Unable to connect`, and description `The device is offline`, the receipt text is:

```text
Your request has been received. We will contact you shortly.

**Unable to connect**  
The device is offline
```

### Dashboard-Created Ticket

Given `creationSource: 'ADMIN_DASHBOARD'`, `creatorName: 'Alex'`, title `Endpoint investigation`, and description `Review the device health report`, the receipt text is:

```text
Alex created a ticket for an issue affecting your device. We'll keep you updated here.

**Endpoint investigation**  
Review the device health report
```

### Incomplete Ticket Content

An eligible ticket without a title or description still produces a receipt:

```text
Your request has been received. We will contact you shortly.

**Untitled**  
(No description provided)
```

## Integration Contract

The module consumes types from the shared chat protocol, specifically `ChatMessage` and `ChatMessageAuthor`. Its caller supplies the assistant identity; the module does not select or derive that author.

The runtime integration is therefore:

```mermaid
sequenceDiagram
    participant Host as Chat Host
    participant Receipt as Ticket Receipt
    participant Protocol as Chat Protocol
    Host->>Receipt: Provide ticket and assistant author
    Receipt->>Receipt: Check creation source
    alt Ticket is eligible
        Receipt->>Receipt: Format receipt text
        Receipt->>Protocol: Return assistant ChatMessage
        Protocol-->>Host: Add initial thread message
    else Ticket is not eligible
        Receipt-->>Host: Return null
    end
```

The module belongs to the `openframe-frontend-core` library consumed by this frontend application. The library owns the receipt semantics and chat-protocol adaptation; application code is responsible for deciding when to request the message and where to place it in the thread.

## Edge Cases And Behavioral Guarantees

- `null` and `undefined` tickets return `null` from `ticketReceiptMessage` and `false` from `ticketHasReceipt`.
- An unsupported or missing creation source never produces a receipt message.
- `FAE_FORM` and `ADMIN_DASHBOARD` are matched exactly.
- Empty strings for `creatorName`, `title`, and `description` use the same fallbacks as missing values because the implementation uses truthiness checks.
- A dashboard ticket with no creator name says `Your technician`.
- A ticket with no creation timestamp has no `createdAt` metadata field.
- A supplied timestamp is normalized through `Date` and `toISOString()`; an invalid non-empty date string will follow native JavaScript date parsing behavior.
- The message ID is stable for a given ticket ID and is prefixed with `ticket-receipt-`.
- The message contains exactly one text part.

## Testing Considerations

Tests for this module should cover the public behavior rather than internal formatting details alone:

1. Both supported creation sources return `true` from `ticketHasReceipt`.
2. Unsupported, missing, and null sources return `false`.
3. `ticketReceiptMessage` returns `null` for missing and unsupported tickets.
4. Form-created tickets use the end-user confirmation lead.
5. Dashboard-created tickets include the creator name and use the technician fallback when needed.
6. Missing title and description use `Untitled` and `(No description provided)`.
7. Timestamps are normalized and omitted when absent.
8. The message role, author metadata, single text part, and stable ticket-based ID are correct.
9. Markdown line structure preserves the title hard break and description placement.

## Maintenance Notes

When adding another ticket creation source, update `TICKET_CREATION_SOURCE` and the eligibility logic together, then define the intended user-facing lead in `ticketReceiptText`. Keep the source values aligned with backend `creationSource` names; a mismatch silently causes the ticket to have no receipt.

Changes to the message ID, role, metadata shape, or text-part structure should be treated as chat-protocol compatibility changes because hosts may use the ID for memoization and render the output as part of an existing conversation.

## Source Reference

- [`ticket-receipt.ts` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/ticket-receipt.ts)

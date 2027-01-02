# Chat Email Message Card

The Chat Email Message Card module renders an email as a structured message inside a chat thread. It is implemented by the `EmailMessageCard` component in the OpenFrame OSS Library and consumed at runtime by the OpenFrame OSS Frontend web application.

The card separates email metadata from the message body, keeps the sender visible while allowing recipients to truncate, hides copied recipients behind an accessible disclosure control, and lets the viewer expand quoted thread text on demand. It also communicates outbound delivery progress and failure states without adding status text for successfully delivered or inbound messages.

## Module Identity

| Property | Value |
| --- | --- |
| Display name | Chat Email Message Card |
| Primary component | `EmailMessageCard` |
| Source artifact | `@flamingo-stack/openframe-frontend-core` |
| Source file | `openframe-frontend-core/src/components/chat/email-message-card.tsx` |
| Runtime consumer | OpenFrame OSS Frontend web application |
| Client requirement | React client component, because the card owns quote disclosure state |

[View the verified source implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/email-message-card.tsx).

## Purpose and Responsibilities

Chat Email Message Card has one focused responsibility: present one email message in a chat-compatible card while preserving the distinctions between email metadata, visible body content, quoted history, copied recipients, and delivery status.

Its responsibilities are to:

- Align the card to the right for the viewer's own email and to the left for another participant's email.
- Render the sender, primary recipients, copied-recipient count, and automatic-reply marker in a compact metadata bar.
- Preserve the sender as a whole for as long as possible while recipients yield space first.
- Render the quote-stripped body as plain text with preserved line breaks and safe word wrapping.
- Keep quoted text collapsed initially and expose it through a keyboard- and pointer-accessible toggle.
- Display `Sending…` while an outbound email is being sent.
- Display a delivery failure reason when the provider reports a failed outbound email.
- Avoid adding a delivery line when the message is delivered or when the message is inbound and has no delivery status to communicate.

It does not send email, fetch message data, parse quoted threads, or manage chat transport. Those concerns belong to the surrounding chat message and transport layers.

## Architecture Overview

The component is a presentation boundary between the chat message model and the rendered conversation. The email envelope supplies metadata and state, while the caller supplies the already processed body with quoted content removed.

```mermaid
flowchart LR
    Envelope["Chat Email Envelope"] --> Card["Email Message Card"]
    Body["Quote Stripped Body"] --> Card
    Self["Viewer Side Flag"] --> Card
    Card --> Header["Email Metadata Bar"]
    Card --> Content["Body and Disclosure Content"]
    Card --> Status["Delivery Status Line"]
    Header --> Tooltip["Copied Recipient Tooltip"]
    Content --> Quote["Expandable Quoted Text"]
    Card --> ChatRow["Chat Message Row"]
```

The component is supplied by the shared frontend library rather than defined in the application repository. This allows the application to reuse the same email presentation in chat surfaces while keeping application-specific transport, state, and message normalization outside the card.

## Component API

`EmailMessageCard` accepts three values.

| Prop | Shape | Required | Meaning |
| --- | --- | --- | --- |
| `email` | `ChatEmailEnvelope` | Yes | Email metadata and provider state, including sender, recipients, copied recipients, quoted text, automatic-reply state, and delivery state. |
| `body` | `string` | Yes | The email body after quoted thread content has been stripped. The component trims it before deciding whether to render it. |
| `self` | `boolean` | Yes | Whether the email belongs to the viewer. `true` right-aligns the card; `false` left-aligns it. |

The card reads these envelope fields:

| Envelope field | Rendering behavior |
| --- | --- |
| `from?.address` | Sender text in the header. Missing sender data renders as an empty string. |
| `to` | Recipient addresses joined with commas. The recipient segment is omitted when the list is empty. |
| `cc` | Copied addresses joined with commas. The visible label is the count, such as `+2 in CC`; the complete list is disclosed through the tooltip. |
| `automatic` | Adds `Automatic reply` to the right side of the metadata bar when true. |
| `quotedText` | Adds a show/hide control when present. The text is rendered only after expansion. |
| `deliveryState` | Determines whether a delivery line is shown for `SENDING` or `FAILED`. |
| `deliveryFailureReason` | Extends a failed status to `Not delivered: <reason>` when a reason exists. |

The component does not expose a callback for quote changes. Quote disclosure is local UI state and does not alter the underlying message.

## Internal Structure

### Metadata Bar

The top row is a bordered, compact header containing:

1. An email icon with decorative semantics because adjacent text supplies the meaning.
2. The sender address, constrained to 60% of the available width and truncated when necessary.
3. The literal `to` marker and primary recipients when recipients exist.
4. A copied-recipient count when at least one copied recipient exists.
5. An automatic-reply marker aligned to the trailing edge when the envelope is marked automatic.

The sender uses a non-shrinking segment, while the recipient text can truncate. This preserves sender identity in narrow chat columns and reflects the component's stated presentation rule that recipients give way first.

### Message Body

The content section uses a single-column grid with compact spacing. When `body.trim()` is not empty, the body is rendered in a paragraph with:

- preserved newline characters through pre-wrapping;
- word breaking for long unbroken values;
- primary text color; and
- the component's larger message-body typography token.

An empty or whitespace-only body does not produce an empty paragraph.

### Quoted Text Disclosure

When `email.quotedText` is present, the card renders a button whose label alternates between `Show quoted text` and `Hide quoted text`. The button exposes `aria-expanded` and toggles the local `quoteOpen` state.

Expanded quoted text is:

- trimmed before display;
- pre-wrapped and word-breakable;
- visually separated by a left border and secondary text color; and
- rendered below the body and disclosure control.

The quote is therefore available without overwhelming the default conversation view.

### Delivery Status

The small `deliveryLineOf` helper maps provider state to user-facing text:

| Delivery state | Result |
| --- | --- |
| `SENDING` | `Sending…` |
| `FAILED` with a reason | `Not delivered: <failure reason>` |
| `FAILED` without a reason | `Not delivered` |
| Any other state | No delivery line |

A failed delivery line uses the error color token. A sending line uses the secondary text color. The helper deliberately returns `null` for states that have no actionable delivery message, including a delivered email.

## Rendering and Interaction Flow

```mermaid
flowchart TD
    Start["Receive Email Envelope"] --> Normalize["Join Addresses and Derive Delivery Text"]
    Normalize --> Align["Choose Left or Right Alignment"]
    Align --> Header["Render Sender and Recipients"]
    Header --> CcCheck{{"Copied Recipients Present?"}}
    CcCheck -->|"Yes"| CcControl["Render CC Count and Tooltip"]
    CcCheck -->|"No"| BodyCheck{{"Visible Body Present?"}}
    CcControl --> BodyCheck
    BodyCheck -->|"Yes"| Body["Render Quote Stripped Body"]
    BodyCheck -->|"No"| QuoteCheck{{"Quoted Text Present?"}}
    Body --> QuoteCheck
    QuoteCheck -->|"Yes"| Toggle["Render Quote Disclosure"]
    QuoteCheck -->|"No"| DeliveryCheck{{"Sending or Failed?"}}
    Toggle --> DeliveryCheck
    DeliveryCheck -->|"Yes"| Delivery["Render Delivery Status"]
    DeliveryCheck -->|"No"| Complete["Finish Card"]
    Delivery --> Complete
```

### Quote Interaction State

```mermaid
stateDiagram-v2
    [*] --> Collapsed
    Collapsed --> Expanded: "Activate show control"
    Expanded --> Collapsed: "Activate hide control"
    Collapsed --> [*]
    Expanded --> [*]
```

The initial state is always collapsed. Toggling does not modify the email envelope, delivery state, or parent chat state.

## Layout and Responsive Behavior

The outer wrapper uses flex alignment based on `self` and prevents unnecessary horizontal growth. The card itself has a maximum width of 95%, rounded corners, a border, and a card background.

The layout is designed for narrow chat columns:

- `min-w-0` allows nested flex and grid children to shrink instead of forcing horizontal overflow.
- The sender is capped and truncates with a title containing the full address for pointer users.
- Primary recipients truncate when space is limited.
- The CC control remains compact because only the count is visible in the header.
- Body and quoted text break long words and preserve intentional line breaks.
- The automatic-reply label uses the available trailing space and may compete with recipient content in very narrow widths.

The visual classes are built with the shared `cn` utility and shared design-system components, so this module does not define a separate theme or spacing system.

## Accessibility and Semantics

The card includes several accessibility-oriented behaviors:

- The email icon is marked decorative with `aria-hidden` because sender and recipient text communicate its purpose.
- The CC button supplies an `aria-label` containing both the count and the full copied-recipient list.
- The copied-recipient list is available through a touch-friendly tooltip that supports hover, keyboard focus, and tap interaction.
- The quote toggle is a native button and reports its current state through `aria-expanded`.
- The sender and primary recipient elements expose full values through `title` attributes when visual truncation occurs.
- Delivery failure is represented as visible text and differentiated with the shared error color token.

The component does not add an explicit landmark or heading because it is an embedded message, not a page-level region.

## Dependency Boundaries

The direct implementation dependencies are intentionally small.

```mermaid
flowchart TD
    Card["Email Message Card"] --> React["React useState"]
    Card --> Protocol["Chat Protocol Email Types"]
    Card --> ClassNames["Shared cn Utility"]
    Card --> Icon["Generated Email Icon"]
    Card --> Button["Shared Button"]
    Card --> Tooltip["Touch Friendly Tooltip"]
    Protocol --> Envelope["Chat Email Envelope"]
    Protocol --> Address["Chat Email Address"]
```

### Dependency Roles

- **React `useState`** owns only the expanded or collapsed quote state.
- **Chat protocol types** define the email address and envelope contracts consumed by the component.
- **The shared `cn` utility** conditionally joins alignment and delivery-status classes.
- **The generated email icon** provides the metadata-bar visual.
- **The shared button** supplies the bare CC disclosure control.
- **The touch-friendly tooltip** makes the complete CC list available across pointer and keyboard interaction modes.

The component does not directly depend on NATS, JetStream, GraphQL, HTTP, email providers, or persistence. Those systems produce or transport the envelope before it reaches this presentation component.

## Data Flow Through the Chat System

```mermaid
sequenceDiagram
    participant Transport as "Chat Transport"
    participant Normalizer as "Message Normalizer"
    participant Row as "Chat Message Row"
    participant Card as "Email Message Card"
    participant Viewer as "Viewer"
    Transport->>Normalizer: "Receive email message data"
    Normalizer->>Normalizer: "Separate body from quoted thread"
    Normalizer->>Row: "Provide email envelope and visible body"
    Row->>Card: "Pass email, body, and self"
    Card->>Viewer: "Render metadata and body"
    Viewer->>Card: "Toggle quoted text or inspect CC"
    Card-->>Viewer: "Update local disclosure presentation"
```

The important boundary is the normalized body. The card trusts the caller to provide the quote-stripped body and only handles display-time trimming. This avoids duplicating email parsing logic and ensures the card remains deterministic for a given set of props.

## State and Edge Cases

### Empty or Optional Values

- An absent sender address leaves the sender slot empty rather than displaying a placeholder.
- An empty `to` list omits the `to` marker and recipient slot.
- An empty `cc` list omits the CC control entirely.
- A whitespace-only body is omitted.
- Quoted content is shown only when the envelope provides it.
- The automatic-reply marker is independent of whether the body or quoted text is present.

### Delivery Conditions

The delivery line is derived independently of body rendering. Consequently, an email with no visible body can still communicate `Sending…` or `Not delivered`, and a message with quoted content can show delivery status below the quote disclosure.

The implementation only special-cases `SENDING` and `FAILED`. Any future delivery state will currently behave like a state with no delivery line until the helper is updated.

### Long Content

Long addresses, body lines, and quoted lines are constrained by truncation or word breaking. The full sender and primary-recipient values remain available through `title` attributes, while the complete CC value is exposed through the tooltip's accessible label.

### Security and Content Handling

The card renders the body and quote as text in paragraph elements. It does not interpret the email body as HTML or Markdown, and it does not create links from email content. Any sanitization, parsing, or conversion required before display must happen upstream.

## Integration Guidance

Use Chat Email Message Card when the chat message model has already identified a message as an email and has produced a quote-stripped body. The surrounding message renderer should:

1. obtain the `ChatEmailEnvelope` from the chat message data;
2. derive the visible body without quoted thread text;
3. determine whether the message belongs to the current viewer;
4. render `EmailMessageCard` within the normal chat message row; and
5. leave transport updates and delivery state reconciliation to the chat data layer.

Do not add provider calls or message mutation logic to this component. Keep provider-specific behavior in the chat transport or normalization layer so the card remains reusable.

## Testing Considerations

Tests for this module should verify observable behavior rather than internal class names. The implementation provides `data-testid="chat-email-message"` on the outer message wrapper, which can anchor component-level queries.

Recommended coverage includes:

- right alignment when `self` is true and left alignment when it is false;
- sender, primary recipient, and automatic-reply rendering;
- omission of the recipient marker when `to` is empty;
- CC count rendering and full CC disclosure through the accessible label;
- omission of the body for empty or whitespace-only input;
- preservation of body and quote line breaks;
- initial collapsed quote state;
- `aria-expanded` and label changes after quote toggling;
- `Sending…` output for sending messages;
- failure output with and without a failure reason;
- omission of delivery text for states that do not map to a delivery line; and
- truncation-safe rendering for long addresses and body values.

Because quote state is local, a remount should reset the quote to collapsed. Delivery-state changes should be tested by rerendering with new envelope props rather than by simulating a card-owned mutation.

## Maintenance Notes

The most sensitive contracts are the email envelope field names, the distinction between the normalized body and quoted text, and the delivery-state mapping. Changes to those contracts should be coordinated with the chat protocol and message normalization layers.

When extending the component:

- preserve the sender-first truncation behavior;
- keep copied recipients available to keyboard and touch users;
- use text rendering for untrusted email content;
- preserve the default collapsed quote state unless the product interaction explicitly changes; and
- add a delivery mapping and tests when introducing a new provider state.

The component is part of the shared `@flamingo-stack/openframe-frontend-core` artifact. Changes should therefore be evaluated both in the library's component context and in the OpenFrame OSS Frontend chat surfaces that consume the artifact.

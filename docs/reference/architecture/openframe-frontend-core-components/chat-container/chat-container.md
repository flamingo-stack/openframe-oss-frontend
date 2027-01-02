# Chat Container

The Chat Container module provides the structural shell for OpenFrame chat surfaces. It exports a full-height container, a reusable header, a flexible content region, and a footer with consistent width behavior. The implementation is part of the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this repository's web application.

Source implementation: [chat-container.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/chat-container.tsx)

## Purpose and Scope

Chat Container separates layout responsibilities from chat behavior:

- **ChatContainer** establishes the viewport-sized, vertically stacked shell.
- **ChatHeader** presents identity, server connectivity, actions, organization branding, and optional ticket context.
- **ChatContent** provides the growable region where messages, empty states, or other chat views can be mounted.
- **ChatFooter** anchors composer controls or other bottom actions and preserves the chat column's width rules.

The module does not own conversation state, transport, message streaming, attachments, or composer behavior. Those concerns are supplied by neighboring chat components and hooks and are inserted as children or callback-driven header actions.

## Architecture Overview

```mermaid
flowchart TD
    Host["Chat Surface Host"] --> Container["ChatContainer"]
    Container --> Header["ChatHeader"]
    Container --> Content["ChatContent"]
    Container --> Footer["ChatFooter"]
    Header --> Identity["Identity and Avatar"]
    Header --> Connection["Connection Indicator"]
    Header --> Context["Organization or Ticket Context"]
    Content --> Messages["Messages, Empty State, or Loading View"]
    Footer --> Composer["Composer or Bottom Actions"]
```

The host composes the exported regions in order. The container itself does not require a particular child implementation, which allows the same shell to support a standard chat page, an embedded panel, or a ticket-focused conversation.

## Exported Components

### ChatContainer

`ChatContainer` is a ref-forwarding `div` that accepts `ChatContainerProps`. Its base layout:

- fills the viewport with `h-screen w-full`;
- arranges children in a column;
- uses the OpenFrame background and primary text tokens;
- applies responsive horizontal padding and top and bottom spacing;
- merges caller-provided `className` values with the defaults;
- forwards remaining HTML attributes and the forwarded `HTMLDivElement` ref.

Because the container is a flex column, the intended composition is a header followed by a growable content region and a non-shrinking footer.

### ChatHeader

`ChatHeader` accepts `ChatHeaderProps` and forwards a ref to its outer `div`. It provides the chat identity and contextual chrome without coupling the layout to a specific chat engine.

#### Identity and Loading State

The header can render:

- a custom `userIcon`, when supplied and when the header is not loading;
- otherwise, a round `SquareAvatar` using `userAvatar`, `userName`, and the default fallback identity `Grace "Fae" Meadows`;
- a skeleton avatar and two text-line skeletons while loading.

Loading is unified through `useLoadingScope`. The header treats either the surrounding loading scope or the explicit `isLoading` prop as the identity loading state. This prevents the identity from briefly displaying stale or incomplete host data during page initialization.

#### Connection Status

When `serverUrl` is present, the header displays the server URL and a connection indicator. The indicator maps status to semantic visual treatment:

| Status | Visual treatment | Accessible text |
| --- | --- | --- |
| `connected` | Success-colored dot | `Connected` |
| `connecting` | Warning-colored pulsing dot | `Connecting...` |
| `disconnected` | Error-colored dot | `Disconnected` |
| Other or absent status | Tertiary-colored dot | The supplied status in the status label |

The indicator exposes an `aria-label` containing the status and a matching title for the primary states.

#### Header Actions

The header supports several optional actions:

- `showNewChat` together with `onNewChat` renders a **New Chat** button.
- `onClose` renders an accessible close button.
- `onBack` renders a back button positioned immediately outside the header card.
- `headerActions` provides an extension slot for host-specific actions.

Callbacks are only rendered when their corresponding handler is available, so hosts can opt into the actions independently.

#### Organization and Ticket Context

The header has two mutually prioritized secondary-context presentations:

1. When `ticketInfo` is absent and either `mspOrganization` or MSP loading is active, it renders `MspOrganizationCard` beneath the identity row.
2. When `ticketInfo` is present, ticket context takes precedence and the organization card is not rendered.

Ticket context displays a truncated title, optional metadata, and a `TicketStatusTag` when status data is available. Status presentation is normalized through `resolveStatusTagProps`, allowing status, status kind, display name, and color to be interpreted consistently by the shared ticket UI.

#### Width and Card Modes

Two flags alter the header's layout:

- `fullWidth` removes the centered `max-w-ods-content-narrow` column for side panels and other wide hosts.
- `bare` removes the card chrome and overflow behavior while retaining the header's internal layout.

The default header is a centered, narrow card suitable for a conventional chat page.

### ChatContent

`ChatContent` is a ref-forwarding `div` based on `HTMLAttributes<HTMLDivElement>`. It applies `flex min-h-0 flex-1 flex-col`, which gives it the key flex behavior needed by message lists:

- `flex-1` consumes remaining vertical space between header and footer;
- `min-h-0` permits an inner scrollable list to shrink within the viewport;
- `flex-col` supports stacked message and status regions;
- caller classes, children, HTML attributes, and a ref are preserved.

The component intentionally does not impose scrolling. The message-list or view mounted inside it owns overflow policy.

### ChatFooter

`ChatFooter` accepts `ChatFooterProps`, forwards a ref, and renders a non-shrinking outer region with an inner width wrapper. Its public layout API is:

| Prop | Default | Behavior |
| --- | --- | --- |
| `fullWidth` | `false` | Uses the full parent width instead of the centered narrow column. |
| `contentClassName` | Not set | Applies additional classes to the inner wrapper; retained as a legacy escape hatch for custom widths or padding. |
| `className` | Not set | Applies classes to the outer footer region. |

The footer's outer region uses `w-full flex-shrink-0` and top padding. By default, its inner wrapper uses `mx-auto w-full max-w-ods-content-narrow`. When `fullWidth` is enabled, the inner wrapper becomes `w-full`. `contentClassName` is applied last, so a legacy caller can override the width decision when necessary.

## Component Interaction

```mermaid
sequenceDiagram
    participant Host as Host View
    participant Shell as ChatContainer
    participant Header as ChatHeader
    participant Body as ChatContent
    participant Footer as ChatFooter
    participant Child as Chat Child Views

    Host->>Shell: Mount shell and pass children
    Shell->>Header: Render identity and optional context
    Shell->>Body: Render growable content region
    Shell->>Footer: Render fixed footer region
    Header-->>Host: Emit new chat, back, close, or settings events
    Body->>Child: Mount messages or empty state
    Footer->>Child: Mount composer or bottom actions
```

The arrows represent composition and callback flow, not an internal event bus. Chat Container renders children supplied by the host; it does not coordinate message updates or dispatch chat commands itself.

## Layout and Width Model

The shell has two related width systems:

- The container spans the available viewport.
- The header and footer default to a centered narrow content column.
- `fullWidth` on either region opts that region into the full parent width independently.
- `contentClassName` on the footer can provide a more specific legacy width or spacing override.

This permits a single layout model to serve both a centered chat page and a side-panel chat. The content region remains flexible in either mode.

```mermaid
flowchart LR
    Viewport["Viewport Width"] --> Shell["Full-Width ChatContainer"]
    Shell --> HeaderColumn["ChatHeader: Narrow Column by Default"]
    Shell --> ContentColumn["ChatContent: Flexible Remaining Height"]
    Shell --> FooterColumn["ChatFooter: Narrow Column by Default"]
    HeaderColumn --> HeaderWide["Header fullWidth: Full Parent Width"]
    FooterColumn --> FooterWide["Footer fullWidth: Full Parent Width"]
    FooterColumn --> FooterCustom["Footer contentClassName: Custom Override"]
```

## Rendering and State Flows

### Header Loading Flow

```mermaid
flowchart TD
    Start["Render ChatHeader"] --> Scope["Read Loading Scope"]
    Scope --> IdentityCheck{{"Scope or isLoading?"}}
    IdentityCheck -->|"Yes"| Skeleton["Render Avatar and Text Skeletons"]
    IdentityCheck -->|"No"| Identity["Render User Icon or Avatar"]
    Scope --> MspCheck{{"Scope or isMspLoading?"}}
    MspCheck -->|"Yes"| MspLoading["Render Loading Organization Card"]
    MspCheck -->|"No"| MspReady["Use Organization Data if Present"]
    Skeleton --> Context["Render Secondary Context"]
    Identity --> Context
    MspLoading --> ContextDecision{{"Ticket Info Present?"}}
    MspReady --> ContextDecision
    ContextDecision -->|"Yes"| Ticket["Render Ticket Context and Status"]
    ContextDecision -->|"No"| Organization["Render Organization Context if Available"]
```

The identity and organization loading checks are independent in implementation, although both can be driven by the same loading scope. Ticket information wins over organization branding when both are supplied.

### Connection Indicator Flow

```mermaid
flowchart TD
    Status["Connection Status"] --> Connected{{"Connected?"}}
    Connected -->|"Yes"| Success["Success Dot and Connected Title"]
    Connected -->|"No"| Connecting{{"Connecting?"}}
    Connecting -->|"Yes"| Warning["Pulsing Warning Dot and Connecting Title"]
    Connecting -->|"No"| Disconnected{{"Disconnected?"}}
    Disconnected -->|"Yes"| Error["Error Dot and Disconnected Title"]
    Disconnected -->|"No"| Tertiary["Tertiary Dot and Status Label"]
```

## Typical Composition

The following example shows the intended structural composition. The message list and composer are placeholders for host-provided components; Chat Container does not prescribe their implementations.

```tsx
<ChatContainer>
  <ChatHeader
    userName="Grace \"Fae\" Meadows"
    serverUrl={serverUrl}
    connectionStatus="connected"
    onNewChat={handleNewChat}
    showNewChat
  />
  <ChatContent>
    <MessageList />
  </ChatContent>
  <ChatFooter>
    <ChatComposer />
  </ChatFooter>
</ChatContainer>
```

For a side-panel layout, the header and footer can opt out of the narrow column independently:

```tsx
<ChatContainer>
  <ChatHeader fullWidth bare {...headerProps} />
  <ChatContent>
    <MessageList />
  </ChatContent>
  <ChatFooter fullWidth>
    <ChatComposer />
  </ChatFooter>
</ChatContainer>
```

## Dependencies and Integration Boundaries

The implementation assembles shared library primitives rather than duplicating their behavior:

- OpenFrame class-name merging is provided by `cn`.
- Shared icons provide back, add, and close affordances.
- `TextLineSkeleton`, `useLoadingScope`, and the live pulse class provide loading-state presentation.
- `Button` supplies action semantics and variants.
- `SquareAvatar` supplies identity rendering and fallback behavior.
- `TicketStatusTag` and `resolveStatusTagProps` normalize ticket status presentation.
- `MspOrganizationCard` renders organization branding in the header's secondary region.
- The chat type module supplies `ChatContainerProps`, `ChatHeaderProps`, and `ConnectionIndicatorProps`.

At runtime, chat transport and state remain outside this module. The broader chat engine, streaming adapters, message parts, attachment controls, context pickers, and hooks can be composed into the regions described above without changing the shell's layout contract.

## Accessibility and Interaction Notes

- The connection dot is rendered as an `output` with an `aria-label` and title.
- The back and close controls have explicit accessible labels.
- The avatar receives the user name as its alternative text and fallback value.
- Ticket titles and metadata expose their full string through a title when the supplied value is a string, while the visual text is truncated.
- Header action callbacks are opt-in and are not rendered without handlers.
- The content region's `min-h-0` is important for keyboard and pointer users because it allows nested message scrolling without forcing the entire viewport to overflow.

## Maintenance Guidance

When changing this module:

1. Preserve the flex relationship among the container, content, and footer so message views can scroll within the viewport.
2. Keep loading decisions aligned with `useLoadingScope`; avoid rendering partial identity data while the host is still resolving it.
3. Preserve the precedence rule that ticket context replaces the organization card.
4. Prefer `fullWidth` for binary full-panel layouts and reserve `contentClassName` for deliberate custom overrides.
5. Keep interactive controls labeled and ensure any new header action is rendered only when its callback is available.
6. Use the shared status, avatar, button, skeleton, and organization primitives so visual and accessibility behavior remains consistent across chat surfaces.

## Summary

Chat Container is a presentation and layout boundary for OpenFrame chat experiences. It provides a viewport shell, a state-aware contextual header, a flex-safe content region, and a configurable footer. Conversation state, network transport, message rendering, and composer behavior remain host concerns, making the module reusable across full-page, embedded, and ticket-oriented chat surfaces.

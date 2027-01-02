# Chat Demo Chat Window

The Chat Demo Chat Window module provides a reusable, marketing-oriented frame for an agent conversation. It supplies the application-window chrome, agent identity header, loading treatment, and a content region for a demo conversation supplied by the caller.

The implementation is published by the OpenFrame OSS Library as part of the `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by the web application in OpenFrame OSS Frontend.

## Purpose And Scope

Chat Demo Chat Window is a presentation component rather than a chat transport or conversation state manager. Its responsibilities are to:

- Render an application-style window associated with an agent.
- Resolve the agent's display name from the supplied agent slug.
- Display the agent avatar and title-bar identity.
- Render an optional trailing header control or recipient description.
- Coordinate loading state with the surrounding loading scope.
- Provide a bounded window in which the caller renders conversation content.

The component does not create messages, manage streaming, handle user input, or select an agent. Those behaviors belong to the supplied `children` and to the surrounding chat and demo-conversation modules.

## Component Architecture

```mermaid
flowchart TD
    Consumer["Marketing Page Or Demo Surface"] --> Window["DemoChatWindow"]
    Window --> Frame["AppWindowFrame"]
    Window --> Identity["Agent Identity Resolution"]
    Identity --> Name["useAgentIdentityName"]
    Window --> Avatar["AgentAvatar"]
    Window --> Skeleton["TextLineSkeleton"]
    Window --> Scope["useLoadingScope"]
    Window --> Content["Conversation Children"]
```

`DemoChatWindow` is the composition boundary. It owns the frame and title bar, while the caller owns the conversation body. This keeps the shell independent from the specific scripted conversation or message layout displayed inside it.

## Public API

### DemoChatWindowProps

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `agent` | `string` | Yes | Agent slug used by `AppWindowFrame`, `AgentAvatar`, and `useAgentIdentityName`. |
| `aside` | `ReactNode` | No | Content rendered at the trailing edge of the title bar when the window is not loading. |
| `children` | `ReactNode` | Yes | Conversation content or a placeholder supplied by the caller. |
| `className` | `string` | No | Additional class names forwarded to `AppWindowFrame`. |
| `loading` | `boolean` | No | Explicit loading override for the window header. |

The component is a client component and accepts arbitrary React content as its conversation body. The `children` prop is intentionally not constrained to a specific conversation type, allowing the same frame to host a scripted demo, an empty state, or a loading placeholder.

## Rendered Structure

At a high level, the rendered structure is:

```text
AppWindowFrame
├── Title bar
│   ├── AgentAvatar
│   ├── Agent name or TextLineSkeleton
│   └── Optional aside
└── Caller-provided conversation content
```

The title bar uses a non-shrinking minimum height, horizontal alignment, a bottom border, and spacing tokens from the design system. The agent identity is grouped on the leading side, while the optional `aside` is placed on the opposite side.

## Loading State

Loading is computed from two sources:

```tsx
const loading = useLoadingScope() || !!loadingProp;
```

This means an active surrounding loading scope takes precedence over the absence of the explicit prop. Passing `loading={true}` also enables loading behavior for the window.

When loading is active:

- `AgentAvatar` receives `loading={true}`.
- The agent name is replaced by a `TextLineSkeleton` configured as an `h4` rendered as a `span`.
- The skeleton receives a fixed width of `w-20` to preserve title-bar geometry.
- The `aside` is not rendered.

When loading is inactive:

- The resolved agent name is rendered as a `Span` with `size="h4"` when a name is available.
- The title skeleton remains the fallback if the name cannot be resolved.
- The `aside` is rendered if supplied.

The loading behavior intentionally affects the chrome only. The caller remains responsible for deciding whether the conversation body should show a skeleton, scripted placeholder, or existing content.

## Loading Decision Flow

```mermaid
flowchart TD
    Start["Render DemoChatWindow"] --> Scope["Read useLoadingScope()"]
    Scope --> Explicit["Read loading Prop"]
    Explicit --> Combine["Combine With Logical OR"]
    Combine --> IsLoading{{"Loading?"}}
    IsLoading -->|"Yes"| LoadingHeader["Show Avatar Loading State And Title Skeleton"]
    LoadingHeader --> HideAside["Do Not Render Aside"]
    IsLoading -->|"No"| ResolveName["Resolve Agent Display Name"]
    ResolveName --> HasName{{"Name Available?"}}
    HasName -->|"Yes"| ShowName["Render Agent Name"]
    HasName -->|"No"| Fallback["Render Title Skeleton"]
    ShowName --> ShowAside["Render Optional Aside"]
    Fallback --> ShowAside
```

## Agent Identity Resolution

The `agent` value is a shared identity key, not a display label. It is passed consistently to three parts of the frame:

1. `AppWindowFrame` uses it to associate the outer application frame with the agent.
2. `AgentAvatar` uses it to select the agent visual identity and loading presentation.
3. `useAgentIdentityName` uses it to resolve the human-readable title-bar name.

This keeps avatar and name resolution aligned. Consumers should pass the same canonical agent slug to the `agent` prop rather than independently supplying an avatar or title.

If the identity hook returns no name while the window is not loading, the component still renders the title skeleton. This preserves the layout and avoids displaying an empty title region while identity data is unavailable.

## Header Layout

The header is a flex row with the following behavior:

- The leading identity group has `min-w-0`, allowing its contents to participate in constrained layouts.
- The avatar and title use the system spacing token `--spacing-system-sf`.
- The header distributes the identity group and `aside` with `justify-between`.
- The title bar has a bottom border using `--ods-border`.
- Horizontal and vertical padding use the OpenFrame spacing tokens.
- The identity group is prevented from shrinking by the title bar's `shrink-0` behavior.

The `aside` is useful for a control, recipient indicator, or other trailing metadata. It is intentionally omitted during loading so that incomplete controls do not appear alongside placeholder identity content.

## Conversation Content Contract

`DemoChatWindow` does not inspect or transform `children`. The supplied content is rendered immediately after the title bar inside `AppWindowFrame`. This creates a simple contract:

- The caller controls message order and timing.
- The caller controls scrolling behavior for the conversation body.
- The caller controls interactive elements inside the conversation.
- The frame provides the surrounding window and title-bar context.

The component's documentation tree places `DemoConversation` and `DemoConversationPlayer` beside this module. Those modules are appropriate places to document scripted message data and playback behavior; this module only hosts their rendered output.

## Runtime Interaction

```mermaid
sequenceDiagram
    participant Consumer as Marketing Surface
    participant Window as DemoChatWindow
    participant Scope as Loading Scope
    participant Identity as Agent Identity Hook
    participant Frame as App Window Frame
    participant Body as Conversation Content

    Consumer->>Window: Provide agent, children, and optional props
    Window->>Scope: Read current loading scope
    Window->>Identity: Resolve agent name
    Window->>Frame: Render frame with agent and className
    Window->>Frame: Render title bar
    Window->>Body: Render caller-provided children
    Frame-->>Consumer: Display composed demo window
```

The sequence describes render-time composition. There is no network request, message subscription, or state transition implemented directly in `DemoChatWindow`.

## Dependency Responsibilities

| Dependency | Responsibility In This Module |
| --- | --- |
| `useAgentIdentityName` | Resolves the display name associated with the agent slug. |
| `AgentAvatar` | Displays the agent mark and receives the loading state. |
| `TextLineSkeleton` | Preserves title-bar layout while identity information is loading or unavailable. |
| `AppWindowFrame` | Supplies the outer application-window frame and receives the agent and custom class name. |
| `useLoadingScope` | Exposes ambient loading state from the surrounding UI tree. |
| `Span` | Renders the resolved agent name using the heading-sized typography variant. |

All of these dependencies come from the OpenFrame OSS Library's frontend-core component library. Their implementation details are intentionally not duplicated here; this module consumes them as composition primitives.

## Usage Pattern

A consumer provides an agent slug and places the conversation inside the frame:

```tsx
<DemoChatWindow agent="mingo" aside={<RecipientControl />}>
  <DemoConversation conversation={conversation} />
</DemoChatWindow>
```

For a loading presentation, consumers can use either an explicit prop or an enclosing loading scope:

```tsx
<DemoChatWindow agent="mingo" loading>
  <ConversationPlaceholder />
</DemoChatWindow>
```

The example names illustrate the component contract. The exact conversation and trailing-control implementations are supplied by the consuming surface.

## Styling And Accessibility Considerations

The component delegates semantic and visual details to the shared primitives. In particular:

- The title is rendered through the shared `Span` typography primitive rather than a raw heading element.
- The avatar and skeleton are given explicit sizing or loading information by their respective primitives.
- The title bar uses design-system spacing and border tokens instead of hard-coded pixel values.
- The caller should ensure that interactive content supplied through `aside` has an accessible name and appropriate keyboard behavior.
- The caller should ensure that conversation content has an appropriate accessible reading order and scrolling experience.

Because `className` is forwarded to the outer frame, consumers can adjust the window's size or placement without modifying the title-bar implementation.

## Edge Cases

### Missing Agent Name

If `useAgentIdentityName(agent)` returns a falsy value, the title skeleton is rendered. This is also the fallback when loading is false, so the layout remains stable during delayed or incomplete identity resolution.

### Loading With An Aside

The `aside` is intentionally hidden while loading. Consumers should not rely on the aside for essential loading-state communication.

### Ambient Loading

A parent loading scope can make the window load even when the explicit `loading` prop is omitted. This allows a page-level loading transition to keep the window chrome consistent with the rest of the surface.

### Custom Window Height

The public `className` prop is documented as controlling the window height and is forwarded to `AppWindowFrame`. The conversation content must still provide its own scrollable behavior when the selected class constrains the window.

## Non-Responsibilities

The module does not:

- Fetch or persist conversations.
- Connect to NATS, SSE, or another transport.
- Render a specific message schema.
- Implement conversation playback.
- Manage composer input, attachments, approvals, or citations.
- Decide which agent identity is valid.

These concerns belong to the chat engine, demo conversation, chat message, and transport layers in the broader frontend component library.

## Source Reference

The implementation is defined in the OpenFrame OSS Library:

[demo-chat-window.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/demo-chat-window.tsx)

The component is consumed by OpenFrame OSS Frontend through the pinned `@flamingo-stack/openframe-frontend-core` dependency recorded for this repository.

## Maintenance Guidance

When changing this module, preserve the separation between window chrome and conversation content. Changes to identity loading should keep avatar, title, and aside behavior synchronized. Changes to spacing or sizing should use existing design-system tokens and should be checked against both loaded and loading states. If the conversation body needs new behavior, prefer extending the conversation-specific modules rather than adding message or transport logic to `DemoChatWindow`.

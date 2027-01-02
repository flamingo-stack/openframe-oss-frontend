# Chat Host Extensions

The Chat Host Extensions module is the host-integration boundary for the OpenFrame chat experience. It lets an embedding application add host-specific behavior without changing the shared chat UI: approval-card editors, readable tool-call presentations, record cards, approval-scope labels, and applied-memory actions.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and runs inside this repository's web application. Its implementation is maintained in the [Chat Host Extensions source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/chat-host-extensions.tsx).

## Purpose and Scope

Chat Host Extensions solves a separation-of-concerns problem:

- The shared chat library owns rendering, approval flow, streaming updates, and standard record-card behavior.
- The host application owns domain knowledge that the library cannot safely assume, such as organization-specific tools, audit-event records, saved-memory workflows, and navigation.
- A React context carries these optional capabilities to chat components, including components rendered through portals.

Every extension is optional. When no provider is supplied, the context contains an empty object and the chat retains its default behavior.

## Architecture Overview

```mermaid
flowchart TD
    HostApp["Host Application"] --> Provider["ChatHostExtensionsProvider"]
    Provider --> Context["ChatHostExtensionsContext"]
    Context --> ChatSurface["Shared Chat Surface"]
    ChatSurface --> Approval["Approval Cards"]
    ChatSurface --> ToolRows["Tool Call Rows"]
    ChatSurface --> RecordParts["Record Card Parts"]
    ChatSurface --> Memory["Applied Rules and Session Notes"]
    HostApp --> HostRenderers["Host Renderers and Callbacks"]
    HostRenderers --> Provider
```

The provider is the context provider exported by the module. Consumers call `useChatHostExtensions()` to read the current extension set. The context crosses React portals, allowing a host callback to remain available when a chat thread or overlay is rendered outside the host component's normal DOM subtree.

## Public API

### `ChatHostExtensionsProvider`

`ChatHostExtensionsProvider` is an alias for the module's React context provider. The host supplies a `ChatHostExtensions` object through its `value` prop.

The provider is deliberately thin: it does not transform callbacks, manage network state, or impose a lifecycle. Host code is responsible for constructing stable callbacks and for supplying any data-loading or navigation behavior required by its extensions.

### `useChatHostExtensions`

`useChatHostExtensions(): ChatHostExtensions` reads the nearest provider. If no provider is present, it returns the context default, an empty extension object.

Consumers should treat the returned functions as optional capabilities. A chat component first checks whether a capability exists and then asks whether that capability handles the current item.

## Data Contracts

### `ApprovalInputState`

`ApprovalInputState` reports the state of an editor embedded in an approval card:

| Field | Meaning |
| --- | --- |
| `ready` | Whether the approval can proceed. `false` keeps the Approve action held while required input is missing. |
| `input` | Optional `ChatApprovalInputValues` sent as the call's `toolCallInputs` entry. When omitted, the backend keeps the input it originally proposed. |

An editor should call its `onChange` callback whenever its readiness or submitted value changes. The approval card owns the final approval action and uses `ready` to prevent premature submission.

### `ApprovalInputEditorProps`

An approval-input editor receives:

| Field | Meaning |
| --- | --- |
| `approvalRequestId` | Identifier of the approval request being edited. |
| `call` | The pending tool call represented by the editor. |
| `disabled` | Indicates that the answer is in flight or the card can no longer be answered. |
| `onChange` | Callback used to report an `ApprovalInputState`. |

The editor is intended for host-known calls, such as calls that forget saved facts or preserve a rule's wording before it is kept.

### `ChatToolCallView`

`ChatToolCallView` is the normalized view passed to host tool-call presentation callbacks:

| Field | Meaning |
| --- | --- |
| `toolName` | Name of the tool. |
| `arguments` | Arguments sent by the model, when available. |
| `result` | Completed output as text, commonly JSON for structured tools. |
| `success` | Completion status. A false value means `result` contains the error. |

The host can use this shape to replace machine-oriented arguments and results with text and details that are meaningful to a person.

## Extension Capabilities

### Approval Input Editors

The `approvalInput` extension has two parts:

- `handles(call)` determines whether the host recognizes a pending tool call.
- `render(props)` returns the editor rendered inside the matching approval card.

`handles` is evaluated on every render and must therefore be cheap and side-effect free. The shared card renders the editor beneath the relevant call rows, holds Approve while `ready` is false, and sends the editor's `input` with the approval response.

```mermaid
flowchart TD
    PendingCall["Pending Tool Call"] --> Handles["approvalInput.handles"]
    Handles -->|"Not handled"| DefaultCard["Default Approval Row"]
    Handles -->|"Handled"| RenderEditor["approvalInput.render"]
    RenderEditor --> EditorState["ApprovalInputState"]
    EditorState --> ReadyCheck{{"Ready?"}}
    ReadyCheck -->|"No"| HoldApprove["Hold Approve"]
    ReadyCheck -->|"Yes"| SendInput["Send toolCallInputs on Approve"]
```

A host editor should respect `disabled`. It must not offer edits after the approval is being answered or after the request becomes unavailable.

### Tool-Call Summaries and Details

The `toolCall` extension customizes both approval rows and completed tool-run rows:

- `handles(toolName)` identifies host-owned tools.
- `summary(call)` supplies the row's one-line description. It also becomes the title when the tool returns no result.
- `details(call)` supplies the expandable body. Returning nothing means the row is not expandable.

This capability is useful when raw identifiers, internal fields, or JSON payloads are unsuitable for users. The host receives arguments before completion and receives `result` and `success` after completion.

```mermaid
flowchart LR
    ToolEvent["Tool Event"] --> ToolHandles["toolCall.handles"]
    ToolHandles -->|"No"| RawPresentation["Shared Raw Presentation"]
    ToolHandles -->|"Yes"| Summary["toolCall.summary"]
    Summary --> Row["Readable Tool Row"]
    Row --> Details["toolCall.details"]
    Details --> Expandable["Optional Expandable Body"]
```

### Host Record Cards

The `recordCard` extension allows a host to render records unknown to the shared library. It is used when an answer contains a `data-record-cards` part whose type is host-specific.

- `handles(type)` determines whether the host owns the record type.
- `render(ref)` returns the card for the `ChatRef` named by the answer.

The host card is placed where the record-card part occurs. It is responsible for loading its record and opening the record's page. Standard record types continue to use the library's cards, and unhandled types render no host card.

The `render` function must be stable across renders. The chat retains a host card only while its render function identity is unchanged. Creating a new function on every render can rebuild the card and refetch its record for every streamed token.

```mermaid
flowchart TD
    AnswerPart["data-record-cards Part"] --> TypeCheck["recordCard.handles"]
    TypeCheck -->|"Shared Type"| LibraryCard["Library Record Card"]
    TypeCheck -->|"Host Type"| HostCard["recordCard.render(ChatRef)"]
    HostCard --> Load["Load Record"]
    Load --> Open["Open Host Record Page"]
```

### Approval Rule Scope Labels

`approvalRuleScopeLabel(scope, call)` replaces the default words shown for a standing approval in the approval menu. The callback receives both the rule scope and the pending call, so the host can distinguish labels by scope and operation.

When this callback is absent, the shared card uses its own label.

### Applied Rules and Session Notes

The `appliedRules` extension customizes the display and actions for memory used by an answer:

- `load(messageId)` asynchronously loads the rules for a live answer whose stream identifies only its message.
- `scopeLabel(rule)` returns the host's representation of a rule's layer, such as a workspace or customer name.
- `onOpen(rule)` opens the location where the rule is stored.
- `renderRuleActions(rule)` adds host actions for a rule.
- `renderSessionNoteActions(note)` adds host actions for a session note.

The scope label returns a `ReactNode`, rather than plain text, so the host can render a linked or lookup-backed customer or workspace name.

## Request and Rendering Flows

### Approval Flow

```mermaid
sequenceDiagram
    participant Chat as Chat Card
    participant Ext as Host Extensions
    participant Editor as Host Editor
    participant Backend as Chat Backend
    Chat->>Ext: Check approvalInput.handles(call)
    Ext-->>Chat: Handle or ignore
    Chat->>Editor: Render editor with request and call
    Editor-->>Chat: Report ApprovalInputState
    Chat->>Chat: Enable Approve only when ready
    Chat->>Backend: Submit approval and optional toolCallInputs
    Backend-->>Chat: Approval result and stream updates
```

### Applied-Rule Flow

```mermaid
sequenceDiagram
    participant Stream as Answer Stream
    participant Chat as Chat Surface
    participant Host as Host Extension
    participant Store as Host Memory Store
    Stream-->>Chat: Message with applied-rules reference
    Chat->>Host: load(messageId)
    Host->>Store: Fetch applied rules
    Store-->>Host: ChatAppliedRule and session-note data
    Host-->>Chat: Rules and host labels
    Chat->>Host: Render optional rule or note actions
    Host-->>Chat: React nodes or open callback
```

## Integration Guidance

### Supplying Extensions

A host should create the extension object at a stable boundary, typically alongside the chat provider, and pass it to `ChatHostExtensionsProvider`. Capability predicates should be deterministic and inexpensive because the shared chat asks them during rendering.

A conceptual integration has this shape:

```tsx
<ChatHostExtensionsProvider value={hostExtensions}>
  <ChatSurface />
</ChatHostExtensionsProvider>
```

The example shows the provider relationship only; the actual chat surface and extension object are host-specific.

### Callback Stability

Use module-level functions or memoized callbacks for render functions, especially `recordCard.render`. Stable identities avoid unnecessary card reconstruction and network requests during streaming. The same principle applies to callbacks that participate in memoized host components.

### Read-Only and Error States

Host editors should disable controls when `disabled` is true. Tool-call renderers should handle missing arguments and results because a call can be displayed before it completes. A failed tool call is represented by `success: false`, with its error text in `result`.

### Fallback Behavior

Extensions should be selective rather than claiming every item:

- Return `false` from `handles` for calls and record types the host does not understand.
- Omit `summary` or `details` when the default shared presentation is sufficient.
- Omit `onOpen` when an applied rule should be displayed as text only.
- Omit the provider entirely when no host-specific behavior is needed.

## Dependency Relationships

```mermaid
flowchart LR
    FrontendApp["OpenFrame OSS Frontend"] --> CoreArtifact["openframe-frontend-core"]
    CoreArtifact --> ChatProtocol["Chat Protocol Types"]
    CoreArtifact --> ChatMessages["Chat Message Types"]
    CoreArtifact --> ChatRefs["Chat Reference Types"]
    CoreArtifact --> ReactContext["React Context"]
    FrontendApp --> ChatSurface["Chat Surface"]
    ChatSurface --> Extensions["Chat Host Extensions"]
```

The module depends on shared chat contracts for applied rules, approval input values, pending tool calls, approval scopes, message data, and record references. It does not itself perform transport, persistence, or record fetching; those responsibilities remain with the host callbacks and the surrounding chat system.

## Operational Considerations

- **Streaming:** Host record-card render functions must remain stable while tokens arrive.
- **Performance:** `handles` predicates run during rendering; avoid I/O and expensive computation in them.
- **Security:** Treat tool arguments and results as untrusted display data. Host renderers should apply the same escaping and redaction rules used elsewhere in the application.
- **Navigation:** Record-card navigation and applied-rule opening are delegated to the host, allowing each application to select its own route and authorization behavior.
- **Compatibility:** Because all fields are optional, the shared chat can evolve independently of host-specific features and can fall back to library-owned rendering.

## Component Inventory

| Export | Kind | Responsibility |
| --- | --- | --- |
| `ApprovalInputState` | Interface | Reports editor readiness and optional approval input. |
| `ApprovalInputEditorProps` | Interface | Describes the context passed to an approval-input editor. |
| `ChatToolCallView` | Interface | Normalizes a tool call for host summaries and details. |
| `ChatHostExtensionsProvider` | Provider | Makes host capabilities available to descendant chat components. |
| `useChatHostExtensions` | Hook | Reads host capabilities from React context. |

## Summary

Chat Host Extensions is a deliberately small adapter layer with a broad integration surface. It preserves the shared chat library's defaults while enabling the host application to explain domain-specific tools, collect approval-specific input, render records the library does not know, customize approval and memory labels, and attach host navigation or actions. Its most important implementation constraints are optional capability handling, cheap predicates, stable render-function identity, and correct treatment of pending and failed tool calls.

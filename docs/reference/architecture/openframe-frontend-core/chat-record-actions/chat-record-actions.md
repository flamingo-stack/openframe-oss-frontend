# Chat Record Actions

The Chat Record Actions module provides the context contracts that let chat record references expose the same actions wherever they appear. It separates two concerns:

- `RecordActionsProvider` supplies chat-owned handlers for discussing or displaying a record.
- `MessageRecordLinkProvider` marks a record chip rendered inside an answer so the chip can show the record action menu rather than behaving only as an attached context item.

The module is implemented by the OpenFrame Frontend Core artifact consumed by this application. The source file is [`record-actions.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/record-actions.tsx).

## Module Scope

Chat Record Actions is a small, client-side React context module. It does not fetch records, render cards, open routes, or perform navigation itself. Instead, it makes action callbacks and rendering-location state available to descendant chat components.

The module defines two independent contexts:

1. **Record actions context** — carries optional `onDiscuss`, `onDisplay`, and `held` values.
2. **Message record link context** — carries a boolean indicating whether a descendant chip is a record link inside an answer.

Keeping these contexts separate allows a chat-wide action policy to be combined with a message-specific presentation signal.

## Architecture Overview

```mermaid
flowchart TD
    App["Chat Application"] --> Provider["RecordActionsProvider"]
    Provider --> ChatTree["Descendant Chat Components"]
    ChatTree --> Card["Record Card"]
    ChatTree --> Message["Answer Message"]
    Message --> LinkProvider["MessageRecordLinkProvider"]
    LinkProvider --> Chip["Record Chip"]
    Card --> RecordHook["useRecordActions"]
    Chip --> RecordHook
    Chip --> LinkHook["useInMessageRecordLink"]
    RecordHook --> Handlers["RecordActionHandlers"]
    Handlers --> Discuss["onDiscuss"]
    Handlers --> Display["onDisplay"]
    Handlers --> Held["held"]
```

The application places `RecordActionsProvider` above the chat content. Record cards and record chips can then read the same action handlers. A message renderer places `MessageRecordLinkProvider` specifically around a record chip that appears as a link in an answer.

## Core Components

### RecordActionHandlers

`RecordActionHandlers` is the public value shape for the record actions context.

| Field | Shape | Purpose |
| --- | --- | --- |
| `onDiscuss` | Optional callback accepting `ChatRef` | Asks Mingo about the referenced record in the open conversation. |
| `onDisplay` | Optional callback accepting `ChatRef` | Displays a record whose card can display its document. |
| `held` | Optional boolean | Indicates that a turn is running and record actions should be presented as unavailable. |

The callbacks receive a `ChatRef`, imported from the chat reference types used by the core library. The module does not interpret or modify the reference; it only exposes the callback contract to descendants.

Because all fields are optional, an empty value is valid. This supports chat surfaces where no record action handler has been installed.

### RecordActionsProvider

`RecordActionsProvider` supplies a `RecordActionHandlers` value to descendants through `RecordActionsContext`.

Its props are:

- `value` — the action handler object.
- `children` — the descendant React content that can consume the context.

The provider does not add behavior around the callbacks. It forwards the supplied object to React context, allowing the host chat surface to own the actual discussion and display implementations.

### useRecordActions

`useRecordActions` reads the nearest `RecordActionsContext` and returns a `RecordActionHandlers` value.

When no provider is present, the context default is an empty object. Consequently, components outside a chat action scope do not receive discussion or display callbacks. This is intentional: the module documents that actions are empty outside a chat, so a record chip does not offer those chat-specific actions there.

### MessageRecordLinkProvider

`MessageRecordLinkProvider` marks descendants as belonging to a record link in an answer. It provides `true` through `MessageRecordLinkContext`.

The provider accepts only `children`. It does not supply action callbacks and does not alter the record reference. Its purpose is to distinguish a record chip in an answer from an attached context item.

### useInMessageRecordLink

`useInMessageRecordLink` reads the nearest message record link context and returns a boolean.

The default is `false`. A descendant returns `true` only when it is rendered below `MessageRecordLinkProvider`. A record-chip implementation can use this signal to decide whether to render the record's action menu in the message or treat the item as a new-tab attachment.

## Context Relationships

```mermaid
flowchart LR
    Actions["RecordActionsContext"] -->|"useRecordActions"| CardSurface["Record Card Surface"]
    Actions -->|"useRecordActions"| ChipSurface["Record Chip Surface"]
    LinkState["MessageRecordLinkContext"] -->|"useInMessageRecordLink"| ChipSurface
    CardSurface --> Menu["Shared Record Menu Rows"]
    ChipSurface --> Menu
    Menu --> DiscussRow["Ask Mingo"]
    Menu --> DetailsRow["Open Details"]
    Menu --> ClickUpRow["Open in ClickUp when applicable"]
```

The shared menu rows are selected by consuming components. Chat Record Actions supplies the handlers and location state that make those rows consistent between a record card and a record chip; it does not define the menu component itself.

## Data Flow

```mermaid
sequenceDiagram
    participant Host as Chat Host
    participant Provider as RecordActionsProvider
    participant Surface as Record Surface
    participant Hook as useRecordActions
    participant Handler as Host Handler

    Host->>Provider: Provide RecordActionHandlers
    Provider->>Surface: Expose context to descendants
    Surface->>Hook: Read action context
    Hook-->>Surface: Return onDiscuss, onDisplay, and held
    Surface->>Handler: Invoke selected callback with ChatRef
    Handler-->>Surface: Update the open conversation or display record
```

The callback invocation is owned by the consuming surface. The provider only transports the callbacks through React context.

## Message Link Flow

```mermaid
flowchart TD
    Answer["Rendered Answer"] --> LinkProvider["MessageRecordLinkProvider"]
    LinkProvider --> RecordChip["Record Chip"]
    RecordChip --> LocationHook["useInMessageRecordLink"]
    LocationHook --> IsLink{{"Record link in answer?"}}
    IsLink -->|"Yes"| RecordMenu["Offer record menu"]
    IsLink -->|"No"| ContextItem["Treat as attached context item"]
```

The boolean is intentionally scoped to the subtree wrapped by `MessageRecordLinkProvider`. An attached context item remains outside that provider and therefore observes the default `false` value.

## Action Availability

The `held` field communicates a temporary action state while a turn is running. The source comments describe two related goals:

- neither discussion nor display is offered while the turn is held;
- the menu row can remain visible but disabled, preserving the chip's layout and avoiding sentence reflow caused by the menu disappearing.

The provider does not enforce this behavior itself. It makes `held` available so the record menu or chip implementation can apply the presentation policy consistently.

```mermaid
stateDiagram-v2
    [*] --> Ready
    Ready --> Held: turn starts
    Held --> Ready: turn completes
    Ready: Actions may be enabled
    Held: Record action rows are unavailable
```

## Typical Composition

A host chat surface composes the providers in two layers:

1. Place `RecordActionsProvider` around the chat region with the host's `onDiscuss` and `onDisplay` implementations.
2. Place `MessageRecordLinkProvider` around each record chip that is part of an answer.
3. Let the record card or chip consume `useRecordActions`.
4. Let the chip consume `useInMessageRecordLink` when it needs to distinguish an answer link from an attached context item.

The conceptual composition is:

```tsx
<RecordActionsProvider value={recordActionHandlers}>
  <ChatContent>
    <Answer>
      <MessageRecordLinkProvider>
        <RecordChip />
      </MessageRecordLinkProvider>
    </Answer>
  </ChatContent>
</RecordActionsProvider>
```

This example shows provider nesting only. The module does not prescribe the host's callback implementations or the concrete record-chip and record-card components.

## Integration Boundaries

### Chat Components

Chat record cards and chips consume the contexts exposed by this module. They decide how to display action rows, whether a row is disabled, and how a `ChatRef` is presented.

### Record Reference Types

`RecordActionHandlers` depends on the `ChatRef` type from the core library's chat reference types. The action layer treats that value as opaque and passes it to callbacks.

### Navigation And Display Logic

Opening details, opening a new tab, displaying a document, and opening a ClickUp task are concerns of the consuming record-card or record-chip implementations. Chat Record Actions only supplies the action callbacks and the message-link classification needed by those implementations.

## Behavioral Guarantees

- **Consistent action source:** cards and chips below the same `RecordActionsProvider` can use the same discussion and display handlers.
- **Safe absence:** consumers outside a provider receive an empty action object and a `false` message-link state.
- **Scoped message classification:** only descendants of `MessageRecordLinkProvider` are marked as record links in answers.
- **Opaque references:** callbacks receive the original `ChatRef` without transformation by this module.
- **Host-owned effects:** the module does not perform network requests, navigation, record loading, or conversation mutation.
- **Temporary held state:** consumers can preserve menu structure while disabling actions during an active turn.

## Maintenance Notes

When changing this module, preserve the distinction between the two contexts. Adding message-link state to `RecordActionHandlers`, or adding action callbacks to `MessageRecordLinkContext`, would couple independent concerns and make attached context items harder to classify.

Changes to callback meaning should also be reviewed with the consuming record-card and record-chip implementations, because this module defines their shared contract but does not implement their menus. The authoritative implementation is maintained in the OpenFrame Frontend Core library at the source link referenced above.

# Mingo Launcher Store Types

The Mingo Launcher Store Types module provides the application-wide request channel for opening or preparing Mingo from any page. It combines the request union used by the composer dock with a small Zustand store that queues one request until the dock is mounted and consumes it exactly once.

The module is implemented in [`mingo-launcher-store.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/stores/mingo-launcher-store.ts). It is an application-level Mingo store, but its request payloads reuse contracts from the OpenFrame frontend core chat protocol and chat component packages.

## Responsibilities

Mingo Launcher Store Types has four closely related responsibilities:

- Define `MingoDraft` as the composer prefill contract used by chat.
- Define `MingoDockRequest`, the discriminated union for all launcher actions.
- Maintain the dock lifecycle and one pending request in a Zustand store.
- Convert chip actions into launcher requests through `startChip`.

The store does not render the dock, create dialogs, send network requests, or interpret playbooks. Those behaviors belong to the dock and the downstream Mingo chat flow that consumes the request.

## Architectural Position

The module sits between page-level actions and the persistent composer dock. Any page can publish a request without needing a direct reference to the dock. The dock announces when it is available, reads the request, and performs the corresponding UI operation.

```mermaid
flowchart LR
    PageAction["Page Action"] --> Launcher["Mingo Launcher Store"]
    ChipAction["External Chip Action"] --> StartChip["startChip"]
    StartChip --> Launcher
    Launcher --> Pending["One Pending Dock Request"]
    Dock["Composer Dock"] --> Mounted["Dock Mounted State"]
    Mounted --> Launcher
    Launcher --> Consume["consumeDockRequest"]
    Consume --> ChatFlow["Mingo Chat Flow"]
    ChatFlow --> Composer["Composer or Dialog"]
```

## Core Contracts

### Mingo Draft

`MingoDraft` is a type alias for `ChatPrefillDraft` from the frontend core chat components package. It represents content that should appear in the composer without being sent immediately. The draft may contain the text and context chips understood by the shared chat composer.

This distinction is important: a draft request starts a new chat with prepared input, while a prompt request sends content as part of starting the chat.

### Mingo Dock Request

`MingoDockRequest` is a discriminated union. The `kind` field identifies the operation and determines which additional fields are available.

| Kind | Payload | Effect |
| --- | --- | --- |
| `prompt` | `prompt: string`, optional `playbook: PlaybookRequest` | Starts a new chat and sends a prompt, optionally with the playbook that initiated it. |
| `draft` | `draft: MingoDraft` | Starts a new chat with prefilled composer content and waits for the user to send it. |
| `newChat` | No additional payload | Opens Mingo with a new, empty chat. |
| `intent` | `intent: DialogIntent` | Creates a new chat for an entity-oriented intent; the server supplies the greeting. |
| `open` | `dialogId: string` | Opens an existing Mingo dialog. |

The union prevents callers from combining unrelated fields. For example, an `open` request carries a dialog identifier but cannot carry a prompt or draft.

```typescript
type MingoDockRequest =
  | { kind: 'prompt'; prompt: string; playbook?: PlaybookRequest }
  | { kind: 'draft'; draft: MingoDraft }
  | { kind: 'newChat' }
  | { kind: 'intent'; intent: DialogIntent }
  | { kind: 'open'; dialogId: string };
```

### Store State

The store exposes two state values:

- `dockMounted` indicates whether the composer dock currently offers an available Mingo workspace.
- `dockRequest` contains one pending request or `null` after the request has been consumed.

`dockMounted` is availability metadata rather than a gate in the action methods. The action methods always publish the latest request, allowing a request raised before the dock mounts to remain queued.

## Store API

### `setDockMounted`

```typescript
setDockMounted: (mounted: boolean) => void
```

Publishes the dock lifecycle state. The dock should set this to `true` when it can process launcher requests and reset it when it is unavailable. The store keeps an undrained request across unmounts, which supports the development-time unmount and remount behavior caused by React Strict Mode.

### `consumeDockRequest`

```typescript
consumeDockRequest: () => MingoDockRequest | null
```

Reads the current request and clears it in the same operation when one exists. A second consumer receives `null`, making consumption safe against accidental double handling. The method returns the request it observed so the dock can dispatch the matching `kind` branch.

The operation is intentionally one-shot:

```mermaid
stateDiagram-v2
    [*] --> Empty
    Empty --> Pending: "send, draft, start, or open"
    Pending --> Empty: "consumeDockRequest"
    Pending --> Pending: "new request replaces old request"
    Empty --> Empty: "consumeDockRequest returns null"
```

### `sendToMingo`

```typescript
sendToMingo: (prompt: string, playbook?: PlaybookRequest) => void
```

Queues a `prompt` request. When a playbook is supplied, it is included in the request; when it is omitted, the store does not add an `undefined` playbook property.

This action supports entry points such as Meet Mingo, Help Center actions, and hub-pinned actions.

### `draftToMingo`

```typescript
draftToMingo: (draft: MingoDraft) => void
```

Queues a `draft` request. The dock can use the draft to initialize a new composer without sending a message. This supports workflows such as Fix with Mingo, where the user should review or edit the generated context before sending it.

### `startNewChat`

```typescript
startNewChat: () => void
```

Queues a `newChat` request. The dock decides whether the new chat opens on Mingo's home surface or in an adjacent chat column while preserving the current page context.

### `startIntentChat`

```typescript
startIntentChat: (intent: DialogIntent) => void
```

Queues an `intent` request using the ticket-domain `DialogIntent` contract. This is intended for actions such as Generate with AI, where the new dialog is created for a specific entity operation and the server provides the initial greeting.

### `openDialog`

```typescript
openDialog: (dialogId: string) => void
```

Queues an `open` request for an existing dialog. The dock resolves the identifier and opens the dialog over the originating page, for example from a notification or an Open Mingo Session action.

## Request Lifecycle

Each launcher action replaces the previous pending request. The store deliberately models a single-slot queue rather than a list, so the most recent user intent wins when several page events occur before the dock drains the request.

```mermaid
sequenceDiagram
    participant Page as Page Action
    participant Store as Mingo Launcher Store
    participant Dock as Composer Dock
    participant Chat as Mingo Chat Flow

    Page->>Store: sendToMingo, draftToMingo, startNewChat, startIntentChat, or openDialog
    Store-->>Store: replace dockRequest
    Dock->>Store: setDockMounted(true)
    Dock->>Store: consumeDockRequest()
    Store-->>Dock: request or null
    Dock->>Chat: dispatch request by kind
    Chat-->>Dock: open composer or dialog
```

### Pre-Mount Requests

A page may publish a request before the dock is mounted. The request remains in `dockRequest` because action methods do not require `dockMounted` to be true. Once the dock mounts, it can consume the pending request.

```mermaid
flowchart TD
    Request["Page Raises Request"] --> MountedCheck{{"Dock Mounted?"}}
    MountedCheck -->|"No"| Wait["Keep Request Pending"]
    MountedCheck -->|"Yes"| Drain["Dock Consumes Request"]
    Wait --> DockMount["Dock Mounts"]
    DockMount --> Drain
    Drain --> Dispatch["Dispatch by Request Kind"]
```

### Request Replacement

Because the store has one request slot, a later action replaces an earlier undrained action. This behavior is part of the contract and should be considered when adding new launcher entry points: callers should not expect multiple actions to be replayed in order.

## Chip Integration

`startChip` adapts a chip action from the shared chat protocol into the launcher store:

1. It accepts the same input type accepted by `sentByChip`.
2. It calls `sentByChip` to obtain the chip's user-facing text and optional playbook.
3. It calls `sendToMingo` through the store's current Zustand state.

This keeps chip interpretation in the chat protocol package while keeping routing to the composer dock in the application store.

```mermaid
flowchart LR
    Chip["Chip Input"] --> SentByChip["sentByChip"]
    SentByChip --> Text["Prompt Text"]
    SentByChip --> Playbook["Optional Playbook"]
    Text --> StartChip["startChip"]
    Playbook --> StartChip
    StartChip --> Send["sendToMingo"]
    Send --> PromptRequest["prompt Request"]
```

## State Management Details

The store is created with Zustand and wrapped with the Zustand DevTools middleware. Its DevTools name is `mingo-launcher-store`, and each state mutation supplies an action label:

- `setDockMounted`
- `consumeDockRequest`
- `sendToMingo`
- `draftToMingo`
- `startNewChat`
- `startIntentChat`
- `openDialog`

These labels make launcher transitions inspectable during development without changing the request contract.

The store is accessed in two ways:

- React consumers can use `useMingoLauncherStore` as a hook.
- Non-React helpers such as `startChip` can call `useMingoLauncherStore.getState()` to publish a request without mounting a component.

## Integration Guidance

### Publishing A Request

Use the action that matches the user's intended behavior rather than constructing `dockRequest` directly. This preserves the discriminated-union shape and keeps DevTools action labels meaningful.

```typescript
const { sendToMingo } = useMingoLauncherStore();
sendToMingo('Summarize this incident', playbook);
```

For a prepared but unsent composer:

```typescript
const { draftToMingo } = useMingoLauncherStore();
draftToMingo(draft);
```

### Draining A Request

The dock should call `consumeDockRequest` once it is mounted and able to open an unlocked Mingo workspace. It should branch on `request.kind` and pass only the matching payload to its downstream flow.

```typescript
const request = useMingoLauncherStore(state => state.consumeDockRequest());

if (request?.kind === 'prompt') {
  // Start a chat and send request.prompt.
}
```

In production code, the drain should be coordinated with the dock's lifecycle and availability checks so that a request is not consumed before the workspace can honor it.

## Invariants And Edge Cases

- **One-slot queue:** only one `dockRequest` exists; publishing replaces an undrained request.
- **One-shot consumption:** consuming a non-null request clears it immediately.
- **Null after drain:** an empty store and a drained store both expose `dockRequest: null`.
- **Pre-mount durability:** a request can be published while `dockMounted` is `false` and waits for the dock.
- **Unmount tolerance:** unmounting does not clear an undrained request, which supports remounts and React Strict Mode.
- **Prompt and draft semantics differ:** prompts are intended to be sent, while drafts are intended to remain editable.
- **Optional playbook preservation:** `sendToMingo` includes a playbook only when one is provided.
- **Dialog identity is opaque:** `openDialog` stores the supplied string and leaves dialog lookup to the consumer.
- **No direct availability enforcement:** the store records intent; the dock is responsible for deciding whether and how the request can be fulfilled.

## Relationship To Neighboring Mingo Types

The module's request payloads connect to several nearby Mingo and chat contracts in the module tree:

- `MingoDraft` is supplied by the shared chat component types.
- `PlaybookRequest` and `sentByChip` come from the shared chat protocol.
- `DialogIntent` comes from the ticket domain constants.
- The dock consumer is expected to coordinate with Mingo dialog rows, context, model-selection, and chat state modules when it fulfills a request.

Those modules own their respective data models and runtime behavior. Mingo Launcher Store Types only transports the launch intent between them.

## Maintenance Considerations

When adding a new launcher mode:

1. Add a uniquely named `kind` variant to `MingoDockRequest`.
2. Add a store action with a payload matching that variant.
3. Update the dock drain to handle the new variant.
4. Add a DevTools action label for the new mutation.
5. Document whether the action sends content, prepares a draft, creates a dialog, or opens an existing dialog.
6. Preserve the one-slot and one-shot semantics unless the product requirement explicitly calls for a queue.

When changing `MingoDraft`, `PlaybookRequest`, or `DialogIntent`, review the shared package or domain owner first. Changes to those contracts can affect every caller that publishes a launcher request.

## Summary

Mingo Launcher Store Types is the asynchronous handoff point between page actions and the persistent Mingo composer dock. Its discriminated request union makes launcher intent explicit, its Zustand store preserves one pending action across dock lifecycle changes, and its consumption method prevents duplicate handling. The module stays deliberately small: it routes intent, while the dock and chat system own rendering, dialog creation, message sending, and workspace availability.

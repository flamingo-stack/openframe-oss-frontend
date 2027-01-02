# Dialog Lifecycle

The Dialog Lifecycle module coordinates creating, opening, resetting, and switching chat dialogs inside the chat engine. It is implemented by the OpenFrame OSS Library and consumed by applications in this repository through the `@flamingo-stack/openframe-frontend-core` artifact.

The module contains two React hooks:

- [`useDialogCreate`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/engine/use-dialog-create.ts), which tracks an asynchronous create-and-open operation.
- [`useNewDialog`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/engine/use-new-dialog.ts), which exposes engine commands for clearing messages and starting a new dialog.

Dialog Lifecycle is a focused part of the broader [Chat Engine Core](chat_engine_core.md) orchestration layer. It does not render UI or implement a transport. Instead, it coordinates the engine's thread store, history backend, dialog selection, stream control, and send functions.

## Purpose and Scope

Dialog Lifecycle provides the state transitions needed when a user leaves the current conversation, starts a draft, creates a server-backed dialog, or sends the first message in a new conversation.

Its responsibilities are:

- Represent an in-progress dialog creation without losing the send that initiated it.
- Create a dialog and open it only after the backend returns its identifier.
- Prevent overlapping create operations.
- Reset the thread being left before a new stream draft is used.
- Ensure a first prompt is sent to the new dialog rather than to the thread being left.
- Support both server-created dialogs and stream transports where the server creates the dialog during the first send.
- Clear messages differently for stream, controlled, and internally managed modes.
- Rename a newly created dialog when the caller supplied a title.
- Preserve optimistic rows and playbook metadata when a new dialog starts with a prompt.

The module deliberately leaves transport details to callbacks supplied by the chat engine. This keeps dialog lifecycle behavior independent of NATS, SSE, or another concrete chat transport.

## Architectural Overview

```mermaid
flowchart LR
    Host["Chat Host"] --> Engine["Chat Engine"]
    Engine --> CreateHook["useDialogCreate"]
    Engine --> NewHook["useNewDialog"]
    CreateHook --> Backend["Dialog History Backend"]
    NewHook --> Store["Chat Thread Store"]
    NewHook --> Stream["Stream Controller"]
    NewHook --> Send["Send or Publish Callback"]
    Backend --> Selection["Open Dialog Selection"]
    Store --> Thread["Active Thread"]
    Stream --> Thread
    Send --> Thread
```

`useDialogCreate` owns the narrow asynchronous boundary between a create request and the resulting open dialog. `useNewDialog` owns the higher-level command semantics around that boundary: draft creation, clearing, naming, first-message sending, and transport-specific behavior.

## Core Components

### `DialogCreate`

`DialogCreate` describes one create operation:

| Field | Type | Meaning |
| --- | --- | --- |
| `from` | `string \| null` | Dialog that was visible when creation began. |
| `greets` | `boolean` | Whether the assistant greets first, as requested by a launcher intent. |
| `opened` | `Promise<string \| null>` | Resolves to the new dialog identifier or `null` when creation failed. |

The `from` and `greets` fields are captured together as `DialogCreateStart`. Capturing the starting dialog is important because a user can initiate another new-chat action while the first backend request is still pending.

### `UseDialogCreateResult`

`useDialogCreate` returns three values:

| Value | Purpose |
| --- | --- |
| `creating` | React state containing the newest create start while it is running. |
| `dialogCreateRef` | A mutable reference to the create operation associated with a send. |
| `trackCreate` | Runs a caller-provided create function, opens the returned identifier, and resolves the identifier. |

`creating` is render-facing state. A host can use it to disable a second create action or show progress. `dialogCreateRef` is engine-facing mutable state: it remains available between renders so a send can retain the create operation it belongs to.

### `trackCreate`

`trackCreate(start, create, open)` performs the create-and-open transaction:

1. Stores `start` in `creating`.
2. Calls the asynchronous `create` callback.
3. Reads the returned `dialogId`.
4. Calls `open(dialogId)` immediately after creation succeeds.
5. Resolves with the identifier.
6. Logs the failure and resolves with `null` if creation throws.
7. Clears `creating` only if the completed operation is still the newest operation.
8. Clears `dialogCreateRef` after a failed operation, but only if the reference still points to that operation.

The operation is intentionally represented by a promise at the moment it is tracked. This allows a send started during creation to await the exact dialog it belongs to.

## New Dialog Command Contract

`useNewDialog` returns `NewDialogCommands`:

| Command | Return value | Behavior |
| --- | --- | --- |
| `clearMessages()` | `void` | Clears the current thread, empties a controlled stream thread, or moves an unmanaged stream to a draft. |
| `startNewDialog(start?)` | `Promise<string \| null>` | Starts a draft or creates and opens a dialog, optionally naming it and sending its first prompt. |

The optional `ChatNewDialogOptions` value can contain a `prompt`, `title`, `intent`, and `playbook`. The hook treats these fields as lifecycle signals rather than presentation data.

## Transport And Ownership Modes

Dialog Lifecycle distinguishes two transport families and two selection ownership models.

### Stream Transport

For a stream transport, every new dialog starts as a draft. The server mints the dialog identifier when the first turn is sent. Consequently, `startNewDialog` performs the draft transition and returns `null` rather than a server identifier.

A draft has a special thread key. The first prompt is sent after the draft becomes active, so it cannot be written into the previous dialog's thread. The engine later associates the server-created identifier with the draft through its normal stream handling.

### Non-Stream Transport

For a non-stream transport, a new dialog is created through the history backend. The hook then opens the returned identifier and can perform follow-up work:

- Rename the dialog when `title` is present and `renameDialog` is available.
- Push an optimistic user row when `prompt` is present.
- Publish the prompt into the newly created dialog.
- Attach the playbook reference to the optimistic row and publish options.

If the history backend cannot create dialogs, or another creation is already running, the command returns `null` and does not start a second operation.

### Controlled Selection

When `isControlled` is true, the host owns which dialog is open. New-dialog commands do not change the host's selection. In particular, `startDraft` returns without changing the thread, and the hook does not attempt to create an internally selected dialog.

This guard prevents the engine from racing the host's source of truth.

## Dialog Creation Flow

```mermaid
flowchart TD
    Start["Start New Dialog"] --> Transport{{"Stream Transport?"}}
    Transport -->|"yes"| Controlled{{"Selection Controlled?"}}
    Controlled -->|"yes"| Ignore["Leave Host Selection Unchanged"]
    Controlled -->|"no"| Draft["Empty Draft Stream Thread"]
    Draft --> OpenDraft["Open Null Dialog"]
    OpenDraft --> PromptDraft{{"Initial Prompt?"}}
    PromptDraft -->|"yes"| SendDraft["Send Prompt Into Draft"]
    PromptDraft -->|"no"| DraftDone["Draft Ready"]
    SendDraft --> DraftDone
    Transport -->|"no"| Creating{{"Create Already Running?"}}
    Creating -->|"yes"| CreateDone["Return Null"]
    Creating -->|"no"| Backend["Create Dialog"]
    Backend --> Created{{"Created?"}}
    Created -->|"no"| CreateDone
    Created -->|"yes"| Open["Open New Dialog"]
    Open --> Rename{{"Title And Rename Support?"}}
    Rename -->|"yes"| RenameDialog["Rename Dialog"]
    Rename -->|"no"| Initial{{"Initial Prompt?"}}
    RenameDialog --> Initial
    Initial -->|"yes"| Optimistic["Push Optimistic User Row"]
    Initial -->|"no"| Complete["Return Dialog Id"]
    Optimistic --> Publish["Publish Prompt Into New Dialog"]
    Publish --> Complete
```

The stream path does not call `createAndOpen`. The non-stream path does not use the draft sentinel for a prompt-bearing dialog; it obtains a real identifier before publishing.

## Create-and-Open Concurrency

The create hook uses both React state and a mutable reference because they serve different timing requirements.

```mermaid
sequenceDiagram
    participant Caller
    participant Hook as useDialogCreate
    participant Backend as Create Callback
    participant Engine as Open Callback
    participant Ref as dialogCreateRef

    Caller->>Hook: trackCreate(start, create, open)
    Hook->>Hook: Set creating to start
    Hook->>Backend: create()
    Hook->>Ref: Store tracked operation
    Backend-->>Hook: dialog id
    Hook->>Engine: open(dialog id)
    Engine-->>Hook: Selection changes
    Hook->>Hook: Clear matching creating state
    Hook-->>Caller: Resolve dialog id
```

The identity checks in the cleanup paths are essential:

- If a second create begins before the first finishes, the first completion must not clear the second operation's `creating` state.
- If a failed operation finishes after a newer operation replaces the reference, the old failure must not clear the newer operation.
- A successful open leaves the tracked reference available until the engine changes the active dialog and clears it as part of that transition.

## Draft Thread Semantics

A stream draft is not merely an empty dialog. It is a boundary between the thread being left and the first send in the new conversation.

When a draft starts, `emptyStreamThread`:

1. Aborts the current stream.
2. Flushes the thread store.
3. Restarts the store under the draft key.

If a current dialog exists, the hook then optionally holds the draft for the initial prompt, opens the `null` dialog selection, clears the current dialog reference, and updates the dialog key reference before sending. The key reference is updated synchronously so the send callback observes the draft even before React renders the new selection.

```mermaid
flowchart TD
    Current["Current Stream Thread"] --> Abort["Abort Current Stream"]
    Abort --> Flush["Flush Store"]
    Flush --> Restart["Restart Under Draft Key"]
    Restart --> Prompt{{"Prompt Supplied?"}}
    Prompt -->|"yes"| Hold["Hold Draft"]
    Prompt -->|"no"| Select["Select Null Dialog"]
    Hold --> Select
    Select --> Repoint["Repoint Current Dialog And Key Refs"]
    Repoint --> Send["Send First Prompt"]
```

The result is that an in-flight turn remains associated with the thread being left, while the new prompt is associated with the draft thread.

## Clearing Messages

`clearMessages` selects one of three behaviors:

| Mode | Behavior |
| --- | --- |
| Non-stream | Mutates the active stored thread by calling its `clearThread` operation. |
| Controlled stream | Aborts the stream, flushes the active thread, and restarts that same key. |
| Uncontrolled stream | Starts a new draft, which also aborts the old stream and moves selection to `null`. |

This distinction prevents a controlled host from having its selection silently changed, while preserving the stream invariant that clearing an active conversation also stops output still being produced for it.

## Initial Prompt And Playbooks

A prompt-bearing new dialog is handled differently from an empty new dialog:

- A stream draft sends the prompt through `sendTurn` after the draft is active.
- A non-stream dialog pushes an optimistic row into the new thread before publishing.
- The playbook reference is stored on the optimistic row as `playbookCommand`.
- The playbook object is included in the send or publish options through the local `withPlaybook` helper.

The helper returns an empty options object when no playbook is supplied. This keeps the callback contract free of an undefined `playbook` property while preserving the complete playbook request when one exists.

## Naming Behavior

Naming is intentionally performed after creation and opening. This ensures a dialog exists before the rename operation is attempted and avoids exposing an unnamed dialog longer than necessary in the managed list.

If renaming fails, the hook logs the error but still completes the new-dialog command with the dialog identifier. Naming is therefore best-effort and does not discard an otherwise usable conversation.

The hook also avoids creating a server dialog for a no-op request. In non-stream mode, when `prompt`, `title`, and `intent` are all absent, it opens the null selection and returns `null`. This represents an empty new-chat state rather than a persisted dialog.

## Error And Cancellation Semantics

Dialog Lifecycle uses nullable identifiers instead of throwing lifecycle errors to its callers:

- `useDialogCreate` catches create failures, logs them, and resolves `opened` to `null`.
- `startNewDialog` returns `null` when creation is unavailable, already in progress, refused, or not needed.
- Rename failures do not invalidate a successfully created dialog.
- A stream reset aborts the old stream before the new draft thread is exposed.

The hooks do not retry creation, rename, or publish operations. Retry policy belongs to the chat engine, history backend, or transport supplied by the host.

## Integration Contracts

The surrounding chat engine supplies the following collaborators to `useNewDialog`:

| Collaborator | Lifecycle role |
| --- | --- |
| `ChatThreadStore` | Flushes, restarts, mutates, and adds optimistic rows to keyed threads. |
| `ChatHistoryBackend` | Creates dialogs and optionally renames them. |
| `openDialog` | Changes the active dialog selection. |
| `createAndOpen` | Bridges dialog creation tracking with the engine's selection logic. |
| `abortStream` | Stops output associated with the thread being left. |
| `sendTurn` | Sends the first prompt for a stream draft. |
| `publishInto` | Publishes a prompt into a known non-stream dialog. |
| `holdDraft` | Protects a draft thread while its initial send is being prepared. |
| `keyOf` | Maps a dialog identifier, including `null`, to a thread-store key. |

These callbacks are deliberately injected. Dialog Lifecycle can decide *when* a transition occurs without knowing *how* a transport creates, publishes, aborts, or persists a dialog.

## Invariants For Maintainers

When changing this module, preserve these invariants:

1. A successful create opens the returned identifier before the create promise resolves.
2. A failed create resolves to `null` and does not leave a failed operation in `dialogCreateRef`.
3. An older create cannot clear state belonging to a newer create.
4. A second non-stream create is not started while `isCreating` is true.
5. A stream new-dialog command uses a draft rather than attempting a separate backend create.
6. A first prompt never lands in the thread being left.
7. Controlled selection is never changed by an internal new-dialog command.
8. A rename failure does not turn a created dialog into a failed creation.
9. Optimistic prompt rows use the same thread key that receives the subsequent publish.
10. Playbook metadata is preserved across the optimistic row and the publish callback.

## Source References

- [`use-dialog-create.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/engine/use-dialog-create.ts)
- [`use-new-dialog.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/engine/use-new-dialog.ts)

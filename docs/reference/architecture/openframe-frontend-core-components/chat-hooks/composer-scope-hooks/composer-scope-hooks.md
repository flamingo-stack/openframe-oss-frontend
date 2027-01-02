# Composer Scope Hooks

## Overview

The Composer Scope Hooks module defines the lifecycle boundary for a chat composer. It decides whether text and staged context belong to the conversation currently visible on screen, whether a draft should follow a dialog being created, and when the composer must be reset.

The module is implemented in the OpenFrame Frontend Core library and is consumed by this repository's web application through the library artifact. Its central hook, `useComposerScope`, combines conversation identity, creation state, naming state, draft emptiness, and staged attachments or context into a small render-time state machine.

The module protects against two classes of state leakage:

- A draft from one conversation appearing in another conversation.
- A draft being discarded while a new dialog is being created from the current composer.

## Source And Ownership

The implementation is defined by the following verified library source:

- [`use-composer-scope.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-composer-scope.ts) in OpenFrame Frontend Core.

The module belongs to the chat hooks area of the library. It is a state-coordination utility rather than a visual component: the host composer supplies the surrounding state and uses the returned key, move, callback, and ref to control rendering and navigation behavior.

## Responsibilities

The Composer Scope Hooks module is responsible for:

1. Tracking the dialog identity to which the visible composer belongs.
2. Distinguishing a normal conversation switch from a new-chat send that names a dialog.
3. Preserving a draft when a dialog is created from the composer and the creation flow permits preservation.
4. Resetting draft state immediately when the user leaves the composer scope.
5. Including staged context in the definition of a non-empty composer.
6. Exposing a stable numeric key so a host can remount the composer without painting one frame of stale content.
7. Providing a ref containing the latest composer key for callbacks that outlive the render that created them.
8. Deferring the `onDialogCreated` notification until after the render that displays the created dialog has committed.

It does not send messages, create dialogs, upload files, or perform navigation itself. Those operations remain the responsibility of the host application.

## Architecture Overview

The module has a pure transition function at its center and a React hook around it. The transition function determines the semantic move; the hook applies the move to React state and exposes integration points to the host.

```mermaid
flowchart LR
    Host["Chat host"] --> Inputs["Composer surroundings"]
    Inputs --> Transition["nextComposerScope"]
    ScopeState["Stored ComposerScope"] --> Transition
    Transition --> Decision["Scope and move"]
    Decision --> HookState["React hook state"]
    HookState --> Result["UseComposerScopeResult"]
    Result --> Composer["Composer instance"]
    Result --> HostEffects["Host callbacks and reset state"]
```

### Component Roles

| Component | Role |
| --- | --- |
| `ComposerScope` | Stores the dialog identity and any active dialog-creation origin. |
| `ComposerSurroundings` | Describes what the current render knows about the dialog, creation flow, naming flow, and emptiness. |
| `nextComposerScope` | Purely calculates the next scope and classifies a change as `named`, `created`, `left`, or no move. |
| `UseComposerScopeOptions` | Hook inputs, including staged context and the optional post-creation callback. |
| `UseComposerScopeResult` | Hook outputs used to remount the composer, reset caller state, and observe draft changes. |
| `useComposerScope` | Maintains React state, applies transition results during render, and schedules the post-commit callback. |

## Data Model

### `ComposerScope`

`ComposerScope` is the hook's persistent ownership record:

- `dialogId`: the dialog currently associated with the composer, or `null` for the new-chat surface.
- `creating`: either `null` or an object containing:
  - `from`: the dialog identity from which creation began.
  - `keepsDraft`: whether the draft is allowed to follow the creation flow.

A creation record is established when the render first reports `isCreatingDialog`. It remains available until the creation flow ends or the scope changes.

### `ComposerSurroundings`

`ComposerSurroundings` is the input to `nextComposerScope`:

- `dialogId`: current visible dialog identity.
- `isCreatingDialog`: whether a dialog creation flow is active.
- `isNaming`: whether a send from the new-chat surface is naming the conversation whose identity is arriving.
- `isEmpty`: whether there is no unsent composer content, including staged context as interpreted by the hook.

### Move Classification

`nextComposerScope` returns one of three moves when the dialog identity changes:

- `named`: a new-chat surface changed from `null` to a dialog ID while `isNaming` was true.
- `created`: a created dialog opened and the originating composer was eligible to keep its draft.
- `left`: the composer moved to another scope without either preservation exception.

It returns `null` when the scope did not semantically move. A change in creation status alone can update the stored scope while still producing no move.

## State Machine

```mermaid
stateDiagram-v2
    [*] --> NewChat
    NewChat --> Naming: dialog ID arrives and naming is active
    Naming --> InDialog: named
    NewChat --> Creating: creation starts
    InDialog --> Creating: creation starts
    Creating --> InDialog: created dialog opens and draft is kept
    Creating --> NewChat: scope changes without preservation
    InDialog --> InDialog: same dialog remains visible
    NewChat --> NewChat: no scope change
```

The `left` move is the reset path to a fresh composer state. The `named` and `created` moves preserve the composer contents, although the host can use the move value to reset or update related state as needed.

## Transition Algorithm

The transition function follows this order:

1. Read the stored `creating` record.
2. Compare the stored `dialogId` with the current `dialogId`.
3. If neither the identity nor the creation-status parity changed, return the original scope object and `null`.
4. If creation is active, reuse the existing creation record or begin one with the current identity and a `keepsDraft` decision.
5. Store the current identity and either the creation record or `null`.
6. If the identity did not change, return the updated scope and `null`.
7. If the new identity is non-null, `isNaming` is true, and the previous identity was `null`, classify the move as `named`.
8. Otherwise, classify it as `created` only when:
   - The new identity is non-null.
   - The current render is no longer creating a dialog.
   - The creation record allowed the draft to be kept.
   - The creation began from the previously stored identity.
9. Classify all other identity changes as `left`.

```mermaid
flowchart TD
    Start["Receive stored scope and current surroundings"] --> Same["Identity and creation parity unchanged?"]
    Same -->|"Yes"| NoMove["Return same scope and no move"]
    Same -->|"No"| Begin["Reuse or begin creation record"]
    Begin --> Store["Store current dialog identity and creation state"]
    Store --> Identity["Dialog identity changed?"]
    Identity -->|"No"| ScopeOnly["Return updated scope and no move"]
    Identity -->|"Yes"| Naming["New identity, naming active, previous identity null?"]
    Naming -->|"Yes"| Named["Return named"]
    Naming -->|"No"| Created["Created dialog opened with draft preservation?"]
    Created -->|"Yes"| CreatedMove["Return created"]
    Created -->|"No"| Left["Return left"]
```

## Draft Preservation Rules

The hook treats the composer as empty only when both conditions are true:

- The draft text is empty after trimming.
- No context chips or files are staged.

This means staged context prevents the hook from treating the composer as empty, even if the text input contains only whitespace. That distinction matters when creation begins from an open dialog: an empty composer can be carried into a created dialog, while a non-empty composer is treated as belonging to its original dialog and is not implicitly transferred.

The creation record starts with `keepsDraft` set to true when at least one of the following is true:

- The identity changes while creation begins.
- Creation begins from the new-chat surface, where the origin identity is `null`.
- The composer is empty, including the staged-context check.

When none of those conditions applies, the draft is not eligible for automatic transfer.

## Hook Lifecycle

```mermaid
sequenceDiagram
    participant Host as Chat Host
    participant Hook as useComposerScope
    participant Transition as nextComposerScope
    participant Composer as Composer
    participant Effect as Post Commit Effect

    Host->>Hook: Render with dialog and creation inputs
    Hook->>Transition: Evaluate stored scope and surroundings
    Transition-->>Hook: Return next scope and move
    Hook->>Hook: Apply scope and reset decisions during render
    Hook-->>Host: Return key, ref, move, and draft callback
    Host->>Composer: Render with composerKey
    Composer-->>Hook: Report draft text changes
    Hook->>Hook: Track whether draft is empty
    Hook->>Effect: Schedule created-dialog notification
    Effect-->>Host: Invoke onDialogCreated after commit
```

The post-commit timing is intentional. A host commonly navigates or changes surrounding identity in response to `onDialogCreated`; notifying during render could cause that side effect while the new dialog is still being rendered. The callback is keyed by the created dialog ID, so changing the callback function identity does not cause the same dialog to be reported again.

## `useComposerScope` API

### Inputs

| Input | Type | Description |
| --- | --- | --- |
| `dialogId` | `string \| null` | Current dialog identity, or `null` for new chat. |
| `isCreatingDialog` | `boolean` | Indicates that a dialog creation flow is active. |
| `isNaming` | `boolean` | Indicates that a new-chat send is assigning the arriving dialog identity. |
| `hasStaged` | `boolean` | Indicates that context chips or files are staged. |
| `onDialogCreated` | `(dialogId: string) => void` optional | Receives the created dialog ID after the corresponding render commits. |

### Outputs

| Output | Type | Description |
| --- | --- | --- |
| `composerKey` | `number` | Starts at `0` and increments on `left`. Pass it as the host composer's React key when a full reset is required. |
| `composerKeyRef` | `RefObject<number>` | Tracks the latest composer key for callbacks that outlive their render. |
| `move` | `ComposerMove \| null` | Move detected for the current render: `named`, `created`, `left`, or `null`. |
| `onDraftChange` | `(value: string) => void` | Records whether the text draft is empty after trimming. |

## Reset And Remount Behavior

When `move` is `left`, the hook performs two reset actions during render:

1. It marks the draft as empty for subsequent scope decisions.
2. It increments `composerKey`.

The key is designed for a React `key` prop because a key change causes the composer instance to be remounted in the commit that shows the new conversation. The implementation deliberately avoids relying only on an effect: an effect would allow one frame in which the new conversation displays the old draft.

The hook does not increment the key for `named` or `created`. Those transitions are the explicit preservation cases. The host can still use the returned `move` to reset other conversation-specific state.

## Integration Flow

```mermaid
flowchart TD
    Inputs["Dialog ID, creation state, naming state"] --> ScopeHook["useComposerScope"]
    Draft["Draft text changes"] --> DraftHandler["onDraftChange"]
    Staged["Staged files or context"] --> ScopeHook
    DraftHandler --> ScopeHook
    ScopeHook --> Key["composerKey"]
    ScopeHook --> Ref["composerKeyRef"]
    ScopeHook --> Move["move"]
    Key --> Instance["Keyed composer instance"]
    Ref --> Async["Long-lived callback"]
    Move --> LocalReset["Host-owned related state"]
    ScopeHook --> CreatedEffect["Post-commit created callback"]
    CreatedEffect --> Navigation["Host-owned navigation or identity update"]
```

A typical host integration should:

1. Pass the currently visible dialog identity and lifecycle flags to `useComposerScope`.
2. Pass `hasStaged` as true whenever staged context is part of the unsent composer payload.
3. Call `onDraftChange` for every draft text update.
4. Use `composerKey` as the key for the stateful composer subtree.
5. Use `move` to reset host-owned state that is not inside the keyed composer.
6. Use `onDialogCreated` for post-commit navigation or synchronization, not for render-time decisions.
7. Read `composerKeyRef` in asynchronous or externally retained callbacks that must know the current key.

## Behavioral Scenarios

### New Chat Becomes A Named Dialog

Initial state has `dialogId: null`. A send begins naming the conversation, and a later render supplies a non-null dialog ID with `isNaming: true`. The transition is `named`. The draft is preserved, and the created-dialog callback is scheduled after commit.

### Dialog Created From New Chat

Creation begins with `dialogId: null`. Because the origin is the new-chat surface, the creation record allows the draft to follow the newly created dialog. When the created dialog opens and creation ends, the transition is `created` and the key does not change.

### Dialog Created From An Empty Existing Dialog

Creation begins from an existing dialog while the composer has no text and no staged context. The creation record permits preservation. When the new dialog opens, the transition is `created`.

### Dialog Created From A Non-Empty Existing Dialog

Creation begins from an existing dialog with draft text or staged context. The creation record does not permit automatic preservation. When the new dialog opens, the transition is `left`; the hook clears its empty-state tracking and increments `composerKey`.

### Navigation To Another Existing Dialog

The visible identity changes outside the naming and creation-preservation cases. The transition is `left`, which remounts the keyed composer and prevents the previous conversation's draft from appearing in the new one.

### Creation State Changes Without Identity Change

The creation flag can change while the dialog identity remains the same. The stored scope is updated, but the move remains `null`; a dialog identity switch is required for `named`, `created`, or `left`.

## React And State-Management Considerations

- `nextComposerScope` is pure and returns the original scope object when no relevant state changed. This preserves referential stability for the no-op path.
- `useComposerScope` follows React's documented render-time state adjustment pattern: it compares the current render's inputs with stored state and updates state when the render already determines the reset or scope transition.
- The `onDialogCreated` function is stored in a ref so the effect can call the latest host callback without making callback identity part of the notification trigger.
- `createdDialogId` is separate from `ComposerScope` because it represents a one-time post-commit notification, not ongoing scope ownership.
- `onDraftChange` is memoized with `useCallback` and only stores the trimmed-empty status, not the complete draft text. The composer remains the owner of its actual text value.

## Failure Modes And Guardrails

| Situation | Result | Reason |
| --- | --- | --- |
| Text contains only whitespace | Treated as empty | `onDraftChange` uses `value.trim() === ''`. |
| Files or context are staged with no text | Treated as non-empty | `hasStaged` participates in `isEmpty`. |
| New dialog opens without a qualifying creation record | `left` | Prevents accidental draft transfer. |
| Host callback changes identity after creation | No duplicate notification | Effect is keyed by the created dialog ID. |
| Host needs the current key in an asynchronous callback | Read `composerKeyRef.current` | The ref is updated after the key changes. |
| Host performs navigation during render | Not provided by the hook | Navigation belongs in the post-commit callback or host effects. |

## Testing Guidance

Tests for this module should exercise the pure transition function and the hook separately.

### Transition Tests

Cover at least these input classes:

- No identity or creation-status change returns the same scope object and `null`.
- `null` to an ID with `isNaming` produces `named`.
- New-chat creation followed by a created dialog produces `created`.
- Empty existing-dialog creation followed by a created dialog produces `created`.
- Non-empty existing-dialog creation followed by a created dialog produces `left`.
- Direct navigation from one dialog ID to another produces `left`.
- Creation-status-only changes produce no move.
- A staged context item makes an otherwise blank composer non-empty through the hook's input calculation.

### Hook Tests

Verify that:

- `composerKey` increments only after a `left` transition.
- `onDraftChange` treats whitespace-only values as empty.
- `hasStaged` prevents an empty-text composer from being considered empty.
- `composerKeyRef.current` eventually reflects the latest `composerKey`.
- `onDialogCreated` runs after the created-dialog render commits.
- Replacing `onDialogCreated` does not re-notify for the same created dialog ID.
- The returned `move` is available during the render that detects the transition, allowing the host to reset related state without waiting for an effect.

## Operational Boundaries

The Composer Scope Hooks module is intentionally narrow. It does not define:

- The storage model for draft text.
- The transport used to send a message.
- The dialog creation API.
- The representation or upload lifecycle of attachments.
- The visual layout of the composer.
- The navigation routes used by a host application.

Those concerns can use the hook's lifecycle signals, but they should remain outside the module so scope ownership stays deterministic and reusable.

## Summary

Composer Scope Hooks gives the chat host a deterministic ownership model for unsent composer state. `nextComposerScope` classifies identity changes, `useComposerScope` turns a `left` move into an immediate keyed remount, and the `named` and `created` exceptions preserve content only when the transition proves that the content belongs to the destination conversation. Staged context is treated as unsent content, and created-dialog notification is deferred until after commit to keep navigation and side effects out of render.

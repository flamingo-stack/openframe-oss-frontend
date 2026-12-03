# Chat Mingo Chat Modals

The Chat Mingo Chat Modals module provides the confirmation and editing dialogs used to manage Mingo chat dialogs. It contains focused modals for renaming, archiving, and restoring a chat, plus a composite component that mounts all three and connects them to the selected dialog targets.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend. The source file is available in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/mingo-chat-modals.tsx).

## Purpose And Scope

Chat Mingo Chat Modals separates dialog presentation from chat-list or chat-manager behavior. The module is responsible for:

- Presenting a rename form for a selected chat.
- Validating that a renamed chat has non-whitespace content before saving.
- Presenting archive and unarchive confirmation actions.
- Translating nullable dialog targets into modal open states.
- Returning user intent through callbacks rather than performing persistence itself.
- Keeping the three dialog-action modals mounted together through `ChatDialogModals`.

The module does not fetch dialogs, mutate server state, update a chat list, or decide which dialog is selected. Those responsibilities remain with the caller and, typically, the chat dialog manager.

## Module Architecture

The module has a small presentation layer with three leaf modals and one orchestration component. All components use the shared `ModalV2` primitives and shared button and label components from the frontend core library.

```mermaid
flowchart TD
    Caller["Mingo Chat Surface"] --> Composite["ChatDialogModals"]
    Composite --> Rename["RenameChatModal"]
    Composite --> Archive["ArchiveChatModal"]
    Composite --> Unarchive["UnarchiveChatModal"]
    Rename --> Modal["ModalV2 Primitives"]
    Archive --> Modal
    Unarchive --> Modal
    Rename --> Controls["Button and Label"]
    Archive --> Controls
    Unarchive --> Controls
    Composite --> Manager["Chat Dialog Manager"]
```

`ChatDialogModals` is the integration boundary. Each target is represented by a `DialogItem` or `null`; a non-null value opens its corresponding leaf modal. The leaf modals know only about display state and callbacks, which makes them usable independently when a caller does not need the composite.

## Component Inventory

| Component | Role | Main Inputs | User Output |
| --- | --- | --- | --- |
| `RenameChatModal` | Edits a chat title | `isOpen`, `initialName`, `onClose`, `onSave` | A trimmed name through `onSave` |
| `ArchiveChatModal` | Confirms hiding a current chat | `isOpen`, `onClose`, `onConfirm` | Archive intent through `onConfirm` |
| `UnarchiveChatModal` | Confirms restoring an archived chat | `isOpen`, `onClose`, `onConfirm` | Restore intent through `onConfirm` |
| `ChatDialogModals` | Mounts and wires all three modals | Nullable dialog targets and target setters | Close, rename, archive, and restore callbacks |

## Rename Chat Modal

`RenameChatModal` is a controlled visibility component with local input state. Its `initialName` seeds the input whenever the modal opens or when the selected target changes while the component remains mounted.

### Input Behavior

The modal uses the following behavior:

1. `name` is initialized from `initialName`.
2. The component tracks the last `{ isOpen, initialName }` pair in `seededWith`.
3. When either value changes, the component updates the seed record.
4. If the modal is open for the new pair, the input is reseeded with `initialName`.
5. `canSave` is true only when `name.trim()` is non-empty.
6. Pressing Enter invokes the same save path as the Save button.
7. Save emits `name.trim()` and does nothing when the trimmed value is empty.

The reseeding logic intentionally runs during rendering rather than in an effect. Because the modal can remain mounted while closed, an effect could briefly display the previous chat title during the opening frame. The render-time guard keeps the input synchronized before that frame is presented.

### Rename Interaction Flow

```mermaid
sequenceDiagram
    participant User
    participant Rename as RenameChatModal
    participant Caller as Chat Surface
    User->>Rename: Open for selected dialog
    Rename->>Rename: Seed input from initialName
    User->>Rename: Edit chat name
    Rename->>Rename: Compute trimmed name and canSave
    User->>Rename: Press Save or Enter
    Rename->>Caller: onSave(trimmedName)
    Caller->>Rename: Set target to null
    Rename-->>User: Modal closes
```

The modal does not close itself after saving. The parent decides whether the operation succeeded and then clears the target or otherwise changes `isOpen`.

## Archive Chat Modal

`ArchiveChatModal` is a confirmation-only modal. It displays the message that the chat will be hidden from current chats and exposes two actions:

- `Cancel` calls `onClose`.
- `Archive Chat` calls `onConfirm`.

The destructive visual treatment is supplied by the button variant `destructive`. The component does not itself remove the chat from a list or call an archive API.

```mermaid
flowchart TD
    ArchiveOpen["Archive target is non-null"] --> ArchiveModal["ArchiveChatModal opens"]
    ArchiveModal --> Cancel["User selects Cancel"]
    ArchiveModal --> Confirm["User selects Archive Chat"]
    Cancel --> Close["onClose"]
    Confirm --> ArchiveIntent["onConfirm"]
    ArchiveIntent --> Parent["Parent performs archive operation"]
    Parent --> Close
```

## Unarchive Chat Modal

`UnarchiveChatModal` mirrors the archive modal for the restore path. It explains that the chat will move back to current chats and exposes:

- `Cancel`, which calls `onClose`.
- `Unarchive Chat`, which calls `onConfirm`.

The confirmation button uses the accent variant because restoring a chat is a non-destructive action in this UI. As with archiving, the component reports intent only; the caller owns the actual restore operation and target cleanup.

## Composite Dialog Modals

`ChatDialogModals` coordinates the three modal instances without introducing an additional modal state machine. Its props contain one nullable target and one setter for each action:

- `renameTarget` and `setRenameTarget`.
- `archiveTarget` and `setArchiveTarget`.
- `restoreTarget` and `setRestoreTarget`.

A target's nullability is the open-state contract:

- `target != null` means the corresponding modal is open.
- `target == null` means the corresponding modal is closed.

For renaming, the target title is passed as `initialName`. For all three actions, closing the modal clears the relevant target by calling its setter with `null`. Confirmation callbacks are passed through unchanged, allowing the parent to retain ownership of the operation.

```mermaid
flowchart LR
    RenameTarget["renameTarget"] --> RenameOpen["isOpen = target exists"]
    ArchiveTarget["archiveTarget"] --> ArchiveOpen["isOpen = target exists"]
    RestoreTarget["restoreTarget"] --> RestoreOpen["isOpen = target exists"]
    RenameOpen --> RenameModal["RenameChatModal"]
    ArchiveOpen --> ArchiveModal["ArchiveChatModal"]
    RestoreOpen --> RestoreModal["UnarchiveChatModal"]
    RenameModal --> RenameClose["setRenameTarget(null)"]
    ArchiveModal --> ArchiveClose["setArchiveTarget(null)"]
    RestoreModal --> RestoreClose["setRestoreTarget(null)"]
```

### Composite Data Flow

```mermaid
sequenceDiagram
    participant Manager as Chat Dialog Manager
    participant Composite as ChatDialogModals
    participant Modal as Selected Modal
    participant Operation as Parent Operation
    Manager->>Composite: Set one nullable action target
    Composite->>Modal: Set isOpen and target-derived props
    Modal-->>Manager: User closes or confirms
    alt User closes
        Composite->>Manager: Set action target to null
    else User confirms
        Modal->>Operation: Invoke confirmation callback
        Operation->>Manager: Complete operation and clear target
    end
```

The composite can render all three components at once because each modal has independent visibility. In normal use, the caller selects one action target at a time, but the component itself does not enforce mutual exclusion.

## Props And Callback Contracts

### `RenameChatModalProps`

- `isOpen: boolean` controls visibility.
- `initialName?: string` supplies the current title and defaults to an empty string.
- `onClose: () => void` handles cancellation or modal dismissal.
- `onSave: (name: string) => void` receives a non-empty, trimmed title.

The component guarantees trimming at the callback boundary. It does not impose a maximum length or perform asynchronous validation.

### `ArchiveChatModalProps`

- `isOpen: boolean` controls visibility.
- `onClose: () => void` handles cancellation or dismissal.
- `onConfirm: () => void` reports archive intent.

### `UnarchiveChatModalProps`

- `isOpen: boolean` controls visibility.
- `onClose: () => void` handles cancellation or dismissal.
- `onConfirm: () => void` reports restore intent.

### `ChatDialogModalsProps`

The composite adds target identity and target lifecycle management to the leaf-modal contracts. `DialogItem` supplies the rename title through `renameTarget?.title`; the other target objects are used as existence markers and are not otherwise inspected by this file.

## Dependencies And Ownership

The module is part of the frontend core artifact rather than a local implementation in the application repository. In the OpenFrame OSS Frontend dependency graph, the artifact is consumed as `@flamingo-stack/openframe-frontend-core` at the pinned preview version recorded by the repository ecosystem metadata.

```mermaid
flowchart TD
    App["OpenFrame OSS Frontend"] --> Core["openframe-frontend-core"]
    Core --> Modals["Chat Mingo Chat Modals"]
    Modals --> DialogType["DialogItem type"]
    Modals --> ModalPrimitives["ModalV2"]
    Modals --> Button["Button"]
    Modals --> Label["Label"]
    App --> Manager["useChatDialogManager integration"]
    Manager --> Modals
```

The source file imports the following direct implementation dependencies:

- React `useState` for rename input and seed tracking.
- `Button` for cancel, save, archive, and unarchive actions.
- `Label` for the rename field caption.
- `ModalV2`, `ModalV2Header`, `ModalV2Title`, and `ModalV2Footer` for modal structure.
- `DialogItem` for the composite's target type.

The module also relies on the caller to provide the dialog manager behavior. The source documentation explicitly describes pairing `ChatDialogModals` with `useChatDialogManager`, which produces the matching target-and-callback shape.

## Layout And Accessibility Considerations

The modals share several presentation conventions:

- A medium breakpoint maximum width of `600px`.
- A footer whose two buttons share the available row equally through the `footerBtn` class.
- A visible modal title supplied through `ModalV2Title`.
- A labeled rename input connected with `htmlFor="rename-chat-input"` and a matching input `id`.
- Automatic focus on the rename input through `autoFocus`.
- Keyboard submission through the Enter key.
- A disabled Save button while the trimmed input is empty.

The archive and unarchive messages distinguish the resulting chat-list state, helping users understand that archiving hides a chat while unarchiving returns it to current chats.

## State And Lifecycle Notes

The module uses two different state ownership models:

- **Visibility and operation targets are parent-owned.** The composite derives `isOpen` from nullable targets and clears those targets through setters.
- **Rename text is local to the leaf modal.** The parent receives the final value only when Save is pressed.

Because the leaf modals are rendered continuously by the composite, closing a modal does not necessarily unmount it. The rename reseeding guard is therefore important when the user opens the modal for a different `DialogItem` or reopens it after changing the target.

No network calls, optimistic updates, error display, or notification behavior appear in this module. Those concerns belong to the callback implementations supplied by the consuming chat surface.

## Typical Integration Sequence

1. A chat list or action menu selects a `DialogItem` for rename, archive, or restore.
2. The parent stores that item in the corresponding nullable target.
3. `ChatDialogModals` derives the matching modal's `isOpen` value.
4. The user cancels, submits a new name, archives, or restores the chat.
5. The modal invokes the supplied callback.
6. The parent performs persistence and list updates.
7. The parent clears the target, causing the modal to close.

This sequence keeps modal UI deterministic and lets the surrounding chat feature decide how to handle success, failure, loading, and stale dialog data.

## Maintenance Guidance

When changing this module, preserve the following contracts:

- Keep confirmation and persistence separate; callbacks should continue to report intent rather than making data-layer assumptions.
- Preserve trimming and empty-name protection in the rename path.
- Keep rename state synchronized with both modal visibility and the selected dialog title.
- Clear the correct nullable target on each close action.
- Keep archive and unarchive semantics distinct in both copy and callback wiring.
- Update the shared button or modal primitives only in their owning modules; this module should consume those primitives rather than duplicate them.
- When changing the public prop shape, update the matching chat dialog manager integration.

## Source Reference

- [Chat Mingo Chat Modals source in the OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/mingo-chat-modals.tsx)

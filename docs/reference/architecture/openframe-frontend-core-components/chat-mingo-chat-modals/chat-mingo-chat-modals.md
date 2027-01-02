# Chat Mingo Chat Modals

The Chat Mingo Chat Modals module provides the confirmation and editing dialogs used for chat-level actions in the Mingo experience. It contains three focused modal components for renaming, archiving, and restoring a chat, plus a composite component that mounts and coordinates all three.

The implementation is supplied by the OpenFrame OSS Library and consumed by this frontend through the `@flamingo-stack/openframe-frontend-core` package. The documented source file is [mingo-chat-modals.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/mingo-chat-modals.tsx).

## Purpose and Scope

Chat Mingo Chat Modals standardizes the user interface for lifecycle actions on a chat dialog:

- **Rename** edits the current chat title and returns a trimmed, non-empty value.
- **Archive** confirms that a chat should be hidden from the current-chat list.
- **Unarchive** confirms that an archived chat should be returned to the current-chat list.
- **Chat Dialog Modals** composes the three dialogs and derives their open state from nullable target dialogs.

The module is intentionally presentation-oriented. It does not perform persistence, navigation, or network operations. Parent code owns the selected target, invokes the action callbacks, and updates chat state after confirmation.

## Module Architecture

```mermaid
flowchart TD
    Manager["Chat Dialog Manager"] --> Composite["Chat Dialog Modals"]
    Composite --> Rename["Rename Chat Modal"]
    Composite --> Archive["Archive Chat Modal"]
    Composite --> Unarchive["Unarchive Chat Modal"]
    Rename --> Modal["Modal V2 Primitives"]
    Archive --> Modal
    Unarchive --> Modal
    Rename --> Button["Button and Label Primitives"]
    Archive --> Button
    Unarchive --> Button
    Composite --> DialogItem["Dialog Item Target"]
    Rename --> RenameCallback["Trimmed Name Callback"]
    Archive --> ArchiveCallback["Archive Confirmation Callback"]
    Unarchive --> RestoreCallback["Restore Confirmation Callback"]
```

The module forms a thin boundary between chat-management state and reusable UI primitives:

1. A chat dialog manager or equivalent parent selects a target dialog.
2. `ChatDialogModals` converts each nullable target into an `isOpen` value.
3. The corresponding modal renders the action-specific content.
4. The modal calls a parent-owned callback when the user confirms.
5. The parent persists the action and clears the target to close the modal.

## Exported Components

### Rename Chat Modal

`RenameChatModal` presents a single-field form for changing a chat title.

#### Props

| Prop | Type | Description |
| --- | --- | --- |
| `isOpen` | `boolean` | Controls whether the modal is visible. |
| `initialName` | `string` or optional | Name used to seed the input whenever the modal opens. Defaults to an empty string. |
| `onClose` | `() => void` | Called when the modal requests closure, including cancellation. |
| `onSave` | `(name: string) => void` | Called with the trimmed name after a valid save. |

#### Behavior

- The input is controlled by local React state.
- The initial value is reseeded when the modal opens or when the selected dialog changes.
- Reseeding occurs during rendering rather than in an effect so a retained modal does not briefly display the previous chat name on the opening frame.
- Saving is enabled only when the trimmed input contains at least one character.
- Clicking **Save** calls `onSave` with `name.trim()`.
- Pressing **Enter** invokes the same save path.
- An empty or whitespace-only value cannot be submitted.
- Clicking **Cancel** delegates to `onClose` without saving.

### Archive Chat Modal

`ArchiveChatModal` presents a destructive confirmation for hiding a chat from the current-chat list.

#### Props

| Prop | Type | Description |
| --- | --- | --- |
| `isOpen` | `boolean` | Controls whether the modal is visible. |
| `onClose` | `() => void` | Called by cancellation or modal close behavior. |
| `onConfirm` | `() => void` | Called when **Archive Chat** is pressed. |

The modal does not archive the chat itself. Its confirmation callback is the handoff to the owning chat state or service layer.

### Unarchive Chat Modal

`UnarchiveChatModal` presents a confirmation for restoring a chat to the current-chat list.

#### Props

| Prop | Type | Description |
| --- | --- | --- |
| `isOpen` | `boolean` | Controls whether the modal is visible. |
| `onClose` | `() => void` | Called by cancellation or modal close behavior. |
| `onConfirm` | `() => void` | Called when **Unarchive Chat** is pressed. |

The restore action is deliberately separate from archive confirmation so the parent can apply different state transitions and feedback for each direction.

### Chat Dialog Modals

`ChatDialogModals` is the composition layer for all three action dialogs. Its props are designed to pair with `useChatDialogManager`.

#### Props

| Prop | Type | Description |
| --- | --- | --- |
| `renameTarget` | `DialogItem` or `null` | Dialog awaiting rename. A non-null value opens the rename modal. |
| `setRenameTarget` | `(dialog: DialogItem \| null) => void` | Clears or changes the rename target. |
| `onConfirmRename` | `(name: string) => void` | Parent-owned rename operation. |
| `archiveTarget` | `DialogItem` or `null` | Dialog awaiting archive. A non-null value opens the archive modal. |
| `setArchiveTarget` | `(dialog: DialogItem \| null) => void` | Clears or changes the archive target. |
| `onConfirmArchive` | `() => void` | Parent-owned archive operation. |
| `restoreTarget` | `DialogItem` or `null` | Dialog awaiting restore. A non-null value opens the unarchive modal. |
| `setRestoreTarget` | `(dialog: DialogItem \| null) => void` | Clears or changes the restore target. |
| `onConfirmRestore` | `() => void` | Parent-owned restore operation. |

Each target is converted to an open flag with a null check. The rename modal additionally receives `renameTarget.title` as `initialName` and receives a close handler that clears the target.

## Action And State Flow

```mermaid
sequenceDiagram
    participant User
    participant Parent as "Chat State Owner"
    participant Modals as "Chat Dialog Modals"
    participant Modal as "Action Modal"
    participant Service as "Chat Persistence Layer"

    User->>Parent: Selects rename, archive, or restore
    Parent->>Modals: Sets the corresponding target dialog
    Modals->>Modal: Sets isOpen to true
    Modal-->>User: Renders action-specific dialog
    User->>Modal: Confirms or cancels
    alt User cancels
        Modal->>Parent: Calls onClose through target setter
        Parent->>Modals: Clears the target dialog
        Modals->>Modal: Sets isOpen to false
    else User confirms rename
        Modal->>Parent: Calls onSave with trimmed name
        Parent->>Service: Persists renamed dialog
        Parent->>Modals: Clears or updates the target dialog
    else User confirms archive
        Modal->>Parent: Calls onConfirm
        Parent->>Service: Persists archived state
        Parent->>Modals: Clears the archive target
    else User confirms restore
        Modal->>Parent: Calls onConfirm
        Parent->>Service: Persists current-chat state
        Parent->>Modals: Clears the restore target
    end
```

## Rename Input Lifecycle

The rename modal is often kept mounted while its `isOpen` value changes. That detail drives its input synchronization strategy.

```mermaid
flowchart TD
    Open["Modal Opens or Target Changes"] --> Compare["Compare isOpen and initialName"]
    Compare -->|"Changed"| Reseed["Update Seed Marker"]
    Reseed -->|"Opening"| SetName["Set Input to initialName"]
    Reseed -->|"Closing"| Keep["Preserve Local Input"]
    Compare -->|"Unchanged"| Stable["Keep Current Input"]
    SetName --> Validate["Trim and Validate on Save"]
    Stable --> Validate
    Keep --> Closed["Modal Is Closed"]
    Validate -->|"Empty"| Disabled["Save Disabled"]
    Validate -->|"Non-empty"| Submit["Call onSave with Trimmed Name"]
```

This avoids an opening-frame mismatch when a user moves from one chat to another while the modal instance remains mounted. The local input is only reseeded for an opening or a changed `initialName`; closing does not need to overwrite the in-progress value.

## Shared Presentation Structure

All three dialogs use the same `ModalV2` structure:

1. `ModalV2` receives the visibility flag and close callback.
2. `ModalV2Header` contains a `ModalV2Title`.
3. The body contains either the rename field or explanatory confirmation text.
4. `ModalV2Footer` contains equally sized action buttons.

The module defines a shared `footerBtn` class string so both footer actions occupy equal width while retaining a compact minimum width. Each modal uses a maximum width of `600px` at the medium breakpoint.

| Modal | Title | Primary Action | Secondary Action | Primary Style |
| --- | --- | --- | --- | --- |
| Rename | `Rename Chat` | `Save` | `Cancel` | Accent |
| Archive | `Archive Chat` | `Archive Chat` | `Cancel` | Destructive |
| Unarchive | `Unarchive Chat` | `Unarchive Chat` | `Cancel` | Accent |

## Integration Contract

A parent integrating the composite should treat target state as the source of truth for visibility. The general contract is:

```typescript
const [renameTarget, setRenameTarget] = useState<DialogItem | null>(null);
const [archiveTarget, setArchiveTarget] = useState<DialogItem | null>(null);
const [restoreTarget, setRestoreTarget] = useState<DialogItem | null>(null);

<ChatDialogModals
  renameTarget={renameTarget}
  setRenameTarget={setRenameTarget}
  onConfirmRename={handleRename}
  archiveTarget={archiveTarget}
  setArchiveTarget={setArchiveTarget}
  onConfirmArchive={handleArchive}
  restoreTarget={restoreTarget}
  setRestoreTarget={setRestoreTarget}
  onConfirmRestore={handleRestore}
/>
```

The example shows the prop contract without prescribing how the parent persists the operation. The owning application should close a target after successful handling and decide how to report failures.

## Dependency Boundaries

### Imported UI Primitives

The module imports `Button`, `Label`, and the `ModalV2` family from the OpenFrame frontend component library. These primitives provide the visual shell and button variants; Chat Mingo Chat Modals supplies action-specific content and callback wiring.

### Dialog Item Type

`DialogItem` comes from the chat component types. The composite only requires the dialog target to expose a `title` for rename seeding; archive and restore targets are passed through as nullable selection state and are not inspected by the modal component.

### Chat Dialog Manager

The component contract is intentionally aligned with `useChatDialogManager`. That manager is responsible for producing target state and action handlers. Chat Mingo Chat Modals remains independent of the manager implementation, which makes the individual modals usable with other state-management approaches.

## Accessibility And Interaction Notes

- The rename field has the stable identifier `rename-chat-input` and is associated with its label through `htmlFor`.
- The rename input requests focus automatically when rendered.
- Enter-key submission uses the same validation and trimming logic as the Save button.
- Cancel actions are explicit buttons and do not invoke the action callbacks.
- Archive uses the destructive button variant to distinguish its irreversible or state-changing intent from ordinary dialog controls.
- The modal shell receives `onClose`, allowing the shared modal implementation to handle its supported close interactions consistently.

## Error And Persistence Responsibilities

Chat Mingo Chat Modals does not expose loading, error, or success state. Consumers should therefore define those concerns around the callback boundary:

- Disable or guard repeated operations in the parent if persistence is asynchronous.
- Keep the target selected until the operation is accepted if the application needs retry behavior.
- Close the modal after success, or close it immediately if optimistic behavior is intentional.
- Surface persistence failures outside this module through the application’s notification or error UI.

## Testing Considerations

Tests for this module should focus on observable contracts rather than implementation details:

- The rename modal seeds from `initialName` when opened.
- Changing the target while the modal remains mounted replaces the input seed on the next render.
- Whitespace-only input disables Save and does not call `onSave`.
- Valid input is trimmed before `onSave` is called.
- Enter submits the same trimmed value as clicking Save.
- Cancel calls `onClose` and does not call the confirm or save callback.
- Archive and unarchive invoke only their respective confirmation callbacks.
- `ChatDialogModals` opens each modal only when its corresponding target is non-null.
- Closing a composed modal clears its corresponding target through the provided setter.

## Design Invariants

- The parent owns chat lifecycle state; modals only collect confirmation or input.
- Rename never emits an empty or whitespace-only name.
- Archive and unarchive are separate actions with separate callbacks.
- Each action modal can be rendered independently.
- The composite mounts all three dialogs but controls them independently.
- The same footer layout is used across all actions for visual consistency.

## Source And Ownership

The runtime implementation belongs to the OpenFrame OSS Library, while this frontend consumes the published frontend-core artifact. For implementation changes, review the source file linked in the introduction and update the consuming application’s integration only when the public prop contract changes.

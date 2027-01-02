# Modal Guarded Close Ui

The Modal Guarded Close Ui module provides a shared dirty-state pattern for React modal forms. It combines a promise-based confirmation dialog, a close guard for unsaved edits, and a persistent footer status indicator. Together, these components prevent a user from accidentally dismissing a form and silently losing changes.

The implementation is supplied by the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core`. The source file is [modal-guarded-close.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/modal-guarded-close.tsx).

## Purpose And Scope

Modal Guarded Close Ui standardizes how modal-based forms handle dismissal when their contents are dirty. It addresses three related concerns:

- `useConfirm` replaces imperative browser confirmation with a React-controlled `ModalV2` dialog.
- `useGuardedClose` adds dirty-state policy to a modal close operation.
- `UnsavedChangesChip` communicates that the current form contains edits that have not been saved.

The module is intentionally focused on close confirmation. It does not own form state, persistence, validation, routing, or the definition of what makes a form dirty. The host supplies the `dirty` boolean and the final `onClose` operation.

## Architecture Overview

The module is a small composition layer around React state and the shared modal primitives supplied by the same frontend core library.

```mermaid
flowchart LR
    HostModal["Host Modal Form"] --> GuardHook["useGuardedClose"]
    GuardHook --> ConfirmHook["useConfirm"]
    ConfirmHook --> ModalV2["ModalV2 Confirmation Dialog"]
    ConfirmHook --> PromiseResult["Promise Boolean Result"]
    PromiseResult --> GuardHook
    GuardHook --> CloseAction["Host onClose"]
    HostModal --> DirtyChip["UnsavedChangesChip"]
    DirtyChip --> Footer["Modal Footer Status"]
    ConfirmHook --> ButtonPrimitives["Button Primitives"]
```

`useGuardedClose` is the normal entry point for form modals. It delegates confirmation behavior to `useConfirm`, while the host renders the returned `dialog` element and wires `guardedClose` to every dismissal path.

## Exported Components And Types

### `useConfirm`

`useConfirm()` returns two values:

- `ask(title, body)`: Opens a confirmation dialog and returns a `Promise<boolean>`.
- `dialog`: A React element that must be rendered by the host component.

The promise resolves to `true` only when the user chooses **Confirm**. It resolves to `false` when the user chooses **Cancel**, closes the dialog through another modal dismissal path, or the host component unmounts while the dialog is active.

The dialog is built from these shared primitives:

- `ModalV2` controls the open state and close callback.
- `ModalV2Header` and `ModalV2Title` display the supplied title.
- `ModalV2Content` displays the supplied body.
- `ModalV2Footer` contains the Cancel and Confirm actions.
- `Button` renders outline and destructive action variants.

### `UseGuardedCloseOptions`

`UseGuardedCloseOptions` configures the confirmation copy:

| Property | Type | Default |
| --- | --- | --- |
| `title` | `string` | `Discard unsaved changes?` |
| `body` | `string` | `Your edits have not been saved. Close and discard them?` |

Both properties are optional. The defaults provide a complete discard warning for standard forms.

### `useGuardedClose`

`useGuardedClose(dirty, onClose, options?)` returns:

- `guardedClose`: An asynchronous close handler.
- `dialog`: The confirmation dialog returned by the internal `useConfirm` instance.

Its behavior is:

1. If `dirty` is `false`, call `onClose` immediately.
2. If `dirty` is `true`, call `ask` with the configured title and body.
3. Stop if the user declines or dismisses confirmation.
4. Call `onClose` only after confirmation succeeds.

The handler should be connected to both the modal's close callback and its visible Cancel button. This ensures that escape-key dismissal, backdrop dismissal, close controls, and an explicit Cancel action all use the same policy.

### `UnsavedChangesChip`

`UnsavedChangesChip` renders the text `Unsaved changes` as a status element. Its props are:

| Property | Type | Description |
| --- | --- | --- |
| `detail` | `string` or `undefined` | Optional tooltip text describing what is dirty. |
| `className` | `string` or `undefined` | Optional additional CSS classes. |

The component uses the warning text color and the `text-h6` typography class. It exposes `role="status"` for assistive technology and places `detail` in the native `title` attribute.

## Confirmation State Model

`useConfirm` maintains both React state and refs. React state drives rendering, while refs protect promise settlement during synchronous calls and unmount cleanup.

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Open: ask(title, body)
    Open --> Idle: Confirm resolves true
    Open --> Idle: Cancel resolves false
    Open --> Idle: Modal close resolves false
    Open --> Idle: Host unmount resolves false
    Open --> Open: Second ask resolves false immediately
```

The relevant state is:

- `open`: Whether the confirmation modal is displayed.
- `pending`: The active title, body, and promise resolver.
- `askingRef`: A synchronous in-flight flag that prevents overlapping requests.
- `pendingRef`: A ref mirror of the active resolver used by cleanup.

The resolver ref is cleared before a user decision updates React state. This ordering prevents a later unmount cleanup from settling the same promise a second time.

## Confirmation Flow

The following sequence shows the normal dirty-close path.

```mermaid
sequenceDiagram
    participant User
    participant Host as Host Modal
    participant Guard as useGuardedClose
    participant Confirm as useConfirm
    participant Dialog as ModalV2 Dialog

    User->>Host: Request close
    Host->>Guard: guardedClose()
    Guard->>Confirm: ask(title, body)
    Confirm->>Dialog: Set pending request and open dialog
    Dialog-->>User: Display discard warning
    User->>Dialog: Choose Confirm or Cancel
    Dialog->>Confirm: decide(true or false)
    Confirm-->>Guard: Resolve promise
    alt User confirms
        Guard->>Host: Call onClose()
        Host-->>User: Close form modal
    else User cancels or dismisses
        Guard-->>Host: Do not call onClose()
        Host-->>User: Keep form modal open
    end
```

The dialog is returned as JSX rather than opened imperatively. This keeps the confirmation UI in the host's React tree and allows `ModalV2` to manage stacking with an existing modal.

## Integration Pattern

A form modal should derive its dirty state from its own editor or form model, create the guarded handler, render the returned dialog, and use the guarded handler for all close paths.

```tsx
import { useGuardedClose, UnsavedChangesChip } from '@flamingo-stack/openframe-frontend-core'

function ProfileModal({ isOpen, closeModal }) {
  const dirty = true // Replace with the form's actual dirty-state calculation.
  const { guardedClose, dialog } = useGuardedClose(dirty, closeModal, {
    title: 'Discard profile changes?',
    body: 'Your profile edits have not been saved. Close and discard them?',
  })

  return (
    <ModalV2 isOpen={isOpen} onClose={guardedClose}>
      <ModalV2Header>
        <ModalV2Title>Edit profile</ModalV2Title>
      </ModalV2Header>
      <ModalV2Content>
        {/* Form fields belong to the host modal. */}
      </ModalV2Content>
      <ModalV2Footer>
        {dirty && <UnsavedChangesChip detail="Profile fields changed" />}
        <Button variant="outline" onClick={guardedClose}>
          Cancel
        </Button>
        <Button type="submit">Save</Button>
      </ModalV2Footer>
      {dialog}
    </ModalV2>
  )
}
```

The example illustrates the required ownership boundaries:

- The host owns `dirty` and determines when edits are saved.
- The module owns confirmation presentation and promise settlement.
- `closeModal` remains the host's actual close operation.
- The host renders `dialog`; obtaining the hook result alone does not display it.

## Data And Control Flow

```mermaid
flowchart TD
    FormState["Form State"] --> DirtyValue["dirty Boolean"]
    DirtyValue --> Guard["useGuardedClose"]
    CloseEvent["Modal Close Event"] --> Guard
    CancelClick["Cancel Button Click"] --> Guard
    Guard --> CleanCheck{{"Form Is Dirty?"}}
    CleanCheck -->|"No"| Close["Call onClose"]
    CleanCheck -->|"Yes"| Ask["Call ask(title, body)"]
    Ask --> Render["Render Confirmation Dialog"]
    Render --> Decision{{"User Decision"}}
    Decision -->|"Confirm"| Close
    Decision -->|"Cancel or Dismiss"| KeepOpen["Keep Modal Open"]
    DirtyValue --> Chip["Render UnsavedChangesChip"]
```

No form values or persistence operations pass through this module. Only the dirty-state boolean, confirmation copy, close callback, and boolean confirmation result cross its boundary.

## Concurrency And Cleanup Guarantees

The implementation explicitly handles cases that can otherwise leave callers waiting indefinitely:

- **Duplicate requests:** If `ask` is called while a confirmation is already open, the second call resolves `false` immediately. The active request is not overwritten.
- **Same-tick requests:** `askingRef` is updated synchronously, so two calls made before React processes a state update still cannot race.
- **Unmount while open:** Cleanup resolves the active request as `false` when the host disappears. Callers do not remain blocked on a dialog that can no longer be rendered.
- **Decision followed by unmount:** `pendingRef` is cleared before the decision updates state, so cleanup cannot resolve an already-settled request again.
- **All dialog dismissal paths:** The modal's `onClose` callback maps to a negative decision, treating escape, backdrop, and equivalent dismissal as cancellation rather than approval.

These guarantees make `guardedClose` safe to await before performing destructive cleanup or changing the surrounding route.

## Accessibility And Interaction Semantics

The module provides several accessible and predictable behaviors:

- The dirty indicator uses `role="status"` so its presence can be announced as status information.
- Optional `detail` text explains why the form is dirty through a tooltip title.
- Confirmation uses explicit Cancel and Confirm buttons rather than a browser-native prompt.
- Destructive confirmation is visually represented by the destructive button variant.
- Closing the confirmation without an affirmative action always means “do not discard.”

The host remains responsible for labeling the form modal, managing focus according to the surrounding modal implementation, and ensuring that the dirty indicator is placed where users can discover it.

## Design Constraints And Maintenance Notes

When extending or using this module, preserve these invariants:

1. Always render the `dialog` returned by `useConfirm` or `useGuardedClose`.
2. Route every host-modal dismissal path through `guardedClose` when the form can become dirty.
3. Keep confirmation approval explicit; cancellation and unmount must remain non-destructive.
4. Do not replace the ref-based in-flight guard with state-only coordination. State updates are asynchronous and can permit overlapping requests.
5. Do not call the host's `onClose` until the confirmation promise resolves positively.
6. Keep the dirty indicator independent from confirmation state. A form may remain dirty after a cancelled close, and the chip should continue to communicate that state.

## Runtime Dependencies

The module runs as client-side React code and depends on:

- React hooks: `useState`, `useRef`, `useCallback`, and `useEffect`.
- The shared `cn` utility for composing the chip's class names.
- Shared `Button` and `ModalV2` primitives from the OpenFrame frontend core library.

The OpenFrame OSS Frontend application consumes this functionality through the pinned `@flamingo-stack/openframe-frontend-core` package. The application itself publishes the `openframe_console` Cargo artifact, but this UI module is a frontend library component rather than part of that Cargo artifact's public API.

## Summary

Modal Guarded Close Ui establishes a single, reusable contract for protecting unsaved modal edits. `UnsavedChangesChip` communicates the dirty state, `useGuardedClose` applies the close policy, and `useConfirm` provides a controlled confirmation dialog with safe concurrency and unmount behavior. The result is consistent dismissal behavior across form modals without coupling the shared UI module to any particular form implementation or persistence workflow.

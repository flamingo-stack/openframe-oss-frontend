# Ui Modal Guarded Close

The Ui Modal Guarded Close module provides a shared interaction contract for modal forms that contain unsaved edits. It combines a promise-based confirmation dialog, a close guard, and a persistent unsaved-state indicator so that users are not able to discard edits accidentally.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend. The documented source is [`modal-guarded-close.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/modal-guarded-close.tsx).

## Module Responsibilities

Ui Modal Guarded Close addresses three related concerns:

- **Confirmation orchestration:** `useConfirm` replaces imperative browser confirmation with a React-rendered `ModalV2` dialog.
- **Dirty-form dismissal:** `useGuardedClose` allows a clean form to close immediately and requires confirmation before a dirty form closes.
- **User feedback:** `UnsavedChangesChip` provides a persistent footer signal and can explain the source of the dirty state through a tooltip.

The module is intentionally presentation-aware for the confirmation dialog, but the close guard remains generic: the caller supplies the dirty state and the final close callback.

## Architecture Overview

```mermaid
flowchart LR
    Host["Form Modal Host"] --> Guard["useGuardedClose"]
    Guard --> Confirm["useConfirm"]
    Confirm --> Dialog["ModalV2 Confirmation Dialog"]
    Dialog --> Decision["User Decision"]
    Decision -->|"Confirm"| Close["onClose"]
    Decision -->|"Cancel or Dismiss"| Stay["Keep Modal Open"]
    Host --> Chip["UnsavedChangesChip"]
    Guard -->|"Clean"| Close
```

The host modal owns the authoritative dirty state and close behavior. Ui Modal Guarded Close supplies the policy and the confirmation UI; it does not save, reset, or otherwise mutate the form.

## Package And Runtime Context

OpenFrame OSS Frontend consumes Ui Modal Guarded Close from the `@flamingo-stack/openframe-frontend-core` artifact at the pinned preview version recorded for this repository: `0.0.977`. The package is assembled into the frontend application at runtime.

The source module uses these library primitives:

- `ModalV2`, `ModalV2Header`, `ModalV2Title`, `ModalV2Content`, and `ModalV2Footer` render the confirmation surface.
- `Button` renders cancel and confirm actions.
- `cn` merges the optional chip class with its standard styling.
- React state, refs, callbacks, and effects coordinate the asynchronous lifecycle.

## Core Components

### `useConfirm`

`useConfirm` exposes an imperative-looking API over declarative React state:

- `ask(title, body)` returns a `Promise<boolean>`.
- The returned `dialog` element must be rendered by the host component.
- `true` means the user selected **Confirm**.
- `false` means the user selected **Cancel**, dismissed the dialog, or the host unmounted while the request was pending.

This separation lets a close handler await the user decision without using `window.confirm` or creating a second modal implementation.

#### Internal State

The hook maintains two pieces of React state:

- `open` controls whether the confirmation modal is visible.
- `pending` stores the current title, body, and promise resolver.

It also maintains two refs:

- `askingRef` records whether a request is already in flight.
- `pendingRef` mirrors the active resolver so cleanup can settle the promise even when the component is being unmounted and the latest state value is no longer available.

#### Confirmation Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> AwaitingDecision: ask(title, body)
    AwaitingDecision --> Confirmed: Confirm
    AwaitingDecision --> Cancelled: Cancel or modal dismissal
    AwaitingDecision --> Cancelled: Host unmounts
    AwaitingDecision --> RejectedRequest: Second ask
    Confirmed --> Idle: Resolve true
    Cancelled --> Idle: Resolve false
    RejectedRequest --> Idle: Resolve false immediately
```

A second `ask` call while a dialog is active resolves to `false` immediately. This prevents a new request from overwriting the active request and leaving its promise unresolved. The ref-based guard also handles two synchronous calls before React has committed the state update.

### `useGuardedClose`

`useGuardedClose` composes `useConfirm` into a close handler:

```typescript
const { guardedClose, dialog } = useGuardedClose(
  dirty,
  onClose,
  { title, body },
)
```

Its behavior is:

1. If `dirty` is false, invoke `onClose` directly.
2. If `dirty` is true, call `ask` with the configured title and body.
3. Stop if the result is false.
4. Invoke `onClose` only after the user confirms.

The default copy is:

- **Title:** `Discard unsaved changes?`
- **Body:** `Your edits have not been saved. Close and discard them?`

The returned `dialog` must be rendered in the host JSX, just like the value returned by `useConfirm`.

### `UnsavedChangesChip`

`UnsavedChangesChip` is a presentational component for a dirty modal footer. It renders the text `Unsaved changes` with:

- `role="status"`, making the state meaningful to assistive technology.
- Warning text styling through the library's ODS token class.
- An optional `title` attribute sourced from `detail`.
- An optional `className` merged with the default classes through `cn`.

The component does not determine whether a form is dirty. The parent decides when to render it.

## Data And Control Flow

```mermaid
sequenceDiagram
    participant User
    participant Host as Form Modal Host
    participant Guard as useGuardedClose
    participant Confirm as useConfirm
    participant Modal as ModalV2

    User->>Host: Select close or cancel
    Host->>Guard: guardedClose()
    alt Form is clean
        Guard->>Host: Invoke onClose()
        Host-->>User: Modal closes
    else Form is dirty
        Guard->>Confirm: ask(title, body)
        Confirm->>Modal: Render and open dialog
        Modal-->>User: Show discard confirmation
        alt User confirms
            User->>Modal: Select Confirm
            Modal->>Confirm: decide(true)
            Confirm-->>Guard: Resolve true
            Guard->>Host: Invoke onClose()
            Host-->>User: Modal closes
        else User cancels or dismisses
            User->>Modal: Cancel or dismiss
            Modal->>Confirm: decide(false)
            Confirm-->>Guard: Resolve false
            Guard-->>Host: Do not close
        end
    end
```

## Public API

### `UseGuardedCloseOptions`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `title` | `string` | `Discard unsaved changes?` | Confirmation dialog title. |
| `body` | `string` | `Your edits have not been saved. Close and discard them?` | Confirmation dialog body. |

Both properties are optional. Supplying custom copy is useful when the modal contains a specific kind of draft or when the consequence of closing needs more context.

### `UnsavedChangesChipProps`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `detail` | `string` | None | Text exposed through the chip's hover title to explain what is dirty. |
| `className` | `string` | None | Additional styling classes. |

### Return Values

| Hook | Return value | Required host action |
| --- | --- | --- |
| `useConfirm` | `ask`, `dialog` | Render `dialog`; await `ask`. |
| `useGuardedClose` | `guardedClose`, `dialog` | Wire `guardedClose` to every dismissal path and render `dialog`. |

## Integration Pattern

A form modal should use one guarded handler for both the modal's close event and its explicit cancel action. The confirmation element should be rendered alongside the modal content.

```tsx
function ExampleFormModal({ dirty, onClose }: Props) {
  const { guardedClose, dialog } = useGuardedClose(dirty, onClose, {
    title: 'Discard customer changes?',
    body: 'The customer form contains edits that have not been saved.',
  });

  return (
    <>
      <ModalV2 isOpen onClose={guardedClose}>
        <ModalV2Content>
          {/* Form fields live here. */}
        </ModalV2Content>
        <ModalV2Footer>
          {dirty ? <UnsavedChangesChip detail="Customer form" /> : null}
          <Button variant="outline" onClick={guardedClose}>
            Cancel
          </Button>
        </ModalV2Footer>
      </ModalV2>
      {dialog}
    </>
  );
}
```

The example illustrates the contract rather than a complete form implementation. In particular, the form's state management and persistence are outside this module.

## Dismissal Paths And Safety Rules

### Wire Every Close Path

Use `guardedClose` for:

- The host modal's `onClose` callback.
- The visible Cancel button.
- Any close icon or keyboard-driven close control that bypasses the modal callback.

If one path calls `onClose` directly, that path can silently discard edits.

### Render The Returned Dialog

Calling `ask` without rendering `dialog` leaves the promise waiting for a decision that the user cannot make. The same rule applies to `useGuardedClose`: always render its returned `dialog` in the host JSX.

### Keep `onClose` Side Effects Final

`onClose` should perform the actual close or teardown only. Do not use it as the place to decide whether the form is dirty; the guard must make that decision before invoking it.

### Treat False As Safe Cancellation

A `false` result is deliberately conservative. It covers explicit cancellation, backdrop or escape dismissal through `onClose`, host unmount cleanup, and rejected concurrent requests. Callers should proceed with destructive closure only for `true`.

## Concurrency And Cleanup Guarantees

The implementation protects the promise contract in several ways:

1. `askingRef` rejects overlapping confirmation requests without replacing the active request.
2. `pendingRef` lets unmount cleanup resolve the active request as `false`.
3. The decision path clears `pendingRef` before resolving the promise, preventing cleanup from resolving the same request again.
4. The dialog's close callback maps passive dismissal to `decide(false)`.
5. `useCallback` keeps the public handlers stable until their relevant inputs change.

These guarantees are important for modal stacks, where a parent modal or route transition can unmount the host while a confirmation dialog is visible.

## Accessibility And User Experience

The module supports a clear and predictable interaction model:

- The confirmation dialog has a title, explanatory body, Cancel action, and destructive Confirm action.
- The unsaved-state chip uses a status role rather than relying only on color.
- The optional `detail` value helps users understand why the modal is considered dirty.
- All close routes can share one guard, reducing inconsistent behavior between pointer, keyboard, and modal-level dismissal.

The host remains responsible for the surrounding modal's focus management, labeling, and form control accessibility.

## Testing Considerations

Tests for an integration using Ui Modal Guarded Close should verify:

- A clean form invokes `onClose` without opening confirmation.
- A dirty form opens confirmation instead of invoking `onClose` immediately.
- Confirm invokes `onClose` exactly once.
- Cancel leaves the host modal open.
- Modal dismissal behaves like Cancel.
- Two calls to `ask` while one dialog is open resolve the second call as `false` and do not hang the first promise.
- Unmounting with an active request resolves that request as `false`.
- The chip renders only for the dirty state and exposes its optional detail.

Because the module is delivered by the shared frontend-core artifact, application tests should focus on the host's wiring and dirty-state transitions in addition to the shared hook behavior.

## Failure Modes

| Failure | Likely cause | Prevention |
| --- | --- | --- |
| Close bypasses confirmation | A button or close icon calls `onClose` directly | Route every dismissal path through `guardedClose`. |
| Confirmation never appears | The returned `dialog` is not rendered | Render `{dialog}` in the host JSX. |
| A promise remains pending after navigation | The host uses a custom confirmation flow without cleanup | Use `useConfirm` or `useGuardedClose` and retain the unmount cleanup behavior. |
| User sees no dirty-state explanation | `UnsavedChangesChip` is omitted or `detail` is not supplied | Render the chip in the dirty footer and provide useful detail. |
| Active confirmation is replaced | Multiple asks are implemented without an in-flight guard | Preserve the single-request behavior provided by `useConfirm`. |

## Source And Ownership

Ui Modal Guarded Close is defined in the OpenFrame OSS Library rather than in the application repository. OpenFrame OSS Frontend consumes it through `@flamingo-stack/openframe-frontend-core`; changes to the hook or chip implementation should therefore be reviewed as shared library changes and validated by the consuming application.

Refer to the verified source file for the exact implementation and current exported signatures: [`modal-guarded-close.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/modal-guarded-close.tsx).

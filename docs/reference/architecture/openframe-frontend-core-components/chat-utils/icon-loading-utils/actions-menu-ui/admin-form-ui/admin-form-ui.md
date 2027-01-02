# Admin Form Ui

The Admin Form Ui module provides shared form shells for administrative editing workflows in OpenFrame. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library and is consumed by the web application in this repository.

The module standardizes the interaction contract for editing records:

- A title and optional subtitle identify the record being edited.
- A real HTML form gives text inputs a consistent Enter-to-submit behavior.
- Save is routed through the form association rather than a duplicate click handler.
- Loading states reserve the shape of the eventual form with accessible skeleton content.
- Save availability and pending state are reflected in the primary action.
- Errors remain visible near the action area.
- Dirty forms protect users from accidentally discarding edits.
- The same contract is available in a centered modal or a resizable right-side drawer.

## Module Location and Ownership

Admin Form Ui is a focused sub-module of the shared UI utilities in `openframe-frontend-core`. The implementation is not defined locally in this repository. The runtime implementation comes from these verified source files:

- [`admin-form-drawer.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/admin-form-drawer.tsx) — the resizable drawer shell.
- [`admin-form-modal.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/admin-form-modal.tsx) — the modal shell.

The frontend pins the library through the `@flamingo-stack/openframe-frontend-core` package reference recorded in the repository ecosystem metadata. Consequently, changes to these components are library changes and should be coordinated with the version consumed by the application.

## Architecture Overview

Admin Form Ui is an orchestration layer rather than a data-management layer. It owns presentation, submission wiring, loading presentation, and close protection. The caller owns form state, validation, persistence, and the record-specific fields passed as children or columns.

```mermaid
flowchart LR
    Caller["Admin Feature"] --> Modal["AdminFormModal"]
    Caller --> Drawer["AdminFormDrawer"]
    Modal --> Form["Real Form"]
    Drawer --> Form
    Form --> Fields["Caller-Provided Fields"]
    Form --> Save["onSave Callback"]
    Modal --> Loading["LoadingRegion and UnifiedSkeleton"]
    Drawer --> Loading
    Modal --> Guard["Guarded Close"]
    Drawer --> Guard
    Modal --> Footer["Cancel, Save, and Extra Actions"]
    Drawer --> Footer
```

### Responsibilities by Layer

| Layer | Responsibility | Owned By |
| --- | --- | --- |
| Form shell | Header, footer, layout, submission wiring, loading placeholder, error placement | Admin Form Ui |
| Form state | Field values, validation, dirty-state calculation, and save eligibility | Calling feature |
| Persistence | API or mutation request and success/failure handling | Calling feature |
| Close policy | Immediate close for clean forms and confirmation for dirty forms | Shell plus caller callback |
| Shared primitives | Modal, drawer, buttons, loading region, skeletons, and guarded-close behavior | `@flamingo-stack/openframe-frontend-core` |

## Components

### Admin Form Modal

`AdminFormModal` is the centered editing shell for compact or moderately sized administrative forms. It renders only while `isOpen` is true and delegates the dialog-level focus behavior to `ModalV2`.

Its principal capabilities are:

- A title and optional subtitle in `ModalV2Header`.
- A one-column body through `children`.
- A two-column body through `leftColumn` and `rightColumn`.
- Automatic `wide` sizing for two-column layouts.
- Explicit modal sizing through `size` for one-column layouts.
- A configurable `contentClassName` for one-column content spacing.
- A loading mode with either caller-provided `loadingContent` or generated field skeletons.
- An error line outside the scrolling content so the error remains visible while columns scroll.
- Optional left-side footer actions through `footerExtras`.
- Optional actions beside Save through `footerActions`.
- Optional status text through `footerStatus`.
- A dirty-state chip and guarded close confirmation.

The component exposes `AdminFormModalProps` behavior through its base props and layout union. The layout union intentionally prevents a caller from supplying both `children` and the two-column slots at the same time, or from omitting the body content entirely.

#### Modal Layout Selection

```mermaid
flowchart TD
    Start["Choose modal body"] --> Layout{{"Two columns needed?"}}
    Layout -->|"Yes"| TwoColumn["Provide leftColumn and rightColumn"]
    Layout -->|"No"| OneColumn["Provide children"]
    TwoColumn --> Wide["Use wide ModalV2 layout"]
    OneColumn --> Size["Use requested size or medium"]
    Wide --> Submit["Shared form and footer"]
    Size --> Submit
```

### Admin Form Drawer

`AdminFormDrawer` is the right-side editing shell for forms that are too long or dense for a modal, or where the list behind the editor should remain visible. It uses a resizable `DrawerContent` and remembers the panel width when a `storageKey` is provided.

Its principal capabilities are:

- A title and optional subtitle in the drawer header.
- A single body slot through `children`.
- A default width of `760` pixels, with a minimum width of `480` pixels.
- Responsive full-width behavior below the medium breakpoint.
- Optional persisted width through `storageKey`.
- A loading mode with generated form-field skeletons.
- An error line above the footer.
- Footer extras, footer actions, and footer status matching the modal contract.
- A local unsaved-change confirmation state rendered inside the drawer footer.

Unlike the modal, the drawer does not render a separate confirmation dialog. When a dirty form requests close, the footer changes in place to show “Keep editing” and “Discard”. This avoids opening a confirmation layer underneath the drawer.

## Shared Form Contract

Both shells implement the same core submission contract:

1. Generate a stable form identifier with `useId`.
2. Render a real `Form` element with that identifier.
3. Prevent the browser's default submission navigation.
4. Call `onSave` only when `canSave` is true and `saving` is false.
5. Associate the Save button with the form using `form={formId}` and `type="submit"`.
6. Disable Save while loading, while saving, or when saving is not allowed.
7. Prevent Enter from submitting when the target declares `data-no-submit-on-enter="true"`.

The Save button deliberately has no separate `onClick` callback. The form association is the single activation path, preventing a click from invoking the save callback once through the button and again through form submission.

```mermaid
sequenceDiagram
    participant User
    participant Shell as "Admin Form Shell"
    participant Form
    participant Feature as "Calling Feature"

    User->>Shell: Enter values
    User->>Shell: Activate Save
    Shell->>Form: Submit associated form
    Form->>Form: Prevent default navigation
    Form->>Form: Check canSave and saving
    Form->>Feature: Invoke onSave
    Feature-->>Shell: Update saving or error state
    Shell-->>User: Show progress, error, or completed state
```

## Loading and Error Behavior

### Loading

The `loading` prop represents an entity that has not yet been fetched or whose values are not ready to submit. While loading:

- The caller's actual fields are hidden.
- A `LoadingRegion` announces the loading state.
- `UnifiedSkeleton` elements approximate labels and controls.
- Save is disabled.
- The real content layout is not allowed to flash before data arrives.

`AdminFormModal` supports `loadingContent` for bodies that resolve into a list, table, or another non-form shape. Without that override, the skeleton column count follows the effective modal width: one column for normal layouts and two for `wide` layouts.

`AdminFormDrawer` uses a fixed sequence of uneven label widths and full-width control placeholders. The uneven widths make the placeholder resemble a form rather than a repeated rendering artifact.

### Error

The optional `error` string is rendered with `role="alert"`. In the modal, the error is outside the scrolling content and remains visible regardless of which body column is scrolled. In the drawer, it is placed between the body and footer, keeping the action area and the error together.

The shells do not transform, clear, or retry errors. The calling feature should update `error` in response to its mutation lifecycle and decide whether a successful save closes the shell or refreshes the underlying record.

## Dirty-State and Close Protection

The `dirty` prop signals that the user has edits that have not been saved. `dirtyDetail` optionally explains what changed to the `UnsavedChangesChip` tooltip.

### Modal Close Flow

`AdminFormModal` delegates close protection to `useGuardedClose`. When a dirty modal is closed through the dialog close action or Cancel, the shared guarded-close mechanism presents the library's confirmation dialog. The original `onClose` callback runs only after the user confirms discarding the edits.

### Drawer Close Flow

`AdminFormDrawer` handles the same policy locally:

- If `saving` is true, close requests are ignored.
- If the form is clean, `onClose` runs immediately.
- If the form is dirty, the footer enters confirmation mode.
- “Keep editing” exits confirmation mode without closing.
- “Discard” clears confirmation mode and invokes `onClose`.

```mermaid
stateDiagram-v2
    [*] --> Editing
    Editing --> Editing: Clean close request
    Editing --> Confirming: Dirty close request
    Editing --> Editing: Save or loading blocks close
    Confirming --> Editing: Keep editing
    Confirming --> Closed: Discard
    Editing --> Closed: Clean close
    Closed --> [*]
```

## Props and Integration Guidance

| Prop | Purpose | Integration Guidance |
| --- | --- | --- |
| `title` | Primary record or operation label | Keep it specific to the entity being edited. |
| `subtitle` | Supporting record context | Use for identity or explanation, not form fields. |
| `isOpen` | Visibility state | The caller should own this state. |
| `onClose` | Close callback | Reset or preserve feature state according to the feature's navigation model. |
| `onSave` | Save callback | Perform validation and persistence here or in the caller's mutation handler. |
| `saveLabel` | Primary action text | Use a verb that describes the operation. |
| `canSave` | Save eligibility | Combine validation and permission checks. |
| `saving` | Pending mutation state | Keep true for the entire save request to prevent duplicate submissions. |
| `loading` | Record or form data loading state | Keep true until values are safe to submit. |
| `error` | Save or load error message | Pass a user-facing message; the shell renders it as an alert. |
| `footerExtras` | Left-aligned secondary actions | Use for actions such as Delete or Preview. |
| `footerActions` | Actions beside Save | Use for related primary actions such as Publish. |
| `footerStatus` | Compact status text | Use for selection counts or other transient status. |
| `dirty` | Unsaved edits indicator | Derive it from the form state, not merely from shell visibility. |
| `dirtyDetail` | Dirty-state explanation | Name the changed area when the detail is useful. |
| `children` | One-column or drawer body | Pass the record-specific fields and controls. |

Additional modal-only props are `leftColumn`, `rightColumn`, `size`, `loadingContent`, and `contentClassName`. Additional drawer-only props are `defaultWidth` and `storageKey`.

## Accessibility and Interaction Details

- Loading content is wrapped in `LoadingRegion` with the label “Loading”.
- Save and Cancel are standard buttons with explicit disabled and loading states.
- Errors use `role="alert"` so assistive technologies can announce them.
- Modal focus management remains owned by `ModalV2`; the form shell does not autofocus a field.
- The subtitle is rendered as a `div`-compatible description container so callers can supply badges or chips without invalid paragraph nesting.
- Enter suppression is opt-in through `data-no-submit-on-enter`, which is useful for filter inputs embedded in a form.
- The drawer becomes full-width on smaller screens and hides the resize affordance through its responsive panel styling.

## Runtime Relationships

The two components assemble shared primitives from the same frontend-core library. The modal uses `ModalV2`, `ModalV2Content`, `ModalV2Footer`, `ModalV2Header`, `ModalV2Title`, and `ModalV2TwoColumn`. The drawer uses `Drawer`, `DrawerBody`, `DrawerContent`, `DrawerDescription`, `DrawerHeader`, and `DrawerTitle`. Both use `Form`, `Button`, `LoadingRegion`, `UnifiedSkeleton`, and `UnsavedChangesChip`; the modal additionally uses `useGuardedClose`.

```mermaid
flowchart TD
    AdminModal["AdminFormModal"] --> ModalPrimitives["ModalV2 primitives"]
    AdminDrawer["AdminFormDrawer"] --> DrawerPrimitives["Drawer primitives"]
    AdminModal --> Shared["Form, Button, LoadingRegion, UnifiedSkeleton"]
    AdminDrawer --> Shared
    AdminModal --> DirtyModal["useGuardedClose and UnsavedChangesChip"]
    AdminDrawer --> DirtyDrawer["UnsavedChangesChip and local confirmation"]
    Shared --> Library["openframe-frontend-core library"]
    ModalPrimitives --> Library
    DrawerPrimitives --> Library
    DirtyModal --> Library
    DirtyDrawer --> Library
```

## Design Invariants

Maintainers should preserve these invariants when extending the shells:

1. There must be one save activation path: submit the associated form.
2. Save must not be available while the form is loading or already saving.
3. Dirty edits must never be discarded silently through Cancel, escape, or dialog close.
4. Loading placeholders should approximate the eventual content shape.
5. Errors must remain visible and announced to assistive technology.
6. The shell should not own record-specific validation, mutation requests, or navigation.
7. Modal focus behavior should remain delegated to the modal primitive rather than adding field autofocus.
8. Layout choices should remain shell props instead of forcing callers to recreate modal or drawer structure.

## Summary

Admin Form Ui is the shared administrative editing boundary for OpenFrame frontend features. `AdminFormModal` provides a structured modal with one- or two-column content, while `AdminFormDrawer` provides a resizable side panel for denser editors. Both components centralize submission behavior, loading presentation, error reporting, footer actions, and unsaved-change protection so individual features can focus on their record-specific form state and persistence logic.

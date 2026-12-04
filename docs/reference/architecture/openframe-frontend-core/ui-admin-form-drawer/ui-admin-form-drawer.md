# Ui Admin Form Drawer

The Ui Admin Form Drawer module provides a reusable right-side editing surface for administration workflows. It packages a resizable drawer, a real HTML form, loading placeholders, validation-error presentation, footer actions, and protection against accidentally discarding unsaved edits.

The module is implemented by the OpenFrame Frontend Core library and consumed by this frontend application through the published `@flamingo-stack/openframe-frontend-core` artifact.

## Purpose

Ui Admin Form Drawer is intended for forms that are too long or dense for a modal but should keep the underlying list or administration page visible. It standardizes the interaction contract for:

- Opening and closing an editor.
- Rendering a title and optional record-context subtitle.
- Submitting through the form rather than a duplicated button handler.
- Holding Save while data is loading or a save is in progress.
- Showing a consistent loading skeleton and save error.
- Exposing secondary footer actions and status content.
- Warning users before dirty edits are discarded.
- Resizing the panel and remembering its width per storage key.

The component does not fetch records, validate domain fields, or perform persistence itself. Callers provide the form fields as `children` and implement `onSave` and `onClose`.

## Architecture Overview

Ui Admin Form Drawer is a composition boundary between application-owned form content and shared UI primitives from OpenFrame Frontend Core.

```mermaid
flowchart LR
    App["Administration page"] --> DrawerForm["AdminFormDrawer"]
    DrawerForm --> Shell["Right-side Drawer"]
    DrawerForm --> Form["Associated HTML form"]
    DrawerForm --> Body["Drawer body"]
    DrawerForm --> Footer["Action footer"]
    Form --> Fields["Caller-provided form fields"]
    Body --> Loading["LoadingRegion and UnifiedSkeleton"]
    Footer --> Actions["Cancel, Save, and extra actions"]
    Footer --> Guard["Dirty-state confirmation"]
```

### Library Ownership

The implementation lives in the OpenFrame OSS Library repository rather than in this application repository:

- Source file: [`admin-form-drawer.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/admin-form-drawer.tsx)
- Artifact consumed by this application: `@flamingo-stack/openframe-frontend-core`
- Pinned artifact reference: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`

The public surface documented here consists of `AdminFormDrawer` and `AdminFormDrawerProps`.

## Component Contract

### AdminFormDrawer

`AdminFormDrawer` renders the complete editing surface. Its behavior is controlled by `AdminFormDrawerProps`; the component owns the form identifier and the temporary dirty-confirmation state.

The required inputs are:

| Prop | Type | Role |
| --- | --- | --- |
| `title` | `ReactNode` | Primary drawer heading. |
| `isOpen` | `boolean` | Controls whether the drawer is open. |
| `onClose` | `() => void` | Called after a permitted close or discard action. |
| `onSave` | `() => void` | Called after a permitted form submission. |
| `saveLabel` | `string` | Visible label for the primary Save button. |
| `children` | `ReactNode` | Form fields and field-level content supplied by the caller. |

The optional inputs are:

| Prop | Type | Default | Role |
| --- | --- | --- | --- |
| `subtitle` | `ReactNode` | — | Secondary context beneath the title. |
| `canSave` | `boolean` | `true` | Enables or disables saving. |
| `saving` | `boolean` | `false` | Indicates that save is in progress and blocks close or duplicate submission. |
| `loading` | `boolean` | `false` | Replaces children with loading placeholders and disables Save. |
| `error` | `string \| null` | `null` | Displays an alert below the form body. |
| `footerExtras` | `ReactNode` | — | Left-side footer content such as Delete or Preview. |
| `footerActions` | `ReactNode` | — | Additional actions beside Save. |
| `footerStatus` | `ReactNode` | — | Status content before the action buttons. |
| `dirty` | `boolean` | `false` | Enables the unsaved-changes indicator and close guard. |
| `dirtyDetail` | `string` | — | Tooltip detail for the unsaved-changes indicator. |
| `defaultWidth` | `number` | `760` | Initial panel width in pixels. |
| `storageKey` | `string` | — | Key used to remember a user-resized width. |

`subtitle` and the footer extension props accept `ReactNode`, so callers can provide text, badges, or other inline UI without changing the drawer shell.

## Layout and Responsive Behavior

The drawer is anchored to the right side of the viewport and is configured as resizable. Its minimum width is 480 pixels. The initial width is 760 pixels unless `defaultWidth` is supplied. When `storageKey` is supplied, the drawer delegates width persistence to the underlying drawer primitive.

At widths below the `md` breakpoint, the resize handle is disabled by the panel styling and the panel expands to nearly the full viewport width. This preserves usable form space on small screens while retaining a resizable desktop experience.

```mermaid
flowchart TD
    Open["Drawer opens"] --> Viewport["Viewport size evaluated"]
    Viewport --> Wide{"At least md breakpoint?"}
    Wide -->|"Yes"| Resizable["Right panel is resizable"]
    Wide -->|"No"| FullWidth["Panel uses nearly full viewport width"]
    Resizable --> Remember["Optional remembered width"]
    FullWidth --> FormSurface["Form surface remains available"]
    Remember --> FormSurface
```

## Form Submission Model

The component creates a stable identifier with `useId()` and assigns it to the form. The Save button uses that identifier through its `form` attribute and has `type="submit"`. This allows Save to remain in the footer while the fields remain in the drawer body.

Submission behavior is:

1. The browser submit event is prevented from performing a page navigation.
2. The component checks `canSave` and `saving`.
3. `onSave` is called only when saving is allowed and no save is already running.
4. The Save button is disabled while loading, saving, or when `canSave` is false.

The form also suppresses submission when Enter is pressed in an element with `data-no-submit-on-enter="true"`. This supports embedded search or filtering controls that should consume Enter without saving the entire form.

```mermaid
sequenceDiagram
    participant User
    participant Save as "Save button"
    participant Form as "Admin form"
    participant Caller as "Application callback"
    User->>Save: Activate Save
    Save->>Form: Submit associated form
    Form->>Form: Prevent default navigation
    Form->>Form: Check canSave and saving
    alt Save is allowed
        Form->>Caller: Call onSave()
        Caller-->>Form: Update saving state
    else Save is blocked
        Form-->>User: Keep form unchanged
    end
```

### Preventing Accidental Double Saves

Save has one activation path: the associated form submission. It does not also call `onSave` from an `onClick` handler. During an in-flight save, the `saving` prop disables the button and the submit handler refuses another save.

Callers should set `saving` promptly when their persistence operation begins and clear it when the operation settles.

## Loading and Error States

When `loading` is true, the component does not render the supplied children. Instead, it renders a labeled `LoadingRegion` containing six field-shaped skeleton rows. Each row has a varied label width and a full-width control placeholder, which approximates the eventual form without exposing incomplete controls.

The loading state also disables Save. The drawer remains available for the surrounding close behavior, but callers should treat the record as not yet editable until loading completes.

When `error` contains a value, it is rendered as a paragraph with `role="alert"` between the drawer body and footer. This keeps save-level errors visible independently of the scrollable form content. Field-level errors remain the responsibility of the child form fields.

```mermaid
stateDiagram-v2
    [*] --> Loading
    Loading --> Ready: "loading becomes false"
    Loading --> LoadingError: "error is present"
    Ready --> Saving: "valid submit"
    Saving --> Ready: "save succeeds"
    Saving --> SaveError: "save fails"
    SaveError --> Ready: "caller clears saving state"
    LoadingError --> Ready: "caller provides usable data"
```

## Close and Unsaved-Changes Behavior

Close requests can originate from the drawer's own open-state change or from the Cancel button. Both routes use the same `requestClose` function.

- If `saving` is true, the request is ignored.
- If `dirty` is false, `onClose` runs immediately.
- If `dirty` is true, the footer switches to a discard decision.
- Keep editing clears the temporary confirmation state.
- Discard clears the confirmation state and calls `onClose`.

The confirmation is rendered inside the drawer footer rather than as a separate modal. This is intentional: a confirmation dialog underneath a still-open drawer could be visually and interactionally obscured by the drawer layer.

The normal footer also displays `UnsavedChangesChip` when `dirty` is true. Its optional `dirtyDetail` value becomes the chip's tooltip text and can identify which portion of the form has changed.

```mermaid
flowchart TD
    Close["Close requested"] --> Saving{"Saving?"}
    Saving -->|"Yes"| Ignore["Ignore request"]
    Saving -->|"No"| Dirty{"Dirty edits?"}
    Dirty -->|"No"| Complete["Call onClose"]
    Dirty -->|"Yes"| Confirm["Show footer confirmation"]
    Confirm --> Keep["Keep editing"]
    Confirm --> Discard["Discard"]
    Keep --> Normal["Restore normal footer"]
    Discard --> Complete
```

## Footer Composition

The footer has two normal states.

In the normal state, the left side renders `footerExtras`. The right side renders, in order:

1. `footerStatus`.
2. The unsaved-changes chip when `dirty` is true.
3. `footerActions`.
4. Cancel.
5. Save.

When `confirming` is true, the normal controls are replaced by the text “Discard unsaved changes?” and Keep editing and Discard buttons. This prevents users from accidentally activating the normal Save or Cancel controls while deciding whether to abandon edits.

Footer extension points should remain focused on actions related to the current record. The drawer does not assign semantics to these nodes; callers own their click behavior, disabled state, and accessibility labels.

## Interaction and Accessibility Characteristics

The implementation provides several accessibility-oriented behaviors through its markup and shared primitives:

- The title is rendered through the drawer title primitive.
- The optional subtitle is associated with the drawer description primitive.
- Save remains associated with the form even though it is outside the form element in the DOM.
- Save errors use `role="alert"`.
- The unsaved-change indicator uses `role="status"`.
- Loading content is announced through `LoadingRegion`.
- Enter-key suppression is opt-in through a data attribute, so ordinary text inputs retain standard form behavior.

The actual focus management, dialog semantics, resize handle behavior, and keyboard handling supplied by the underlying Drawer primitive are not implemented in `AdminFormDrawer`; they are inherited from that shared UI primitive.

## Typical Usage

The following example shows the intended ownership split: the page controls open state and persistence, while the drawer owns the shared form shell.

```tsx
<AdminFormDrawer
  title="Edit customer"
  subtitle={customer.name}
  isOpen={isEditorOpen}
  onClose={() => setEditorOpen(false)}
  onSave={saveCustomer}
  saveLabel="Save customer"
  canSave={formIsValid}
  saving={saveState === 'saving'}
  loading={customerState === 'loading'}
  error={saveError}
  dirty={formIsDirty}
  dirtyDetail="Customer details"
  defaultWidth={820}
  storageKey="customer-editor-width"
  footerExtras={<DeleteCustomerButton />}
  footerActions={<PreviewCustomerButton />}
>
  <CustomerFields />
</AdminFormDrawer>
```

In production usage, the child fields should be controlled by the caller's form state and should expose appropriate labels, validation feedback, and input names. Controls that must not submit on Enter can opt into the drawer's suppression behavior:

```tsx
<SearchInput data-no-submit-on-enter="true" />
```

## Data and Control Flow

Ui Admin Form Drawer is a presentation and interaction shell. It receives state from its caller and emits close and save events back to that caller.

```mermaid
flowchart LR
    State["Caller state"] --> Props["Drawer props"]
    Props --> Render["Drawer rendering"]
    Render --> Input["User edits fields"]
    Input --> DirtyState["Caller tracks dirty state"]
    DirtyState --> Props
    Render --> Submit["User submits"]
    Submit --> SaveCallback["onSave callback"]
    SaveCallback --> Persistence["Caller persistence logic"]
    Persistence --> SaveState["saving and error state"]
    SaveState --> Props
    Render --> CloseRequest["Close request"]
    CloseRequest --> CloseCallback["onClose callback"]
    CloseCallback --> State
```

## Operational Guidance

### Choosing a Drawer Instead of a Modal

Use Ui Admin Form Drawer when users benefit from seeing the underlying list or record context while editing, or when the form needs more vertical or horizontal space than a modal provides. Use the corresponding modal pattern when the interaction is short and the surrounding page does not need to remain visible.

### Width Persistence

Provide a stable, entity-independent `storageKey` when users should retain their preferred panel width across visits. Use `defaultWidth` to establish a sensible first-open size. Avoid deriving the key from a transient record identifier unless each record genuinely needs an independent width preference.

### Save Lifecycle

Set `saving` before starting an asynchronous mutation. On success, close the drawer or update the record as appropriate. On failure, provide a user-facing `error` and clear `saving` so the user can correct the form and retry.

### Dirty State

Set `dirty` based on meaningful edits rather than merely mounting the form. Keep the value true until the save succeeds or the form is reset. Supply `dirtyDetail` when a generic “Unsaved changes” message does not identify the affected area clearly.

## Testing Considerations

Tests for a caller using Ui Admin Form Drawer should cover:

- Save is disabled while `loading` or `saving` is true.
- Save is disabled when `canSave` is false.
- A valid submit calls `onSave` once.
- Enter in a control marked with `data-no-submit-on-enter` does not save.
- Cancel closes a clean form.
- Cancel does not close a dirty form until Discard is selected.
- Keep editing restores the normal footer without closing.
- Save errors are exposed to assistive technology through the alert role.
- Footer extras and footer actions remain available in the normal state.
- The mobile layout does not depend on the resize handle.

## Boundaries and Non-Responsibilities

Ui Admin Form Drawer deliberately leaves these concerns to callers or other shared modules:

- Fetching and caching records.
- Domain-specific validation and field schemas.
- Mutation requests and retry policy.
- Toasts, navigation, or post-save redirects.
- Field-level error placement.
- The implementation details of Drawer focus management and resizing.
- Persistence of form drafts or rescue data.

Keeping these concerns outside the drawer makes the component reusable across administration forms while preserving a consistent interaction model.

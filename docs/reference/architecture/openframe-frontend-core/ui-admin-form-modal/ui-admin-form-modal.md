# Ui Admin Form Modal

The Ui Admin Form Modal module provides the shared modal shell for administrative forms in OpenFrame. It standardizes the dialog header, one- or two-column content layout, loading state, error presentation, guarded dismissal, and Cancel/Save actions.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` library and consumed by this frontend through the published library artifact. Its implementation is maintained in [`admin-form-modal.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/admin-form-modal.tsx).

## Purpose And Scope

`AdminFormModal` is the reusable orchestration layer for admin create and edit workflows. Callers provide the form fields and lifecycle callbacks; the shell owns the modal mechanics around those fields.

It addresses several consistency and reliability concerns:

- Provides one standard header and footer structure.
- Supports either a single content column or an explicit left and right column.
- Selects a wider panel automatically for two-column content.
- Keeps the footer outside the scrolling form content.
- Shows a stable loading placeholder while an entity is fetched.
- Prevents accidental duplicate saves by using one native form-submit path.
- Prevents accidental loss of dirty form state through a guarded close flow.
- Keeps save errors visible outside independently scrolling content regions.
- Prevents filter controls from submitting the form when Enter is pressed.
- Adds the opt-out attributes used to keep HubSpot from collecting form fields.

## Architecture Overview

The component is a presentational and interaction shell. It does not fetch records, validate domain data, submit network requests, or manage form field values. Those responsibilities remain with the caller.

```mermaid
flowchart TD
    Caller["Admin form caller"] --> Admin["AdminFormModal"]
    Admin --> Modal["ModalV2 shell"]
    Admin --> Header["Modal header and title"]
    Admin --> Content["Single or two-column content"]
    Admin --> Form["Native form submission"]
    Admin --> Footer["Cancel and Save footer"]
    Admin --> Guard["Guarded close confirmation"]
    Admin --> Loading["Loading region and skeleton"]
    Admin --> Error["Save error alert"]
    Form --> Callback["Caller onSave callback"]
    Guard --> Close["Caller onClose callback"]
```

### Component Boundary

The module exports one core component:

| Component | Responsibility |
| --- | --- |
| `AdminFormModal` | Composes the modal shell, form element, loading state, error state, close guard, and footer actions. |

The implementation composes primitives from the same frontend core library:

- `ModalV2`, `ModalV2Header`, `ModalV2Title`, `ModalV2Content`, `ModalV2TwoColumn`, and `ModalV2Footer` provide dialog structure and modal behavior.
- `Button` renders Cancel and Save controls.
- `useGuardedClose` and `UnsavedChangesChip` provide dirty-state protection and status feedback.
- `LoadingRegion` provides an accessible loading announcement.
- `UnifiedSkeleton` renders the default field-shaped placeholder.
- `HUBSPOT_DO_NOT_COLLECT_FORM_PROPS` marks the form as excluded from HubSpot collection.

## Public Component Contract

The component accepts a base props object plus one of two mutually exclusive layout shapes.

### Required Props

| Prop | Type | Description |
| --- | --- | --- |
| `title` | `ReactNode` | Primary modal title. |
| `isOpen` | `boolean` | Controls whether the component renders. A closed modal returns `null`. |
| `onClose` | `() => void` | Callback invoked after a permitted close operation. |
| `onSave` | `() => void` | Callback invoked after a permitted form submission. |
| `saveLabel` | `string` | Visible label for the Save button. |

### Optional State And Presentation Props

| Prop | Type | Default | Description |
| --- | --- | --- |
| `subtitle` | `ReactNode` | Not rendered | Secondary content below the title. It is rendered in a `div`, allowing badges and other block-level nodes. |
| `canSave` | `boolean` | `true` | Enables or disables saving. The submit handler also checks this value. |
| `saving` | `boolean` | `false` | Indicates that a save is in progress. Disables Cancel and Save and displays the Save button loading state. |
| `loading` | `boolean` | `false` | Replaces the form body with loading content and prevents saving. |
| `error` | `string \| null` | `null` | Error text rendered as an alert below the content region. |
| `loadingContent` | `ReactNode` | Not set | Custom loading content for bodies that are not naturally represented by form fields. |
| `footerExtras` | `ReactNode` | Not set | Secondary actions aligned to the left side of the footer. |
| `footerActions` | `ReactNode` | Not set | Additional primary actions placed next to Save. |
| `footerStatus` | `ReactNode` | Not set | Status text placed beside the footer controls. |
| `dirty` | `boolean` | `false` | Enables the unsaved-changes chip and guarded close confirmation. |
| `dirtyDetail` | `string` | Not set | Tooltip text describing what is dirty. |
| `size` | `ModalV2Size` | `medium` for one column | Requested panel size. Two-column layouts always use `wide`. |
| `contentClassName` | `string` | `space-y-[var(--spacing-system-lf)]` | Classes applied to ordinary one-column content. |

### Layout Props

Exactly one layout form should be provided:

- `children`: content for a single-column form.
- `leftColumn` and `rightColumn`: content for a two-column form. When both are present, the component automatically uses the `wide` modal size.

The layout union prevents callers from supplying `children` together with the two column slots at the type level.

## Lifecycle And State Flow

The caller owns the record and form state. `AdminFormModal` translates that state into predictable modal behavior.

```mermaid
stateDiagram-v2
    [*] --> Closed
    Closed --> Open : isOpen becomes true
    Open --> Loading : loading is true
    Loading --> Open : loading is false
    Open --> Saving : valid submit and canSave
    Saving --> Open : saving completes
    Open --> CloseRequested : Cancel or modal close
    CloseRequested --> Open : dirty close is rejected
    CloseRequested --> Closed : clean close or confirmation accepted
    Open --> ErrorVisible : error is present
    ErrorVisible --> Open : error is cleared
```

The component does not maintain an internal open, saving, or loading state. The parent changes those props in response to its own data and mutation lifecycle.

## Render Structure

When open, the component renders the following structure:

1. `ModalV2` receives the effective size and the guarded close callback.
2. `ModalV2Header` renders the title and optional subtitle.
3. A real `form` element wraps the content and error message.
4. The form body renders one of three mutually exclusive states:
   - Loading content or the default skeleton.
   - A two-column layout.
   - One-column content.
5. The error line is rendered after the body but before the footer.
6. `ModalV2Footer` renders extras, status, dirty-state feedback, additional actions, Cancel, and Save.
7. The confirmation dialog returned by `useGuardedClose` is rendered inside the modal tree.

```mermaid
flowchart TD
    Root["ModalV2"] --> Head["ModalV2Header"]
    Root --> Form["Native form"]
    Root --> Foot["ModalV2Footer"]
    Form --> Body{Loading?}
    Body -->|"Yes"| Load["LoadingRegion"]
    Body -->|"No, two columns"| Two["ModalV2TwoColumn"]
    Body -->|"No, one column"| One["ModalV2Content"]
    Form --> Alert["Optional error alert"]
    Foot --> Extras["Footer extras"]
    Foot --> Status["Status and dirty chip"]
    Foot --> Actions["Additional actions"]
    Foot --> Cancel["Cancel"]
    Foot --> Save["Save"]
```

## Form Submission Behavior

The shell deliberately uses the native form mechanism:

- The form receives a generated identifier from `useId`.
- The Save button uses `type="submit"` and references that identifier through its `form` attribute.
- The form `onSubmit` handler calls `preventDefault()` and invokes `onSave()` only when `canSave` is true and `saving` is false.
- The Save button is disabled while saving, while loading, or when `canSave` is false.
- The Save button has no separate `onClick` save handler. This makes form submission the single activation path and avoids duplicate requests.
- Enter in ordinary text inputs submits the form.
- An element with `data-no-submit-on-enter="true"` prevents Enter from submitting. This supports embedded filter or search controls that should consume Enter locally.

```mermaid
sequenceDiagram
    participant User
    participant Form as AdminFormModal form
    participant Parent as Caller
    participant API as Caller mutation
    User->>Form: Press Save or Enter
    Form->>Form: Check canSave and saving
    Form->>Parent: Invoke onSave
    Parent->>API: Submit form values
    API-->>Parent: Resolve or reject
    Parent-->>Form: Update saving and error props
```

## Loading Behavior

When `loading` is true, the component does not render the supplied form fields. This is intended for cold URL loads where the entity has not yet been fetched and there are no real values to submit.

### Custom Loading Content

If `loadingContent` is provided, it is wrapped in a `LoadingRegion` with the label `Loading`. This is appropriate for modal bodies that resolve into a table, list, master-detail view, or another shape that would not resemble a field form.

### Default Loading Content

Without `loadingContent`, the component renders six label-and-control skeleton pairs per placeholder column. The label widths intentionally vary to avoid making the placeholder look like repeated rendering artifacts.

The placeholder column count follows the effective panel size:

- `wide` produces two skeleton columns.
- Other sizes produce one skeleton column.

This is based on the panel width rather than only on whether `leftColumn` and `rightColumn` were supplied. A wide master-detail modal that uses `children` therefore receives a two-column placeholder and avoids a visible layout jump when its real content arrives.

## Close Protection And Dirty State

`dirty` activates two related behaviors:

- The footer displays `Unsaved changes`.
- `useGuardedClose` intercepts Cancel and modal close requests.

For a dirty form, the close guard asks for confirmation with the title `Discard unsaved changes?` and the body `Your edits have not been saved. Close and discard them?`. The caller's `onClose` callback runs only when the user confirms. For a clean form, the callback runs immediately.

The Cancel button is disabled while `saving` is true, so a mutation cannot be interrupted through this shell during its pending state. `dirtyDetail` is passed to the status chip as its native title, allowing callers to explain which part of the form has changes.

## Error Placement

When `error` is non-null, the component renders the value in a paragraph with `role="alert"`. The error is outside the scrolling content region and uses a non-shrinking layout slot.

This placement is especially important for two-column forms: the save error belongs to the operation as a whole, not to either column. Keeping it outside the column regions means it remains visible regardless of which column is scrolled.

## Footer Action Placement

The footer is divided into a left and right group:

- `footerExtras` belongs on the far left and is intended for secondary actions such as Delete or Preview.
- `footerStatus` appears in the right group before the primary controls.
- `dirty` contributes the unsaved-changes status chip in the right group.
- `footerActions` appears next to Save and is intended for related primary actions such as Publish or Mark Complete.
- Cancel precedes Save.

This distinction preserves visual proximity between related primary actions and the Save operation.

## Accessibility And Interaction Notes

The component delegates dialog focus management, focus containment, Tab handling, and focus restoration to `ModalV2`. It intentionally does not autofocus the first field. This prevents interactive fields such as comboboxes from opening unexpectedly on a URL-driven or cold load and lets the dialog establish the initial focus correctly.

Other accessibility-relevant behavior includes:

- `LoadingRegion` announces loading state.
- The save error uses `role="alert"`.
- The unsaved-changes indicator uses `role="status"`.
- The real form enables standard Enter-key submission and associates the external footer Save button with the form.
- The loading skeleton's decorative field shapes are hidden from assistive technology with `aria-hidden="true"`.
- HubSpot form-collection opt-out props are applied to the form.

## Integration Pattern

A caller should supply the domain-specific fields and keep mutation state outside the shell. A representative integration shape is:

```tsx
<AdminFormModal
  title="Edit policy"
  subtitle={policyName}
  isOpen={isOpen}
  onClose={closeModal}
  onSave={submitForm}
  saveLabel="Save policy"
  canSave={formIsValid}
  saving={mutationIsPending}
  loading={recordIsLoading}
  error={mutationError}
  dirty={formIsDirty}
  dirtyDetail="Policy rules"
>
  <PolicyFields />
</AdminFormModal>
```

For a two-column form, provide both slots instead of `children`:

```tsx
<AdminFormModal
  title="Edit configuration"
  isOpen={isOpen}
  onClose={closeModal}
  onSave={submitForm}
  saveLabel="Save"
  leftColumn={<PrimaryFields />}
  rightColumn={<AdvancedFields />}
/>
```

The snippets illustrate the contract; field components, validation, mutation calls, and record loading are owned by the caller.

## Design Constraints And Maintenance Guidance

- Keep domain logic out of `AdminFormModal`; the component should remain reusable across admin entities.
- Use `size` variants rather than adding call-site width classes. Two-column layouts are intentionally standardized as `wide`.
- Put non-form search and filter controls behind `data-no-submit-on-enter="true"` when Enter must not save.
- Use `loadingContent` when the resolved body has a different visual shape from a field grid.
- Pass a meaningful `dirtyDetail` when a modal contains multiple independently edited areas.
- Surface mutation failures through `error` so they remain visible outside scrolling content.
- Do not add a Save `onClick` handler alongside the submit handler; the form association is intentionally the only save activation path.
- Do not add first-field autofocus in the shell. Dialog focus behavior belongs to `ModalV2`.

## Dependency And Delivery Context

The OpenFrame OSS Frontend application consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library. The module is therefore delivered as library code rather than as an application-local implementation. The library source is the authoritative implementation reference for `AdminFormModal` and its surrounding UI primitives.

The component has no documented child module in the provided module tree. Related UI concerns are implemented by neighboring library modules, including the admin form drawer, modal guarded-close utilities, loading primitives, and modal primitives. They are referenced here as implementation dependencies rather than linked as documentation files because no corresponding generated documentation files were provided or verified.

## Source Reference

- [`AdminFormModal` source in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/admin-form-modal.tsx)

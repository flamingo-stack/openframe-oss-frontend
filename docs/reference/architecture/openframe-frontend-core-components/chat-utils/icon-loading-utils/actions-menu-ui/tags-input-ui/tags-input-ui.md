# Tags Input Ui

The Tags Input Ui module provides a controlled React field for entering, displaying, and removing a list of string tags. It is implemented by the OpenFrame OSS Library and consumed at runtime by applications in the OpenFrame OSS Frontend repository through the `@flamingo-stack/openframe-frontend-core` artifact.

The component combines a text input, an explicit Add button, removable badges, an optional tag limit, and a loading presentation that preserves the field's layout while tag data is being read.

## Module Ownership And Source

- **Runtime library:** OpenFrame OSS Library
- **Artifact:** `@flamingo-stack/openframe-frontend-core`
- **Component:** `TagsInput`
- **Source file:** [`tags-inputs.tsx` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/tags-input.tsx)
- **Local module role:** Re-exported or assembled as part of the `openframe-frontend-core-components` UI component collection

The module tree identifies one core component for this module: `TagsInput`. The implementation also contains private supporting functions for adding tags, rendering the tag list, rendering the Add button, and rendering the loading skeleton.

## Purpose And Responsibilities

Tags Input Ui is responsible for the interaction mechanics and presentation of a tag field:

1. It maintains the current, uncommitted text in local state.
2. It sends committed tags to the parent through `onChange`.
3. It trims whitespace before adding a tag.
4. It prevents duplicate tags using exact string comparison.
5. It prevents additions after `maxTags` is reached.
6. It supports Enter-key submission and an explicit Add button.
7. It renders each committed tag as a badge with an optional remove action.
8. It disables editing and removal when `disabled` is true.
9. It switches to a layout-preserving skeleton when `loading` is true or a loading scope is active.

It does not fetch tags, persist tags, normalize case, sort tags, or validate tag content beyond trimming and duplicate detection. Those policies belong to the parent or the surrounding application.

## Architecture Overview

The component is a controlled field. The parent owns the committed array, while `TagsInput` owns only the transient text currently in the input.

```mermaid
flowchart TD
    Parent["Parent Form State"] -->|"value and onChange"| TagsInput["TagsInput"]
    TagsInput --> Loaded["Loaded Tags Input"]
    TagsInput --> Loading["Tags Input Skeleton"]
    Loaded --> Input["Text Input"]
    Loaded --> AddButton["Add Button"]
    Loaded --> Tags["Tag Badges"]
    Loading --> SkeletonInput["Input Skeleton"]
    Loading --> SkeletonTags["Loading Badges"]
    Loading --> LoadingCount["Count Skeleton"]
```

### Component Responsibilities

| Part | Responsibility | State ownership |
|---|---|---|
| `TagsInput` | Selects loaded or loading presentation | Reads loading scope and props |
| `LoadedTagsInput` | Coordinates input, add, remove, and count behavior | Owns transient input text |
| `AddButton` | Commits the current input when enabled | Stateless |
| `Tags` | Displays committed tags and remove controls | Receives tags from parent state |
| `TagsInputSkeleton` | Mirrors the field layout while data is loading | Stateless presentation |

## Public Component Contract

The public component accepts `TagsInputProps`, which extends the shared `FieldControlProps` contract. The following module-specific props are visible in the implementation:

| Prop | Type | Default | Description |
|---|---|---:|---|
| `value` | `string[]` | Required | Current committed tags. |
| `onChange` | `(tags: string[]) => void` | Required | Receives the next committed tag array after an add or remove operation. |
| `placeholder` | `string` | `Add a tag...` | Text shown in the input while it is empty. |
| `className` | `string` | — | Additional class names for the outer field container. |
| `disabled` | `boolean` | `false` | Disables input, Add, and per-tag remove actions. |
| `maxTags` | `number` | — | Maximum number of committed tags. A count is displayed when supplied. |
| `inputClassName` | `string` | — | Additional class names for the text input. |
| `badgeClassName` | `string` | — | Additional class names applied to every tag badge. |
| `label` | `string` | — | Optional label associated with the input. |
| `loading` | `boolean` | `false` | Uses the loading layout instead of the editable field. |
| Shared field props | `FieldControlProps` | — | Additional field-control attributes and behavior forwarded to the underlying input through `fieldControlProps`. |

The implementation supplies an ID using the inherited `id` when present, or a generated React `useId` value otherwise. When a label is rendered, it targets that input ID.

## Data And State Model

The committed tag list is intentionally not duplicated inside the component. The parent passes `value`, and the component creates new arrays for updates.

```mermaid
flowchart LR
    InputText["Transient input text"] -->|"Trim"| Candidate["Candidate tag"]
    Candidate --> Duplicate{{"Already present?"}}
    Duplicate -->|"Yes"| Clear["Clear input only"]
    Duplicate -->|"No"| Limit{{"Maximum reached?"}}
    Limit -->|"Yes"| Keep["Keep current value"]
    Limit -->|"No"| Append["Append to value"]
    Append --> OnChange["Call onChange"]
    OnChange --> ParentState["Parent committed tags"]
```

### State Boundaries

- **Parent state:** `value`, the committed tags.
- **Component state:** `inputValue`, the uncommitted text field value.
- **Derived state:** whether the input and Add button are disabled because `disabled` is set or `maxTags` has been reached.
- **Loading state:** derived from either `useLoadingScope()` or the explicit `loading` prop.

Because the input text is local and the tag list is controlled, a parent update can replace the displayed tag list without interfering with the text currently being typed, unless the parent also changes the component lifecycle or props.

## Add And Remove Flow

A tag can be committed with Enter or with the Add button. Both paths use the same `handleAddTag` function.

```mermaid
sequenceDiagram
    participant User
    participant Field as TagsInput
    participant Parent as Parent Form
    User->>Field: Type tag text
    User->>Field: Press Enter or select Add
    Field->>Field: Trim input text
    alt Empty text
        Field-->>User: Ignore request
    else Duplicate tag
        Field->>Field: Clear transient input
    else Limit reached
        Field-->>User: Keep current tags
    else Valid new tag
        Field->>Parent: onChange with appended array
        Parent-->>Field: Render updated value
        Field->>Field: Clear transient input
    end
    User->>Field: Select remove on a badge
    Field->>Parent: onChange with filtered array
    Parent-->>Field: Render updated value
```

### Add Rules

The add operation applies these rules in order:

1. `inputValue.trim()` is calculated.
2. Empty trimmed text is ignored.
3. If the exact trimmed value is already in `value`, the transient input is cleared and no parent update is emitted.
4. If `maxTags` is truthy and the current tag count is at least the limit, no tag is added.
5. Otherwise, the trimmed value is appended and passed to `onChange`.
6. After a successful append, the transient input is cleared.

Duplicate comparison is case-sensitive. For example, `Network` and `network` are treated as different strings. The component also preserves insertion order and does not remove whitespace inside a tag.

### Remove Rules

Selecting a tag's remove button filters every item equal to the selected tag and passes the resulting array to `onChange`. Since additions reject duplicates, normal usage produces one remove action per distinct tag. Remove buttons are not rendered while the field is disabled.

## Loading Presentation

`TagsInput` checks `useLoadingScope()` and `props.loading`. If either is truthy, it renders `TagsInputSkeleton`; otherwise it renders `LoadedTagsInput`.

```mermaid
flowchart TD
    Start["Render TagsInput"] --> Scope["Read loading scope"]
    Scope --> LoadingDecision{{"Scope active or loading prop true?"}}
    LoadingDecision -->|"Yes"| Skeleton["Render TagsInputSkeleton"]
    LoadingDecision -->|"No"| Editable["Render LoadedTagsInput"]
    Skeleton --> Preserve["Preserve known tag badge positions"]
    Preserve --> Inert["Show inert Add button and input skeleton"]
    Editable --> Interactive["Enable editing and tag actions"]
```

The skeleton intentionally uses the same high-level layout as the loaded field:

- The label remains a real `Label` when one was supplied.
- The input area becomes an interactive-style input skeleton.
- The Add button remains visible but is disabled and inert.
- Known tags from `value` remain visible as loading badges with their content space held.
- The optional count becomes a short text-line skeleton.

This design avoids a large layout shift while tags are read. If the parent does not yet know any tags, the loading presentation does not invent placeholder badges.

## Layout And Styling

The implementation exposes two layout constants for consistent composition:

- `TAGS_INPUT_CLASS`: vertical spacing for the field, row, tag list, and count.
- `TAGS_INPUT_ROW_CLASS`: horizontal flex layout for the input and Add button.

The input field uses a shrinking flex child so the Add button remains inside narrow forms. Tags are rendered in a wrapping flex row. Badge styling is shared between loaded and loading states, which helps preserve dimensions while data is loading.

The component composes the following UI primitives from the OpenFrame OSS Library:

- `Badge` for each committed tag and its loading appearance.
- `Button` for Add and remove actions.
- `Input` for transient text entry.
- `Label` for accessible field labeling.
- `InteractiveSkeleton` and `TextLineSkeleton` for loading placeholders.
- `useLoadingScope` for ambient loading coordination.
- `cn` for merging class names.

The Add button uses an outline variant and a plus icon. Each remove action uses a transparent inline icon button with an accessible label in the form `Remove {tag} tag`.

## Interaction And Accessibility

The component supports the following interaction behavior:

- The label is associated with the input through `htmlFor` and the generated or supplied input ID.
- Enter submits the current tag and prevents the browser's default key behavior.
- The Add button is a `type="button"`, so it does not implicitly submit an enclosing form.
- The Add button is disabled for empty input, disabled fields, and reached limits.
- The input is disabled for disabled fields and reached limits.
- Remove controls are omitted when the field is disabled.
- Remove controls expose tag-specific accessible labels.
- Loading mode prevents editing by replacing the live controls with inert loading UI.

Consumers should still provide a meaningful `label` or an appropriate accessible name through the shared field-control props when the surrounding form does not provide one.

## Integration Pattern

The component is intended to be used as a controlled field. The parent should initialize an array, pass it as `value`, and replace it when `onChange` fires.

```tsx
<TagsInput
  label="Labels"
  value={tags}
  onChange={setTags}
  placeholder="Add a label..."
  maxTags={5}
/>
```

The example describes the component contract without assuming a repository-local import path. The actual import should use the application's configured export surface for `@flamingo-stack/openframe-frontend-core`.

### Controlled Update Example

```tsx
const [tags, setTags] = useState<string[]>([]);

return (
  <TagsInput
    label="Device tags"
    value={tags}
    onChange={setTags}
    disabled={isSaving}
  />
);
```

When persistence is asynchronous, the parent can use `loading` while the initial tag set is being read and `disabled` while a later update is being saved. These concerns are separate: `loading` changes the presentation, while `disabled` prevents editing in the loaded presentation.

## Edge Cases And Behavioral Notes

- An input containing only spaces is ignored.
- A duplicate clears the input but does not call `onChange`.
- The maximum is enforced before appending a new tag.
- A falsy `maxTags` value disables limit behavior and suppresses the count. Use a positive number for a visible, enforced limit.
- The count is rendered as `{current}/{maxTags} tags` when `maxTags` is supplied.
- Removing a tag does not alter the transient input text.
- Tag values are compared exactly; no lowercasing or Unicode normalization occurs.
- Empty `value` arrays render no tag list.
- The loading view uses the supplied `value` only to preserve the shape of already-known tags; it does not provide remove actions.
- `className`, `inputClassName`, and `badgeClassName` customize different layout layers and should be applied at the intended level.

## Dependency And System Context

Within the OpenFrame OSS Frontend ecosystem, this module is supplied by the pinned OpenFrame OSS Library frontend-core artifact. The frontend consumes `@flamingo-stack/openframe-frontend-core` from the package preview URL recorded for the repository's dependency graph. Tags Input Ui therefore follows the library's shared primitives and styling conventions rather than implementing standalone input, button, badge, or loading systems.

```mermaid
flowchart LR
    Frontend["OpenFrame OSS Frontend"] -->|"Consumes frontend-core artifact"| Library["OpenFrame OSS Library"]
    Library --> TagsModule["Tags Input Ui"]
    TagsModule --> FieldPrimitives["Input, Label, Button, Badge"]
    TagsModule --> LoadingPrimitives["Loading Scope and Skeletons"]
    TagsModule --> IconPrimitives["Plus and X icons"]
    Frontend --> ParentForms["Application Forms"]
    ParentForms -->|"value and onChange"| TagsModule
```

Tags Input Ui is a presentation and interaction boundary, not a data-service boundary. Network reads, writes, persistence, error handling, and domain-specific tag validation must be implemented by the consuming form or hook.

## Maintenance Guidance

When changing this module:

1. Preserve the controlled `value` and `onChange` contract unless a versioned API change is intended.
2. Keep loaded and loading layouts structurally aligned to avoid visual shifts.
3. Route Enter and Add-button behavior through the same add path so validation stays consistent.
4. Preserve exact duplicate and limit semantics unless the product explicitly requires normalization.
5. Keep remove controls keyboard accessible and retain tag-specific accessible labels.
6. Test disabled, loading, empty, duplicate, limit, add, remove, and narrow-layout cases.
7. Coordinate changes to shared primitives with the OpenFrame OSS Library because this module imports them from that artifact.

## Verification Checklist

- A new non-empty tag is appended once.
- Whitespace around a new tag is removed.
- Empty and whitespace-only values do not update the parent.
- Duplicate values do not update the parent.
- Enter and Add use identical validation.
- `maxTags` disables further entry and displays the count.
- Removing a tag returns the expected filtered array.
- Disabled mode removes tag actions and disables entry.
- Loading mode renders the skeleton and does not expose editing controls.
- A supplied field ID is honored, and a generated ID connects the label when no ID is supplied.
- Known tags retain visible space during loading.

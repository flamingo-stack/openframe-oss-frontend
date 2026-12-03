# Features Changelog Manager

The Features Changelog Manager is a reusable client-side editor for maintaining an ordered collection of changelog entries. It is published by the OpenFrame Frontend Core library and consumed by this application through the `@flamingo-stack/openframe-frontend-core` package.

The component provides a compact list editor with expandable entry forms. It supports adding, editing, deleting, and reordering-by-position-preservation of entries, while optionally adding per-entry visibility and tag metadata. The component is controlled: the parent owns the entry array and receives every change through `onChange`.

Source implementation: [Features Changelog Manager source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/changelog-manager.tsx)

## Purpose And Scope

The Features Changelog Manager solves the presentation and interaction concerns of editing release-style content without owning persistence, validation, networking, or submission. Its responsibilities are to:

- Display a titled collection of changelog entries.
- Keep individual entries collapsed or expanded for efficient editing.
- Create blank entries with appropriate optional defaults.
- Update entry fields immutably and notify the parent.
- Remove entries and keep expansion state aligned with the remaining positions.
- Optionally show public or internal visibility.
- Optionally show and edit a tag selected from caller-provided options.
- Render an empty state when no entries exist.

The parent remains responsible for loading data, saving changes, validating required fields, handling errors, and deciding which labels or tag values are appropriate for its domain.

## Module Architecture

The module consists of one exported component and one exported option type. The component assembles shared user-interface primitives from the OpenFrame Frontend Core library, while the product-release entry shape is supplied by the library's product-release types.

```mermaid
flowchart TD
    Parent["Parent Form Or Page"] -->|"entries and onChange"| Manager["ChangelogManager"]
    Manager -->|"renders"| Header["Collection Header"]
    Manager -->|"renders"| Cards["Expandable Entry Cards"]
    Cards -->|"uses"| Fields["Input, Textarea, And Select"]
    Cards -->|"uses"| Actions["Expand, Visibility, And Delete Actions"]
    Manager -->|"emits updated array"| Parent
    Manager -->|"uses type"| EntryType["ChangelogEntry"]
    Manager -->|"uses primitives"| Ui["Shared UI Components"]
```

### Source And Runtime Ownership

The module is not implemented locally in the application repository. Its implementation comes from the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core`, pinned by this repository to the preview package version `0.0.977`.

At runtime, an application imports the component from the library package and supplies application-owned state. The library supplies the component implementation, shared controls, styling conventions, and the `ChangelogEntry` type.

## Public Components And Types

### ChangelogManager

`ChangelogManager` is a controlled React component. Its visible state is derived from `entries`; its local state only tracks which positional entries are expanded.

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `title` | `string` | Required | Label displayed above the entry list. |
| `entries` | `ChangelogEntry[]` | Required | Current ordered entries supplied by the parent. |
| `onChange` | `(entries: ChangelogEntry[]) => void` | Required | Callback invoked after add, edit, visibility, or delete operations. |
| `className` | `string` | `''` | Additional classes appended to the outer container. |
| `expandAll` | `boolean` | `false` | Expands all entries initially and when the flag or entry count changes while enabled. |
| `showVisibilityToggle` | `boolean` | `false` | Adds a public or internal visibility toggle to every entry header. |
| `tagOptions` | `readonly ChangelogTagOption[]` | Undefined | Enables a tag selector and header badge for entries. |
| `tagLabel` | `string` | `'Tag'` | Label and placeholder text for the tag selector. |
| `titleLabel` | `string` | `'Title'` | Label for the entry title field. |
| `titlePlaceholder` | `string` | Product-release example | Placeholder for the entry title input. |
| `descriptionLabel` | `string` | `'Description'` | Label for the entry description field. |
| `descriptionPlaceholder` | `string` | Product-release example | Placeholder for the entry description textarea. |

The props interface is internal to the source file rather than exported. Consumers use the component's inferred JSX contract from the package export.

### ChangelogTagOption

`ChangelogTagOption` describes one selectable tag:

| Property | Type | Description |
| --- | --- | --- |
| `value` | `string` | Stored in the entry's `tag` field. |
| `label` | `string` | Human-readable text shown in the select and header badge. |

The component accepts the options as a read-only array, so callers can preserve an immutable shared configuration.

### ChangelogEntry

`ChangelogEntry` is imported from the library's product-release type module. The component uses the following fields:

- `title`: required by the editor's visual label and used as the collapsed header summary.
- `description`: optional text rendered in the expanded textarea.
- `visibility`: optionally set to `public` or `internal` when visibility controls are enabled.
- `tag`: optionally set when tag options are supplied.

The component does not enforce non-empty titles or validate tag values. A newly added entry intentionally starts with an empty title and description so the parent can apply its own form-level validation.

## User Interface Structure

The rendered structure has three layers:

1. An outer vertical stack containing the manager.
2. A heading row with the supplied title and an `Add Entry` button.
3. One card per entry, followed by an empty-state panel when the collection is empty.

Each card contains an always-visible header and conditionally rendered expanded content.

```mermaid
flowchart TD
    Root["Features Changelog Manager"] --> Heading["Title And Add Entry Button"]
    Root --> List["Entry List"]
    List --> Header["Entry Header"]
    Header --> Summary["Title Or New Entry Placeholder"]
    Header --> Expand["Expand Or Collapse"]
    Header --> Visibility["Optional Public Or Internal Toggle"]
    Header --> TagBadge["Optional Tag Badge"]
    Header --> Delete["Delete Entry"]
    Header --> Form["Expanded Form"]
    Form --> TitleInput["Title Input"]
    Form --> DescriptionInput["Description Textarea"]
    Form --> TagSelect["Optional Tag Select"]
    Root --> Empty["Empty State When No Entries Exist"]
```

The shared controls used by the component are `Button`, `Input`, `Label`, `Select`, `SelectContent`, `SelectItem`, `SelectTrigger`, `SelectValue`, `StatusBadge`, and `Textarea`. Icons communicate add, delete, expansion, and visibility actions.

## State Model

The component has two categories of state:

- **Controlled content state:** `entries` is owned by the parent and replaced through `onChange`.
- **Local presentation state:** `expandedIndices` is a set of numeric positions identifying expanded entries.

The expansion set is positional rather than identity-based. This matches the implementation's `key={index}` rendering strategy and means that deletion must shift positions after the removed entry.

```mermaid
stateDiagram-v2
    [*] --> Collapsed
    Collapsed --> Expanded: Toggle entry
    Expanded --> Collapsed: Toggle entry
    Collapsed --> Expanded: Add entry
    Expanded --> Collapsed: Remove entry or shift position
    [*] --> AllExpanded
    AllExpanded --> Expanded: expandAll disabled
    Expanded --> AllExpanded: expandAll enabled with entries
```

### Initial Expansion

The initial `expandedIndices` value is calculated lazily:

- When `expandAll` is true and entries exist, every index is expanded.
- Otherwise, no entries are expanded.

The component also tracks the previous `expandAll` value and entry count. During rendering, it synchronizes expansion when either changes. This supports two important cases:

- Turning `expandAll` on expands all existing entries.
- An enrichment process appending entries while `expandAll` remains true expands the new collection immediately.

### Expansion And Deletion Invariants

The component maintains these presentation invariants:

- An expanded index always refers to the current positional list where possible.
- Removing an entry removes its index from the expansion set.
- Entries after a removed position are shifted down by one.
- Adding an entry expands the new final position.

Because entries are addressed by index, callers should avoid replacing the order unexpectedly while the user is editing, or accept that expansion follows positions rather than stable entry identifiers.

## Interaction And Data Flow

All content mutations use a copy of the current array. The component never mutates the `entries` prop in place.

```mermaid
sequenceDiagram
    participant User as User
    participant Manager as ChangelogManager
    participant Parent as Parent State Owner
    participant Backend as Persistence Layer
    User->>Manager: Add, edit, toggle visibility, or delete
    Manager->>Manager: Build updated entry array
    Manager->>Parent: onChange(updated entries)
    Parent->>Parent: Validate or transform form state
    Parent->>Backend: Persist when form workflow submits
    Backend-->>Parent: Save result
    Parent-->>Manager: Render updated entries
```

### Add Entry

When the user selects `Add Entry`, the component appends an entry with:

- An empty `title`.
- An empty `description`.
- `visibility: 'public'` when visibility controls are enabled.
- The first tag option's value when tag options are supplied and non-empty.

The new final index is added to `expandedIndices`, so the entry opens ready for editing.

### Update Entry Fields

Title, description, and tag changes all use the same update path. The component:

1. Copies the current entries array.
2. Replaces the selected entry with a shallow copy.
3. Writes the selected field with the new string value.
4. Calls `onChange` with the updated array.

The title input prevents the Enter key from submitting or creating an unintended action inside the field.

### Toggle Visibility

Visibility is available only when `showVisibilityToggle` is true. The current value defaults to `public` when absent. Toggling changes `public` to `internal` and every other value to `public`, then emits the new array.

The header uses an eye icon for public entries and an eye-off icon for internal entries. The button title communicates the resulting meaning to assistive technology and pointer users.

### Select A Tag

When `tagOptions` is present, the expanded form renders a select control. The selected value is stored as `entry.tag`. The header also renders a status badge when the current value maps to a known option label.

New entries start with the first option only when the options array has at least one element. If an entry contains a tag not present in the supplied options, the editor does not display a badge for it, but it preserves the underlying entry value until another update occurs.

### Remove Entry

Removing an entry filters it from the controlled collection and adjusts the expansion set. Positions before the removed index stay unchanged, positions after it decrement by one, and the removed position is omitted.

## Display And Accessibility Behavior

The component uses semantic form primitives and explicit button types:

- Action buttons use `type="button"`, preventing accidental parent-form submission.
- Labels identify the title, description, and optional tag controls.
- The visibility button includes a title that identifies whether the entry is visible to investors or internal only.
- The title summary is truncated in the collapsed header to keep long content from expanding the layout.
- Empty entries are clearly identified as `New entry (click to edit)`.
- The description textarea defaults to two rows.

The component does not provide a separate validation message, drag-and-drop ordering control, keyboard shortcut system, or confirmation dialog for deletion. Those behaviors belong to the surrounding form if required.

## Rendering And Styling Conventions

The component follows the OpenFrame Design System conventions exposed by the shared UI primitives and utility classes:

- The outer manager uses a vertical spacing stack.
- Entry cards use rounded borders and surface backgrounds.
- Expanded content is separated from the header by a top border.
- Inputs use the base background surface.
- Error styling is applied to the delete action.
- Visibility uses accent styling for public entries and secondary text styling for internal entries.
- Optional tags use the shared `StatusBadge` with the button variant.

The `className` prop is applied only to the outer container, allowing a parent to control layout without changing card internals.

## Integration Guidance

A typical integration should treat the component as one section within a larger release or update editor:

1. Load a `ChangelogEntry[]` from the parent form's data source.
2. Pass a stable `onChange` handler that updates the parent draft state.
3. Enable `expandAll` after an enrichment workflow if callers want generated entries immediately visible.
4. Pass `showVisibilityToggle` only for workflows that persist visibility semantics.
5. Pass `tagOptions` when the backend recognizes a finite set of tags.
6. Validate required titles before submission.
7. Persist the final parent-owned array through the appropriate API or mutation layer.

For product-release wording, the default labels and placeholders can be used unchanged. For other content types, the label and placeholder props allow the same editor to be reused without changing its data flow.

## Example Configuration

The following example illustrates the component contract. It is intentionally framework-level pseudocode rather than a route or application-specific implementation.

```tsx
<ChangelogManager
  title="Release Changelog"
  entries={entries}
  onChange={setEntries}
  expandAll={isEnriched}
  tagOptions={[
    { value: 'feature', label: 'Feature' },
    { value: 'fix', label: 'Fix' },
  ]}
  showVisibilityToggle={false}
/>
```

For an investor-facing update editor, a caller can enable visibility and customize the field vocabulary:

```tsx
<ChangelogManager
  title="Investor Update Changes"
  entries={entries}
  onChange={setEntries}
  showVisibilityToggle
  tagOptions={updateTagOptions}
  tagLabel="Update Type"
  titleLabel="Headline"
  descriptionLabel="Investor-facing detail"
/>
```

## Edge Cases And Operational Considerations

- **Empty collection:** The component shows an empty-state message and an `Add Entry` action remains available.
- **Empty title:** An entry can be created and saved in local component state without a title; parent validation must reject it if required.
- **Empty tag options:** The tag selector is not rendered with useful values, and new entries receive no tag default.
- **Missing visibility:** Missing visibility is treated as public for display and toggle behavior.
- **Unknown tag:** Unknown values remain in the data but do not produce a header badge.
- **Entry count changes:** With `expandAll` enabled, count changes cause the full current set to expand.
- **External reordering:** Expansion follows indices, not stable entry identifiers.
- **Delete while expanded:** Expansion positions are recalculated so later entries retain their expanded or collapsed status as far as positional mapping permits.
- **Persistence failure:** No persistence is attempted by the component; the parent must retain or restore draft state after an error.

## Testing Considerations

Tests around this module should focus on observable controlled-component behavior:

- Rendering the title, add button, and empty state.
- Adding an entry with the correct optional defaults.
- Automatically expanding a newly added entry.
- Editing title, description, and tag fields through `onChange`.
- Toggling public and internal visibility.
- Removing an entry and preserving expansion positions for entries that remain.
- Applying `expandAll` on initial render and after an entry count change.
- Showing a tag badge only when a tag maps to an option.
- Rendering custom labels and placeholders.
- Preventing title-field Enter from triggering an unintended form submission.

The component itself does not define a persistence boundary, so API tests and backend validation should be kept in the parent feature's test suite.

## Dependencies And Related Concepts

The module depends on the following library-level concepts:

- `ChangelogEntry` from the product-release type definitions for the content model.
- Shared form and display primitives from the library's UI component exports.
- React state for local expansion behavior.
- Lucide icons for action affordances.

The component is adjacent in the library to changelog section management and product-release presentation capabilities, but this document does not assume a local documentation file for those modules. Refer to the owning feature's documentation for persistence, release lifecycle, and page-level composition details.

## Summary

The Features Changelog Manager is a focused, reusable editor for ordered changelog content. Its controlled data contract keeps domain state and persistence in the parent, while its local presentation state provides efficient expansion behavior. Optional visibility, tagging, and customizable copy let the same component support product releases and investor-oriented updates without coupling the editor to a particular backend workflow.

# Features Array Entry Manager

The Features Array Entry Manager is a reusable React client component from the `@flamingo-stack/openframe-frontend-core` package. It presents and edits a list of object-shaped entries whose primary value is stored under a caller-selected property. The component supports immediate persistence, staged draft editing, optional secondary title fields, custom row labels, bounded list sizes, ordered insertion, deletion, and multiline paste handling.

The OpenFrame OSS Frontend consumes this component from the OpenFrame OSS Library package. The component itself does not fetch data or call an API; the owning screen supplies the current entries and decides how `onChange` persists them.

## Module Position

The module contains one core component:

- `ArrayEntryManager` from `openframe-frontend-core/src/components/features/array-entry-manager.tsx`

The implementation is owned by the OpenFrame OSS Library and is executed by applications that consume the library. Its source is available in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/array-entry-manager.tsx).

## Architecture Overview

The component is a controlled list editor with an optional local draft layer. In immediate mode, the parent remains the source of truth. In save-required mode, the component renders a local draft and sends it to the parent only when the user activates the save action, except for the multiline paste path described below.

```mermaid
flowchart TD
    Parent["Owning Feature"] -->|"items and configuration"| Manager["ArrayEntryManager"]
    Manager -->|"renders"| Rows["Editable Entry Rows"]
    Rows -->|"uses"| Inputs["Input Controls"]
    Rows -->|"uses"| Actions["Add, Save, and Remove Actions"]
    Manager -->|"onChange"| Parent
    Manager -->|"uses"| Ui["Button, Input, and Label"]
```

### Runtime Dependency Boundary

The component is part of the `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository. The relevant ecosystem relationship is:

- OpenFrame OSS Frontend consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library at the pinned package preview URL recorded for this application.
- `ArrayEntryManager` uses the library's shared `Button`, `Input`, and `Label` UI primitives.
- `lucide-react` supplies the add, delete, save, and loading icons.
- React supplies state, effect, node, and clipboard event types and runtime behavior.

```mermaid
flowchart LR
    Frontend["OpenFrame OSS Frontend"] -->|"consumes"| Core["OpenFrame Frontend Core"]
    Core -->|"exports"| Manager["ArrayEntryManager"]
    Manager -->|"renders"| Button["Button"]
    Manager -->|"renders"| Input["Input"]
    Manager -->|"renders"| Label["Label"]
    Manager -->|"icons"| Lucide["lucide-react"]
    Manager -->|"state and effects"| React["React"]
```

## Component Contract

`ArrayEntryManager` is generic over `T extends object`, allowing the caller to preserve domain-specific fields while editing one or two string-like properties.

### Required Inputs

| Property | Type | Purpose |
| --- | --- | --- |
| `title` | `ReactNode` | Heading content for the editor, including optional badges or other composed content. |
| `items` | `T[]` | Current entries supplied by the parent. |
| `onChange` | `(items: T[]) => void \| Promise<void>` | Receives committed entries. Async handlers are supported. |
| `fieldKey` | `keyof T` | Property edited by the primary input and populated for newly created entries. |
| `placeholder` | `string` | Placeholder for the primary input. |
| `emptyMessage` | `string` | Message shown when the working list has no entries. |
| `addButtonText` | `string` | Label for the add-entry button. |

### Optional Inputs

| Property | Type | Behavior |
| --- | --- | --- |
| `saveButtonText` | `string` | Save label in staged mode. Defaults to `Save Changes`. |
| `icon` | `ReactNode` | Content displayed at the leading edge of every row. |
| `className` | `string` | Additional classes on the outer container. |
| `requireSave` | `boolean` | Switches from immediate commits to draft editing. Defaults to `false`. |
| `onDirtyChange` | `(isDirty: boolean) => void` | Notified when staged edits become dirty or are successfully saved. |
| `renderLabel` | `(item: T, index: number) => ReactNode` | Renders custom content above the editable fields in each row. |
| `titleFieldKey` | `keyof T` | Enables a second, name-like input above the primary input. |
| `titlePlaceholder` | `string` | Placeholder for the secondary input. Defaults to `Name`. |
| `isSaving` | `boolean` | Disables the save button and displays a spinner and `Saving...`. |
| `maxItems` | `number` | Maximum number of entries. At the cap, the add button is disabled. |
| `addPosition` | `'start' \| 'end'` | Controls insertion position. Defaults to `start`; `end` preserves ordered-list semantics. |

## State And Data Ownership

The component maintains two pieces of local state:

- `draftItems`, initialized from `items`, used when `requireSave` is enabled.
- `isDirty`, which tracks whether the staged draft differs because of a local edit.

The rendered collection is selected as follows:

```mermaid
flowchart TD
    Props["Parent items"] --> Mode{"Require Save?"}
    Mode -->|"No"| Immediate["Render parent items"]
    Mode -->|"Yes"| Draft["Render draft items"]
    Draft --> Edit["Add, update, or remove"]
    Edit --> Dirty["Set draft and mark dirty"]
    Dirty --> Save["Save button"]
    Save --> Commit["Await onChange"]
    Commit --> Clean["Clear dirty state"]
    Immediate --> CommitNow["Commit each edit through onChange"]
```

When the parent provides a new `items` reference, the component synchronizes its draft only when it is neither dirty nor saving. This prevents a parent refresh from overwriting edits that are still being entered or a save that is still in flight. The synchronization is implemented during rendering so the displayed rows can switch to the refreshed list without first committing one frame of stale draft data.

## Editing Modes

### Immediate Mode

With `requireSave` omitted or set to `false`, `items` is the working list. Adding, removing, or changing a value calls `onChange` immediately through an internal `commit` function. The commit function converts synchronous and asynchronous handlers to a promise and logs rejected writes to the console with the `[ArrayEntryManager] onChange failed:` prefix.

This mode is appropriate when the parent can update its source data after each interaction or when each list mutation is independently persistable.

### Staged Save Mode

With `requireSave={true}`:

1. The component edits `draftItems` rather than `items`.
2. The first local mutation sets `isDirty` to `true`.
3. The save button appears beside the add button.
4. Clicking save awaits `onChange(draftItems)`.
5. The dirty flag is cleared only after the promise resolves.
6. While `isSaving` is true, the save button is disabled and displays a loading spinner.

A rejected save is not caught inside `handleSave`, so the dirty state is not cleared when the consumer's save promise rejects. This keeps the unsaved-change indicator active and leaves retry behavior to the parent or surrounding form workflow.

The `onDirtyChange` callback is invoked from an effect whenever the dirty state changes. Consumers can use it to guard navigation or show an unsaved-changes indicator outside the component.

## Entry Lifecycle

### Adding Entries

The add action creates an object containing an empty value at `fieldKey`:

```typescript
const newItem = { [fieldKey]: '' } as T;
```

If `maxItems` is defined and the working list already reaches the limit, the action returns without changing the list. Otherwise, the new entry is prepended by default. Setting `addPosition="end"` appends it instead, which is useful when list order carries meaning.

### Updating Entries

Each primary input updates the selected property at its row index. When `titleFieldKey` is supplied, the secondary input updates that property using the same immutable row replacement pattern. Both inputs suppress the Enter key so typing does not accidentally submit an enclosing form.

The row uses the array index as its React key. This keeps the implementation simple, but callers should avoid relying on row-local state inside custom renderers that must survive reordering or deletion.

### Removing Entries

The delete action filters out the selected index and routes the resulting array through the current working-list setter. In immediate mode this commits at once; in staged mode it updates the draft and marks it dirty.

### Empty State

When the selected working list contains no entries, the component renders the supplied `emptyMessage` inside a bordered surface. The empty state is based on `workingItems`, so it reflects drafts in staged mode and parent data in immediate mode.

## Multiline Paste Behavior

The primary input recognizes pasted text containing multiple non-empty lines. It trims each line, removes blank lines, and treats line endings in `LF`, `CRLF`, and `CR` formats equivalently.

- A single line is left to the browser's normal paste behavior.
- Multiple lines prevent the default paste.
- If the current primary field is empty, the first line fills that row and the remaining lines become new rows immediately after it.
- If the current primary field already has a value, every pasted line becomes a new row after the current row.

The implementation constructs additional entries with only `fieldKey` populated. It then calls `commit` with the resulting array.

```mermaid
flowchart TD
    Paste["Paste text into primary input"] --> Split["Split, trim, and remove blank lines"]
    Split --> One{"One non-empty line?"}
    One -->|"Yes"| Native["Allow normal paste"]
    One -->|"No"| Prevent["Prevent default paste"]
    Prevent --> Current{"Current field empty?"}
    Current -->|"Yes"| Fill["Fill current row with first line"]
    Fill --> Rest["Insert remaining lines after current row"]
    Current -->|"No"| Insert["Insert all lines after current row"]
    Rest --> Commit["Commit resulting array"]
    Insert --> Commit
```

### Paste Integration Consideration

The multiline paste handler reads from `items` and calls `commit` directly rather than routing through `workingItems` and `setWorkingItems`. Consequently, multiline paste follows the immediate commit path even when `requireSave` is enabled, and it does not mark the draft dirty through the staged setter. Consumers using staged mode should account for this behavior when relying on multiline paste.

## Rendering And Interaction Structure

Each entry is rendered as a bordered row containing:

1. An optional icon region.
2. A flexible content region with `min-w-0`, allowing wide custom labels to truncate instead of forcing the row beyond its container.
3. An optional custom label or badge.
4. An optional title input.
5. The primary input.
6. A transparent delete button styled with the error color.

The header contains the supplied title and action controls. The save action is conditional on both `requireSave` and `isDirty`; the add action is always available unless `maxItems` has been reached.

```mermaid
flowchart LR
    Header["Title and Actions"] --> Row["Entry Row"]
    Row --> Icon["Optional Icon"]
    Row --> Content["Flexible Content"]
    Content --> Label["Custom Label"]
    Content --> Name["Optional Name Input"]
    Content --> Value["Primary Value Input"]
    Row --> Delete["Delete Button"]
```

## Integration Example

The following example shows a staged editor for entries with a display name and URL-like value. The example uses generic application state; persistence belongs to the parent.

```tsx
import { useState } from 'react';
import { ArrayEntryManager } from '@flamingo-stack/openframe-frontend-core';

type ResourceEntry = {
  name: string;
  url: string;
};

export function ResourceEditor() {
  const [entries, setEntries] = useState<ResourceEntry[]>([]);
  const [saving, setSaving] = useState(false);

  const saveEntries = async (nextEntries: ResourceEntry[]) => {
    setSaving(true);
    try {
      // Persist nextEntries through the owning feature's API or data layer.
      setEntries(nextEntries);
    } finally {
      setSaving(false);
    }
  };

  return (
    <ArrayEntryManager<ResourceEntry>
      title="Resources"
      items={entries}
      onChange={saveEntries}
      fieldKey="url"
      titleFieldKey="name"
      placeholder="https://example.com/resource"
      titlePlaceholder="Resource name"
      emptyMessage="No resources have been added."
      addButtonText="Add resource"
      requireSave
      isSaving={saving}
      maxItems={20}
      addPosition="end"
    />
  );
}
```

## Persistence And Error Handling

`ArrayEntryManager` deliberately stops at the UI and state boundary:

- It does not validate URLs, identifiers, or domain-specific fields.
- It does not deduplicate entries.
- It does not issue network requests.
- It does not transform the generic object beyond assigning the selected field keys.
- It delegates successful persistence and post-save parent updates to `onChange`.

For immediate mode, rejected `onChange` promises are caught and logged so they do not become unhandled rejections. For staged save mode, `handleSave` awaits the consumer promise and clears the dirty state only on success. Consumers should expose a user-facing error state around their persistence function if a failed write needs more than a console message.

## Accessibility And UX Notes

The component delegates accessible control behavior to the shared `Button`, `Input`, and `Label` primitives. Consumers should provide meaningful `title`, `placeholder`, `emptyMessage`, and button text because these values form the primary user-facing explanation of the editor. The delete control uses an icon-only button, so the shared `Button` implementation or the consuming design system should provide an accessible name for icon-only actions if it does not do so automatically.

The component prevents Enter in both text inputs. This avoids accidental form submission but also means callers should provide another explicit submit or save path when the editor is nested in a form.

## Testing And Maintenance Guidance

Changes to this module should preserve the following behavioral cases:

- Immediate add, update, and remove operations call `onChange` with the expected array.
- Staged mutations update the draft without calling `onChange` until save.
- A successful staged save clears dirty state; a rejected save leaves it dirty.
- `isSaving` disables save and changes its label and icon.
- `maxItems` disables add at the exact cap.
- `addPosition` inserts at the beginning or end as configured.
- The optional title field updates a second property without changing the primary value.
- Single-line paste uses native input behavior.
- Multiline paste handles all supported newline formats and blank lines.
- Empty lists render the caller-provided empty message.
- Parent refreshes do not overwrite an active draft or a save in progress.

When changing paste behavior, verify whether staged mode should continue to commit pasted rows immediately or should instead update `draftItems` and set `isDirty`. That distinction is part of the current component contract in practice.

## Source And Ownership

The `ArrayEntryManager` implementation is supplied by the OpenFrame OSS Library, not defined locally in the OpenFrame OSS Frontend application. The frontend consumes the library artifact at the pinned dependency version recorded in the repository ecosystem metadata. Refer to the [source implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/array-entry-manager.tsx) when reviewing implementation details or coordinating changes across the library and its consuming applications.

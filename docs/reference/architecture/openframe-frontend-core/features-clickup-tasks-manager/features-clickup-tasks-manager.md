# Features Clickup Tasks Manager

The Features Clickup Tasks Manager module provides a controlled React interface for maintaining a list of ClickUp task references. It is implemented in the shared `@flamingo-stack/openframe-frontend-core` library and is consumed by this repository's web application. The module combines a domain-specific wrapper, `ClickUpTasksManager`, with the reusable `ArrayEntryManager` interaction engine.

The module is intentionally narrow: it stores ClickUp task identifiers and delegates persistence, task hydration, and surrounding form behavior to its host.

## Purpose and Scope

The Features Clickup Tasks Manager module is used when an application needs to:

- Display a labeled collection of ClickUp task links.
- Add, edit, and remove task identifiers.
- Paste multiple task identifiers separated by newlines.
- Render richer per-row task information supplied by the host.
- Notify the host whenever the task collection changes.

The module does not fetch ClickUp data, validate task identifiers against ClickUp, reorder tasks interactively, or persist data itself. Those responsibilities remain outside the component.

## Module Architecture

The module has two layers:

1. **`ClickUpTasksManager`** is the public, ClickUp-specific adapter. It supplies the task field name, labels, placeholder, icon, and empty state.
2. **`ArrayEntryManager`** provides the generic collection editor. It manages row creation, value updates, deletion, optional draft saving, multi-line paste handling, and optional row-label rendering.

```mermaid
flowchart TD
    Host["Host Form or Page"] --> Manager["ClickUpTasksManager"]
    Manager --> ArrayManager["ArrayEntryManager"]
    ArrayManager --> Rows["Editable Task Rows"]
    Rows --> Callback["onChange Callback"]
    Callback --> Host
    Manager --> Label["Optional renderLabel"]
    Label --> Rows
```

### Component Inventory

| Component | Role | Source |
| --- | --- | --- |
| `ClickUpTaskLink` | Type describing one stored ClickUp task reference | `openframe-frontend-core/src/components/features/clickup-tasks-manager.tsx` |
| `ClickUpTasksManager` | ClickUp-specific controlled collection editor | `openframe-frontend-core/src/components/features/clickup-tasks-manager.tsx` |
| `ArrayEntryManager` | Generic array editing and interaction behavior | `openframe-frontend-core/src/components/features/array-entry-manager` |
| `Lightbulb` | Visual icon supplied to each row | `lucide-react` |

## Data Model

Each task entry is represented by `ClickUpTaskLink`:

```typescript
interface ClickUpTaskLink {
  clickup_task_id: string;
  display_order?: number;
}
```

`clickup_task_id` contains the bare ClickUp task ID rather than a full URL. `display_order` is optional metadata reserved for consumers that need an explicit ordering value; the manager itself passes entries through without interpreting or recalculating this property.

The collection is represented as an array:

```typescript
type ClickUpTaskLinks = ClickUpTaskLink[];
```

The component is controlled. The `tasks` prop is the current source of truth, and the host must update that prop after receiving a new array from `onChange`.

## Public Component Contract

`ClickUpTasksManager` accepts the following behavior-defining properties:

| Property | Shape | Description |
| --- | --- | --- |
| `tasks` | `ClickUpTaskLink[]` | Current task-link collection rendered by the manager. |
| `onChange` | `(tasks: ClickUpTaskLink[]) => void` | Callback invoked with the next collection after an edit. |
| `title` | `ReactNode`, optional | Heading content. Defaults to `ClickUp Roadmap Tasks`. Supports strings and richer nodes such as badges. |
| `className` | `string`, optional | Additional class names applied to the collection editor container. |
| `renderLabel` | `(item, index) => ReactNode`, optional | Host-provided renderer for hydrated task information shown above the ID input. |

The props interface is not exported in the supplied source, so consumers should use the component's inferred TypeScript contract or the package's generated declarations.

## Default Presentation

The wrapper configures `ArrayEntryManager` with the following ClickUp-specific values:

- **Title:** `ClickUp Roadmap Tasks`
- **Field key:** `clickup_task_id`
- **Placeholder:** `Task ID (e.g., 86cq2uabk)`
- **Empty message:** `No ClickUp tasks linked. Click "Add Task" to link roadmap items.`
- **Add button:** `Add Task`
- **Icon:** a 20-by-20 `Lightbulb` rendered with the secondary text color
- **Container class:** the caller's `className`, or an empty string
- **Row label:** the caller's `renderLabel`, when provided

This configuration keeps ClickUp terminology in the feature wrapper while allowing the generic editor to remain reusable for other array-shaped fields.

## Interaction Flow

The normal edit cycle is driven by the host-owned array and the callback supplied to the component.

```mermaid
sequenceDiagram
    participant Host as Host Form
    participant Manager as ClickUpTasksManager
    participant ArrayEditor as ArrayEntryManager
    participant User as User
    Host->>Manager: Pass tasks and onChange
    Manager->>ArrayEditor: Configure field key and labels
    ArrayEditor-->>User: Render task rows
    User->>ArrayEditor: Add, edit, remove, or paste IDs
    ArrayEditor->>Manager: Invoke onChange(nextTasks)
    Manager->>Host: Forward controlled value update
    Host->>Manager: Re-render with updated tasks
```

### Adding a Task

Selecting **Add Task** creates a new entry with an empty `clickup_task_id`. The generic manager inserts new entries at the start by default, so the newly created row becomes the first row and is ready for input.

### Editing a Task ID

Typing in a row updates the `clickup_task_id` property for that row. The manager does not transform, normalize, or validate the entered value. The host receives the resulting array through `onChange`.

### Removing a Task

Selecting the row's delete control removes the entry by index and emits the remaining array. No confirmation dialog is implemented by this module.

### Pasting Multiple IDs

When a user pastes multiple newline-separated values into a task ID field, `ArrayEntryManager`:

1. Splits the clipboard text on `\\n`, `\\r\\n`, or `\\r`.
2. Trims each line.
3. Discards blank lines.
4. Uses the first value in the current empty row, when applicable.
5. Inserts the remaining values after the current row.

A single-line paste is left to the browser's normal input behavior. The paste implementation in the generic manager operates on its collection state and commits the resulting array through the configured callback.

```mermaid
flowchart TD
    Paste["User pastes clipboard text"] --> Split["Split on newline boundaries"]
    Split --> Trim["Trim each line"]
    Trim --> Filter["Remove blank lines"]
    Filter --> Multiple{{"More than one value?"}}
    Multiple -->|"No"| Default["Allow normal browser paste"]
    Multiple -->|"Yes"| Current{{"Current row is empty?"}}
    Current -->|"Yes"| Fill["Fill current row with first value"]
    Current -->|"No"| Insert["Insert all values after current row"]
    Fill --> Commit["Commit updated task array"]
    Insert --> Commit
    Commit --> Host["Host receives onChange"]
```

## Optional Row Hydration

A task entry intentionally stores only an ID, but the host may know how to resolve that ID into a title, status, or delivery summary. The `renderLabel` prop provides that integration point.

The renderer receives the original item and its zero-based row index. Its output is rendered before the task ID input, allowing a host to show a read-only or hydrated presentation while retaining the editable identifier field.

```typescript
<ClickUpTasksManager
  tasks={tasks}
  onChange={setTasks}
  renderLabel={(task, index) => (
    <TaskSummary taskId={task.clickup_task_id} rowIndex={index} />
  )}
/>
```

The example illustrates the contract only; `TaskSummary` is host-owned and is not part of this module.

## State and Persistence Boundaries

The Features Clickup Tasks Manager module does not own server persistence. Its state boundary is the `tasks` prop and the `onChange` callback:

```mermaid
flowchart LR
    Source["Host State or Form Model"] -->|"tasks"| Manager["ClickUpTasksManager"]
    Manager -->|"User edits"| Next["Next ClickUpTaskLink[]"]
    Next -->|"onChange"| Source
    Source -->|"Optional API mutation"| Backend["Application Backend"]
    Backend -->|"Refreshed task links"| Source
```

Consumers should decide whether updates are:

- Immediate and optimistic.
- Buffered in a parent form until a larger form is submitted.
- Persisted through an API mutation and then refreshed from server state.

The generic `ArrayEntryManager` also supports a draft-and-save mode internally, but `ClickUpTasksManager` does not expose that option in its public wrapper. Therefore, this wrapper's configured behavior is the immediate controlled-update path.

## Rendering and Layout Behavior

Each rendered entry is a bordered surface containing:

1. The optional lightbulb icon.
2. The optional `renderLabel` output.
3. The ClickUp task ID input.
4. A transparent delete button.

The row content uses a flexible, minimum-width-constrained area so a wide hydrated label can truncate instead of forcing the row beyond its host layout. The caller can add layout classes to the outer manager through `className`.

When the collection is empty, the manager renders the configured empty-state message instead of an input row. The **Add Task** control remains available in the heading area.

## Dependency Relationships

The module is supplied by the shared OpenFrame frontend library rather than being defined in the application repository. The application consumes the pinned package version recorded in the repository ecosystem metadata.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend"] -->|"npm dependency"| Core["OpenFrame Frontend Core"]
    Core --> Manager["Features Clickup Tasks Manager"]
    Manager --> Generic["ArrayEntryManager"]
    Generic --> Ui["Shared Input and Button Primitives"]
    Manager --> Icon["lucide-react Lightbulb"]
```

The source implementation is maintained in the OpenFrame OSS Library repository: [clickup-tasks-manager.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/clickup-tasks-manager.tsx).

## Usage Guidance

Use this module when the application needs a compact editor for ClickUp task IDs and wants the shared OpenFrame styling and array-editing behavior. Prefer `renderLabel` when task metadata is already available or can be resolved by the host.

Before integrating the component, ensure that:

- The host stores IDs in the `clickup_task_id` property.
- The host treats `onChange` as the source of edits.
- Any server-side validation is handled outside the component.
- Any ClickUp API lookup or task-title hydration is handled by the host.
- The host decides how to handle empty IDs, duplicate IDs, and failed persistence.

## Limitations and Edge Cases

- The component accepts strings without performing ClickUp-format validation.
- Empty entries can exist after clicking **Add Task** and before the user fills them.
- Duplicate task IDs are not rejected by the manager.
- The optional `display_order` field is carried through but not assigned by the wrapper.
- Deletion is index-based and has no built-in undo.
- The component does not display loading, lookup, or API-error states for task hydration.
- A multi-line paste is handled by the generic manager's collection logic rather than by ClickUp-specific parsing.

## Testing Considerations

Tests for an application using this module should verify the host integration rather than duplicate the generic editor's implementation details. Useful scenarios include:

- The default title and empty message appear when no tasks are supplied.
- **Add Task** produces an entry with an empty `clickup_task_id`.
- Editing an ID returns the expected array through `onChange`.
- Removing a row returns the expected remaining entries.
- Multi-line paste creates one entry per non-empty line.
- `renderLabel` receives the expected item and index.
- Existing `display_order` metadata survives edits to another field.
- The host correctly handles persistence failures and refreshed props.

## Summary

The Features Clickup Tasks Manager module is a small adapter that turns the generic `ArrayEntryManager` into a ClickUp roadmap-task editor. Its key design choice is separation of concerns: the shared library owns collection editing and presentation, while the host owns task lookup, validation, persistence, and domain-specific row rendering. This keeps the component reusable while providing a consistent ClickUp-oriented user experience.

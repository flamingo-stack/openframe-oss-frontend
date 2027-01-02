# Command Argument Utils

## Overview

The Command Argument Utils module provides two small, independent utilities from the OpenFrame frontend core library:

- A command-argument codec that reads user-entered slash-command arguments and writes selected values back in the correct command form.
- An accessible, reusable filter-list UI that manages single- or multi-selection through controlled React state.

The command utility is implemented in the upstream OpenFrame OSS Library file [`command-argument.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/command-argument.ts). The filter-list utility is implemented in [`filter-list.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/filter-list.tsx).

The module is consumed at runtime through the pinned `@flamingo-stack/openframe-frontend-core` dependency. It does not own application state, perform network requests, or persist data. Instead, it normalizes command text and emits selection changes so feature-level components can decide how to search, display records, or apply filters.

## Architecture Overview

```mermaid
flowchart LR
    UserInput["Typed slash-command argument"] --> Reader["readCommandArgument"]
    CommandActions["SlashCommandSummary actions"] --> Reader
    Reader --> ArgumentModel["CommandArgument query and form"]
    ArgumentModel --> SearchOrDisplay["Search or display workflow"]
    SearchOrDisplay --> Writer["writeCommandArgument"]
    Writer --> CommandText["Slash-command text"]

    FilterItems["Filter item definitions"] --> FilterList["FilterList"]
    SelectedIds["Controlled selectedIds"] --> FilterList
    FilterList --> FilterItem["FilterListItem"]
    FilterItem --> SelectionCallback["onChange selected IDs"]
```

The two areas share a frontend-core package but have no direct runtime dependency on each other. The command path is pure string transformation. The filter path is a client-side React component tree with controlled selection state.

## Module Responsibilities

| Area | Primary components | Responsibility |
| --- | --- | --- |
| Command argument parsing | `CommandArgument`, `readCommandArgument`, `writeCommandArgument` | Interpret command text, remove command syntax from the searchable value, and reconstruct command text. |
| Filter-list presentation | `FilterList`, `FilterListItem`, `FilterListItemProps` | Render selectable rows with metadata, disabled state, keyboard support, and checkbox affordances. |

## Command Argument Processing

### Command Argument Model

`CommandArgument` is the normalized result of parsing typed command text:

- `query` contains the value to search for or display, without the command form around it.
- `form` identifies how the argument was entered: `words`, `find`, or `display`.

The `ArgumentForm` type is internal to the upstream utility. Its values represent the following syntax:

| Form | Example | Meaning |
| --- | --- | --- |
| `words` | `/blogs words` | An unquoted, general argument. |
| `find` | `/blogs "one record"` | A quoted lookup argument. |
| `display` | `/blogs display "one record"` | A quoted argument for showing a record in its stored form. |

The quote characters and the `display` action are command syntax. They are not included in `query`.

### Reading Arguments

`readCommandArgument(command, typed)` performs these steps:

1. Trims leading and trailing whitespace from `typed`.
2. Checks whether the command exposes an action whose ID is `display`.
3. If that action exists, recognizes a case-insensitive `display` prefix followed by whitespace.
4. Removes the recognized display prefix from the value being parsed.
5. Checks whether the remaining text begins with a double quote and optionally ends with one.
6. Trims the extracted query and assigns the corresponding form.

The `display` action is only recognized when the command advertises that action in `command.actions`. This prevents ordinary commands from interpreting the word `display` as a display-mode prefix.

The parser deliberately accepts a missing closing quote because its quoted-value expression makes the final quote optional. This supports partially typed command input, while still removing an available opening and closing quote when present.

### Parsing Examples

| Typed input | Command supports `display`? | `query` | `form` |
| --- | --- | --- | --- |
| `words` | No | `words` | `words` |
| `"one record"` | No | `one record` | `find` |
| `"one record` | No | `one record` | `find` |
| `display "one record"` | Yes | `one record` | `display` |
| `DISPLAY "one record"` | Yes | `one record` | `display` |
| `display words` | No | `display words` | `words` |
| `display words` | Yes | `words` | `display` |

The last two rows illustrate why action metadata matters: the same text has different meaning depending on whether `display` is a supported action.

### Writing Arguments

`writeCommandArgument(form, commandId, value)` is the inverse-facing helper used when a selected value must be put back into a slash command. It dispatches to an internal writer for the requested form:

- `words` writes `/${commandId} ${value}`.
- `find` delegates non-empty values to `formatSingularLookupInvocation(commandId, value)` and writes an explicit empty quoted value when `value` is empty.
- `display` delegates non-empty values to `formatSingularLookupInvocation` with the command ID and `display` action combined, and writes `/command display ""` for an empty value.

The writer does not parse, escape, or validate command IDs or values itself. Formatting and lookup quoting for non-empty lookup values are supplied by `formatSingularLookupInvocation`, imported from the sibling slash-dispatch utility in the OpenFrame OSS Library.

### Read and Write Flow

```mermaid
sequenceDiagram
    participant User as "User"
    participant Parser as "readCommandArgument"
    participant Feature as "Search or display feature"
    participant Writer as "writeCommandArgument"

    User->>Parser: Type command argument
    Parser->>Parser: Trim text and inspect display action
    Parser->>Parser: Remove form syntax and derive query
    Parser-->>Feature: Return query and form
    Feature->>Writer: Supply form, command ID, and selected value
    Writer-->>Feature: Return command text
    Feature-->>User: Update command input
```

## Filter List

### FilterList API

`FilterList<T>` is a controlled component. The generic type `T` allows callers to attach application-specific data to each item, although the component itself only renders the item ID, title, metadata, and disabled state.

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `items` | `Array<{ id, title, meta?, disabled?, data? }>` | Required | Rows rendered by the list. `data` is retained in the input shape for consumers but is not rendered by this component. |
| `selectedIds` | `string[]` | Required | IDs currently selected by the parent. |
| `onChange` | `(selectedIds: string[]) => void` | Required | Callback invoked with the next selected-ID array. |
| `multiple` | `boolean` | `true` | Enables multi-selection when true; limits the result to one ID when false. |
| `className` | `string` | Optional | Additional classes applied to the list container. |

The list renders a `div` with `role="listbox"` and sets `aria-multiselectable` from `multiple`. Each item is passed to `FilterListItem`, which derives its selected state by checking whether the item ID is present in `selectedIds`.

### Selection Semantics

In multi-select mode:

- Selecting an item appends its ID to the current `selectedIds` array.
- Clearing an item removes matching IDs from the array.

In single-select mode:

- Selecting an item replaces the selection with an array containing only that ID.
- Clearing the active item produces an empty array.

The component does not mutate `selectedIds`. The parent remains the source of truth and must pass the updated value back after handling `onChange`.

### FilterListItem API

`FilterListItem` renders one selectable row. Its public properties are:

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `title` | `string` | Required | Visible label and accessible checkbox label. |
| `meta` | `Array<string \| number>` | Optional | Secondary values shown with bullet separators. |
| `selected` | `boolean` | `false` | Controls selected styling and checkbox state. |
| `onToggle` | `(selected: boolean) => void` | Optional | Receives the requested next selection state. |
| `disabled` | `boolean` | `false` | Prevents interaction and applies disabled semantics. |
| `className` | `string` | Optional | Additional classes applied to the row. |

The row itself has `role="button"`, `aria-pressed`, and `aria-disabled`. Its checkbox uses the Radix Checkbox primitive and has an `aria-label` equal to `title`.

### Interaction and Accessibility

The row supports both pointer and keyboard interaction:

- Clicking the row toggles the item unless it is disabled.
- Pressing Enter or Space on the row toggles the item and prevents the browser's default action.
- Clicking the nested checkbox stops propagation so one pointer action does not toggle the row twice.
- A disabled row has `tabIndex={-1}`, does not invoke `onToggle` from row interaction, and disables the checkbox.
- Selected rows expose `aria-pressed={true}` and use selected visual styling.

The implementation uses the shared `cn` utility to combine base, state, focus, disabled, and caller-supplied classes. Metadata is rendered only when the `meta` array exists and contains at least one entry.

### Filter Interaction Flow

```mermaid
flowchart TD
    ParentState["Parent selectedIds"] --> List["FilterList"]
    List --> Row["FilterListItem"]
    Row -->|"Click, Enter, or Space"| Toggle["Compute next selected state"]
    Row -->|"Checkbox change"| Toggle
    Toggle -->|"multiple is true"| Merge["Add or remove item ID"]
    Toggle -->|"multiple is false"| Replace["Replace with one ID or empty array"]
    Merge --> Change["onChange next IDs"]
    Replace --> Change
    Change --> ParentState
```

## Integration Guidance

### Command Utilities

Use `readCommandArgument` at the boundary where raw slash-command text enters a search or record-display flow. Pass the command's available actions so the parser can distinguish ordinary text from the `display` form.

Use the returned `query` for searching or record resolution, and retain `form` when writing a selected result back into the command. Calling `writeCommandArgument` with the same form preserves the user's command mode.

For lookup forms, use non-empty values as record values and allow the helper to produce the canonical lookup invocation. For an empty input, preserve the explicit empty quoted argument generated by the writer rather than substituting an unquoted blank.

### Filter List

Use `FilterList` when selection is owned by a parent component, such as a filter drawer, search panel, or query builder. Keep `selectedIds` stable in the parent and update it from `onChange`.

Use `multiple={false}` for mutually exclusive choices. Mark unavailable options with `disabled` rather than removing them when the user should still see that the option exists. Supply concise metadata because each metadata entry is displayed inline with bullet separators.

## Boundaries and Non-Responsibilities

The module intentionally leaves several concerns to its callers:

- It does not execute slash commands.
- It does not fetch records or apply filters to a data source.
- It does not own selection state beyond calculating the next array for `onChange`.
- It does not validate command IDs, action definitions, or record values.
- It does not escape arbitrary command values itself; lookup formatting is delegated to the slash-dispatch utility.
- It does not use the `data` payload attached to filter items during rendering.

These boundaries keep the utilities deterministic and reusable across chat, search, and filtering surfaces.

## Source Components

The Command Argument Utils module is assembled from the following upstream OpenFrame OSS Library components:

- [`CommandArgument`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/command-argument.ts) — normalized command query and form.
- [`readCommandArgument`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/command-argument.ts) — parser for typed command arguments.
- [`writeCommandArgument`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/command-argument.ts) — formatter for command arguments.
- [`FilterList`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/filter-list.tsx) — controlled listbox-style filter container.
- [`FilterListItem`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/filter-list.tsx) — interactive filter row.
- [`FilterListItemProps`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/filter-list.tsx) — row configuration contract.

No local child documentation files are generated for this module because the supplied module tree identifies the two upstream source files but does not provide separate local child modules. All source links above point to the verified upstream files that define the documented components.

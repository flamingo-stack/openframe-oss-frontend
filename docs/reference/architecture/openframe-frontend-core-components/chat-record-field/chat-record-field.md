# Chat Record Field

The Chat Record Field module provides a searchable form field for selecting customer or device records in an OpenFrame playbook. It adapts the shared record lists used by the chat context picker to the `Autocomplete` control used by forms, supporting both single-selection and multi-selection workflows.

The module is implemented by the `RecordField` component and its `RecordFieldProps` contract in the [record-field.tsx source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/record-field.tsx). The source is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend.

## Purpose and Responsibilities

Chat Record Field has four primary responsibilities:

- Present a form-compatible record selector with a label, placeholder, selected values, and disabled state.
- Search record data as the user types, using the record-picker data source rather than maintaining a second record-query implementation.
- Convert record-list items into playbook options that can be returned through `onChange`.
- Preserve the record-picker's loading and failure behavior while rendering results through `Autocomplete`.

The component is intentionally a field adapter. It does not draw the record list itself. Instead, it mounts `ContextItems` in a hidden container and supplies a field-specific presenter so the shared context-item pipeline can fetch and transform records for the visible autocomplete.

## Module Boundaries

### Included Components

| Component | Role |
| --- | --- |
| `RecordField` | Client-side React field that coordinates search, selection, loading, errors, and presentation. |
| `RecordFieldProps` | Public input contract for the field, including record-source parameters and selection callbacks. |

### Supplied Dependencies

The implementation is assembled from `@flamingo-stack/openframe-frontend-core`. The directly used capabilities are:

- Chat protocol helpers for record-kind detection and playbook option types.
- The debounced-search hook for delaying queries until typing settles.
- `Autocomplete` for the visible single or multi-select control.
- Context item search and presentation primitives for loading record pages.
- The record-picker hook and host context for record-source behavior and host limits.
- Loading, truncation, icon, and error-boundary UI primitives.

The application consumes this library at the pinned package reference recorded for OpenFrame OSS Frontend: `@flamingo-stack/openframe-frontend-core@0.0.1124`.

## Architecture Overview

```mermaid
flowchart LR
    PlaybookForm["Playbook Form"] --> RecordField["RecordField"]
    RecordField --> RecordPicker["Record Picker Hook"]
    RecordField --> ContextItems["Context Items Search"]
    ContextItems --> RecordSource["Customer or Device Record Source"]
    ContextItems --> Presenter["Field Item Presenter"]
    Presenter --> RecordField
    RecordField --> Autocomplete["Autocomplete"]
    Autocomplete --> Selection["Playbook Option Selection"]
```

`RecordField` sits between the playbook form and the shared chat record infrastructure. The form owns the selected `ChatPlaybookOption` values, while the record-picker infrastructure supplies searchable items and record-specific display metadata.

## Public API

### `RecordFieldProps`

`RecordFieldProps` extends `RecordItemsOf`, so it accepts the parameters required to identify and retrieve a record collection. The component adds the following field-specific properties:

| Property | Type | Description |
| --- | --- | --- |
| `label` | `string` | Visible label passed to the autocomplete control. |
| `value` | `readonly ChatPlaybookOption[]` | Current selected record options. The array is empty for no selection and contains one item for a single-select field. |
| `many` | `boolean`, optional | Enables multi-select mode when true. It defaults to false. |
| `disabled` | `boolean`, optional | Disables the visible field and prevents background record loading when true. |
| `onChange` | `(next: readonly ChatPlaybookOption[]) => void` | Receives the normalized selected options after a selection change. |

The component does not own the selected value. It is controlled by the parent form: the parent passes `value`, and `RecordField` reports updates through `onChange`.

## Search and Data Flow

```mermaid
sequenceDiagram
    participant User
    participant Field as RecordField
    participant Debounce as Debounced Search
    participant Items as Context Items
    participant Source as Record Source
    participant Auto as Autocomplete

    User->>Field: Type search text
    Field->>Debounce: Trim and debounce text
    Debounce-->>Field: Stable query
    Field->>Items: Request page for query
    Items->>Source: Read customer or device records
    Source-->>Items: Return page and optional icons
    Items-->>Field: Present page through field presenter
    Field->>Auto: Map items to options
    Auto-->>User: Render matching records
```

The search pipeline follows these stages:

1. `Autocomplete` calls `onSearchChange` as text changes.
2. `RecordField` stores the raw text in `typed`.
3. The text is trimmed and passed through `useDebounce` with `RECORD_SEARCH_DEBOUNCE_MS`.
4. The stable result becomes `query`.
5. `ContextItems` receives the query and requests a page with a fixed size of 50 records.
6. `presentToField` routes the resulting `ItemsPage` to the `TakeItemsContext` callback.
7. The callback stores the latest page in `answer`, provided it belongs to the current query.
8. The page items become `AutocompleteOption` values and are rendered by the visible field.

## Hidden Context-Item Adapter

The component uses a hidden `ContextItems` subtree because the shared context-item implementation owns record retrieval and item production, while `Autocomplete` owns the visible list UI.

Two contexts connect these responsibilities:

- `ContextItemsPresenterContext` receives `presentToField`, which tells the context-item layer to deliver an `ItemsPage` to the field rather than render its normal list presentation.
- `TakeItemsContext` receives `take`, which accepts the page produced for the current query and updates local field state.

The hidden subtree is mounted only while the field is enabled. This avoids record reads for disabled fields and keeps the visible control independent of the context-list layout.

## Selection Handling

### Single Selection

In single-select mode, the component passes the first item in `value` to `Autocomplete`. A cleared selection is represented by `null` from `Autocomplete` and converted to an empty option array before `onChange` is called.

### Multiple Selection

In multi-select mode, the component passes all option values to `Autocomplete` and enables its `multiple` behavior. When the record source is recognized by `openFrameRecordKindOf`, the component also applies the host-provided `maxItems` limit from `RecordPickerHostContext`.

### Option Resolution

`Autocomplete` reports selected string values, but the form requires complete `ChatPlaybookOption` objects. The `changed` handler resolves each returned value against:

1. The options already present in `value`, which preserves selections that may no longer be in the current search page.
2. The current `options` page, which supplies newly selected records.

Each resolved item is normalized through `optionOf`, retaining only its `value` and `label` fields. Unknown values are ignored rather than emitted.

## State Model

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Typing: "User changes search text"
    Typing --> Waiting: "Debounce starts"
    Waiting --> Loading: "Stable query changes"
    Loading --> Results: "Items page accepted"
    Loading --> Failed: "Context item read fails"
    Failed --> Loading: "User types again"
    Results --> Typing: "User changes search text"
    Results --> Idle: "Field is disabled"
```

The main state values are:

- `typed`: the immediate text entered by the user.
- `query`: the trimmed, debounced search text.
- `answer`: the last accepted page, its query, and an optional failure marker.
- `value`: the controlled selection supplied by the parent.

The field reports loading while the raw text has not caught up with the debounced query or while the stored answer belongs to another query. This gives the user feedback during both debounce and data retrieval.

## Result Consistency

The `take` callback avoids unnecessary state replacement. If the existing answer is successful, belongs to the current query, and contains the same item identifiers, labels, and descriptions as the incoming page, the existing object is retained.

This comparison provides two benefits:

- It reduces avoidable rerenders when the shared context-item pipeline presents an equivalent page more than once.
- It keeps the field's optional `iconOf` function attached to the accepted page object instead of rebuilding state for identical data.

The comparison is order-sensitive. A page is considered unchanged only when its item count and corresponding item properties match in order.

## Error Handling and Retry

`ContextErrorBoundary` wraps the hidden context-item subtree. If record retrieval fails, the boundary renders `RecordListFailed` rather than allowing the failure to break the form.

The failure path stores an `Answer` with the current query, an empty item list, and `failed: true`. This causes the autocomplete to display:

> The list could not be read. Type again to retry.

Typing a new query resets the boundary through `resetKey={query}`. The retry action supplied to `RecordListFailed` also stores a failed result for the current query, allowing the surrounding error UI to remain explicit until the user changes the search input.

When no failure exists and no options are available, the field displays `Nothing found`.

## Option Presentation

Each accepted item is mapped into an autocomplete option with:

- `value` and `label` derived from `pickedOf(item)`.
- `description` copied from the `ItemsPage` item.
- `icon` supplied by the page's optional `iconOf` function.

When the page provides an icon mapper, `RecordField` uses `pictureRow` as the option renderer. That renderer places the icon and truncated label on the left and shows a check mark on the right for selected items. Without an icon mapper, the default `Autocomplete` option renderer is used.

## Lifecycle and Performance Characteristics

- Search input is debounced using the shared record-search interval rather than issuing a read for every keystroke.
- The page size is fixed at 50 records per search.
- Disabled fields do not mount the hidden context-item reader.
- `useMemo` is used for mapped options and selected values.
- `useCallback` stabilizes page acceptance and failure handlers.
- Equivalent pages are retained rather than replacing state unnecessarily.
- The shared `LOADING_NOOP` toggle handler makes the hidden context list read-only from the field's perspective.

## Integration Flow

```mermaid
flowchart TD
    Form["Playbook Form State"] --> Props["RecordFieldProps"]
    Props --> Field["RecordField"]
    Field --> Query["Trimmed Debounced Query"]
    Query --> Reader["Hidden ContextItems Reader"]
    Reader --> Page["ItemsPage"]
    Page --> Mapping["Option Mapping"]
    Mapping --> Control["Autocomplete Control"]
    Control --> Change["onChange with ChatPlaybookOption Array"]
    Change --> Form
```

A host form should treat `RecordField` as a controlled input. It should initialize `value`, decide whether `many` is appropriate, pass the record-source properties inherited from `RecordItemsOf`, and update its state in `onChange`.

## Operational Considerations

### Record Source

The record source is not hard-coded in the visible field. It is provided through the `RecordItemsOf` properties and interpreted by `useRecordItems`. This allows the same field adapter to work with the customer and device lists supported by the shared chat record picker.

### Host Limits

For recognized OpenFrame record kinds, multi-select mode uses `RecordPickerHostContext.maxItems` as the autocomplete limit. A host that embeds the component should provide the appropriate picker context when it needs to enforce a selection cap.

### Disabled Mode

A disabled field still renders its current selected values, but it does not mount the hidden reader. Consequently, it does not initiate new record reads while disabled.

### Selection Preservation

Because selection resolution searches both the controlled value and the current result options, a previously selected item remains representable even after a new query replaces the visible result page. Parents should continue to pass the complete current selection in `value`.

## Maintenance Notes

Changes to this module should preserve the adapter boundary between the shared context-item reader and `Autocomplete`. In particular:

- Keep query debouncing and trimming aligned with the shared record-search behavior.
- Do not emit incomplete options when a selected value is not present in either the current value or result page.
- Preserve the error boundary around the hidden reader.
- Keep the field controlled through `value` and `onChange`.
- If changing page shape or item identity, update `sameItems` so equivalent-page detection remains correct.

## Source Reference

- [Chat Record Field source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/record-field.tsx) in the OpenFrame OSS Library.

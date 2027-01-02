# Chat Record Picker

The Chat Record Picker module provides the single-record selection level used by playbook commands and record-valued fields. It presents a searchable popover, delegates record listing to either the host application or the OpenFrame hub, and converts the selected row into the `PickedRecord` shape expected by the caller.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and runs in this repository's web application. The source file is [`record-picker.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/record-picker.tsx).

## Purpose And Scope

Chat Record Picker is intentionally a narrow picker level rather than a complete multi-level context menu. It handles one record source at a time and owns the following responsibilities:

- Determine whether the source is an OpenFrame record or hub-managed content.
- Select the appropriate record provider.
- Render a searchable and keyboard-accessible popover.
- Debounce search input before passing it to the list renderer.
- Select the first available row when Enter is pressed after results are ready.
- Convert the chosen row into a `PickedRecord`.
- Return the trimmed search text when the popover closes without a selection.

It does not fetch OpenFrame records itself. For OpenFrame record kinds, the host supplies the renderer. For other sources, the hub-backed `HubRecordItems` component performs the record search.

## Architecture Overview

```mermaid
flowchart TD
    Caller["Playbook Command Or Record Field"] --> Picker["RecordPicker"]
    Picker --> ItemsHook["useRecordItems"]
    ItemsHook --> KindCheck["openFrameRecordKindOf"]
    KindCheck -->|"OpenFrame kind"| HostContext["RecordPickerHostContext"]
    KindCheck -->|"Other source"| HubItems["HubRecordItems"]
    HostContext --> HostRenderer["Host renderItems"]
    HubItems --> PlaybookRecords["usePlaybookRecords"]
    Picker --> Search["ContextItemsSearch"]
    Search --> Popover["ContextPickerPopover"]
    Search --> Keyboard["usePickerKeyboard"]
    HostRenderer --> Selected["PickedRecord"]
    HubItems --> Selected
    Selected --> Callback["onPick"]
```

The module sits between chat composition and record data providers. It standardizes the user interaction while preserving provider-specific rendering and loading behavior.

## Component And Data Relationships

### `RecordPicker`

`RecordPicker` is the public UI component. It receives a command and source, opens immediately as a single record level, and renders:

1. A `ContextPickerPopover` container.
2. A `ContextItemsSearch` input and result surface.
3. A provider-selected row list from `useRecordItems`.
4. Keyboard handling from `usePickerKeyboard`.

The component builds the popover label as `Choose: <label>`, where the label comes from the resolved host entity type, the supplied `noun`, or the fallback `record`.

### `useRecordItems`

`useRecordItems` is the provider and mapping boundary. It returns a `RecordItems` object with:

- `type`: the OpenFrame record type or the original source string.
- `label`: the host's display label for an OpenFrame kind, or `undefined` for hub content.
- `renderItems`: a renderer for the result list.
- `pickedOf`: a conversion function for selected rows.

For an OpenFrame record, `pickedOf` creates a markdown record link using the canonical OpenFrame record type and item identifier. For hub content, it preserves the item identifier as the picked value.

### `RecordPickerHostContext`

`RecordPickerHostContext` carries the host application's `ChatContextPickerConfig`, or `null` when no host picker is available. Its `renderItems` function is used for OpenFrame record kinds such as host-owned device or organization records.

The host context also supplies entity labels. If a host-specific label is absent, `useRecordItems` falls back to the corresponding noun in `OPENFRAME_RECORD_NOUN`.

### `useCanPickRecords`

`useCanPickRecords(source)` reports whether the current environment can list a source:

- An OpenFrame record source is pickable only when `RecordPickerHostContext` is present.
- A non-OpenFrame source is pickable only when `useChatRuntime()` returns a runtime.
- An absent source is never pickable.

This hook is a capability check. It does not render the picker or load records.

## Provider Selection

The source determines who owns the list:

```mermaid
flowchart TD
    Source["Record source"] --> HasKind{{"OpenFrame record kind?"}}
    HasKind -->|"Yes"| HasHost{{"Host picker available?"}}
    HasHost -->|"Yes"| HostList["Host renderItems lists records"]
    HasHost -->|"No"| HostUnavailable["Source cannot be listed"]
    HasKind -->|"No"| HasRuntime{{"Chat runtime available?"}}
    HasRuntime -->|"Yes"| HubList["HubRecordItems lists records"]
    HasRuntime -->|"No"| RuntimeUnavailable["Source cannot be listed"]
```

### Host-Managed OpenFrame Records

When `openFrameRecordKindOf(source)` returns a kind, `useRecordItems` uses `host.renderItems`. The host owns the query implementation and row presentation, which means the record name and host-specific data do not need to be sent to the hub by this component.

The selected row is converted to:

- `value`: markdown containing the OpenFrame record link.
- `label`: the row label.
- `item`: the original `ChatContextItem`.

The link is generated by `recordLinkMarkdown`, which escapes square brackets in the visible label and derives the destination from the canonical record type and identifier.

### Hub-Managed Records

For a non-OpenFrame source, `useRecordItems` renders `HubRecordItems` with the command, source, optional input, and optional offered options. `HubRecordItems` delegates loading and pagination to `usePlaybookRecords` and maps server options into context rows.

A hub-selected row is converted to:

- `value`: the row identifier.
- `label`: the row label.
- `item`: omitted by the conversion performed in `useRecordItems`.

When the search query is empty and the server supplied `offered` options, `HubRecordItems` displays those options before the normal search results. Once a query is entered, the regular hub result set answers the debounced search.

## Search And Selection Flow

```mermaid
sequenceDiagram
    participant User
    participant Picker as RecordPicker
    participant Search as ContextItemsSearch
    participant Provider as Record Provider
    participant Callback as Caller
    User->>Picker: Open picker
    Picker->>Search: Initialize with initialQuery
    Search->>Provider: Render with debounced query
    Provider-->>Search: Rows, loading state, or error
    User->>Search: Type search words
    Search->>Provider: Render after debounce
    User->>Search: Select a row
    Search->>Picker: Return ChatContextItem
    Picker->>Callback: onPick(PickedRecord)
```

`useItemsSearch` keeps both the immediate input value and a trimmed, debounced value. The immediate value is used when closing, while the debounced value is used to query and render rows. This distinction prevents a close callback from losing text that has not yet reached the debounced search state.

The search input is focused after mount. `ContextItemsSearch` also supplies the accessible search label and delegates loading, empty, and retry states to the provider's result surface.

## Enter-Key Behavior

Pressing Enter in the search field invokes `takeFirstItem` rather than submitting a form. The picker accepts the first enabled option only when:

- The immediate trimmed query equals the debounced query.
- The result root does not contain an element marked `aria-busy="true"`.
- A non-disabled element with `role="option"` exists.

If these conditions hold, the first option is clicked and follows the normal `onPick` path. If no option exists, the picker closes and calls `onClose` with the current trimmed query. Enter therefore never selects stale results while a newer search is still loading.

## Keyboard And Focus Behavior

The picker configures `usePickerKeyboard` with an always-open items view and no level behind it:

- Escape closes the picker.
- Arrow keys move through picker rows.
- Home and End continue to behave as caret keys while the search input is focused.
- Focus is returned to the picker trigger when the close originates inside the picker.
- Because this picker has no parent level, Escape cannot navigate backward to another level.

Outside mouse down events are handled by `ContextPickerPopover`, which closes the popover unless the event occurred inside the picker or on the context trigger. The popover measures the available clipped height and scrolls its content within that boundary.

## Public API

### `RecordPickerProps`

| Property | Type | Description |
| --- | --- | --- |
| `command` | `RecordItemsOf['command']` | Playbook command associated with the record search. |
| `source` | `RecordItemsOf['source']` | Record source or entity identifier to list. |
| `noun` | `string` | Optional user-facing singular name, such as `release`. |
| `initialQuery` | `string` | Initial search text. |
| `onPick` | `(record: PickedRecord) => void` | Called after a row is selected. |
| `onClose` | `(query: string) => void` | Called when the picker closes without a selection, with trimmed current text. |
| `className` | `string` | Optional class name applied to the popover. |

### `RecordItems`

| Property | Description |
| --- | --- |
| `type` | Provider-facing entity type used by the search surface. |
| `label` | Host-facing display noun for an OpenFrame record, when available. |
| `renderItems` | Function that renders rows for the current provider. |
| `pickedOf` | Converts a context row to a `PickedRecord`. |

### `PickedRecord`

`PickedRecord` extends the playbook option shape with an optional original context item:

```typescript
interface PickedRecord extends ChatPlaybookOption {
  item?: ChatContextItem;
}
```

For host-managed records, `item` is preserved. For hub-managed records, the picker returns the option value and label without attaching a context item.

## Lifecycle And State Boundaries

```mermaid
flowchart LR
    Initial["initialQuery"] --> Local["Immediate query state"]
    Local --> Debounce["Trimmed debounced query"]
    Debounce --> Results["Provider result rows"]
    Local --> Close["onClose query"]
    Results --> Pick["onPick selected record"]
    Pick --> Caller["Command Or Field State"]
    Close --> Caller
```

The component deliberately leaves persistence and command execution to its caller. It only reports a selected record or a close-with-query event. This allows the same picker to serve a playbook command in the composer and a record-valued form field without duplicating provider or keyboard logic.

## Loading, Empty, And Error States

- Host-rendered rows retain the host's loading and empty-state behavior.
- Hub-rendered rows use `HubRecordItems`, which exposes loading, pagination, and the `Nothing found` empty label through the shared context list.
- `ContextItemsSearch` wraps the result renderer in an error boundary with a Retry action.
- The result boundary resets when the entity type or debounced query changes.
- Enter is blocked while the result surface is busy or while the displayed rows may still answer an older query.

## Integration Guidance

When integrating Chat Record Picker:

1. Provide `RecordPickerHostContext` when the host has an OpenFrame record renderer.
2. Use a source that matches the host entity configuration for host-managed records.
3. Ensure a chat runtime is available before using hub-managed sources.
4. Treat `onPick` as the sole selection result and pass the returned `PickedRecord` to the command or field state.
5. Use `onClose` to preserve or interpret unselected search text.
6. Avoid adding a second debounce around `initialQuery` or the result provider unless the caller has a specific latency requirement.

## Operational Constraints

- The picker supports one record kind per instance.
- OpenFrame records require host picker context; they are not silently redirected to hub search.
- Hub records require an active chat runtime and use the playbook record search path.
- Selection is disabled indirectly while results are stale or loading for the current words.
- The component is a client-side React module and depends on browser focus, pointer, layout, and document event behavior.

## Summary

Chat Record Picker is a provider-neutral record selection surface. `RecordPicker` owns the popover and interaction contract, `useRecordItems` chooses the host or hub data path and normalizes selections, and shared search and keyboard primitives provide debouncing, focus management, loading, retry, and accessible row navigation. The resulting `PickedRecord` gives playbook commands and record fields a consistent value without coupling them to the source-specific record provider.

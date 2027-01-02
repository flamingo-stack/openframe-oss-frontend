# Device Logs Types

The Device Logs Types module defines the row and configuration contracts used to render device log entries in the device-details log table. Although the module is grouped with application types, its implementation also builds the table-column definition: it connects log data to timestamps, severity tags, repeat counts, messages, device attribution, filtering metadata, responsive grid cells, and the log-details action.

The implementation is in [`device-log-columns.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/components/tabs/device-logs/device-log-columns.tsx).

## Module Role

Device Logs Types sits at the boundary between device-log data and the shared table UI. It does not fetch logs, mutate log state, or open the details drawer itself. Instead, it supplies the structural and behavioral information that a parent log view needs to render a list and delegate row activation.

```mermaid
flowchart LR
    LogData["Device log entries"] --> RowModel["DeviceLogRow"]
    ViewState["Device view state"] --> Options["DeviceLogColumnsOptions"]
    RowModel --> ColumnFactory["deviceLogColumns()"]
    Options --> ColumnFactory
    ColumnFactory --> Table["Shared DataTable"]
    ColumnFactory --> Grid["Responsive grid cells"]
    ColumnFactory --> Details["Log details callback"]
```

## Core Contracts

### Device Log Row

`DeviceLogRow` extends `DeviceLogEntry` with a required `id`:

```tsx
export interface DeviceLogRow extends DeviceLogEntry {
  id: string;
}
```

The inherited entry supplies the values consumed by the columns:

- `timestamp` is formatted into a time and date pair.
- `level` is rendered as a severity tag and is used by the level presentation helpers.
- `hostname` identifies the originating device when available.
- `count` represents a repeated or aggregated log line.
- `message` is the primary log text.

The row identifier is described as a unique cursor-derived value because multiple lines can otherwise share the same underlying cursor. The column factory passes the complete row to the open callback, so callers can use both the identifier and the original log fields when loading or displaying details.

### Device Log Columns Options

`DeviceLogColumnsOptions` configures the table for either a single-device or multi-device view:

| Option | Type | Purpose |
| --- | --- | --- |
| `deviceHostname` | `string` or omitted | Identifies the single device whose log list is being displayed. Omit it for a list spanning multiple devices. |
| `levelFilterPending` | `boolean` | Keeps the level filter funnel inert while its options are loading. |
| `onOpen` | `(row: DeviceLogRow) => void` | Handles the row's explicit log-details action. |

When `deviceHostname` is present, the device is treated as implicit. A hostname is shown beside the message only when a log line names a different host. When it is omitted, the table adds a dedicated Device column for every row.

## Column Factory

`deviceLogColumns` returns `ColumnDef<DeviceLogRow>[]`. All columns disable sorting because ordering is controlled outside this definition. The returned list is assembled conditionally and removes the absent Device column before it is returned.

```mermaid
flowchart TD
    Start["deviceLogColumns(options)"] --> Scope{{"Single-device view?"}}
    Scope -->|"Yes"| Single["Hide Device column"]
    Scope -->|"No"| Multi["Add Device column"]
    Single --> Common["Time, Level, Count, Message, Open"]
    Multi --> Common
    Common --> Result["ColumnDef<DeviceLogRow>[]"]
```

### Time Column

The Time column has a width of `160` and uses two visual lines:

1. `formatLogTime(timestamp)` displays the log time with tabular digits.
2. `formatDate(timestamp)` displays the date as secondary text.

The card form is used by the table's regular cells. Its grid form uses `DataTable.Cell` with the same primary and secondary values and marks the grid column as having a second line.

### Level Column

The Level column has a width of `120` and renders the row's `level` through a `Tag`. `deviceLogLevelVariant` maps the level to its visual treatment, while `DEVICE_LOG_LEVEL_OPTIONS` supplies the available filter options.

The filter metadata has two states:

- When `levelFilterPending` is `true`, the options are empty and the filter is marked pending. This renders the funnel inert rather than presenting incomplete choices.
- Otherwise, the filter exposes `DEVICE_LOG_LEVEL_OPTIONS`.

The regular table cell and responsive grid cell both display the same level, with the grid using the smaller `stamp` tag size.

### Device Column

The Device column is created only when `deviceHostname` is omitted. It has a width of `200` and displays `hostname` through `TruncateText`, falling back to `EMPTY_VALUE` when no hostname is available.

This design prevents redundant device labels in a single-device view while preserving attribution in a cross-device view.

### Count Column

The Count column has a width of `120`. Its private `repeats` helper returns a label only when `count` is greater than one:

```text
count = 1     -> no label
count = 3     -> ×3
```

The count is formatted with `formatCount` before it is placed after the multiplication sign. A count of one, a missing count, or any count that is not greater than one produces no tag. The card and grid forms both use an outline tag; the grid uses the `stamp` size.

### Message Column

The Message column is the primary flexible text column. It has a configured width of `480` and a minimum width of `GRID_MIN_WIDTH.text`, allowing it to absorb free space in the grid.

The message value is rendered as truncated code-style text. In a single-device view, the `foreignHost` helper adds an outline hostname tag only when:

- a `deviceHostname` was supplied;
- the row has a hostname; and
- the row hostname differs from the supplied device hostname.

In a multi-device view, the separate Device column carries device attribution, so the message cell does not add this host tag.

### Open Action Column

The final column is created with the shared `actionColumn` helper and contains a transparent icon button. The button:

- uses the right-chevron icon;
- exposes `Open log details` as its accessible name;
- declares `aria-haspopup="dialog"`; and
- calls `onOpen(row.original)`.

The action is wrapped with `data-no-row-click`. This ensures the button's own activation opens the details drawer once rather than also triggering a row-level click handler supplied by the surrounding table.

## Rendering Modes

Every data column provides both a regular `cell` renderer and, where applicable, a `meta.gridCell` renderer. This allows the same row model to support the card/table presentation and the compact responsive grid without duplicating data transformation logic.

```mermaid
flowchart TD
    Row["DeviceLogRow"] --> Card["Regular cell renderer"]
    Row --> Grid["meta.gridCell renderer"]
    Card --> TimeCard["Time and date"]
    Card --> LevelCard["Severity tag"]
    Card --> DeviceCard["Optional device"]
    Card --> CountCard["Optional repeat count"]
    Card --> MessageCard["Truncated message and host"]
    Grid --> TimeGrid["DataTable.Cell with secondary date"]
    Grid --> LevelGrid["Stamp severity tag"]
    Grid --> DeviceGrid["Compact device cell"]
    Grid --> CountGrid["Compact repeat tag"]
    Grid --> MessageGrid["Message cell with host tag"]
```

The metadata also communicates layout intent to the shared UI:

- Time, Level, Device, and Count use fixed or shrink-resistant width classes.
- Message is the free-width data column.
- The Time grid cell reserves a second line for the date.
- Level filter metadata is attached to the Level column rather than managed by the table consumer separately.

## Supporting Helpers And Constants

### `DEVICE_LOGS_PAGE_SIZE`

`DEVICE_LOGS_PAGE_SIZE` is `100`. The source comment describes this as the number of lines read in one list request and the number of loading rows represented by the loading state. The constant is exported so the surrounding log-list implementation can use the same page-size contract.

### `repeats`

`repeats(row)` centralizes repeat-count presentation. It returns `null` unless the row represents more than one occurrence, and it delegates numeric formatting to `formatCount`.

### `foreignHost`

`foreignHost(row, deviceHostname)` centralizes host attribution for the single-device message cell. It returns `null` for multi-device views, missing hostnames, and the currently selected device. It returns the row hostname only for a different host.

### `levelColumn`

`levelColumn(pending)` keeps level rendering and level-filter metadata together. This prevents the regular and grid renderers from diverging and ensures the pending state is reflected consistently in the filter configuration.

## Data And Interaction Flow

```mermaid
sequenceDiagram
    participant Parent as Device log view
    participant Factory as Column factory
    participant Table as Data table
    participant User as Operator
    participant ParentHandler as Details handler

    Parent->>Factory: Provide device hostname, filter state, and onOpen
    Factory-->>Parent: Return typed column definitions
    Parent->>Table: Render rows and columns
    Table-->>User: Show time, level, count, message, and device context
    User->>Table: Activate Open log details
    Table->>ParentHandler: Call onOpen(DeviceLogRow)
    ParentHandler-->>User: Open the log details experience
```

The factory does not prescribe how the parent retrieves details or manages pagination. It only guarantees that the action receives the selected `DeviceLogRow` and that the table has enough metadata to render the row consistently.

## Dependency Relationships

The implementation depends on four categories of collaborators:

| Dependency | Role in this module |
| --- | --- |
| Shared frontend-core UI components | Supplies `ColumnDef`, `DataTable`, `Tag`, `Button`, `TruncateText`, `actionColumn`, and layout constants. |
| Date and number formatting utilities | Converts timestamps and repeat counts into display-safe strings. |
| Device log-level utilities | Supplies level filter options and maps each level to a tag variant. |
| Device log entry contract | Provides the source fields extended by `DeviceLogRow`. |

```mermaid
flowchart LR
    DeviceEntry["DeviceLogEntry"] --> Types["DeviceLogRow"]
    Types --> Columns["Column definitions"]
    FrontendUi["Frontend-core UI"] --> Columns
    DateUtils["Date format utilities"] --> Columns
    NumberUtils["Number format utilities"] --> Columns
    LevelUtils["Device log-level utilities"] --> Columns
    Columns --> DeviceLogs["Device log table"]
```

The provided source imports `DeviceLogEntry` from the sibling `device-log-entry` module. That file is not part of the supplied core component, so this document deliberately describes only the fields observed at this module's boundary rather than inferring the complete entry contract.

## Usage Considerations

- Pass `deviceHostname` for a device-specific log list so the table avoids repeating the selected device name.
- Omit `deviceHostname` for a cross-device list so the Device column is included.
- Keep `levelFilterPending` true until level-filter options are ready if the surrounding view loads them asynchronously.
- Use the explicit `onOpen` callback to integrate the log-details drawer or dialog.
- Preserve the row `id` when adapting API results because it is part of the table row identity contract.
- Treat `DEVICE_LOGS_PAGE_SIZE` as the shared page and loading-row size rather than duplicating the literal `100` elsewhere.

## Source Reference

- [Device Logs Types implementation](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/components/tabs/device-logs/device-log-columns.tsx)

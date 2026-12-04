# Types Logs

The Types Logs module defines the shared TypeScript contracts and presentation metadata for log records in OpenFrame. It is supplied by the `@flamingo-stack/openframe-frontend-core` library and consumed by the web application and log-oriented UI components. The module does not retrieve, transform, or persist logs; it establishes the shape of a log entry and the props required to render log lists and severity indicators consistently.

Source implementation: [logs.types.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/logs.types.ts)

## Purpose And Scope

Types Logs provides three related capabilities:

- A normalized `LogEntry` model for individual operational or activity records.
- `LogsListProps`, which defines the host-controlled inputs for a list of records, including loading, empty, sizing, and interaction behavior.
- `LogSeverityDotProps`, plus severity color and label maps, which standardize severity indicators across the interface.

The module is intentionally presentation-neutral at the data boundary. A caller supplies already-available log records, while downstream views decide how to fetch them, format timestamps, display metadata, or open a detail surface.

## Module Architecture

The module is a small shared type layer. `LogEntry` is the central data contract. `LogsListProps` embeds one or more entries into a list-level view, while `LogSeverityDotProps` projects the severity value into a compact visual indicator. The two constant maps provide the stable visual and textual vocabulary for the five supported severity values.

```mermaid
flowchart LR
    Source["Log Source"] --> Entry["LogEntry"]
    Entry --> List["LogsListProps"]
    Entry --> Dot["LogSeverityDotProps"]
    Severity["LogSeverity"] --> Colors["LOG_SEVERITY_COLORS"]
    Severity --> Labels["LOG_SEVERITY_LABELS"]
    Colors --> Dot
    Labels --> Dot
    List --> View["Logs List View"]
    Dot --> View
```

## Core Data Model

### Log Severity

`LogSeverity` is a string-literal union with five allowed values:

| Value | Display Label | Default Color | Intended Meaning |
| --- | --- | --- | --- |
| `DEBUG` | Debug | `#888888` | Diagnostic detail useful for troubleshooting. |
| `INFO` | Info | `#888888` | Normal informational activity. |
| `WARNING` | Warning | `#e1b32f` | An unusual condition that may require attention. |
| `ERROR` | Error | `#f36666` | A failed operation or recoverable fault. |
| `CRITICAL` | Critical | `#b43b3b` | A high-impact failure requiring urgent attention. |

The union prevents unsupported severity strings from entering typed consumers. The color and label maps are keyed by the same union, so adding a new severity requires updating both maps at compile time.

### Log Entry

`LogEntry` represents one log record:

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `id` | `string` | Yes | Stable identifier for the record. |
| `ingestDay` | `string` | Yes | Day or partition associated with ingestion. The module does not prescribe a date format. |
| `eventType` | `string` | Yes | Machine-readable or domain-specific event category. |
| `severity` | `LogSeverity` | Yes | One of the supported severity levels. |
| `title` | `string` | Yes | Short human-readable summary. |
| `timestamp` | `string \| Date` | Yes | Event time supplied either as a serialized value or a `Date`. |
| `toolType` | `ToolType` | No | Optional tool classification imported from the library's tool types. |
| `toolIcon` | `string` | No | Optional icon identifier or asset reference. |
| `message` | `string` | No | Optional longer event explanation. |
| `metadata` | `Record<string, unknown>` | No | Optional extensible data for detail views or diagnostics. |

The required fields support identification, ordering, categorization, and basic display. Optional fields allow producers to enrich entries without forcing every log source to provide tool or diagnostic-specific data.

### Record Relationships

```mermaid
classDiagram
    class LogEntry {
        +string id
        +string ingestDay
        +string eventType
        +LogSeverity severity
        +string title
        +string_or_Date timestamp
        +ToolType toolType
        +string toolIcon
        +string message
        +Record metadata
    }
    class LogsListProps {
        +LogEntry[] logs
        +string_or_number maxHeight
        +boolean showConnector
        +function onLogClick
        +boolean loading
        +number skeletonRows
        +string emptyMessage
        +string className
    }
    class LogSeverityDotProps {
        +string size
        +string className
        +LogSeverity severity
        +boolean loading
    }
    LogsListProps --> LogEntry : contains
    LogSeverityDotProps --> LogEntry : represents severity of
```

## List Presentation Contract

`LogsListProps` describes the boundary between a data-owning parent and a log-list presentation component.

- `logs` is the collection to render and is required even when the list is loading or empty.
- `maxHeight` accepts a CSS-like string or a numeric value, allowing the host to control the scrollable region without coupling the type to a layout system.
- `showConnector` controls whether related rows are visually connected, such as in a chronological activity feed.
- `onLogClick` receives the complete `LogEntry`, allowing the host to open a drawer, navigate to details, or perform another record-level action.
- `loading` indicates that the list is waiting for records or a refresh.
- `skeletonRows` lets the host choose a loading placeholder count. Its documentation states that the default is a typical count and that the value should represent the page size or limit read by the host.
- `emptyMessage` overrides the list's empty-state copy.
- `className` provides an escape hatch for host-specific styling.

The contract separates state from data: a consumer can render an empty array with `loading: true`, retain existing logs while refreshing, or render an empty state after loading completes.

## Severity Indicator Contract

`LogSeverityDotProps` supports two mutually exclusive states:

1. A normal indicator with a required `severity` and optional `loading` flag.
2. A loading indicator with `loading: true` and no severity.

This discriminated union prevents a caller from describing an indicator as both non-loading and severity-less. The `size` field accepts `sm`, `md`, or `lg`, and `className` permits local styling.

```mermaid
stateDiagram-v2
    [*] --> Loading
    [*] --> Resolved
    Loading --> Loading
    Resolved --> Resolved
    Resolved --> Loading
```

In the loading state, the dot component is responsible for drawing its own loading form rather than selecting a severity color. In the resolved state, it can use `severity` with `LOG_SEVERITY_COLORS` and `LOG_SEVERITY_LABELS`.

## Severity Metadata

### Color Mapping

`LOG_SEVERITY_COLORS` maps each severity to a hex color. Debug and informational events intentionally share the neutral gray value, while warning, error, and critical values progress toward stronger attention signals.

The map is metadata rather than rendering logic. A component may use these values directly, translate them into design tokens, or choose an accessible equivalent while preserving the semantic severity.

### Label Mapping

`LOG_SEVERITY_LABELS` converts uppercase programmatic values into title-cased display labels. Keeping labels in a central map prevents individual components from duplicating capitalization rules and gives localization or copy changes a single type-owned location.

## Data And Rendering Flow

The expected runtime flow is producer-driven: an upstream page or service obtains records, maps them to `LogEntry`, and passes them to a list view. The list may emit a selected entry through `onLogClick`; a detail surface can then inspect the optional message and metadata.

```mermaid
sequenceDiagram
    participant Producer as Log Producer
    participant Host as Page Host
    participant List as Logs List View
    participant User as User
    participant Detail as Log Detail View
    Producer->>Host: Provide records
    Host->>List: Pass logs and presentation props
    List->>List: Render rows and severity indicators
    User->>List: Select a row
    List-->>Host: Invoke onLogClick with LogEntry
    Host->>Detail: Open selected entry
    Detail->>Detail: Read message and metadata when present
```

## Loading, Empty, And Refresh Behavior

The types support three common list states without introducing a separate state machine:

| State | Recommended inputs | Expected behavior |
| --- | --- | --- |
| Loading with no data | `logs: []`, `loading: true` | Draw skeleton rows, using `skeletonRows` when supplied. |
| Refreshing with existing data | Existing `logs`, `loading: true` | Keep the current records visible while indicating refresh progress. |
| Loaded with no data | `logs: []`, `loading: false` | Draw `emptyMessage` or the component's default empty copy. |
| Loaded with data | Non-empty `logs`, `loading: false` | Draw rows and severity indicators. |

The module does not prescribe whether fetching is performed through REST, GraphQL, NATS, local fixtures, or another transport. That separation keeps the shared contract reusable across pages and applications.

## Dependency Boundaries

Types Logs imports `ToolType` from the sibling tool type definition in the same upstream library. It has no runtime dependency on a data-fetching client, router, state store, or page component.

At the application level, the repository consumes these definitions through the pinned `@flamingo-stack/openframe-frontend-core` preview artifact. The library also exposes log-oriented presentation contracts such as `LogsListProps`, `LogsTableViewProps`, and `LogDrawerProps`; those higher-level feature components build on the same log domain without changing the meaning of `LogEntry`.

```mermaid
flowchart TD
    ToolTypes["Tool Types"] --> LogsTypes["Types Logs"]
    LogsTypes --> FeatureLogs["Feature Logs Components"]
    LogsTypes --> LogsList["Logs List"]
    LogsTypes --> SeverityDot["Severity Dot"]
    FeatureLogs --> App["OpenFrame Web App"]
    LogsList --> App
    SeverityDot --> App
```

## Extension And Maintenance Guidance

When extending the module:

1. Add new record fields only when they are broadly applicable to log consumers. Keep source-specific data in `metadata` when it does not belong to the common contract.
2. If adding a severity, update `LogSeverity`, `LOG_SEVERITY_COLORS`, and `LOG_SEVERITY_LABELS` together.
3. Preserve the loading discriminant in `LogSeverityDotProps`; do not make `severity` optional for normal rendering unless the loading semantics are updated as well.
4. Keep timestamps flexible at this boundary. Formatting and timezone decisions belong to the consuming presentation layer.
5. Treat `metadata` as untrusted, optional input. Detail views should handle missing values and avoid assuming a fixed schema.
6. Preserve the complete `LogEntry` in `onLogClick` so hosts do not need to reconstruct context from rendered rows.

## Testing Considerations

Consumers of Types Logs should cover the contract's state combinations rather than testing only the happy path:

- Every supported severity resolves to a color and display label.
- Each required `LogEntry` field is rendered or used as expected.
- Optional tool, message, icon, and metadata values can be absent.
- String and `Date` timestamps are accepted by the consuming formatter.
- List loading renders the requested skeleton row count.
- Empty lists use custom and default empty-state behavior.
- Row selection passes the original `LogEntry` to `onLogClick`.
- Loading severity dots do not require a severity value, while resolved dots do.

## Summary

Types Logs is the shared vocabulary for OpenFrame log data and its immediate presentation states. `LogEntry` carries normalized record information, `LogsListProps` defines list behavior, and `LogSeverityDotProps` defines resolved versus loading severity indicators. The severity maps keep color and label choices consistent, while the intentionally narrow dependency boundary allows different pages and transport implementations to use the same contracts.
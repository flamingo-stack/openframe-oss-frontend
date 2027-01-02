# Logs Types

The Logs Types module defines the shared TypeScript contracts and presentation metadata used to represent application logs in OpenFrame. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and consumed by applications in this repository through that dependency.

The module is intentionally focused on shared shapes rather than data retrieval or rendering. It describes individual log records, list-level display options, severity indicators, and the color and label mappings used by log interfaces.

## Module Location

The source module is maintained in the OpenFrame OSS Library repository:

[Logs Types Source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/logs.types.ts)

This frontend consumes the module through the pinned `@flamingo-stack/openframe-frontend-core` package version recorded in the repository ecosystem metadata.

## Responsibilities

Logs Types provides five exported contracts or values:

| Export | Kind | Purpose |
| --- | --- | --- |
| `LogEntry` | Interface | Defines the normalized shape of one log record. |
| `LogsListProps` | Interface | Defines the inputs for a component that displays a collection of logs. |
| `LogSeverityDotProps` | Discriminated union type | Defines severity-dot sizing, styling, and loading-state inputs. |
| `LOG_SEVERITY_COLORS` | Constant map | Associates each severity with a display color. |
| `LOG_SEVERITY_LABELS` | Constant map | Associates each severity with human-readable text. |

The module also imports `ToolType` from the library's tool types. That import allows a log to optionally identify the tool that produced it without duplicating the tool taxonomy in the logs contract.

## Architecture Overview

Logs Types sits at the boundary between log data and presentation components. A data source or page can construct `LogEntry` values, while list and severity-indicator components consume the shared contracts and mappings.

```mermaid
flowchart LR
    Source["Log Data Source"] --> Entry["LogEntry"]
    Entry --> List["Logs List Component"]
    Entry --> Dot["Severity Dot Component"]
    Severity["LogSeverity"] --> Colors["LOG_SEVERITY_COLORS"]
    Severity --> Labels["LOG_SEVERITY_LABELS"]
    Colors --> Dot
    Labels --> Dot
    Tool["ToolType"] --> Entry
    List --> Callback["onLogClick Callback"]
```

The module does not define a transport protocol, persistence layer, query API, or log filtering behavior. Those concerns remain with the application or service that creates and supplies the values.

## Severity Model

`LogSeverity` is a string-literal union with five supported levels:

| Value | Display Label | Color | Typical Meaning |
| --- | --- | --- | --- |
| `DEBUG` | Debug | `#888888` | Diagnostic detail intended primarily for troubleshooting. |
| `INFO` | Info | `#888888` | Normal operational information. |
| `WARNING` | Warning | `#e1b32f` | An unusual or potentially problematic condition. |
| `ERROR` | Error | `#f36666` | A failed operation or recoverable fault. |
| `CRITICAL` | Critical | `#b43b3b` | A severe condition requiring urgent attention. |

`LOG_SEVERITY_COLORS` and `LOG_SEVERITY_LABELS` are keyed by the complete `LogSeverity` union. Keeping these maps typed as `Record<LogSeverity, string>` makes missing severity entries a compile-time concern when the union changes.

```mermaid
flowchart TD
    SeverityInput["LogSeverity Value"] --> ColorLookup["LOG_SEVERITY_COLORS Lookup"]
    SeverityInput --> LabelLookup["LOG_SEVERITY_LABELS Lookup"]
    ColorLookup --> VisualIndicator["Colored Severity Indicator"]
    LabelLookup --> AccessibleText["Human-Readable Severity Text"]
```

## `LogEntry`

`LogEntry` is the canonical record shape for a single log item.

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `id` | `string` | Yes | Stable identifier for the log record. |
| `ingestDay` | `string` | Yes | Day associated with ingestion. The module does not impose a date format. |
| `eventType` | `string` | Yes | Application- or integration-defined event classification. |
| `severity` | `LogSeverity` | Yes | One of `DEBUG`, `INFO`, `WARNING`, `ERROR`, or `CRITICAL`. |
| `title` | `string` | Yes | Short, human-readable title for the event. |
| `timestamp` | `string \| Date` | Yes | Event time represented either as a serialized string or a JavaScript `Date`. |
| `toolType` | `ToolType` | No | Optional producing-tool classification imported from the shared tool types. |
| `toolIcon` | `string` | No | Optional icon identifier or asset reference chosen by the consuming UI. |
| `message` | `string` | No | Optional detailed message. |
| `metadata` | `Record<string, unknown>` | No | Optional extensible key-value payload for additional event details. |

### Identity And Time

The required `id` field provides the record identity used by list rendering, selection, and click handling. `ingestDay` and `timestamp` represent different concepts: `ingestDay` captures the ingestion-day grouping value, while `timestamp` captures the event time and supports either already-parsed dates or serialized values.

Because the module does not constrain the string formats for either field, consumers should establish a consistent parsing and display policy at the application boundary. A component should not assume that every timestamp is already a `Date`.

### Event Classification

`eventType` is deliberately an open string rather than a local union. This permits services and integrations to introduce event categories without requiring this shared presentation contract to be updated for every new value.

### Optional Context

The optional `toolType`, `toolIcon`, `message`, and `metadata` fields let consumers progressively enrich a log row:

- `toolType` identifies the originating tool using the shared tool vocabulary.
- `toolIcon` supplies an optional visual hint when the UI has a tool-specific icon.
- `message` provides expanded text when a title alone is insufficient.
- `metadata` carries structured details without forcing all producers to share one rigid schema.

Since `metadata` contains `unknown` values, consumers must narrow or validate values before treating them as strings, numbers, objects, or other specific types.

## `LogsListProps`

`LogsListProps` describes the host-facing contract for a list of log entries.

| Field | Type | Default Or Behavior | Description |
| --- | --- | --- | --- |
| `logs` | `LogEntry[]` | Required | Records rendered by the list. |
| `maxHeight` | `string \| number` | Optional | Maximum list height, suitable for a CSS value or numeric component convention. |
| `showConnector` | `boolean` | Optional | Controls whether visual connectors are shown between rows. |
| `onLogClick` | `(log: LogEntry) => void` | Optional | Callback invoked with the selected log record. |
| `loading` | `boolean` | Optional | Indicates that the list is loading. |
| `skeletonRows` | `number` | Optional | Number of loading rows to draw; the host should provide its page size or limit when known. |
| `emptyMessage` | `string` | Optional | Custom message for an empty list. |
| `className` | `string` | Optional | Additional styling class name supplied by the host. |

The contract separates `logs` from `loading`, so a consumer can choose whether to preserve existing rows during refresh or render a loading state instead. The type does not prescribe that behavior; it only exposes the state needed by a list component.

### List Interaction Flow

```mermaid
sequenceDiagram
    participant Host as Host Page
    participant List as Logs List
    participant User as User
    Host->>List: Provide logs and display props
    List->>List: Render rows or loading skeletons
    User->>List: Select a log row
    List-->>Host: Invoke onLogClick with LogEntry
```

### Loading And Empty States

`loading` and `skeletonRows` support predictable loading layouts. The source documentation describes `skeletonRows` as the number of rows the host reads, such as a page size or limit, with a typical count used when no value is provided. `emptyMessage` gives the host control over the empty-state copy.

The type does not distinguish initial loading from refresh loading, and it does not define pagination or retry semantics. Those behaviors belong to the component or page using the props.

## `LogSeverityDotProps`

`LogSeverityDotProps` combines common visual options with a union that enforces a valid relationship between severity and loading state.

Common fields:

| Field | Type | Description |
| --- | --- | --- |
| `size` | `'sm' \| 'md' \| 'lg'` | Requested dot size. |
| `className` | `string` | Optional styling class name. |

The state-specific portion has two valid forms:

| Form | Required Inputs | Meaning |
| --- | --- | --- |
| Loaded severity | `severity: LogSeverity`, optional `loading` | Render a dot for a known severity. |
| Loading severity | `severity` omitted, `loading: true` | Render the component's loading form instead of a severity-specific dot. |

This union prevents a loading indicator from being represented as an arbitrary severity and prevents a loaded indicator from omitting its severity. In practical terms, consumers can pass either a real severity or an explicit loading state, but not an unrelated combination.

```mermaid
flowchart TD
    DotProps["LogSeverityDotProps"] --> StateCheck{{"Loading State?"}}
    StateCheck -->|"Yes"| LoadingDot["Render Loading Form"]
    StateCheck -->|"No"| SeverityDot["Render Severity Dot"]
    SeverityDot --> SeverityColor["Read Severity Color"]
    SeverityColor --> ColoredDot["Render Colored Dot"]
```

## End-To-End Data Flow

A typical integration creates or receives log data, normalizes it to `LogEntry`, and passes the resulting records to a list. The list can use each entry's severity to resolve a label and color, while forwarding the original entry to an optional click callback.

```mermaid
flowchart TD
    Inbound["Inbound Log Record"] --> Normalize["Normalize To LogEntry"]
    Normalize --> Records["LogEntry Array"]
    Records --> ListProps["LogsListProps.logs"]
    ListProps --> Row["Rendered Log Row"]
    Row --> Severity["severity"]
    Severity --> ColorMap["LOG_SEVERITY_COLORS"]
    Severity --> LabelMap["LOG_SEVERITY_LABELS"]
    Row --> Click{{"User Clicks Row?"}}
    Click -->|"Yes"| Handler["onLogClick(LogEntry)"]
    Click -->|"No"| Remain["Keep List State"]
```

## Design Characteristics

### Shared Presentation Contract

The module is a contract layer. It provides the types and static display mappings required by multiple log views while leaving rendering implementation to consuming components.

### Extensible Event Details

The open `eventType` string and `metadata` record accommodate different producers and event payloads. This keeps the base record stable while allowing integrations to attach additional information.

### Explicit Loading Representation

Loading is represented explicitly in both list props and severity-dot props. The severity-dot union is especially strict: loading is a separate state rather than a fifth or sixth severity value.

### Stable Mapping Keys

The color and label maps use the same `LogSeverity` keys as `LogEntry.severity`. Consumers should use the severity value as the lookup key rather than maintaining a second local mapping.

## Consumer Guidance

When integrating Logs Types:

1. Normalize incoming records to include all required `LogEntry` fields before rendering.
2. Treat `timestamp` as a union and parse or format it defensively.
3. Preserve `metadata` values as unknown until the consumer validates their shape.
4. Use `LOG_SEVERITY_COLORS` and `LOG_SEVERITY_LABELS` for consistent severity presentation.
5. Use `loading: true` without a severity for a loading severity dot.
6. Supply `skeletonRows` when the host knows the intended page size or visible row count.
7. Pass the original `LogEntry` to `onLogClick` so the host can handle navigation or detail display without reconstructing the record.
8. Keep tool-specific classification in `ToolType` rather than introducing a parallel tool enum in log consumers.

## Boundaries And Non-Responsibilities

Logs Types does not define:

- Log fetching, pagination, subscription, or retry behavior.
- Authentication or authorization rules.
- A required timestamp serialization format.
- A fixed set of event types.
- Metadata validation or schema versioning.
- A specific list, row, icon, or detail-view implementation.
- Persistence or mutation operations for log records.

These boundaries allow the same contracts to support different pages and log sources while keeping the shared artifact small and reusable.

## Source And Ownership

The five documented exports are defined together in `logs.types.ts` in the OpenFrame OSS Library. The current frontend uses that library artifact rather than defining a repository-local copy. Changes to severity values, field requirements, or map keys should therefore be coordinated with the library contract and all consuming applications.

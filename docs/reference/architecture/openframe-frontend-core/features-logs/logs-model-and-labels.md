# Logs Model And Labels

## Overview

The Logs Model And Labels module defines the display-facing model and shared presentation rules for the logs experience. It belongs to the `@flamingo-stack/openframe-frontend-core` library consumed by the OpenFrame OSS Frontend application.

The module has four responsibilities:

- Normalize log source values, including legacy literal `"null"` values emitted for system events.
- Describe the plain data shape consumed by logs table views.
- Define filter, facet, date-filter, column, and severity types.
- Centralize logs-table column widths so loaded rows and skeleton rows remain aligned.

The module is intentionally data-oriented. It does not fetch logs, manage table state, render React components, or perform navigation. Those concerns belong to the surrounding logs feature and its application-level consumers.

## Position in the Logs Feature

The module is a shared model layer between log data preparation and the logs presentation layer. A typical flow is:

```mermaid
flowchart LR
    SourceData["Log API or Fleet Audit Data"] --> DisplayModel["UiLogEntry and LogsTableFacets"]
    DisplayModel --> SourceLabels["logSourceLabels"]
    DisplayModel --> SeverityMap["logSeverityVariant"]
    SourceLabels --> Table["Logs Table Presentation"]
    SeverityMap --> Table
    ColumnWidths["LOG_COLUMN_WIDTHS"] --> Table
    Filters["LogsTableFilterOption and LogsTableDateFilter"] --> TableControls["Table Filter Controls"]
    TableControls --> DisplayModel
```

The module is part of the upstream OpenFrame frontend library rather than application-local code. The application receives it through the pinned `@flamingo-stack/openframe-frontend-core` package version recorded for this repository.

## Architecture Overview

The four core components divide the module into three small areas: source normalization, table layout, and logs-domain types.

```mermaid
flowchart TD
    LogsModel["Logs Model And Labels"] --> SourceNormalization["Source Normalization"]
    LogsModel --> TableLayout["Table Layout"]
    LogsModel --> DomainTypes["Logs Domain Types"]
    SourceNormalization --> LogSourceLabels["LogSourceLabels and logSourceLabels"]
    TableLayout --> LogColumnWidths["LOG_COLUMN_WIDTHS"]
    DomainTypes --> UiLogEntry["UiLogEntry"]
    DomainTypes --> FilterTypes["Filter and Facet Types"]
    DomainTypes --> SeverityVariant["logSeverityVariant"]
```

### Source Normalization

`logSourceLabels` converts a device-like source object into the labels required by the Source column. Fleet audit system events historically store the literal string `"null"` instead of a null value in source-related fields. The function translates that storage artifact once, at the shared boundary:

- A device name equal to `"null"` becomes `System`.
- An organization equal to `"null"` becomes `undefined`.
- Any other device name or organization is returned unchanged.

This keeps table consumers from having to duplicate legacy-data checks and ensures that every view using the shared helper presents system events consistently.

The returned `LogSourceLabels` interface contains:

| Field | Type | Meaning |
| --- | --- | --- |
| `deviceName` | `string` | Display label for the device or the `System` label for an audit event. |
| `organization` | `string \| undefined` | Organization label, omitted when the source contains the literal `"null"`. |

The source implementation is available in [`log-source-labels.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/logs/log-source-labels.ts).

### Table Layout

`LOG_COLUMN_WIDTHS` is a readonly map of Tailwind-style width classes used by the logs table. Keeping the values in one object prevents loaded rows, loading skeleton rows, and column definitions from drifting apart.

| Column | Width rule | Design intent |
| --- | --- | --- |
| `logId` | `w-[200px]` | Provides room for the log identifier. |
| `status` | `w-[120px]` | Reserves space for the status badge. |
| `tool` | `w-[240px]` | Accommodates the widest expected tool badge, including its icon and label. |
| `source` | `w-[120px]` | Reserves a stable source label column. |
| `description` | `flex-1` | Takes the remaining table width. |
| `action` | `w-12 shrink-0 flex-none` | Reserves one fixed-width action button. |

The object is declared with `as const`, so consumers receive literal values rather than broad mutable strings. The layout implementation is available in [`logs-table-columns.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/logs/logs-table-columns.ts).

### Logs Table Data Model

`UiLogEntry` is the display-ready row model. It deliberately stores formatted values rather than transport-layer values, allowing the presentation layer to render rows without knowing how timestamps, statuses, or source data were obtained.

```mermaid
classDiagram
    class UiLogEntry {
        +string id
        +string logId
        +string timestamp
        +status label and variant
        +source name, toolType and icon
        +device name and organization
        +description title and details
    }
    class LogStatusVariant {
        <<union>>
        success
        warning
        error
        grey
        critical
    }
    class LogsTableFacets {
        +severities
        +toolTypes
        +organizations
    }
    class LogsTableFilterOption {
        +string id
        +string label
        +string value
    }
    class LogsTableDateFilter {
        +sortDirection
        +range
        +onApply
    }
    UiLogEntry --> LogStatusVariant
    LogsTableFacets --> LogsTableFilterOption
```

`UiLogEntry` contains these nested display groups:

- `status`: a human-readable label and an optional `LogStatusVariant`.
- `source`: the source name, tool type, and optional icon content represented as a `ReactNode`.
- `device`: the device name and optional organization.
- `description`: a required title and optional details.

The type definitions and severity mapping are available in [`types.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/logs/types.ts).

## Severity Mapping

`logSeverityVariant` maps API severity strings to the visual status variants supported by the logs UI:

| API severity | Visual variant |
| --- | --- |
| `ERROR` | `error` |
| `WARNING` | `warning` |
| `INFO` | `grey` |
| `CRITICAL` | `critical` |
| Any other value | `success` |

The default branch is intentionally permissive. Unknown or newly introduced severity values do not produce an invalid UI variant; they fall back to `success`. Consumers that need stricter validation should validate API values before constructing the display model.

```mermaid
flowchart TD
    Severity["API severity string"] --> ErrorCheck{{"ERROR?"}}
    ErrorCheck -->|"yes"| ErrorVariant["error"]
    ErrorCheck -->|"no"| WarningCheck{{"WARNING?"}}
    WarningCheck -->|"yes"| WarningVariant["warning"]
    WarningCheck -->|"no"| InfoCheck{{"INFO?"}}
    InfoCheck -->|"yes"| GreyVariant["grey"]
    InfoCheck -->|"no"| CriticalCheck{{"CRITICAL?"}}
    CriticalCheck -->|"yes"| CriticalVariant["critical"]
    CriticalCheck -->|"no"| SuccessVariant["success fallback"]
```

## Filtering and Date Controls

### Filter Options

`LogsTableFilterOption` is the common shape for a filter choice used by a column header or a mobile filter modal:

- `id` identifies the option in the control.
- `label` is the human-readable text shown to the user.
- `value` is the value applied to the query or table state.

`LogsTableFacets` represents the filter choices reported by the API:

- `severities` contains available severity strings.
- `toolTypes` contains available tool-type strings.
- `organizations` contains ready-made `LogsTableFilterOption` values.

The organization labels are owned by the caller. This lets an application choose the appropriate organization wording without embedding that policy in the shared model.

### Date Filter

`LogsTableDateFilter` describes the applied date ordering and range, together with the callback used to commit a new selection:

- `sortDirection` is either `asc` or `desc`.
- `range` is the range returned by the shared date-picker model.
- `onApply` receives a complete `DateFilterResult` whenever a new date selection is committed.

The module does not decide how date ranges are fetched, persisted, or serialized. It provides the contract that lets a date-picker control communicate with the logs table.

```mermaid
sequenceDiagram
    participant User as User
    participant Controls as Filter Controls
    participant Model as Logs Model And Labels
    participant Table as Logs Table
    User->>Controls: Select severity, tool, organization, or date range
    Controls->>Model: Build LogsTableFilterOption or DateFilterResult
    Model-->>Controls: Apply typed filter contract
    Controls->>Table: Commit filters and sort direction
    Table-->>User: Render filtered display rows
```

## Source Labeling Process

Source labeling is a pure transformation and does not mutate the input object. This makes it safe to reuse for table rows, quick views, and other presentations that show the same source information.

```mermaid
flowchart TD
    Device["Device-like source"] --> NameCheck{{"name equals literal null?"}}
    NameCheck -->|"yes"| SystemName["deviceName = System"]
    NameCheck -->|"no"| OriginalName["deviceName = original name"]
    Device --> OrganizationCheck{{"organization equals literal null?"}}
    OrganizationCheck -->|"yes"| EmptyOrganization["organization = undefined"]
    OrganizationCheck -->|"no"| OriginalOrganization["organization = original organization"]
    SystemName --> Labels["LogSourceLabels"]
    OriginalName --> Labels
    EmptyOrganization --> Labels
    OriginalOrganization --> Labels
```

The normalization is deliberately narrow: only the exact lowercase literal `"null"` receives special treatment. Empty strings, other casing, and other values remain unchanged.

## End-to-End Interaction

The following interaction shows how the model components cooperate without coupling data retrieval to presentation:

1. A caller receives log data and available facets from the API or an audit-log source.
2. The caller prepares a `UiLogEntry` with display-ready timestamp, status, source, device, and description fields.
3. The caller invokes `logSourceLabels` when constructing the source/device display values.
4. The table uses `logSeverityVariant` to select a supported status-badge variant.
5. Table columns read `LOG_COLUMN_WIDTHS` for both normal and loading layouts.
6. Filter controls use `LogsTableFilterOption`, `LogsTableFacets`, and `LogsTableDateFilter` to represent user selections.
7. The surrounding logs feature applies the selections and requests or derives the next set of display rows.

```mermaid
flowchart LR
    Ingest["Log or audit event"] --> Prepare["Prepare display-ready UiLogEntry"]
    Prepare --> Normalize["Normalize source labels"]
    Prepare --> MapSeverity["Map severity variant"]
    Normalize --> Render["Render logs row"]
    MapSeverity --> Render
    Widths["Read LOG_COLUMN_WIDTHS"] --> Render
    Facets["Read LogsTableFacets"] --> FilterUI["Render filter controls"]
    FilterUI --> Apply["Apply filter and date selection"]
    Apply --> Prepare
```

## Extension and Maintenance Guidance

When changing this module:

- Preserve the distinction between the literal string `"null"` and actual absence of a value. Existing immutable rows may still contain the legacy literal.
- Add new severity mappings only when the corresponding visual variant is supported by the consuming UI.
- Keep `UiLogEntry` display-oriented. Formatting and transport-to-display conversion should happen before rendering.
- Update `LOG_COLUMN_WIDTHS` rather than duplicating width classes in individual table or skeleton components.
- Treat filter option `id`, `label`, and `value` as separate concepts. They may be equal in simple cases, but the model does not require that.
- Preserve readonly facet collections so consumers cannot accidentally mutate API-provided options.
- Keep date-range behavior in the shared date-picker and surrounding feature layers; this module only defines the contract.

## Dependency and Ownership Summary

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib). The OpenFrame OSS Frontend application consumes that artifact and uses these definitions in its logs experience. The module itself has no recorded external service calls, persistence, or runtime side effects.

The source files documented here are:

- [`log-source-labels.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/logs/log-source-labels.ts)
- [`logs-table-columns.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/logs/logs-table-columns.ts)
- [`types.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/logs/types.ts)

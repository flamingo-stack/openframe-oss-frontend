# Monitoring Queries Main Types

The Monitoring Queries Main Types module defines the TypeScript contracts used by the monitoring query feature. It models saved query metadata, per-host query reports, query result rows, report responses, and ordering parameters used when reports are retrieved.

The module is intentionally limited to data shapes. It does not execute queries, fetch data, validate query text, or transform API responses. Those responsibilities belong to monitoring hooks, services, and UI components that consume these contracts.

Source: [queries.types.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/monitoring/types/queries.types.ts)

## Module Role

Monitoring Queries Main Types sits at the boundary between monitoring APIs and the frontend. Its interfaces provide a shared vocabulary for two related views of query data:

- **Global query definitions** represented by `Query`, including ownership, scheduling, platform, and storage settings.
- **Execution and reporting data** represented by `HostQueryReport`, `QueryReportResponse`, and `QueryReportResult`.

The contracts distinguish query configuration from collected results. In particular, a host report identifies the query through `report_id`, while scheduling information such as `interval` remains on the global `Query` object and must be joined by identifier when both are needed.

```mermaid
flowchart LR
    QueryDefinition["Query definition"] -->|"query id"| HostReport["Host query report"]
    QueryDefinition -->|"query id"| ReportResponse["Query report response"]
    ReportResponse --> ResultRows["Query result rows"]
    HostReport --> HostSummary["Per-host summary"]
    QueryReportParams["Report ordering parameters"] --> ReportResponse
```

## Architecture Overview

The module is part of the monitoring type layer under the web application. Consumers can use the contracts independently of the transport mechanism, which helps keep UI code and data-access code aligned without coupling them to a particular implementation.

```mermaid
flowchart TD
    MonitoringApi["Monitoring API"] --> QueryData["Monitoring query data"]
    QueryData --> TypeContracts["Monitoring Queries Main Types"]
    TypeContracts --> QueryHooks["Monitoring query hooks"]
    TypeContracts --> QueryServices["Monitoring query services"]
    QueryHooks --> QueryScreens["Monitoring query screens"]
    QueryServices --> QueryHooks
    QueryScreens --> QueryReports["Query reports and host details"]
```

The module tree identifies adjacent monitoring contracts for query creation and updates, check mutations, policies, live campaigns, and query-device rows. Those modules represent separate concerns. Monitoring Queries Main Types focuses on the durable query model and report payloads rather than form drafts, mutation options, or device-row presentation models.

## Core Type Contracts

### Query

`Query` describes a saved monitoring query and its operational configuration.

| Property | Type | Meaning |
| --- | --- | --- |
| `id` | `number` | Stable identifier for the query. |
| `name` | `string` | Human-readable query name. |
| `query` | `string` | Query text submitted to the monitoring system. |
| `description` | `string` | Explanation or purpose of the query. |
| `author_id` | `number` | Identifier of the author. |
| `author_name` | `string` | Display name of the author. |
| `author_email` | `string` | Email address of the author. |
| `saved` | `boolean` | Indicates whether the query is saved. |
| `observer_can_run` | `boolean` | Controls whether an observer can run the query. |
| `team_id` | `number \| null \| undefined` | Optional owning team identifier. |
| `team_id_char` | `string \| null \| undefined` | Optional textual team identifier. |
| `pack_id` | `number \| null \| undefined` | Optional pack identifier. |
| `interval` | `number` | Query execution frequency or interval. |
| `platform` | `string \| undefined` | Optional target platform. |
| `min_osquery_version` | `string \| undefined` | Optional minimum supported osquery version. |
| `automations_enabled` | `boolean` | Indicates whether automations are enabled. |
| `logging` | `string \| undefined` | Optional logging configuration or mode. |
| `discard_data` | `boolean \| undefined` | Optional flag controlling result retention. |
| `created_at` | `string` | Creation timestamp. |
| `updated_at` | `string` | Last update timestamp. |
| `software` | `string \| undefined` | Optional software scope or descriptor. |
| `last_executed` | `string \| undefined` | Optional timestamp of the last execution. |
| `output_size` | `string \| undefined` | Optional output-size representation. |

The contract uses required fields for the identity, content, ownership display, execution interval, automation state, and lifecycle timestamps. Fields that vary by query configuration or API response are optional. Nullable team and pack fields explicitly allow an API to return `null` when a query is not associated with those resources.

### QueryReportResult

`QueryReportResult` represents one host-level result row returned for a query report.

- `host_id` identifies the host that produced the row.
- `host_name` provides a display name for that host.
- `last_fetched` records when the row was last collected.
- `columns` stores the returned query columns as a string-valued record.

The record-based column model allows the frontend to render query-specific schemas without defining a separate interface for every query. Consumers should treat column names as dynamic and should not assume that every query returns the same keys.

### HostQueryReport

`HostQueryReport` is a summary entry from a host-scoped query report endpoint. It describes one query as observed for a particular host.

| Property | Type | Meaning |
| --- | --- | --- |
| `report_id` | `number` | Query identifier for the report. |
| `name` | `string` | Query name. |
| `description` | `string` | Query description. |
| `last_fetched` | `string \| null` | Most recent collection timestamp, when available. |
| `first_result` | `Record<string, string> \| null` | First available result row, or `null` when none exists. |
| `n_host_results` | `number` | Number of results collected for the host. |
| `report_clipped` | `boolean` | Indicates that the report was clipped or truncated. |
| `store_results` | `boolean` | Indicates whether results are stored. |

`HostQueryReport` deliberately does not contain `interval`. A consumer that needs frequency information must join `report_id` with `Query.id`. The `first_result` record has the same dynamic-column characteristic as `QueryReportResult.columns`, but it represents only the first available result rather than a complete result-row collection.

### HostQueriesResponse

`HostQueriesResponse` wraps host-scoped report entries and pagination metadata.

- `reports` contains the available `HostQueryReport` entries.
- `count` contains the number of reports represented by the response.
- `meta.has_next_results` indicates whether additional results are available after the current response.
- `meta.has_previous_results` indicates whether earlier results are available.

The nested `meta` shape is intentionally small and expresses navigation state without prescribing a cursor or page-number implementation.

### QueryReportResponse

`QueryReportResponse` represents the result of retrieving rows for one query.

- `query_id` identifies the query whose results are returned.
- `report_clipped` indicates whether the returned report was clipped.
- `results` contains zero or more `QueryReportResult` rows.

The response is query-scoped, while `QueryReportResult` is host-scoped. This separation lets consumers display a report-level warning and then render rows grouped or filtered by host.

### QueryReportParams

`QueryReportParams` provides optional ordering controls for report retrieval:

- `order_key` selects the result field or column used for ordering.
- `order_direction` accepts only `'asc'` or `'desc'`.

Because both properties are optional, the API can apply its default ordering when callers omit them. The string-literal union prevents unsupported direction values from entering typed call sites.

## Data Flow

A typical report flow starts with a query definition, retrieves a host-level summary or detailed result response, and then renders dynamic result columns.

```mermaid
sequenceDiagram
    participant Screen as "Monitoring screen"
    participant Hook as "Query hook"
    participant Api as "Monitoring API"
    participant Types as "Typed contracts"
    Screen->>Hook: "Request query or report"
    Hook->>Types: "Build QueryReportParams"
    Hook->>Api: "Fetch query report"
    Api-->>Hook: "Return QueryReportResponse"
    Hook->>Types: "Interpret QueryReportResult rows"
    Hook-->>Screen: "Expose report data"
```

For a host-focused view, the response relationship is slightly different:

```mermaid
flowchart TD
    HostRequest["Host report request"] --> HostResponse["HostQueriesResponse"]
    HostResponse --> HostReports["HostQueryReport entries"]
    HostReports --> ReportId["report_id"]
    ReportId --> QueryJoin["Join with Query.id"]
    QueryJoin --> Frequency["Read query interval"]
    HostReports --> FirstResult["Read first_result"]
    FirstResult --> DynamicColumns["Render dynamic columns"]
```

## Relationships and Invariants

### Query Identity

`Query.id` is the canonical identifier for a saved query. `HostQueryReport.report_id` and `QueryReportResponse.query_id` refer to that same conceptual query identifier. Consumers should use these fields for joins rather than matching names, because names and descriptions are display data and may change.

### Dynamic Result Columns

Result data is represented by `Record<string, string>`. This supports arbitrary query output but means that consumers must handle:

- Columns that differ between queries.
- Missing columns in individual rows.
- Empty result records.
- Values that arrive as strings even when they represent numbers, booleans, timestamps, or other logical values.

Formatting and type interpretation should remain in the presentation or transformation layer rather than being added to these transport-oriented contracts.

### Optional Versus Nullable Fields

The interfaces distinguish two forms of absence:

- An optional property may be omitted entirely from an API response or object literal.
- A nullable property is present but may explicitly contain `null`.

For example, `team_id` may be omitted or set to `null`, while `last_fetched` on `HostQueryReport` is required as a property but may be `null`. Consumers should account for both cases where the type permits them.

### Report Clipping

Both `HostQueryReport` and `QueryReportResponse` expose `report_clipped`. A `true` value signals that the displayed report may not contain all available data. UI and export flows should preserve or surface this state rather than presenting clipped output as complete.

## Usage Example

The following example shows how the contracts can be combined without assuming a fixed result schema.

```typescript
import type {
  HostQueriesResponse,
  Query,
  QueryReportParams,
  QueryReportResponse,
} from './queries.types';

function buildReportRequest(query: Query): QueryReportParams {
  return {
    order_key: 'last_fetched',
    order_direction: 'desc',
  };
}

function getReportSummary(
  query: Query,
  response: QueryReportResponse,
): string {
  const clippedLabel = response.report_clipped ? 'clipped' : 'complete';
  return `${query.name}: ${response.results.length} rows, ${clippedLabel}`;
}

function findHostReport(
  response: HostQueriesResponse,
  query: Query,
) {
  return response.reports.find((report) => report.report_id === query.id);
}
```

The example illustrates three important practices:

1. Keep query configuration and report responses separate.
2. Join host summaries to query definitions using numeric identifiers.
3. Treat result fields as dynamic data rather than a fixed compile-time schema.

## Consumer Guidance

When adding a consumer of this module:

- Use `Query` for saved query metadata and scheduling configuration.
- Use `HostQueriesResponse` for host-scoped query summaries and pagination state.
- Use `QueryReportResponse` for detailed result rows for a query.
- Use `QueryReportParams` when exposing report sorting controls.
- Check `report_clipped` before offering a completeness-sensitive action such as export.
- Handle `null` timestamps and optional configuration fields explicitly.
- Render `Record<string, string>` values defensively because column names and values are query-dependent.
- Avoid placing API calls or UI formatting logic in the type module.

## Error-Handling Considerations

These interfaces do not model transport errors, authorization failures, malformed query responses, or validation messages. A service or hook layer should provide those concerns around the successful-response contracts defined here.

Consumers should nevertheless treat the following states as normal rather than exceptional:

- A query has no `first_result` yet.
- A report has an empty `results` array.
- A host report has a `null` `last_fetched` timestamp.
- A query has no team or pack association.
- A response is clipped.
- Result rows contain different dynamic columns.

## Maintenance Notes

Changes to these interfaces can affect query hooks, report screens, host detail views, sorting controls, and any adapters that map API responses into frontend state. When changing a property:

1. Confirm whether the server omits it, returns `null`, or always returns a value.
2. Search consumers of the affected interface before changing requiredness or nullability.
3. Preserve identifier relationships between `Query.id`, `HostQueryReport.report_id`, and `QueryReportResponse.query_id`.
4. Update report rendering logic if the shape of dynamic result columns changes.
5. Keep transport contracts separate from mutation form types and presentation-only row types.

Monitoring Queries Main Types is therefore a stable integration layer: small in implementation, but central to keeping query configuration, host summaries, and detailed report data consistent throughout the monitoring experience.

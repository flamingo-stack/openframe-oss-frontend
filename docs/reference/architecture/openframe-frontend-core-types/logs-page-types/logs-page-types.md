# Logs Page Types

The Logs Page Types module defines the TypeScript contracts used by the logs page to represent log records, connection edges, available filter values, and filter request parameters. It is a type-only boundary between raw log retrieval, device enrichment, detail formatting, and the logs-page filtering UI.

The module is implemented in `apps/web/src/app/(app)/logs-page/types/log.types.ts` and exports four interfaces:

- `LogEntry` — the displayable and copyable log record.
- `LogEdge` — a one-node connection wrapper.
- `LogFilters` — the filter options presented by the page.
- `LogFilterInput` — the optional criteria sent to the log query layer.

## Module Responsibilities

The module has three closely related responsibilities:

1. **Describe Log Records** — `LogEntry` combines copyable log details with ingestion, identity, organization, metadata, and device information.
2. **Describe Collection Shape** — `LogEdge` models the node wrapper used by connection-style results.
3. **Separate Filter State From Filter Input** — `LogFilters` describes available choices, while `LogFilterInput` describes selected criteria and query bounds.

These interfaces contain no runtime behavior, validation, transformation, or network calls. They provide compile-time contracts for the logs page and its data-access code.

## Architecture Overview

The module sits at the boundary of several data representations. A retrieved event may retain raw backend fields, expose a transformed device object, and inherit copy-oriented fields from the log-detail formatting contract.

```mermaid
flowchart LR
    Backend["Log Backend"] --> Retrieval["Log Retrieval"]
    Retrieval --> Entry["LogEntry"]
    Entry --> CopyDetails["CopyableLogDetails"]
    Entry --> Device["PartialNamedDevice"]
    Entry --> Edge["LogEdge"]
    FilterOptions["Available Filter Options"] --> Filters["LogFilters"]
    UserSelection["User Filter Selection"] --> Input["LogFilterInput"]
    Input --> Retrieval
```

`LogEntry` is the central contract. `LogEdge` packages it for list or connection responses, while `LogFilters` and `LogFilterInput` support different stages of the filter lifecycle.

## Type Inventory

| Type | Role | Main Consumers |
| --- | --- | --- |
| `LogEntry` | Represents one log event, including device and organization context | Log lists, log details, copy/details formatting |
| `LogEdge` | Wraps one `LogEntry` as a connection node | Connection-shaped log result handling |
| `LogFilters` | Holds available tool, event, severity, and organization choices | Filter controls and filter-option preparation |
| `LogFilterInput` | Holds selected optional criteria for a log query | Log retrieval and query construction |

## `LogEntry`

`LogEntry` extends `CopyableLogDetails`, so a log record has both the fields needed to render a log and the fields required by the copy-details utility. The interface also carries data from the backend and an optional transformed device representation.

### Log Entry Fields

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `ingestDay` | `string` | Yes | Day associated with log ingestion. |
| `userId` | `string` | No | User associated with the event, when available. |
| `deviceId` | `string` | No | Device associated with the event, when available. |
| `summary` | `string` | Yes | Human-readable summary of the event. |
| `metadata` | `Record<string, unknown>` | No | Additional structured event data whose shape is not fixed by this module. |
| `hostname` | `string` | No | Backend-provided device hostname. |
| `nickname` | `string \| null` | No | User-defined device name stamped onto the event at ingestion time. `null` means the event had no nickname. |
| `organizationName` | `string` | No | Display name of the related organization. |
| `organizationId` | `string` | No | Identifier of the related organization. |
| `device` | `PartialNamedDevice` | No | Transformed device object following the device type pattern. |

The inherited `CopyableLogDetails` fields are intentionally not duplicated in this module. Consumers should treat the inherited contract as part of the complete `LogEntry` shape and use the log-detail formatting utility for copy-oriented presentation.

### Optionality And Nullability

The interface distinguishes between absent and explicitly empty values:

- Fields marked with `?` may be omitted from a record.
- `nickname` may be omitted or explicitly set to `null`.
- `metadata`, when present, is open-ended and must be handled defensively because its values are `unknown`.
- A missing `device` object does not necessarily mean that `deviceId` is absent; the raw identifier and transformed object are separate fields.

This distinction is important when rendering device labels and when deciding whether an event contains enough context for a detail view.

## `LogEdge`

`LogEdge` is a minimal connection wrapper:

```typescript
interface LogEdge {
  node: LogEntry;
}
```

It guarantees that every edge contains exactly one `LogEntry` node. The type does not define cursors, page information, total counts, or error state. Those concerns must be modeled by the surrounding query or response contract rather than inferred from this interface.

The collection relationship can be represented as follows:

```mermaid
flowchart TD
    Result["Log Result"] --> Edges["LogEdge Collection"]
    Edges --> EdgeOne["LogEdge"]
    EdgeOne --> Node["LogEntry"]
```

## `LogFilters`

`LogFilters` represents available filter options rather than the user's current selection. All four properties are required arrays:

```typescript
interface LogFilters {
  toolTypes: string[];
  eventTypes: string[];
  severities: string[];
  organizations: { id: string; name: string }[];
}
```

### Available Filter Categories

- `toolTypes` — tool or integration categories that can be selected.
- `eventTypes` — event categories exposed by the log source.
- `severities` — severity values available to the UI.
- `organizations` — organization choices represented by stable `id` values and display `name` values.

An empty array is a valid representation of “no options available.” Because the interface models option availability, it does not indicate which options are currently active.

## `LogFilterInput`

`LogFilterInput` describes selected query criteria. Every field is optional, allowing callers to omit criteria that are not active.

| Field | Type | Meaning |
| --- | --- | --- |
| `severities` | `string[]` | Restricts results to selected severity values. |
| `toolTypes` | `string[]` | Restricts results to selected tool types. |
| `organizationIds` | `string[]` | Restricts results to selected organization identifiers. |
| `deviceId` | `string` | Restricts results to one device. |
| `userId` | `string[]` | Restricts results to selected user identifiers. |
| `timestampFrom` | `Instant` | Inclusive lower bound of the timestamp range. |
| `timestampTo` | `Instant` | Inclusive upper bound of the timestamp range. |

`Instant` is imported from the application's GraphQL scalar definitions. The timestamp fields therefore use the application's scalar contract instead of an unconstrained string type.

### Filter Construction Flow

```mermaid
flowchart TD
    Options["Available Options"] --> Available["LogFilters"]
    Controls["Filter Controls"] --> Selection["Selected Values"]
    Selection --> Input["LogFilterInput"]
    Input --> Query["Log Query"]
    Query --> Collection["LogEdge Collection"]
    Collection --> Records["LogEntry Records"]
```

The two filter interfaces should not be conflated:

- Use `LogFilters` when describing what the user can choose.
- Use `LogFilterInput` when describing what the retrieval layer should apply.

For example, an organization option is `{ id, name }` in `LogFilters`, but the query input carries only its identifier in `organizationIds`.

## End-To-End Data Flow

The following flow shows how the contracts fit together without assuming a particular transport implementation:

```mermaid
sequenceDiagram
    participant Page as Logs Page
    participant Controls as Filter Controls
    participant Query as Log Retrieval
    participant Data as Log Data
    Page->>Controls: Read available options
    Controls-->>Page: LogFilters
    Page->>Controls: Collect selected criteria
    Controls-->>Page: LogFilterInput
    Page->>Query: Request logs with optional input
    Query-->>Data: Return connection-shaped records
    Data-->>Page: LogEdge nodes containing LogEntry
    Page->>Page: Render summary, metadata, and device context
```

The source comments identify raw-POST log paths such as `use-logs.ts` and `use-log-details.ts` as readers of the `LogEntry` shape. The type keeps fields that those paths currently consume while leaving room for a later move to a generated or Relay-oriented shape.

## Component Interaction

`LogEntry` combines three kinds of information:

1. **Event identity and content** — ingestion day, summary, user, and device identifiers.
2. **Backend enrichment** — hostname, nickname, organization fields, and arbitrary metadata.
3. **Presentation-oriented enrichment** — the optional `PartialNamedDevice` object and inherited copyable details.

```mermaid
flowchart TD
    RawEvent["Raw Event Fields"] --> Entry["LogEntry"]
    DeviceFields["Device Backend Fields"] --> Entry
    OrganizationFields["Organization Fields"] --> Entry
    CopyContract["CopyableLogDetails"] --> Entry
    Entry --> ListView["Log List View"]
    Entry --> DetailView["Log Detail View"]
    Entry --> CopyAction["Copy Details Action"]
```

The type does not prescribe precedence rules between `hostname`, `nickname`, and `device`. A consuming view should define its fallback order explicitly and account for missing values.

## Usage Guidance

### Building A Query Input

Construct `LogFilterInput` with only active criteria. Leaving an inactive property undefined is different from inventing an empty or broad value at this type boundary.

```typescript
const input: LogFilterInput = {
  severities: selectedSeverities,
  organizationIds: selectedOrganizations.map((organization) => organization.id),
  timestampFrom: rangeStart,
  timestampTo: rangeEnd,
};
```

### Rendering Device Context

A renderer should consider all available context rather than assuming that the transformed device object is always present:

```typescript
const deviceLabel =
  entry.nickname ?? entry.hostname ?? entry.device?.name ?? entry.deviceId ?? 'Unknown device';
```

The exact presentation policy belongs to the consuming component. The type only guarantees the possible sources of information.

### Handling Metadata

Because metadata values are `unknown`, consumers should narrow values before formatting or displaying them. Avoid treating the record as a string map without checking nested objects, arrays, or null-like values.

## Design Constraints And Invariants

- `LogEntry.summary` and `LogEntry.ingestDay` are always present according to the interface.
- Every `LogEdge` must contain a `node` and that node must be a `LogEntry`.
- Available organization filters retain both a stable identifier and a display name.
- Query organization filtering uses `organizationIds`, not organization objects.
- Timestamp bounds are inclusive according to the source comment.
- `timestampFrom` and `timestampTo` use `Instant`, keeping timestamp handling aligned with the GraphQL scalar layer.
- The module does not guarantee pagination metadata, sorting, cursor values, validation, or transport response envelopes.
- The module does not constrain the internal shape of `metadata`.

## Extension And Maintenance Notes

When extending these contracts:

1. Preserve the distinction between raw backend fields and transformed presentation objects.
2. Keep optional fields optional unless every retrieval path can provide them.
3. Document whether a new nullable field distinguishes `null` from omission.
4. Use stable identifiers for query inputs and richer objects for UI option lists.
5. Add timestamp semantics whenever introducing a new range field.
6. Keep inherited copy-related fields in `CopyableLogDetails` rather than duplicating them here.

Changes to `LogEntry` can affect list rendering, detail rendering, copy actions, and any raw-POST retrieval path that reads the interface. Changes to `LogFilters` or `LogFilterInput` can affect both filter controls and query construction, so those changes should be reviewed as a pair when they represent a new filtering dimension.

## Summary

The Logs Page Types module is a compact contract layer for the logs page. `LogEntry` models enriched event data, `LogEdge` provides a connection-compatible wrapper, `LogFilters` models available choices, and `LogFilterInput` models optional selected criteria. Together they keep retrieval, filtering, device context, and presentation code aligned while leaving runtime behavior to the surrounding logs-page modules.

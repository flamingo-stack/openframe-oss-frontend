# Logs Model And Labels

The Logs Model And Labels module defines display-facing types and shared normalization rules used by the Features Logs presentation layer.

## Responsibilities

- `LogSourceLabels` describes normalized device and organization labels.
- `logSourceLabels` converts the persisted literal `null` sentinel used by legacy system events into `System` and an absent organization.
- `LOG_COLUMN_WIDTHS` centralizes the table widths used by loaded and loading rows.
- `LogsTableFilterOption` describes filter IDs, labels, and applied values.
- `LogsTableDateFilter` carries date ordering, range state, and the date-apply callback.
- Related types in `types.ts` define `UiLogEntry`, facets, column IDs, and severity mapping.

## Source Normalization

System audit records can contain the literal string `null` rather than an actual null value. The pure source-label helper maps only that exact lowercase literal:

- Device name `null` becomes `System`.
- Organization `null` becomes `undefined`.
- Other values are returned unchanged.

```mermaid
flowchart LR
    Input["Persisted source"] --> Check["Check literal null"]
    Check --> Device["System or original device"]
    Check --> Organization["Undefined or original organization"]
    Device --> Labels["LogSourceLabels"]
    Organization --> Labels
```

## Display Data Model

`UiLogEntry` is already formatted for display. It contains an ID, log ID, timestamp, status, source tool information, device and organization, and a description title with optional details. This keeps transport formatting outside the reusable table.

`LogStatusVariant` supports `success`, `warning`, `error`, `grey`, and `critical`. The severity helper maps `ERROR`, `WARNING`, `INFO`, and `CRITICAL` to the corresponding variants and uses `success` for unknown values.

`LogsTableFacets` supplies severity strings, tool types, and ready-made organization filter options. The caller owns organization wording.

## Layout Contract

`LOG_COLUMN_WIDTHS` is a readonly map shared by table columns and skeleton layouts:

| Column | Width |
| --- | --- |
| `logId` | `w-[200px]` |
| `status` | `w-[120px]` |
| `tool` | `w-[240px]` |
| `source` | `w-[120px]` |
| `description` | `flex-1` |
| `action` | `w-12 shrink-0 flex-none` |

Updating this map is preferred to duplicating width classes in individual consumers.

## Filter And Date Contracts

`LogsTableFilterOption` separates the stable option identifier, visible label, and query value. `LogsTableDateFilter` carries `asc` or `desc` ordering, the shared date-picker range, and an `onApply` callback. The model does not fetch, serialize, or persist dates; those decisions remain with the host.

```mermaid
flowchart TD
    Facets["LogsTableFacets"] --> FilterOptions["LogsTableFilterOption"]
    DatePicker["Shared Date Picker"] --> DateFilter["LogsTableDateFilter"]
    FilterOptions --> Table["Logs Table"]
    DateFilter --> Table
```

## Maintenance Guidance

Preserve the distinction between the literal `null` sentinel and actual absence, keep display values formatted before rendering, and retain readonly facet collections. Add severity mappings only for variants supported by the consuming UI. Change table dimensions in `LOG_COLUMN_WIDTHS` so loaded and skeleton layouts stay aligned.

## Source References

- [Log Source Labels](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/logs/log-source-labels.ts)
- [Logs Table Columns](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/logs/logs-table-columns.ts)
- [Logs Types](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/logs/types.ts)

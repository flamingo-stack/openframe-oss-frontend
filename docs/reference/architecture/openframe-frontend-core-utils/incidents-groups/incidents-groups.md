# Incidents Groups

## Overview

The Incidents Groups module defines the client-side contracts and transformations used by the grouped Incidents view. It turns Relay GraphQL fragments into stable display models, translates filter-sheet state into table filters, and preserves the distinction between opaque Relay identifiers and raw identifiers used by routes, queries, and mutations.

The module is implemented in the web application under `apps/web/src/app/(app)/incidents/groups/`. It is a focused utility layer rather than a complete page: list and detail views consume its fragments, types, and conversion functions.

## Responsibilities

The module has four closely related responsibilities:

- **Filter state:** Defines URL parameter schemas, filter options, responsive filter groups, and sortable-column behavior.
- **Grouped incident rows:** Reads the shared `InsightGroup` fields needed by the grouped list and maps them to `IncidentGroupRow`.
- **Incident details:** Extends a row with acknowledgement, automatic-resolution, and organization-image information through `IncidentGroup`.
- **Affected findings:** Reads the `Insight` members of a group, derives member state, formats thresholds, and resolves device or affected-entity presentation data through `IncidentGroupMember`.

## Architecture Overview

The module uses a ladder of Relay fragments. The base row fragment is shared by list and detail consumers. Optional fragments add fields only when the relevant backend capability is enabled, preventing unsupported fields from being included in every operation.

```mermaid
flowchart TD
    FilterState["URL and Filter State"] --> TableFilters["TanStack Column Filters"]
    GroupRowFragment["InsightGroup Row Fragment"] --> GroupRow["IncidentGroupRow"]
    AffectedFragment["Optional Affected Fragment"] --> GroupRow
    SourceFragment["Optional Source Fragment"] --> GroupRow
    GroupRow --> GroupDetails["IncidentGroup"]
    DetailsFragment["Acknowledgement and Organization Image Fields"] --> GroupDetails
    MemberFragment["Insight Member Fragment"] --> GroupMember["IncidentGroupMember"]
    MemberAffectedFragment["Optional Affected Entity Fragment"] --> GroupMember
    GroupRow --> GroupPage["Grouped Incident List and Detail Consumers"]
    GroupDetails --> GroupPage
    GroupMember --> AffectedView["Affected Findings and Resolve Consumers"]
```

## Data Flow

A grouped incident is represented by an `InsightGroup`. The shared row fragment reads identity, classification, lifecycle, detection, customer, and assignee fields. Conversion functions normalize nullable values and preserve identifiers in the form expected by downstream consumers.

```mermaid
sequenceDiagram
    participant Operation as "Relay Operation"
    participant Fragment as "Grouped Incident Fragments"
    participant Mapper as "Conversion Functions"
    participant View as "Incident Group Views"

    Operation->>Fragment: Fetch InsightGroup and Insight fields
    Fragment->>Mapper: Provide inline Relay fragment references
    Mapper->>Mapper: Normalize identifiers, nullable fields, and labels
    Mapper->>View: Return IncidentGroupRow, IncidentGroup, or IncidentGroupMember
    View->>View: Render list, details, affected findings, or resolve actions
```

## Filter and Sorting Model

### URL Parameter Schema

`GROUP_LIST_PARAMS` defines the grouped-list query state:

- `search` stores the search term and defaults to an empty string.
- `type`, `severity`, and `status` store shared incident funnel selections.
- `affectedType` and `source` are grouped-list-only filters.
- `organizationId` stores customer selections.
- `sortBy` identifies the selected sortable column.
- `sortDir` stores ascending or descending order and defaults to descending.

`GROUP_ONLY_FILTER_PARAMS` isolates filters that do not belong to the per-finding list. `NO_GROUP_ONLY_FILTERS` provides a type-checked reset value so adding a schema key without updating the reset object fails at compile time.

The grouped view uses `affected` as the column identifier for both affected-entity types and customer sections. The customer section is encoded with `filterSectionValue`, allowing the Affected column to carry both kinds of selection without losing their origin. `toColumnFilters` performs this encoding, while `fromColumnFilters` reverses it. `fromFilterGroups` adapts the narrow filter-sheet representation to the same `GroupFilters` model.

### Filter Options and Responsive Layout

The module derives options from the generated incident enums rather than duplicating enum values. `enumOptions` pairs each value with a display label supplied by the incident-label utilities. The available option sets are:

- Category from `InsightType`.
- Source from `InsightSource`.
- Severity from `InsightSeverity`.
- Affected entity type from `InsightAffectedType`.

`groupFilterSheetGroups` builds the responsive filter sheet. Source and affected filters are conditional, customer choices appear only when affected filtering is enabled and options exist, and the status group is hidden when there is no meaningful status choice.

The search input accepts at most `MAX_GROUP_SEARCH_LENGTH`, which is 100 characters. The module treats an overlong search as invalid for the entire grouped list rather than silently truncating it.

### Sorting Behavior

`groupSortField` maps the URL state to the server sort field. The Affected column maps to `AFFECTED_COUNT` only when the affected capability is enabled and `sortBy` is `affected`; all other cases use `DETECTED_AT`.

`groupSortClick` implements the header interaction contract:

- Clicking the already sorted column toggles its direction.
- Clicking Affected selects `affected` and starts descending.
- Clicking Detected clears `sortBy` and starts descending, which corresponds to newest first.

This fallback is deliberate: a backend that does not support the affected sort must not receive an unsupported sort request.

## Grouped Incident Data Model

### `IncidentGroupRow`

`IncidentGroupRow` is the base display model for one incident group. It contains:

- Opaque `id` for the details route and group mutations.
- Raw `insightGroupId` for insight filtering, audit data, and reports.
- Title, check key, type, severity, and status.
- Snooze and acknowledgement deadlines.
- Detection timestamps and device count.
- Raw organization ID and a safe organization name fallback.
- Optional assignee information.
- Optional affected-entity summary and source information.

The conversion keeps unknown enum values in the returned model, allowing the UI to show their raw values rather than dropping them. If an assignee ID exists but the user no longer resolves, `toAssignee` returns a deleted-user presentation using `DELETED_EMPLOYEE_LABEL`.

`IncidentAffected` contains the first affected entity and the total count. `moreAffectedCount` calculates the number represented by a compact `+N` indicator, returning zero when there is no first entity or when it is the only entity.

### Optional Row Fields

The grouped list can request additional data through separate inline fragments:

- `insightGroupRowFields_affected` supplies `affectedCount` and `firstAffected`.
- `insightGroupRowFields_source` supplies the incident source.

These fields are intentionally not part of the shared row fragment. The comments in the implementation document a compatibility constraint: older backends reject an entire GraphQL document when they do not recognize these fields. Consumers therefore spread the optional fragments only for operations that require the corresponding capability.

## Detail Model

`IncidentGroup` extends `IncidentGroupRow` with:

- `acknowledgedAt`.
- `acknowledgedByName`.
- `autoResolvedAt`.
- An optional full organization image URL.

`toIncidentGroup` reads the row and detail fragments together. It normalizes missing timestamps and names to `null`, and uses `getFullImageUrl` with the stored image URL and hash so organization artwork is ready for display.

The detail fragment also follows the capability boundary used by the row model: it spreads the shared row fields and asks only for detail-specific state and organization image data.

## Affected Group Members

### `IncidentGroupMember`

An `IncidentGroupMember` represents one `Insight` belonging to an incident group. It is used by the Affected table, the resolve dialog's device list, and the details panel.

The model includes:

- Opaque `id` and raw `insightId` values.
- Finding status and a normalized member state.
- Cleared and joined timestamps.
- Raw machine ID, resolved-device availability, display name, and device type.
- The threshold and scope against which the finding was evaluated.
- An optional affected entity when the operation requested `incident-affected`.

`memberState` translates generated insight statuses as follows:

| Insight status | Finding condition | Member state |
|---|---|---|
| New, acknowledged, or snoozed | Not cleared | Open |
| New, acknowledged, or snoozed | Cleared | Cleared |
| Resolved | Any | Resolved |
| Archived | Any | Archived |
| Unknown | Any | Null |

`isOpenMember` treats both Open and Cleared as open work. This reflects the API behavior described by the implementation: a cleared finding can still be waiting for its clean runs before the incident is considered resolved.

### Device and Entity Presentation

`isDeviceMember` identifies a device member when no affected entity was requested or when the entity type is `DEVICE`. `memberDeviceId` returns a routeable device identifier only for device members whose machine still resolves. Retired or unresolved devices return `null` so consumers do not create broken links.

`memberName` uses the standard `getDeviceName` result for devices and falls back to the machine ID. For non-device entities it uses the affected entity name, or `EMPTY_VALUE` when the API has no name.

### Threshold Presentation

`thresholdOf` converts the stored threshold parameters into display text and scope information:

- Missing thresholds produce `null` for both values, representing findings recorded before thresholds were retained.
- An empty threshold list produces `NO_THRESHOLD_LABEL`.
- One or more thresholds are formatted with `formatThreshold` and combined with `joinThresholds`.
- Distinct threshold scopes are deduplicated and joined, such as a tag-specific scope and a default device scope.

The result separates the measured threshold from where it applies, allowing the UI to show values such as `Below 10%` alongside `Tag · kiosk`.

## Relay Fragment Boundaries

The fragments form three capability tiers:

1. **Shared row tier:** `insightGroupRowFields_insightGroup` is safe for every grouped incident operation.
2. **Optional row tier:** affected and source fragments are requested only by operations that support those fields.
3. **Detail and member tiers:** detail fields enrich a group, while member fields describe its individual findings. Affected entity fields are optional on members for the same compatibility reason.

This arrangement keeps common queries portable across backend versions while allowing newer screens to opt into affected-entity and source data.

## Component Reference

| File | Primary responsibilities | Core components |
|---|---|---|
| `incident-groups-filters.ts` | URL schema, filter conversion, filter options, and sorting | `GroupSortParams` plus related filter and sorting functions |
| `insight-group-row-fields.ts` | Shared group row fragment and row mapping | `IncidentAffected`, `IncidentGroupRow` |
| `insight-group-fields.ts` | Detail fragment and detail mapping | `IncidentGroup` |
| `insight-group-member-fields.ts` | Finding-member fragment, state derivation, device/entity presentation, and threshold formatting | `IncidentGroupMember` |

## Invariants for Maintainers

- Keep opaque Relay IDs and raw database IDs distinct. Routes and mutations do not consistently accept the same representation.
- Preserve optional fragment boundaries when adding fields that may not exist on older backends.
- When adding a grouped-list URL parameter, update the schema and any reset object that is keyed to it.
- Keep filter conversion reversible: values encoded into the Affected column must be recoverable by `fromColumnFilters`.
- Treat unknown enum values as data that can still be rendered, not as invalid records.
- Do not link unresolved devices. A missing machine relation is an expected state for retired devices.
- Keep member state semantics aligned with the finding status and `cleared` flag; Cleared is still actionable until resolution completes.

## Runtime Dependencies

The module consumes shared functionality from the OpenFrame frontend core package for UI filter primitives and device-name presentation. It also relies on application utilities for Relay IDs, image URL construction, empty-value presentation, incident labels, user summaries, and monitoring threshold labels. The generated GraphQL schema enums and Relay types provide the runtime classification and fragment contracts.

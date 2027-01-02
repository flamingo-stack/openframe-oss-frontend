# Incidents Utils

## Purpose

The Incidents Utils module provides the typed normalization boundary between Relay `Insight` fragments and the incident list and detail views. It converts opaque GraphQL nodes into stable, view-oriented records, preserves identifiers in the form required by routes and mutations, resolves device and organization display data, and exposes the server-defined incident status transition table.

The module is intentionally small and focused. It contains two TypeScript files:

- `apps/web/src/app/(app)/incidents/utils/incident-transform.ts` defines `IncidentRow`, `Incident`, the row and detail mappers, and transition-table helpers.
- `apps/web/src/app/(app)/incidents/utils/insight-row-fields.ts` defines the narrow list fragment and the `IncidentUser` mapper.

## Architectural Role

Incidents Utils sits between Relay data loading and incident presentation. Relay fragments select the data needed by either the table or the detail page. The transformation functions then flatten those fragments into application records that can be consumed without knowing Relay's generated reference types.

```mermaid
flowchart LR
    Relay["Relay Insight Fragments"] --> RowFields["insightRowFields Fragment"]
    Relay --> DetailFields["insightFields Fragment"]
    RowFields --> RowMapper["toIncidentRow"]
    DetailFields --> DetailMapper["toIncident"]
    RowMapper --> Table["Incident Table"]
    DetailMapper --> Detail["Incident Detail Page"]
    TransitionData["insightStatusTransitions"] --> TransitionMapper["toTransitionTable"]
    TransitionMapper --> Actions["Status Actions"]
```

## Responsibilities

### List Record Normalization

`toIncidentRow` transforms an inline `Insight` fragment into an `IncidentRow`. The resulting object contains only the data needed to render and operate an incident-table row:

- `id` retains the Relay global identifier.
- `insightId` is the stored identifier produced by `rawIdOf`. This is the identifier used by incident resolvers and Mingo context references.
- `insightGroupId` is nullable because an incident may not belong to an insight group.
- `title`, `type`, `severity`, `status`, `snoozedUntil`, and `detectedAt` preserve the incident's core finding and lifecycle data.
- `machineId` and `organizationId` retain raw domain identifiers rather than opaque Relay node handles.
- `deviceName` uses the resolved device display name and falls back to `machineId` when no display name is available.
- `hasDevice` records whether the related machine resolved successfully.
- `deviceType` is nullable when the machine is missing.
- `organizationName` falls back to an empty string when the organization relation is absent.
- `assignee` is normalized through `toIncidentUser` when `assigneeId` is present.

The mapper deliberately does not select or transform the incident description or osquery evidence. Those fields can be large and are detail-page concerns.

### Detail Record Normalization

`toIncident` builds an `Incident` by extending the row shape returned by `toIncidentRow`. It adds:

- `description`, normalized to `string | null`.
- `interval`, the detecting-query interval in seconds, normalized to `number | null`.
- `queryResult`, an array of display-safe evidence rows or `null` when evidence was not stored.
- `organizationImageUrl`, produced by `getFullImageUrl` from the organization's image URL and hash.

Using `toIncidentRow` as the base keeps list and detail views consistent for identifiers, device labels, organization labels, assignee data, severity, and status.

### Evidence Cell Normalization

`toQueryResultRow` converts an unknown osquery result value into the `QueryResultRow` shape expected by the report table:

- Primitive strings and numbers remain unchanged.
- `null` cells remain `null`.
- Objects, arrays, booleans, and other nested values are serialized with `JSON.stringify` so the UI does not render nested data as `[object Object]`.
- A non-object top-level value is represented by a `value` cell containing its string form.

This is a presentation safeguard around the GraphQL `[JSON!]` evidence payload. It allows the report table to display arbitrary query columns without assuming a fixed schema.

### Assignee Normalization

`toIncidentUser` creates the narrow `IncidentUser` record used by incident rows. It combines a raw user identifier with the generated user-summary fragment:

- `id` remains the raw `User.id` used by assignment mutations and ownership checks.
- `name` and `avatarUrl` come from `toUserSummary`.
- `deleted` is preserved from the user summary.
- An unresolved user reference is represented with `DELETED_EMPLOYEE_LABEL` and `deleted: true` rather than exposing an opaque Relay identifier.

This behavior covers deleted accounts and records whose user relation can no longer be resolved.

### Status Transition Lookup

`toTransitionTable` converts the server's `insightStatusTransitions` list into a read-only lookup keyed by the source status. Each destination list is filtered through `knownValues(InsightStatus, entry.to)`, so only statuses understood by the current build are offered as actions.

`transitionsFrom` is the safe lookup function. It returns the allowed destination statuses for a source status and an empty list when the server has no entry for that status.

```mermaid
flowchart TD
    StatusList["Server Transition Entries"] --> TransitionMapper["toTransitionTable"]
    TransitionMapper --> KnownValues["Filter to Known InsightStatus Values"]
    KnownValues --> TransitionTable["Readonly Transition Table"]
    TransitionTable --> Lookup["transitionsFrom"]
    Lookup --> ActionMenu["Available Status Actions"]
```

## Data Contracts

### IncidentRow

`IncidentRow` is the shared table and detail foundation. Its identifier fields have different purposes and should not be interchanged:

| Field | Meaning | Typical consumer |
| --- | --- | --- |
| `id` | Relay global handle | Relay identity and fragment references |
| `insightId` | Stored insight identifier | Insight resolver and Mingo context links |
| `machineId` | Raw machine identifier | Device route and filters |
| `organizationId` | Raw organization identifier | Customer route and filters |
| `assignee.id` | Raw user identifier | Assignment mutation and ownership checks |

The distinction between Relay handles and stored IDs is a central contract of this module. Routes and mutations generally require raw domain identifiers, while Relay operations require the opaque node handle.

### Incident

`Incident` extends `IncidentRow`, ensuring that detail pages receive the same normalized row data plus detail-only payload. The `queryResult` field is nullable to support incidents recorded before evidence retention was introduced.

### IncidentUser

`IncidentUser` is intentionally narrower than the full user model. It contains only the raw identifier, display name, optional avatar URL, and deletion state required by incident presentation and assignment behavior.

## Processing Flows

### Incident Table Flow

```mermaid
sequenceDiagram
    participant Relay as "Relay Store"
    participant Fragment as "insightRowFields Fragment"
    participant Mapper as "toIncidentRow"
    participant UI as "Incident Table"

    Relay->>Fragment: Read inline Insight data
    Fragment->>Mapper: Provide row fragment reference
    Mapper->>Mapper: Resolve machine and organization display values
    Mapper->>Mapper: Normalize assignee and identifiers
    Mapper->>UI: Return IncidentRow
```

### Incident Detail Flow

```mermaid
sequenceDiagram
    participant Relay as "Relay Store"
    participant Mapper as "toIncident"
    participant Evidence as "toQueryResultRow"
    participant UI as "Incident Detail Page"

    Relay->>Mapper: Read insightFields fragment
    Mapper->>Mapper: Build shared IncidentRow
    Mapper->>Evidence: Normalize each query result row
    Evidence->>Mapper: Return display-safe QueryResultRow
    Mapper->>UI: Return Incident with detail payload
```

## Dependency Boundaries

The module depends on the following application and library contracts:

- Relay's `readInlineData` reads the `@inline` row fragment and detail fragment references.
- Generated GraphQL types provide the fragment reference and data shapes.
- `getDeviceName` supplies the preferred machine label.
- `QueryResultRow` defines the report-table cell contract.
- `InsightStatus` defines status values known by the current frontend build.
- `knownValues` filters future or unknown enum values safely.
- `getFullImageUrl` resolves an organization's image URL and hash into a usable image URL.
- `rawIdOf` converts the Relay global handle into the stored insight identifier.
- `toUserSummary` supplies user display information and deletion state.
- `DELETED_EMPLOYEE_LABEL` provides consistent copy for an unresolved assignee.

The imported `getDeviceName`, `QueryResultRow`, and user-summary helpers are supplied by the frontend core libraries or shared application code. Incidents Utils consumes those contracts; it does not own device, user, image, or report-table behavior.

## Design Invariants

1. **List payloads stay narrow.** The row fragment excludes `description` and `queryResult` so incident tables do not fetch detail-only evidence.
2. **Raw IDs are preserved.** Machine, organization, assignee, and insight stored IDs remain available for routes, filters, mutations, and Mingo references.
3. **Missing relations are explicit.** Missing devices, organizations, and assignees become safe flags, empty labels, or deleted-user representations rather than runtime failures.
4. **Unknown statuses remain visible but inert in rows.** The row type preserves the generated status union, including future values, while transition actions expose only statuses known to this build.
5. **Evidence is display-safe.** Nested JSON is serialized before it reaches a table cell.
6. **Detail normalization reuses row normalization.** Shared fields cannot drift between list and detail views because `toIncident` delegates to `toIncidentRow`.

## Operational Considerations

- When adding a field used by the incident table, add it to `insightRowFieldsFragment`, the generated fragment type, `IncidentRow`, and `toIncidentRow` together.
- When adding detail-only data, keep it in the detail fragment and `Incident`; do not expand the row fragment with large payloads.
- Treat `machineId`, `organizationId`, `assigneeId`, and `rawIdOf(node.id)` as distinct identifier contracts. Verify the receiving route or mutation before changing which value is passed.
- Preserve the fallback behavior for missing machines and organizations so seed data, retired devices, and partially resolved records remain renderable.
- Update transition handling with the server contract and `InsightStatus` enum. Unknown server values should remain unavailable as actions rather than being guessed or relabeled.

## Source Map

| Area | Source |
| --- | --- |
| Incident and detail mapping | `apps/web/src/app/(app)/incidents/utils/incident-transform.ts` |
| List fragment and assignee mapping | `apps/web/src/app/(app)/incidents/utils/insight-row-fields.ts` |
| Generated insight fragment contracts | `apps/web/src/__generated__/insightFields_insight.graphql.ts` and related generated files |
| Incident status enum | `apps/web/src/generated/schema-enums` |

## Summary

Incidents Utils is the incident domain's presentation adapter. It keeps Relay-specific references at the loading boundary, exposes raw identifiers where the rest of the application needs them, provides consistent list and detail records, handles missing related data, formats arbitrary osquery evidence safely, and turns server transition metadata into a guarded action lookup.
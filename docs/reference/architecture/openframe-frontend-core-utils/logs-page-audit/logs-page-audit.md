# Logs Page Audit

## Purpose

The Logs Page Audit module provides the searchable, filterable audit-event experience used by the Logs page and by scoped activity surfaces. It converts audit events returned by the GraphQL API into a paginated table, preserves list state in URL parameters, and exposes consistent labels for actors, targets, customers, outcomes, and event metadata.

The module supports two related modes:

- **Whole audit log:** lists chain-starting events by default, with search and filters able to reveal child events.
- **Scoped audit list:** embeds the same table on a device Activity tab, remote-session recording, or incident Timeline with a fixed backend filter and a reduced set of visible columns.

The implementation is located under `apps/web/src/app/(app)/logs-page/audit`. It uses Relay for GraphQL reads, shared OpenFrame data-table primitives for rendering, and local audit utilities for URL state, presentation, pagination, and chain-aware behavior.

## Architecture Overview

```mermaid
flowchart TD
    UrlState["URL audit parameters"] --> QueryState["useAuditLogQuery"]
    QueryState --> List["AuditLogList"]
    List --> Facets["useAuditLogFacets"]
    List --> Table["AuditLogTable"]
    Facets --> Toolbar["AuditLogToolbar"]
    QueryState --> Toolbar
    Table --> GraphQL["Relay auditLogTableQuery"]
    GraphQL --> RowMapping["toAuditRow"]
    RowMapping --> TableColumns["auditLogColumns"]
    TableColumns --> LiveTable["Shared LiveTable"]
    Table --> Pagination["Cursor pagination"]
    Table --> Refresh["Auto refresh on whole log"]
    Table --> EventRoute["Audit event route"]
```

The page is intentionally layered:

1. `useAuditLogQuery` owns URL parsing, query variables, time anchoring, search debouncing, and cursor state.
2. `AuditLogList` composes the query state, toolbar, facet loading, responsive filter modal, and table.
3. `AuditLogTable` performs the Relay read and integrates cursor pagination, loading, retry, stale-cursor recovery, and refresh.
4. `auditLogColumns` turns normalized rows into table cells and filter metadata.
5. The `lib` files define the domain model and pure presentation rules shared by the list and related audit-event views.

## Module Boundaries

### Component Layer

The component layer is responsible for interaction and rendering:

- `audit-log-list.tsx` composes the complete list experience and exposes a refresh ref.
- `audit-log-table.tsx` reads pages from GraphQL and renders the shared live table.
- `audit-log-columns.tsx` defines visible, hidden, filterable, and explanatory columns.
- `audit-log-toolbar.tsx` renders search, chips, the responsive filter-sheet trigger, and the time control.
- `audit-time-select.tsx` provides preset and custom time-window selection.
- `use-audit-log-query.ts` and `use-audit-log-facets.ts` are stateful hooks that connect URL state and facet reads to the view.

### Domain And Presentation Layer

The library layer contains pure types and transformations:

- `audit-filters.ts` defines URL keys, time windows, selections, facet requests, chips, and GraphQL filters.
- `audit-row.ts` maps Relay fragment data into table-ready rows and remembers labels for selected values.
- `audit-actor.ts` derives the accountable actor display and outcome labels.
- `audit-chain.ts` defines chain traversal, block pagination, outcome tabs, and remote-session boundaries.
- `audit-changes.ts` converts stored change JSON into before-and-after rows and explains empty changes.
- `audit-event-fields.ts` defines event-page presentation, missing-event classification, chat links, and audit-list history behavior.
- `audit-place.ts` describes fixed filters and column sets for embedded audit lists.

## Core Data Flow

```mermaid
sequenceDiagram
    participant Viewer
    participant List as "AuditLogList"
    participant Query as "useAuditLogQuery"
    participant Relay as "Relay GraphQL"
    participant API as "Audit API"
    participant Table as "AuditLogTable"

    Viewer->>List: Open audit log
    List->>Query: Read URL state
    Query->>Table: Provide deferred query and pager
    Table->>Relay: Request audit events and tenant name
    Relay->>API: auditEvents filter, search, first, after
    API-->>Relay: Event edges and page info
    Relay-->>Table: Page data
    Table->>Table: Map nodes with toAuditRow
    Table-->>Viewer: Render rows and pagination
    Viewer->>List: Open a facet
    List->>Relay: Request selected facet lists
    Relay->>API: auditEventFilters without topLevelOnly
    API-->>Relay: Options and counts
    Relay-->>List: Render facet options
```

## Audit List Composition

### `AuditLogList`

`AuditLogList` is the public composition component. It accepts an optional `place` describing a scoped list, an optional header, and a `scoped` loading gate.

Its responsibilities are:

- Create query state with `useAuditLogQuery(place)`.
- Derive the columns shown for the whole log or the current place.
- Build lazy facet controls for every shown filter column.
- Remember labels observed in event rows so selected values remain readable even when a later facet response omits them.
- Render the toolbar unless the place disables it.
- Render the chain-starters-only explanation on the whole log.
- Keep filter controls usable when a table read fails by placing the error boundary around the table only.
- Expose `refresh()` through `AuditLogListRef`; scoped lists intentionally do not refresh automatically.

The list uses a 20-event page size and keeps the table mounted when a place is configured to hide itself after an initially empty, un narrowed read. This allows a later refresh or state change to reveal the table again.

### `AuditLogTable`

`AuditLogTable` owns the server-backed table lifecycle:

- Runs `auditLogTableQuery` with the current filter, search, page size, and cursor.
- Requests `tenantInfo.name` so events with no customer can display the tenant's organization name.
- Uses `StaleCursorBoundary` to drop a cursor and return to the first page when the server rejects it.
- Uses `LoadingSuspense` and a loading-scope table so the loading form has the same layout as the loaded table.
- Uses `usePagedTable` for forward cursor pagination and whole-log auto-refresh.
- Uses `useDeferredQuery` indirectly through the query hook so existing rows remain visible but dimmed while a new query is pending.
- Converts Relay nodes with `toAuditRow` and reports the page's labels back to the list.
- Opens `routes.logs.auditEvent(eventId)` when a row has an event ID.

The whole audit log auto-refreshes according to the shared paged-table configuration. A scoped place has no automatic refresh or refresh picker because it represents a bounded object such as a device or remote session.

### `AuditLogColumns`

`auditLogColumns` defines the table contract. The default visible columns are:

| Column | Behavior |
| --- | --- |
| Time | Formats `occurredAt`; always visible and not sortable. |
| Actor | Shows an actor-type icon, accountable name, and optional secondary attribution. |
| Action | Shows the action label and warning or child-event marks. |
| Target | Shows the target's current or historical name, then its ID. |
| Customer | Shows the current organization name, historical organization name, or tenant name for no-customer events. |
| Outcome | Shows a success, failure, or refusal tag, while preserving unknown backend codes in grey. |

The gear menu can reveal eight additional columns: Actor type, Email, Device, IP address, Tool, Action code, Request ID, and Event ID. Their default-hidden state is part of `DataTableSettings` under the `audit-log` storage key. The whole log provides this gear configuration; scoped places do not.

Column filters are lazy. Opening a funnel requests its values and counts. Action and Customer funnels also provide option search. The outcome funnel opens toward the bottom end so its menu remains usable at the table edge.

## URL State And Query Construction

### Audit URL Schema

All audit-list parameters use the `audit` prefix so the Logs page can keep audit state separate from other tabs. The schema contains:

- `auditSearch`
- `auditActor`
- `auditAction`
- `auditTarget`
- `auditCustomer`
- `auditOutcome`
- `auditTime`
- `auditFrom`
- `auditTo`
- Cursor keys used by the shared pager

Search is trimmed and capped at 200 characters before it reaches the API. Search updates are debounced by 300 milliseconds. Filter changes, time changes, chip removal, Clear All, and Refresh reset the cursor to the first page.

### Time Windows

The default is the last 92 days, matching the audit retention window. The supported choices are the last 24 hours, 7 days, 30 days, 92 days, and a custom range. Custom dates are limited to the last 92 days and include the selected local days through the corresponding instant boundary.

A time preset uses an anchored timestamp. The anchor moves when the viewer changes the query or refreshes, but not on every render. This prevents the same visible query from silently changing its `occurredFrom` value while the user is viewing it.

### Chain Starter Semantics

The whole log sets `topLevelOnly: true` when there is no search and no non-time facet selection. This keeps the default view focused on actions that started chains. Any search or actor, action, target, customer, or outcome selection removes that restriction so matching child events can be found.

Facet counts deliberately omit `topLevelOnly`. Actions that occur only as child events must still be offered in the facet menu, and selecting one must produce counts consistent with the resulting list.

### Selection Logic

Within one funnel, selected values are combined as alternatives. Across different funnels, selections are combined as narrowing conditions. Customer selections have a special `NO_CUSTOMER` value that maps to `withoutOrganization: true`; organization IDs remain in `organizationIds`.

## Lazy Facets

`useAuditLogFacets` uses a non-suspending Relay query and requests only the lists needed by an opened funnel. The query uses GraphQL include flags for actor types, actions, target types, organizations, and outcomes.

Multiple funnels opened in the same interaction pass are coalesced into one request. The facet request uses the current list filter and search, but removes `topLevelOnly`. Returned values include labels and counts. Selected values are reinserted with a zero count when a later response does not contain them, preventing an active chip from disappearing from the control.

The Customer funnel adds a synthetic option for events without an organization. Its label is the tenant name followed by `(no customer)` when the tenant name is available, or `No customer` otherwise.

## Responsive Interaction Model

On wide layouts, filters are exposed through column-header funnels. On narrow layouts, the toolbar displays a filter button that opens `FilterModal`. Both surfaces use the same facet loader, option labels, counts, and current selections. Applying the modal writes every shown column's values through `changeSelections`.

The toolbar's `TagSearchInput` combines:

- Free-text search.
- A Time chip when a non-default time window is active.
- One chip per selected funnel.
- Clear All when search, time, or any funnel narrows the list.

## Row Normalization And Presentation

### Actor Display

`auditActorDisplay` creates the accountable actor text from the event's actor type and historical fields. Important cases include:

- Mingo: the person represented by the event, followed by `via Mingo`.
- Fae: the person or device represented by the event, followed by `via Fae`.
- API key: the owner followed by `via API key`, or the key name when no owner is stored.
- End user and device: the actor name or device label.
- OpenFrame staff: the staff name with a staff attribution.
- System: the schedule or job, with remote-access starts attributed to the requesting person.
- Tool account and user: the stored name, then email.

The device label prefers the current display name, then current hostname, then the historical device name. This allows deleted devices to remain understandable.

### Unknown Backend Values

The backend may deploy new actor types or outcome codes before the frontend. `toAuditRow` preserves the raw code in `actorTypeCode` or `outcomeCode`. Known values receive localized presentation and icons or colored tags; unknown values remain readable instead of being discarded.

### Row Marks And Empty Values

A row receives a child mark when `parentEventId` is present. It receives a failure mark when `hasFailures` indicates that something it started failed or was refused. Missing text is rendered with the shared `EMPTY_VALUE` convention where the cell is loaded, while loading placeholders render empty cells and retain the table geometry.

## Scoped Audit Places

`AuditListPlace` carries a fixed filter, visible funnel columns, toolbar behavior, and empty-state behavior. The current pure builders are:

| Place | Fixed scope | Visible funnels | Toolbar |
| --- | --- | --- | --- |
| Device Activity | Events done to or from one device, including bulk-run results | Actor, Action, Target, Outcome | Yes |
| Remote Session Audit Log | Events belonging to one remote session | Actor, Action, Outcome | No |
| Incident Timeline | Events targeted at one incident group | Actor, Action, Outcome | No |

A place always removes `topLevelOnly`, so all events for the scoped object are listed, including child events. Funnel selections for columns not shown by the place are ignored. A device Activity list uses a device-specific search placeholder and keeps the table visible even when empty. A remote session can be hidden when empty, except when its age requires the retention explanation to remain visible.

## Chain And Event Details Support

Although the current module is the audit list, its library contracts support the related audit-event experience.

### Chain Traversal

`audit-chain.ts` models a chain from its root to the open event. It:

- Walks ancestors nearest-first and stops at a missing parent, a cycle, or the maximum depth of 10.
- Distinguishes a chain member from a root read and an unreachable parent.
- Produces the root-to-open path.
- Identifies whether the path is cut because the root is unavailable.
- Chooses a single nested row or a block based on child count.
- Uses five rows for the initial block page and adds 20 rows for each Show More action.
- Produces All, Success, Failure, and Refused tabs with counts.
- Separates events belonging to a remote session from the surrounding chain.

A path row missing from a loaded block page is appended as a pinned row so the currently opened event remains visible.

### Changes And Outcomes

`auditChangeRows` accepts the backend's change object or an older string-encoded form. It produces one row per changed field, omits equal before-and-after values, preserves stored order, and serializes nested values compactly. `auditNoChangesNote` explains why no changes appear for refused or failed actions, creates, deletes, or actions with no recorded field changes.

`auditOutcomeAlert` creates an error alert for failures and a warning alert for refusals. Failure text indicates that a retry may succeed; refusal text indicates that a retry will not change the decision. Success has no alert.

### Event Links And History

AI dialog events can produce an Open Chat link. Fae and end-user events route to the ticket conversation, while other dialog events route to Mingo. `stepsBackToAuditList` walks browser history through event pages and recognizes the Logs audit tab, device Activity, recording audit section, and incident Timeline as valid return destinations.

Missing event errors are classified as archived or not found using GraphQL error extension codes. Other errors remain read failures rather than being mislabeled as missing data.

## Dependency Relationships

```mermaid
flowchart LR
    AuditModule["Logs Page Audit"] --> OpenFrameCore["OpenFrame frontend core"]
    AuditModule --> RelayRuntime["React Relay runtime"]
    AuditModule --> GraphQLSchema["Generated audit GraphQL types"]
    AuditModule --> SharedTable["Shared DataTable and LiveTable"]
    AuditModule --> Routes["Application route helpers"]
    AuditModule --> AuditEventSurface["Audit event surface"]
    AuditModule --> ScopedSurfaces["Device, session, and incident surfaces"]
```

The repository consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library. In this module, that dependency supplies UI controls, table primitives, icons, loading boundaries, cursor-pager hooks, URL helpers, and shared utilities. The module also consumes generated Relay artifacts and schema enums produced from the application's GraphQL schema.

## Loading, Error, And Refresh Behavior

- **Initial loading:** the loading scope draws the table shell, columns, filter controls, and pager without issuing the live query.
- **Query transition:** deferred query state keeps the prior rows visible while the next request is pending.
- **Facet loading:** only the opened facet displays loading options; the rest of the list remains interactive.
- **Table failure:** the content error boundary surrounds the table, so search and filters remain available for a retry or a changed query.
- **Stale cursor:** a rejected cursor is dropped and the first page is read again.
- **Empty unfiltered log:** the whole list displays `No events yet`.
- **Empty narrowed result:** the table offers Clear filters.
- **Auto-refresh:** the whole audit log refreshes the first page; scoped places do not.

## Invariants And Maintenance Notes

1. Keep the `audit` URL prefix isolated from other Logs tabs.
2. Preserve the 200-character search limit because the backend rejects longer values.
3. Keep the time anchor stable between query changes so the displayed range and request variables agree.
4. Do not add `topLevelOnly` to facet requests; child-only actions must remain discoverable.
5. Preserve unknown actor and outcome codes in the row model for forward compatibility.
6. Keep scoped places free of `topLevelOnly` so their object histories are complete.
7. Treat historical names as first-class audit data because devices, customers, and actors can be renamed or deleted later.
8. Keep row navigation based on the stored `eventId`, not only the Relay node ID.
9. When adding a new audit-list place, update the recognized list-page history rules in `audit-event-fields.ts` so event-page Back behavior remains correct.
10. When adding a new actor type, update labels, icons, normalization, and any exhaustive enum handling together.

## Source Map

| Concern | Source file |
| --- | --- |
| List composition | `apps/web/src/app/(app)/logs-page/audit/components/audit-log-list.tsx` |
| GraphQL table read | `apps/web/src/app/(app)/logs-page/audit/components/audit-log-table.tsx` |
| Column definitions | `apps/web/src/app/(app)/logs-page/audit/components/audit-log-columns.tsx` |
| Toolbar | `apps/web/src/app/(app)/logs-page/audit/components/audit-log-toolbar.tsx` |
| Time control | `apps/web/src/app/(app)/logs-page/audit/components/audit-time-select.tsx` |
| Facet loading | `apps/web/src/app/(app)/logs-page/audit/components/use-audit-log-facets.ts` |
| URL and query state | `apps/web/src/app/(app)/logs-page/audit/components/use-audit-log-query.ts` |
| Actor and outcome presentation | `apps/web/src/app/(app)/logs-page/audit/lib/audit-actor.ts` |
| Chain rules | `apps/web/src/app/(app)/logs-page/audit/lib/audit-chain.ts` |
| Change presentation | `apps/web/src/app/(app)/logs-page/audit/lib/audit-changes.ts` |
| Event-page fields and navigation | `apps/web/src/app/(app)/logs-page/audit/lib/audit-event-fields.ts` |
| Filters and URL schema | `apps/web/src/app/(app)/logs-page/audit/lib/audit-filters.ts` |
| Scoped places | `apps/web/src/app/(app)/logs-page/audit/lib/audit-place.ts` |
| Relay row mapping | `apps/web/src/app/(app)/logs-page/audit/lib/audit-row.ts` |

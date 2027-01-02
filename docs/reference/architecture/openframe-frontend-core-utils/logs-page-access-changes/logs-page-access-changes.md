# Logs Page Access Changes

## Purpose

The Logs Page Access Changes module renders the **Logs › Access changes** view. It presents a tenant-wide or customer-filtered, newest-first record of changes to a person's identity and device relationship. Each row explains when the change occurred, what happened, who caused it, which person and customers were involved, and any action-specific details.

The module is a client-side React and Relay feature composed of three implementation units:

- `AccessChangesList` owns URL-backed filtering, cursor pagination, refresh behavior, loading boundaries, and the page-level error boundary.
- `AccessChangesTable` reads one GraphQL page, converts Relay records into display rows, and delegates table behavior to shared table infrastructure.
- `AccessChangeRow` defines the display contract for a row, including action labels, actor labels, details formatting, person links, and timestamp conversion.

The feature consumes the shared `@flamingo-stack/openframe-frontend-core` UI and hook packages, application-level table and error-boundary primitives, and the generated GraphQL schema types.

## Architecture Overview

```mermaid
flowchart TD
    Page["Logs Page"] --> List["AccessChangesList"]
    List --> Params["URL Parameters and Customer Filter"]
    List --> Pager["Cursor Pager"]
    List --> Boundary["Content Error Boundary"]
    Boundary --> Table["AccessChangesTable"]
    Table --> Stale["Stale Cursor Boundary"]
    Stale --> Loading["Loading Suspense"]
    Loading --> Query["Relay GraphQL Query"]
    Query --> API["accessChanges API"]
    Query --> Mapper["toAccessChangeRow"]
    Mapper --> Rows["AccessChangesRows"]
    Rows --> Live["LiveTable"]
    Live --> Person["Person Details Route"]
```

### Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `AccessChangesList` | Coordinates filter state, cursor state, deferred transitions, retry state, and refresh requests. |
| `AccessChangesTable` | Guards cursor validity and selects the loading, query, or table-rendering path. |
| `AccessChangesQuery` | Builds Relay variables, executes the `accessChanges` query, maps edges, and wires pagination controls. |
| `AccessChangesRows` | Creates the non-sorting data table, loading placeholders, empty states, row links, and refresh controls. |
| `AccessChangeRow` utilities | Translate backend enums and detail key-value pairs into stable user-facing row data. |

## Request and Rendering Flow

The list keeps the selected customer and cursor parameters in the URL. Changing the customer resets cursor pagination and pushes a new history entry. While a new customer or page is being read, the previous rows remain visible and are marked pending through deferred values.

```mermaid
sequenceDiagram
    participant User
    participant List as "AccessChangesList"
    participant Pager as "Cursor Pager"
    participant Relay as "Relay Store and Network"
    participant API as "GraphQL API"
    participant Table as "LiveTable"

    User->>List: Select customer or page action
    List->>Pager: Update customer or cursor state
    Pager-->>List: Return page variables
    List->>Relay: Read accessChanges with deferred variables
    Relay->>API: Query tenant or customer page
    API-->>Relay: Edges, totalCount, and pageInfo
    Relay-->>List: Return query data
    List->>Table: Map rows and render pending state
    Table-->>User: Display newest-first access changes
```

## URL State and Pagination

`AccessChangesList` uses the shared API-parameter and cursor-pager hooks with the access-changes parameter prefix and schema. The selected customer is represented as a single-item organization filter. An empty selection means the full tenant is queried.

The pager is forward-only and requests a fixed page size of 20 through `first` and `after`. The table passes the server's `pageInfo` into shared paged-table behavior, which supplies the footer controls and refetch callback.

Important state transitions are:

1. Selecting a customer writes the customer parameter and resets cursor keys.
2. Selecting a different page updates the cursor variables.
3. A customer change resets the pager through `resetOn`.
4. Refresh drops the current cursor and increments `refreshKey`, causing the first page to be read again.
5. A server-rejected cursor is handled by `StaleCursorBoundary`, which drops the cursor and returns the user to the first page.
6. Deferred customer and page variables keep the current table visible while the next result is loading.

```mermaid
flowchart LR
    Filter["Customer Filter"] --> URL["URL Customer Parameter"]
    URL --> Reset["Reset Cursor"]
    Reset --> First["First Page"]
    PageAction["Next or Previous Page"] --> Cursor["URL Cursor Parameter"]
    Cursor --> Request["Forward Page Request"]
    Request --> Result["GraphQL Page Result"]
    Result --> CursorCheck["Cursor Accepted"]
    CursorCheck -->|"yes"| Render["Render Rows"]
    CursorCheck -->|"no"| Drop["Drop Stale Cursor"]
    Drop --> First
```

## GraphQL Data Contract

The table query is named `accessChangesTableQuery` and reads the `accessChanges` connection with three variables:

- `organizationId`, an optional customer identifier.
- `first`, the requested page size.
- `after`, the optional cursor for the next page.

Each connection response contains:

- `totalCount`, used by the table summary and pagination presentation.
- `edges.node`, spread through the `accessChangeRow_change` inline fragment.
- `pageInfo.hasNextPage` and `pageInfo.hasPreviousPage`.
- `pageInfo.startCursor` and `pageInfo.endCursor`.

The row fragment reads the access-change identifier, timestamp, action, actor type, optional actor identity, optional person identity, historical person name, customer names, and action-specific detail pairs.

The query uses Relay's `store-and-network` policy. The retry key and refresh key are included in `fetchKey`, so a retry or explicit refresh reads the same logical page again without changing the URL contract.

## Loading, Error, and Empty States

The loading path is deliberately separated from the query path:

- `LoadingSuspense` provides the loading form and honors the page's `scoped` loading gate.
- When the loading scope is active, `AccessChangesRows` receives placeholder rows and does not issue a query.
- Placeholder rows use the configured page size, keeping the table shape stable while the page gate is unresolved.
- `ContentErrorBoundary` wraps only the table area. The customer filter remains usable after a failed read.
- The retry key from shared application infrastructure retries a failed read.
- An unfiltered empty result displays `No access changes yet`.
- A filtered empty result displays `No access changes at this customer` and offers `Show All Customers`.

The `scoped` prop therefore prevents data reads while the page-level access gate is unresolved, while the table still renders an appropriate loading form.

## Row Mapping and Presentation

`toAccessChangeRow` reads the Relay inline fragment and creates the table's `AccessChangeRow` model. This keeps GraphQL transport data separate from presentation concerns.

The resulting model contains:

- `id`, used as the stable table row identifier.
- `at`, an instant used by the time cell.
- `actionLabel`, the user-facing action name.
- `actorLabel`, the technician name or actor-type description.
- `personName`, including historical names when the person no longer exists.
- `personHref`, present only when the person still has an identity record.
- `customers`, a list of customer names.
- `details`, the action-specific detail sentence.

Rows link to the person's details route only when `personHref` is available. Device-owned changes, such as marking a device spare or shared, can have no person and instead identify the device in the details column.

## Supported Actions

The action-label map covers the following backend actions:

| Backend action | Display label |
| --- | --- |
| `PROFILE_CREATED` | Profile created |
| `DIRECTORY_ACCOUNT_LINKED` | Account linked |
| `DIRECTORY_ACCOUNT_UNLINKED` | Account unlinked |
| `CONTACT_ADDED` | Contact added |
| `PROFILE_UPDATED` | Profile updated |
| `CONTACT_REMOVED` | Contact removed |
| `ACCOUNT_MARKED_AS_PERSON` | Account moved to Users |
| `PROFILE_MARKED_NOT_A_PERSON` | Account moved to Left out |
| `POSSIBLE_DUPLICATE_DISMISSED` | Possible duplicate dismissed |
| `PROFILES_JOINED` | Profiles joined |
| `DEVICE_PRIMARY_USER_SET` | Primary user set |
| `DEVICE_PRIMARY_USER_CLEARED` | Primary user cleared |
| `DEVICE_SPARE_SET` | Device marked spare |
| `DEVICE_SHARED_SET` | Device marked shared |

Unknown future actions are not discarded. `accessChangeActionLabel` falls back to the backend action code, allowing newer server values to remain diagnosable until the frontend adds a dedicated label.

## Actor Presentation

The actor label follows the available data:

1. If an actor record exists, the display uses the actor's first and last name.
2. If no name is available, it falls back to the actor email.
3. If the actor record is absent, the actor type is presented as one of the known descriptions:
   - `SYNC`: Directory sync.
   - `MIGRATION`: Moved from the customer record.
   - `TECHNICIAN`: A technician.
4. An unknown actor type falls back to its backend code.

This reflects the API contract that synchronization and migration records do not carry a technician actor, while technician-originated records can identify the person who performed the change.

## Details Formatting Rules

The details formatter converts action-specific key-value pairs into compact table text. It preserves unknown detail keys for forward compatibility.

| Action family | Details behavior |
| --- | --- |
| Profile creation and account moved to Users | Shows the linked system and sign-in name when available. |
| Account linked | Shows the account and whether it was supported by a verified address, technician decision, or synchronization. |
| Account unlinked | Shows the account and whether it was removed by a technician or disappeared from the directory. |
| Contact added | Shows migration provenance when the actor type is migration. |
| Profile updated | Lists changed fields, translating display name, title, and customer identifiers into readable labels. |
| Possible duplicate dismissed | Names the other profile and lists duplicate-detection reasons. |
| Profiles joined | Names the folded profile and lists the matching reasons. |
| Primary user set | Identifies the device assigned to the person. |
| Primary user cleared | Identifies the device and states that it is now spare. |
| Device marked spare or shared | Identifies the device and describes its previous use when supplied. |
| Contact removed and account moved to Left out | No details line is shown. |
| Unknown action | Emits every detail pair as `key: value`, separated by a middle dot. |

The formatter uses the historical device name when available and falls back to the machine identifier. For unknown machine values it uses `A device`, ensuring that device actions remain understandable even when partial data is returned.

## Integration Boundaries

The module depends on several application and shared-library boundaries:

- Shared OpenFrame frontend-core UI supplies `DataTable`, `LiveTable` support, loading controls, and table primitives.
- Shared OpenFrame frontend-core hooks supply API parameter handling, cursor pagination, and cursor footer types.
- Relay supplies the GraphQL query, inline-fragment reading, lazy loading, and store-and-network behavior.
- Application shared components supply the content error boundary, retry key, stale-cursor handling, loading placeholders, and table layout scope.
- Application route utilities create links to a person's details page.
- Generated schema enums provide the action, actor-type, and machine-use values used by exhaustive presentation maps.
- User-profile presentation helpers provide linked-system names, duplicate reasons, and account-join reasons.

The repository consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library at the pinned preview version `0.0.1124`, and consumes `openframe_common` at `v0.0.77` plus `async_nats` at `0.53.1`. The access-changes view itself is driven through the Relay GraphQL boundary shown above; those Rust dependencies are part of the broader application runtime rather than direct row-rendering dependencies.

## Operational and Maintenance Notes

- Keep the URL parameter prefix and schema aligned with the pager reset keys; otherwise customer changes can leave stale cursors active.
- Preserve the `fetchKey` composition when changing refresh or retry behavior. Removing either key can make a retry appear to succeed while reusing stale Relay data.
- Keep `AccessChangesRows` query-free. This is what allows the same table presentation to render loading placeholders under a loading scope.
- Add new backend actions to `ACTION_LABELS` and, when necessary, to `accessChangeDetails` so the UI has intentional copy rather than relying on the raw fallback.
- Preserve fallback behavior for unknown actions, actor types, detail keys, and device identifiers. These fallbacks make rolling frontend and backend deployments safer.
- Treat the `personName` and `personHref` distinction as intentional: removed people can remain visible in historical logs without retaining a navigable person record.
- If the API changes cursor semantics, update the stale-cursor boundary and page-variable handling together.

## Scope and Current Limitations

The current implementation supports customer filtering only. It does not expose filters for action, actor, or date because the phase-one API does not provide those controls. Sorting is disabled because the API supplies newest-first ordering. The list is tenant-scoped by default, while a customer selection narrows the same connection query to that customer.

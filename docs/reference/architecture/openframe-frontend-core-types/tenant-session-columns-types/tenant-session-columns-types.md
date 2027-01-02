# Tenant Session Columns Types

The Tenant Session Columns Types module defines the URL-state contract and table-row model for the tenant-wide Remote Sessions view. It also assembles the view's column definitions, translating Relay session data into device and customer context while preserving the shared session behavior used by the device-level sessions table.

The module is implemented in [`tenant-session-columns.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/components/remote-sessions/tenant-session-columns.tsx). Although the module is cataloged under the frontend core types area, its source file contains both the `TenantSessionsParams` type and the table composition logic that consumes it.

## Purpose and Scope

The module serves the tenant-wide Remote Sessions tab, described in the source as the second tab of the Devices page. Its responsibilities are:

- Define the row shape that combines a recording summary with optional device and customer context.
- Convert a Relay fragment reference into a `TenantSessionRow`.
- Define the URL-facing filter and sort state through `TenantSessionsParams`.
- Convert URL state into server query variables.
- Reduce multi-select funnel input to the single customer and recording-state values supported by the server.
- Build card and grid column definitions with loading, empty, expired, and responsive-display behavior.
- Reuse the shared session, expiry, date, and action columns rather than duplicating device-tab behavior.

It does not perform the server request itself, own pagination, or implement session recording APIs. Those concerns remain with the query and service layers that supply the Relay row and recording summary data.

## Architectural Position

The module sits at the boundary between URL state, Relay data, shared session-table behavior, and the rendered table. The dependency on the frontend-core package supplies table primitives and visual building blocks; the local remote-session modules supply session-specific columns, status rules, and recording normalization.

```mermaid
flowchart LR
    UrlState["URL filters and sort"] --> Params["TenantSessionsParams"]
    Params --> Variables["tenantSessionsVariables"]
    DateState["DateRange"] --> Variables
    Variables --> Query["Tenant sessions query"]
    RelayRef["Relay row reference"] --> RowMapper["toTenantSessionRow"]
    Fragment["Inline Relay fragment"] --> RowMapper
    SessionService["Session recording helpers"] --> RowMapper
    RowMapper --> Row["TenantSessionRow"]
    Shared["Shared remote-session columns"] --> ColumnBuilder["tenantSessionColumns"]
    Options["Filter and layout options"] --> ColumnBuilder
    Row --> ColumnBuilder
    Variables --> Query
    Query --> ColumnBuilder
    ColumnBuilder --> Table["Cards or grid table"]
```

## Core Data Model

### `TenantSessionsParams`

`TenantSessionsParams` is the page's URL-state contract:

| Field | Type | Meaning |
| --- | --- | --- |
| `device` | `string[]` | Selected device identifiers. Multiple devices may be sent to the server. |
| `customer` | `string[]` | Customer funnel selections. The newest selection is the effective one because the server accepts one organization identifier. |
| `expires` | `string[]` | Recording-state selections such as kept, expiring, or expired. The newest selection is effective. |
| `dateFrom` | `string` | Lower bound for the session calendar state. |
| `dateTo` | `string` | Upper bound for the session calendar state. |
| `sortDir` | `string` | Sort direction. `asc` produces ascending order; every other value produces descending order. |

The type intentionally models URL values as strings and string arrays. Validation and conversion happen when `tenantSessionsVariables` builds the query variables.

### `TenantSessionRow`

Each table row extends `RecordingSummary` with contextual ownership information:

```typescript
interface TenantSessionRow extends RecordingSummary {
  device: {
    machineId: string;
    name: string;
    hostname: string | null;
  } | null;
  customer: {
    id: string | null;
    name: string;
    logoUrl: string | null;
  } | null;
}
```

A missing device is valid because the device may have been removed. A missing customer is also represented as `null`, allowing the cells to render an empty value without inventing identity data. The row mapper chooses the most useful device display name in this order: display name, hostname, then machine identifier.

## Relay Row Normalization

`toTenantSessionRow` accepts a generated Relay fragment reference and reads its inline data. It then:

1. Reads the normalized session using the local `readSession` helper.
2. Converts the wire-level session into the shared `RecordingSummary` shape with `fromWireSession`.
3. Maps the optional device into a compact display object.
4. Reads the session organization and maps it to the customer object.
5. Derives the customer logo through `customerLogoUrl`, using organization and device context.

This keeps Relay-generated shapes at the integration boundary. Table cells receive a stable application-level row rather than reaching into GraphQL fields directly.

```mermaid
flowchart TD
    Ref["Tenant session Relay reference"] --> Inline["readInlineData"]
    Inline --> Node["Fragment node"]
    Node --> Session["readSession"]
    Session --> Summary["fromWireSession"]
    Node --> Device["Optional device mapping"]
    Session --> Organization["Optional organization mapping"]
    Organization --> Logo["customerLogoUrl"]
    Summary --> Merge["Merge recording summary and context"]
    Device --> Merge
    Logo --> Merge
    Merge --> Row["TenantSessionRow"]
```

## Query Variable Construction

`tenantSessionsVariables` converts page state and an optional `DateRange` into the required `filter` and `sort` objects expected by the generated tenant-sessions query.

### Filter Mapping

- Device selections are passed as `deviceIds` when at least one device is selected.
- The last customer selection becomes `organizationId`.
- The last expiry selection is translated through `EXPIRES_TO_STATE` into `RemoteSessionListState`.
- `dateRangeToInstantBounds` converts the selected calendar range into instant bounds. Only present `from` and `to` values are included.
- Empty values are omitted instead of being sent as empty or undefined filter properties.

### Sort Mapping

The server sort field is always `RemoteSessionSortField.DATE`. An exact `asc` URL value maps to `SortDirection.ASC`; all other values map to `SortDirection.DESC`. This makes the visible header direction explicit rather than relying on a server default.

```mermaid
flowchart TD
    Params["TenantSessionsParams"] --> DeviceFilter["device to deviceIds"]
    Params --> CustomerFilter["last customer to organizationId"]
    Params --> StateFilter["last expires to recordingState"]
    Range["DateRange"] --> Bounds["dateRangeToInstantBounds"]
    Bounds --> TimeFilter["from and to"]
    Params --> Direction["sortDir"]
    Direction --> Sort["DATE plus ASC or DESC"]
    DeviceFilter --> Filter["Query filter"]
    CustomerFilter --> Filter
    StateFilter --> Filter
    TimeFilter --> Filter
    Filter --> Variables["Tenant sessions query variables"]
    Sort --> Variables
```

## Single-Value Funnel Semantics

The server supports one customer and one recording state, while the UI funnels are represented as arrays. `keepLastPick` bridges that mismatch:

- If a new value was added, it returns only the newest added value.
- If no value was added, it returns the final value in the next selection.
- Clearing the funnel produces an empty array.

Device selections remain multi-value and are not reduced by this helper. This distinction is important: the UI can use a common multi-select control while the query contract preserves the server's cardinality rules.

## Column Composition

`TENANT_SESSION_COLUMNS` defines the tenant-specific skeleton:

1. `SESSION`, inherited from `REMOTE_SESSION_COLUMNS.session`.
2. `DEVICE`, with a responsive hide point at medium layouts.
3. `CUSTOMER`, with a responsive hide point at large layouts.
4. `EXPIRES`, inherited from the shared session columns.
5. `ACTIONS`, inherited from the shared session columns.

`tenantSessionColumns` first obtains the shared session columns with `remoteSessionColumns`. It then selects the common session, expiry, and action definitions and inserts tenant-specific device and customer columns between them. This preserves the device tab's tags, date behavior, action requirements, live-row handling, and layout conventions.

Filtering is server-side. The local column definitions expose filter options and the `multiSelectFilterFn` required by the table UI, but they do not filter the complete data set locally.

### Device Column

The device column:

- Uses the machine identifier as its accessor value.
- Shows a monitor icon, display name, and a hostname when the hostname differs from the display name.
- Renders a loading shape when the table is in a loading scope and the device is not yet available.
- Renders an empty value when a non-loading row has no device.
- Disables client-side sorting.
- Uses the supplied device options and pending state for its funnel.

### Customer Column

The customer column:

- Uses the customer identifier as its accessor value.
- Shows the customer logo and name.
- Renders a loading image and text shape while options or row data are loading.
- Renders an empty value when a non-loading row has no customer name.
- Disables client-side sorting.
- Uses the supplied customer options and pending state for its funnel.

Both columns use secondary styling for sessions identified by `isRecordingGone`, so stale or unavailable recordings remain visually distinguishable without changing their row shape.

## Layout And Loading Behavior

`TenantSessionColumnsOptions` supplies the runtime inputs needed to build the columns:

| Option | Role |
| --- | --- |
| `dateFilter` | Configures the shared session date column. |
| `deviceOptions` and `customerOptions` | Populate the two tenant-level funnels. |
| `optionsPending` | Keeps funnels inert while their choices are loading. |
| `now` | Provides the shared expiry and status columns with the current time. |
| `liveRows` | Applies the device tab's live-session behavior when Watch live is enabled. |
| `onOpen` and `onDelete` | Handle session actions. |
| `deleteRequires` | Supplies the action requirement for deletion. |
| `layout` | Selects cards by default, or grid when explicitly set to `grid`. |

In card layout, the action column is shared. In grid layout, it is replaced with separate Delete and Open columns from `REMOTE_SESSION_GRID_ACTIONS`. This allows the same row semantics to work across responsive table presentations.

```mermaid
flowchart TD
    Layout["TableLayout"] --> Choice{{"Grid layout?"}}
    Choice -->|"No"| Cards["Shared actions column"]
    Choice -->|"Yes"| Grid["Separate Delete and Open columns"]
    Live["Live rows"] --> Shared["Shared session column builder"]
    Actions["Open, delete, and requirements"] --> Shared
    Date["Date filter and current time"] --> Shared
    Shared --> Cards
    Shared --> Grid
    Device["Device options"] --> Tenant["Tenant-specific columns"]
    Customer["Customer options"] --> Tenant
    Pending["Options pending"] --> Tenant
    Tenant --> Result["Tenant session columns"]
    Cards --> Result
    Grid --> Result
```

## Component Interaction

The module deliberately separates mapping, query construction, and presentation:

- `toTenantSessionRow` is the data-shaping boundary.
- `tenantSessionsVariables` is the URL-to-query boundary.
- `keepLastPick` is the cardinality adapter for single-value server filters.
- `tenantSessionColumns` is the presentation composition boundary.
- `DeviceCell`, `CustomerCell`, `DeviceGridCell`, and `CustomerGridCell` are focused renderers for the tenant-specific fields.

This separation lets query behavior evolve independently from visual layout and keeps shared session behavior centralized in the remote-session column module.

## Operational Flow

A typical tenant-session table update follows this sequence:

1. The page reads filter, date, and sort values from URL state.
2. The page normalizes funnel selections with `keepLastPick` where the server requires one value.
3. `tenantSessionsVariables` creates the generated query variables.
4. The query returns Relay references for the current page and live-session updates.
5. `toTenantSessionRow` normalizes each reference.
6. `tenantSessionColumns` receives row-independent options and composes the shared and tenant-specific columns.
7. The table renders cards or grid cells, applying server-provided results and shared session status rules.
8. Opening or deleting a row invokes the callbacks supplied by the page.

## Dependency And Ownership Notes

The module consumes these local contracts and helpers:

- Remote session column layout and shared column builders provide session, expiry, and action behavior.
- Session status helpers provide expiry filter values, live-row typing, and recording availability styling.
- Session recording service helpers normalize wire sessions and derive customer imagery.
- Generated GraphQL and schema-enum modules provide Relay fragment keys, query variables, list states, sort fields, and sort directions.
- Date and table filter helpers adapt UI selections to server bounds and table filter contracts.

It also consumes table, image, text, loading, and icon primitives from the pinned `@flamingo-stack/openframe-frontend-core` dependency. The repository ecosystem records that dependency as the preview version `0.0.1124`.

## Maintenance Guidance

When changing this module:

- Keep `TenantSessionsParams` aligned with the URL parser and the generated query variable contract.
- Preserve the last-pick behavior for customer and expiry funnels unless the server contract changes to support multiple values.
- Add new row fields in `TenantSessionRow` and `toTenantSessionRow` together so loading and empty states remain explicit.
- Prefer extending shared remote-session columns for session behavior instead of copying action or expiry logic.
- Update both card and grid renderers when changing device or customer presentation.
- Keep server-side filtering authoritative; local filter functions should describe the table control, not replace query filtering.
- Verify responsive hide points and action columns against the page layout when changing `TENANT_SESSION_COLUMNS`.

## Summary

Tenant Session Columns Types is the tenant-wide Remote Sessions table contract and composition layer. Its central type, `TenantSessionsParams`, captures URL state; its row mapper creates a stable tenant-aware recording row; its variable builder translates UI state into server filters and sorting; and its column builder combines shared session behavior with device and customer context. The result is one consistent table model that supports Relay data, live sessions, responsive cards and grids, loading states, and server-backed filtering.

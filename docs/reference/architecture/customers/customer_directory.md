# Customer Directory

The Customer Directory module provides the customer-list experience within the Customers area of the OpenFrame web application. It presents active and archived customers, supports search and cursor-based pagination, formats customer identity and activity information for table and card layouts, and links each customer to its detail workspace.

The module is implemented by three client components:

- `customers-tabs.tsx` selects the active or archived customer view.
- `customers-table-list.tsx` reads one page of customer organizations through Relay GraphQL and coordinates loading, pagination, refresh, and empty states.
- `customers-table-columns.tsx` transforms GraphQL rows into display entries and renders the responsive table columns.

## Responsibilities

The Customer Directory is responsible for:

- Switching between active and archived customer lists.
- Synchronizing the selected tab with the `tab` query parameter when the default tab handler is used.
- Reading customer organizations with a server-provided filter, search value, sort order, and cursor variables.
- Displaying customer name, contact email, device count, user count, last activity, and an open-in-new-tab action.
- Supporting desktop table and responsive card/grid presentations through shared table primitives.
- Preserving loading structure with skeleton rows and loading-aware cells.
- Handling first-page empty states separately from search and date-filter misses.
- Refetching after customer create, edit, archive, or restore activity through the customers list refresh signal.

The module does not create or edit customer records. Those operations belong to the customer editing area. It also does not render the customer detail workspace; the open action navigates to that area through the shared route builder.

## Architecture Overview

```mermaid
flowchart TD
    TabNavigation["Customers Tab Navigation"] --> ActiveList["Active Customers List"]
    TabNavigation --> ArchivedList["Archived Customers List"]
    ActiveList --> ListBoundary["Loading and Cursor Boundary"]
    ArchivedList --> ListBoundary
    ListBoundary --> RelayQuery["Relay Organizations Query"]
    RelayQuery --> RowMapper["Customer Row Mapper"]
    RowMapper --> TableBody["Customers Table Body"]
    TableBody --> Columns["Responsive Customer Columns"]
    TableBody --> DeviceCounts["Customer Device Counts"]
    Columns --> SharedUi["Shared UI Components"]
    TableBody --> CustomerRoute["Customer Detail Route"]
```

`CustomersTabNavigation` chooses the list status. `CustomersTableList` owns data acquisition and list state. `CustomersTableBody` owns table composition, row transformation, loading presentation, and responsive rendering. The shared OpenFrame frontend core supplies tab navigation, data-table primitives, pagination hooks, loading controls, icons, and formatting utilities.

## Tab Navigation

`CustomersTabNavigationProps` defines the optional navigation inputs:

- `activeTab`: the currently selected tab identifier.
- `onTabChange`: an optional caller-provided tab-change handler.

The module defines two tab entries in `CUSTOMERS_TABS`:

| Tab Identifier | Label | List Status | Icon |
| --- | --- | --- | --- |
| `active` | Active Customers | `ACTIVE` | Customer identity icon |
| `archived` | Archived Customers | `ARCHIVED` | Archive icon |

When no handler is supplied, the component uses the current pathname and replaces the URL with `?tab={tabId}`. The tab navigation itself has URL synchronization disabled, so the component remains the source of the URL update behavior. When a handler is supplied, the caller controls navigation instead.

```mermaid
flowchart LR
    Start["Customers Page"] --> Resolve["Resolve Active Tab"]
    Resolve -->|"active"| Active["CustomersTable status ACTIVE"]
    Resolve -->|"archived"| Archived["CustomersTable status ARCHIVED"]
    Active --> List["Customer Directory List"]
    Archived --> List
    List --> Change["User Changes Tab"]
    Change --> Handler["Custom Handler or Router Replace"]
    Handler --> Resolve
```

The `CustomersTable` component is imported from the surrounding Customers feature. Its implementation is outside the supplied Customer Directory components, but the tab contract shows that it receives the status selected by the directory.

## Query And Data Acquisition

`CustomersQuery` contains the server-side list controls used by the Relay query:

- `filter`: an `OrganizationFilterInput`, including the selected customer status and other list constraints.
- `orderBy`: an `OrganizationSortInput` used for server-side ordering.

The query also receives:

- `search`: a nullable search string.
- `first` and `after`: forward-pagination variables.
- `last` and `before`: backward-pagination variables.

The list requests the `organizations` field and reads `filteredCount`, organization edges, and page information. Each edge uses the inline `customersTableList_organization` fragment. The fragment reads the fields needed to construct a directory row:

- Organization identifiers: `id` and `organizationId`.
- Display identity: `name` and the image URL/hash pair.
- User count: `numberOfEmployees`.
- Activity timestamps: `lastActivityAt`, `updatedAt`, and `createdAt`.
- Primary contact source: the first email in `contactInformation.contacts`.

The query uses `store-and-network`, so cached data can be shown while the network refreshes it. A retry key and the customers list refresh epoch form the query fetch key. This causes the list to be read again after a retry or after another customer operation marks the list as changed.

```mermaid
sequenceDiagram
    participant Page as Customers Page
    participant List as Customers Table List
    participant Relay as Relay GraphQL Store
    participant Server as Organizations API
    participant Body as Customers Table Body

    Page->>List: Provide filter, search, sort, and cursor variables
    List->>Relay: Execute organizations query
    Relay->>Server: Read one page of organizations
    Server-->>Relay: Edges, filtered count, and page info
    Relay-->>List: Organization fragment references
    List->>List: Map references to CustomerRow values
    List->>Body: Pass rows, pager, filters, and refresh state
    Body->>Body: Add device counts and format display values
    Body-->>Page: Render directory table or responsive cards
```

### Row Mapping

`toCustomerRow` converts the inline Relay fragment into the narrower `CustomerRow` shape consumed by the table layer.

The mapping rules are:

1. The Relay organization `id` and `organizationId` are retained.
2. A missing organization name remains available as the source value for the display layer.
3. The first contact email is used; if contact information or the first email is absent, the email becomes an empty string.
4. A missing employee count becomes `0`.
5. Last activity prefers `lastActivityAt`, then `updatedAt`, then `createdAt`, and finally the current instant.
6. Missing image data becomes `null` for both image URL and image hash.

`CustomerRow` deliberately exposes only the fields needed by the directory. `UiCustomerEntry` then adds formatted activity values and the asynchronously resolved device count.

## Table Data Model

`UiCustomerEntry` is the presentation model for a row:

| Field | Purpose |
| --- | --- |
| `id` | Stable table row identifier. |
| `organizationId` | Identifier used to build the customer detail route and load device counts. |
| `name` | Customer display name. |
| `email` | Primary contact email. |
| `deviceCount` | Device total, `null` while unavailable. |
| `numberOfEmployees` | User or employee total. |
| `lastActivityDate` | Formatted last-activity timestamp. |
| `lastActivityRelative` | Relative last-activity text. |
| `imageUrl` | Customer image source, when available. |
| `imageHash` | Image version/hash used when building the full image URL. |

`transformCustomerToEntry` derives the two activity strings with shared date utilities and preserves the source identity fields. The `CustomersTableBody` maps every `CustomerRow` with the matching device count from `useCustomerDeviceCounts`.

## Table And Responsive Presentation

`buildCustomersColumns` defines four columns:

1. **Name**
   - Shows the customer image, name, and contact email.
   - Uses truncation for long values.
   - Supplies a grid cell for the responsive card layout.
2. **Devices**
   - Shows the device count on the first line and the user count on the second.
   - Displays an empty-value marker when the device count is unavailable.
   - Is hidden at the responsive breakpoint represented by `md`.
3. **Last Activity**
   - Shows an absolute formatted timestamp and relative age.
   - Can host the shared date filter header.
   - Keeps the header reachable on tablet layouts when a date filter is present.
   - Is hidden at `md` while remaining available through its grid cell.
4. **Open**
   - Provides an action button that opens the customer detail route in a new tab.
   - Is not sortable or hideable.
   - Uses a compact transparent action style in the grid layout and an outlined style in card rows.

The table stores its layout under the `customers` table-grid key. This lets active and archived lists use the same saved column arrangement.

```mermaid
flowchart TD
    Row["UiCustomerEntry"] --> NameColumn["Name and Contact"]
    Row --> DeviceColumn["Devices and Users"]
    Row --> ActivityColumn["Last Activity"]
    Row --> OpenColumn["Open Customer"]
    NameColumn --> Desktop["Desktop Table Cell"]
    DeviceColumn --> Desktop
    ActivityColumn --> Desktop
    OpenColumn --> Desktop
    NameColumn --> Responsive["Responsive Grid Cell"]
    DeviceColumn --> Responsive
    ActivityColumn --> Responsive
    OpenColumn --> Responsive
```

### Identity Rendering

`CustomerNameCell` builds the full image URL from the image URL and hash, renders it with `EntityImage`, and displays the name and optional email. During loading, the shared loading scope allows the cell to retain its layout while the row is represented by loading content.

`CustomerNameGridCell` uses the shared `DataTable.Cell` abstraction, with the image as the leading element and the email as secondary text.

### Count Rendering

The device total is deliberately separate from the organization query. `useCustomerDeviceCounts` receives all visible organization IDs and returns a tenant-wide map. This avoids adding device totals to the organization page query while allowing the directory to display the count beside the employee total.

A device count of `null` means the count is not available for the row. It is rendered as the shared empty-value marker rather than as zero. A numeric zero is rendered as `0 devices`, which distinguishes an empty device inventory from an unavailable count.

## Loading, Empty, And Pending States

The directory has several distinct states:

### Initial Loading

`CustomersTableList` wraps the reader in `LoadingSuspense` and uses `useLoadingScope` to render a table with `CUSTOMERS_PAGE_SIZE` placeholder rows. `CUSTOMERS_PAGE_SIZE` is `20`. The placeholders use the actual columns, so the loading view preserves the final table geometry.

`CustomersTableBody` also supports whole-list loading through `skeletonRows`. This allows the same table body to support both the paged customer list and callers that provide an unpaged customer collection.

### First-Page Empty State

The dedicated onboarding empty state is shown only when all of the following are true:

- There is no search value.
- There is no active date range.
- The list is not pending.
- The pager is on its first page.
- The current page has no customers.

The message explains that companies whose devices, tickets, and users are managed will appear in the directory. It also presents actions describing customer grouping, activity tracking, and security posture monitoring. The surrounding page is informed through `onEmptyChange`, allowing its toolbar and add-customer emphasis to change for the empty experience.

### Filtered Empty State

When search or date filtering produces no rows, the directory retains the normal table shell and displays `No customers found. Try adjusting your search or filters.` This distinguishes a filter miss from an organization that has not yet been added.

### Pending Refresh

When a refetch is in flight, the previous rows remain visible and are marked pending. This prevents the table from collapsing while a new page, search result, or filter result is being read.

### Stale Cursor

The list is wrapped by `StaleCursorBoundary`. If the server rejects a cursor as undecodable, the pager drops the cursor and returns to the first page. Other errors propagate to the page-level content error boundary instead of being silently converted to an empty list.

## Pagination And Refresh

The customer list reads one page of `20` organizations per request. `usePagedTable` combines the server `pageInfo`, visible row count, refetch callback, and pending state into pager and refresh controls.

The page variables lag the URL while a next page is being read. This prevents the table from switching its query variables before the new result is ready. The pager supports both forward and backward variables, allowing the server to return the page before a cursor when needed.

For a paged list, `filteredCount` is passed as the total count and the table labels the item type as `customer`. The resulting footer can describe a range such as `21–40 of N customers`. The auto-refresh control and pager are supplied by the shared paged-table hook.

The list listens to the `customers` refresh epoch. Customer creation, editing, archiving, or restoring can mark that epoch as changed, causing the directory query to refetch without requiring the page to be manually reloaded.

```mermaid
stateDiagram-v2
    [*] --> FirstPage
    FirstPage --> ReadingPage: Read organizations
    ReadingPage --> ShowingPage: Query succeeds
    ShowingPage --> ReadingPage: Search, filter, sort, or refresh changes
    ShowingPage --> NextPage: Next selected
    ShowingPage --> PreviousPage: Previous selected
    NextPage --> ReadingPage: Apply after cursor
    PreviousPage --> ReadingPage: Apply before cursor
    ReadingPage --> FirstPage: Cursor rejected
    ReadingPage --> Error: Non-cursor error
    ShowingPage --> EmptyFirstPage: First page has no customers
    ShowingPage --> FilteredEmpty: Search or date filter has no matches
    EmptyFirstPage --> FirstPage: Customer is added
    FilteredEmpty --> ReadingPage: Query criteria changes
```

## Search And Date Filtering

`CustomersSearchInput` is a controlled input with the placeholder `Search for Customer`. It reports the current value through `onChange`; the list later converts an empty search value to `null` for the GraphQL variables.

The last-activity column accepts a `CustomersDateFilter`, which is an alias of the shared `TableDateFilter` type. When present, the column header renders `DateColumnHeader` instead of a static label. The filter can therefore provide date-range filtering and timestamp sorting while remaining accessible on tablet layouts through `alwaysShowHeader`.

The list receives `hasDateRange` separately so it can classify an empty result correctly. An empty response caused by a date range is not treated as the first-time directory empty state.

## Navigation To The Customer Workspace

Each row uses `customerRowHref` to build the customer detail route from `organizationId`. The open action calls the same route builder and uses `openInNewTab`, so the user can retain the directory while inspecting a customer.

The route itself is intentionally centralized in `routes.customers.details`. The Customer Directory does not construct path segments directly and does not own the customer detail tabs, devices, logs, or worktime views.

```mermaid
sequenceDiagram
    participant User as User
    participant Row as Customer Row
    participant Routes as Shared Route Builder
    participant Workspace as Customer Workspace

    User->>Row: Select row or open action
    Row->>Routes: Build details route from organizationId
    Routes-->>Row: Customer detail URL
    Row->>Workspace: Navigate or open in a new tab
    Workspace-->>User: Render customer-specific details
```

## Dependency Boundaries

The module depends on the following boundaries:

| Dependency | Role in Customer Directory |
| --- | --- |
| Relay and generated GraphQL types | Query execution, fragment references, and typed organization data. |
| Shared OpenFrame frontend core | Tabs, icons, data-table primitives, loading scope, pagination types, date formatting, and UI rendering. |
| Customers feature hooks | Device-count lookup and customer list refresh coordination. |
| Shared application components | Date-column headers, empty states, live tables, stale-cursor handling, and table layout scope. |
| Shared route and utility modules | Customer detail URLs, image URL construction, relative/date formatting, pluralization, and new-tab behavior. |

The directory consumes customer records but does not own their persistence. It also consumes device-count data but does not define how devices are associated with organizations. Those concerns should remain behind their respective hooks and feature boundaries.

## Extension Guidance

When changing this module:

- Keep `CustomerRow` limited to fields that the directory actually renders.
- Update the Relay fragment and `toCustomerRow` together when adding a list field.
- Preserve the timestamp fallback order unless the product definition of activity changes.
- Keep unavailable device counts distinct from a numeric zero.
- Use `organizationId` for detail navigation and device-count lookup, not the display name.
- Preserve the separate first-page and filtered-empty conditions.
- Keep loading rows aligned with the configured page size so layout does not jump during pagination.
- If adding a column, provide both a table cell and a responsive grid cell when the column should appear in both presentations.
- If adding a filter, pass it through `CustomersQuery`, the GraphQL variables, the empty-state classification, and the column header when applicable.
- Use the existing refresh epoch rather than adding an independent refetch mechanism for customer mutations.

## Source Components

The implementation documented here is located in:

- `apps/web/src/app/(app)/customers/components/customers-tabs.tsx`
- `apps/web/src/app/(app)/customers/components/customers-table-list.tsx`
- `apps/web/src/app/(app)/customers/components/customers-table-columns.tsx`

The surrounding Customers feature supplies `CustomersTable`, the customer hooks, and the customer workspace. The Customer Directory should be treated as the list and navigation layer between those feature components and the shared frontend UI infrastructure.

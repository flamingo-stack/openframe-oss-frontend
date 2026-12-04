# Features Cloud Tenants

The Features Cloud Tenants module provides the shared presentation and table-building primitives for displaying directory tenants in OpenFrame. It is supplied by the `@flamingo-stack/openframe-frontend-core` package and consumed by this repository's `apps/web` application.

The module focuses on three responsibilities:

- Representing tenant, customer, user-count, access, and licence data with stable TypeScript contracts.
- Translating provider and connection values into accessible labels, icons, tags, relative dates, and warning states.
- Rendering responsive tenant tables in card and grid layouts with loading placeholders, pagination or infinite loading, empty states, and row navigation.

The implementation is in the upstream OpenFrame OSS Library at the verified source locations linked throughout this page. The frontend currently consumes the package through the pinned preview package reference `@flamingo-stack/openframe-frontend-core@0.0.977`.

## Module Scope

Features Cloud Tenants is a UI library module rather than a data-fetching layer. It receives already resolved rows and callbacks from its host. It does not define GraphQL queries, perform directory synchronisation, or decide where a tenant detail page lives. Instead, the host supplies row data, the destination callback, loading state through the loading scope, and optional pagination controls.

The available row models distinguish two product views:

| View | Row Model | Primary Use |
| --- | --- | --- |
| Single-customer | `TenantRow` | One customer per tenant, with tenant, customer, access, and open columns. |
| Multi-customer | `MultiCustomerTenantRow` | A directory serving multiple customers, with customer attribution and licence information. |

The provided `SingleCustomerTenantsTableView` is the default single-customer variant. The remaining cell and presentation primitives support both the single-customer and multi-customer table designs.

## Architecture Overview

The module separates data shape, presentation policy, cell composition, and table orchestration. This keeps provider-specific labels and fallback behavior out of individual cells, while allowing card and grid renderers to share the same semantic decisions.

```mermaid
flowchart LR
    Host["Host Application"] --> Rows["Tenant Row Models"]
    Rows --> Presentation["Tenant Presentation Rules"]
    Rows --> Table["Single Customer Table View"]
    Presentation --> Cells["Tenant Cells"]
    Cells --> Card["Card Table Layout"]
    Cells --> Grid["Grid Table Layout"]
    Table --> Shared["Shared Data Table Primitives"]
    Presentation --> SharedUi["Shared UI: Tags, Avatars, Skeletons"]
    Shared --> Result["Responsive Tenant List"]
    SharedUi --> Result
```

### Runtime Boundaries

The application boundary supplies:

- `rows`, including identifiers and directory-derived values.
- `getHref`, which maps a row to its detail destination.
- Loading and refresh state, either directly or through the shared loading scope.
- Optional total counts, cursors, page controls, or infinite-loading callbacks.
- A reference clock for deterministic `Last read` rendering when required.

The module boundary supplies:

- Consistent rendering for known and unknown provider or access values.
- Responsive column definitions and layout metadata.
- Accessible provider marks, avatar fallbacks, action labels, and truncation behavior.
- Skeleton rows that use the real cell composition without requiring loaded values.

## Data Model

The row contracts are defined in `tenant-row.ts`.

### Tenant Customer

`TenantCustomer` contains a customer display name and an optional image URL. The multi-customer view preserves the host-provided order: the first customer is displayed directly and additional customers are represented by a `+N` indicator or grid metadata.

### Tenant Licence Summary

`TenantLicenseSummary` contains the number of assigned seats and optionally the purchased total and unused count. A provider may omit purchased seats, in which case the UI renders an assigned count and `Total not available` rather than estimating a total.

If `unused` is absent, the presentation layer derives it as `purchased - assigned`. A negative result is represented as an `over` condition, which accommodates provider data such as suspended seats being counted as assigned.

### Base Tenant Values

Both row variants share:

- `id`, the stable row identity.
- `name`, the directory tenant name.
- `provider`, normally `MICROSOFT_365` or `GOOGLE_WORKSPACE`.
- `domain`, when available.
- `userCount`, which is absent before the first directory read.
- `accessState`, the result of the latest access probe.
- `lastReadAt`, the timestamp of the latest directory read.

`TenantRow` adds exactly one `customer`. `MultiCustomerTenantRow` adds an ordered `customers` array, optional unattributed-user count, a sync-paused flag, and optional licence data.

## Presentation Rules

The presentation policy is centralized in `tenant-presentation.ts`.

### Provider Marks

Known providers map to their brand marks:

- `MICROSOFT_365` uses the Microsoft 365 mark and label.
- `GOOGLE_WORKSPACE` uses the Google mark and label.

Unknown provider strings are not discarded. They remain visible as the raw provider label and use a neutral coding-fork mark. This is intentional defensive behavior because the backend can be ahead of generated frontend schema values.

### Access State Tags

Known access states map to a label and tag variant:

| State | Label | Visual Variant |
| --- | --- | --- |
| `DISCONNECTED` | Disconnected | Error |
| `NOT_AUTHORISED` | Not authorised | Error |
| `CONSENT_REVOKED` | Consent revoked | Error |
| `READ_ONLY` | Read only | Grey |
| `WRITE_AVAILABLE` | Write available | Outline |
| `WRITE_ENABLED` | Write enabled | Success |

Unknown or empty states degrade to a grey tag. An unknown non-empty state is shown as received, while an empty state uses the tenant empty marker, `—`.

### Dates And User Counts

`formatLastRead` parses timestamps defensively, including timestamps with more than three fractional-second digits. Invalid or absent timestamps render as `—`. A read from less than one day ago is rendered relatively, such as `41m ago`; older reads use a calendar date.

The two user-count helpers preserve the casing required by their respective table designs:

- Single-customer cells use `227 Users`.
- Multi-customer cells use `227 users`.

Before the first read, the count is `—`. Multi-customer rows may instead show `Never read`, and rows with users not claimed by any customer show a warning-colored `N of M unattributed` message.

### Licence Lines

Licence summaries render as two lines:

- `118 of 120` over `2 unused` when a purchased total is known.
- `88 assigned` over `Total not available` when the provider does not report purchased seats.
- `—` when the summary has not been read.
- An `over` detail when assigned seats exceed the purchased total.

Unused seats receive warning emphasis when unused seats are at least ten percent of purchased seats. The rule is based on the summary values, not on table layout or component state.

## Table Composition

### Single-Customer Table View

`SingleCustomerTenantsTableView` is the module's complete single-customer table. Its columns are:

1. **Tenant** — provider mark, tenant name, and domain.
2. **Customers** — customer avatar, name, and synced user count.
3. **Access** — access tag and last-read text.
4. **Open** — an action button that opens the row destination in a new tab.

The entire row is also linked through `getHref`. The open action does not create a nested anchor; it invokes the shared `openInNewTab` behavior instead. While loading, the action is rendered but disabled.

The table supports both `cards` and `grid` layouts. Column metadata is reused by the table and grid representations so responsive widths and hide points remain aligned. The customer column is hidden at the medium content breakpoint, while the open action is also hidden there in the card-oriented single-customer configuration.

### Shared Tenant Cells

The standalone cell components provide reusable pieces for hosts that compose their own table:

- `TenantCell` renders the provider mark, tenant name, and domain.
- `TenantCustomerCell` renders the first customer, a count of additional customers, and the user-count or attribution status.
- `TenantAccessCell` renders the access tag and either `Last read` or `Sync paused`.
- `TenantLicensesCell` renders assigned seats and the unused or unavailable-total detail.

Each cell reads the shared loading scope. Loaded values are replaced with skeleton forms without changing the surrounding row geometry.

### Grid Cells

`tenant-grid-cells.tsx` supplies one-line grid equivalents:

- `TenantGridCell` keeps the provider mark and tenant name visible while allowing the domain to occupy the detail line.
- `TenantCustomerGridCell` represents the single-customer customer column.
- `TenantCustomersGridCell` represents the multi-customer customer column and exposes additional customer names as metadata.
- `TenantLicensesGridCell` renders the licence summary in a compact two-level cell.
- `TenantAccessGridCell` renders the access tag and optional last-read or paused-sync detail.

The grid cells use `DataTable.Cell` and `GridTextWithDetailCell` rather than duplicating table spacing and truncation rules.

## Responsive Column Configuration

`tenants-table-columns.ts` contains data-only column metadata shared by live tables and route skeletons. The main multi-customer layout is:

```mermaid
flowchart TD
    Tenant["Tenant"] --> Customer["Customers"]
    Customer --> Licences["Licences"]
    Licences --> Access["Access"]
    Access --> Open["Open"]
    Tablet["Tablet"] -.->|"Hides licences"| Licences
    Phone["Phone"] -.->|"Keeps tenant, access tag, and open"| Access
```

The tenant column is flexible but never narrower than five rem, preserving space for the provider mark and the beginning of the name. Customer and licence columns have fixed or breakpoint-specific widths. The access column can shrink on smaller screens so its tag remains available, with truncation handling long labels.

The single-customer table defines a narrower variant: it replaces licences with a customer column and keeps tenant, customer, access, and open metadata consistent across card and grid layouts.

## Loading And Refresh Behavior

Loading is deliberately visual rather than structural:

1. The host places the table in the shared loading scope.
2. `SingleCustomerTenantsTableView` creates a page of placeholder `TenantRow` values when needed.
3. The real cells render their loading forms through `useLoadingScope`.
4. Existing rows remain mounted during deferred searches and are dimmed with reduced opacity when `isPending` is true.
5. Pagination controls wait while a page is loading, while the existing result range remains visible.

This approach avoids layout shifts and preserves keyboard and row structure during reads. Provider icons become icon skeletons, text becomes bars, tags become tag skeletons, and action buttons remain static but inert.

## Pagination And Empty States

The single-customer view accepts either of two continuation patterns:

- A `metaRow` supplied by a cursor pager, which replaces the infinite footer and can display a page range and controls.
- `hasNextPage`, `isFetchingNextPage`, and `onLoadMore`, which enable the shared infinite footer when the table is not paged.

The result count uses `totalCount` when supplied, otherwise the current row count. When no rows match, the table displays `No tenants match` and includes the current search text in the explanatory message.

## Accessibility And Interaction Details

- Provider logos receive an accessible label when rendered as standalone marks.
- Customer images use the customer name as alternative text and as the avatar fallback.
- The open action has an explicit `Open {tenant name} in new tab` label.
- Truncated values retain the complete semantic value for the shared text component to expose through its interaction behavior.
- Loading action controls are disabled rather than removed, preserving table geometry.
- Row navigation and the open action are separated with `data-no-row-click` behavior so the action does not accidentally trigger the row destination.

## Dependency Relationships

The module is assembled from shared library primitives rather than application-specific data access. The most important relationships are:

```mermaid
flowchart LR
    Row["tenant-row.ts"] --> Presentation["tenant-presentation.ts"]
    Presentation --> TenantCell["TenantCell"]
    Presentation --> CustomerCell["TenantCustomerCell"]
    Presentation --> AccessCell["TenantAccessCell"]
    Presentation --> LicenceCell["TenantLicensesCell"]
    Presentation --> GridCells["Grid Cells"]
    Columns["tenants-table-columns.ts"] --> Table["SingleCustomerTenantsTableView"]
    TenantCell --> Table
    CustomerCell --> Table
    AccessCell --> Table
    GridCells --> Table
    Table --> DataTable["Shared DataTable"]
```

At runtime, this library module is part of the `@flamingo-stack/openframe-frontend-core` artifact published by the OpenFrame OSS Library. The application consumes that artifact through the package preview URL recorded for version `0.0.977`; the module itself does not publish a separate package.

## Source Files

The following verified upstream files contain the implementation documented here:

- [`SingleCustomerTenantsTableView`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/cloud-tenants/single-customer-tenants-table-view.tsx)
- [`TenantAccessCell`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/cloud-tenants/tenant-access-cell.tsx)
- [`TenantCell`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/cloud-tenants/tenant-cell.tsx)
- [`TenantCustomerCell`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/cloud-tenants/tenant-customer-cell.tsx)
- [`Tenant Grid Cells`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/cloud-tenants/tenant-grid-cells.tsx)
- [`TenantLicensesCell`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/cloud-tenants/tenant-licenses-cell.tsx)
- [`Tenant Presentation`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/cloud-tenants/tenant-presentation.ts)
- [`Tenant Row Models`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/cloud-tenants/tenant-row.ts)
- [`Tenants Table Columns`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/cloud-tenants/tenants-table-columns.ts)

## Maintenance Guidance

When a provider, access state, or backend enum changes, update the presentation maps and their fallback behavior before changing individual cells. When adding a row field, update both card and grid renderers, loading placeholders, and the relevant row contract. When changing breakpoints or column widths, update the data-only column metadata and verify the live table and skeleton remain aligned.

Keep route and data-fetching concerns in the host application. Features Cloud Tenants should remain usable with plain row objects, deterministic callbacks, and shared loading context so it can support both production lists and product-demo screens without coupling to a particular backend route.

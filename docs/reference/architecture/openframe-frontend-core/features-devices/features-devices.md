# Features Devices

The Features Devices module is the shared device-listing and device-selection layer used by the OpenFrame web application. It is implemented by the `@flamingo-stack/openframe-frontend-core` artifact and consumed by this repository's web application. The module provides reusable table, grid, card, filter, status, directory, notification, and device-picker behavior without owning a GraphQL query or a route.

The module is intentionally data-source agnostic. A host supplies already-fetched `DeviceRow` records, server facet counts, URL builders, image resolution, loading state, and narrowing callbacks. This lets the same presentation layer serve fleet lists, customer-scoped lists, trash, monitoring and policy enrichment, script assignment, and other device surfaces.

## Architecture Overview

```mermaid
flowchart TD
    Host["Application host"] --> Config["Devices view configuration"]
    Host --> Rows["Device rows and server facets"]
    Rows --> Panel["Devices panel view"]
    Panel --> Toolbar["Search and tag toolbar"]
    Panel --> Table["Devices table"]
    Panel --> Grid["Devices grid"]
    Panel --> Selector["Device selector"]
    Table --> Columns["Device table columns"]
    Grid --> Card["Device cards"]
    Columns --> Status["Lifecycle and connectivity status"]
    Columns --> Directory["Directory presentation"]
    Columns --> Identity["Device identity and timestamps"]
    Selector --> Selection["Client-side or server-side selection"]
    Status --> Hints["Accessible status hints"]
    Rows --> Filters["Facet-backed filter options"]
    Filters --> Toolbar
    Filters --> Table
    Filters --> Grid
```

### Design Boundaries

- **The host owns data access.** `DevicesList`, `DevicesPanelView`, `DevicesGrid`, and the selector render the supplied rows; they do not fetch device connections.
- **The host owns narrowing state.** Search, tags, lifecycle status, connectivity, operating system, customer, directory user, and directory source values are reported through callbacks so the host can place them in URL state or a server query.
- **The library owns presentation semantics.** Status normalization, display labels, fallback names, date formatting, filter grouping, loading geometry, responsive layouts, and interaction safeguards are centralized here.
- **Server facets remain authoritative.** Filter counts come from `DeviceFilters`, not from the currently loaded page. This prevents counts from changing merely because another page has been fetched.

## Core Data Model

The central row shape is `DeviceRow`. It is a deliberately small view model rather than a full device record. Its important fields are:

| Area | Fields | Meaning |
| --- | --- | --- |
| Identity | `id`, `machineId`, `nickname`, `displayName`, `hostname` | Stable keys and the display-name candidates. |
| Lifecycle | `status` | Enrollment, managed, pending deletion, deleted, or related lifecycle state. |
| Connectivity | `connectivity`, `lastSeen` or `last_seen` | Current reachability and the most recent observed time. |
| Platform | `osType`, `operating_system`, `type` | Operating-system and device-type presentation data. |
| Customer | `organization`, `organizationId`, image fields | Customer label and optional image information. |
| Directory | `directoryUserLink`, `directoryUserName`, `directoryUserCount`, `directorySources` | Directory ownership and source information. |
| Attention | `clientOutdated`, `unreadNotificationCount` | Agent-version warning and unread notification count. |
| Filtering | `tags` | Device tag metadata used by tag filters. |

The source implementation is [`types.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/devices/types.ts).

## Display Surfaces

### Devices Panel View

`DevicesPanelView` is the page-level composition. It supplies the title, subtitle, back action, table or grid switch, page actions, toolbar, loading shell, optional customer warning, and the selected content surface.

The panel supports two view modes:

- **Table mode:** a responsive data table with column filters, row actions, pagination or infinite loading, optional directory columns, and a new-tab action.
- **Grid mode:** responsive device cards with filter dropdowns, result counts, unread indicators, and infinite-scroll sentinels.

The view keeps real chrome mounted during loading. It renders inert controls and skeleton rows or cards so that the page does not jump when data arrives. During a narrowing request, existing rows remain visible but dimmed instead of being replaced immediately by an empty state.

### Devices List

`DevicesList` is the reusable controlled list for hosts that already have a query or connection. Its `DevicesListNarrowing` shape contains:

- Search text.
- Lifecycle status values.
- Connectivity values.
- Operating-system values.
- Customer identifiers.
- Tag chips.

The list translates between its backend-oriented narrowing and table-oriented filter state. Lifecycle plus connectivity values are encoded together for the status funnel and decoded again when a user changes a column filter. The list keeps its toolbar when a filter produces no rows, because the toolbar is the way to recover from that state.

### Devices Grid

`DevicesGrid` renders one, two, or three columns according to the content breakpoint. Each card includes the resolved device name, customer, operating system, connectivity, lifecycle information, last-seen information, and optional unread notification action. Cards open through the host-provided `getDeviceHref` callback.

The grid uses a full page of cards as its loading form. When another page is being fetched, the next page is represented by the same card skeleton rather than by a smaller generic loader.

### Device Selector

The selector supports device assignment and targeting workflows such as script schedules, monitoring queries, and policies. It has two sub-tabs:

- **Available:** devices that can be added.
- **Selected:** devices currently selected or assigned.

The selector can operate fully client-side or in server mode. In server mode, the parent owns search, narrowing, tab changes, counts, bulk actions, and add or remove callbacks. This is required when the visible rows are only one page of a much larger assignment.

Selection modes are:

- **Specific devices:** choose individual rows.
- **Criteria:** select all current and future devices matching a rule, when the host supplies controlled mode state and criteria content.

The criteria option is disabled and labelled as coming soon when the consumer cannot persist a rule. On mobile, an unavailable option is removed rather than presented as an unusable row. Touch add and remove actions use a two-tap confirmation guard so an accidental tap does not immediately change assignment.

## Device Identity and Time Presentation

### Name Resolution

`getDeviceName` uses one stable fallback ladder:

1. User-defined nickname.
2. Display name.
3. Hostname.
4. Empty text.

`matchesDeviceName` searches both the rendered name and hostname using a case-insensitive substring match. Hostname remains searchable even after a nickname is assigned, matching server-side behavior.

### Last-Seen Values

The module supports both `lastSeen` and `last_seen` source spellings. It provides two forms:

- Relative text such as `Last Online: 5m ago` for compact device-name contexts.
- Viewer-local absolute date and time for table cells and tooltips.

A missing or invalid timestamp is represented by an em dash in structured cells. Loading cells remain blank or use their own skeleton so a placeholder is not mistaken for a real value.

## Lifecycle, Connectivity, and Agent Version

The module separates three concepts that were historically combined in one status tag.

### Lifecycle

`getDeviceLifecycleConfig` maps lifecycle values to labels, semantic variants, and optional icons. Important mappings include:

| Input family | UI label | Meaning |
| --- | --- | --- |
| `MANAGED`, legacy `ONLINE`, legacy `OFFLINE` | `MANAGED` | The device has reached the managed lifecycle. |
| `PENDING`, `ACTIVE` | `PENDING` | Enrollment or setup is still in progress. |
| `PENDING_DELETION` | `PENDING DELETION` | Teardown has started but is not complete. |
| `DELETED`, legacy `ARCHIVED` | `DELETED` | The device is no longer active. |
| `INACTIVE`, `IDLE` | `INACTIVE` | The device is not active without being in teardown. |
| `MAINTENANCE` | `MAINTENANCE` | Maintenance state. |
| `DECOMMISSIONED` | `DECOMMISSIONED` | Decommissioned state. |

`DeviceLifecycleTag` renders the lifecycle label and icon in the modern lifecycle display. A legacy display remains available for hosts that have not adopted the split representation.

### Connectivity

`getDeviceConnectivityConfig` uses only the `connectivity` field. `ONLINE` is online; any other value, including absent or null, is offline for display purposes. `DeviceConnectivityIcon` communicates:

- Green online icon for an online device.
- Red offline icon for a device that has reported but is not currently reachable.
- Grey unknown icon for a device that has never reported.

The tooltip computes relative time when it opens, not during row render, so a page left open does not show a stale relative value. The accessible name includes the state and exact last-seen time where available.

### Outdated Agent

`DeviceOutdatedIcon` is shown only when the server sets `clientOutdated` to true and the lifecycle is not archived or about to be archived. Archive states suppress the mark because reinstalling an agent would bring the deleted device back.

The warning copy is: `Outdated agent. Reinstall it to keep this device connected.` The indicator is keyboard focusable, touch-friendly, and isolated from the surrounding row click.

### Status Filter Compatibility

The UI treats `MANAGED` as a single value even when the backend still stores `MANAGED`, `ONLINE`, and `OFFLINE` separately. `expandDeviceStatuses` expands the UI value before a query is built, and `mergeStatusFacets` combines backend facet rows back into the UI value.

Connectivity and agent-version choices are represented as named filter sections. This preserves the existing status-column transport while allowing the modern display to expose dedicated Connectivity and Agent version groups.

The source implementations are [`device-status.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/devices/device-status.ts) and [`device-statuses.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/devices/device-statuses.ts).

## Filtering and Facets

`buildDeviceFilterOptions` converts server facets into user-facing options for lifecycle status, connectivity, agent version, operating system, customer, directory user, and directory source.

The filter behavior has several important invariants:

- Duplicate customer options are removed by identifier.
- Status labels are sentence-cased in funnels while status tags retain their designed capitalization.
- Agent version options are `Outdated` and `Up to date`, backed by `clientOutdated` facet rows.
- Connectivity options are ordered `Online`, then `Offline`.
- Status extra groups are omitted when their facet is unavailable, avoiding empty controls.
- Trash-oriented status options do not expose managed-only groups such as connectivity when those groups cannot narrow the trash result.
- Directory columns and their filters are opt-in.

`DevicesFilterToolbar` combines a tag-aware search input with the Device Tags modal. `DevicesGridFilters` mirrors table header funnels above the card grid. Both are controlled presentation components: the caller owns values, modal state, and URL or query updates.

## Directory Presentation

Directory-aware hosts can add USER and SOURCES columns. The directory helpers normalize values without discarding unknown server strings:

- User links: `PRIMARY` becomes `Primary user`, `SHARED` becomes `Shared`, and `NONE` becomes `No user`.
- Sources: Microsoft 365 becomes `M365`, and Google Workspace becomes `GOOGLE`.
- A primary user displays the user name and `Primary user` detail.
- A shared device displays `Shared` and a plural-safe recent-user count.
- A device with no linked user displays an em dash.

The same values are used in table cells, grid cells, and filter options so the list does not present conflicting labels across responsive layouts.

## Table Columns and Responsive Layout

The table column factory keeps the column set stable between loaded and loading states. Depending on the display mode and host options, it provides:

- Device identity and connectivity.
- Optional directory user and source columns.
- Lifecycle status or last-seen column, depending on the status display.
- Operating system.
- Customer.
- Optional row actions.
- Open in new tab.

The modern lifecycle display places the status funnel on the DEVICE column because the lifecycle tag follows the device name. It uses LAST SEEN as the separate time column. The legacy display retains a STATUS column with the last-seen line beneath the status tag.

The grid table layout pins action columns, supports a configurable maximum height, and can keep the header sticky. On narrow screens, columns are hidden according to their responsive metadata rather than being removed from the data model. The view-mode grid is distinct from the data-table grid layout: the former is a card tile view, while the latter is a compact row layout.

## Loading, Empty, and Pending States

Loading is propagated through `useLoadingScope` and host props. The module follows these rules:

- Keep the real toolbar and column labels mounted while loading.
- Render device-shaped skeleton rows or cards rather than generic blocks.
- Announce loading once through a loading region or screen-reader status.
- Do not show an empty state while the first request is unresolved.
- Dim stale rows during a narrowing refetch rather than unmounting them.
- Keep filters and the toolbar visible when narrowing returns zero rows.
- Hide the toolbar only for a genuinely pristine empty list where there is nothing to search.

These rules maintain layout stability and preserve keyboard focus during search and filter changes.

## Interaction and Accessibility Model

Status hints and row actions are designed for mouse, keyboard, and touch input.

- Connectivity and status icons are focusable and expose text alternatives.
- Pending status explains that OpenFrame is still connecting the device and that it becomes managed after setup.
- Outdated-agent and status hint clicks stop at the hint and do not open the row or card behind them.
- New-tab actions are buttons because the row itself is already a link.
- Unread notification indicators become links only when the host supplies a notification destination.
- Touch add and remove actions require a second tap after an armed tooltip, with a short guard window to ignore accidental double-tap ghosts.
- Disabled selector rows expose their reason through a tooltip wrapper because disabled buttons cannot receive hover or focus.

## Host Integration Contract

A host integrating the module should provide a `DevicesViewConfigProvider` above its device surface. The provider can supply:

- `getDeviceHref` for row and card navigation.
- `getDeviceNotificationsHref` for device notification links.
- `resolveImageUrl` for customer image paths and hashes.
- `isMobileShell` for shell-specific selector behavior.

The host should also:

1. Fetch a device connection and map each result to the `DeviceRow` fields used by the selected surface.
2. Fetch facet counts in the same scope as the rows.
3. Store narrowing state in the URL, local state, or query variables.
4. Expand UI status values before sending backend filters and merge facet values before rendering them.
5. Pass server totals rather than using the number of currently loaded rows when pagination is active.
6. Provide page-size information when skeleton geometry must match a paginated or infinite list.
7. Supply route and image callbacks when the surface should be interactive rather than a static preview.

No route is defined by this module. Hosts decide where device details, trash, and notifications live.

## Dependency and Ownership

The device feature code documented here comes from the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core`, consumed by OpenFrame OSS Frontend at the pinned preview package URL recorded in the repository ecosystem metadata. The shared UI primitives include data tables, cards, tags, tooltips, loading scopes, filtering controls, and navigation helpers from that same library.

For implementation details, use the verified source files linked throughout this document. The repository-specific application layer remains responsible for queries, routing, authentication, and deployment.

## Primary Source Files

- [`devices-panel-view.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/devices/devices-panel-view.tsx) — page composition and view switching.
- [`devices-list.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/devices/devices-list.tsx) — controlled list narrowing and table integration.
- [`devices-grid.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/devices/devices-grid.tsx) — responsive card grid.
- [`devices-table-columns.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/devices/devices-table-columns.tsx) — table and grid cell definitions.
- [`device-selector.types.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/devices/device-selector/device-selector.types.ts) — selector contracts and server mode.
- [`device-filter-options.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/devices/device-filter-options.ts) — facet-to-filter mapping.
- [`devices-view-config.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/devices/devices-view-config.tsx) — host integration context.

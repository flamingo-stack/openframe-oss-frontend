# Software

The Software module is the web application's fleet software-management surface. It lets operators browse software titles and vulnerabilities, inspect software installed on devices, configure automatic updates, submit install or update actions, schedule those actions, and inspect per-device execution results.

The module is implemented under `apps/web/src/app/(app)/software`. It is a client-rendered React and Relay feature that uses GraphQL connections for inventory, action, vulnerability, and device data. Shared UI primitives, package-manager metadata, update-policy fields, and table behavior come from the pinned `@flamingo-stack/openframe-frontend-core` package.

## Scope And Responsibilities

The module has four closely related responsibilities:

- **Software inventory:** Present one row per software title across the fleet and reuse the same table model for device-level inventory.
- **Vulnerability visibility:** Present fleet-wide vulnerabilities and the devices exposed to a selected vulnerability.
- **Software operations:** Build install, update, and scheduled-action requests for selected packages or an existing software title.
- **Lifecycle management:** Configure automatic updates, display action status, and expose detailed run logs and processed-device counts.

The module deliberately keeps route-level layout, list state, query boundaries, and row rendering separate. This allows search, filters, pagination, loading placeholders, and error handling to remain usable while record-specific data is still loading.

## Architecture Overview

```mermaid
flowchart LR
    User["Operator"] --> Navigation["Software Tab Navigation"]
    Navigation --> Inventory["Software Inventory"]
    Navigation --> Vulnerabilities["Vulnerability Inventory"]
    Inventory --> ListFrame["Shared List Frame"]
    Vulnerabilities --> ListFrame
    ListFrame --> Relay["Relay GraphQL Queries"]
    Relay --> Backend["Software and Fleet API"]
    Inventory --> Detail["Software Detail"]
    Detail --> DeviceInventory["Software on Device"]
    Detail --> AutoUpdate["Auto-update Form"]
    Inventory --> ActionForm["Install or Update Form"]
    ActionForm --> Bundle["Draft Device Bundle"]
    Bundle --> Submit["Submit or Schedule Action"]
    Submit --> ActionList["Software Actions"]
    ActionList --> ActionDetail["Action Detail and Logs"]
    ActionDetail --> Relay
    AutoUpdate --> Bundle
    AutoUpdate --> Relay
```

### Main Data Paths

1. A list view reads URL-backed search, filter, sort, and cursor state from `SoftwareListFrame`.
2. The appropriate list table converts that state into GraphQL variables and reads one connection page through Relay.
3. Shared table components render rows, empty states, pagination, refresh controls, and device or vulnerability details.
4. An operator selects software and devices in an action form. The form creates or uses a draft bundle, converts UI values into mutation inputs, and submits immediately or with a schedule.
5. The action list displays dispatched and scheduled work. A non-scheduled row links to a detail view whose independently suspended islands show the header, summary, and device logs.

## Module Structure

The source tree is organized around shared frames and feature-specific surfaces:

```text
apps/web/src/app/(app)/software/
├── components/
│   ├── action-detail/
│   ├── action-form/
│   ├── action-list/
│   ├── auto-update/
│   ├── shared/
│   ├── software-detail/
│   ├── software-list/
│   ├── vulnerability-detail/
│   └── vulnerability-list/
```

The core responsibilities of these areas are:

| Area | Responsibility |
| --- | --- |
| `action-detail` | Loads one software run and presents its title, summary, package version, result phases, and device logs. |
| `action-form` | Searches package catalogs, converts package and policy values, assigns devices, and submits install or update work. |
| `action-list` | Queries the action connection, exposes server-backed facets, renders statuses, and handles cursor paging. |
| `auto-update` | Seeds a draft device bundle from saved policy assignments and enables or disables automatic updates. |
| `shared` | Provides the page shell, section navigation, list state, server sorting, summary cards, and common display values. |
| `software-detail` | Displays a software title and the device-level tabs associated with it. |
| `software-list` | Queries fleet-wide software titles and selects the optional adoption-aware query. |
| `vulnerability-detail` | Lists devices affected by a vulnerability. |
| `vulnerability-list` | Queries and renders fleet-wide vulnerability rows. |

## Shared Page And List Infrastructure

### Page Shell And Section Navigation

`SoftwarePageShell` supplies the common section switcher, content padding, and `ContentErrorBoundary`. The error boundary is intentionally inside the padded region so an error fallback preserves the page's visual alignment. `SoftwareTabNavigation` treats the three top-level surfaces as separate routes and performs navigation without maintaining tab state locally.

`DetailTitle` is used by record pages whose title comes from the record itself. It keeps the Back action available during loading and when a record cannot be found. `SummaryCard` lays out labelled values and supports loading-aware value and icon placeholders.

### URL-Backed List State

`SoftwareListFrame` is the shared state owner for software and vulnerability-related lists. It provides:

- Debounced search stored in URL parameters.
- Cursor pagination with cursor reset when narrowing changes.
- Server-side sorting through `useServerSort` when a surface supports sorting.
- Independent filter selections for each funnel.
- Deferred query variables so the current rows remain visible during refetch.
- A sticky toolbar and optional narrow-layout filter modal.
- Loading and empty-state coordination between the toolbar and child table.

The frame hands a render-props object to each list. The child owns its GraphQL connection and translates the frame's selections into the connection's filter input. This prevents software and device tabs from developing different search, paging, or loading semantics.

```mermaid
flowchart TD
    Url["URL Parameters"] --> Frame["Software List Frame"]
    Input["Search, Filter, Sort"] --> Deferred["Deferred Query State"]
    Frame --> Deferred
    Deferred --> Variables["GraphQL Variables"]
    Variables --> Connection["Paged GraphQL Connection"]
    Connection --> Rows["Rows and Page Info"]
    Rows --> Table["Shared Table"]
    Table --> Frame
```

## Software Inventory

`SoftwareListView` is the fleet-wide inventory page. `SoftwareListTable` reads the `softwares` connection one cursor page at a time and converts each node into the shared `SoftwareTable`. The query sends server-side search and software filters. When the software-adoption feature is enabled, the table uses a separate operation that includes adoption fields; this avoids naming fields unsupported by older backends.

The inventory surface supports:

- Fleet-wide aggregation by software title.
- Server-side search and filter values supplied by `useSoftwareListFilters`.
- URL-preserved cursor paging and stale-cursor recovery.
- Auto-refresh and pending-state dimming while a new page is read.
- A distinct no-software empty state versus a search or filter mismatch.
- Reuse by device software tabs through the shared table and list-frame model.

`SoftwareListViewProps` defines the page title, empty-state copy, and feature-flag loading state. The table's loading scope renders the table shape without starting a query, which keeps the first frame stable while the module flag resolves.

## Software Details And Device Status

`SoftwareDetailView` composes record content with tabs. The title and summary can load independently from the tab lists, so the tab strip, search controls, and list skeleton do not wait for the software record. Device-level software status is normalized by `SOFTWARE_ON_DEVICE_STATUS`:

- **Up to date:** no attention tag.
- **Outdated:** error-style attention tag.
- **Scheduled:** warning-style tag for a pending update.
- **Uninstalling:** in-flight outline tag.
- **Scheduled uninstall:** warning-style tag.

The exposed filter options intentionally focus on the states that currently have backend-supported fleet meaning. The presentation map is the single source for both filter labels and row tags.

## Install, Update, And Scheduling Forms

### Package Selection

`PackageSearchField` searches a package-manager catalog using a debounced Relay query. It supports Homebrew, Chocolatey, and winget-compatible manager values supplied by the shared feature package. The first catalog listing is deferred so the field is interactive immediately, and the selected package is retained when a later search changes the result set.

Homebrew package identity includes both the package ID and package type because a formula and cask can share a name. `PackageInput` converts selected rows into mutation-ready values and rejects submission while any package row is empty.

For an update of an existing title, `SoftwareActionTitle` carries the title ID and name instead of package rows. The server then selects the package that manages that title on each target device.

### Update Policy Conversion

`PackageUpdateSettingsInput` and `SoftwareAutoUpdateInput` are the mutation-facing representations of the UI policy. The conversion helpers enforce the following rules:

- A waiting policy may have a deadline; a force policy has no deadline.
- Countdown seconds are always passed through.
- Auto-update can reuse the action's settings or supply its own policy.
- Saved server settings are converted back to UI policy values with a default deadline fallback.

### Device Assignment

`useBundleDeviceAssignment` manages the draft bundle's device picker. Single-device changes use Relay optimistic updates and guard each device against duplicate in-flight clicks. Add-all and remove-all operations send the current filter and search to the server because the browser may only have loaded one page of matching devices. Bulk operations lock the picker, then refresh both assigned and available connections from the network.

```mermaid
sequenceDiagram
    participant Operator
    participant Form as "Action Form"
    participant Bundle as "Draft Bundle"
    participant API as "GraphQL API"
    participant Devices as "Target Devices"

    Operator->>Form: Choose package and action
    Form->>Bundle: Create or update device selection
    Operator->>Form: Add or remove devices
    Form->>API: Commit assignment mutation
    API-->>Bundle: Optimistic or confirmed assignment
    Operator->>Form: Submit now or schedule
    Form->>API: Submit software bundle
    API-->>Form: Execution IDs or schedule result
    API->>Devices: Dispatch install or update work
```

### Submission

`useSoftwareActionSubmit` validates the client-obvious failures before committing the mutation:

- Every package row must contain a package, unless the form targets an existing software title.
- At least one device must be selected.
- A scheduled action needs a date and time that are not in the past.

The server remains authoritative for complete bundle validation. Immediate submissions return execution IDs; a single-package, single-run response is checked with a network-only lookup and navigates to the run detail when the run already exists. Scheduled submissions return to the actions list because their run is not yet dispatched.

## Auto-Update Configuration

`SoftwareAutoUpdateForm` configures automatic updates for one software title. It reads the saved policy through a Relay fragment, seeds a draft bundle with the policy's machine IDs, and limits selection to managed devices on the relevant operating system or package-manager systems.

Saving follows two paths:

- **Enable:** validates that at least one device is selected and calls `turnOnSoftwareAutoUpdate` with the software ID, bundle ID, and converted policy.
- **Disable:** calls `turnOffSoftwareAutoUpdate` for the software title. If the policy is already disabled, it leaves without a mutation.

After a successful save, the policy record is invalidated so a later visit reads authoritative settings from the server. The completed bundle is marked submitted rather than discarded because it now represents policy history.

## Software Actions And Statuses

`SoftwareActionsTable` queries the `softwareActions` connection. Its rows represent both dispatched install or update runs and scheduled work that has not fired yet. Search and action, engine, and status facets are sent to the server; the facet options are derived from values that occur for the tenant.

Scheduled rows have synthetic or not-yet-openable identifiers and therefore do not expose a detail link. Other rows link to the action detail route through the route registry. `ActionStatusPresentation` normalizes backend status values into labels and visual variants:

| Backend state | Display | Meaning |
| --- | --- | --- |
| `SCHEDULED` | Scheduled | Work exists but has not started. |
| `IN_PROGRESS` | In Progress | Devices are processing the action. |
| `WAITING` | Waiting | An update is waiting for user or device-side conditions. |
| `COMPLETED` or backend `SUCCESS` | Success | The action finished successfully. |
| `FAILED` | Failed | The action did not complete successfully. |

The compatibility mapping for `SUCCESS` allows a backend rename to be displayed correctly before the local generated schema catches up.

## Action Detail And Logs

`SoftwareActionDetailView` queries one `SoftwareActionRun` and divides the result into three independently suspended islands:

1. **Header:** identifies whether the record is an install or update and supplies record actions.
2. **Summary:** presents package and run-level information.
3. **Logs:** renders per-device results through the shared executions table shell.

This design avoids holding back the search toolbar while the record loads. `ActionDetailLogs` renders table rows during loading and renders nothing when the supplied ID is not a real run. `ActionPackageVersion` separately reads the latest catalog version and degrades to an empty value on failure so an external catalog issue does not take down the action page.

`useResultPhases` manages expandable per-row result panels. Its context keeps table column definitions stable while each row reads live opening, open, and closing phases. A closing panel is unmounted after its transition completes, preventing stale result content from remaining below a collapsed row.

`ProcessedDevicesCount` presents progress as a responded-versus-total value, such as `3/10`, while action status and result phases provide the lifecycle detail.

## Vulnerability Inventory And Affected Devices

`VulnerabilityListTable` queries the fleet-wide `vulnerabilities` connection. It intentionally supports search and cursor pagination but not sorting or facets because the current vulnerability API does not provide meaningful server-side narrowing for those controls.

`VulnerabilityDevicesTable` queries `vulnerabilityDevices` for a selected CVE and reuses the shared device table body. The API can expose multiple Fleet hosts for one machine, so the table deduplicates rows by machine identity before rendering. Pagination still uses the server edge count to detect stale or empty pages. Search remains available, while device facets are omitted because the connection does not accept a device filter.

## Loading, Error, And Empty-State Behavior

The module consistently uses loading scopes and local Suspense boundaries:

- Loading scopes render real table columns, labels, and skeleton rows without issuing duplicate reads.
- Query islands allow independent portions of a detail view to resolve.
- Stale cursor boundaries drop an invalid URL cursor and recover the first valid page.
- Content errors are contained by the page shell and retain the surrounding layout.
- Empty states distinguish no tenant data from a search or filter that matches nothing.
- Pending refetches keep prior rows visible and prevent transient empty-state flashes.

This behavior is especially important for action details and fleet lists, where a full-page fallback would hide controls that do not depend on the slow query.

## Core Component Inventory

The provided core components map to these implementation concerns:

- **Action details:** `ActionDetailLogsProps`, `ActionPackageVersionProps`, `ActionIslandProps`, `SoftwareActionDetailViewProps`, `ResultPhases`, and `ResultPhasesBinding`.
- **Action forms:** `PackageSearchFieldProps`, `SoftwareActionTitle`, `PackageInput`, `PackageUpdateSettingsInput`, `SoftwareAutoUpdateInput`, `UseBundleDeviceAssignmentOptions`, `SoftwareActionForm`, `SoftwareActionSubmit`, and `SoftwareActionSubmitOptions`.
- **Action lists:** `ActionStatusPresentation`, `SoftwareActionSelections`, and `SoftwareActionFilterOptions`.
- **Automatic updates:** `SoftwareAutoUpdateFormProps` and `SoftwareAutoUpdateTitle`.
- **Shared layout and state:** `DetailTitleProps`, `ProcessedDevicesCountProps`, `SoftwareListFrameRenderProps`, `SoftwarePageShellProps`, `SoftwareTabNavigationProps`, `SummaryField`, `ServerSort`, `ServerSortInput`, and `UseServerSortOptions`.
- **Software and vulnerability surfaces:** `SoftwareOnDeviceStatusPresentation`, `SoftwareDetailViewProps`, `SoftwareListTableProps`, `SoftwareListViewProps`, `VulnerabilityDevicesRowsProps`, `VulnerabilityDevicesTableProps`, and `VulnerabilityListTableProps`.

The source definitions for these components are in the repository's `apps/web/src/app/(app)/software` tree. The module also consumes shared UI and feature contracts from `@flamingo-stack/openframe-frontend-core`, pinned in this repository to the package snapshot recorded by the build graph.

## Dependencies And Integration Boundaries

The Software module integrates with the following boundaries:

- **Relay and GraphQL:** All inventory, detail, device assignment, policy, and action operations use generated Relay query and mutation types.
- **Shared frontend core:** Package search, software rows, update-policy fields, loading primitives, tables, tags, device filters, and package-manager labels are supplied by `@flamingo-stack/openframe-frontend-core`.
- **Application route registry:** Navigation to software lists, details, actions, and related pages uses the local `routes` registry rather than hard-coded URLs.
- **Device and assignment infrastructure:** Draft bundles and assignment updaters provide the common device-selection behavior used by other fleet operations.
- **Feature flags:** Adoption and update-notification behavior can change the selected query or default policy without changing the page structure.

## Maintenance Guidance

When changing this module:

1. Keep URL state, deferred query state, and live control state distinct. Search and filter controls should respond immediately while queries may lag.
2. Preserve the separate GraphQL operation for optional adoption fields unless every supported backend exposes those fields.
3. Keep server-side bulk assignment semantics. Never infer “all devices” from the currently loaded client page.
4. Add new action or device statuses to the exhaustive presentation maps and decide whether they should be filterable, tagged, or treated as in-flight.
5. Preserve independent Suspense boundaries for detail islands so loading one record section does not hide unrelated controls.
6. Add new source links only after verifying the file exists in the repository; keep visible documentation names in Title Case and file paths in snake_case.

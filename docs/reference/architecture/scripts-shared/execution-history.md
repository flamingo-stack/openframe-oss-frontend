# Execution History

The Execution History module provides the shared execution-list experience for script operations. It converts Relay execution data into a consistent UI model, presents executions in a responsive table or card layout, and coordinates search, filtering, date ordering, pagination, loading, and navigation.

The module is implemented in the scripts shared area and is reused by execution lists associated with scripts, schedules, schedule-run details, and software action logs. Its primary responsibility is presentation and query-state coordination; the parent feature supplies the Relay operation and selects the execution connection.

## Module Scope

The module contains four core areas:

- **Execution Table** — `ExecutionsTable`, `ExecutionsTabShell`, paging state, table columns, row actions, empty states, and responsive layouts.
- **Execution Identity** — `Initiator`, identity normalization, avatars, deleted-user presentation, and employee-page navigation.
- **Execution Presentation Helpers** — status labels, status variants, in-flight detection, privilege labels, initiator names, initials, and combined command output.
- **Facet Options** — conversion of server-provided facet values into filter options that preserve backend filter values and counts.

The module does not own the parent Relay queries. Instead, the parent supplies query-specific children to the shared shell, which keeps the common user experience identical across execution lists.

## Architecture Overview

```mermaid
flowchart TD
    ParentList["Script, Schedule, Run, or Software List"] --> Shell["ExecutionsTabShell"]
    Shell --> QueryState["URL Query State"]
    Shell --> Deferred["Deferred Query Variables"]
    Deferred --> RelayContent["Parent Relay Content"]
    RelayContent --> Fragments["Execution Fields and Facets"]
    Fragments --> Normalizer["toUiExecution and Facet Mapping"]
    Normalizer --> Table["ExecutionsTable"]
    Table --> LiveTable["LiveTable"]
    Table --> SharedCells["Execution Feature Cells"]
    Table --> Filters["Filter Modal and Column Filters"]
    Table --> Details["Execution Details Navigation"]
    Identity["Initiator Identity"] --> Table
    Helpers["Execution Presentation Helpers"] --> Normalizer
    Helpers --> SharedCells
    Facets["Facet Options"] --> Filters
```

The architecture separates responsibilities deliberately:

1. The shell owns URL-backed controls, sticky toolbar behavior, deferred query state, and the loading boundary.
2. Parent list content owns the Relay query and connection-specific data selection.
3. The table owns row normalization, column behavior, filtering controls, actions, and empty-state decisions.
4. Shared helpers ensure that the table and individual execution details use the same status and output semantics.
5. Shared frontend-core components supply visual cells, table infrastructure, loading behavior, icons, and hooks.

## Core Components

### ExecutionsTable

`ExecutionsTable` is the central presentation component. It accepts normalized `UiExecution` rows and renders the execution list through `LiveTable`.

Its responsibilities include:

- Defining the execution columns and their card/grid renderers.
- Applying status, device, and initiator facet filters.
- Hosting the dispatched-date range and sort control on the Execution column.
- Rendering execution output, status, device, source, initiator, and timestamp cells.
- Providing a row action to copy the backend execution identifier.
- Opening execution details in a new tab through the application route helper.
- Preserving access to filters when a filter or search produces no rows.
- Supporting either cursor paging or infinite scrolling.
- Reporting an unfiltered empty state to the surrounding shell so the shell can hide its toolbar.

The table uses the database-facing identifiers as filter values while displaying human-readable labels. For example, the Device column filters by `machineId` even though the cell displays the machine name and organization.

### ExecutionsTabShell

`ExecutionsTabShell` is the shared state and layout boundary around each execution list. It provides:

- Debounced search input.
- URL-backed status, device, initiator, date, and sort parameters.
- Cursor reset behavior when a filter, search term, or date range changes.
- Sticky search toolbar and calculated table-header offset.
- Mobile filter modal state.
- Table layout selection and persisted table settings.
- Suspense-based loading behavior.
- Deferred query variables so existing rows remain visible and dimmed while a new result is fetched.

The shell has two modes:

- **Paged mode** — used by script and schedule execution tabs. The search is sent to the server and the cursor is managed by `useCursorPager`.
- **Client-search mode** — used when the parent query must reserve the server search argument for a narrower scope, such as a particular schedule run. The typed value is applied to already loaded rows with `narrowExecutions`.

### UiExecution

`UiExecution` is the table's normalized row model:

| Field | Purpose |
| --- | --- |
| `id` | Global execution identifier used for row identity and detail navigation. |
| `executionId` | Human-facing or backend execution identifier shown in the Execution column and copy action. |
| `status` | Raw execution status used by shared status cells and filters. |
| `timestamp` | Formatted dispatched timestamp. |
| `machineId` | Backend device identifier used by the device filter. |
| `machineName` | Display name for the device. |
| `organization` | Customer or organization associated with the device. |
| `initiator` | Normalized person who dispatched the execution. |
| `scriptName` | Optional script name, primarily useful for schedule lists. |
| `source` | Execution source such as scheduled, AI assistant, or manual. |
| `result` | Combined output from standard output, standard error, and dispatch error. |

`toUiExecution` reads the inline execution fragment, formats the dispatch timestamp, resolves device information, normalizes the initiator, and calls `executionOutput` to preserve all available output channels.

### Initiator

`Initiator` is the normalized identity used by execution rows and related run views. It includes the global user identifier, display name, initials, optional image, and deleted-user state.

`toInitiator` handles incomplete or missing user data. Names are resolved in this order:

1. First name and last name.
2. Email address.
3. `Unknown`.

Initials use the first letters of the first and last names, then fall back to the first two email characters, and finally use `UN` for an unknown person.

The identity renderer distinguishes three cases:

- A normal user receives a round image avatar with initials fallback.
- A deleted or self-deleted user receives the deleted-user avatar and error-colored name.
- An unknown user remains readable without attempting employee-page navigation.

When an initiator has an identifier, the identifier is decoded before building the employee detail link. In a table row, the employee name opens in a new tab and opts out of the row's execution link so nested navigation remains valid.

### Execution Presentation Helpers

The execution helpers centralize display rules used by both the history table and an individual execution details view.

#### Status Presentation

The status map is sourced from the shared frontend-core status presentation and is typed exhaustively against the generated `ScriptExecutionStatus` enum. This guarantees that adding a backend status causes a type-checking failure until a label, color variant, and in-flight behavior are defined.

The helpers expose:

- `executionStatusLabel` — converts raw status values into human labels, including the special `SUCCESS` to `Completed` presentation.
- `executionStatusVariant` — returns the visual tag variant, defaulting to grey for unknown values.
- `isExecutionInFlight` — identifies queued or running executions that have not reached a final state.

Unknown or absent status values remain safe to render: a known value uses its configured presentation, an unknown value is shown as text, and an absent value uses the shared empty-value representation where applicable.

#### Output Combination

`executionOutput` joins non-empty `stdout`, `stderr`, and `error` values in that order, separating them with blank lines. It intentionally retains every channel rather than selecting only the first non-empty value. This preserves useful progress output alongside an error message when a run fails.

#### Privilege Labels

Privilege levels are mapped to the user-facing labels `System`, `User`, and `Elevated User`. The mapping is exhaustive against the generated privilege enum.

### Facet Options

`FacetOption` is the table-friendly representation of a server facet. It keeps:

- `id` for the UI option identity.
- `label` for display.
- `value` for round-tripping into a backend filter.
- `count` for result counts in filter controls.

`facetToSortedOptions` preserves each facet value verbatim and sorts options by label. This is important because initiator values must remain user identifiers and machine values must remain machine identifiers when they travel through URL state and GraphQL filters.

`facetFilter` returns a pending filter descriptor when facet data has not arrived. The loading table therefore keeps the filter affordance visible but inert instead of changing its column structure between loading and loaded states.

## Query And State Model

```mermaid
flowchart LR
    Input["Search or Filter Input"] --> Url["URL Parameters"]
    Url --> Parsed["Parsed Search, Filters, Date, and Sort"]
    Parsed --> Vars["GraphQL Filter and Sort Variables"]
    Vars --> Deferred["Deferred Variables"]
    Deferred --> Fetch["Relay Query"]
    Fetch --> Rows["Execution Connection"]
    Rows --> Normalize["Normalize Rows"]
    Normalize --> Render["Render Table"]
    Render --> Input
```

### URL Parameters

The shell stores the following control values:

- Search text.
- Selected status values.
- Selected machine identifiers.
- Selected initiator identifiers.
- Inclusive local date range.
- Optional sort direction, with newest-first descending order as the default.

Paged tabs apply a prefix so multiple execution tabs can coexist on the same details page without sharing search or cursor state. Changing any content-affecting value resets the cursor. The reset and the filter update are written together so a cursor from an older result set cannot be sent with new filters.

### Search Behavior

Search input is locally responsive and writes its applied value after a 300 millisecond debounce.

In paged mode, the applied search becomes the server query's `search` argument. Client-side narrowing is intentionally not performed because narrowing a single page would make counts and cursor navigation misleading.

In client-search mode, the server search remains reserved for the parent scope. The typed value is passed as `narrowSearch`, and `narrowExecutions` searches the loaded rows across:

- Execution identifier.
- Machine name.
- Organization.
- Initiator name.
- Script name.
- Combined result output.
- Human-readable status label.

An empty search term returns the same array instance, avoiding unnecessary work for callers whose search is server-side or inactive.

### Date Filtering And Ordering

The Execution column displays the dispatched timestamp, so its header owns both the date range and ordering control. The selected local days become inclusive UTC instant bounds before they are sent to the backend.

The shell always sends an explicit sort object using `dispatchedAt`. This keeps the visible sort direction aligned with the query instead of depending on an undocumented backend default.

The default descending direction is omitted from the URL. An ascending selection is retained as an explicit URL value.

### Deferred Updates

`useDeferredQuery` keeps the current rows mounted while a filter, search term, sort direction, or page change is being fetched. During this interval:

- The filter controls reflect the user's current selection.
- The existing rows remain visible.
- The table is marked pending and can dim stale content.
- The header remains mounted.
- The loading boundary is used for initial or suspended content rather than every interaction.

This prevents a filter interaction from briefly replacing a usable table with a full skeleton.

## Table Structure And Interaction

### Column Model

The shared table declares these columns:

| Column | Display Behavior | Filtering Or Action |
| --- | --- | --- |
| Execution | Dispatched timestamp and execution identifier. | Date range and sort direction. |
| Status | Shared status cell and human label. | Multi-select status facet. |
| Device | Machine name and organization. | Multi-select machine identifier facet. |
| Executed By | Avatar, initiator name, source badge, and optional script name. | Multi-select initiator identifier facet. |
| Result | Combined execution output. | No column filter. |
| Actions | Actions menu. | Copy execution identifier. |
| Open | New-tab action. | Opens execution details. |

The same column declaration supplies loading and loaded layouts. This prevents column drift between the skeleton and the populated table.

### Card And Grid Layouts

The module supports the application's table-layout gate:

- Card rows are the default.
- Lists that provide table settings can follow the application grid-table flag.
- The loading table receives the same layout decision as the loaded table.
- Grid cells use dedicated shared frontend-core renderers for timestamp, status, device, initiator, and result content.

A list that does not provide a table-settings key remains in card-row mode, even when the global grid feature is enabled.

### Row Navigation And Actions

A row links to the execution detail view through the centralized scripts route helper. Interactive controls mark themselves as outside the row click target:

- The initiator name opens the employee detail page in a new tab.
- The actions menu can copy the execution identifier.
- The open control opens execution details in a new tab.

The copy action reports success or failure through the shared toast hook.

## Loading And Empty States

```mermaid
stateDiagram-v2
    [*] --> Loading
    Loading --> Loaded: "Rows or facets arrive"
    Loading --> Empty: "Initial query has no executions"
    Loaded --> Pending: "Search, filter, sort, or page changes"
    Pending --> Loaded: "Deferred query resolves"
    Pending --> Loading: "Suspense boundary is entered"
    Loaded --> FilteredEmpty: "Active search or filter matches nothing"
    FilteredEmpty --> Loaded: "Search or filter is cleared"
    Loading --> Loaded: "Later page is available"
```

The table distinguishes an unfiltered empty list from an empty filtered result:

- **Unfiltered empty** — uses the caller-provided empty-state copy and hides the search toolbar because there is nothing to search.
- **Filtered or searched empty** — uses a `No executions found` message and keeps the controls available so the user can recover.
- **Client-search with more pages** — continues loading pages before declaring that no execution matches, because the current page is not the complete search space.
- **Later paged page with no rows** — keeps the table and footer so the user can return to the first page.

Loading columns contain the same visual structure as the loaded table. Facet controls are pending rather than absent, and execution actions are inert while loading.

## Paging Modes

### Cursor-Paged Tabs

Script and schedule execution tabs use cursor pagination with a page size of 20. The pager exposes First, Previous, and Next navigation and stores its cursor in the URL under the tab-specific prefix.

The stale-cursor boundary protects against cursors that were produced under a different filter or sort state. If a cursor is stale, it is dropped and the list can be read again from a valid position.

### Infinite-Scroll Lists

Schedule run details and software action logs can use infinite scrolling. These lists can narrow already loaded rows on the client when the server's search argument is reserved for a parent scope.

The table receives the number of loaded rows separately from the number of visible rows. This matters when a newly fetched page contains no row matching the client term: the footer must continue requesting pages rather than treating the unchanged visible count as a stalled fetch.

## Data And Dependency Flow

```mermaid
flowchart TD
    GraphQL["Relay Execution Connection"] --> Fields["executionFields Fragment"]
    GraphQL --> FacetData["executionFacets Fragment"]
    Fields --> Ui["UiExecution"]
    FacetData --> Options["ExecutionFacetOptions"]
    Ui --> Columns["Execution Columns"]
    Options --> Columns
    Status["Frontend-Core Status Presentation"] --> StatusHelpers["Status Helpers"]
    StatusHelpers --> UiSearch["Search and Status Cells"]
    IdentityData["Initiator GraphQL Node"] --> Identity["Initiator"]
    Identity --> InitiatorCell["Initiator Cells"]
    Columns --> Table["LiveTable"]
    Table --> User["Execution History User Interface"]
```

The module consumes the following shared capabilities:

- **OpenFrame frontend core** — loading suspense, table primitives, filters, icons, shared execution cells, status presentation, avatars, and layout support.
- **Relay and generated GraphQL types** — inline execution and facet fragments, filter input types, sort input types, and connection data.
- **Application hooks** — URL parameter state, cursor pagination, deferred query handling, sticky toolbar measurement, table-layout gating, and toasts.
- **Application utilities** — date-range conversion, date formatting, route construction, global identifier decoding, image URL resolution, and empty-value rendering.

The module does not fetch execution data directly. The parent list selects the appropriate connection and passes the resulting fragment references into the shared table flow.

## Process Flows

### Rendering A Loaded Execution

1. A parent Relay query returns an execution edge and its inline execution fragment.
2. The parent calls `toUiExecution`, optionally supplying a script name.
3. The normalizer formats the dispatch timestamp and resolves device, organization, source, initiator, and output values.
4. Server facets are converted into status, device, and initiator options.
5. `ExecutionsTable` builds the shared column definitions.
6. `LiveTable` renders card or grid cells, row navigation, actions, and pagination behavior.

### Applying A Filter

1. The user selects one or more status, device, or initiator values.
2. The table converts column filter state into a record keyed by backend-compatible filter names.
3. The shell writes the values to URL state and resets a paged cursor when necessary.
4. Query variables are recomputed with the selected filters and dispatched-date bounds.
5. Deferred state keeps the old rows visible while the new query runs.
6. The resulting rows and facet counts replace the stale table data.

### Searching A Narrowly Scoped List

1. The user types into the shared search input.
2. The input updates immediately while the URL value is debounced.
3. The parent scope keeps the server search argument reserved for its required execution scope.
4. The shell exposes the debounced term as `narrowSearch`.
5. `narrowExecutions` searches all currently loaded row fields and the human-readable status label.
6. Infinite scrolling continues until all relevant pages have been inspected or a match is found.

## Extension Guidance

When adding an execution-list consumer:

1. Reuse `ExecutionsTabShell` rather than implementing separate search or filter state.
2. Use paged mode when the server search represents the user's full search term.
3. Use client-search mode only when the server search argument is required to preserve a parent scope.
4. Normalize rows through `toUiExecution` so all lists share timestamp, device, initiator, and output behavior.
5. Supply server facets through the execution facet fragment and convert them with `useExecutionFacetOptions`.
6. Pass a distinct table settings key when the list should participate in the grid-table feature.
7. Preserve the shared `dispatchedAt` sort semantics and cursor reset behavior.
8. Extend the exhaustive status presentation before displaying a newly introduced backend status.
9. Keep row-level controls outside the row navigation target.
10. Add links only through existing route helpers; do not duplicate route strings in the table.

## Operational Considerations

- A missing initiator is expected and must remain renderable as `Unknown` rather than causing the row to fail.
- Deleted users retain useful historical identity information while receiving distinct error styling.
- Execution output may contain multiple meaningful channels; do not collapse it to the first non-empty value.
- Facet option values must remain backend identifiers, even when labels are sorted for display.
- Client-side narrowing is incomplete until all relevant infinite-scroll pages have been loaded.
- Date selections are inclusive by day and should be converted through the shared date utilities.
- Status presentation must remain exhaustive so backend enum changes cannot silently degrade the UI.

## Source Components

The module's core implementation is organized as follows:

- `executions-table.tsx` — table model, columns, shell, paging, filters, loading, and empty states.
- `initiator-identity.tsx` — initiator normalization, avatars, names, and employee navigation.
- `execution-helpers.ts` — status, privilege, initiator, and output presentation helpers.
- `facet-options.ts` — server facet normalization and pending filter descriptors.

These files form one shared execution-history surface rather than independent feature implementations. Changes to row shape, status presentation, filter values, or URL state should be evaluated across every list that uses the shared shell.
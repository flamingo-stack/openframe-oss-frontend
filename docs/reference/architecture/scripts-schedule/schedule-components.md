# Schedule Components

The Schedule Components module provides the presentation layer for schedule details in the Scripts area. It combines schedule lifecycle confirmations, trigger-aware navigation, execution-history data loading, run-table rendering, and responsive script inspection into reusable React components.

The module is located under `apps/web/src/app/(app)/scripts/schedule/components`. It is a child of the Scripts Schedule feature and works with the schedule hooks, schedule utilities, shared script components, and the shared execution-table infrastructure.

## Responsibilities

The module is responsible for:

- Confirming transitions between active and archived schedule states.
- Describing the schedule detail tabs and selecting the tab set for a schedule trigger.
- Loading and presenting paginated execution history for one schedule.
- Mapping schedule runs into table rows, status facets, actions, and navigation links.
- Displaying each scheduled script's effective arguments, environment variables, timeout, and source.
- Preserving responsive behavior across desktop and phone layouts.
- Coordinating loading, empty, pending, and retry states without moving those concerns into the schedule page.

It does not own schedule mutations, device assignment, script selection, or the underlying GraphQL schema. Those concerns are represented by neighboring schedule modules and shared feature components.

## Module Structure

The module contains five component files and seven documented public types or helpers:

| File | Public API | Purpose |
| --- | --- | --- |
| `archive-schedule-modal.tsx` | `ArchiveScheduleModalProps`, `ArchiveScheduleModal` | Confirms archiving an active schedule. |
| `restore-schedule-modal.tsx` | `RestoreScheduleModalProps`, `RestoreScheduleModal` | Confirms restoring an archived schedule. |
| `schedule-detail-tabs.ts` | `ScheduleTabProps`, `SCHEDULE_DETAIL_TABS`, `SCHEDULE_TABS_WITHOUT_RUNS`, `scheduleDetailTabs`, `SCHEDULE_DEFAULT_TAB`, `scheduleTabBody` | Defines schedule detail navigation and tab-body resolution. |
| `schedule-executions-tab.tsx` | `ScheduleExecutionsTabProps`, `ScheduleExecutionsTab` | Loads and renders paginated execution history. |
| `schedule-runs-columns.tsx` | `RunStatusOption`, `UiRun`, `runDetailsHref`, `useScheduleRunColumns`, `SCHEDULE_RUN_LOADING_COLUMNS` | Defines the schedule-run table model and columns. |
| `schedule-script-card.tsx` | `ScheduleScriptCardProps`, `ScheduleScriptCard` | Presents one scheduled script and its effective parameters. |

## Architecture Overview

The module separates page-level composition from tab-specific rendering. The tab registry supplies labels, icons, and bodies; each body owns its own data or presentation behavior. Shared components provide the table shell, script editor, parameter rows, loading primitives, and confirmation dialog.

```mermaid
flowchart TD
    Page["Schedule Detail Page"] --> Registry["Schedule Detail Tab Registry"]
    Registry --> Scripts["Scheduled Scripts Tab"]
    Registry --> Devices["Assigned Devices Tab"]
    Registry --> Runs["Schedule Runs Tab"]
    Registry --> Executions["Execution History Tab"]
    Page --> Lifecycle["Archive And Restore Modals"]
    Scripts --> ScriptCard["Schedule Script Card"]
    ScriptCard --> Params["Effective Script Parameters"]
    ScriptCard --> Editor["Read-Only Script Editor"]
    Runs --> RunColumns["Schedule Run Columns"]
    Executions --> ExecutionShell["Executions Tab Shell"]
    ExecutionShell --> GraphQL["Relay Schedule Executions Query"]
    Runs --> SharedTables["Shared Scripts Table Infrastructure"]
    Executions --> SharedTables
```

## Tab Navigation

### Tab Registry

`SCHEDULE_DETAIL_TABS` is the canonical ordered list of schedule detail tabs:

1. **Scheduled Scripts** — displays the scripts attached to the schedule.
2. **Assigned Devices** — displays the devices targeted by the schedule.
3. **Schedule Runs** — displays aggregate schedule fires.
4. **Execution History** — displays per-script, per-device execution records.

Each entry includes an identifier, display label, icon, and body component. This keeps tab metadata and tab rendering together so the schedule page does not need to maintain a separate mapping from tab identifiers to components.

`ScheduleTabProps` currently contains only `scheduleId`. The same prop shape is used by each tab body, allowing the registry to resolve a body through `scheduleTabBody` without knowing the implementation of that body.

### Trigger-Aware Tabs

`scheduleDetailTabs` removes the Schedule Runs tab when `isEventTrigger` identifies the schedule as event-driven. Event-driven schedules do not have an aggregate fire in the same sense as time-based or manually fired schedules: they dispatch to individual devices as those devices connect. Their useful history is therefore the flat Execution History view.

When the trigger is missing or not recognized, `scheduleDetailTabs` uses the complete tab set. This allows the UI to show the stable tabs while schedule data is still being resolved. `SCHEDULE_TABS_WITHOUT_RUNS` is also used as the conservative initial set while the trigger is unknown, preventing a potentially retractable Schedule Runs tab from being displayed and clicked prematurely.

```mermaid
flowchart TD
    Trigger["Schedule Trigger"] --> Check{"Event Trigger?"}
    Check -->|"Yes"| EventTabs["Scripts, Devices, Executions"]
    Check -->|"No"| StandardTabs["Scripts, Devices, Runs, Executions"]
    Check -->|"Unknown"| StableTabs["Scripts, Devices, Executions"]
```

### Default And Body Resolution

`SCHEDULE_DEFAULT_TAB` is the identifier of the first tab, Scheduled Scripts. `scheduleTabBody` finds a tab by identifier and falls back to the default tab when the URL contains an absent or unrecognized tab value. This gives query-parameter navigation a safe rendering path instead of producing an empty body.

The tab bodies are memoized at their exports. This is important because the shared tab navigation can defer tab bodies and can re-evaluate them during a tab switch or query-parameter update. Memoization avoids repeatedly rendering heavy table content when the active body has not changed.

## Schedule Lifecycle Confirmations

### Archive Schedule Modal

`ArchiveScheduleModal` is a thin adapter around the shared `ConfirmDialog`. It accepts:

- `open` — whether the dialog is visible.
- `onOpenChange` — the visibility-state callback.
- `onConfirm` — the archive action callback.
- `isPending` — optional mutation-pending state.

The dialog uses destructive styling and communicates that the schedule will move to Archived Schedules, stop running, disappear from active schedules, and remain restorable. Its pending label is `Archiving...`.

The component does not perform the archive mutation. The parent owns the mutation and passes the confirmation callback, which keeps the dialog reusable and independent of the data layer.

### Restore Schedule Modal

`RestoreScheduleModal` has the same contract and delegates to `ConfirmDialog` with default styling. It communicates that the schedule returns to active schedules and uses `Restoring...` while the action is pending.

Together, the two modals express the reversible lifecycle represented by the schedule UI:

```mermaid
stateDiagram-v2
    [*] --> ACTIVE
    ACTIVE --> ARCHIVED: Archive confirmation
    ARCHIVED --> ACTIVE: Restore confirmation
    ACTIVE --> ACTIVE: Cancel archive
    ARCHIVED --> ARCHIVED: Cancel restore
```

## Execution History

### Query And Paging

`ScheduleExecutionsTab` is the schedule-scoped view of the shared execution table. It uses the paging configuration:

- Prefix: `exec`
- List field: `scheduleExecutions`

The prefix isolates execution-history URL state from the Schedule Runs tab. Search, status, machine, initiator, date, sorting, cursor, page, and direction parameters therefore remain associated with the execution list.

The content component builds Relay variables from the table state:

- `scheduleId` scopes results to the current schedule.
- `backendFilters` carries server-side filters.
- `querySearch` carries the search term, or `null` when empty.
- `sort` carries the selected ordering.
- `pageVariables` carries cursor and page variables.

The query is loaded with `useLazyLoadQuery` using `store-and-network`, and `useRetryKey` supplies a fetch key for retry behavior. `useRefetchPage` provides the refetch function consumed by `usePagedTable`. This gives the table a consistent First, Previous, and Next pagination model without duplicating paging logic in the module.

### Row Mapping And Defensive Handling

The Relay edges are converted into `UiExecution` rows with `toUiExecution`. The schedule-specific script name is passed alongside the shared execution row because one schedule can run several scripts. Null or dangling edges are skipped rather than allowed to crash the tab when a record has been evicted from the Relay store.

Facet options are derived from `scheduleExecutionFilters` through `useExecutionFacetOptions`. This means filters can represent the server's available values for the current schedule rather than relying only on a static client-side enum.

### Loading And Empty States

The tab delegates layout and toolbar behavior to `ExecutionsTabShell` and table rendering to `ExecutionsTable`. Its empty state is:

- Icon: clipboard list.
- Title: **No Execution History**.
- Description: **Script execution logs will be displayed here**.

The Suspense boundary is owned by the execution shell below the toolbar. A filter change can therefore replace the rows while leaving the search and toolbar controls in place.

```mermaid
sequenceDiagram
    participant User as "User"
    participant Tab as "Execution History Tab"
    participant State as "Paged Table State"
    participant Relay as "Relay Query"
    participant Table as "Executions Table"
    User->>Tab: "Open tab or change filter"
    Tab->>State: "Read exec-prefixed URL state"
    State->>Relay: "Request schedule executions page"
    Relay-->>Tab: "Edges, page info, count, and facets"
    Tab->>Tab: "Drop null edges and map rows"
    Tab->>Table: "Render rows, facets, and pager"
    Table-->>User: "Execution history"
```

## Schedule Runs Table

### Run Model

`UiRun` is the presentation model for one schedule fire:

| Field | Meaning |
| --- | --- |
| `id` | Identifier used to open the run details route. |
| `executionId` | Full execution identifier shown in the table and copy action. |
| `status` | Execution status rendered as a status tag. |
| `timestamp` | Dispatch timestamp displayed above the execution identifier. |
| `responded` | Number of targeted devices that have returned at least one result. |
| `total` | Number of devices targeted by the fire. |
| `initiator` | Person who manually fired the run, when applicable. |
| `isScheduled` | Whether the fire was automatic rather than manually initiated. |

Scheduled fires display **Scheduled** in the Executed By column. Manual fires use `InitiatorIdentity` to display the initiating user.

`runDetailsHref` maps a run to the schedule run route through the centralized `routes.scripts.schedules.run` helper. The open action uses `openInNewTab`, and the row action menu can copy the execution identifier to the clipboard with success and error toast feedback.

### Column Layout

`useScheduleRunColumns` creates the loaded table columns from server-provided status options, a date filter, and the current table layout. The same layout metadata is used by card and grid presentations so widths, responsive hiding, labels, and action alignment do not drift between views.

The columns are:

- **Execution** — dispatch timestamp and full execution identifier. Its date header hosts date filtering and ordering.
- **Status** — status tag with a multi-select filter backed by facet options.
- **Devices** — responded devices over targeted devices, such as `80/150`.
- **Executed By** — initiator identity or **Scheduled**.
- **Actions** — menu containing Copy Execution ID.
- **Open** — opens run details in a new tab.

The status tag uses `executionStatusLabel` and `executionStatusVariant`. During loading, status and date controls are inert and the table uses `SCHEDULE_RUN_LOADING_COLUMNS`, ensuring the loading table retains the same column structure as the loaded table.

```mermaid
flowchart LR
    Run["Schedule Run"] --> Timestamp["Execution Timestamp"]
    Run --> Status["Status Facet And Tag"]
    Run --> Devices["Responded Over Total Devices"]
    Run --> Initiator["Initiator Or Scheduled"]
    Run --> Copy["Copy Execution ID"]
    Run --> Details["Open Run Details"]
```

### Pagination And Page Size

`RUNS_PAGE_SIZE` is set to 20. The value is exported for the schedule-runs implementation that owns the query and pager. This file intentionally focuses on translating run data into columns rather than fetching the run list.

## Scheduled Script Card

### Effective Script Configuration

`ScheduleScriptCard` shows what a schedule will actually pass to a script, not merely the script's defaults. It accepts:

- `script` — the scheduled script, or absent while data is loading.
- `customParams` — schedule-specific overrides, or absent when the script defaults apply.

The card computes effective parameters with `effectiveScriptParams`. Arguments are converted with `argsToParamRows`; environment variables are converted with `envVarsToPairs` and `envPairsToParamRows`. This makes the schedule view consistent with the shared script parameter presentation while preserving the distinction between script defaults and schedule overrides.

If a script does not specify a timeout, the card displays the design default of 90 seconds. The source editor is read-only and uses the script's shell converted through `shellToId`.

### Responsive Interaction

The card has different expansion behavior by breakpoint:

- **Desktop** — the arguments and environment-variable panels remain visible. The chevron expands a read-only source editor above them.
- **Phone** — the card initially shows a compact header. The chevron expands the parameter panels, while the source editor is omitted. The final panel contains the full-width Show Script Details action.

The implementation renders one parameter-panel tree for both layouts rather than duplicating content for assistive technology. CSS layout changes determine whether panels are side by side or stacked.

### Editor Prewarming And State Preservation

On medium-and-larger layouts, `prewarmScriptEditor` is scheduled while the card is closed so the editor chunk can load before the user expands the card. It is not invoked for phone layouts because phones never display the source editor.

`hasExpanded` keeps the editor mounted after its first construction, allowing subsequent opens to retain editor state such as scroll position and undo history. The collapsed source region is clipped and marked inert so hidden editor content does not remain in the keyboard navigation order.

### Loading Behavior

The card enters loading mode when either `useLoadingScope` reports loading or `script` is absent. In that state, values render as loading bars, buttons are disabled, and the card preserves the same structural frame used by the loaded state. This reduces layout shift while schedule data is being fetched.

```mermaid
flowchart TD
    Card["Schedule Script Card"] --> Loading{"Script Available?"}
    Loading -->|"No"| Skeleton["Loading Frame And Disabled Actions"]
    Loading -->|"Yes"| Effective["Compute Effective Parameters"]
    Effective --> Desktop{"Desktop Layout?"}
    Desktop -->|"Yes"| Source["Expandable Read-Only Source"]
    Desktop -->|"No"| Panels["Expandable Arguments And Environment Panels"]
    Source --> Details["Navigate To Script Details"]
    Panels --> Details
```

## Data And Dependency Boundaries

The module imports functionality from several boundaries:

| Boundary | Used By | Role |
| --- | --- | --- |
| Shared confirmation dialog | Archive and restore modals | Consistent confirmation, pending, and destructive states. |
| OpenFrame frontend core UI | Run columns and script card | Tables, buttons, tags, truncation, loading scope, and layout primitives. |
| OpenFrame frontend core features | Tabs and run columns | Trigger detection, table cells, and script-table layout metadata. |
| OpenFrame frontend core icons and hooks | Tabs, runs, and cards | Icons, toast behavior, responsive breakpoint detection, and shared utilities. |
| Schedule GraphQL query | Execution History | Relay data for schedule-scoped executions. |
| Shared execution-table components | Execution History | Paging state, facet options, row conversion, toolbar, and table rendering. |
| Shared script components | Schedule Script Card | Source editor and parameter-row presentation. |
| Schedule utilities | Schedule Script Card | Effective parameter resolution and stored override types. |
| Centralized routes and navigation helpers | Runs and cards | Run-detail and script-detail navigation. |

The module consumes the `@flamingo-stack/openframe-frontend-core` package at the repository's pinned package version. It also participates in the frontend's shared Relay and UI infrastructure; those implementations remain outside this module.

## Rendering And State Flow

The following flow summarizes how the module handles a typical schedule-detail interaction:

```mermaid
flowchart TD
    Request["Schedule Detail Request"] --> Tabs["Resolve Trigger And Tab Set"]
    Tabs --> Body["Resolve Tab Body"]
    Body --> ScriptsBody["Render Script Cards"]
    Body --> RunsBody["Render Run Table"]
    Body --> ExecutionsBody["Load Execution History"]
    ScriptsBody --> Overrides["Apply Schedule Overrides"]
    RunsBody --> Filters["Apply Status And Date Controls"]
    ExecutionsBody --> Query["Fetch One Relay Page"]
    Overrides --> Display["Display Effective Script Inputs"]
    Filters --> RunRows["Display Aggregate Fires"]
    Query --> ExecutionRows["Display Flat Execution Rows"]
```

## Error, Empty, And Pending Semantics

- Archive and restore pending states are supplied by the parent through `isPending`; the modal does not infer mutation status.
- Execution History has an explicit empty state for schedules that have no execution records.
- Relay edges without nodes are ignored defensively.
- Execution queries use a retry key so the shared retry mechanism can request fresh data.
- Run columns have a dedicated loading definition with disabled filtering and no row actions.
- Script cards display loading placeholders when their script record is absent or the loading scope is active.
- Unknown tab identifiers resolve to Scheduled Scripts instead of failing navigation.
- Unknown triggers use the stable tab set until trigger-specific behavior can be determined.

## Extension Guidance

When adding a schedule detail tab:

1. Add the tab metadata and body component to `SCHEDULE_DETAIL_TABS`.
2. Ensure the body accepts `ScheduleTabProps` or is adapted to that shape.
3. Decide whether the tab is valid for event-driven schedules and update `scheduleDetailTabs` if necessary.
4. Memoize the body export when it contains expensive table or query content.
5. Give the body its own loading boundary when its toolbar should remain stable during row refreshes.
6. Keep URL state prefixes distinct from the other schedule tabs.

When adding a run column:

1. Extend `RUN_COLUMNS` so card and grid layouts share the same metadata.
2. Add the loaded cell and, where needed, a grid cell through `scriptsLiveColumnMeta`.
3. Preserve the loading-column contract so placeholders retain the same geometry.
4. Keep row actions inert while `useLoadingScope` reports loading.

When changing scheduled-script presentation, preserve the distinction between script defaults and schedule overrides. The card is the user-facing explanation of the exact inputs a scheduled run will receive.

## Source Files

The implementation is in the following repository files:

- `apps/web/src/app/(app)/scripts/schedule/components/archive-schedule-modal.tsx`
- `apps/web/src/app/(app)/scripts/schedule/components/restore-schedule-modal.tsx`
- `apps/web/src/app/(app)/scripts/schedule/components/schedule-detail-tabs.ts`
- `apps/web/src/app/(app)/scripts/schedule/components/schedule-executions-tab.tsx`
- `apps/web/src/app/(app)/scripts/schedule/components/schedule-runs-columns.tsx`
- `apps/web/src/app/(app)/scripts/schedule/components/schedule-script-card.tsx`

# Ui Test Run

The Ui Test Run module provides reusable presentation and state-management building blocks for live test executions. It renders streamed tabular results, loading and empty states, timing and status statistics, and copyable error feedback. Its state hook coordinates the user-facing lifecycle of one run while leaving campaign creation and transport to the consuming application.

The implementation is provided by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this repository's web applications. The source file is [test-run.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/test-run.tsx).

## Purpose and Scope

Ui Test Run sits between an application-specific live campaign and the shared data-table presentation layer:

- The consumer owns the transport, campaign creation, query or script parameters, and backend-specific subscription behavior.
- The module adapts a campaign-shaped state object through `useTestRunState`.
- The module exposes stable display values such as `status`, `startedLabel`, `durationLabel`, `displayRows`, and `firstError`.
- `TestRunResults` and `TestResultsTable` render incremental results without requiring the UI to know how rows arrived.
- The module supports card-row tables by default and a compact grid layout when the caller selects `layout="grid"`.

It does not create campaigns, communicate with a backend, define a route, or persist test-run history.

## Architecture Overview

```mermaid
flowchart LR
    Consumer["Application Consumer"] --> Campaign["Campaign Transport"]
    Campaign --> State["useTestRunState"]
    State --> Stats["Timing And Status Statistics"]
    State --> Results["TestRunResults"]
    Results --> Table["TestResultsTable"]
    Table --> DataTable["Shared DataTable"]
    Results --> Error["TestRunErrorBanner"]
    Results --> Empty["No Results Empty State"]
    State --> Duration["formatTestRunDuration"]
```

### Runtime Boundaries

The module receives a `TestRunCampaignState` object. This is an intentionally transport-neutral contract that can represent a fleet live query, script execution, or another operation that returns rows asynchronously. The consumer supplies:

- `isRunning` to indicate active work.
- `startedAt` for elapsed-time calculation and display.
- `campaignStatus` to identify the finished state.
- An optional `stopReason` to distinguish completion, timeout, cancellation, and errors.
- `results` as an array of query result rows.
- `errors` as structured error entries.
- `stopCampaign` to terminate the active operation.

The consumer also passes a `start` callback to `run`. That callback starts the real campaign and returns a promise. The hook tracks the short interval between the button action and the campaign's `isRunning` transition with `isStarting`.

## Component Inventory

| Component or Type | Responsibility |
| --- | --- |
| `TestResultsTable` | Derives columns from result keys and renders loaded, loading, card, or grid table states. |
| `TestResultsSkeleton` | Shows a horizontally scrollable six-column, one-row loading shape for card tables. |
| `TestRunResults` | Composes the error banner, empty state, and result table for active or finished runs. |
| `TestRunErrorBanner` | Displays an alert-styled error message with a copy action. |
| `TimingStat` | Renders a value and its secondary label in a controls row. |
| `TestRunStatusStat` | Converts a run status into a colored status tag or an idle placeholder. |
| `formatTestRunDuration` | Formats elapsed milliseconds as `HH:MM:SS`. |
| `TestRunCampaignState` | Defines the transport-side campaign contract. |
| `TestRunResultsProps` | Defines the result-panel inputs. |
| `useTestRunState` | Coordinates start, stop, reset, timing, result visibility, error selection, and status derivation. |

## Result Rendering Flow

`TestResultsTable` derives its columns from the keys of the first returned row. Every subsequent row is rendered against those columns. Result values are converted to strings, while `null` and `undefined` are displayed as a dash. Sorting is disabled because the result set belongs to the test operation and is not treated as a user-configurable report.

```mermaid
flowchart TD
    Rows["Returned Result Rows"] --> HasRows{{"Rows Available?"}}
    HasRows -->|"No"| Loading["Loading Columns Or Empty State"]
    HasRows -->|"Yes"| Keys["Read Keys From First Row"]
    Keys --> Columns["Build Non-Sorting Columns"]
    Columns --> Values["Render Values Or Dashes"]
    Values --> Layout{{"Selected Layout?"}}
    Layout -->|"Cards"| Cards["Card-Row DataTable"]
    Layout -->|"Grid"| Grid["One-Line Grid DataTable"]
```

### Card Layout

The default layout uses the shared `DataTable` card-row presentation. The table is wrapped in horizontal scrolling, and its minimum width is calculated from the number of result columns multiplied by 176 pixels. Headers are forced to remain visible on every breakpoint, including mobile widths.

When a card table is loading, `TestResultsSkeleton` renders six representative columns and one row. This keeps the result block dimensionally stable while the first streamed rows are pending.

### Grid Layout

The grid layout uses the shared `DataTable` grid renderer. Each result column has a 176-pixel minimum width, and the table scrolls horizontally when necessary. Grid rows are one-line rows and do not expose column settings because the columns come directly from the returned query data.

While a grid run has no rows, `GRID_LOADING_COLUMNS` supplies six non-sortable placeholder columns so the table can render its own loading form.

## Result Panel States

`TestRunResults` applies the following precedence:

1. If `firstError` exists, render the error banner.
2. If the run is finished or idle, has no rows, and has no error, render the `NoData` state with the title `No results returned`.
3. Otherwise render `TestResultsTable`.
4. A running run with no rows is treated as loading. A running run with rows displays the rows while more data may still arrive.

The empty state is given a fixed height that matches the corresponding loading or result geometry. This avoids visible layout movement as a run changes from loading to empty or loaded.

## Run State Machine

`useTestRunState` maintains local UI state around the campaign contract. The campaign remains the source of truth for transport activity and returned data, while the hook owns transient interaction state.

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Starting: run callback invoked
    Starting --> Running: campaign reports running
    Starting --> Idle: start promise settles without active run
    Running --> Finished: campaign status becomes finished
    Running --> Starting: stop and start another run
    Finished --> Starting: run callback invoked again
    Running --> Idle: reset invoked
    Finished --> Idle: reset invoked
    Running --> Finished: timeout, cancel, or error reason reported
```

### Local State

- `hasRun` is sticky across the brief campaign-status reset that can occur while a new run is being created. It prevents a `Run` control from flashing between a `Test Again` interaction and the next active state.
- `isStarting` covers the asynchronous gap before `campaign.isRunning` becomes true.
- `durationMs` is updated from the captured `startedAt` value.

The derived `isActive` value is true when either `campaign.isRunning` or `isStarting` is true. `isFinished` is true only when `campaignStatus` equals `finished`. `showResults` is true for an active run or a finished run that has previously started.

## Timing Behavior

When `startedAt` is available, the hook immediately calculates elapsed time and then updates it every second while the campaign is running. Once the campaign stops, the last calculation is retained and the interval is cleared. Resetting the hook clears the duration.

`formatTestRunDuration` performs integer-second formatting:

- Hours are calculated from total elapsed seconds.
- Minutes are the remainder after hours.
- Seconds are the remainder after minutes.
- Each field is padded to two digits.

For example, 3,726,000 milliseconds becomes `01:02:06`.

`startedLabel` uses the shared `formatTime` helper when timing is valid. Before a real run starts, it displays `00:00 PM`. `durationLabel` displays `00:00:00` until the current run has a valid start time and is either active or finished.

## Status Semantics

The hook maps campaign state to the public `TestRunStatus` union:

| Status | Display label | Meaning |
| --- | --- | --- |
| `idle` | `-` | No run has started since the last reset. |
| `running` | `IN PROCESS` | The campaign is starting or actively running. |
| `success` | `SUCCESS` | The campaign completed and produced no reported first error. |
| `error` | `ERROR` | The campaign completed with at least one reported error. |
| `timeout` | `TIMED OUT` | The campaign ended because of a timeout. |
| `canceled` | `CANCELED` | The campaign was canceled. |

A missing `stopReason` preserves legacy behavior by treating a finished campaign as `completed`. The status logic intentionally prevents a timeout, cancellation, or transport error from being shown as a false success.

## Data Flow During a Live Run

```mermaid
sequenceDiagram
    participant User as "User"
    participant Panel as "Test Run Panel"
    participant Hook as "useTestRunState"
    participant Transport as "Consumer Campaign Transport"
    participant Table as "TestResultsTable"
    User->>Panel: "Select Run"
    Panel->>Hook: "run(start)"
    Hook->>Transport: "start campaign callback"
    Hook-->>Panel: "isStarting and running status"
    Transport-->>Hook: "startedAt and isRunning"
    Hook-->>Panel: "timing and loading display"
    Transport-->>Hook: "append result rows"
    Hook-->>Table: "displayRows"
    Table-->>User: "render streamed results"
    Transport-->>Hook: "finished status and stop reason"
    Hook-->>Panel: "final status and duration"
```

Rows are transformed only for presentation. The hook replaces underscores in result keys with spaces for column labels while preserving each row's value. This means the displayed header is human-readable without changing the result values returned by the campaign.

## Error Handling

The campaign exposes errors as an array, but the result panel intentionally presents only the first error through `firstError`. The error banner:

- Uses an alert role for assistive technology.
- Allows long messages to wrap.
- Uses the shared copy-to-clipboard hook.
- Announces `Error message copied to clipboard` after a successful copy.
- Omits the misleading empty-state message when an error already explains why no rows were returned.

The module does not retry, classify, or log errors. Those behaviors belong to the campaign transport or its consuming feature.

## Start, Stop, and Reset Operations

### Starting a Run

Call `run` with an asynchronous callback that starts the application-owned campaign. The hook sets `hasRun`, clears the previous duration, and marks the operation as starting before awaiting the callback. The `finally` block always clears `isStarting`, including when campaign creation fails.

### Stopping a Run

Call `stop` to clear the starting indicator and invoke `campaign.stopCampaign`. This is appropriate for a user-initiated stop while preserving the rest of the hook state for the final campaign result.

### Resetting a Run

Call `reset` when closing or canceling the panel and removing the current run from the UI. It stops the campaign, clears the duration, clears `hasRun`, and removes the starting indicator.

## Integration Contract

A consumer should provide a campaign adapter with the following responsibilities:

1. Create and start the backend operation in the callback passed to `run`.
2. Set `startedAt` when the operation has a meaningful start time.
3. Set `isRunning` while the operation can still emit results.
4. Expose streamed rows through `results`.
5. Set `campaignStatus` to `finished` when the operation ends.
6. Set `stopReason` when the ending cause is known.
7. Populate `errors` for user-visible failures.
8. Implement `stopCampaign` so both `stop` and `reset` can terminate work.

The transport should keep result row shapes consistent within a run. Because columns are derived from the first row, later rows with additional keys will not automatically create new columns in the current table instance.

## Accessibility and Responsive Behavior

The module uses shared UI primitives for loading, tables, tags, buttons, and empty states. Important behavior includes:

- Error messages use `role="alert"`.
- The error copy button has the accessible name `Copy error message`.
- Loading regions announce `Loading the test results` unless already nested in another loading region.
- Result headers remain visible at every breakpoint.
- Wide result sets scroll horizontally instead of compressing columns below their 176-pixel minimum.
- Long cell values truncate visually while the underlying row value remains unchanged.
- Status tags are non-interactive and do not receive pointer behavior.

## Dependencies

The implementation assembles shared primitives from the same frontend-core artifact:

- The shared `DataTable` and `useDataTable` provide table construction and rendering.
- Loading primitives provide scoped loading state, announcement behavior, and skeleton rows.
- `ScrollShadow` provides horizontal overflow affordance.
- `NoData` provides the no-results presentation.
- `Tag` displays the run outcome.
- `Button` and `useCopyToClipboard` provide error copying.
- `formatTime` formats the started-at value.
- `QueryResultRow` supplies the result row shape used by the table.
- `cn` combines conditional class names.
- TanStack Table supplies `ColumnDef` and row metadata used to build result columns.

The module has no direct dependency on a fleet API, script API, NATS subject, GraphQL operation, or campaign transport. Those belong to the application that implements `TestRunCampaignState`.

## Maintenance Guidance

When changing this module, preserve the separation between presentation and transport. In particular:

- Keep campaign creation outside the module unless the public contract is intentionally redesigned.
- Update both card and grid behavior when changing result columns or loading states.
- Preserve the fixed loading and empty-state geometry to avoid layout shifts.
- Keep non-completed stop reasons distinct from successful completion.
- Treat `startedAt` as nullable and avoid displaying stale timing after reset.
- Maintain horizontal scrolling and the 176-pixel minimum column width for wide result sets.
- Update the status mapping whenever a new `TestRunStopReason` or `TestRunStatus` is introduced.
- Add tests for the transition between `isStarting` and `isRunning`, because that interval is specifically handled to prevent control flicker.

## Source Reference

The complete implementation and its inline design rationale are maintained in the upstream library source: [openframe-frontend-core `test-run.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/test-run.tsx).

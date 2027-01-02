# Test Run Ui

The Test Run Ui module provides reusable presentation and state-management building blocks for live query and script test runs. It renders streamed tabular results, loading and empty states, run timing, status tags, and terminal errors while leaving campaign transport and backend orchestration to the consuming application.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact used by this repository's web application. The verified source is [`test-run.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/test-run.tsx).

## Module Scope

Test Run Ui deliberately separates the user interface from the mechanism that creates and receives a campaign:

- **Included:** result-table rendering, responsive layouts, skeleton loading, empty states, error presentation, clipboard support, elapsed timing, outcome mapping, and run lifecycle state.
- **Excluded:** campaign creation, query or script execution, transport subscriptions, backend requests, result persistence, and retry policy.
- **Integration boundary:** consumers provide a `TestRunCampaignState` object and invoke `run` with an application-owned asynchronous campaign-start callback.

```mermaid
flowchart LR
    Consumer["OpenFrame Consumer"] -->|"campaign start and state"| State["useTestRunState"]
    State -->|"display flags and callbacks"| Results["TestRunResults"]
    Results --> Table["TestResultsTable"]
    State --> Timing["Timing And Status Stats"]
    Campaign["Application-Owned Campaign Transport"] -->|"running, results, errors, stop reason"| State
```

## Architecture Overview

The module has two cooperating layers.

### Presentation Layer

The presentation layer is composed of focused React components:

- `TestResultsTable` derives columns from returned row keys and renders either card rows or a grid table.
- `TestRunResults` combines the first terminal error, empty-state behavior, and the result table.
- `TestRunErrorBanner` presents an accessible error alert and copies the complete message to the clipboard.
- `TimingStat` displays a labeled value such as the start time or duration.
- `TestRunStatusStat` converts a normalized status into a non-interactive colored tag.
- The internal loading skeleton keeps the result block dimensionally stable while rows are unavailable.

### State Layer

`useTestRunState` adapts a campaign-shaped transport object into stable view state. It handles the short interval between a Run action and campaign activation, tracks whether a run has ever started, updates elapsed time once per second, derives the terminal outcome, and exposes stop and reset callbacks.

```mermaid
flowchart TD
    CampaignState["TestRunCampaignState"] --> Hook["useTestRunState"]
    Hook --> Active["isActive and showResults"]
    Hook --> Outcome["status and firstError"]
    Hook --> Clock["startedLabel and durationLabel"]
    Hook --> Rows["displayRows"]
    Active --> Results["TestRunResults"]
    Outcome --> Status["TestRunStatusStat"]
    Clock --> Stats["TimingStat"]
    Rows --> Results
```

## Transport Contract

`TestRunCampaignState` is the transport-side contract. It is intentionally compatible with a live campaign hook without coupling this module to a specific Fleet query, script runner, or messaging implementation.

| Field | Type | Purpose |
| --- | --- | --- |
| `isRunning` | `boolean` | Indicates that the underlying campaign is actively producing results. |
| `startedAt` | `Date \| null` | Start time used for the Started stat and elapsed-duration calculation. |
| `campaignStatus` | `string` | Empty before the first run, then typically progresses through `pending` to `finished`. |
| `stopReason` | `TestRunStopReason \| null \| undefined` | Explains why a finished run ended. Missing values retain legacy completed-run behavior. |
| `results` | `QueryResultRow[]` | Rows received from the campaign. |
| `errors` | `Array<{ error: string }>` | Terminal or campaign errors, from which the first error is displayed. |
| `stopCampaign` | `() => void` | Stops the current campaign. |

`TestRunStopReason` supports `completed`, `timeout`, `canceled`, and `error`. Keeping the reason separate from `campaignStatus` prevents every finished campaign from being incorrectly shown as successful.

## Run State Machine

The hook exposes the following normalized status values:

| Status | Display | Meaning |
| --- | --- | --- |
| `idle` | `-` | No run has started, or the state has been reset. |
| `running` | `IN PROCESS` | A campaign is running or its asynchronous start operation is still being created. |
| `success` | `SUCCESS` | The campaign finished as completed and produced no first error. |
| `error` | `ERROR` | The campaign completed with at least one reported error. |
| `timeout` | `TIMED OUT` | The campaign ended because of a timeout. |
| `canceled` | `CANCELED` | The campaign was canceled. |

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Starting: run(start)
    Starting --> Running: campaign is running
    Starting --> Finished: start resolves without active campaign
    Running --> Finished: campaignStatus is finished
    Running --> Idle: stop or reset
    Finished --> Starting: run(start)
    Finished --> Idle: reset
    Finished --> Finished: completed, error, timeout, or canceled
```

The `hasRun` flag is sticky during a run transition. This prevents the controls from briefly reverting to their initial state when `campaignStatus` is cleared while a new campaign is being created. The `isStarting` flag similarly prevents a Run action from flashing back to a post-run state before the start promise settles.

## Lifecycle Operations

### Starting A Run

Consumers call `run(start)` with an asynchronous callback that creates the real campaign. The hook immediately marks the panel as used, clears the prior duration, and marks the start operation active. The callback is awaited, and `isStarting` is cleared in a `finally` block even when campaign creation fails.

A consumer-owned integration follows this shape:

```tsx
const campaign = useLiveCampaign();
const test = useTestRunState(campaign);

const handleRun = () =>
  test.run(() => campaign.startCampaign(sql, [hostId]));
```

The callback is the integration point; Test Run Ui does not know how a campaign is started or which transport carries its results.

### Stopping A Run

`stop()` clears the transient start flag and delegates to `campaign.stopCampaign()`. It does not clear the sticky `hasRun` flag, so the completed state can remain visible if the consumer's campaign reports a finished outcome.

### Resetting A Run

`reset()` stops the campaign, clears the transient start flag and duration, and returns the hook to its initial idle state. It is appropriate when a panel closes, a dialog is canceled, or the consumer wants to discard the current run entirely.

## Timing Behavior

When `startedAt` exists, the hook calculates elapsed time as the current wall-clock time minus the captured start time. It performs an immediate timing update, then schedules one update per second while `campaign.isRunning` is true. The interval is cleared when the campaign stops or the component unmounts.

The displayed values are intentionally conservative:

- Before a real run timing exists, Started is `00:00 PM` and Duration is `00:00:00`.
- A reset clears stale timing values.
- A finished run receives one final elapsed-time update and then freezes.
- `formatTestRunDuration` formats milliseconds as zero-padded `HH:MM:SS`.

For example, `formatTestRunDuration(3723000)` returns `01:02:03`. The formatter floors fractional seconds and does not impose a maximum hour value.

## Result Data Flow

The hook converts every result row into `displayRows` by replacing underscores in object keys with spaces. Values remain unchanged. This makes headers readable without changing the returned data values.

```mermaid
sequenceDiagram
    participant Consumer as Consumer
    participant Campaign as Campaign Transport
    participant Hook as useTestRunState
    participant View as TestRunResults
    participant Table as TestResultsTable
    Consumer->>Hook: run(start)
    Hook->>Consumer: set isStarting
    Consumer->>Campaign: create campaign
    Campaign-->>Hook: running, startedAt
    Campaign-->>Hook: result rows
    Hook->>View: displayRows and isActive
    View->>Table: render rows
    Campaign-->>Hook: finished and stopReason
    Hook->>View: final status and firstError
```

## Result Table Rendering

`TestResultsTable` uses the shared data-table primitives from the frontend core artifact. Its behavior is driven by the row data:

1. If at least one row exists, the keys of the first row become the table columns.
2. Each column reads the same key from every row.
3. `null` and `undefined` values render as `-`; all other values are converted to strings.
4. Sorting is disabled because the result columns represent the query or script output rather than a configured report schema.
5. Every result column has a minimum width of 176 pixels.
6. Wide result sets scroll horizontally instead of compressing cells below their minimum width.
7. Headers remain visible on all breakpoints, including mobile layouts.

The component supports two layouts:

| Layout | Rendering | Loading form |
| --- | --- | --- |
| `cards` | Shared card-row data-table styling with a horizontally scrollable result region. This is the default. | Six representative columns and one row skeleton. |
| `grid` | A bordered, one-line grid with 48-pixel rows and one column per result key. | A data-table header and one skeleton row using six placeholder columns. |

The grid uses the data-table's grid cell representation, while the card layout uses a truncated text cell. Both layouts use the same 176-pixel minimum column width.

## Loading, Empty, And Error States

`TestRunResults` applies the following precedence:

1. A first error is shown in a red alert banner whenever `firstError` is present.
2. If the run is inactive, has no displayed rows, and has no error, a `NoData` state says **No results returned**.
3. If the run is active and no rows have arrived, the result table displays its loading skeleton.
4. If rows are available during an active run, the rows render immediately while the campaign continues.
5. If the run is finished with rows, the final table remains visible.

An inactive run with both an error and zero rows does not also show the no-results message, because the error already explains the outcome. The empty state reserves a fixed height to reduce layout movement between loading, empty, and populated states.

`TestRunErrorBanner` uses `role="alert"`, wraps long messages, and offers an icon button labeled `Copy error message`. The copy action uses the shared clipboard hook and reports `Error message copied to clipboard` on success.

## Component Responsibilities

| Component or export | Responsibility |
| --- | --- |
| `formatTestRunDuration` | Convert milliseconds to zero-padded hours, minutes, and seconds. |
| `TestResultsTable` | Derive result columns and render card or grid output. |
| `TestRunResultsProps` | Define the result-panel inputs: activity, rows, first error, layout, and class name. |
| `TestRunResults` | Coordinate error, empty, loading, and populated result states. |
| `TestRunErrorBanner` | Display and copy an error message. |
| `TimingStat` | Render a timing value and label. |
| `TestRunStatus` | Enumerate normalized run outcomes. |
| `TestRunStatusStat` | Render the normalized status as a tag or idle dash. |
| `TestRunStopReason` | Describe why a campaign ended. |
| `TestRunCampaignState` | Define the consumer-to-hook transport contract. |
| `useTestRunState` | Adapt campaign state into controls, timing, status, and display rows. |

## Integration Guidance

When integrating Test Run Ui:

- Keep campaign creation and subscription logic in the application or a dedicated transport hook.
- Pass a stable campaign-shaped object to `useTestRunState`.
- Report `stopReason` whenever the backend or client can distinguish completion, timeout, cancellation, and transport failure.
- Preserve stable row key names during a run; columns are derived from the first available row.
- Choose `grid` when compact one-line cells are more useful than card-row presentation; otherwise use the default `cards` layout.
- Provide the hook's `displayRows`, `firstError`, and `isActive` to `TestRunResults` rather than duplicating its state precedence rules.
- Call `reset()` when the surrounding view must discard stale results and timing.

## Dependency Relationships

The implementation composes shared frontend-core primitives rather than implementing table, loading, styling, or clipboard infrastructure locally. Its direct conceptual dependencies are:

```mermaid
flowchart TD
    TestRun["Test Run Ui"] --> DataTable["Data Table Primitives"]
    TestRun --> Loading["Loading Scope And Skeletons"]
    TestRun --> Scroll["Horizontal Scroll Shadow"]
    TestRun --> Empty["No Data State"]
    TestRun --> Tag["Tag And Button UI"]
    TestRun --> Format["Date And Time Formatting"]
    TestRun --> Clipboard["Copy To Clipboard Hook"]
    TestRun --> QueryRows["Query Result Row Contract"]
```

These dependencies are assembled by `@flamingo-stack/openframe-frontend-core`; the current module does not introduce a separate runtime transport or data service.

## Operational Considerations

- **Dynamic schemas:** Because columns come from the first row, a later row containing new keys will not add a column unless the input rows cause the column-key computation to change through a new first-row shape.
- **Missing values:** Missing or null cells are intentionally represented by a dash, making sparse query output readable.
- **Long values:** Cells truncate visually in the card layout, while the result region remains horizontally scrollable for wide schemas.
- **Clock behavior:** Duration uses the browser wall clock. It is a display metric, not a server-authoritative execution duration.
- **Terminal errors:** Only the first error is surfaced by the result panel, although the campaign contract can retain multiple errors.
- **Transport failures:** Consumers should map failures that end a campaign to `stopReason: 'error'` so the status does not appear successful.

## Source And Ownership

Test Run Ui is implemented in the OpenFrame OSS Library and consumed by this repository's web application through the pinned frontend-core artifact. Changes to the component implementation, its shared primitives, or its exported contracts should therefore be reviewed against the library source and the consuming application's campaign integration.

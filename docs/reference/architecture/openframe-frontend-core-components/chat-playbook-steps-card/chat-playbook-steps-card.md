# Chat Playbook Steps Card

The Chat Playbook Steps Card module renders the visible plan for a playbook run inside a chat thread. It presents the run title, optional summary, ordered steps, current progress, failed-call counts, approval or waiting states, optional per-step content, and an optional link for continuing the action in OpenFrame.

The component is implemented by the OpenFrame OSS Library and consumed at runtime by applications in this repository through the `@flamingo-stack/openframe-frontend-core` package. The authoritative source file is [`playbook-steps-card.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/playbook-steps-card.tsx).

## Purpose and Responsibilities

`PlaybookStepsCard` is a presentation component for the `data-playbook-steps` message part. Its responsibilities are deliberately narrow:

- Render the playbook title and optional summary.
- Derive a single human-readable progress line from step states and run liveness.
- Render every step in source order through `PlaybookStepRow`.
- Convert raw step state into the state intended for display through `drawnStateOf`.
- Pass failed action counts and optional step-specific content to each row.
- Expose approval and waiting information to both progress calculation and step-state drawing.
- Provide an optional OpenFrame or generic continuation link.
- Preserve semantic list structure and announce progress changes through a status element.

It does not execute playbook commands, mutate the run, fetch data, or decide whether an approval is valid. Those concerns belong to the chat protocol, playbook-run state, application orchestration, and the callback implementations supplied by the caller.

## Position in the Chat Architecture

The module sits at the boundary between chat message data and reusable playbook row presentation. The application supplies a `ChatPlaybookStepsPart['data']` value and run metadata. The card derives display-only values and delegates individual step rendering to `PlaybookStepRow`.

```mermaid
flowchart LR
    Protocol["Chat Playbook Steps Data"] --> Card["Playbook Steps Card"]
    Liveness["Playbook Run Liveness"] --> Card
    Callbacks["Step Callbacks"] --> Card
    Card --> Progress["Progress Status"]
    Card --> Rows["Ordered Step Rows"]
    Rows --> StepState["Drawn Step State"]
    Card --> OpenFrame["Optional OpenFrame Link"]
```

The component is part of the library artifact `@flamingo-stack/openframe-frontend-core`, pinned by this repository through the package-pr URL recorded in the repository ecosystem metadata. Its direct visual collaborators are:

- `PlaybookStepRow`, which renders one numbered step and any nested content.
- `drawnStateOf`, which maps a raw step and runtime context to its visual state.
- `isActiveStep`, which identifies a working or waiting step for current-step selection.
- `isBehind`, which identifies steps that are complete from the plan's perspective.
- `Button`, which renders the optional continuation action.
- `cn`, which merges the base layout classes with the caller's `className`.
- `platformOfUrl`, `OPENFRAME_APP_SCHEME`, and `platformDisplayNames`, which determine the continuation button label.

## Component API

### `PlaybookStepsCardProps`

| Property | Type | Default | Description |
|---|---|---:|---|
| `id` | `string` or `undefined` | — | Identifier placed in the `data-playbook-run` attribute so the thread can locate the run. |
| `data` | `ChatPlaybookStepsPart['data']` | required | Playbook title, optional summary, ordered steps, and optional continuation URL. |
| `liveness` | `PlaybookRunLiveness` or `undefined` | `'running'` | Overall run lifecycle used when calculating progress and drawing step state. |
| `renderStep` | `(step: number) => ReactNode` or `undefined` | — | Renders additional content beneath a step. The callback receives a zero-based step index. |
| `failedCalls` | `(step: number) => number` or `undefined` | — | Supplies the number of failed calls for a zero-based step index. Missing values become `0`. |
| `awaitsApproval` | `(step: number) => boolean` or `undefined` | — | Indicates whether a step currently has an action awaiting approval. Missing values are treated as `false`. |
| `className` | `string` or `undefined` | — | Additional classes merged with the card's base layout classes. |

The `step` argument passed to all three callbacks is zero-based, while the visible step number is one-based. This distinction is important when connecting callbacks to arrays, message parts, or run records.

### Data Used by the Component

The component reads these fields from `data`:

- `title`: displayed as the accessible section label and visible heading.
- `summary`: displayed below the heading when truthy.
- `steps`: rendered in order as an ordered list. Each step supplies `text` and its protocol state.
- `openUrl`: when present, creates an outline button below the list.

The component does not clone or normalize the supplied data. It derives display values during render and passes the original step text into each row.

## Rendering Structure

The returned structure is a semantic `section` containing a heading and progress pair, an optional summary, an ordered list, and an optional action area.

```text
section[aria-label=title]
├── header row
│   ├── title paragraph
│   └── progress status paragraph
├── optional summary paragraph
├── ordered list
│   └── PlaybookStepRow for each step
└── optional continuation button
```

The section receives `data-playbook-run={id}`. This gives surrounding chat code and test utilities a stable run-level hook without making the identifier visible to the reader. The progress paragraph uses `role="status"`, allowing assistive technology to receive updates as the run advances while the ordered list remains available for on-demand reading.

## Progress Calculation

The private `progressOf` function creates the one-line status shown beside the title. It combines the current step, step states, approval callbacks, and overall liveness.

### Current Step Selection

`currentStepNumber` selects the displayed step using this priority order:

1. The first step for which `isActiveStep` returns `true`.
2. The first step whose raw state is `stopped`.
3. The first step that is not behind according to `isBehind`.
4. The final step when every step is behind.

The result is one-based. If the input contains no steps, the final fallback is `0`, because `steps.length` is zero. Normal playbook data is expected to contain at least one step.

```mermaid
flowchart TD
    Start["Select Current Step"] --> Active{{"An Active Step Exists?"}}
    Active -->|"Yes"| ActiveResult["Return Active Index Plus One"]
    Active -->|"No"| Stopped{{"A Stopped Step Exists?"}}
    Stopped -->|"Yes"| StoppedResult["Return Stopped Index Plus One"]
    Stopped -->|"No"| Next["Find First Step That Is Not Behind"]
    Next --> NextFound{{"A Next Step Exists?"}}
    NextFound -->|"Yes"| NextResult["Return Next Index Plus One"]
    NextFound -->|"No"| LastResult["Return Number Of Steps"]
```

### Status Text

The status text follows these rules:

| Condition | Status form |
|---|---|
| Any step is `stopped`, or run liveness is `stopped` before all steps are behind | `Stopped at step N of M` |
| The run is not fully behind and it is still running or waiting | `Step N of M` |
| The run is ended but steps remain unfinished and no step is waiting | `Ended at step N of M` or `Failed at step N of M` |
| Every step is behind and no step failed | `Finished` |
| Every step is behind and one or more steps failed | `Finished, X of M failed` |

A step is considered waiting when its raw state is `waiting` or `awaitsApproval(index)` returns `true`. Waiting affects the ended-run branch: an ended run that still waits for a reader continues to show its current step rather than presenting only an ended or failed message.

The status line intentionally reports a compact aggregate. Detailed failure counts remain attached to rows through `failedCalls`, and approval-specific UI is supplied as nested step content by the caller.

## Step Rendering and State Mapping

For every item in `steps`, the component renders a `PlaybookStepRow` with:

- `number={index + 1}` for the visible one-based number.
- `text={step.text}` for the step description.
- `state={drawnStateOf(step, liveness, awaitsApproval?.(index) ?? false)}` for the display state.
- `failed={failedCalls?.(index) ?? 0}` for failed-call presentation.
- `renderStep?.(index)` as optional nested content.

The raw protocol state is therefore not passed directly to the row. `drawnStateOf` receives the current liveness and approval status so that a step can be represented consistently while a run is active, stopped, or ended. This also keeps state-presentation rules centralized in the playbook step-state module.

The row key is `${index}-${step.text}`. Including the index preserves uniqueness for repeated step text, while including the text changes the key when a step's displayed description is replaced. The implementation does not use a server-side step identifier because none is required by this component's props.

## Continuation Link Labeling

When `openUrl` is present, the component renders a small outline button with the URL as its `href`. The label is computed by `openLabelOf`:

- If the URL uses `OPENFRAME_APP_SCHEME`, the label is `Open it in OpenFrame` using the registered display name.
- If `platformOfUrl(openUrl)` returns `openframe` or `openframe-dashboard`, the same OpenFrame-specific label is used.
- For any other URL, the generic label is `Open it`.

This allows a playbook to direct the user to the product when the destination is recognized, while avoiding an inaccurate product name for an external or otherwise unknown destination.

```mermaid
flowchart TD
    Url["Optional Open URL"] --> Present{{"URL Is Present?"}}
    Present -->|"No"| NoAction["Render No Action"]
    Present -->|"Yes"| Scheme{{"Uses OpenFrame App Scheme?"}}
    Scheme -->|"Yes"| ProductLabel["Label: Open It in OpenFrame"]
    Scheme -->|"No"| Address["Resolve Platform Address"]
    Address --> Known{{"Address Is OpenFrame?"}}
    Known -->|"Yes"| ProductLabel
    Known -->|"No"| GenericLabel["Label: Open It"]
    ProductLabel --> Button["Render Outline Button"]
    GenericLabel --> Button
```

## Runtime Flow

The normal render path is a pure derivation from props. No asynchronous work occurs inside `PlaybookStepsCard`.

```mermaid
sequenceDiagram
    participant Thread as Chat Thread
    participant Card as Playbook Steps Card
    participant Progress as Progress Calculation
    participant Row as Playbook Step Row
    participant User as Reader

    Thread->>Card: Supply playbook data and liveness
    Card->>Progress: Derive current step and status text
    Progress-->>Card: Return status line
    loop For each ordered step
        Card->>Row: Supply number, text, drawn state, and failures
        Card->>Row: Supply optional nested step content
        Row-->>Card: Render the step row
    end
    Card-->>Thread: Render semantic plan and optional action
    Card-->>User: Announce progress through status text
```

When the assistant or server replaces the playbook part in the thread, the parent re-renders the card with new `data` or liveness. The card then recomputes the current step and progress line and redraws each row. Expansion persistence, approval interaction, and command execution are outside this component and must be handled by the row or parent integration.

## Accessibility and Layout Behavior

The component includes several intentional accessibility and layout choices:

- The outer section uses `aria-label={title}`, giving the run an accessible name.
- The progress line uses `role="status"`, so changes can be announced without forcing the entire plan to be reread.
- The steps use an ordered list, preserving sequence semantics for screen readers and non-visual consumers.
- The layout uses a one-column grid with `min-w-0` and word breaking on title and summary text to avoid overflowing narrow chat panes.
- The progress line uses `whitespace-nowrap` and tabular numerals to keep the compact status stable while counts change.
- The continuation action is an outline button and is rendered only when a destination exists.

The component's comment describes an important interaction contract: the active step remains open, finished steps can fold onto their line, and a reader's manually chosen expansion state should remain stable. That behavior is implemented by the row and its surrounding state management, not by the card itself.

## Integration Guidance

A parent integrating the component should:

1. Pass the playbook part's `data` object without changing step order.
2. Pass the current `PlaybookRunLiveness` value when it differs from the default running state.
3. Use zero-based indexing inside `renderStep`, `failedCalls`, and `awaitsApproval`.
4. Return a non-negative failed-call count from `failedCalls`.
5. Return `true` from `awaitsApproval` only while a step has an actionable approval pending.
6. Render approval controls or command details through `renderStep` so they appear beneath the relevant row.
7. Supply `id` when the thread needs to identify a particular run in the rendered document.
8. Supply `openUrl` in the playbook data only when the destination is safe and intended for the reader.

A minimal integration shape is:

```tsx
<PlaybookStepsCard
  id={runId}
  data={playbookPart.data}
  liveness={runLiveness}
  failedCalls={stepIndex => failedCallCounts[stepIndex] ?? 0}
  awaitsApproval={stepIndex => approvalSteps.has(stepIndex)}
  renderStep={stepIndex => stepDetails[stepIndex]}
/>
```

The example uses application-owned values for callbacks. It does not imply that those values are provided by the card or by the library.

## Failure and Edge-Case Semantics

- **Stopped run:** A stopped step takes precedence when selecting the current step and causes the status to begin with `Stopped at`.
- **Ended run with unfinished steps:** The component reports `Ended at` unless a step failed, in which case it reports `Failed at` using the last failed step.
- **Ended run with approval or waiting:** The current step remains visible as `Step N of M` because the reader still has an outstanding action.
- **Completed run with failures:** The status reports the number of failed steps, while per-call failure detail remains available on rows.
- **Missing callbacks:** No nested step content is rendered, failed counts are zero, and approval is false.
- **Missing summary:** No empty summary paragraph is emitted.
- **Missing continuation URL:** No action container or button is emitted.
- **Empty step list:** `currentStepNumber` returns `0`, and the completed aggregate branch can report `Finished`. Valid protocol data should normally provide at least one step.
- **Unrecognized continuation destination:** The button remains usable but is labeled generically as `Open it`.

## Testing and Maintenance Notes

The code graph identifies the OpenFrame OSS Library test file `openframe-frontend-core/src/components/chat/__tests__/playbook-cards.test.tsx` and the story file `openframe-frontend-core/src/stories/ChatPlaybookCards.stories.tsx` as references for this component. Changes to progress wording, state precedence, callback indexing, or link recognition should be checked against those library artifacts.

The most sensitive invariants are:

- Current-step selection is one-based for display but callback indices are zero-based.
- Active state wins over stopped state, which wins over the next unfinished step.
- Approval and waiting affect both the progress line and the drawn step state.
- A stopped run is distinct from a completed run with failed steps.
- OpenFrame-specific link text depends on both the application scheme and recognized platform addresses.
- `PlaybookStepRow` remains the owner of row-level interaction and expansion behavior.

## Source and Ownership

The module is not defined in this repository's application source. It is supplied by the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core` and used by this repository's web application. Refer to the [source implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/playbook-steps-card.tsx) when reviewing implementation details or updating the library contract.

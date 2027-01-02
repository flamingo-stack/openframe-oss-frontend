# Activity Layout Utils

Activity Layout Utils is a pure layout engine for chat activity. It reads an ordered array of chat message parts and returns instructions describing where activity should be rendered: beneath a playbook step, in a compact fold, or at its original message position.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. Its implementation is maintained in the [Activity Layout source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/activity-layout.ts).

## Purpose And Scope

The module separates layout decisions from rendering. It does not create elements, mutate parts, or perform I/O. Consumers provide message parts and choose whether completed activity may be folded; the module returns maps and sets that a chat renderer can use to draw the message.

Its decisions cover four related concerns:

- Associate tool calls with the playbook step that filed them.
- Keep reasoning with the step activity or call it led to.
- Collapse sufficiently large runs of completed, non-interactive activity.
- Preserve approvals, batched calls, user text, and activity that failed before running as visible boundaries.

```mermaid
flowchart LR
    Parts["Ordered Chat Parts"] --> Layout["activityLayoutOf"]
    Parts --> RunCalls["callsOfRun"]
    Parts --> Approval["awaitsApprovalIn"]
    Layout --> Steps["Step Activity"]
    Layout --> Folds["Completed Activity Folds"]
    Layout --> Placed["Placed Part Indexes"]
    Steps --> Renderer["Chat Activity Renderer"]
    Folds --> Renderer
    Placed --> Renderer
```

## Module Position

Activity Layout Utils is a child of the chat utility layer in OpenFrame Frontend Core. It coordinates data from the chat protocol with display-oriented helpers:

- Chat protocol predicates identify tool parts, approval state, playbook-step metadata, and calls belonging to a run.
- Tool-call helpers produce the human-readable first line used as a fold label.
- Tool-part display helpers normalize tool input and identify failures that occurred before execution.
- The returned `ActivityLayout` is consumed by presentation code outside this pure utility.

The module does not own the chat protocol types. It relies on the `ChatPart` and `ChatToolPart` contracts and on the predicates imported by the source file.

```mermaid
flowchart TD
    Protocol["Chat Protocol Parts"] --> Classify["Part Classification"]
    ToolHelpers["Tool Call Display Helpers"] --> Label["Fold Label Construction"]
    DisplayHelpers["Tool Part Display Helpers"] --> Classify
    Classify --> LayoutEngine["Activity Layout Utils"]
    Label --> LayoutEngine
    LayoutEngine --> StepMap["steps"]
    LayoutEngine --> FoldMap["folds"]
    LayoutEngine --> PlacedSet["placed"]
```

## Data Model

### ActivityFold

`ActivityFold` describes one collapsible group:

```typescript
interface ActivityFold {
  indexes: number[];
  calls: number;
  failed: number;
  first: string;
}
```

- `indexes` preserves the original positions of every part in the fold.
- `calls` counts tool parts in those positions. Reasoning parts may also be present.
- `failed` counts tool parts whose state is `output-error`.
- `first` is the display line for the first tool call, generated through `toolCallLineOf`.

A fold is keyed by the index of its first part in `ActivityLayout.folds`.

### ActivityLayout

`ActivityLayout` is the complete result of `activityLayoutOf`:

```typescript
interface ActivityLayout {
  steps: Map<number, Map<number, number[]>>;
  folds: Map<number, ActivityFold>;
  placed: Set<number>;
}
```

The nested `steps` map has this shape:

```text
plan part index -> playbook step number -> ordered part indexes
```

`folds` maps a fold's first part index to its fold metadata. `placed` contains indexes that have already been assigned to a step or absorbed into a fold. A renderer can use this set to avoid drawing an activity part twice.

## Public Functions

### `activityLayoutOf`

```typescript
function activityLayoutOf(
  parts: readonly ChatPart[],
  skipFolds: boolean,
): ActivityLayout
```

This is the main layout operation. It performs two passes:

1. It associates reasoning and tool activity with known playbook steps.
2. Unless `skipFolds` is true, it groups remaining foldable activity into folds.

The function returns empty maps and a new empty set for an empty input. It preserves part indexes rather than copying or rewriting the parts themselves.

### `foldLabelOf`

```typescript
function foldLabelOf(fold: ActivityFold): string
```

For a single call, this returns the call's first-line description. For multiple calls, it returns the first description followed by `and N more`. This intentionally names the work instead of exposing only a numeric summary.

### `failedCallsOf`

```typescript
function failedCallsOf(
  parts: readonly ChatPart[],
  indexes: readonly number[],
): number
```

This counts the indexes whose parts are tool calls in the `output-error` state. It can be used for step-level status even when the step is expanded or no fold exists.

### `awaitsApprovalIn`

```typescript
function awaitsApprovalIn(
  parts: readonly ChatPart[],
  indexes: readonly number[],
): boolean
```

This returns true when at least one indexed tool part has approval status `pending`. It does not treat other approval states as waiting.

### `callsOfRun`

```typescript
function callsOfRun(
  parts: readonly ChatPart[],
  runId: string,
): number[]
```

This scans the complete message and returns the indexes of parts identified as calls belonging to `runId`. The result is ordered by the original message order, even when the calls are distributed across message content.

## Activity Placement Algorithm

### Step Activity Pass

The first pass tracks two pieces of state:

- `plans` maps a playbook-run identifier to the index of its `data-playbook-steps` part.
- `thoughts` collects reasoning indexes until the next non-reasoning part is processed.

When a playbook-steps part appears, it registers the run. When a tool part contains playbook-step metadata for a registered run, the utility adds the tool index and any reasoning indexes collected after the plan index to the corresponding step. Those indexes are also added to `placed`.

Reasoning before the relevant plan is not assigned to that plan. A tool part whose run is not yet known remains available for the later folding pass.

```mermaid
flowchart TD
    Start["Read Next Part"] --> Reasoning{{"Reasoning?"}}
    Reasoning -->|"Yes"| Hold["Hold Reasoning Index"]
    Reasoning -->|"No"| PlanPart{{"Playbook Steps Part?"}}
    PlanPart -->|"Yes"| Register["Register Run And Plan Index"]
    PlanPart -->|"No"| Metadata["Read Tool Step Metadata"]
    Register --> Clear["Clear Thought Buffer"]
    Metadata --> Known{{"Known Run And Step?"}}
    Known -->|"Yes"| Assign["Assign Thoughts And Call To Step"]
    Known -->|"No"| Clear
    Assign --> Mark["Mark Assigned Indexes As Placed"]
    Mark --> Clear
    Hold --> Next["Continue"]
    Clear --> Next
```

### Fold Pass

The second pass ignores indexes already placed beneath a step. For the remaining parts, `foldsAway` identifies activity that can be collapsed:

- Reasoning parts are foldable.
- Tool calls must be finished with `output-available` or `output-error`.
- Tool calls that failed before running are not foldable.
- Calls with a batch identifier remain visible.
- Calls with any approval status remain visible, whether pending, approved, or refused.

Fold candidates are accumulated until a non-foldable part is encountered. The run is emitted only when it contains at least three parts and at least one tool call. The minimum is controlled by `FOLD_MIN = 3`: fewer parts do not provide enough visual savings to justify a fold.

```mermaid
stateDiagram-v2
    [*] --> Collecting
    Collecting --> Collecting: Foldable unplaced part
    Collecting --> Boundary: Text, approval, batch, or non-foldable part
    Boundary --> Collecting: Start next candidate run
    Boundary --> [*]: No candidate run
    Collecting --> FoldCreated: Three or more parts with a tool call
    FoldCreated --> Collecting: Mark later indexes as placed
    Collecting --> [*]: End of message
```

Text is always a boundary. This prevents reader-authored content from being hidden inside an activity summary and ensures that a fold closes before text is rendered.

## Component Interaction

The following sequence shows how a typical message is processed. The layout utility reads protocol data, asks display helpers for call text and input arguments, and returns only structural metadata to the renderer.

```mermaid
sequenceDiagram
    participant Renderer as Chat Renderer
    participant Layout as Activity Layout Utils
    participant Protocol as Chat Protocol
    participant Display as Tool Display Helpers
    Renderer->>Layout: activityLayoutOf(parts, skipFolds)
    Layout->>Protocol: Identify reasoning, tool, plan, and run parts
    Protocol-->>Layout: Part classifications and metadata
    Layout->>Display: argsOf and failedBeforeRunning
    Display-->>Layout: Normalized arguments and failure status
    Layout->>Display: toolCallLineOf for fold first call
    Display-->>Layout: Human-readable call line
    Layout-->>Renderer: ActivityLayout maps and placed indexes
    Renderer->>Layout: foldLabelOf(fold) when drawing a fold
```

## Rules For Visibility And Folding

The utility distinguishes structural activity from activity that must remain independently visible.

| Part or condition | Step placement | Foldable | Reason |
|---|---:|---:|---|
| Reasoning | Held until associated activity | Yes | It explains the work that follows. |
| Finished tool call | Yes when step metadata resolves | Yes | Completed background work can be compacted. |
| Approval-bearing tool call | Yes when step metadata resolves | No | Approval state needs its own row. |
| Batched tool call | Yes when step metadata resolves | No | The batch relationship must remain visible. |
| Pre-execution failure | Yes when step metadata resolves | No | The user needs to see that execution never began. |
| User text | No special placement | No | Text belongs at its original position and ends a fold. |
| Active or unfinished tool call | Yes when step metadata resolves | No | Folding it could imply that work has stopped. |

The `failed` count on a fold includes all `output-error` tool calls in the fold. The fold eligibility check is stricter: a pre-execution failure prevents folding even though it is also an error state.

## Processing Flow Example

Consider a message containing a plan, reasoning, two completed calls, user text, and an approval-bearing call. The plan pass assigns the reasoning and calls that carry the plan's step metadata. The fold pass considers only indexes not already placed. If three or more eligible indexes occur consecutively, they form a fold; the text and approval call close that fold.

```mermaid
flowchart LR
    Plan["Plan Part"] --> Step["Step Map Entry"]
    Thought["Reasoning"] --> Step
    CallA["Completed Call"] --> Step
    CallB["Completed Call"] --> Step
    Step --> Placed["Placed Set"]
    Background["Unassigned Finished Activity"] --> Candidate["Fold Candidate Run"]
    Candidate --> Fold["ActivityFold"]
    Text["Reader Text"] --> Boundary["Close Fold"]
    Approval["Approval Call"] --> Boundary
    Boundary --> Renderer["Render In Message Order"]
```

The exact result depends on the metadata attached to each part. In particular, a tool call can be foldable only if it is not already placed under a step and does not carry approval or batch semantics.

## Usage Guidance

### Rendering A Message

A renderer should generally follow these steps:

1. Call `activityLayoutOf(parts, skipFolds)` once for the message.
2. Render step-associated indexes from `layout.steps` under their plan and step rows.
3. At an index present in `layout.folds`, render the fold using `foldLabelOf(layout.folds.get(index))`.
4. Skip indexes in `layout.placed` when they have already been drawn elsewhere.
5. Render all remaining parts at their original positions.

`placed` is deliberately a set of indexes rather than a set of parts. This makes duplicate prevention stable even when two parts have similar content.

### Live Messages

Pass `skipFolds = true` while a message is still being written. The source code documents this behavior explicitly: closing a fold over work the reader is watching could make active work appear finished. Once the message is stable, folding may be enabled according to the surrounding renderer's lifecycle policy.

### Approval Indicators

Use `awaitsApprovalIn` for step-level or group-level pending approval indicators. Do not infer approval from the presence of a tool call alone; the helper checks the protocol's approval status and only returns true for `pending`.

### Run-Level Views

Use `callsOfRun` when a view needs every call for a particular playbook run, including calls that occur in different parts of the message. The function returns indexes, allowing the caller to reuse the original parts and preserve message ordering.

## Complexity And Purity

For `n` message parts, `activityLayoutOf` is linear in the normal case: it makes a placement pass and a folding pass. The implementation uses maps and sets for placement lookup. `callsOfRun`, `failedCallsOf`, and `awaitsApprovalIn` also scan the supplied parts or indexes once.

The functions are pure with respect to their inputs:

- They do not mutate `parts`.
- They construct new maps, sets, arrays, and fold records.
- They do not access the network, browser storage, clocks, or rendering APIs.
- Their output is determined by part order, part metadata, and the `skipFolds` flag.

## Maintenance Considerations

Changes to this module should preserve several invariants:

- Every index in `steps` and every later index in a created fold is represented in `placed`.
- A fold contains at least three parts and at least one tool call.
- Approval-bearing and batched calls are never absorbed into a fold.
- User text closes a fold rather than being included in it.
- Fold labels remain useful to readers by naming the first call.
- Index order remains the message order; no part is cloned or reordered.

When changing classification rules, verify both passes together. A part excluded from step placement may become eligible for folding, while a part newly placed under a step will no longer be considered by the fold pass.

## Source And Dependency Boundary

The implementation belongs to the OpenFrame OSS Library, not to application-specific rendering code. OpenFrame OSS Frontend consumes it through the pinned `@flamingo-stack/openframe-frontend-core` package version recorded for this repository: `0.0.1124` from the package preview registry.

For implementation details and the authoritative source, see the [Activity Layout source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/activity-layout.ts).
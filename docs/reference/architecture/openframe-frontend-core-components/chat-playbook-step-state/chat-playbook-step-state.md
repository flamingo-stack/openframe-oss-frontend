# Chat Playbook Step State

The Chat Playbook Step State module converts a playbook step's reported execution state and run-level liveness into an accessible visual state. It is a small presentation module from the OpenFrame Frontend Core library, consumed by chat playbook views in the OpenFrame OSS Frontend application.

Its central responsibilities are to:

- Preserve a step's reported state while its run is active.
- Overlay an approval state when an action is waiting for user approval.
- Convert an in-progress step into a stopped or unfinished state when the run ends unexpectedly.
- Render state marks with icons, animation, color, and text alternatives so state is not communicated by color alone.

The implementation is provided by [`playbook-step-state.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/playbook-step-state.tsx) in the `@flamingo-stack/openframe-frontend-core` artifact.

## Module Context

The module sits at the boundary between the chat playbook protocol and the playbook step-row presentation layer. The protocol supplies the step state, while chat orchestration supplies run liveness and approval information. The module derives a display-only state and renders its mark; it does not mutate the playbook run or make transport requests.

```mermaid
flowchart LR
    Protocol["Chat Playbook Protocol"] --> Step["Chat Playbook Step"]
    Liveness["Playbook Run Liveness"] --> Derive["drawnStateOf"]
    Approval["Approval Awaiting Signal"] --> Derive
    Step --> Derive
    Derive --> State["Drawn State"]
    State --> Mark["StepMark"]
    Mark --> Row["Playbook Step Row"]
```

The module is part of the `openframe-frontend-core-components` area of the OpenFrame Frontend Core library. In this repository, that library is consumed through the pinned prerelease package version recorded for the application: `@flamingo-stack/openframe-frontend-core@0.0.1124`.

## Responsibilities and Boundaries

### Responsibilities

- Define the display-only `DrawnState` union.
- Provide human-readable state descriptions through `STEP_WORDS`.
- Map states to named icons and styling through the internal step-mark table.
- Render the first-column mark for a playbook step.
- Determine whether a step is settled through `isBehind`.
- Derive a final display state through `drawnStateOf`.

### Non-Responsibilities

- Persisting step state.
- Advancing or stopping a playbook run.
- Resolving approval requests.
- Subscribing to NATS, SSE, or another transport.
- Deciding the business meaning of a playbook action.
- Rendering the complete step row, step inputs, or playbook card.

These boundaries keep execution state in the chat protocol and orchestration layers while keeping visual interpretation local to the presentation component.

## Core Components

### Drawn State

`DrawnState` is the display state accepted by `StepMark` and returned by `drawnStateOf`:

- Every `PlaybookStepState` supported by the chat playbook protocol.
- `approval`, for a step whose action awaits an OK.
- `unfinished`, for a run that ended while the step still reported `doing`.

The two additional values are presentation states. They do not replace or mutate the protocol's stored step state.

### State Words

`STEP_WORDS` supplies explanatory copy and optional utility classes for states whose meaning should be announced explicitly:

| Display state | Accessible or visible wording | Emphasis |
| --- | --- | --- |
| `waiting` | Waits for an answer | Warning |
| `approval` | Waits for approval | Warning |
| `explained` | Explained, not done here | None |
| `stopped` | Stopped | None |
| `failed` | Failed | Error |
| `unfinished` | Not finished | None |

The map is partial because `todo`, `doing`, and `done` receive their primary wording from the step mark itself. This avoids relying on color alone and allows consumers to combine a mark with a state-specific explanation when one exists.

### Step Mark

`StepMark` accepts a single `state` property and renders the mark used in the first column of a playbook step row.

| State | Mark | Semantics |
| --- | --- | --- |
| `todo` | Empty bordered circle | The step has not started. The mark is labeled “To do.” |
| `doing` | Spinning loader | The step is currently working. Animation is disabled for reduced-motion users. |
| `waiting` | Clock icon | The step waits for an answer. |
| `approval` | Clock icon | The step waits for approval. |
| `done` | Check icon | The step completed successfully. The mark is labeled “Done.” |
| `explained` | Minus-circle icon | The step was explained rather than executed here. |
| `stopped` | Stop-circle icon | The run or step was stopped. |
| `failed` | X-mark circle icon | The step failed. |
| `unfinished` | Minus-circle icon | The run ended before the in-progress step reached a terminal result. |

Named icons are resolved through the shared icon-loading utility. The working mark uses `Loader2` directly and applies the Flamingo cyan text color plus a spin animation.

### Behind-State Detection

`isBehind` checks whether a step's protocol state is included in `PLAYBOOK_SETTLED_STATES`. A settled step is considered past the active execution point. This check is important when an approval signal is present: approval is displayed only for a step that is not already settled.

### Display-State Derivation

`drawnStateOf` combines three inputs:

- `step`: the protocol step, including its reported state.
- `liveness`: the run-level liveness, such as `running` or `stopped`.
- `awaitsApproval`: whether the current action is waiting for approval.

Its precedence is deliberate:

1. An approval overlay wins when approval is awaited and the step is not settled.
2. The reported state is preserved when the step is not `doing`, or when the run is still `running`.
3. A `doing` step in a stopped run is displayed as `stopped`.
4. A `doing` step in any other non-running condition is displayed as `unfinished`.

```mermaid
flowchart TD
    Start["Receive step, liveness, and approval flag"] --> Pending{"Approval awaited and step unsettled?"}
    Pending -->|"Yes"| ApprovalState["Return approval"]
    Pending -->|"No"| Preserve{"Step is not doing, or run is running?"}
    Preserve -->|"Yes"| Reported["Return reported step state"]
    Preserve -->|"No"| Stopped{"Run is stopped?"}
    Stopped -->|"Yes"| StoppedState["Return stopped"]
    Stopped -->|"No"| UnfinishedState["Return unfinished"]
```

## State Precedence

The following table summarizes the observable results. “Reported state” means the original `step.state` value.

| Step condition | Run liveness | Approval awaited | Drawn state |
| --- | --- | --- | --- |
| Any unsettled step | Any | Yes | `approval` |
| Settled step | Any | Yes or no | Reported state |
| Non-`doing` step | Any | No | Reported state |
| `doing` step | `running` | No | `doing` |
| `doing` step | `stopped` | No | `stopped` |
| `doing` step | Other non-running value | No | `unfinished` |

Approval is intentionally evaluated before liveness. If an unsettled step is awaiting approval, the user-facing condition is the approval wait rather than a generic stopped or unfinished condition.

## Rendering Flow

The component interaction flow is presentation-only:

```mermaid
sequenceDiagram
    participant Row as Playbook Step Row
    participant Deriver as drawnStateOf
    participant Mark as StepMark
    participant Icons as Named Icon Loader
    Row->>Deriver: Pass step, liveness, and approval flag
    Deriver-->>Row: Return display state
    Row->>Mark: Render display state
    Mark->>Icons: Resolve waiting, done, or terminal icon
    Icons-->>Mark: Return icon component
    Mark-->>Row: Render accessible step mark
```

A parent such as a playbook step row is responsible for calling `drawnStateOf` and passing its result to `StepMark`. The module itself exposes the mark renderer and state derivation, not a complete row component.

## Accessibility and Motion Behavior

The module uses several mechanisms to make state understandable without visual color perception:

- `todo` and `done` marks expose explicit image labels, “To do” and “Done.”
- States with additional explanation are represented in `STEP_WORDS`, including waiting, approval, failure, and unfinished execution.
- Decorative icons without their own label are marked as hidden from assistive technology.
- Warning and error utility classes supplement, rather than replace, state wording.
- The `doing` loader uses `motion-reduce:animate-none`, so reduced-motion preferences disable spinning while retaining the working indication.

Consumers should preserve the surrounding state text when they render the step row. Replacing the mark with color-only styling would discard the accessibility behavior encoded by this module.

## Example Integration

A parent view can derive and render a mark as follows. The example illustrates the data flow without prescribing a particular step-row layout.

```tsx
const displayState = drawnStateOf(step, liveness, awaitsApproval);

return <StepMark state={displayState} />;
```

The parent should obtain `step` from the chat playbook protocol and `liveness` from the playbook run orchestration context. Approval status should represent the active action's approval requirement, not merely the existence of an approval-related message elsewhere in the conversation.

## Operational Scenarios

### Active Execution

A step with reported state `doing` remains `doing` while liveness is `running`. The loader communicates ongoing work and respects reduced-motion settings.

### Waiting for Approval

When `awaitsApproval` is true and the step is unsettled, `drawnStateOf` returns `approval`. The clock mark and “Waits for approval” wording distinguish this state from ordinary work in progress.

### Graceful Completion

Settled states are preserved. For example, a completed step remains `done` even if an approval flag is still present, because `isBehind` prevents an obsolete approval overlay from replacing the terminal state.

### Stopped Run

If a step still reports `doing` but the run is stopped, the display becomes `stopped`. This communicates that the run ended rather than implying that the action completed.

### Abandoned or Incomplete Run

If a `doing` step is observed while liveness is no longer `running` and is not explicitly `stopped`, the display becomes `unfinished`. This prevents a stale loader from suggesting that work continues indefinitely.

## Dependencies

The module has four functional dependency groups:

```mermaid
flowchart TD
    StepState["Chat Playbook Step State"] --> Protocol["Chat Playbook Protocol"]
    StepState --> LivenessType["Playbook Run Liveness Type"]
    StepState --> IconUtility["Named Icon Utility"]
    StepState --> Loader["Lucide Loader Icon"]
    Protocol --> Settled["Settled State Set"]
    Protocol --> StepType["Chat Playbook Step Type"]
```

- **Chat playbook protocol:** supplies `ChatPlaybookStep`, `PlaybookStepState`, and `PLAYBOOK_SETTLED_STATES`.
- **Playbook run typing:** supplies `PlaybookRunLiveness` for run-level lifecycle interpretation.
- **Shared icon utility:** supplies `IconRef` and `NamedIcon` for registered icons such as the clock, check, stop-circle, and error marks.
- **Lucide React:** supplies the animated `Loader2` icon for active work.

The implementation is assembled into the `@flamingo-stack/openframe-frontend-core` package and runs as part of the frontend application's chat UI. It has no direct dependency on the repository's NATS transport or on persistence; those layers provide upstream state through the consuming chat components.

## Testing and Maintenance Guidance

When changing this module, verify the following behavior:

1. An unsettled step awaiting approval always renders as `approval`.
2. A settled step cannot be overwritten by an approval overlay.
3. A `doing` step remains active only while liveness is `running`.
4. A stopped run produces `stopped` for an in-progress step.
5. Other non-running outcomes produce `unfinished` rather than a permanent loader.
6. Every new visual state has either explicit wording or a deliberate accessible mark label.
7. Reduced-motion behavior remains intact for the working indicator.
8. Icon names remain registered with the shared icon-loading system.

Changes to protocol state names or settled-state membership should be reviewed together with `drawnStateOf`, `STEP_WORDS`, and the step-row consumer. A protocol state can be technically valid while still lacking a meaningful visual mark or accessible description.

## Source and Ownership

The implementation is owned by the OpenFrame Frontend Core library and is consumed by this repository's web application. Refer to the verified source file for the authoritative implementation:

- [`playbook-step-state.tsx` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/playbook-step-state.tsx)

This documentation describes the behavior of the supplied source snapshot; runtime behavior may also depend on the protocol types, icon registry, and liveness values supplied by the consuming application.

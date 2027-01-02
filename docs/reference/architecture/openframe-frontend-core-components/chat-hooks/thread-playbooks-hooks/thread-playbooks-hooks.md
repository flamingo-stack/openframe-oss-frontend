# Thread Playbooks Hooks

The Thread Playbooks Hooks module derives the current playbook-run state for a chat thread. It converts the thread's chat messages and assistant busy state into two presentation-oriented results: a stable map of run liveness values and an optional pinned playbook plan for display beneath the thread.

The implementation is supplied by the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core` and is consumed at runtime by this repository's `apps/web` application. The source implementation is available in [use-thread-playbooks.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-thread-playbooks.ts).

## Purpose and Responsibilities

Thread Playbooks Hooks provides a read-only projection of playbook activity in a conversation. Its responsibilities are to:

- Discover playbook plans embedded in the message history.
- Calculate whether each plan is currently running, stopped, or ended.
- Keep the run map shallow-stable when no run status changes.
- Select the plan that should be pinned below the thread.
- Identify whether the selected run is waiting for user approval.
- Normalize the selected plan so its begun step is represented consistently.

The hook does not start, stop, or resume playbooks. It does not perform I/O, subscribe to a transport, or mutate messages. Those behaviors belong to the chat engine, transport, and playbook-run producers that supply the inputs.

## Source Location and Exported API

| Item | Description |
| --- | --- |
| Source file | `openframe-frontend-core/src/components/chat/hooks/use-thread-playbooks.ts` |
| Package | `@flamingo-stack/openframe-frontend-core` |
| Main hook | `useThreadPlaybooks(messages, busy)` |
| Result type | `ThreadPlaybooks` |
| Run map type | `PlaybookRuns` |
| Runtime consumer | This repository's `apps/web` application |

### `PlaybookRuns`

`PlaybookRuns` is a read-only record keyed by playbook plan ID. Each value is a `PlaybookRunLiveness` state derived from the thread messages and the assistant's current busy state.

```typescript
type PlaybookRuns = Readonly<Record<string, PlaybookRunLiveness>>
```

The implementation uses the plan ID as the identity boundary. If the message history contains multiple plan observations with the same ID, the newest observation wins.

### `ThreadPlaybooks`

The hook returns the following structure:

```typescript
interface ThreadPlaybooks {
  runs: PlaybookRuns
  pinned: {
    plan: ChatPlaybookStepsPart
    awaitsApproval: boolean
  } | null
}
```

- `runs` contains the liveness state for every discovered plan.
- `pinned` contains the plan selected for inline thread display, or `null` when no plan needs to be shown.
- `pinned.awaitsApproval` distinguishes approval-gated work from other waiting work.
- `pinned.plan` is normalized with `withBegunStep` before it is returned.

## Architecture Overview

Thread Playbooks Hooks is a small orchestration layer over chat-protocol and chat-activity helpers. It receives message state from a caller, asks the playbook protocol to discover and interpret plans, asks activity helpers about approval and run calls, and returns a UI-ready projection.

```mermaid
flowchart LR
    Messages["Chat message history"] --> Hook["useThreadPlaybooks"]
    Busy["Assistant busy state"] --> Hook
    Hook --> Plans["plansOf and standingOf"]
    Hook --> Activity["callsOfRun and awaitsApprovalIn"]
    Hook --> Normalize["withBegunStep"]
    Hook --> Stable["useStableShallow"]
    Stable --> Runs["Stable run liveness map"]
    Normalize --> Pinned["Optional pinned plan"]
    Activity --> Pinned
```

The protocol helpers and message types are part of the OpenFrame OSS Library. The hook composes them rather than reimplementing plan parsing or step-state semantics.

## Inputs and Derived State

### Messages

The `messages` argument is a read-only array of `ChatMessage` values. The hook passes this history to `plansOf`, which returns the plans found in the thread together with the message index used to inspect the corresponding playbook parts.

The message at the selected plan's index is then read to obtain its `parts`. Those parts are used for both approval detection and plan normalization.

### Busy State

The `busy` argument indicates whether the assistant is currently working. It is intentionally applied only to the latest turn's current plan state:

- A plan is `running` only when the assistant is busy and `standingOf(messages, plan).current` is true.
- A plan is never considered running merely because one of its steps was previously marked as doing.
- Historical plans can therefore remain `stopped` or `ended` while a later turn is active.

This prevents stale message state from presenting an old run as active.

## Run Liveness Algorithm

The private `livenessOf` function derives one state for a discovered plan:

1. Call `standingOf(messages, found)` to obtain `current` and `stopped` flags.
2. Combine `busy` and `current` into `running`.
3. Return `running` when both are true.
4. Otherwise return `stopped` when the plan is stopped.
5. Return `ended` for every remaining case.

```mermaid
flowchart TD
    Start["Discovered plan"] --> Standing["Read current and stopped standing"]
    Standing --> BusyCurrent{{"Assistant busy and plan current?"}}
    BusyCurrent -->|"Yes"| Running["Return running"]
    BusyCurrent -->|"No"| Stopped{{"Plan stopped?"}}
    Stopped -->|"Yes"| StoppedResult["Return stopped"]
    Stopped -->|"No"| Ended["Return ended"]
```

The resulting state is intentionally conservative: current message activity is not enough to claim that the assistant is running unless the caller also reports that the assistant is busy.

## Run Map Construction

The hook obtains plans with `plansOf(messages)` and creates a record from each plan ID to its liveness state. The plan list is reversed before `Object.fromEntries` constructs the record. This ordering implements the documented duplicate-ID rule:

- `plansOf` is treated as oldest-first.
- Reversing the list places the newest duplicate first.
- `Object.fromEntries` keeps the newest duplicate's value for a repeated ID.

The completed record is passed to `useStableShallow<PlaybookRuns>`. As a result, consumers can use referential equality to avoid rerendering when the individual run values have not changed.

```mermaid
flowchart LR
    History["Messages"] --> Discover["plansOf"]
    Discover --> Oldest["Oldest-first plan list"]
    Oldest --> Reverse["Reverse for duplicate precedence"]
    Reverse --> Record["Build plan ID to liveness record"]
    Record --> Stable["useStableShallow"]
    Stable --> Output["runs"]
```

## Pinned Plan Selection

The hook selects at most one plan for inline display:

1. Find the first plan whose run state is `running`. This is `atWork`.
2. If no plan is running, use the first discovered plan as `shown`.
3. If no plans exist, return `pinned: null`.
4. For the selected message, compute approval state and normalize the plan.
5. Return the plan only when it is active or waiting.

The selection expression is equivalent to:

```typescript
const shown = atWork ?? plans[0]
```

A running plan takes precedence over an older plan that may be waiting. When nothing is running, the newest plan observation represented by `plans[0]` is inspected for approval or step-level waiting.

## Waiting and Approval Semantics

For the selected plan, the hook computes:

```typescript
const awaitsApproval = awaitsApprovalIn(parts, callsOfRun(parts, shown.plan.id))
const plan = withBegunStep(shown.plan, parts)
const waits = awaitsApproval || plan.data.steps.some(step => step.state === 'waiting')
```

The plan is pinned when either of these conditions is true:

- `atWork` exists, meaning the selected plan is currently running.
- `waits` is true, meaning approval or a waiting step requires the thread reader's attention.

The returned `awaitsApproval` flag preserves the distinction between approval waiting and other waiting states. The plan itself is normalized after the message parts are selected, so display consumers receive the begun-step representation rather than an unprocessed protocol payload.

```mermaid
flowchart TD
    Selected["Selected plan and message parts"] --> Calls["callsOfRun"]
    Calls --> Approval["awaitsApprovalIn"]
    Selected --> Begun["withBegunStep"]
    Begun --> Waiting{{"Any step state is waiting?"}}
    Approval --> Waits["Approval or step waiting"]
    Waiting --> Waits
    AtWork["A running plan exists"] --> Pin{{"Running or waiting?"}}
    Waits --> Pin
    Pin -->|"Yes"| ReturnPlan["Return normalized pinned plan"]
    Pin -->|"No"| ReturnNull["Return pinned null"]
```

## End-to-End Processing Flow

The complete synchronous flow is as follows:

```mermaid
sequenceDiagram
    participant View as Chat view
    participant Hook as Thread Playbooks Hooks
    participant Protocol as Playbook protocol helpers
    participant Activity as Activity helpers
    participant Stable as Stable shallow helper
    View->>Hook: Provide messages and busy
    Hook->>Protocol: Discover plans
    Protocol-->>Hook: Plans with IDs and message indexes
    loop For each discovered plan
        Hook->>Protocol: Derive standing and liveness
    end
    Hook->>Stable: Stabilize run map
    Stable-->>Hook: Stable runs record
    alt A plan is available
        Hook->>Activity: Inspect run calls and approval state
        Activity-->>Hook: Approval status
        Hook->>Protocol: Normalize begun step
        Protocol-->>Hook: Display-ready plan
        Hook-->>View: runs and optional pinned plan
    else No plans are available
        Hook-->>View: runs and null pinned plan
    end
```

## Selection Behavior by Scenario

| Scenario | `runs` behavior | `pinned` behavior |
| --- | --- | --- |
| No playbook plans | Empty record | `null` |
| Current plan while assistant is busy | Current plan is `running` | Current plan is returned |
| Current plan while assistant is not busy and not stopped | `ended` | Returned only if it is waiting |
| Plan explicitly stopped | `stopped` | Returned only if another condition makes the selected plan wait or run |
| Waiting step without approval | Corresponding liveness is derived normally | Normalized plan is returned with `awaitsApproval: false` |
| Approval required | Corresponding liveness is derived normally | Normalized plan is returned with `awaitsApproval: true` |
| Multiple observations with one plan ID | Newest observation wins | Selection uses the plan ordering returned by `plansOf` |
| Older plan plus a running newer plan | Older plan remains in `runs` | Running plan is pinned |

## React and Rendering Considerations

`useThreadPlaybooks` is a React hook because it uses `useStableShallow`. Callers should invoke it unconditionally at the top level of a component or another hook and pass the current message list and assistant busy state on each render.

The stable shallow result is useful for consumers that derive memoized UI from `runs`. The hook does not promise that the outer `ThreadPlaybooks` object is stable; the stability guarantee applies to the run-map value supplied to `useStableShallow` when its shallow entries remain unchanged.

The hook performs no asynchronous work and does not expose loading or error states. A caller that loads messages asynchronously should handle loading and transport errors before invoking or rendering the playbook presentation.

## Dependency Boundaries

The implementation depends on the following logical contracts:

| Dependency | Role in Thread Playbooks Hooks |
| --- | --- |
| `ChatMessage` | Type of the input message history |
| `ChatPlaybookStepsPart` | Type of the normalized pinned plan |
| `ThreadPlan` | Internal plan representation returned by playbook discovery |
| `plansOf` | Finds plans in the message history |
| `standingOf` | Determines whether a plan is current or stopped |
| `withBegunStep` | Produces a plan with its begun step represented for display |
| `PlaybookRunLiveness` | Defines the allowed run-state values |
| `callsOfRun` | Extracts calls associated with a plan run |
| `awaitsApprovalIn` | Detects approval waiting in the run's activity |
| `useStableShallow` | Preserves the run-map reference when shallow values do not change |

These dependencies are imported from the OpenFrame OSS Library source file identified above. Thread Playbooks Hooks is therefore an adapter between protocol-level playbook data and the presentation state expected by chat UI components.

## Invariants and Edge Cases

- The hook always returns a `runs` record, including when no plans are found.
- The hook returns `pinned: null` when `plansOf(messages)` is empty.
- Only a current plan can be `running`, and only when `busy` is true.
- A plan with an old `doing` step is not automatically considered active.
- Duplicate plan IDs resolve to the newest plan's liveness value during record construction.
- A plan can be selected for display because it is waiting even when it is no longer running.
- Approval waiting is reported separately from generic step waiting.
- The hook reads message parts but does not mutate the input array, message objects, or plan objects.
- No network requests, timers, subscriptions, or side effects are created by this module.

## Maintenance Guidance

When changing this module, preserve the separation between state derivation and state production:

1. Keep protocol parsing and plan semantics in the playbook helpers.
2. Keep transport and assistant-busy ownership in the caller or chat engine.
3. Keep this hook focused on selecting and projecting thread-level playbook state.
4. Preserve the duplicate-ID precedence rule unless the ordering contract of `plansOf` changes.
5. Update the pinned-plan condition together with any changes to approval or waiting semantics.
6. Retain shallow stabilization so downstream chat views do not rerender solely because an equivalent record was reconstructed.

Tests for this module should cover empty histories, duplicate plan IDs, busy and non-busy current plans, stopped plans, approval waits, generic waiting steps, and stable references across unchanged inputs.

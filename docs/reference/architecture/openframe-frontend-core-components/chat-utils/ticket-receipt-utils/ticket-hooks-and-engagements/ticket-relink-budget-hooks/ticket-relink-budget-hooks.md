# Ticket Relink Budget Hooks

The Ticket Relink Budget Hooks module provides the retry-budget state machine used when ticket timeline files are discovered before their links are available. It records which files have subsequently become linked, tracks the result-count baseline for the current retry run, and selects the next delay from a bounded schedule.

The module is supplied by the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core` and runs inside this repository's web application. Its implementation is the `relink-budget.ts` source file in the library:

[Ticket Relink Budget Hooks source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/tickets/hooks/relink-budget.ts)

## Purpose And Scope

Ticket engagement processing can encounter file records whose links are not present yet. Rather than retrying indefinitely or retrying every file on every update, Ticket Relink Budget Hooks maintains a small, explicit budget for re-reading the ticket timeline.

The module has two exported core components:

- `RelinkBudget`: the state contract for one retry run.
- `nextRelink`: a pure transition function that produces the next budget and delay, or ends the run.

The module does not perform network requests, timers, file reads, or ticket mutations. The surrounding ticket-engagement hook owns those effects and calls `nextRelink` after timeline results are processed.

## Position In The System

Ticket Relink Budget Hooks belongs to the ticket receipt and engagement portion of the shared frontend library. The consuming application imports the library implementation through the pinned frontend-core package dependency.

```mermaid
flowchart LR
    TicketTimeline["Ticket Timeline Results"] --> EngagementHook["Ticket Engagement Processing"]
    EngagementHook --> UnlinkedFiles["Unlinked File Set"]
    EngagementHook --> ResultCount["Result Count"]
    UnlinkedFiles --> RelinkBudget["Ticket Relink Budget Hooks"]
    ResultCount --> RelinkBudget
    ExistingBudget["Existing Relink Budget"] --> RelinkBudget
    RelinkBudget --> Transition["Next Budget And Delay"]
    Transition --> Timer["Caller Schedules Re-read"]
    Timer --> TicketTimeline
```

The module is therefore a decision boundary between ticket-result processing and the side-effecting retry orchestration. Keeping that boundary pure makes the retry policy deterministic and testable without a transport or timer.

## Core Data Contract

### Relink Budget

`RelinkBudget` contains the state required to continue or restart a retry run:

| Field | Type | Meaning |
| --- | --- | --- |
| `files` | `ReadonlyMap<string, boolean>` | Each observed file name and whether a later read has brought back its link. |
| `since` | `number` | The ticket query result count at which the current retry run began. |

The map key is the file identifier supplied by the caller. The implementation treats it as an opaque string and does not parse or normalize it.

The boolean value has a deliberately narrow meaning:

- `false`: the file is currently unlinked or has not yet been confirmed linked during the tracked run.
- `true`: the file was previously observed as linked during the tracked run and is eligible to participate in a later fresh run if the current run expires.

Although `files` is exposed as a `ReadonlyMap`, `nextRelink` creates a new mutable `Map` for each returned budget. It does not mutate the input budget's map.

## Retry Schedule

The implementation defines three delay slots:

| Retry offset from `since` | Delay |
| ---: | ---: |
| `0` | 2 seconds |
| `1` | 4 seconds |
| `2` | 8 seconds |
| `3` or later | No scheduled delay from the current run |

The delay is returned in milliseconds. `undefined` means the caller has no further delay to schedule for the current transition; it is distinct from the function returning `undefined`, which means the relink run is complete because no files remain unlinked.

## `nextRelink` API

```typescript
function nextRelink(
  budget: RelinkBudget | undefined,
  unlinked: ReadonlySet<string>,
  results: number,
): { budget: RelinkBudget; delay: number | undefined } | undefined
```

### Parameters

- `budget`: the previous retry state, or `undefined` when starting a new run.
- `unlinked`: the set of files that still do not have links after the latest timeline result.
- `results`: the latest ticket query result count. The function uses the difference between this value and `budget.since` as the retry offset.

### Return Value

The function has two terminal or continuing outcomes:

1. **Completed run**: returns `undefined` when `unlinked` is empty.
2. **Continuing or exhausted run**: returns a new `RelinkBudget` and a delay value. The delay can itself be `undefined` when the current budget has reached the end of its three delay slots.

## Transition Rules

The transition algorithm follows these steps:

1. If the caller reports no unlinked files, stop immediately and return `undefined`.
2. If there is no previous budget, initialize an empty file map and set `since` to the current `results` count.
3. Determine whether the existing run is over by checking whether `results - since` is greater than the number of configured delays.
4. Decide whether a new run starts when at least one current unlinked file is new to the map, or when the prior run is over and at least one file had previously been marked linked.
5. Rebuild the file map from the latest `unlinked` set:
   - previously tracked files are marked `true` only when they are absent from the current unlinked set;
   - current unlinked files are always marked `false`;
   - newly observed files are added with `false`.
6. Reset `since` to the current result count only when a new run starts. Otherwise, preserve the prior baseline.
7. Return the rebuilt budget and select the delay using the current offset in `RELINK_DELAYS_MS`.

```mermaid
flowchart TD
    Start["Latest Timeline Result"] --> HasUnlinked{{"Any Unlinked Files?"}}
    HasUnlinked -->|"No"| Complete["Return Undefined"]
    HasUnlinked -->|"Yes"| Previous["Use Existing Budget Or Initialize"]
    Previous --> Expired["Check Result Offset"]
    Expired --> Restart{{"New File Or Expired Run With Linked File?"}}
    Restart -->|"Yes"| Reset["Set Since To Current Results"]
    Restart -->|"No"| Preserve["Preserve Since"]
    Reset --> Rebuild["Rebuild File Status Map"]
    Preserve --> Rebuild
    Rebuild --> Delay["Select Delay By Result Offset"]
    Delay --> Return["Return Budget And Delay"]
```

## File Status Reconciliation

The returned map is a reconciliation of the previous observation and the latest unlinked set, not a history of every read. The latest set is authoritative for the current result.

For example, if the previous map contains `a` and `b`, and the latest unlinked set contains only `b`, the rebuilt map marks `a` as `true` and `b` as `false`. If a new file `c` appears in the unlinked set, it is added as `false`.

```mermaid
flowchart LR
    PreviousMap["Previous File Map"] --> Reconcile["Reconcile With Latest Unlinked Set"]
    LatestSet["Latest Unlinked Set"] --> Reconcile
    Reconcile --> LinkedStatus["Files Absent From Set Become Linked"]
    Reconcile --> UnlinkedStatus["Files In Set Become Unlinked"]
    LinkedStatus --> NewMap["New File Status Map"]
    UnlinkedStatus --> NewMap
```

This model allows a file to remain represented after it becomes linked. That retained `true` state is important to the expired-run check: when the current run is over, a previously linked file can cause a fresh retry run to begin if it appears unlinked again.

## Run Lifecycle

A normal retry lifecycle looks like this:

1. The ticket timeline contains one or more files without links.
2. The caller invokes `nextRelink` without a budget.
3. The function establishes the current result count as `since` and returns the first delay.
4. After a delayed re-read, the caller supplies the new unlinked set and result count.
5. The function preserves the baseline while a retry run is within its configured window and advances the delay slot through the result-count offset.
6. When all files are linked, the function returns `undefined` and the caller stops scheduling re-reads.
7. If the run has exceeded its delay slots, the caller receives no current-run delay. A subsequent state transition can establish a new baseline when the restart conditions are met.

```mermaid
stateDiagram-v2
    [*] --> UnlinkedDetected
    UnlinkedDetected --> RetryScheduled: files remain unlinked
    RetryScheduled --> RetryScheduled: result offset advances
    RetryScheduled --> Linked: unlinked set is empty
    RetryScheduled --> RetryWindowEnded: offset exceeds schedule
    RetryWindowEnded --> RetryScheduled: restart condition is met
    Linked --> [*]
```

The function itself does not enforce when the caller invokes the next read. It only reports the policy decision. Timer ownership, query execution, result counting, and cancellation remain outside this module.

## Purity And Immutability

`nextRelink` is a pure state transition for its inputs:

- it does not mutate the supplied `RelinkBudget`;
- it does not mutate the supplied `ReadonlySet`;
- it creates a new file map for the returned budget;
- it derives the delay from input state and the fixed schedule;
- it performs no asynchronous work.

These properties make the function suitable for unit tests that assert exact state transitions. Tests should compare both the returned `since` value and every file status in `files`, in addition to checking the delay or terminal result.

## Edge Cases

### No Unlinked Files

An empty `unlinked` set takes precedence over all other state. Even if a previous budget exists or its retry window has expired, the function returns `undefined` and does not create another budget.

### First Observation

When `budget` is `undefined`, the function initializes `since` from the current `results` value. This means the first returned delay uses offset `0`, corresponding to the first configured delay slot.

### Newly Discovered Files

A file absent from the previous map causes `startsOver` to be true when it is currently unlinked. The new file is inserted with a `false` status, and the current result count becomes the new baseline.

### Files That Become Linked

Files absent from the latest `unlinked` set are marked `true` if they were already tracked. They remain in the map so the state can distinguish a file that was previously linked from one that has never been observed.

### Expired Retry Window

The current run is considered over when `results - since` is greater than `RELINK_DELAYS_MS.length`. At that point, a previously linked file that is now unlinked can trigger a new baseline. The delay selection still follows the array index derived from the current offset, so callers should treat an `undefined` delay as a signal that the current schedule has no slot at that offset.

### Failed Reads

The implementation's contract states that `results` counts query results, including failed reads. The function does not inspect or classify failures itself; the caller must include them in the result count it passes to `nextRelink`.

## Complexity

Let `n` be the number of files in the previous map and `m` the number of files in the current unlinked set.

- Checking for an empty set is constant time.
- Detecting a restart scans the current unlinked set: `O(m)`.
- Rebuilding the map scans the previous keys and current unlinked set: `O(n + m)`.
- Additional space is `O(n + m)` for the returned map.

The function uses `Map` and `Set` membership operations, so the normal expected cost of each membership lookup is constant time.

## Integration Responsibilities

The surrounding ticket engagement orchestration should:

- pass the latest unlinked file identifiers as a `ReadonlySet<string>`;
- pass a result count that includes failed reads, consistent with the contract;
- retain the returned budget for the next transition;
- schedule a re-read only when the returned delay is defined;
- stop scheduling when `nextRelink` returns `undefined`;
- avoid treating a returned budget with an undefined delay as the same thing as a fully linked run.

Ticket Relink Budget Hooks intentionally does not define the transport or UI behavior for these responsibilities. Those concerns belong to the caller in the ticket engagement layer.

## Dependency And Ownership Summary

| Concern | Owner |
| --- | --- |
| Retry schedule constants | Ticket Relink Budget Hooks |
| Retry state representation | `RelinkBudget` |
| State transition and delay selection | `nextRelink` |
| Timeline query and file-link discovery | Ticket engagement caller |
| Timer or delayed task execution | Ticket engagement caller |
| Ticket rendering and user interaction | Consuming application |
| Package delivery | `@flamingo-stack/openframe-frontend-core` |

## Source Reference

The implementation documented here is maintained in the OpenFrame OSS Library and consumed by OpenFrame OSS Frontend through its frontend-core dependency:

[View `relink-budget.ts` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/tickets/hooks/relink-budget.ts)

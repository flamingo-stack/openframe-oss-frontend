# Ui Resumable Timeout Hooks

The Ui Resumable Timeout Hooks module provides a React hook for timing work that may be interrupted and resumed. Its primary use case is a time-based UI interaction, such as an autoplay carousel, where leaving the active view should pause the countdown rather than restart it.

The module is implemented in the OpenFrame Frontend Core library and consumed by applications in the OpenFrame OSS Frontend repository. It exposes one public options interface and one hook.

## Purpose and Scope

Ui Resumable Timeout Hooks separates the lifecycle of a countdown from the lifecycle of the component that displays it. A caller supplies:

- Whether the countdown is currently running.
- The total duration of the wait.
- A key identifying the current item or logical wait.
- A callback to run when the full duration has elapsed.

The hook accumulates elapsed time across multiple running intervals. When `running` changes to `false`, the current interval is stopped and its elapsed time is banked. When `running` becomes `true` again for the same `resetKey`, the next timeout uses only the remaining duration.

A new `resetKey` represents a new wait. The accumulated time is discarded and the returned progress value starts at zero.

## Package and Source Ownership

The implementation belongs to the `@flamingo-stack/openframe-frontend-core` artifact supplied by the OpenFrame OSS Library. This frontend repository runs the hook through its web applications rather than defining the hook locally.

- **Source repository:** [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib)
- **Source file:** [use-resumable-timeout.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-resumable-timeout.ts)
- **Consumed artifact:** `@flamingo-stack/openframe-frontend-core`
- **Pinned artifact reference:** `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`

## Architecture Overview

The hook has four cooperating concerns:

1. **Running state** controls whether a timeout exists.
2. **The banked ref** stores elapsed milliseconds for the active key without requiring a render for every clock update.
3. **The shown state** publishes the most recently banked value to renderers such as progress bars.
4. **The callback ref** keeps the timeout pointed at the latest `onElapsed` function without making callback identity changes restart the timer.

```mermaid
flowchart LR
    Caller["UI caller"] --> Hook["useResumableTimeout"]
    Hook --> Running["running option"]
    Hook --> Key["resetKey option"]
    Hook --> Duration["durationMs option"]
    Hook --> Banked["Banked elapsed ref"]
    Hook --> Shown["Shown elapsed state"]
    Hook --> Timer["Remaining timeout"]
    Timer --> Callback["Latest onElapsed callback"]
    Shown --> Progress["Progress renderer"]
```

## Public API

### Use Resumable Timeout Options

`UseResumableTimeoutOptions` defines the input contract for `useResumableTimeout`.

| Property | Type | Description |
| --- | --- | --- |
| `running` | `boolean` | The wait counts down only while this value is `true`. |
| `durationMs` | `number` | Total time required before the wait is complete. |
| `resetKey` | `string \| number` | Identifies the logical wait. Changing it clears previously accumulated time. |
| `onElapsed` | `() => void` | Called when the complete duration has been run. |

The options interface is defined in the OpenFrame OSS Library source file linked above.

### useResumableTimeout

```typescript
function useResumableTimeout(
  options: UseResumableTimeoutOptions,
): number
```

The return value is the elapsed portion of the current wait in milliseconds. It has these meanings:

- `0` after a new `resetKey` is observed.
- The elapsed time banked at the most recent pause or effect cleanup for the current key.
- The last banked value while paused.
- A value capped at `durationMs` when accumulated elapsed time reaches the configured duration.

The hook does not return a boolean completion flag. Consumers can derive display progress from the returned milliseconds and `durationMs`, for example by calculating `elapsedMs / durationMs`.

## Timing Model

The hook models one logical wait as a series of running stretches. Each stretch begins when the effect runs with `running` set to `true` and ends when the effect is cleaned up, normally because `running`, `durationMs`, or `resetKey` changed or the component unmounted.

The accumulated value is conceptually:

```text
bankedMs = min(durationMs, previousBankedMs + currentStretchMs)
remainingMs = max(0, durationMs - bankedMs)
```

The implementation records the start time with `Date.now()`. On cleanup, it calculates the current stretch as the difference between the current time and that start time, then adds it to the value held in the banked ref.

```mermaid
flowchart TD
    Start["Effect starts"] --> Capture["Capture start time"]
    Capture --> Schedule["Schedule remaining timeout"]
    Schedule --> RunningCheck{"Still running?"}
    RunningCheck -->|"Yes"| Running["Continue countdown"]
    RunningCheck -->|"No"| Cleanup["Run effect cleanup"]
    Cleanup --> Bank["Add stretch to banked elapsed time"]
    Bank --> Publish["Publish shown elapsed state"]
    Publish --> Resume["Resume later from remaining time"]
    Schedule --> Elapsed["Timeout reaches zero"]
    Elapsed --> Notify["Call latest onElapsed"]
```

## Lifecycle and Resume Behavior

### Initial Start

When the hook first receives a key, the bank contains zero milliseconds for that key. If `running` is `true`, the hook schedules a timeout for the full `durationMs`.

### Pause

When `running` becomes `false`, React runs the effect cleanup. The cleanup clears the active timeout and banks the elapsed portion of the current stretch. It also updates the shown state so a paused visual indicator can render the latest elapsed value.

### Resume

When `running` becomes `true` again with the same `resetKey`, the hook creates a new timeout. The timeout delay is calculated as `durationMs - bankedMs`, clamped to zero. Previously elapsed time is therefore preserved across any number of pauses.

### Reset

When `resetKey` changes, the effect replaces the bank with a new record containing the new key and zero milliseconds. The returned value is also zero for the new key, even if the shown state still contains a value associated with the previous key.

### Completion

When the remaining timeout expires, it calls `onElapsedRef.current()`. The callback ref is updated separately whenever `onElapsed` changes, so changing the callback function does not by itself cancel and restart the countdown.

The hook does not automatically reset after completion. A caller that needs another complete wait should provide a new `resetKey` or otherwise control its running lifecycle.

## Component Interaction

```mermaid
sequenceDiagram
    participant View as UI view
    participant Hook as Resumable timeout hook
    participant Ref as Banked elapsed ref
    participant Timer as Browser timer
    participant Handler as Elapsed handler

    View->>Hook: Provide running, durationMs, resetKey, onElapsed
    Hook->>Ref: Initialize or reset bank for key
    Hook->>Timer: Schedule remaining duration
    View->>Hook: Set running to false
    Hook->>Timer: Clear active timer
    Hook->>Ref: Add elapsed stretch
    Hook-->>View: Return banked elapsed milliseconds
    View->>Hook: Set running to true for same key
    Hook->>Ref: Read banked milliseconds
    Hook->>Timer: Schedule only remaining duration
    Timer->>Handler: Invoke latest onElapsed callback
```

## State and Storage Responsibilities

The implementation deliberately uses both a ref and state.

| Internal value | Storage | Responsibility | Render behavior |
| --- | --- | --- | --- |
| Banked elapsed time | `useRef` | Authoritative clock memory used when a new running stretch starts and when cleanup banks elapsed time. | Does not itself trigger a render. |
| Shown elapsed time | `useState` | Most recently published elapsed value for the current or previous key. | Triggers a render after cleanup. |
| Latest elapsed callback | `useRef` | Keeps timer execution aligned with the latest callback supplied by the caller. | Callback changes do not restart the timer. |

The returned value is guarded by the key in shown state. If the shown value belongs to an older key, the hook returns zero rather than exposing stale progress for the new wait.

## Effect Dependencies and Restart Semantics

The timing effect depends on `running`, `durationMs`, and `resetKey`.

- **`running` changes:** The timer is stopped and, when becoming active, restarted with the remaining duration.
- **`durationMs` changes:** The current stretch is banked against the new configuration through cleanup, then a timer is scheduled using the new duration and the existing bank.
- **`resetKey` changes:** The bank is replaced with zero elapsed time for the new logical item.
- **`onElapsed` changes:** Only the callback ref is updated. The active timer is not restarted solely because the callback identity changed.

This dependency design prevents a frequently recreated callback from resetting a carousel or other resumable UI wait.

## Usage Pattern

The following example illustrates the contract without depending on a specific application component.

```typescript
function TimedView({ itemId, visible }: { itemId: string; visible: boolean }) {
  const elapsedMs = useResumableTimeout({
    running: visible,
    durationMs: 5000,
    resetKey: itemId,
    onElapsed: () => advanceToNextItem(),
  });

  const progress = Math.min(1, elapsedMs / 5000);

  return <ProgressIndicator value={progress} />;
}
```

The example uses `itemId` as the reset boundary and `visible` as the pause condition. When the view becomes hidden and later visible again for the same item, the progress indicator resumes from its previous elapsed value.

## Operational Considerations

### Timer Precision

Elapsed time is measured with wall-clock timestamps and browser timers. Timer callbacks can be delayed by event-loop scheduling, background-tab throttling, device suspension, or browser power-saving behavior. The hook is appropriate for UI timing, not for authoritative server-side deadlines.

### Duration Values

The timeout delay is clamped at zero before scheduling. Callers should still provide a finite, non-negative duration for predictable progress calculations. A zero duration schedules an immediately eligible timeout when `running` is active.

### Callback Side Effects

`onElapsed` runs from the timer callback. Consumers should keep it safe for asynchronous UI transitions and should ensure that any state updates remain valid if the view has been unmounted or replaced. The hook itself clears timers during effect cleanup.

### Reset Key Design

The reset key should change whenever the caller considers the wait to be a new logical wait. Reusing a key intentionally preserves accumulated time; changing it intentionally discards accumulated time.

## Testing and Maintenance Guidance

Tests or maintenance changes for this module should cover these behaviors:

1. A running wait invokes `onElapsed` after the configured duration.
2. Pausing clears the timer and publishes elapsed time.
3. Resuming the same key schedules only the remaining duration.
4. Multiple pause and resume cycles accumulate without exceeding `durationMs`.
5. Changing `resetKey` returns zero for the new key.
6. Changing `onElapsed` does not restart the active timer and invokes the latest callback.
7. Unmounting clears the timer and records the final running stretch through cleanup.
8. A changed duration follows the effect cleanup and rescheduling rules.

When modifying this module, preserve the distinction between clock memory and display state. Removing the ref would make cleanup and subsequent starts vulnerable to stale render timing; removing the state would prevent paused progress from being published to the UI.

## Summary

Ui Resumable Timeout Hooks is a small timing primitive with resumable semantics. `useResumableTimeout` treats `running` as a pause gate, `resetKey` as the logical wait boundary, `durationMs` as the total required running time, and `onElapsed` as the completion action. Its ref-backed elapsed-time bank makes interruptions non-destructive, while its state-backed value lets UI components display progress at the last pause point.

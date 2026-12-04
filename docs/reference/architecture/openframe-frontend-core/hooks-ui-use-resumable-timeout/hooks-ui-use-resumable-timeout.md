# Hooks Ui Use Resumable Timeout

The Hooks Ui Use Resumable Timeout module provides a React hook for elapsed waits that can pause and resume without losing progress. It is used by the frontend through the `@flamingo-stack/openframe-frontend-core` package, pinned in this repository to `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

The hook is useful for time-based UI such as carousels, slides, rotating announcements, and progress indicators. When `running` becomes false, the hook banks the time already spent running. When it becomes true again for the same `resetKey`, the remaining time continues instead of restarting.

## Module Scope

The module contains two public TypeScript exports:

| Export | Kind | Responsibility |
| --- | --- | --- |
| `UseResumableTimeoutOptions` | Interface | Describes the running state, total duration, reset identity, and completion callback. |
| `useResumableTimeout` | React hook | Runs, pauses, resumes, resets, and reports the accumulated wait. |

The implementation is supplied by the OpenFrame OSS Library rather than defined locally in this repository. The source file is [use-resumable-timeout.ts in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-resumable-timeout.ts).

## Purpose And Behavior

A conventional timeout usually starts a new full-duration timer whenever a component becomes active. This hook instead treats the duration as a budget of active time:

1. A `resetKey` identifies the item whose wait is being measured.
2. `running` determines whether active time is currently accruing.
3. Each active stretch schedules a timer for the remaining duration.
4. Cleanup records the active stretch in an internal elapsed-time bank.
5. Later active stretches use the banked value to calculate the remaining delay.
6. When the total duration has been run, `onElapsed` is invoked once by the timer.

```mermaid
flowchart TD
    Input["Hook inputs"] --> Identity["Compare reset key"]
    Identity -->|"New key"| Reset["Clear banked elapsed time"]
    Identity -->|"Same key"| State["Keep banked elapsed time"]
    Reset --> Running["Check running"]
    State --> Running
    Running -->|"False"| Paused["Return displayed elapsed time"]
    Running -->|"True"| Schedule["Schedule remaining delay"]
    Schedule --> Complete["Invoke onElapsed"]
    Schedule --> Interrupt["Effect cleanup or interruption"]
    Interrupt --> Bank["Add active stretch to bank"]
    Bank --> Paused
```

## Architecture Overview

The hook is a small client-side state machine built from React primitives. A mutable ref owns the timing calculation, while React state exposes the latest value to rendering code.

```mermaid
flowchart LR
    Consumer["Carousel or timed UI"] --> Hook["useResumableTimeout"]
    Hook --> Ref["banked ref\nclock memory"]
    Hook --> Shown["shown state\nrendered progress"]
    Hook --> Timer["setTimeout"]
    Timer --> Callback["onElapsed callback"]
    Hook --> React["React effect lifecycle"]
    React --> Timer
    React --> Ref
    React --> Shown
```

### Timing State

The hook maintains two related records, each containing a `key` and elapsed milliseconds:

- `banked` is a ref containing the authoritative timing memory. It can be read and updated without causing a render.
- `shown` is state containing the value that the component can render, such as a progress bar position.

The two records are intentionally separate. The ref lets the timer and cleanup logic preserve timing across interruptions, while state publishes the latest completed stretch to the UI.

### Callback Freshness

`onElapsed` is copied into `onElapsedRef` by a separate effect. The scheduled timer reads `onElapsedRef.current`, so a callback update does not require the timer effect to be recreated. This avoids restarting the wait merely because the callback function identity changed.

## Public API

### UseResumableTimeoutOptions

`UseResumableTimeoutOptions` has four required fields:

| Field | Type | Meaning |
| --- | --- | --- |
| `running` | `boolean` | Counts down only while true. Changing it to false pauses the wait. |
| `durationMs` | `number` | Total active time required before completion. |
| `resetKey` | `string \| number` | Identity of the current wait. A new value starts the wait at zero. |
| `onElapsed` | `() => void` | Callback invoked when the complete active duration has run. |

The hook returns a `number` representing the elapsed portion in milliseconds at the last completed or interrupted stretch. While the hook is actively running, this value is not continuously updated by an interval; it is updated when the running effect is cleaned up.

### useResumableTimeout

```typescript
useResumableTimeout(options: UseResumableTimeoutOptions): number
```

Typical usage passes the returned number to a progress calculation:

```typescript
const elapsedMs = useResumableTimeout({
  running: isVisible,
  durationMs: 5000,
  resetKey: slideId,
  onElapsed: advanceToNextSlide,
});

const progress = Math.min(1, elapsedMs / 5000);
```

The returned value is zero for a new key until an interrupted running stretch has been recorded. A consumer that needs a continuously animated bar can combine the returned value with its own active-start timestamp; this hook itself provides the durable pause and resume behavior rather than a continuously ticking display value.

## Process Flow

```mermaid
sequenceDiagram
    participant View as "Timed UI"
    participant Hook as "Resumable hook"
    participant React as "React effect"
    participant Clock as "Browser timer"

    View->>Hook: Provide running, durationMs, resetKey, onElapsed
    Hook->>React: Run timing effect
    alt running is false
        React-->>Hook: Do not schedule a timer
        Hook-->>View: Return last shown elapsed time
    else running is true
        React->>Clock: Schedule remaining duration
        alt running changes or key changes
            React->>Clock: Clear timer
            React->>Hook: Bank time since active stretch began
            Hook-->>View: Publish banked elapsed time
        else duration completes
            Clock-->>Hook: Timer fires
            Hook->>View: Invoke onElapsed
        end
    end
```

## Reset Semantics

`resetKey` is the boundary between independent waits. When the key changes, the hook replaces the bank with a new record whose elapsed time is zero. The returned value also becomes zero if the displayed state still belongs to the previous key.

This makes the key appropriate for a slide identifier, announcement identifier, or other stable item identity. It should not be changed for ordinary visibility changes; changing it on every render would discard resumable progress.

```mermaid
stateDiagram-v2
    [*] --> NewWait
    NewWait --> Running : running is true
    NewWait --> Paused : running is false
    Running --> Paused : running becomes false
    Paused --> Running : running becomes true
    Running --> Elapsed : duration is reached
    Elapsed --> NewWait : resetKey changes
    Running --> NewWait : resetKey changes
    Paused --> NewWait : resetKey changes
```

## Pause And Resume Semantics

When an active effect is cleaned up, the hook calculates:

```text
newBankedMs = min(durationMs, previousBankedMs + (currentTime - startedAt))
```

The timer is cleared before the new value is stored. On a later run for the same key, the timer delay is:

```text
remainingMs = max(0, durationMs - bankedMs)
```

This means repeated interruptions accumulate active time, while time spent paused does not count toward completion. The `min` clamp prevents the accumulated value from exceeding the configured duration.

## Effect Lifecycle And Dependencies

The timing effect depends on `running`, `durationMs`, and `resetKey`:

- `running` changes start or stop an active timing stretch.
- `durationMs` changes recalculate the remaining delay and cause the current stretch to be cleaned up and banked.
- `resetKey` changes discard the previous wait and establish a new one.
- `onElapsed` is deliberately excluded from timing dependencies because the callback ref keeps the scheduled callback current.

The implementation uses `useEffect`, so it is client-only and requires a React client rendering environment. The source file declares `'use client'` and uses browser timing through `setTimeout` and `Date.now`.

## Integration Guidance

### Choosing A Reset Key

Use a stable value that changes only when the timed subject changes:

- A slide ID for a carousel.
- An announcement ID for a rotating message.
- A media item ID for an autoplay sequence.

Avoid using an object or freshly created value unless its identity is intentionally part of the reset behavior.

### Handling Visibility

Use `running` for transient activity such as viewport visibility, tab visibility, or whether a carousel is paused. Toggling `running` should preserve the banked elapsed value for the same key.

### Handling Completion

`onElapsed` should advance or otherwise handle the completed item. If the callback changes the item, the parent should provide a new `resetKey` so the next wait starts from zero.

### Rendering Progress

The returned value represents the last published elapsed amount, not a continuously sampled clock. Consumers should account for that distinction when drawing a live progress indicator. A paused UI can use the return value directly; an active UI may add the time since its current active stretch began.

## Operational Considerations

- The hook does not persist elapsed time across page reloads, component destruction, or browser sessions.
- The timer is cleared during effect cleanup, preventing an interrupted wait from firing after it has stopped.
- The completion callback is not invoked by cleanup; it is invoked by the scheduled timeout.
- A zero or negative remaining delay is normalized to zero, allowing completion to occur immediately on the next timer turn.
- `durationMs` should be a finite, non-negative duration supplied by the caller. The implementation clamps elapsed time and delay calculations, but it does not validate arbitrary numeric input.
- React Strict Mode or other development lifecycle behavior may exercise effect setup and cleanup more than once. Consumers should keep `onElapsed` safe for the lifecycle behavior of their application.

## Testing Considerations

Tests for consumers of this module should use fake timers or a controlled clock where possible. Important cases include:

1. A new key returns zero before any active stretch is interrupted.
2. Pausing after a partial stretch preserves the elapsed amount.
3. Resuming the same key schedules only the remaining duration.
4. Multiple pause and resume cycles accumulate without exceeding the total duration.
5. Changing the key clears progress from the previous item.
6. Changing the callback does not restart the wait and the latest callback is used when the timer fires.
7. Changing the duration cleans up the old timer and recalculates the remaining delay.
8. Unmounting or otherwise cleaning up an active effect clears its timer.

## Dependency And Ownership Summary

```mermaid
flowchart TD
    Frontend["OpenFrame OSS Frontend"] --> Package["@flamingo-stack/openframe-frontend-core"]
    Package --> Module["Hooks Ui Use Resumable Timeout"]
    Module --> React["React effect, ref, and state primitives"]
    Module --> Browser["Browser setTimeout and Date.now"]
```

The frontend consumes the hook from the OpenFrame OSS Library artifact. The hook has no network, storage, NATS, or backend dependency; its runtime inputs and outputs are local component state, browser time, and the callback supplied by the consuming UI.

## Source And Maintenance

- **Implementation owner:** OpenFrame OSS Library.
- **Consumed artifact:** `@flamingo-stack/openframe-frontend-core`.
- **Source:** [use-resumable-timeout.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-resumable-timeout.ts).
- **Local application role:** Provides resumable timing behavior to frontend features that need interruption-safe waits.

When changing the hook, preserve the distinction between authoritative ref state and render-facing state, keep timer cleanup symmetric with timer setup, and maintain `resetKey` as the explicit reset boundary.

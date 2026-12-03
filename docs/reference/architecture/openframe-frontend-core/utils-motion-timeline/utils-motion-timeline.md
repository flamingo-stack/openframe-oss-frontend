# Utils Motion Timeline

The Utils Motion Timeline module provides a framework-independent clock for scripted interface scenes whose events occur at uneven times and whose animations may overlap. It coordinates scheduled callbacks with Web Animations API instances, allowing a host component to pause and resume the entire scene without losing beat position.

The module is implemented in the shared `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this repository through the OpenFrame frontend core dependency. Its implementation source is [`motion-timeline.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/motion-timeline.ts).

## Purpose and Scope

Utils Motion Timeline solves two related coordination problems:

- **Scene timing:** callbacks are scheduled against playing time rather than wall-clock time. A held scene does not advance, skip beats, or replay callbacks when resumed.
- **Animation ownership:** animations created through the timeline are tracked together. A new animation for an element settles and cancels the previous timeline-owned animation before starting.

The module deliberately does not decide scene content or pause policy. The host decides when to call `setHeld`, for example by combining autoplay visibility behavior with an explicit pause control.

## Architecture Overview

The module has one public factory and one public interface. The factory closes over the scene queue, playing clock, timer, and live animation set. Browser APIs are accessed only after the timeline is started or an animation is requested, so the factory remains safe to import in server-rendered code.

```mermaid
flowchart TD
    Host["Scene Host"] --> Factory["createMotionTimeline()"]
    Factory --> Timeline["MotionTimeline"]
    Timeline --> Clock["Playing-Time Clock"]
    Timeline --> Queue["Scheduled Beat Queue"]
    Timeline --> Animations["Live Web Animations"]
    Clock --> Timer["Next-Beat Timer"]
    Timer --> Wake["Wake and Catch Up"]
    Wake --> Queue
    Animations --> Browser["Web Animations API"]
    Motion["MOTION_EASING"] --> Animations
```

### Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `createMotionTimeline` | Creates an isolated timeline instance and its private state. |
| `MotionTimeline` | Defines scheduling, animation, lifecycle, hold, and clock operations. |
| Playing-time clock | Advances only while the timeline is running and not held. |
| Beat queue | Stores callback targets in playing-time milliseconds. |
| Wake timer | Sleeps until the next beat rather than polling every animation frame. |
| Live animation set | Tracks animations created by the timeline for pause, resume, settlement, and cleanup. |
| `MOTION_EASING` | Supplies the default `enter` easing for timeline-created animations. |

## Public API

### `createMotionTimeline`

`createMotionTimeline()` returns a new `MotionTimeline`. Each call creates independent state; queues and animations are not shared between instances.

### `MotionTimeline.at`

```typescript
at(delayMs: number, fn: () => void): void
```

Schedules `fn` after `delayMs` milliseconds of playing time from the current clock position.

Behavior:

- Negative delays are normalized to zero.
- Scheduling catches the clock up before calculating the target time.
- A callback is removed from the queue before invocation, so it runs at most once per scheduling operation.
- Callbacks due at the same time run in queue order after time-based sorting.
- If a callback throws, the error is logged and later callbacks continue to run.
- Scheduling before `start()` is allowed. The callback waits until the timeline starts.
- Scheduling while held records the beat but does not start a timer.

### `MotionTimeline.animate`

```typescript
animate(
  el: Element | null | undefined,
  keyframes: Keyframe[],
  options?: KeyframeAnimationOptions,
): Animation | null
```

Creates a timeline-owned Web Animations API animation.

The method applies these defaults and ownership rules:

- Returns `null` when the target is missing or does not expose `animate`.
- Uses `fill: 'forwards'` by default.
- Uses `MOTION_EASING.enter` unless the caller supplies another easing value.
- Settles and cancels earlier timeline-owned animations on the same element before creating the new animation.
- Pauses the newly created animation immediately when the timeline is held.
- Settles a finished animation by committing its current styles, cancelling it, and removing it from the live set.
- Attempts to commit styles defensively because an element may have been removed before the animation finishes.

Animations already attached to the element by another owner are not cancelled unless they are present in the timeline's live set.

### `MotionTimeline.setHeld`

```typescript
setHeld(held: boolean): void
```

Changes the hold state for both the timeline clock and all live timeline-owned animations.

When changing state, the clock first catches up to the current wall time under the old state. Holding then pauses each live animation and clears the active wake timer through rescheduling. Resuming plays each live animation and schedules the next queued beat.

Repeated calls with the current value are no-ops. The `held` property exposes the current state.

### `MotionTimeline.now`

```typescript
now(): number
```

Returns playing time in milliseconds since `start()`. Reading the value catches up the clock when it is playing. It does not advance while held or stopped.

### `MotionTimeline.start`

```typescript
start(): void
```

Starts the clock once. `start()` is idempotent while running and requires a timer-capable environment. Starting establishes the wall-time anchor and schedules the next queued beat.

Starting does not automatically resume a held timeline. If the timeline was held before starting, it remains held and its callbacks wait until `setHeld(false)` is called.

### `MotionTimeline.stop`

```typescript
stop(): void
```

Stops the timeline and resets its scene state:

- Clears the active wake timer.
- Marks the timeline as not running.
- Removes every scheduled callback.
- Cancels every live animation.
- Resets playing time to zero.

The same timeline object may be started again after `stop()`. Callers must schedule new beats after stopping because the previous queue is discarded.

## Clock and Scheduling Model

The timeline uses a logical clock named `clock`, a wall-time `anchor`, and a single timer for the earliest queued beat. The logical clock advances by elapsed wall time only while `running` is true and `held` is false.

```mermaid
sequenceDiagram
    participant Host
    participant Timeline
    participant Timer
    participant Beat
    Host->>Timeline: start()
    Timeline->>Timeline: Set running and anchor
    Host->>Timeline: at(delayMs, callback)
    Timeline->>Timeline: Catch up and enqueue target
    Timeline->>Timer: Schedule earliest target
    Timer-->>Timeline: Timer fires
    Timeline->>Timeline: Catch up with lateness cap
    Timeline->>Beat: Invoke due callbacks in time order
    Timeline->>Timer: Schedule next target
```

### Timer Strategy

The implementation intentionally does not use a frame loop. It schedules a timeout only for the earliest beat, while the browser compositor runs Web Animations API effects independently. This reduces main-thread work for scenes that contain long-running visual effects and sparse scripted events.

The wake path uses `MAX_LATE_MS`, which is `64` milliseconds. A delayed timer can advance the logical clock only to the requested target plus that allowance. This prevents a sleeping tab or stalled main thread from jumping the scene through a large amount of scripted time in one wake.

The clock never moves backward. This matters when a host reads `now()` before an overdue timer is processed: a later catch-up cannot make the previously observed time invalid.

## Animation Coordination

Timeline-owned animations form a small ownership layer above the Web Animations API.

```mermaid
flowchart LR
    Request["animate(element, keyframes)"] --> Capability{{"Element can animate?"}}
    Capability -->|"No"| Null["Return null"]
    Capability -->|"Yes"| Existing["Find older timeline animation"]
    Existing --> Settle["Commit current styles and cancel"]
    Settle --> Create["Create new animation"]
    Create --> Held{{"Timeline held?"}}
    Held -->|"Yes"| Pause["Pause animation"]
    Held -->|"No"| Running["Animation plays"]
    Pause --> Finish["Finish handler"]
    Running --> Finish
    Finish --> Release["Commit end styles and release"]
```

When a new timeline animation targets an element, only prior animations in the timeline's `live` set are settled. This avoids interfering with animations managed by unrelated code. Settlement writes the current computed animation state to the element through `commitStyles`, then calls `cancel` and removes the animation from tracking.

A finished animation is also released. Consequently, a completed scene does not retain running animations in the timeline's internal set.

## Lifecycle and State Transitions

A timeline can be prepared, started, held, resumed, stopped, and started again. Scheduling is possible during preparation and while held.

```mermaid
stateDiagram-v2
    [*] --> Prepared
    Prepared --> Playing: start()
    Playing --> Held: setHeld(true)
    Held --> Playing: setHeld(false)
    Playing --> Stopped: stop()
    Held --> Stopped: stop()
    Stopped --> Playing: start()
    Playing --> Playing: start()
    Held --> Held: setHeld(true)
```

### State Semantics

| State | Clock | Beat timer | Live animations | New scheduling |
| --- | --- | --- | --- | --- |
| Prepared | Not advancing | Inactive | May be created and held if requested | Queued for start |
| Playing | Advances from wall time | Targets earliest beat | Plays normally | Queued and timer rescheduled |
| Held | Frozen | Inactive | Paused | Queued without advancing |
| Stopped | Reset to zero | Cleared | Cancelled and released | Queued for a future start |

## Data Flow for a Scripted Scene

A typical host creates a timeline, registers uneven beats, creates animations as beats execute, and exposes its own hold policy. The timeline remains responsible only for time and animation coordination.

```mermaid
flowchart TD
    Prepare["Create timeline"] --> Register["Register uneven beats"]
    Register --> Ready["Scene ready"]
    Ready --> Start["start()"]
    Start --> Advance["Advance playing clock"]
    Advance --> Due{{"Beat due?"}}
    Due -->|"No"| Wait["Wait for next timer"]
    Wait --> Advance
    Due -->|"Yes"| Callback["Run callback"]
    Callback --> Visual["Create or replace animation"]
    Visual --> Advance
    HostHold["Host hold policy"] --> Hold["setHeld(true or false)"]
    Hold --> Advance
    Stop["stop()"] --> Reset["Clear queue and animations"]
```

## Error Handling and Edge Cases

- **Missing animation support:** `animate` returns `null`; callers can treat this as a progressive-enhancement path.
- **Removed animation target:** style commitment is attempted but failures are ignored because the target is already leaving the document.
- **Throwing beat:** the exception is reported with the `[motion-timeline]` prefix, and the queue continues.
- **Negative delay:** treated as an immediate beat relative to the current playing time.
- **Large timer lateness:** the clock is capped at the requested target plus `64` milliseconds for that wake.
- **No queued beats:** no timeout is retained.
- **Repeated lifecycle calls:** repeated `start` and unchanged `setHeld` calls do not duplicate timers or state transitions.
- **Server rendering:** creating or importing the factory does not touch browser globals. Browser work begins when the returned methods use timers, performance time, or element animation.
- **Restart after stop:** stopping is destructive to the current scene. The queue and animations must be rebuilt or rescheduled before replay.

## Integration Guidance

Hosts should follow these practices:

1. Create one timeline per independently controlled scene.
2. Register all known beats before or during playback; use `at` for relative offsets rather than wall-clock timestamps.
3. Call `start()` only when the scene is ready to move.
4. Route every scene animation through `animate` when it must pause, resume, or participate in replacement ownership.
5. Drive `setHeld` from the host's complete pause policy, including visibility, autoplay, user controls, or application-specific rules.
6. Use `now()` for scene-relative decisions, not `Date.now()` or `performance.now()` directly.
7. Call `stop()` when abandoning a scene so timers and animations are released.

The module does not provide a renderer, a content model, a replay controller, or a policy for when a scene should hold. Those concerns belong to the consuming feature.

## Dependency Relationship

Utils Motion Timeline imports `MOTION_EASING` from the sibling `motion` utility in the same shared artifact. The timeline uses the `enter` easing value as the default animation easing while allowing each animation call to override it.

```mermaid
flowchart LR
    Timeline["Utils Motion Timeline"] --> Motion["Utils Motion"]
    Motion --> Easing["MOTION_EASING.enter"]
    Timeline --> WebApi["Web Animations API"]
    Timeline --> Timers["setTimeout"]
```

The source for the shared dependency and the timeline implementation is maintained in the OpenFrame OSS Library. This frontend repository consumes the published frontend-core artifact rather than reimplementing the utility locally.

## Testing Considerations

Tests for consumers should verify observable behavior rather than internal variables:

- A delayed beat does not run before its playing-time target.
- Holding freezes `now()` and prevents due callbacks from running.
- Resuming runs each due callback once and preserves relative ordering.
- A late timer does not advance the scene beyond the wake target plus the lateness allowance.
- A replacement animation settles the previous timeline-owned animation.
- Finished animations are released.
- `stop()` cancels pending work and permits a clean subsequent start.
- Missing or non-animatable elements return `null` without throwing.
- A failing callback does not prevent later due callbacks from executing.

For deterministic tests, control the timer and performance-time environment, and use an element mock that records calls to `animate`, `pause`, `play`, `commitStyles`, and `cancel`.

## Summary

Utils Motion Timeline is a small coordination primitive for asynchronous motion scenes. Its logical clock separates scene time from wall time, its timer wakes only for scheduled beats, and its animation set gives all timeline-created effects a common hold, resume, replacement, and cleanup policy. The result is a reusable utility that keeps timing decisions with the host while making playback behavior predictable and resource-conscious.

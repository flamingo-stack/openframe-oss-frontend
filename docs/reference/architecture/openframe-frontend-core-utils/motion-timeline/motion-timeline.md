# Motion Timeline

The Motion Timeline module provides a framework-free clock for scripted visual scenes whose events occur at irregular times and whose animations must pause, resume, and coordinate as one unit. It is supplied by the OpenFrame OSS Library and consumed by applications in this repository through the `@flamingo-stack/openframe-frontend-core` artifact.

The module contains two public components:

- `MotionTimeline`: the public interface for scheduling beats, controlling playback, reading elapsed playing time, and animating elements.
- `createMotionTimeline`: the factory that creates an independent timeline instance with its own clock, beat queue, timer, and animation registry.

Source implementation: [motion-timeline.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/motion-timeline.ts)

## Purpose And Scope

Motion Timeline separates scene timing from scene content. A host decides what should happen and when the scene should be held; the timeline provides the mechanics for executing those decisions consistently.

It addresses two related problems:

1. **Uneven event timing.** Scene beats can occur at arbitrary offsets, such as 400 ms, 1,600 ms, or 7,800 ms, without forcing the caller to model them as fixed-duration steps.
2. **Coordinated motion.** Web Animations API instances created through the timeline are paused and resumed together, while a new animation on the same element settles and replaces the previous timeline-owned animation.

The module intentionally does not decide scene content, autoplay policy, or the conditions for holding. Those responsibilities remain with the host component or player.

## Architecture Overview

A timeline instance has four primary areas of state:

- **Clock:** `clock` stores playing time in milliseconds. `anchor` stores the last wall-clock point used to advance the clock.
- **Beat queue:** scheduled callbacks are stored as target playing-time values and functions.
- **Timer:** one timeout wakes the main thread for the next due beat rather than running a callback every animation frame.
- **Animation registry:** `live` tracks animations created by the timeline so they can be paused, resumed, settled, or cancelled together.

```mermaid
flowchart LR
    Host["Scene Host"] -->|"start, hold, stop"| Timeline["Motion Timeline"]
    Host -->|"at and animate"| Timeline
    Timeline --> Clock["Playing Clock"]
    Timeline --> Queue["Beat Queue"]
    Timeline --> Timer["Next-Beat Timer"]
    Timeline --> Registry["Live Animations"]
    Timer -->|"wake"| Queue
    Registry -->|"pause, play, settle, cancel"| Elements["DOM Elements"]
```

## Public Contract

### `MotionTimeline`

The interface exposes the following operations and state:

| Member | Description |
| --- | --- |
| `at(delayMs, fn)` | Runs `fn` once the specified delay of playing time has elapsed. |
| `animate(el, keyframes, options?)` | Creates a timeline-owned Web Animations API animation, or returns `null` when the element cannot animate. |
| `setHeld(held)` | Pauses or resumes the clock and every live animation. |
| `held` | Reports whether the timeline is currently held. |
| `now()` | Returns playing time since `start`, in milliseconds. |
| `start()` | Starts the clock and schedules the next beat. Repeated starts have no effect while running. |
| `stop()` | Cancels beats and animations, resets the clock, and permits a later restart. |

The contract is independent of a UI framework and safe to import in a server environment. Browser-specific work begins only after the timeline is used to start or animate a scene.

## Clock And Playback Model

The clock measures **playing time**, not unrestricted wall-clock time. It advances only when the timeline is running and not held.

When `catchUp` runs, it calculates elapsed wall time since `anchor`, adds that duration to `clock`, and then updates `anchor`. The clock never moves backward. This means a caller can read `now()` before a timer wake and still observe a stable, non-decreasing value.

The playback state transitions are summarized below.

```mermaid
stateDiagram-v2
    [*] --> Ready
    Ready --> Playing: start
    Playing --> Held: setHeld(true)
    Held --> Playing: setHeld(false)
    Playing --> Stopped: stop
    Held --> Stopped: stop
    Stopped --> Playing: start
```

### Start

`start()` does nothing if the timeline is already running or if `setTimeout` is unavailable. Otherwise it marks the instance as running, establishes the wall-clock anchor, and schedules the earliest queued beat.

### Hold

`setHeld(true)` first catches the clock up to the current wall time, marks the timeline held, pauses every live animation, and clears any pending beat timer through rescheduling. While held:

- the playing clock does not advance;
- queued beats remain at their original target times;
- animations created by the timeline remain paused; and
- no wake timer is scheduled.

`setHeld(false)` resumes live animations and schedules the next beat. Because queued targets are expressed in playing time, the hold does not cause beats to be skipped or replayed.

### Stop And Restart

`stop()` clears the wake timer, marks the timeline as not running, removes all queued beats, cancels every live animation, and resets `clock` to zero. A stopped instance can be started again, but previous beats and animations are not restored.

## Beat Scheduling

`at(delayMs, fn)` schedules a callback relative to the current playing time. Before adding the beat, it catches the clock up. Negative delays are normalized to zero, so a negative value becomes immediately due at the current clock position.

The scheduling algorithm keeps one timeout for the earliest queued target. On wake, the timeline:

1. clears the active timer reference;
2. advances the clock, subject to the late-wake limit;
3. selects every beat whose target is at or before the current clock;
4. sorts due beats by target time;
5. removes due beats from the queue;
6. invokes each due callback; and
7. schedules the next earliest beat.

```mermaid
sequenceDiagram
    participant Host as Scene Host
    participant Timeline as Motion Timeline
    participant Timer as Next-Beat Timer
    participant Beat as Scheduled Beat
    Host->>Timeline: at(delayMs, callback)
    Timeline->>Timeline: catch up playing clock
    Timeline->>Timer: schedule earliest target
    Timer-->>Timeline: wake target
    Timeline->>Timeline: catch up with late-wake cap
    Timeline->>Beat: invoke due callback
    Timeline->>Timer: schedule remaining queue
```

### Callback Failure Isolation

Each beat is invoked inside its own `try` block. If a callback throws, the timeline logs the failure with the `[motion-timeline]` prefix and continues with later due beats and the rest of the scene. A failing beat is not retried by the timeline.

### Late Wake Behavior

`MAX_LATE_MS` is 64 ms. A wake can advance the clock only to the requested target plus this allowance. This prevents a sleeping tab or stalled main thread from jumping the scene far into the future and executing a large group of beats ahead of their intended times.

The limit applies to a wake-driven catch-up. Regular `now()` and scheduling catch-up use the current wall time without that target cap, while still preserving monotonicity.

## Animation Coordination

`animate` delegates to the Web Animations API when the supplied element exposes an `animate` function. Unsupported or absent elements return `null` rather than throwing.

For supported elements, the method applies the following policy:

1. Inspect animations currently associated with the element.
2. Settle and cancel any prior animation owned by this timeline.
3. Start one new animation with `fill: 'forwards'` and the default `MOTION_EASING.enter` easing.
4. Register the animation in `live`.
5. Attach an `onfinish` handler that commits the final styles, cancels the animation, and removes it from the registry.
6. Pause the new animation immediately when the timeline is held.

Caller-provided animation options are spread after the defaults, so an explicit option can override the default fill or easing.

```mermaid
flowchart TD
    Request["animate(element, keyframes, options)"] --> Supported{{"Element Can Animate?"}}
    Supported -->|"No"| Null["Return null"]
    Supported -->|"Yes"| Existing["Find Timeline-Owned Animations"]
    Existing --> Settle["Commit Current Styles And Cancel"]
    Settle --> Start["Start One New Animation"]
    Start --> Register["Register In Live Set"]
    Register --> Held{{"Timeline Held?"}}
    Held -->|"Yes"| Pause["Pause Animation"]
    Held -->|"No"| Running["Animation Plays"]
    Pause --> Finish["Finish Handler"]
    Running --> Finish
    Finish --> Release["Commit End State, Cancel, Release"]
```

### One Animation Per Element

The timeline prevents its own animations from fighting over the same element. When a new timeline-owned animation is created for an element, each older timeline-owned animation is settled first. Animations owned by another system are not settled or cancelled because they are not present in the timeline's `live` set.

### Settling An Animation

Settling attempts `commitStyles()` before cancellation. This writes the animation's current computed state into the element's inline style so the visual state is retained when an animation is replaced or finishes. If the element is no longer rendered and cannot accept the end state, the error is ignored because the element is already leaving the scene.

After the attempt, the animation is cancelled and removed from `live`. Consequently, a completed scene does not retain running timeline animations.

## Data Flow

The following flow shows how a host combines scripted beats and element motion.

```mermaid
flowchart LR
    Script["Scene Script"] -->|"register offsets"| Beats["Queued Beats"]
    Script -->|"declare keyframes"| Animations["Timeline Animations"]
    HostState["Host Hold Rule"] -->|"setHeld"| Playback["Playback Control"]
    Beats --> Wake["Timer Wake"]
    Wake --> Clock["Playing Clock"]
    Clock --> Due["Due Beat Selection"]
    Due --> Effects["Beat Effects"]
    Animations --> Registry["Animation Registry"]
    Playback --> Registry
    Playback --> Clock
    Effects --> UI["Rendered Scene"]
    Registry --> UI
```

## Usage Pattern

The module does not prescribe a scene-player abstraction. A host can compose the API in the following way:

```typescript
import { createMotionTimeline } from '@flamingo-stack/openframe-frontend-core/utils/motion-timeline';

const timeline = createMotionTimeline();

timeline.at(400, () => {
  // Trigger the first scene event.
});

timeline.at(1600, () => {
  // Trigger a later event on the same playing clock.
});

timeline.start();

// A host-controlled pause, such as a pause button or autoplay policy.
timeline.setHeld(true);

// Resume without losing the remaining delay of any beat.
timeline.setHeld(false);
```

The import path above illustrates the library utility's role; applications should use the package export path configured by their build. The source implementation is owned by the OpenFrame OSS Library rather than this frontend repository.

## Dependency Relationship

Motion Timeline imports `MOTION_EASING` from the sibling `motion` utility in the OpenFrame OSS Library. That utility supplies the default `enter` easing used for animations. Motion Timeline has no dependency on a rendering framework, component lifecycle, application router, or data service.

```mermaid
flowchart TD
    Library["OpenFrame OSS Library"] --> Motion["Motion Utility"]
    Library --> Timeline["Motion Timeline"]
    Motion -->|"MOTION_EASING.enter"| Timeline
    Timeline -->|"Web Animations API"| Browser["Browser Animation Engine"]
    Frontend["Frontend Application"] -->|"create and control"| Timeline
```

## Operational Invariants

The implementation maintains several invariants that are important when integrating it:

- **Playing time is monotonic.** `clock` is never decreased by catch-up.
- **Holds preserve progress.** Holding prevents clock advancement and timer wakeups; it does not remove queued beats.
- **Stops are destructive.** Stopping removes beats and cancels animations, then resets time.
- **Due beats are ordered.** Due callbacks run in ascending target-time order.
- **Beat failures are isolated.** One thrown callback does not stop subsequent due callbacks.
- **Animations are centrally controlled.** Only animations in `live` participate in timeline pause, resume, and stop behavior.
- **Finished animations are released.** The finish handler commits the final state and removes the animation from the registry.
- **Timer work is sparse.** The clock uses a timeout to wake for beats and does not use a per-frame callback to drive animation progress.

## Performance Characteristics

The timeline deliberately leaves interpolation and frame-by-frame rendering to the browser's Web Animations API. JavaScript wakes only for scheduled beats and playback control, which avoids maintaining a `requestAnimationFrame` loop solely to advance the scene clock.

This design is useful for long or animation-heavy scenes because compositor-managed motion can continue without requiring the main thread to perform a clock update on every refresh interval. The timer still provides deterministic beat dispatch based on playing time, with the late-wake cap preventing a delayed tab from fast-forwarding through the entire scene.

## Integration Guidance

When integrating Motion Timeline into a host scene:

1. Create one timeline per independently controlled scene.
2. Register beats before calling `start` when the scene schedule is known in advance.
3. Route every host pause condition through `setHeld`, including autoplay policy and explicit user controls.
4. Use `now()` for playing-time reads rather than wall-clock calculations.
5. Keep beat callbacks focused and resilient; exceptions are logged and skipped rather than retried.
6. Call `stop()` during scene teardown when queued callbacks and active animations must not survive.
7. Treat a `null` result from `animate` as a normal unsupported-element case.
8. Avoid relying on an animation after it finishes, because the timeline cancels and releases it after committing its final style.

## Limitations And Boundaries

Motion Timeline is intentionally small and does not provide:

- content selection or scene authoring;
- an autoplay policy;
- a pause-button UI;
- persistence of scene progress across stops or page reloads;
- retry semantics for failed beats;
- control of animations not created by the same timeline instance; or
- a frame-by-frame rendering loop.

These boundaries let the same utility support different hosts while keeping timing and animation coordination predictable.

## Summary

Motion Timeline is the timing and animation coordination primitive for irregular scripted scenes. `createMotionTimeline` creates an isolated playing clock, a delayed-beat queue, a sparse wake timer, and a registry of Web Animations API instances. The `MotionTimeline` interface lets a host schedule effects, animate elements, hold or resume the complete scene, inspect playing time, and reset the scene cleanly. Its most important guarantees are monotonic playing time, hold-safe scheduling, ordered beat execution, failure isolation, and one active timeline-owned animation per element.

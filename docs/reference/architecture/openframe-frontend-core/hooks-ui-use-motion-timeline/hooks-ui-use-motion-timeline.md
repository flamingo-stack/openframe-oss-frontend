# Hooks Ui Use Motion Timeline

The Hooks Ui Use Motion Timeline module provides the React integration for a reusable motion clock and animation scheduler. It creates one `MotionTimeline` for the lifetime of a component, holds that timeline whenever the host is not playing, and stops it when the component unmounts.

The hook is implemented in the published `@flamingo-stack/openframe-frontend-core` library and is consumed at runtime by this repository's web application. Its source is [`use-motion-timeline.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-motion-timeline.ts).

## Purpose And Scope

`useMotionTimeline` is a lifecycle adapter rather than a visual component. It connects React state and effects to the lower-level `MotionTimeline` created by `createMotionTimeline`.

The module is responsible for:

- Creating exactly one timeline per mounted hook instance.
- Translating the host's `playing` boolean into the timeline's held state.
- Preserving the timeline object across renders so scheduled beats and animations share one clock.
- Stopping the timeline during cleanup to cancel timers, queued callbacks, and active animations.
- Returning the timeline so a scene host can schedule beats, animate elements, inspect elapsed playing time, and start the scene.

The module does not decide when a scene enters the viewport, whether a user has paused it, or whether reduced motion is preferred. Those policies belong to the host. A common host policy is `useAutoplay(...).playing`, which combines visibility, tab state, user interaction, focus, and reduced-motion preferences before it reaches this hook.

## Architecture Overview

The hook sits between a React component and the motion utility supplied by the same frontend-core library.

```mermaid
flowchart TD
    Host["Scene host"] -->|"playing boolean"| Hook["useMotionTimeline"]
    Hook -->|"creates once"| Factory["createMotionTimeline"]
    Factory --> Timeline["MotionTimeline instance"]
    Timeline -->|"at delay, callback"| Beats["Scheduled beats"]
    Timeline -->|"animate element, keyframes"| Animations["Web Animations API"]
    Hook -->|"playing false"| Hold["setHeld true"]
    Hook -->|"playing true"| Resume["setHeld false"]
    Hook -->|"unmount"| Stop["stop and cancel"]
```

### Library Boundaries

| Layer | Responsibility | Source |
| --- | --- | --- |
| React hook | Owns timeline identity and React lifecycle synchronization | [`use-motion-timeline.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-motion-timeline.ts) |
| Timeline factory | Implements the clock, queue, hold/resume behavior, and animation cleanup | [`motion-timeline.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/motion-timeline.ts) |
| Motion tokens | Defines shared duration and easing values used by animations | [`motion.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/motion.ts) |
| Scene host | Decides when playback is allowed and calls `start` when ready | Application code using the returned timeline |

## Core API

The module exports one hook:

```typescript
export function useMotionTimeline(playing: boolean): MotionTimeline
```

### Input

`playing` is the host's playback permission:

- `true`: the timeline is released from its held state and may advance.
- `false`: the timeline is held. Its clock stops advancing, queued beats do not run, and active timeline-owned animations are paused.

The hook does not automatically call `start`. The host must start the returned timeline after the scene is ready to move. This separates lifecycle setup from scene orchestration and prevents beats from running before their target elements exist.

### Returned Timeline

The returned `MotionTimeline` exposes these operations:

| Member | Behavior |
| --- | --- |
| `at(delayMs, fn)` | Schedules `fn` after the specified amount of playing time. Negative delays are treated as zero by the factory. |
| `animate(element, keyframes, options?)` | Starts a fill-forwards animation, settles an older timeline-owned animation on the same element, and returns the browser `Animation` or `null` when the element cannot animate. |
| `setHeld(held)` | Explicitly pauses or resumes the timeline and its live animations. The hook uses this internally. |
| `held` | Reports whether the timeline is currently held. |
| `now()` | Returns playing time in milliseconds since `start`. |
| `start()` | Starts the timeline clock. Calling it again while running has no effect. |
| `stop()` | Cancels the timer, clears queued beats, cancels live animations, and resets the clock. The timeline can be started again after stopping. |

## React Lifecycle Behavior

The hook has three important lifecycle guarantees.

### Stable Timeline Identity

The timeline is created through a lazy `useState` initializer:

```typescript
const [timeline] = useState(createMotionTimeline)
```

React therefore creates one timeline for the mounted hook instance instead of creating a new scheduler on every render. This is essential because scheduled callbacks and active animations belong to that particular clock.

### Playback Synchronization

A React effect applies the latest `playing` value after render:

```typescript
useEffect(() => {
  timeline.setHeld(!playing)
}, [timeline, playing])
```

The conversion is intentionally inverted: the timeline accepts `held`, while the host exposes `playing`. When playback stops, `setHeld(true)` pauses the clock and live animations. When playback resumes, `setHeld(false)` resumes both and re-arms the next queued beat.

Because the timeline instance is stable, changing `playing` does not discard queued beats or reset elapsed playing time.

### Unmount Cleanup

A second effect registers cleanup for the mounted instance:

```typescript
useEffect(() => () => timeline.stop(), [timeline])
```

Unmounting cancels all pending timer work and active animations. This prevents a scene that is no longer rendered from continuing to invoke callbacks or retain browser animation objects.

## Execution Flow

The normal scene setup sequence is:

```mermaid
sequenceDiagram
    participant Host as Scene host
    participant Hook as useMotionTimeline
    participant Timeline as MotionTimeline
    participant Browser as Browser animations
    Host->>Hook: Render with playing state
    Hook->>Timeline: Create once for mounted instance
    Hook->>Timeline: setHeld(not playing)
    Host->>Timeline: Register beats with at()
    Host->>Timeline: Call start() when scene is ready
    Timeline->>Timeline: Advance playing clock
    Timeline->>Host: Invoke due beat callbacks
    Host->>Timeline: Call animate(element, keyframes)
    Timeline->>Browser: Start or pause animation
    Host->>Hook: Render with changed playing state
    Hook->>Timeline: Hold or resume timeline
    Host->>Hook: Unmount scene
    Hook->>Timeline: stop()
    Timeline->>Browser: Cancel live animations
```

## Scheduling And Holding Semantics

The factory measures elapsed playing time using `performance.now()` when available, with `Date.now()` as a fallback. The clock advances only when all of the following are true:

1. `start()` has been called.
2. The timeline is not held.
3. The browser has allowed the scheduler to catch up.

Queued beats are scheduled against this playing clock rather than raw wall-clock time. Consequently, a pause does not consume scene time: a beat delayed by 1,000 milliseconds remains delayed by approximately 1,000 milliseconds of active playing time even if the scene was held for several seconds.

When the timer wakes late, the factory caps catch-up so a delayed browser wake-up does not execute beats arbitrarily far ahead. Due beats run in time order. If one beat throws, the factory reports the error and continues with later beats, allowing the rest of the scene to proceed.

```mermaid
stateDiagram-v2
    [*] --> Ready
    Ready --> Running: start()
    Running --> Held: playing becomes false
    Held --> Running: playing becomes true
    Running --> Stopped: unmount or stop()
    Held --> Stopped: unmount or stop()
    Stopped --> Running: start() again
```

## Animation Coordination

`MotionTimeline.animate` uses the browser Web Animations API. Before starting a new timeline-owned animation for an element, it settles the older timeline-owned animation for that element. When an animation finishes, its final styles are committed and the animation is cancelled and removed from the live set. This keeps completed scenes from accumulating running animation objects.

The factory applies the shared `enter` easing by default. A caller can override animation options, including duration and easing, when a scene needs a different motion. Shared duration tokens include entry, exit, swap, short movement, and long movement timings in the library's motion utility.

Animations created while the timeline is held are immediately paused. Existing live animations are paused or played when `setHeld` changes. Animations are cancelled on `stop`.

## Integration Pattern

A scene host typically follows this pattern:

```typescript
function Scene({ onScreen }: { onScreen: boolean }) {
  const autoplay = useAutoplay(onScreen)
  const timeline = useMotionTimeline(autoplay.playing)

  useEffect(() => {
    timeline.at(0, () => {
      timeline.animate(targetElement, [{ opacity: 0 }, { opacity: 1 }])
    })
    timeline.at(600, () => {
      // Schedule the next scene beat.
    })
    timeline.start()

    return () => timeline.stop()
  }, [timeline])

  return null
}
```

The exact scene setup depends on the host component. The important contract is that the host schedules work and calls `start` after its targets are ready, while `useMotionTimeline` owns the timeline's React lifetime and playback synchronization.

## Relationship To Autoplay And Reduced Motion

`useAutoplay` is a compatible, but separate, policy hook. Its `playing` result can become false when the scene is off-screen, the tab is hidden, the user is pressing or keyboard-focusing the host, or the user prefers reduced motion. Passing that result to `useMotionTimeline` gives the timeline a unified hold signal.

This separation has two benefits:

- The timeline remains reusable in scenes with different playback policies.
- Accessibility and interaction policy stay outside the low-level scheduler.

If reduced-motion behavior is required, the host should use the library's reduced-motion hooks or an equivalent policy before supplying `playing`. The timeline itself does not inspect media queries.

## Failure And Cleanup Guarantees

The module and its factory provide the following operational guarantees:

- A missing or non-animatable element produces `null` from `animate` rather than throwing solely because the element cannot animate.
- A failed scheduled beat is logged and skipped; later beats remain eligible to run.
- A held timeline does not advance its playing clock.
- Unmount cleanup cancels queued timer work and active animations.
- Calling `stop` resets the clock and permits a later `start` on the same timeline object.
- An animation whose element is no longer rendered can be cancelled even if its final styles cannot be committed.

## Testing And Maintenance Considerations

When changing this module, verify the lifecycle contract rather than only the rendered appearance:

1. Render the hook with `playing` set to `false` and confirm the timeline is held.
2. Change `playing` to `true` and confirm queued work can advance after `start`.
3. Toggle playback while an animation is active and confirm the animation pauses and resumes.
4. Unmount while beats and animations are pending and confirm no callback continues afterward.
5. Confirm the timeline object remains referentially stable across rerenders.
6. Confirm a scene can be stopped and started again without stale queued beats from the previous run.

The hook source is maintained in the upstream library rather than directly in this application repository. Changes to its contract should therefore be coordinated with the `@flamingo-stack/openframe-frontend-core` artifact version consumed by the application.

## Summary

Hooks Ui Use Motion Timeline gives React scenes a stable, lifecycle-safe motion scheduler. It creates one `MotionTimeline`, maps host playback state to hold and resume operations, and stops all timeline work when the component leaves the tree. Scheduling, animation execution, timing tokens, autoplay policy, and reduced-motion policy remain cleanly separated across the frontend-core library.

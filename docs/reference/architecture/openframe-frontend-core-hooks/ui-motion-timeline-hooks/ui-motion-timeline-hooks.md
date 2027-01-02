# Ui Motion Timeline Hooks

The Ui Motion Timeline Hooks module provides the React lifecycle adapter for a scene-level motion timeline. Its `useMotionTimeline` hook creates one timeline per mounted component, synchronizes the timeline's held state with a `playing` flag, and stops the timeline when the component unmounts.

The hook is implemented by the OpenFrame OSS Library and consumed by applications in this repository through the `@flamingo-stack/openframe-frontend-core` artifact. The source implementation is available in [`use-motion-timeline.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-motion-timeline.ts).

## Purpose and Scope

Ui Motion Timeline Hooks separates React lifecycle concerns from motion scheduling concerns:

- React owns creation, updates, and teardown.
- The motion timeline owns scheduled beats, Web Animations API instances, elapsed playing time, and pause/resume behavior.
- The host scene owns readiness and calls `start()` when it is ready to move.
- A caller-supplied `playing` value determines whether the timeline is held or released.

The hook does not decide when a scene is visible, whether reduced motion is enabled, or when autoplay should begin. Those policies are expected to be supplied by a host hook or component, commonly through an autoplay controller.

## Module Architecture

```mermaid
flowchart TD
    HostScene["Scene Component"] -->|"playing flag"| MotionHook["useMotionTimeline"]
    MotionHook -->|"create once"| Timeline["MotionTimeline"]
    MotionHook -->|"setHeld on changes"| Timeline
    MotionHook -->|"stop on unmount"| Timeline
    HostScene -->|"start when ready"| Timeline
    Timeline -->|"at, animate, now"| SceneEffects["Scheduled Scene Effects"]
    Autoplay["Autoplay Policy"] -->|"playing"| HostScene
```

### Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `useMotionTimeline` | Bridges the React component lifecycle to a timeline instance. |
| `MotionTimeline` | Exposes scheduling, animation, hold, clock, start, and stop operations. |
| `createMotionTimeline` | Implements the timeline clock, timeout scheduling, animation tracking, and cleanup. |
| Host scene | Starts the timeline after its DOM elements are ready and schedules scene-specific beats. |
| Autoplay policy | Produces the `playing` state from visibility, interaction, tab state, and motion preferences when used by the host. |

## Public API

### `useMotionTimeline`

```typescript
function useMotionTimeline(playing: boolean): MotionTimeline
```

The `playing` argument is the host's desired playback state:

- `true` releases the timeline so its clock and tracked animations can play.
- `false` holds the timeline and pauses tracked animations.

The returned object is the `MotionTimeline` instance created for the current component lifetime. The hook returns the same instance across rerenders.

### `MotionTimeline` Operations

The hook returns the following timeline operations from the library utility:

| Operation | Behavior |
| --- | --- |
| `at(delayMs, fn)` | Runs a callback after the requested amount of playing time has elapsed. |
| `animate(element, keyframes, options?)` | Starts an element animation, using the timeline's defaults and replacing a previously tracked animation on that element. |
| `setHeld(held)` | Pauses or resumes the timeline clock and all tracked animations. |
| `held` | Reports whether the timeline is currently held. |
| `now()` | Returns playing time in milliseconds since `start()`. |
| `start()` | Starts the timeline clock. It is idempotent while already running. |
| `stop()` | Cancels pending beats and tracked animations and resets the clock. |

`useMotionTimeline` itself does not wrap or alter these operations. It returns the timeline created by `createMotionTimeline`.

## React Lifecycle Behavior

The hook uses three lifecycle guarantees.

### Stable Instance Creation

The timeline is created through React state initialization. The initializer runs once for the mounted component, so rerenders do not discard queued beats, elapsed time, or tracked animations.

### Playback Synchronization

An effect watches the timeline and `playing`:

```typescript
useEffect(() => {
  timeline.setHeld(!playing);
}, [timeline, playing]);
```

The hook expresses the relationship as an inversion: a playing scene is not held. When `playing` changes, the timeline utility applies the corresponding pause or resume behavior.

### Unmount Cleanup

A cleanup effect calls `timeline.stop()` when the component unmounts:

```typescript
useEffect(() => () => timeline.stop(), [timeline]);
```

This prevents pending timeout callbacks from surviving the scene and cancels animations owned by the timeline. Because `stop()` resets the timeline, a caller that retains the returned object beyond the component lifetime must not treat it as a valid scene controller.

## Playback and Scheduling Flow

```mermaid
sequenceDiagram
    participant Scene as Host Scene
    participant Hook as useMotionTimeline
    participant Timeline as MotionTimeline
    participant Browser as Browser Animation APIs

    Scene->>Hook: Render with playing=false
    Hook->>Timeline: Create one timeline instance
    Hook->>Timeline: setHeld(true)
    Scene->>Timeline: start() after scene is ready
    Timeline-->>Timeline: Keep clock held and wait for release
    Scene->>Hook: Rerender with playing=true
    Hook->>Timeline: setHeld(false)
    Timeline->>Timeline: Resume clock and schedule due beats
    Timeline->>Browser: animate(element, keyframes, options)
    Browser-->>Timeline: Animation finishes
    Timeline->>Timeline: Settle and release animation
    Scene->>Hook: Unmount
    Hook->>Timeline: stop()
    Timeline->>Timeline: Cancel timer, beats, and animations
```

The important distinction is between `start()` and `playing`:

1. `start()` enables the timeline clock.
2. `playing` determines whether that started timeline is currently held.
3. A timeline can be started while held and begin advancing later when `playing` becomes true.
4. The hook does not call `start()` automatically because the host may need to wait for DOM readiness or another scene-specific condition.

## Typical Usage

A host scene usually combines the hook with an autoplay decision and schedules its effects after the relevant elements are available.

```typescript
import { useEffect, useRef } from 'react';
import { useAutoplay, useMotionTimeline } from '@flamingo-stack/openframe-frontend-core';

export function ExampleScene() {
  const sceneRef = useRef<HTMLDivElement>(null);
  const { playing, holdProps } = useAutoplay(true, { holdOnHover: true });
  const timeline = useMotionTimeline(playing);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    timeline.start();
    timeline.at(0, () => {
      const firstPanel = scene.querySelector('[data-panel="first"]');
      timeline.animate(firstPanel, [{ opacity: 0 }, { opacity: 1 }], { duration: 300 });
    });

    return () => timeline.stop();
  }, [timeline]);

  return (
    <div ref={sceneRef} {...holdProps}>
      <div data-panel="first" />
    </div>
  );
}
```

The explicit cleanup in a host effect is optional when the timeline is owned exclusively by the component because the hook already stops it on unmount. It can still be useful when a host creates and tears down a scene schedule independently of the component lifecycle. A host should avoid scheduling duplicate beats on every rerender; schedule scene beats in an effect with stable dependencies or behind an explicit initialization guard.

## Motion Timeline Semantics Relevant to the Hook

The hook delegates scheduling semantics to the library's `MotionTimeline` implementation.

### Held State

When held, the timeline does not advance its playing clock. Tracked animations are paused, and pending wake timers are not scheduled. Releasing the hold resumes animations and schedules the next due beat.

This means a delay passed to `at()` represents playing time rather than uninterrupted wall-clock time. Hover, keyboard focus, pointer press, tab visibility, and reduced-motion policy can therefore pause a scene without consuming its scheduled motion time when the host maps those policies to `playing`.

### Animation Ownership

The timeline tracks animations created through `animate()`:

- A previously tracked animation on the same element is settled and canceled before a new one starts.
- Animations use forwards fill and the timeline's default entry easing unless options override them.
- Finished animations commit their end styles and are removed from the live set.
- `stop()` cancels all live animations.
- If the target cannot animate, `animate()` returns `null` instead of throwing for that capability check.

### Fault Isolation

Scheduled beats are executed individually. A failing callback is reported and skipped so later beats and the scene timeline can continue. The hook does not add error handling around callbacks; that behavior belongs to the timeline utility.

## Integration With Autoplay Policies

The module tree places Ui Motion Timeline Hooks beside Ui Autoplay Hooks in the shared UI hooks family. An autoplay hook can combine several policies, such as:

- Whether the scene is on screen.
- Pointer, hover, or keyboard focus holds.
- Browser tab visibility.
- The user's reduced-motion preference.

The resulting `playing` boolean is an appropriate input to `useMotionTimeline`. The timeline hook remains policy-neutral and can also be driven by a custom state machine, a play button, a carousel controller, or a parent animation coordinator.

```mermaid
flowchart LR
    Visibility["Scene Visibility"] --> Policy["Playback Policy"]
    Interaction["Pointer and Focus"] --> Policy
    TabState["Tab Visibility"] --> Policy
    MotionPreference["Reduced Motion Preference"] --> Policy
    Policy -->|"playing"| Hook["useMotionTimeline"]
    Hook -->|"held or released"| Timeline["Motion Timeline"]
    Timeline --> Effects["Scene Motion Effects"]
```

## State Transitions

```mermaid
stateDiagram-v2
    [*] --> HeldBeforeStart
    HeldBeforeStart --> HeldRunning: start while playing is false
    HeldBeforeStart --> Playing: playing becomes true and start is called
    HeldRunning --> Playing: playing becomes true
    Playing --> HeldRunning: playing becomes false
    HeldRunning --> Playing: playing becomes true
    Playing --> Stopped: component unmounts
    HeldRunning --> Stopped: component unmounts
    Stopped --> [*]
```

The `HeldBeforeStart` and `HeldRunning` states are conceptually distinct for host behavior: `start()` enables the clock, but neither state advances until the timeline is released.

## Operational Guidance

### Start Only After the Scene Is Ready

Call `start()` after the host has the elements it intends to animate. The hook intentionally does not infer readiness from React rendering because element availability can depend on conditional content, measurement, or an animation-specific setup phase.

### Keep One Timeline Per Scene

Do not create a new timeline during every render. `useMotionTimeline` already provides one stable instance per mounted scene. Replacing it would lose queued beats and live animation ownership.

### Treat `playing` as Playback, Not Initialization

A false `playing` value holds a timeline; it does not prevent the host from creating or starting it. If the scene must not schedule anything before it becomes visible, gate the host's initialization separately.

### Respect Reduced Motion

The hook does not independently inspect user preferences. A host should make its playback policy accessible and should avoid starting motion when the product's reduced-motion behavior requires static content. If a host uses an autoplay policy that already incorporates reduced motion, pass its `playing` result directly.

### Avoid External Timeline Retention

The timeline is owned by the component that called the hook. Do not use it after that component unmounts. The unmount cleanup cancels its work and resets its clock.

## Dependency Boundaries

```mermaid
flowchart TD
    App["OpenFrame Application"] --> HookExport["Frontend Core Hook Export"]
    HookExport --> MotionHook["useMotionTimeline"]
    MotionHook --> React["React useState and useEffect"]
    MotionHook --> MotionUtility["createMotionTimeline and MotionTimeline"]
    MotionUtility --> Timer["Timeout Scheduling"]
    MotionUtility --> WebAnimations["Web Animations API"]
```

The module's direct runtime dependency is React through `useState` and `useEffect`. Its motion behavior comes from the sibling utility module in the OpenFrame OSS Library rather than from the hook itself. The application receives the hook through the pinned `@flamingo-stack/openframe-frontend-core` dependency used by this repository.

## Testing Considerations

Tests for a host using this module should verify lifecycle outcomes rather than implementation details:

- The same timeline object is returned across rerenders.
- A false-to-true `playing` transition releases a held timeline.
- A true-to-false transition holds the timeline.
- Unmounting stops pending work and cancels scene animations.
- The host calls `start()` only after its scene is ready.
- Repeated rerenders do not duplicate scheduled beats.
- Reduced-motion and visibility policies produce the intended `playing` value.

Tests that exercise the underlying timeline should additionally cover delayed beats, held-clock behavior, animation replacement, finish cleanup, and stop/reset behavior. Those semantics belong to `createMotionTimeline`, while Ui Motion Timeline Hooks is responsible for the React adapter lifecycle.

## Summary

Ui Motion Timeline Hooks is a small but important boundary between React and deterministic scene motion. It guarantees one timeline per mounted scene, maps `playing` to the timeline's held state, leaves scene readiness and startup to the host, and stops all timeline work during unmount. This design lets OpenFrame scenes share consistent pause, resume, scheduling, and animation cleanup behavior without coupling the timeline implementation to a particular UI component.

# Hooks Ui Use Marquee Engine

The Hooks Ui Use Marquee Engine module provides the shared animation primitive for endless horizontal or vertical marquee surfaces. It is implemented in the OpenFrame Frontend Core library and consumed by applications in this repository through the `@flamingo-stack/openframe-frontend-core` package.

The hook deliberately separates animation state from DOM mechanics. It owns a floating-point position, smoothed velocity, wrap-around behavior, and optional glide movement. The caller supplies the DOM read and write operations, so the same engine can drive a user-scrollable element through `scrollLeft` or a decorative track through a CSS transform.

## Module Scope

The module exposes three public components:

- `MarqueeEngineOptions` defines the animation inputs and driver callbacks.
- `MarqueeEngineHandle` exposes the mutable position, glide control, and wrapping helper.
- `useMarqueeEngine` runs the request-animation-frame loop while the engine is active.

The implementation is located in [`use-marquee-engine.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-marquee-engine.ts) in the `openframe-oss-lib` repository.

## Architectural Role

The hook is the single position engine beneath multiple endless-scroll presentations. The caller remains responsible for rendering, pointer interaction, visibility decisions, and any seam-warp logic associated with manual scrolling.

```mermaid
flowchart LR
    Caller["Marquee Surface"] --> Hook["useMarqueeEngine"]
    Options["Current Options"] --> Hook
    Hook --> Float["Floating Position Ref"]
    Hook --> Envelope["Velocity Envelope"]
    Hook --> Wrap["Seam Wrapping"]
    Hook --> Glide["Optional Glide Movement"]
    Float --> Apply["apply(pos)"]
    Apply --> Scroll["Scrollable Driver"]
    Apply --> Transform["Transform Driver"]
    Scroll --> ReadBack["readBack()"]
    ReadBack --> Hook
    Caller --> Pause["isPaused(now)"]
    Pause --> Hook
```

### Supported Driver Styles

The engine is axis-agnostic and does not assume a particular rendering strategy:

- A real scroller can apply the position to `scrollLeft`. Its `readBack` callback lets user drag, native scrolling, or seam correction become the engine's next starting point.
- A decorative track can apply the position to a transform. Such a driver normally omits `readBack` because external movement does not change the position.
- A vertical track uses the same contract as a horizontal track. The axis is defined entirely by the caller's `apply` implementation.

This design keeps scrolling behavior consistent across card strips, logo strips, quick-action walls, and chip marquees without duplicating animation loops.

## Core State Model

`useMarqueeEngine` stores three mutable values in refs:

| State | Purpose |
| --- | --- |
| `posRef` | The current floating-point position along the active axis. |
| `glideRemainingRef` | The signed distance still to travel for queued chevron navigation. |
| `speedEnvRef` | The smoothed cruise velocity, which approaches either zero or the configured speed. |

The position is never derived by repeatedly reading and writing the DOM. Browser scrollers can round `scrollLeft`, causing fractional increments to disappear when the configured speed per frame is less than one pixel. Keeping the authoritative position in a float ref preserves sub-pixel motion and prevents stutter.

The hook also stores the latest committed options in `optsRef`. An unconditional effect updates that ref before the loop-starting effect. This allows the animation loop to use current callbacks without restarting on every render, while preventing an abandoned React render from changing the running loop's options.

## Options Contract

`MarqueeEngineOptions` consists of the following values and callbacks:

| Option | Meaning |
| --- | --- |
| `active` | Master switch for the animation loop. A false value stops the loop. When it becomes true, the position is initialized from `readBack` when that callback exists. |
| `speed` | Cruise speed in pixels per second. Positive values advance the position in the engine's forward direction. |
| `isPaused(now)` | Per-frame pause verdict. The caller can combine hover, viewport visibility, tab visibility, and temporary suppression windows. |
| `getWrapSize()` | Size of one repeated copy in pixels. It is the modulus for seam wrapping. A non-positive result disables wrapping. |
| `getWrapMin()` | Optional lower bound of the wrap interval. The default is zero. A scroller with a seam-warp buffer can use a nonzero lower bound to keep engine-written positions out of re-centering zones. |
| `apply(pos)` | Writes the calculated position to the selected DOM driver. |
| `readBack()` | Optional read of an externally changed position. It is appropriate for user-scrollable drivers and unnecessary for transform-only drivers. |
| `onAfterFrame()` | Optional callback invoked after every frame, including frames that do not advance the position. |

The effective wrapping interval is `[wrapMin, wrapMin + wrapSize)`. The `wrap` helper repeatedly adds or subtracts the copy size until an arbitrary position falls inside that interval.

## Frame Processing

When `active` is true, the hook schedules a `requestAnimationFrame` callback. Each frame follows a stable order:

```mermaid
flowchart TD
    Start["Animation Frame"] --> Delta["Compute Clamped Delta Time"]
    Delta --> Pause["Evaluate isPaused(now)"]
    Pause --> Velocity["Ease Velocity Toward Target"]
    Velocity --> External["Read External Position"]
    External --> Decision{"Glide Pending?"}
    Decision -->|"Yes"| Glide["Consume Signed Glide Distance"]
    Decision -->|"No"| Cruise{"Cruise Velocity Active?"}
    Cruise -->|"Yes"| Advance["Advance and Wrap Position"]
    Cruise -->|"No"| Follow["Follow External Position When Idle"]
    Glide --> Write["Apply Position"]
    Advance --> Write
    Follow --> After["Run onAfterFrame"]
    Write --> After
    After --> Next["Schedule Next Frame"]
```

### Delta-Time Protection

The elapsed time between frames is capped at 100 milliseconds before conversion to seconds. This prevents a tab wake-up or long scheduling pause from producing a large position jump. The loop continues from the resulting position rather than attempting to compensate for the entire inactive interval.

### Smoothed Velocity

The target velocity is zero while `isPaused(now)` returns true and `speed` otherwise. The engine moves the current envelope toward that target using a 250-millisecond time constant. As a result, pausing decelerates smoothly and resuming accelerates from the current position instead of producing a binary stop or start.

When the target is zero and the envelope falls below 0.5 pixels per second, it is snapped to zero. This avoids unnecessary fractional work while paused.

### External Position Resynchronization

When `readBack` is present, the engine compares the externally reported position with `posRef`. A difference greater than 1.5 pixels is treated as external movement and adopted before the next automated advance. This threshold prevents insignificant browser rounding differences from constantly replacing the authoritative float position, while still accepting user drags and seam warps.

If the engine is idle and an external value exists, the position follows that value even without active cruise movement. Therefore, a later resume starts from where the user left the scroller.

## Glide Navigation

`glideBy(px)` adds a signed distance to the pending glide amount. Multiple calls accumulate rather than replacing one another, which lets successive chevron actions compose into one continuous movement.

A glide is processed before normal cruise movement and continues even when the pause verdict is true. The interaction that queues a glide is expected to provide any necessary temporary suppression window through `isPaused`. The step speed is proportional to the remaining distance, with a minimum of 240 pixels per second, creating an ease-out effect as the target approaches.

Each glide step is wrapped through the engine's modulo logic. This is important when the track crosses a seam: the glide consumes relative distance and remains visually continuous, unlike native smooth scrolling toward an absolute target after the DOM position has been warped.

## Handle API

### `posRef`

`posRef` is a `MutableRefObject<number>` containing the engine's floating-point position. Callers may update it together with a DOM write when performing manual seam correction. While wrapping is enabled, normal engine updates keep it inside the configured interval.

### `glideBy(px)`

Queues a signed relative movement. Positive and negative values are both supported, and repeated calls accumulate in the pending glide distance.

### `wrap(pos)`

Returns an arbitrary position normalized into the current `[wrapMin, wrapMin + wrapSize)` interval. If the current wrap size is non-positive, it returns the input unchanged. Because the callback reads the latest options ref, the helper uses current wrap settings without requiring a new function identity on every render.

## Lifecycle And Cleanup

The animation effect depends on `active` and the stable `wrap` callback. It starts a new loop when activated and cancels the scheduled animation frame during deactivation or unmount. The loop itself reads current options from `optsRef`, so changes to speed, pause reasons, wrap size, and callbacks take effect without tearing down the frame loop.

Activation resynchronizes the position once from `readBack`, if available. This ensures that a real scroller's externally modified position is used when animation resumes.

## Integration Guidance

A caller integrating the hook should:

1. Keep the repeated-copy width or height available through `getWrapSize`.
2. Use a float position as the animation source rather than performing read-modify-write operations on `scrollLeft`.
3. Provide `readBack` when users or browser scrolling can move the element independently.
4. Make `isPaused` a complete view of pause reasons, including hover state, viewport presence, document visibility, and interaction suppression windows.
5. Apply positions in the appropriate axis and rendering model.
6. Keep manual seam correction synchronized by updating both the DOM position and `posRef`.
7. Use `onAfterFrame` for post-movement interaction reconciliation, such as re-evaluating hover after a track moves under a stationary pointer.

A minimal transform-driven integration has the following shape:

```typescript
const { posRef, glideBy, wrap } = useMarqueeEngine({
  active: isVisible,
  speed: pixelsPerSecond,
  isPaused: (now) => isHovered || now < suppressUntil,
  getWrapSize: () => copySize,
  apply: (pos) => {
    track.style.transform = `translateX(${-pos}px)`;
  },
});
```

The example omits `readBack` because the transform is controlled exclusively by the engine. A real scroller should instead write `scrollLeft` in `apply` and return the current `scrollLeft` from `readBack`.

## Performance And Accessibility Considerations

The engine performs one animation callback per active frame and stores transient state in refs, avoiding React state updates for every pixel of movement. The 100-millisecond delta cap limits large jumps after scheduling interruptions, while the 1.5-pixel resynchronization threshold avoids feedback caused by normal DOM rounding.

The hook does not independently detect reduced-motion preferences. Callers should include accessibility policy in `active`, `isPaused`, or the configured speed and should decide whether an animated surface should be disabled for users who prefer reduced motion. Likewise, the hook does not determine whether a surface is in the viewport or whether the document is visible. Those policies belong to the integration layer.

## Dependency And Ownership

This module is not implemented directly in the application repository. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from `openframe-oss-lib`, consumed at the pinned package reference recorded for OpenFrame OSS Frontend. The application owns the surface-specific callbacks and interaction policy, while the library owns the reusable animation semantics described here.

## Failure Modes To Avoid

- Reading `scrollLeft` as the authoritative position every frame reintroduces rounding and stutter.
- Using native smooth scrolling for a wrapped track can cause a large absolute-target lunge after a seam warp.
- Pausing by cancelling and restarting from a binary state removes the velocity envelope and produces visible jank.
- Omitting `readBack` for a user-scrollable element prevents the engine from adopting manual movement.
- Returning an incorrect copy size causes the seam to wrap too early or too late.
- Allowing engine-written positions at the exact edge of a seam-warp buffer can race with the scroll handler and leave the scroller stuck at an edge.
- Updating options in the render body rather than a committed effect can expose discarded React render values to the running loop.

## Summary

Hooks Ui Use Marquee Engine is a reusable, driver-agnostic animation core. Its float-based position, smoothed velocity envelope, relative glide handling, external resynchronization, and configurable wrap interval provide one consistent behavior model for both interactive scrollers and decorative marquee tracks. Surface components supply the DOM integration and pause policy; the hook supplies the timing and motion semantics.

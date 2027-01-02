# Ui Marquee Engine Hooks

The Ui Marquee Engine Hooks module provides the shared animation engine for endless-scroll interfaces in OpenFrame. It is implemented by the `useMarqueeEngine` React hook in the OpenFrame OSS Library and consumed by applications through the `@flamingo-stack/openframe-frontend-core` artifact.

The hook separates animation policy from rendering. It owns the floating-point position, velocity easing, wraparound, and chevron-style glide behavior, while the caller supplies the DOM writer, optional DOM reader, pause policy, and copy dimensions. This allows the same engine to drive horizontal scrollers, translated decorative tracks, vertical marquees, card strips, logo strips, quick-action walls, and chip marquees.

## Module Scope

The module contains three exported core components:

| Component | Kind | Responsibility |
| --- | --- | --- |
| `MarqueeEngineOptions` | TypeScript interface | Defines activation, timing, pause, wrapping, synchronization, and frame-callback inputs. |
| `MarqueeEngineHandle` | TypeScript interface | Defines the mutable position reference and imperative glide and wrapping operations returned by the hook. |
| `useMarqueeEngine` | React hook | Runs the requestAnimationFrame loop and coordinates continuous motion, external movement, wrapping, and gliding. |

The implementation is a client-side module and uses React hooks, `requestAnimationFrame`, and the browser performance clock. Its source is maintained in the OpenFrame OSS Library:

[View the source implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-marquee-engine.ts)

## Architectural Role

The engine is intentionally axis- and driver-agnostic. A caller decides what the numeric position represents and applies it to the presentation layer. A real scroller can use `scrollLeft`, while a decorative track can use a transform. The engine does not inspect layout, pointer state, visibility state, or accessibility preferences directly; those concerns remain in the caller's pause verdict and lifecycle wiring.

```mermaid
flowchart LR
    Caller["Marquee Surface"] -->|"MarqueeEngineOptions"| Hook["useMarqueeEngine"]
    Hook --> Position["Floating Position Ref"]
    Hook --> Envelope["Velocity Envelope"]
    Hook --> Wrap["Seam Wrapping"]
    Hook --> Glide["Signed Glide Queue"]
    Position --> Apply["apply(pos)"]
    Apply --> Scroller["Scrollable DOM Element"]
    Apply --> Track["Translated Decorative Track"]
    Scroller -->|"Optional readBack()"| Hook
    Caller -->|"isPaused(now)"| Hook
```

## Component Relationships

`MarqueeEngineOptions` is the input contract. `useMarqueeEngine` retains the mutable animation state in refs so frame-to-frame updates do not require React renders. `MarqueeEngineHandle` exposes only the operations that callers need to coordinate interaction or manual scrolling.

```mermaid
classDiagram
    class MarqueeEngineOptions {
        +boolean active
        +number speed
        +isPaused(now) boolean
        +getWrapSize() number
        +getWrapMin() number
        +apply(pos) void
        +readBack() number
        +onAfterFrame() void
    }
    class MarqueeEngineHandle {
        +MutableRefObject posRef
        +glideBy(px) void
        +wrap(pos) number
    }
    class useMarqueeEngine {
        +requestAnimationFrame tick
        +cancelAnimationFrame cleanup
    }
    useMarqueeEngine ..> MarqueeEngineOptions : reads
    useMarqueeEngine ..> MarqueeEngineHandle : returns
```

## Input Contract

### Activation And Timing

- `active` is the master switch. No animation frame is scheduled while it is false.
- When activation starts or resumes after deactivation, the hook reads `readBack`, when supplied, and uses that value as the starting position.
- `speed` is the cruise speed in pixels per second. Positive values advance in the engine's forward direction. The current implementation does not clamp the configured value, so callers should provide an intentional value.
- `isPaused(now)` is evaluated on every frame. The callback receives the current animation timestamp and can combine hover, viewport intersection, document visibility, suppression windows, or other reasons into one verdict.

### Position And Wrapping

- `getWrapSize()` supplies the size of one repeated copy in pixels. A value less than or equal to zero disables wrapping.
- `getWrapMin()` optionally supplies the lower bound of the wrap interval. It defaults to `0`. This is useful when a user-controlled scroller has a seam-warp buffer and the engine must avoid writing into a re-centering zone.
- `apply(pos)` is the only required rendering bridge. It receives the calculated position and may assign a scroll offset or write a transform.
- `readBack()` is optional. Real scrollers should provide it because user input, native scrolling, or seam correction can move the DOM independently of the engine. Pure transform drivers generally omit it because no external mechanism changes their position.
- `onAfterFrame()` is an optional end-of-frame callback. It is useful when movement can change hit testing, such as resolving hover state again after a track moves beneath a stationary pointer.

## Returned Handle

### `posRef`

`posRef` is the engine's mutable floating-point position. It is the source of truth for animation and should be updated alongside any caller-owned seam warp. The engine avoids repeatedly reading and writing the DOM because browser scroll offsets can be rounded and lose sub-pixel increments.

### `glideBy`

`glideBy(px)` adds a signed distance to the pending glide amount. Multiple calls accumulate. The next animation frames consume the distance through the engine's own interpolation rather than native smooth scrolling. This preserves correct behavior when a glide crosses a wrap seam.

### `wrap`

`wrap(pos)` maps a position into the current interval beginning at `getWrapMin()` and ending before `getWrapMin() + getWrapSize()`. It returns the input unchanged when the configured wrap size is not positive. Because the wrap size and lower bound are read from the latest options, the handle remains useful when layout measurements change.

## Animation State

The hook stores four pieces of mutable state:

1. `posRef` stores the floating-point position.
2. `glideRemainingRef` stores signed distance queued by `glideBy`.
3. `speedEnvRef` stores the eased continuous-motion speed.
4. `optsRef` stores the latest committed options for the animation loop.

The latest-options ref is refreshed in an effect before the effect that starts the animation loop. This ordering is significant: a render that React later discards must not update the running loop with options that were never committed.

```mermaid
flowchart TD
    Render["React Render"] --> Commit["Committed Options"]
    Commit --> OptionsRef["Latest Options Ref"]
    OptionsRef --> Frame["Animation Frame"]
    Frame --> Pause["Evaluate isPaused(now)"]
    Pause --> EnvelopeStep["Ease Speed Envelope"]
    EnvelopeStep --> MotionChoice{{"Glide Pending?"}}
    MotionChoice -->|"Yes"| GlideStep["Consume Signed Glide Distance"]
    MotionChoice -->|"No"| CruiseChoice{{"Cruise Speed Above Zero?"}}
    CruiseChoice -->|"Yes"| CruiseStep["Advance By Eased Speed"]
    CruiseChoice -->|"No"| External["Follow External Position When Available"]
    GlideStep --> WrapStep["Wrap Position"]
    CruiseStep --> WrapStep
    WrapStep --> ApplyStep["Apply Position"]
    External --> AfterFrame["onAfterFrame"]
    ApplyStep --> AfterFrame
    AfterFrame --> Frame
```

## Frame Processing

When active, the hook schedules a frame and records the previous timestamp. Each tick follows this order:

1. Read the latest committed options.
2. Calculate elapsed time and clamp it to 100 milliseconds. This prevents a long tab-suspension wake-up from producing a large jump.
3. Evaluate `isPaused(now)`.
4. Ease the velocity toward either zero or the configured cruise speed.
5. Read the externally controlled position when `readBack` exists.
6. Prefer pending glide movement over cruise movement.
7. Otherwise, resynchronize after external movement and advance at the eased speed.
8. If idle, follow an external position so a later resume begins where the user stopped.
9. Invoke `onAfterFrame`, if provided.
10. Schedule the next frame.

## Velocity Envelope And Pause Behavior

The speed envelope uses a 250 millisecond time constant. It approaches the target speed using the frame delta rather than switching immediately between moving and stopped states. Consequently:

- pausing decelerates from the current speed;
- resuming accelerates from the current position;
- a pause does not reset the position; and
- once a paused envelope falls below `0.5` pixels per second, it is forced to zero.

A glide is intentionally independent of the cruise envelope. It runs even when the pause callback returns true because the interaction that queues the glide is expected to establish its own temporary suppression policy.

## External Synchronization

For drivers with a mutable DOM scroll position, the hook compares the DOM value with `posRef`. If the difference exceeds `1.5` pixels, the DOM value becomes the engine position before movement continues. This threshold is represented internally by `RESYNC_EPSILON`.

This behavior covers three important cases:

- a user drags a real scroller;
- a scroll handler performs a seam warp; or
- native browser behavior changes the scroll offset between frames.

When the engine is idle and `readBack` returns a value, the hook follows that value without applying a new position. This ensures that resuming animation does not jump back to the last engine-written position.

## Wrapping And Seam Safety

For a positive wrap size, the engine repeatedly subtracts the copy size when the position reaches the upper boundary and repeatedly adds it when the position falls below the lower boundary. The result lies in the half-open interval:

```text
[wrapMin, wrapMin + wrapSize)
```

The caller remains responsible for measuring the repeated copy and for performing any separate user-scroll seam correction. The optional lower bound lets the caller reserve a buffer around that correction zone. Keeping engine-written positions out of the exact edge avoids a race in which the animation frame nudges the scroller before the scroll handler can recognize and re-center it.

## Glide Processing

Glide distance is signed and accumulated. On each frame, the engine chooses a glide speed of at least 240 pixels per second or six times the remaining absolute distance, whichever is larger. It then advances by the smaller of the remaining distance and the frame-sized step.

A glide is completed when less than `0.5` pixels remain. Every step is wrapped before it is applied, so crossing a seam does not create an absolute-target lunge. This is why callers should use `glideBy` instead of combining native smooth scrolling with a wrapping track.

```mermaid
sequenceDiagram
    participant User as "User Interaction"
    participant Surface as "Marquee Surface"
    participant Engine as "useMarqueeEngine"
    participant DOM as "DOM Driver"
    User->>Surface: "Request next or previous movement"
    Surface->>Engine: "glideBy(signed distance)"
    loop "Each animation frame"
        Engine->>Engine: "Read latest options"
        Engine->>Engine: "Consume part of glide distance"
        Engine->>Engine: "Wrap signed position"
        Engine->>DOM: "apply(position)"
        Engine->>Surface: "onAfterFrame()"
    end
    Engine-->>Surface: "Glide reaches zero"
```

## Driver Patterns

### Real Scroll Driver

A real scroll driver maps `apply` to a scroll offset and maps `readBack` to the element's current offset. The caller should update `posRef` with any manual seam warp it performs. This arrangement supports both automated movement and direct user dragging.

### Transform Driver

A transform driver maps `apply` to a translated track. It normally omits `readBack` because the engine is the only writer. This is appropriate for decorative tracks and surfaces where nested scroll containers are undesirable, including vertical or single-fold layouts.

### Pause-Reasons Driver

A caller can maintain a set of pause reasons and have `isPaused` return whether that set is non-empty. The hook does not prescribe how reasons are gathered, which keeps viewport, hover, document visibility, and application-specific suppression behavior outside the animation core.

## Lifecycle And Cleanup

The animation effect depends on `active` and the stable `wrap` callback. When active, it schedules one requestAnimationFrame chain. When deactivated or unmounted, its cleanup cancels the latest scheduled frame. The loop reads changing option values through `optsRef`, so ordinary option updates do not restart the animation effect.

The hook does not own event listeners, observers, timers, DOM refs, measurements, or accessibility preference detection. Those resources must be created and cleaned up by the integrating surface or by neighboring UI hooks.

## Integration Guidance

- Use a stable DOM element reference in `apply`, `readBack`, and any measurement callbacks.
- Keep `getWrapSize` and `getWrapMin` aligned with the actual repeated track and any seam-warp buffer.
- Pass `readBack` for user-manipulable scrollers; omit it only when the transform is exclusively engine-controlled.
- Keep `isPaused` inexpensive because it runs once per animation frame while active.
- Use `glideBy` for navigation across a wrapping track instead of native smooth scrolling.
- Update `posRef` whenever caller-owned code moves the DOM position discontinuously.
- Treat `speed` as pixels per second and avoid deriving it from rounded DOM positions.
- Let the caller decide whether reduced motion or hidden-document behavior should disable `active` or contribute to `isPaused`.

## Operational Invariants

The following invariants are central to correct behavior:

1. The floating-point ref, not a rounded DOM read, drives continuous motion.
2. The latest committed options are used by every frame.
3. Elapsed time is capped at 100 milliseconds per frame.
4. Cruise speed transitions are eased rather than binary.
5. Glide movement takes precedence over cruise movement.
6. Wrapping is applied to both cruise and glide movement.
7. External movement beyond `1.5` pixels is adopted.
8. An idle real scroller remains synchronized with its externally moved position.
9. Cleanup cancels the scheduled animation frame.

## Failure Modes And Diagnostics

| Symptom | Likely cause | Diagnostic focus |
| --- | --- | --- |
| Motion stutters at low speed | The caller derives each next position from rounded DOM state | Verify that `posRef` is retained and `apply` only writes the calculated position. |
| The track jumps after a tab becomes active | A large elapsed interval was not bounded by the engine or a caller applies a separate large delta | Check the frame timestamp path and any caller-side movement. |
| A user drag is overwritten | `readBack` is missing or the external delta never exceeds the resynchronization threshold | Confirm that the real scroller provides `readBack`. |
| The scroller sticks at a seam | Engine writes are entering the caller's re-centering edge | Supply an appropriate `getWrapMin` and update `posRef` with manual seam warps. |
| Chevron navigation lunges across a seam | Native smooth scrolling is being used for a wrapping surface | Queue signed distance through `glideBy`. |
| Hover pauses feel abrupt | The caller is toggling `active` or applying its own hard stop instead of returning a pause verdict | Keep the loop active and let `isPaused` drive the velocity envelope when appropriate. |
| The loop uses stale configuration | Options are being captured by a caller callback or the committed-options flow is bypassed | Ensure callbacks read current measurements and options are passed normally to the hook. |

## Dependency And Ownership Context

The hook is supplied by the `@flamingo-stack/openframe-frontend-core` package from the OpenFrame OSS Library. In this frontend, that package is consumed from the pinned package preview version recorded by the repository ecosystem metadata. The frontend application owns the surfaces that provide the hook's options and render positions; the library owns the reusable animation semantics documented here.

The module has no network protocol, persistence, or server-side data flow. Its runtime dependencies are React and browser animation primitives. Its observable effects are DOM position writes and optional post-frame callbacks.

## Summary

Ui Marquee Engine Hooks is the single position engine for OpenFrame's endless-scroll surfaces. It combines sub-pixel-safe position tracking, eased pause and resume behavior, seam-aware wrapping, external-scroll resynchronization, and signed glide navigation behind one small React hook. Integrating components retain control over layout, interaction, pause reasons, and rendering while relying on one consistent animation implementation.

# Utils Scroll Into View

The Utils Scroll Into View module provides the shared browser-side scrolling primitive used by OpenFrame frontend applications. It moves a target element beneath sticky interface chrome, supports both window-scrolled pages and nested scroll containers, follows targets while layout is changing, and avoids the cancellation behavior of native smooth scrolling.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` dependency consumed by OpenFrame OSS Frontend. The source file is [`scroll-into-view.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/scroll-into-view.ts).

## Module Responsibilities

Utils Scroll Into View centralizes five concerns:

- Selecting the correct scroller: a real scrollable ancestor or the window.
- Resolving the effective top offset from caller configuration and CSS `scroll-margin-top`.
- Scrolling synchronously for instant, automatic, or reduced-motion requests.
- Animating smoothly with a self-driven `requestAnimationFrame` tween rather than browser-native smooth scrolling.
- Cancelling obsolete animations and yielding immediately to wheel or touch scrolling.

It is deliberately a utility module rather than a React hook. Callers provide an `HTMLElement` or a nullable ref value, and the utility performs no-op behavior when it is invoked during server rendering or before a target exists.

## Architecture Overview

The module has three public components and one internal animation controller. `getScrollableAncestor` and `declaredScrollMarginTop` provide geometry decisions to `scrollElementIntoView`, while module-level state ensures that only one scroll animation is active at a time.

```mermaid
flowchart TD
    Caller["Navigation, drawer, focus, or section caller"] --> Entry["scrollElementIntoView"]
    Entry --> Ancestor["getScrollableAncestor"]
    Entry --> Margin["declaredScrollMarginTop"]
    Entry --> Geometry["Compute live target geometry"]
    Geometry --> Window["Window scroll position"]
    Geometry --> Container["Nested scroll container position"]
    Entry --> Reduced["Reduced motion or instant path"]
    Entry --> Tween["requestAnimationFrame tween"]
    Tween --> Gesture["Wheel or touch cancellation"]
    Tween --> Geometry
```

## Public API

### `ScrollElementIntoViewOptions`

`ScrollElementIntoViewOptions` configures a scroll request.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `headerOffset` | `number` | `0` | Minimum number of pixels reserved above the target for sticky chrome. |
| `behavior` | `ScrollBehavior` | `'smooth'` | Uses the tween for `'smooth'`; performs one write for `'instant'` or `'auto'`. |
| `adjustTargetY` | `(rawTargetY: number) => number` | Not set | Transforms the computed target when the caller knows about an additional layout adjustment. |
| `durationMs` | `number` | `320` | Smooth-animation duration in milliseconds. |

The effective top clearance is the larger of `headerOffset` and the target element's declared CSS `scroll-margin-top`. This makes the utility compatible with both caller-owned sticky-header knowledge and anchor-specific layout declarations.

### `getScrollableAncestor`

```typescript
getScrollableAncestor(el: HTMLElement): HTMLElement | null
```

Walks upward from `el.parentElement` and returns the nearest ancestor that is both:

1. Styled with `overflow-y: auto`, `scroll`, or `overlay`, and
2. Actually scrollable, as indicated by `scrollHeight > clientHeight`.

The function intentionally excludes `overflow-y: hidden` and `overflow-y: clip`. Such wrappers may constrain or round content without owning the scroll interaction; excluding them allows scrolling to bubble to the actual container or document.

The target element itself is not considered. If no qualifying ancestor exists, the function returns `null`, which means the document window is the effective scroller.

### `declaredScrollMarginTop`

```typescript
declaredScrollMarginTop(target: HTMLElement): number
```

Reads `target`'s computed `scroll-margin-top`, parses it as a number, and returns zero when the computed value is not finite. The function therefore safely handles missing declarations and non-pixel values that cannot be converted into a usable pixel offset.

### `scrollElementIntoView`

```typescript
scrollElementIntoView(
  target: HTMLElement | null | undefined,
  options?: ScrollElementIntoViewOptions,
): void
```

Scrolls `target` to the effective top position of its scrolling context. The function returns `void`; callers observe the result through the browser's scroll position rather than a promise or animation handle.

The function is safe to call with `null` or `undefined`, which supports direct use with refs whose element has not mounted yet.

## Scrolling Context Selection

The scroller is resolved once, before an animation begins. This prevents a request from switching between window and container coordinates during a layout transition.

```mermaid
flowchart TD
    Start["Target element"] --> Walk["Walk parent elements"]
    Walk --> Style["Read overflow-y"]
    Style --> Eligible{"Auto, scroll, or overlay?"}
    Eligible -->|"No"| Next["Continue to parent"]
    Next --> Walk
    Eligible -->|"Yes"| Capacity{"scrollHeight greater than clientHeight?"}
    Capacity -->|"No"| Next
    Capacity -->|"Yes"| UseAncestor["Use ancestor scrollTop"]
    Walk --> None["No qualifying ancestor"]
    None --> UseWindow["Use window scrollY and scrollTo"]
```

For a nested container, target geometry is calculated from the difference between the target's and container's bounding rectangles. For a document-scrolled page, geometry combines the target's viewport position with `window.scrollY`. This distinction is important for fixed-height application shells where the window itself may remain at zero scroll offset.

## Target Calculation

On every calculation, the utility performs the following steps:

1. Select the larger of `headerOffset` and `declaredScrollMarginTop(target)` as the top clearance.
2. Compute the target's raw scroll position in the selected scrolling context.
3. Apply `adjustTargetY`, when supplied.
4. Determine the current maximum reachable scroll position.
5. Clamp the adjusted value between zero and that live maximum.

For a nested container, the raw position is conceptually:

```text
container.scrollTop + targetOffsetWithinContainer - effectiveOffset
```

For the window, it is conceptually:

```text
targetViewportTop + window.scrollY - effectiveOffset
```

The maximum is also context-specific:

- Nested container: `scrollHeight - clientHeight`.
- Window: document `scrollHeight - window.innerHeight`.

The maximum is recomputed while a tween is running. If a drawer expands or content loads and increases the available scroll range, the animation can reach the newly available target instead of stopping at the old limit.

## Motion Behavior

### Smooth Requests

Smooth requests use an internal `requestAnimationFrame` loop. The loop writes an absolute scroll position immediately on each frame and uses an ease-out cubic interpolation:

```text
1 - (1 - t)^3
```

Unlike `window.scrollTo({ behavior: 'smooth' })`, this is not a browser-managed smooth-scroll operation. Each frame recomputes the destination and writes the current position directly. That design prevents scroll anchoring corrections, focus operations, or another layout update from permanently aborting the motion.

```mermaid
sequenceDiagram
    participant Caller
    participant Utility as Utils Scroll Into View
    participant Browser
    participant Scroller

    Caller->>Utility: Request smooth scroll
    Utility->>Utility: Resolve scroller and install gesture listeners
    Utility->>Browser: requestAnimationFrame
    Browser-->>Utility: Frame timestamp
    Utility->>Utility: Recompute target and clamp live maximum
    Utility->>Scroller: Write current scroll position
    Utility->>Browser: Schedule next frame
    Browser-->>Utility: User wheel or touch event
    Utility->>Utility: Cancel active frame and remove listeners
```

The first animation frame captures the current position as `startY`. Each subsequent frame calculates progress from elapsed time and interpolates between `startY` and the latest target. At completion, the utility performs one final exact write using a freshly computed target, then removes gesture listeners and clears the active animation handle.

### Instant And Automatic Requests

`behavior: 'instant'` and `behavior: 'auto'` bypass the tween. They calculate the destination once and perform one synchronous write. This is useful for deep-link landing and programmatic focus movement where animation is undesirable.

### Reduced Motion

When `matchMedia('(prefers-reduced-motion: reduce)')` reports a match, the utility uses the same one-write path regardless of the requested behavior. It still applies the correct scroller, sticky offset, CSS margin, caller adjustment, and live bounds.

## Cancellation Model

The module maintains two module-level values:

- `activeRaf`: the current animation-frame handle.
- `teardownActive`: a cleanup function for the current wheel and touch listeners.

Starting a new request first calls the internal cancellation routine. The previous frame is cancelled and its listeners are removed, so a later request always wins.

During smooth motion, `wheel` and `touchmove` events cancel the request immediately. These listeners are passive and are attached to `window`. Keyboard events are not treated as cancellation signals because callers may focus a text composer while the scroll is in progress; typing should not make the utility fight or terminate the user's movement unexpectedly.

## Data And Control Flow

```mermaid
flowchart LR
    Input["Target and options"] --> Guard["SSR or missing target guard"]
    Guard --> Context["Resolve window or ancestor"]
    Context --> Offset["Resolve header and CSS margin"]
    Offset --> Mode{"Instant, auto, or reduced motion?"}
    Mode -->|"Yes"| Once["Compute, clamp, and write once"]
    Mode -->|"No"| Cancel["Cancel prior request"]
    Cancel --> Listen["Listen for wheel and touch"]
    Listen --> Frame["Read current position"]
    Frame --> Recompute["Recompute target each frame"]
    Recompute --> Write["Write eased position"]
    Write --> Done{"Duration complete?"}
    Done -->|"No"| Frame
    Done -->|"Yes"| Final["Write exact final target and clean up"]
    Gesture["User gesture"] --> CancelCurrent["Cancel current request"]
    CancelCurrent --> Cleanup["Remove listeners"]
```

## Integration Guidance

### Choosing An Offset

Use `headerOffset` when the caller knows the sticky chrome that would cover the target. Use a value such as `96` only when that value is an established application layout contract. Prefer target-level `scroll-margin-top` when different sections require different clearance, because the utility automatically honors the larger value.

### Choosing A Behavior

- Use `'smooth'` for user-triggered navigation where continuity is helpful.
- Use `'instant'` for deep links, restoration, or a deliberate focus relocation.
- Use `'auto'` when the caller follows the platform's non-animated behavior contract.
- Do not manually branch on reduced-motion preferences; the utility already handles that preference.

### Handling Layout Shifts

The normal implementation recomputes geometry each frame and is appropriate for expanding drawers, asynchronous content, and reflowing lists. Supply `adjustTargetY` only when the caller has a known displacement that cannot yet be represented by the target's geometry. The callback receives the raw pixel target and must return the final pixel target.

```typescript
scrollElementIntoView(sectionElement, {
  headerOffset: 96,
  behavior: 'smooth',
  durationMs: 320,
  adjustTargetY: (rawTargetY) => rawTargetY - collapsingSiblingHeight,
});
```

### Ref And Lifecycle Safety

A caller may pass a nullable ref value directly:

```typescript
scrollElementIntoView(sectionRef.current, {
  headerOffset: 96,
});
```

No separate browser check is needed in the caller. The utility returns before accessing browser APIs when `window` is unavailable, making it safe to reference from code that can be evaluated during server rendering.

## Edge Cases And Guarantees

| Situation | Result |
| --- | --- |
| Target is `null` or `undefined` | No operation. |
| Code runs without `window` | No operation. |
| Target is inside a fixed-height scroll shell | The nearest real scroll container is driven. |
| Ancestor has `overflow-y: hidden` or `clip` | That ancestor is skipped. |
| Target declares larger `scroll-margin-top` than the caller offset | The target's CSS margin wins. |
| Document or container cannot scroll as far as requested | Destination is clamped to the current maximum. |
| Layout grows during animation | Geometry and maximum are recomputed on the next frame. |
| Another programmatic request starts | The earlier request is cancelled. |
| User wheels or touches during smooth motion | The request is cancelled so user intent wins. |
| Reduced-motion preference is enabled | The destination is written once without animation. |
| `scroll-margin-top` is unavailable or non-finite | It contributes zero pixels. |

## Maintenance Considerations

Changes to this module should preserve the distinction between a scroll container and an overflow wrapper. In particular, adding `hidden` or `clip` to the accepted overflow values would change which element owns scrolling in application shells.

Changes should also preserve the single-active-animation invariant. `activeRaf` and `teardownActive` must be updated together so a cancelled request cannot continue writing positions or leave global gesture listeners installed.

When modifying target calculation, test both coordinate systems: a document whose window scrolls and a fixed-height ancestor whose `scrollTop` scrolls. Layout-shift scenarios should verify that the destination is recomputed rather than captured only at animation start.

## Summary

Utils Scroll Into View is the canonical scroll coordinator for OpenFrame frontend surfaces. Its key design choices are scroller discovery, CSS-aware sticky offsets, per-frame target recomputation, instant writes during a self-driven tween, reduced-motion support, and explicit cancellation on replacement or user gesture. Together these behaviors provide consistent navigation inside both ordinary pages and nested application layouts.
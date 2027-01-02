# Scroll Into View

The Scroll Into View module provides the canonical browser-side helper for moving an element into view while accounting for sticky interface chrome, nested scroll containers, layout shifts, reduced-motion preferences, and user interruption. It is implemented by the OpenFrame Frontend Core library and consumed by applications in this repository through that library.

Source: [Scroll Into View implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/scroll-into-view.ts)

## Purpose And Scope

The module solves a deceptively difficult UI problem: moving a target element to the top of the visible scrolling region without allowing browser scroll anchoring, focus changes, asynchronous content, or a fixed application shell to make the result unreliable.

Its public surface has three responsibilities:

- `ScrollElementIntoViewOptions` defines the behavior and layout inputs for a scroll operation.
- `getScrollableAncestor` identifies the nearest usable element scroll container.
- `declaredScrollMarginTop` reads the target element's CSS-declared top scroll margin.
- `scrollElementIntoView` performs an instant jump or a self-driven smooth scroll. The function is present in the implementation and is the primary operational entry point, even though the supplied component inventory lists the three named core components above.

The implementation deliberately centralizes scrolling behavior so callers such as ticket drawers, hash navigation, document-tree navigation, delivery focus links, and sticky section navigation can share the same cancellation and layout-shift semantics.

## Module Architecture

The module is a small browser utility with four logical layers:

1. **Input layer** — accepts an element reference and optional header, behavior, adjustment, and duration settings.
2. **Scroller resolution layer** — chooses the nearest scrollable ancestor or falls back to the window.
3. **Geometry layer** — combines element geometry, the selected scroller's position, sticky-header offsets, CSS `scroll-margin-top`, caller adjustments, and the current maximum scroll range.
4. **Motion layer** — either writes the final position synchronously or drives a request-animation-frame tween that recalculates geometry on every frame.

```mermaid
flowchart TD
    Caller["UI caller"] --> Entry["scrollElementIntoView"]
    Entry --> Resolve["getScrollableAncestor"]
    Resolve -->|"Scrollable ancestor found"| Container["Element scroll container"]
    Resolve -->|"No ancestor"| Window["Window and document scroller"]
    Entry --> Margin["declaredScrollMarginTop"]
    Margin --> Geometry["Live target geometry"]
    Container --> Geometry
    Window --> Geometry
    Geometry --> Decision{{"Reduced motion or instant behavior?"}}
    Decision -->|"Yes"| Immediate["Synchronous scroll write"]
    Decision -->|"No"| Tween["requestAnimationFrame tween"]
    Tween --> Geometry
    Tween --> Gesture["Wheel or touch interruption"]
    Gesture --> Cancel["Cancel active operation"]
```

## Public API

### Scroll Element Into View Options

`ScrollElementIntoViewOptions` supports the following options:

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `headerOffset` | `number` | `0` | Pixels subtracted from the computed target so the element appears below sticky chrome. A common hub-header value is `96`. |
| `behavior` | `ScrollBehavior` | `'smooth'` | `'smooth'` starts the self-driven tween. `'instant'` and `'auto'` perform one synchronous write. |
| `adjustTargetY` | `(rawTargetY: number) => number` | Not set | Allows a caller to adjust the calculated pixel position when it knows about a layout change that geometry does not yet fully express. |
| `durationMs` | `number` | `320` | Duration of the smooth tween in milliseconds. It has no effect on instant behavior. |

The target element itself may also specify CSS `scroll-margin-top`. The larger of `headerOffset` and the declared margin is used, so a page-specific sticky layout can override the basic header floor without requiring every caller to know the page structure.

### Get Scrollable Ancestor

`getScrollableAncestor(el)` walks through the target's parents and returns the first element that meets both conditions:

- Its computed `overflow-y` is `auto`, `scroll`, or `overlay`.
- Its `scrollHeight` is greater than its `clientHeight`.

If no such ancestor exists, it returns `null`, indicating that the window/document should be scrolled.

The function intentionally excludes `hidden` and `clip`. Those values can describe wrappers that constrain or mask content without being the intended scrolling surface. Excluding them allows scrolling to bubble to the actual page or application-shell container.

### Declared Scroll Margin Top

`declaredScrollMarginTop(target)` parses the target's computed `scroll-margin-top` value as a number. Non-finite values are treated as `0`.

This keeps programmatic scrolling consistent with native anchor behavior: an element that declares additional top clearance receives that clearance whether it is reached through a hash link or through this helper.

### Scroll Element Into View

`scrollElementIntoView(target, options)` is SSR-safe and accepts a nullable target. It returns without doing anything when:

- The code is running without a `window`, or
- The target is `null` or `undefined`.

Callers can therefore pass a ref value directly without defensive branching in the caller.

## Scroller Selection

The helper resolves the scrolling surface once, before an operation begins. A fixed-height application shell can therefore scroll its own content even when the browser window remains at the top of the document.

```mermaid
flowchart LR
    Target["Target element"] --> Parent["Walk parent elements"]
    Parent --> Check["Check overflow-y and scroll height"]
    Check -->|"auto, scroll, or overlay and content overflows"| Ancestor["Use ancestor scrollTop"]
    Check -->|"No match"| Document["Use window scrollY and scrollTo"]
    Hidden["hidden or clip wrapper"] --> Parent
```

For an element container, the module reads and writes `container.scrollTop`. For a document scroll, it reads `window.scrollY` and writes with `window.scrollTo(0, y)`. This distinction is important for shells whose `<main>` region owns scrolling rather than the document.

## Target Computation

The target is computed by `computeTarget` and is intentionally recomputed on every animation frame.

For a window-scrolled page, the raw target is conceptually:

```text
Target top in viewport + current window scroll position - effective top offset
```

For an element-scrolled container, the raw target is conceptually:

```text
Current container scroll position + target position relative to container - effective top offset
```

The effective top offset is:

```text
max(headerOffset, declaredScrollMarginTop(target))
```

After the optional `adjustTargetY` callback runs, the value is clamped to the live scroll range. The lower bound is zero, and the upper bound is the current document or container maximum. Recomputing both geometry and maximum scroll range allows the operation to follow a target while a drawer expands, an image loads, or another component changes the layout.

```mermaid
flowchart TD
    Start["Begin target calculation"] --> Offset["Choose larger header offset or CSS margin"]
    Offset --> Position["Read target and scroller geometry"]
    Position --> Raw["Build raw target Y"]
    Raw --> Adjust{{"Adjustment callback supplied?"}}
    Adjust -->|"Yes"| Apply["Apply adjustTargetY"]
    Adjust -->|"No"| Clamp["Clamp to live scroll range"]
    Apply --> Clamp
    Clamp --> Result["Return final target Y"]
```

## Motion And Cancellation

### Active Operation Ownership

The module maintains one module-level animation handle and one teardown callback. Starting a new operation first cancels the previous operation. This prevents competing callers from independently driving the same page or shell scroller.

Cancellation clears the pending animation frame and removes the wheel and touch listeners associated with the active operation.

### Instant Behavior

The operation uses one synchronous write when any of the following is true:

- `behavior` is `'instant'`.
- `behavior` is `'auto'`.
- The user has enabled `prefers-reduced-motion: reduce`.

This path avoids an animation race and provides an accessibility-respecting fallback for users who prefer less motion.

### Smooth Behavior

The default smooth path is a self-driven tween rather than native CSSOM smooth scrolling:

1. Register passive `wheel` and `touchmove` listeners.
2. Schedule the first animation frame.
3. Capture the current scroll position as the start position.
4. Recompute the destination for the current frame.
5. Interpolate with an ease-out cubic curve.
6. Write the position directly to the selected scroller.
7. Schedule another frame until the duration completes.
8. Perform one final exact write using freshly computed geometry.
9. Remove the gesture listeners and clear the active animation state.

The tween uses instant per-frame writes. There is no browser-managed native smooth-scroll operation for scroll anchoring or focus changes to abort. Any correction made between frames is overwritten by the next frame.

```mermaid
sequenceDiagram
    participant Caller
    participant Helper as Scroll Helper
    participant Scroller
    participant Browser
    participant User
    Caller->>Helper: Request smooth scroll
    Helper->>Helper: Cancel prior operation
    Helper->>Browser: Register wheel and touch listeners
    Helper->>Browser: Schedule animation frame
    Browser->>Helper: Frame timestamp
    Helper->>Scroller: Read current position
    Helper->>Helper: Recompute geometry and live target
    Helper->>Scroller: Write eased position
    Browser->>Helper: Schedule next frame
    User-->>Browser: Wheel or touch gesture
    Browser->>Helper: Invoke gesture listener
    Helper->>Helper: Cancel active operation and teardown
```

### User Intent

Only genuine scroll gestures cancel a smooth operation. The helper listens for `wheel` and `touchmove`, but not `keydown`. This distinction prevents an unrelated keyboard action, such as typing into an automatically focused ticket composer, from interrupting a programmatic scroll.

## Why Native Smooth Scrolling Is Not Used

Native `window.scrollTo({ behavior: 'smooth' })` can be aborted by another synchronous scroll correction. In the UI scenarios this module targets, corrections can occur when:

- Scroll anchoring reacts to content inserted or removed near the target.
- A collapsible drawer expands or contracts.
- An asynchronous image changes layout.
- A second programmatic scroll runs on the same frame.
- Focus changes without `preventScroll`.

The browser can turn those corrections into an abrupt jump. The self-driven tween avoids relying on an in-flight native smooth-scroll state and reasserts the intended position on each frame. Recomputing the target also prevents the animation from ending at a stale pixel coordinate.

## End-To-End Process

```mermaid
flowchart TD
    Request["Caller supplies target and options"] --> Guard["SSR or null-target guard"]
    Guard -->|"Unavailable"| Noop["No operation"]
    Guard -->|"Available"| Select["Resolve window or ancestor scroller"]
    Select --> CancelPrevious["Cancel previous animation"]
    CancelPrevious --> Reduced{{"Reduced motion or non-smooth behavior?"}}
    Reduced -->|"Yes"| WriteOnce["Compute and write final target"]
    Reduced -->|"No"| Listen["Listen for wheel and touch"]
    Listen --> Frame["Run animation frame"]
    Frame --> Recompute["Recompute target and max range"]
    Recompute --> WriteFrame["Write eased position"]
    WriteFrame --> Finished{{"Duration complete?"}}
    Finished -->|"No"| Frame
    Finished -->|"Yes"| FinalWrite["Write exact final target"]
    FinalWrite --> Cleanup["Remove listeners and clear state"]
    Listen -->|"User gesture"| Cleanup
```

## Integration Guidance

### Choosing The Header Offset

Use `headerOffset` when the caller knows the minimum clearance required by shared sticky chrome. The target's CSS `scroll-margin-top` should express additional page-specific clearance, such as a second sticky navigation bar. The helper uses whichever value is larger.

### Choosing Behavior

- Use the default smooth behavior for deliberate navigation where a visual transition is useful.
- Use `'instant'` or `'auto'` for deep-link landing, programmatic focus moves, or other cases where the destination must be established synchronously.
- Let `prefers-reduced-motion` select the instant path automatically rather than overriding that preference in a caller.

### Using Target Adjustments

Use `adjustTargetY` only when the caller has layout knowledge that cannot yet be represented by the target's measured geometry. The callback receives the raw computed target and must return the final pixel target. The returned value is still clamped to the live scroll range.

### Nested Application Shells

Do not assume the window is the scroller. The helper automatically supports a fixed-height shell with an overflowing content region. This is especially important for layouts where the document itself does not move while the main application region does.

## Operational Invariants

The implementation preserves these invariants:

- At most one helper-driven scroll animation is active at a time.
- A new request supersedes an older request.
- A user wheel or touch gesture takes control immediately.
- Layout changes are reflected because geometry is recalculated per frame.
- The destination never exceeds the current reachable scroll range.
- CSS `scroll-margin-top` is honored consistently with native anchor navigation.
- Reduced-motion users receive an immediate jump.
- Server-side rendering and missing refs are safe no-ops.
- `hidden` and `clip` wrappers are not mistaken for scrolling surfaces.

## Testing And Troubleshooting Considerations

When diagnosing a scroll issue, verify the following in order:

1. **Target existence** — confirm that the ref resolves to an `HTMLElement` when the call occurs.
2. **Scroller ownership** — inspect ancestors for `overflow-y` and confirm which element has the changing `scrollTop`.
3. **Overflow capacity** — the selected ancestor must have `scrollHeight > clientHeight`.
4. **Sticky clearance** — compare `headerOffset` with the target's computed `scroll-margin-top`.
5. **Layout timing** — if a drawer or asynchronous content is still changing position, allow the smooth path to recompute it or provide a narrowly scoped `adjustTargetY` callback.
6. **User interruption** — wheel and touch events intentionally cancel the animation.
7. **Reduced motion** — a configured operating-system preference intentionally bypasses the tween.

A wrapper with `overflow: clip` or `overflow: hidden` may be visually involved but will not be selected as the scrolling ancestor by design. Inspect the next real scroll container instead.

## Dependency And Ownership Context

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. OpenFrame OSS Frontend consumes that artifact through the pinned package URL recorded for the application. The implementation source and its public behavior therefore belong to the library, while application callers inherit the shared behavior at runtime.

This module has no network, storage, or application-state dependency. Its runtime dependencies are browser primitives: computed styles, element geometry, scroll positions, `requestAnimationFrame`, `matchMedia`, and passive input-event listeners.

## Summary

Scroll Into View is the shared, layout-aware scrolling primitive for OpenFrame interfaces. It chooses the correct scrolling surface, honors sticky layout declarations, survives reflow by recalculating its destination, avoids native smooth-scroll cancellation, respects reduced motion, and yields immediately to user intent. Keeping these behaviors in one library utility prevents subtly different navigation paths from developing incompatible scrolling behavior.

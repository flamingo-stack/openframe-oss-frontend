# Hooks Ui Use Autoplay

The Hooks Ui Use Autoplay module provides a React hook for safely controlling UI that moves without direct user commands, such as looping demonstrations and auto-advancing carousels. It centralizes the conditions under which autoplay is allowed and exposes event handlers that let a visitor hold the moving surface still without requiring a separate pause control.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by this application. The source file is [use-autoplay.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-autoplay.ts).

## Purpose and Scope

Hooks Ui Use Autoplay addresses four concerns that otherwise tend to be implemented inconsistently by individual components:

- Starts motion only when the moving element is on screen.
- Stops motion while the browser tab is hidden or a visitor is actively holding the element.
- Prevents autoplay when the visitor prefers reduced motion or while that preference is still being resolved.
- Cleans up press and focus tracking so a temporary hold cannot leave the component permanently stopped.

The module does not render controls, manage a timer, advance a carousel, or decide which item should be selected. The consuming component owns those responsibilities and uses the hook's `playing` value to drive its animation or autoplay scheduler.

## Architecture Overview

The hook is a small coordination layer around three external signals and two kinds of local interaction state. Its only direct dependency is the reduced-motion preference hook from the same frontend-core library.

```mermaid
flowchart TD
    Caller["Carousel or looping surface"] --> Hook["useAutoplay(onScreen)"]
    Hook --> View["onScreen input"]
    Hook --> Tab["Document visibility store"]
    Hook --> Motion["Reduced-motion preference"]
    Hook --> Press["Pointer hold tracking"]
    Hook --> Keyboard["Keyboard-focus tracking"]
    Hook --> Result["playing, held, release, holdProps"]
    Result --> Caller
```

### Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `useAutoplay` | Combines visibility, motion preference, and visitor interaction into an autoplay decision. |
| `usePrefersReducedMotionState` | Supplies the system reduced-motion state used to permit or deny motion. |
| `subscribeToTab` | Observes document visibility changes and window restoration from the back/forward cache. |
| `holdProps` | Captures the host element and begins pointer or keyboard holds. |
| `release` | Explicitly clears every hold when the visitor chooses an item, step, or arrow. |
| Consumer | Applies `holdProps` to the moving element and uses `playing` to control its own motion. |

## Public API

### `useAutoplay`

```typescript
useAutoplay(onScreen: boolean): UseAutoplayResult
```

The `onScreen` argument should represent whether the moving surface is currently visible in the viewport. The caller is expected to obtain it from its own visibility or intersection-observer logic.

The returned `UseAutoplayResult` has the following shape:

| Member | Type | Meaning |
| --- | --- | --- |
| `playing` | `boolean` | `true` only when autoplay is permitted. |
| `held` | `boolean` | `true` while a pointer press or keyboard-originated focus is holding the surface still. |
| `holdProps` | `AutoplayHoldProps` | `onPointerDown` and `onFocus` handlers to spread on the moving element's outer element. |
| `release` | `() => void` | Clears pointer and keyboard holds immediately. |
| `reducedMotion` | `boolean` | `true` when the resolved system preference requests reduced motion. |

### `AutoplayHoldProps`

```typescript
interface AutoplayHoldProps {
  onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onFocus: (event: FocusEvent<HTMLElement>) => void;
}
```

The handlers are deliberately attached to the surface rather than to a separate pause button. This lets the visitor stop the moving content directly and keeps the interaction available to pointer and keyboard users.

## Autoplay Decision Model

Autoplay is enabled only when all four conditions are satisfied:

1. The caller reports that the surface is on screen.
2. The document is visible.
3. No pointer or keyboard hold is active.
4. The resolved motion preference explicitly allows motion.

The equivalent logical expression is:

```typescript
playing = onScreen && !held && !tabHidden && reducedState === false
```

The hook intentionally does not treat an unresolved reduced-motion preference as permission to animate. During server rendering and before the client preference is known, autoplay remains disabled.

```mermaid
flowchart TD
    Start["Evaluate autoplay"] --> Screen{"On screen?"}
    Screen -->|"No"| Stop["playing = false"]
    Screen -->|"Yes"| Visible{"Tab visible?"}
    Visible -->|"No"| Stop
    Visible -->|"Yes"| HeldCheck{"Visitor holding?"}
    HeldCheck -->|"Yes"| Stop
    HeldCheck -->|"No"| MotionCheck{"Reduced motion resolved and off?"}
    MotionCheck -->|"No"| Stop
    MotionCheck -->|"Yes"| Play["playing = true"]
```

## Interaction Model

### Pointer Holds

`onPointerDown` records the event's current target as the host and sets the pressed state immediately. It then listens on `window`, rather than only on the host, for every supported way a press can finish:

- `pointerup`
- `pointercancel`
- `mouseup`
- `touchend`
- `dragend`
- `blur`

The listeners share an `AbortController`. The first release clears the pressed state and aborts all related listeners. A supplementary `pointermove` listener releases the hold when the event reports `buttons === 0`. This covers cases where the browser takes over a drag or does not deliver the expected pointer-up event.

Because release listeners are attached to `window`, a visitor can press the surface, move outside it, and release elsewhere without leaving autoplay stuck.

### Keyboard Holds

`onFocus` records the focused element's current target as the host. It starts a keyboard hold only when the focus event's target matches `:focus-visible`. This distinguishes keyboard-originated focus from a pointer click on a control.

The focus hold remains active while all of the following are true:

- The focus entered through the keyboard path.
- The host remains connected to the document.
- The active element is inside the host.
- A pointer has not subsequently been used.

The keyboard subscription watches document focus, pointer, and visibility events, plus window focus and blur. Pointer activity clears the keyboard-origin flag, preventing a clicked control from being misclassified as keyboard navigation later.

### Explicit Choice Release

A consuming carousel or stepper should call `release` when a visitor chooses an item, tab, step, or arrow inside the moving surface. A choice means “continue from this selection,” so it must not depend on a later pointer-up or focus-out event.

`release` clears the keyboard flag, clears the pressed state, and increments an internal release counter. The counter causes the external-store-backed keyboard state to be read again after the hold is cleared.

### What Does Not Create a Hold

The implementation intentionally excludes several signals:

- Hover does not pause autoplay because simply watching a surface with the pointer over it would make the surface appear stuck.
- Wheel events do not pause autoplay because scrolling past the surface is not an intentional hold.
- Passing touch input does not create a lasting hold; the browser normally cancels the press when the gesture becomes a page scroll.
- Focus without a visible keyboard focus ring does not create a keyboard hold.

## State and Event Lifecycle

```mermaid
sequenceDiagram
    participant Visitor
    participant Surface
    participant Hook
    participant Window
    participant Document
    Visitor->>Surface: Press or focus the moving surface
    Surface->>Hook: Invoke holdProps handler
    Hook->>Hook: Set pressed or keyboard-origin state
    Hook->>Window: Register release listeners
    Hook->>Document: Observe focus and pointer changes
    Hook-->>Surface: held = true, playing = false
    Visitor->>Window: Release, cancel, drag end, or move with no buttons
    Window->>Hook: Deliver release signal
    Hook->>Hook: Clear hold and abort listeners
    Hook-->>Surface: held = false
    Visitor->>Surface: Choose a tab, step, or arrow
    Surface->>Hook: Call release()
    Hook-->>Surface: Re-read state and resume eligibility
```

### Lifecycle States

| State | Condition | Result |
| --- | --- | --- |
| Inactive | Off screen, hidden tab, unresolved preference, or reduced motion enabled | `playing` is `false`. |
| Eligible | On screen, visible tab, motion allowed, and no hold | `playing` is `true`. |
| Pointer held | A press is active | `held` is `true`; autoplay stops. |
| Keyboard held | Keyboard-origin focus is inside the host | `held` is `true`; autoplay stops. |
| Released | A release event or explicit `release` occurs | The applicable hold is cleared and autoplay may become eligible again. |

## Visibility and Reduced-Motion Handling

### Browser Tab Visibility

The hook uses `useSyncExternalStore` to read `document.visibilityState` directly. It subscribes to `visibilitychange` on the document and `pageshow` on the window. The `pageshow` subscription matters when a page returns from the browser's back/forward cache.

Tab visibility is not copied into React state. This avoids maintaining a second representation of browser-owned state and lets React re-read the document value whenever the external store reports a change.

### Reduced Motion

The reduced-motion state comes from `usePrefersReducedMotionState`. The hook distinguishes three practical conditions:

- Preference resolved to reduced motion: autoplay is denied and `reducedMotion` is `true`.
- Preference resolved to normal motion: autoplay may be enabled if the other conditions hold.
- Preference unresolved: autoplay remains denied and `reducedMotion` is `false` until the preference resolves.

This conservative default avoids starting motion before the application knows whether the visitor has requested less motion.

## Integration Pattern

A consuming component should attach the returned handlers to the element whose movement is being controlled and use `playing` as the input to its own autoplay mechanism.

```tsx
const autoplay = useAutoplay(onScreen);

return (
  <section {...autoplay.holdProps} aria-label="Product demonstration">
    <Carousel playing={autoplay.playing} onSelectionChange={autoplay.release} />
  </section>
);
```

The example shows the intended responsibilities:

- The outer surface receives `holdProps`.
- The carousel decides how to start, stop, or advance its motion from `playing`.
- A selection change calls `release` so the new selection can play immediately.
- The hook does not require a ref from the caller; it learns the host from the first pointer or focus event.

When using a component that does not forward event handlers to its outer element, place the handlers on a wrapper that contains the moving content. The wrapper must remain connected and contain the interactive element that receives keyboard focus.

## Accessibility and Behavioral Guarantees

Hooks Ui Use Autoplay is designed for content that can move for longer than a brief transition. Its behavior supports the following guarantees:

- A visitor can stop motion directly by pressing the moving surface.
- Keyboard users can stop motion when focus enters the surface through keyboard navigation.
- A hold ends when the visitor releases or moves on, even if the release occurs outside the surface.
- Autoplay is disabled for reduced-motion users.
- Autoplay pauses while the document is not visible, avoiding unnecessary background activity.
- There is no permanently hidden pause state: holds are temporary and explicit choices can resume eligibility.

The hook does not itself provide a visible pause button. A product surface that needs an always-visible control should add that control separately while continuing to use `playing` as the shared autoplay decision.

## Testing and Troubleshooting Guidance

When testing a consumer of the hook, verify the following scenarios:

1. The surface does not autoplay while `onScreen` is false.
2. The surface pauses when the document becomes hidden and can resume after `visibilitychange` or `pageshow`.
3. A pointer press pauses motion and a release outside the surface resumes eligibility.
4. A canceled pointer, native drag, window blur, and pointer movement with no buttons each clear the hold.
5. Keyboard focus inside the surface pauses motion only when focus arrived through the keyboard path.
6. Pointer use after keyboard focus clears the keyboard hold classification.
7. Calling `release` immediately clears both pointer and keyboard holds.
8. Reduced-motion preference disables autoplay, and autoplay stays disabled while that preference is unresolved.
9. The host being removed from the document does not leave the keyboard hold active.

If autoplay appears stuck, inspect whether the consumer calls `release` after an internal selection, whether the moving element is replaced before its release signal arrives, and whether the consumer is applying `holdProps` to the intended outer element. If autoplay starts too early, confirm that the consumer is passing a reliable viewport signal and that reduced-motion resolution is not being bypassed.

## Dependency and Ownership Notes

The application consumes Hooks Ui Use Autoplay from `@flamingo-stack/openframe-frontend-core`, pinned in this repository to the package preview version recorded by the repository ecosystem metadata. The implementation and its reduced-motion dependency therefore evolve with the upstream OpenFrame frontend library rather than with application-local autoplay code.

The source file is maintained in the OpenFrame OSS Library:

- [Autoplay hook source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-autoplay.ts)

For changes to autoplay semantics, preserve the separation between eligibility (`playing`), interaction state (`held`), and explicit consumer choice (`release`). Changes that add hover, wheel, or inferred focus behavior can make moving content difficult to control or inaccessible to visitors who are trying to read it.

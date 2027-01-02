# Ui Autoplay Hooks

The Ui Autoplay Hooks module provides the `useAutoplay` React hook used by OpenFrame frontend applications to coordinate motion that advances without direct user input. It centralizes visibility, reduced-motion, viewport, pointer, keyboard-focus, and optional hover behavior so carousels, story stages, demos, and similar moving interfaces can start and stop consistently.

The implementation is supplied by the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core`. This repository consumes that artifact at version `0.0.1124` from the configured package preview URL. The source implementation is available in [use-autoplay.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-autoplay.ts).

## Purpose and Scope

Ui Autoplay Hooks answers one operational question for a moving UI element: **may it play automatically right now?** The hook returns `playing`, which is true only when all required conditions are satisfied:

- The caller reports that the element is on screen.
- The browser tab is visible.
- The visitor is not holding the element.
- The operating-system motion preference is known and does not request reduced motion.

The hook does not render controls or implement animation. The caller owns the timer, transition, carousel, story stage, or demo player and uses `playing` to decide whether that behavior should advance.

## Architecture Overview

The module is a small policy layer over browser state and React state. It consumes the reduced-motion hook from the same library, observes document and window lifecycle events, and exposes event handlers that the caller spreads onto the moving element.

```mermaid
flowchart LR
    Caller["Moving UI Caller"] --> Hook["useAutoplay"]
    Hook --> Viewport["onScreen Input"]
    Hook --> Motion["Reduced Motion State"]
    Hook --> Tab["Document Visibility"]
    Hook --> Pointer["Pointer Hold Events"]
    Hook --> Focus["Keyboard Focus Events"]
    Hook --> Hover["Optional Mouse Hover"]
    Hook --> Result["Autoplay Result"]
    Result --> Playing["playing"]
    Result --> Held["held"]
    Result --> Props["holdProps"]
    Result --> Release["release"]
```

### Runtime Ownership

The implementation belongs to the OpenFrame OSS Library, while the OpenFrame OSS Frontend application supplies the consuming UI. This distinction matters when debugging behavior: the application decides what `onScreen` means and how `playing` affects animation, whereas the shared hook owns the hold and browser-lifecycle policy.

```mermaid
flowchart TD
    App["OpenFrame Frontend Application"] -->|"calls hook"| Library["OpenFrame OSS Library"]
    Library -->|"exports"| Hook["useAutoplay"]
    Hook -->|"returns policy"| App
    App -->|"uses playing"| Animation["Carousel, Demo, or Story Animation"]
    App -->|"spreads holdProps"| Element["Moving Element"]
    Element -->|"sends browser events"| Hook
```

## Public API

### `useAutoplay`

```typescript
useAutoplay(
  onScreen: boolean,
  options?: UseAutoplayOptions,
): UseAutoplayResult
```

`onScreen` is supplied by the caller, typically from an intersection or viewport hook. The autoplay hook does not perform intersection detection itself.

The optional `holdOnHover` setting defaults to `false`. Set it to `true` when the moving content is intended to be read at the visitor's pace, such as a stage of stories whose text would otherwise change under the pointer. It remains disabled by default because stopping a watch-oriented demo merely because the pointer rests over it can make the demo appear stuck.

### `UseAutoplayOptions`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `holdOnHover` | `boolean` | `false` | Holds autoplay while a mouse pointer rests on the moving element. Touch pointers do not create a hover hold. |

### `UseAutoplayResult`

| Property | Type | Description |
| --- | --- | --- |
| `playing` | `boolean` | True only when the element may move automatically. |
| `held` | `boolean` | True while a pointer press, qualifying keyboard focus, or optional mouse hover holds the element. |
| `holdProps` | `AutoplayHoldProps` | Event handlers to spread onto the moving element. |
| `release` | `() => void` | Clears all active holds and causes the keyboard subscription to re-evaluate. Use it when the visitor explicitly chooses a tab, step, arrow, or similar item inside the moving element. |
| `reducedMotion` | `boolean` | True once the system preference is known to request reduced motion. It is false while the preference is either not reduced or still unresolved. |

### `AutoplayHoldProps`

| Property | Type | Availability | Description |
| --- | --- | --- | --- |
| `onPointerDown` | React pointer handler | Always | Starts a press hold and installs window-level release listeners. |
| `onFocus` | React focus handler | Always | Records keyboard-origin focus when the focused target matches `:focus-visible`. |
| `onPointerEnter` | React pointer handler | With `holdOnHover` | Starts a hover hold for a mouse pointer. |
| `onPointerLeave` | React pointer handler | With `holdOnHover` | Ends the hover hold. |

## Autoplay Decision Model

`playing` is a conjunction of independent facts. A false result from any fact prevents automatic motion.

```mermaid
flowchart TD
    Start["Evaluate Autoplay"] --> Screen{{"On Screen?"}}
    Screen -->|"No"| Stop["playing = false"]
    Screen -->|"Yes"| Visible{{"Tab Visible?"}}
    Visible -->|"No"| Stop
    Visible -->|"Yes"| HeldCheck{{"Visitor Holding?"}}
    HeldCheck -->|"Yes"| Stop
    HeldCheck -->|"No"| MotionKnown{{"Reduced Motion?"}}
    MotionKnown -->|"Yes"| Stop
    MotionKnown -->|"No"| MotionAllowed{{"Preference Known and Motion Allowed?"}}
    MotionAllowed -->|"No"| Stop
    MotionAllowed -->|"Yes"| Play["playing = true"]
```

The implementation intentionally treats an unresolved motion preference as not playable. This avoids starting motion before the accessibility preference has been determined.

## Hold Behavior

A hold is local to the moving element but some release signals must be observed outside it. The hook stores the element that first receives a pointer-down or qualifying focus event in an internal reference. This lets it determine whether the active document focus remains inside the element without requiring the caller to thread a DOM ref through the API.

### Pointer Presses

`onPointerDown` marks the element as pressed and registers release listeners on `window`. The release set includes `pointerup`, `pointercancel`, `mouseup`, `touchend`, `dragend`, and `blur`.

The broad event set handles ordinary clicks, canceled touches, mouse compatibility events, native dragging, and loss of window focus. A `pointermove` fallback also releases the hold when the event reports `buttons === 0`, covering browsers or interaction paths that do not deliver the expected terminal event.

The listeners share an `AbortController`. Once any release event occurs, the hook clears the pressed state and aborts the remaining listeners together.

### Keyboard Focus

The hook holds autoplay only when focus arrives through keyboard-style focus behavior. It checks `:focus-visible` at the time of the focus event and records that keyboard-origin state separately from the browser's later focus styling.

The hold remains active while the document's active element is contained by the stored host element. It ends when focus leaves the element or when pointer activity occurs. This prevents a mouse click followed by a later keyboard action from being misclassified as a keyboard-origin hold.

### Optional Mouse Hover

When `holdOnHover` is enabled, `onPointerEnter` sets the hover state only for a pointer whose `pointerType` is `mouse`. `onPointerLeave` clears it. Touch and pen input do not create a hover hold because those interaction types cannot reliably report leaving the element in the same way.

### Explicit Release

The `release` callback is for an intentional choice made inside the moving element, such as selecting a tab, story step, or navigation arrow. It clears the pressed flag, resets keyboard-origin focus tracking, and bumps an internal release revision so the external keyboard store is read again.

This explicit action is different from the end of a press or a focus transition: it means the visitor chose a new position and autoplay should be allowed to continue from that position.

## Event and State Flow

```mermaid
sequenceDiagram
    participant Visitor
    participant Element as Moving Element
    participant Hook as useAutoplay
    participant Window as Browser Window
    participant Timer as Animation Consumer
    Visitor->>Element: pointerdown or keyboard focus
    Element->>Hook: holdProps handler
    Hook->>Hook: set pressed or keyboard hold
    Hook-->>Timer: playing becomes false
    Visitor->>Window: release, cancel, dragend, blur, or pointer move
    Window->>Hook: release signal
    Hook->>Hook: clear hold and listeners
    Hook-->>Timer: playing may become true
    Visitor->>Element: choose tab, step, or arrow
    Element->>Hook: release()
    Hook->>Hook: clear every hold
    Hook-->>Timer: resume from selected position
```

## Browser Lifecycle Integration

### Tab Visibility and Back-Forward Cache

Tab state is read directly from `document.visibilityState`. The hook subscribes to `visibilitychange` on the document and `pageshow` on the window, including pages restored from the browser back-forward cache.

The subscription uses `useSyncExternalStore`, which keeps browser-owned external state out of ordinary React state and supplies a server snapshot that reports the tab as visible during server rendering. The browser value is re-read when the subscribed events fire.

### Reduced Motion

The hook delegates motion-preference detection to `usePrefersReducedMotionState`. The returned `reducedMotion` flag is true only when the preference is known to request reduced motion. `playing` remains false while the preference is unresolved, and it remains false when reduced motion is enabled.

### Subscription Cleanup

All event subscriptions use abortable listeners or explicit cleanup functions. React removes document and window subscriptions when the hook unmounts. Per-press listeners are grouped under a dedicated abort controller and are removed as soon as the press ends.

## Component Interaction

```mermaid
flowchart TD
    Input["Caller onScreen"] --> Policy["Autoplay Policy"]
    MotionPref["usePrefersReducedMotionState"] --> Policy
    Visibility["visibilitychange and pageshow"] --> TabStore["Tab External Store"]
    TabStore --> Policy
    Pointer["Pointer Handlers"] --> HoldState["Pressed or Hovered State"]
    FocusEvents["Focus and Pointer Document Events"] --> FocusStore["Keyboard Focus External Store"]
    HoldState --> Policy
    FocusStore --> Policy
    Policy --> Output["UseAutoplayResult"]
    Output --> Consumer["Animation Consumer"]
    Output --> MovingElement["Moving Element via holdProps"]
```

## Integration Pattern

A caller should pass its visibility result to `useAutoplay`, spread `holdProps` onto the outer element whose content moves, and use `playing` to gate automatic advancement. An explicit navigation handler should call `release` after applying the visitor's selection.

```tsx
const autoplay = useAutoplay(onScreen, { holdOnHover: true });

return (
  <section {...autoplay.holdProps}>
    <StoryStage playing={autoplay.playing} />
    <button onClick={() => { selectStep(previousStep); autoplay.release(); }}>
      Previous
    </button>
  </section>
);
```

The example illustrates the contract rather than a required component structure. The outer element should be the element that contains the moving content and the interactive controls whose focus or pointer activity must pause it.

## Accessibility and Interaction Guarantees

Ui Autoplay Hooks is designed around the following guarantees:

- Motion does not start when reduced motion is requested.
- Motion does not start before the reduced-motion preference is known.
- A visitor can stop motion directly by pressing on the moving content.
- A keyboard visitor can stop motion while keyboard focus is inside the moving content.
- A mouse hover hold is opt-in rather than an unexpected default.
- A press that leaves the element still ends through window-level release events.
- Native dragging is handled through `dragend` rather than relying only on `pointerup`.
- Scrolling past the element is not treated as a hold by itself.
- An explicit selection can always clear an existing hold and resume from the chosen position.
- There is no separate pause button that could leave the component permanently stopped without a visible restart path.

These behaviors support the requirement that content moving for more than five seconds have a way for the visitor to stop it, while avoiding a permanent paused state caused by an interaction event that was never reported.

## Failure Modes and Diagnostics

| Symptom | Likely cause | Diagnostic direction |
| --- | --- | --- |
| Motion never starts | `onScreen` is false, reduced motion is enabled, or the preference has not resolved | Inspect all four `playing` inputs rather than only the animation component. |
| Motion stops while the pointer rests over a demo | `holdOnHover` was enabled for watch-oriented content | Disable the option unless the content must be read at the visitor's pace. |
| Motion remains stopped after a drag | The consuming element did not receive `holdProps`, or the browser did not emit a terminal event covered by the release fallback | Verify the handlers are spread on the actual moving element and inspect pointer movement events. |
| Keyboard navigation does not pause motion | Focus did not arrive with `:focus-visible`, or the focused control is outside the element receiving `holdProps` | Move the handlers to the containing moving element and test with keyboard-only navigation. |
| The page pauses while scrolling past content | The caller added a separate wheel or touch hold policy | Keep scroll behavior separate; this hook does not treat wheel events or passing touch as holds. |
| A selected step does not resume | The selection path did not call `release` | Call `release` after applying the intentional selection. |

## Testing Considerations

Tests for consumers should verify the policy boundary rather than duplicate the hook's internal event implementation:

1. Automatic motion advances when the element is on screen, the tab is visible, motion is allowed, and no hold is active.
2. Motion stops when `onScreen` becomes false.
3. Motion stops when the document becomes hidden and can resume after visibility returns.
4. Motion remains stopped for reduced-motion users.
5. Pointer down pauses, and each relevant release path resumes motion.
6. Keyboard-origin focus pauses until focus leaves or pointer interaction takes over.
7. Hover pauses only when `holdOnHover` is enabled and the pointer is a mouse.
8. Explicit `release` clears all active hold types.
9. Unmounting removes browser listeners and does not update state afterward.

The application should also test its own animation consumer to ensure it treats `playing` as a gate rather than maintaining a second, conflicting autoplay policy.

## Dependency and Delivery Context

The hook is not published as a standalone package by this repository. It is part of the consumed `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library and runs inside the frontend application's React environment. The hook's direct shared dependency is the library's reduced-motion hook, while the application supplies viewport state and the moving UI.

```mermaid
flowchart LR
    Frontend["OpenFrame OSS Frontend"] -->|"consumes 0.0.1124"| Core["openframe-frontend-core"]
    Core -->|"contains"| Autoplay["useAutoplay"]
    Core -->|"contains"| Reduced["usePrefersReducedMotionState"]
    Autoplay -->|"returns playing"| Frontend
```

## Source Reference

For implementation details, event lists, and the authoritative type definitions, consult [the `use-autoplay.ts` source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-autoplay.ts) in the OpenFrame OSS Library.

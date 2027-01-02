# Fullscreen Switch

The Fullscreen Switch module provides the shared, framework-agnostic controller for entering and leaving browser fullscreen mode. It lives in the OpenFrame Frontend Core library and is consumed by applications in this repository through the pinned `@flamingo-stack/openframe-frontend-core` dependency.

The controller centralizes standard and WebKit-prefixed Fullscreen API calls, synchronizes state with browser events, and hides intermediate viewport changes while the browser completes a fullscreen transition. It supports both page-level surfaces, such as a deck, and element-level surfaces, such as an embedded viewer.

## Module Scope

The module contains two public components from `openframe-oss-lib`:

| Component | Role |
| --- | --- |
| `FullscreenSwitchOptions` | Configuration contract for the fullscreen target, CSS classes, state callback, geometry callback, and timing behavior. |
| `FullscreenSwitchController` | Stateful controller that attaches listeners, toggles fullscreen, tracks browser state, masks transitions, and emits geometry updates. |

The implementation source is maintained in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/fullscreen-switch.ts).

## Responsibilities

The Fullscreen Switch controller is responsible for:

- Detecting whether fullscreen can be offered in the current browser environment.
- Choosing the standard Fullscreen API or WebKit-prefixed fallback methods.
- Resolving an element-level target at toggle time rather than at controller construction time.
- Entering and exiting fullscreen through one toggle operation.
- Deriving fullscreen state from `fullscreenchange` or `webkitfullscreenchange` events.
- Applying an optional active class for steady-state fullscreen styling.
- Applying an optional switching class before the browser begins resizing the viewport.
- Re-anchoring geometry after every resize during the transition.
- Ending a transition after a quiet resize period or a hard timeout.
- Cleaning up listeners, timers, and document classes when detached.

It deliberately does not render controls, manage framework state, or decide how a consumer should lay out its content. Consumers provide callbacks for state and geometry updates.

## Architecture Overview

The module is a small adapter around browser fullscreen behavior. Consumer code owns presentation and lifecycle integration, while the controller owns browser APIs and event ordering.

```mermaid
flowchart LR
    Consumer["Fullscreen Surface"] --> Options["FullscreenSwitchOptions"]
    Options --> Controller["FullscreenSwitchController"]
    Controller --> Browser["Browser Fullscreen API"]
    Browser --> Change["Fullscreen Change Events"]
    Browser --> Resize["Viewport Resize Events"]
    Change --> Controller
    Resize --> Controller
    Controller --> State["onFullscreenChange"]
    Controller --> Geometry["onGeometryPulse"]
    Controller --> Classes["html Active and Switching Classes"]
```

## Consumer Shapes

### Page-Level Surfaces

A page-level consumer omits `target`. The controller requests fullscreen for `document.documentElement` and determines active state from whether any fullscreen element exists.

This shape is useful when the surrounding page must continue to use window scrolling. The option documentation specifically identifies the deck as this type of consumer.

Typical behavior is:

1. The consumer calls `toggle()`.
2. The controller masks the page by adding `switchingClass` to the root document element.
3. The controller requests fullscreen for the document element or exits the current fullscreen element.
4. Browser fullscreen events update the active class and consumer state.
5. Resize pulses allow the consumer to re-measure and re-anchor content while the viewport changes.

### Element-Level Surfaces

An element-level consumer supplies `target`, a callback that returns the element to fullscreen. The callback is evaluated when `toggle()` or `isFullscreen` runs, so a ref can be populated or replaced after the controller is constructed.

For this shape, `isFullscreen` is true only when the configured element is the browser's current fullscreen element. Active and switching classes are optional because the consumer can style the target from its own state.

```mermaid
flowchart TD
    Surface["Embed Viewer"] --> Target["target() Resolves Element"]
    Target --> Request["requestFullscreen()"]
    Request --> Browser["Browser Fullscreen Element"]
    Browser --> Match["Controller Compares Target"]
    Match --> State["onFullscreenChange"]
```

## Public API

### FullscreenSwitchOptions

`FullscreenSwitchOptions` configures the controller.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `target` | `() => HTMLElement \| null` | Page-level document element | Resolves the element to fullscreen. Omit for page-level fullscreen. |
| `activeClass` | `string` | None | Class held on `document.documentElement` while fullscreen is active. |
| `switchingClass` | `string` | None | Class held on `document.documentElement` during an enter or exit transition. |
| `onFullscreenChange` | `(isFullscreen: boolean) => void` | Required | Receives state derived from the fullscreen change event. |
| `onGeometryPulse` | `() => void` | None | Re-measures and re-anchors the surface during and after a transition. |
| `quietMs` | `number` | `200` | Duration without a resize before the switch ends. |
| `capMs` | `number` | `1000` | Maximum duration of a switch, protecting against a stuck mask. |

`onFullscreenChange` is the only state callback. The controller does not optimistically report the requested state before the browser confirms it.

### FullscreenSwitchController

#### `constructor(options)`

Creates a controller with the supplied options. Construction does not attach browser listeners and does not request fullscreen.

#### `isSupported()`

A static, SSR-safe feature check. It returns `false` when `document` is unavailable, when neither standard nor WebKit request methods exist, or when the browser explicitly reports fullscreen as disabled. Otherwise it returns `true`.

Consumers should call this after mount or during client-side initialization before showing a fullscreen affordance. The method checks the request capability on `document.documentElement` and the enabled state on the document.

#### `isFullscreen`

A read-only getter that inspects the current fullscreen element. For a target consumer it compares the browser's fullscreen element with the current result of `target()`. For a page-level consumer it reports whether any fullscreen element is active.

#### `attach()`

Attaches the controller once. Repeated calls are idempotent. The controller listens for:

- `fullscreenchange` for the standard API.
- `webkitfullscreenchange` for WebKit browsers.
- Capturing `keydown` events so Escape can be masked before browser exit begins.

#### `detach()`

Removes all listeners, resize tracking, timers, and configured root classes. Repeated calls are safe. Detaching is appropriate when the owning surface unmounts or no longer needs fullscreen behavior.

#### `toggle()`

Starts a masked switch, then either exits the current fullscreen element or requests fullscreen for the configured target. The request uses `navigationUI: 'hide'` with the standard API to prefer available screen space over browser navigation chrome.

Standard API promises are caught and ignored by the controller. A rejected request therefore does not produce an unhandled rejection, and the hard cap eventually removes a pre-emptive switching mask.

## State And Event Ordering

The controller treats browser change events as the source of truth. A request to enter or exit fullscreen can be rejected, interrupted, triggered by Escape, or initiated by browser chrome. Therefore, setting state immediately inside `toggle()` would make the consumer disagree with the browser.

```mermaid
sequenceDiagram
    participant User as User
    participant Controller as Fullscreen Switch Controller
    participant Browser as Browser
    participant Consumer as Surface Consumer

    User->>Controller: toggle()
    Controller->>Controller: Add switching mask
    Controller->>Browser: Request or exit fullscreen
    Browser-->>Controller: fullscreenchange
    Controller->>Controller: Read fullscreen element
    Controller->>Consumer: onFullscreenChange(state)
    Controller->>Browser: Observe resize events
    Browser-->>Controller: resize
    Controller->>Consumer: onGeometryPulse()
    Controller->>Controller: End after quiet period or cap
    Controller->>Consumer: Final onGeometryPulse()
```

### Enter And Exit Through `toggle()`

`toggle()` calls `beginSwitch()` before touching the Fullscreen API. This ordering is intentional: browsers can paint resized frames before the fullscreen change event is delivered. Applying the mask only inside the change handler would allow a visible flicker.

If fullscreen is active, the controller calls `document.exitFullscreen()` when available and falls back to `webkitExitFullscreen()`. If fullscreen is inactive, it resolves the configured target or defaults to `document.documentElement`, then calls `requestFullscreen()` or `webkitRequestFullscreen()`.

### Escape Exit

Escape can exit fullscreen without passing through `toggle()`. The controller installs a capturing keydown listener and calls `beginSwitch()` when the key is Escape and `isFullscreen` is true. This raises the mask before the browser starts its exit transition.

The listener does not call `preventDefault()` and does not itself exit fullscreen. The browser remains responsible for the exit operation, while the controller prepares the visual transition and later reconciles state from the change event.

### Browser-Initiated Changes

The standard and WebKit change events both call the same handler. The handler:

1. Reads the current fullscreen element.
2. Computes consumer-specific fullscreen state.
3. Toggles `activeClass` to match that state.
4. Starts or refreshes switching behavior.
5. Schedules a geometry pulse on the next animation frame.
6. Arms the quiet-resize timer.
7. Calls `onFullscreenChange` with the confirmed state.

This covers changes initiated by buttons, Escape, keyboard shortcuts, browser chrome, and other browser behavior through one path.

## Transition Mask And Geometry Pulses

Fullscreen transitions can involve multiple viewport sizes. A single `requestAnimationFrame` re-anchor is insufficient on some platforms, especially macOS. The controller instead treats the transition as a resize window.

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Switching: toggle or Escape
    Switching --> Switching: resize and geometry pulse
    Switching --> Confirmed: fullscreenchange
    Confirmed --> Switching: resize
    Switching --> Idle: quiet timeout
    Switching --> Idle: hard cap
    Idle --> [*]: detach
```

### `beginSwitch()`

`beginSwitch()` is idempotent in effect: adding the same class is safe, and repeated calls replace the hard-cap timer. It adds `switchingClass`, registers the resize listener, clears an earlier cap timer, and starts a cap timer using `capMs` or `1000` milliseconds.

The cap is a failsafe for rejected or interrupted requests. Without it, a mask raised before a request could remain indefinitely if no change or resize event completed the transition.

### Resize Handling

Each tracked resize invokes `onGeometryPulse()` immediately and arms the quiet timer. The quiet timer is reset on every subsequent resize. Once no resize occurs for `quietMs`, the controller ends the switch.

`onGeometryPulse()` is optional. When present, the consumer can re-measure dimensions and re-anchor content under a constant scroll position. When absent, the controller still tracks and ends the transition correctly.

### Ending A Switch

`endSwitch()` clears both timers, removes the resize listener, performs one final geometry pulse, and removes `switchingClass`. It is used by both the quiet timer and the hard cap.

The final geometry pulse gives consumers one consistent point at which to settle layout after the browser has stopped resizing or the failsafe has expired.

## Lifecycle

A normal consumer lifecycle is:

```mermaid
flowchart TD
    Mount["Surface Mounts"] --> Support["Call isSupported()"]
    Support -->|"Supported"| Create["Create Controller"]
    Support -->|"Unsupported"| Hide["Hide Fullscreen Affordance"]
    Create --> Attach["attach()"]
    Attach --> Ready["Controller Ready"]
    Ready --> Toggle["toggle() on User Action"]
    Toggle --> Events["Browser Events and Callbacks"]
    Events --> Ready
    Ready --> Unmount["Surface Unmounts"]
    Unmount --> Detach["detach()"]
```

Recommended integration behavior:

1. Create the controller with stable callbacks and, when needed, a target resolver.
2. Call `attach()` after the surface is mounted in a browser environment.
3. Expose `toggle()` from the surface's fullscreen control.
4. Use `onFullscreenChange` to update application-facing state and accessibility labels.
5. Use `onGeometryPulse` to re-measure content that depends on viewport dimensions or anchoring.
6. Call `detach()` during cleanup.

## Compatibility Strategy

The controller supports both API families:

| Capability | Standard API | WebKit fallback |
| --- | --- | --- |
| Current fullscreen element | `document.fullscreenElement` | `document.webkitFullscreenElement` |
| Fullscreen enabled state | `document.fullscreenEnabled` | `document.webkitFullscreenEnabled` |
| Enter fullscreen | `element.requestFullscreen({ navigationUI: 'hide' })` | `element.webkitRequestFullscreen()` |
| Exit fullscreen | `document.exitFullscreen()` | `document.webkitExitFullscreen()` |
| Change event | `fullscreenchange` | `webkitfullscreenchange` |

The controller uses standard properties first and falls back to WebKit properties when necessary. `isSupported()` also avoids claiming support during server-side rendering because it returns `false` when `document` is undefined.

## Error And Cleanup Behavior

The module is defensive around browser lifecycle edge cases:

- Rejected standard enter and exit promises are caught.
- A cap timer removes a switching mask even when the browser does not emit the expected transition events.
- `attach()` and `detach()` are idempotent, preventing duplicate listeners and accidental double cleanup.
- `detach()` removes both configured root classes, so an unmounted surface cannot leave fullscreen styling behind.
- The resize listener exists only during a switch, limiting ongoing work when the surface is idle.

The controller does not surface request failures through a callback. Consumers that need explicit error reporting must use their own browser-level instrumentation or wrap the user interaction around the controller call.

## Integration Considerations

### Stable Ownership

The controller should have one owner for a fullscreen surface. Multiple controllers attached to the same document can each react to the same browser events and compete over root classes or geometry callbacks.

### Target Resolution

Use a callback for `target` rather than capturing a possibly-null element during construction. This is particularly important for conditionally mounted viewers and ref-based UI.

### Class Ownership

`activeClass` and `switchingClass` are applied to `document.documentElement`. Names should be scoped to the consuming application, and consumers should avoid independently removing these classes while a controller is attached.

### Geometry Work

`onGeometryPulse` may run once per resize and once at switch completion. It should be safe to call repeatedly and should avoid expensive work that is not needed for re-measurement or re-anchoring.

### Accessibility

The controller reports browser-confirmed state but does not provide button labels or focus management. The consumer should update the fullscreen control's accessible name, preserve an understandable focus path, and ensure that a failed request does not leave the control claiming fullscreen is active.

## Dependency And Ownership

The Fullscreen Switch implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. The frontend application consumes that library at the pinned package URL recorded for this repository's dependency graph. The controller itself has no React dependency and no application-specific transport or data dependency.

At runtime, the meaningful dependency boundary is the browser environment:

```mermaid
flowchart LR
    FrontendApp["OpenFrame Frontend Application"] --> CorePackage["OpenFrame Frontend Core"]
    CorePackage --> FullscreenModule["Fullscreen Switch"]
    FullscreenModule --> Dom["Document and Window"]
    Dom --> FullscreenApi["Browser Fullscreen API"]
```

## Summary

Fullscreen Switch is the shared fullscreen state and transition coordinator for OpenFrame frontend surfaces. Its central design choices are event-derived state, pre-emptive masking, multi-frame geometry tracking, standard and WebKit API fallbacks, and deterministic cleanup. Consumers remain responsible for rendering and layout policy while the controller provides one consistent implementation for fullscreen enter, exit, and transition synchronization.

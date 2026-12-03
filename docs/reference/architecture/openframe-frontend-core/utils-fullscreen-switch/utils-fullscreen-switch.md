# Utils Fullscreen Switch

The Utils Fullscreen Switch module provides the shared, framework-agnostic controller for entering and leaving browser fullscreen mode. It centralizes standard and WebKit-prefixed Fullscreen API calls, event-driven state reporting, pre-emptive transition masking, geometry recalculation, and switch-completion timing.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` dependency used by the OpenFrame OSS Frontend application. Its implementation is maintained in the [fullscreen-switch.ts source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/fullscreen-switch.ts).

## Purpose And Scope

Fullscreen behavior is shared by two surface types:

- **Page-level surfaces** omit `target`. The controller requests fullscreen for `document.documentElement`, preserving window scrolling behavior.
- **Element-level surfaces** provide `target`. The controller requests fullscreen for the resolved element, such as an embedded viewer.

The controller deliberately does not render UI and does not own application state. Consumers provide callbacks for fullscreen state changes and optional geometry updates, while the controller owns browser API interaction and transition ordering.

## Architecture Overview

```mermaid
flowchart TD
    Consumer["Fullscreen surface consumer"] --> Options["FullscreenSwitchOptions"]
    Options --> Controller["FullscreenSwitchController"]
    Controller --> BrowserApi["Browser Fullscreen API"]
    Controller --> Events["Fullscreen and keyboard events"]
    Controller --> Mask["Document HTML classes"]
    Controller --> Geometry["Consumer geometry callback"]
    Controller --> State["Consumer fullscreen state callback"]
```

### Core Components

#### FullscreenSwitchOptions

`FullscreenSwitchOptions` is the configuration contract passed to the controller. It defines the fullscreen target, transition classes, callbacks, and timing policy.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `target` | `() => HTMLElement \| null` | The document root | Resolves the element to fullscreen at toggle time. Omit for page-level fullscreen. |
| `activeClass` | `string` | Not applied | Class held on `document.documentElement` while the configured fullscreen target is active. |
| `switchingClass` | `string` | Not applied | Class held on `document.documentElement` during the enter or exit transition. |
| `onFullscreenChange` | `(isFullscreen: boolean) => void` | Required | Receives state derived from the browser fullscreen-change event. |
| `onGeometryPulse` | `() => void` | Not applied | Re-measures and re-anchors consumer geometry during and at the end of a switch. |
| `quietMs` | `number` | `200` | Delay after the last resize before the switch is considered quiet. |
| `capMs` | `number` | `1000` | Maximum transition duration before the switching mask is forcibly removed. |

The `target` callback is intentionally lazy. Resolving the element when `toggle()` or `isFullscreen` runs avoids capturing a stale reference during construction.

#### FullscreenSwitchController

`FullscreenSwitchController` coordinates feature detection, listeners, browser requests, transition masking, and callback delivery. It exposes the following public API:

| Member | Description |
| --- | --- |
| `static isSupported()` | Performs SSR-safe detection of a usable standard or WebKit-prefixed fullscreen request method and checks the browser enablement flag when available. |
| `constructor(options)` | Stores a `FullscreenSwitchOptions` configuration object. |
| `isFullscreen` | Computes current state from the active fullscreen element. For an element-level consumer, it is true only when that consumer's target is active. |
| `attach()` | Installs fullscreen-change, WebKit fullscreen-change, and capture-phase Escape listeners. Repeated calls are safe. |
| `detach()` | Removes listeners, timers, document classes, and resize tracking. Repeated calls are safe. |
| `toggle()` | Starts a masked transition, then requests fullscreen or exits fullscreen depending on the current browser state. |

## Browser Compatibility Boundary

The controller supports both API families:

- Standard `requestFullscreen`, `exitFullscreen`, `fullscreenElement`, and `fullscreenchange`.
- WebKit-prefixed `webkitRequestFullscreen`, `webkitExitFullscreen`, `webkitFullscreenElement`, and `webkitfullscreenchange`.

`isSupported()` returns `false` during server-side rendering because `document` is unavailable. It also returns `false` when the document root exposes neither request method or when the browser explicitly reports fullscreen as disabled. Consumers should call it after mounting and use the result to gate the fullscreen affordance.

The controller does not polyfill fullscreen or promise behavior. Standard API failures are ignored through rejected-promise handlers so a denied request does not create an unhandled rejection.

## Fullscreen State Model

Fullscreen state is derived from the browser's fullscreen element, never optimistically from a button click. This ensures that all exit paths converge on the same state calculation, including Escape, browser controls, keyboard shortcuts, and external browser chrome.

```mermaid
stateDiagram-v2
    [*] --> Attached
    Attached --> SwitchingToFullscreen: toggle with no fullscreen element
    Attached --> SwitchingFromFullscreen: toggle with fullscreen element
    Attached --> SwitchingFromFullscreen: Escape while fullscreen
    Attached --> SwitchingToFullscreen: browser fullscreen change
    SwitchingToFullscreen --> Fullscreen: fullscreenchange reports active
    SwitchingFromFullscreen --> Attached: fullscreenchange reports inactive
    Fullscreen --> SwitchingFromFullscreen: Escape or exit request
    SwitchingToFullscreen --> Attached: quiet timeout or hard cap
    SwitchingFromFullscreen --> Attached: quiet timeout or hard cap
```

For page-level consumers, `isFullscreen` is true when any fullscreen element exists. For element-level consumers, it is true only when `fullscreenElement` or `webkitFullscreenElement` is the configured target. This prevents one embedded viewer from reporting active when a different element owns fullscreen.

## Transition Choreography

A fullscreen transition can resize the viewport before the browser emits `fullscreenchange`, particularly in Chrome and Safari. Applying a mask only inside the change listener therefore allows an intermediate frame to flicker. The controller uses the following order:

1. Add the optional switching class before requesting or exiting fullscreen.
2. Track resize events and issue an optional geometry pulse for each resize.
3. Let the browser perform the transition.
4. Recompute state from the fullscreen-change event.
5. Apply or remove the optional active class.
6. Schedule another geometry pulse on the next animation frame.
7. Keep the switching class until resizes are quiet or the hard cap is reached.
8. Issue one final geometry pulse and remove the switching class.

```mermaid
sequenceDiagram
    participant Consumer as Consumer
    participant Controller as Controller
    participant Browser as Browser
    participant Window as Window

    Consumer->>Controller: toggle()
    Controller->>Window: Add switching class and resize listener
    Controller->>Browser: Request or exit fullscreen
    Browser-->>Window: Resize event
    Window-->>Controller: onResize()
    Controller-->>Consumer: onGeometryPulse()
    Browser-->>Controller: fullscreenchange
    Controller->>Controller: Compute isFullscreen
    Controller->>Controller: Update active class
    Controller-->>Consumer: onFullscreenChange(state)
    Controller-->>Consumer: requestAnimationFrame geometry pulse
    Controller->>Controller: Wait for quietMs
    Controller-->>Consumer: Final onGeometryPulse()
    Controller->>Window: Remove switching class and resize listener
```

### Pre-Emptive Masking

`beginSwitch()` is called from every transition path that can be known before the browser changes layout:

- `toggle()` calls it before `requestFullscreen()` or `exitFullscreen()`.
- The capture-phase keydown listener calls it when Escape is pressed during fullscreen.
- `onChange()` calls it again as an idempotent fallback for browser-initiated transitions.

The switching class is therefore safe to add multiple times. It is removed only by `endSwitch()` or by `detach()`.

### Quiet Resize Completion

Every resize invokes `onGeometryPulse()` immediately and rearms the quiet timer. The switch ends after no resize has occurred for `quietMs` milliseconds. The cap timer independently ends the switch after `capMs` milliseconds, protecting the UI from a permanently visible mask when a fullscreen request is rejected or no resize event arrives.

The defaults are intentionally conservative:

- `quietMs = 200` milliseconds allows multi-frame viewport animations to settle.
- `capMs = 1000` milliseconds bounds the maximum time that the mask remains visible.

## Listener And Lifecycle Management

Call `attach()` after the consumer is mounted and call `detach()` during teardown.

`attach()` installs:

- `fullscreenchange` on `document`.
- `webkitfullscreenchange` on `document`.
- A capture-phase `keydown` listener on `window`.

`detach()` removes all of those listeners, removes the resize listener, clears both timers, and removes configured active and switching classes from the document root. The `attached` flag makes both lifecycle operations idempotent and prevents duplicate event handling.

## Typical Integration Pattern

The controller is framework-independent, so a consumer supplies the lifecycle and rendering state around it. The following example shows the integration shape without assuming a particular UI framework:

```typescript
const controller = new FullscreenSwitchController({
  target: () => viewerElement,
  switchingClass: 'fullscreen-switching',
  activeClass: 'fullscreen-active',
  onFullscreenChange: (isFullscreen) => {
    renderFullscreenState(isFullscreen)
  },
  onGeometryPulse: () => {
    remeasureViewer()
  },
})

if (FullscreenSwitchController.isSupported()) {
  controller.attach()
}

function onFullscreenButtonClick() {
  controller.toggle()
}

// During consumer teardown:
controller.detach()
```

For a page-level surface, omit `target` and let the controller use `document.documentElement`:

```typescript
const pageController = new FullscreenSwitchController({
  switchingClass: 'page-fullscreen-switching',
  activeClass: 'page-fullscreen-active',
  onFullscreenChange: setPageFullscreen,
  onGeometryPulse: remeasurePageLayout,
})
```

The example uses placeholder callbacks to show the contract only. Consumers remain responsible for implementing UI rendering, geometry measurement, and component lifecycle behavior.

## Failure And Edge-Case Handling

### Fullscreen Requests Rejected

A browser can reject a request because fullscreen requires a user gesture, permissions disallow it, or the platform does not support the requested mode. The controller ignores the rejected promise and relies on the hard cap to remove the switching class. This prevents a pre-emptive mask from becoming stuck.

### Escape-Key Exit

Escape can begin an exit without passing through `toggle()`. The capture-phase listener raises the switching mask before the browser starts the exit transition. The later `fullscreenchange` event remains the authoritative source for the resulting state.

### Browser-Chrome Transitions

When the browser initiates a transition independently of the consumer, `onChange()` begins switch tracking and applies the active state. This path covers transitions that do not have a preceding controller `toggle()` call.

### Multiple Controllers

The implementation is designed for one controller per fullscreen surface. An element-level controller should be scoped to its own target. Consumers should avoid attaching multiple controllers that manipulate the same document classes, because each controller manages its own timers and class lifecycle.

### Detaching During A Switch

Calling `detach()` cancels pending quiet and cap timers, removes resize tracking, and clears both configured classes. It does not attempt to force the browser out of fullscreen; browser state remains owned by the Fullscreen API.

## Design Invariants

The implementation preserves the following invariants:

- Browser events, rather than user intent, determine fullscreen state.
- Switching masks are applied before layout-changing browser operations.
- Geometry callbacks run during every observed resize and once after the switch ends.
- Quiet-time completion is bounded by a hard cap.
- Event attachment and detachment are idempotent.
- Page-level fullscreen uses the document root so window scrolling survives.
- Element-level fullscreen compares the active fullscreen element with the lazily resolved target.
- Standard and WebKit API variants follow the same transition choreography.

## Dependency And Ownership Context

Utils Fullscreen Switch is not implemented directly in the application repository. OpenFrame OSS Frontend consumes it from the `@flamingo-stack/openframe-frontend-core` artifact published by the OpenFrame OSS Library. The library file is the source of truth for the two documented core components, while application surfaces provide the callbacks and lifecycle integration.

No additional module documentation links are included because the supplied module tree does not verify generated documentation files for the consumers of this utility. For implementation details, use the verified source link above.

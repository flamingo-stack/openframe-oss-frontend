# Features Use Ios Native Video Fullscreen

The Features Use Ios Native Video Fullscreen module provides a narrowly scoped React hook for video players running inside the native iOS application shell. It intercepts a Mux or media-chrome fullscreen request early enough to invoke WebKit's native video presentation directly, avoiding the element-fullscreen path that can leave Capacitor's safe-area and scroll-view state inconsistent after playback.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` library and consumed by this repository's web application. Its source is [`use-ios-native-video-fullscreen.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/use-ios-native-video-fullscreen.ts).

## Module Scope

This module contains one public hook:

- `useIosNativeVideoFullscreen` — installs and removes a capture-phase listener for media-chrome's fullscreen-request event when the referenced player is running in the native iOS shell.

The hook does not render UI, manage playback state, or replace the player's fullscreen state mediator. It only changes how an eligible fullscreen request is entered. The video player's existing `webkitbeginfullscreen` and `webkitendfullscreen` events remain responsible for reporting fullscreen state.

## Architecture Overview

The module sits between the host player element and the player controls. It uses Capacitor only as an environment signal and uses WebKit's video-specific fullscreen methods only after the underlying native video is available and reports support.

```mermaid
flowchart LR
    App["iOS App Shell"] --> Hook["useIosNativeVideoFullscreen"]
    Hook --> Player["Mux Player Host"]
    Player --> Media["Mux Video Media Element"]
    Media --> Video["Native HTML Video Element"]
    Video --> WebKit["WebKit Native Video Player"]
    Player --> Controller["Media Controller"]
    Controller --> ElementFullscreen["Element Fullscreen Path"]
```

In the native iOS shell, the hook claims supported fullscreen requests before the media controller can attempt element fullscreen. Requests that cannot be serviced by the native video remain available to the normal media-chrome behavior.

## Runtime Dependencies

| Dependency | Role |
| --- | --- |
| React `useEffect` | Binds the event listener after the component is mounted and removes it during cleanup. |
| Capacitor global | Identifies a native iOS shell through `isNativePlatform()` and `getPlatform()`. |
| Mux player host | Supplies the event target and exposes the player media chain. |
| `HTMLVideoElement` | Provides the WebKit-only fullscreen capability and entry method. |
| media-chrome event contract | Defines the `mediaenterfullscreenrequest` event intercepted by the hook. |

The event name is intentionally declared as a local string constant. The source notes that media-chrome is a transitive dependency of the Mux player rather than a dependency declared directly by the library.

## Public API

### `useIosNativeVideoFullscreen`

```typescript
useIosNativeVideoFullscreen(
  playerRef: { current: unknown },
): void
```

The hook accepts a ref-like object whose `current` value is expected to be the player host. It returns no value. Consumers call it from the component that owns the player ref.

The hook is active only when all of the following conditions hold:

1. Capacitor reports a native platform.
2. Capacitor reports the platform as `ios`.
3. The ref currently contains an `EventTarget`.
4. A native `HTMLVideoElement` can be found through the player media chain.
5. The video reports `webkitSupportsFullscreen`.
6. The video exposes `webkitEnterFullscreen` as a function.

The first three conditions are checked while the effect is installed or skipped. The video capability checks are performed for each fullscreen request, allowing the request to fall through while metadata or the native media element is not ready.

## Environment Gating

The `isIosAppShell` helper reads `globalThis.Capacitor` defensively. It requires both native-platform status and the exact platform value `ios`:

```typescript
function isIosAppShell(): boolean {
  const capacitor = (globalThis as { Capacitor?: CapacitorGlobal }).Capacitor;
  return capacitor?.isNativePlatform?.() === true && capacitor.getPlatform?.() === 'ios';
}
```

This is deliberately shell-based rather than browser-user-agent-based. The behavior is therefore enabled for the Capacitor iOS application shell, but not for ordinary iPhone Safari, iPad Safari, or the desktop shell. That preserves element fullscreen behavior in environments where the Fullscreen API is appropriate and avoids unnecessarily removing player controls in desktop fullscreen mode.

## Player And Video Resolution

The hook listens on the player host, but the fullscreen method belongs to the real video element behind that host. The `nativeVideoElement` helper resolves the chain as follows:

1. Read the optional `media` property from the player.
2. Prefer `media.nativeEl` when it exists.
3. Otherwise use `media` itself as the candidate.
4. Return the candidate only when it is an `HTMLVideoElement`.

This accommodates the Mux player structure in which `player.media` is a `mux-video` custom element and `nativeEl` is the browser video element presented by WebKit. If the chain is not available or does not resolve to an HTML video element, the helper returns `null` and the request is not claimed.

## Fullscreen Request Flow

The listener is registered in the capture phase on the player host. This matters because the fullscreen button dispatches `mediaenterfullscreenrequest` from within player shadow trees, and the host can observe the composed, bubbling event before the media controller services it.

```mermaid
sequenceDiagram
    participant User as User
    participant Button as Fullscreen Button
    participant Player as Mux Player Host
    participant Hook as Capture Listener
    participant Video as Native Video
    participant WebKit as WebKit Player
    participant Controller as Media Controller

    User->>Button: Activate fullscreen
    Button-->>Player: Dispatch mediaenterfullscreenrequest
    Player->>Hook: Deliver event during capture
    Hook->>Video: Resolve native video
    alt Native fullscreen is supported
        Hook->>Hook: Stop immediate propagation
        Hook->>WebKit: Call webkitEnterFullscreen
        WebKit-->>Video: Emit native fullscreen events
    else Video is unavailable or not ready
        Hook-->>Controller: Leave event untouched
        Controller->>Controller: Use normal media-chrome handling
    end
```

When native fullscreen is supported, `stopImmediatePropagation()` prevents the downstream controller from handling the same request, and `webkitEnterFullscreen()` hands presentation to Apple's native video player. The hook does not call `requestFullscreen()` and does not identify or manipulate the element that media-chrome would otherwise submit to that API.

## State Synchronization

The hook changes entry behavior only. It does not synthesize fullscreen state or maintain a separate state variable. WebKit emits `webkitbeginfullscreen` and `webkitendfullscreen` on the video element. The Mux video layer re-dispatches those events, and media-chrome's existing state mediator continues to observe them.

This separation keeps the control path and state path independent:

```mermaid
flowchart TD
    Request["Fullscreen Request"] --> Capture["Capture Listener"]
    Capture --> NativeEntry["webkitEnterFullscreen"]
    NativeEntry --> Begin["webkitbeginfullscreen"]
    NativeEntry --> End["webkitendfullscreen"]
    Begin --> Mediator["Media-Chrome State Mediator"]
    End --> Mediator
    Capture -.->|"Unsupported request"| Normal["Normal Media-Chrome Handling"]
```

## Effect Lifecycle And Cleanup

The hook uses `useEffect` with `playerRef` as its dependency. On an eligible iOS shell and a valid player target, it registers:

- Event type: `mediaenterfullscreenrequest`
- Target: the player host
- Phase: capture
- Handler: the local `takeOver` callback

The effect returns a matching `removeEventListener` call with the same event type, handler, and capture flag. This prevents the listener from remaining attached when the component unmounts or when the ref object changes.

If the environment is not the native iOS shell, the effect returns without registering a listener. If the ref is not an `EventTarget`, it also returns without registration.

## Failure And Fallback Behavior

The implementation intentionally treats unsupported conditions as a normal fallback rather than an error. The request is left untouched when:

- The application is not running in the Capacitor iOS shell.
- The ref is empty or does not reference an event target.
- The player has no usable media object.
- The media object does not expose a native HTML video element.
- `webkitSupportsFullscreen` is false or absent.
- `webkitEnterFullscreen` is absent or not callable.

The last two checks are important for delayed media initialization. WebKit can report native fullscreen support only after metadata has loaded. A Save-Data connection may use `preload: 'none'`, so the hook must not permanently claim a request before the video becomes ready.

## Integration Guidance

A component that owns a Mux player should call the hook with the same ref used to identify the player host:

```typescript
function VideoSurface() {
  const playerRef = useRef<HTMLElement | null>(null);

  useIosNativeVideoFullscreen(playerRef);

  return <MuxPlayer ref={playerRef} />;
}
```

The exact player component and ref type may vary by the consuming application. The important integration requirements are:

- Pass the player host ref, not a ref to an unrelated wrapper.
- Call the hook unconditionally from the component so React hook ordering remains stable.
- Allow the hook to decide whether the current runtime is eligible.
- Do not add a second fullscreen listener that calls `requestFullscreen()` for the same player on iOS.

## Design Constraints

The module intentionally avoids several broader interventions:

- It does not monkey-patch `Element.prototype.requestFullscreen`.
- It does not alter media-chrome internals.
- It does not import media-chrome solely for an event-name constant.
- It does not force native fullscreen in Safari or desktop environments.
- It does not replace the player's fullscreen state events.
- It does not throw when the player or video is not ready.

These constraints keep the workaround local to the native iOS shell and preserve the existing player behavior everywhere else.

## Operational Outcome

By preventing element fullscreen in the Capacitor iOS shell, the hook avoids the WebKit transition that can reset Capacitor's scroll-view `contentInsetAdjustmentBehavior` and strand fullscreen safe-area values. The visible result is native Apple video playback without the doubled top inset or dead space above the home indicator that can otherwise persist after returning from fullscreen.

The hook is therefore best understood as a compatibility boundary: it translates one player-level fullscreen request into a native video fullscreen request only when the shell, player, and WebKit capability all agree that the translation is safe.

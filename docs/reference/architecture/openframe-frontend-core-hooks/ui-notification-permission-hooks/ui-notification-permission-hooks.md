# Ui Notification Permission Hooks

The Ui Notification Permission Hooks module provides a React hook for reading and requesting the browser's desktop-notification permission. It is implemented in the OpenFrame frontend core library and consumed at runtime by applications in this repository through the pinned `@flamingo-stack/openframe-frontend-core` artifact.

The module has two public exports:

- `UseNotificationPermissionResult`, the return-value interface.
- `useNotificationPermission`, the client-side React hook.

Its implementation is deliberately browser-aware. It avoids reading browser-only APIs during server rendering, synchronizes with permission changes made outside the application, and supports both promise-based and callback-based implementations of the Notifications API.

## Source And Ownership

The implementation is supplied by the OpenFrame OSS Library rather than defined locally in this repository.

- Source file: [`use-notification-permission.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-notification-permission.ts)
- Artifact: `@flamingo-stack/openframe-frontend-core`
- Consumed version: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`
- Runtime area: `apps/web`

The hook depends on React state and effect primitives and on browser-provided `Notification`, `Permissions`, `document.visibilitychange`, and `window.focus` APIs. It does not call an OpenFrame server endpoint and does not persist permission state itself.

## Purpose And Responsibilities

The hook centralizes the browser-specific logic needed by notification settings and permission-gated UI:

1. Detect whether the page-context Notifications API is available.
2. Expose the browser's current `Notification.permission` value.
3. Request permission in response to an explicit user gesture.
4. Re-read permission when the browser changes it outside the React application.
5. Clean up asynchronous permission listeners and DOM listeners when the component unmounts.
6. Remain safe during server-side rendering and hydration.

The browser remains the source of truth. React state is a presentation-facing snapshot that is refreshed whenever the hook observes a relevant browser event.

## Architecture Overview

```mermaid
flowchart LR
    Consumer["Notification Settings Or UI"] --> Hook["useNotificationPermission"]
    Hook --> State["React State"]
    Hook --> NotificationApi["Notification API"]
    Hook --> PermissionsApi["Permissions API"]
    Hook --> Visibility["Document Visibility"]
    Hook --> Focus["Window Focus"]
    NotificationApi --> State
    PermissionsApi --> State
    Visibility --> State
    Focus --> State
```

The consumer receives a stable result object containing capability information, the latest permission value, and an imperative request function. The hook does not render a prompt or decide how the application should explain a denied permission; those responsibilities belong to the consuming UI.

## Public Contract

### `UseNotificationPermissionResult`

| Property | Type | Meaning |
| --- | --- | --- |
| `supported` | `boolean` | Whether the page-context `Notification` API was detected. It starts as `false`, including during server rendering. |
| `permission` | `NotificationPermission` | The latest known browser permission: `"default"`, `"granted"`, or `"denied"`. |
| `request` | `() => Promise<NotificationPermission>` | Requests permission and resolves with the request result or the browser's current permission fallback. |

`permission` initially has the value `"default"`. This initial value is intentionally conservative: the hook cannot inspect the browser during render without risking a hydration mismatch.

### `useNotificationPermission`

The hook takes no arguments and returns `UseNotificationPermissionResult`. It is a client-side hook and should be called from a React component or another hook that runs in a browser-capable client boundary.

The `request` function must be invoked from a user gesture, such as a click or keyboard activation. Browsers may automatically deny notification requests made without a user gesture.

## Initialization And Synchronization

The hook stores two pieces of state:

- `supported`, initially `false`.
- `permission`, initially `"default"`.

A one-time effect performs browser setup after the component mounts. It first checks for `window` and for the `Notification` property. If either is unavailable, the effect does nothing and the initial state remains unchanged.

When the API exists, the effect creates one `sync` callback. That callback updates both pieces of state together:

1. Set `supported` to `true`.
2. Read `Notification.permission`.
3. Store the permission value in React state.

Keeping these reads in one callback means the browser snapshot is established with one synchronization path and avoids computing browser state during render.

## External Permission Changes

Users can change notification settings outside the current page, for example through browser site settings or another browser surface. The hook observes these changes through three mechanisms:

### Permissions API Change Event

The hook attempts `navigator.permissions.query({ name: 'notifications' })`. If the query succeeds, it registers `sync` on the returned `PermissionStatus` object's `change` event.

The query is asynchronous. A cancellation flag prevents a component that has already unmounted from attaching a listener after the query resolves.

Some browsers may not support the query or may reject it. The rejection is intentionally ignored because the fallback listeners still provide useful synchronization.

### Visibility Changes

The hook listens for `document.visibilitychange`. This supports browsers where the Permissions API notification is unavailable or unreliable, including the Safari-oriented fallback described by the implementation.

When the page becomes visible or otherwise changes visibility state, the hook re-reads the browser permission rather than assuming that the value changed.

### Window Focus

The hook also listens for `window.focus`. Returning focus to the application is another opportunity to detect a permission change made in browser settings.

React avoids an effective state update when the newly read value is identical to the existing value, so repeated focus and visibility events do not cause meaningful state churn.

## Permission Request Flow

```mermaid
sequenceDiagram
    participant User as User
    participant Consumer as Notification UI
    participant Hook as Permission Hook
    participant Browser as Browser Notification API
    User->>Consumer: Activate notification control
    Consumer->>Hook: Call request()
    Hook->>Browser: Request permission
    alt Promise-based API
        Browser-->>Hook: Resolve permission result
    else Callback-based API
        Browser-->>Hook: Invoke callback with result
    end
    Hook->>Browser: Read current permission
    Browser-->>Hook: Return current permission
    Hook-->>Consumer: Resolve request promise
    Consumer->>Consumer: Update permission UI
```

The request function first checks browser availability. In a non-browser context or where `Notification` is absent, it resolves to `"denied"` rather than attempting an invalid API call.

For supported browsers, it creates a promise and calls `Notification.requestPermission` with a callback. This callback handles older Safari-style implementations. If the returned value is thenable, the hook also observes that promise for modern implementations.

The thenable check is runtime-focused: callback-only implementations can return `undefined`, while promise-based implementations return an object with a `then` function. If a promise-based request rejects, the hook resolves with the browser's current `Notification.permission` so callers are not left waiting indefinitely.

After the request settles, the hook reads `Notification.permission` again and updates React state. The returned result is the request result supplied by the browser, while the state update reflects the browser's current reported value.

## Data Flow And State Ownership

```mermaid
flowchart TD
    Mount["Client Component Mounts"] --> Detect["Detect Notification API"]
    Detect -->|"Unavailable"| Unsupported["supported=false, permission=default"]
    Detect -->|"Available"| Sync["Run sync callback"]
    Sync --> Snapshot["Read Notification.permission"]
    Snapshot --> HookState["Update React State"]
    PermissionChange["PermissionStatus change"] --> Sync
    PageVisible["visibilitychange"] --> Sync
    WindowFocus["window focus"] --> Sync
    UserGesture["User Gesture"] --> Request["Call request"]
    Request --> BrowserPrompt["Browser Permission Prompt"]
    BrowserPrompt --> RequestResult["Resolve Request Promise"]
    RequestResult --> Snapshot
    HookState --> Consumer["Consumer Renders Current UI"]
```

The hook owns only the local React snapshot. Browser permission is not duplicated in application storage, and no permission value is sent to a backend by this module. A consuming component can use `supported` to decide whether to show a request control, `permission` to choose copy or status treatment, and `request` to initiate the browser flow.

## Lifecycle And Cleanup

The effect returns a cleanup function that:

- Marks the asynchronous Permissions API query as cancelled.
- Removes the `change` listener from `PermissionStatus` if it was attached.
- Removes the `visibilitychange` listener from `document`.
- Removes the `focus` listener from `window`.

The cleanup is important for two independent reasons. It prevents event-listener leaks when a component unmounts, and it prevents a late-resolving Permissions API query from attaching a listener to an abandoned component instance.

The request callback is memoized with `useCallback`, while the synchronization effect runs once for the hook instance. The effect does not depend on application data or configuration.

## Browser And Rendering Compatibility

### Server-Side Rendering

The hook does not access `window`, `document`, `navigator`, or `Notification` during render. Browser checks occur inside the effect or inside the request callback. This prevents server execution errors and avoids a hydration mismatch caused by computing `supported` differently on the server and client.

### Unsupported Browsers

When the Notifications API is absent, `supported` remains `false`, `permission` remains at its initial conservative value unless another caller changes its own UI state, and `request` resolves to `"denied"`. Consumers should distinguish unsupported capability from a user explicitly denying notifications when presenting product copy.

### iOS Safari

The result interface specifically documents that page-context Notification support can be unavailable on iOS Safari. The hook therefore reports capability based on the actual page-context API rather than assuming that a browser supports desktop notifications.

### Permission API Variance

The Permissions API query is optional in practice. If it is unavailable or rejects, visibility and focus listeners still provide a re-read path. The permission request also accommodates callback-only and promise-based Notification API behavior.

## Recommended Consumer Behavior

A notification control should treat the result as a capability and state model rather than as a command to show a prompt automatically.

```tsx
function NotificationPermissionControl() {
  const { supported, permission, request } = useNotificationPermission();

  if (!supported) {
    return null;
  }

  if (permission === 'granted') {
    return <span>Notifications enabled</span>;
  }

  if (permission === 'denied') {
    return <span>Notifications are blocked in browser settings</span>;
  }

  return <button onClick={() => void request()}>Enable notifications</button>;
}
```

The example illustrates the intended interaction pattern: render a request action only for a supported browser and invoke `request` from the button activation. A production consumer should use the application's established UI components and should handle the resolved permission value if it needs immediate action-specific feedback.

## Operational Guarantees And Limits

### Guarantees

- No browser-only global is required during render.
- The hook exposes the current permission after mount.
- External changes are detected through the Permissions API where available.
- Visibility and focus provide a fallback re-read strategy.
- Event listeners are removed on unmount.
- A rejected promise-based permission request does not leave the request promise pending forever.
- Callback-based and promise-based request implementations are supported.

### Limits

- The hook cannot override a browser decision or turn a denied permission into a granted permission.
- It does not open browser settings when permission is denied.
- It does not display a prompt automatically.
- It does not persist user preference outside the browser's permission store.
- It does not guarantee that a browser will accept a request made outside a user gesture.
- A browser that exposes inconsistent or partial permission APIs may only be synchronized when focus or visibility events occur.

## Integration Checklist

When integrating the hook into a notification preference surface:

1. Call it only from a client-capable React component.
2. Check `supported` before presenting a browser-permission action.
3. Call `request` directly from a user gesture.
4. Use `permission` to render `"default"`, `"granted"`, and `"denied"` states distinctly.
5. Explain that a denied permission must be changed in browser settings rather than repeatedly requesting it.
6. Treat the resolved request value as action feedback, while continuing to rely on the hook's `permission` state for subsequent renders.
7. Avoid adding a second permission listener in the consuming component unless a separate browser integration requires it.

## Maintenance Notes

Changes to this module should preserve the separation between browser state and React state. In particular, avoid moving Notification API reads into render, removing the cancellation guard around the asynchronous Permissions API query, or relying on only one browser event source.

When changing the request implementation, test at least these paths:

- Server rendering or a browser without `Notification`.
- A browser with initial permission `"default"`.
- A successful grant.
- A user denial.
- A callback-only request implementation.
- A promise-based request implementation.
- A rejected request promise.
- A permission change while the page is hidden and then refocused.
- Component unmount before `navigator.permissions.query` resolves.

# Hooks Ui Use Notification Permission

The Hooks Ui Use Notification Permission module provides a client-side React hook for reading and requesting the browser's desktop-notification permission. It hides browser API differences, avoids server-rendering and hydration problems, and keeps its state synchronized when the user changes notification settings outside the application.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. This repository consumes that artifact through the pinned package URL recorded in the repository ecosystem metadata. The source implementation is maintained in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-notification-permission.ts).

## Purpose And Scope

The Hooks Ui Use Notification Permission module is responsible for three related tasks:

- Detecting whether the page-context `Notification` API is available.
- Reporting the browser's current `NotificationPermission` value.
- Requesting permission while supporting both promise-based and callback-based browser implementations.

It does not create notifications, persist an application preference, or decide when a notification should be shown. Consumers use the returned permission state to build those product-level behaviors.

## Architecture Overview

The hook sits between React components and browser-managed permission state. React owns the renderable snapshot, while browser events and the Permissions API provide synchronization signals.

```mermaid
flowchart LR
    Consumer["React Consumer"] --> Hook["useNotificationPermission"]
    Hook --> State["React State"]
    Hook --> NotificationApi["Notification API"]
    Hook --> PermissionsApi["Permissions API"]
    Hook --> Visibility["Visibility And Focus Events"]
    NotificationApi --> BrowserStore["Browser Permission Store"]
    PermissionsApi --> BrowserStore
    Visibility --> Hook
    BrowserStore --> Hook
```

### Ownership Boundaries

| Concern | Owner | Behavior |
|---|---|---|
| API availability | Hook | Exposes `supported` after a client-side check. |
| Current permission | Browser | Reads `Notification.permission`; the hook mirrors it in React state. |
| Permission prompt | Browser | `Notification.requestPermission` controls the prompt and result. |
| Synchronization | Hook and browser events | Uses the Permissions API when available, with visibility and focus fallback reads. |
| Notification creation | Consumer application | Outside this module's scope. |

## Public API

The module exports the `useNotificationPermission` hook and the `UseNotificationPermissionResult` interface.

### UseNotificationPermissionResult

| Property | Type | Description |
|---|---|---|
| `supported` | `boolean` | Indicates whether the page-context Notification API exists. It remains `false` during server rendering and on browsers where the API is unavailable. |
| `permission` | `NotificationPermission` | Current browser permission, normally `default`, `granted`, or `denied`. |
| `request` | `() => Promise<NotificationPermission>` | Requests permission and resolves with the browser's permission result. It should be invoked from a user gesture. |

### useNotificationPermission

```typescript
function useNotificationPermission(): UseNotificationPermissionResult
```

The hook accepts no arguments and returns a stable `request` callback. A component can use `supported` to hide or disable notification controls, use `permission` to select the appropriate UI state, and call `request` from an explicit user action.

## Initialization And Synchronization

The hook initializes conservatively during render:

1. `supported` starts as `false`.
2. `permission` starts as `default`.
3. A mount effect checks for a browser `window` and the `Notification` API.
4. If the API exists, a shared synchronization callback sets `supported` to `true` and reads `Notification.permission`.
5. The effect attempts to subscribe to the Permissions API's `change` event.
6. The effect also subscribes to document visibility changes and window focus.
7. Cleanup removes every listener and cancels the asynchronous Permissions API setup.

Keeping browser reads inside the effect prevents a server/client render mismatch. The shared synchronization callback also ensures that support and permission are updated together.

```mermaid
sequenceDiagram
    participant Component as React Component
    participant Hook as Hook Effect
    participant Browser as Browser APIs
    participant Permissions as Permissions API

    Component->>Hook: Mount
    Hook->>Browser: Check window and Notification
    alt Notification API unavailable
        Hook-->>Component: supported false, permission default
    else Notification API available
        Hook->>Browser: Read Notification.permission
        Hook-->>Component: supported true and current permission
        Hook->>Permissions: Query notifications permission
        Permissions-->>Hook: PermissionStatus when available
        Hook->>Permissions: Subscribe to change
        Hook->>Browser: Subscribe to visibilitychange and focus
    end
    Component->>Hook: Unmount
    Hook->>Permissions: Remove change listener
    Hook->>Browser: Remove visibility and focus listeners
```

### Why Multiple Synchronization Signals Are Used

The Permissions API query is asynchronous and is not uniformly available across browsers. The hook therefore combines three mechanisms:

- **Permissions API change event:** Captures an external permission change when the browser exposes a `PermissionStatus` for notifications.
- **Document visibility change:** Re-reads permission when the user returns to the page or switches browser context.
- **Window focus:** Re-reads permission when the window regains focus, covering browser settings changes that do not emit a Permissions API event.

Repeated reads are safe. React skips state updates when the next value is identical to the existing value.

## Permission Request Flow

The `request` callback handles both unsupported environments and browser implementation differences.

```mermaid
flowchart TD
    Start["User Activates Notification Control"] --> Request["Call request()"]
    Request --> Available{"Notification API available?"}
    Available -->|"No"| Denied["Resolve denied"]
    Available -->|"Yes"| Invoke["Invoke Notification.requestPermission"]
    Invoke --> ReturnType{"Returns a thenable?"}
    ReturnType -->|"Yes"| PromiseResult["Resolve from returned promise"]
    ReturnType -->|"No"| CallbackResult["Resolve from callback result"]
    PromiseResult --> Rejected{"Promise rejected?"}
    Rejected -->|"Yes"| Current["Resolve current Notification.permission"]
    Rejected -->|"No"| Update["Refresh React permission state"]
    CallbackResult --> Update
    Current --> Update
    Update --> Finish["Return permission result"]
    Denied --> Finish
```

### User Gesture Requirement

Browsers may automatically deny permission requests that are not initiated by a user gesture. Consumers should call `request` from a click, tap, or equivalent direct interaction rather than from a mount effect or background task.

### Promise And Callback Compatibility

Modern implementations can return a promise from `Notification.requestPermission`. Older Safari implementations may use the callback form and return `undefined`. The hook passes a resolver callback and then checks whether the returned value is thenable, allowing both forms to settle the same internal promise.

If a promise-based implementation rejects, the hook resolves with the browser's current `Notification.permission` value. This prevents a caller from being left waiting indefinitely and keeps the UI aligned with the browser's final state.

## State Model

The hook exposes a deliberately small state model:

```mermaid
stateDiagram-v2
    [*] --> Initializing
    Initializing --> Unsupported: Notification API absent
    Initializing --> Available: Notification API detected
    Available --> PermissionDefault: permission is default
    Available --> Granted: permission is granted
    Available --> Denied: permission is denied
    PermissionDefault --> Granted: request succeeds
    PermissionDefault --> Denied: request denied
    Granted --> Denied: external browser change
    Denied --> Granted: external browser change
    PermissionDefault --> PermissionDefault: focus or visibility re-read
    Granted --> Granted: unchanged re-read
    Denied --> Denied: unchanged re-read
```

`permission` describes the browser's permission state, not whether a notification was successfully displayed. A consumer must still account for application policy, user preferences, and notification payload behavior.

## Integration Pattern

A typical consumer follows this sequence:

1. Render a notification settings control only when `supported` is true.
2. Show an enabled state when `permission` is `granted`.
3. Show an action to request permission when `permission` is `default`.
4. Explain that browser settings must be changed externally when `permission` is `denied`.
5. Call `request` directly from the user's action handler.
6. Use the returned value for immediate feedback while allowing the hook's state update to drive subsequent renders.

```typescript
function NotificationPermissionControl() {
  const { supported, permission, request } = useNotificationPermission();

  if (!supported) {
    return null;
  }

  if (permission === 'granted') {
    return <p>Desktop notifications are enabled.</p>;
  }

  if (permission === 'denied') {
    return <p>Notifications are blocked in the browser settings.</p>;
  }

  return (
    <button type="button" onClick={() => void request()}>
      Enable desktop notifications
    </button>
  );
}
```

## Lifecycle And Cleanup

The effect returns a cleanup function that:

- Marks the asynchronous Permissions API query as cancelled.
- Removes the `change` listener if the query resolved before unmount.
- Removes the document `visibilitychange` listener.
- Removes the window `focus` listener.

The cancellation flag is important because the Permissions API query can resolve after the component has unmounted. Without it, the hook could attach a listener to an unmounted instance.

## Server Rendering And Hydration

The hook is marked as client-only and does not read browser globals during render. Browser detection occurs inside `useEffect`, where `window`, `navigator`, `document`, and `Notification` can be checked safely.

This produces a predictable initial render:

- `supported` is `false`.
- `permission` is `default`.
- The first client-side effect updates both values if notifications are available.

Consumers should avoid treating the initial `default` value as proof that the user has not made a permission decision until the client-side synchronization has run.

## Browser Compatibility Considerations

- The Notification API may be absent, including in server-rendered execution and browser contexts that do not support page notifications.
- The Permissions API is optional. Failure to query it is intentionally ignored because visibility and focus synchronization remain available.
- Callback-style and promise-style permission requests are both supported.
- Permission state is controlled by the browser and may change outside the application.
- Permission requests should be initiated by a user gesture.

## Testing Guidance

Tests for consumers or the hook should cover:

- Initial state before the client effect runs.
- Unsupported environments where `window.Notification` is absent.
- Successful detection and reading of `Notification.permission`.
- Permission changes received through `PermissionStatus`.
- Permission changes detected after visibility and focus events.
- Cleanup before an asynchronous Permissions API query resolves.
- Callback-style permission requests.
- Promise-style permission requests.
- Rejected permission promises falling back to the current browser permission.
- Calls to `request` in response to a user interaction.

Browser APIs should be mocked at the boundary. Tests should verify observable hook state and listener cleanup rather than implementation-specific render counts.

## Operational And Maintenance Notes

The module has no application configuration, network requests, persistence, or backend dependency. Its behavior is determined by the browser APIs available in the runtime and by the React lifecycle of the consuming component.

When changing this module, preserve the following invariants:

- Do not access browser-only globals during render.
- Keep permission reads centralized in the synchronization callback.
- Do not attach asynchronous permission listeners after unmount.
- Ensure every request path settles its returned promise.
- Continue supporting browsers that expose only the callback request form.
- Keep the browser's permission value authoritative after a request completes.

## Source And Ownership

The implementation documented here is provided by the OpenFrame OSS Library rather than defined in this application repository. For exact source behavior and changes, consult the verified [use-notification-permission implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-notification-permission.ts).

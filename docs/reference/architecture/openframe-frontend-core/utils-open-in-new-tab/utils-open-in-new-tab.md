# Utils Open In New Tab

The Utils Open In New Tab module provides a small React event-handler factory for links embedded in interactive rows, cells, or other controls where the surrounding element is itself a link. It prevents the originating click from navigating the current page and delegates new-tab behavior to the shared navigation utility in OpenFrame Frontend Core.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. Its implementation is in [`open-in-new-tab.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/open-in-new-tab.ts).

## Module Scope

The module contains one public function:

- `openInNewTab(href: string)`: returns a React mouse-event handler that cancels the original click and opens the supplied URL in a new browser tab.

The module does not render UI, perform data fetching, manage application state, or resolve routes itself. It is an adapter between a React click event and the shared new-tab navigation path.

## Architecture Overview

`openInNewTab` is intentionally thin. The utility owns event interception, while `executeNewTabNavigation` owns the actual browser or runtime-aware navigation operation.

```mermaid
flowchart LR
    Caller["Link or table-cell caller"] --> Factory["openInNewTab(href)"]
    Factory --> Handler["Returned MouseEvent handler"]
    Handler --> Prevent["preventDefault()"]
    Handler --> Execute["executeNewTabNavigation"]
    Execute --> Browser["Browser new-tab navigation"]
```

### Responsibilities

| Concern | Owner | Behavior |
| --- | --- | --- |
| Capture the destination | `openInNewTab` | Closes over the supplied `href`. |
| Intercept the click | Returned handler | Calls `event.preventDefault()`. |
| Decide how to open a tab | `executeNewTabNavigation` | Uses the shared navigation implementation. |
| Perform browser navigation | Shared navigation implementation | Uses runtime-aware navigation when a runtime exists, otherwise calls `window.open`. |
| Render a link or control | Calling component | Supplies the handler to the relevant React element. |

## Core Component

### `openInNewTab`

**Signature:**

```typescript
openInNewTab(href: string): (event: MouseEvent) => void
```

The function accepts a destination string and returns a handler rather than opening the destination immediately. This shape allows a caller to assign the result to a React element's click callback while preserving the destination for the eventual user interaction.

#### Handler Behavior

When the returned handler receives a mouse event, it performs two operations in order:

1. It calls `preventDefault()` so the current-page link behavior does not run.
2. It calls `executeNewTabNavigation` with the captured `href` and `runtime: null`.

The handler does not call `stopPropagation()`. Consequently, event propagation remains governed by the surrounding component tree; only the browser's default navigation is canceled by this utility.

## Interaction With Shared Navigation

The shared `executeNewTabNavigation` function is defined in the OpenFrame Frontend Core chat navigation utilities. With the explicit `runtime: null` supplied by this module, the shared function takes its non-runtime path and invokes the browser's new-window API with a `_blank` target and the navigation feature string calculated by the shared implementation.

```mermaid
sequenceDiagram
    participant User as User
    participant Control as React link or cell
    participant Handler as Returned handler
    participant Nav as executeNewTabNavigation
    participant Browser as Browser

    User->>Control: Click destination control
    Control->>Handler: MouseEvent
    Handler->>Handler: preventDefault()
    Handler->>Nav: runtime null, href
    Nav->>Browser: window.open(href, _blank, features)
    Browser-->>User: New tab opens when permitted
```

This separation keeps browser-opening policy in one shared navigation utility while allowing this module to provide a convenient event-handler API for nonstandard link layouts.

## Data Flow

The module carries only one application value, the destination `href`. No transformation or validation is performed in `openInNewTab`; the value is passed to the shared navigation function unchanged.

```mermaid
flowchart TD
    Input["Destination href"] --> Closure["Captured by openInNewTab"]
    Closure --> Event["User click produces MouseEvent"]
    Event --> Cancel["Default navigation canceled"]
    Closure --> Navigation["executeNewTabNavigation receives href"]
    Navigation --> Target["Browser opens a new tab"]
```

### Input and Output Characteristics

| Item | Description |
| --- | --- |
| Input | A string representing the destination to open. |
| Factory result | A function compatible with a React mouse-click callback. |
| Event side effect | Prevents the event's default browser action. |
| Navigation side effect | Requests a new tab through the shared navigation utility. |
| Return value from the event handler | `void`. |
| Local state | None. |

## Typical Integration Pattern

A component can create the handler when it has a destination and attach it to a control inside a larger linked row. The exact element and UI presentation remain the caller's responsibility.

```tsx
const destination = '/customers/example';
const handleOpen = openInNewTab(destination);

return <button type="button" onClick={handleOpen}>Open in new tab</button>;
```

For a component that renders repeatedly, the caller should follow its normal React callback and memoization conventions. The utility itself does not memoize the returned handler.

## Process Flow

The complete process is short but has an important ordering requirement: the default action must be canceled before the new-tab request is delegated.

```mermaid
flowchart TD
    Start["User activates control"] --> Event["React invokes returned handler"]
    Event --> Cancel["Cancel current-page default action"]
    Cancel --> Delegate["Delegate to shared navigation utility"]
    Delegate --> RuntimeCheck{{"Runtime available?"}}
    RuntimeCheck -->|"No, runtime is null"| WindowOpen["Call window.open with _blank"]
    RuntimeCheck -->|"Yes in other callers"| RuntimeNavigation["Use runtime-aware external navigation"]
    WindowOpen --> Result["Browser handles new-tab request"]
    RuntimeNavigation --> Result
```

The `Yes` branch is included to show the shared utility's broader contract. `openInNewTab` specifically selects the `runtime: null` branch.

## Security and Browser Considerations

- The utility does not sanitize, normalize, or validate `href`; callers are responsible for supplying an appropriate destination.
- The new-tab request is initiated from the user click handler, which preserves the browser's user-gesture context.
- Browser popup-blocking policies can still prevent a new tab from opening. The utility does not expose a success or failure result from `window.open`.
- Because the default action is canceled, the surrounding link does not also navigate the current tab through its native behavior.
- Event propagation is not stopped. If an ancestor has its own click behavior, that behavior may still run unless the caller handles it separately.

## Testing Considerations

Tests for callers or for the utility should verify the observable contract:

1. Calling `openInNewTab` returns a function.
2. Invoking that function calls `preventDefault` exactly for the handled event.
3. The captured `href` is delegated to the shared new-tab navigation path.
4. The current page is not navigated by the original link default action.
5. The handler does not require a chat runtime because it explicitly passes `runtime: null`.

When testing at the browser boundary, mock `window.open` and assert the `_blank` target. The feature-string details should be asserted against the shared navigation utility's contract rather than duplicated in this module's tests.

## Maintenance Guidance

Keep this module small and focused on click handling. Changes to browser target names, window features, runtime-aware routing, or external-link policy belong in `executeNewTabNavigation` and its related shared navigation utilities. Changes here should generally be limited to event semantics and the adapter's public signature.

The primary source of truth is the implementation in the OpenFrame OSS Library repository. This application consumes that library artifact at the pinned package reference recorded for OpenFrame OSS Frontend: `@flamingo-stack/openframe-frontend-core` version `0.0.977` from the configured package preview URL.

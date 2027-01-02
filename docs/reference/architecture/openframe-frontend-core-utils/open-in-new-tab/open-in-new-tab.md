# Open In New Tab

The Open In New Tab module provides a small React-compatible click-handler factory for links that must open a destination in a separate browser tab. It prevents the browser's default link action and delegates the actual tab creation to the shared `executeNewTabNavigation` helper from the OpenFrame frontend core library.

The module contains one public function, `openInNewTab`. It is part of the `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by applications in the OpenFrame OSS Frontend repository.

## Purpose

OpenFrame interfaces frequently render rows that are links themselves while also exposing a secondary action to open the same destination separately. Calling `openInNewTab` creates a handler for that secondary action without duplicating browser-navigation logic in each component.

The module is intentionally narrow:

- It accepts a destination string.
- It returns a React mouse-event handler.
- It cancels the event's default navigation.
- It invokes the shared new-tab navigation path with no chat runtime.
- It does not mutate application state or return a navigation result.

## Module Location and Ownership

The implementation is supplied by the OpenFrame OSS Library rather than being defined directly in the OpenFrame OSS Frontend application.

- **Library artifact:** `@flamingo-stack/openframe-frontend-core`
- **Library source:** [open-in-new-tab.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/open-in-new-tab.ts)
- **Frontend dependency version:** `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`
- **Primary integration domain:** React event handling and browser tab navigation

## Architecture Overview

Open In New Tab is an adapter between a UI event and the library's common navigation implementation. The adapter fixes the navigation context to `runtime: null`, which selects the browser-oriented branch of `executeNewTabNavigation`.

```mermaid
flowchart LR
    UserAction["User activates an open-in-new-tab control"] --> HandlerFactory["openInNewTab(href)"]
    HandlerFactory --> EventHandler["Returned mouse-event handler"]
    EventHandler --> NavigationHelper["executeNewTabNavigation"]
    NavigationHelper --> BrowserBranch["Browser new-tab branch"]
    BrowserBranch --> BrowserApi["window.open with target _blank"]
```

## Public API

### `openInNewTab`

Creates a click handler that opens a destination in a new browser tab.

```typescript
function openInNewTab(href: string): (event: MouseEvent) => void
```

#### Input

| Parameter | Type | Description |
| --- | --- | --- |
| `href` | `string` | The destination passed to the shared navigation helper. |

The function does not normalize, validate, or rewrite `href`. URL policy and any destination-specific behavior remain the responsibility of the shared navigation path or the caller.

#### Returned Handler

The returned handler accepts a React `MouseEvent` and returns `void`. On invocation it performs two operations in order:

1. Calls `event.preventDefault()` so the current link action does not navigate the existing tab.
2. Calls `executeNewTabNavigation` with the supplied `href` and `runtime: null`.

It does not call `stopPropagation`, so parent handlers may still observe the event. It also does not inspect modifier keys, mouse buttons, or the event target.

## Component Interaction

The function is a closure: the destination is captured when the factory is called, and the event is only required when the returned handler runs.

```mermaid
sequenceDiagram
    participant Control as "Link control"
    participant Handler as "Returned handler"
    participant Navigation as "executeNewTabNavigation"
    participant Browser as "Browser"
    Control->>Handler: "Receives click event"
    Handler->>Handler: "preventDefault()"
    Handler->>Navigation: "href and runtime null"
    Navigation->>Browser: "window.open with _blank and computed features"
    Browser-->>Control: "Current tab remains on its page"
```

## Navigation Flow

The shared helper has two execution modes. Open In New Tab deliberately uses the browser mode by passing `runtime: null`.

```mermaid
flowchart TD
    Start["Returned handler runs"] --> Prevent["Prevent default link navigation"]
    Prevent --> Delegate["Delegate href to executeNewTabNavigation"]
    Delegate --> RuntimeCheck{{"Is a chat runtime available?"}}
    RuntimeCheck -->|"No, runtime is null"| WindowOpen["Call window.open"]
    RuntimeCheck -->|"Yes, in other callers"| RuntimeNavigation["Resolve runtime-aware navigation"]
    WindowOpen --> NewTab["Open target _blank with new-tab features"]
    RuntimeNavigation --> NewTab
```

For this module, the `runtime` decision is always the first branch: `runtime` is explicitly `null`, so `window.open` is selected by the shared helper. Other callers of `executeNewTabNavigation` may provide a runtime and therefore follow a different path, but that behavior is outside this module's API.

## Event Semantics

### Default Action Cancellation

The handler calls `preventDefault` before delegating. This matters when the control is rendered as an anchor or inside a link-like component: without cancellation, the browser could also navigate the current tab, creating a competing navigation with the new tab.

The module does not prevent propagation. Applications that need to isolate the action from row-level click behavior must add that policy at the component boundary or use an event wrapper that explicitly stops propagation.

### Browser Tab Creation

The shared helper invokes `window.open` with:

- The captured destination as the URL.
- `_blank` as the target.
- Features returned by the shared `newTabFeatures` logic.

The exact feature string is owned by the shared navigation implementation and is not duplicated in this module. This keeps new-tab behavior consistent across the frontend library.

### Popup Blocking

Because tab creation is performed in response to the user event, callers should invoke the returned handler directly from the interaction that initiated it. Delaying the call through an asynchronous operation can cause browsers to classify the operation as a popup and block it. The function does not report whether the browser accepted or blocked the request.

## Typical Usage

A component can create the handler from a destination and assign the returned function to an interactive control.

```tsx
import { openInNewTab } from '@flamingo-stack/openframe-frontend-core/utils/open-in-new-tab';

function OpenRecordAction({ href }: { href: string }) {
  return (
    <a href={href} onClick={openInNewTab(href)}>
      Open in new tab
    </a>
  );
}
```

The example preserves a normal `href` for semantics and progressive enhancement while using the handler to replace the default same-tab action when JavaScript is active. The actual import alias may vary with the consuming application's package configuration.

## Data and Control Boundaries

Open In New Tab has no persistent state, network request, storage access, or application-level side effect beyond browser navigation.

| Boundary | Responsibility |
| --- | --- |
| Caller | Supplies the destination and attaches the returned handler to a suitable control. |
| Open In New Tab | Cancels default navigation and binds the destination to a mouse-event handler. |
| `executeNewTabNavigation` | Chooses runtime-aware or browser-based navigation and computes tab features. |
| Browser | Enforces popup policies and creates the new tab when permitted. |

## Design Considerations

### Why Use a Factory?

The factory captures `href` once and returns a handler with the exact event shape expected by React. This makes the call site concise and prevents every consumer from repeating `preventDefault` and delegation logic.

### Why Pass a Null Runtime?

The module is a general UI utility, not a chat-runtime integration point. Passing `null` makes that intent explicit and selects the shared browser implementation. It also allows the helper to remain the single place where tab-opening behavior is configured.

### Why Delegate Instead of Calling `window.open` Directly?

Direct calls would duplicate target and feature policy across the component library. Delegation centralizes new-tab behavior and allows the shared navigation helper to support runtime-aware callers without changing this module's public API.

## Error and Edge-Case Behavior

The implementation does not add defensive handling around the input or browser API.

- An empty or malformed string is passed to the shared helper unchanged.
- A browser that blocks the popup determines the resulting behavior; no error is returned.
- A missing or unsuitable event attachment is a caller integration error.
- The handler does not check whether the click is primary, modified, or keyboard-generated.
- The handler does not stop bubbling.

Callers that require URL validation, authorization checks, analytics, modifier-key handling, or propagation control should perform those concerns before or around this utility.

## Testing Guidance

Tests for consumers should verify observable behavior at the integration boundary:

1. Render the control with a known destination.
2. Trigger the click through the component's event system.
3. Confirm that the default event action was prevented.
4. Confirm that the shared navigation path was invoked with the expected destination.
5. Confirm that the current-tab navigation was not performed by the control itself.

When testing the library utility directly, mock the shared navigation helper or the browser boundary rather than asserting implementation details of browser feature strings. Feature-string behavior belongs to the shared navigation helper and should be tested there.

## Operational Checklist

When adding or reviewing an Open In New Tab action:

- Use a stable, already-resolved destination.
- Attach the returned handler to the same interactive control whose default navigation must be replaced.
- Keep the interaction synchronous so browser popup policies recognize it as user initiated.
- Add explicit propagation handling if the control is nested in a clickable row.
- Add separate validation or authorization checks when the destination is user supplied.
- Avoid reimplementing `window.open` or tab feature construction at the call site.

## Summary

Open In New Tab is a deliberately small boundary utility. It turns a destination into a React mouse-event handler, prevents same-tab navigation, and routes the request through the OpenFrame frontend library's standard new-tab implementation. Its lack of state and policy makes it reusable, while its delegation keeps browser behavior consistent with other navigation entry points.

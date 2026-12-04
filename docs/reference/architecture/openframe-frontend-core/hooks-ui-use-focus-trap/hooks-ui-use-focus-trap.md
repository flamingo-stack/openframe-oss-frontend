# Hooks Ui Use Focus Trap

The Hooks Ui Use Focus Trap module provides keyboard-focus management for overlay surfaces in OpenFrame. Its exported `useFocusTrap` hook activates initial focus, handles Escape, optionally cycles Tab and Shift+Tab within a container, and restores focus when the surface closes. The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` library consumed by this application.

Source: [`use-focus-trap.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-focus-trap.ts)

## Purpose and Scope

Hooks Ui Use Focus Trap addresses the interaction contract shared by modal and non-modal overlays:

- Move focus into an active surface without scrolling the page.
- Keep keyboard focus within the surface when containment is enabled.
- Forward Escape to an optional caller without stopping propagation.
- Restore focus to the element that was active before the surface opened.
- Avoid stealing focus from a newer dialog or another surface during teardown.
- Keep event handling scoped to the active container so stacked overlays do not interfere with one another.

The hook does not render markup, set ARIA attributes, manage visibility, or decide whether an overlay is open. The consuming component owns those concerns.

## Module Architecture

The module is a small adapter between React lifecycle effects and a DOM element supplied by the consuming overlay.

```mermaid
flowchart LR
    Consumer["Overlay component"] --> Hook["useFocusTrap hook"]
    Hook --> Ref["Container RefObject"]
    Hook --> Effects["React effects"]
    Effects --> Focus["Initial and restored focus"]
    Effects --> Listener["Container keydown listener"]
    Listener --> Selector["Focusable element query"]
    Library["OpenFrame Frontend Core library"] --> Hook
```

### Runtime Ownership

| Concern | Owner | Behavior |
| --- | --- | --- |
| Overlay rendering and visibility | Consumer | Supplies the container and `active` state. |
| Focus lifecycle | `useFocusTrap` | Captures, assigns, and conditionally restores focus. |
| Keyboard policy | `useFocusTrap` | Handles Escape and optional Tab containment. |
| Escape side effect | Consumer callback | Receives `onEscape` when Escape occurs inside the surface. |
| Accessibility semantics | Consumer | Must provide suitable dialog, navigation, labeling, and modality semantics. |

## Core Components

### `UseFocusTrapOptions`

`UseFocusTrapOptions` configures the behavior of `useFocusTrap`.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `onEscape` | `() => void` | Not set | Called when Escape is pressed while focus is inside the container. Escape is otherwise left untouched. |
| `contain` | `boolean` | `true` | When enabled, Tab and Shift+Tab cycle through visible focusable descendants. When disabled, focus may leave through Tab, while Escape, initial focus, and guarded restoration remain active. |

### `useFocusTrap`

Signature:

```typescript
useFocusTrap(
  containerRef: RefObject<HTMLElement | null>,
  active: boolean,
  options?: UseFocusTrapOptions,
): void
```

Parameters:

- `containerRef`: A React ref whose current value is the overlay container.
- `active`: Enables the focus lifecycle when `true`; no listener or focus operation is installed when `false`.
- `options`: Optional Escape callback and containment policy.

The hook returns `void`. Consumers observe its effects through the browser focus state and their own Escape handler.

## Container Contract

The container element must be script-focusable with `tabIndex={-1}`. This is required even when the surface contains buttons or links.

A click or tap on a non-focusable part of an overlay can move focus to the nearest focusable ancestor. Making the container script-focusable ensures that the container remains an event target. Without `tabIndex={-1}`, focus can fall to the document body and the container-scoped listener can no longer receive Escape or Tab events.

The container should also be the element whose descendants represent the complete keyboard scope of the surface. If content is rendered outside that subtree, it is not included in focus discovery or event handling.

## Activation Lifecycle

When `active` changes to `true`, the hook performs the following operations:

1. Reads the current container from `containerRef`.
2. Stores `document.activeElement` as the restoration target.
3. Finds visible focusable descendants using the module selector.
4. Focuses the first visible focusable descendant, or the container when none exists.
5. Registers a `keydown` listener directly on the container.

The focus operation uses `preventScroll: true`, so opening the surface does not unexpectedly reposition the page.

```mermaid
flowchart TD
    Start["Active becomes true"] --> Read["Read container ref"]
    Read --> Available{"Container available?"}
    Available -->|"No"| Stop["Leave DOM unchanged"]
    Available -->|"Yes"| Save["Save document active element"]
    Save --> Discover["Discover visible focusable descendants"]
    Discover --> Initial{"Focusable descendant exists?"}
    Initial -->|"Yes"| First["Focus first descendant"]
    Initial -->|"No"| Container["Focus container"]
    First --> Listen["Attach container keydown listener"]
    Container --> Listen
```

## Focusable Element Discovery

The hook searches descendants matching this selector:

```typescript
const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');
```

After querying, it filters elements with `getClientRects().length > 0`. This excludes elements that are not currently rendered or visible according to layout. Disabled controls, elements with `tabindex="-1"`, and focusable element types not covered by the selector are not included in the cycle.

The query is repeated for each Tab event rather than cached. This allows dynamically added, removed, disabled, or hidden controls to participate using their current state.

## Keyboard Behavior

The listener is attached to the container rather than the document. As a result, it responds only while focus is inside the surface. This is important for stacked overlays: a dialog opened above a navigation surface does not leak its Escape event into the surface underneath.

```mermaid
sequenceDiagram
    participant User as "User"
    participant Container as "Overlay container"
    participant Hook as "Focus trap listener"
    participant Consumer as "Overlay component"
    User->>Container: "Press keyboard key"
    Container->>Hook: "Dispatch keydown"
    alt "Escape"
        Hook->>Consumer: "Invoke onEscape when provided"
        Hook-->>User: "Allow event to continue"
    else "Tab with containment"
        Hook->>Hook: "Recompute visible focusables"
        Hook-->>User: "Move focus to the opposite boundary when needed"
    else "Other key or containment disabled"
        Hook-->>User: "Allow browser behavior"
    end
```

### Escape

When `event.key` is `Escape`, the hook invokes the latest `onEscape` callback if one exists. It deliberately does not call `preventDefault()` or `stopPropagation()`. This pass-through behavior allows document-level listeners to continue receiving Escape when the consumer does not handle it locally.

Because the listener is container-scoped, Escape is handled only when focus is within the active surface.

### Tab and Shift+Tab

Tab containment runs only when `contain` is `true`:

- Forward Tab from the last focusable descendant moves to the first.
- Shift+Tab from the first descendant, or from the container itself, moves to the last.
- If no visible focusable descendants exist, Tab is prevented and focus returns to the container.
- All other Tab transitions use the browser's normal focus behavior.

The implementation does not intercept Tab when `contain` is `false`. This supports non-modal surfaces such as a sidebar whose surrounding application chrome must remain reachable.

## Deactivation and Guarded Restoration

When the hook deactivates or its effect is replaced, it removes the container listener. It then restores the previously focused element only if all of the following conditions hold:

- A previous focus target was recorded.
- That target is still connected to the document.
- Current focus is null, on `document.body`, or still inside the closing container.

This guard prevents a closing overlay from stealing focus from a newer dialog. It also handles the case where the surface unmounts and focus falls back to the document body.

```mermaid
flowchart TD
    Close["Surface deactivates"] --> Remove["Remove container listener"]
    Remove --> Target["Read current focus"]
    Target --> Guard{"Previous target connected and current focus is safe?"}
    Guard -->|"Yes"| Restore["Restore previous focus without scrolling"]
    Guard -->|"No"| Preserve["Preserve current focus owner"]
```

## Stable Callback Handling

The hook stores `onEscape` in a ref and refreshes that ref after each commit. The keydown listener therefore reads the latest callback without being torn down and recreated whenever a consumer supplies a new inline function.

This separation is important because recreating the trap effect can repeat initial focus and unexpectedly pull focus back into the surface. The listener effect depends on the container ref, `active`, and `contain`, while callback freshness is handled independently.

## Typical Integration

A consumer should provide a stable container ref and the required `tabIndex` value:

```tsx
import { useRef } from 'react';
import { useFocusTrap } from '@flamingo-stack/openframe-frontend-core';

function ExampleOverlay({ open, close }: { open: boolean; close: () => void }) {
  const containerRef = useRef<HTMLDivElement>(null);

  useFocusTrap(containerRef, open, {
    onEscape: close,
    contain: true,
  });

  return (
    <div ref={containerRef} tabIndex={-1} role="dialog" aria-modal="true">
      <button type="button" onClick={close}>
        Close
      </button>
    </div>
  );
}
```

For a non-modal surface, set `contain` to `false` while retaining `tabIndex={-1}` and an Escape policy:

```tsx
useFocusTrap(containerRef, open, {
  onEscape: close,
  contain: false,
});
```

The examples illustrate the hook contract; the consumer remains responsible for rendering the correct accessibility attributes and focusable controls for its surface.

## Dependency and Packaging Context

Hooks Ui Use Focus Trap is not implemented in the application repository itself. It is assembled from the upstream OpenFrame Frontend Core artifact:

- Artifact: `@flamingo-stack/openframe-frontend-core`
- Consumed by: OpenFrame OSS Frontend web application
- Resolved package source: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`
- Direct runtime foundation in this file: React `useEffect`, `useRef`, and `RefObject`

The hook has no network, storage, NATS, or application-data dependency. Its runtime effects are limited to the supplied DOM subtree and the document's active element.

## Operational Invariants

Maintainers should preserve these invariants when changing the hook:

1. The keydown listener remains scoped to the container.
2. Escape continues to pass through unless the browser or consumer explicitly handles it elsewhere.
3. Focus operations continue to use `preventScroll: true`.
4. Focus restoration remains guarded against focus ownership by a newer overlay.
5. Focusable descendants are evaluated from current DOM state during keyboard handling.
6. `tabIndex={-1}` remains a documented and enforced consumer requirement.
7. Callback updates do not cause unnecessary listener teardown or initial-focus repetition.

## Testing Considerations

Tests for consumers or future changes should cover:

- Activation focuses the first visible control.
- Activation focuses the container when no eligible control exists.
- Forward Tab wraps from the last control to the first.
- Shift+Tab wraps from the first control or container to the last.
- An empty surface prevents Tab from escaping and refocuses the container.
- `contain: false` leaves Tab traversal unchanged.
- Escape invokes the current callback and does not require event propagation to be stopped.
- Deactivation restores focus when focus remains in the closing surface.
- Deactivation does not steal focus from a newly opened dialog.
- Unmounted or disconnected restoration targets are ignored.
- Dynamic visibility and disabled-state changes are reflected in subsequent Tab handling.

## Summary

Hooks Ui Use Focus Trap supplies the reusable focus lifecycle for OpenFrame overlays. It combines container-scoped keyboard handling, dynamic focusable-element discovery, configurable Tab containment, pass-through Escape behavior, and guarded restoration. Correct integration depends primarily on assigning `tabIndex={-1}` to the container and allowing the owning component to define the surface's accessibility semantics and close behavior.

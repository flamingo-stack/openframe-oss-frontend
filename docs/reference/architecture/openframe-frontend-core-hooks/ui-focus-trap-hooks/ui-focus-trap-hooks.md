# Ui Focus Trap Hooks

The Ui Focus Trap Hooks module provides a small, container-scoped React hook for managing keyboard focus inside transient overlay surfaces. It belongs to the OpenFrame Frontend Core library and is used by applications in `apps/web` for surfaces such as mobile navigation panels, sliding sidebars, burger menus, and modal-like overlays.

The module exposes one option type and one hook:

- `UseFocusTrapOptions` describes Escape handling and whether Tab navigation is contained.
- `useFocusTrap` activates initial focus, keyboard handling, and guarded focus restoration for a referenced container.

The implementation source is maintained in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-focus-trap.ts).

## Purpose and Responsibilities

Ui Focus Trap Hooks addresses the focus-management problems that occur when an overlay is opened without changing the browser's page location:

1. It moves focus into the active surface without scrolling the page.
2. It optionally cycles `Tab` and `Shift+Tab` among visible focusable descendants.
3. It invokes an application callback when Escape is pressed inside the surface.
4. It restores focus to the element that was active before activation, but only when doing so will not interrupt another surface that opened afterward.
5. It keeps keyboard handling scoped to the active container, making stacked overlays safer.

The hook does not render markup, manage open state, or close the surface by itself. The caller owns the container element, the `active` state, and the `onEscape` action.

## Public API

### `UseFocusTrapOptions`

```typescript
export interface UseFocusTrapOptions {
  onEscape?: () => void;
  contain?: boolean;
}
```

#### `onEscape`

Optional callback invoked when Escape is pressed while focus is inside the container. The hook deliberately does not call `preventDefault()` or `stopPropagation()` for Escape. This allows document-level listeners to continue receiving the event.

#### `contain`

Controls Tab cycling:

- `true` or omitted: Tab and Shift+Tab are contained within the surface.
- `false`: Tab is allowed to leave the surface, while Escape handling, initial focus, and guarded restoration remain enabled.

The default is `true`. Non-modal surfaces such as a sliding sidebar can set `contain: false` when another layer, such as a persistent header, must remain keyboard reachable.

### `useFocusTrap`

```typescript
useFocusTrap(
  containerRef: RefObject<HTMLElement | null>,
  active: boolean,
  options?: UseFocusTrapOptions,
): void
```

| Parameter | Description |
| --- | --- |
| `containerRef` | Ref whose current element is the focus-management boundary. |
| `active` | Enables the trap when `true`; when `false`, the hook has no active listener. |
| `options` | Optional Escape callback and Tab-containment behavior. |

The hook returns `void`. Its effects are applied to the referenced DOM element and to the browser's active element.

## Required Container Contract

The container **must** use `tabIndex={-1}`. This is a functional requirement, not merely an accessibility preference.

A user can click or tap a non-focusable area inside an overlay. In that situation, the browser may move focus to the nearest focusable ancestor. With `tabIndex={-1}`, that ancestor can be the container, so the container's `keydown` listener continues to observe Escape and Tab. Without the attribute, focus can fall to `body`, and the listener becomes unable to receive keyboard events from the surface.

A typical integration has this shape:

```tsx
const panelRef = useRef<HTMLElement>(null);

useFocusTrap(panelRef, isOpen, {
  onEscape: closePanel,
  contain: true,
});

return (
  <aside ref={panelRef} tabIndex={-1} aria-hidden={!isOpen}>
    {/* Overlay content */}
  </aside>
);
```

The example shows the integration contract; the hook does not require a particular element type, styling system, or close-state implementation.

## Architecture Overview

Ui Focus Trap Hooks is an application-facing adapter around browser focus APIs. It depends on React effect and ref primitives and on the shared `FOCUSABLE_SELECTOR` used to identify keyboard-focusable descendants.

```mermaid
flowchart LR
    Caller["Overlay component"] --> Hook["useFocusTrap"]
    Caller --> Ref["Container ref"]
    Hook --> React["React useEffect and useRef"]
    Hook --> Selector["FOCUSABLE_SELECTOR"]
    Hook --> Browser["DOM focus and keydown APIs"]
    Browser --> Surface["Active overlay surface"]
```

### Dependency Roles

- **React:** `useEffect` installs and removes DOM behavior, while `useRef` stores the latest Escape callback without rebuilding the trap for every callback identity change.
- **Container ref:** Supplies the boundary element and gives the hook a stable place to attach the listener.
- **`FOCUSABLE_SELECTOR`:** Centralizes the definition of descendants considered focusable by the hook.
- **Browser DOM:** Provides `document.activeElement`, `querySelectorAll`, `getClientRects`, focus, and keyboard events.

## Activation and Deactivation Flow

The activation effect runs only when `active` is true and the ref resolves to an element. It records the prior focus target, focuses the first visible focusable descendant, and falls back to the container itself.

```mermaid
flowchart TD
    Start["Effect runs"] --> Active{"Active?"}
    Active -->|"No"| Idle["No listener or focus change"]
    Active -->|"Yes"| Container{"Container exists?"}
    Container -->|"No"| Idle
    Container -->|"Yes"| Remember["Remember document.activeElement"]
    Remember --> Find["Find visible focusable descendants"]
    Find --> Initial["Focus first descendant"]
    Initial --> Fallback{"First descendant exists?"}
    Fallback -->|"Yes"| Listen["Attach container keydown listener"]
    Fallback -->|"No"| FocusContainer["Focus container"]
    FocusContainer --> Listen
    Listen --> Deactivate["Effect cleanup"]
    Deactivate --> Remove["Remove keydown listener"]
    Remove --> RestoreGuard["Evaluate guarded restore"]
    RestoreGuard --> Restore{"Focus still belongs to surface?"}
    Restore -->|"Yes"| Previous["Restore previous focus"]
    Restore -->|"No"| Preserve["Preserve current focus"]
```

All programmatic focus calls use `{ preventScroll: true }`, so opening and closing an overlay does not unexpectedly reposition the page.

## Focusable Element Discovery

The hook computes focusable elements when it needs them rather than taking one snapshot at activation time:

1. Query descendants of the container with `FOCUSABLE_SELECTOR`.
2. Convert the result to an array of `HTMLElement` values.
3. Keep only elements whose `getClientRects().length` is greater than zero.

Recomputing on each relevant key press means dynamically mounted or removed controls are reflected in the Tab order. The visibility test excludes elements that do not currently participate in layout, such as hidden or detached visual states.

The container itself is not included in this descendant list. It is treated separately as the fallback target and as a valid starting point for reverse traversal.

## Keyboard Interaction

The keydown handler is attached directly to the container rather than to `document`. This creates a stacking-safe boundary: an overlay above the current surface can handle its own Escape event without leaking that event into the surface underneath.

```mermaid
sequenceDiagram
    participant User as User
    participant Surface as Overlay container
    participant Hook as Focus trap
    participant Browser as Browser focus
    User->>Surface: Press key
    alt Escape
        Surface->>Hook: keydown Escape
        Hook->>Hook: Invoke latest onEscape callback
        Hook-->>Surface: Do not prevent or stop event
    else Tab with containment
        Surface->>Hook: keydown Tab
        Hook->>Hook: Recompute visible focusables
        alt No focusable descendants
            Hook->>Browser: Prevent default and focus container
        else At a cycle boundary
            Hook->>Browser: Prevent default and focus opposite boundary
        else Interior focus position
            Hook-->>Browser: Allow native Tab behavior
        end
    else Tab without containment
        Surface->>Hook: keydown Tab
        Hook-->>Browser: Allow native Tab behavior
    end
```

### Escape

When `e.key` is `Escape`, the hook invokes the current callback, if one exists, and returns. It intentionally leaves the event otherwise untouched. This supports both local close behavior and document-level coordination.

The callback is read through `onEscapeRef`. A separate effect refreshes that ref after commits, so callers can pass an inline callback without causing the activation effect to tear down, restore focus, and reinitialize on every render.

### Forward Tab

When containment is enabled and the current element is the last visible focusable descendant, the hook prevents the browser's default behavior and focuses the first descendant.

At any other position, native browser Tab behavior is preserved.

### Reverse Tab

When containment is enabled and the current element is either the first visible focusable descendant or the container itself, the hook prevents the default behavior and focuses the last descendant.

This container check is important after a click on a non-focusable area has left focus on the `tabIndex={-1}` container.

### No Focusable Descendants

If the active surface has no visible focusable descendants, a contained Tab press is prevented and focus is returned to the container. This prevents focus from escaping while still providing a stable keyboard target.

## Guarded Focus Restoration

On deactivation, the hook removes its listener and conditionally restores focus to the element that was active at activation time. Restoration occurs only when all of the following are true:

- A previous focus target was recorded.
- That target is still connected to the document.
- Current focus is null, on `document.body`, or inside the deactivated container.

If focus has moved to another dialog or overlay, the guard does nothing. This prevents a lower surface from stealing focus from a newer surface, including transitions such as a navigation footer opening an SSO modal.

```mermaid
flowchart TD
    Cleanup["Surface deactivates"] --> Target["Read previously focused element"]
    Target --> Connected{"Target exists and is connected?"}
    Connected -->|"No"| Keep["Keep current focus"]
    Connected -->|"Yes"| Current["Read current active element"]
    Current --> Inside{"Current is null, body, or inside surface?"}
    Inside -->|"Yes"| ReturnFocus["Focus previous target without scrolling"]
    Inside -->|"No"| Keep
```

## Non-Modal and Modal Usage

### Modal-Like Surface

Use the default containment behavior for a modal or a surface that must keep keyboard focus within its controls:

```tsx
useFocusTrap(dialogRef, open, {
  onEscape: onClose,
});
```

The first visible control receives focus when the dialog activates. Tab and Shift+Tab wrap at the two ends of the visible focusable list.

### Non-Modal Sliding Surface

Set `contain: false` when the surface should manage its initial focus and Escape behavior but allow keyboard navigation to reach controls outside the surface:

```tsx
useFocusTrap(sidebarRef, open, {
  onEscape: onClose,
  contain: false,
});
```

This mode is useful for a sliding sidebar whose surrounding header remains intentionally clickable or keyboard accessible. It does not disable the container contract or guarded restoration.

## Lifecycle and Dependency Behavior

The activation effect depends on `containerRef`, `active`, and `contain`.

- Changing `active` starts or cleans up the trap.
- Changing `contain` rebuilds the handler with the new Tab policy.
- Changing the ref object rebuilds the effect if the caller supplies a different ref object.
- Changing `onEscape` does not rebuild the activation effect. The latest callback is copied into a ref after each commit.

The callback-ref effect is declared before the trap effect. This ordering ensures that, during the same effect flush, the listener's callback ref is refreshed before the trap's behavior is established.

## Accessibility and Interaction Considerations

- Provide a meaningful focusable control inside the surface whenever possible so activation lands on a useful target.
- Keep the container at `tabIndex={-1}` even when the surface currently has no controls.
- Use `onEscape` to connect the hook to the surface's existing close or dismiss state.
- Prefer `contain: true` for modal interaction and `contain: false` only when leaving the surface is intentional.
- Do not assume that activation alone makes a surface semantically modal. The caller remains responsible for attributes such as `role`, accessible naming, visibility, and whether background content is inert.
- Because Escape is passed through, verify that any document-level Escape handler does not unintentionally perform a second action.

## Testing Guidance

Tests for an integration using Ui Focus Trap Hooks should cover the following observable behaviors:

1. Activating the surface focuses the first visible focusable descendant.
2. Activating a surface with no visible focusables focuses the container.
3. The container has `tabIndex={-1}` and receives keyboard events after a background click.
4. Forward Tab wraps from the last focusable element to the first when containment is enabled.
5. Reverse Tab wraps from the first focusable element or the container to the last.
6. Tab is not intercepted when `contain` is false.
7. A contained Tab with no focusable descendants keeps focus on the container.
8. Escape invokes the latest callback without preventing default or stopping propagation.
9. Deactivation restores the prior focus target when focus remains in the surface, on `body`, or is otherwise absent.
10. Deactivation does not steal focus from a newer dialog or overlay.
11. Focus restoration and initial focus do not scroll the page.
12. Dynamically added or removed focusable descendants are reflected in subsequent Tab handling.

## Failure Modes and Diagnostics

| Symptom | Likely cause | Diagnostic direction |
| --- | --- | --- |
| Escape works only when a control is focused | The container is missing `tabIndex={-1}` or the event is outside the container | Inspect the rendered container and `document.activeElement`. |
| Tab escapes a modal | `contain` is false, or focus is not at a recognized boundary | Verify the option and the focusable selector results. |
| The page scrolls when the trap activates | Focus is being moved by another effect or handler without `preventScroll` | Trace competing focus calls. |
| A newly opened dialog loses focus | Cleanup restored focus without a valid stacking transition | Check whether the newer dialog's element is outside the deactivated container. |
| Escape callback uses stale state | The caller is not updating state correctly, or the callback fires outside the container | Confirm that the callback ref is updated after the relevant render and that focus remains inside the surface. |
| No control receives initial focus | Descendants are absent, hidden, or not matched by `FOCUSABLE_SELECTOR` | Inspect layout visibility and the shared selector definition. |

## Design Summary

Ui Focus Trap Hooks intentionally keeps its scope narrow: it coordinates focus and keyboard boundaries for one overlay container, while the consuming component controls rendering, state, semantics, and close behavior. Its most important invariants are the `tabIndex={-1}` container contract, dynamic discovery of visible focusables, pass-through Escape events, and guarded restoration that respects newer overlays.

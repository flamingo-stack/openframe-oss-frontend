# Ui Menu Tab Out Hooks

The Ui Menu Tab Out Hooks module provides keyboard-focus behavior for menus that use Radix-style menu content. Its `useMenuTabOut` hook intercepts an unmodified Tab or Shift+Tab pressed inside menu content, closes the menu synchronously, and transfers focus to the next or previous tabbable element relative to the menu trigger.

The implementation belongs to the OpenFrame Frontend Core library consumed by OpenFrame OSS Frontend applications. The source file is [`use-menu-tab-out.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-menu-tab-out.ts).

## Purpose And Scope

Ui Menu Tab Out Hooks addresses the gap between browser Tab behavior and menu primitives that intentionally keep focus inside a menu while it is open. It coordinates four responsibilities:

- Detecting an eligible forward or backward Tab gesture.
- Determining the focus destination beside the menu trigger.
- Closing the menu without allowing an exit animation to retain a stale focus target.
- Coordinating immediate focus movement with the menu primitive's close-auto-focus callback.

The hook does not render menu elements, own menu state, or define the tabbable-element selector. The caller supplies the controlled `open` state, its setter, and a reference to the trigger element.

## Architecture Overview

```mermaid
flowchart TD
    MenuContent["Menu Content"] -->|"onKeyDown"| LeaveOnTab["leaveOnTab"]
    LeaveOnTab -->|"unmodified Tab"| TabOutTarget["tabOutTarget"]
    TabOutTarget -->|"next or previous tabbable element"| PendingTarget["Pending focus target"]
    LeaveOnTab -->|"flushSync setOpen false"| MenuState["Controlled menu state"]
    MenuState -->|"close lifecycle"| SettleCloseFocus["settleCloseFocus"]
    SettleCloseFocus -->|"prevent default autofocus"| FocusMove["Focus movement"]
    FocusMove -->|"focus or select"| Destination["Adjacent control or trigger"]
```

### Component Responsibilities

| Component | Responsibility | Source |
| --- | --- | --- |
| `useMenuTabOut` | Coordinates keyboard handling, menu closure, pending focus, and close lifecycle behavior. | OpenFrame Frontend Core library |
| `tabOutTarget` | Finds the next or previous eligible focus target around the trigger, including dialog wrapping rules. | OpenFrame Frontend Core library |
| Menu content caller | Connects `leaveOnTab` to key handling and `settleCloseFocus` to close auto-focus. | Consuming application |
| Menu trigger | Supplies the fallback focus target and the reference point for tab order. | Consuming application |

## Public Hook Contract

### `useMenuTabOut`

```typescript
useMenuTabOut(options: MenuTabOutOptions): {
  leaveOnTab: (event: KeyboardEvent<HTMLElement>) => boolean;
  settleCloseFocus: (event: Event) => boolean;
}
```

The options object has the following shape:

```typescript
type MenuTabOutOptions = {
  open: boolean;
  setOpen: (open: boolean) => void;
  triggerRef: RefObject<HTMLElement | null>;
};
```

#### Inputs

- `open`: The menu's currently rendered controlled state. It is also used to determine whether the close request was accepted by the host.
- `setOpen`: The state transition used to close the menu.
- `triggerRef`: A reference to the menu trigger. The trigger is the fallback destination when the computed target is unavailable.

#### Returned Handlers

- `leaveOnTab`: Attach to the menu content's key-down path. It returns `true` when it consumes an unmodified Tab or Shift+Tab and `false` for other keys or modified Tab gestures.
- `settleCloseFocus`: Attach to the menu content's close-auto-focus path. It returns `true` when the close resulted from a consumed Tab and prevents the menu primitive from replacing the chosen focus destination.

## Internal State And Invariants

The hook maintains two refs:

- `closedByTab`: Stores the pending target and whether focus was already moved by the key handler. A `null` value means the current close was not initiated by this hook.
- `openNow`: Stores the latest committed `open` value. This distinguishes an accepted synchronous close from a controlled host that ignored or delayed the close request.

The pending record has this conceptual shape:

```typescript
type TabbedOut = {
  target: HTMLElement | null;
  moved: boolean;
};
```

The main invariants are:

1. A non-Tab key never changes menu state or focus state.
2. Modified Tab gestures using Alt, Control, or Meta are not consumed.
3. A consumed Tab always prevents the browser's default action and stops propagation.
4. A focus target is used only while it remains connected to the document.
5. The menu primitive's automatic return to the trigger is suppressed when this hook owns the close.
6. A stale pending target is cleared when a controlled menu remains open after a close request.

## Keyboard And Focus Flow

```mermaid
sequenceDiagram
    participant User
    participant Content as Menu Content
    participant Hook as useMenuTabOut
    participant Utility as tabOutTarget
    participant Host as Menu State Host
    participant Radix as Close Lifecycle
    participant Target as Focus Destination
    User->>Content: Press Tab or Shift+Tab
    Content->>Hook: Call leaveOnTab
    Hook->>Hook: Reject modified Tab gestures
    Hook->>Utility: Resolve adjacent tabbable element
    Utility-->>Hook: Return target or null
    Hook->>Content: Prevent default and stop propagation
    Hook->>Host: Synchronously request close
    Host-->>Hook: Commit closed or keep open
    alt Close is committed
        Hook->>Target: Move focus immediately
        Radix->>Hook: Call settleCloseFocus
        Hook->>Radix: Prevent default autofocus
    else Host keeps menu open
        Hook->>Hook: Retain pending state briefly
        Hook->>Hook: Clear target on next animation frame if still open
    end
```

### Eligible Key Events

The hook consumes only an event whose `key` is `Tab` and whose Alt, Control, and Meta modifiers are all absent. Shift is intentionally allowed because it selects the backward direction. For a rejected event, the hook returns `false` without preventing default behavior.

For an accepted event, the hook:

1. Calculates a target using the trigger and the Shift direction.
2. Records that target in `closedByTab`.
3. Disables the current content animation so the outgoing content does not remain in a fading focusable state.
4. Calls `setOpen(false)` inside `flushSync`.
5. Either moves focus immediately or waits for the close lifecycle, depending on the committed state.

## Target Resolution

`tabOutTarget` receives the trigger and a backward flag derived from `event.shiftKey`. It searches the nearest focus-trap scope, or the document when no trap exists, and keeps only elements that are the trigger or tabbable in the relevant popup layer.

The utility then selects the adjacent candidate:

- Forward Tab selects the candidate after the trigger.
- Shift+Tab selects the candidate before the trigger.
- A dialog trap wraps from one end to the other.
- The document does not wrap, allowing focus to leave the page toward browser chrome at the end.
- If the trigger is not in the candidate list, the utility returns `null`.

The hook treats a disconnected target as unavailable and falls back to the trigger. This protects against a target being removed during menu closure or navigation.

## Close Coordination

### Accepted Close

When the `open` ref reflects a committed close after `flushSync`, the hook marks the pending record as moved and calls `moveFocus` during the original key press. This is important because a fading menu may remain mounted momentarily; moving focus immediately prevents a subsequent key press from landing on a menu row that is visually leaving.

The later `settleCloseFocus` call still runs. It prevents the menu primitive's default autofocus, clears the pending record, and leaves focus unchanged because `moved` is already `true`.

### Deferred Or Rejected Close

A controlled host can ignore the close request or keep `open` set to `true`. In that case, the hook does not move focus immediately. It schedules a next-animation-frame check:

- If the menu closes before the check, the close lifecycle can settle focus.
- If the menu remains open and the pending record is still the same record, the hook clears the record and restores the content animation.

Clearing the record prevents a later unrelated close from consuming a stale destination. If the host eventually closes the menu, the normal close-auto-focus lifecycle determines the final behavior rather than an old Tab gesture.

### Close Auto-Focus

`settleCloseFocus` checks whether the current close was initiated by `leaveOnTab`. If not, it returns `false`, allowing the menu primitive's ordinary behavior. If it was initiated by the hook, it:

1. Clears the pending record.
2. Prevents the primitive's default focus restoration.
3. Moves focus only when the key handler has not already moved it.
4. Returns `true` to indicate that the event was handled.

## Input Selection Behavior

After focusing the destination, `moveFocus` checks whether it is an `HTMLInputElement`. If so, it selects the input's existing text. This mirrors native browser Tab behavior, where the newly focused field is ready for replacement rather than leaving the caret at an unexpected position.

If no valid adjacent target exists, the hook focuses the trigger when it is available. If neither target nor trigger exists, focus is not forced onto another element.

## Integration Pattern

A consuming menu should connect both returned handlers to its content lifecycle. The exact prop names depend on the menu primitive, but the behavioral pattern is:

```typescript
const { leaveOnTab, settleCloseFocus } = useMenuTabOut({
  open,
  setOpen,
  triggerRef,
});

return (
  <MenuContent
    onKeyDown={leaveOnTab}
    onCloseAutoFocus={settleCloseFocus}
  />
);
```

The integration must preserve the controlled relationship between `open` and `setOpen`. If a caller invokes the key handler but does not connect the close-auto-focus handler, the menu primitive may move focus back to the trigger and override the intended tab order.

## Process Flow

```mermaid
flowchart TD
    Start["Key down in menu content"] --> IsTab{{"Unmodified Tab?"}}
    IsTab -->|"No"| PassThrough["Return false"]
    IsTab -->|"Yes"| Resolve["Resolve adjacent target"]
    Resolve --> Record["Record target and moved false"]
    Record --> Stop["Prevent default and stop propagation"]
    Stop --> DisableAnimation["Disable exit animation"]
    DisableAnimation --> Close["flushSync setOpen false"]
    Close --> IsClosed{{"Did open commit false?"}}
    IsClosed -->|"Yes"| Move["Mark moved and focus target"]
    IsClosed -->|"No"| Wait["Check next animation frame"]
    Wait --> StillOpen{{"Still open with same pending record?"}}
    StillOpen -->|"Yes"| Clear["Clear pending record and restore animation"]
    StillOpen -->|"No"| CloseLifecycle["Allow close lifecycle to settle"]
    Move --> CloseLifecycle
    CloseLifecycle --> PreventAutoFocus["Prevent default autofocus"]
    PreventAutoFocus --> Complete["Focus remains at tab destination"]
```

## Accessibility Considerations

Ui Menu Tab Out Hooks supports the expected menu-button exit behavior by allowing Tab to move beyond the menu rather than trapping the user on a menu row. It also handles reverse traversal with Shift+Tab and avoids competing focus movements from modal traps or menu-library autofocus.

The implementation deliberately does not consume modified Tab gestures. This leaves application-specific shortcuts and assistive-technology interactions to the surrounding system. Consumers should still ensure that the trigger is keyboard reachable and that the menu content exposes the close lifecycle expected by the hook.

## Failure Modes And Edge Cases

| Situation | Behavior |
| --- | --- |
| Enter, Escape, arrow key, or another non-Tab key | Handler returns `false`; the surrounding menu handles the event. |
| Alt+Tab, Control+Tab, or Meta+Tab | Handler returns `false`; the gesture is not treated as menu exit. |
| No adjacent target | Focus falls back to the trigger when possible. |
| Target removed during close | A disconnected target is discarded and the trigger is used instead. |
| Menu is inside a focus trap | Target resolution wraps at the trap boundary. |
| Menu is at the document boundary | Target resolution does not wrap beyond the page. |
| Close request is ignored by a controlled host | Pending state is cleared on the next animation frame and the animation is restored. |
| Menu primitive tries to autofocus the trigger after close | `settleCloseFocus` prevents that default when the close came from Tab. |
| Destination is an input | The input is focused and its text is selected. |

## Testing Guidance

Tests for consumers or for changes to this hook should cover at least:

- Forward Tab and backward Shift+Tab traversal.
- Modified Tab rejection.
- Default prevention and propagation stopping for consumed events.
- Synchronous closure and immediate focus movement.
- The close-auto-focus callback preventing duplicate focus movement.
- Disconnected target fallback to the trigger.
- Input selection after focus movement.
- Focus-trap wrapping and non-wrapping document boundaries.
- A controlled menu that remains open after `setOpen(false)`.
- Restoration of the content animation after a rejected close.

## Dependency And Ownership Notes

The hook is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. OpenFrame OSS Frontend consumes that artifact through the pinned package preview version recorded for the application. The local application owns menu composition and state wiring, while the library owns the reusable keyboard and focus coordination described here.

The module has no documented child modules in the provided module tree. Related UI hooks in the same library may provide adjacent interaction behavior, but no additional cross-module documentation links are included here because their documentation files were not verified in this generation run.

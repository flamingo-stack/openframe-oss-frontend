# Ui Menu Trigger Tooltip Hooks

The Ui Menu Trigger Tooltip Hooks module documents the `useMenuTriggerTooltip` React hook from the OpenFrame frontend core library. The hook coordinates the open state of a menu and the tooltip attached to the menu trigger without allowing the two overlays to conflict.

The implementation is supplied at runtime by the `@flamingo-stack/openframe-frontend-core` artifact consumed from OpenFrame OSS Library. The pinned package reference for this frontend is `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

## Purpose

A menu trigger commonly needs two independent interaction layers:

- A menu that opens when the user activates the control.
- A tooltip that explains the control when the user hovers over it or reaches it with keyboard focus.

`useMenuTriggerTooltip` keeps those layers separate while enforcing a predictable priority rule: an open menu suppresses its tooltip. It also filters out focus that was returned to the trigger after a pointer-based menu selection, because that focus is not keyboard-visible focus.

The hook is intended for a component that renders the same element as both the menu trigger and the tooltip trigger. Its returned `triggerProps` must be spread onto that shared tooltip trigger rather than onto individual menu rows.

## Source And Ownership

- **Library:** OpenFrame OSS Library
- **Artifact:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** [`use-menu-trigger-tooltip.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-menu-trigger-tooltip.ts)
- **Hook:** `useMenuTriggerTooltip`
- **Execution context:** Client-side React component

The source file imports React types and the `useCallback`, `useMemo`, `useRef`, and `useState` hooks. It has no network, storage, NATS, or application-data dependency. Its behavior is local to the trigger element and the menu and tooltip open-state callbacks supplied by the consuming UI.

## Architecture Overview

The hook acts as a small state coordinator between a menu primitive, a tooltip primitive, and the shared trigger element. The menu and tooltip states are intentionally separate so that opening one does not accidentally make the other appear, while the menu-open transition explicitly dismisses the tooltip.

```mermaid
flowchart LR
    Consumer["Menu And Tooltip Consumer"] --> Hook["useMenuTriggerTooltip"]
    Hook --> MenuState["Menu Open State"]
    Hook --> TooltipState["Tooltip Open State"]
    Hook --> TriggerProps["Shared Trigger Pointer Props"]
    MenuState --> MenuPrimitive["Menu Primitive"]
    TooltipState --> TooltipPrimitive["Tooltip Primitive"]
    TriggerProps --> Trigger["Menu And Tooltip Trigger"]
    MenuPrimitive --> Trigger
    TooltipPrimitive --> Trigger
```

### Responsibilities

The hook is responsible for:

1. Tracking whether the menu is open.
2. Tracking whether the tooltip is open.
3. Closing the tooltip whenever the menu opens.
4. Rejecting tooltip-open requests while the menu is open.
5. Rejecting tooltip-open requests unless the trigger is hovered or has keyboard-visible focus.
6. Closing the menu synchronously during a render in which `disabled` becomes true.
7. Preventing the returned tooltip state from being open while disabled.
8. Recording non-touch pointer presence on the shared trigger.

The consuming component remains responsible for rendering the menu and tooltip primitives, wiring the returned callbacks to those primitives, and applying the returned pointer handlers to the trigger.

## Public API

### Function Signature

```typescript
useMenuTriggerTooltip(disabled?: boolean): {
  menuOpen: boolean;
  onMenuOpenChange: (next: boolean) => void;
  tooltipOpen: boolean;
  onTooltipOpenChange: (next: boolean) => void;
  triggerProps: {
    onPointerMove: (event: React.PointerEvent) => void;
    onPointerLeave: () => void;
  };
}
```

The `disabled` argument defaults to `false`.

### Return Values

| Value | Type | Behavior |
| --- | --- | --- |
| `menuOpen` | `boolean` | Current menu state. It is forced closed when `disabled` is true. |
| `onMenuOpenChange` | `(next: boolean) => void` | Updates the menu state. Opening the menu also closes the tooltip. |
| `tooltipOpen` | `boolean` | Current tooltip state, additionally masked to `false` while disabled. |
| `onTooltipOpenChange` | `(next: boolean) => void` | Accepts tooltip state changes only when the menu is closed and the trigger is hovered or keyboard-focused visibly. |
| `triggerProps` | object | Stable pointer handlers for the shared trigger. |

## State Model

There are two React state variables and one mutable interaction marker:

- `menuOpen` is managed with `useState(false)`.
- `tooltipOpen` is managed with `useState(false)`.
- `hoveredRef` is managed with `useRef(false)` and records whether a non-touch pointer is currently over the trigger.

The state is deliberately not collapsed into one overlay state. A menu and a tooltip can receive independent open-change callbacks from their respective UI primitives, but the hook applies a one-way coordination rule whenever the menu opens.

```mermaid
stateDiagram-v2
    [*] --> BothClosed
    BothClosed --> TooltipOpen: "Valid hover or visible focus"
    BothClosed --> MenuOpen: "Menu opens"
    TooltipOpen --> BothClosed: "Tooltip closes or trigger leaves"
    TooltipOpen --> MenuOpen: "Menu opens and tooltip closes"
    MenuOpen --> BothClosed: "Menu closes"
    MenuOpen --> BothClosed: "Disabled render closes menu"
    TooltipOpen --> BothClosed: "Disabled output masks tooltip"
```

## Tooltip Eligibility

`onTooltipOpenChange` treats opening and closing differently:

- A request to close the tooltip is accepted.
- A request to open the tooltip is accepted only if the menu is closed and at least one of the following is true:
  - `hoveredRef.current` is true.
  - `document.activeElement` is an `HTMLElement` matching the `:focus-visible` selector.

This prevents unrelated focus events from opening a tooltip. In particular, focus returned to the trigger after a mouse or touch menu selection is rejected when it is not `:focus-visible`.

The focus check reads `document.activeElement`, so it runs in the browser and is consistent with the hook's client-only module declaration.

## Pointer Tracking

The returned `triggerProps` contains two handlers:

- `onPointerMove` sets `hoveredRef.current` to true for every pointer type except `touch`.
- `onPointerLeave` sets `hoveredRef.current` to false.

Touch movement is ignored because touch interaction does not represent persistent hover. The handlers are memoized with an empty dependency list, so the returned object and its callbacks remain stable across renders.

```mermaid
flowchart TD
    PointerMove["Pointer Moves On Trigger"] --> PointerType{{"Touch Pointer?"}}
    PointerType -->|"Yes"| Ignore["Keep Hover Marker Unchanged"]
    PointerType -->|"No"| MarkHovered["Set Hover Marker True"]
    PointerLeave["Pointer Leaves Trigger"] --> ClearHovered["Set Hover Marker False"]
    MarkHovered --> TooltipRequest["Tooltip Open Request"]
    ClearHovered --> TooltipRequest
```

## Menu Coordination

`onMenuOpenChange` always stores the requested menu state. When `next` is true, it also calls `setTooltipOpen(false)` immediately. This is the primary conflict-prevention mechanism: opening the menu dismisses an existing tooltip rather than allowing both overlays to remain active.

A subsequent tooltip-open request is still rejected while `menuOpen` is true. This protects against delayed or duplicate open notifications from the tooltip primitive.

```mermaid
sequenceDiagram
    participant User
    participant Trigger
    participant Hook
    participant Menu
    participant Tooltip
    User->>Trigger: Hover or keyboard focus
    Trigger->>Hook: Tooltip open request
    Hook->>Tooltip: Open when interaction is eligible
    User->>Trigger: Activate menu
    Trigger->>Hook: Menu open request
    Hook->>Menu: Store menu open state
    Hook->>Tooltip: Close tooltip
    User->>Menu: Select a menu row
    Menu->>Trigger: Return focus after pointer selection
    Trigger->>Hook: Tooltip open request
    Hook-->>Tooltip: Reject non-visible focus request
```

## Disabled Behavior

The `disabled` argument controls both visible states:

1. During rendering, if `menuOpen` is true and `disabled` is true, the hook calls `setMenuOpen(false)`. The source comment explains that this is intentional: the disabling render must not commit with the menu still open, and a menu opened while disabled must not commit as open.
2. The returned `tooltipOpen` value is computed as `tooltipOpen && !disabled`, so the consumer never receives `true` for the tooltip while disabled.
3. The open-change callbacks themselves do not separately inspect `disabled`; the returned state and render-time menu close enforce the externally visible disabled behavior.

Consumers should also pass the disabled state to their menu and trigger primitives when those primitives support a disabled property. The hook's responsibility is to keep its coordinated state consistent; it does not render or disable DOM elements itself.

## Interaction Flow

The normal interaction flow is:

1. The consumer calls `useMenuTriggerTooltip(disabled)`.
2. The consumer connects `menuOpen` and `onMenuOpenChange` to the menu primitive.
3. The consumer connects `tooltipOpen` and `onTooltipOpenChange` to the tooltip primitive.
4. The consumer spreads `triggerProps` onto the shared tooltip trigger, which is also the menu trigger.
5. A non-touch pointer move records hover eligibility.
6. A keyboard-visible focus is recognized through the browser's `:focus-visible` state.
7. The tooltip opens only when eligible and the menu is closed.
8. Menu opening closes the tooltip immediately.
9. Disabled state closes the menu during the disabling render and masks the tooltip state.

```mermaid
flowchart TD
    Render["Render Hook With Disabled State"] --> Wire["Wire Returned States And Callbacks"]
    Wire --> Pointer["Apply Trigger Props"]
    Pointer --> Interaction{{"User Interaction"}}
    Interaction -->|"Eligible Hover Or Focus"| TooltipOpen["Tooltip May Open"]
    Interaction -->|"Menu Activation"| MenuOpen["Menu Opens"]
    MenuOpen --> Dismiss["Tooltip Closes"]
    Dismiss --> MenuVisible["Menu Remains Visible"]
    Render --> Disabled{{"Disabled?"}}
    Disabled -->|"Yes"| CloseMenu["Menu State Closes And Tooltip Is Masked"]
    Disabled -->|"No"| Ready["Normal Coordination"]
```

## Integration Guidance

The hook is designed for a shared-trigger composition. The important wiring rules are:

- Spread `triggerProps` on the tooltip trigger element, which is also the menu trigger.
- Do not spread `triggerProps` on menu rows. Rows are not the hover or focus target that the hook coordinates.
- Use `menuOpen` as the menu's controlled open value and `onMenuOpenChange` as its change handler.
- Use `tooltipOpen` as the tooltip's controlled open value and `onTooltipOpenChange` as its change handler.
- Pass the same disabled condition to the hook and the rendered menu or trigger controls.

A framework-specific menu or tooltip library is not hard-coded into the hook. This keeps the hook reusable with the consuming application's chosen primitives while making the interaction policy explicit.

## Behavioral Invariants

The following invariants should hold for every consumer:

- The tooltip is never reported open while `disabled` is true.
- The tooltip cannot open while `menuOpen` is true.
- Opening the menu closes the tooltip.
- Touch movement does not create hover eligibility.
- Pointer leave clears hover eligibility.
- A tooltip-open request with neither hover nor `:focus-visible` focus is ignored.
- The menu is not allowed to commit open in the render that observes it as disabled.
- The hook does not manage menu row focus or selection; it only handles the trigger-level tooltip policy.

## Testing Considerations

Tests for a consumer or the library hook should cover these observable cases:

1. The initial menu and tooltip states are closed.
2. Opening the menu closes an already-open tooltip.
3. A tooltip-open request is rejected while the menu is open.
4. A non-touch pointer move enables a tooltip-open request.
5. Touch pointer movement does not enable a tooltip-open request by itself.
6. Pointer leave removes hover eligibility.
7. Keyboard-visible focus enables a tooltip-open request.
8. Programmatic or pointer-returned focus that does not match `:focus-visible` does not open the tooltip.
9. Setting `disabled` closes an open menu.
10. Setting `disabled` makes the returned tooltip state false.
11. Re-enabling the hook does not implicitly reopen either overlay.
12. The trigger handlers remain usable when the menu and tooltip share one trigger element.

Because the focus helper reads browser globals, tests that exercise keyboard focus should run in a DOM-capable environment and set `document.activeElement` through realistic focus operations where possible.

## Performance And Lifecycle Notes

The hook uses memoization only where callback identity matters:

- `onMenuOpenChange` is memoized with no dependencies.
- `onTooltipOpenChange` is recreated when `menuOpen` changes because its acceptance rule depends on the current menu state.
- `triggerProps` is memoized with no dependencies.

The hover marker is held in a ref rather than state, so pointer movement does not cause a render. Menu and tooltip visibility changes do cause normal React state updates. There are no effects, subscriptions, timers, asynchronous operations, or cleanup handlers in the implementation.

## Limitations And Boundaries

The hook does not:

- Render a menu, tooltip, trigger, or tooltip content.
- Provide tooltip text or positioning.
- Manage menu item selection, focus movement, or keyboard navigation.
- Detect disabled state from a DOM element; the caller supplies `disabled`.
- Persist overlay state across mounts.
- Coordinate multiple menu triggers with one another.
- Add accessibility labels or roles.

Those concerns remain with the consuming components and their menu and tooltip primitives. The hook provides the state and event policy needed to make one trigger behave correctly across hover, keyboard, pointer selection, menu opening, and disabled transitions.

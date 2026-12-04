# Hooks Ui Use Nav Menus

The Hooks Ui Use Nav Menus module provides the interaction state and DOM prop bindings for a row of disclosure menus, such as site-header dropdowns and mega menus. It is implemented in the OpenFrame frontend core library and consumed at runtime by frontend applications in this repository.

The hook coordinates click and hover activation, delayed opening and closing, keyboard dismissal, outside-pointer dismissal, focus restoration, and route-change invalidation. It deliberately models menus as plain disclosures rather than an arrow-key roving menu: keyboard users move through the rendered DOM with Tab, while Enter and Space activate a button trigger through the browser's normal click behavior.

The source file is [`use-nav-menus.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-nav-menus.ts) in `@flamingo-stack/openframe-frontend-core`.

## Module Responsibilities

Hooks Ui Use Nav Menus exposes one React hook and four public TypeScript interfaces:

- `UseNavMenusOptions` describes the host route and hover timing policy.
- `NavMenuTriggerProps` describes the props returned for each trigger element.
- `NavMenuPanelProps` describes the props returned for each panel element.
- `UseNavMenusResult` exposes the current menu, an imperative close operation, and prop factories.
- `useNavMenus` owns the state machine and document-level interaction listeners.

The module does not render buttons, panels, icons, links, or menu content. The consuming component supplies those elements and spreads the generated props onto them.

## Architecture Overview

The hook sits between the host navigation row and the rendered trigger and panel elements. It keeps element references internally so global events can identify the active menu and restore focus when necessary.

```mermaid
flowchart LR
    Host["Navigation Row"] --> Hook["useNavMenus"]
    Options["Pathname And Timing Options"] --> Hook
    Hook --> TriggerProps["Trigger Props"]
    Hook --> PanelProps["Panel Props"]
    TriggerProps --> Trigger["Menu Trigger"]
    PanelProps --> Panel["Menu Panel"]
    Document["Document Keyboard And Pointer Events"] --> Hook
    Hook --> State["Open Menu State"]
```

## State Model

Only one menu can be open at a time. The internal state is either `null` or an object containing:

- `id`: the logical identifier supplied to `getTriggerProps` and `getPanelProps`.
- `pathname`: the route on which the menu was opened.

The returned `openId` is the stored identifier when its pathname matches the current `pathname`; otherwise it is `null`. When a mismatch is detected, the hook clears the stale state during render. This prevents a route transition from displaying one frame of a panel belonging to the previous route and prevents returning to that route from reopening an old menu.

The hook also maintains two registries:

- A trigger registry maps menu identifiers to their mounted `HTMLElement` instances.
- A panel registry maps menu identifiers to their mounted `HTMLElement` instances.

Two timers implement hover intent:

- The open timer delays the first hover-open operation by `hoverOpenMs`.
- The close timer delays closing after the pointer leaves both the trigger and panel by `hoverCloseMs`.

A separate `openedByHover` reference records which menu was most recently opened by hover. This lets the first click after a hover claim the menu instead of unexpectedly closing it.

## Public Interfaces

### UseNavMenusOptions

```typescript
interface UseNavMenusOptions {
  pathname: string;
  hoverOpenMs?: number;
  hoverCloseMs?: number;
}
```

`pathname` is supplied by the host router. Any change invalidates the currently open menu. The default hover timings are 150 milliseconds for opening and 300 milliseconds for closing.

### NavMenuTriggerProps

```typescript
interface NavMenuTriggerProps {
  ref: RefCallback<HTMLElement>;
  'aria-expanded': boolean;
  'aria-controls': string;
  onClick: (event: ReactMouseEvent) => void;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
}
```

The trigger props provide the accessibility relationship and pointer behavior. The consuming trigger should be a button-like interactive element. `aria-expanded` reflects whether the trigger's menu is open, and `aria-controls` points to the corresponding generated panel identifier.

### NavMenuPanelProps

```typescript
interface NavMenuPanelProps {
  ref: RefCallback<HTMLElement>;
  id: string;
  inert: boolean;
  'data-state': 'open' | 'closed';
  onMouseEnter: () => void;
  onMouseLeave: () => void;
}
```

The panel props identify the panel and expose its visual and interaction state. A panel is active only when its identifier equals `openId`; all other panels receive `inert: true` and `data-state: 'closed'`.

### UseNavMenusResult

```typescript
interface UseNavMenusResult {
  openId: string | null;
  close: () => void;
  getTriggerProps: (id: string) => NavMenuTriggerProps;
  getPanelProps: (id: string) => NavMenuPanelProps;
}
```

`getTriggerProps` and `getPanelProps` must receive the same identifier for a trigger and its panel. The hook generates the shared relationship identifier using React's `useId` and the supplied menu identifier.

## Interaction Flow

The primary interaction paths are summarized below.

```mermaid
flowchart TD
    Start["Pointer Or Keyboard Interaction"] --> Trigger["Trigger Event"]
    Trigger --> Click["Click"]
    Trigger --> Hover["Mouse Enter"]
    Click --> Toggle["Toggle The Matching Menu"]
    Hover --> Existing{"Menu Already Open?"}
    Existing -->|"Yes"| Switch["Open The New Menu Immediately"]
    Existing -->|"No"| Delay["Wait For Hover Intent"]
    Delay --> Open["Open After Open Timer"]
    Switch --> Open
    Toggle --> Active["Update Open Menu"]
    Open --> Active
    Active --> Leave["Pointer Leaves Trigger Or Panel"]
    Leave --> CloseDelay["Wait For Close Timer"]
    CloseDelay --> Closed["Close Unless Pointer Re-enters"]
```

### Click Behavior

Click handling first clears pending timers. It then checks whether the menu was opened by hover:

1. If the pointer hover already opened the clicked menu, the click claims that menu and keeps it open.
2. The next click on that same menu closes it, following normal toggle behavior.
3. If another menu is open, clicking a different trigger switches directly to the clicked menu.
4. If the clicked menu is closed, it becomes the sole open menu.

This handling also covers touch-oriented behavior described in the implementation: a touch tap may produce a mouse-enter event before click, so clearing the open timer prevents a delayed callback from reopening a menu after the click closes it.

### Hover Behavior

Hovering a closed trigger starts the open timer. If the pointer remains on the trigger until the timer expires, that menu opens and is marked as hover-opened.

If another menu is already open, hovering a different trigger switches immediately rather than applying the first-open delay. This supports moving across a navigation row without forcing the user to wait for each adjacent menu.

Leaving either a trigger or its panel schedules a delayed close. Entering a trigger or panel cancels that close. The delay allows the pointer to cross the visual gap between a trigger and its panel.

### Escape And Focus Restoration

While a menu is open, the hook registers a document-level `keydown` listener. Pressing Escape:

1. Finds the trigger associated with the open identifier.
2. Closes the menu and clears timers.
3. Returns focus to the trigger without scrolling it into view.

The listener is installed only while `openId` is non-null and is removed when the menu closes or the hook unmounts.

### Outside Pointer Dismissal

While a menu is open, the hook also registers a document-level `pointerdown` listener. The event is ignored when its target is contained by any registered trigger or panel. A pointer-down outside all registered elements closes the menu.

This containment check is performed against every registered trigger and panel, not only the active pair. That prevents an interaction beginning in another mounted navigation element from being treated as an outside click before the browser dispatches the element's own handler.

## Component Interaction

A typical consumer creates one hook instance for a navigation row and derives props for each menu identifier.

```typescript
const { openId, close, getTriggerProps, getPanelProps } = useNavMenus({
  pathname,
  hoverOpenMs: 150,
  hoverCloseMs: 300,
});

const triggerProps = getTriggerProps('products');
const panelProps = getPanelProps('products');
```

The resulting relationship is:

```mermaid
sequenceDiagram
    participant User as User
    participant Trigger as Menu Trigger
    participant Hook as useNavMenus
    participant Panel as Menu Panel
    participant Doc as Document
    User->>Trigger: Move pointer onto trigger
    Trigger->>Hook: onMouseEnter()
    Hook->>Hook: Start open timer
    Hook->>Hook: Set openId after hover delay
    Hook-->>Trigger: aria-expanded becomes true
    Hook-->>Panel: data-state becomes open
    User->>Panel: Move pointer into panel
    Panel->>Hook: onMouseEnter()
    Hook->>Hook: Cancel close timer
    User->>Doc: Press Escape
    Doc->>Hook: keydown Escape
    Hook->>Hook: Close menu
    Hook->>Trigger: Restore focus without scrolling
```

## Route Changes And Cleanup

Route changes are handled through the pathname stored with the open menu rather than a pathname effect. This makes route invalidation synchronous with rendering. A route change therefore produces `openId: null` immediately and discards the stale entry.

Timer and listener cleanup occurs through several paths:

- `clearTimers` cancels both open and close timers.
- An effect cleanup cancels timers when the hook unmounts or its callback dependency changes.
- The document listener effect removes `keydown` and `pointerdown` listeners when there is no open menu, when the active menu changes, or when the hook unmounts.
- `close` always clears timers before clearing state.

Consumers should still unmount or stop rendering panels normally when their surrounding navigation component is removed. The callback refs remove detached elements from the internal registries.

## Accessibility And Semantics

Hooks Ui Use Nav Menus supplies several semantics but does not enforce the complete markup contract:

- Use a button or equivalent keyboard-accessible trigger so Enter and Space produce click events.
- Preserve the generated `aria-controls` value on the trigger and the generated `id` on the panel.
- Use `aria-expanded` to expose the trigger's current state to assistive technology.
- Treat `inert` as the inactive-panel signal and ensure the host styling and rendering strategy respect it.
- Provide visible focus styling on triggers because Escape returns focus to the trigger.
- Keep menu items in DOM order because the hook intentionally does not implement arrow-key roving focus.

The hook does not add `role`, `aria-haspopup`, focus trapping, keyboard navigation between menu items, or a specific positioning strategy. Those responsibilities belong to the consuming navigation components.

## Integration Guidance

When integrating the module:

1. Create one hook instance for the disclosure row.
2. Assign stable, unique identifiers to each menu.
3. Pass the same identifier to the matching trigger and panel prop factories.
4. Spread trigger props onto the interactive trigger and panel props onto the panel container.
5. Supply the current host-router pathname on every render.
6. Tune `hoverOpenMs` and `hoverCloseMs` only when the navigation design requires different intent thresholds.
7. Avoid replacing the generated handlers without reproducing their timer and dismissal behavior.
8. Ensure panels remain mounted or are mounted consistently enough for their callback refs to participate in outside-pointer detection.

## Operational Invariants

The implementation relies on the following invariants:

- At most one menu identifier is present in `openId`.
- An open menu always belongs to the current pathname.
- A pending open and pending close timer are mutually cleared before a new interaction is scheduled.
- Entering any registered trigger or panel cancels a pending close.
- Escape closes the active menu and focuses its trigger when that trigger is still mounted.
- A click after a hover-open does not immediately toggle the menu closed.
- No arrow-key roving behavior is introduced by this hook.

Violating these assumptions in a consumer, such as reusing an identifier for unrelated menus or bypassing the generated event handlers, can cause incorrect `aria-expanded` state, incorrect outside-click behavior, or focus restoration to the wrong element.

## Dependency And Ownership

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. The frontend application consumes that package rather than defining this hook locally. Changes to the hook should therefore be reviewed as shared-library behavior: they can affect site headers, dropdowns, mega menus, touch interactions, keyboard dismissal, and route transitions in every consuming application.

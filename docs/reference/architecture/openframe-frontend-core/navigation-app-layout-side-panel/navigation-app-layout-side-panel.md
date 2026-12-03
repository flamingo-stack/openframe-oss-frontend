# Navigation App Layout Side Panel

The Navigation App Layout Side Panel module provides the responsive, resizable secondary panel used by the OpenFrame application layout. It owns panel geometry and interaction state while allowing the host layout and header to coordinate opening, closing, docking, expansion, and collapse.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by this frontend. The source file is [app-layout-side-panel.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/app-layout-side-panel.tsx).

## Purpose And Scope

The module solves four related layout problems:

- It determines whether the panel is docked beside the work area, expanded across the work area, hidden, or shown as a mobile overlay.
- It keeps panel width within the available row width and the configured content minimum.
- It exposes imperative actions for header controls and panel content, including `toggle`, `close`, `collapse`, `expand`, `resize`, `drag`, and `release`.
- It supports keyboard and pointer resizing, reduced-motion preferences, and optional persistence through `localStorage`.

The panel does not fetch application data or define navigation entries. Its child render function supplies the panel contents, while this module supplies the layout state needed to render those contents correctly.

## Architecture Overview

The host layout calls `useAppLayoutSidePanel`, then passes the resulting state to `AppLayoutSidePanel`. The hook owns geometry because the application header may also need to read or change the panel state. The rendered panel delegates content rendering back to the caller through `config.children`.

```mermaid
flowchart TD
    HostLayout["Application Layout"] --> Hook["useAppLayoutSidePanel"]
    Header["Layout Header"] --> Hook
    Hook --> Resolver["resolveSidePanelLayout"]
    Hook --> Panel["AppLayoutSidePanel"]
    Panel --> Handle["Side Panel Resize Handle"]
    Panel --> Content["Configured Panel Content"]
    Handle --> ResizeGrip["PanelResizeGrip"]
    Hook --> Media["Viewport And Motion Media Queries"]
    Hook --> Storage["Session Or Local Storage"]
```

### Package And Runtime Context

The frontend consumes the `@flamingo-stack/openframe-frontend-core` artifact at the pinned package URL recorded for this application. The module therefore runs as shared library code inside the frontend rather than as application-specific page code. The shared library supplies the layout component, the resize grip, media-query hooks, and class-name utility used here.

## Core Public Components And Types

### `AppLayoutSidePanel`

`AppLayoutSidePanel` is the visual component. It:

- Returns no markup when the resolved mode is `hidden`.
- Renders an accessible `aside` region with a configurable label.
- Adds a vertical separator with `role="separator"` when docking is possible.
- Applies a fixed panel width while docked, peeking, or morphing between docked and full modes.
- Renders the configured child function with a reduced render state rather than exposing internal state details.
- Closes an opened panel when the user presses `Escape`, unless another handler has already prevented the event.

### `useAppLayoutSidePanel`

`useAppLayoutSidePanel(config, row)` is the stateful controller. It returns `null` when no configuration is supplied. Otherwise it returns `AppLayoutSidePanelState`, which combines resolved geometry with interaction actions.

The hook observes the layout row with `ResizeObserver`, reads viewport and reduced-motion media queries, tracks controlled or uncontrolled open state, and selects either persisted or page-local width state.

### `resolveSidePanelLayout`

`resolveSidePanelLayout` is a pure geometry function. It accepts the row width, viewport mode, open state, selected size, and minimum dimensions, then returns a `SidePanelLayout` containing:

- `mode`: the current visual mode.
- `width`: the panel body width to draw.
- `canDock`: whether the panel can sit beside the content.
- `maxDockedWidth`: the widest legal docked width.
- `dockedWidth`: the clamped width used by the docked column.

Because the function is pure, the mode-selection rules can be tested independently of React rendering.

### Configuration And Render State

`AppLayoutSidePanelConfig` includes the following important inputs:

| Option | Meaning |
| --- | --- |
| `children` | Render function receiving the panel width and public controls. |
| `minWidth` | Narrowest docked panel width. |
| `defaultWidth` | Initial and `expand` target width, clamped to at least `minWidth`. |
| `minContentWidth` | Minimum width reserved for the main content; defaults to 400 pixels. |
| `storageKey` | Optional key used to persist width and expanded state. |
| `collapsed` | Starts this page at the minimum without overwriting the user’s width elsewhere. |
| `label` | Accessible region name; defaults to `Side panel`. |
| `open` and `onOpenChange` | Optional controlled open state and change callback. |

The child render function receives `AppLayoutSidePanelRenderState`. It can display the current width and mode, offer a close control when `canClose` is true, and expose collapse or expansion controls according to `collapsesTo` and `canExpand`.

## Layout Modes

The mode is selected from viewport size, row width, open state, and the selected panel size.

| Mode | Conditions | Body width |
| --- | --- | --- |
| `docked` | Non-mobile layout with room for both minimum widths and no expanded size. | Clamped docked width. |
| `full` | Non-mobile layout without docking room but opened, or a dockable panel dragged beyond its maximum. | Row width minus two insets. |
| `hidden` | Mobile and not open, or non-mobile without docking room and not open. | Not rendered. |
| `overlay` | Mobile layout while open. | Full row width. |

An unmeasured row is treated as dockable. This keeps the initial render aligned with the common desktop case while the row is being measured.

```mermaid
flowchart TD
    Start["Resolve Available Layout"] --> Mobile{"Mobile viewport?"}
    Mobile -->|"Yes"| OpenMobile{"Panel open?"}
    OpenMobile -->|"Yes"| Overlay["Overlay"]
    OpenMobile -->|"No"| HiddenMobile["Hidden"]
    Mobile -->|"No"| Room{"Room for content and minimum panel?"}
    Room -->|"No"| OpenDesktop{"Panel open?"}
    OpenDesktop -->|"Yes"| Full["Full"]
    OpenDesktop -->|"No"| HiddenDesktop["Hidden"]
    Room -->|"Yes"| Expanded{"Size is expanded?"}
    Expanded -->|"Yes"| Full
    Expanded -->|"No"| Docked["Docked"]
```

## Width And Geometry Rules

Two constants define the primary geometry:

- `SIDE_PANEL_INSET` is 16 pixels. It separates a docked card from the window edge and header.
- `SIDE_PANEL_FRAME_WIDTH` is 2 pixels. It represents the two one-pixel borders around the docked body. The constant is exported for consumers that need to convert between card width and body width.

For a measured row, the available docked room is calculated as:

```text
row width - minimum content width - side panel inset
```

The panel can dock when that room is at least `minWidth` and the viewport is not mobile. `maxDockedWidth` is the available room, never less than `minWidth`. The selected width is clamped between `minWidth` and `maxDockedWidth`.

When the panel is full width, its body is drawn at the row width minus both side insets. When it is a mobile overlay, it fills the row. When it is hidden, no panel subtree is rendered.

## State Ownership And Persistence

The hook stores two values as a `SidePanelSize` object:

- `width`: the user-selected docked width.
- `expanded`: whether the panel was dragged beyond the widest dockable column.

With a `storageKey`, the value is serialized as JSON in `localStorage`. Without a key, it lasts only for the current React session. Invalid, unavailable, or rejected storage falls back to session state.

The storage subscription listens for both the browser `storage` event and the module-specific `of:side-panel-size` event. The latter lets updates in the same window refresh subscribers. `useSyncExternalStore` deliberately returns an empty server snapshot, so the server and first hydration render use the default width before the stored width is applied on a later render.

A page with `collapsed: true` uses a temporary minimum-size state. This means a page can reserve the full work area initially without changing the width a user selected for other pages. When the page stops being collapsed, the normal stored size is used again.

## Interaction Model

### Opening And Closing

Open state may be controlled through `open` and `onOpenChange`, or owned internally when `open` is omitted. `toggle` reverses the current state, and `close` sets it to false.

Opening matters only when the panel cannot dock or when the viewport is mobile. A docked panel remains visible regardless of the open flag. When room returns after a non-dockable state, the hook clears its internal open flag and notifies a controlled host after the render transition. This prevents a previously forced full panel from being thrown over the content when the layout becomes dockable again.

### Collapse And Expand

`collapsesTo` describes the next step backward:

- A full panel returns to its previous column width, or directly to minimum when its remembered docked width was already minimum.
- A docked panel wider than minimum narrows to minimum.
- A minimum docked panel has no further collapse step.

`canExpand` is true only when the panel is docked at minimum, a wider default exists, and the row can accommodate that wider default. `expand` docks the panel at the default width, limited by available room.

### Resize And Drag

A resize below or at `maxDockedWidth` stores a docked width. A resize beyond that boundary marks the size as expanded and transitions toward full mode.

Pointer dragging behaves differently from a simple resize once the pointer passes the docked maximum:

1. The panel first settles its underlying column at the maximum docked width.
2. The visible panel follows the pointer using `peekWidth`.
3. The content remains laid out at the narrow column width beneath the panel.
4. On release, the panel settles on the nearer of the maximum docked width and the full-width position.

The resize handle batches pointer updates with `requestAnimationFrame`, keeping only the latest pending width per frame. It also captures the pointer, applies a column-resize cursor, and disables body text selection for the duration of the drag.

### Keyboard Resizing

The separator is focusable and exposes its current value through ARIA separator attributes. Keyboard behavior is:

- `ArrowLeft`: widen by 16 pixels, or 40 pixels with `Shift`.
- `ArrowRight`: narrow by the same step.
- `Home`: move to `minWidth`.
- `End`: move to one pixel beyond the maximum docked width when the row has been measured.

The resize handle announces pixel width while docked and `Full width` while full. Before measurement, the maximum value is omitted rather than announcing an unreliable bound.

## Animation And Accessibility

The hook tracks a `morph` value of `expand`, `collapse`, or `narrow`. The visual component applies a 300 millisecond width transition for morphing operations. When the user prefers reduced motion, the hook does not start a morph state, and the CSS transition is disabled through the reduced-motion utility class.

The component uses:

- An `aside` landmark with a configurable accessible name.
- A vertical `separator` role for the resize affordance.
- `aria-controls` pointing to the panel region.
- `aria-valuenow`, `aria-valuemin`, and conditional `aria-valuemax` values.
- An `aria-valuetext` value suitable for both pixel widths and full-width mode.
- `Escape` to close a panel opened from the header or as an overlay.

The full and overlay layers also use z-index rules so the panel sits above page-specific layers while remaining below the mobile navigation menu.

## Data And Event Flow

The module has no network data flow. Its data flow is local layout state and browser events.

```mermaid
sequenceDiagram
    participant Host as "Host Layout"
    participant Hook as "Side Panel Hook"
    participant Row as "Layout Row"
    participant User as "User"
    participant Store as "Browser Storage"
    Host->>Hook: Configure panel and row element
    Hook->>Row: Observe client width
    Row-->>Hook: Resize notification
    Hook->>Hook: Resolve mode and width
    User->>Hook: Drag, resize, toggle, collapse, or expand
    Hook->>Hook: Update size and morph state
    Hook->>Store: Persist selected size when configured
    Hook-->>Host: Return current layout state
    Host-->>User: Render content and controls
```

## Process Flows

### Initial Render And Measurement

1. The host supplies a configuration and row element.
2. The hook starts with a zero row width and treats the unmeasured row as dockable.
3. An isomorphic layout effect measures `row.clientWidth` and installs a `ResizeObserver`.
4. The pure resolver recalculates the mode and width.
5. Stored size is applied after hydration when a storage key is configured.
6. Changes in row width, viewport mode, open state, or selected size cause a new layout result.

### Room Loss And Recovery

1. The row becomes too narrow for `minContentWidth` plus `minWidth`, or the viewport becomes mobile.
2. The resolver selects `hidden`, `full`, or `overlay` based on open state and viewport.
3. A non-open panel is not rendered.
4. An open non-mobile panel becomes full; an open mobile panel becomes an overlay.
5. When desktop docking room returns, the internal open flag is cleared and a controlled host is notified after commit.
6. The panel returns to docked mode using its remembered docked width.

### Morph Completion

The panel ends a morph when the width transition fires `transitionend` or `transitioncancel` on the animated container. A timeout at three times the nominal duration is a safety net for unchanged widths, throttled pages, or browsers that do not emit the expected transition event.

## Integration Guidance

Use the module when the host layout needs a secondary surface that can coexist with the main work area on desktop and cover it on constrained screens. The host should:

- Provide a stable row element to the hook so width can be measured.
- Set `minWidth` to the smallest useful panel body width.
- Set `minContentWidth` to the smallest usable work-area width.
- Use `storageKey` only when width persistence is appropriate for the user and page context.
- Use controlled `open` state when another component, such as a header or deep-link action, owns opening behavior.
- Render responsive content based on the width passed to `children` rather than assuming a fixed panel size.
- Give the panel a specific `label` when more than one landmark could otherwise be ambiguous.

The panel body should use `min-h-0`-compatible layouts and manage its own internal scrolling, because the outer content wrapper deliberately uses `overflow-hidden`.

## Operational Invariants

The implementation maintains these invariants:

- The rendered docked width never falls below `minWidth`.
- A docked panel never exceeds `maxDockedWidth` after measurement.
- A mobile panel is either hidden or an overlay; it is never rendered as a docked column.
- A panel without configuration produces no state and no markup.
- A page-level collapsed state does not overwrite the persisted width selected elsewhere.
- Pointer dragging cannot leave body text selection or a resize cursor behind after completion.
- Storage failures do not prevent the user from resizing for the current session.

## Testing Considerations

The pure resolver is the primary unit-test seam. Cover at least these cases:

- Unmeasured desktop row defaults to docked mode.
- Measured desktop row docks when both minimum widths fit.
- Measured desktop row hides when it cannot dock and is closed.
- Measured desktop row becomes full when it cannot dock and is open.
- Mobile mode alternates between hidden and overlay.
- Expanded size produces full mode when docking is possible.
- Docked widths are clamped to the configured minimum and maximum.
- Full and overlay widths use the expected row and inset rules.

Interaction tests should additionally cover controlled open state, storage parsing and failure fallback, `collapsed` page behavior, keyboard resize commands, pointer release settling, reduced motion, `Escape` closing, and cleanup of observers and animation frames.

## Limitations And Non-Responsibilities

This module does not define:

- Navigation routes, navigation groups, or active-route matching.
- The contents rendered inside the panel.
- Data loading, authentication, or server communication.
- Persistence beyond the optional browser storage key.
- Application-specific permission checks.

Those concerns remain with the host application and the components passed through `children`.

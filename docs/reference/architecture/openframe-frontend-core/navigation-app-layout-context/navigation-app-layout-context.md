# Navigation App Layout Context

The Navigation App Layout Context module provides the shared context contracts that connect the application shell to panels and page-level action bars. It does not render visible UI. Instead, it supplies three focused mechanisms:

- A portal target for drawers that should cover only the main work area.
- Coordination that prevents competing in-layout panels from being open at the same time.
- The current composer dock height, allowing window-pinned bottom bars to avoid covering a growing composer.

The module is provided by the `@flamingo-stack/openframe-frontend-core` library consumed by the OpenFrame OSS Frontend application. The implementation is in [`app-layout-context.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/app-layout-context.ts).

## Role in the Application Shell

The context module sits below the application layout and beside the navigation and drawer components. `AppLayout` owns the relevant providers and layout elements, while panels consume the contexts without importing `AppLayout` directly. This keeps the dependency direction one-way and avoids a module cycle.

```mermaid
flowchart TD
    Layout["App Layout"] --> Providers["Layout Context Providers"]
    Providers --> DrawerTarget["Drawer Container Context"]
    Providers --> Coordination["Drawer Coordination Context"]
    Providers --> DockHeight["Composer Dock Height Context"]
    Drawer["App Layout Drawer"] --> DrawerTarget
    Drawer --> Coordination
    Tracker["Time Tracker Popup"] --> Coordination
    Burger["Mobile Burger Menu"] --> Coordination
    PageActions["Page Actions"] --> DockHeight
```

The context values are intentionally nullable or zero outside an active `AppLayout` instance. This permits reusable consumers to render safely in isolated tests, standalone pages, or layouts that do not provide the corresponding feature.

## Core Components

All five core components are defined in the library source file:

| Component | Kind | Responsibility |
| --- | --- | --- |
| `AppLayoutDrawerCoordination` | Interface | Describes registration and mutual-exclusion operations for in-layout panels. |
| `AppLayoutDrawerHandle` | Interface | Represents a closeable panel registered with the coordinator. |
| `useAppLayoutDrawerContainer` | Hook | Returns the main-area drawer portal target, or `null`. |
| `useAppLayoutDrawerCoordination` | Hook | Returns the panel coordinator, or `null`. |
| `useComposerDockHeight` | Hook | Returns the current composer dock height, or `0`. |

The module also exports `AppLayoutDrawerContainerContext`, `AppLayoutDrawerCoordinationContext`, `ComposerDockHeightContext`, and the `NAVIGATION_SIDEBAR_ATTRIBUTE` marker used by related layout behavior.

## Drawer Portal Target

### `AppLayoutDrawerContainerContext`

`AppLayoutDrawerContainerContext` stores an `HTMLElement` that wraps the main content area. A drawer can use this element as its portal destination so that the drawer overlays the work area while leaving the global header and navigation sidebar visible and interactive.

The context defaults to `null`. The default covers two cases:

1. The application layout has not mounted yet.
2. A consumer is rendered outside an `AppLayout` provider.

The context is separated from the `AppLayout` implementation so that `AppLayoutDrawer` and other in-layout panels can consume it without importing the layout component itself.

### `useAppLayoutDrawerContainer`

```typescript
function useAppLayoutDrawerContainer(): HTMLElement | null
```

The hook is a thin wrapper around `useContext`. Consumers should treat a `null` result as “no layout portal is available” and either defer portal rendering or use their component's non-portal fallback.

```mermaid
flowchart LR
    Panel["Drawer Consumer"] --> Hook["useAppLayoutDrawerContainer"]
    Hook --> Context["Drawer Container Context"]
    Context --> Result["Main Area HTMLElement or null"]
    Result --> Portal["Drawer Portal"]
```

## Panel Coordination

### `AppLayoutDrawerHandle`

```typescript
interface AppLayoutDrawerHandle {
  close: () => void;
}
```

A handle is the smallest contract required by the coordinator. Panels do not expose their complete state or implementation; they only provide a close operation. This keeps coordination independent of whether a panel is implemented with a dialog, drawer, popup, or mobile menu.

### `AppLayoutDrawerCoordination`

```typescript
interface AppLayoutDrawerCoordination {
  notifyDrawerDidOpen: (self?: AppLayoutDrawerHandle) => void;
  registerDrawer: (handle: AppLayoutDrawerHandle) => () => void;
}
```

The coordinator enforces mutual exclusion among dimming surfaces:

- When a panel opens, it calls `notifyDrawerDidOpen`.
- The coordinator closes the mobile burger menu and every registered panel other than the optional `self` handle.
- A panel registers its handle with `registerDrawer` and retains the returned cleanup function.
- When the panel unmounts, its cleanup function should be called so stale handles are not retained.

The optional `self` argument matters when a currently opening panel broadcasts its state. Passing its own handle prevents the coordinator from immediately closing the panel that just opened.

### `useAppLayoutDrawerCoordination`

```typescript
function useAppLayoutDrawerCoordination(): AppLayoutDrawerCoordination | null
```

The hook returns the active coordinator or `null` outside `AppLayout`. Consumers should guard calls to registration and notification methods when the result is `null`.

```mermaid
sequenceDiagram
    participant User
    participant Panel as In-layout Panel
    participant Coordinator as Drawer Coordinator
    participant Other as Other Registered Panels
    participant Menu as Mobile Burger Menu
    User->>Panel: Open panel
    Panel->>Coordinator: notifyDrawerDidOpen(self)
    Coordinator->>Menu: Close menu
    Coordinator->>Other: close registered panels
    Other-->>Coordinator: Panels closed
    Coordinator-->>Panel: Keep self open
```

### State Invariants

The coordination contract implies the following layout invariant:

```mermaid
stateDiagram-v2
    [*] --> NoOverlay
    NoOverlay --> OneOverlay: panel or menu opens
    OneOverlay --> NoOverlay: active overlay closes
    OneOverlay --> OneOverlay: another overlay opens
```

When one overlay opens while another is active, the transition remains in the one-overlay state because the coordinator closes the previous overlay before allowing the new one to remain open. The purpose is visual and interaction consistency: multiple surfaces that dim the main area should not stack.

## Composer Dock Height

### `ComposerDockHeightContext`

`ComposerDockHeightContext` stores the height of the composer dock owned by `AppLayout`. Its default value is `0`, representing an application shell without a composer dock or a consumer outside the shell.

The dock can grow as the user types additional lines or stages an attachment. The height is therefore dynamic rather than a fixed layout constant.

### `useComposerDockHeight`

```typescript
function useComposerDockHeight(): number
```

The hook returns the current dock height in the unit used by the layout implementation. A page-level, window-pinned bottom bar such as `PageActions` can use that value to raise itself above the composer instead of covering it.

```mermaid
flowchart TD
    Composer["Composer Dock"] --> Height["Measured Dock Height"]
    Height --> HeightContext["Composer Dock Height Context"]
    HeightContext --> PageBar["Window-Pinned Page Actions"]
    PageBar --> Clear["Bottom Bar Clears Composer"]
    Attachment["Staged Attachment"] --> Composer
    Draft["Additional Draft Lines"] --> Composer
```

The context is preferred over an inherited CSS custom property for this measurement. The source comments identify two design goals:

- Only components that read the value should re-render when the dock changes.
- WebKit should not be forced to restyle the entire page column for every composer height change.

## Navigation Sidebar Marker

### `NAVIGATION_SIDEBAR_ATTRIBUTE`

```typescript
const NAVIGATION_SIDEBAR_ATTRIBUTE = 'data-navigation-sidebar';
```

The constant identifies the root of the navigation sidebar through a data attribute. A popup opened by a control inside the sidebar can use that marker to determine where the sidebar ends and begin its surface beyond that edge. The source specifically calls out the compact time tracker as a consumer scenario.

This is a DOM-level marker, not a React context. It complements the contexts by helping positioned popups calculate their visual starting boundary.

## Typical Consumer Lifecycle

A panel that participates in coordination generally follows this lifecycle:

```mermaid
flowchart TD
    Mount["Panel Mounts"] --> Read["Read Coordination Context"]
    Read --> Available{{"Coordinator Available?"}}
    Available -->|"No"| Standalone["Render Without Shell Coordination"]
    Available -->|"Yes"| Register["Register Close Handle"]
    Register --> Open["Panel Opens"]
    Open --> Notify["Notify Coordinator"]
    Notify --> Active["Panel Remains Active"]
    Active --> Close["Panel Closes or Unmounts"]
    Close --> Cleanup["Run Unregister Cleanup"]
```

A consumer should not assume that the context is present merely because the hook is callable. The null default is part of the public behavior and supports composition outside the full application shell.

## Integration Boundaries

The module coordinates layout behavior but does not own the panel implementations or navigation state. The surrounding navigation family supplies those responsibilities:

- The application layout renders the shell and provides the contexts.
- Drawer and side-panel components render panel content and call the coordination hook.
- Navigation and mobile-menu components provide the visible controls that may open or close overlays.
- Page action components consume the composer height to position bottom-pinned actions.
- Popup positioning logic can use `NAVIGATION_SIDEBAR_ATTRIBUTE` to account for the sidebar boundary.

The source module intentionally contains no network calls, persistence, routing, or business-domain data. Its state is layout-local and interaction-oriented.

## Usage Considerations

### Handling `null` Contexts

Consumers should support the absence of an `AppLayout` provider. For example, a drawer can render in place, delay portal creation, or use a component-specific fallback when `useAppLayoutDrawerContainer()` returns `null`.

Likewise, a panel should only register a handle when `useAppLayoutDrawerCoordination()` returns a coordinator. Registration cleanup belongs to the same lifecycle as the panel's mounted handle.

### Preserving Mutual Exclusion

Opening code should notify the coordinator after the panel has a valid close handle. Pass the panel's own handle as `self` so the broadcast closes competing overlays without closing the newly opened panel.

Do not use this context as a general-purpose overlay registry. The contract is specifically for in-layout panels and the mobile burger menu that compete for the same dimmed work area.

### Measuring the Composer

Consumers of `useComposerDockHeight()` should treat the value as a live measurement. Avoid caching it permanently, because draft growth and staged attachments can change the dock height during a single interaction.

## Dependency and Delivery Context

This module is part of the `@flamingo-stack/openframe-frontend-core` artifact supplied by the OpenFrame OSS Library. The OpenFrame OSS Frontend consumes that artifact at the pinned preview version recorded by the repository ecosystem:

`https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`

The implementation source is maintained in the library repository rather than this frontend application. Application documentation and debugging should therefore distinguish between:

- The library implementation and exported contracts documented here.
- The application shell that supplies providers and composes the consumers.

## Summary

Navigation App Layout Context is the shell-level coordination boundary for three concerns: main-area drawer portals, exclusive overlay behavior, and composer-aware bottom-bar positioning. Its small context APIs keep panels decoupled from `AppLayout`, avoid import cycles, support rendering outside the shell through safe defaults, and limit re-rendering to components that consume the changing layout measurements.

# Navigation App Layout

The Navigation App Layout module is the application shell used by OpenFrame frontend applications. It composes navigation, the application header, page content, responsive side panels, drawers, mobile controls, notifications, optional chat columns, and the Mingo composer into one coordinated layout.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. The source file is [`app-layout.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/app-layout.tsx).

## Purpose And Scope

`AppLayout` provides the structural contract between an application page and the shared navigation chrome. It is responsible for:

- Establishing a full-viewport shell with an optional full-width top bar.
- Rendering the primary navigation sidebar, desktop header, mobile burger menu, and optional right sidebar.
- Providing a scrollable page column whose width can adapt to docked panels and work-area columns.
- Coordinating drawers so only one in-layout drawer is open at a time.
- Managing controlled or uncontrolled mobile-menu state.
- Closing the mobile menu after navigation or when a drawer opens.
- Measuring adaptive content width and composer-dock height for responsive layout consumers.
- Mounting the notification drawer and exposing portal targets through layout contexts.
- Supporting a docked Mingo side panel, chat work area, composer dock, composer sheet, and mobile companion panel.

`AppLayout` does not own page data, routing, authentication, or business-domain state. Those concerns are supplied through configuration, children, and host callbacks.

## Architecture Overview

The layout is a composition root. The outer shell owns viewport height and the top-level background. The inner row contains sidebars and the application content column. Within that column, the header and notification surface sit above a drawer container. The page column then contains the page header, scrollable main content, optional composer sheet, and optional composer dock.

```mermaid
flowchart TD
    Shell["Viewport Shell"] --> TopBar["Optional Top Bar"]
    Shell --> LayoutRow["Sidebar And Content Row"]
    LayoutRow --> StartSidebar["Navigation Sidebar"]
    LayoutRow --> ContentColumn["Application Content Column"]
    LayoutRow --> EndSidebar["Optional Right Sidebar"]
    ContentColumn --> Header["Application Header"]
    ContentColumn --> Notifications["Notification Drawer"]
    ContentColumn --> DrawerContainer["Drawer Container"]
    DrawerContainer --> WorkArea["Optional Work Area"]
    DrawerContainer --> SidePanel["Optional Mingo Side Panel"]
    DrawerContainer --> Drawer["Optional In-Layout Drawer"]
    WorkArea --> PageColumn["Page Column"]
    WorkArea --> ChatColumn["Optional Chat Column"]
    PageColumn --> PageHeader["Optional Page Header"]
    PageColumn --> Main["Scrollable Main"]
    PageColumn --> Sheet["Optional Composer Sheet"]
    PageColumn --> Dock["Optional Composer Dock"]
```

## Core Components

### `AppLayout`

`AppLayout` is the rendered shell. It determines which optional regions exist, creates the required layout contexts, measures adaptive regions, and composes the navigation and content primitives.

The component is a client component and uses React state, effects, refs, context providers, `ResizeObserver`, and `flushSync` to keep visual geometry synchronized during layout changes.

### `AppLayoutProps`

`AppLayoutProps` is the public configuration surface for the shell.

| Property | Type | Role |
| --- | --- | --- |
| `children` | `ReactNode` | Page content rendered inside the content scope. |
| `sidebarConfig` | `NavigationSidebarConfig` | Configuration for the primary navigation sidebar and current-path observation. |
| `headerProps` | `Omit<AppHeaderProps, 'isMobileMenuOpen' \| 'onToggleMobileMenu' \| 'disabled'>` | Header configuration supplied by the host; menu and disabled state are injected by the layout. |
| `mainClassName` | `string` | Additional classes for the scrollable `main` element. |
| `className` | `string` | Additional classes for the viewport shell. |
| `mobileBurgerMenuProps` | `Omit<MobileBurgerMenuProps, 'isOpen' \| 'onClose' \| 'config' \| 'disabled'>` | Host configuration for the mobile menu; lifecycle props are injected. |
| `disabled` | `boolean` | Disables header and navigation interactions while leaving page content interactive. |
| `drawer` | `ReactNode` | In-layout drawer tree rendered within the drawer container context. |
| `topBar` | `ReactNode` | Full-width banner above the sidebar and header. |
| `sidePanel` | `AppLayoutSidePanelConfig` | Configuration for a docked or overlay side panel, typically Mingo chat. |
| `composerDock` | `ReactNode` | Docked composer rendered below or over the page column. `null` preserves the slot while rendering nothing. |
| `composerSheet` | `ReactNode` | Layer above the page and below the composer dock. It is active only when a dock exists and the value is not `null` or `false`. |
| `composerDockFloats` | `boolean` | Makes the composer dock overlay the page and causes main content to run underneath it. |
| `pageSurface` | `'mingo'` | Paints the page column with the Mingo surface and accent glow when the column is boxed. |
| `desktopHeader` | `boolean` | Shows the desktop header from the medium breakpoint upward. The phone header remains available when false. |
| `contentCorner` | `ReactNode` | Desktop-only controls pinned to the page column's top-right corner. |
| `mobileMenuOpen` | `boolean` | Controlled mobile-menu state. Omitting it enables internal state. |
| `onMobileMenuOpenChange` | `(open: boolean) => void` | Receives actual mobile-menu state changes. |
| `chatColumn` | `ReactNode` | Optional chat column managed by `AppLayoutWorkArea`. Keep its element tree stable for the session. |
| `workAreaMode` | `AppLayoutWorkAreaMode` | Selects which work-area columns are visible. Defaults to `'page'`. |
| `workAreaStorageKey` | `string` | Storage key for the work-area divider position. |
| `workAreaSqueezeFloor` | `number` | Minimum-width squeeze allowance passed to the work area. |
| `onWorkAreaShownModeChange` | `(shown: AppLayoutWorkAreaMode) => void` | Receives the columns currently shown. |
| `pageHeader` | `ReactNode` | Non-scrolling bar above `main`, such as an application-column header. |
| `endSidebarConfig` | `NavigationSidebarConfig` | Optional second sidebar. The layout forces its side to `'right'`. |
| `animateSidebars` | `boolean` | Enables sidebar-width animation even in adaptive content layouts. |
| `mobileMenuConfig` | `NavigationSidebarConfig` | Alternative configuration drawn by the phone burger menu. |
| `mobileStartPanel` | `{ open; onClose; label; content }` | Optional phone-only panel from the left, commonly used for a secondary list. |

## Layout Regions And Responsibilities

### Viewport Shell And Top Bar

The root is a vertical flex container with `h-screen` and the shared application background. When `topBar` is present, it is rendered before the sidebar and header and spans the full viewport width. The remaining shell is a `min-h-0` flex row so nested scrolling remains bounded to the available height.

### Navigation Sidebars

The primary `NavigationSidebar` receives `sidebarConfig`, `disabled`, and responsive width behavior. A supplied `endSidebarConfig` is rendered as a second sidebar with `side: 'right'`. Tablet positioning is coordinated with the presence of a side panel through `pushOnTablet`.

The mobile menu uses `mobileMenuConfig` when supplied; otherwise it uses `sidebarConfig`. This allows a three-column arrangement to expose a different mobile navigation model without changing the desktop sidebar configuration.

### Header And Notifications

`AppHeader` receives the host's header properties plus layout-owned menu state, toggle behavior, and disabled state. If a side panel cannot dock, the layout rewires the header's Mingo action to open or close the panel as an overlay.

`NotificationDrawer` is mounted independently of whether the desktop header is visible. When `desktopHeader` is false, it receives `showClose` so notifications still have an accessible close affordance despite the missing desktop header surface.

### Drawer Container

The drawer container is a relative, clipped flex region below the header. It is stored in `AppLayoutDrawerContainerContext`, allowing drawer implementations to portal into the exact main-area container. The clipping prevents drawer animation overflow from propagating to the document while preserving the intended visual stacking.

### Page Column

The page column is either a `contents` wrapper or a boxed flex column. It becomes a box when it needs to stack a dock, anchor a corner control, or render a page header. This distinction preserves the existing flex layout when no optional chrome requires an additional layout box.

The page column can provide:

- A desktop-only `contentCorner` layer above page content.
- A non-scrolling `pageHeader`.
- A scrollable `main` element.
- A composer sheet positioned above the page and ending at the dock's top edge.
- A composer dock placed below the page or floated over its bottom edge.

## Responsive Content Width

When a side panel, chat column, or composer dock exists, the layout marks the page as adaptive. The `main` element then receives `ods-content-area`, and its children receive `ods-content-scope`. `ContentAreaWidthContext` supplies the measured width to descendants so content breakpoints are based on the usable page-column width rather than the viewport width.

The layout observes the `main` border box with `ResizeObserver`. It stores a new width only when `contentStepFor` changes. This avoids rerendering the layout for every pixel during a sidebar animation, window resize, or side-panel resize while still updating consumers when a content breakpoint is crossed.

```mermaid
flowchart LR
    WidthChange["Main Width Changes"] --> Observe["ResizeObserver Reads Border Box"]
    Observe --> Step["contentStepFor Computes Content Step"]
    Step --> Same{{"Same Step?"}}
    Same -->|"Yes"| Keep["Keep Existing Context Value"]
    Same -->|"No"| Update["Update ContentAreaWidthContext"]
    Update --> Queries["Content Queries Re-evaluate"]
```

## Composer Dock And Sheet

The composer dock is treated as part of the page column rather than as page content. This gives it a shared content width and keeps the page scroll region from hiding content beneath the dock.

### Docked Mode

With `composerDockFloats` disabled, the dock is a shrinkable sibling below `main`. The page's bottom padding still includes the mobile action-bar height, ensuring page actions do not cover the last content.

### Floating Mode

With `composerDockFloats` enabled:

- The dock is absolutely positioned at the bottom of the page column.
- `main` receives `--composer-dock-inset` equal to the measured dock height.
- The page grows by that inset and offsets its bottom margin so its content can run beneath the dock.
- The shared preview fade mask makes page content fade to transparency across the dock's height.
- Pointer and wheel events remain available to the page where the dock is transparent.

The dock's border-box height is measured with `ResizeObserver`. Height updates use `flushSync` so a growing composer and the page inset are painted in the same frame, avoiding a visible one-frame jump.

When `composerSheet` is present, the sheet is an absolute content-area layer from the top of the page column to the measured dock height. The outer layer has `pointer-events-none`; the sheet implementation must opt into pointer events for interactive regions.

```mermaid
flowchart TD
    Dock["Composer Dock"] --> Measure["Measure Dock Height"]
    Measure --> HeightContext["ComposerDockHeightContext"]
    Measure --> MainInset["Main Bottom Padding And Inset"]
    Measure --> SheetEdge["Sheet Bottom Edge"]
    MainInset --> PageScroll["Page Scroll Area Clears Or Runs Under Dock"]
    SheetEdge --> Sheet["Composer Sheet Layer"]
    Dock --> Surface["Dock Content Scope"]
    MainInset --> Fade["Optional Preview Fade Mask"]
```

## Side Panel Behavior

`useAppLayoutSidePanel` resolves the side-panel configuration against the drawer container and returns the panel's current layout state. The state determines whether the panel can dock, whether it covers or overlaps the page, and how the header's Mingo action behaves.

- When docking is possible, the side panel occupies a column beside the page.
- When docking is not possible, the header's Mingo action becomes the panel toggle and the panel opens over the page.
- A covered page is hidden but remains mounted, preserving page state.
- An overlapped page is isolated so page-level z-indexed layers remain below the panel.
- The page column becomes adaptive whenever the side-panel slot is present.

## Work Area Behavior

When `chatColumn` is supplied, `AppLayoutWorkArea` receives the page column and chat column. It manages side-by-side or single-column display according to `workAreaMode`, divider persistence, squeeze behavior, and shown-mode callbacks.

The page is marked as a content area in this mode. If the page is squeezed below its normal minimum width, `main` can scroll horizontally while retaining its vertical scroll bar. The page's descendants receive a minimum width through the work-area data attributes.

The same chat-column element tree should remain mounted for the duration of a session. Passing a different tree shape as a feature flag changes the elements above the page and can cause React to remount the work area.

## Mobile Menu And Drawer Coordination

The mobile menu supports both controlled and uncontrolled use.

1. If `mobileMenuOpen` is omitted, `AppLayout` stores the menu state internally.
2. If `mobileMenuOpen` is provided, the host owns the state.
3. Every actual state change is reported through `onMobileMenuOpenChange`, regardless of ownership.
4. Opening the menu closes registered in-layout drawers first.
5. Opening a controlled menu from the host also closes registered drawers before paint.
6. A drawer opening closes the mobile menu and closes every other registered drawer.
7. When `sidebarConfig.currentPath` changes while the menu is open, the menu closes.

The callback and state refs are refreshed after commits so event handlers remain stable without reading stale controlled-state values.

```mermaid
stateDiagram-v2
    Closed --> Open: Toggle or host opens
    Open --> Closed: Toggle, close, navigation, or drawer opens
    Open --> Closed: Current path changes
    Closed --> Closed: Drawer opens
    Open --> Open: Host re-renders without state change
```

## Contexts And Shared Geometry

`AppLayout` establishes four layout-related context responsibilities:

- `AppLayoutDrawerContainerContext`: identifies the main-area element that drawers may use as a portal target.
- `AppLayoutDrawerCoordinationContext`: registers drawer handles and coordinates open and close behavior.
- `ContentAreaWidthContext`: communicates the adaptive page-column width to content-breakpoint consumers.
- `ComposerDockHeightContext`: communicates the current dock height to page actions, sheets, and composer-aware content.

These contexts allow sibling layout regions to coordinate without requiring page content to know the DOM structure of the shell.

## Interaction And Stacking Model

The major stacking relationships are intentional:

- The content corner and composer sheet occupy the page's chrome layer.
- The composer dock rises above the sheet when a sheet is active.
- In-layout drawers sit above the page chrome and mobile menu.
- Modals remain above drawers through their own overlay system.
- A side panel can cover or overlap the page, while the page stays mounted.
- The drawer container clips horizontal and animated overflow below the header.

```mermaid
flowchart BT
    Page["Page Content"] --> PageLayers["Page Sticky And Fixed Layers"]
    PageLayers --> Corner["Content Corner And Composer Sheet"]
    Corner --> Dock["Composer Dock"]
    Dock --> Drawer["In-Layout Drawers"]
    Drawer --> Modal["Modal Overlays"]
```

## Typical Rendering Flow

```mermaid
sequenceDiagram
    participant Host as Host Page
    participant Layout as AppLayout
    participant Header as AppHeader
    participant Main as Main Content
    participant Observer as ResizeObserver
    participant Panel as Side Panel

    Host->>Layout: Provide configuration and children
    Layout->>Header: Inject menu state and callbacks
    Layout->>Main: Render page inside content scope
    Layout->>Observer: Observe adaptive main width
    Observer-->>Layout: Report width or dock height change
    Layout->>Main: Update content context and inset styles
    Header->>Layout: Request mobile menu or Mingo toggle
    Layout->>Panel: Open, close, dock, or overlay panel
```

## Usage Pattern

The host supplies navigation and header configuration while keeping page content as `children`. Optional regions should be passed consistently for the lifetime of a session when their element identity matters, especially `chatColumn` and `pageHeader`.

```tsx
<AppLayout
  sidebarConfig={sidebarConfig}
  headerProps={headerProps}
  mobileBurgerMenuProps={mobileBurgerMenuProps}
  pageHeader={pageHeader}
  chatColumn={chatColumn}
  sidePanel={sidePanel}
  composerDock={composerDock}
  composerSheet={composerSheet}
>
  <PageContent />
</AppLayout>
```

The example shows the integration shape only. The host remains responsible for constructing the configurations and content components required by the application.

## Operational Considerations

### Preserve Stable Slot Trees

Keep `chatColumn`, `pageHeader`, and other long-lived layout slots stable. Conditional replacement of their element trees can remount the work area or page-adjacent content. Use `null` where the layout contract explicitly supports preserving a slot without drawing content.

### Use Controlled Mobile State Deliberately

Use `mobileMenuOpen` when another surface must open or close the menu, such as a chat-history cell or a host-owned mobile navigation flow. Otherwise, omit it and let the layout manage the menu internally.

### Account For Overlay Content

When using a floating composer dock, page components should respect the supplied composer height context and the layout's bottom inset behavior. Interactive content drawn over a transparent dock region must opt into pointer events at its own layer.

### Avoid Layout-Local Routing Assumptions

The layout closes the mobile menu when `sidebarConfig.currentPath` changes, but it does not perform navigation itself. Navigation entries, slots, and host components remain responsible for invoking the application's router.

### Keep Adaptive Content In Its Scope

Content-breakpoint classes and hooks should be used inside the content scope established by the layout. The same width context is supplied to the page, sheet, and dock so all three regions respond consistently to the page column's available width.

## Dependency Summary

The module assembles the following library-provided areas:

- Navigation: `NavigationSidebar`, `AppHeader`, `MobileBurgerMenu`, and `MobileSidePanel`.
- Layout coordination: drawer contexts, side-panel state, work-area composition, and content-width contexts.
- Notifications: `NotificationDrawer`.
- Responsive geometry: content breakpoint utilities, mobile action-bar height, resize observers, and preview fade masking.
- Shared navigation types: `NavigationSidebarConfig`.

These are library components from `@flamingo-stack/openframe-frontend-core`; the application repository consumes the assembled artifact rather than defining these primitives locally.

## Source Reference

- [OpenFrame OSS Library `app-layout.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/app-layout.tsx)

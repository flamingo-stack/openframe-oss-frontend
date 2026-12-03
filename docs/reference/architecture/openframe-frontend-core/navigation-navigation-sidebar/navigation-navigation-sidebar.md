# Navigation Navigation Sidebar

The Navigation Navigation Sidebar is the responsive, stateful navigation rail used by OpenFrame applications. It is implemented in the shared `@flamingo-stack/openframe-frontend-core` artifact and consumed by this repository's `apps/web` application. The component renders primary and secondary navigation, supports grouped and sectioned trees, preserves desktop preferences, adapts to tablet and desktop layouts, and coordinates navigation feedback without claiming a route before the router confirms it.

Implementation source: [navigation-sidebar.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/navigation-sidebar.tsx).

## Purpose and Scope

Navigation Navigation Sidebar provides the application shell's left or right navigation surface. Its responsibilities are deliberately broader than drawing a list:

- Render flat, grouped, or sectioned navigation models.
- Resolve the active item from the current path and nested navigation entries.
- Distinguish committed active state from a temporary pending navigation hint.
- Provide desktop collapse, tablet overlay, drawer, and optional push behavior.
- Persist the desktop minimized preference while keeping tablet state transient.
- Support controlled collapse, reveal, and dismiss signals from the host layout.
- Render loading rows without replacing the surrounding sidebar geometry.
- Support custom expanded widths, persistent resizing, and content-width constraints.
- Expose host-provided header, top, section, and footer slots.
- Preserve native browser behavior for modified clicks and middle-clicks.

The component does not own application routes or fetch navigation data. The host supplies a `NavigationSidebarConfig`, navigation callbacks, and optional slot content.

## Package and Ownership

The component belongs to the shared OpenFrame frontend library rather than to this repository's application source. The repository consumes the library through the pinned package preview dependency recorded for OpenFrame OSS Frontend:

- Package: `@flamingo-stack/openframe-frontend-core`
- Consumed by: `apps/web`
- Package source: [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib)

The current module's core exports are:

| Export | Role |
| --- | --- |
| `NavigationSidebar` | Client-side sidebar component and layout coordinator. |
| `NavigationSidebarProps` | Public props for the component. |
| `isModifiedClick` | Detects browser gestures that should retain native link handling. |
| `NAVIGATION_SIDEBAR_WIDTH_VAR` | CSS custom property for the left sidebar's desktop width. |
| `NAVIGATION_SIDEBAR_END_WIDTH_VAR` | CSS custom property for the right sidebar's desktop width. |

The implementation composes adjacent navigation-library modules for headers, rows, groups, sections, active matching, slots, toggles, layout context, and panel resizing.

## Architecture Overview

```mermaid
flowchart TD
    Host["Application Shell"] --> Config["NavigationSidebarConfig"]
    Config --> Sidebar["NavigationSidebar"]
    Sidebar --> Header["Navigation Sidebar Header"]
    Sidebar --> Entries["Navigation Entries"]
    Sidebar --> Slots["Header, Section, and Footer Slots"]
    Sidebar --> Toggle["Collapse and Expand Toggle"]
    Sidebar --> Resize["Panel Resize Handle"]
    Entries --> Flat["Flat Item Buttons"]
    Entries --> Grouped["Grouped Entries"]
    Entries --> Sectioned["Sectioned Entries"]
    Sidebar --> Matcher["Navigation Active Matcher"]
    Matcher --> Router["Current Path and Host Router"]
    Sidebar --> Layout["App Layout Context"]
    Layout --> WorkArea["Application Work Area"]
    Sidebar --> Storage["Local Storage Desktop Preference"]
```

At render time, the component derives the responsive mode, selected width, active entry, open groups, folded sections, loading rows, and slot visibility. CSS handles first-paint geometry; effects handle browser-only measurements and preference publication.

## Component Relationships

The implementation uses these neighboring library responsibilities:

- **Navigation Sidebar Header** supplies the persistent sidebar header surface.
- **Navigation Sidebar Item** renders individual navigation buttons and anchor-like entries.
- **Navigation Sidebar Grouped** renders hierarchical groups, group expansion, and grouped skeleton rows.
- **Navigation Sidebar Sectioned** renders independently foldable sections and section skeletons.
- **Navigation Sidebar Match** parses location information and scores navigation entries to select one committed active item.
- **Navigation Sidebar Slot** detects and renders host-provided section and footer content.
- **Navigation Sidebar Toggle** supplies row and icon variants of the collapse control.
- **App Layout Context** provides the sidebar marker used by the surrounding layout and coordinates drawer placement.
- **Panel Resize Handle** provides pointer-driven resizing and reset behavior.
- **UI and state hooks** provide hydration detection, media-query state, local storage, resizable-panel persistence, and an isomorphic layout effect.

```mermaid
flowchart LR
    Sidebar["NavigationSidebar"] --> Match["resolveNavigationActive"]
    Sidebar --> Groups["useOpenNavigationGroup and useOpenNavigationGroups"]
    Sidebar --> Sections["useFoldedNavigationSections"]
    Sidebar --> Media["useMdUp and useLgUp"]
    Sidebar --> Hydration["useIsHydrated"]
    Sidebar --> Preference["useLocalStorage"]
    Sidebar --> PanelSize["useResizablePanelSize"]
    Sidebar --> Rows["Navigation Sidebar Rows"]
    Sidebar --> Slots["Navigation Sidebar Slots"]
```

## Configuration Model

`NavigationSidebarProps` contains a required `config` plus three host-level switches:

| Prop | Default | Behavior |
| --- | --- | --- |
| `config` | Required | Defines entries, variant, side, callbacks, slots, responsive policy, and sizing. |
| `disabled` | `false` | Disables and dims navigation entries while leaving the collapse control usable. |
| `pushOnTablet` | `false` | Makes an open tablet sidebar widen a layout slot instead of covering content. |
| `animateWidth` | `true` | Animates widths that affect layout. Hosts can disable this for container-query-heavy layouts. |

Important configuration fields visible in the implementation include:

- `items`: top-level navigation entries. Entries may have paths, click handlers, sections, and nested children.
- `variant`: flat behavior by default, or `grouped` and `sectioned` tree presentations.
- `groupMode`: one-open group behavior by default, or `multi` for independently open groups.
- `side`: `left` by default, or `right` for an end sidebar and its separate width variable.
- `surface`: panel or card surface styling.
- `minimized`: initial desktop minimized preference.
- `collapsed`: controlled desktop collapsed state.
- `onCollapsedChange`: callback used by controlled collapse and reveal behavior.
- `onToggleMinimized`: notification that the toggle was activated.
- `onNavigate`: host navigation callback. If omitted, the real anchor is allowed to navigate normally.
- `currentPath`: optional host pathname used for active matching and route-change dismissal.
- `revealSignal` and `dismissSignal`: change-based commands for opening or closing transient tablet UI.
- `overlay`: tablet overlay behavior, desktop overlay behavior, or drawer behavior.
- `desktopFromMd`: starts desktop geometry at the medium breakpoint instead of the large breakpoint.
- `expandedWidth`, `drawerWidth`, and `resizable`: width and resize policy for grouped or sectioned sidebars.
- `header`, `toggle`, `className`: control header visibility, toggle style, and host styling.
- `topSlot`, `sectionSlot`, and `footerSlot`: render host-owned content in stable sidebar positions.
- `loading`, `loadingRows`, `sectionFill`, `sectionDivider`, and `footerInset`: control loading geometry and slot layout.

The exact TypeScript shape is defined by the library's `NavigationSidebarConfig` and navigation types. The component intentionally accepts the configuration as one object so the host can keep navigation policy and content together.

## Responsive Layout Behavior

The sidebar uses CSS geometry for the first paint and JavaScript only for state that cannot be inferred from the viewport. This prevents a hydration mismatch when the server cannot read local storage or determine the browser width.

### Desktop

On large screens, the sidebar participates in flex layout and uses either the left or right width custom property. The width is expanded or minimized according to the persisted desktop preference, a controlled `collapsed` value, or a resize selection.

### Tablet

Between the medium and large breakpoints, the default form is a 56-pixel rail. Opening it changes the sidebar to an expanded overlay. A scrim closes the overlay when clicked, and Escape also closes it. With `pushOnTablet`, the sibling placeholder expands alongside the sidebar so the content's actual width changes rather than being covered.

### Desktop From the Medium Breakpoint

`desktopFromMd` removes the intermediate tablet form. The sidebar uses desktop in-flow geometry from the medium breakpoint onward, which is useful when the host layout can support the full sidebar at that size.

### Overlay and Drawer Modes

An overlay can remain absolute at desktop sizes when the host wants the sidebar to float. A drawer is hidden while closed and appears only when opened. Drawer scrim coverage is scoped to the layout row so a host top bar remains usable.

```mermaid
flowchart TD
    Viewport["Viewport"] --> Medium{{"At least medium?"}}
    Medium -->|"No"| Mobile["Sidebar hidden by desktop navigation CSS"]
    Medium -->|"Yes"| DesktopMode{{"Desktop from medium?"}}
    DesktopMode -->|"Yes"| InFlow["Desktop in-flow sidebar"]
    DesktopMode -->|"No"| Large{{"At least large?"}}
    Large -->|"Yes"| Desktop["Desktop in-flow or configured overlay"]
    Large -->|"No"| Tablet["56px tablet rail"]
    Tablet --> Open{{"Opened by user or host signal?"}}
    Open -->|"No"| Rail["Collapsed rail"]
    Open -->|"Yes"| Overlay["Expanded overlay or pushed tablet slot"]
```

## Width and Resize Management

The implementation separates three width concerns:

1. **Minimized width:** 56 pixels, represented by the literal `w-14` class.
2. **Default expanded width:** 224 pixels, represented by `w-56` and the 14-rem fallback.
3. **Configured or chosen expanded width:** a validated custom width, optionally persisted by `useResizablePanelSize`.

Grouped and sectioned configurations clamp custom expanded widths to at least 141 pixels so labels and row controls remain usable. Resizable configurations additionally apply configured minimum and maximum widths, available row width, and a reserved content width. The row is measured with `ResizeObserver` when available; test environments without `ResizeObserver` receive a one-time measurement.

During dragging, the component writes the active width directly to the sidebar's edge-specific custom property and marks the element with `data-resizing`. This disables the width transition while the pointer moves. On release, the selected width is committed to the resizable-panel hook. Reset returns to the configured default.

The desktop width is published in an isomorphic layout effect rather than during render. This keeps the server and client markup equivalent while allowing a head script to seed the width custom property before first paint.

## State and Preference Flow

Navigation Navigation Sidebar has separate state for desktop and tablet behavior:

- Desktop minimized state is persisted under `of.navigationSidebar.minimized` unless `config.collapsed` makes it controlled.
- Tablet minimized state is in memory and starts minimized whenever the component enters tablet mode.
- A controlled collapse change can command the tablet overlay as well as control desktop state.
- `revealSignal` opens tablet UI on change and expands a collapsed desktop sidebar.
- `dismissSignal` closes tablet UI on change.
- A changed `currentPath` closes a forced tablet overlay.
- Group expansion is either one-open, multi-open with a storage key, or section folding.
- A pending item is held until the committed active id changes; pending is never treated as active.

```mermaid
stateDiagram-v2
    [*] --> Minimized
    Minimized --> Expanded: Toggle or reveal signal
    Expanded --> Minimized: Toggle or dismiss signal
    Expanded --> Minimized: Tablet route commit or Escape
    Minimized --> Resizing: Begin resize while expanded policy allows
    Resizing --> Expanded: Commit or reset width
    Expanded --> Expanded: Current path changes active item
```

## Navigation and Active-State Semantics

Each navigation item is rendered with a real destination when it has a path. This preserves browser features such as prefetching, open-in-new-tab, open-in-new-window, and middle-click behavior.

For a normal click:

1. The event is stopped from bubbling through the sidebar.
2. An item-level `onClick` runs, if present, and the tablet overlay closes.
3. A path-less item does nothing after its item callback is absent.
4. A modified or non-primary click is left to the browser and does not create a pending state.
5. If `onNavigate` exists, the component prevents the default, marks a different item pending, and delegates the path to the host.
6. The tablet overlay closes after a normal path click.
7. The committed active item changes only when the supplied path or item activity resolves to the new route.

`isModifiedClick` treats modifier keys and any non-primary mouse button as browser-owned navigation. This is important because the component must not optimistically close or highlight a link opened elsewhere.

```mermaid
sequenceDiagram
    participant User as User
    participant Sidebar as Navigation Sidebar
    participant Host as Host Router
    participant Path as Current Path

    User->>Sidebar: Click navigation item
    alt Modified or middle click
        Sidebar-->>User: Preserve native anchor behavior
    else Item callback exists
        Sidebar->>Sidebar: Run item callback
        Sidebar->>Sidebar: Close tablet overlay
    else Host navigation callback exists
        Sidebar->>Sidebar: Mark item pending
        Sidebar->>Host: Call onNavigate(path)
        Host->>Path: Commit route
        Path-->>Sidebar: New currentPath
        Sidebar->>Sidebar: Resolve committed active item
        Sidebar->>Sidebar: Clear pending item
    else No host navigation callback
        Sidebar-->>User: Allow anchor default navigation
    end
```

The distinction between active and pending is an accessibility and correctness guarantee. Active state represents the page confirmed by the route, including the accent treatment and `aria-current="page"`. Pending state is only a soft visual response to a click and cannot announce that the destination is already current.

## Rendering Variants

### Flat Navigation

The default variant maps each item to `NavigationSidebarItemButton`. Primary and secondary items are rendered in separate navigation regions. The current item is determined by the active matcher and receives the committed active state.

### Grouped Navigation

The grouped variant renders hierarchical entries and supports either one open group or multiple open groups. The active matcher searches children, allowing a child route to keep its parent group open and to identify the committed child. Grouped rows use an inset layout and synchronized width and opacity transitions.

### Sectioned Navigation

The sectioned variant renders independently foldable sections. Folding is separate from group opening, and the sectioned skeleton preserves section boundaries while entries are loading.

### Host Slots

Slots remain mounted where possible so host state such as search input can survive a collapse and re-expansion. The section slot is hidden visually in the narrow rail unless it is a function that can adapt to minimized state. Footer content is pinned above the toggle and can be inset according to configuration.

## Loading Behavior

When `config.loading` is true, the component substitutes placeholder rows only. The header, width, toggle, responsive geometry, overlay, and slots remain part of the same sidebar structure. This avoids a second skeleton layout that could drift from the loaded version.

Primary and secondary loading counts default to seven and two rows. A sectioned configuration can provide section-specific loading information. The primary and secondary navigation regions expose `aria-busy`, while individual placeholder rows are hidden from assistive technology by their row implementations.

## Accessibility and Interaction Details

The component provides several accessibility-oriented behaviors:

- The sidebar is labeled `Main navigation sidebar`.
- Primary and secondary regions have distinct navigation labels.
- Loading regions expose `aria-busy`.
- The scrim is hidden from assistive technology with `aria-hidden` and is non-interactive while closed.
- The flex-flow placeholder is `aria-hidden` because it reserves layout space rather than conveying content.
- The toggle remains interactive when navigation items are disabled.
- Escape closes an open tablet overlay.
- Real anchors preserve standard browser navigation gestures.
- Active state is withheld until route confirmation, preventing a false `aria-current` announcement.
- Labels fade and the section rail becomes available only when the container is wide enough for readable content.

The component also respects reduced-motion preferences for grouped and sectioned transitions and can disable width animation when the host's container queries make per-frame layout expensive.

## Process Flow

```mermaid
flowchart TD
    Start["Receive configuration"] --> Mode["Derive viewport and overlay mode"]
    Mode --> Hydrate["Resolve hydration-safe minimized state"]
    Hydrate --> Width["Resolve configured or persisted width"]
    Width --> Active["Resolve committed active entry"]
    Active --> Variant{{"Navigation variant"}}
    Variant -->|"Flat"| FlatRows["Render flat rows"]
    Variant -->|"Grouped"| GroupRows["Render grouped rows"]
    Variant -->|"Sectioned"| SectionRows["Render sectioned rows"]
    FlatRows --> Slots["Render slots and secondary rows"]
    GroupRows --> Slots
    SectionRows --> Slots
    Slots --> Effects["Publish width and enable transitions"]
    Effects --> Interaction["Handle clicks, toggles, resize, and Escape"]
    Interaction --> Route["Host commits path"]
    Route --> Active
```

## Integration Guidance

Hosts embedding Navigation Navigation Sidebar should:

1. Supply stable item ids and paths so active and pending state remain meaningful.
2. Pass `currentPath` when active matching must include routes that do not expose item-level activity callbacks.
3. Provide `onNavigate` only when the host owns routing; otherwise leave it absent so anchors retain default behavior.
4. Treat `collapsed` as controlled state and implement `onCollapsedChange` as the source-of-truth update.
5. Use `revealSignal` and `dismissSignal` as change tokens, not as persistent boolean commands.
6. Seed the relevant width custom property before first paint when eliminating the expanded-width flash is important.
7. Give resizable configurations a storage key and reserve enough content width for the application work area.
8. Use `pushOnTablet` only when the layout can accommodate a real content-width change.
9. Keep slot render functions responsive to the `minimized` value and use the supplied `toggle` callback where appropriate.
10. Disable width animation for layouts whose content is a size container, side panel, or composer dock when animation causes excessive re-layout.

## Testing Considerations

Tests for this module should cover the state boundaries rather than only the visual list:

- Server and hydrated markup remain structurally consistent when local storage contains a desktop preference.
- Tablet entry starts minimized and does not overwrite the desktop preference.
- Desktop and tablet toggles update their respective state models.
- Controlled collapse changes command the tablet overlay without writing the desktop preference.
- Reveal and dismiss signals respond only to changes.
- Escape and scrim clicks close an open overlay.
- Modified clicks preserve default anchor behavior and do not create pending state.
- Normal host-routed clicks mark pending state until the committed path changes.
- Active matching resolves nested grouped and sectioned children.
- Loading placeholders preserve header, toggle, slot, and geometry behavior.
- Resizing clamps to configured limits, available row width, and reserved content width.
- Right-sided sidebars use the end width custom property and correct border placement.
- Reduced-motion and disabled-animation paths avoid unnecessary transitions.

## Operational Summary

Navigation Navigation Sidebar is a layout-aware navigation boundary, not merely a menu. Its central design decisions are to keep viewport-derived geometry in CSS, keep browser-only preferences outside server-rendered markup, keep tablet state transient, and keep pending navigation separate from route-confirmed active state. These choices let the same component support desktop rails, tablet overlays, drawers, grouped trees, sectioned trees, loading states, and resizable layouts without sacrificing hydration stability or native browser navigation.

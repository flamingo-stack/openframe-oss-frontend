# Navigation Mobile Burger Menu

The Navigation Mobile Burger Menu module provides the mobile navigation surface used by OpenFrame applications. It renders a responsive menu for small viewports, coordinates menu visibility and focus, applies scroll locking while the menu is open, and presents navigation items, user actions, host-provided slots, and logout behavior.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by this repository. The source component is [`mobile-burger-menu.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/mobile-burger-menu.tsx).

## Module Scope

The module contains two public TypeScript definitions:

| Component | Role |
| --- | --- |
| `MobileBurgerMenu` | Memoized client-side React component that renders the mobile menu surface. |
| `MobileBurgerMenuProps` | Configuration contract for visibility, navigation, user presentation, callbacks, and disabled state. |

The component supports two presentation families:

- **Flat menu:** A full-width panel that slides down below the 56-pixel header. Primary items use a two-column grid; secondary items and logout use full-width rows.
- **Drawer menu:** The `grouped` and `sectioned` variants render a side drawer with sidebar-compatible grouping, active-item resolution, slots, and optional portal hosting for nested popup content.

The menu is restricted to mobile layouts with `md:hidden`. Desktop navigation remains the responsibility of the corresponding desktop navigation surfaces.

## Architecture Overview

`MobileBurgerMenu` is an adapter between application-owned navigation configuration and reusable navigation/sidebar primitives from the frontend core library. It owns the mobile overlay lifecycle while delegating item structure, active matching, grouping, section folding, badges, and sidebar slots to neighboring library components.

```mermaid
flowchart TD
    Host["Application Host"] --> Menu["MobileBurgerMenu"]
    Host --> Config["NavigationSidebarConfig"]
    Config --> Menu
    Menu --> Flat["Flat Mobile Panel"]
    Menu --> Drawer["Grouped or Sectioned Drawer"]
    Menu --> Focus["Focus Trap and Scroll Lock"]
    Menu --> Sidebar["Sidebar Navigation Primitives"]
    Menu --> Slots["Host-Owned Navigation Slots"]
    Sidebar --> Items["Navigation Items and Active State"]
    Drawer --> Portal["Popup Portal Host"]
```

### Runtime Context

The implementation runs as a client component because it uses React state and effects, browser focus management, overlay scroll locking, and event handlers. It is not a data-fetching component: the host supplies the navigation configuration, current path, user information, and callbacks.

The component is published by `openframe-oss-lib` and consumed by this repository through the pinned frontend-core package version recorded in the repository ecosystem metadata. The component therefore executes inside the consuming app but gets its navigation types, icons, UI controls, hooks, and sidebar primitives from the library.

## Public API

### `MobileBurgerMenuProps`

| Property | Type | Behavior |
| --- | --- | --- |
| `isOpen` | `boolean` | Controls whether the menu is visible and interactive. |
| `onClose` | `() => void` | Closes the menu after backdrop, Escape, or navigation interactions. |
| `config` | `NavigationSidebarConfig` | Supplies items, variant, side, surface, current path, navigation callback, slots, groups, and related sidebar configuration. |
| `user` | Optional object | Supplies name, email, avatar URL, and role for the user card. |
| `onSearchUser` | Optional callback | Adds a user-search action to the user card. |
| `onEditProfile` | Optional callback | Adds an edit-profile action to the user card. |
| `onLogout` | Optional callback | Adds the final logout row. |
| `disabled` | Optional `boolean` | Disables navigation items and logout while preserving the ability to close the menu. Defaults to `false`. |

The component does not expose an internal open-state setter. The host owns `isOpen` and changes it in response to the callbacks, allowing the same state to coordinate the burger trigger and the menu surface.

## Navigation Configuration

The component divides `config.items` into primary and secondary collections:

- Items whose `section` is not `secondary` are rendered as primary navigation.
- Items whose `section` is `secondary` are rendered separately.

For each item, activation follows this order:

1. Invoke `item.onClick` when the item defines an item-level action.
2. Otherwise call `config.onNavigate` with `item.path` when a path is available.
3. Call `onClose` after the item action completes.

Grouped and sectioned entries use a specialized click path. A normal click on an item with a path is routed through the host navigation callback and prevents the browser's default anchor navigation when that callback exists. Modified clicks, such as opening a link in a new tab, are left to the browser and do not close the menu through the normal item path.

```mermaid
flowchart LR
    Click["User Clicks Navigation Item"] --> Action{"Item Has onClick?"}
    Action -->|"Yes"| ItemAction["Invoke Item Action"]
    Action -->|"No"| Path{"Item Has Path?"}
    Path -->|"Yes"| Navigate["Call config.onNavigate"]
    Path -->|"No"| Close["Close Menu"]
    ItemAction --> Close
    Navigate --> Close
    Modified["Modified Click"] --> Browser["Allow Browser Link Behavior"]
```

## Flat Menu Layout

The flat menu is used when `config.variant` is neither `grouped` nor `sectioned`.

### Surface Structure

The component renders two absolutely positioned layers below the unified 56-pixel header:

1. A dim backdrop using the shared drawer backdrop styling.
2. A full-width menu panel with a bottom border and background surface.

The backdrop and panel remain mounted when closed. The closed state uses opacity, translation, pointer-event suppression, and the `inert` attribute so hidden controls cannot receive focus or interaction.

The panel's maximum height is calculated as the available height below the header. Its content scrolls vertically with overscroll containment, preventing a mobile scroll gesture from leaking into the page while the menu is being explored.

### Item Presentation

Primary navigation items are rendered in a two-column CSS grid. Each item is a bordered row-style button with:

- An optional 16-pixel icon.
- A truncated label.
- An optional compact `NavigationItemBadge`.
- `aria-current="page"` when the item is active.
- An accessible label that includes the badge text when a badge exists.

Secondary navigation items are rendered as full-width rows below the primary grid. Logout is rendered after secondary navigation when `onLogout` is supplied.

## Grouped and Sectioned Drawer Layout

When `config.variant` is `grouped` or `sectioned`, the module renders a side drawer rather than the flat full-width panel.

### Drawer Positioning

The drawer defaults to the left side and can open from the right when `config.side` is `right`. It is limited to 85 percent of the viewport width and otherwise defaults to 300 pixels. Sectioned navigation may provide `config.expandedWidth`, which is used as the drawer width.

The drawer slides with a 300-millisecond transform transition. The drawer layer is positioned below the header and uses a high stacking layer so the panel and its popups remain above the backdrop. Horizontal overflow is clipped to prevent a closed, translated drawer from creating sideways scrolling or a zoomed-out mobile layout.

### Grouped Variant

The grouped variant uses `NavigationSidebarGroupedEntries` and `useOpenNavigationGroup`:

- The active item is resolved from the complete item tree.
- The active group is used as the initial open group.
- Clicking a group toggles that group's open state.
- Navigation entries remain expanded inside the drawer.
- Sidebar slots are rendered with `{ minimized: false, inDrawer: true }`.

### Sectioned Variant

The sectioned variant uses `NavigationSidebarSectionedEntries` and `useFoldedNavigationSections`:

- The active item is resolved with child items included.
- Sections can be folded independently.
- The configured groups storage key is passed to the folding hook.
- The sidebar's sectioned primary navigation classes are reused.
- An explicit expanded width is honored when configured.

### Drawer Slot Lifecycle

The grouped drawer can contain a sidebar section slot, such as a Mingo chat-history surface. To avoid maintaining an unnecessary duplicate history tree while the drawer is closed, the section slot follows a delayed unmount policy:

1. Mount immediately when the drawer opens.
2. Remain mounted while the drawer is open.
3. After close, remain mounted for 300 milliseconds so the slide-out transition can finish.
4. Unmount after the transition when the drawer is still closed.

The footer slot remains in the drawer's fixed bottom region whenever it is configured. Both slots receive the expanded, in-drawer slot state.

```mermaid
stateDiagram-v2
    [*] --> Closed
    Closed --> Open: isOpen becomes true
    Open --> Closing: isOpen becomes false
    Closing --> Closed: 300 ms slide completes
    Open --> Open: navigation or group state changes
    Closing --> Open: menu reopens before timeout
```

## User Card and Actions

When `user` is present, the component renders a card at the top of both the flat menu and drawer forms. The card includes:

- A round `SquareAvatar` with the supplied avatar URL and user-name fallback.
- Truncated user name and optional role badge.
- Optional email text.
- An optional search-users icon button.
- An optional edit-profile icon button.

When `disabled` is true, the card becomes visually muted and ignores pointer interaction through `pointer-events-none`. The user action buttons themselves are not passed the `disabled` prop in the current implementation, so hosts should avoid supplying action callbacks when those actions must be unavailable in a disabled menu.

Logout is rendered as a framed row with the error-colored logout icon. It is disabled when the menu is disabled and is always placed after the secondary navigation in both layout families.

## Accessibility And Interaction Management

The component coordinates several accessibility behaviors:

- The menu panel has `role="dialog"`, `aria-modal="true"`, and the label `Mobile navigation menu`.
- The panel is focusable with `tabIndex={-1}` so focus can be moved into it.
- `useFocusTrap` provides initial focus, Tab containment, Escape-to-close, and guarded focus restoration.
- `usePreventScroll` applies shared, reference-counted, iOS-aware scroll locking while the menu is open.
- The backdrop is marked `aria-hidden="true"` because it is a dismissal surface rather than content.
- The `inert` attribute removes closed-panel descendants from normal interaction and focus navigation.
- Active navigation entries expose `aria-current="page"`.
- Navigation regions are labeled separately as `Primary navigation` and `Secondary navigation`.
- Badges are included in the accessible name so assistive technology announces labels such as `Scripts (Beta)`.

Closing can occur through the backdrop, Escape, or a normal navigation action. The burger trigger itself is outside this module and remains the host's responsibility.

## Data Flow And State Ownership

The host owns durable application state, while the component owns transient presentation state.

| State | Owner | Purpose |
| --- | --- | --- |
| `isOpen` | Host | Determines visibility and interaction. |
| Navigation items and current path | Host configuration | Defines destinations and active resolution input. |
| Group open item | Component hook | Controls the expanded group in grouped drawers. |
| Folded section IDs | Component hook | Controls folded sectioned navigation and optional persistence key behavior. |
| Section slot mount state | Component | Keeps slot content alive through the closing transition. |
| Portal host element | Component | Provides a popup destination inside the drawer's stacking context. |
| User data and action callbacks | Host | Supplies identity presentation and account actions. |

```mermaid
flowchart TD
    HostState["Host State"] --> OpenState["isOpen"]
    HostConfig["Navigation Configuration"] --> Split["Primary and Secondary Split"]
    HostConfig --> Active["Active Item Resolution"]
    OpenState --> Focus["Focus Trap"]
    OpenState --> Scroll["Scroll Lock"]
    OpenState --> Visibility["Backdrop and Panel Visibility"]
    Active --> GroupState["Open Group or Folded Sections"]
    Split --> Render["Navigation Rendering"]
    GroupState --> Render
    User["User Data and Callbacks"] --> UserCard["User Card and Logout"]
    Render --> Close["onClose After Normal Navigation"]
```

## Interaction And Rendering Details

### Overlay Behavior

The overlay starts below the header rather than at the viewport origin. In the flat layout, absolute positioning keeps the overlay aligned with the application layout row, including layouts where an optional top banner changes the page structure. The drawer layout uses the same header offset and adds a dedicated stacking layer for the scrim, panel, and popup portal host.

### Reduced Motion

Panel and backdrop transitions use `motion-reduce:transition-none`. Users who prefer reduced motion therefore receive the same state changes without the 300-millisecond slide or opacity animation.

### Disabled Behavior

The `disabled` prop disables navigation rows and logout, suppresses active styling for disabled navigation items, and dims the user card. The close affordances remain available: the backdrop and Escape handling continue to invoke `onClose`. This prevents a disabled menu from trapping the user in an inaccessible open state.

### Portal Hosting

Drawer content is wrapped in `PortalContainerContext.Provider`. The provider receives a host element rendered outside the transformed panel. This is important because CSS transforms can change the containing block for fixed-position descendants. Popup content can therefore stack and position relative to the drawer layer without being clipped or incorrectly anchored by the sliding panel.

## Dependency Relationships

The module assembles the following library capabilities:

| Dependency | Responsibility |
| --- | --- |
| `usePreventScroll` from `@react-aria/overlays` | Scroll locking while the menu is open. |
| `useFocusTrap` | Focus entry, containment, Escape handling, and focus restoration. |
| Navigation sidebar types | Configuration, item, and slot-state contracts. |
| `NavigationSidebarGroupedEntries` | Grouped tree rendering and group interaction. |
| `NavigationSidebarSectionedEntries` | Sectioned navigation rendering and folding. |
| `resolveNavigationActive` | Active item and group resolution from the current path. |
| `NavigationItemBadge` | Compact badge rendering for navigation entries. |
| `PortalContainerContext` | Portal destination for drawer-owned popups. |
| `Button` and `SquareAvatar` | Consistent controls and user identity presentation. |
| Shared drawer backdrop styles | Consistent overlay appearance. |

The module also relies on navigation item behavior supplied through `NavigationSidebarConfig`, including item callbacks, paths, slots, current-path information, and optional route handling.

## Process Flow

```mermaid
sequenceDiagram
    participant Host as "Application Host"
    participant Menu as "MobileBurgerMenu"
    participant Focus as "Focus and Scroll Services"
    participant Nav as "Navigation Primitive"

    Host->>Menu: Provide isOpen, config, user, and callbacks
    Menu->>Focus: Enable focus trap and scroll lock
    Menu->>Nav: Resolve active item and render entries
    Host->>Menu: Set isOpen to false or receive close request
    Menu->>Focus: Restore focus and release scroll lock
    Menu-->>Host: Invoke onClose
```

## Testing Considerations

Tests for this module should verify behavior rather than implementation styling. Important cases include:

- Flat menus render primary items in a two-column layout and secondary items full width.
- Grouped and sectioned variants render a side drawer below the header.
- Left and right drawer directions apply the correct closed and open transforms.
- Active items expose the correct accessible state.
- Badge text is included in the accessible name.
- Normal navigation invokes the item callback or configured navigation callback and closes the menu.
- Modified clicks preserve browser link behavior.
- Backdrop clicks and Escape invoke `onClose`.
- Closed panels are inert and do not expose descendants to keyboard navigation.
- Scroll locking is enabled only while the menu is open.
- Section slots remain mounted through the closing transition and unmount afterward.
- User actions and logout are rendered only when their callbacks are provided.
- Disabled mode prevents navigation and logout while still permitting dismissal.
- Reduced-motion classes are present on animated surfaces.
- Drawer popup content receives a portal host outside the transformed panel.

## Maintenance Guidance

When changing this module, preserve the following invariants:

1. Keep the 56-pixel header offset synchronized with the unified top-navigation small bar.
2. Keep normal navigation and modified-click behavior distinct so new-tab interactions are not accidentally intercepted.
3. Preserve `inert` on closed panels and the focus-trap lifecycle for keyboard accessibility.
4. Keep the 300-millisecond delayed section-slot unmount aligned with the drawer transition duration.
5. Use the sidebar's existing active-resolution and rendering primitives instead of creating a second navigation model.
6. Keep portal content outside the transformed drawer panel to avoid fixed-position and stacking-context regressions.
7. Verify both flat and drawer variants when changing shared user-card, logout, backdrop, or disabled-state behavior.

## Source And Ownership

This repository runs the module from the external `openframe-oss-lib` frontend-core artifact rather than defining the component locally. For implementation details, review the versioned source file in the [OpenFrame OSS Library repository](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/mobile-burger-menu.tsx).

# Navigation Sliding Sidebar

The Navigation Sliding Sidebar module provides a client-side, animated navigation drawer for OpenFrame applications. It renders hierarchical navigation items in a fixed panel that slides from either edge of the viewport, coordinates with the application header, locks page scrolling while open, and supports keyboard escape handling and focus restoration.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. The application consumes that artifact through the pinned package-preview dependency recorded for this repository. The implementation source is [sliding-sidebar.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/sliding-sidebar.tsx).

## Purpose and Scope

Navigation Sliding Sidebar is a presentation and interaction component rather than a routing implementation. Its responsibilities are to:

- Display a supplied tree of `NavigationItem` objects.
- Expand and collapse branches locally within the drawer.
- Render optional icons, badges, active-state styling, and custom elements.
- Invoke caller-provided actions for leaf items and then close the drawer.
- Animate the backdrop, panel entry, panel exit, and branch expansion.
- Keep the drawer aligned below the measured application header.
- Prevent background scrolling while the drawer is open.
- Provide Escape-to-close, initial focus, guarded focus restoration, and closed-state inertness.

Navigation itself remains owned by the caller. In particular, `href` is descriptive to this component: the component invokes `item.onClick` when present and then calls `config.onClose`; it does not perform routing directly.

## Architectural Context

The module belongs to the navigation component family in the OpenFrame OSS Library. It sits between application-provided navigation configuration and reusable UI, accessibility, animation, and layout hooks.

```mermaid
flowchart LR
    App["OpenFrame application"] --> Config["SlidingSidebarConfig"]
    Config --> Sidebar["SlidingSidebar"]
    Sidebar --> Items["NavigationItem tree"]
    Sidebar --> Header["useHeaderHeight"]
    Sidebar --> Focus["useFocusTrap"]
    Sidebar --> Scroll["usePreventScroll"]
    Sidebar --> Motion["Framer Motion"]
    Sidebar --> Button["Button primitive"]
    Sidebar --> Backdrop["Drawer backdrop styles"]
    Sidebar --> Router["Caller-owned navigation"]
```

The component is consumed by applications in this repository through the OpenFrame OSS Library dependency. The repository also consumes the NATS Rust Client for other runtime functionality, but NATS is not part of the sidebar's rendering or interaction path.

## Public API

### SlidingSidebarProps

`SlidingSidebarProps` contains one property:

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `config` | `SlidingSidebarConfig` | Yes | Controls visibility, placement, content, close behavior, and optional styling. |

### SlidingSidebarConfig

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `items` | `NavigationItem[]` | Yes | Top-level navigation entries. Entries can contain recursively nested `children`. |
| `footer` | `React.ReactNode` | No | Content rendered in a bordered footer area at the bottom of the panel. |
| `isOpen` | `boolean` | Yes | Determines whether the backdrop is shown and whether the panel is on-screen. |
| `onClose` | `() => void` | Yes | Called by the backdrop, Escape handling, and leaf-item activation. |
| `position` | `'left' \| 'right'` | No | Controls the opening edge. The default behavior is the left side. |
| `className` | `string` | No | Additional classes applied to the fixed sidebar panel. |

### NavigationItem

| Property | Type | Description |
| --- | --- | --- |
| `id` | `string` | Stable identity used for local expansion state and React keys. |
| `label` | `string` | Visible item label. Long labels are truncated within the row. |
| `href` | `string` | Optional destination metadata. Navigation remains caller-owned. |
| `icon` | `React.ReactNode` | Optional leading icon. |
| `badge` | `React.ReactNode \| number \| string` | Optional trailing badge or count. |
| `isActive` | `boolean` | Applies active accent and on-accent text styling. |
| `children` | `NavigationItem[]` | Optional nested items. A non-empty array makes the item expandable. |
| `onClick` | `() => void` | Optional action invoked when a leaf item is selected. |
| `element` | `React.ReactNode` | Optional completely custom content. When supplied, the item bypasses standard row rendering. |

## Rendering Structure

The component returns three conceptual surfaces: a conditional backdrop, a fixed sliding panel, and the panel's navigation and footer content.

```mermaid
flowchart TD
    Root["SlidingSidebar"] --> Hydration{{"Hydrated?"}}
    Hydration -->|"No"| Nothing["Render nothing"]
    Hydration -->|"Yes"| Backdrop["Animated backdrop"]
    Hydration --> Panel["Fixed sliding aside"]
    Panel --> Spacer["Dynamic header spacer"]
    Panel --> Nav["Scrollable navigation"]
    Panel --> Footer{{"Footer supplied?"}}
    Footer -->|"Yes"| FooterContent["Safe-area-aware footer"]
    Footer -->|"No"| Complete["Panel complete"]
    FooterContent --> Complete
    Nav --> ItemTree["Recursive item renderer"]
```

### Hydration Boundary

`useIsHydrated` prevents the sidebar from rendering during server-side rendering. This avoids displaying an interactive, viewport-dependent surface before the client has established its browser state.

After hydration, the component keeps the panel mounted and moves it off-screen when closed. Keeping it mounted allows Framer Motion to animate the transition in both directions. The `inert` attribute prevents the closed panel's controls from participating in keyboard interaction.

### Header Alignment

`useHeaderHeight` measures the application header and announcement bar, with a 72-pixel first-paint fallback. The result is applied to a non-shrinking spacer at the top of the panel. This is important because the panel is viewport-fixed while the application header remains in a higher visual layer.

### Navigation Item Rendering

The recursive renderer handles items in the following order:

1. If `element` is supplied, it renders that custom element inside a keyed wrapper.
2. If the item has children, it renders an expandable transparent button and a nested animated region.
3. If the item has an `href` but no children, it renders a leaf button and invokes the optional callback before closing.
4. Otherwise, it renders a callback-only leaf button and closes after activation.

Branch expansion is local component state. Each expanded item is tracked by its `id` in a `Set<string>`. Expansion does not alter the caller's configuration and is not persisted across component remounts.

## Interaction and Data Flow

```mermaid
sequenceDiagram
    participant Caller as "Application"
    participant Sidebar as "SlidingSidebar"
    participant User as "User"
    participant Motion as "Animation layer"
    participant Navigation as "Caller navigation"
    Caller->>Sidebar: "Provide config with items and isOpen"
    Sidebar->>Sidebar: "Measure header and evaluate hydration"
    User->>Sidebar: "Open drawer"
    Sidebar->>Motion: "Animate backdrop and panel into view"
    Sidebar->>Sidebar: "Lock page scroll and focus panel"
    User->>Sidebar: "Expand branch"
    Sidebar->>Motion: "Animate nested children"
    User->>Sidebar: "Select leaf item"
    Sidebar->>Navigation: "Invoke item.onClick when supplied"
    Sidebar->>Caller: "Invoke config.onClose"
    User->>Sidebar: "Click backdrop or press Escape"
    Sidebar->>Caller: "Invoke config.onClose"
    Sidebar->>Motion: "Animate panel out of view"
```

### Opening and Closing

The caller controls `config.isOpen`. When the value is true:

- The backdrop fades in from transparent to opaque.
- The panel animates to `x: 0`.
- The panel receives dialog semantics and the accessible label `Navigation sidebar`.
- Background scrolling is prevented.
- The focus helper focuses the first visible focusable element, or the panel itself when none exists.

When the value is false:

- The backdrop is removed with an exit animation.
- A left-positioned panel translates to `-100%`; a right-positioned panel translates to `100%`.
- The panel becomes inert while it remains mounted off-screen.
- The focus helper restores focus only when focus is still within the closing surface or has fallen back to the document body.

The guarded focus restoration avoids stealing focus from a new dialog that may have opened during a footer action or another close transition.

### Backdrop Behavior

The backdrop covers the viewport at z-index 45 and calls `config.onClose` on click. The panel is at z-index 46. This places the open drawer above lower application content and the footer, while leaving the application header visible above it. The layer remains below higher-priority modal and dialog surfaces.

### Panel Placement

`position: 'left'` applies a right border and left-edge movement. `position: 'right'` applies a left border and right-edge movement. Both variants use the same width, vertical bounds, scroll behavior, and content structure.

## Animation Model

Framer Motion supplies both the panel and branch animations.

| Surface | Closed state | Open state | Motion behavior |
| --- | --- | --- | --- |
| Backdrop | Not rendered or exiting | Full viewport with backdrop class | 300 ms eased opacity transition |
| Sidebar panel | Off-screen on its configured side | `x: 0` | Spring with damping 25, stiffness 300, mass 0.8 |
| Expandable branch | Not rendered | Nested content visible | Height and opacity animation via `AnimatePresence` |
| Chevron | Unrotated | Rotated 90 degrees | CSS transform transition |

When `useReducedMotion` reports a preference for reduced motion, panel movement uses a zero-duration transition. The branch and chevron styles still express the state change, but panel travel is not animated.

## Accessibility and Input Management

Navigation Sliding Sidebar is deliberately a non-modal dialog. The header remains visible and reachable above the drawer, so the component calls `useFocusTrap` with `contain: false` and does not set `aria-modal`.

The accessibility behavior includes:

- `role="dialog"` only while open.
- `aria-label="Navigation sidebar"` only while open.
- A focus target on the first visible focusable control, or the aside container as a fallback.
- Escape handling through `config.onClose`.
- Guarded focus restoration after close.
- `inert` while closed so off-screen controls are not interactive.
- Scroll locking through React Aria's shared, reference-counted prevention mechanism.
- Button-based controls for expandable and leaf entries.
- Visible active-state styling that is independent of route resolution.

The focus behavior intentionally allows Tab to leave the drawer because the application header is part of the active navigation experience. Applications that need a fully modal mobile menu should use a modal or drawer primitive whose semantics match that requirement instead of changing this component's non-modal contract implicitly.

## Styling and Layout

The panel uses the OpenFrame design-token classes for its surface, border, text, accent, and viewport layer. Each standard row is full width, rounded, and clipped to preserve compact navigation layouts.

- Top-level rows use reduced left padding.
- Nested rows use increased left padding to communicate hierarchy.
- Active rows use the accent background and on-accent text tokens.
- Inactive rows use primary text and border-color hover styling.
- Navigation content scrolls vertically with overscroll containment.
- The optional footer has a top border and bottom padding that accounts for `safe-area-inset-bottom`, including the iOS home indicator area.
- The panel width is fixed at the component's standard narrow navigation width, while `className` allows application-level additions.

## Caller Integration Contract

A caller should treat the sidebar as a controlled component:

1. Build a stable `items` tree with unique `id` values.
2. Set `isOpen` from application state.
3. Supply `onClose` that changes that state to closed.
4. Put route transitions or external navigation in `NavigationItem.onClick`.
5. Mark the currently active item with `isActive` when the caller's route state changes.
6. Use `footer` for account actions or other content that should remain below the scrollable item list.

The `href` field does not cause this component to render an anchor or navigate by itself. This keeps routing compatible with host frameworks, including applications that need client-side routing, external targets, or custom navigation side effects.

## State and Lifecycle Considerations

### Local State

Only expansion state is local to the component. Visibility, placement, item data, and close behavior are controlled by the caller. Replacing the item tree does not automatically reconcile expanded IDs; stale IDs simply stop affecting the rendered tree.

### Browser-Only Behavior

Header measurement, focus management, scroll locking, inertness, and animation are browser concerns. The hydration guard ensures these behaviors begin only after client hydration.

### Unmounting and Restoration

The component normally remains mounted while closed so exit animations can complete. If the parent unmounts it, the focus helper still applies its guarded restoration rules during cleanup. Consumers should avoid unmounting the caller's focus origin prematurely if they depend on restoration.

## Failure Modes and Diagnostics

| Symptom | Likely cause | Diagnostic action |
| --- | --- | --- |
| A leaf click closes the panel but does not navigate | No `onClick` was supplied, or the callback does not handle `href` | Confirm that route handling is implemented by the caller. |
| A branch does not expand | `children` is empty or missing | Inspect the item tree and ensure the child array contains entries. |
| Two branches expand unexpectedly | IDs are not unique | Ensure every navigation item has a unique stable `id`. |
| The panel overlaps the header | The host header does not match the measurement assumptions | Inspect header and announcement-bar heights and the host z-index hierarchy. |
| Closed controls remain keyboard reachable | The host browser or accessibility tooling does not honor `inert` | Verify the rendered attribute and consider the host application's inert support. |
| Motion feels too slow or absent | Reduced-motion preference is active or host styles override transitions | Inspect `prefers-reduced-motion` and the applied motion styles. |
| Footer content is hidden behind the home indicator | Host layout overrides safe-area padding | Preserve the footer's bottom padding expression and viewport configuration. |

## Testing Guidance

Tests for this module should verify behavior rather than implementation details:

- The component renders nothing before hydration and renders the panel after hydration.
- Left and right positions use the expected off-screen direction and border side.
- Opening shows the backdrop and dialog semantics.
- Clicking the backdrop calls `onClose`.
- Pressing Escape calls `onClose`.
- Opening focuses the first available control, with a panel fallback when no control exists.
- Closing restores focus only when the focus remains within the sidebar surface.
- Closed content is inert.
- Branch buttons toggle their children and animate the expanded region.
- Leaf callbacks run before `onClose`.
- Custom `element` content bypasses standard item rendering.
- Badges and active styling appear for both branch and leaf rows.
- Reduced-motion preferences disable panel travel duration.
- Footer content receives the safe-area-aware bottom padding.

## Related Navigation Responsibilities

Navigation Sliding Sidebar is intentionally focused on a sliding, hierarchical surface. The broader navigation component family contains separate concerns for navigation configuration, active-item matching, mobile sheets, grouped or sectioned sidebars, application layout coordination, and route execution. Those concerns should remain in their respective modules; callers should pass the resulting item tree and callbacks into Navigation Sliding Sidebar rather than duplicate routing or global navigation state inside this component.

## Source and Ownership

- Implementation: [sliding-sidebar.tsx in the OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/sliding-sidebar.tsx)
- Public component: `SlidingSidebar`
- Public prop type: `SlidingSidebarProps`
- Configuration types: `SlidingSidebarConfig` and `NavigationItem`
- Runtime artifact: `@flamingo-stack/openframe-frontend-core`

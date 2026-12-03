# Navigation Navigation Sidebar Item

The Navigation Navigation Sidebar Item module provides the reusable row used for an entry in the application navigation sidebar. It renders a consistent navigation surface for loaded and loading states, chooses an anchor when an item has a destination, falls back to a button for action-only or disabled entries, and communicates active, pending, unread, badge, and collapsed-sidebar states to users and assistive technology.

The module is implemented in the shared OpenFrame Frontend Core artifact and is consumed by this repository's web application.

## Module Scope

The module contains two exported core components:

- `NavigationSidebarItemButton`: the memoized public component that switches between the loaded row and its skeleton.
- `NavigationSidebarItemButtonProps`: the discriminated prop type for loaded and loading states.

The implementation also contains private loaded-row and skeleton renderers. Keeping the skeleton beside the loaded row ensures that both states use the same row height, inset, icon box, and label geometry.

Source: [navigation-sidebar-item.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/navigation-sidebar-item.tsx)

## Architectural Position

Navigation Navigation Sidebar Item is a leaf component in the navigation presentation layer. The surrounding navigation system supplies the item model, active and pending state, collapsed or expanded state, disabled state, and click handler. The row delegates navigation semantics to the shared `Button` and `Link` primitives while composing badges, unread indicators, tooltips, loading scope, and skeleton presentation.

```mermaid
flowchart LR
    Config["Navigation configuration"] --> Item["NavigationSidebarItem"]
    Match["Navigation active matching"] --> Row["Navigation Navigation Sidebar Item"]
    Config --> Row
    Scope["Loading scope"] --> Row
    Row --> Button["Button primitive"]
    Row --> Link["Link shim"]
    Row --> Badge["Navigation item badge"]
    Row --> Unread["Unread indicator"]
    Row --> Tooltip["Tooltip primitives"]
    Row --> Skeleton["Unified skeleton"]
    Button --> Sidebar["Navigation sidebar"]
    Link --> Sidebar
```

The active-state matching logic and the parent sidebar composition are outside this module. This component consumes their results rather than deciding which route is active or how navigation entries are grouped.

## Component Contract

### `NavigationSidebarItemButton`

`NavigationSidebarItemButton` is a memoized client component. It performs one early state switch:

1. If the current loading scope is active, or `loading` is true, it renders the row skeleton.
2. Otherwise, it renders the loaded navigation entry.

This means callers do not need to coordinate a separate loading component with the real row. The component receives `showLabel` in both modes so the loading form follows the sidebar's expanded or minimized presentation.

### `NavigationSidebarItemButtonProps`

The public prop type has two forms:

- **Loaded form**: requires the navigation item, active state, pending state, label visibility, disabled state, and click handler. `loading` is optional.
- **Loading form**: allows the loaded-row fields to be partial, requires `loading: true`, and still requires `showLabel`.

The loaded item is a `NavigationSidebarItem` from the shared navigation types. Its relevant values are the display label, optional badge, optional path, optional custom click handler, icon, and optional unread count.

## Rendering Model

The component renders the same semantic row in two possible interactive forms:

- A link-backed row when the item has a path, is not disabled, and does not provide a custom `onClick`.
- A button-backed row when the item is disabled, has no path, or supplies a custom click handler.

The link-backed form preserves browser and framework navigation affordances, including viewport prefetching, status-bar URL feedback, middle-click, modifier-click, copying the link, and opening the destination in a new tab. The button-backed form is appropriate for actions without a destination and for disabled entries, because an anchor cannot express the disabled state in the same way.

```mermaid
flowchart TD
    Start["Receive sidebar item props"] --> Loading{{"Loading scope or loading prop?"}}
    Loading -->|"Yes"| Skeleton["Render navigation row skeleton"]
    Loading -->|"No"| Loaded["Build loaded row content"]
    Loaded --> Destination{{"Disabled, no path, or custom action?"}}
    Destination -->|"Yes"| Action["Render rail button"]
    Destination -->|"No"| DestinationLink["Render rail link"]
    Skeleton --> Finish["Return stable row layout"]
    Action --> Finish
    DestinationLink --> Finish
```

## Loaded Row Structure

The loaded row is assembled from three visual regions:

1. **Icon region**: clones the item's icon and forces its color to inherit from the row state. When the sidebar is minimized and unread content exists, an unread dot is placed beside the icon.
2. **Label region**: displays the label only when `showLabel` is true. The label and optional navigation badge fade and contract together when the sidebar is minimized. The wrapper uses overflow clipping so a badge cannot create a horizontal scrollbar.
3. **Unread count region**: when labels are visible and the item has unread content, displays a count pill. Counts above 99 are rendered as `99+`.

The loaded row uses the shared `rail` button styling and a fixed `h-14` row layout. The fixed height is also used by the skeleton to prevent layout movement during the loading handoff.

```mermaid
flowchart LR
    Row["Rail row"] --> Icon["Icon region"]
    Row --> Label["Label region"]
    Row --> Count["Unread count region"]
    Icon --> Dot["Unread dot when minimized"]
    Label --> Text["Truncated label"]
    Label --> ItemBadge["Optional item badge"]
    Count --> Display["Count or 99 plus"]
```

## Active And Pending States

The component deliberately separates active and pending state:

- `isActive` represents the page identified by the current pathname. When true and the item is not disabled, the row receives `data-state="active"` and `aria-current="page"`.
- `isPending` represents a clicked destination whose route transition has not completed. It sets `aria-busy` but does not set the active state.

This distinction prevents a clicked row from receiving the current-page accent before the application has actually arrived at its destination. The active page remains the source of truth for the visual accent and accessibility announcement.

```mermaid
stateDiagram-v2
    [*] --> Inactive
    Inactive --> Pending: user activates destination
    Pending --> Active: pathname matches destination
    Pending --> Inactive: navigation leaves destination
    Active --> Pending: user selects another destination
    Active --> [*]: component leaves the sidebar
```

A disabled active item does not receive the active `data-state`, although the shared accessibility values still describe the supplied active state. Callers should normally avoid presenting a disabled entry as the current destination.

## Loading Behavior

Loading can originate from either the component's explicit `loading` prop or the ambient loading scope returned by `useLoadingScope`. In either case, the component renders an inert skeleton marked with `aria-hidden="true"`.

The skeleton preserves the loaded row's main geometry:

- The `h-14` row height.
- A 24-pixel icon placeholder.
- The label column only when `showLabel` is true.
- The same label-column spacing used by the loaded row.

Because the loading switch happens before loaded content is built, the row does not expose partially populated navigation controls while navigation configuration is being read.

## Accessibility And Interaction Semantics

The accessible name is derived from the item label and optional badge. For example, an item with label `Devices` and badge `Beta` is announced as `Devices (Beta)`. The same combined string is used as the minimized rail title, while the expanded label remains visible in the row.

The component applies the following semantics:

- `aria-current="page"` only for the active page.
- `aria-busy` for a pending route transition.
- `aria-label` for a stable accessible name, including the optional badge stamp.
- `aria-hidden` on the collapsed label region because the row-level name remains available.
- `aria-hidden="true"` on the loading skeleton because it is presentation-only.
- A real link for destination-bearing entries, preserving native browser navigation behavior.
- A real button for action-only, custom-action, and disabled entries.

The expanded label uses a clipped-label tooltip only when the label is actually clipped and the label is visible. In the minimized rail, the row title provides the complete accessible and pointer-hover text instead of rendering a visible label beneath the icon.

## Data Flow And Event Handling

The parent owns the navigation event policy through `onClick`. The row passes the selected `NavigationSidebarItem` and the originating mouse event to that handler. For link-backed entries, the handler runs on the link click while the browser and framework retain normal link behavior. For button-backed entries, the handler is the button's action.

```mermaid
sequenceDiagram
    participant User as User
    participant Row as Navigation row
    participant Handler as Parent click handler
    participant Router as Browser or router
    participant Page as Destination page
    User->>Row: Activate entry
    Row->>Handler: item and mouse event
    alt Button-backed action
        Handler-->>Row: Perform custom action
    else Link-backed destination
        Row->>Router: Follow item path
        Router-->>Page: Begin route transition
        Page-->>Row: Pathname becomes active
    end
```

The component itself does not perform route matching, fetch navigation configuration, or manage unread state. Those responsibilities remain with the navigation container and the shared navigation model.

## Dependency Relationships

The implementation depends on the following shared capabilities:

| Dependency | Role in this module |
| --- | --- |
| `NavigationSidebarItem` | Supplies the item label, icon, path, badge, unread count, and optional custom action. |
| `Button` and `BUTTON_KIND_CLASS` | Provides rail styling and the button or `asChild` link surface. |
| Link shim | Provides the framework-compatible destination link. |
| `useLoadingScope` | Allows a surrounding loading boundary to replace the row with its skeleton. |
| `UnifiedSkeleton` | Draws the loading placeholder while preserving row geometry. |
| `NavigationItemBadge` | Displays the item's optional textual badge in the expanded label region. |
| `UnreadDot` | Indicates unread content when the sidebar is minimized. |
| `FloatingTooltip` | Exposes the full label when a visible label is clipped and supplies the minimized rail title pattern. |
| `useClippedLabelTooltip` | Detects whether the expanded label needs a tooltip. |
| `cn` | Combines state-dependent utility classes. |

The module is part of the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend. The package version recorded for this repository is `0.0.977` through the package preview dependency.

## Usage Guidance

When integrating the component:

1. Provide a stable `NavigationSidebarItem` with a meaningful label and icon.
2. Set `isActive` from pathname-derived navigation matching rather than from the last clicked item.
3. Use `isPending` to announce a transition without visually moving the active accent.
4. Pass the sidebar's current label visibility through `showLabel` in both loaded and loading states.
5. Supply `onClick` when the parent needs analytics, drawer coordination, or custom action behavior.
6. Avoid supplying both a destination and a custom `onClick` when the desired behavior is a normal link, because the component intentionally chooses the button form whenever `item.onClick` exists.
7. Keep unread counts numeric and non-negative; zero or an absent count produces no unread indicator.

## Design Invariants

The following invariants are important when changing the component:

- Loaded and loading rows must retain the same height and primary horizontal geometry.
- A pending item must never be promoted to the active page solely because it was clicked.
- Badge text must remain part of the accessible name even when the sidebar is minimized.
- The minimized rail must not expose a visible label or badge that causes horizontal overflow.
- Destination-bearing entries should remain real links unless disabled or intentionally converted into custom actions.
- The component should preserve native modifier-click and new-tab behavior for normal destinations.
- The skeleton must remain inert and must not be announced as a navigation destination.

## Failure Modes And Troubleshooting

### The Row Does Not Become Active

Check the parent pathname matching and the value passed to `isActive`. This component does not derive active state from `isPending`, click history, or the presence of a path.

### A Destination Renders As A Button

The row intentionally renders a button if the item is disabled, lacks `path`, or has `onClick`. Remove the custom handler when native link behavior is required.

### The Label Is Missing In The Expanded Sidebar

Verify `showLabel` and the surrounding layout state. Also check whether an ambient loading scope is active, because the component will render its skeleton instead of loaded content while that scope is active.

### A Badge Causes Overflow

The label column is expected to clip its contents and the badge is shrink-resistant. Preserve the `min-w-0`, `overflow-hidden`, and shrink behavior when modifying the layout.

### The Loading Transition Shifts The Sidebar

Compare the loaded row and skeleton classes. In particular, preserve the shared `h-14` height, icon placeholder dimensions, and label-column spacing.

## Summary

Navigation Navigation Sidebar Item is a small but policy-rich navigation primitive. It unifies link and button behavior, keeps active and pending states semantically distinct, preserves native browser navigation affordances, exposes unread and badge information accessibly, supports minimized rails, and maintains stable geometry during loading. Its surrounding navigation modules remain responsible for configuration, grouping, active-route resolution, and sidebar layout orchestration.

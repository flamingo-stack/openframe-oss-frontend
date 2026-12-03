# Ui Actions Menu

The Ui Actions Menu module provides the reusable action-menu surface used by OpenFrame frontend applications. It combines a direct menu renderer, a dropdown wrapper, nested submenus, mobile drill-down navigation, keyboard interaction, loading-state protection, viewport-aware positioning, and optional secondary row actions.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository. The primary source file is [`actions-menu.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/actions-menu.tsx).

## Purpose And Scope

Ui Actions Menu separates menu behavior from the host page. Callers describe groups of items and the actions associated with them; the module manages presentation, focus, selection, submenu state, collision handling, and dismissal behavior.

The module supports two public usage levels:

- `ActionsMenu` renders a menu frame and its rows when the caller already owns the surrounding surface.
- `ActionsMenuDropdown` adds a trigger, Radix dropdown positioning, open-state control, dismissal, and responsive submenu behavior.

The component is suitable for page actions, table-row actions, view selectors, provider pickers, multi-select controls, and other compact action surfaces.

## Architecture Overview

```mermaid
flowchart TD
    Caller["Application Caller"] --> Dropdown["ActionsMenuDropdown"]
    Caller --> Direct["ActionsMenu"]
    Dropdown --> Trigger["ActionsMenuTriggerButton or Custom Trigger"]
    Dropdown --> Surface["DropdownMenuContent"]
    Surface --> Frame["ActionsMenuFrame"]
    Direct --> Frame
    Frame --> Groups["Groups and Optional Header"]
    Groups --> Row["MenuItem Rows"]
    Row --> Link["Navigation Link"]
    Row --> Action["Click or Keyboard Action"]
    Row --> Submenu["Nested Submenu or Mobile Page"]
    Dropdown --> Registry["Overlay Open Registry"]
    Dropdown --> Loading["Loading Scope and Inert Trigger"]
```

### Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `ActionsMenu` | Renders groups, separators, an optional header, rows, and an optional footer. |
| `ActionsMenuFrame` | Chooses the menu skin, owns the frame border and rounding, and optionally creates a scrolling region with fade behavior. |
| `MenuItem` | Renders ordinary, checkbox, radio, submenu, separator, link, and secondary-action rows. |
| `ActionsMenuDropdown` | Adds the trigger and dropdown surface, controls open state, manages focus, handles responsive navigation, and dismisses the menu when appropriate. |
| `ComparisonMenuFooter` | Provides an independently scrollable footer for menus whose rows or notes can overflow. |
| `SecondaryAction` | Adds an independently clickable trailing action cell, such as opening a destination in a new tab. |

## Public Component Model

### `ActionsMenuItem`

An `ActionsMenuItem` is the unit of menu behavior. Its principal fields are:

- `id`: Stable identity used for React keys and mobile submenu paths.
- `label`: Primary accessible and visual label.
- `description`: Optional secondary text shown below the label.
- `content`: Optional custom visual body. The normal label and description remain available to assistive technology.
- `icon`: Optional leading icon.
- `type`: One of `item`, `checkbox`, `radio`, `submenu`, or `separator`.
- `checked`: Selection state for checkbox, radio, and checked submenu rows.
- `onClick`: Row action callback.
- `href`: Optional navigation destination.
- `openInNewTab`: Requests a new-tab link for the main row.
- `disabled`: Prevents activation and applies disabled presentation.
- `closeOnSelect`: Controls whether a normal item closes its dropdown. It defaults to closing.
- `submenu`: Child rows for a submenu.
- `footer`: Content displayed beneath submenu rows.
- `submenuBoundary` and `submenuWidth`: Positioning controls for nested surfaces.
- `danger`: Applies destructive/error styling to the row and icon.
- `iconAction`: Optional independent trailing action.
- `onHoverStart` and `onHoverEnd`: Preview hooks for pointer and user-driven keyboard focus.

`description` is intentionally separate from `label`. This allows supporting information, such as recency or status, to be rendered with secondary styling without changing the item's semantic name.

### `ActionsMenuGroup`

Groups contain an `items` array and may have an `id`. Setting `separator` inserts a visual group separator between this group and the next group. Separators inside a group are represented by an item whose `type` is `separator`.

### `ActionsMenuProps`

`ActionsMenu` accepts:

- `groups` for the menu contents.
- `header` for a first row or host-provided control above the groups.
- `footer` for fixed content below the rows.
- `variant` with `default` or `overlay` styling.
- `scrollFade` to keep the frame fixed while rows scroll and fade at their edges.
- `className` for additional frame styling.
- `onItemClick` for a central notification after an item activates.

### `ActionsMenuDropdownProps`

`ActionsMenuDropdown` extends the direct menu properties with:

- `trigger` or `customTrigger` for the opening control.
- `triggerAriaLabel` and `triggerClassName` for the default trigger.
- `contentClassName` for the dropdown content wrapper.
- `align`, `side`, and `sideOffset` for initial placement.
- `open` and `onOpenChange` for controlled state.
- `onCloseAutoFocus` for host-specific focus behavior after closing.
- `avoidCollisions` to control Radix collision flipping.
- `loading` to render an inert trigger while data is loading.
- `mobileDrillDown` to turn nested submenus into page-like mobile navigation.

## Rendering And Interaction Flow

```mermaid
sequenceDiagram
    participant User as User
    participant Trigger as Trigger
    participant Dropdown as ActionsMenuDropdown
    participant Frame as ActionsMenuFrame
    participant Row as MenuItem
    participant Host as Host Callback

    User->>Trigger: Activate trigger
    Trigger->>Dropdown: Request open
    Dropdown->>Frame: Render current menu page
    Frame->>Row: Render enabled and disabled rows
    Dropdown->>Row: Focus first enabled menu row
    User->>Row: Click or press Enter or Space
    Row->>Host: Invoke item callback
    Row->>Dropdown: Request selection handling
    Dropdown->>Dropdown: Close unless selection stays open
    Dropdown-->>Trigger: Restore focus when closed
```

### Activation Rules

- Ordinary items invoke `onClick`, notify `onItemClick`, and normally close the dropdown.
- Checkbox items invoke their callback and notification but remain open.
- Radio items behave as ordinary selections and close through the dropdown selection handler.
- Submenu items navigate into their child rows rather than invoking a normal item callback when a submenu is available.
- Items with `closeOnSelect: false` remain open after activation, except checkbox and submenu items, which always remain open.
- Disabled items do not activate. Links expose `aria-disabled` and remove themselves from normal tab navigation.
- Link rows use the library's `Link` shim, disable prefetching, and add `noopener noreferrer` when opened in a new tab.
- A secondary action stops propagation so it does not also activate the main row.

## Menu Variants And Layout

The `default` variant uses the regular page-ground surface, larger responsive row dimensions, and standard menu colors. The `overlay` variant uses the overlay surface, compact rows, 20-pixel glyphs, and overlay hover colors.

Both variants provide:

- A minimum menu width of 256 pixels for ordinary dropdown frames.
- A bordered, rounded surface with shadow.
- Row-level bottom borders, except on the final row in a wrapper.
- Responsive icon sizing in the default skin.
- Error styling for destructive rows.
- Separate visual treatment for disabled labels, icons, and descriptions.

Custom `content` changes the row spacing while preserving the item's label and description as accessibility metadata. This is useful when the visual content is richer than a text label.

## Submenus And Mobile Drill-Down

On desktop, a submenu is rendered as a Radix `SubContent` surface. Its placement can be bounded by the owning surface or the viewport. The implementation uses floating-position updates to measure available horizontal space and, for comparison-style menus, available vertical space.

On mobile, setting `mobileDrillDown` changes nested navigation into a sequence of menu pages:

1. The root menu opens with the top-level groups.
2. Activating a submenu appends its stable `id` to the mobile path.
3. The menu displays the child rows and a header containing a back button.
4. Activating the back button removes the deepest path entry.
5. `ArrowLeft` and `Escape` also move back when a child page is active.
6. A breakpoint transition while open closes the menu to avoid retaining an invalid layout.

```mermaid
flowchart TD
    Root["Root Menu"] --> Choice{{"Submenu Selected?"}}
    Choice -->|"No"| Activate["Activate Item"]
    Choice -->|"Yes on Desktop"| Popup["Open Nested Popup"]
    Choice -->|"Yes on Mobile"| Page["Open Child Menu Page"]
    Page --> Back["Back Button or Arrow Left"]
    Back --> Root
    Popup --> Child["Select Child Row"]
    Child --> Close["Apply Child Selection"]
    Activate --> Close
```

Submenu rows can include a footer. For comparison-style submenus, the footer receives a bounded scrolling region and reserves space for a complete option row and, when applicable, the mobile drill-down header.

## Keyboard And Accessibility Behavior

The dropdown follows the menu-button interaction pattern:

- Opening focuses the first enabled menu row.
- `ArrowDown` and `ArrowUp` move between enabled rows and wrap at the ends.
- `Home` moves to the first enabled row.
- `End` moves to the last enabled row.
- `Enter` and `Space` activate the focused row.
- `ArrowRight` enters a submenu when mobile drill-down navigation is active.
- `ArrowLeft` returns to the parent mobile page.
- `Escape` closes the deepest open submenu, returns from a mobile page, or closes the root dropdown.
- Closing after keyboard entry returns focus to the trigger unless the host's close-focus handler changes that behavior.

The implementation distinguishes focus supplied automatically when the menu opens from focus moved by the user. `onHoverStart` is therefore not called merely because the first row receives initial focus; it is called for pointer entry or user-driven keyboard movement.

Semantic details include:

- Radio rows use `role="menuitemradio"` and `aria-checked`.
- Ordinary rows use `role="menuitem"`.
- Custom visual content supplies `aria-label` and `aria-description` from the item metadata.
- Disabled rows expose `aria-disabled` and are excluded from keyboard row movement.
- Secondary actions expose the caller-provided `aria-label`.
- The comparison footer is exposed as a labeled group named `Menu notes`.

## Positioning, Collision Handling, And Dismissal

The dropdown uses Radix positioning and the shared viewport and portal helpers from the frontend core library. The implementation also applies specialized behavior for nested and mobile surfaces.

```mermaid
flowchart LR
    Open["Menu Opens"] --> Measure["Measure Trigger and Viewport"]
    Measure --> Position["Apply Side, Alignment, and Padding"]
    Position --> Collision{{"Collision or Overflow?"}}
    Collision -->|"No"| Stable["Keep Position"]
    Collision -->|"Yes"| Adjust["Flip, Shift, or Limit Size"]
    Adjust --> Stable
    Stable --> Scroll{{"Trigger Moves More Than 12px?"}}
    Scroll -->|"No"| Visible["Keep Menu Open"]
    Scroll -->|"Yes"| Dismiss["Close Menu"]
```

Important behaviors are:

- The root dropdown uses the configured `side`, `align`, and `sideOffset` values.
- Radix collision behavior can be disabled with `avoidCollisions`.
- Mobile surfaces use viewport gutters and reserve a top inset for the surrounding interface.
- Nested submenus use the owning surface as their collision boundary by default.
- Viewport-bound comparison submenus calculate available width and height with `autoUpdate`.
- `hideWhenDetached` prevents a detached nested surface from remaining visible.
- The menu listens only to scrolling containers that contain its trigger, plus document scrolling. It closes after the trigger moves more than 12 pixels, avoiding dismissal from small touch jitter or settling movement.
- Opening reports through `useReportOverlayOpen`, allowing a surrounding surface such as a chat thread to suspend background follow-scroll behavior. Without a provider, this report has no effect.

## Loading-State Protection

`ActionsMenuDropdown` combines its explicit `loading` prop with the ambient loading scope from `useLoadingScope`. While loading is active:

- The trigger is still rendered in its normal visual form.
- The trigger is wrapped with `InertWhileLoading`.
- The dropdown cannot open.
- A custom trigger remains owned by the caller while receiving the same inert behavior.

This prevents a user from opening an action surface whose subject is not ready while preserving stable layout and visual continuity.

## Scrolling And Fade Behavior

By default, the frame itself can scroll when its content exceeds the available height. When `scrollFade` is enabled, `ActionsMenuFrame` instead keeps the frame fixed and creates a dedicated row scrolling region.

The scrolling implementation:

- Uses the shared `useScrollFade` hook in the vertical direction.
- Updates fade state on scroll.
- Applies a vertical fade mask at the top and bottom when content continues beyond the visible region.
- Uses `scroll-py-10` so keyboard-selected rows can clear the fade edge.
- Keeps the optional header above the scrolling rows.
- Keeps the optional footer below the scrolling rows.

A footer that belongs to a comparison menu receives its own overflow region. `Home` and `End` scroll that footer to its beginning or end, and `Tab` coordination moves focus between the last relevant menu row and the footer when the notes overflow.

## Dependency Relationships

```mermaid
flowchart TD
    Actions["ActionsMenu"] --> Radix["Radix Dropdown Menu"]
    Actions --> Floating["Floating UI autoUpdate"]
    Actions --> Media["useMdUp"]
    Actions --> Collision["Viewport Collision Helpers"]
    Actions --> Portal["Portal Container and Collision Boundary"]
    Actions --> Loading["Loading Scope"]
    Actions --> Overlay["Overlay Open Registry"]
    Actions --> Scroll["Scroll Fade"]
    Actions --> Trigger["Actions Menu Trigger Button"]
    Actions --> Button["Button"]
    Actions --> Link["Next Link Shim"]
    Actions --> Icons["Generated Icons and Check Glyph"]
```

These dependencies are implementation services rather than application data sources. The menu itself does not fetch records or mutate server state. Callbacks and links supplied by the host determine what happens after a selection.

## Integration Guidance

A typical integration should:

1. Give every actionable item a stable `id`.
2. Use `description` for supporting information instead of concatenating it into `label`.
3. Use `checkbox` for independent multi-selection and `radio` for one-of-many choices.
4. Use `submenu` only when child items are available, and provide a footer when users need persistent explanatory notes.
5. Set `closeOnSelect: false` for a normal item that performs an in-menu action without dismissing the surface.
6. Provide an explicit `aria-label` for every `iconAction`.
7. Use `danger` only for destructive or error-colored actions.
8. Prefer `ActionsMenuDropdown` when the module should own trigger focus and popup positioning.
9. Prefer `ActionsMenu` when the host already supplies a sheet, drawer, or dropdown frame.
10. Use `mobileDrillDown` when nested menus would otherwise be difficult to use on narrow viewports.

## Operational Considerations

- Menu callbacks are synchronous from the component's perspective. Async work belongs in the callback supplied by the host.
- The menu does not infer checked state; the caller must update `checked` in response to selection.
- `onItemClick` is a notification hook and does not replace the item's own `onClick` callback.
- A link item with an `href` is rendered as navigation unless it is a submenu or checkbox item.
- A submenu boundary of `viewport` is appropriate for a surface that must escape a clipped owner; otherwise the default owning-surface boundary keeps nested menus visually contained.
- The component uses client-side behavior and browser measurements, so it must run in a client-capable rendering context.

## Summary

Ui Actions Menu is a configurable interaction layer for compact OpenFrame actions. `ActionsMenu` supplies the menu model and visual frame, while `ActionsMenuDropdown` adds trigger ownership, focus management, responsive drill-down navigation, loading protection, overlay coordination, collision-aware positioning, and dismissal rules. Together, the components provide a consistent and accessible action surface without coupling menu rendering to any particular page or data domain.

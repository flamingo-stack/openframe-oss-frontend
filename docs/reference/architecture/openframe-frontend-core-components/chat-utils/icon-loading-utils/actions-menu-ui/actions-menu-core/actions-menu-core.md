# Actions Menu Core

The Actions Menu Core module provides the reusable, accessible menu primitives used by OpenFrame interfaces. It is implemented by the `ActionsMenu` and `ActionsMenuDropdown` components in the OpenFrame OSS Library and consumed at runtime by this frontend through the `@flamingo-stack/openframe-frontend-core` artifact.

The module combines grouped action rows, nested submenus, links, checkboxes, radio-style choices, permission-aware disabled states, responsive layouts, loading behavior, collision-aware positioning, keyboard navigation, and overlay lifecycle reporting in one menu system.

**Source:** [Actions Menu implementation in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/actions-menu.tsx)

## Module Scope

Actions Menu Core is a leaf module under the icon-loading and actions-menu UI areas of the frontend component tree. Its four indexed public components are:

- `ActionsMenu`: Renders menu groups and rows without owning a trigger or popup lifecycle.
- `ActionsMenuDropdownProps`: Describes the trigger, popup, responsive, loading, and controlled-state options for a dropdown menu.
- `ActionsMenuItemIconAction`: Describes an optional independent trailing action on a row.
- `ActionsMenuProps`: Describes groups, presentation, header, scrolling, footer, and item-click behavior.

The implementation also defines the internal row model, row renderer, menu frame, submenu placement logic, overlay registration, keyboard handling, and mobile drill-down behavior required by those public APIs.

## Position in the Frontend

The module is supplied by the OpenFrame OSS Library rather than being defined in the application repository. The frontend consumes the library’s published frontend-core package, while the menu itself composes shared UI primitives such as buttons, dropdown-menu wrappers, links, icons, loading scopes, portal containers, collision boundaries, scroll fades, and action requirements.

```mermaid
flowchart TD
    App["OpenFrame Application"] --> Package["openframe-frontend-core Package"]
    Package --> Dropdown["ActionsMenuDropdown"]
    Package --> Standalone["ActionsMenu"]
    Dropdown --> Frame["ActionsMenuFrame"]
    Standalone --> Frame
    Frame --> Rows["MenuItem Rows"]
    Rows --> Radix["Radix Dropdown Menu Primitives"]
    Rows --> Shared["Shared UI Hooks and Primitives"]
    Shared --> Positioning["Floating UI Positioning"]
    Shared --> Accessibility["Keyboard and ARIA Behavior"]
    Shared --> Styling["OpenFrame Design System Styles"]
```

## Architecture Overview

The module has two public rendering modes:

1. **Standalone menu**: `ActionsMenu` renders a menu frame directly. The host owns the surrounding surface, trigger, and open state.
2. **Dropdown menu**: `ActionsMenuDropdown` adds a trigger, Radix popup lifecycle, controlled or uncontrolled state, collision handling, focus restoration, and responsive submenu behavior. It delegates the actual rows to `ActionsMenu`.

`ActionsMenu` supplies a row context containing the selected visual variant and, when nested in a dropdown, navigation and keyboard state. `ActionsMenuFrame` chooses whether rows scroll as part of the outer frame or inside a dedicated scrolling region. `MenuItem` renders each item and recursively renders submenu rows.

```mermaid
flowchart LR
    Props["ActionsMenu Props"] --> Menu["ActionsMenu"]
    DropdownProps["ActionsMenuDropdown Props"] --> Dropdown["ActionsMenuDropdown"]
    Dropdown --> Trigger["Dropdown Trigger"]
    Dropdown --> Popup["Dropdown Menu Content"]
    Popup --> Menu
    Menu --> Context["Row Context"]
    Menu --> Frame["ActionsMenuFrame"]
    Frame --> Header["Optional Header"]
    Frame --> ScrollRegion["Rows Scroll Region"]
    Frame --> Footer["Optional Footer"]
    ScrollRegion --> Item["MenuItem"]
    Item --> Plain["Plain or Choice Row"]
    Item --> Link["Link Row"]
    Item --> Submenu["Nested Submenu"]
    Item --> Secondary["Secondary Icon Action"]
```

## Public Data Model

### Actions Menu Item

An `ActionsMenuItem` is the unit of interaction. Its required fields are `id` and `label`; the remaining fields describe presentation, interaction, navigation, and state.

| Field | Purpose |
| --- | --- |
| `id` | Stable identity used for React keys and mobile drill-down navigation. |
| `label` | Accessible and visible name of the item unless custom content replaces the visual body. |
| `description` | Secondary explanatory text below the label. |
| `content` | Custom visual body while retaining `label` and `description` for assistive technology. |
| `icon` | Leading visual glyph. |
| `type` | `item`, `checkbox`, `radio`, `submenu`, or `separator`. |
| `checked` | Selected state for radio and submenu rows, or checked state for checkbox rows. |
| `onClick` | Primary action callback. |
| `href` | Navigation destination for link rows. |
| `onLinkClick` | Link-specific callback invoked before the regular item callback. It can prevent navigation. |
| `openInNewTab` | Opens the main link in a new tab with `noopener noreferrer`. |
| `closeOnSelect` | Controls whether an ordinary selected item closes the dropdown. Defaults to closing. |
| `submenu` | Child items for a submenu row. |
| `submenuBoundary` | Chooses the owning surface or viewport as the collision boundary. |
| `submenuWidth` | Requests a viewport-aligned submenu with a specified width. |
| `footer` | Content below a submenu’s scrolling rows. |
| `iconAction` | Independent trailing action with its own icon, link, label, and disabled state. |
| `onHoverStart` and `onHoverEnd` | Preview lifecycle callbacks for pointer and user-driven keyboard focus. |
| `requires` | Permission or action requirement used to derive disabled state and explanatory text. |
| `disabled` | Prevents activation and applies disabled accessibility and visual states. |
| `danger` | Applies destructive styling to the label and leading icon. |
| `oneLine` | Truncates the label to one line and exposes its complete value as a title. |

### Groups and Menu Properties

`ActionsMenuProps.groups` is an ordered array of groups. Each group may have an identifier, a group-level requirement, and a separator after its rows. Group requirements are applied before row rendering, and a row-specific requirement takes precedence when both exist.

The `variant` property selects one of two skins:

- `default`: Page-ground styling, larger responsive glyphs, and medium-sized rows.
- `overlay`: Overlay-ground styling, compact rows, and overlay-specific hover and border colors.

The optional `header` is rendered above every group. The optional `footer` is fixed below the scrolling rows. `scrollFade` enables edge fade masks when the rows scroll inside a bounded frame.

## Rendering and Interaction Flow

The normal activation path starts with a trigger, opens a Radix dropdown, focuses the first enabled row, and delegates the selected action to the row and menu callbacks. Ordinary items close the dropdown unless explicitly configured otherwise. Checkbox and submenu rows remain open, while radio rows are activated as choices and normally close through the shared selection handler.

```mermaid
sequenceDiagram
    participant User as "User"
    participant Trigger as "Menu Trigger"
    participant Dropdown as "ActionsMenuDropdown"
    participant Frame as "ActionsMenuFrame"
    participant Row as "MenuItem"
    participant Host as "Host Callback"
    User->>Trigger: "Activate trigger"
    Trigger->>Dropdown: "Set open state"
    Dropdown->>Frame: "Render grouped menu"
    Frame->>Row: "Render enabled rows"
    Dropdown->>Row: "Focus first enabled row"
    User->>Row: "Click or press Enter"
    Row->>Host: "Invoke item callback"
    Row->>Dropdown: "Apply close-on-select policy"
    Dropdown-->>Trigger: "Restore focus when closed"
```

## Row Types and Selection Semantics

### Plain Items

A plain item is rendered as a `menuitem`. Pointer activation and `Enter` or `Space` call the item callback. If the item has an `href`, it is rendered as a link and retains native navigation behavior while also supporting menu keyboard semantics.

### Checkbox Items

A checkbox item displays a checked or unchecked box. Selecting it invokes the item callback and the menu-level callback but intentionally keeps the menu open. This supports multi-select menus and filter controls.

### Radio Items

A radio item is exposed as `menuitemradio` with `aria-checked`. Its check indicator distinguishes the selected option. Custom radio content still receives an accessible label and description.

### Submenu Items

A submenu item displays a chevron and may display a selected check indicator. On larger screens it opens a Radix submenu. On mobile, when `mobileDrillDown` is enabled, it becomes a new page inside the same popup with a back header.

### Separators

A separator is a non-interactive visual divider. Group separators are emitted only between groups, preventing an extra divider after the final group.

### Secondary Icon Actions

`iconAction` creates an independently clickable trailing cell separated by a vertical rule. Its click handler stops propagation so it does not activate the primary row. Disabled actions prevent navigation and callback execution. Actions marked `openInNewTab` are hidden below the tablet breakpoint to avoid crowding the mobile row.

## Responsive and Positioning Behavior

The dropdown delegates placement to Radix and Floating UI while adding application-specific constraints:

- Root menus use available popup width and height variables and have a minimum width of 256 pixels.
- Menus below the tablet breakpoint receive a page gutter when no panel collision boundary is available.
- Mobile drill-down menus use the viewport width minus horizontal spacing and reserve a top inset for surrounding chrome.
- Submenus can collide against the owning surface or the viewport.
- Comparison-style submenus with `submenuWidth` measure available horizontal space and constrain their width and height.
- `hideWhenDetached` and a deliberate trigger movement threshold prevent stale anchored menus from remaining over unrelated content.
- `autoUpdate` recalculates positions when anchors, content, viewport dimensions, or scroll containers change.

```mermaid
flowchart TD
    Open["Menu Opens"] --> Measure["Measure Trigger and Available Space"]
    Measure --> Mobile{{"Mobile Drill-Down Enabled?"}}
    Mobile -->|"Yes"| MobileFrame["Use Viewport-Gutter Popup"]
    Mobile -->|"No"| Surface["Use Dropdown Alignment"]
    Surface --> Boundary{{"Submenu Boundary"}}
    MobileFrame --> Boundary
    Boundary -->|"Surface"| SurfaceCollision["Constrain to Owning Surface"]
    Boundary -->|"Viewport"| ViewportCollision["Constrain to Viewport"]
    SurfaceCollision --> Update["Floating UI Auto-Update"]
    ViewportCollision --> Update
    Update --> Scroll["User Scrolls Trigger Container"]
    Scroll --> Threshold{{"Movement Exceeds Threshold?"}}
    Threshold -->|"No"| Stay["Keep Menu Open"]
    Threshold -->|"Yes"| Close["Close Menu"]
```

## Keyboard and Accessibility Behavior

The component follows a menu-button interaction model and adds behavior for nested and responsive menus:

- The first enabled menu row receives focus after opening.
- Arrow keys move among enabled rows selected by the menu-row utility.
- `Enter` and `Space` activate plain rows and choices.
- `ArrowRight` opens a submenu when submenu navigation is available.
- `ArrowLeft` returns from a mobile drill-down page.
- `Escape` closes the deepest open submenu first, then the mobile page, then the root menu.
- `Tab` is handled by the menu-tab-out hook so focus can leave the menu predictably.
- Focus-triggered hover previews run only after the user has moved focus with the keyboard, not during the initial focus placement.
- Disabled rows expose `aria-disabled` and cannot be activated.
- Radio rows expose `role="menuitemradio"` and `aria-checked`.
- Custom row content preserves the item label through `aria-label` and the description through `aria-description`.
- Link rows preserve native anchor behavior while adding the menu’s Space-key activation behavior.
- Closing normally returns focus to the trigger. A close caused by Tab allows focus to continue in the direction of the Tab traversal.

## Mobile Drill-Down

When `mobileDrillDown` is true and the viewport is below the medium breakpoint, submenu navigation is represented as a stack of menu pages rather than a side popup.

1. The root page shows the configured groups and optional header.
2. Activating a submenu pushes its item ID onto `mobilePath`.
3. The dropdown renders the selected submenu items as the current page.
4. The header is replaced by a back row showing the current submenu label.
5. Activating the back row pops one page and restores focus to the submenu row that opened it.
6. Closing or leaving mobile mode clears the path.

The mobile page keeps the same item callbacks and selection semantics as the desktop menu. Only the presentation and navigation model change.

## Loading and Overlay Coordination

The dropdown combines its explicit `loading` property with the surrounding loading scope. While loading, it renders the trigger as inert content rather than mounting an interactive dropdown. This preserves the host trigger’s dimensions and prevents actions against data that is still being read.

When open, the dropdown reports its overlay state through the overlay-open registry. Consumers that provide the registry can suspend background behavior, such as automatic chat-thread following, while the menu is visible. Without a provider, the reporting path is inert and does not change menu behavior.

## Permissions and Disabled Actions

Group and item requirements are resolved before `MenuItem` renders. An unmet requirement disables the row and uses the requirement’s explanation as the secondary line instead of the item’s normal description. A satisfied requirement leaves the row visually equivalent to an item without a requirement. Submenu descendants inherit the applicable requirement from their parent context.

This keeps permission presentation close to the action definition while ensuring that disabled actions remain visibly distinct and inaccessible to activation handlers.

## Scrolling and Footers

The frame uses two scrolling strategies:

- Without `scrollFade`, footer, or mobile navigation requirements, the complete frame scrolls.
- With `scrollFade`, a footer, or a navigable header, the frame remains fixed while the rows scroll inside a dedicated region.

When enabled, `useScrollFade` tracks whether content continues above or below the viewport and `edgeFadeMask` applies the corresponding visual fades. The scrolling region includes scroll padding so keyboard-focused rows can clear the fade boundary.

Submenu footers are fixed below their rows. Comparison-style footers receive a bounded scroll area and custom Tab, Home, and End handling so notes remain reachable without disrupting menu row navigation.

## Styling and Design Variants

Visual styling is centralized in the `MENU_SKIN` map. Each variant specifies its frame, row, wrapper, idle and open states, glyph sizing, and label classes. This allows the interaction model to remain shared while the menu adapts to page-ground and overlay-ground contexts.

The component also applies consistent behavior for:

- Destructive labels and icons.
- Disabled opacity and secondary text colors.
- Responsive glyph sizing.
- Long labels, including labels without whitespace, through anywhere-wrapping.
- Explicit one-line truncation with a hover title.
- Row borders and group separators.
- Custom row content with a compact row height.

## Integration Guidance

Use `ActionsMenu` when the host already owns the trigger and popup surface, such as a sheet or an embedded menu panel. Use `ActionsMenuDropdown` when the menu needs a trigger, popup positioning, focus management, controlled open state, or responsive submenu handling.

Recommended integration practices:

1. Give every item a stable `id`, especially items in mobile drill-down menus.
2. Use `checkbox` for independent multi-selection and `radio` for one-of-many choices.
3. Keep an item’s semantic `label` and `description` even when supplying custom `content`.
4. Use `onLinkClick` when a host must intercept a link before navigation.
5. Use `closeOnSelect: false` only for ordinary items that intentionally keep the dropdown open.
6. Provide `requires` for permission-sensitive actions instead of duplicating disabled and explanatory-text logic in callers.
7. Use `submenuBoundary: 'surface'` for menus constrained to a panel and `'viewport'` for menus that must escape the panel.
8. Provide `onCloseAutoFocus` only when the host has a deliberate focus policy. The component already handles Escape and Tab-specific focus behavior.
9. Treat `loading` as a data-read guard, not as a visual-only loading flag.

## Runtime Dependencies

The implementation assembles behavior from the following dependency categories:

- **Radix UI**: Dropdown menu primitives, submenu semantics, portals, and popup lifecycle.
- **Floating UI**: Anchor and content measurement updates through `autoUpdate`.
- **React**: Context, controlled state coordination, memoization, effects, refs, and callbacks.
- **Lucide React and generated OpenFrame icons**: Check, chevron, and row action glyphs.
- **OpenFrame shared primitives**: Buttons, links, dropdown wrappers, loading scope, portal container, collision boundary, viewport padding, scroll fade, menu-row keyboard utilities, action requirements, and overlay registration.

In this frontend, the relevant upstream artifact is the OpenFrame OSS Library’s `@flamingo-stack/openframe-frontend-core` package, pinned through the repository’s package configuration. The source implementation linked above is the authoritative reference for the component behavior described here.

## Operational Summary

Actions Menu Core is an interaction-heavy UI foundation rather than a simple list renderer. Its central design is to keep menu data declarative while moving difficult behavior into the shared component:

- `ActionsMenuItem` declares what an action is and how it is presented.
- `ActionsMenu` renders groups, frames, rows, and nested content.
- `ActionsMenuDropdown` owns trigger and popup lifecycle.
- Radix supplies menu semantics and popup primitives.
- OpenFrame hooks supply positioning, collision boundaries, scrolling, loading, overlay coordination, and keyboard exit behavior.

This separation lets application surfaces define actions once and receive consistent accessibility, responsive layout, selection semantics, and dismissal behavior across desktop menus, overlay menus, sheets, and mobile drill-down experiences.

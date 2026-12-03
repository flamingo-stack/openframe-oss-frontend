# Navigation Account Popover

The Navigation Account Popover module provides the account control used at the foot of the application navigation sidebar. It combines a user avatar, account identity text, unread-state indicators, and a contextual actions menu. The module is supplied by the OpenFrame Frontend Core library and is consumed by this repository's web application.

Its implementation is intentionally host-configurable: the host supplies the account identity and an ordered list of menu entries, while the module owns menu grouping, placement, visual states, accessibility labels, responsive presentation, and controlled or uncontrolled open state.

## Module Scope

The module exports the following public contracts from the OpenFrame Frontend Core library:

| Component or Type | Responsibility |
| --- | --- |
| `AccountPopover` | Renders the account trigger and opens the account actions menu. |
| `AccountPopoverProps` | Configures identity, presentation mode, menu entries, and open-state behavior. |
| `AccountPopoverItem` | Describes a selectable link or callback action. |
| `AccountPopoverDivider` | Marks a boundary between menu groups. |
| `AccountPopoverEntry` | Union of an account action and a divider. |

The implementation file is [`account-popover.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/account-popover.tsx) in the `@flamingo-stack/openframe-frontend-core` artifact.

## Architectural Role

The account popover sits between the host application's navigation shell and shared OpenFrame Frontend Core UI primitives. The host provides data and callbacks. The module translates that data into the shared actions-menu model and supplies a trigger that adapts to the available sidebar width.

```mermaid
flowchart LR
    Host["Host Navigation Sidebar"] --> Props["AccountPopoverProps"]
    Props --> Account["AccountPopover"]
    Account --> Groups["Menu Group Conversion"]
    Account --> Trigger["Responsive Account Trigger"]
    Groups --> Menu["ActionsMenuDropdown"]
    Trigger --> Menu
    Trigger --> Avatar["SquareAvatar"]
    Trigger --> Unread["Unread Dot"]
    Groups --> Badge["Unread Count Badge"]
    Account --> Tooltip["Floating Tooltip"]
    Account --> State["Controllable Open State"]
```

### Dependency Ownership

The implementation belongs to the OpenFrame OSS Library rather than this application repository. The frontend consumes the published OpenFrame Frontend Core package through the pinned package URL recorded for this application. The NATS dependency listed for the application is not involved in the account popover's local rendering path.

| Dependency | Use In This Module |
| --- | --- |
| `@radix-ui/react-use-controllable-state` | Supports controlled and uncontrolled menu visibility. |
| OpenFrame Frontend Core `ActionsMenuDropdown` | Supplies menu layout, menu rows, header rendering, navigation behavior, and separators. |
| OpenFrame Frontend Core `SquareAvatar` | Displays the account image or initials fallback. |
| OpenFrame Frontend Core `UnreadCountBadge` | Displays unread counts on action icons. |
| OpenFrame Frontend Core `UnreadDot` | Displays aggregate unread state on the account avatar. |
| OpenFrame Frontend Core `FloatingTooltip` | Displays clipped identity text and the collapsed trigger label. |
| OpenFrame Frontend Core `useClippedLabelTooltip` | Detects when name or subtitle text is clipped. |
| OpenFrame Frontend Core `cn` | Merges conditional and host-provided CSS classes. |
| OpenFrame Frontend Core `Chevron02DownIcon` | Indicates and reflects the menu's open state. |

## Component Model

### AccountPopoverProps

`AccountPopoverProps` separates account identity from menu behavior and layout mode.

| Property | Type | Meaning |
| --- | --- | --- |
| `name` | `string` | Required display name. It appears in the expanded trigger and menu header, and becomes the accessible name in avatar-only modes. |
| `email` | `string` | Optional secondary value in the menu header. |
| `subtitle` | `string` | Optional second trigger line, intended for a tenant host or similar compact identifier. |
| `avatarUrl` | `string`, `null`, or `undefined` | Optional avatar image. The avatar falls back to initials derived from `name`. |
| `items` | `AccountPopoverEntry[]` | Ordered actions and divider entries supplied by the host. |
| `collapsed` | `boolean` | Uses rail presentation and opens the menu to the right. Defaults to `false`. |
| `collapsedAlign` | `'start'` or `'center'` | Controls avatar alignment in collapsed mode. Defaults to `'start'`. |
| `avatarOnly` | `boolean` | Shows only the avatar in the trigger at every width while retaining identity in the menu header. Defaults to `false`. |
| `open` | `boolean` | Optional controlled open state. |
| `onOpenChange` | `(open: boolean) => void` | Receives visibility changes when the caller controls or observes the menu. |
| `disabled` | `boolean` | Disables the trigger and applies disabled presentation. |
| `className` | `string` | Additional classes merged onto the trigger row. |

### AccountPopoverItem

An account item can navigate, execute a callback, or do both. When both `href` and `onSelect` are supplied, the callback runs before navigation. The menu also supports a `danger` tone for destructive actions such as logging out.

| Property | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Stable item identifier. |
| `label` | `string` | Visible and accessible action label. |
| `icon` | `ReactNode` | Optional icon rendered in the menu icon cell. |
| `href` | `string` | Optional link destination. The shared menu resolves it using the host's registered router link where applicable. |
| `onSelect` | `() => void` | Optional selection callback. It is wired to the shared menu's click handler. |
| `tone` | `'default'` or `'danger'` | Selects normal or error-colored row treatment. |
| `disabled` | `boolean` | Prevents selection through the shared menu. |
| `count` | `number` | Optional unread count shown beside the item icon and used to produce the avatar's aggregate unread dot. |

### AccountPopoverDivider

A divider contains only `type: 'divider'` and a stable `id`. It does not render as an action. Instead, it closes the current group and causes the next action to begin a new group with a separator between the groups.

## Menu Group Conversion

The host-facing entry list is not passed directly to `ActionsMenuDropdown`. The private `toMenuGroups` function converts it into the design system's `ActionsMenuGroup[]` shape.

The conversion rules are:

1. Entries are processed in their supplied order.
2. A contiguous run of action entries becomes one menu group.
3. A divider closes the current group and marks the next boundary as a separator.
4. Empty groups are not emitted, so leading, repeated, or trailing dividers do not create blank menu sections.
5. Item identifiers and labels are preserved.
6. `href`, `onSelect`, and `disabled` are mapped to the shared menu's link, click, and disabled fields.
7. `tone: 'danger'` becomes the shared menu's `danger` flag.
8. Icons are wrapped in a full-size, centered cell. Normal icons use the secondary text color, while danger-row coloring remains owned by the menu.
9. `UnreadCountBadge` is rendered in the icon wrapper using `count`, defaulting to zero.

```mermaid
flowchart TD
    Entries["Ordered Account Entries"] --> Scan["Scan Entries"]
    Scan --> Decision{{"Divider?"}}
    Decision -->|"No"| Item["Map Item To ActionsMenuItem"]
    Item --> Current["Append To Current Group"]
    Current --> Scan
    Decision -->|"Yes"| Close["Close Current Group"]
    Close --> Separator["Mark Group Boundary"]
    Separator --> Scan
    Scan --> Finish["Close Final Group"]
    Finish --> Groups["ActionsMenuGroup[]"]
```

## Trigger Presentation

The trigger is always a button supplied as `customTrigger` to `ActionsMenuDropdown`. Its presentation changes without changing the menu data.

### Expanded Presentation

In the default mode, the trigger is a full-width, rounded row with:

- A 28px round `SquareAvatar`.
- The account name on the first line.
- The optional subtitle on the second line using code-style text.
- A downward chevron that rotates 180 degrees while the menu is open.
- A hover and open-state background using the shared navigation surface token.

The name area fades in at the `140px` navigation-sidebar container breakpoint. The row preserves the avatar's position while the available width changes.

### Collapsed Presentation

When `collapsed` is true:

- The trigger is named `Account: {name}` for assistive technology.
- The trigger receives `name` as its native `title` tooltip.
- The menu opens beside the rail with `side="right"` and `align="end"`.
- The visible name and subtitle are removed from the trigger.
- `collapsedAlign="start"` keeps the avatar inset on the navigation icon line.
- `collapsedAlign="center"` centers the avatar in the trigger.

The default expanded placement is above the row with `side="top"` and `align="start"`. Both modes use an eight-pixel side offset.

### Avatar-Only Presentation

When `avatarOnly` is true, the avatar is the trigger at every width. The trigger becomes a compact circular control, while the name and optional email remain available in the menu header. The trigger is still explicitly named and titled for screen readers and pointer users.

## Identity And Unread State

The account identity is represented in three places:

1. The trigger avatar uses `avatarUrl` when available.
2. If no image is available, `SquareAvatar` renders initials based on `name`.
3. The menu header renders `name` and, when supplied, `email`.

Unread state is derived from the item list. If any non-divider item has a `count` greater than zero, the avatar receives a fixed-size `UnreadDot`. Each item independently renders its own `UnreadCountBadge` when its icon is present. This allows the closed trigger to communicate that updates exist while the open menu identifies the action associated with the count.

```mermaid
flowchart LR
    Items["Account Items"] --> Counts["Read Item Counts"]
    Counts --> AnyUnread{{"Any Count Greater Than Zero?"}}
    AnyUnread -->|"Yes"| Dot["Unread Dot On Avatar"]
    AnyUnread -->|"No"| NoDot["No Aggregate Dot"]
    Counts --> Icon["Item Icon"]
    Icon --> Badge["Unread Count Badge"]
```

## Open-State Behavior

The component uses `useControllableState` with a default value of `false`:

- If `open` is omitted, the component owns the state and updates it internally.
- If `open` is provided, the caller supplies the current state.
- `onOpenChange` receives state changes from the shared menu.
- The resulting state is passed to `ActionsMenuDropdown`.

This lets navigation shells coordinate the popover when needed without requiring every caller to manage state.

```mermaid
stateDiagram-v2
    [*] --> Closed
    Closed --> Open: Trigger selected
    Open --> Closed: Trigger selected again
    Open --> Closed: Outside interaction or menu selection
    Closed --> Disabled: Disabled prop true
    Disabled --> Closed: Disabled prop false
```

## Interaction Flow

```mermaid
sequenceDiagram
    participant User as User
    participant Trigger as Account Trigger
    participant Popover as AccountPopover
    participant Menu as ActionsMenuDropdown
    participant Host as Host Callback Or Router
    User->>Trigger: Click, Enter, or Space
    Trigger->>Menu: Request open state change
    Menu->>Popover: Report open state
    Popover->>Menu: Provide current state and grouped entries
    Menu-->>User: Render header and actions
    User->>Menu: Select an action
    Menu->>Host: Run onSelect when supplied
    Menu->>Host: Navigate through href when supplied
    Menu-->>User: Close or update menu according to menu behavior
```

## Accessibility Behavior

The module provides several accessibility-oriented behaviors directly in the trigger:

- The trigger is a native button with `type="button"`.
- Collapsed and avatar-only variants receive an explicit accessible label based on the account name.
- The native `title` attribute provides a simple tooltip for the collapsed trigger.
- Decorative avatar imagery is marked `aria-hidden` on the avatar component because the trigger itself carries the account name.
- The visible identity text is marked hidden from the accessibility tree when the trigger does not visibly contain that identity.
- The shared actions menu supplies the menu interaction model for keyboard selection and row disabled states.
- Clipped name and subtitle text can receive `FloatingTooltip` content, but only when clipping is detected and the trigger is not collapsed.

## Responsive And Visual States

The component combines host classes with conditional classes to preserve a stable navigation layout.

| State | Visual Behavior |
| --- | --- |
| Normal | Expanded trigger with avatar, identity text, subtitle, and chevron. |
| Hovered | Uses the navigation hover background. |
| Open | Uses the hover background and rotates the chevron. |
| Disabled | Reduces opacity, prevents interaction, and removes hover background. |
| Collapsed | Shows the avatar alone and places the menu to the right. |
| Centered collapsed | Centers the avatar instead of using the normal rail inset. |
| Avatar-only | Uses a compact circular trigger at every width. |
| Reduced motion | Disables the padding, opacity, background, and chevron transition animations. |
| Clipped text | Enables a tooltip for the full name or subtitle when applicable. |

## Host Integration Guidance

A host navigation footer should provide:

1. A stable `name` and optional `email` for identity and the menu header.
2. An optional `avatarUrl`, allowing initials fallback when unavailable.
3. An ordered `items` array, using dividers only where a visual group boundary is needed.
4. `href` for navigation actions and `onSelect` for local side effects or commands.
5. `tone: 'danger'` for destructive actions.
6. `count` only for actions with unread updates.
7. `collapsed` and `collapsedAlign` values that match the navigation sidebar's current layout.
8. Controlled `open` state only when the surrounding shell needs to coordinate menu visibility.

The module does not fetch account data, resolve permissions, load unread counts, or define destination routes. Those responsibilities remain with the host application and the shared menu's routing integration.

## Runtime Boundaries

The account popover is a client component because it handles interactive state, callbacks, tooltips, and menu events. Its runtime boundary is limited to presentation and interaction orchestration:

```mermaid
flowchart TD
    HostData["Host Account Data"] --> Props["Props At Render Time"]
    HostData --> Actions["Host Callbacks And Destinations"]
    Props --> Render["Render Trigger And Menu"]
    Render --> Interaction["User Interaction"]
    Interaction --> Actions
    Interaction --> LocalState["Open State And Visual State"]
    LocalState --> Render
```

No network request, persistence operation, authentication exchange, or NATS message is initiated by the implementation shown here.

## Testing Considerations

Tests or manual verification for this module should cover the public behavior visible in the implementation:

- Name and email rendering in the trigger and menu header.
- Initials fallback when `avatarUrl` is absent.
- Expanded, collapsed, centered-collapsed, and avatar-only layouts.
- Correct menu placement for expanded and collapsed modes.
- Divider conversion into separated groups without empty groups.
- Link navigation and callback invocation, including their combined behavior.
- Danger styling and disabled actions.
- Per-item count badges and aggregate avatar unread dot.
- Controlled and uncontrolled open state.
- Accessible label and title behavior when the name is not visibly rendered.
- Tooltip activation only for clipped labels in eligible modes.
- Reduced-motion class behavior and disabled-trigger presentation.

## Source And Package Context

The implementation is maintained in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib) and consumed by OpenFrame OSS Frontend through `@flamingo-stack/openframe-frontend-core`. The application ecosystem records the package dependency at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

# Navigation Notifications Bell Button

The Navigation Notifications Bell Button is the navigation control used to open and close the application's notification drawer. It is implemented in the shared `@flamingo-stack/openframe-frontend-core` library and consumed by this frontend through the library artifact pinned at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

The button is intentionally a thin presentation and interaction adapter. It reads notification state from the nearest optional `NotificationsProvider`, delegates drawer state changes to that provider, and renders the shared header-button surface with either a bell or close icon. When no provider is mounted, it can still display a fallback unread indicator, but it cannot open the drawer and is disabled automatically.

## Source And Ownership

- **Library:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** [`notifications-bell-button.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/notifications-bell-button.tsx)
- **Public type:** `NotificationsBellButtonProps`
- **Exported component:** `NotificationsBellButton`
- **Default export:** `NotificationsBellButton`
- **Runtime boundary:** The module is marked `'use client'`, so it is intended for client-side rendering and interaction.

## Purpose And Responsibilities

The Navigation Notifications Bell Button has five responsibilities:

1. Read optional notification context through `useOptionalNotifications`.
2. Determine whether an unread indicator should be shown.
3. Toggle the notification drawer when a provider supplies a `toggle` handler.
4. Reflect drawer state by changing the icon from a bell to an X and marking the button active.
5. Adapt the shared `HeaderButton` to three navigation placements: a top-bar cell, a floating content-corner button, or a compact sidebar-footer control.

The component does not fetch notifications, own notification records, render notification rows, or manage drawer contents. Those responsibilities remain with the notification provider and drawer implementation in the shared library.

## Architecture Overview

The button sits between the navigation surface and the notification state provider. The provider is optional because the same control can be rendered in shells where notification functionality is not mounted or where only a visual unread fallback is available.

```mermaid
flowchart LR
    AppShell["Application Shell"] --> Placement["Navigation Placement"]
    Placement --> Bell["NotificationsBellButton"]
    Bell --> Context["Optional Notifications Context"]
    Context --> Provider["NotificationsProvider"]
    Provider --> Drawer["Notification Drawer"]
    Bell --> Header["HeaderButton"]
    Header --> Icons["Bell or Close Icon"]
    Bell --> Indicator["Shared Unread Dot"]
```

### Main Collaborators

| Collaborator | Role | How the Button Uses It |
| --- | --- | --- |
| `useOptionalNotifications` | Reads notification state without requiring a provider | Supplies `unreadCount`, `isOpen`, and `toggle` when available |
| `NotificationsProvider` | Owns notification state and drawer coordination | Provides the handler that opens or closes the drawer |
| `HeaderButton` | Shared navigation-button primitive | Renders the button surface, active state, disabled state, label, and unread-dot slot |
| `BellIcon` | Closed-state icon | Shown when the drawer is closed |
| `XmarkIcon` | Open-state icon | Shown when the drawer is open |
| `cn` | Class-name composition utility | Combines placement-specific styles with caller-provided classes |

## Public API

### `NotificationsBellButtonProps`

The public props are intentionally small and placement-oriented.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `fallbackUnreadCount` | `number` | `0` | Provides an unread count for the indicator when no `NotificationsProvider` is mounted. |
| `disabled` | `boolean` | `false` | Explicitly disables the control. |
| `variant` | `'cell' \| 'floating' \| 'compact'` | `'cell'` | Selects the navigation placement and associated sizing. |
| `className` | `string` | — | Adds caller-defined classes after the component's placement classes. |

The component does not expose a custom click callback. Click behavior is owned by the notification context so that all placements operate on the same drawer state.

## State Model

The component derives three values from context and props:

- `hasUnread`: true when the provider's unread count, or the fallback count without a provider, is greater than zero.
- `isActive`: true when the provider reports that the notification drawer is open. Without a provider, this is always false.
- `onClick`: the provider's `toggle` function. Without a provider, it is undefined.

The provider count takes precedence over the fallback count. The fallback is therefore a no-provider presentation aid, not a second source of notification state.

```mermaid
flowchart TD
    Start["Render Button"] --> Read["Read Optional Notification Context"]
    Read --> Count["Choose Provider Count or Fallback Count"]
    Count --> Unread{"Unread Count Greater Than Zero?"}
    Unread -->|"Yes"| Dot["Show Unread Dot Unless Drawer Is Open"]
    Unread -->|"No"| NoDot["Hide Unread Dot"]
    Read --> Open{"Provider Reports Drawer Open?"}
    Open -->|"Yes"| CloseIcon["Render Close Icon and Active State"]
    Open -->|"No"| BellIconState["Render Bell Icon and Inactive State"]
    Read --> Handler{"Toggle Handler Available?"}
    Handler -->|"Yes"| Enabled["Allow Interaction"]
    Handler -->|"No"| Disabled["Disable Interaction"]
```

## Rendering Behavior

### Closed State

When the drawer is closed, the component:

- Renders `BellIcon`.
- Uses the `Notifications` accessible label.
- Sets `isActive` to false on `HeaderButton`.
- Shows the shared unread dot when `hasUnread` is true.
- Uses the provider's `toggle` function when one is available.

### Open State

When the provider reports an open drawer, the component:

- Renders `XmarkIcon`.
- Uses the `Close notifications` accessible label.
- Sets `isActive` to true.
- Hides the unread dot, because the close affordance and active state now communicate the current interaction.
- Remains connected to the same provider toggle operation.

### No Provider

When no `NotificationsProvider` exists above the button:

- `fallbackUnreadCount` determines whether the unread dot is shown.
- `isActive` remains false.
- No click handler is available.
- `HeaderButton` receives `disabled={true}` through `disabled || !onClick`.
- The bell remains a non-interactive indicator rather than a broken drawer trigger.

## Placement Variants

The `variant` prop changes the button's geometry and icon sizing without changing notification behavior.

```mermaid
flowchart TD
    Variant["Variant Prop"] --> Cell["cell: Top-Bar Cell"]
    Variant --> Floating["floating: Content-Corner Square"]
    Variant --> Compact["compact: Sidebar-Footer Cell"]
    Cell --> CellIcon["24px Icon"]
    Floating --> FloatingIcon["20px Icon and 36px Square"]
    Compact --> CompactIcon["20px Icon and Compact Header Size"]
```

### `cell`

`cell` is the default and is intended for the top bar rendered by `AppHeader`. The icon uses `h-6 w-6`, and the shared header-button cell sizing remains in effect.

### `floating`

`floating` is intended for a headerless `AppLayout` shell, particularly a content-corner placement. It uses the compact 20px icon and overrides the bar-driven dimensions with:

- `h-9 w-9`
- `rounded-md`
- `border border-ods-border`
- `bg-ods-card` while inactive

The inactive background gives the control an opaque face over page content. When active, the shared active styling is allowed to take precedence.

### `compact`

`compact` is intended for the navigation sidebar footer, beside the account row. It uses the compact `HeaderButton` size and a 20px icon. The active state remains visible while the drawer is open.

## Interaction Flow

A click only toggles the drawer when the optional notification context supplies a handler. The drawer itself is not opened by local component state.

```mermaid
sequenceDiagram
    participant User
    participant Button as NotificationsBellButton
    participant Header as HeaderButton
    participant Context as NotificationsContext
    participant Drawer as NotificationDrawer
    User->>Header: Activate notification control
    Header->>Button: Invoke configured click handler
    Button->>Context: Call toggle()
    Context->>Drawer: Open or close shared drawer
    Context-->>Button: Update isOpen and unreadCount
    Button->>Header: Re-render icon, active state, and dot
```

If the context is absent, the sequence stops at rendering. The button has no handler and is disabled rather than attempting to infer drawer behavior.

## Unread Indicator Behavior

The unread indicator is passed to `HeaderButton` through `showUnreadDot`. Its effective condition is:

```text
showUnreadDot = not isActive and hasUnread
```

This creates the following behavior matrix:

| Provider | Drawer State | Effective Count | Dot | Button State |
| --- | --- | ---: | --- | --- |
| Present | Closed | Provider count | Shown when count is greater than zero | Interactive unless explicitly disabled |
| Present | Open | Provider count | Hidden | Active and interactive unless explicitly disabled |
| Absent | N/A | Fallback count | Shown when fallback is greater than zero | Disabled |
| Either | Any | Zero | Hidden | Depends on handler and explicit disabled prop |

The dot is deliberately delegated to the shared header-button primitive so notification indicators use the same markup and visual treatment as other navigation indicators.

## Accessibility Contract

The component supplies an accessible label that describes the action represented by the current state:

- `Notifications` when the drawer can be opened.
- `Close notifications` when the drawer is open.

Consumers should preserve the button semantics supplied by `HeaderButton` and avoid replacing the control with a non-interactive element. The disabled state is meaningful: it communicates that no drawer action is available when the provider is absent or when a consumer explicitly disables the control.

## Integration Guidance

### Header-Based Shell

Use the default `cell` variant when the control is rendered as part of the application header. The header owns the surrounding cell geometry, while the button supplies the notification-specific icon, label, and state.

### Headerless Shell

For an `AppLayout` configuration without a desktop header, use `floating` in the content-corner area or `compact` in the navigation sidebar footer. The same provider must remain mounted around the button and drawer so the control and drawer share state.

### Provider Requirement

Mount the button beneath `NotificationsProvider` when the control should open a drawer. Use `fallbackUnreadCount` only when a provider is intentionally unavailable and a passive unread signal is still useful.

### Explicit Disablement

Set `disabled` when the surrounding shell is temporarily unavailable or interaction should be suppressed. The final disabled condition is the explicit prop combined with handler availability, so a missing provider always wins over an enabled-looking configuration.

## Dependency And Data Flow

The module belongs to the shared frontend-core artifact rather than implementing application-specific notification transport. At runtime, the application supplies the provider and layout; the library supplies the button, header primitive, icon components, and notification context contract.

```mermaid
flowchart LR
    App["OpenFrame Frontend App"] --> Core["openframe-frontend-core"]
    Core --> Button["NotificationsBellButton"]
    Core --> Context["Notifications Context"]
    Core --> Header["HeaderButton"]
    Context --> State["Unread Count and Drawer State"]
    State --> Button
    Button --> Action["Toggle Action"]
    Action --> Context
```

The supplied component source does not define a network endpoint, persistence mechanism, polling interval, or notification schema. Those details belong to the notification context and drawer implementation and should be documented with those components rather than inferred from this button.

## Failure And Edge Cases

- **No provider:** The button becomes disabled and can only display the fallback unread dot.
- **Provider with zero unread items:** The button remains interactive, but no dot is shown.
- **Drawer open with unread items:** The dot is hidden while the X icon and active styling identify the open state.
- **Explicitly disabled button:** The button remains visually stateful but cannot be activated.
- **Negative fallback count:** The comparison is greater-than-zero, so negative and zero fallback values do not display the dot.
- **Custom class names:** Consumer classes are merged with placement styles. Consumers should avoid overriding the active or disabled affordances unless the shell intentionally provides an equivalent accessible treatment.

## Testing Considerations

Tests for this module should focus on observable behavior rather than implementation details:

1. The default closed state renders a bell and the `Notifications` label.
2. An open provider state renders an X, the `Close notifications` label, and active styling.
3. Provider unread counts control the dot when a provider is present.
4. Fallback unread counts control the dot only when the provider is absent.
5. The dot is hidden while the drawer is open.
6. The control is disabled when no toggle handler exists.
7. Explicit `disabled` remains effective even when a provider supplies a toggle handler.
8. Each variant applies the expected icon size and placement geometry.
9. Activating the control calls the provider toggle function exactly once.

## Maintenance Notes

When changing this module, preserve the separation between presentation and notification ownership:

- Keep drawer state in the notification context rather than introducing local open state.
- Keep unread-dot rendering delegated to `HeaderButton`.
- Keep the no-provider path safe and disabled.
- Preserve state-specific accessible labels.
- Validate placement changes against both header and headerless application shells.
- Update the shared library source and its consuming artifact version together when the public prop contract changes.

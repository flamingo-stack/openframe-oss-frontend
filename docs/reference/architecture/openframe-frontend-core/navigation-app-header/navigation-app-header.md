# Navigation App Header

The Navigation App Header module provides the responsive, top-level application header used by OpenFrame host applications. It composes navigation, search, organization context, notifications, support-ticket alerts, time tracking, Mingo AI, user actions, and host-defined action cells into a single sticky surface.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this frontend through the shared library. The primary source file is [`app-header.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/app-header.tsx).

## Purpose And Scope

Navigation App Header has four main responsibilities:

- Provide a stable top navigation shell through `TopNavigation`.
- Select and arrange responsive controls for mobile and desktop layouts.
- Coordinate optional application features without requiring every host to render every control.
- Preserve the header footprint during asynchronous loading so the loaded layout does not visibly jump.

The module is a composition component rather than a data-fetching layer. It receives display flags, current values, and callbacks from its host. Feature-specific controls own their detailed behavior, data subscriptions, and provider requirements.

## Architecture Overview

```mermaid
flowchart LR
    Host["OpenFrame Host Application"] --> Header["AppHeader"]
    Header --> Navigation["TopNavigation"]
    Header --> Search["HeaderGlobalSearch"]
    Header --> Organization["HeaderOrganizationFilter"]
    Header --> Alerts["Notifications And Ticket Alerts"]
    Header --> Tracker["Time Tracker"]
    Header --> Mingo["Mingo AI Launcher"]
    Header --> User["User Menu"]
    Header --> Custom["Custom Header Cells"]
    Header --> Skeleton["Loading Skeleton"]
```

`AppHeader` is memoized and delegates visual primitives to the frontend-core navigation and UI components. `AppHeaderCell` and `HeaderLoadingCell` are the module's host-facing extension and loading-shape contracts.

## Core Components

### `AppHeader`

`AppHeader` is the public React component. It reads the responsive breakpoint from `useMdUp()`, combines explicit loading with `useLoadingScope()`, and renders either the live header or a CSS-responsive skeleton.

Its live output is a sticky `TopNavigation` with these regions:

- **Leading region:** a mobile burger or, when `mobileMenuSide` is `end`, the icon-only Mingo launcher.
- **Logo region:** the OpenFrame logo and wordmark below the medium breakpoint.
- **Center region:** global search when `showSearch` is enabled. `TopNavigation` places this in the desktop center zone.
- **Side-action region:** search on mobile, organization filtering, custom cells, time tracking, notifications, ticket alerts, the user menu, and Mingo AI.

### `AppHeaderCell`

`AppHeaderCell` describes a host-defined icon-only action. A cell has a stable `id`, an icon, an accessible `label`, and an optional click handler. It may also expose active and unread states, choose `start` or `end` placement, and be restricted to mobile with `mobileOnly`.

Custom cells are rendered using the shared `HeaderButton`, so they receive the same divider, disabled, dimmed, and active-state treatment as built-in controls.

### `AppHeaderProps`

`AppHeaderProps` is the configuration contract for the component. Its options fall into the following groups:

| Group | Props | Responsibility |
| --- | --- | --- |
| Search | `showSearch`, `onSearch` | Enables desktop global search and the mobile search affordance. |
| Organizations | `showOrganizations`, `organizations`, `selectedOrgId`, `onOrgChange` | Enables the large-screen organization filter and supplies its selection state. |
| Notifications | `showNotifications`, `unreadCount` | Enables the notification bell and supplies a fallback unread count. |
| Ticket alerts | `showTicketAlerts`, `ticketAlertsHref` | Enables the attention-only support-ticket alert cell and its tickets base path. |
| Time tracking | `showTimeTracker` | Enables the time-tracker button when the required provider is mounted. |
| Mingo AI | `showMingoAI`, `onMingoAI`, `isMingoAIActive`, `mingoAICloseWhenActive` | Controls the Mingo launcher and its pressed or close state. |
| User | `showUser`, `userName`, `userEmail`, `userAvatarUrl`, `onProfile`, `onLogout` | Controls the desktop avatar menu and profile actions. |
| Mobile layout | `isMobileMenuOpen`, `onToggleMobileMenu`, `mobileMenuSide` | Controls burger state and which edge owns the mobile menu. |
| Appearance | `surface`, `className` | Selects the panel background and adds host styling. |
| Interaction state | `disabled` | Disables and dims all controls except the mobile menu toggle. |
| Extensibility | `customCells` | Adds host-owned action cells at the start or end of the built-in action sequence. |
| Loading | `loading`, `loadingActionCells` | Shows a first-paint-safe skeleton and reserves the expected action-cell footprints. |

## Responsive Layout

The live component uses `useMdUp() ?? false`. Before the hook has resolved, this intentionally behaves as mobile. The skeleton avoids that first-render limitation by using CSS breakpoint classes directly, allowing server-rendered markup to have the correct shape at every width.

```mermaid
flowchart TD
    Render["Render AppHeader"] --> LoadingCheck{{"Loading active?"}}
    LoadingCheck -->|"Yes"| Skeleton["Render CSS-responsive skeleton"]
    LoadingCheck -->|"No"| Breakpoint["Read md breakpoint"]
    Breakpoint --> MobileCheck{{"Below md?"}}
    MobileCheck -->|"Yes"| Mobile["Burger or Mingo icon, logo, mobile search"]
    MobileCheck -->|"No"| Desktop["Centered search, desktop actions, avatar"]
    Skeleton --> Handoff["Hand off without layout jump"]
    Mobile --> Handoff
    Desktop --> Handoff
```

### Mobile Behavior

Below `md`:

- The OpenFrame logo and wordmark are shown.
- The menu toggle is placed at the start by default.
- If `mobileMenuSide` is `end`, the burger moves to the end and Mingo can occupy the start.
- Search becomes an icon-only action; the full search field is not displayed in the center region.
- Mingo is icon-only and does not display its wordmark.
- The user avatar is not rendered.
- Custom cells marked `mobileOnly` are included; other custom cells remain available unless the host chooses otherwise.

The burger remains interactive when `disabled` is true. This permits a host to block ordinary actions while still allowing the user to close or open the mobile navigation.

### Desktop Behavior

From `md`:

- The mobile logo, wordmark, and burger are removed.
- Search, when enabled, is rendered in the centered navigation area.
- The organization filter is rendered only from `lg` upward.
- The user avatar and dropdown are rendered when `showUser` is enabled.
- Mingo expands from an icon-only cell to its labelled launcher form.

## Action Ordering And Dividers

Built-in and custom action cells are assembled in a deterministic order:

1. Mobile search trigger, when applicable.
2. Organization filter, when applicable.
3. Custom cells with `placement: 'start'`.
4. Time tracker.
5. Notifications bell.
6. Support-ticket alerts.
7. Desktop user menu.
8. Custom cells with `placement: 'end'`.
9. Mingo AI, or the end-positioned mobile burger when `mobileMenuSide` is `end`.

Cells carry their own leading divider through the shared `border-ods-border` styling. The header does not apply a single container-level divider, which lets responsive and custom cells preserve the same visual rhythm.

```mermaid
flowchart LR
    SearchCell["Mobile Search"] --> OrgCell["Organization"]
    OrgCell --> StartCells["Custom Start Cells"]
    StartCells --> TrackerCell["Time Tracker"]
    TrackerCell --> NotifyCell["Notifications"]
    NotifyCell --> TicketCell["Ticket Alerts"]
    TicketCell --> UserCell["User Menu"]
    UserCell --> EndCells["Custom End Cells"]
    EndCells --> MingoCell["Mingo AI Or Mobile Burger"]
```

## Loading And First-Paint Stability

Loading is active when either `useLoadingScope()` returns true or the `loading` prop is true. The loading branch is rendered before any conditional live controls, but all hooks are called before that branch so hook order remains stable.

`AppHeaderSkeleton` mirrors the live header with CSS-controlled visibility:

- A mobile-only burger placeholder reserves the leading cell.
- A mobile-only logo placeholder reserves the logo zone.
- The center placeholder reserves the desktop search field.
- Action placeholders reserve the expected trailing cells.
- The wide placeholder models Mingo's 56-pixel mobile cell and 140-pixel desktop cell.

`loadingActionCells` accepts either a number, interpreted as that many `icon` cells, or a list of footprint types:

| Footprint | Visibility Or Shape |
| --- | --- |
| `icon` | Fixed icon cell at all widths. |
| `icon-md` | Icon cell from `md` upward, suitable for the user avatar. |
| `icon-lg` | Icon cell from `lg` upward, suitable for the organization filter. |
| `icon-max-md` | Icon cell below `md`, suitable for a mobile-only custom cell. |
| `wide` | Mingo-shaped cell: square below `md`, labelled 140-pixel cell from `md`. |

When `loadingActionCells` is omitted, the component derives a best-effort shape from the `show*` flags and custom-cell placement. Hosts should provide the explicit shape when permissions, feature flags, or user data are still loading, because those same flags may temporarily be false.

## Feature Integrations

### Search

`showSearch` enables two related affordances:

- `HeaderGlobalSearch` receives `onSearch` and occupies the centered desktop area.
- A `HeaderButton` with a search icon is rendered below `md`.

The mobile search button is an affordance supplied by the header; the actual submit behavior is supplied through the host callback and the global search control.

### Organizations

`HeaderOrganizationFilter` receives the organization list, selected identifier, and change callback. The header places it in the action cluster and applies `hidden lg:flex`, so it is available only on large screens.

### Notifications And Ticket Alerts

`NotificationsBellButton` receives `unreadCount` as `fallbackUnreadCount`. The specialized button can use its own notification context when available.

`TicketAlertsButton` is attention-only. Even when `showTicketAlerts` is true, it renders no visible alert unless the surrounding ticket-live integration is mounted, the viewer is signed in, and unread support replies exist. The header passes `ticketAlertsHref`, defaulting to `/tickets`, as the base path used by the ticket-alert control.

### Time Tracking

`TimeTrackerHeaderButton` is rendered when `showTimeTracker` is true. Its detailed behavior depends on the time-tracker provider supplied by the host. The header only passes the disabled state and shared cell styling.

### Mingo AI

`HeaderMingoButton` is the launcher for an in-layout Mingo drawer. The host owns the drawer toggle through `onMingoAI` and reports its state with `isMingoAIActive`.

- `mingoAICloseWhenActive` allows the launcher to present a close affordance while active.
- `disabled` or a missing `onMingoAI` disables the launcher.
- Mobile renders the icon-only variant.
- Desktop renders the wide labelled variant.
- With `mobileMenuSide: 'end'`, the mobile burger takes the final position and Mingo may appear at the leading edge.

### User Menu

When `showUser` is enabled on desktop, the header renders a round `SquareAvatar` inside a `DropdownMenuTrigger`. The menu contains:

- A user-information section with optional name and email.
- A `Profile Settings` item invoking `onProfile`.
- A `Log Out` item invoking `onLogout`.

The dropdown is assigned a high stacking order so it remains clickable above the in-layout Mingo drawer. Missing avatar URLs fall back to the shared avatar behavior, and the accessible avatar label falls back to `User`.

## Disabled State

`disabled` applies both behavior and presentation:

- Built-in controls receive disabled props where supported.
- Custom cells are disabled when the header is disabled or when they have no click handler.
- The affected cells receive `pointer-events-none` and reduced opacity.
- The mobile burger remains enabled so mobile navigation cannot become trapped.

The disabled state does not remove cells from layout. This preserves the header's geometry while an operation is in progress.

## Extension Guidance

Use `customCells` for small host-owned actions that belong in the header's trailing action cluster. Each cell should have:

- A stable, unique `id`.
- An icon with a visual size comparable to the built-in icons.
- A concise accessible `label`.
- An `onClick` callback when interactive.
- An explicit `placement` when ordering matters.
- `mobileOnly: true` when the action is intended only for the phone top bar.

When adding a custom cell to a loading header, include its footprint in `loadingActionCells` or ensure the default derived shape accurately reflects the eventual composition. The loading shape is positional, so the entries should be listed in the same start-to-end order as the live cells.

## Provider And Host Requirements

The header itself does not create feature providers. Hosts should mount the relevant provider or runtime before enabling a feature that requires one:

- Time tracking requires the time-tracker provider used by `TimeTrackerHeaderButton`.
- Ticket alerts require the ticket-live integration and a signed-in viewer for the alert cell to become visible.
- Mingo requires a host callback that opens or closes the corresponding in-layout drawer.
- Organization changes require a host callback that updates the selected organization state.
- User actions require host callbacks for profile navigation and logout.

This separation keeps Navigation App Header presentational while allowing each host application to decide which capabilities are available.

## Accessibility And Interaction Details

The component includes several accessibility-oriented behaviors:

- Burger state is exposed through `aria-label` and `aria-expanded`.
- Search, user, and custom icon-only actions receive accessible labels.
- The user avatar uses the user's name as its alternative text when available.
- Active states are forwarded to shared header buttons for visual and interaction feedback.
- Loading mode marks the top navigation as busy with `aria-busy="true"`.
- Disabled controls are not clickable, while the mobile navigation toggle remains available.

Hosts should provide meaningful custom-cell labels and should keep callbacks stable where possible to preserve the benefit of `React.memo`.

## Runtime Flow

```mermaid
sequenceDiagram
    participant Host as Host Application
    participant Header as AppHeader
    participant Nav as TopNavigation
    participant Control as Feature Control
    participant Runtime as Host Runtime

    Host->>Header: Provide flags, values, and callbacks
    Header->>Header: Resolve loading scope and breakpoint
    alt Loading
        Header->>Nav: Render responsive skeleton
    else Ready
        Header->>Nav: Render responsive live cells
        Nav->>Control: Mount enabled feature control
        Control->>Runtime: Read provider or application state
        Runtime-->>Control: Return state and actions
        Control-->>Host: Invoke supplied callback when used
    end
```

## Maintenance Considerations

When changing this module, keep these invariants intact:

1. Call all hooks before the loading early return so the hook order is unchanged.
2. Keep the skeleton's breakpoint classes aligned with the live header's responsive behavior.
3. Update `HeaderLoadingCell` and `CELL_VISIBILITY` together when adding a new responsive footprint.
4. Preserve the live action order and the corresponding loading-cell order.
5. Keep dividers on individual cells rather than reintroducing a container-wide divider.
6. Preserve the mobile burger exception in the disabled state.
7. Keep Mingo's mobile and desktop footprints aligned with `HeaderWideCellSkeleton`.
8. Treat provider-dependent controls as optional integrations; do not move their provider logic into the header.

## Source Reference

- [`app-header.tsx` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/app-header.tsx) — defines `AppHeader`, `AppHeaderCell`, `AppHeaderProps`, loading footprints, and the responsive skeleton.

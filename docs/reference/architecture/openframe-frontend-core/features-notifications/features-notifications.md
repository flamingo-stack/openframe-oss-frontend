# Features Notifications

The Features Notifications module, supplied by the `@flamingo-stack/openframe-frontend-core` package, provides the shared notification model, state container, visual tile, approval workflow, drawer, and transient popup surfaces used by the web application. The frontend consumes this package from the OpenFrame OSS Library preview release `0.0.977`.

The module is deliberately host-agnostic: the host supplies initial data, persistence callbacks, pagination, navigation, and optional custom tile rendering, while the module owns local state transitions and consistent presentation.

## Responsibilities

The Features Notifications module is responsible for:

- Representing ordinary notifications and approval-request notifications.
- Maintaining unread and settled state in a reducer-backed provider.
- Exposing imperative actions such as add, upsert, mark read, mark settled, remove, clear, open, and close.
- Rendering notifications as drawer tiles, transient popups, compact rows, card tiles, or lock-screen tiles.
- Providing optimistic Approve and Reject interactions for approval requests.
- Supporting browser permission-gated desktop notifications preferences.
- Supporting infinite loading in the drawer through an intersection sentinel.
- Preserving accessible loading, keyboard activation, live-region, and focus behavior.

The source implementation is in the [OpenFrame OSS Library notification feature directory](https://github.com/flamingo-stack/openframe-oss-lib/tree/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/notifications).

## Architecture Overview

`NotificationsProvider` is the state boundary. `NotificationDrawer` and `NotificationPopups` consume the provider and select notifications for their respective surfaces. Both surfaces delegate tile rendering to a host override when supplied, otherwise they use `NotificationTile`. Approval notifications use the specialized `ApprovalRequestNotificationTile` when the host's renderer chooses that presentation.

```mermaid
flowchart TD
    Host["Host Application"] --> Provider["NotificationsProvider"]
    Provider --> State["Reducer State"]
    Provider --> Drawer["NotificationDrawer"]
    Provider --> Popups["NotificationPopups"]
    Drawer --> Tile["NotificationTile"]
    Popups --> Tile
    Drawer --> Custom["Optional Custom Tile Renderer"]
    Popups --> Custom
    Tile --> Approval["ApprovalRequestNotificationTile"]
    Approval --> Chat["Approval Batch and Policy Review UI"]
    Provider --> Persistence["Host Persistence Callbacks"]
```

## Module Boundaries

| Area | Primary components | Responsibility |
| --- | --- | --- |
| State and lifecycle | `NotificationsProvider`, `useNotifications` | Own notification state, preferences, drawer visibility, and host callbacks. |
| Data contract | `Notification`, `AddNotificationInput`, `ApprovalNotificationMeta` | Define ordinary notification and approval payloads. |
| Shared presentation | `NotificationTile`, `NotificationMark` | Render ordinary notifications, loading states, live timers, and completion controls. |
| Approval presentation | `ApprovalRequestNotificationTile` | Render approval decisions in card, lock-screen, or compact row form. |
| Drawer surface | `NotificationDrawer` | Show unread notifications, preferences, history navigation, and pagination. |
| Popup surface | `NotificationPopups` | Show recent unsettled notifications as transient, accessible overlays. |

## Notification Data Model

The `Notification` interface is the central value object. A notification has a required `id`, `title`, and `createdAt`; all other presentation and lifecycle fields are optional.

### Core Fields

- `variant`: visual fallback variant, such as `success`, `warning`, `error`, or `info`.
- `severity`: backend severity. When present, it takes precedence over `variant` for tile colors. Supported values are `INFO`, `SUCCESS`, `WARNING`, and `DANGER`.
- `type`: the notification kind shown in the tile header.
- `icon` and `imageUrl`: the mark shown in the header. An image wins over an icon, and a failed image falls back to the icon or a colored dot.
- `title` and `description`: the primary and secondary content. Both accept React nodes.
- `createdAt`: an epoch timestamp used for relative time and live expiry.
- `read`: whether the notification has been completed by the user or host.
- `settled`: whether the transient presentation has been dismissed or otherwise removed from the live popup flow.
- `category`: a host-defined grouping value.
- `meta`: host-defined metadata. Approval rendering reads `meta.notificationType` and approval payload fields.
- `onClick`: an optional notification-specific action.

`AddNotificationInput` is the insertion form. It omits the required generated fields and permits an optional caller-supplied identifier, timestamp, and read state.

`RenderNotificationTile` allows a host to replace the default tile for a particular notification. The renderer receives completion, settlement, and live-duration helpers; returning `undefined` delegates back to `NotificationTile`.

## Provider State And Actions

`NotificationsProvider` initializes a reducer with `initialNotifications` and caps inserted notifications at `maxNotifications`, which defaults to 50. New notifications are prepended. `addNotification` merges an item to the front when the identifier already exists, while `upsertNotification` updates an existing item in place or prepends a new item.

The reducer supports these transitions:

| Action | Effect |
| --- | --- |
| Add | Insert or merge an item, enforcing the configured maximum. |
| Upsert | Update an existing item in place or insert it. |
| Set | Replace the list while preserving local `read` and `settled` flags for matching identifiers. |
| Mark Read | Set one notification's `read` flag. |
| Mark All Read | Set `read` on every notification. |
| Mark Settled | Set one notification's `settled` flag without changing `read`. |
| Remove | Delete one notification. |
| Clear | Empty the list. |

The provider calculates `unreadCount` from `read`, not `settled`. This distinction lets a notification leave a popup or live list while remaining incomplete in the drawer.

### Host Persistence

Local state updates happen immediately. Optional `actions` callbacks then allow the host to persist the operation remotely:

- `onMarkRead(id)`
- `onMarkAllRead()`
- `onMarkSettled(id)`
- `onRemove(id)`

Callbacks are kept in a ref so changing the callback object does not recreate the action functions. Persistence failures are not automatically rolled back by the generic provider; hosts that require reconciliation should refresh or call `setNotifications` with authoritative data.

### Visibility And Preferences

The provider tracks drawer visibility with `open`, `close`, and `toggle`. It separately tracks in-app popup visibility through `showPopups` and OS-level desktop notification preference through `showDesktopPopups`.

The desktop preference row is only exposed when the host provides `onShowDesktopPopupsChange`. The drawer then uses the shared notification-permission hook to request browser permission before committing an enabled state.

## Ordinary Notification Tile

`NotificationTile` has two operating modes:

1. In a loading scope or with `loading` set, it renders a dimensionally similar skeleton.
2. Otherwise, it renders the loaded notification through the internal loaded tile implementation.

The card header contains the mark, type, relative time, and a trailing control. While the notification is live, the control dismisses it and a progress bar indicates the remaining live interval. Once the item is no longer live, the control becomes a completion check when `onComplete` is supplied.

The tile determines its live state once at mount from `createdAt` and `liveDurationMs`, defaulting to four seconds. It uses a timeout to call `onSettle`, and `paused` suspends both the timeout and progress indicator. This is used by approval tiles while a user is reading commands or while a decision is processing.

### Presentation Modes

- `card`: the standard application tile with a compact header and completion control.
- `lockscreen`: a phone-like tile with sentence-case sender text, larger corners, no in-app dismiss control, and compact approval buttons.

`titleLines` controls whether the title is truncated to one line or clamped to two lines. The loading form mirrors the selected presentation and approval action row so layout does not jump while data is loading.

## Approval Notifications

Approval notifications are recognized when `meta.notificationType` is either `TICKET_APPROVAL_REQUEST` or `MINGO_APPROVAL_REQUEST`. `getApprovalMeta` validates the approval identifier and tool-call array before the specialized tile renders.

`ApprovalNotificationMeta` can carry:

- `approvalRequestId`, the identifier passed to the host decision callbacks.
- `dialogId` or `ticketId`, identifying the originating surface.
- `approvalType` and backend `resolution`.
- `resolvedByName`, used for the resolved status line.
- `toolCalls`, the planned invocations awaiting approval.

`approvalMetaToBatchData` converts the notification payload into the chat approval message shape. It supplies a stable fallback tool execution identifier when one is absent and preserves policy-review data through `policyReviewField`.

### Approval Decision Flow

The approval tile uses an internal decision hook shared by card, lock-screen, and row presentations.

1. A pending notification displays Approve and Reject.
2. The first click immediately sets an optimistic local status and marks the request as in flight.
3. A ref prevents a same-tick double click before React has re-rendered disabled buttons.
4. The host's `onApprove` or `onReject` callback runs.
5. On success, `onComplete` runs after the request finishes.
6. On failure, the optimistic status is cleared and a destructive toast explains the error.
7. If backend resolution arrives, it overrides the local optimistic status.

Card presentations may show policy escalation alerts, an expandable command section, and the resolving user's name. Expanding the command section pins the tile so the live popup timer cannot dismiss it while it is being inspected.

The `row` presentation is intentionally minimal: mark, title, decision buttons, or the resolved status. Its skeleton uses the same frame and button widths as the loaded row.

## Notification Drawer

`NotificationDrawer` consumes the optional provider context. Without a provider it renders nothing, allowing applications to mount the component safely in layouts where notifications are disabled.

The drawer displays unread notifications only. Its main behaviors are:

- Mark all unread notifications complete from the title area.
- Render host overrides through `renderTile` or the provider's renderer.
- Mark items read when the tile completion action is used.
- Mark items settled when a live tile expires or is dismissed.
- Display an empty state when no unread notifications remain.
- Load more notifications when the bottom sentinel enters the scroll viewport.
- Offer in-app popup and desktop notification switches.
- Provide a notifications history action and optional new-tab destination.

Inside an `AppLayout`, the drawer uses the in-layout drawer container so the application header and sidebar remain interactive. Outside that layout, it falls back to the viewport drawer implementation. On narrow screens the drawer becomes full-bleed; larger screens use a fixed panel width.

### Pagination

When `hasMore` and `onLoadMore` are supplied, the drawer creates an `IntersectionObserver` whose root is the scroll list. The observer uses `loadMoreRootMargin`, defaulting to `200px`, and is disabled while another load is in progress. Loading displays two skeleton tiles inside an announced loading region.

## Notification Popups

`NotificationPopups` is the transient surface for newly created, unread, unsettled notifications. It defaults to the top-right corner, a four-second live window, and four visible items. Supported positions are top-right, top-left, bottom-right, and bottom-left.

The component advances its clock only while at least one item could age out. It filters out notifications that are read, settled, or older than `liveDurationMs`. When the drawer is open, popups are hidden by default. Notifications created while the drawer is open do not appear later as stale popups because the live filter uses their original creation time.

A popup body is keyboard-activatable with Enter or Space. Nested buttons retain their own behavior. Clicking a notification with `onClick` executes that callback and marks the item both read and settled. Clicking one without `onClick` opens the drawer and settles the popup.

The popup container uses `aria-live="polite"`, while each default tile remains an independent interactive surface. Host-rendered tiles are wrapped separately so custom content remains pointer-interactive.

## End-To-End Lifecycle

```mermaid
sequenceDiagram
    participant Host as "Host Application"
    participant Provider as "NotificationsProvider"
    participant Popup as "NotificationPopups"
    participant Drawer as "NotificationDrawer"
    participant Tile as "NotificationTile"
    participant Persist as "Persistence Adapter"

    Host->>Provider: addNotification(input)
    Provider->>Provider: Add item and compute unreadCount
    Provider->>Popup: Render unread, unsettled item
    Popup->>Tile: Render live tile and countdown
    Tile->>Provider: markSettled(id) on expiry or dismiss
    Provider->>Persist: onMarkSettled(id)
    Host->>Drawer: Open notification drawer
    Drawer->>Provider: markRead(id) on completion
    Provider->>Persist: onMarkRead(id)
```

## Loading And Accessibility Behavior

The module treats loading as a first-class presentation state:

- `NotificationTile` renders its own skeleton when inside a loading scope.
- Approval tiles render an approval-shaped skeleton, including decision buttons.
- Drawer pagination announces loading more notifications and preserves list item structure.
- Empty states use a bell-off icon and explicit text.
- Popup containers announce new content politely rather than interrupting the user.
- Buttons have explicit accessible labels for dismiss, completion, approval, rejection, and command expansion.
- Inactive controls are removed from the tab order and accessibility tree rather than merely hidden visually.
- Image load errors fall back to a supplied icon or severity-colored dot.

## Integration Guidance

A host integration normally composes the provider with the two display surfaces and connects persistence callbacks:

```tsx
<NotificationsProvider
  initialNotifications={initialNotifications}
  actions={{
    onMarkRead: persistRead,
    onMarkSettled: persistSettled,
  }}
  hasMore={hasMore}
  onLoadMore={loadMore}
>
  <NotificationPopups />
  <NotificationDrawer />
  {children}
</NotificationsProvider>
```

For approval notifications, the host should provide a custom renderer that selects `ApprovalRequestNotificationTile` and connects its `onApprove` and `onReject` callbacks to the relevant API or chat action. The approval tile can be used without a backing notification by passing `loading` or by omitting `onComplete` when the approval belongs directly to a chat or ticket surface.

When supplying `imageUrl`, hosts should proxy external images where appropriate. The tile intentionally uses an unoptimized image path and falls back after a load error, but proxying avoids common ad-blocker and cross-origin failures.

## Source Components

The implementation is distributed across these verified library files:

- [Approval request notification tile](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/notifications/approval-request-notification-tile.tsx)
- [Notification drawer](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/notifications/notification-drawer.tsx)
- [Notification popups](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/notifications/notification-popups.tsx)
- [Notification tile](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/notifications/notification-tile.tsx)
- [Notifications context](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/notifications/notifications-context.tsx)
- [Notification types](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/notifications/types.ts)

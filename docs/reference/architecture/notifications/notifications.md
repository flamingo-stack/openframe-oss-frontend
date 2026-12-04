# Notifications

The Notifications module provides the authenticated web application's notification inbox. It presents unread notifications and notification history, supports search and entity scoping, exposes row-level and bulk actions, renders approval-request controls, and keeps the visible page synchronized with live notification events.

The module is implemented under `apps/web/src/app/(app)/notifications` and uses shared GraphQL notification helpers, Relay query fragments, notification mutations, and UI primitives from `@flamingo-stack/openframe-frontend-core`.

## Responsibilities

- Display unread items in the **New Notifications** tab.
- Display read and archived items in the **Notifications History** tab.
- Search notification title and description through the server query.
- Scope results to one entity while preserving a removable scope chip.
- Mark individual notifications, all notifications, or all notifications for an entity as complete.
- Delete individual history entries or all unscoped read notifications.
- Open internal routes, Mingo dialogs, or external links associated with a notification.
- Expand approval notifications into approve and reject controls.
- Refresh the current page after mutations and coalesce bursts of live events.

## Architecture Overview

The page is divided into a tab coordinator, a reusable section and table pipeline, row-level presentation, approval interaction, and live refresh coordination.

```mermaid
flowchart TD
    Page["Notifications page"] --> Tab["Notifications tab"]
    Tab --> QueryState["Deferred search and cursor state"]
    Tab --> Mutations["Notification mutations"]
    Tab --> Refresh["Page refresh hook"]
    QueryState --> Section["Notifications section"]
    Section --> Relay["Relay page query"]
    Relay --> Rows["Notification rows"]
    Rows --> Columns["Responsive columns and actions"]
    Rows --> Approval["Approval sub-row"]
    Mutations --> Refresh
    Live["Live notification signals"] --> Refresh
    Refresh --> Relay
```

## Module Structure

| Area | Primary responsibility | Core components |
| --- | --- | --- |
| Tab coordination | Select the active status view, construct filters, connect mutations, and configure bulk actions | `NotificationsTabProps` |
| Section and query pipeline | Render the page shell, search controls, loading states, cursor pagination, and Relay query | `NotificationsPageList`, `NotificationsScope` |
| Row presentation | Format notification data, severity, timestamps, responsive layouts, and row actions | `NotificationRow` |
| Approval interaction | Render approval details and perform optimistic approve or reject actions | `NotificationApprovalSubRowProps` |
| Live refresh | Re-read the current page after live events while preventing request storms | `PageRefresher`, `UseNotificationsPageRefreshOptions` |

## Notification Lifecycle

A notification enters through the GraphQL connection, is normalized into a row, and is then acted on either by navigation, a read/delete operation, or an approval decision. Server responses and live signals cause the current page to be read again rather than directly mutating the page's Relay result.

```mermaid
flowchart LR
    Created["Notification created or changed"] --> Connection["GraphQL notifications connection"]
    Connection --> Normalize["Read fragment and normalize fields"]
    Normalize --> Render["Render row"]
    Render --> Open["Open linked destination"]
    Render --> Complete["Mark complete"]
    Render --> Delete["Delete history item"]
    Render --> Decide["Approve or reject request"]
    Open --> Refresh["Refetch current page"]
    Complete --> Refresh
    Delete --> Refresh
    Decide --> Refresh
    Connection --> Signal["Live bridge signal"]
    Signal --> Refresh
    Refresh --> Connection
```

## Tab Coordination

`NotificationsTab` is the boundary between URL-driven page state and the reusable list section. It derives a filter from the active tab, search text, and optional entity scope:

- The **New Notifications** tab requests unread notifications.
- The **Notifications History** tab requests read notifications.
- Entity scope is included beside the read filter rather than encoded into the search string.
- Search and cursor variables are deferred so that a URL transition does not combine a new search with an old cursor in a single request.
- A tab is mounted with its own loading state, preventing the previous tab's rows from remaining visible while the new query is pending.

The tab connects `useNotificationMutations` to page refetching. Mutation completion callbacks refresh the visible page and, where appropriate, show a success toast. The drawer's unfiltered notification connection is also included in the mutation update set so page actions update the shared unread surface.

### Bulk Actions

The available actions depend on the active tab and scope:

- **Mark All Complete** marks every notification as complete, or only the selected entity's notifications when scoped.
- **Delete All** is available only in unscoped history because the backend operation removes all read notifications and has no per-entity equivalent.
- Deleting all history requires confirmation and explicitly warns that the operation includes items hidden by the current search and cannot be undone.

## Query and Pagination Pipeline

`notificationsSectionQuery` requests one cursor page with both forward and backward pagination arguments. The active pager supplies either the `first`/`after` pair or the `last`/`before` pair, leaving the opposite pair null.

The section uses the shared `notificationFields_notification` fragment so the page and notification drawer consume the same notification fields. Each edge is converted into a `NotificationRow` by:

1. Reading the Relay inline fragment data.
2. Stripping markup from the title and description for table text.
3. Parsing the creation timestamp for relative-time display.
4. Deriving `read` from the notification status.
5. Treating `ARCHIVED` as a distinct `archived` row state.
6. Mapping the raw node to the shared `Notification` model used by navigation and approval handling.

`StaleCursorBoundary` handles a cursor rejected by the server by dropping back to the first page. Other query failures preserve the cursor and are handled by the surrounding error and retry flow. An empty later page is not treated as an empty inbox; the first-page check prevents the page from hiding its search and actions while a stale cursor is being corrected.

## Loading and Empty States

The section deliberately keeps the page shape stable while data is loading:

- `LoadingSuspense` supplies the table loading boundary.
- `useLoadingScope` causes columns and approval content to render their own placeholders.
- The table layout preference is loaded before the live table is drawn, preventing a card-to-grid layout swap.
- Header actions remain in a loading form until the first response determines whether the list is empty.
- A genuinely empty, unscoped inbox hides the search field in favor of the rich empty state.
- A search with no matches keeps the search field so the query can be changed.
- An entity-scoped empty result keeps the scope chip so the user can return to the unscoped list.

## Responsive Row Presentation

`buildNotificationColumns` defines a shared column model for card and grid layouts. The first column contains the category icon, title, archived marker, and relative time. The details column contains the notification type and sanitized description. Action columns are kept separate so layout switching does not change their semantics.

### Severity and Status

Notification severity affects title color:

- `DANGER` uses the error color.
- `WARNING` uses the warning color.
- `SUCCESS` uses the success color.
- Other severities use the primary text color.

Unread rows offer **Mark as done**. Read rows offer **Delete notification**. Archived rows retain an `Archived` marker and are treated as read for list purposes, while opening their destination also clears the archived flag through the supplied mark-read callback.

### Navigation Actions

A notification action can resolve to an external link or an internal destination:

- External links open in a new tab and use an external-link affordance.
- Internal actions navigate to their route by default.
- Mingo dialog actions open over the current page when the composer dock supports it and the click is a normal primary click.
- Modifier clicks and non-primary clicks preserve normal link behavior so users can open a new tab or window.
- Opening an action that is configured to read on open marks an unread notification as complete.

The row action cells are excluded from row-click behavior with the `data-no-row-click` marker, keeping action clicks separate from any row-level interaction supplied by the table.

## Approval Notifications

`NotificationApprovalSubRow` expands an approval-request notification into the shared `ApprovalBatchMessage` component. It derives approval metadata with `getApprovalMeta`, converts it to batch display data with `approvalMetaToBatchData`, and derives the display status with `resolutionToStatus`.

While the request is pending, the component applies an optimistic local status immediately after the user chooses approve or reject. The backend resolution takes precedence when it arrives. If the mutation fails, the local status is cleared so the control returns to the pending state. A successful decision invokes `onResolved` with the notification ID, allowing the parent to mark the notification as read or otherwise update its list.

When the notification is still being read, the sub-row renders the approval component's loading form. Invalid or incomplete approval metadata produces no sub-row rather than an actionable control.

```mermaid
sequenceDiagram
    participant User
    participant Row as "Approval sub-row"
    participant Mutation as "Approve request mutation"
    participant Server
    participant Page as "Notifications page"

    User->>Row: Choose approve or reject
    Row->>Row: Set optimistic status
    Row->>Mutation: Submit approval decision
    Mutation->>Server: Resolve approval request
    Server-->>Mutation: Success or failure
    alt Success
        Mutation-->>Row: Decision accepted
        Row->>Page: Notify resolved notification
        Page->>Server: Refetch visible page
    else Failure
        Mutation-->>Row: Decision rejected
        Row->>Row: Roll back optimistic status
    end
```

## Live Refresh Coordination

The notifications page does not expose a Relay connection that the live bridge can edit directly. `useNotificationsPageRefresh` therefore subscribes through `subscribeNotificationsPage` and refetches the page using its current variables.

The refresh policy is:

- A `created` signal refreshes only the first page of the New tab, where new arrivals can change the visible rows.
- Read, archived, and deleted signals refresh any page currently being viewed.
- Signals are coalesced for `LIVE_REFRESH_COALESCE_MS`, which is 500 milliseconds, so a burst such as archiving a ticket and its related notifications causes one read.
- At most one refetch is in flight. A signal received during a request schedules one additional read after the current request completes.
- Refetch failures leave the current page unchanged.
- Unmounting unsubscribes from the live bridge, cancels the timer, and clears any pending follow-up request.

The hook returns an immediate refresh callback for row and bulk mutations. This separates user-triggered completion from delayed live-event coalescing while still ensuring that the page reflects the server response.

## Data and Dependency Boundaries

The module owns page orchestration and presentation, while shared dependencies provide the notification contract and common infrastructure:

- `@flamingo-stack/openframe-frontend-core` supplies notification types, approval display and status helpers, UI primitives, loading components, icons, formatting utilities, and cursor pager types.
- The local GraphQL notification helpers supply filtering, node mapping, status checks, timestamp parsing, and markup stripping.
- Relay supplies the page query, inline fragment reads, deferred network reads, and generated query types.
- Local notification mutation and navigation helpers perform server actions and resolve destinations.
- The live connection-pair helper broadcasts changes that require a page refetch.

```mermaid
flowchart TD
    Core["Frontend core package"] --> Presentation["Notifications presentation"]
    Graphql["Local GraphQL helpers"] --> Query["Relay page query"]
    Relay["Relay runtime"] --> Query
    Query --> Presentation
    Mutations["Notification mutations"] --> Presentation
    Navigation["Notification navigation helpers"] --> Presentation
    LiveBridge["Live connection pairs"] --> Refresh["Page refresh coordinator"]
    Mutations --> Refresh
    Refresh --> Query
```

## Operational Notes

- Keep notification search and entity scope as separate query inputs; scope is represented by a removable tag, not by text substitution.
- Preserve both forward and backward cursor arguments when changing the page query because the pager can navigate in either direction.
- Use the shared notification fragment when adding fields so the page and drawer do not diverge.
- Route row actions through the existing mutation completion callbacks so the visible page and shared unread surfaces stay synchronized.
- Preserve the one-request-in-flight behavior in the live refresher; removing it can create a request storm during bulk changes.
- Treat archived notifications as a meaningful presentation state rather than silently collapsing them into ordinary read rows.
- Keep user-facing text in the established action vocabulary: **Mark as done**, **Mark All Complete**, **Delete notification**, and **Delete All**.

## Source Locations

The module's core implementation is located in these repository-relative files:

- `apps/web/src/app/(app)/notifications/components/notification-approval-subrow.tsx`
- `apps/web/src/app/(app)/notifications/components/notifications-columns.tsx`
- `apps/web/src/app/(app)/notifications/components/notifications-section.tsx`
- `apps/web/src/app/(app)/notifications/components/notifications-tab.tsx`
- `apps/web/src/app/(app)/notifications/hooks/use-notifications-page-refresh.ts`

# Ticket Row And Delivery

The Ticket Row And Delivery module provides the ticket-list presentation used by the OpenFrame ticket center. It combines a compact ticket summary with an optional expanded detail drawer, and it presents a ClickUp task linked to a ticket as a delivery row. The module is implemented in the `@flamingo-stack/openframe-frontend-core` library and is consumed by the frontend application through that library.

The module contains two components:

- `TicketRow`, which renders a loading placeholder or an interactive ticket row with an expandable drawer.
- `TicketLinkedDeliveryCard`, which adapts a linked ClickUp task into the shared `DeliveryRow` presentation.

The module is presentational and orchestration-oriented. It receives ticket data, expansion state, busy state, service availability, and action callbacks from its parent. It does not fetch ticket or delivery data itself.

## Module Scope

```mermaid
flowchart TD
    TicketCenter["Ticket Center"] --> TicketRow["Ticket Row"]
    TicketRow --> ChatTicketItem["Chat Ticket Item"]
    TicketRow --> TicketDetailDrawer["Ticket Detail Drawer"]
    TicketLinkedDeliveryCard["Ticket Linked Delivery Card"] --> DeliveryRow["Delivery Row"]
    TicketLinkedDeliveryCard --> LinkedTask["Linked ClickUp Task"]
```

`TicketRow` and `TicketLinkedDeliveryCard` are separate render paths:

- The ticket path starts with a ticket summary and can continue into a detail drawer.
- The delivery path transforms a linked task summary into the shared delivery-row contract.
- A linked delivery is surfaced in the ticket experience without duplicating delivery-row rendering or navigation logic.

## Source And Runtime Context

The components are defined in the OpenFrame OSS Library repository:

- [`TicketRow` source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/tickets/ticket-row.tsx)
- [`TicketLinkedDeliveryCard` source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/tickets/ticket-linked-delivery-card.tsx)

The frontend consumes the pinned `@flamingo-stack/openframe-frontend-core` package artifact. The host application registers the environment-aware navigation shim used by the delivery row, while the library supplies the component composition and data adaptation.

## Architecture Overview

```mermaid
flowchart LR
    Parent["Ticket Center State"] -->|"ticket, expanded, callbacks"| Row["Ticket Row"]
    Row -->|"summary data"| Summary["Chat Ticket Item"]
    Row -->|"expanded content"| Collapsible["Collapsible Content"]
    Collapsible --> Drawer["Ticket Detail Drawer"]
    Parent -->|"linked task summary"| DeliveryCard["Ticket Linked Delivery Card"]
    DeliveryCard -->|"DeliveryItem"| Delivery["Delivery Row"]
    Delivery -->|"delivery href"| Destination["Delivery List Deep Link"]
```

### Responsibilities

| Component | Responsibility | Not responsible for |
| --- | --- | --- |
| `TicketRow` | Selects loading or loaded rendering, maps ticket fields to summary data, controls expansion callbacks, and coordinates scroll positioning. | Fetching tickets, mutating ticket state, or deciding which row is expanded. |
| `TicketRowLoaded` | Internal loaded-row implementation that handles optimistic tickets, click behavior, and drawer composition. | Owning the expanded-ticket state. |
| `TicketLinkedDeliveryCard` | Converts `TicketClickupSummary` into a `DeliveryItem` and applies the delivery-card frame. | Fetching ClickUp tasks or constructing the delivery destination URL. |
| `ChatTicketItem` | Displays compact ticket identity, status, category, timestamps, and linked-work information. | Rendering the expanded drawer. |
| `TicketDetailDrawer` | Renders ticket details and ticket actions supplied through callbacks. | Selecting the active row. |
| `DeliveryRow` | Renders the shared delivery-task row and receives its navigation target. | Resolving the linked task from a ticket. |

## Ticket Row Data Contract

`TicketRowProps` is a discriminated union. A loaded row supplies ticket and interaction properties, while a loading row supplies only `loading: true` and an optional DOM id. Both forms accept forwarded `data-*` markers.

### Loaded Row

`TicketRowLoadedProps` contains:

| Property | Type | Purpose |
| --- | --- | --- |
| `ticket` | `AnyTicket` | Ticket data used for the summary and drawer. |
| `expanded` | `boolean` | Indicates whether the parent considers this ticket expanded. |
| `onToggle` | `(ticketId: string) => void` | Notifies the parent that this ticket was clicked. |
| `busy` | `boolean` | Indicates that a drawer action is in progress. |
| `supportSystemDown` | `boolean` | Communicates support-system availability to the drawer. |
| `onSendMessage` | `TicketDetailDrawerProps['onSendMessage']` | Sends a reply or message through the drawer. |
| `onClose` | `TicketDetailDrawerProps['onClose']` | Closes the ticket. |
| `onReopen` | `TicketDetailDrawerProps['onReopen']` | Reopens the ticket. |
| `onActionCollapsed` | `TicketDetailDrawerProps['onActionCollapsed']` | Lets the parent collapse the drawer after a successful status action. |
| `id` | `string`, optional | DOM id used for deep-link targets. |
| `loading` | `false` or omitted | Selects loaded rendering. |

The additional `data-*` properties are forwarded to the row's loading marker helper. This allows list infrastructure to identify or instrument both loaded and loading rows without introducing a separate prop contract.

### Loading Row

When `loading` is true, or when the surrounding loading scope is active, the row renders the same outer spacing and border frame as a loaded row but replaces the summary with `ChatTicketItem loading`. No drawer is rendered in this state.

This preserves list geometry while data is being read and avoids presenting actions against incomplete ticket data.

## Ticket Summary Mapping

The loaded implementation maps `AnyTicket` to `ChatTicketItemData` as follows:

| Ticket field | Summary field | Behavior |
| --- | --- | --- |
| `id` | `id` | Used as the ticket identity and toggle target. |
| `subject` | `title` | Falls back to `(untitled)` when absent. |
| `external_id` | `ticketNumber` | Rendered with a leading `#`. |
| `status` | `status` | Falls back to `OPEN`. |
| `pipeline_stage_label` | `statusLabel` | Allows the HubSpot pipeline label to be shown instead of the canonical status label. |
| `customer_company` | `category` | Omitted when no company is available. |
| `hubspot_updated_at` | `timeAgo` | Converted using `formatRelativeTime`; omitted when no timestamp exists. |
| `clickup.status` | `linkedTaskLabel` | Title-cased when present. |
| `clickup` without a status | `linkedTaskLabel` | Uses `Linked work` as a synchronization fallback. |

The status variant remains based on the canonical `status`. Consequently, a pipeline-specific label can be displayed while the status icon and visual variant continue to represent the underlying ticket status.

## Expansion And Drawer Behavior

The parent owns the expansion state. `TicketRow` communicates a click by invoking `onToggle(ticket.id)` and passes the resulting `expanded` value to `Collapsible`.

The summary item receives:

- `onClick`, unless the ticket is optimistic.
- `aria-expanded`, reflecting expansion only for a real ticket.
- `aria-controls`, pointing to `ticket-drawer-<ticket id>`.

The drawer is rendered inside `CollapsibleContent` with the same generated id. The drawer receives the ticket and all action callbacks supplied to the row.

```mermaid
stateDiagram-v2
    [*] --> Collapsed
    Collapsed --> Expanded: summary click
    Expanded --> Collapsed: parent toggles same ticket
    Expanded --> Expanded: parent keeps ticket active
    Expanded --> Collapsed: close or reopen succeeds
    Collapsed --> [*]
```

### Why The Summary Owns The Click

The implementation uses the existing `onClick` property on `ChatTicketItem` rather than wrapping the item in a second collapsible trigger. This avoids nesting an interactive button inside another button and keeps the summary tile as the single interactive control.

### Optimistic Tickets

`isOptimistic(ticket)` identifies placeholders whose real identifier has not arrived. An optimistic row:

- Still renders the summary information.
- Does not render an expanded drawer.
- Does not attach the toggle click handler.
- Reports `aria-expanded` as false.

This prevents drawer actions from targeting an undefined or temporary ticket identity.

## Scroll And Deep-Link Coordination

Each loaded row keeps a reference to its outer element. Clicking the summary performs two operations:

1. Notify the parent through `onToggle(ticket.id)`.
2. Scroll the clicked row into view using `scrollElementIntoView`.

The outer row has `scroll-mt-24`, reserving space for a sticky header. If another ticket drawer is expanded above the clicked row, the click handler subtracts that drawer's height from the scroll target. The adjustment compensates for the simultaneous collapse so the clicked row settles at the top of the final layout rather than the pre-collapse layout.

The optional row `id` supports parent-provided deep-link targets, such as `ticket-<external_id>`. The component does not create that semantic id automatically; the parent decides whether to provide it.

```mermaid
sequenceDiagram
    participant User
    participant Summary as Chat Ticket Item
    participant Row as Ticket Row
    participant Parent as Ticket Center State
    participant Scroll as Scroll Utility
    participant Drawer as Expanded Drawer

    User->>Summary: Click ticket summary
    Summary->>Row: Invoke click handler
    Row->>Parent: onToggle(ticket id)
    Row->>Scroll: Scroll row into view
    Scroll->>Drawer: Measure drawer above target
    Drawer-->>Scroll: Return current height
    Scroll-->>User: Position clicked row at viewport top
```

## Linked Delivery Card

`TicketLinkedDeliveryCard` displays the ClickUp delivery task associated with a ticket. It accepts a `TicketClickupSummary` and maps it to the shared `DeliveryItem` contract before rendering `DeliveryRow`.

### Delivery Mapping

| Linked task field | `DeliveryItem` field | Fallback |
| --- | --- | --- |
| `external_id` | `id` | Required task identity. |
| `title` | `title` | `Linked delivery task`. |
| `description` | `description` | Empty string. |
| `status` | `status` | `unknown`. |
| `status_color` | `statusColor` | `#87909e`. |
| `task_type` | `taskType` | `Request`. |
| `custom_item_id` | `customItemId` | No fallback. |
| `list_names` | `listNames` | No fallback. |
| `date_opened` | `dateOpened` | `0`. |
| `date_updated` | `dateUpdated` | `date_opened`, then `0`. |
| `date_closed` | `dateClosed` | No fallback. |
| `clickup_url` | `clickupUrl` | Empty string. |
| `delivery_href` | `href` | Passed through to `DeliveryRow`. |

The component wraps the delivery row in `CONTENT_CARD_SKELETON_FRAME_CLASS`, then appends the optional `className`. The caption is always `Linked delivery`, distinguishing this delivery from a general delivery list entry.

## Delivery Navigation

The card does not construct a URL locally. Its `href` comes from `clickup.delivery_href`, which is composed by the server-side delivery-link logic. That URL uses the delivery destination and an external-id search parameter so the destination list can filter to the linked task.

Navigation is delegated to the environment-aware link behavior used by the shared delivery row. In the host application, this supports a soft navigation that preserves the ticket route's React state and avoids unnecessary cache loss or a skeleton flash when the user returns.

```mermaid
flowchart TD
    Ticket["Ticket With Linked ClickUp Task"] --> Summary["TicketClickupSummary"]
    Summary --> Adapter["Ticket Linked Delivery Card"]
    Adapter --> Item["DeliveryItem"]
    Item --> Row["Delivery Row"]
    Summary --> Href["Server-Provided delivery_href"]
    Href --> Row
    Row --> Destination["Delivery List Filtered By External ID"]
```

## End-To-End Interaction Flow

```mermaid
flowchart TD
    Start["Ticket Data Arrives"] --> LoadingCheck{"Loading Scope Active?"}
    LoadingCheck -->|"Yes"| Loading["Render Loading Ticket Item"]
    LoadingCheck -->|"No"| OptimisticCheck{"Optimistic Ticket?"}
    OptimisticCheck -->|"Yes"| Static["Render Non-Interactive Summary"]
    OptimisticCheck -->|"No"| Loaded["Map Ticket To Summary Data"]
    Loaded --> Click["User Clicks Summary"]
    Click --> Toggle["Notify Parent And Toggle Expansion"]
    Toggle --> Scroll["Scroll Row With Drawer Compensation"]
    Toggle --> Drawer["Render Ticket Detail Drawer"]
    Drawer --> Action{"Close Or Reopen?"}
    Action -->|"No"| Remain["Keep Drawer Available"]
    Action -->|"Yes"| Collapse["Parent Collapses After Success"]
```

## Integration Boundaries

The module relies on the following contracts and utilities:

- `AnyTicket`, `TicketClickupSummary`, and `isOptimistic` from the ticket types module.
- `TicketDetailDrawerProps` for action callback compatibility.
- `ChatTicketItem` and `ChatTicketItemData` for ticket summary rendering.
- `Collapsible` and `CollapsibleContent` for drawer visibility and layout.
- `useLoadingScope` and `loadingItemProps` for list loading behavior and markers.
- `formatRelativeTime` for human-readable update times.
- `scrollElementIntoView` for layout-aware row positioning.
- `DeliveryItem` and `DeliveryRow` for linked delivery rendering.
- The host's environment-aware navigation shim for delivery soft navigation.

These dependencies establish a deliberate separation: ticket state and mutations remain with the parent, ticket detail presentation remains in the drawer, and delivery presentation remains in the shared delivery primitive.

## Accessibility And Semantics

The row exposes the relationship between its summary and drawer through `aria-expanded` and `aria-controls`. The drawer id is deterministic for a real ticket, which makes the relationship inspectable and supports tooling that targets the expanded content.

Optimistic rows avoid exposing an actionable expansion relationship because their drawer cannot safely target a real ticket. Loading rows likewise render the loading form without a detail region.

The component also avoids button-in-button composition by using the summary item's click handler as the expansion control.

## State And Failure Considerations

- Missing subjects, statuses, company names, timestamps, task titles, and task statuses have explicit display fallbacks.
- A missing ClickUp status does not hide the linked-work signal; it displays `Linked work` until synchronization supplies a status.
- A missing delivery color uses a neutral gray color.
- A missing delivery update timestamp falls back to the opening timestamp.
- Support-system availability and action busy state are passed to the drawer rather than interpreted by the row.
- Status actions are expected to collapse the drawer after success because the available action set may be stale after a status transition.
- A linked delivery with an empty external URL can still be represented, but navigation behavior depends on the shared delivery row and the host-provided destination.

## Maintenance Guidance

When changing this module:

1. Preserve the loaded/loading discriminated union so list placeholders retain the same outer frame.
2. Keep expansion state in the parent and continue to use the summary item's click handler.
3. Preserve the drawer id convention because `aria-controls`, scroll compensation, and deep-link behavior depend on deterministic ids.
4. Update both the summary mapping and the corresponding ticket type when introducing a new ticket display field.
5. Keep delivery URL construction outside this component; `delivery_href` is a server-composed navigation contract.
6. Preserve explicit fallbacks when changing the delivery adapter so partial synchronization data remains renderable.
7. Validate cross-row scrolling when changing drawer layout, because the height compensation assumes the expanded drawer can be identified by the `ticket-drawer-` id prefix.

## Summary

Ticket Row And Delivery is a thin but important composition layer in the ticket center. `TicketRow` turns parent-owned ticket state into a stable, accessible summary-and-drawer interaction, while `TicketLinkedDeliveryCard` turns a linked ClickUp summary into the shared delivery presentation and server-provided deep link. Together they connect ticket data, ticket actions, scrolling, optimistic rendering, and delivery navigation without taking ownership of data fetching or business-state mutation.

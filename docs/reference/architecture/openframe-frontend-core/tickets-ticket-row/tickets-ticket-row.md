# Tickets Ticket Row

The Tickets Ticket Row module renders one ticket entry in the ticket center. It combines a compact ticket summary with an expandable detail drawer, while also providing a consistent loading state for ticket lists. The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` library and is consumed by applications in this repository.

The row is intentionally responsible for presentation and interaction coordination. Its parent owns the selected ticket state and passes the callbacks that perform ticket actions; the row translates ticket data into the summary-card format and mounts the shared detail drawer when appropriate.

## Source And Ownership

- **Library:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** [`ticket-row.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/tickets/ticket-row.tsx)
- **Primary component:** `TicketRow`
- **Supporting contracts:** `TicketRowLoadedProps`, `TicketRowLoadingProps`, and `TicketRowProps`
- **Runtime context:** Client-side React component

The frontend consumes this library through the pinned preview package recorded for OpenFrame OSS Frontend. The row itself does not publish a separate API or make network requests.

## Responsibilities

The module has five main responsibilities:

1. Render a ticket summary tile using `ChatTicketItem`.
2. Toggle the parent-selected ticket through the supplied `onToggle` callback.
3. Render `TicketDetailDrawer` only for the expanded, non-optimistic ticket.
4. Keep the clicked row aligned at the top of the viewport during expansion and cross-row switching.
5. Preserve the same row frame while showing the loading form supplied by `ChatTicketItem`.

It does not own the expanded ticket identifier, ticket mutation state, or ticket-fetching lifecycle. Those concerns remain with the parent ticket-center composition and the callbacks passed into the row.

## Architecture Overview

The module is a thin composition layer over shared ticket and UI primitives. `TicketRow` selects the loading or loaded branch. The loaded branch derives summary data, coordinates scrolling, and composes the summary tile, collapsible content, and detail drawer.

```mermaid
flowchart TD
    Parent["Ticket center parent"] -->|"ticket and interaction callbacks"| Row["TicketRow"]
    Row -->|"loading branch"| LoadingScope["Loading scope"]
    LoadingScope --> LoadingTile["ChatTicketItem loading form"]
    Row -->|"loaded branch"| Loaded["TicketRowLoaded"]
    Loaded --> Summary["ChatTicketItem summary tile"]
    Loaded --> Collapsible["Collapsible container"]
    Collapsible --> DrawerContent["CollapsibleContent"]
    DrawerContent --> Drawer["TicketDetailDrawer"]
    Loaded -->|"scroll coordination"| Scroll["scrollElementIntoView"]
```

## Component Structure

### `TicketRow`

`TicketRow` is the public entry point. It checks two independent loading signals:

- `useLoadingScope()` indicates that an enclosing loading scope is active.
- `props.loading` explicitly requests the loading form.

If either signal is true, the component renders an outer deep-link-capable element, the shared row frame, and `ChatTicketItem loading`. Otherwise, it delegates to the loaded implementation.

The loading decision is deliberately a single switch: a ticket row cannot render a partially loaded summary beside an active drawer.

### `TicketRowLoaded`

`TicketRowLoaded` is the internal loaded branch. It:

- Determines whether the ticket is optimistic.
- Builds `ChatTicketItemData` from the supplied ticket.
- Creates the click handler that toggles the parent state and scrolls the row.
- Renders the summary tile and its associated detail drawer.

The row uses the summary tile's `onClick` rather than adding a collapsible trigger. This avoids nesting an interactive button inside another button and keeps the summary tile as the single click target.

### `ChatTicketItem`

`ChatTicketItem` supplies both visual forms used by the module:

- In loading mode, it renders the placeholder summary form.
- In loaded mode, it renders the compact ticket summary and invokes the row click handler.

The row supplies accessible expansion metadata through `aria-expanded` and `aria-controls`.

### `TicketDetailDrawer`

`TicketDetailDrawer` receives the complete ticket and action callbacks. The row only controls whether the drawer is mounted inside `CollapsibleContent`; the drawer owns the detailed ticket presentation and action controls.

## Data Flow

The parent supplies an `AnyTicket` record and interaction callbacks. The row maps selected ticket fields into the compact summary model, while the original ticket is passed unchanged to the detail drawer.

```mermaid
sequenceDiagram
    participant Parent as Ticket center parent
    participant Row as Tickets Ticket Row
    participant Tile as ChatTicketItem
    participant Drawer as TicketDetailDrawer
    Parent->>Row: Provide ticket, expanded state, and callbacks
    Row->>Row: Derive summary data and optimistic state
    Row->>Tile: Render summary tile
    Tile-->>Row: User clicks summary tile
    Row->>Parent: Call onToggle(ticket.id)
    Row->>Tile: Update aria-expanded state
    Row->>Drawer: Render detail content when expanded
    Drawer-->>Parent: Invoke message or status callback
    Parent-->>Row: Re-render with updated ticket state
```

## Summary Data Mapping

The loaded branch constructs a `ChatTicketItemData` value with the following behavior:

| Summary field | Source and behavior |
|---|---|
| `id` | `ticket.id` |
| `title` | `ticket.subject`, falling back to `(untitled)` |
| `ticketNumber` | The external identifier prefixed with `#` |
| `status` | `ticket.status`, falling back to `OPEN` |
| `statusLabel` | `ticket.pipeline_stage_label` when present, allowing the UI to show the HubSpot pipeline label while retaining the canonical status variant and icon behavior |
| `category` | `ticket.customer_company` when present |
| `timeAgo` | A relative representation of `ticket.hubspot_updated_at`, or no value when the timestamp is absent |
| `linkedTaskLabel` | The linked ClickUp task status converted to title case; `Linked work` is used when a linked task exists without a synchronized status |

This mapping keeps the compact tile useful before expansion: users can see the ticket identity, status, customer context, recent activity, and linked work without opening the drawer.

## Expansion Behavior

The `expanded` prop is controlled by the parent. The row passes `expanded && !optimistic` to `Collapsible`, so an optimistic placeholder cannot open a detail drawer before the real ticket identifier exists.

The summary tile receives:

- `onClick={handleClick}` for real tickets.
- No click handler for optimistic tickets.
- `aria-expanded={expanded && !optimistic}`.
- `aria-controls` pointing to `ticket-drawer-<ticket.id>`.

The drawer content is mounted with the matching identifier. The row frame applies a bottom border, omitting the border on the final row, while the outer element applies a sticky-header scroll offset.

## Scroll Coordination

Every summary-tile click calls `scrollElementIntoView`, including:

- First-click expansion.
- A repeated click on the currently selected row.
- Switching from one ticket to another.

The row stores its outer element in `rowRef`. Before scrolling, the handler checks for an expanded ticket drawer whose identifier begins with `ticket-drawer-`. If that drawer is above the clicked row, its height is subtracted from the scroll target. This compensates for the simultaneous collapse of the previous drawer and prevents the clicked row from landing below the intended viewport position.

```mermaid
flowchart TD
    Click["User clicks ticket summary"] --> Toggle["Call parent onToggle"]
    Toggle --> Find["Find expanded ticket drawer"]
    Find --> Decision{{"Drawer above clicked row?"}}
    Decision -->|"No"| Raw["Use raw scroll target"]
    Decision -->|"Yes"| Adjust["Subtract collapsing drawer height"]
    Raw --> Scroll["Scroll clicked row into view"]
    Adjust --> Scroll
    Scroll --> Final["Clicked row aligns under sticky header"]
```

Drawers below the clicked row do not affect the clicked row's final position when they collapse, so their height is not subtracted.

## Loading States

The loading branch preserves the same structural frame as a loaded row:

1. An outer element receives the optional DOM `id`.
2. `loadingItemProps` forwards list markers and loading metadata.
3. The frame applies the row border classes.
4. `ChatTicketItem loading` renders the placeholder.

No `Collapsible` or `TicketDetailDrawer` is rendered during loading. This prevents action controls from appearing before the ticket record is ready and avoids exposing an incomplete deep-link target.

The `data-${string}` index signature allows list-level markers, such as `data-loading-item`, to pass through both the loading and loaded forms. In the loaded branch, those markers are forwarded to the row outer element as well.

## Optimistic Tickets

`isOptimistic(ticket)` identifies a ticket whose server-backed identity is not yet available. Optimistic tickets still receive a summary tile, but the row changes interaction behavior:

- The tile has no click handler.
- The collapsible is forced closed.
- No detail drawer is actionable.
- The summary can still display the temporary ticket information supplied by the ticket model.

This prevents action targets from being built from an undefined or provisional external identifier while a ticket creation or update is settling.

## Action And State Boundaries

The row accepts the following action callbacks and passes them to the detail drawer:

- `onSendMessage` for replies or messages associated with the ticket.
- `onClose` for closing the ticket.
- `onReopen` for reopening the ticket.
- `onActionCollapsed` after a successful close or reopen, allowing the parent to collapse stale drawer content after the status changes.

The `busy` and `supportSystemDown` flags are also passed through unchanged. The row does not interpret these flags; it delegates their presentation and action gating to `TicketDetailDrawer`.

## Public Props

### `TicketRowLoadedProps`

| Property | Type | Purpose |
|---|---|---|
| `ticket` | `AnyTicket` | Ticket data used for both summary and detail views |
| `expanded` | `boolean` | Parent-controlled expansion state |
| `onToggle` | `(ticketId: string) => void` | Requests a change to the selected ticket |
| `busy` | `boolean` | Indicates that a ticket action is in progress |
| `supportSystemDown` | `boolean` | Indicates that the support system is unavailable |
| `onSendMessage` | `TicketDetailDrawerProps['onSendMessage']` | Message callback forwarded to the drawer |
| `onClose` | `TicketDetailDrawerProps['onClose']` | Close callback forwarded to the drawer |
| `onReopen` | `TicketDetailDrawerProps['onReopen']` | Reopen callback forwarded to the drawer |
| `onActionCollapsed` | `TicketDetailDrawerProps['onActionCollapsed']` | Parent notification after close or reopen succeeds |
| `id` | `string`, optional | DOM identifier for deep-linking or scroll targeting |
| `loading` | `false`, optional | Discriminant for the loaded form |

### `TicketRowLoadingProps`

| Property | Type | Purpose |
|---|---|---|
| `loading` | `true` | Selects the loading form |
| `id` | `string`, optional | DOM identifier retained on the loading row |

### `TicketRowProps`

`TicketRowProps` is the union of the loaded and loading contracts, extended with arbitrary `data-*` attributes. This supports list instrumentation and loading sentinels without adding a separate instrumentation API.

## Accessibility And Deep Linking

The row supports accessible expansion semantics through the summary tile's `aria-expanded` and `aria-controls` attributes. The control identifier follows the stable pattern `ticket-drawer-<ticket.id>`.

The optional outer `id` is intended for parent-provided deep-link targets, such as a value derived from a ticket external identifier. The outer element always includes the `scroll-mt-24` class so hash navigation accounts for a sticky header. The row does not create the deep-link identifier itself; callers decide whether to provide one.

## Integration Guidance

When integrating the module into a ticket list or center:

1. Keep the expanded ticket identifier in the parent.
2. Pass `expanded` based on the parent-selected ticket.
3. Implement `onToggle` so selecting a ticket updates that parent state.
4. Pass the ticket action callbacks expected by the detail drawer.
5. Use `loading` or an enclosing loading scope while ticket data is being read.
6. Provide a stable `id` when the surrounding experience supports deep links.
7. Forward list-level `data-*` markers when virtualized or instrumented list behavior requires them.

Avoid wrapping the summary tile in another collapsible trigger or button. The row already uses the tile's click contract and manages the expansion metadata.

## Interaction And Process Summary

```mermaid
flowchart LR
    Input["Ticket row props"] --> Loading{{"Loading scope or loading prop?"}}
    Loading -->|"Yes"| Placeholder["Render loading frame"]
    Loading -->|"No"| Optimistic{{"Optimistic ticket?"}}
    Optimistic -->|"Yes"| Static["Render non-actionable summary"]
    Optimistic -->|"No"| Interactive["Render clickable summary"]
    Interactive --> Expand["Toggle parent expansion"]
    Expand --> DrawerCheck{{"Expanded after parent update?"}}
    DrawerCheck -->|"Yes"| Detail["Render ticket detail drawer"]
    DrawerCheck -->|"No"| SummaryOnly["Keep summary tile only"]
    Interactive --> Viewport["Adjust scroll for collapsing drawer"]
```

## Testing Considerations

Tests for this module should verify behavior rather than implementation details:

- The loading form appears when either loading signal is active.
- Loading rows do not render detail content.
- Ticket subjects, identifiers, statuses, pipeline labels, customer names, timestamps, and linked-work labels map correctly.
- Optimistic tickets are not clickable and do not expose an active drawer.
- A normal click calls `onToggle` with the ticket identifier.
- Expansion accessibility attributes reference the expected drawer identifier.
- The row scrolls on every click and compensates when a drawer above it is collapsing.
- Close and reopen callbacks reach the detail drawer.
- `data-*` markers and optional DOM identifiers are preserved in both branches.

## Maintenance Notes

The most important coupling points are the shared data contracts and DOM identifier conventions:

- Changes to `ChatTicketItemData` mapping can alter what users see before expansion.
- Changes to `TicketDetailDrawerProps` must be reflected in the row's callback types and forwarding logic.
- Changes to the `ticket-drawer-` identifier prefix must be made consistently in `aria-controls`, `CollapsibleContent`, and the scroll adjustment query.
- Changes to optimistic-ticket detection must preserve the rule that provisional tickets cannot open action-bearing detail content.

The module is therefore best maintained as a composition boundary: keep ticket-list state in the parent, keep detailed ticket behavior in `TicketDetailDrawer`, and keep the row focused on summary presentation, expansion wiring, loading parity, and viewport positioning.

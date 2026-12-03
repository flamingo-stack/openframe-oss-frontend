# Tickets Help Center Card

The Tickets Help Center Card module renders one ticket row in the Help Center list. It provides a shared summary presentation for loading and loaded tickets, exposes an expandable detail drawer for persisted tickets, and coordinates row behavior with live unread-reply state, optimistic ticket state, ticket actions, and deep-link scrolling.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is used by this repository's `apps/web` application. The source file is [help-center-card.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/tickets/help-center-card.tsx).

## Purpose And Scope

The Tickets Help Center Card is the row-level presentation and interaction boundary for a ticket list. It is responsible for:

- Rendering a loading skeleton when the ticket is unavailable or the surrounding loading scope is active.
- Formatting a ticket subject, update time, external identifier, pipeline stage, preview, and body fallback.
- Displaying workflow status, unread-reply count, and priority badges.
- Preventing optimistic tickets from opening a drawer before their server identity is available.
- Toggling the ticket detail drawer through the summary row button.
- Scrolling an expanded row below the sticky header after React has committed the drawer.
- Passing ticket actions and persisted reply-error state to `TicketDetailDrawer`.
- Preserving list-level loading markers and optional DOM identifiers on the row root.

The module does not fetch ticket data itself, own unread state, or implement the ticket detail experience. Those concerns are supplied through props and the optional ticket-live provider.

## Architecture Overview

The card has two rendering modes and one expansion path. The public `HelpCenterCard` function selects loading or loaded rendering, while `HelpCenterCardLoaded` owns the loaded-row behavior.

```mermaid
flowchart TD
    Parent["Help Center List"] --> Card["Help Center Card"]
    Card --> Scope["Loading Scope"]
    Scope --> Skeleton["Help Center Card Skeleton"]
    Card --> Loaded["Loaded Card"]
    Loaded --> Summary["Summary Button"]
    Summary --> Content["Shared Card Row Content"]
    Loaded --> Live["Optional Ticket Live Provider"]
    Live --> Badges["Unread Badge"]
    Loaded --> Detail["Ticket Detail Drawer"]
    Detail --> Timeline["Ticket Timeline and Composer"]
    Detail --> Actions["Close and Reopen Actions"]
```

### Runtime Ownership

| Concern | Owner | Role In This Module |
| --- | --- | --- |
| Ticket selection and expanded identifiers | Parent list | Supplies `expanded`, `onToggle`, and row `id`. |
| Loading state | Loading scope and parent list | Determines whether the skeleton is rendered. |
| Ticket display data | `AnyTicket` | Supplies subject, status, priority, timestamps, identifiers, and text. |
| Unread replies | Optional ticket-live provider | Supplies the summary map keyed by external ticket identifier. |
| Ticket actions | Parent list and drawer | Supplies send, close, reopen, and collapse callbacks. |
| Ticket detail UI | `TicketDetailDrawer` | Renders the expanded ticket interaction surface. |
| Scrolling | Shared scroll utility | Moves the expanded row below sticky navigation. |

## Component Structure

### `HelpCenterCard`

`HelpCenterCard` is the public discriminated rendering entry point. It accepts either a loaded-ticket prop shape or a loading prop shape.

It calls `useLoadingScope()` and renders `HelpCenterCardSkeleton` when either of these conditions is true:

- The card is inside an active loading scope.
- The caller passes `ticket={null}`.

Otherwise it renders `HelpCenterCardLoaded` with the supplied props.

This keeps loading behavior local to each row. The parent list can use the same component for real rows and list placeholders without selecting a separate component type.

### `HelpCenterCardSkeleton`

The skeleton preserves the row's outer box and summary padding while replacing content with the loading form of `DevCardRowContent`.

Its behavior is intentionally small:

- Applies the shared row border class.
- Preserves the optional DOM `id`.
- Forwards `data-*` loading markers through `loadingItemProps`.
- Sets `aria-hidden` because the placeholder is not meaningful content.
- Renders empty title, subtitle, and description slots with no right-side badges.

The loading layout uses the same `HELP_CENTER_ROW_CLASS` and `HELP_CENTER_SUMMARY_PAD_CLASS` as the loaded row, preventing layout shifts between loading and loaded states.

### `HelpCenterCardLoaded`

The loaded implementation derives display values, computes expandability, reads live unread state, and renders the summary and optional drawer.

The outer row is a `div` with:

- The caller-provided `id`.
- `scrollMarginTop` set to `STICKY_HEADER_OFFSET_PX`.
- `aria-busy` while the ticket is optimistic.
- Reduced opacity while the ticket is optimistic.
- Forwarded list loading markers.

The summary is a sibling button, not a parent of the drawer. This is a deliberate interaction boundary: controls inside the drawer cannot accidentally trigger the summary row's toggle handler through event bubbling.

## Display Data And Badge Rules

The loaded card normalizes and formats ticket fields before passing them to `DevCardRowContent`.

### Summary Values

| Display value | Derivation | Fallback or behavior |
| --- | --- | --- |
| Title | Trimmed `ticket.subject` | `(untitled)` for missing or blank subjects. |
| Relative update | `formatRelativeTime(ticket.hubspot_updated_at)` | `recently` when no update timestamp exists. |
| Subtitle | `UPDATED`, relative time, external identifier, and optional pipeline stage label | Uses `#—` when the external identifier is absent. |
| Description | `ticket.preview` or `ticket.body` | Empty string when both are absent. `DevCardRowContent` displays `No description provided`. |
| Workflow status | Uppercase `ticket.status` | `OPEN` when status is absent. |
| Priority | Uppercase `ticket.priority` | No priority badge when absent or empty. |

The preview uses the nullish fallback operator, so an explicitly empty preview is preserved rather than replaced by the body. The title uses a trimmed empty-string fallback so legacy or partial rows never produce a blank heading.

### Status Badge

The workflow status is mapped through `getStatusColorScheme`. This keeps ticket workflow state presentation aligned with the shared agent-status color vocabulary.

### Unread Badge

The card reads `unreadByTicket` from `useOptionalTicketLive()` using `ticket.external_id` as the key. Missing provider state, missing external identifiers, and zero counts all resolve to no unread badge.

The provider is responsible for masking the currently open ticket and clearing counts when a ticket is marked read. The card therefore does not maintain duplicate unread state.

When the count is positive, the card renders a warning badge with text such as `3 NEW` and marks it `data-loading-optional`, allowing the loading system to treat it as optional content.

### Priority Badge

Priority uses the local `mapPriorityScheme` function rather than the workflow status color helper:

| Priority | Badge color scheme |
| --- | --- |
| `HIGH` or `URGENT` | `error` |
| `MEDIUM` | `warning` |
| `LOW` or unknown value | `default` |

Keeping this mapping local prevents severity from being confused with workflow status. For example, an `OPEN` ticket can still have a high priority without causing the status badge to be rendered as an error.

## Expansion And Interaction Flow

A loaded ticket is expandable when `isOptimistic(ticket)` returns false. Optimistic tickets remain visible as disabled rows because they do not yet have a stable external identifier for engagement queries or action targets.

The expansion state is derived as:

- `isExpandable = !optimistic`
- `isExpanded = expanded && isExpandable`

The summary button has the following accessibility behavior:

- `aria-expanded` is provided only for expandable tickets.
- `aria-controls` points to `help-center-drawer-<ticket.id>` only while expanded.
- The button is disabled for optimistic tickets.
- The click handler is omitted for optimistic tickets.

```mermaid
sequenceDiagram
    participant User as User
    participant Row as Help Center Card
    participant Parent as Help Center List
    participant React as React Commit
    participant Scroll as Scroll Utility
    participant Drawer as Ticket Detail Drawer

    User->>Row: Select summary button
    Row->>Parent: onToggle(ticket.id)
    Parent->>React: Update expanded row state
    React->>Row: Commit expanded drawer
    Row->>Scroll: Scroll row below sticky header
    Scroll-->>Row: Recompute target during animation
    Row->>Drawer: Render ticket actions and engagement UI
```

### Deferred Scroll Behavior

Scrolling is intentionally performed in an effect keyed by `isExpanded`, not directly in the click handler. The click handler executes before React commits the drawer, so the page may not yet have enough height for a correct target position.

When expansion becomes true, the card:

1. Schedules one leading `requestAnimationFrame`.
2. Calls `scrollElementIntoView` after the drawer has committed.
3. Supplies `STICKY_HEADER_OFFSET_PX` as the header offset.
4. Lets the shared utility recompute the target as the page grows.
5. Cancels the scheduled frame if the row collapses or unmounts.

The row also sets `scrollMarginTop` to the same offset. Together, the explicit helper option and CSS scroll margin keep the row below sticky chrome during deep-link and expansion flows.

## Drawer Contract

When `isExpanded` is true, the card renders a sibling `div` whose identifier is `help-center-drawer-<ticket.id>`. It passes the following values to `TicketDetailDrawer`:

- The complete `ticket` object.
- `busy` for action or submission state.
- `supportSystemDown` for degraded backend behavior.
- `onSendMessage` for replies.
- `onClose` and `onReopen` for ticket lifecycle actions.
- `onActionCollapsed` for action-area collapse behavior.
- `replyError` for a persisted reply failure.
- `onClearReplyError` for dismissing that failure state.

The card does not interpret drawer action results. The parent list remains the owner of action orchestration and persisted error lookup, while the drawer remains the owner of detail rendering.

## Deep Linking And Layout Stability

The parent list can assign a row identifier such as `ticket-<external_id>`. That identifier enables hash-based navigation from a chat card or another ticket reference. The card does not construct the parent identifier; it only applies the supplied `id` to the outer row.

The layout contract is stable across states:

- Loaded and loading rows share the same border and padding classes.
- Optional badges are marked separately from the required status badge.
- Optimistic rows retain their position while awaiting the server ticket identity.
- Expansion occurs below the summary button rather than replacing the summary.
- Sticky-header spacing is applied at the row level.

## Dependencies

The module consumes the following library-provided pieces:

| Dependency | Purpose |
| --- | --- |
| `cn` | Composes the summary content class. |
| `formatRelativeTime` | Formats the last ticket update for the subtitle. |
| `STICKY_HEADER_OFFSET_PX` | Defines the shared sticky-header clearance. |
| `scrollElementIntoView` | Performs cancellation-resistant row scrolling. |
| `getStatusColorScheme` | Maps workflow status to a status badge color. |
| `DevCardRowContent` | Provides the shared loaded and skeleton row presentation. |
| `StatusBadge` | Renders status, unread, and priority badges. |
| `Button` | Supplies the accessible summary toggle control. |
| `loadingItemProps` and `useLoadingScope` | Integrate row loading markers and loading scopes. |
| `TicketDetailDrawer` | Provides the expanded ticket timeline, composer, and actions. |
| `useOptionalTicketLive` | Reads live unread-reply summaries when a provider is present. |
| `AnyTicket` and `isOptimistic` | Define ticket input data and optimistic-row detection. |

The component is delivered through `@flamingo-stack/openframe-frontend-core`, which this application consumes from the pinned package preview version `0.0.977`. The source implementation and its dependency definitions live in the OpenFrame OSS Library repository.

## Props Reference

### `HelpCenterCardLoadingProps`

| Prop | Type | Description |
| --- | --- | --- |
| `ticket` | `null` | Selects loading rendering. |
| `id` | `string` optional | DOM identifier for the row. |
| `data-*` | `unknown` | List loading markers forwarded to the row root. |

### `HelpCenterCardLoadedProps`

| Prop | Type | Description |
| --- | --- | --- |
| `ticket` | `AnyTicket` | Ticket data to summarize and pass to the drawer. |
| `expanded` | `boolean` | Parent-controlled expansion state. |
| `onToggle` | `(id: string) => void` | Called with the ticket's internal identifier when the summary is selected. |
| `busy` | `boolean` | Indicates that a drawer action is in progress. |
| `supportSystemDown` | `boolean` | Indicates that the support system is unavailable. |
| `onSendMessage` | `TicketDetailDrawerProps['onSendMessage']` | Sends a ticket reply. |
| `onClose` | `TicketDetailDrawerProps['onClose']` | Closes the ticket. |
| `onReopen` | `TicketDetailDrawerProps['onReopen']` | Reopens the ticket. |
| `onActionCollapsed` | `() => void` | Handles collapse of the drawer action area. |
| `replyError` | `TicketDetailDrawerProps['replyError']` optional | Persisted reply failure forwarded to the drawer. |
| `onClearReplyError` | `TicketDetailDrawerProps['onClearReplyError']` optional | Clears the persisted reply failure. |
| `id` | `string` optional | DOM identifier applied to the outer row. |
| `data-*` | `unknown` | List loading markers forwarded to the row root. |

`HelpCenterCardProps` is the union of these two prop shapes. The `ticket` field acts as the rendering discriminator: `null` selects the loading form, while an `AnyTicket` selects the loaded form.

## State Model

```mermaid
stateDiagram-v2
    [*] --> Loading
    Loading --> Loaded: ticket available and scope idle
    Loaded --> Optimistic: ticket is optimistic
    Loaded --> Collapsed: ticket persisted and not expanded
    Optimistic --> Loaded: server identity arrives
    Optimistic --> Optimistic: summary remains disabled
    Collapsed --> Expanded: parent sets expanded true
    Expanded --> Collapsed: parent sets expanded false
    Expanded --> Expanded: drawer action updates independently
    Loaded --> Loading: loading scope becomes active
```

The card is controlled by its parent for expansion and action lifecycle state. Its local state is limited to references and effect scheduling; it does not store whether a ticket is open, unread, or busy.

## Accessibility And Interaction Guarantees

The implementation provides several accessibility and interaction guarantees:

- Loading placeholders are hidden from assistive technology with `aria-hidden`.
- Optimistic rows expose `aria-busy` while server data is incomplete.
- Expandable summary buttons expose their expansion state and controlled drawer identifier.
- Optimistic rows are disabled rather than offering an action that cannot yet succeed.
- The drawer is not nested inside the summary button, so text inputs, attachment controls, and action buttons do not activate row toggling.
- Stable loading markers and row identifiers remain on the outer element across rendering modes.

## Operational Considerations

### Optimistic Tickets

An optimistic ticket is displayable but intentionally non-interactive. It may not have a usable external identifier, so opening the drawer would create an invalid engagement lookup or undefined action target. Once the real ticket identity arrives, the parent can render the same row as expandable.

### Missing Or Partial Data

The card is designed for partial server rows. It supplies safe display fallbacks for subject, update time, external identifier, status, description, and priority. This avoids blank headings and malformed summary text while preserving the row's ability to update when complete data arrives.

### Live Provider Optionality

The ticket-live provider is optional. The card remains fully usable without it, rendering no unread badge when the provider or ticket-specific count is unavailable. This makes the row suitable for contexts that do not establish live ticket subscriptions.

### Source And Versioning

The implementation documented here is assembled from the OpenFrame OSS Library rather than defined locally in this application. Changes to the source component should therefore be reviewed against the library artifact version consumed by the application and verified for compatibility with the local ticket list and drawer contracts.

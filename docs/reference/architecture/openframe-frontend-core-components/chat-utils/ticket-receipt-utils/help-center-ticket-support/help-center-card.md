# Help Center Card

The Help Center Card module renders one ticket row in the Help Center list. It provides a compact summary, status and priority metadata, unread-reply indication, loading behavior, deep-link support, and an expandable ticket drawer for conversation and ticket actions.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. Its implementation is available in the [Help Center Card source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/tickets/help-center-card.tsx).

## Purpose and Scope

Help Center Card is the row-level presentation and interaction boundary for a ticket list. It deliberately separates the clickable summary from the expanded drawer:

- The summary is a card-style button that toggles expansion.
- The drawer is rendered as a sibling of the button, so interactions inside the drawer do not accidentally toggle the row.
- Loading rows use the same component entry point as loaded rows and render a shared skeleton.
- Optimistic tickets remain visible while pending, but cannot be expanded until a real external identifier is available.
- Expanded rows scroll into view below the sticky header after the drawer has committed to the page.

The component does not own ticket-list state, mutations, or live-event aggregation. Those responsibilities are supplied through props and the optional ticket-live provider.

## Module Architecture

```mermaid
flowchart TD
    ParentList["Help Center List"] --> CardEntry["Help Center Card"]
    CardEntry --> LoadingScope["Loading Scope"]
    CardEntry --> LoadedBranch["Loaded Card"]
    LoadingScope --> Skeleton["Help Center Card Skeleton"]
    LoadedBranch --> SummaryButton["Summary Button"]
    SummaryButton --> RowContent["Dev Card Row Content"]
    LoadedBranch --> DrawerBoundary["Expanded Drawer Boundary"]
    DrawerBoundary --> TicketDrawer["Ticket Detail Drawer"]
    LoadedBranch --> LiveProvider["Optional Ticket Live Provider"]
    LoadedBranch --> ScrollHelper["Scroll Into View Helper"]
    RowContent --> StatusBadge["Status Badge"]
```

### Responsibilities by Layer

| Layer | Responsibility |
| --- | --- |
| Help Center Card | Chooses the loading or loaded branch and coordinates row-level interaction. |
| Help Center Card Skeleton | Renders the row shell and a loading version of the shared summary content. |
| Loaded Card | Derives display values, renders the summary, handles expansion, and forwards drawer actions. |
| Summary Button | Provides the accessible toggle target for an expandable ticket. |
| Dev Card Row Content | Supplies the shared title, subtitle, description, and badge layout. |
| Ticket Detail Drawer | Hosts ticket conversation, composer, timeline, and close or reopen actions. |
| Optional Ticket Live Provider | Supplies unread reply counts keyed by external ticket identifier. |
| Shared Utilities | Format dates, map status colors, compose classes, and perform sticky-header-aware scrolling. |

## Component Contract

### Help Center Card Props

`HelpCenterCardProps` is a discriminated union. A loading row has `ticket: null`; a loaded row has an `AnyTicket` and the interaction callbacks required by the drawer.

#### Loading Props

| Property | Type | Description |
| --- | --- | --- |
| `ticket` | `null` | Selects the loading branch. |
| `id` | `string`, optional | DOM identifier for the row. |
| `data-*` | `unknown` | Loading-list markers forwarded to the root element, such as `data-loading-item`. |

#### Loaded Props

| Property | Type | Description |
| --- | --- | --- |
| `ticket` | `AnyTicket` | Ticket data used to derive the summary and drawer content. |
| `expanded` | `boolean` | Parent-controlled expansion state. |
| `onToggle` | `(id: string) => void` | Called with the ticket's internal `id` when the summary is activated. |
| `busy` | `boolean` | Indicates that a drawer action is in progress. |
| `supportSystemDown` | `boolean` | Communicates support-system availability to the drawer. |
| `onSendMessage` | `TicketDetailDrawerProps['onSendMessage']` | Sends a reply through the drawer. |
| `onClose` | `TicketDetailDrawerProps['onClose']` | Closes the ticket. |
| `onReopen` | `TicketDetailDrawerProps['onReopen']` | Reopens the ticket. |
| `onActionCollapsed` | `() => void` | Reports that an action area in the drawer has collapsed. |
| `replyError` | `TicketDetailDrawerProps['replyError']`, optional | Persisted reply-failure information forwarded to the drawer. |
| `onClearReplyError` | `TicketDetailDrawerProps['onClearReplyError']`, optional | Clears the persisted reply-failure state. |
| `id` | `string`, optional | DOM identifier, typically assigned by the parent for deep linking. |
| `data-*` | `unknown` | Loading-list markers forwarded to the row root. |

The parent owns `expanded`. Help Center Card reports the requested toggle through `onToggle` rather than maintaining expansion state locally.

## Rendering Modes

### Loading Mode

The component enters loading mode when either condition is true:

1. `useLoadingScope()` reports that the component is inside a loading scope.
2. The caller passes `ticket: null`.

The skeleton preserves the row's border and padding, forwards the row identifier and loading markers, and renders `DevCardRowContent` with its `loading` flag. The skeleton is marked `aria-hidden` because it is presentational content while the real ticket is being read.

```mermaid
flowchart TD
    Start["Render Help Center Card"] --> ScopeCheck{{"Loading Scope Active?"}}
    ScopeCheck -->|"Yes"| Skeleton["Render Skeleton"]
    ScopeCheck -->|"No"| TicketCheck{{"Ticket Is Null?"}}
    TicketCheck -->|"Yes"| Skeleton
    TicketCheck -->|"No"| Loaded["Render Loaded Card"]
```

### Loaded Mode

The loaded branch computes display values before rendering:

- `rawStatus` defaults to `OPEN` and is uppercased.
- `priority` defaults to an empty string and is uppercased.
- `relativeUpdated` uses the formatted `hubspot_updated_at` value, or `recently` when no timestamp is available.
- An empty or whitespace-only subject becomes `(untitled)`.
- The subtitle contains the update time, external identifier, and optional pipeline-stage label.
- The description prefers `preview` and falls back to `body`, then an empty string.

The summary always displays the workflow status badge. It displays the unread badge only when there are unread replies and displays the priority badge only when a priority is present.

## Ticket Summary and Badge Mapping

### Summary Content

The summary is rendered through `DevCardRowContent` with these values:

| Display field | Source and fallback |
| --- | --- |
| Title | Trimmed `ticket.subject`, or `(untitled)`. |
| Subtitle | `UPDATED`, relative update time, external ticket number, and optional pipeline stage. |
| Description | `ticket.preview`, then `ticket.body`, then an empty value. |
| Empty description | `No description provided`. |
| Right badges | Unread count, workflow status, and optional priority. |

### Status Colors

Workflow status colors are delegated to `getStatusColorScheme`. Priority colors use a separate local mapping because workflow state and severity are different concepts:

| Priority | Badge scheme |
| --- | --- |
| `HIGH` or `URGENT` | `error` |
| `MEDIUM` | `warning` |
| `LOW` or unknown | `default` |

The separation prevents a status such as `OPEN` from being interpreted as a priority and keeps severity-specific presentation local to this component.

## Expansion and Drawer Interaction

The row's summary is a `Button` with `type="button"` and the card variant. For a normal ticket:

- Clicking the summary calls `onToggle(ticket.id)`.
- `aria-expanded` reflects the effective expanded state.
- `aria-controls` points to `help-center-drawer-<ticket.id>` only while the drawer is expanded.
- The drawer is rendered after the button as a sibling element.

This sibling arrangement is intentional. The composer, attachment controls, close dialog, and other drawer controls are not descendants of the toggle button, so their clicks do not bubble into the summary's toggle handler.

```mermaid
sequenceDiagram
    participant User
    participant Summary as Summary Button
    participant Parent as Parent List
    participant Card as Help Center Card
    participant Drawer as Ticket Detail Drawer

    User->>Summary: Activate summary
    Summary->>Card: Invoke onToggle(ticket.id)
    Card->>Parent: Request expansion change
    Parent-->>Card: Render expanded=true
    Card->>Drawer: Render drawer as sibling
    Card->>Card: Schedule sticky-header-aware scroll
    User->>Drawer: Use composer or ticket action
    Drawer->>Parent: Invoke supplied action callback
```

### Optimistic Tickets

`isOptimistic(ticket)` identifies a temporary ticket created before the real external identifier is available. For these rows:

- The row is rendered with reduced opacity.
- `aria-busy` is set to `true`.
- The summary button is disabled.
- No `aria-expanded` or `aria-controls` value is supplied.
- The drawer cannot render.
- Unread replies are not read from the live provider.

This avoids attempting drawer queries or action targets with incomplete ticket identity data.

## Scrolling and Deep Links

The loaded row stores its outer element in `rowRef`. When the effective expanded state changes to true, an effect schedules one leading `requestAnimationFrame` and then calls `scrollElementIntoView` with `STICKY_HEADER_OFFSET_PX` as the header offset.

This timing ensures that the drawer has committed and increased the page height before the first measurement. The shared scrolling helper owns the cancellation-resistant animation and recalculates the target as the page grows. The scheduled frame is cancelled during cleanup when the row collapses or unmounts.

The parent can assign an `id`, commonly in the form `ticket-<external_id>`, to support URL-based navigation. The same offset is also applied through `scrollMarginTop`, so a deep-linked row lands beneath the sticky interface chrome.

```mermaid
flowchart TD
    Expand["Effective Expanded State Becomes True"] --> Frame["Schedule Leading Animation Frame"]
    Frame --> Commit["Drawer Height Is Committed"]
    Commit --> Scroll["Call Scroll Helper With Header Offset"]
    Scroll --> Track["Track Row While Page Grows"]
    Collapse["Collapse or Unmount"] --> Cancel["Cancel Scheduled Frame or Motion"]
```

## Live Unread Reply Handling

The component calls `useOptionalTicketLive()` and reads from the provider's `unreadByTicket` summary map. The unread count is zero when:

- The ticket is optimistic.
- The ticket has no `external_id`.
- No live provider is present.
- The provider has no entry for the external identifier.

The provider is responsible for masking the currently open ticket and clearing a count after it is marked read. Help Center Card therefore has no local unread state and only renders the provider's current summary.

## Data and Dependency Flow

```mermaid
flowchart LR
    Ticket["Any Ticket"] --> Derive["Derive Summary Fields"]
    Derive --> Content["Dev Card Row Content"]
    Ticket --> Status["Workflow Status"]
    Status --> StatusColor["Status Color Scheme"]
    Ticket --> Priority["Priority"]
    Priority --> PriorityColor["Local Priority Mapping"]
    Ticket --> ExternalId["External Identifier"]
    ExternalId --> Live["Optional Ticket Live Provider"]
    Live --> Unread["Unread Badge"]
    ParentActions["Parent Action Callbacks"] --> Drawer["Ticket Detail Drawer"]
    Content --> Summary["Summary Button"]
    Summary --> Drawer
```

### Direct Dependencies

| Dependency | Role in Help Center Card |
| --- | --- |
| `cn` | Combines the summary span's classes. |
| `formatRelativeTime` | Produces the human-readable update time. |
| `STICKY_HEADER_OFFSET_PX` | Keeps expanded and deep-linked rows below sticky chrome. |
| `scrollElementIntoView` | Performs the post-expansion scroll. |
| `getStatusColorScheme` | Maps workflow status to a status badge color. |
| `DevCardRowContent` | Renders shared summary content and its loading state. |
| `StatusBadge` | Renders unread, status, and priority badges. |
| `Button` | Provides the accessible card toggle. |
| `loadingItemProps` and `useLoadingScope` | Preserve loading markers and select the skeleton path. |
| `TicketDetailDrawer` | Provides the expanded ticket interaction surface. |
| `useOptionalTicketLive` | Supplies live unread counts when available. |
| `AnyTicket` and `isOptimistic` | Define ticket input shape and pending-ticket behavior. |

## Accessibility and Semantics

- The interactive summary uses a button rather than a clickable generic container.
- The button exposes expansion state with `aria-expanded` only for expandable tickets.
- The expanded content receives a stable `id` and is referenced by `aria-controls` while visible.
- Optimistic rows are disabled because their actions are not yet valid.
- Skeleton rows are hidden from assistive technology with `aria-hidden`.
- Optimistic rows expose their pending state with `aria-busy`.
- The row's `scrollMarginTop` supports navigation without hiding the ticket beneath the sticky header.

## State Model

```mermaid
stateDiagram-v2
    [*] --> Loading
    Loading --> LoadedCollapsed: Ticket data available
    LoadedCollapsed --> LoadedExpanded: Summary activated
    LoadedExpanded --> LoadedCollapsed: Summary activated
    LoadedCollapsed --> Optimistic: Temporary ticket received
    Optimistic --> LoadedCollapsed: Real ticket identity available
    LoadedExpanded --> [*]: Row unmounted
    LoadedCollapsed --> [*]: Row unmounted
    Loading --> [*]: Row unmounted
    Optimistic --> [*]: Row unmounted
```

The state diagram describes presentation states. Expansion is controlled externally through `expanded`; the component derives `isExpanded` by combining that prop with the ticket's optimistic status.

## Integration Guidance

### Parent Responsibilities

A list or parent controller should:

1. Supply either `ticket: null` for a loading row or a complete `AnyTicket` for a loaded row.
2. Own the expanded ticket state and implement `onToggle`.
3. Provide the drawer's send, close, reopen, and collapse callbacks.
4. Forward persisted reply errors and their clearing callback when reply failures must survive list rerenders.
5. Assign a stable row `id` when hash-based or ticket-based deep linking is required.
6. Forward loading markers through `data-*` props.

### Drawer Responsibilities

The drawer receives the ticket and action callbacks from Help Center Card. It is the appropriate place for ticket timeline rendering, message composition, attachments, close or reopen controls, support-system availability messaging, and reply-error presentation.

### Loading Responsibilities

The parent should not select a separate card component for loading. Passing `ticket: null` or rendering inside the loading scope lets Help Center Card keep the row geometry and loading markers consistent with the loaded presentation.

## Operational Considerations

- A blank legacy subject is normalized to `(untitled)` rather than producing an empty heading.
- Missing update timestamps are presented as `recently`.
- Missing preview and body content is represented by `No description provided` through the shared row content primitive.
- Missing priorities do not create an empty priority badge.
- Missing live-provider data is safe and produces no unread badge.
- The scroll effect is tied to effective expansion rather than the click callback, avoiding measurements before React commits the drawer.
- The component is client-side because it uses React hooks, browser scrolling APIs, and interactive event handlers.

## Source Reference

Implementation source: [openframe-frontend-core Help Center Card](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/tickets/help-center-card.tsx).

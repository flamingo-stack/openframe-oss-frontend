# Help Center List

The Help Center List module provides the authenticated ticket-management surface for OpenFrame. It renders the Help Center page chrome, ticket creation form, searchable and status-filtered ticket list, pagination, ticket drawers, optimistic mutation feedback, and deep-link behavior for opening or scrolling to a specific ticket.

The module is implemented by the `HelpCenterList` component from the `@flamingo-stack/openframe-frontend-core` artifact. In this application, it is mounted by the OpenFrame tickets page. The same component can also be embedded inside a host-provided page shell.

[View the source implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/tickets/help-center-list.tsx)

## Purpose And Scope

Help Center List coordinates the complete customer ticket workflow without owning the lower-level ticket-card or ticket-form implementations. Its responsibilities are to:

- Establish the page-level Help Center layout through `DevSectionPage`.
- Resolve the viewer identity before deciding whether ticket data may be fetched.
- Render a loading layout that matches the authenticated page structure.
- Require authentication before showing ticket creation or ticket data.
- Read search, status, page, and ticket-opening state from URL parameters.
- Fetch the current customer's tickets through `useTicketsList`.
- Delegate ticket mutations to `useTicketActions`.
- Keep newly submitted tickets as local optimistic placeholders.
- Render ticket rows through `HelpCenterCard`.
- Keep one expanded ticket drawer at a time.
- Synchronize drawer state with a shareable `?ticket=` URL parameter.
- Support row scrolling from a `#ticket-<external_id>` hash.
- Render loading, empty, filtered-empty, error, and populated states.
- Delegate page navigation to `UnifiedPagination`.

The module is a composition and orchestration layer. Ticket fetching, mutations, row presentation, and form validation remain in their respective hooks and child components.

## Component Architecture

```mermaid
flowchart TD
    Host["Tickets Page Or Embed Host"] --> List["HelpCenterList"]
    List --> Identity["useChatIdentity"]
    List --> Page["DevSectionPage"]
    Page --> Form["HelpCenterCreateForm"]
    Page --> Viewer["HelpCenterListForViewer"]
    Viewer --> Gate{"Authenticated With Email?"}
    Gate -->|"No"| SignIn["Sign In EmptyState"]
    Gate -->|"Loading"| Loading["Authenticated Layout Skeleton"]
    Gate -->|"Yes"| Authed["HelpCenterListAuthed"]
    Authed --> Tickets["useTicketsList"]
    Authed --> Actions["useTicketActions"]
    Authed --> Card["HelpCenterCard"]
    Authed --> Pagination["UnifiedPagination"]
    Authed --> Hash["useScrollToHash"]
```

### Public Component Contract

`HelpCenterList` accepts an optional `HelpCenterListProps` object:

| Prop | Type | Default | Purpose |
| --- | --- | --- | --- |
| `toast` | `typeof defaultToast` | Shared toast singleton | Replaces notifications, especially useful in tests or host integrations. |
| `backButton` | `{ label?: string; href?: string } \| false` | `DevSectionPage` default | Configures or hides the page back button. Embeds should override the default when their home route is not `/`. |
| `title` | `string` | Tickets section title, `Help Center` | Overrides the hero title for branded or embedded surfaces. |
| `shell` | `boolean` | `true` | Controls whether `DevSectionPage` supplies the standalone page shell. Set to `false` when the host already provides the page container. |
| `formLayout` | `HelpCenterFormLayout` | `default` | Selects the presentation layout for the ticket creation form. |

The component places `formLayout` in `HelpCenterFormLayoutContext`, then renders `HelpCenterListForViewer`. This keeps form layout configuration separate from viewer and ticket-list orchestration.

## Runtime States

The viewer-level component has three mutually exclusive states. The identity gate occurs before the ticket-list hook is rendered, which prevents anonymous visitors from triggering ticket fetches.

```mermaid
stateDiagram-v2
    [*] --> IdentityLoading
    IdentityLoading --> Authenticated
    IdentityLoading --> Anonymous
    Authenticated --> TicketListLoading
    TicketListLoading --> TicketListReady
    TicketListLoading --> TicketListError
    Anonymous --> [*]
    TicketListReady --> [*]
    TicketListError --> [*]
```

### Identity Loading

While `useChatIdentity` is resolving, the component renders `DevSectionPage` with:

- A loading version of `HelpCenterCreateForm` in the `preControls` slot.
- A `HelpCenterRowsFrame` containing `TICKETS_PAGE_SIZE` loading cards.
- The same page title, shell, and back-button configuration that the final page will use.

This avoids flashing the anonymous sign-in state for an authenticated visitor and reduces layout shift when the real form mounts.

### Anonymous Or Incomplete Identity

When the identity is anonymous or has no email address, the module renders the Help Center chrome and a generic `EmptyState` with the message `Sign in to manage tickets`. It does not render the form, ticket list, or ticket-fetching hook.

### Authenticated Identity

For an authenticated visitor with an email address, the parent resolves a display name and session email once and passes them to `HelpCenterListAuthed`. The display-name fallback order is:

1. The user's first and last names joined together.
2. The local part of the user's email address.
3. `Customer`.

Passing this resolved identity downward avoids a second `useChatIdentity` call in the form or list hook and prevents first-render races around form defaults.

## URL State And Deep Links

Help Center List uses the URL as the source of truth for navigation-visible state. This makes filters, pagination, open drawers, and ticket anchors shareable and browser-navigation friendly.

| URL state | Read or written by | Behavior |
| --- | --- | --- |
| `search` | `HelpCenterListForViewer` and `DevSectionView` | Filters tickets by search text. |
| `status` | `HelpCenterListForViewer` and `DevSectionView` | Filters tickets by status. The default is `all`. |
| `page` | `HelpCenterListForViewer` and `UnifiedPagination` | Selects the one-based ticket page. Invalid values fall back to page `1`. |
| `ticket` | `HelpCenterListForViewer` and `HelpCenterListAuthed` | Identifies the ticket drawer to open by user-facing `external_id`. |
| `#ticket-<external_id>` | `useScrollToHash` | Scrolls the matching ticket row into view after it mounts. |

The `ticket` query parameter is intentionally based on `external_id`, not the internal row ID. The component maps the parameter to the fetched ticket row and derives `expandedTicketId` from that match. If the ticket is not in the current result set, the drawer remains closed. If it is removed from the list, the drawer collapses automatically without a separate cleanup state.

### Drawer Interaction

Clicking a ticket row calls `toggleRow`. The handler finds the row's `external_id` and either writes it to the URL or removes the current `ticket` parameter. Optimistic placeholders cannot be expanded because they have no `external_id`.

Closing a drawer also clears the URL parameter. Consequently, clicking a row, loading a shared deep link, using browser navigation, and closing a drawer all use the same state path.

```mermaid
sequenceDiagram
    participant User
    participant List as HelpCenterListAuthed
    participant URL as URL Parameters
    participant Card as HelpCenterCard
    participant Data as useTicketsList

    User->>Card: Select ticket row
    Card->>List: Call onToggle with internal id
    List->>Data: Find matching row and external_id
    List->>URL: Write ticket=external_id
    URL-->>List: Updated search parameters
    List->>Card: Derive expanded state from URL
    Card-->>User: Show ticket drawer
    User->>Card: Close drawer
    Card->>List: Clear open-ticket parameter
    List->>URL: Remove ticket
    URL-->>Card: Drawer becomes collapsed
```

## Data Flow

The authenticated list reads the current URL state and combines server data with local optimistic placeholders. The server response remains the source of truth for persisted tickets, while local placeholders preserve immediate feedback during submission and refetches.

```mermaid
flowchart LR
    Search["URL Search, Status, Page"] --> Query["useTicketsList"]
    Session["Resolved Session Email"] --> Query
    Query --> Server["Ticket Service"]
    Server --> TicketRows["Server Ticket Rows"]
    Create["HelpCenterCreateForm"] --> Mutations["useTicketActions"]
    Mutations --> Placeholder["Local Optimistic Tickets"]
    Placeholder --> Merge["Merged View"]
    TicketRows --> Merge
    Merge --> Cards["HelpCenterCard Rows"]
    Mutations --> Cache["React Query Tickets Cache"]
    Cache --> Query
    Stream["Ticket Live Events"] --> Cache
```

The merged list is ordered as `[...optimisticTickets, ...tickets]`, so newly submitted placeholders appear above server rows until the mutation lifecycle explicitly removes them. They are deliberately not inserted into the TanStack Query cache. A URL filter change or refetch therefore cannot erase a pending local placeholder before its mutation has completed.

## Ticket Fetching And Pagination

`useTicketsList` receives the following inputs:

- `customerEmail`: the resolved authenticated session email.
- `search`: the URL search value.
- `status`: the URL status value.
- `page`: the positive one-based page number.

It returns the ticket rows and list lifecycle data used by the component:

- `tickets`
- `isLoading`
- `isFetching`
- `error`
- `refetch`
- `totalPages`
- `pageSize`

`UnifiedPagination` receives the current page, total page count, and loading state. It owns the URL rewrite for `page`. The `reserveSpace` option keeps the pagination area stable for one-page results, while the loading flag allows it to render its loading presentation during the initial read.

## Rendering The Ticket Surface

`DevSectionPage` provides the shared tickets-page chrome, including the hero, search controls, status filter, and back button. The ticket creation form is passed through the `preControls` slot so it appears above the search and filter row.

The list body uses a vertical gap of `40px` and follows this decision tree:

```mermaid
flowchart TD
    Start["Render Authenticated Body"] --> Error{"Request Error?"}
    Error -->|"Yes"| Retry["Error Panel And Retry Button"]
    Error -->|"No"| LoadingCheck{"Initial Or Bridge Loading?"}
    LoadingCheck -->|"Yes"| Skeleton["Loading Ticket Cards"]
    LoadingCheck -->|"No"| Results{"Merged Results Exist?"}
    Results -->|"No And Filters Active"| FilteredEmpty["Filtered Empty State With Reset"]
    Results -->|"No And No Filters"| Empty["No Tickets Yet Empty State"]
    Results -->|"Yes"| Rows["Ticket Cards"]
    Retry --> Pagination["Unified Pagination"]
    Skeleton --> Pagination
    FilteredEmpty --> Pagination
    Empty --> Pagination
    Rows --> Pagination
```

### Error State

A bordered panel reports that tickets could not be loaded and exposes a `Retry` button. Retry calls the `refetch` function returned by `useTicketsList`. Pagination is still rendered when there is no request error.

### Loading And Bridge State

The list renders loading cards when the initial request is loading. It also keeps the loading presentation when a background fetch is in flight and there are no merged results. This bridge state prevents a brief `No tickets yet` flash after a mutation removes an optimistic placeholder but before the refreshed server response arrives.

### Empty States

When no rows are present, the component distinguishes between:

- **Filtered empty:** active search or non-default status filters produce no results. `ListEmptyState` offers a reset action that removes `search` and `status` while preserving other URL parameters such as `page` or `ticket`.
- **Unfiltered empty:** the customer has no tickets. The message directs the customer to open a ticket using the form above.

### Populated State

Each merged ticket is rendered as a `HelpCenterCard`. The card receives:

- A stable row key based on the ticket ID.
- An anchor ID derived from the ticket `external_id`.
- Derived expanded state.
- Row-level busy state for persisted tickets.
- Support-system availability state.
- Send, close, and reopen actions.
- Reply error lookup and reply-error clearing callbacks.
- A collapse callback that clears the URL-owned drawer state.

## Mutation Coordination

`useTicketActions` receives callbacks for the local optimistic lifecycle and support-system failure handling:

- `prependOptimistic` adds a new placeholder to the top of the local list.
- `removeOptimistic` removes a placeholder after its mutation lifecycle completes.
- `removeTicketFromCache` removes a persisted ticket from every matching query-cache slot.
- `toast` supplies user-facing mutation feedback.
- `onSupportSystemDown` marks the support system unavailable for the current surface.

The cache-removal callback handles the actual cache shape explicitly. Each `['tickets']` query slot contains a `TicketsCacheSlot` object with a `tickets` array and related metadata, so the callback projects the existing object, filters its `tickets` array, and reassembles the object. It does not treat the cache slot as a bare array.

```mermaid
flowchart TD
    Mutation["Ticket Mutation"] --> Success{"Mutation Result"}
    Success -->|"New Ticket"| Add["Prepend Local Placeholder"]
    Success -->|"Removed Ticket"| Remove["Filter Ticket From Every Cache Slot"]
    Success -->|"Reply Or Status Error"| ReplyError["Expose Row Reply Error"]
    Add --> Refetch["Query Refetch Or Stream Invalidation"]
    Refetch --> Persisted["Server Row Available"]
    Persisted --> Drop["Remove Local Placeholder"]
    Remove --> URLCollapse["Missing Row Collapses URL-Derived Drawer"]
    ReplyError --> Card["HelpCenterCard Displays Error"]
```

A ticket removed from the cache may also be the currently open ticket. Because expanded state is derived by looking up the URL's `external_id` in the current fetched rows, removing the row causes the drawer to collapse automatically.

## Support-System Availability

The `supportSystemDown` state starts as `false`. If `useTicketActions` reports that the support system is unavailable, the component sets it to `true` and passes the value to both `HelpCenterCreateForm` and every `HelpCenterCard`. This allows the form and row actions to consistently communicate or enforce the unavailable state.

## Hash Scrolling

The module supports links such as `/tickets#ticket-<external_id>`. `useScrollToHash` receives the fetched ticket collection and a sticky-header offset. It waits for the matching row to mount, then scrolls the row into view using the shared scrolling behavior.

A URL may contain both a query parameter and a hash, for example `/tickets?ticket=X#ticket-X`. In that case:

1. The `ticket` parameter opens the matching drawer once the row is in the fetched list.
2. The hash independently scrolls the row into view.

This separation allows opening and positioning behavior to work together without coupling scroll state to drawer state.

## Layout And Styling Boundaries

`HelpCenterRowsFrame` is the shared visual frame for both loaded and loading rows. It supplies full width, a rounded border, the card background, and clipped overflow.

The implementation intentionally uses `overflow-clip` rather than `overflow-hidden`. Both clip rounded corners, but `overflow-hidden` can make the frame a scroll container. That would cause row `scrollIntoView` operations to target the frame instead of the page, producing incorrect hash-navigation behavior.

## Integration Guidance

### Standalone Page

Use the default `shell` behavior when the tickets page needs the complete `DevSectionPage` container and page chrome. The default back button points to `/`.

### Embedded Surface

When mounting the component inside an existing host layout:

- Set `shell` to `false` to avoid a nested main page container.
- Provide `backButton` when the host's home route is not `/`.
- Use `title` when the host needs a product-specific label.
- Select `formLayout` to match the embedding surface.
- Provide `toast` when the host or test environment uses a different notification implementation.

The host must provide the surrounding application runtime expected by the component, including identity resolution, routing/search-parameter adapters, ticket hooks, query-client context, and the UI primitives used by the child components.

## Operational Invariants

Maintainers should preserve these invariants when changing the module:

1. Anonymous visitors must not trigger the ticket-list fetch.
2. The identity-loading skeleton should preserve the authenticated layout shape.
3. The authenticated session email should be resolved once and passed to dependent children.
4. `?ticket=` remains the single source of truth for the expanded drawer.
5. Ticket URLs use `external_id` for user-facing deep links, not internal row IDs.
6. Optimistic placeholders remain local to the component and precede server rows.
7. Cache updates must preserve the `TicketsCacheSlot` object shape.
8. Filter reset should remove only the relevant filter parameters.
9. Pagination must remain URL-driven through `UnifiedPagination`.
10. Hash scrolling must continue to target the page rather than an accidental nested scroll container.

## Source And Artifact Context

Help Center List is supplied by the `@flamingo-stack/openframe-frontend-core` package from the OpenFrame OSS Library. The OpenFrame OSS Frontend application consumes that package through the pinned package preview version recorded for the application. The source file documents the component as the implementation behind the OpenFrame `/tickets` page and as an embeddable surface for third-party hosts.

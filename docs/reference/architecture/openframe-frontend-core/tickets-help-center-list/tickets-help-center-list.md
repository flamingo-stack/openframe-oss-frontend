# Tickets Help Center List

The Tickets Help Center List module provides the complete customer-facing Help Center surface for viewing, opening, searching, filtering, and managing support tickets. It is implemented by the shared `HelpCenterList` component from the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by the web application.

The module combines page chrome, identity gating, ticket retrieval, URL-synchronized state, optimistic ticket creation, ticket actions, pagination, deep linking, loading states, and empty states into one embeddable surface. It can render its own page shell or be mounted inside an existing host layout.

## Source And Ownership

The module's core contract is `HelpCenterListProps`, defined in the shared library source file [help-center-list.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/tickets/help-center-list.tsx). The current frontend consumes the library through the pinned `@flamingo-stack/openframe-frontend-core` preview artifact.

The module itself does not define the ticket data model or the ticket action implementation. Those responsibilities are supplied by adjacent ticket components and hooks in the same shared library, including the Help Center card, ticket creation form, ticket list hook, ticket action hook, and ticket types.

## Responsibilities

The module is responsible for:

- Rendering the Tickets Help Center page through `DevSectionPage`.
- Providing a ticket creation form in the page's `preControls` slot.
- Reading search, status, page, and ticket deep-link values from the URL.
- Blocking anonymous users from ticket data fetching and ticket mutations.
- Showing a layout-preserving loading state while identity is resolved.
- Fetching the authenticated customer's ticket page with `useTicketsList`.
- Merging locally held optimistic placeholders with server-fetched tickets.
- Opening at most one ticket drawer at a time through the `ticket` query parameter.
- Forwarding replies, close actions, and reopen actions through `useTicketActions`.
- Removing deleted or unavailable tickets from every matching query-cache slot.
- Supporting hash-based row scrolling and query-based drawer opening.
- Rendering loading, error, filtered-empty, unfiltered-empty, and populated states.
- Delegating page navigation to `UnifiedPagination`.
- Supporting standalone and embedded rendering through the `shell` prop.

## Architecture Overview

`HelpCenterList` is a container component with an identity gate. Once an authenticated identity is available, it delegates the data-bearing portion of the surface to `HelpCenterListAuthed`. This keeps anonymous users out of the ticket-fetching path and keeps authenticated-only state out of the unauthenticated render branches.

```mermaid
flowchart TD
    Host["Host Application"] --> List["HelpCenterList"]
    List --> Identity["useChatIdentity"]
    Identity --> Loading["Identity Loading State"]
    Identity --> Anonymous["Anonymous Empty State"]
    Identity --> Authenticated["HelpCenterListAuthed"]
    Authenticated --> UrlState["URL Search, Status, Page, Ticket"]
    Authenticated --> TicketQuery["useTicketsList"]
    Authenticated --> TicketActions["useTicketActions"]
    Authenticated --> Form["HelpCenterCreateForm"]
    Authenticated --> Rows["HelpCenterCard Rows"]
    Authenticated --> Pager["UnifiedPagination"]
    Authenticated --> PageChrome["DevSectionPage"]
```

## Component Boundaries

### HelpCenterList

`HelpCenterList` owns the public component contract and the first-level render decisions. Its public props are:

| Prop | Type | Purpose |
| --- | --- | --- |
| `toast` | `typeof defaultToast` | Replaces the shared toast singleton, primarily for tests or host-specific notification behavior. |
| `backButton` | `{ label?: string; href?: string } \| false` | Customizes or hides the page back button. |
| `title` | `string` | Overrides the default Help Center hero title. |
| `shell` | `boolean` | Controls whether `DevSectionPage` renders the standalone page shell. |

The default export behavior is suitable for the `/tickets` page. Embedders should override `backButton` when their host application's home route is not `/`, and should pass `shell={false}` when a parent layout already provides the page container.

### HelpCenterListAuthed

The authenticated child owns:

- Query and mutation state.
- Optimistic ticket placeholders.
- URL-driven drawer state.
- Query-cache removal after ticket-not-found outcomes.
- Support-system availability state.
- Row rendering and action callbacks.
- Pagination and filter-reset behavior.

This child receives the resolved session name and email from the parent rather than calling `useChatIdentity` again. This avoids a race in which a second identity hook instance could initially provide an empty email and permanently initialize form defaults with the wrong value.

### HelpCenterRowsFrame

`HelpCenterRowsFrame` is the shared visual frame for loaded and loading rows. It provides the bordered card surface and rounded clipping. It deliberately uses `overflow-clip` instead of `overflow-hidden`: the latter can create a scroll container and interfere with page-level `scrollIntoView` behavior used by hash deep links.

## Authentication And Render States

Identity resolution happens before any ticket list hook is invoked. The component has three top-level states.

```mermaid
flowchart TD
    Start["Render Help Center"] --> Resolve["Resolve Chat Identity"]
    Resolve --> Pending{{"Identity Loading?"}}
    Pending -->|"Yes"| Skeleton["Render Authenticated-Shaped Skeleton"]
    Pending -->|"No"| AuthCheck{{"Authenticated User With Email?"}}
    AuthCheck -->|"No"| SignIn["Render Sign-In Empty State"]
    AuthCheck -->|"Yes"| LoadTickets["Render Authenticated Ticket Surface"]
```

### Identity Loading

While `identity.isLoading` is true, the module renders the normal Tickets page chrome, a loading version of the creation form, and one page of loading ticket cards. The skeleton intentionally mirrors the authenticated layout so that resolving identity does not cause a large vertical layout shift.

### Anonymous Or Incomplete Identity

If the identity tier is anonymous or the user has no email, the module renders the page chrome with an `EmptyState` titled `Sign in to manage tickets`. It does not render the creation form, the ticket list, or the ticket-fetching hook.

### Authenticated Identity

For an authenticated user with an email address, the module derives a display name from first name and last name, then falls back to the local part of the email address and finally to `Customer`. The authoritative session email and display name are passed to the form and ticket query.

## URL-Synchronized State

The URL is the state boundary for navigation-relevant list behavior. The component reads values from the current search parameters, while child controls update those parameters.

| URL value | Source or writer | Effect |
| --- | --- | --- |
| `search` | `DevSectionPage` search controls | Filters the fetched ticket list. |
| `status` | `DevSectionPage` status controls | Filters tickets by status; `all` is the default. |
| `page` | `UnifiedPagination` | Selects the server-fetched page; invalid values become page 1. |
| `ticket` | Row toggle or external deep link | Selects the ticket drawer to open using the ticket's external ID. |
| Hash `#ticket-...` | External in-app link | Scrolls the matching row into view. |

The drawer's open state is derived from `?ticket=<external_id>`. There is no independent expanded-row state. This makes clicking a row, loading a shared URL, and opening a chat-generated link follow the same path.

```mermaid
sequenceDiagram
    participant User as User
    participant List as Tickets Help Center List
    participant URL as Browser URL
    participant Query as Ticket List Query
    participant Card as Help Center Card
    User->>List: Select a ticket row
    List->>URL: Replace ticket query parameter
    URL-->>List: Provide external ticket ID
    List->>Query: Find matching fetched ticket
    Query-->>List: Return internal row ID
    List->>Card: Render matching card expanded
    User->>List: Close the drawer
    List->>URL: Remove ticket query parameter
    List->>Card: Render all rows collapsed
```

## Ticket Retrieval And Pagination

The authenticated child calls `useTicketsList` with:

- The resolved customer email.
- The current search string.
- The current status filter.
- The positive, one-based page number from the URL.

The hook supplies the current tickets, loading and fetching flags, any error, a refetch callback, the total page count, and the effective page size. The module renders `UnifiedPagination` only when `totalPages > 1`, preventing an inactive pagination region from reserving space.

A ticket deep link may arrive before its ticket is present in the fetched page. In that case, the URL remains authoritative, but `expandedTicketId` remains null until the matching ticket appears. If the ticket later disappears from the fetched list, the drawer automatically collapses because the URL-derived lookup no longer finds a row.

## Optimistic Ticket Creation

New ticket placeholders are stored in local React state rather than in the TanStack Query cache. The merged display list is:

```text
merged tickets = optimistic placeholders followed by server tickets
```

This separation prevents a search, status, or page refetch from removing a placeholder while the create-ticket mutation is still in flight. The placeholder is removed explicitly by the action callbacks after the mutation settles.

Optimistic placeholders do not have an `external_id`, so they cannot be opened as drawers. This is intentional: only persisted server tickets can participate in ticket deep links and row expansion.

## Ticket Actions And Cache Management

`useTicketActions` receives three local-state callbacks and one notification callback:

- `prependOptimistic`: Adds a newly created placeholder to the top of the local list.
- `removeOptimistic`: Removes a placeholder after creation completes or fails.
- `removeTicketFromCache`: Removes a ticket from all matching query-cache slots.
- `onSupportSystemDown`: Marks the support system as unavailable for the current surface.

The cache-removal callback targets the `['tickets']` query-key prefix because the complete query key includes search, status, page, and page-size segments. It also treats each cached value as a `TicketsCacheSlot` object containing a `tickets` array, rather than assuming the cached value is a bare array. This protects the ticket-not-found and close/reopen paths from shape mismatches.

```mermaid
flowchart LR
    Action["Ticket Action"] --> Mutation["useTicketActions"]
    Mutation --> Create["Create Ticket"]
    Mutation --> Reply["Send Reply"]
    Mutation --> Close["Close Ticket"]
    Mutation --> Reopen["Reopen Ticket"]
    Create --> Placeholder["Local Optimistic Placeholder"]
    Close --> Cache["Update Tickets Cache Slots"]
    Reopen --> Cache
    Mutation --> Toast["Toast Feedback"]
    Mutation --> Down["Support System Down State"]
    Cache --> Derived["URL-Derived Drawer State"]
```

## Rendering The Ticket Body

The authenticated body is arranged as a vertical surface with the following sequence:

1. An error panel, when the ticket query fails.
2. A loading frame while the initial request is loading or while a background refetch has no visible results.
3. A filtered or unfiltered empty state when there are no merged results.
4. A bordered list of `HelpCenterCard` rows when results are available.
5. Pagination when more than one server page exists.

The creation form is not inside the body. It is passed to `DevSectionPage` through `preControls`, placing it above the shared search and status-filter controls.

### Error State

The error panel displays the query error message and a `Retry` button. Retry calls the list hook's `refetch` function. Pagination is hidden while an error is present.

### Loading State

The module uses `LoadingItems` and `HelpCenterCard` with a null ticket to render row skeletons. The initial identity-loading state uses `TICKETS_PAGE_SIZE`; the authenticated body uses the effective `pageSize` returned by the list hook.

### Empty State

When filters are active, the module renders `ListEmptyState` with a filtered message and a `Reset filters` action. Resetting removes `search` and `status` while preserving unrelated URL parameters such as `page` or `ticket`.

When no filters are active, the empty state explains that no tickets exist and directs the user to open one through the form above.

### Populated State

Each merged ticket is rendered as a `HelpCenterCard`. The card receives:

- Its stable row identifier.
- Expanded state derived from the URL.
- A row-toggle callback.
- Busy state for persisted tickets.
- Support-system availability.
- Reply, close, and reopen handlers.
- A callback that collapses the drawer after an action.
- Reply-specific error and error-clearing callbacks.

Optimistic rows are not treated as busy rows because their submission lifecycle is controlled by the optimistic action callbacks.

## Deep Links And Scrolling

The module supports two complementary deep-link mechanisms:

- `?ticket=<external_id>` opens the matching ticket drawer when the row is available.
- `#ticket-<external_id>` scrolls the matching row into view.

`useScrollToHash` receives the fetched tickets and waits for the row to mount, which handles the race between URL loading and ticket retrieval. The scroll operation applies the shared sticky-header offset. Both mechanisms can be present in one URL, allowing a linked ticket to open and scroll into view at the same time.

## Dependency Relationships

```mermaid
flowchart TD
    Page["DevSectionPage"] --> Chrome["Hero, Search, Status Filter, Back Button"]
    Page --> Pre["preControls"]
    Pre --> Form["HelpCenterCreateForm"]
    Form --> Actions["useTicketActions"]
    Query["useTicketsList"] --> Cards["HelpCenterCard"]
    Actions --> Cards
    Types["Ticket Types"] --> Query
    Types --> Actions
    Types --> Cards
    Pagination["UnifiedPagination"] --> URL["Page Query Parameter"]
    Filter["Page Filter Controls"] --> URL
    URL --> Query
```

The most important boundary is that the list component orchestrates these dependencies but does not duplicate their domain logic:

- The creation form owns ticket-entry presentation and validation.
- The ticket list hook owns retrieval and paging data.
- The ticket action hook owns mutations and action-level failures.
- The ticket card owns row presentation and drawer content.
- The ticket type definitions describe server and optimistic ticket shapes.
- `DevSectionPage` owns shared Help Center and development-section chrome.
- `UnifiedPagination` owns page-navigation controls and URL rewriting.

## Embedding Guidance

### Standalone Page

Use the default `shell` behavior when the component owns the full page. The default title is the Tickets section's Help Center copy, and the default back button targets `/`.

### Existing Host Layout

Pass `shell={false}` when the host already provides the page container. This avoids nesting another main page region. Also pass a custom `backButton` when the host's home route differs from `/`.

### Branded Embed

Pass `title` to replace the default Help Center heading with a host-specific label such as `Support Tickets`. The ticket behavior, URL model, authentication gate, and action handling remain unchanged.

## Operational Considerations

- Ticket fetching is skipped for anonymous visitors.
- There is no interval polling in the list component. Live invalidation is expected to come from the ticket live-provider path, while focus and mount refetches cover hosts without a live stream.
- A status or pipeline change without an accompanying event may not appear until a later event, focus, reconnect, or refetch.
- Query parameters are preserved when opening and closing drawers and when resetting filters unless the component explicitly removes a parameter.
- Optimistic rows are local by design and are not expected to survive a full page reload.
- Cache updates operate across every query slot under the `['tickets']` prefix.
- The support-system-down state is surfaced to both the creation form and ticket cards so that the UI can consistently disable or explain unavailable actions.

## Testing Seams

The public `toast` prop is the primary test seam. Tests can inject a deterministic toast implementation without replacing the shared library singleton. Other useful seams include:

- Passing controlled URL parameters through the host router.
- Rendering with anonymous, loading, and authenticated identity states.
- Supplying ticket-list errors and testing the retry callback.
- Verifying optimistic placeholders remain visible during refetches.
- Verifying a ticket-not-found mutation removes the ticket from all cache slots.
- Verifying `?ticket=` opens the matching row once it is fetched.
- Verifying hash navigation waits for the matching row to mount.
- Verifying `shell={false}` prevents a nested page shell.

## Summary

Tickets Help Center List is the orchestration layer for the customer ticket experience. It protects ticket operations behind identity resolution, makes list navigation shareable through URL state, keeps optimistic creation stable during refetches, centralizes drawer ownership in the `ticket` parameter, and composes shared ticket primitives rather than reimplementing them. Its public props are intentionally small, allowing the same surface to serve the standalone Tickets page and embedded support experiences.
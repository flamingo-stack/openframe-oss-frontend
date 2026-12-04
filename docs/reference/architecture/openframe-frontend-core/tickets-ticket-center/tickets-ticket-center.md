# Tickets Ticket Center

The Tickets Ticket Center is the customer-facing ticket-management surface supplied by the `@flamingo-stack/openframe-frontend-core` library. The OpenFrame OSS Frontend mounts it for the tickets experience, while third-party applications can embed the same component alongside the embeddable chat surface.

The component combines identity gating, ticket retrieval, ticket creation, optimistic updates, live synchronization metadata, refresh behavior, expandable ticket rows, and ticket actions into one consistent loaded and loading view.

## Responsibilities

The Tickets Ticket Center is responsible for:

- Waiting for the chat identity capability to resolve before deciding whether the visitor can use tickets.
- Rendering a sign-in-only empty state for anonymous visitors.
- Reading tickets for the authenticated session email.
- Rendering the open-ticket form and current-ticket list in the same layout during loading and loaded states.
- Keeping newly submitted tickets in a local optimistic collection until server data settles.
- Merging optimistic tickets ahead of server tickets.
- Managing the expanded ticket row.
- Delegating ticket mutations to the shared ticket-actions hook.
- Removing closed or otherwise deleted tickets from every matching ticket query cache.
- Displaying synchronization status and a manual refresh control.
- Providing a skeleton that represents one full ticket-list page while data is being read.

It deliberately does not create a React Query provider or chat runtime provider. The host application must mount those providers at its application root.

## Architecture Overview

The component is a composition root for the customer ticket experience. It coordinates host loading state, chat identity, React Query, ticket-list data, ticket actions, presentation components, and shared ticket types.

```mermaid
flowchart TD
    Host["Host Application"] --> Providers["Query Client and Chat Runtime Providers"]
    Host --> Center["TicketCenter"]
    Center --> Scope["Host Loading Scope"]
    Center --> Identity["Chat Identity"]
    Identity --> Gate["Identity Gate"]
    Gate --> Anonymous["Sign-In Empty State"]
    Gate --> Authenticated["Authenticated Ticket Center"]
    Authenticated --> ListHook["Tickets List Hook"]
    Authenticated --> ActionHook["Ticket Actions Hook"]
    Authenticated --> View["Ticket Center View"]
    View --> Form["Ticket Open Form"]
    View --> Header["Ticket List Header"]
    View --> List["Ticket List"]
    List --> Rows["Ticket Rows"]
    ActionHook --> Cache["React Query Ticket Cache"]
    ListHook --> Cache
```

## Component Structure

### TicketCenter

`TicketCenter` is the public entry point. It accepts an optional `toast` implementation, which makes notifications replaceable in tests or host applications.

Its first decision is whether the host is already inside a loading scope:

- If a loading scope is active, it renders `TicketCenterPending` with `region` disabled so nested loading announcements are not duplicated.
- Otherwise, it renders `TicketCenterGate`, which owns identity reads and authentication decisions.

### TicketCenterGate

`TicketCenterGate` calls `useChatIdentity` and applies the identity policy:

1. While identity is loading, render the pending center.
2. If the identity tier is anonymous, render only the sign-in empty state.
3. If the identity has no user email, apply the same sign-in-only behavior.
4. Otherwise, pass the resolved session email to `TicketCenterAuthed`.

The anonymous branch intentionally performs no ticket-list read and renders no ticket form. This prevents unauthenticated network requests and avoids accepting input that cannot be submitted successfully.

### TicketCenterAuthed

`TicketCenterAuthed` owns authenticated behavior and local interaction state:

- `optimisticTickets` stores temporary ticket placeholders outside the React Query cache.
- `expandedTicketId` identifies the currently expanded server ticket.
- `supportSystemDown` records whether a ticket action reported an unavailable support system.
- `useTicketsList` reads the current user’s tickets using the drilled `sessionEmail`.
- `useTicketActions` receives callbacks for optimistic insertion, optimistic removal, cache removal, notifications, and support-system failure handling.
- `usePageDataSync` decides whether synchronization metadata is already represented by the surrounding page.

The authenticated component merges data as `[...optimisticTickets, ...tickets]`. Pending placeholders therefore remain at the top of the list while the server request is in flight.

### TicketCenterView

`TicketCenterView` is the single visual composition used for both loaded and loading states. It renders:

1. The open-ticket form.
2. The current-ticket list block.
3. The list header.
4. The list body.

When `formInert` is set, the form remains visible but cannot be focused, edited, or submitted. This preserves layout stability without exposing a partially initialized interaction surface.

### TicketListHeader

The header displays the static `Your Current Tickets` title, optional synchronization information, and a refresh button.

The `sync` value has three meanings:

- `undefined`: the surrounding page owns the synchronization line, so the list header omits it.
- `null`: the header owns the line but there is no synchronization data to display.
- A `DataSync` value: the header displays the current synchronization state.

During loading, the refresh callback is absent. The button is still drawn for visual consistency, but its wrapper is inert and inaccessible to assistive technology.

### TicketList

`TicketList` chooses among three states:

- Loading scope active or ticket data loading: render `TicketListSkeleton`.
- No tickets: render a card containing the `No tickets yet` empty state.
- Tickets available: render the ticket rows inside an overflowing card.

The list does not perform its own data read. It receives normalized data and a row-rendering function from the authenticated center.

### TicketListSkeleton

The skeleton renders `TICKETS_PAGE_SIZE` loading rows. This gives the user a complete page-shaped placeholder at every width instead of a short or shifting partial list.

## Authentication And Fetch Gating

Identity is a hard gate rather than a presentation hint. The ticket list and ticket actions are not initialized for anonymous visitors.

```mermaid
flowchart TD
    Start["Ticket Center Mounted"] --> HostLoading{{"Host Loading Scope Active?"}}
    HostLoading -->|"Yes"| PendingHost["Render Pending Center Without Duplicate Region"]
    HostLoading -->|"No"| ReadIdentity["Read Chat Identity"]
    ReadIdentity --> IdentityLoading{{"Identity Loading?"}}
    IdentityLoading -->|"Yes"| PendingIdentity["Render Pending Center"]
    IdentityLoading -->|"No"| AuthCheck{{"Anonymous Or Missing Email?"}}
    AuthCheck -->|"Yes"| SignIn["Render Sign-In Empty State Only"]
    AuthCheck -->|"No"| ReadTickets["Initialize Authenticated Ticket Reads"]
    ReadTickets --> CenterView["Render Ticket Center View"]
```

This ordering also prevents the authenticated ticket hook from observing a stale or missing email during the first render. The resolved email is explicitly passed from the identity gate into the authenticated subtree.

## Data And State Flow

The Tickets Ticket Center uses two complementary data layers:

- The server-backed ticket list and synchronization state come from `useTicketsList`.
- Temporary submitted-ticket placeholders live in component state so a refetch cannot remove them before the mutation completes.

```mermaid
sequenceDiagram
    participant Host as Host Application
    participant Center as Ticket Center
    participant Identity as Chat Identity
    participant List as Tickets List Hook
    participant Actions as Ticket Actions Hook
    participant Cache as React Query Cache
    participant API as Ticket Service
    Host->>Center: Mount component
    Center->>Identity: Read identity
    Identity-->>Center: Loading or authenticated identity
    Center->>List: Read tickets for session email
    List->>API: Fetch current tickets
    API-->>List: Ticket data and sync state
    List-->>Center: Tickets, loading state, refresh callback
    Center->>Actions: Configure ticket mutation callbacks
    Center-->>Host: Render form, header, and rows
    Host->>Center: Submit a new ticket
    Center->>Actions: Submit ticket input
    Actions-->>Center: Add optimistic placeholder
    Actions->>API: Create ticket
    API-->>Actions: Success or failure
    Actions->>Cache: Update or invalidate matching ticket data
    Actions-->>Center: Remove placeholder and report result
    Center-->>Host: Render settled ticket state
```

## Ticket Actions And Cache Coordination

`useTicketActions` receives four coordination callbacks from the authenticated center:

- `prependOptimistic`: places a temporary ticket at the beginning of the local list.
- `removeOptimistic`: removes a temporary placeholder and clears a dangling expansion id defensively.
- `removeTicketFromCache`: removes a settled ticket from all query-cache entries below the `['tickets']` prefix and clears its expansion state.
- `onSupportSystemDown`: switches the center into a support-system-down presentation state.

The cache-removal operation intentionally targets the whole `['tickets']` query-key prefix. The ticket-list hook includes an identity key in its complete query key, so writing only to a shorter assumed key would not update the active cache entry.

Rows receive the following action handlers:

- Send a message.
- Close a ticket.
- Reopen a ticket.
- Collapse the row after an action.

Optimistic rows are never treated as busy rows, and the detail drawer is not expected to open for them. The row renderer still uses defensive cleanup if a temporary id becomes expanded.

## Loading Behavior

Loading behavior preserves the final layout while preventing interaction:

- Identity loading renders the complete center with no ticket data.
- A host loading scope renders the same pending center without a second loading region.
- The form is drawn as a real child but made inert.
- The list header remains visible.
- Synchronization metadata uses its loading representation when the header owns it.
- The refresh control is visible but unavailable.
- The list renders one full page of `TicketRow` skeletons.

The pending center calls `usePageDataSync(null, true)` so the page can own the synchronization line when appropriate. The same `TicketCenterView` is reused after loading, reducing layout shifts and keeping loading and loaded composition aligned.

## Empty And Error-Adjacent States

### Anonymous Visitor

The anonymous state shows:

- Title: `Sign in to manage tickets`.
- Description: `View, open, and follow up on support tickets after signing in.`
- No call-to-action button.
- No form, list, ticket query, or ticket mutation setup.

### Authenticated Visitor With No Tickets

The empty list shows:

- Title: `No tickets yet`.
- Description: `Open one above to start the conversation.`
- No additional CTA, because the open-ticket form is already displayed above it.

### Support System Unavailable

When a ticket action reports that the support system is unavailable, `supportSystemDown` is passed to the open-ticket form and every ticket row. Those child components decide how to disable or explain unavailable operations while the center retains the state for the current view.

## Refresh And Synchronization

The authenticated list hook supplies both `refetch` and `isFetching`:

- `refetch` is connected to the header refresh button.
- `isFetching` disables the button while a refresh is in progress.
- `isLoading` controls the initial list skeleton and synchronization loading state.
- `sync` is passed either to the page-level synchronization mechanism or to the list header, but not both.

This separation allows the same component to be embedded in a page that already presents synchronization metadata or used standalone where the list must present it itself.

## Public API

### TicketCenterProps

`TicketCenterProps` currently exposes one optional property:

| Property | Type | Default | Purpose |
| --- | --- | --- | --- |
| `toast` | `typeof defaultToast` | Shared library toast singleton | Replaces toast behavior for tests or host-specific notification handling. |

The component itself does not expose ticket data, query options, or provider configuration. Those concerns are resolved through the host runtime and the shared ticket hooks.

## Integration Contract

An embedding application must provide the runtime expected by the component:

1. Mount a TanStack Query client provider.
2. Mount the chat runtime and identity context used by `useChatIdentity`.
3. Supply the ticket-service configuration consumed by the shared library hooks.
4. Mount `TicketCenter` inside the host loading and page-data synchronization conventions when those features are used.
5. Provide a compatible toast implementation when the default shared singleton is not appropriate.

The library intentionally keeps provider ownership with the embedder. This avoids nested query caches and allows the ticket center and embeddable chat to share the same runtime and authentication state.

## Dependency Boundaries

The component depends on the following functional boundaries:

| Boundary | Role |
| --- | --- |
| Chat identity hook | Resolves anonymous versus authenticated access and supplies the session email. |
| Tickets list hook | Reads tickets, pagination size, refresh state, and synchronization metadata. |
| Ticket actions hook | Performs create, message, close, and reopen operations and reports mutation state. |
| Ticket open form | Collects new-ticket input and reflects submission or support-system state. |
| Ticket row | Displays individual tickets and exposes expansion and action interactions. |
| Page data sync | Prevents duplicate synchronization indicators between page and list. |
| Loading scope | Allows the host to coordinate page-level loading without duplicate reads or announcements. |
| Shared ticket types | Defines server tickets, optimistic tickets, unread summaries, stream data, and cache slots. |

The implementation is supplied by the OpenFrame frontend-core library rather than duplicated in the application repository. The source file for the public component is [`ticket-center.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/tickets/ticket-center.tsx).

## Accessibility And Interaction Details

The implementation includes several interaction safeguards:

- Anonymous visitors never receive an editable ticket form.
- Pending forms are inert while identity is unresolved.
- The refresh button has the accessible name `Refresh ticket list`.
- The refresh button is disabled during an active refetch.
- Loading controls remain visually aligned but are inert or hidden from assistive technology where appropriate.
- Ticket rows receive stable loading-item markers for loading coordination.
- Expanded state is represented by one ticket id and is cleared when its ticket is removed.
- Ticket row anchors use `devSectionAnchorId('ticket', ticket.external_id)` for development-section navigation and diagnostics.

## Operational Considerations

When changing the Tickets Ticket Center, preserve these invariants:

- Do not move ticket reads above the identity gate.
- Do not initialize ticket actions for anonymous visitors.
- Keep optimistic placeholders outside the React Query cache unless the mutation model is intentionally redesigned.
- Update all ticket query slots when removing a ticket from cache.
- Preserve the distinction between `undefined`, `null`, and a concrete synchronization value.
- Keep the pending view structurally equivalent to the loaded view.
- Avoid creating providers inside the component; provider ownership belongs to the host.
- Keep temporary ticket rows from entering expanded or row-busy states.

## Source And Ownership

The Tickets Ticket Center is a reusable component from `@flamingo-stack/openframe-frontend-core`. In this repository it is consumed by the web application; the core implementation and its related ticket primitives are maintained in the OpenFrame OSS Library.

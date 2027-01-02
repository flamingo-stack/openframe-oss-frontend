# Ticket Center

The Ticket Center is the customer-facing ticket-management surface supplied by the OpenFrame frontend core library. It gives an authenticated customer one place to open a support ticket, inspect current tickets, refresh the list, expand a ticket, exchange messages, close or reopen a ticket, and receive feedback when the support system is unavailable.

The component is implemented in the OpenFrame OSS Library and is run by this repository's web application. The source file is [`ticket-center.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/tickets/ticket-center.tsx).

## Purpose and Scope

`TicketCenter` is the orchestration component for the ticket list surface. It deliberately keeps application-level concerns outside the component:

- The host supplies the React Query provider and chat runtime context.
- Identity is obtained from the shared chat identity hook.
- Ticket retrieval is delegated to the ticket-list hook.
- Ticket mutations are delegated to the ticket-actions hook.
- Individual rows and ticket-opening controls are rendered by sibling ticket components in the frontend core library.
- Synchronization metadata is displayed through the shared data-attribution UI.

This arrangement lets the hub and third-party applications embed the same ticket experience without requiring the library to create duplicate providers or runtime containers.

## Public API

The public API is intentionally small. The only component prop is an optional toast implementation, which makes the component easy to test and allows a host to replace the library's default notification singleton.

```typescript
export interface TicketCenterProps {
  toast?: typeof defaultToast;
}

export function TicketCenter({ toast = defaultToast }: TicketCenterProps = {}): JSX.Element;
```

The component does not accept a ticket collection, identity, refresh callback, or provider instance. Those values are resolved internally after the authentication gate succeeds.

## System Context

Ticket Center belongs to the ticket-center-and-detail area of the frontend component library. It works with the ticket detail drawer, live ticket provider, ticket open and reply composers, ticket rows, and linked delivery cards. The module tree also identifies shared ticket hooks, ticket types, ticket utilities, and ticket-specific UI primitives as supporting areas.

The frontend application consumes the published frontend-core artifact at the pinned package URL recorded for this repository. Ticket Center itself is not a separately published artifact.

```mermaid
flowchart LR
    HostApp["Host Web Application"] -->|"mounts"| TicketCenter["Ticket Center"]
    HostApp -->|"provides"| QueryProvider["React Query Provider"]
    HostApp -->|"provides"| ChatRuntime["Chat Runtime Context"]
    TicketCenter --> Identity["Chat Identity Hook"]
    TicketCenter --> TicketListHook["Ticket List Hook"]
    TicketCenter --> TicketActions["Ticket Actions Hook"]
    TicketCenter --> TicketOpenForm["Ticket Open Form"]
    TicketCenter --> TicketRow["Ticket Row"]
    TicketCenter --> SharedUi["Shared Loading and UI Primitives"]
    TicketListHook --> TicketData["Ticket Data Source"]
    TicketActions --> TicketData
```

## Component Architecture

The implementation is split into a gate, an authenticated controller, and a presentational view.

### Entry Point

`TicketCenter` first checks the host's loading scope. If the host is already rendering a page-level loading state, it returns the pending view without reading identity or ticket data. This prevents duplicate reads and ensures that the component participates in the host's loading contract.

When no outer loading scope is active, the component delegates to `TicketCenterGate`.

### Identity Gate

`TicketCenterGate` calls `useChatIdentity` and applies the following policy:

1. While identity is loading, render the pending view.
2. If the resolved identity is anonymous, render a sign-in empty state.
3. If the identity has no email, use the same sign-in empty state.
4. Otherwise, pass the resolved email to the authenticated controller.

The anonymous branch intentionally does not mount the ticket list or ticket form. Consequently, anonymous visitors do not trigger ticket requests and cannot enter data into a form that would later fail authorization.

### Authenticated Controller

`TicketCenterAuthed` owns the state and callbacks needed to assemble the view:

- `useTicketsList` reads the current customer's tickets using the identity email.
- `useTicketActions` coordinates opening, messaging, closing, and reopening tickets.
- `optimisticTickets` stores pending ticket placeholders outside the query cache.
- `expandedTicketId` identifies the currently expanded server-backed row.
- `supportSystemDown` disables or changes ticket interactions after an action reports a support-system failure.
- `usePageDataSync` decides whether synchronization information is displayed by the page or by the list header.

The controller merges optimistic placeholders before server results. This makes a newly submitted ticket visible at the top of the list while the server request is still completing.

### Presentational View

`TicketCenterView` provides one layout for both loaded and loading states. It renders:

1. The open-ticket form.
2. The current-ticket list header.
3. The ticket list or its skeleton.

During identity loading, the form remains visually present but is inert. During ticket loading, the list header remains recognizable and the list renders a full page of row skeletons.

```mermaid
flowchart TD
    Entry["Ticket Center"] --> ScopeCheck{{"Host Loading Scope?"}}
    ScopeCheck -->|"Yes"| Pending["Pending View"]
    ScopeCheck -->|"No"| Gate["Identity Gate"]
    Gate --> IdentityCheck{{"Identity Loading?"}}
    IdentityCheck -->|"Yes"| Pending
    IdentityCheck -->|"No"| AuthCheck{{"Authenticated Email?"}}
    AuthCheck -->|"No"| SignIn["Sign In Empty State"]
    AuthCheck -->|"Yes"| Authed["Authenticated Controller"]
    Authed --> View["Ticket Center View"]
    Pending --> View
    View --> Form["Open Ticket Form"]
    View --> Header["Ticket List Header"]
    View --> List["Ticket List"]
```

## Authentication and Network Behavior

Authentication is a rendering gate rather than a post-submit error path. The list and form are mounted only after `useChatIdentity` reports a non-anonymous identity with an email address.

This behavior has two important effects:

- Anonymous visitors see only the message to sign in and do not cause ticket-list network activity.
- The authenticated email is passed directly to `useTicketsList` as `customerEmail`, avoiding a first-render race in which the list could query with an absent or stale identity value.

The component does not itself perform authentication, refresh credentials, or navigate to a sign-in route. The host is responsible for the surrounding authentication experience.

## Ticket Data and State Management

### Server Ticket State

`useTicketsList` supplies the ticket array, loading state, fetching state, refresh function, and synchronization metadata. The list uses the loading state to select between skeleton rows, an empty state, and real rows.

The refresh button calls the hook's `refetch` function. While a refetch is active, the button is disabled and exposes the accessible label `Refresh ticket list`.

### Optimistic Ticket State

Optimistic tickets are stored in local component state instead of the React Query cache. The implementation uses this separation so that a refetch cannot remove a pending placeholder before the corresponding action completes.

The merged collection is conceptually:

```text
visibleTickets = optimisticTickets followed by serverTickets
```

A successful or failed action can remove a placeholder through the callback supplied to `useTicketActions`. Removing a placeholder also clears the expanded-ticket state defensively if the placeholder happened to be selected.

### Query Cache Removal

When a ticket is removed, the controller updates every query cache entry beneath the `tickets` query-key prefix. This is important because the list query key includes an identity segment. Updating only a presumed key such as `['tickets', 'self']` could silently leave the visible cache unchanged.

The expanded row is cleared whenever the removed ticket is the active row.

### Expanded Rows

The controller stores one `expandedTicketId`. Toggling the currently expanded ID collapses the row; toggling another ID expands that row and replaces the previous selection. Optimistic rows are rendered as non-busy and are not expected to expose the drawer interaction.

## User Interaction Flow

```mermaid
sequenceDiagram
    participant Customer
    participant Center as Ticket Center
    participant Identity as Identity Hook
    participant List as Ticket List Hook
    participant Actions as Ticket Actions Hook
    participant Service as Ticket Data Source

    Customer->>Center: Open ticket page
    Center->>Identity: Read identity
    Identity-->>Center: Authenticated email
    Center->>List: Read tickets for email
    List->>Service: Fetch current tickets
    Service-->>List: Ticket data and sync metadata
    List-->>Center: Tickets and loading state
    Center-->>Customer: Form, header, and rows
    Customer->>Center: Submit new ticket
    Center->>Actions: Submit ticket input
    Actions-->>Center: Add optimistic placeholder
    Center-->>Customer: Show new row at top
    Actions->>Service: Create ticket
    Service-->>Actions: Result or failure
    Actions-->>Center: Remove placeholder or report support failure
    Customer->>Center: Expand, message, close, or reopen a row
    Center->>Actions: Run row action
    Actions->>Service: Persist ticket action
    Service-->>Actions: Action result
    Actions-->>Center: Update row state and notifications
```

## Loading States

Ticket Center preserves its normal visual structure while data is unavailable. The loading behavior has several layers.

### Outer Loading Scope

If `useLoadingScope` reports that the host is loading, `TicketCenter` returns `TicketCenterPending` with `region` set to false. The component does not read identity or tickets in this branch because the surrounding loading region already owns the read boundary.

### Identity Loading

When identity is still resolving, `TicketCenterGate` returns `TicketCenterPending` with its default loading-region announcement. The pending view calls `usePageDataSync` with a loading state and renders the real form as inert. The list header remains visible, and the list contains skeleton rows.

### Ticket Loading

After authentication succeeds, `useTicketsList` can still be loading. In that case:

- The open-ticket form is rendered normally.
- The list header shows its static title and loading synchronization treatment when the page has not already rendered the sync line.
- The refresh control is drawn but inert because no refresh callback is supplied during the loading state.
- `TicketList` renders `TICKETS_PAGE_SIZE` loading rows.

The skeleton therefore represents a full page of ticket rows at every width rather than a short placeholder block.

### Empty State

Once loading finishes, an empty ticket array produces a card containing the message `No tickets yet` and the instruction to open a ticket above. The empty state has no secondary call-to-action because the open-ticket form is already present.

## Synchronization Display

The page-level layout may display synchronization status beneath its title. `usePageDataSync` determines whether the list should also display the status:

- When the page owns the sync line, the controller passes `undefined` to the list header, suppressing the duplicate line.
- When the list owns the sync line, the controller passes the `DataSync` value to the header.
- During pending rendering, the list receives `null` or `undefined` according to the same page-level decision and can render the appropriate loading treatment.

This keeps synchronization information visible without presenting it twice.

## Ticket Actions and Failure Handling

`useTicketActions` receives the local optimistic-ticket callbacks, cache-removal callback, toast implementation, and an `onSupportSystemDown` callback. The controller does not interpret mutation payloads itself. Instead, it supplies action functions to each `TicketRow`:

- Send a message.
- Close a ticket.
- Reopen a ticket.
- Report row busy state.

If an action reports that the support system is unavailable, the controller sets `supportSystemDown` to true. That state is passed to the open-ticket form and every row so that the ticket UI can consistently communicate or restrict support-dependent operations.

The optional toast prop is passed unchanged to the action hook. Tests can inject a deterministic toast implementation without changing the component's production behavior.

## Accessibility and Interaction Safety

The implementation includes several safeguards for usable and predictable interaction:

- The pending form uses the `inert` attribute so it cannot receive focus, accept typing, or be submitted before identity is known.
- Loading refresh controls are inert and marked as hidden from assistive technologies when no refresh callback exists.
- The refresh button has the accessible label `Refresh ticket list`.
- The pending view announces `Loading tickets` once unless it is already inside another loading region.
- Ticket rows receive loading-item markers for the shared loading infrastructure.
- Optimistic rows are not treated as busy server rows and do not leave a stale expanded-row identifier behind when removed.

## Rendering Contract

The component expects the host application to provide the runtime dependencies described by the source implementation:

```text
Required host services:
- React Query client provider
- Chat runtime context used by chat identity
- Application authentication and session lifecycle
- Host loading scope when page-level loading is coordinated externally
```

Ticket Center intentionally does not create a `QueryClientProvider` or a chat runtime provider. Embedders must mount those dependencies at the application root, following the same integration pattern used by the embeddable chat surface.

## Dependency Responsibilities

| Dependency area | Responsibility in Ticket Center |
| --- | --- |
| Chat identity hook | Resolves anonymous versus authenticated state and supplies the customer email. |
| Ticket list hook | Reads tickets, loading and fetching state, refresh behavior, and synchronization metadata. |
| Ticket actions hook | Coordinates ticket creation, messaging, closing, reopening, optimistic callbacks, and notifications. |
| Ticket open form | Collects new-ticket input and reflects submission or support-system state. |
| Ticket row | Displays each ticket and exposes expansion and row-level actions. |
| React Query client | Stores and updates server-backed ticket query data. |
| Loading scope and fallback | Coordinates page loading, announcements, and skeleton rendering. |
| Data sync line | Presents the last synchronization state when the page does not already show it. |
| Empty state and card primitives | Provide consistent empty, sign-in, and list-container presentation. |

## Operational Considerations

### Avoiding Duplicate Providers

Do not wrap Ticket Center in a second query client or chat runtime provider if the host already provides one. Provider duplication can split cache state and identity state, causing refreshes or updates to appear inconsistent.

### Preserving the Identity Gate

Do not move ticket fetching above `TicketCenterGate` without preserving the anonymous short circuit. The current order is intentional: it keeps unauthenticated network activity to a minimum and prevents an unauthenticated form from accepting data.

### Preserving Local Optimistic State

Do not move optimistic placeholders directly into the server query cache unless the mutation and refetch lifecycle is redesigned at the same time. The local list allows a refetch to coexist with an in-flight ticket creation.

### Preserving Query-Key Prefix Updates

When changing ticket query keys, update the cache-removal strategy accordingly. The current implementation targets the `tickets` prefix because identity is part of the complete key.

### Avoiding Duplicate Sync Lines

When integrating the component into a page that has a title-level synchronization line, retain the `usePageDataSync` coordination. Otherwise, the same status can appear both above the component and inside the ticket-list header.

## Testing Guidance

Tests for Ticket Center should cover the state transitions rather than only the loaded happy path:

1. Host loading scope returns the pending view without reading identity or tickets.
2. Identity loading renders the inert form and ticket skeletons.
3. Anonymous identity renders only the sign-in empty state and does not fetch tickets.
4. Authenticated identity passes the resolved email to the ticket-list hook.
5. Ticket loading renders a full page of skeleton rows and disables refresh.
6. An empty result renders the no-tickets card.
7. A loaded result renders rows and supports one expanded row at a time.
8. Ticket creation prepends an optimistic row and later removes it.
9. Cache removal clears the selected ticket and updates all `tickets` query-key slots.
10. Support-system failure propagates to the form and existing rows.
11. The injected toast implementation is used by ticket actions.
12. Page-owned synchronization suppresses the list header's duplicate sync line.

## Summary

Ticket Center is a deliberately thin but carefully coordinated customer ticket surface. Its main responsibilities are authentication-aware composition, stable loading presentation, optimistic list assembly, row selection, refresh coordination, and propagation of ticket actions. Data fetching and mutation semantics remain in shared hooks, while the form, row, and shared UI primitives own their focused presentation responsibilities.

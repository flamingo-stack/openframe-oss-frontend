# Help Center Ticket Support

The Help Center Ticket Support module is the customer-facing ticket workflow for OpenFrame. It combines an authenticated Help Center page, ticket creation, searchable and status-filtered ticket retrieval, pagination, optimistic submission feedback, expandable ticket conversations, live unread-reply indicators, and URL-addressable ticket navigation.

The module is implemented by the `@flamingo-stack/openframe-frontend-core` artifact from `flamingo-stack/openframe-oss-lib`, consumed by OpenFrame OSS Frontend. The application consumes the pinned preview package `@flamingo-stack/openframe-frontend-core@0.0.1124`.

## Purpose and Scope

Help Center Ticket Support is an orchestration boundary rather than a ticket backend. It coordinates shared components and hooks that provide:

- Viewer identity and authentication gating.
- The Help Center page chrome and embed configuration.
- A signed-in ticket creation form with attachments.
- Ticket search, status filtering, and pagination.
- Local optimistic placeholders while new tickets are submitted.
- Ticket-row summaries and expandable detail drawers.
- Close, reopen, reply, and error-feedback actions.
- Live unread-reply counts.
- Deep links using both `?ticket=<external_id>` and `#ticket-<external_id>`.

The ticket service, mutation implementation, live event transport, and shared form primitives remain owned by their respective hooks and library components.

## Source Components

| Component | Source file | Responsibility |
| --- | --- | --- |
| `HelpCenterList` | `help-center-list.tsx` | Owns page orchestration, identity gating, URL state, fetching, optimistic rows, and pagination. |
| `HelpCenterCard` | `help-center-card.tsx` | Renders one ticket row, badges, loading state, scrolling, and the detail drawer boundary. |
| `HelpCenterCreateForm` | `help-center-create-form.tsx` | Specializes the shared contact form for authenticated ticket creation. |
| `useHelpCenterFormLayout` | `help-center-form-layout-context.ts` | Reads the host-selected form layout from React context. |

Detailed component documentation generated for this module:

- [Help Center List](help-center-list.md)
- [Help Center Card](help-center-card.md)
- [Help Center Create Form](help-center-create-form.md)

The detailed files are generated from the upstream library components and retain their upstream source links.

## Architecture Overview

```mermaid
flowchart TD
    Host["OpenFrame Tickets Page or Embed Host"] --> List["Help Center List"]
    List --> Identity["Chat Identity"]
    List --> Page["Shared Section Page"]
    Page --> Form["Help Center Create Form"]
    List --> Query["Tickets List Hook"]
    List --> Actions["Ticket Actions Hook"]
    Query --> Rows["Ticket Rows"]
    Actions --> Optimistic["Local Optimistic Rows"]
    Rows --> Card["Help Center Card"]
    Card --> Drawer["Ticket Detail Drawer"]
    Form --> Actions
    Actions --> Cache["Tickets Query Cache"]
    Live["Ticket Live Events"] --> Cache
```

### Module Boundaries

**Help Center List** is the page-level controller. It reads URL state, resolves identity, decides whether fetching is allowed, combines server rows with local placeholders, and passes callbacks to child components.

**Help Center Create Form** is a deliberately thin wrapper around the canonical `ContactForm`. It adds the ticket-only Subject field, hides contact-only fields, supplies authenticated identity defaults, enables attachments, and calls `submitTicket`.

**Help Center Card** is a controlled row component. It derives summary text and badge presentation from `AnyTicket`, reports toggles to its parent, and renders `TicketDetailDrawer` only when the parent says that the row is open.

## Authentication and Rendering Flow

Identity is resolved before the ticket-list hook is rendered. This prevents anonymous visitors from making ticket requests and prevents an authenticated visitor from briefly seeing the sign-in state while identity is still loading.

```mermaid
flowchart TD
    Start["Render Help Center"] --> Identity["Resolve Viewer Identity"]
    Identity --> Loading{"Identity Still Loading?"}
    Loading -->|"Yes"| Skeleton["Render Authenticated Layout Skeleton"]
    Loading -->|"No"| SignedIn{"Authenticated User Has Email?"}
    SignedIn -->|"No"| SignIn["Render Sign In Empty State"]
    SignedIn -->|"Yes"| Authenticated["Render Ticket Form and Ticket List"]
    Authenticated --> Fetch["Fetch Customer Tickets"]
```

While identity is loading, the module renders the same page chrome, a loading form, and loading ticket rows. Anonymous or incomplete identities receive the Help Center chrome and a sign-in message, but no form, ticket list, or ticket fetch.

For authenticated users, the parent resolves the display name once using first name and last name, then email local-part, then `Customer` as fallbacks. It passes the resulting name and email to the form and list hook. This avoids a second `useChatIdentity` call racing the initial form mount and leaving hidden email defaults empty.

## Ticket Creation Flow

The creation form is placed in the page's `preControls` slot above search and status filters. It uses the shared `ContactForm` for message validation, attachment handling, loading behavior, and reset semantics.

```mermaid
sequenceDiagram
    participant User
    participant Form as Help Center Create Form
    participant Contact as Contact Form
    participant Actions as Ticket Actions
    participant List as Help Center List
    User->>Form: Enter subject, message, and attachments
    Form->>Contact: Validate shared fields
    Contact->>Form: Return message and attachment data
    Form->>Actions: Submit trimmed subject and content
    Actions->>List: Add optimistic ticket placeholder
    Actions-->>Form: Return submission result
    List->>List: Reconcile placeholder with server data
```

The Subject field is local to the wrapper because it is not part of the shared contact schema. It is required, trimmed before submission, and limited to 200 characters. A missing subject sets `Subject is required` and throws without clearing the message draft. A failed mutation also preserves the draft for retry. A successful mutation clears the local subject and lets the shared form complete its normal success path.

The form hides name, email, company size, referral source, and help category controls. It supplies the signed-in name and email as defaults, assigns `Support Request` as the hidden category, and enables attachments.

## Ticket List and Query State

The list reads these URL values:

| URL value | Default | Effect |
| --- | --- | --- |
| `search` | Empty string | Filters ticket results by search text. |
| `status` | `all` | Filters by workflow status. |
| `page` | `1` | Selects the one-based result page. Invalid values fall back to page one. |
| `ticket` | Empty string | Identifies the open ticket by `external_id`. |
| Hash `#ticket-<external_id>` | None | Scrolls the matching row into view. |

`useTicketsList` receives the authenticated customer email, search value, status value, and page. `UnifiedPagination` owns page navigation and rewrites the URL. The list keeps the current results visible through normal refetches and renders a bridge loading state when an optimistic placeholder has been removed but refreshed server results have not arrived.

## Optimistic State and Mutations

New tickets are stored locally in `optimisticTickets`, not in the TanStack Query cache. The displayed collection is:

```text
merged tickets = optimistic tickets followed by server tickets
```

This ordering puts pending submissions at the top and prevents a URL filter change or refetch from removing a placeholder prematurely. Once the server representation is available, the action lifecycle removes the placeholder.

The list also supplies `useTicketActions` with a cache-removal callback. Each query slot is treated as a `TicketsCacheSlot` object, so the callback filters its `tickets` array and reassembles the object instead of treating the slot as a bare array. Removing a ticket from the query cache also causes an open drawer to collapse naturally because the URL-derived lookup no longer finds the row.

```mermaid
flowchart LR
    Submit["Submit Ticket"] --> Placeholder["Prepend Optimistic Placeholder"]
    Placeholder --> Display["Render Pending Row"]
    Submit --> Refresh["Refetch or Live Invalidate"]
    Refresh --> Server["Server Ticket Available"]
    Server --> Remove["Remove Placeholder"]
    Remove --> Persisted["Render Persisted Ticket"]
    Delete["Close or Remove Ticket"] --> Cache["Update Every Tickets Cache Slot"]
    Cache --> Collapse["Collapse Missing Open Row"]
```

## Row Interaction and Detail Drawer

A normal row is a card-style button followed by a sibling drawer. The sibling arrangement is important: composer, attachment, close, reopen, and other drawer controls cannot bubble into the summary button's toggle handler.

The row is controlled by the parent. Clicking a summary reports the internal ticket ID, while the parent maps it to the user-facing `external_id` and writes or clears `?ticket=`. The card renders the drawer only when the URL-derived ticket matches the row.

Optimistic rows are intentionally not expandable because they do not yet have a usable external identifier for engagement queries or action targets. They appear with reduced opacity, expose `aria-busy`, and disable their summary button.

## Deep Linking and Scrolling

The module supports two independent navigation concerns:

1. `?ticket=<external_id>` controls which drawer is open.
2. `#ticket-<external_id>` controls which row is scrolled into view.

This permits a URL such as `/tickets?ticket=X#ticket-X` to open a drawer and position its row. The list waits for fetched rows to mount before hash scrolling. The card waits for the expanded drawer to commit before scrolling, then uses the shared sticky-header offset and cancellation-resistant scroll helper. The row also sets `scrollMarginTop` so the sticky header does not cover the target.

## Loading, Empty, and Error States

The authenticated body has four principal result states:

- **Loading:** one page of loading cards and loading pagination.
- **Error:** a bordered error panel with a retry action.
- **Filtered empty:** no rows match active filters, with a reset-filters action.
- **Unfiltered empty:** the customer has no tickets and is directed to the form above.
- **Populated:** merged optimistic and server rows inside the bordered rows frame.

The rows frame uses clipped overflow rather than a scroll container. This preserves rounded corners without redirecting `scrollIntoView` to an inner element during hash navigation.

## Live Engagements

`HelpCenterCard` optionally reads unread counts from `useOptionalTicketLive`. Counts are keyed by `external_id`; missing provider data, missing identifiers, and optimistic rows resolve to zero. The live provider owns masking the currently open ticket and clearing counts after read, so row components do not maintain duplicate unread state.

The list relies on live invalidation rather than interval polling for ticket updates. Focus, mount, reconnect, or another live event can trigger a fetch when a host does not provide a stream. A status-only change without an accompanying event may therefore wait until one of those refresh paths.

## Accessibility and Failure Handling

- Summary interaction uses a semantic button.
- `aria-expanded` and `aria-controls` are present only for expandable rows.
- Loading rows are marked as presentational, while optimistic rows expose `aria-busy`.
- Subject and shared form errors remain associated with their controls.
- Failed submissions preserve user-entered content for retry.
- Support-system availability is passed to both the creation form and ticket drawer actions.
- Sticky-header offsets are applied to both programmatic scroll and deep-linked rows.

## Integration Guidance

Use the default shell when the module owns the page container. Set `shell` to `false` when embedding inside an existing host layout to avoid nested page containers. Configure `backButton` when the embed's home route is not `/`, and use `title` to provide a host-specific hero label. Use `formLayout` to select the shared contact-form presentation while keeping ticket behavior unchanged.

For implementation-level prop tables, state transitions, and maintenance guidance, consult [Help Center List](help-center-list.md), [Help Center Card](help-center-card.md), and [Help Center Create Form](help-center-create-form.md).

## Source References

All three implementation files are supplied by the upstream library rather than defined in this application repository:

- [Help Center List source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/tickets/help-center-list.tsx)
- [Help Center Card source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/tickets/help-center-card.tsx)
- [Help Center Create Form source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/tickets/help-center-create-form.tsx)
- [Form layout context source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/tickets/help-center-form-layout-context.ts)

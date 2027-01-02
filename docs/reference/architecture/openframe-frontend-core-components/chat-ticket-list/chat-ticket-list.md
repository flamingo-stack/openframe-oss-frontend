# Chat Ticket List

The Chat Ticket List module provides a reusable, scrollable list for displaying chat-associated tickets. It belongs to the `@flamingo-stack/openframe-frontend-core` library and is consumed at runtime by the OpenFrame OSS Frontend web application.

The module keeps the list frame stable while ticket data is loading, loaded, or empty. It combines page-level loading state with an explicit loading prop, renders ticket rows through `ChatTicketItem`, and adds scroll-edge masking when the loaded list can scroll.

## Source and Ownership

- **Library:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** [`chat-ticket-list.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/chat-ticket-list.tsx)
- **Primary export:** `ChatTicketList`
- **Primary contract:** `ChatTicketListProps`
- **Runtime role:** Presentational React client component used by OpenFrame OSS Frontend applications

## Purpose

Chat Ticket List presents a titled group of ticket rows under the `Your Chats:` label. It is designed for hosts that already own ticket retrieval and pagination. The host supplies ticket records and may supply a click callback, while the list handles:

- Rendering one `ChatTicketItem` for each ticket.
- Suppressing the entire list when it is loaded and has no tickets.
- Rendering configurable skeleton rows during loading.
- Combining local loading state with the surrounding loading scope.
- Tracking whether the scroll viewport has content above or below the current position.
- Applying edge fades only to loaded, scrollable content.
- Forwarding a root `HTMLDivElement` ref and standard `HTMLAttributes<HTMLDivElement>`.

The component does not fetch tickets, paginate data, select a ticket, or own ticket state. Those responsibilities remain with the host application.

## Architecture Overview

Chat Ticket List is a thin composition layer around shared UI primitives and the ticket entity-card row.

```mermaid
flowchart TD
    Host["Host Application"] -->|"tickets and options"| List["Chat Ticket List"]
    Scope["Loading Scope Context"] -->|"page loading state"| List
    List -->|"loaded records"| Item["Chat Ticket Item"]
    List -->|"loading rows"| Loading["Loading Items"]
    List -->|"scroll measurements"| Fade["Scroll Fade"]
    Fade --> Mask["Edge Fade Mask"]
    Item -->|"row click"| Callback["onTicketClick callback"]
```

## Public API

### ChatTicketListProps

`ChatTicketListProps` extends `HTMLAttributes<HTMLDivElement>`, so standard root-element attributes such as `id`, `aria-*`, `data-*`, `style`, and `className` can be passed to the component.

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `tickets` | `ChatTicketItemData[]` | Required | Ticket records rendered as rows. |
| `onTicketClick` | `(ticketId: string) => void` | `undefined` | Optional callback invoked by a ticket row with its ticket identifier. |
| `isLoading` | `boolean` | `false` | Explicitly requests skeleton rows instead of ticket rows. |
| `skeletonCount` | `number` | `5` | Number of skeleton rows rendered while loading. |
| `className` | `string` | `undefined` | Additional classes applied to the root container through `cn`. |
| Other HTML attributes | `HTMLAttributes<HTMLDivElement>` | — | Forwarded to the root `div`. |

The exported constant `CHAT_TICKET_LIST_SKELETON_ROWS` is set to `5` and supplies the default skeleton count.

## Component Structure

The rendered structure has one stable outer frame and one interchangeable row source.

```mermaid
flowchart TD
    Root["Root flex column"] --> Heading["Your Chats heading"]
    Root --> Frame["Bordered overflow frame"]
    Frame --> Viewport["Scrollable viewport"]
    Viewport --> Loaded["Ticket rows"]
    Viewport --> Skeletons["Skeleton rows"]
    Loaded --> Row["Chat Ticket Item"]
    Skeletons --> LoadingRow["Chat Ticket Item in loading mode"]
```

### Root Frame

The root element is a vertically oriented flex container with a small gap between the heading and list frame. The forwarded ref points to this root `div`; it does not point to the internal scrolling viewport.

### Heading

The component always renders the `Your Chats:` text when the list is rendered. The heading is not rendered when the list is loaded and empty because the component returns `null` in that case.

### Scroll Viewport

The viewport is a full-height, vertically scrollable `div` with contained overscroll behavior. Its left and right borders are always present. Top and bottom borders, plus their rounded corners, are conditional:

- While loading, both top and bottom borders are shown.
- Once loaded, the top border is shown when the viewport is at the top or cannot scroll upward.
- Once loaded, the bottom border is shown when the viewport is at the bottom or cannot scroll downward.

## Loading Behavior

The effective loading state is the logical OR of the explicit prop and the ambient loading scope:

```text
isLoading = useLoadingScope() || isLoadingProp
```

This allows a host page to mark the whole page as loading without duplicating that state at every list call site. When loading is active:

1. The list frame and heading remain visible.
2. `LoadingItems` creates `skeletonCount` rows.
3. Each generated row is a `ChatTicketItem` with loading mode enabled.
4. Scroll masking is omitted from the viewport.
5. Top and bottom borders are forced on to frame the placeholder content.

The default of five rows is intentionally independent of a host page size. A host that knows its page size can pass that value as `skeletonCount`.

## Empty-State Behavior

When the effective loading state is false and `tickets` is empty, `ChatTicketList` returns `null`. This means the module does not render an empty-state message, placeholder, or heading for an empty loaded collection. The host decides whether another empty-state component should be shown.

An empty array still renders the loading frame when either loading source is active, so the component can show skeletons before the first ticket page arrives.

## Loaded Ticket Rendering

For a loaded, non-empty collection, the component maps each ticket to a `ChatTicketItem`:

- The ticket's `id` is used as the React key.
- The complete ticket record is passed through the `ticket` prop.
- The optional `onTicketClick` callback is passed to each row as `onClick`.
- The `data-loading-item` attribute is present on each rendered row, matching the loading-row marker used by the list.

The list does not transform, sort, filter, or deduplicate ticket records. The order supplied by the host is the order displayed.

## Scroll-Fade Processing

The component uses `useScrollFade<HTMLDivElement>()` to observe the internal viewport. The hook reports whether content exists above or below the current scroll position and exposes an `update` function.

The list calls `updateFade` on the viewport's `scroll` event. The shared hook also updates its measurements after layout, on resize, and when descendants or text change through observer callbacks. As a result, appended or resized ticket rows can update the fade state without a ticket-count effect in `ChatTicketList`.

For loaded content, `edgeFadeMask` receives the active edges and applies a CSS mask using `LIST_FADE_PX`:

- A top mask is enabled only when the user can scroll upward.
- A bottom mask is enabled only when the user can scroll downward.
- No mask style is applied when neither edge needs fading.
- Loading mode leaves the mask style undefined.

```mermaid
flowchart TD
    Viewport["Scrollable viewport"] --> Scroll["Scroll event"]
    Resize["Resize observer"] --> Measure["Scroll fade measurement"]
    Mutation["Mutation observer"] --> Measure
    Scroll --> Measure
    Measure --> Decision{{"Content beyond an edge?"}}
    Decision -->|"Yes"| Mask["Apply edge fade mask"]
    Decision -->|"No"| Border["Keep edge border visible"]
```

## Rendering Process

```mermaid
sequenceDiagram
    participant Host as Host Application
    participant List as Chat Ticket List
    participant Scope as Loading Scope
    participant Fade as Scroll Fade
    participant Row as Chat Ticket Item
    Host->>List: Render with tickets and options
    List->>Scope: Read ambient loading state
    List->>Fade: Attach viewport ref and measure edges
    alt Loading is active
        List->>Row: Render skeleton rows from skeletonCount
    else Loaded tickets are present
        List->>Row: Render one row per ticket
        Row-->>Host: Invoke onTicketClick with ticket id
    else Loaded ticket collection is empty
        List-->>Host: Render nothing
    end
```

## State Matrix

| Ambient loading | `isLoading` prop | Ticket collection | Result |
| --- | --- | --- | --- |
| `false` | `false` | Empty | No output (`null`). |
| `false` | `false` | Non-empty | Heading and loaded ticket rows. |
| `true` | Either | Empty or non-empty | Heading and skeleton rows. |
| `false` | `true` | Empty or non-empty | Heading and skeleton rows. |

The ambient loading scope takes effect even when the explicit prop is omitted or false.

## Host Integration

A host typically owns data loading and selection, then passes the current page to the component:

```tsx
<ChatTicketList
  tickets={tickets}
  isLoading={isTicketsLoading}
  skeletonCount={pageSize}
  onTicketClick={ticketId => openChatTicket(ticketId)}
  aria-label="Chat tickets"
/>
```

The example illustrates the public contract. The host remains responsible for implementing `tickets`, `isTicketsLoading`, `pageSize`, and `openChatTicket`.

## Responsibilities and Boundaries

### Responsibilities of Chat Ticket List

- Provide consistent list framing and the `Your Chats:` label.
- Switch between ticket rows and skeleton rows.
- Combine explicit and contextual loading state.
- Manage the internal scroll viewport reference.
- Track scroll-edge visibility and apply visual fades.
- Forward root attributes and the root ref.

### Responsibilities of the Host

- Fetch and page ticket data.
- Decide when the list is loading.
- Provide the ticket records in display order.
- Navigate to or open a ticket after `onTicketClick`.
- Render an alternative empty state when no loaded tickets exist.
- Choose a skeleton count when the default of five rows is not appropriate.

## Performance and Rendering Notes

- Ticket rows use stable ticket identifiers as React keys.
- Loading rows are generated from a numeric count and do not require ticket data.
- Scroll state is updated only when the measured edge state changes.
- Resize and mutation observers are managed by the shared scroll-fade hook and cleaned up when the component unmounts.
- The component avoids a separate ticket-count effect because the shared observers detect relevant content changes.
- The component is marked `'use client'`, so it must render in a client-capable React environment.

## Testing and Maintenance Guidance

Changes to this module should preserve the following observable behavior:

1. A loaded empty list returns no rendered output.
2. Either loading source renders the requested number of loading rows.
3. The default loading count remains five unless the public constant is intentionally changed.
4. Non-empty data produces one row per ticket and preserves the supplied order.
5. The ticket identifier is used for row identity and click callbacks receive the identifier.
6. Scroll-edge fades appear only when loaded content extends beyond the visible viewport.
7. Root HTML attributes and the forwarded root ref remain available to consumers.

When changing row appearance or ticket-specific interactions, update the `ChatTicketItem` implementation and its tests in the OpenFrame OSS Library rather than duplicating row logic in this list. When changing loading or fade behavior, verify the shared `LoadingItems`, `useLoadingScope`, `useScrollFade`, and `edgeFadeMask` contracts alongside this module.

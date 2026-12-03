# Tickets Ticket Linked Delivery Card

The Tickets Ticket Linked Delivery Card module renders the ClickUp delivery task associated with a HubSpot ticket. It adapts ticket-specific ClickUp data to the shared delivery-row presentation used elsewhere in the OpenFrame frontend, then exposes the server-composed delivery URL as a soft navigation target.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/tickets/ticket-linked-delivery-card.tsx) and runs in this repository's `apps/web` host.

## Purpose And Scope

The module has one focused responsibility:

1. Receive a `TicketClickupSummary` describing a delivery task linked to a ticket.
2. Normalize optional ticket fields into the shared `DeliveryItem` shape.
3. Render that item through the shared `DeliveryRow` component.
4. Wrap the row in the shared content-card frame styling.
5. Navigate to the supplied `delivery_href` when the row is selected.

It does not fetch ticket or ClickUp data, construct the delivery URL, mutate ticket state, or own delivery-list filtering. Those responsibilities belong to the surrounding ticket and delivery features.

## Architecture Overview

The component is an adapter at the boundary between ticket data and shared delivery presentation. The ticket-specific summary is converted locally, while visual rendering and navigation remain delegated to shared primitives.

```mermaid
flowchart LR
    TicketSurface["Ticket Surface"] --> Card["TicketLinkedDeliveryCard"]
    Card --> Normalize["DeliveryItem Mapping"]
    Normalize --> Row["DeliveryRow"]
    Row --> DeliveryList["Delivery List Destination"]
    Card --> Frame["Content Card Frame Styling"]
    DeliveryList --> Filter["Search Filter For External ID"]
```

### Component Relationships

- `TicketLinkedDeliveryCard` owns the mapping from `TicketClickupSummary` to `DeliveryItem`.
- `TicketLinkedDeliveryCardProps` defines the public input contract for the component.
- `DeliveryRow` owns the visible delivery-task row and receives the navigation target.
- `DeliveryItem` is the normalized shared model consumed by `DeliveryRow`.
- `CONTENT_CARD_SKELETON_FRAME_CLASS` supplies the outer content-card frame class.
- `TicketClickupSummary` is the ticket-domain summary type that supplies the source values.

The shared delivery row and delivery model are provided by the OpenFrame frontend core artifact rather than reimplemented in the host application.

## Public API

### TicketLinkedDeliveryCardProps

```typescript
export interface TicketLinkedDeliveryCardProps {
  clickup: TicketClickupSummary;
  className?: string;
}
```

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `clickup` | `TicketClickupSummary` | Yes | ClickUp delivery information linked to the ticket. |
| `className` | `string` | No | Additional classes appended to the outer content-card frame. |

The component does not define a separate loading or error prop. Loading and error states are expected to be handled by the parent ticket surface or by the data source before this card is rendered.

## Input And Normalized Data

The component creates a `DeliveryItem` with the following mapping:

| Source field | Normalized field | Fallback or behavior |
| --- | --- | --- |
| `clickup.external_id` | `id` | Used as the stable delivery identity. |
| `clickup.title` | `title` | Falls back to `Linked delivery task`. |
| `clickup.description` | `description` | Falls back to an empty string. |
| `clickup.status` | `status` | Falls back to `unknown`. |
| `clickup.status_color` | `statusColor` | Falls back to `#87909e`. |
| `clickup.task_type` | `taskType` | Falls back to `Request`. |
| `clickup.custom_item_id` | `customItemId` | Passed through when available. |
| `clickup.list_names` | `listNames` | Passed through when available. |
| `clickup.date_opened` | `dateOpened` | Falls back to `0`. |
| `clickup.date_updated` | `dateUpdated` | Falls back to `date_opened`, then `0`. |
| `clickup.date_closed` | `dateClosed` | Passed through when available. |
| `clickup.clickup_url` | `clickupUrl` | Falls back to an empty string. |
| `clickup.delivery_href` | `DeliveryRow.href` | Passed directly as the navigation target. |

This mapping keeps nullable or incomplete ticket payloads from forcing the shared row to handle ticket-specific fallback rules.

## Rendering Behavior

The render tree has two layers:

1. An outer `div` combines `CONTENT_CARD_SKELETON_FRAME_CLASS` with the optional `className`.
2. `DeliveryRow` receives the normalized item, the delivery destination, and the fixed caption `Linked delivery`.

```tsx
<div className={`${CONTENT_CARD_SKELETON_FRAME_CLASS} ${className ?? ''}`}>
  <DeliveryRow item={item} href={clickup.delivery_href} caption="Linked delivery" />
</div>
```

The component therefore presents one linked delivery task as a single row rather than rendering a complete delivery list. The shared row remains responsible for task-specific display details such as status, task type, dates, and available link behavior.

## Navigation And Deep Linking

The `delivery_href` value is composed upstream and passed to `DeliveryRow`. The implementation intentionally does not build a URL from the ClickUp summary.

The canonical destination is composed with the delivery section and the task external ID. Its query string contains the external ID as a search value, represented conceptually as:

```text
?search=<external_id>
```

This allows the destination list to open with the linked task filtered into view. Navigation uses the host-registered, environment-aware `next/link` shim through the shared row implementation. The intended result is a soft navigation that preserves the ticket route's React state and avoids unnecessary skeleton or query-cache resets when the user returns to the ticket.

```mermaid
sequenceDiagram
    participant User as User
    participant Card as TicketLinkedDeliveryCard
    participant Row as DeliveryRow
    participant List as Delivery List
    User->>Card: Select linked delivery
    Card->>Row: Provide item and delivery_href
    Row->>List: Soft navigate to delivery_href
    List->>List: Apply search using external ID
    List-->>User: Show matching delivery task
```

## Data Flow

```mermaid
flowchart TD
    Source["TicketClickupSummary"] --> Fields["Optional ClickUp Fields"]
    Fields --> Defaults["Apply Display Defaults"]
    Defaults --> Item["DeliveryItem"]
    Item --> Row["DeliveryRow"]
    Source --> Href["delivery_href"]
    Href --> Row
    Row --> Destination["Delivery List With Search Filter"]
```

The data flow is intentionally one-way. The card consumes an immutable render input and produces presentation plus navigation. No callback is exposed for updates, and no local state is required by the component.

## Fallback And Edge-Case Semantics

The mapping provides stable display values for partial ClickUp summaries:

- Missing titles display as `Linked delivery task`.
- Missing descriptions display as empty content.
- Missing statuses display as `unknown`.
- Missing status colors use the neutral color `#87909e`.
- Missing task types display as `Request`.
- A missing `date_updated` uses `date_opened`; if both are absent, the value is `0`.
- A missing opened date is represented as `0`.
- Missing ClickUp URLs become an empty string.
- Optional custom item, list, and closed-date values remain absent when the source does not provide them.

These defaults are presentation safeguards. They do not imply that the underlying ClickUp record has those values.

## Styling And Layout Contract

The outer wrapper uses `CONTENT_CARD_SKELETON_FRAME_CLASS`, which aligns the card with the content-card surfaces used by chat and related entity-card presentations. The optional `className` is appended after the shared class, allowing a host surface to add layout or spacing styles without replacing the standard frame.

The card itself does not define additional CSS, loading markup, or responsive behavior. Those concerns are inherited from the shared frame and `DeliveryRow` implementations.

## Runtime Dependencies

| Dependency | Role |
| --- | --- |
| `DeliveryItem` from the frontend core delivery types | Defines the normalized model required by `DeliveryRow`. |
| `CONTENT_CARD_SKELETON_FRAME_CLASS` from the frontend core entity-card primitives | Provides the outer content-card frame styling. |
| `DeliveryRow` from the frontend core shared delivery components | Renders the linked delivery task row. |
| `TicketClickupSummary` from the frontend core ticket types | Defines the ticket-side ClickUp summary input. |
| Host `next/link` shim | Provides environment-aware soft navigation through the shared row path. |

At the repository level, the frontend consumes the pinned `@flamingo-stack/openframe-frontend-core` package from the OpenFrame OSS Library. The component's source remains owned by that library, while this application supplies the host runtime and ticket surface.

## Integration Guidance

Use the component when a ticket payload contains a linked ClickUp delivery summary and the surrounding ticket view should expose that task as a compact, navigable card.

Recommended integration sequence:

1. Load or receive the ticket's ClickUp summary in the ticket feature.
2. Ensure the server-side delivery URL is available as `delivery_href`.
3. Pass the summary through the `clickup` prop.
4. Add only host-specific layout classes through `className` when needed.
5. Let `DeliveryRow` handle the destination interaction and shared delivery presentation.

Do not recreate the URL locally or duplicate the `DeliveryItem` conversion in the parent. Keeping those details inside this adapter preserves the canonical delivery deep-link behavior and keeps ticket surfaces consistent.

## Testing Considerations

Tests for this module should verify the observable contract rather than implementation details of the shared row:

- A complete `TicketClickupSummary` maps each field to the corresponding `DeliveryItem` field.
- Missing title, description, status, status color, task type, dates, and ClickUp URL receive the documented defaults.
- `delivery_href` is passed unchanged to `DeliveryRow`.
- The fixed caption is `Linked delivery`.
- The outer wrapper includes the shared frame class and preserves a supplied `className`.
- The component renders without local state or data-fetching side effects.

Navigation destination filtering belongs to the delivery-list and URL-composition tests. The card should be tested as a consumer of `delivery_href`, not as the owner of URL construction.

## Maintenance Notes

When changing this module, preserve the following invariants:

- Keep the display name and caption focused on the linked delivery relationship.
- Continue using the shared `DeliveryRow` rather than introducing a ticket-specific row variant.
- Preserve upstream ownership of `delivery_href` and the external-ID search mechanism.
- Maintain safe defaults for nullable ClickUp fields.
- Keep the outer content-card frame so ticket cards remain visually compatible with other entity-card surfaces.
- Update the source artifact and its pinned frontend-core dependency together when the shared `TicketClickupSummary` or `DeliveryItem` contracts change.

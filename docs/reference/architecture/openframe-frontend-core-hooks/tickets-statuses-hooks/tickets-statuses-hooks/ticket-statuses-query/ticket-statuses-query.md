# Ticket Statuses Query

The Ticket Statuses Query sub-module loads the server ticket-status configuration and presents it in the three shapes required by the Tickets Statuses Hooks module: system statuses for display, custom statuses for editing, and a complete snapshot for mutation diffs.

## Core Contract

`TicketStatusesData` contains:

- `systemStatuses`: ordered system-managed statuses.
- `customStatuses`: ordered editable statuses.
- `snapshot`: every status definition in server order.

The snapshot is important because the mutation layer compares the submitted custom rows with the exact server state that was loaded. It also preserves system rows used as reorder anchors.

## Query Behavior

`useTicketStatusesQuery` uses React Query with the ticket-status query key and sends `GET_TICKET_STATUSES_QUERY` to the GraphQL endpoint through the shared `apiClient`. The response is unwrapped by `extractGraphQlData`.

Before partitioning, definitions are copied and sorted by `position`. The comparator intentionally uses bytewise string comparison rather than locale-aware comparison because fractional-index positions are ordered identifiers, not human-readable labels.

```mermaid
flowchart TD
    Start["Request ticket statuses"] --> Fetch["POST GraphQL query"]
    Fetch --> Extract["Extract ticketStatuses"]
    Extract --> Sort["Sort by fractional-index position"]
    Sort --> Partition["Partition by isSystem"]
    Partition --> Result["Return systemStatuses, customStatuses, and snapshot"]
```

## Mapping Boundary

The query does not expose raw definitions as the primary editing model. System definitions are passed through `mapDefinitionToSystem`, while custom definitions are passed through `mapDefinitionToCustom`. Keeping this mapping at the query boundary lets the form work with the smaller custom-status shape while retaining the raw snapshot for persistence.

## Loading and Errors

React Query owns loading, caching, retry, and error state. The form consumes the query's `isLoading` state and exposes it to the view so the view can render its loading scope before status data has answered. The query itself does not display toasts or perform navigation.

## Related Responsibilities

The query only reads and normalizes data. Validation, dirty-state protection, replacement filtering, and writes belong to the [Ticket Statuses Form](../ticket-statuses-form/ticket-statuses-form.md) and [Ticket Statuses Mutations](../ticket-statuses-mutations/ticket-statuses-mutations.md) sub-modules.
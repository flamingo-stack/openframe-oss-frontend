# Tickets Statuses Hooks

The Tickets Statuses Hooks module provides the client-side data, form, and mutation orchestration for configuring ticket statuses. It separates server-owned system statuses from editable custom statuses, preserves the server snapshot needed for safe diffs, validates edits with the ticket-status schema, and synchronizes changes through GraphQL and React Query.

The module is implemented under `apps/web/src/app/(app)/tickets/statuses/hooks/` and is consumed by the ticket-status configuration view. Its runtime dependency is the OpenFrame frontend application and its shared frontend libraries, including the toast hook from `@flamingo-stack/openframe-frontend-core/hooks`.

## Module Scope

The module contains three cooperating hooks. The detailed documentation is organized below:

- [Ticket Statuses Query](tickets-statuses-hooks/ticket-statuses-query/ticket-statuses-query.md) loads and normalizes the ordered status definitions.
- [Ticket Statuses Mutations](tickets-statuses-hooks/ticket-statuses-mutations/ticket-statuses-mutations.md) creates, updates, reorders, and deletes statuses through GraphQL.
- [Ticket Statuses Form](tickets-statuses-hooks/ticket-statuses-form/ticket-statuses-form.md) coordinates form state, validation, replacement choices, submission, and navigation.

The module also relies on adjacent ticket-status types, queries, constants, transition rules, and query-key utilities. Those dependencies are referenced by their roles here; no unverified documentation links are introduced for them.

## Architecture Overview

```mermaid
flowchart TD
    View["Ticket Status Configuration View"] --> Form["useTicketStatusesForm"]
    Form --> Query["useTicketStatusesQuery"]
    Form --> Rules["Ticket Status Transition Rules"]
    Form --> Save["useSaveTicketStatusesMutation"]
    Form --> Delete["useDeleteTicketStatusMutation"]
    Query --> GraphQL["GraphQL API"]
    Save --> GraphQL
    Delete --> GraphQL
    Save --> Cache["React Query Cache"]
    Delete --> Cache
    Cache --> TicketViews["Ticket Lists and Boards"]
```

### Responsibilities by Layer

| Layer | Responsibility | Main contract |
| --- | --- | --- |
| Query | Fetch, sort, partition, and retain status definitions | `TicketStatusesData` |
| Form | Edit custom statuses without overwriting dirty local changes | `ReplacementOption` and form state |
| Mutations | Diff the form against the snapshot and issue minimal GraphQL operations | `SaveTicketStatusesInput` and `DeleteTicketStatusInput` |
| Cache coordination | Refresh statuses, transition rules, and ticket dialogs after writes | Ticket query keys and dialog invalidation |

## Data Flow

```mermaid
sequenceDiagram
    participant View as "Status Settings View"
    participant Form as "Form Hook"
    participant Query as "Statuses Query"
    participant API as "GraphQL API"
    participant Cache as "React Query Cache"

    View->>Form: Initialize status editor
    Form->>Query: Request ordered statuses
    Query->>API: Fetch ticket status definitions
    API-->>Query: Definitions with positions and system flags
    Query-->>Form: System statuses, custom statuses, snapshot
    Form-->>View: Render editable custom rows
    View->>Form: Submit valid changes
    Form->>API: Create, update, and reorder statuses
    API-->>Form: Persisted status results
    Form->>Cache: Invalidate statuses and transition rules
    Cache-->>View: Refetch current configuration
```

## Status Representation

`useTicketStatusesQuery` returns three complementary views of the same server response:

- `systemStatuses`: system-managed rows mapped from definitions with `isSystem` set.
- `customStatuses`: editable rows mapped from definitions without `isSystem`.
- `snapshot`: the complete ordered definition list retained as the comparison baseline for saving.

Definitions are sorted by their fractional-index `position` using bytewise string comparison. This avoids locale-dependent ordering and ensures that the UI and mutation planner operate on the same sequence.

## Save Lifecycle

The save mutation uses the snapshot as a baseline and performs operations in a deliberate order:

1. **Create** custom rows that do not exist in the snapshot. Temporary client identifiers are mapped to real server identifiers.
2. **Update** persisted rows whose name or color differs from the snapshot.
3. **Reorder** the final identifier sequence when the order changed or rows were created.
4. Return custom rows with real identifiers so the form can reset cleanly and stop reporting unsaved changes.

Deletes are intentionally separate. A delete may need to reassign tickets to an existing replacement status, so it executes immediately through its own mutation rather than being mixed into the create/update/reorder batch.

## Cache and User Feedback

Successful saves invalidate the statuses and transition-rule queries and show a success toast. Successful deletes additionally invalidate all dialog queries because tickets formerly assigned to the deleted status may have moved to the replacement status. Failures from either mutation are converted into destructive error toasts, preserving the server error message when it is an `Error` instance.

## Form Safety Rules

The form adopts server data only while it is pristine. A ref tracks the latest dirty state so the data-reset effect depends on query data rather than on every dirty-state transition. This prevents a save reset from briefly replacing newly saved ordering with a stale pre-refetch snapshot.

Replacement choices are filtered through the transition-rule matrix. A deleted status cannot be replaced by itself, and only statuses listed as valid destinations from that status are offered.

## Operational Considerations

- The status query can be disabled through its `enabled` option when the containing view is not ready to fetch.
- The form exposes `canDelete` only when more than one custom status exists.
- Validation errors are recursively collected and deduplicated before being displayed in a toast.
- The first custom status is anchored relative to neighboring system statuses when reordering is required.
- GraphQL responses are unwrapped through the shared response extractor before their typed payloads are returned.

## External Dependencies

The repository consumes the OpenFrame frontend core package at the pinned prerelease reference recorded by the repository ecosystem metadata: `@flamingo-stack/openframe-frontend-core` at `0.0.1124`. This module uses its toast hook. The application also uses React Hook Form, Zod resolver integration, React Query, and Next.js navigation for local form and request orchestration.

The application publishes the `openframe_console` Cargo artifact at version `0.1.0`; this hook module is part of the web application and is not itself a separately published artifact.

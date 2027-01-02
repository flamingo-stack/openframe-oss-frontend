# Ticket Statuses Mutations

The Ticket Statuses Mutations sub-module translates custom-status edits into minimal GraphQL operations and coordinates cache invalidation and user feedback after writes.

## Mutation Contracts

`SaveTicketStatusesInput` contains the submitted `customStatuses` and the server `snapshot` used as the diff baseline. `DeleteTicketStatusInput` contains the status `id` and an optional `replacementStatusId` for ticket reassignment.

## Save Algorithm

The save operation is intentionally sequential:

1. **Create missing rows.** Any submitted custom row absent from the non-system snapshot is created with its name and color. Temporary IDs are mapped to returned server IDs.
2. **Update changed rows.** Persisted rows are compared field by field. An update is sent only when name or color changed.
3. **Reorder the final sequence.** The operation resolves temporary IDs, compares the resulting order with the snapshot order, and sends reorder operations only when needed.
4. **Return normalized rows.** Submitted rows are returned with real IDs, allowing the form to reset without temporary identifiers.

```mermaid
flowchart TD
    Input["Submitted custom statuses and snapshot"] --> Create["Create rows missing from snapshot"]
    Create --> Update["Update changed persisted rows"]
    Update --> Resolve["Resolve temporary IDs"]
    Resolve --> Compare["Compare final order with snapshot"]
    Compare --> Decision{{"Order changed or rows created?"}}
    Decision -->|"Yes"| Reorder["Send reorder operations"]
    Decision -->|"No"| Return["Return normalized custom rows"]
    Reorder --> Return
```

## Reordering Semantics

Reorders are expressed relative to neighboring statuses. The first custom row is placed before the next custom row when one exists. If it is the only custom row, it is placed after the system row that should precede the custom group. Later custom rows are placed after the previously processed custom row.

`precedingSystemId` finds the system row immediately before the existing custom group. When no custom group exists, it anchors below the row before the first closing system status, such as `RESOLVED` or `ARCHIVED`. It falls back to the last system row when necessary.

## Delete Behavior

Deletion is a separate GraphQL mutation because ticket reassignment must target a status that already exists on the server. The input may include a valid replacement status selected by the form. On success, the module invalidates status and transition-rule queries, invalidates all dialog queries so ticket views reflect reassignment, and displays a success toast.

## Cache and Error Handling

The save and delete hooks use React Query mutations. Save success invalidates the statuses and status-transition-rules keys. Delete success performs the same invalidations plus dialog invalidation. Both hooks display destructive error toasts and preserve an `Error` message when available.

The low-level `runStatusMutation` helper posts a typed GraphQL response to the shared GraphQL endpoint, extracts the response payload, and selects the operation-specific result key. This keeps create, update, and reorder request handling consistent.

## Relationship to the Form

The [Ticket Statuses Form](../ticket-statuses-form/ticket-statuses-form.md) supplies the snapshot, invokes save and delete mutations, resets after a successful save, and handles navigation. The [Ticket Statuses Query](../ticket-statuses-query/ticket-statuses-query.md) supplies the ordered baseline.
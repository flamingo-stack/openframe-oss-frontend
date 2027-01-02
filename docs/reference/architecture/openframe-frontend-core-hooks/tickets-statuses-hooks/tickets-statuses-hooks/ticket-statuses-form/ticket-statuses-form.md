# Ticket Statuses Form

The Ticket Statuses Form sub-module composes the query, transition-rule query, mutations, React Hook Form, validation, toast feedback, and navigation into the controller used by the ticket-status settings view.

## Form Initialization

`useTicketStatusesForm` creates a `TicketStatusesPayload` form with Zod validation through `zodResolver(ticketStatusesSchema)`. The default custom-status list is empty. A React Hook Form field array manages editable custom rows and uses `_key` as its stable field key.

The hook returns the form instance, field array, mutations, submit handlers, loading state, system statuses, persisted custom IDs, and replacement-option logic. The view can therefore remain presentational while this hook owns orchestration.

## Protecting In-Progress Edits

Server data is adopted only while the form is pristine. The hook stores `formState.isDirty` in a ref updated after commit, then keys the reset effect on query data. This avoids two failure modes:

- A refetch clobbering edits that a user is still making.
- A successful save resetting the form and immediately reapplying stale pre-refetch data, causing a visible order flicker.

After a successful save, the form is reset with server-backed rows returned by the mutation. The next query refetch can then safely repopulate the form with real IDs.

## Replacement Options

`ReplacementOption` contains an `id`, `name`, and `color`. The hook derives all options from the query snapshot, then `replacementOptionsFor(statusId)` filters them using transition rules:

- no status ID produces no choices;
- the deleted status cannot replace itself;
- only destinations in the rule matrix for the deleted status are included.

This keeps ticket reassignment aligned with the same transition constraints used elsewhere in the ticket lifecycle.

```mermaid
flowchart TD
    Snapshot["Status snapshot"] --> Options["Build replacement options"]
    Rules["Transition-rule matrix"] --> Filter["Filter allowed destinations"]
    Options --> Filter
    Status["Status being deleted"] --> Filter
    Filter --> View["Replacement selector"]
```

## Submission Flow

A valid submission sends custom statuses and the query snapshot to the save mutation. When the mutation succeeds, the form resets with the returned rows and navigates back to the ticket list through `safeBackOrReplace` and the configured ticket-list route.

An invalid submission recursively walks nested `FieldErrors`, collects string messages, removes duplicates, and displays them in a destructive validation toast. If no field message is available, it falls back to `Please review highlighted fields.`

## Deletion Capability

The hook exposes `canDelete`, which is true only when more than one custom row exists. This prevents the editor from removing its final custom status through the standard UI guard. Actual deletion still runs through the delete mutation and may include a replacement status.

## Returned State

| Return value | Purpose |
| --- | --- |
| `form` | React Hook Form controller and validation state |
| `fieldArray` | Operations and fields for custom status rows |
| `saveMutation` | Save pending, success, and error state |
| `deleteMutation` | Delete pending, success, and error state |
| `onValidSubmit` | Save and post-save navigation handler |
| `onInvalidSubmit` | Deduplicated validation feedback handler |
| `isLoading` | Query loading state for the view |
| `systemStatuses` | Read-only system status presentation data |
| `persistedCustomIds` | IDs that already exist on the server |
| `replacementOptionsFor` | Valid replacement choices by status ID |

## Relationship to Other Sub-Modules

The form reads normalized data from the [Ticket Statuses Query](../ticket-statuses-query/ticket-statuses-query.md), delegates persistence to the [Ticket Statuses Mutations](../ticket-statuses-mutations/ticket-statuses-mutations.md), and depends on the adjacent transition-rule hook to constrain replacement choices.
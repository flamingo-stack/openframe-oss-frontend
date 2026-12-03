# Schedule Hooks

The Schedule Hooks sub-module coordinates schedule form submission, lifecycle mutations, device assignment, device facets, script autocomplete, and targeting-mode transitions.

## Responsibilities

- Validate and create or update schedules through Relay mutations.
- Preserve trigger-dependent timing, recurrence, offline behavior, and reconnect-window semantics.
- Archive and restore schedules while refreshing paged schedule lists.
- Apply individual device assignments optimistically and refresh server-resolved bulk changes.
- Load assigned and available device facets without narrowing the facet query.
- Debounce script autocomplete while keeping the form out of Suspense.
- Commit the switch from criteria targeting back to explicit targeting with a complete PUT-style payload.

## Cache Strategy

Single-device changes can patch one row and its count optimistically. Bulk operations and criteria or selection-mode changes can alter a whole server-resolved set, so they refresh or invalidate Relay records instead of guessing membership.

```mermaid
flowchart LR
    Form["Schedule Form"] --> Save["Create Or Update"]
    Detail["Schedule Detail"] --> Archive["Archive Or Restore"]
    Detail --> Assignment["Device Assignment"]
    Detail --> Filters["Scoped Facets"]
    Detail --> Mode["Selection Mode"]
    Save --> Relay["Relay Store And API"]
    Archive --> Relay
    Assignment --> Relay
    Filters --> Relay
    Mode --> Relay
```

## Detailed Reference

See the generated [Schedule Hooks reference](../../../schedule-hooks.md) for hook contracts, payload construction, optimistic updates, invalidation rules, and control flows.

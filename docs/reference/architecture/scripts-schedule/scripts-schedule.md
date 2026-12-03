# Scripts Schedule

The Scripts Schedule module provides the web experience for defining, targeting, monitoring, and maintaining recurring or event-driven script execution schedules. It combines schedule configuration, script-specific runtime parameters, device targeting, archive and restore actions, and execution observability behind Relay-backed React components and hooks.

## Purpose and Scope

A schedule is an ordered recipe of scripts plus the conditions under which those scripts run. The module supports two broad trigger models:

- **Date-time schedules**, which run at a configured instant and optionally repeat.
- **Device-online schedules**, which dispatch when a targeted device reconnects and therefore do not expose an aggregate schedule-fire view.

The module also supports two targeting models: an explicit list of assigned devices and a criteria-based rule over organizations, device types, and operating-system types. The schedule form preserves the distinction between inherited script defaults and per-schedule overrides for arguments and environment variables.

## Architecture Overview

The module is organized into three cooperating layers:

1. **Presentation components** render confirmation dialogs, schedule detail tabs, script cards, run tables, and execution history.
2. **Mutation and query hooks** coordinate Relay operations, optimistic updates, pagination, filtering, validation, and user feedback.
3. **Utility models** translate stored criteria and script parameters into editor state and mutation inputs while preserving inheritance and PUT semantics.

```mermaid
flowchart TD
    Page["Schedule pages"] --> Components["Schedule components"]
    Page --> Hooks["Schedule hooks"]
    Components --> Shared["Shared script and execution UI"]
    Hooks --> Relay["Relay queries and mutations"]
    Hooks --> Utils["Schedule utility models"]
    Utils --> Form["Validated schedule form"]
    Relay --> Backend["Script schedule API"]
    Backend --> Devices["Assigned or criteria-matched devices"]
    Backend --> Runs["Schedule runs and executions"]
```

## Core Workflows

### Create or Update a Schedule

The edit form validates the schedule locally, combines date and time into the backend representation, converts platform identifiers to schema enums, and submits either a create or update mutation. Script order is significant: the order of the selected script IDs becomes the execution order. A successful create redirects to device assignment, while a successful update returns to the schedule details page.

Event-driven schedules omit timing and force offline behavior to the skip default. Date-time schedules may carry recurrence and a reconnect retry window when the selected offline behavior supports it. The form deliberately sends the complete writable schedule payload on update so fields are not accidentally cleared or reinterpreted.

### Select Scripts and Parameters

The schedule script picker uses debounced, server-side autocomplete constrained by supported platforms. Each selected script contributes its defaults to the editor. The schedule may override arguments and environment variables independently; unchanged fields remain `null` in the sparse override list and continue inheriting future edits to the source script.

The schedule script card presents the effective values that will run. On larger screens it can reveal the read-only source editor, while smaller screens prioritize arguments and environment variables and provide a link to script details.

### Target Devices

Explicit targeting supports individual add and remove actions, bulk add and remove operations, and criteria-based targeting. Single-device changes are applied optimistically to the Relay store. Bulk operations and criteria changes invalidate or refresh the relevant connections because the server resolves the complete assignment set.

Criteria are interpreted as an AND across dimensions and an OR within each dimension. An empty dimension means no restriction. The same criteria shape is converted to a device filter for server-backed previews, preventing the client from duplicating matching logic.

### Inspect Runs and Executions

The detail view exposes tabs for scheduled scripts, assigned devices, schedule runs, and execution history. The runs tab is available for date-time schedules and shows one aggregate row per schedule fire, including status, device response progress, and initiator. Execution history is the flat per-script-per-device view and is available for all triggers.

Execution history uses the `exec` URL parameter namespace for search, facets, dates, sorting, and pagination. A defensive null-node guard prevents an evicted Relay record from taking down the table.

### Archive and Restore

Archiving moves a schedule out of active schedules and prevents it from running. Restore returns it to the active state. Confirmation dialogs communicate that the operation is reversible, while the archive hook updates the schedule record and marks schedule lists stale so paged list views re-read the correct collection.

## Component Areas

- [Schedule Components](scripts-schedule/schedule-components/schedule-components.md) documents the detail tabs, run table model, execution history, archive and restore dialogs, and responsive script cards. Its expanded generated reference is [Schedule Components Reference](schedule-components.md).
- [Schedule Hooks](scripts-schedule/schedule-hooks/schedule-hooks.md) documents form submission, archive mutations, device assignment, scoped filters, autocomplete, and selection-mode transitions. Its expanded generated reference is [Schedule Hooks Reference](schedule-hooks.md).
- [Schedule Utilities](scripts-schedule/schedule-utils/schedule-utils.md) documents criteria normalization, equality, filtering, and sparse per-script parameter serialization. Its expanded generated reference is [Schedule Utilities Reference](schedule-utils.md).

## Data and State Boundaries

The module uses Relay as the source of server state and React state for transient editor behavior:

| Boundary | Responsibility |
| --- | --- |
| Relay queries | Read schedule details, scripts, device sets, facets, runs, and execution history. |
| Relay mutations | Create, update, archive, restore, assign, unassign, and change targeting. |
| Optimistic store updates | Make individual device assignment changes immediately visible. |
| Record invalidation | Force a network read when criteria or selection mode changes alter the meaning of cached device rows. |
| URL parameters | Persist tab selection, table filters, search, sorting, and cursors across navigation and refreshes. |
| Form state | Hold normalized editor values until validation and submission. |

## Trigger-Dependent Navigation

```mermaid
flowchart LR
    Schedule["Schedule details"] --> Trigger{{"Event-driven trigger?"}}
    Trigger -->|"Yes"| Scripts["Scheduled Scripts"]
    Trigger -->|"Yes"| Devices["Assigned Devices"]
    Trigger -->|"Yes"| History["Execution History"]
    Trigger -->|"No"| Runs["Schedule Runs"]
    Trigger -->|"No"| History
    Runs --> RunDetail["Run details"]
    History --> Filters["Search, facets, and paging"]
```

## Operational Invariants

- A device-online schedule has no aggregate schedule-fire list; its useful observability is execution history.
- A schedule’s script list is ordered, and that order is sent as the mutation payload order.
- `null` script arguments or environment variables mean inheritance, while an empty array means an intentional empty override.
- Criteria arrays are sent even when empty so a previously constrained dimension can be cleared.
- Bulk assignment and targeting-mode changes must refresh or invalidate cached device connections.
- Archive and restore are reversible status transitions, not destructive deletion.

## Dependencies

The module consumes shared script, execution, device-filter, table, dialog, icon, and form primitives from `@flamingo-stack/openframe-frontend-core`, and uses the repository’s generated Relay schema types and GraphQL operations for server communication. No external route is asserted here; navigation uses the repository’s central `routes` helper.

## Maintenance Guidance

When adding a schedule detail tab, register its label, icon, and body together in the schedule tab definition. Preserve the trigger-dependent removal of the runs tab. When changing assignment behavior, distinguish incremental row mutations from wholesale server-resolved operations and update invalidation or refresh behavior accordingly. When changing script parameter serialization, preserve per-field inheritance and the difference between `null` and an empty list.

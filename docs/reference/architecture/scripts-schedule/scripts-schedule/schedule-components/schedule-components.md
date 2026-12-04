# Schedule Components

The Schedule Components sub-module renders the Scripts Schedule presentation layer: lifecycle confirmations, trigger-aware detail tabs, schedule-run columns, execution history, and responsive scheduled-script cards.

## Responsibilities

- Render archive and restore confirmation dialogs without owning mutations.
- Register the Scheduled Scripts, Assigned Devices, Schedule Runs, and Execution History tab bodies.
- Remove Schedule Runs for event-driven schedules.
- Load schedule-scoped execution history with `exec`-prefixed paging and filter state.
- Present run status, response progress, initiator identity, copy actions, and run-detail navigation.
- Show effective script arguments and environment variables, with responsive source-editor behavior.

## Key Invariants

- Execution History is the flat per-script-per-device view.
- Schedule Runs is the aggregate per-fire view and is unavailable for device-online triggers.
- Loading columns preserve the loaded table shape.
- `null` Relay edges are skipped defensively.
- Desktop cards prewarm and retain the read-only source editor; phone cards expose parameters instead.

```mermaid
flowchart TD
    Registry["Schedule Tab Registry"] --> Scripts["Scheduled Scripts"]
    Registry --> Devices["Assigned Devices"]
    Registry --> Runs["Schedule Runs"]
    Registry --> History["Execution History"]
    Runs --> RunTable["Run Columns And Actions"]
    History --> ExecutionTable["Paged Execution Table"]
    Scripts --> Card["Responsive Script Card"]
```

## Detailed Reference

See the generated [Schedule Components reference](../../../schedule-components.md) for the component contracts, tab behavior, Relay paging model, run-row fields, and responsive interaction details.

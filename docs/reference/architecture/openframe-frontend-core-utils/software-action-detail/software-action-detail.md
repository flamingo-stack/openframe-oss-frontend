# Software Action Detail

The Software Action Detail module coordinates the expansion state of result panels inside the software-action table. Its core is the `useResultPhases` hook and the `ResultPhasesContext` context, which keep row-level collapse transitions stable while allowing result cells to read current state without rebuilding the table's column definitions.

The module is intentionally focused on presentation state. It does not fetch software actions, submit actions, or interpret action results. Those responsibilities belong to the surrounding software action list and form flows.

## Purpose and Scope

Software action rows can expose a result panel beneath their primary cells. The module provides the state machine adapter needed to:

- Track the transition phase for each row by row identifier.
- Mount a result panel while it is opening, open, or closing.
- Remove a panel after its closing transition completes.
- Toggle one row without changing the identity of the table's column definitions.
- Make live phase state available to result cells through React context.

The state is held in a `ReadonlyMap<string, ResultPhase>`. A missing row entry means that the panel is not mounted.

## Architecture Overview

```mermaid
flowchart TD
    ActionTable["Software Action Table"] --> Provider["Result Phases Context Provider"]
    Provider --> Hook["useResultPhases Hook"]
    Hook --> PhaseMap["Map of Row IDs to Collapse Phases"]
    ResultCell["Result Cell"] --> ContextHook["useResultPhasesContext"]
    ContextHook --> Provider
    ResultCell --> Toggle["toggle(row ID)"]
    Toggle --> Hook
    CollapseEnd["Collapse Transition End"] --> Collapsed["collapsed(row ID)"]
    Collapsed --> Hook
```

The table owns the integration boundary: it supplies the binding through `ResultPhasesContext.Provider`, while each result cell consumes the binding through `useResultPhasesContext`. The context avoids placing changing phase values inside a column-definition closure.

## Core Components

### `ResultPhase`

`ResultPhase` is an alias for the `CollapsePhase` type imported from the shared collapse-phase hook. The source code does not define the phase literals locally, which keeps this module aligned with the collapse transition state machine used by the rest of the application.

A row's phase is stored only while its result panel is relevant to rendering. The implementation treats an absent map entry as the unmounted state.

### `ResultPhases`

`ResultPhases` is the return contract of `useResultPhases`:

- `phases`: an immutable-facing map from row IDs to result phases.
- `toggle(id)`: opens a closed panel or begins closing an open panel.
- `collapsed(id)`: removes a row after its closing transition has finished.

The `ReadonlyMap` type communicates that consumers should read state rather than mutate the hook's state directly.

### `ResultPhasesBinding`

`ResultPhasesBinding` is the narrower contract exposed to result cells. It contains only:

- `phases` for reading the current phase.
- `toggle` for changing the selected row.

`collapsed` is intentionally excluded from this binding. Completion is an integration callback handled by the component that owns the collapse transition, not by ordinary result-cell interaction.

### `ResultPhasesContext`

`ResultPhasesContext` is created with a `null` default. A provider must be present above every consumer. Keeping the default nullable makes missing provider wiring fail explicitly instead of silently producing an invalid panel state.

### `useResultPhasesContext`

`useResultPhasesContext` reads the current binding and throws an error when no provider exists. This gives integration failures a direct diagnostic message: `useResultPhasesContext: no ResultPhasesContext.Provider above`.

## State Model

The hook stores only mounted or transitioning panels. The effective state model is:

```mermaid
stateDiagram-v2
    [*] --> Absent
    Absent --> Opening: toggle
    Opening --> Open: after paint
    Open --> Closing: toggle
    Closing --> Absent: collapse completed
    Opening --> Closing: toggle again
    Closing --> Opening: toggle again
```

The exact transition behavior for `CollapsePhase`, `toggledPhase`, and `afterPaint` is supplied by the shared collapse-phase utility. In this module, those helpers are used to preserve the intended transition lifecycle:

1. `toggle` computes the next phase from the row's current phase.
2. Opening is promoted to `open` after a paint boundary.
3. `collapsed` removes the row only if it is still closing.

The guarded removal is important when a user toggles the same row again before its closing animation ends. A stale completion callback must not remove a panel that has already reopened.

## State Update Mechanics

### Immutable Map Updates

The private `withPhase` helper clones the current map before changing it. It either sets the row's phase or deletes the row when the supplied phase is absent. This provides a new state object for React while preserving all other rows' phases.

Conceptually, the operation is:

```typescript
function withPhase(
  phases: ReadonlyMap<string, ResultPhase>,
  id: string,
  phase: ResultPhase | null,
): ReadonlyMap<string, ResultPhase> {
  const next = new Map(phases)
  if (phase) next.set(id, phase)
  else next.delete(id)
  return next
}
```

The implementation uses functional state updates, so a sequence of rapid row interactions is evaluated against the latest map rather than a stale render snapshot.

### Opening a Panel

When `toggle(id)` is invoked for a row without a phase, `toggledPhase` produces the opening phase and the row is inserted into the map. The panel can therefore mount before the opening transition is displayed.

`afterPaint` schedules a follow-up update. It changes the row from `opening` to `open` only if that row is still opening. The conditional check prevents the scheduled callback from overriding a newer interaction.

### Closing a Panel

When `toggle(id)` is invoked for an open row, the hook changes its phase to closing. The row remains in the map during the transition so the panel can render its closing state.

After the visual transition ends, the owner calls `collapsed(id)`. The hook deletes the row only when its current phase is `closing`; otherwise it leaves the newer state untouched.

## Component Interaction Flow

```mermaid
sequenceDiagram
    participant Cell as Result Cell
    participant Context as Result Phases Context
    participant Hook as useResultPhases
    participant Browser as Paint Scheduler
    participant Panel as Result Panel

    Cell->>Context: Read phases and toggle
    Cell->>Hook: toggle(row ID)
    Hook-->>Cell: Store opening or closing phase
    Cell->>Panel: Render panel for stored phase
    Hook->>Browser: Schedule after paint
    Browser-->>Hook: Complete opening phase
    Hook-->>Panel: Render open phase
    Panel-->>Hook: Report collapse completion
    Hook-->>Panel: Remove closing row from map
```

## Data Flow

```mermaid
flowchart LR
    User["User Selects Result Toggle"] --> Cell["Result Cell"]
    Cell --> Toggle["toggle(row ID)"]
    Toggle --> Transition["toggledPhase(current phase)"]
    Transition --> Map["Updated Phase Map"]
    Map --> Context["Context Binding"]
    Context --> Cell
    Map --> Panel["Mounted Result Panel"]
    Panel --> Completion["Collapse Completion Callback"]
    Completion --> Cleanup["collapsed(row ID)"]
    Cleanup --> Map
```

The map is the single source of truth for whether a result panel is mounted and which transition phase it should display. The result cell does not need to own a separate boolean for visibility.

## Why Context Is Required

The source comment identifies a specific TanStack Table integration constraint. A column's `cell` function is rendered as a component, and its identity affects whether cells are unmounted and remounted. If the column definition closed over changing phase state, every toggle could rebuild the definition and remount cells across the table.

That behavior would cause interaction artifacts such as:

- Lost hover state.
- A chevron or label jumping directly to its final state.
- Collapse transitions not animating from the current visual state.
- Unnecessary remounts in unrelated rows.

The module keeps column definitions stable and lets the cell read live values from `ResultPhasesContext`. This separates stable table configuration from changing row interaction state.

## Integration Contract

A table integration should follow this sequence:

1. Call `useResultPhases` in a component that surrounds the software action table.
2. Pass the returned `phases` and `toggle` as a `ResultPhasesBinding` to `ResultPhasesContext.Provider`.
3. Let result cells call `useResultPhasesContext` rather than closing over phase state in column definitions.
4. Look up the current row's phase by its stable row identifier.
5. Keep the result panel mounted while a phase is present.
6. Call `collapsed(rowId)` from the transition owner when a closing animation completes.

The provider value should be stable where practical, but correctness depends primarily on preserving the column definitions and using the context for live state.

## Invariants and Edge Cases

### Missing Row Entry Means Unmounted

A row absent from `phases` must not retain a result panel. This prevents a collapsed sub-row from lingering beneath the table cells.

### Updates Are Scoped by Row ID

Each operation targets one identifier. Updating one result panel preserves the phase entries for every other row.

### Completion Is Conditional

`collapsed` removes only a row whose current phase is `closing`. This protects against an old transition callback deleting a panel that was reopened before the callback ran.

### Rapid Repeated Toggles

Repeated toggles are processed with functional updates. The hook therefore derives each next phase from the most recent map. The scheduled opening callback also checks the current phase before promoting it to open.

### Provider Misconfiguration

Calling `useResultPhasesContext` outside its provider throws immediately. This is preferable to a null binding because the failure identifies the missing integration boundary.

## Relationship to the Software Action Feature

The Software Action Detail module is the presentation-state layer for software action results. It sits between the action table's result cells and the shared collapse-phase utility:

```mermaid
flowchart TD
    FormFlow["Software Action Form Flow"] --> ActionSubmission["Action Submission"]
    ActionSubmission --> ActionList["Software Action List"]
    ActionList --> Detail["Software Action Detail"]
    Detail --> Collapse["Shared Collapse Phase Utility"]
    Detail --> ResultPanels["Row Result Panels"]
    ActionList --> Status["Action Status Presentation"]
```

The module tree also places the detail flow beside software action list and software action form hooks. Those neighboring areas provide action data and submission behavior, while Software Action Detail manages how an individual result is revealed and removed from the table layout.

## Source Reference

The implementation is in [`use-result-phases.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/software/components/action-detail/use-result-phases.ts).

## Maintenance Guidance

When changing this module:

- Preserve the absent-entry meaning of an unmounted panel.
- Keep state updates functional so rapid interactions remain ordered.
- Do not close changing phase state over TanStack column definitions.
- Keep the `collapsed` guard so stale transition callbacks cannot remove reopened panels.
- If the shared `CollapsePhase` contract changes, update the alias and verify the opening and closing transitions together.
- Keep the provider error explicit so missing context wiring is diagnosed at the call site.

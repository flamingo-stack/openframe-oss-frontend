# Scripts Shared

The Scripts Shared module provides the reusable presentation, state-management, editing, and data-mapping primitives used by the Scripts area of the OpenFrame web application. It centralizes execution-history behavior, initiator identity rendering, script editing, argument and environment-variable presentation, top-level Scripts navigation, and translation between Relay data and form payloads.

The module is deliberately shared by the script, schedule, execution-detail, and software-action surfaces. Its main design goal is to keep visual conventions and data semantics consistent while allowing each consuming page to retain ownership of its query and route-specific behavior.

## Responsibilities

- Render execution history with server-backed filters, date bounds, sorting, pagination, infinite scroll, loading states, and responsive card/grid layouts.
- Normalize execution records and initiator identities into UI-oriented models.
- Provide a CodeMirror-based editor with shell-aware syntax highlighting, read-only mode, cursor preservation, external synchronization, and line-ending preservation.
- Render script arguments and environment variables with explicit empty, flag, and secret states.
- Translate script forms to and from GraphQL-compatible shell, platform, privilege, argument, environment-variable, and tag representations.
- Keep Scripts and Schedules navigation route-based rather than query-parameter-based.

## Architecture Overview

```mermaid
flowchart TD
    ScriptPages["Script and Schedule Pages"] --> SharedShell["Executions Tab Shell"]
    SharedShell --> ExecutionTable["Executions Table"]
    ExecutionTable --> ExecutionHelpers["Execution Helpers"]
    ExecutionTable --> Facets["Facet Options"]
    ExecutionTable --> InitiatorIdentity["Initiator Identity"]
    ScriptPages --> ScriptEditor["Script Editor View"]
    ScriptPages --> ParamRows["Script Parameter Rows"]
    ScriptPages --> Mappers["Script Mappers"]
    ScriptsNavigation["Scripts Tab Navigation"] --> ScriptPages
    ExecutionTable --> FrontendCore["Frontend Core UI and Feature Components"]
    ScriptEditor --> CodeMirror["CodeMirror Language and Editor Extensions"]
    Mappers --> GraphQL["Generated GraphQL Enums and Inputs"]
```

## Data Flow

Execution data is selected by the route-specific Relay query, transformed into `UiExecution`, and then supplied to the shared table. URL-backed controls are converted into query filters and sort variables. Facets returned by the server become filter options, while client-side narrowing is used only when a consuming page must reserve the server search field for another scope.

```mermaid
sequenceDiagram
    participant Page as "Route Page"
    participant Shell as "Executions Shell"
    participant Query as "Relay Query"
    participant Table as "Executions Table"
    participant User as "User"
    Page->>Shell: Provide query wiring and route scope
    Shell->>Query: Send filters, search, sort, and cursor
    Query-->>Shell: Return executions and facets
    Shell->>Table: Provide normalized rows and controls
    User->>Table: Search, filter, sort, or change page
    Table->>Shell: Report control change
    Shell->>Query: Defer updated variables and preserve visible rows
```

## Sub-Modules

- [Execution History](execution-history.md) — shared execution models, table behavior, facets, paging, URL state, and execution presentation helpers.
- [Script Editing](script-editing.md) — CodeMirror editing, parameter rows, and form/model translation.
- [Scripts Navigation](scripts-navigation.md) — route-based navigation between Scripts and Schedules.

## Integration Boundaries

### Script and Schedule Pages

The script and schedule pages supply the Relay operation, connection key, and route-specific scope. The shared execution shell owns the common controls and state transitions, while the caller renders the returned state against its own query result.

### Frontend Core

The module consumes shared table, loading, filtering, avatar, editor-adjacent, and execution-cell components from `@flamingo-stack/openframe-frontend-core`. Those components provide the visual primitives; Scripts Shared supplies the domain-specific row models, mappings, and orchestration.

### GraphQL Schema

Generated schema enums define shell, operating-system, privilege, and execution-status values. The mapping layer intentionally derives or validates conversions against those enums so stale UI values cannot silently enter query or mutation payloads.

## Loading and Error-Resilient Behavior

The execution table has a stable loading column definition so loading rows and loaded rows preserve the same geometry. Deferred query variables keep previous rows visible and dimmed while a new result is fetched. Empty states distinguish an entirely unused list from a list narrowed by search or filters. Secret environment variables remain masked, deleted initiators receive a dedicated visual treatment, and unknown execution statuses fall back to a neutral label and variant.

## Extension Guidelines

- Keep route-specific Relay fragments and connections in the consuming page; add shared behavior to the execution shell only when at least two execution surfaces need it.
- Preserve URL filter names and cursor reset behavior when adding controls.
- Use the existing mapper functions for script writes rather than constructing GraphQL payloads directly in forms.
- Treat secret values as write-only. An untouched stored secret must remain `null` in the outgoing input.
- Keep editor geometry and placeholder geometry synchronized when changing CodeMirror theme or layout values.
- Add exhaustive presentation entries when the generated execution-status enum changes.

## File Organization

The implementation is under `apps/web/src/app/(app)/scripts/shared/` and is divided into reusable components and utilities. The child documents linked above describe the responsibilities and relationships of the relevant source files without duplicating route-specific page implementations.

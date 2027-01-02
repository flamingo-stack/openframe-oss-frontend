# Software Action List Hooks

The Software Action List Hooks module provides the filter-data hook for the Software Actions list. It loads tenant-wide action facets through Relay, removes facets with no matching runs, applies the application's display-label conventions, and returns filter options that can be consumed by a data-table filter control.

The module currently contains one core component, `SoftwareActionFilterOptions`, defined in `use-software-action-filters.ts`. The hook is client-side and suspends while its Relay query is loading, so callers should render it inside the same loading boundary as the list it filters.

## Purpose

Software action records can be narrowed by three dimensions:

- **Actions** — the software action kind, such as an install or another supported operation.
- **Engines** — the package manager or execution engine that ran the action.
- **Statuses** — the outcome or current status of the action.

The hook turns the server's facet response into `DataTableFilterOption` values. It intentionally requests unscoped facets: the server returns list-wide totals, while the list connection reports the count after the user's selections have been applied. This prevents a facet from collapsing to a single self-selected option after the first filter is chosen.

## Module Location and Ownership

The implementation is part of the web application's Software area:

- **Module:** Software Action List Hooks
- **Source file:** `apps/web/src/app/(app)/software/components/action-list/use-software-action-filters.ts`
- **Primary export:** `useSoftwareActionFilters`
- **Core type:** `SoftwareActionFilterOptions`

[View the source file on GitHub](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/software/components/action-list/use-software-action-filters.ts)

## Architecture Overview

The hook is an adapter between the Software Actions GraphQL facet API and the shared data-table filter model. It delegates display naming to Software Action List presentation helpers and delegates package-manager naming to the shared OpenFrame frontend core package.

```mermaid
flowchart LR
    ListView["Software Actions List"] --> Hook["useSoftwareActionFilters"]
    Hook --> Relay["React Relay"]
    Relay --> Query["softwareActionFilters GraphQL field"]
    Query --> Facets["Kinds, engines, and statuses"]
    Facets --> Mapper["toOptions"]
    Mapper --> KindLabels["Software action kind labels"]
    Mapper --> EngineLabels["Package manager labels"]
    Mapper --> StatusLabels["Software action status labels"]
    Mapper --> Options["DataTableFilterOption arrays"]
    Options --> ListView
```

### Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `useSoftwareActionFilters` | Executes the Relay query and assembles the three filter collections. |
| `softwareActionFiltersQuery` | Requests `kinds`, `engines`, and `statuses`, each with a value, server label, and count. |
| `toOptions` | Filters empty facets and maps server facet records to data-table options. |
| `softwareActionKindLabel` | Supplies the application's preferred label for an action kind. |
| `presentationFor(PACKAGE_MANAGER_LABEL, value)` | Supplies the application's preferred label for a package manager. |
| `softwareActionStatusLabel` | Supplies the application's preferred label for a status. |
| `DataTableFilterOption` | Shared output contract used by the list's filter UI. |
| `useRetryKey` | Produces the retry key used to re-execute the Relay query when the surrounding retry state changes. |

## Core API

### `SoftwareActionFilterOptions`

The returned object has three independent filter collections:

```typescript
interface SoftwareActionFilterOptions {
  actions: DataTableFilterOption[];
  engines: DataTableFilterOption[];
  statuses: DataTableFilterOption[];
}
```

Each option is constructed with the following fields:

| Field | Source | Meaning |
| --- | --- | --- |
| `id` | Facet `value` | Stable identity for the filter option. |
| `label` | Local label map, then facet `label` | Human-readable text shown by the UI. |
| `value` | Facet `value` | Value submitted when the option is selected. |
| `count` | Facet `count` | Number of runs represented by the unscoped facet. |

### `useSoftwareActionFilters`

`useSoftwareActionFilters()` takes no arguments and returns `SoftwareActionFilterOptions`. It uses `useLazyLoadQuery` with the following Relay settings:

- `fetchPolicy: 'store-and-network'` — uses available cached data while also requesting current data.
- `fetchKey: retryKey` — allows the query to be refreshed when the retry key changes.
- Empty variables — the facet query is deliberately not narrowed by the user's current selections.

Because `useLazyLoadQuery` may suspend, the hook must be used in a component tree with an appropriate Suspense boundary. The boundary should be coordinated with the Software Actions list so that filter controls and list contents resolve together.

## GraphQL Contract

The module defines a local Relay operation named `useSoftwareActionFiltersQuery`. The operation reads the `softwareActionFilters` field and requests three facets:

```graphql
softwareActionFilters {
  kinds {
    value
    label
    count
  }
  engines {
    value
    label
    count
  }
  statuses {
    value
    label
    count
  }
}
```

The implementation treats each facet as a read-only array of records with string `value`, string `label`, and numeric `count` fields. The generated Relay query type supplies the compile-time shape for the response.

## Data Flow

```mermaid
flowchart TD
    Start["Software Actions view renders"] --> Retry["Read retry key"]
    Retry --> Load["Run Relay query with no variables"]
    Load --> Server["Fetch softwareActionFilters facets"]
    Server --> Facets["Receive kinds, engines, and statuses"]
    Facets --> KindMap["Map kinds with action labels"]
    Facets --> EngineMap["Map engines with package manager labels"]
    Facets --> StatusMap["Map statuses with status labels"]
    KindMap --> FilterEmpty["Remove entries with count equal to zero"]
    EngineMap --> FilterEmpty
    StatusMap --> FilterEmpty
    FilterEmpty --> Return["Return three DataTableFilterOption arrays"]
    Return --> Render["Render list filters"]
```

## Option Transformation

The private `toOptions` function provides the module's normalization boundary. For every facet it:

1. Keeps only records whose `count` is greater than zero.
2. Uses the local label function when it recognizes the value.
3. Falls back to the server-provided label when the local map has no label.
4. Copies the facet value into both `id` and `value`.
5. Preserves the server count.

The zero-count rule is intentional. The UI has no disabled-option representation in this contract, and offering a selectable value that would narrow the list to nothing is considered worse than omitting it.

```mermaid
flowchart TD
    Facet["Facet record"] --> Positive{{"count greater than zero?"}}
    Positive -->|"No"| Omit["Do not expose option"]
    Positive -->|"Yes"| Local{{"Local label available?"}}
    Local -->|"Yes"| UseLocal["Use application label"]
    Local -->|"No"| UseServer["Use server label"]
    UseLocal --> Build["Build id, label, value, and count"]
    UseServer --> Build
    Build --> Option["DataTableFilterOption"]
```

## Labeling Rules

The module separates server identity from application presentation:

- **Action kinds:** `softwareActionKindLabel` is preferred so rows and filters use the same application vocabulary.
- **Package managers:** `presentationFor(PACKAGE_MANAGER_LABEL, value)` is preferred. If a manager is not represented in the local map, such as a newly encountered manager, the server label is retained.
- **Statuses:** `softwareActionStatusLabel` is preferred for consistency with the status display used by action rows.

This fallback is important for forward compatibility. The backend can report a value introduced after the current frontend label maps were published without making the corresponding filter invisible or blank.

## Facet Semantics and Filtering Behavior

The query is intentionally independent of the active filter selections. The resulting counts describe the available values across the tenant's action runs rather than counts recalculated inside each selected facet.

The expected division of responsibility is:

```mermaid
sequenceDiagram
    participant View as Software Actions View
    participant Hook as Filter Hook
    participant API as GraphQL API
    participant List as Action List Query

    View->>Hook: Request filter options
    Hook->>API: Query unscoped softwareActionFilters
    API-->>Hook: Return facet values and list-wide counts
    Hook-->>View: Return actions, engines, and statuses
    View->>List: Apply selected filter values
    List->>API: Query narrowed action connection
    API-->>List: Return rows and filtered list count
```

The list's narrowed count should come from its connection's `filteredCount`, not from a facet count returned by this hook. Keeping those concepts separate avoids self-filtering behavior in which selecting a facet causes the facet response to contain only the selected value.

## Retry and Cache Behavior

`useRetryKey` is read before the Relay query and passed as `fetchKey`. This gives the surrounding application a way to force a new request without changing query variables. The `store-and-network` policy balances responsiveness and freshness:

1. Cached facet data can be rendered when available.
2. Relay still requests current facet data from the network.
3. A changed retry key causes the operation to be fetched again.

The hook does not implement its own cache, polling, mutation handling, or error recovery. Those concerns remain with Relay and the component boundary that owns retry and error presentation.

## Dependencies

### Local Dependencies

- `useRetryKey` from the shared application components: supplies the Relay `fetchKey`.
- `presentationFor` from the exhaustive-map utilities: resolves package-manager presentation labels.
- `softwareActionKindLabel`: maps action-kind values to application labels.
- `softwareActionStatusLabel`: maps status values to application labels.

### External and Shared Dependencies

- `@flamingo-stack/openframe-frontend-core/components/features`: provides `PACKAGE_MANAGER_LABEL`.
- `@flamingo-stack/openframe-frontend-core/components/ui`: provides `DataTableFilterOption`.
- `react-relay`: provides `graphql` and `useLazyLoadQuery`.
- Generated Relay types: provide the response type for `useSoftwareActionFiltersQuery`.

At the repository level, the frontend consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library and uses the NATS Rust client and `openframe_common` elsewhere in the application. This module itself is a client-side GraphQL adapter and does not directly use NATS or Rust components.

## Usage Pattern

A list container should obtain the three collections and pass them to its filter UI. The exact list component is outside the provided module boundary, so the following is a conceptual TypeScript example rather than a claim about a specific caller:

```typescript
function SoftwareActionsFilters() {
  const { actions, engines, statuses } = useSoftwareActionFilters();

  return renderFilters({ actions, engines, statuses });
}
```

The consuming component should:

- Render within a Suspense boundary because the hook can suspend.
- Use `actions`, `engines`, and `statuses` as separate filter groups.
- Submit each option's `value` when narrowing the action connection.
- Use the list connection's filtered count for the narrowed-result summary.
- Preserve the option `count` as the unscoped availability count unless the UI explicitly documents another meaning.

## Invariants and Edge Cases

- A facet with `count` equal to zero is never returned in the corresponding array.
- A negative count is also excluded because the predicate requires `count > 0`.
- A missing local label does not discard a non-empty facet; the server label is used instead.
- The server label is not used when a local label exists, keeping the filter vocabulary aligned with row presentation.
- The query sends no filter variables by design.
- The hook's return shape always contains all three arrays, even when one facet has no positive-count entries.
- The hook is read-only; selecting a filter is handled by the list and its query state, not by this module.

## Maintenance Guidance

When extending the module:

1. Keep the facet query unscoped unless the list's count semantics are intentionally redesigned.
2. Add new presentation mappings beside the row presentation logic so filter labels and rows remain consistent.
3. Preserve the server-label fallback for values introduced by the backend.
4. Keep option construction centralized in `toOptions` so all three facets follow the same zero-count and identity rules.
5. Update the generated Relay type through the repository's normal code-generation workflow when the GraphQL selection changes.
6. Keep loading and retry behavior at the boundary level rather than adding local effects or a second cache.

## Summary

Software Action List Hooks is a focused translation layer. It fetches the Software Actions facet vocabulary, applies stable application labels, excludes unusable zero-count values, and exposes three filter-option arrays for the list UI. Its most important design decisions are the unscoped facet query, the positive-count filter, the local-label/server-label fallback, and the separation between list-wide facet counts and the list's narrowed result count.

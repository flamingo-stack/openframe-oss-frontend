# Mingo Memory Entries Hooks Types

The Mingo Memory Entries Hooks Types module defines the option contract for, and documents the behavior of, the `useMemoryEntries` hook. The hook adapts Mingo Memory list controls—tab, search text, scope, organization, candidate filtering, cursor pagination, and query enablement—into a filtered, paginated read from the Mingo memory GraphQL API.

The module is intentionally small: its core component is the `UseMemoryEntriesOptions` interface, while the surrounding hook supplies the stable page size, tab-to-filter mapping, query key, and page-fetching behavior.

## Module Location

The implementation is located at [`apps/web/src/app/(app)/mingo/memory/hooks/use-memory-entries.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/memory/hooks/use-memory-entries.ts).

The module belongs to the Mingo Memory area of the web application and consumes the memory API and shared cursor-pagination hook. No child modules are listed for this module.

## Purpose and Responsibilities

Mingo Memory Entries Hooks Types has four primary responsibilities:

1. Define the inputs required by `useMemoryEntries`.
2. Translate the selected memory tab into kind and status filters.
3. Add optional note-candidate filtering without changing the meaning of other tabs.
4. Expose the result of cursor-based page loading through `useQueryPage`.

The module does not define memory entities, GraphQL operations, or persistence behavior. Those concerns remain in the memory API and memory type layers consumed by the hook.

## Core Component

### `UseMemoryEntriesOptions`

`UseMemoryEntriesOptions` is an internal interface describing the configuration accepted by `useMemoryEntries`.

| Field | Type | Default | Role |
| --- | --- | --- | --- |
| `tab` | `MingoMemoryTab` | — | Selects the memory view and its base kind/status filter. |
| `search` | `string` | — | Text or query input forwarded as the memory filter's search value. |
| `scope` | `MemoryScopeKind \| null` | — | Restricts the list to a memory scope, or leaves scope unrestricted with `null`. |
| `organizationId` | `string \| null` | — | Restricts entries to an organization, or leaves the organization unset with `null`. |
| `candidatesOnly` | `boolean` | `false` | When used on the notes tab, limits results to active candidate notes. |
| `pager` | `UseCursorPagerReturn` | — | Supplies the current cursor-page state and receives page-navigation behavior from `useQueryPage`. |
| `prefix` | `string` | — | Identifies the list URL prefix so list-specific auto-refresh parameters can remain beside other URL parameters. |
| `enabled` | `boolean` | `true` | Controls whether the query is enabled. |

The interface is not exported in the provided implementation. It serves as the type contract at the hook boundary and is represented in the generated type inventory as the module's core component.

## Tab Filter Mapping

The hook starts with a tab-specific filter called `TAB_FILTERS`:

| Tab | Memory kinds | Memory statuses | Meaning |
| --- | --- | --- | --- |
| `rules` | `RULE` | `ACTIVE` | Active memory rules. |
| `notes` | `NOTE` | `ACTIVE`, `EXPIRED` | Active and expired notes. |
| `forgotten` | Not restricted by kind | `FORGOTTEN` | Forgotten entries of either kind. |

The selected tab is therefore the primary partition of the list. Search, scope, organization, and pagination refine that partition rather than replacing it.

### Candidate Notes

`candidatesOnly` has an intentionally narrow effect. It is applied only when the selected tab is `notes`:

- The status filter becomes `ACTIVE` only.
- `isCandidate` is set to `true`.
- The `RULES` and `FORGOTTEN` views are not changed by this option.

This prevents candidate-note behavior from accidentally exposing candidate rules or changing the forgotten-memory view.

## Architecture Overview

The hook is a composition layer between a Mingo Memory screen and the memory API. It owns filter assembly, while shared pagination owns URL/page coordination and the API module owns GraphQL retrieval.

```mermaid
flowchart TD
    Screen["Mingo Memory Screen"] --> Hook["useMemoryEntries"]
    Hook --> Options["UseMemoryEntriesOptions"]
    Hook --> Filters["Tab, Search, Scope, Organization, Candidate Filter"]
    Hook --> Pager["useQueryPage"]
    Filters --> QueryKey["memoryQueryKeys.list"]
    Pager --> Fetch["fetchMemoryEntries"]
    QueryKey --> Cache["Query Identity"]
    Fetch --> GraphQL["Mingo Memory GraphQL API"]
    GraphQL --> Page["Memory Entries Page"]
    Page --> Pager
    Pager --> Screen
```

### Dependency Roles

- `MingoMemoryTab` supplies the allowed tab identity used to select `TAB_FILTERS`.
- `MemoryFilter` is the API-layer filter shape assembled by the hook.
- `MemoryScopeKind` types the optional scope restriction.
- `memoryQueryKeys.list(filter)` creates the query identity for the exact filter combination.
- `fetchMemoryEntries` performs the page request and returns memory entries with page information and a filtered count.
- `UseCursorPagerReturn` represents the caller's cursor-pager state.
- `useQueryPage` coordinates page selection, loading, and the display behavior while a new page is requested.

## Request and Data Flow

A call to `useMemoryEntries` follows this sequence:

```mermaid
sequenceDiagram
    participant View as Mingo Memory View
    participant Hook as useMemoryEntries
    participant Page as useQueryPage
    participant Api as fetchMemoryEntries
    participant Graph as Mingo Memory GraphQL API
    View->>Hook: Provide tab, search, scope, organization, pager
    Hook->>Hook: Select tab filter
    Hook->>Hook: Apply candidate-note override when requested
    Hook->>Page: Provide query key, pager, fetchPage, and page selectors
    Page->>Api: Request cursor page with page size 20
    Api->>Graph: Query filtered memory entries
    Graph-->>Api: Edges, pageInfo, and filteredCount
    Api-->>Page: Map edges to entries
    Page-->>View: Current page and pagination state
```

The API adapter maps GraphQL edges to a flat `entries` array. The hook then tells `useQueryPage` how to read page metadata and how to count rows:

- `pageInfo: page => page.pageInfo`
- `rowCount: page => page.entries.length`

## Pagination Behavior

`MEMORY_PAGE_SIZE` is fixed at `20`. The value is used for every request made by the hook and also determines the expected number of loading rows described by the implementation comment.

The hook delegates cursor behavior to `useQueryPage` rather than implementing cursor state itself. The configured pagination scope is `{ tab, organizationId }`, which identifies the list's location. The `prefix` parameter allows URL-level auto-refresh settings to remain associated with the list's URL namespace.

The implementation comments describe the following user-visible behavior:

- The URL-selected page is requested through the cursor pager.
- The previous page remains visible while the next page is loading.
- A refused or empty cursor causes pagination to fall back to page 1.
- Search, scope, organization, and page changes keep the existing rows visible in a dimmed loading state until the replacement page arrives.

These behaviors are supplied by `useQueryPage` and configured here through its `scope`, `pager`, `prefix`, `fetchPage`, `pageInfo`, and `rowCount` options.

## Query Identity and Refresh Boundaries

The query key is created from the fully assembled filter:

```typescript
const queryKey = memoryQueryKeys.list(filter);
```

Because the key is built after tab and candidate handling, the following changes produce a distinct list identity:

- Tab changes.
- Search changes.
- Scope changes.
- Organization changes.
- Candidate-note mode changes.

The pagination scope separately uses the tab and organization. This reflects the implementation's distinction between the list's place and the filter values within that place.

## Effective Filter Construction

The hook constructs a `MemoryFilter` in two stages:

```typescript
const candidateFilter = tab === 'notes' && candidatesOnly;

const filter: MemoryFilter = {
  ...TAB_FILTERS[tab],
  ...(candidateFilter ? { statuses: ['ACTIVE'], isCandidate: true } : {}),
  search,
  scope,
  organizationId,
};
```

The resulting filter always contains the current search, scope, and organization values. It contains `isCandidate` only for candidate-note queries. For ordinary note queries, both active and expired notes remain eligible.

## Hook Integration Contract

A consumer should provide:

1. A valid `MingoMemoryTab`.
2. The current search string.
3. A scope value or `null`.
4. An organization identifier or `null`.
5. A cursor pager returned by the application's pagination layer.

The optional values support common integration cases:

- Use `enabled: false` when the surrounding view is not ready to query.
- Use `prefix` when the memory list is nested under a URL namespace such as a customer page.
- Use `candidatesOnly: true` only when rendering the notes candidate view.

The hook returns the result supplied by `useQueryPage`; the exact return shape is therefore governed by that shared hook rather than by a custom result interface in this module.

## State and Error Considerations

The hook passes an optional abort signal from `useQueryPage` into `fetchMemoryEntries`. This allows the API request to participate in the pagination layer's request lifecycle.

The hook itself does not transform API errors, normalize entries, or implement retry policy. Consumers should treat loading, empty, cursor, and error states as part of the `useQueryPage` result contract.

An empty page is not equivalent to an arbitrary filter failure: the pagination configuration explicitly supplies the row count and page information used to determine page transitions and empty-cursor recovery.

## Relationship to Mingo Memory Types

The hook reads memory entries through the API's `MemoryEntriesPage` result and uses memory filter and scope types from the Mingo Memory API layer. The broader Mingo Memory type layer supplies the domain concepts represented by entries, scopes, sources, targets, revisions, and page metadata.

This module should remain focused on list-query orchestration. Changes to the shape of a memory entry or its GraphQL response belong in the memory API or memory types modules; changes to tab behavior and list pagination belong here.

## Maintenance Guidance

When modifying this module:

- Update `TAB_FILTERS` and its documentation together.
- Preserve the candidate-only guard so candidate filtering remains limited to notes.
- Keep `memoryQueryKeys.list(filter)` aligned with every filter field that changes the returned list.
- Preserve the page size unless the loading-row and pagination expectations are intentionally changed.
- Pass abort signals through to the API request.
- Keep page metadata and row-count selectors compatible with `useQueryPage`.
- Verify that changes to `MingoMemoryTab`, `MemoryFilter`, or `MemoryScopeKind` are reflected in the hook's option contract.

## Summary

Mingo Memory Entries Hooks Types defines the typed boundary for reading Mingo Memory lists. `useMemoryEntries` converts a tab-oriented UI state into a precise memory filter, adds optional active candidate-note filtering, derives a filter-aware query key, and delegates cursor pagination and request lifecycle management to shared infrastructure. Its fixed page size and explicit tab mapping make the list behavior predictable across rules, notes, and forgotten memory views.

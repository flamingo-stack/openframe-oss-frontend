# Device Hooks V1

## Overview

The Device Hooks V1 module is the compatibility data-access layer for the Devices experience when the `tenant-management-v2` feature is disabled. It preserves the legacy Devices page, customer Devices tab, and Trash behavior while keeping URL state, filtering, cursor pagination, Relay fetching, refresh, and row mapping consistent.

The module contains two cooperating hooks:

- `useDevicesUrlParamsV1` owns the URL contract and derives the filter, sort, view, tag, and pagination inputs used by the Devices surface.
- `useDevicesV1` owns the Relay query for one page and converts Relay machine rows into the application `Device` model.

The implementation is intentionally page-oriented. It requests one cursor page at a time, uses the server-provided filtered count and page information, and refreshes the current page rather than assembling a client-side copy of the device collection.

## Module Location

The implementation is located in the web application at:

- [`use-devices-url-params-v1.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/hooks/v1/use-devices-url-params-v1.ts)
- [`use-devices-v1.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/hooks/v1/use-devices-v1.ts)

The V1 hooks are part of the broader frontend hooks area. They reuse shared feature filters, API-parameter state, device refresh state, Relay types, and device mapping utilities rather than reimplementing those concerns locally.

## Architecture Overview

```mermaid
flowchart TD
    View["Devices Surface"] --> UrlHook["useDevicesUrlParamsV1"]
    UrlHook --> UrlState["URL Parameters"]
    UrlHook --> DerivedFilters["Normalized Filters, Tags, Sort, and Pager Reset"]
    DerivedFilters --> DataHook["useDevicesV1"]
    DataHook --> Relay["React Relay"]
    Relay --> GraphQL["devices GraphQL Query"]
    GraphQL --> Page["One Cursor Page"]
    Page --> Mapper["listedMachineToDevice"]
    Mapper --> DeviceRows["Device Rows"]
    Refresh["Device Epoch or Retry Key"] --> DataHook
```

### Responsibilities

| Area | Owner | Responsibility |
|---|---|---|
| URL state | `useDevicesUrlParamsV1` | Parse, normalize, debounce, and write list parameters. |
| Filter derivation | `useDevicesUrlParamsV1` plus shared device hooks | Convert URL selections into API filters, outdated-client narrowing, table filters, and tag options. |
| Pagination reset | `useDevicesUrlParamsV1` | Reset cursor parameters when list narrowing changes, but not when only the view mode changes. |
| Data fetching | `useDevicesV1` | Execute the colocated Relay query for the requested page. |
| Row adaptation | `useDevicesV1` | Map Relay machine nodes and list-only fields to `Device` values. |
| Refresh | `useDevicesV1` | Re-read the page after a device epoch change, retry, or explicit refetch. |

## URL Parameter Management

### Parameter Schema

The hook defines a single schema for the list's address state:

| Parameter | Shape | Meaning |
|---|---|---|
| `search` | String | Text search for devices. |
| `statuses` | Array | Explicit device status selections. |
| `connectivity` | Array | Connectivity selections such as online or offline groups. |
| `agentVersion` | Array | Agent-version selections, including outdated-client narrowing. |
| `osTypes` | Array | Operating-system filters. |
| `organizationIds` | Array | Organization filters. |
| `tags` | Array | Selected tag search values. |
| `sort` | String | List ordering, including the `clientOutdated` ordering. |

Each parameter has a stable default. The shared `useApiParams` hook receives `CURSOR_PAGER_KEYS` as `resetKeys`, so changing list narrowing clears the cursor in the same URL write. The history mode is `push`, which lets Back return to the previous list view after a filter or search change.

The optional `prefix` allows the same URL contract to be embedded in a nested tab. For example, a customer Devices tab can namespace its search and cursor parameters without changing the hook's filtering behavior.

### Search Behavior

Search has two values:

- `localSearch` updates immediately so typing remains responsive.
- `debouncedSearch` is written to the URL after a 500 millisecond delay.

The shared search hook also protects the local input from being overwritten by a back or forward navigation update while the user is typing.

### Status and Agent-Version Normalization

Status values are interpreted through shared device helpers:

- `useDeviceStatusPicks` separates explicit selections from default statuses.
- `normalizeStatuses` canonicalizes status values before they are written back.
- `splitStatusFilterValue` decomposes combined table-filter values into status, connectivity, and agent-version selections.
- `agentVersionNarrowing` adds the query-only `clientOutdated` narrowing when an agent-version selection requires it.
- `deviceStatusFilterGroups` builds the grouped filters consumed by the table or grid.

The hook deliberately distinguishes explicit UI state from query defaults. When no status has been selected, the query can use `defaultStatuses`, while the filter UI still shows no status as explicitly checked. This prevents an implicit backend default from appearing as a user selection.

### Tags

The URL stores tags as search options, but only values after a non-leading colon are sent as API tag values. For example, a tag represented as `environment:production` contributes `production`; entries without a valid prefix are retained for display but omitted from the API filter.

The hook exposes the current values as `tagOptions`, removes an individual tag through `handleTagRemove`, and clears search and tags through `handleClearAll`.

### View Mode and Cursor Semantics

`useDevicesViewParam` controls table-versus-tile presentation. Switching the view mode does not reset the cursor because both presentations represent the same page. In contrast, `resetOn` serializes the URL narrowing parameters so the pager can detect changes to filters, search, or sort.

The filter handler also scrolls the main content area to the top after applying new selections, ensuring that a newly requested page is presented from the beginning of the list.

## Filter Derivation Flow

```mermaid
flowchart LR
    Address["URL Address"] --> Parse["useApiParams Schema"]
    Parse --> Picks["Status and Agent Picks"]
    Picks --> Narrowing["Outdated-Client Narrowing"]
    Parse --> Other["OS, Organization, and Tag Filters"]
    Picks --> Table["Table Filter Groups"]
    Narrowing --> RelayFilters["Relay Device Filter"]
    Other --> RelayFilters
    Table --> FilterUI["Filter UI State"]
    RelayFilters --> Query["useDevicesV1"]
```

The list uses two related filter products:

1. `filters` and `outdatedFacetFilters` are query-facing values. They combine status narrowing with connectivity, operating system, organization, and tag values.
2. `tableFilters` is presentation-facing state. It reflects the grouped selections expected by the table or grid and is not used as a replacement for the Relay filter input.

## Relay Data Hook

### Query Contract

`useDevicesV1Query` declares the `devices` operation in the same file as the hook that reads it. Its variables are:

| Variable | Type | Purpose |
|---|---|---|
| `filter` | `DeviceFilterInput` | Structured status and device narrowing. |
| `search` | `String` | Server-side text search, or null when empty. |
| `sort` | `SortInput!` | Connectivity-first ordering or outdated-client ordering. |
| `first`, `after` | Optional cursor arguments | Forward page retrieval. |
| `last`, `before` | Optional cursor arguments | Backward page retrieval where supported. |

The query selects `filteredCount`, the device edges, and cursor `pageInfo`. Each edge reads the shared `deviceFields_machine` shape plus two fields specific to this list:

- `unreadNotificationCount`, used by the row presentation.
- `clientOutdated`, used for the outdated-client indicator.

Selecting these fields beside the shared fragment keeps list-specific data out of consumers that only need the common device shape.

### One-Page Fetching

`useDevicesV1` accepts already-derived filters, search, sort, and cursor variables. It converts the application filter through `toRelayDeviceFilter`, then calls `useLazyLoadQuery` with `store-and-network`. The hook does not use a Relay connection because a cursor from a link must read exactly the page represented by that cursor.

The query declares both forward and backward cursor arguments. SaaS deployments can page backward with `last` and `before`; the OSS tenant pager can omit those variables according to its paging configuration.

This design keeps the request bounded to the page rendered by the surface. The server supplies the total through `filteredCount`, avoiding a separate full-collection count or client-side aggregation.

### Refresh and Retry

The Relay `fetchKey` combines:

- `useDeviceEpoch()`, which changes after a device mutation and causes the current page to be read again.
- `useRetryKey()`, which changes when the surrounding content boundary retries.

The hook also exposes `refetch`, created by `useRefetchPage`, for a silent network refresh of the current variables. Refresh is page-based rather than patch-based: the hook re-reads the page and maps the returned edges again. If a mutation makes a later page empty, the pager can use `rowCount` and `pageInfo` to discard a stale cursor and return to a valid page.

## Data Mapping and Result Contract

The Relay response is transformed with `listedMachineToDevice`. The mapper receives the shared machine node together with list-specific values, then returns the application-level `Device` model.

`useDevicesV1` returns:

| Property | Description |
|---|---|
| `devices` | Mapped `Device` rows for the current page. |
| `filteredCount` | Server total for the active narrowing. |
| `pageInfo` | Cursor state, including next and previous page availability and cursors. |
| `rowCount` | Number of edges returned on this page. |
| `refetch` | Promise-returning callback that silently refreshes the current page. |

The hook suspends during the initial load and when its variables change. A parent transition can therefore keep the current page visible while the next page is loading, rather than requiring the hook to maintain a second local loading state.

## End-to-End Request Flow

```mermaid
sequenceDiagram
    participant User as "User"
    participant Surface as "Devices Surface"
    participant Url as "URL Hook"
    participant RelayHook as "Relay Hook"
    participant API as "Devices GraphQL API"
    participant Mapper as "Device Mapper"

    User->>Surface: Change search, filter, sort, or page
    Surface->>Url: Read normalized list state
    Url->>Url: Debounce search and reset stale cursor when needed
    Url->>RelayHook: Pass filters, search, sort, and cursor
    RelayHook->>API: Request one devices page
    API-->>RelayHook: Return edges, count, and pageInfo
    RelayHook->>Mapper: Map machine nodes and list fields
    Mapper-->>Surface: Return Device rows
    Surface-->>User: Render the current page
```

## Integration Boundaries

The module depends on the following shared boundaries:

- The OpenFrame frontend core package supplies device filter types and helpers, API-parameter state, cursor keys, status display, and shared UI contracts.
- The application supplies the search-parameter hook, Relay filter conversion, device refresh epoch, retry key, list sort parsing, and machine-to-device mapping.
- React Relay supplies the query execution and generated operation type.
- The GraphQL devices API supplies filtered totals, cursor metadata, and the list-specific notification and outdated-client fields.

The module does not directly call a REST endpoint, manually post GraphQL, or maintain a separate device cache. Relay remains the source of truth for the page data.

## Extension Guidance

When changing this module:

1. Add or change URL fields through `DEVICES_LIST_SCHEMA` so defaults, parsing, and cursor reset behavior stay centralized.
2. Decide whether a new value is query-facing, presentation-facing, or both. Keep those representations separate when their semantics differ.
3. Preserve the distinction between explicit status selections and query defaults.
4. Keep list requests page-bounded and select only fields consumed by this list.
5. Keep Relay operations colocated with the hook that reads them, and regenerate Relay artifacts after query changes.
6. Include new list-only fields in the query and mapper together so the returned `Device` values remain coherent.
7. Use the device epoch or the existing page refetch path for refreshes instead of patching rows independently.
8. Avoid treating an empty later page as valid data when the cursor has become stale; preserve the pager's `rowCount` and `pageInfo` signals.

## Related Source Components

The following source files are directly implemented by this module:

- [`use-devices-url-params-v1.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/hooks/v1/use-devices-url-params-v1.ts), the URL, filter, tag, sort, and pagination integration.
- [`use-devices-v1.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/hooks/v1/use-devices-v1.ts), the Relay query, refresh behavior, and device-row mapping.

No additional child documentation is generated because the Device Hooks V1 module contains two closely coupled hook files rather than independently deployable sub-modules.

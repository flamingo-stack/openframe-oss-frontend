# Chat Hub Record Items

Chat Hub Record Items is the adapter that displays records offered by a playbook-backed source inside the chat context-picker list. It retrieves records through `usePlaybookRecords`, converts the returned playbook options into the generic item shape expected by `ContextItemsList`, and preserves the host's selection, pagination, and loading behavior.

The implementation is provided by the OpenFrame OSS Library and consumed by this repository's web application through the `@flamingo-stack/openframe-frontend-core` artifact. The documented source is [`hub-record-items.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hub-record-items.tsx).

## Purpose And Scope

The module has two public responsibilities:

- `RecordItemsOf` describes the record query and the optional records offered before a user searches.
- `HubRecordItems` connects that query to the context-items presentation layer.

It is intentionally a presentation adapter rather than a record data store. Querying, pagination state, and record retrieval belong to `usePlaybookRecords`; list rendering and selection interaction belong to `ContextItemsList`; loading treatment is supplied by `LoadingWhen`.

## Architecture Overview

The component sits between a chat context-picker host and the playbook record search hook. The host supplies rendering and selection state, while the hook supplies records and pagination state.

```mermaid
flowchart LR
    Host["Chat Context Picker Host"] -->|"render arguments and query"| Hub["HubRecordItems"]
    Hub -->|"command, source, input, query"| Records["usePlaybookRecords"]
    Records -->|"options and loading state"| Hub
    Hub -->|"normalized items and callbacks"| List["ContextItemsList"]
    Hub -->|"loading condition"| Loading["LoadingWhen"]
    Loading --> List
    Presenter["ContextItemsPresenterContext"] -->|"field presentation state"| Hub
```

## Public Contract

### `RecordItemsOf`

`RecordItemsOf` extends the query portion of `PlaybookRecordSearch` and adds the optional `offered` collection:

- `command` identifies the playbook-backed record command to execute.
- `source` identifies the record source being searched.
- `input` carries the additional input used by the playbook record search.
- `offered` contains `ChatPlaybookOption` values supplied by the server as initial choices.

The type uses `Pick<PlaybookRecordSearch, 'command' | 'source' | 'input'>`, so the component accepts only the search fields it needs from the larger search contract. `offered` is read-only and may be omitted.

### `HubRecordItems`

`HubRecordItems` combines `RecordItemsOf` with `ContextItemsRenderArgs`. From the latter, it receives the item type and list interaction state, including:

- `type`, used when converting a playbook option into a context item.
- `query`, the current search text.
- `selectedKeys`, the selected record identifiers.
- `onToggle`, the selection callback.
- `atLimit`, the host's selection-limit state.
- `pageSize`, the requested page size.

The function does not own selected state. It passes that state through to `ContextItemsList`, allowing the surrounding picker or field to remain the source of truth.

## Data Flow

The record pipeline has two related modes. When the query is empty and the server supplied offered choices, those choices are shown immediately. Otherwise, the hook's fetched options are shown.

```mermaid
flowchart TD
    Input["Host inputs"] --> Search["usePlaybookRecords"]
    Search --> State["options, loading, hasMore, loadingMore, loadMore"]
    Input --> Choice["Empty query and offered choices?"]
    State --> Choice
    Choice -->|"Yes"| Offered["Use offered options"]
    Choice -->|"No"| Fetched["Use fetched options"]
    Offered --> Map["Map value and label with type"]
    Fetched --> Map
    Map --> Items["Context item list"]
    Items --> Selection["Selection and pagination callbacks"]
```

The normalization step is equivalent to mapping each selected source option to an item with this shape:

```typescript
{ type, id: option.value, label: option.label }
```

The mapping is memoized with `useMemo` and is recalculated when the visible option collection or `type` changes.

## Processing Sequence

```mermaid
sequenceDiagram
    participant Host as Chat Context Picker Host
    participant Hub as HubRecordItems
    participant Search as usePlaybookRecords
    participant List as ContextItemsList

    Host->>Hub: Render with query and record search inputs
    Hub->>Search: Request command, source, input, query, and page size
    Search-->>Hub: Return options and loading state
    Hub->>Hub: Choose offered choices or fetched options
    Hub->>Hub: Normalize option value and label into context items
    Hub->>List: Render items and selection callbacks
    List-->>Host: Toggle selection or request another page
    Hub->>Search: Load more when the list requests pagination
    Search-->>Hub: Return additional options and loading state
```

## Initial Offered Choices

The server can provide `offered` options with the playbook question. They are used only when both conditions hold:

1. `query` is the empty string.
2. `offered` exists and contains at least one option.

When either condition is false, the component displays `options` returned by `usePlaybookRecords`. This means typing a search term switches the visible source from the initial offered choices to search results. Clearing the query allows the offered choices to become visible again, provided they are still supplied by the caller.

The offered list is not sent to `ContextItemsList` in its original shape. Each `ChatPlaybookOption` is converted to the generic context-item representation using its `value` as `id` and its `label` as the visible label.

## Record Search Integration

The hook is called with the required search inputs and with optional values added conditionally:

- `command`, `source`, and `query` are always supplied.
- `input` is included only when it is truthy.
- `pageSize` is included only when it is truthy.

This conditional construction avoids passing an empty optional input or an unset page size to the record-search hook. The component relies on the hook for the meaning of those values, request execution, result accumulation, and pagination.

## Loading And Empty States

The component distinguishes between a first load and a background refresh:

- `behind` is true when `loading` is true while the currently visible list is the fetched `options` collection.
- The outer `div` exposes `aria-busy` while the visible fetched rows are behind a loading request.
- `LoadingWhen` displays its loading treatment when the component is loading and either there are no visible rows or the component is being rendered inside a field presenter.

The field-presenter check comes from `ContextItemsPresenterContext`. When that context is present, the field keeps its own rows while a search is read, so the component does not replace those rows with a separate loading presentation unless the visible fetched collection is behind.

The list receives `emptyLabel="Nothing found"`, which is the user-facing empty state when no records are available after loading.

## Pagination

Pagination is enabled only for the fetched-options path. `ContextItemsList` receives:

- `hasMore={listed === options && hasMore}` so offered choices cannot incorrectly expose fetched-result pagination.
- `onLoadMore={loadMore}` to request the next page from the hook.
- `loadingMore` to represent an in-progress additional-page request.
- `pageSize` so the list can use the same page-size configuration supplied by the host.

The identity comparison against `options` is deliberate: it prevents the initial server-offered list from being treated as a paginated result set.

## Component Responsibilities

| Component or value | Responsibility |
| --- | --- |
| `RecordItemsOf` | Defines the query inputs and optional server-offered choices. |
| `HubRecordItems` | Selects the visible option source and adapts options for the generic list. |
| `usePlaybookRecords` | Retrieves records and exposes loading and pagination state. |
| `ContextItemsPresenterContext` | Indicates whether a field owns presentation of its rows. |
| `LoadingWhen` | Provides loading-state presentation. |
| `ContextItemsList` | Renders rows and handles selection and pagination interactions. |
| `ChatPlaybookOption` | Supplies the source option value and label used by the adapter. |

## State And Interaction Model

`HubRecordItems` is stateless with respect to selection and record persistence. Its derived state consists of:

- `inField`, a context lookup result indicating field presentation.
- `listed`, the selected visible option collection.
- `items`, the memoized generic list-item collection.
- `behind`, whether the fetched visible rows are waiting for a loading result.

User interaction flows outward through callbacks supplied by the host. Selecting an item calls the host's `onToggle`; requesting more records calls the hook's `loadMore`. No navigation, mutation, or record update is performed in this module.

## Dependency Relationships

The module belongs to the chat component layer of the OpenFrame OSS Library. Its direct code-level relationships are:

```mermaid
flowchart TD
    Contract["RecordItemsOf"] --> SearchTypes["PlaybookRecordSearch"]
    Contract --> PlaybookOption["ChatPlaybookOption"]
    Hub["HubRecordItems"] --> Contract
    Hub --> Hook["usePlaybookRecords"]
    Hub --> RenderArgs["ContextItemsRenderArgs"]
    Hub --> PresenterContext["ContextItemsPresenterContext"]
    Hub --> LoadingScope["LoadingWhen"]
    Hub --> ItemsList["ContextItemsList"]
```

The application-level dependency is the frontend package consumed by this repository. The ecosystem metadata identifies the dependency as `@flamingo-stack/openframe-frontend-core` at the pinned prerelease URL ending in version `0.0.1124`. The implementation source belongs to the separate `flamingo-stack/openframe-oss-lib` repository, not this application repository.

## Rendering Invariants

The implementation maintains several useful invariants:

1. Every visible option becomes exactly one list item with the caller-provided `type`.
2. The option's `value` is the stable list-item identifier.
3. The option's `label` is the list-item display text.
4. Offered choices do not expose fetched pagination.
5. Fetched options expose the hook's pagination state.
6. Selection remains controlled by the host.
7. A field presenter can retain its own rows while search results are loading.
8. The empty state is presented as “Nothing found.”

## Extension And Maintenance Guidance

When changing this module, preserve the boundary between concerns:

- Add or change query behavior in `usePlaybookRecords` rather than duplicating fetching logic here.
- Keep option-to-item conversion in this adapter so `ContextItemsList` continues to receive its generic contract.
- Preserve the distinction between `offered` and fetched `options`; they have different pagination semantics.
- Preserve controlled selection by forwarding `selectedKeys`, `onToggle`, and `atLimit`.
- Update loading behavior carefully because field presentation and standalone list presentation intentionally differ.
- Keep the source and package contract aligned with the OpenFrame OSS Library artifact consumed by the application.

## Operational Summary

At runtime, Chat Hub Record Items receives a chat context-picker render request, asks the playbook record hook for records, chooses server-offered choices for an empty query when available, otherwise uses fetched results, and renders normalized rows through the shared context-items list. It delegates loading, selection, and pagination behavior to the surrounding chat component system rather than owning those mechanisms itself.

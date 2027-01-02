# Chat Archive Page

The Chat Archive Page is a client-side React component from the OpenFrame Frontend Core library. It presents archived Mingo chat sessions as a date-grouped history, coordinates first-page and subsequent-page loading states, and exposes host-controlled selection, pagination, retry, and metadata behavior.

The component is published by the OpenFrame OSS Library as `@flamingo-stack/openframe-frontend-core` and is run by this repository's web application. Its implementation is available in the [OpenFrame OSS Library source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/chat-archive-page.tsx).

## Purpose and Scope

Chat Archive Page is the page-level composition boundary for archived dialogs. It deliberately delegates chat-specific rendering to `MingoChatHistory` and delegates shared table metadata presentation to `DataTableMetaRow`. Its responsibilities are to:

- Provide a consistent page container and spacing.
- Prevent a blank or misleading empty state while the first page is loading.
- Render archived dialogs in the same grouped and bordered history layout used by the Mingo chat experience.
- Support either incremental "load more" behavior or a host-supplied cursor pager.
- Distinguish an initial load failure from a genuinely empty archive.
- Forward dialog selection to the host rather than owning navigation or routing.

The component does not fetch dialogs, create archive requests, rename sessions, or determine the archive data source. Those concerns remain in the host page or the chat history and transport layers.

## Architecture Overview

Chat Archive Page is a thin orchestration layer. It receives already-available `DialogItem` values and derives a small amount of view state before choosing one of three content branches: loading/history, load error, or empty archive.

```mermaid
flowchart TD
    HostPage["Host page"] --> ArchivePage["Chat Archive Page"]
    ArchivePage --> MetaLayout["tableMetaRowLayout"]
    MetaLayout --> MetaRow["DataTableMetaRow"]
    ArchivePage --> History["MingoChatHistory"]
    History --> GroupedRows["Date-grouped archived chat rows"]
    ArchivePage --> LoadError["ChatListLoadError"]
    ArchivePage --> EmptyState["ChatListEmptyState"]
    EmptyState --> ArchiveIcon["Box archive icon"]
```

### Component Responsibilities

| Component or utility | Responsibility in Chat Archive Page |
| --- | --- |
| `ChatArchivePage` | Coordinates layout, derived loading state, pagination mode, and content selection. |
| `ChatArchivePageProps` | Defines the host contract for dialogs, loading, pagination, errors, retry, and metadata. |
| `useLoadingScope` | Contributes shared loading-scope state to the first-load decision. |
| `tableMetaRowLayout` | Determines whether the metadata row should be drawn and whether it is paged. |
| `DataTableMetaRow` | Displays the optional range, pager controls, and related table metadata supplied by the host. |
| `MingoChatHistory` | Renders the archived dialogs using the grouped chat-history row treatment. |
| `ChatListLoadError` | Renders the standard failed-first-page message and optional retry action. |
| `ChatListEmptyState` | Renders the archive-specific empty state when the first page succeeds with no rows. |
| `BoxArchiveIcon` | Supplies the muted archive glyph used by the empty state. |

## Public API

The component and its props are exported from the chat archive page module in OpenFrame Frontend Core.

```typescript
interface ChatArchivePageProps {
  dialogs: ReadonlyArray<DialogItem>;
  onSelectDialog: (id: string) => void;
  isLoading?: boolean;
  isFetching?: boolean;
  hasMore?: boolean;
  onLoadMore?: () => void;
  metaRow?: TableMetaRow;
  loadError?: boolean;
  onRetry?: () => void;
  pageSize?: number;
}
```

### Required Inputs

#### `dialogs`

The archived dialogs currently available to render. The list expects `DialogItem` values and passes them unchanged to `MingoChatHistory`. The list itself is responsible for grouping the dialogs by day for display.

#### `onSelectDialog`

A host callback invoked when a user opens an archived dialog. Chat Archive Page does not navigate directly; it passes the callback to `MingoChatHistory`, preserving routing and session-selection ownership in the host.

### Loading Inputs

#### `isLoading`

Indicates that a page load is active. When dialogs are already present, this represents a later-page load and is passed to the history list as `isLoadingMore` in incremental mode. When no dialogs are present, it contributes to the first-load skeleton state.

#### `isFetching`

Indicates that the first page is being fetched. It prevents the empty state from flashing before the first response arrives when the host has not yet populated `dialogs`.

#### `pageSize`

Controls how many placeholder rows the history list draws during its first-load state. The default is owned by `MingoChatHistory` through its `CHAT_HISTORY_PAGE_SIZE` behavior; Chat Archive Page only forwards an explicit value.

### Incremental Pagination Inputs

#### `hasMore`

Indicates that another page is available when the archive is using incremental loading. The value is ignored for the `MingoChatHistory` load-more contract when a pager metadata object is present.

#### `onLoadMore`

The callback used to fetch the next incremental page. It is passed to `MingoChatHistory` only when the archive is not using the host pager mode.

### Pager and Error Inputs

#### `metaRow`

Optional table metadata supplied by a paged host. It can contain a page range, First, Previous, and Next controls, and host-specific controls such as an auto-refresh picker. The component treats `metaRow?.pager !== undefined` as the signal that cursor-pager mode is active.

#### `loadError`

Marks a failed first-page load when there are no dialogs to show. The error branch is suppressed if dialogs are already visible, because an existing archive should remain on screen, and it is suppressed during loading because the retry's loading state takes precedence.

#### `onRetry`

Optional callback for the error state's "Try again" action. If it is absent, the error component renders without a retry button.

## Rendering State Machine

The rendered content is selected from the derived `firstLoad` state, the number of available dialogs, and `loadError`.

```mermaid
stateDiagram-v2
    [*] --> Evaluate
    Evaluate --> FirstLoad: "loading scope or empty first fetch"
    Evaluate --> HasDialogs: "not first load and dialogs exist"
    Evaluate --> FailedFirstPage: "no dialogs and loadError"
    Evaluate --> EmptyArchive: "no dialogs and no loadError"
    FirstLoad --> HistoryLoading: "render MingoChatHistory loading state"
    HasDialogs --> HistoryRows: "render archived dialogs"
    FailedFirstPage --> RetryView: "render ChatListLoadError"
    EmptyArchive --> EmptyView: "render ChatListEmptyState"
    HistoryLoading --> [*]
    HistoryRows --> [*]
    RetryView --> [*]
    EmptyView --> [*]
```

### First-Load Decision

The component computes:

```typescript
const firstLoad = useLoadingScope() || ((isLoading || isFetching) && dialogs.length === 0);
```

This is intentionally broader than either page-specific loading prop:

1. A shared loading scope can mark the page as loading even when the host has not supplied a page-specific flag.
2. `isLoading` and `isFetching` only force the first-load state when there are no dialogs.
3. Once dialogs exist, a later fetch keeps the visible rows and can show incremental loading instead of replacing the page with a skeleton.
4. Because the first-load branch is selected before the empty and error branches, an in-flight retry never displays "No Archived Chats".

## Metadata and Pagination Modes

Chat Archive Page supports two mutually exclusive presentation patterns.

```mermaid
flowchart LR
    Props["Chat Archive Page props"] --> Detect["Detect metaRow pager"]
    Detect -->|"pager absent"| Incremental["Incremental history mode"]
    Detect -->|"pager present"| Paged["Host pager mode"]
    Incremental --> More["Pass hasMore, onLoadMore"]
    Incremental --> MoreLoading["Pass later isLoading as isLoadingMore"]
    Paged --> PagerMeta["Render DataTableMetaRow"]
    Paged --> PagerHistory["Suppress list load-more callback"]
    PagerMeta --> Range["Page range and pager controls"]
```

### Incremental History Mode

When `metaRow?.pager` is undefined:

- `hasMore` is passed to `MingoChatHistory`.
- `onLoadMore` is passed to `MingoChatHistory`.
- `isLoading && dialogs.length > 0` becomes `isLoadingMore`.
- The history list can request and append another page according to its own interaction model.
- No page-level pager is forced by Chat Archive Page.

### Host Pager Mode

When `metaRow?.pager` is defined:

- `tableMetaRowLayout` receives the metadata, current row count, and derived loading state.
- `DataTableMetaRow` receives the original `metaRow`, the computed `paged` flag, `itemName="chat"`, the current row count, and the loading flag.
- `MingoChatHistory` receives `hasMore={false}` effectively because `!paged && hasMore` is false.
- `onLoadMore` is omitted from the history list.
- Page navigation remains in the metadata row, allowing the host's cursor pager to control the visible page.

The metadata row is drawn only when `tableMetaRowLayout` reports `meta.drawn`. This allows an empty first page to use the whole available area for its empty state while preserving metadata for an empty later page when the host pager requires it.

## Data and Event Flow

```mermaid
sequenceDiagram
    participant Host as Host page
    participant Page as Chat Archive Page
    participant Layout as Metadata layout
    participant History as MingoChatHistory
    participant User as User

    Host->>Page: Provide dialogs and view callbacks
    Page->>Layout: Derive row metadata and pager mode
    Layout-->>Page: drawn, paged, and layout state
    Page->>History: Provide dialogs, selection, loading, and pagination props
    History-->>User: Render grouped archived chat rows
    User->>History: Select a dialog
    History->>Page: Invoke onSelectDialog(id)
    Page->>Host: Forward selected dialog id
    User->>History: Request more rows in incremental mode
    History->>Page: Invoke onLoadMore()
    Page->>Host: Forward page request callback
```

The page is intentionally callback-driven. It does not own an asynchronous request, mutate dialog data, or interpret the selected identifier. A host update causes the component to render the next `dialogs` snapshot.

## Layout and Visual Behavior

The outer container is a flex column with minimum-height containment, full available flex growth, and system spacing:

- `min-h-0` allows nested scrolling content to fit inside a constrained page.
- `flex-1` lets the page occupy the available host region.
- `flex-col` places metadata above the archive content.
- `p-[var(--spacing-system-m)]` applies the medium system spacing token around the page.

The archive rows are rendered by `MingoChatHistory`, not duplicated in this module. This preserves the same grouped and bordered row layout between the active Mingo history experience and the archive page, including a loading layout that is designed to avoid a layout shift when real rows arrive.

The empty branch uses:

- `BoxArchiveIcon` at size 24.
- The title `No Archived Chats`.
- The description `Archived Mingo sessions will show here`.

The error branch uses the shared `ChatListLoadError` wording and styling convention, with a centered flexible layout and large system padding supplied by the page.

## Detailed Processing Flow

```mermaid
flowchart TD
    Start["Receive props"] --> Scope["Read loading scope"]
    Scope --> First["Compute firstLoad"]
    First --> Pager["Compute paged from metaRow"]
    Pager --> Meta["Call tableMetaRowLayout"]
    Meta --> DrawMeta{{"Metadata row drawn?"}}
    DrawMeta -->|"yes"| RenderMeta["Render DataTableMetaRow"]
    DrawMeta -->|"no"| Content
    RenderMeta --> Content{{"First load or dialogs exist?"}}
    Content -->|"yes"| RenderHistory["Render MingoChatHistory"]
    Content -->|"no"| Error{{"First-page error?"}}
    Error -->|"yes"| RenderError["Render ChatListLoadError"]
    Error -->|"no"| RenderEmpty["Render archive empty state"]
```

## Integration Guidance

A host integrating Chat Archive Page should:

1. Supply the current archived `DialogItem` snapshot.
2. Set `isFetching` or `isLoading` while the first page is empty so the history skeleton is shown instead of the empty state.
3. Keep the existing dialogs in `dialogs` while fetching later pages if the existing rows should remain visible.
4. Choose one pagination strategy:
   - Use `hasMore`, `onLoadMore`, and loading-more behavior for incremental history mode.
   - Supply a `TableMetaRow` with a pager for host-controlled page navigation.
5. Set `loadError` only when the first page failed with no rows available.
6. Provide `onRetry` when the host can retry the failed first-page request.
7. Implement selection behavior in `onSelectDialog`, including navigation or dialog activation.

## Edge Cases and Invariants

- **Empty first load:** The history skeleton wins over both the empty and error branches.
- **Retry in flight:** If a retry clears the list and sets a loading flag, the skeleton appears rather than a stale error or empty message.
- **Later load with visible rows:** The existing archive remains rendered, and incremental mode can indicate that more rows are loading.
- **First-page failure with no rows:** The error message replaces the empty state so the UI does not imply that the archive is genuinely empty.
- **Failure after rows are visible:** The error branch is not selected because `dialogs.length > 0`; the visible archive remains on screen.
- **Empty later page in pager mode:** Metadata can remain visible because pager presence is independent of row count.
- **Pager plus load-more props:** Pager mode takes precedence; the history list does not receive the incremental `onLoadMore` callback.
- **No retry callback:** The error component can render without an action button.
- **Dialog selection:** The page forwards the identifier and does not assume how the host resolves or displays it.

## Dependency Boundary

The implementation belongs to the OpenFrame OSS Library rather than a page-local web application file. The OpenFrame OSS Frontend consumes that library artifact at the pinned prerelease reference recorded for the repository. At runtime, the page therefore depends on the library's implementations of the history list, empty state, loading scope, data-table metadata, and shared load-error presentation.

This boundary is important when changing the component: visual behavior or prop semantics may affect every application surface that imports `ChatArchivePage` from the shared library. Changes to data retrieval, dialog persistence, NATS subscriptions, GraphQL history, or routing should be made in the host integration or the corresponding chat engine and history modules, not inferred or reimplemented inside this page component.

## Maintenance Notes

- Preserve the ordering of the rendering branches: first-load handling must occur before error and empty handling.
- Keep the `dialogs.length === 0` guard on first-page loading so later-page fetches do not erase the current archive view.
- Maintain the distinction between `metaRow` being present and `metaRow.pager` being defined; only the latter activates paged mode.
- If the list's default page size changes, verify that the archive skeleton and the active history layout still align.
- Keep user-visible empty and error copy consistent with the other Mingo chat list surfaces.
- When adding a new dependency, prefer the module's direct import pattern. The source explicitly imports the metadata row implementation rather than a broader data-table barrel to avoid pulling in unrelated feature exports.

## Source Reference

- [Chat Archive Page implementation in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/chat-archive-page.tsx)

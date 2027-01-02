# Chat Mingo History Rail

The Chat Mingo History Rail is the persistent chat-history column used by the wide Mingo layout. It keeps the primary chat action, ownership filtering, dialog history, pagination controls, loading feedback, and failure recovery in one host-controlled surface.

The module is implemented by `MingoHistoryRail` in the OpenFrame Frontend Core package and is consumed by this application's web experience. The rail is intentionally presentational: the host supplies dialogs, current selection, loading state, search state, pagination callbacks, and dialog-management callbacks.

[View the source component in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/mingo-history-rail.tsx)

## Purpose And Responsibilities

The Chat Mingo History Rail provides a stable left-hand navigation surface for Mingo conversations. Its responsibilities are to:

- Present a pinned **Start New Chat** action whenever `onNewChat` is supplied.
- Present the optional **My Chats / All Chats** ownership selector.
- Render the grouped dialog history through `MingoChatHistory`.
- Preserve the history-list surface while a search term is active, including when the search has no matches.
- Show the first-page loading state without briefly displaying the no-chats state.
- Delegate incremental loading to either scroll-based or button-based pagination.
- Expose row actions for rename, archive, copy-link, and context-compaction workflows.
- Replace the list with a retryable error block when the initial dialog request fails and no cached list is available.
- Render a consistent no-history state when there are no dialogs and no active search.

The rail does not fetch dialogs, own pagination cursors, filter dialogs by ownership, perform mutations, or manage modal state. Those concerns remain with the host application.

## Package And Runtime Context

The component belongs to the `@flamingo-stack/openframe-frontend-core` artifact supplied by the OpenFrame OSS Library. The frontend application uses that package as a runtime dependency. The component is a client-side React component and therefore expects to run within the application's client-rendered chat surface.

The relevant surrounding capabilities in the supplied module tree are:

- **Chat Mingo Chat History** — provides the grouped history presentation used inside the rail.
- **Chat Mingo Chat List Shared** — provides shared history-list types, status presentation, and load-more behavior.
- **Chat List Empty State** — provides the no-history presentation.
- **Chat Mingo GraphQL History** — provides history-domain types and dialog-item mapping elsewhere in the chat history pipeline.
- **Chat Mingo Chat Modals** — can host rename, archive, and unarchive flows initiated by the rail's row callbacks.
- **Chat Engine** — owns chat-thread and transport concerns; the rail only selects or starts dialogs and does not render live message streams.

These are integration relationships identified by the module tree. The rail's source file directly imports the history list, shared list utilities, empty-state component, UI controls, icons, and loading scope.

## Architecture Overview

```mermaid
flowchart LR
    Host["Mingo host application"] --> Rail["MingoHistoryRail"]
    Host --> State["Dialog, search, loading, and pagination state"]
    Rail --> NewChat["Start New Chat button"]
    Rail --> Scope["My Chats / All Chats selector"]
    Rail --> History["MingoChatHistory"]
    Rail --> Empty["ChatListEmptyState"]
    Rail --> Error["ChatListLoadError"]
    History --> Rows["Grouped dialog rows and row actions"]
    History --> Paging["Scroll or Show More pagination"]
    Host --> Engine["Chat engine and dialog lifecycle"]
    Host --> Modals["Rename, archive, and related dialogs"]
```

The host is the state owner. `MingoHistoryRail` derives only two display decisions locally:

1. `loading` is true when the shared loading scope is active or `isLoadingHistory` is true.
2. `hasList` is true when dialogs exist or a trimmed search query is present.

Everything else is passed through to the appropriate child component.

## Component Structure

### Root Layout

The root element is a flex column with a minimum height of zero, flexible growth, spacing based on the system spacing token, and internal padding. The optional `className` is merged onto this root through `cn`, allowing the host to add layout or theme-specific classes without changing the component's state behavior.

### Start New Chat Action

When `onNewChat` exists, the rail renders an outlined, full-width button at the top. The button includes the generated plus-circle icon and invokes `onNewChat` without accepting dialog-specific arguments.

The action is deliberately independent of the dialog list. It remains visible while the first page is loading, when the list is empty, when a search has no matches, and when the list has failed. In the failure state, it remains available above the retry block.

### Ownership Scope Selector

The selector is rendered only when both `scope` and `onScopeChange` are supplied and `loadError` is false. It exposes two values:

- `my` — **My Chats**
- `all` — **All Chats**

The host owns the selected value and is responsible for refiltering the `dialogs` array. The rail does not apply the filter itself. The selector remains visible in an empty state so a user can switch away from an empty ownership scope. It is hidden during a load failure because retry is the only useful list operation in that state.

### History List

`MingoChatHistory` is rendered when the rail is loading or `hasList` is true. The rail forwards the active dialog, dialog rows, search term, row-action handlers, and pagination settings.

The host is expected to provide dialogs sorted newest-first. Grouping into Today, Yesterday, and Older sections is handled by the history-list child rather than by the rail.

### Empty State

When the rail is not loading, has no dialogs, and has no active search, it renders `ChatListEmptyState` with:

- Icon: chats icon
- Title: **No Current Chats**
- Description: **Previous Mingo sessions will show here**

This state occupies the remaining list area. It is not used for a search with zero matches, because an active search must keep the history-list surface mounted so the search-specific empty result can be shown.

### Load Error State

When `loadError` is true, the rail renders `ChatListLoadError` in the remaining space and passes `onRetry` to it. This branch has priority over loading, the history list, and the ordinary empty state. The scope selector is also hidden in this branch.

## Public Contract

The public API is the `MingoHistoryRailProps` interface.

### Dialog And Selection Inputs

| Prop | Type | Meaning |
| --- | --- | --- |
| `dialogs` | `ReadonlyArray<DialogItem>` | Dialogs to display; the host supplies them sorted newest-first. |
| `activeDialogId` | `string` | Identifier of the currently open dialog, used to highlight its row. |
| `searchQuery` | `string` | Current server-side search term. A trimmed value keeps the history list mounted. |

`activeDialogId`, `searchQuery`, and the callbacks are optional so the rail can be used in read-only or partially integrated states.

### Primary And Row Actions

| Prop | Type | Meaning |
| --- | --- | --- |
| `onNewChat` | `() => void` | Clears or replaces the current conversation with a new-chat state. |
| `onSelectDialog` | `(id: string) => void` | Opens the selected dialog. |
| `onRequestRename` | `(dialog: DialogItem) => void` | Requests the host's rename workflow. |
| `onRequestArchive` | `(dialog: DialogItem) => void` | Requests the host's archive workflow. |
| `onRequestCopyLink` | `(dialog: DialogItem) => void` | Requests creation or copying of a shareable dialog link. |
| `onRequestCompact` | `(dialog: DialogItem) => void` | Requests context-memory compaction for the selected dialog. |

The rail does not invoke these callbacks conditionally based on permissions. The host controls whether an action is available by supplying the corresponding callback.

### Scope Inputs

| Prop | Type | Meaning |
| --- | --- | --- |
| `scope` | `MingoHistoryScope` | Current ownership scope. |
| `onScopeChange` | `(scope: MingoHistoryScope) => void` | Receives the next ownership scope. |

The selector appears only when both values are provided. Supplying one without the other has no visual effect.

### Pagination Inputs

| Prop | Type | Default | Meaning |
| --- | --- | --- | --- |
| `hasMore` | `boolean` | `false` | Indicates that another dialog page exists. |
| `isLoadingMore` | `boolean` | `false` | Indicates that the next page is loading. |
| `onLoadMore` | `() => void` | — | Fetches the next page. |
| `loadMore` | `'scroll' \| 'button'` | `'scroll'` | Selects end-of-list loading or an explicit Show More action. |
| `pageSize` | `number` | Child default | Number of loading rows to draw during the initial load. |

Pagination remains host-controlled. The rail forwards these values to `MingoChatHistory`; it does not manage cursors or deduplicate pages.

### Loading, Error, And Styling Inputs

| Prop | Type | Default | Meaning |
| --- | --- | --- | --- |
| `isLoadingHistory` | `boolean` | `false` | Indicates that the first history page is loading. |
| `loadError` | `boolean` | `false` | Indicates that the dialog list failed without usable cached data. |
| `onRetry` | `() => void` | — | Retries the failed dialog-list request. |
| `className` | `string` | — | Adds classes to the root element. |

The shared loading scope is combined with `isLoadingHistory`, so a parent loading boundary can activate the list skeleton even if the host has not separately toggled the history-specific flag.

## State Selection And Precedence

The render order is significant. The rail applies the following precedence:

1. Render the pinned Start New Chat action when its callback exists.
2. Render the scope selector when both scope props exist and there is no load error.
3. Render the load-error block when `loadError` is true.
4. Otherwise render `MingoChatHistory` when loading is active or the list should remain mounted.
5. Otherwise render the no-current-chats empty state.

```mermaid
flowchart TD
    Start["Receive rail props"] --> NewAction["Render Start New Chat when available"]
    NewAction --> ScopeCheck{"Scope and change handler provided?"}
    ScopeCheck -->|"Yes"| Scope["Render ownership selector"]
    ScopeCheck -->|"No"| ErrorCheck{"Load error?"}
    Scope --> ErrorCheck
    ErrorCheck -->|"Yes"| Error["Render retryable load error"]
    ErrorCheck -->|"No"| ListCheck{"Loading or dialogs or search?"}
    ListCheck -->|"Yes"| History["Render Mingo chat history"]
    ListCheck -->|"No"| Empty["Render No Current Chats"]
```

The diagram's scope branch is conditional on the absence of a load error in the implementation. In that case the selector check effectively becomes **scope and change handler provided and no load error**.

## Data And Event Flow

```mermaid
sequenceDiagram
    participant Host as Mingo host
    participant Rail as History rail
    participant List as Mingo chat history
    participant Engine as Chat engine

    Host->>Rail: Provide dialogs, selection, and view state
    Rail->>List: Forward dialog rows and list controls
    Host->>Rail: Provide onSelectDialog callback
    List-->>Rail: User selects a dialog
    Rail-->>Host: Invoke onSelectDialog with dialog id
    Host->>Engine: Hydrate or activate selected dialog
    Host->>Rail: Update activeDialogId and dialogs
    Rail->>List: Re-render selected row
```

For pagination, the history child triggers `onLoadMore` when the configured scroll sentinel is reached or when the user chooses Show More. The host fetches the next page, merges or replaces its dialog data, and passes the resulting array back to the rail.

```mermaid
flowchart LR
    User["User reaches list end"] --> Trigger{"Load mode"}
    Trigger -->|"scroll"| Sentinel["End-of-list sentinel"]
    Trigger -->|"button"| More["Show More action"]
    Sentinel --> Callback["Invoke onLoadMore"]
    More --> Callback
    Callback --> HostFetch["Host fetches next page"]
    HostFetch --> HostMerge["Host updates dialogs and hasMore"]
    HostMerge --> RailRender["Rail forwards updated list"]
```

## Integration Guidance

### Supplying Dialogs

Pass the currently available dialog records in newest-first order. Keep the active dialog identifier synchronized with the chat engine so selection highlighting and the open conversation do not diverge.

### Starting A New Chat

Use `onNewChat` to clear the active conversation or dispatch the application's new-dialog command. The rail does not create a dialog itself; it only exposes the action and leaves creation and welcome-state behavior to the host.

### Wiring Row Actions

Provide row callbacks only for actions supported by the host. For example, a host can open its rename or archive modal from the relevant callback and then refresh or optimistically update `dialogs`. The rail remains usable when any or all row callbacks are omitted.

### Handling Search

The search input is outside the rail, in the panel header according to the component contract. Pass the current server-side search term through `searchQuery`. A non-empty trimmed term keeps `MingoChatHistory` mounted even when `dialogs` is empty, preventing a transition to the general no-current-chats message while search results are being resolved.

### Handling Loading And Failure

Set `isLoadingHistory` while the first page is pending. The rail combines that flag with the ambient loading scope and delegates the visual loading state to `MingoChatHistory`.

Set `loadError` only when the dialog-list request failed without cached data. Supply `onRetry` so the error component can re-run the request. If cached dialogs remain available, the host should preserve the list instead of replacing it with the failure branch, according to the component's documented contract.

## Accessibility And Interaction Notes

- The primary action is a real button supplied by the shared Button component.
- The ownership control uses the shared TabSelector component, preserving the application's selector semantics.
- Dialog-row selection and row actions are delegated to the history-list component, which owns their detailed interaction behavior.
- The root uses `min-h-0` and flexible sizing so a long history can scroll within the intended split-layout region rather than forcing the whole layout to expand.
- The pinned action uses `shrink-0`, keeping it visible while the history area takes the remaining space.

## Performance And Consistency Characteristics

The rail performs no data transformation over the dialog collection. Its local work is limited to boolean state derivation and conditional composition. This keeps pagination, filtering, sorting, and dialog hydration outside the render path of the rail.

The same history child is used for loading and populated states. This avoids a separate rail-level loading implementation and keeps the wide layout aligned with the stacked Mingo history presentation. The explicit search-preservation rule also prevents avoidable unmounting and remounting of the list while server-side search results change.

## Failure Modes And Recovery

| Condition | Rail behavior | Host responsibility |
| --- | --- | --- |
| First page is pending | Shows the history child in loading mode. | Set `isLoadingHistory` or activate the loading scope. |
| More pages are pending | Keeps the list and forwards `isLoadingMore`. | Fetch and append or reconcile the next page. |
| No dialogs and no search | Shows **No Current Chats**. | Supply dialogs when history becomes available. |
| Search has no matches | Keeps the history child mounted. | Supply search results and search-aware list state. |
| Initial load failed without cache | Shows `ChatListLoadError`; hides scope selector. | Supply `onRetry` and retry the request. |
| A row action is unsupported | No corresponding action is enabled by the rail. | Omit that callback. |

## Testing Considerations

A focused test suite for the host integration should cover:

1. The Start New Chat button appears in populated, empty, loading, search, and error states when `onNewChat` is supplied.
2. The button is absent when `onNewChat` is omitted.
3. The ownership selector appears only when both scope props are supplied and disappears on load error.
4. An active search with zero dialogs renders the history child rather than the general empty state.
5. The first-page loading flag produces the list loading state.
6. Load errors take precedence over loading and empty states and expose retry behavior.
7. Dialog selection forwards the correct identifier.
8. Rename, archive, copy-link, and compact callbacks receive the correct dialog object.
9. Scroll and button pagination modes forward the expected configuration.
10. The active dialog identifier is passed through so the selected row remains highlighted.

## Source And Ownership

The implementation is defined in the OpenFrame OSS Library source file linked above. This repository consumes the component through the `@flamingo-stack/openframe-frontend-core` package. Application-specific fetching, dialog lifecycle, filtering, mutation handling, and routing remain owned by the consuming frontend host.

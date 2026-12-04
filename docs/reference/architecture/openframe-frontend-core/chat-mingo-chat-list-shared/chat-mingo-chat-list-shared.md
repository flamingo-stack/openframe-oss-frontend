# Chat Mingo Chat List Shared

The Chat Mingo Chat List Shared module provides the shared contract and behavior used by Mingo chat-history lists. It is supplied by the `@flamingo-stack/openframe-frontend-core` package and runs in this repository's web application. The module keeps list presentation consistent across the Mingo chat rail and the sidebar history section while leaving data fetching, search, scope selection, paging, and dialog actions under the control of the host.

Source implementation: [mingo-chat-list-shared.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/mingo-chat-list-shared.tsx)

## Module Responsibilities

The module establishes a small shared layer for two list surfaces:

- Defines the `MingoChatListProps` contract for dialogs, selection, actions, search, ownership, loading, errors, pagination, and density.
- Normalizes row ownership with `dialogOwnedByOther`.
- Resolves the visible row status with `mingoDialogStatusOf`.
- Provides consistent status glyphs through `MINGO_DIALOG_STATUS_GLYPHS`.
- Provides a shared first-page failure presentation through `ChatListLoadError`.
- Implements cursor-pagination prefetching with `useLoadMoreSentinel`.
- Keeps the host responsible for data acquisition and state transitions rather than embedding a transport or cache.

## Architectural Context

The module is part of the chat UI layer in the upstream OpenFrame frontend core library. The consuming application supplies dialog data and callbacks, while neighboring Mingo components choose the surrounding surface and controls. The shared module does not itself define a route, API endpoint, or persistence strategy.

```mermaid
flowchart LR
    App["OpenFrame web application"] --> Core["OpenFrame frontend core package"]
    Core --> Shared["Chat Mingo Chat List Shared"]
    Shared --> Rail["Mingo chat rail"]
    Shared --> Section["Sidebar history section"]
    App --> Data["Host-owned dialog data and paging"]
    Data --> Shared
    Shared --> UI["Rows, status glyphs, errors, and load sentinel"]
```

The repository ecosystem records `@flamingo-stack/openframe-frontend-core` as an upstream npm dependency at the pinned package preview URL. The module is therefore consumed as library code rather than maintained as a local implementation in this application repository.

## Core Public Components

### `MingoChatListProps`

`MingoChatListProps` is the primary integration contract. It is designed for a controlled host, but it supplies sensible local behavior for search visibility when the host does not control it.

#### Dialog And Selection Inputs

- `dialogs`: read-only dialog rows, expected newest first.
- `activeDialogId`: identifier of the selected dialog.
- `onSelectDialog`: callback invoked when a row is selected.
- `draftTitle`: optional unsaved chat title shown as a selected row at the top of the list.

#### List-Level Actions

- `onOpenArchive`: opens archived chats.
- `onWhatToAsk` and `whatToAskLabel`: expose the What to Ask command only when both the action and label are available.
- `moreMenuItems`: host-provided actions appended to the section menu.

The rail and sidebar section may place these actions differently, but the shared contract allows both surfaces to expose the same capabilities without duplicating action definitions.

#### Row Actions

The host can provide any combination of the following handlers:

- `onRequestRename`
- `onRequestArchive`
- `onRequestCopyLink`
- `onRequestCompact`

An action appears only when its corresponding handler is set. This makes the list reusable in contexts with different permissions or available operations.

#### Scope And Search

`scope` and `onScopeChange` represent the `my` and `all` history scopes. Both should be supplied together or omitted together. The rail presents scope selection in its menu, while the section presents it as a tab selector.

`searchQuery` and `onSearchChange` support server-side search. Search is enabled only when `onSearchChange` is supplied. `searchOpen` and `onSearchOpenChange` optionally make visibility controlled; otherwise the list maintains its own visibility state. Keyboard shortcut handling remains a host concern, including opening a collapsed sidebar before showing search.

#### Loading, Paging, And Failure State

- `hasMore`: indicates that another cursor page exists.
- `isLoadingMore`: prevents concurrent next-page requests.
- `onLoadMore`: fetches the next page.
- `loadMore`: selects scroll-triggered or button-triggered loading for the section; scroll is the default.
- `isLoadingHistory`: indicates that the first page is loading.
- `pageSize`: controls the number of loading rows, defaulting to the host's chat-history page size.
- `loadError`: indicates a first-page failure with no cached rows.
- `onRetry`: retries the initial load.

Search results and the rail use scrolling for additional pages. The section can additionally use a Show More button.

#### Ownership And Presentation

`ownedByOther` is the preferred way for a host to identify another user's dialog. If it is not supplied, `currentUserId` is compared with `dialog.owner.id`. Unknown ownership is treated as the viewer's own chat, avoiding guessed owner initials.

`density` supports:

- `default`: a 40-pixel row with an 18-pixel title.
- `compact`: a 32-pixel row with a 14-pixel title, compact day captions, and the active chat's shell tint.

## Status Resolution And Glyphs

### `MingoDialogStatus`

The status union contains three states:

- `working`: Mingo is actively answering in the dialog.
- `unread`: the viewer has an unseen reply.
- `approval`: Mingo is waiting for approval.

### `mingoDialogStatusOf`

`mingoDialogStatusOf(dialog, statusOf)` applies host status first. If the host does not return a status, the helper derives `unread` when `unreadMessagesCount` is greater than zero. Otherwise it returns `undefined`.

This precedence allows a host to represent active work or approval even when a dialog also has unread messages. The helper centralizes that precedence so the rail and sidebar do not disagree.

### `MINGO_DIALOG_STATUS_GLYPHS`

The glyph map associates every status with a React node and accessible label:

| Status | Visual treatment | Accessible label |
| --- | --- | --- |
| `working` | Animated HTML dot loader in secondary text color | Mingo is working |
| `unread` | Message indicator in accent color | New reply |
| `approval` | Shield-check icon in accent color | Waiting for approval |

The working indicator intentionally uses HTML boxes rather than an animated SVG child. The source documents this as a performance optimization for WebKit while a streamed reply is active.

## Ownership Resolution

### `dialogOwnedByOther`

`dialogOwnedByOther(dialog, ownedByOther, currentUserId)` follows a deterministic fallback sequence:

1. If `ownedByOther` exists, return its answer.
2. Otherwise read `dialog.owner.id`.
3. Return `true` only when both the current user ID and owner ID exist and differ.
4. Treat missing identity information as the viewer's own dialog.

```mermaid
flowchart TD
    Start["Resolve dialog ownership"] --> Override{{"Host predicate supplied?"}}
    Override -->|"Yes"| Host["Return host predicate result"]
    Override -->|"No"| Read["Read owner ID and current user ID"]
    Read --> Both{{"Both IDs exist and differ?"}}
    Both -->|"Yes"| Other["Dialog is owned by another user"]
    Both -->|"No"| Viewer["Treat dialog as viewer-owned"]
```

This conservative default prevents the list from displaying another person's initials based on incomplete metadata.

## Incremental Loading

### `LoadMoreSentinelOptions`

The hook accepts:

- `hasMore`: whether cursor pagination has another page.
- `isLoadingMore`: whether a next-page request is already running.
- `onLoadMore`: the next-page callback.
- `itemCount`: number of rows currently rendered.
- `rootRef`: optional scrolling element. When omitted, the viewport is used.

### `useLoadMoreSentinel`

The hook returns a ref for a one-pixel sentinel rendered after the final row. The consumer should render the sentinel only while `hasMore` is true.

The observer uses a 600-pixel bottom load-ahead margin. This begins loading approximately one screen before the end, allowing the next page to arrive before the reader reaches the list boundary. The observer also uses `scrollMargin` when supported so nested scroll containers can prefetch correctly; browsers that do not support that option still use the root margin.

The hook has several safeguards:

- It exits when no sentinel exists, when an explicitly supplied root is not mounted, when no more rows exist, or when `IntersectionObserver` is unavailable.
- It keeps the latest callback and loading flag in refs so the observer callback does not close over stale render values.
- It refuses to start another request while `isLoadingMore` is true.
- It re-arms after `itemCount`, `isLoadingMore`, or `hasMore` changes. This matters when a short page leaves the sentinel visible: the hook can continue chaining pages until the list fills or pagination ends.
- It disconnects the observer during cleanup.

```mermaid
sequenceDiagram
    participant Host as Host list
    participant Hook as Load-more hook
    participant Browser as IntersectionObserver
    participant API as History data source

    Host->>Hook: Provide hasMore, itemCount, loading state, callback
    Hook->>Browser: Observe sentinel with 600px load-ahead
    Browser-->>Hook: Sentinel intersects
    Hook->>Hook: Check current loading ref
    alt Not already loading
        Hook->>API: Invoke onLoadMore
        API-->>Host: Append next dialog page
        Host->>Hook: Increase itemCount or update loading state
        Hook->>Browser: Re-arm observer
    else Already loading
        Hook-->>Host: Suppress duplicate request
    end
```

## Loading And Error Presentation

### `ChatListLoadError`

`ChatListLoadError` is the shared empty-cache failure block. It displays:

- An alert-circle icon.
- The message “Couldn’t load your chats”.
- Supporting text explaining that the server could not be reached.
- An outline Try Again button when `onRetry` is supplied.

The shared component prevents wording and retry affordances from drifting between the rail and sidebar implementations. It does not perform the retry itself; the host callback owns the request and resulting state.

## Typical Data And Rendering Flow

The host obtains dialogs, determines the active row, and exposes callbacks. The shared list then resolves derived display state and renders the appropriate surface-specific controls.

```mermaid
flowchart TD
    Fetch["Host fetches dialog page"] --> Props["Build MingoChatListProps"]
    Props --> Ownership["Resolve row ownership"]
    Props --> Status["Resolve row status"]
    Props --> Surface["Render rail or sidebar section"]
    Status --> Row["Render dialog row"]
    Ownership --> Row
    Surface --> Search["Optional server-side search"]
    Surface --> Scope["Optional My Chats or All Chats"]
    Surface --> Actions["Optional archive and row actions"]
    Surface --> Sentinel["Render load sentinel when hasMore"]
    Sentinel --> More["Prefetch next page"]
    More --> Fetch
    Props --> Failure{{"Initial load failed with no cache?"}}
    Failure -->|"Yes"| Error["Render ChatListLoadError"]
    Failure -->|"No"| Surface
```

## Integration Guidance

1. Keep dialog acquisition in the host. Supply the current page through `dialogs` and append pages outside the shared list.
2. Keep `dialogs` newest first, as required by the prop contract.
3. Provide `statusOf` when the application has live streaming, approval, or notification state that cannot be inferred from `DialogItem` alone.
4. Prefer `ownedByOther` when ownership depends on tenant-specific rules or data that is not represented by the dialog owner ID.
5. Supply `onLoadMore` only when the host can safely fetch the next cursor page, and use `isLoadingMore` to serialize requests.
6. Render the sentinel after the last row and keep it mounted while `hasMore` remains true.
7. Use `onRetry` to reset or retry the initial query; do not make `ChatListLoadError` responsible for transport state.
8. Treat search as server-side input. Debounce and query cancellation belong to the host or its data layer, while `onSearchChange` receives the debounced value according to the contract.
9. Supply paired controls together: `scope` with `onScopeChange`, and controlled search state with `onSearchOpenChange`.

## Dependency Relationships

The source file directly uses shared frontend-core utilities and types:

- `cn` for class-name composition.
- Generated icon components for status and error affordances.
- `ActionsMenuItem` for host-provided menu actions.
- `Button` for the retry action.
- `DialogItem` for chat rows and ownership/status derivation.
- React hooks and types for the client component, refs, effects, and observer lifecycle.

The module is conceptually adjacent to the Mingo chat rail, chat history section, chat day grouping, chat history, and chat engine modules listed in the supplied module tree. Those modules provide surface composition, grouping, history retrieval, or runtime behavior; this module supplies only the shared list contract and list mechanics described here. No unverified local documentation links are introduced because those files were not generated in this run.

## Operational Considerations

- **Browser support:** If `IntersectionObserver` is unavailable, the hook performs no automatic loading. A host should provide an alternate button or pagination path when required.
- **Nested scrolling:** Pass `rootRef` when the sentinel is clipped by a known scrolling element. Without it, the viewport and intervening scroll boxes determine visibility.
- **Short pages:** Re-arming on `itemCount` prevents a visible sentinel from stalling pagination when a page does not fill the list.
- **Concurrent requests:** The loading ref blocks duplicate observer callbacks during an in-flight request.
- **Stale callbacks:** Callback refs allow the observer to invoke the latest host function without rebuilding the observer for every callback identity change.
- **Visibility semantics:** A translated or closed surface should not count as near solely because it is positioned beside the viewport; the load-ahead margin expands downward only.
- **Accessibility:** Status entries include human-readable labels, and the retry control uses a visible label rather than an icon alone.

## Summary

Chat Mingo Chat List Shared is the reusable boundary between Mingo chat-history surfaces and their host application state. Its most important design choices are explicit host ownership of data and actions, conservative ownership inference, host-first status precedence, consistent status and error UI, and observer-based cursor prefetching that remains safe under nested scrolling and repeated short pages.

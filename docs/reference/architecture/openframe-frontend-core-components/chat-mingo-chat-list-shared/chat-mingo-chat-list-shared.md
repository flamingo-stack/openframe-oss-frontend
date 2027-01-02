# Chat Mingo Chat List Shared

## Overview

The Chat Mingo Chat List Shared module defines the shared contract and behavior used by Mingo chat-history lists. It supplies the list props, status presentation, ownership resolution, first-page error state, and cursor-pagination sentinel used by multiple list surfaces, including the Mingo chat rail and the main chat-history section.

The implementation is provided by the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core` and is consumed by this repository's web application. The source file is [`mingo-chat-list-shared.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/mingo-chat-list-shared.tsx).

This module is intentionally presentation-oriented: the host owns fetching, search state, scope state, pagination state, and dialog actions, while the shared list surface renders those inputs consistently.

## Responsibilities

- Define the `MingoChatListProps` contract for chat-list hosts.
- Represent working, unread, and approval states with consistent glyphs and accessible labels.
- Resolve whether a dialog belongs to another user, with an explicit host override when available.
- Resolve a row status while preserving the unread fallback based on `unreadMessagesCount`.
- Render a consistent first-page load error and retry action.
- Provide viewport- or container-aware infinite scrolling through `useLoadMoreSentinel`.
- Keep list behavior consistent across default and compact density variants.

The module does not fetch dialogs, debounce search input, create dialogs, archive chats, or decide how a host stores state. Those responsibilities remain with the consuming chat-history or rail surface.

## Module Architecture

```mermaid
flowchart LR
    Host["Chat list host"] --> Contract["MingoChatListProps"]
    Contract --> Rows["Dialog rows"]
    Contract --> Status["Status resolution"]
    Contract --> Ownership["Ownership resolution"]
    Contract --> Paging["Load-more sentinel"]
    Status --> Glyphs["MINGO_DIALOG_STATUS_GLYPHS"]
    Ownership --> Rows
    Paging --> Host
    Rows --> Rail["Mingo chat rail"]
    Rows --> History["Chat history section"]
```

### Shared Surface Boundaries

| Concern | Owned by the host | Standardized by this module |
| --- | --- | --- |
| Dialog retrieval | Fetching, cursor management, caching | `dialogs` input shape and load-more callback contract |
| Selection | Active dialog state and navigation | `activeDialogId` and `onSelectDialog` props |
| Search | Query state, debounce, keyboard shortcut, server request | Search value and open-state callback contracts |
| Scope | My Chats or All Chats data selection | `MingoHistoryScope` and `onScopeChange` |
| Row actions | Rename, archive, copy-link, compact handlers | Conditional action callback props |
| Status | Application-specific status calculation | `statusOf` override and unread fallback |
| Ownership | Tenant- or application-specific ownership rules | `ownedByOther` override and safe fallback |
| Pagination | Page fetching and state transitions | `useLoadMoreSentinel` observer lifecycle |
| Error recovery | Retry implementation | Shared error copy and retry button |

## Public API

### `MingoChatListProps`

`MingoChatListProps` describes the data, controls, and rendering options required by both supported list surfaces. The dialog collection is read-only and is expected to be ordered newest first.

#### Dialog Rendering

| Property | Type | Purpose |
| --- | --- | --- |
| `dialogs` | `ReadonlyArray<DialogItem>` | Dialogs rendered by the list, newest first. |
| `activeDialogId` | `string` | Identifies the selected dialog. |
| `onSelectDialog` | `(id: string) => void` | Handles selection of a dialog. |
| `draftTitle` | `string` | Supplies the title for an unsaved, selected draft row such as “New Chat”. |
| `density` | `'default' \| 'compact'` | Selects the 40px default row or the compact three-column-shell row. |
| `className` | `string` | Adds host-provided styling to the list root. |

The component can receive an active dialog independently of the dialog array. This supports a newly created or not-yet-persisted chat being shown at the top while the host is still creating it.

#### Archive, Pinned Commands, and Row Actions

| Property | Type | Purpose |
| --- | --- | --- |
| `onOpenArchive` | `() => void` | Opens archived chats. The rail exposes it as an action; the section exposes it through its menu. |
| `pinned` | `PinnedCommands & { onStart: (command: PinnedCommand) => void }` | Provides server-pinned commands and the callback used to start one. |
| `moreMenuItems` | `ActionsMenuItem[]` | Adds host-owned actions to the section menu. |
| `onRequestRename` | `(dialog: DialogItem) => void` | Requests rename flow for a row. |
| `onRequestArchive` | `(dialog: DialogItem) => void` | Requests archive flow for a row. |
| `onRequestCopyLink` | `(dialog: DialogItem) => void` | Requests a shareable or navigable dialog link. |
| `onRequestCompact` | `(dialog: DialogItem) => void` | Requests conversation compaction. |

Row actions are opt-in: a row action should only be rendered when its corresponding handler is supplied. This allows the same shared list contract to support surfaces with different capabilities.

#### Scope and Search

| Property | Type | Purpose |
| --- | --- | --- |
| `scope` | `'my' \| 'all'` | Selects My Chats or All Chats. |
| `onScopeChange` | `(scope: MingoHistoryScope) => void` | Persists or applies a scope change. |
| `searchQuery` | `string` | Host-owned server-search term. |
| `onSearchChange` | `(query: string) => void` | Receives debounced search input. |
| `searchOpen` | `boolean` | Controlled search visibility. |
| `onSearchOpenChange` | `(open: boolean) => void` | Controls search visibility when supplied. |

Search is enabled only when `onSearchChange` is available. The host owns debouncing and server-side querying. If search visibility is uncontrolled, the list maintains local open state; a non-empty `searchQuery` can cause the rail's search field to start open. Keyboard shortcut binding, including Command-K or Control-K, belongs to the host rather than this module.

The two list surfaces intentionally present search differently:

- The rail uses a field in its header.
- The history section uses a search modal rendered by its host.

#### Pagination, Loading, and Failure

| Property | Type | Purpose |
| --- | --- | --- |
| `hasMore` | `boolean` | Indicates whether another cursor page exists. |
| `isLoadingMore` | `boolean` | Prevents concurrent next-page requests. |
| `onLoadMore` | `() => void` | Fetches the next page. |
| `loadMore` | `'scroll' \| 'button'` | Chooses scroll loading or a visible “Show more” action for the section. |
| `isLoadingHistory` | `boolean` | Indicates that the first page is loading. |
| `pageSize` | `number` | Controls the number of loading rows; the host supplies the page size. |
| `loadError` | `boolean` | Indicates a first-page failure with no cached data. |
| `onRetry` | `() => void` | Retries the first-page request. |

Search results and the rail always use scrolling for subsequent pages. The main history section can use either scrolling or a button. `isLoadingHistory` is distinct from `isLoadingMore`: the former represents the initial empty state, while the latter represents appending to existing rows.

#### Status and Ownership

| Property | Type | Purpose |
| --- | --- | --- |
| `statusOf` | `(dialog: DialogItem) => MingoDialogStatus \| undefined` | Supplies a host-derived working, unread, or approval status. |
| `ownedByOther` | `(dialog: DialogItem) => boolean` | Explicitly identifies dialogs owned by another user. |
| `currentUserId` | `string \| null` | Fallback identity used to compare the dialog owner. |

`ownedByOther` and `currentUserId` are primarily used by the history section. The rail can omit them when it does not display owner identity.

## Status Presentation

`MingoDialogStatus` has three values:

- `working`: Mingo is currently answering in the dialog.
- `unread`: the user has an unseen reply.
- `approval`: Mingo is waiting for an approval.

`MINGO_DIALOG_STATUS_GLYPHS` maps each status to both a React glyph and an accessible label. Working uses lightweight HTML dot boxes through `WorkingDots`; unread uses `MessageIndicatorIcon`; approval uses `ShieldCheckIcon`.

```mermaid
flowchart TD
    Dialog["Dialog item"] --> Explicit["statusOf callback"]
    Explicit -->|"status returned"| ExplicitStatus["Use host status"]
    Explicit -->|"undefined"| Count["Read unreadMessagesCount"]
    Count -->|"count greater than zero"| Unread["Use unread status"]
    Count -->|"zero or absent"| None["No status glyph"]
    ExplicitStatus --> Glyph["MINGO_DIALOG_STATUS_GLYPHS"]
    Unread --> Glyph
```

### `mingoDialogStatusOf`

`mingoDialogStatusOf(dialog, statusOf)` applies the status precedence rule:

1. Call `statusOf` when supplied.
2. Preserve the returned status, including an explicit `undefined`.
3. If the callback does not return a status, mark the row unread when `unreadMessagesCount` is greater than zero.
4. Otherwise return `undefined`.

This lets a host provide statuses such as working or approval while retaining a common unread fallback. It also means the list does not infer working or approval from unrelated dialog fields.

### Status Accessibility

Each status glyph has a label suitable for an accessible row treatment:

| Status | Visual treatment | Label |
| --- | --- | --- |
| Working | Animated HTML dot loader | `Mingo is working` |
| Unread | Accent message indicator | `New reply` |
| Approval | Accent shield-check icon | `Waiting for approval` |

The working indicator deliberately avoids an animated SVG child. The implementation uses three HTML spans with the `ods-dots-loader` class so streaming rows have a lower animation cost, especially in WebKit.

## Ownership Resolution

### `dialogOwnedByOther`

`dialogOwnedByOther(dialog, ownedByOther, currentUserId)` determines whether a row should show another user's owner initials.

```mermaid
flowchart TD
    Dialog["Dialog item"] --> Override{{"ownedByOther supplied?"}}
    Override -->|"yes"| Answer["Return host answer"]
    Override -->|"no"| Owner["Read dialog.owner.id"]
    Owner --> Compare{{"Current user and owner IDs both exist and differ?"}}
    Compare -->|"yes"| Other["Owned by another user"]
    Compare -->|"no"| Viewer["Treat as viewer's chat"]
```

The explicit callback always wins. Without it, the fallback returns `true` only when all of the following are present:

- `currentUserId` is truthy.
- `dialog.owner?.id` is truthy.
- The owner ID differs from the current user ID.

Unknown ownership is treated as the viewer's own chat. This conservative behavior avoids displaying a stranger's initials based on incomplete data. Hosts that have stronger tenant or permission knowledge should provide `ownedByOther` explicitly.

## Load Error State

`ChatListLoadError` is the shared first-page failure presentation. It renders:

1. An alert-circle icon.
2. The primary message “Couldn’t load your chats”.
3. The secondary explanation “Something went wrong reaching the server. Try again.”
4. An outline “Try again” button when `onRetry` is provided.

The error block is intended for the case where the first page failed and there is no cached list to preserve. A host should not replace an already populated list with this state merely because a later page failed; later-page failures belong to the host's pagination treatment.

```mermaid
stateDiagram-v2
    [*] --> LoadingFirstPage
    LoadingFirstPage --> ShowingRows: "First page succeeds"
    LoadingFirstPage --> FirstPageError: "No cached rows and request fails"
    FirstPageError --> LoadingFirstPage: "onRetry"
    ShowingRows --> LoadingNextPage: "hasMore and sentinel reached"
    LoadingNextPage --> ShowingRows: "Next page succeeds"
    ShowingRows --> ShowingRows: "Later-page failure handled by host"
```

## Infinite Scrolling

### `LoadMoreSentinelOptions`

`LoadMoreSentinelOptions` configures the observer used by `useLoadMoreSentinel`:

| Property | Type | Purpose |
| --- | --- | --- |
| `hasMore` | `boolean` | Keeps the observer active only while more rows exist. |
| `isLoadingMore` | `boolean` | Blocks duplicate requests while a page is loading. |
| `onLoadMore` | `() => void` | Callback that requests the next page. |
| `itemCount` | `number` | Re-arms the observer after a page lands. |
| `rootRef` | `RefObject<HTMLElement \| null>` | Optional scrolling container; omitted means the viewport. |

The hook returns a ref for a small sentinel element placed after the final rendered row. The sentinel should be rendered only when `hasMore` is true.

```mermaid
sequenceDiagram
    participant List as "Chat list"
    participant Sentinel as "End sentinel"
    participant Observer as "IntersectionObserver"
    participant Host as "Pagination host"

    List->>Sentinel: "Render after final row"
    List->>Observer: "Observe sentinel with 600px look-ahead"
    Observer-->>Host: "Sentinel intersects"
    Host->>Host: "Check isLoadingMore"
    Host-->>List: "Append next page"
    List->>Observer: "Re-arm after itemCount changes"
```

### Observer Behavior

The hook uses the following behavior:

- `root` is the supplied `rootRef.current`, or `null` for the viewport.
- `rootMargin` is `0px 0px 600px 0px`, loading roughly one screen ahead below the list.
- `scrollMargin` uses the same value so nested scroll boxes can also trigger early loading when supported by the browser.
- The threshold is `0.1`.
- The callback does nothing while `isLoadingMore` is true.
- The observer is not installed when there is no sentinel, when a required root is not mounted, when `hasMore` is false, or when `IntersectionObserver` is unavailable.
- Cleanup disconnects the observer.

The observer effect depends on `hasMore`, `isLoadingMore`, `itemCount`, and `rootRef`. Including `itemCount` is important: after a page is appended, the sentinel can remain inside the preload area. Re-observing causes the current intersection to be evaluated again and allows short pages to chain-load until the list fills its container or `hasMore` becomes false.

The hook stores `onLoadMore` and `isLoadingMore` in refs updated by an unconditional effect. This keeps the observer callback current without installing render-time values that could originate from a discarded render attempt.

### Pagination Flow

```mermaid
flowchart TD
    Start["Render rows and sentinel"] --> More{{"hasMore?"}}
    More -->|"no"| Stop["Do not observe"]
    More -->|"yes"| Ready["Create observer"]
    Ready --> Near{{"Sentinel within preload area?"}}
    Near -->|"no"| Wait["Wait for intersection"]
    Near -->|"yes"| Loading{{"isLoadingMore?"}}
    Loading -->|"yes"| Wait
    Loading -->|"no"| Fetch["Call onLoadMore"]
    Fetch --> Append["Host appends page"]
    Append --> ReArm["itemCount changes and observer re-arms"]
    ReArm --> More
```

## Integration Model

The expected integration pattern is:

1. The host fetches or subscribes to dialog history.
2. The host derives `dialogs`, `hasMore`, loading flags, and any server error state.
3. The host supplies selection, archive, rename, search, scope, and retry callbacks.
4. The list uses `mingoDialogStatusOf` to turn host status information into row status.
5. The list uses `dialogOwnedByOther` when owner identity is displayed.
6. The list attaches the ref returned by `useLoadMoreSentinel` to the trailing sentinel.
7. The host appends a page and changes `itemCount`, allowing the observer to re-arm.

The contract supports both the rail and the history section without requiring either surface to duplicate status, ownership, error, or pagination rules.

## Example Host Wiring

The following example is schematic and shows the ownership of state rather than a complete application component.

```tsx
const loadMoreRef = useLoadMoreSentinel({
  hasMore,
  isLoadingMore,
  onLoadMore: fetchNextDialogs,
  itemCount: dialogs.length,
  rootRef: historyScrollRef,
});

const statusOf = (dialog: DialogItem): MingoDialogStatus | undefined => {
  if (workingDialogIds.has(dialog.id)) return 'working';
  if (approvalDialogIds.has(dialog.id)) return 'approval';
  return undefined;
};

<MingoChatList
  dialogs={dialogs}
  activeDialogId={activeDialogId}
  onSelectDialog={selectDialog}
  statusOf={statusOf}
  ownedByOther={(dialog) => dialog.owner?.id !== currentUserId}
  currentUserId={currentUserId}
  hasMore={hasMore}
  isLoadingMore={isLoadingMore}
  onLoadMore={fetchNextDialogs}
  loadError={loadError}
  onRetry={retryDialogs}
/>

{hasMore && <div ref={loadMoreRef} aria-hidden="true" />}
```

The host should adapt this pattern to the actual list component and preserve the distinction between initial loading and subsequent page loading. The shared module's source remains the authoritative implementation for observer details and status precedence.

## Dependency Relationships

The module is a consumer-facing component of the OpenFrame OSS Library rather than an application-local data service. Its direct implementation dependencies are:

- React hooks and types: `useEffect`, `useRef`, `ReactNode`, and `RefObject`.
- The shared `cn` class-name utility.
- Generated icon components for alert, message, refresh, and approval states.
- Shared `Button` and `ActionsMenuItem` UI contracts.
- Slash-command types `PinnedCommand` and `PinnedCommands`.
- The shared `DialogItem` component type.
- The browser `IntersectionObserver` API for pagination.

```mermaid
flowchart LR
    ListShared["Chat Mingo Chat List Shared"] --> React["React hooks and types"]
    ListShared --> Styles["cn and ODS classes"]
    ListShared --> Icons["Generated icon components"]
    ListShared --> Ui["Button and actions-menu types"]
    ListShared --> DialogTypes["DialogItem"]
    ListShared --> Browser["IntersectionObserver"]
    ListShared --> Consumers["Mingo rail and history section"]
```

The repository ecosystem records the frontend core package as an npm dependency supplied by the OpenFrame OSS Library. The shared file is therefore versioned and released with that library artifact, while the consuming application supplies runtime data and host callbacks.

## Operational Considerations

### Keep Status Derivation Outside the List

The list should remain unaware of transport-specific states. Derive working and approval sets from the chat engine, stream, or application state in the host, then provide `statusOf`. This prevents the shared row contract from coupling itself to one transport implementation.

### Prefer Explicit Ownership When Data Is Ambiguous

If the server can distinguish tenant-wide ownership more accurately than an owner ID comparison, provide `ownedByOther`. The fallback intentionally treats missing identity data as belonging to the viewer.

### Avoid Concurrent Page Requests

Always reflect the in-flight page request through `isLoadingMore`. The observer may receive multiple intersection notifications, especially when the sentinel remains visible after a short page. The hook protects against duplicate calls using its current loading ref, but the host should also make its fetch operation idempotent or cursor-safe.

### Preserve Existing Rows on Later Failures

`ChatListLoadError` is for an empty, failed first page. If a later page fails, keep cached rows visible and provide a host-owned retry or continuation treatment rather than replacing the complete list with the first-page error block.

### Account for Browser Support

When `IntersectionObserver` is unavailable, `useLoadMoreSentinel` does not invoke `onLoadMore`. A host that must support such an environment should provide a button-based loading path or another compatible fallback. The `loadMore: 'button'` contract is particularly appropriate for the history section.

## Testing Guidance

Tests for consumers or wrappers around this module should cover:

- Explicit `statusOf` output taking precedence over unread count.
- Unread fallback when `unreadMessagesCount` is greater than zero.
- No status when the unread count is absent or zero.
- Explicit `ownedByOther` output taking precedence over `currentUserId` comparison.
- Missing owner identity being treated as viewer-owned.
- Retry button presence only when `onRetry` is supplied.
- No pagination callback when `hasMore` is false.
- No duplicate pagination callback while `isLoadingMore` is true.
- Re-arming after `itemCount` changes while the sentinel remains visible.
- Observer cleanup on unmount or dependency changes.
- Correct behavior with a nested `rootRef` and with no root ref.
- Rail versus history-section differences for search, scope, archive, pinned commands, density, and load-more presentation.

## Summary

Chat Mingo Chat List Shared is the consistency layer for Mingo conversation lists. It standardizes the public list contract, status and ownership resolution, first-page failure messaging, and near-end pagination while leaving data ownership and application workflows to the host. Its design allows the Mingo rail and chat-history section to present the same dialog semantics across different layouts, search experiences, and pagination controls.

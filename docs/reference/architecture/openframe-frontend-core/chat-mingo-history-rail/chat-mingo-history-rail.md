# Chat Mingo History Rail

The Chat Mingo History Rail is the persistent chat-history column used by the wide Mingo layout. It presents the host-provided dialog history beside the active chat block, keeps the primary **Start New Chat** action visible in every non-error state, and coordinates loading, search, pagination, scope selection, and row actions without owning the underlying dialog data.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend. The source file is [mingo-history-rail.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/mingo-history-rail.tsx).

## Purpose and Responsibilities

The Chat Mingo History Rail adapts the shared Mingo chat-history list to a fixed side-column presentation. Its responsibilities are deliberately limited to layout and state composition:

- Render a full-width **Start New Chat** button when `onNewChat` is supplied.
- Optionally render the two-state **My Chats / All Chats** selector.
- Decide whether to show the history list, its loading state, or the no-chats empty state.
- Preserve the history list while a search query is active, including when the query has no matches.
- Forward dialog selection, row actions, pagination, and retry events to the host.
- Display a load-error surface instead of an empty state when the initial request failed without cached data.

The host remains responsible for fetching dialogs, sorting them newest-first, applying ownership-scope filters, maintaining the active dialog, and implementing mutations such as rename or archive.

## Position in the System

This module is one component in the chat experience assembled by the shared frontend library. The frontend application supplies state and callbacks, while the rail composes shared presentation components from the same library.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend"] --> Rail["Chat Mingo History Rail"]
    Rail --> History["Mingo Chat History"]
    Rail --> Empty["Chat List Empty State"]
    Rail --> Error["Chat List Load Error"]
    Rail --> Scope["Tab Selector"]
    Rail --> NewChat["Start New Chat Button"]
    History --> Dialogs["Host-supplied dialogs"]
    History --> Actions["Host callbacks"]
```

The component is not a data-access layer. It receives an already prepared `dialogs` array and passes pagination requests back to the host through `onLoadMore`. This keeps transport and caching decisions outside the presentation component.

## Architecture Overview

The rail is a client component with one root flex column. Its children are arranged in this order:

1. A pinned new-chat action, when available.
2. An optional ownership-scope selector.
3. Exactly one of the error surface, the history list, or the no-chats empty state.

```mermaid
flowchart TD
    Root["Rail root"] --> New["Pinned Start New Chat"]
    Root --> ScopeCheck{{"Scope and handler provided?"}}
    ScopeCheck -->|"Yes"| Scope["My Chats or All Chats selector"]
    ScopeCheck -->|"No"| Content["Content state"]
    Scope --> Content
    Content --> ErrorCheck{{"Load error?"}}
    ErrorCheck -->|"Yes"| Error["Retryable load error"]
    ErrorCheck -->|"No"| LoadCheck{{"Loading?"}}
    LoadCheck -->|"Yes"| History["Mingo Chat History loading state"]
    LoadCheck -->|"No"| ListCheck{{"Dialogs or search query?"}}
    ListCheck -->|"Yes"| History
    ListCheck -->|"No"| Empty["No Current Chats empty state"]
```

The `cn` utility merges the component's structural classes with the caller's optional `className`. The root uses a flexible column with minimum-height constraints so the history region can occupy the available vertical space in a split layout.

## Component Contract

The sole public symbol in this module is `MingoHistoryRailProps`. The following sections describe the contract grouped by behavior.

### Dialog Selection and New Chats

| Prop | Type | Behavior |
| --- | --- | --- |
| `dialogs` | `ReadonlyArray<DialogItem>` | Dialog rows to render. The host must provide them sorted newest-first. |
| `activeDialogId` | `string` | Identifies the currently open dialog so the list can highlight it. |
| `onSelectDialog` | `(id: string) => void` | Called when a user opens a dialog. |
| `onNewChat` | `() => void` | Enables the pinned **Start New Chat** button. |

The new-chat button is intentionally independent of list contents. It remains visible when there are no dialogs, while the first page is loading, or while a search returns no matches. It is not rendered when `onNewChat` is absent.

### Row Actions

These optional callbacks enable actions on individual dialog rows. The rail only forwards the selected `DialogItem`; mutation behavior belongs to the host.

| Prop | Action enabled |
| --- | --- |
| `onRequestRename` | Rename Chat |
| `onRequestArchive` | Archive Chat |
| `onRequestCopyLink` | Copy Chat Link |
| `onRequestCompact` | Compact Chat Memory |

When a callback is omitted, the corresponding action is not enabled by the downstream history list.

### Ownership Scope

| Prop | Type | Behavior |
| --- | --- | --- |
| `scope` | `MingoHistoryScope` | Current ownership scope, normally `my` or `all`. |
| `onScopeChange` | `(scope: MingoHistoryScope) => void` | Receives the selected scope. |

The selector is rendered only when both `scope` and `onScopeChange` are present. The host owns the selected value and must refilter the `dialogs` array. The rail does not fetch or filter dialogs itself.

The selector is available in an empty state, which lets a user move from an empty **My Chats** view to **All Chats**. It is hidden during `loadError`, because retry is the only useful action while the initial list cannot be loaded.

### Search and Pagination

| Prop | Type | Default | Behavior |
| --- | --- | --- | --- |
| `searchQuery` | `string` | Not set | Keeps the list mounted for active searches and drives the no-results state in the list. |
| `hasMore` | `boolean` | `false` | Indicates that another cursor page exists. |
| `isLoadingMore` | `boolean` | `false` | Indicates that the next page is being fetched. |
| `onLoadMore` | `() => void` | Not set | Requests the next page. |
| `loadMore` | `'scroll' \| 'button'` | `'scroll'` | Chooses an end-of-list sentinel or a **Show more** control. |
| `pageSize` | `number` | Downstream default | Controls the number of loading placeholders drawn by the history list. |

The search input is owned by the surrounding panel header, not by the rail body. The rail uses `searchQuery` only to determine whether the history list must remain mounted. Whitespace-only input is treated as no active search.

When `loadMore` is `scroll`, the downstream list requests another page as its end enters view. When it is `button`, the downstream list exposes a page-at-a-time control. In both cases, fetching is initiated by the host callback.

### Loading and Error State

| Prop | Type | Default | Behavior |
| --- | --- | --- | --- |
| `isLoadingHistory` | `boolean` | `false` | Marks the first history page as loading. |
| `loadError` | `boolean` | `false` | Shows the retryable error block instead of the empty state. |
| `onRetry` | `() => void` | Not set | Receives a retry request from the error block. |

The effective loading value is the result of `useLoadingScope()` or `isLoadingHistory`. This allows an enclosing loading scope to keep the rail consistent with a broader page transition. Loading takes precedence over the no-chats state, preventing an empty-state flash before the first page arrives.

### Styling

| Prop | Type | Behavior |
| --- | --- | --- |
| `className` | `string` | Appended to the root element through `cn`. |

The internal classes establish the rail's flex behavior, spacing, padding, and non-shrinking controls. Consumers can add classes without replacing those structural defaults.

## State Resolution

The render decision can be expressed as two derived values:

```text
loading = useLoadingScope() OR isLoadingHistory
hasSearch = searchQuery contains non-whitespace text
hasList = dialogs.length is greater than zero OR hasSearch
```

The content selection then follows this priority order:

1. `loadError` renders `ChatListLoadError`.
2. Otherwise, `loading` or `hasList` renders `MingoChatHistory`.
3. Otherwise, `ChatListEmptyState` renders **No Current Chats** with the message **Previous Mingo sessions will show here**.

```mermaid
stateDiagram-v2
    [*] --> Ready
    Ready --> Loading: first page or loading scope active
    Ready --> History: dialogs exist
    Ready --> Searching: search query is non-empty
    Ready --> Empty: no dialogs and no search
    Loading --> History: loading completes with dialogs or search
    Loading --> Empty: loading completes with no dialogs and no search
    Loading --> Error: initial request fails
    Searching --> History: query remains active
    Searching --> Empty: query cleared and no dialogs
    History --> Searching: search query becomes active
    History --> Empty: dialogs removed and query cleared
    Error --> Loading: retry requested
```

The `Error` state is intentionally evaluated before loading and list-state checks. If both an error flag and cached dialogs are present, the rail still gives error precedence according to the component's explicit contract.

## Data and Event Flow

The rail is controlled by its host. Dialog data flows downward, and user intent flows upward through callbacks.

```mermaid
sequenceDiagram
    participant Host as Host chat layout
    participant Rail as Chat Mingo History Rail
    participant List as Mingo Chat History
    participant Service as Dialog data service
    Host->>Service: Fetch first dialog page
    Service-->>Host: Dialog items and cursor state
    Host->>Rail: Render dialogs and state props
    Rail->>List: Render sorted dialog rows
    User->>List: Select, paginate, or invoke row action
    List->>Rail: Invoke supplied callback
    Rail->>Host: Forward dialog id or dialog item
    Host->>Service: Apply navigation, mutation, or next-page request
    Service-->>Host: Updated dialog state
    Host->>Rail: Re-render with new props
```

The rail does not mutate the `dialogs` array. A selection can change `activeDialogId`, a scope change can replace the filtered collection, and archive or rename operations can cause the host to provide a new collection.

## Rendering States

### Normal History

When dialogs are available, `MingoChatHistory` receives the active dialog, row-action callbacks, search term, and pagination configuration. The rail supplies no separate row renderer, so grouping, status presentation, and list-level interactions remain centralized in the shared history component.

### Loading

When either the enclosing loading scope or `isLoadingHistory` is active, the rail renders `MingoChatHistory` with `loading` enabled. This preserves the list's loading geometry and avoids switching immediately to **No Current Chats** while the first request is unresolved.

### Empty History

When there are no dialogs and no active search, the list area renders `ChatListEmptyState` with:

- The chats icon.
- The title **No Current Chats**.
- The description **Previous Mingo sessions will show here**.

The pinned new-chat action and optional scope selector remain outside this conditional content and therefore remain available.

### Search With No Matches

A non-empty trimmed `searchQuery` makes `hasList` true even when `dialogs` is empty. This keeps `MingoChatHistory` mounted so it can present its search-specific no-results state and avoids flashing the general no-chats message.

### Load Error

When `loadError` is true, the rail renders `ChatListLoadError` with a centered, flexible content region. The optional `onRetry` callback is passed through. The scope selector is suppressed, while the pinned new-chat action remains available if supplied.

## Integration Guidance

A host integrating the rail should:

1. Fetch and sort dialogs newest-first before passing them as `dialogs`.
2. Keep `activeDialogId` synchronized with the open chat block.
3. Provide `onNewChat` if the layout supports starting a conversation from the rail.
4. Provide both `scope` and `onScopeChange` when ownership filtering is supported.
5. Pass the server-side search term from the surrounding header.
6. Track first-page and next-page loading separately with `isLoadingHistory` and `isLoadingMore`.
7. Set `hasMore` and `onLoadMore` from the pagination response.
8. Set `loadError` only for the intended initial-list failure state and provide `onRetry` when recovery is possible.
9. Implement row actions in the host, including confirmation dialogs or toasts where appropriate.

A minimal integration shape is shown below. The example is illustrative and does not prescribe a particular data-fetching library.

```tsx
<MingoHistoryRail
  dialogs={dialogs}
  activeDialogId={activeDialogId}
  onSelectDialog={openDialog}
  onNewChat={startNewChat}
  onRequestRename={requestRename}
  onRequestArchive={requestArchive}
  scope={scope}
  onScopeChange={setScope}
  searchQuery={searchQuery}
  hasMore={hasMore}
  isLoadingMore={isLoadingMore}
  onLoadMore={loadNextPage}
  loadMore="scroll"
  isLoadingHistory={isLoadingHistory}
  loadError={loadError}
  onRetry={retryHistory}
/>
```

## Accessibility and Interaction Considerations

The rail delegates control semantics to shared UI components:

- `Button` provides the new-chat button behavior and icon placement.
- `TabSelector` provides the ownership-scope control when enabled.
- `MingoChatHistory` owns dialog-row interaction and pagination affordances.
- The empty and error components own their respective messaging and retry interaction.

Consumers should provide stable callback behavior and ensure that selecting a dialog updates the active state promptly. Because the rail can remain mounted while the host refilters or reloads data, the host should also handle stale active identifiers gracefully.

## Dependency Summary

| Dependency | Role |
| --- | --- |
| `cn` | Combines root layout classes with the caller's classes. |
| `ChatsIcon` | Visual marker for the no-chats empty state. |
| `PlusCircleIcon` | Leading icon for **Start New Chat**. |
| `Button` | Renders the pinned primary action. |
| `useLoadingScope` | Incorporates ambient loading state into the rail. |
| `TabSelector` | Renders the optional ownership-scope selector. |
| `ChatListEmptyState` | Presents the no-history state. |
| `MingoChatHistory` | Renders dialog rows, search behavior, loading placeholders, and pagination. |
| `ChatListLoadError` | Presents the failed-load state and retry affordance. |
| `MingoHistoryScope` and `DialogItem` | Define scope and dialog data contracts used by the rail. |

These dependencies are internal modules of the shared `openframe-frontend-core` artifact. The OpenFrame OSS Frontend application consumes that artifact at the pinned package URL recorded for this repository: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

## Design Invariants

The following behaviors are important when modifying the component:

- The new-chat action stays above the list and does not disappear merely because history is empty.
- The scope selector requires both a value and a change handler.
- Scope selection changes are delegated to the host rather than applied locally.
- Search keeps the history list mounted even with zero matching dialogs.
- Ambient loading and explicit first-page loading are combined with logical OR.
- Load errors take precedence over loading, search, and empty-state rendering.
- The rail passes pagination and row-action events upward instead of owning data mutations.
- Dialog ordering is an input contract: the host supplies newest-first data.

Maintaining these invariants keeps the wide rail consistent with the stacked Mingo history presentation while preserving a single source of truth for dialog state.
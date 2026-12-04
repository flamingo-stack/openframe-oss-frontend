# Chat Mingo Chat Rail

The Chat Mingo Chat Rail module provides the Mingo conversation-list surface for the OpenFrame frontend. It renders either the dedicated chat rail used by the v2 chat panel or the history section embedded in a host navigation sidebar. The module is published by the `@flamingo-stack/openframe-frontend-core` artifact and consumed by this application through the frontend core dependency.

The primary exported component is `MingoChatRail`; `MingoChatRailProps` combines the shared conversation-list contract with rail-specific controls.

## Module Location And Ownership

- **Application role:** OpenFrame OSS Frontend application.
- **Runtime artifact:** `@flamingo-stack/openframe-frontend-core`.
- **Pinned artifact source:** `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.
- **Implementation file:** `openframe-frontend-core/src/components/chat/mingo-chat-rail.tsx`.
- **Verified source:** [mingo-chat-rail.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/mingo-chat-rail.tsx).

The implementation belongs to the OpenFrame OSS Library rather than this repository's application source. Changes to its behavior therefore require updating the library artifact consumed by the application.

## Responsibilities

Chat Mingo Chat Rail is responsible for:

1. Selecting the presentation variant: a fixed-width rail or an embedded history section.
2. Building the rail's primary actions, including starting a chat, opening the archive, and opening the Mingo prompt catalog.
3. Rendering the current-chat list with active, draft, loading, empty, search-empty, and error states.
4. Exposing chat scope and search controls through an overflow menu.
5. Rendering per-dialog status glyphs and contextual row actions.
6. Loading additional dialog pages when the list-end sentinel becomes visible.
7. Preserving accessible names for the rail, menus, expand control, status glyphs, and row actions.

It does not fetch dialogs, decide which dialog is active, persist chat mutations, or implement the archive and rename operations. Those behaviors are supplied by the host through props and callbacks.

## Architecture Overview

The component is a presentation boundary between an application-owned chat state and reusable frontend-core chat primitives.

```mermaid
flowchart LR
    Host["Host Chat State"] --> Rail["MingoChatRail"]
    Rail --> Variant{"Variant"}
    Variant --> Panel["MingoChatRailPanel"]
    Variant --> Section["MingoChatHistorySection"]
    Panel --> Sidebar["ChatNavSidebar"]
    Panel --> History["Chat History Rows"]
    Panel --> Menus["Actions Menus"]
    Panel --> Search["Chat Header Search Field"]
    Panel --> Pager["Load More Sentinel"]
    Section --> SectionHistory["Embedded History Section"]
    Sidebar --> ChatItem["Chat List Item"]
    History --> ChatItem
```

The `rail` variant owns the outer rail composition. The `section` variant delegates directly to `MingoChatHistorySection`, allowing the same shared dialog-list contract to be placed in a host sidebar without duplicating section behavior.

## Component Structure

### MingoChatRail

`MingoChatRail` is a small variant router:

- `variant` defaults to `'rail'`.
- `variant="rail"` renders the private `MingoChatRailPanel`.
- `variant="section"` renders `MingoChatHistorySection` with the remaining props.

Rail-only properties are intentionally ignored by the section implementation. This keeps callers able to share most list state while allowing each layout to define its own chrome and interaction model.

### MingoChatRailPanel

The panel composes the dedicated rail layout. It determines loading state, constructs navigation actions, builds the list menu, configures pagination, selects the list state, and passes the final content to `ChatNavSidebar`.

The panel marks the sidebar with `data-accent="mingo"` and `aria-label="Mingo chats"`. Mingo's cyan selection and status treatment therefore remain stable even when the surrounding tenant uses another accent.

### MingoChatRailRow

Each dialog is rendered by `MingoChatRailRow`:

- The displayed title is the dialog title, falling back to `Untitled Chat`.
- Selecting the row calls `onSelect` with the dialog identifier.
- The status glyph is derived from `mingoDialogStatusOf(dialog, statusOf)`.
- When row actions exist, the row reserves trailing space for the overflow trigger.
- The status fades on row hover while the action menu is revealed.
- The action menu remains visible while it is open or contains focus.

## Variants And Layout Behavior

### Rail Variant

The default rail represents the v2 chat panel's own column. It includes:

- The Mingo mark.
- An optional expand control beside the mark.
- A navigation action list.
- The `Your Current Chats` section heading.
- An optional list-options menu.
- An inline search field when search is opened.
- The scrollable current-chat list.

The rail is documented by the component contract as a fixed 296-pixel column. The panel itself delegates the actual layout styling to `ChatNavSidebar`.

### Section Variant

The section variant is intended for a host's main navigation sidebar. It delegates to `MingoChatHistorySection`, which owns the section-specific caption, search presentation, scope behavior, day grouping, density, and optional host menu items. The rail-only expand control, archive active state, and new-chat action are not used by that variant.

## Prop Contract

`MingoChatRailProps` extends `MingoChatListProps` and adds the following rail-specific fields:

| Property | Type | Behavior |
| --- | --- | --- |
| `variant` | `'rail' \| 'section'` | Chooses the dedicated rail or embedded history section. Defaults to `'rail'`. |
| `onNewChat` | `() => void` | Adds the `Start New Chat` rail action. |
| `archiveActive` | `boolean` | Marks the archive action active while the archive is displayed. |
| `onExpand` | `() => void` | Adds the accessible `Expand chat` control beside the Mingo mark. |

The inherited list contract supplies the dialog data and callbacks:

| Property Group | Important Properties | Purpose |
| --- | --- | --- |
| Dialog data | `dialogs`, `activeDialogId`, `draftTitle` | Supplies newest-first dialogs, active selection, and an unsaved draft row. |
| Selection | `onSelectDialog` | Notifies the host when a dialog row is selected. |
| Navigation | `onOpenArchive`, `onWhatToAsk`, `whatToAskLabel` | Adds archive and Mingo guidance actions when handlers and labels are available. |
| Row actions | `onRequestRename`, `onRequestArchive`, `onRequestCopyLink`, `onRequestCompact` | Conditionally creates per-dialog overflow actions. |
| Status | `statusOf` | Supplies the status used to select a dialog status glyph. |
| Scope | `scope`, `onScopeChange` | Enables `my` and `all` chat filtering in the rail list menu. |
| Search | `searchQuery`, `onSearchChange`, `searchOpen`, `onSearchOpenChange` | Enables server-side search and optionally makes its open state controlled. |
| Loading | `isLoadingHistory`, `isLoadingMore`, `pageSize` | Controls the initial skeleton and additional-page loading behavior. |
| Pagination | `hasMore`, `onLoadMore` | Enables the list-end sentinel and requests the next page. |
| Failure | `loadError`, `onRetry` | Replaces the list with a retryable error state when no usable list is available. |
| Presentation | `className` and section-only properties such as `density` | Allows host styling and section-specific presentation. |

## Rail Action Construction

The rail constructs its navigation actions only when the corresponding handlers are present:

1. `onNewChat` creates `Start New Chat` with a plus-chat icon.
2. `onOpenArchive` creates `Chat Archive` with a history icon and applies `archiveActive`.
3. `onWhatToAsk` creates an item only when both the callback and `whatToAskLabel` are present.

This conditional construction prevents controls from appearing when the host cannot perform the associated operation.

## List Options Menu

The list-options menu is created when at least one supported option exists:

- `scope` together with `onScopeChange` adds `Show My Chats` and `Show All Chats` checkbox items.
- `onSearchChange` adds `Search for Chat`.
- A separator is inserted between scope controls and search when both groups are present.

Selecting the search item opens the inline search field. The menu prevents automatic focus restoration on close so the surrounding list interaction does not unexpectedly move focus.

## State And Rendering Flow

The panel evaluates states in a deliberate order. Error and loading states take precedence over empty and populated content.

```mermaid
flowchart TD
    Start["Receive list props"] --> Loading["Loading scope or history loading"]
    Loading -->|"Yes"| Skeleton["Render loading rows"]
    Loading -->|"No"| Error["Load error"]
    Error -->|"Yes"| Retry["Render retryable error"]
    Error -->|"No"| Empty["Dialogs empty and no draft"]
    Empty -->|"Search term exists"| NoResults["Render No chats found"]
    Empty -->|"No search term"| EmptyState["Render No Current Chats"]
    Empty -->|"No"| Rows["Render draft and dialog rows"]
    Rows --> More["Render sentinel when more pages exist"]
```

### Loading State

`useLoadingScope()` is combined with `isLoadingHistory`. While either is active, the panel renders `ChatListItemLoadingPage` with `pageSize` rows. This gives the list a consistent skeleton during the first page request or a surrounding loading scope.

### Error State

When `loadError` is true, the panel renders `ChatListLoadError` and passes `onRetry`. The error view replaces cached list rendering in this component's state selection path, so the host should use `loadError` only when retry is the appropriate primary action.

### Empty State

There are two empty presentations:

- With a non-empty search query: a secondary-text `No chats found` message.
- Without search: `ChatListEmptyState` with the `ChatsIcon`, title `No Current Chats`, and description `Previous Mingo sessions will show here`.

A `draftTitle` prevents the empty state from appearing and is rendered as a selected, non-interactive row before persisted dialogs.

## Dialog Row And Status Flow

```mermaid
sequenceDiagram
    participant Host as Host State
    participant Rail as MingoChatRailPanel
    participant Row as MingoChatRailRow
    participant Menu as Actions Menu
    Host->>Rail: Provide dialog and status data
    Rail->>Rail: Resolve dialog status
    Rail->>Row: Render title, active state, and menu items
    Row-->>Host: Select dialog identifier
    Row->>Menu: Open row actions
    Menu-->>Host: Invoke rename, archive, copy link, or compact callback
```

The row menu is populated by `chatDialogMenuItems`. Each action is included only when its corresponding request handler is supplied. This keeps the row generic while allowing the host to decide how mutations, navigation, and confirmation flows are implemented.

## Pagination And Infinite Scrolling

When `hasMore` is true, the panel appends a one-pixel, aria-hidden sentinel after the dialog rows. `useLoadMoreSentinel` observes that sentinel and calls `onLoadMore` when it approaches the list viewport. The hook also guards against duplicate requests while `isLoadingMore` is true.

The sentinel observer is re-armed as pages land. This supports short pages that leave the sentinel visible and allows successive pages to load until the list fills its available space or `hasMore` becomes false.

```mermaid
flowchart LR
    DialogRows["Dialog rows"] --> Sentinel["End sentinel"]
    Sentinel --> Observer["Intersection observer"]
    Observer -->|"Visible and not loading"| Load["onLoadMore"]
    Load --> HostFetch["Host fetches next page"]
    HostFetch --> DialogRows
    HostFetch --> MoreFlag["Update hasMore and isLoadingMore"]
    MoreFlag --> Observer
```

Pagination is host-owned. The component does not know the transport, cursor, page token, or cache strategy used to obtain the next page.

## Search Behavior

Search is server-side from the rail's perspective. The component receives `searchQuery` and calls `onSearchChange`; debouncing and request management belong to the host.

Search state can be:

- **Uncontrolled:** `searchOpen` is managed internally and initially opens when `searchQuery` contains non-whitespace text.
- **Controlled:** `searchOpen` and `onSearchOpenChange` are supplied by the host.

In the rail variant, an open search renders `ChatHeaderSearchField` in the list header. Collapsing the field sets the internal or controlled open state to false. A search query can remain supplied after collapse, so hosts should decide whether clearing the query belongs to the collapse handler or to the search-change callback.

## Accessibility And Interaction Details

The module provides explicit accessible names for key controls:

- The rail is labeled `Mingo chats`.
- The expand control is labeled `Expand chat`.
- The list menu is labeled `Chat list options`.
- Each row menu is labeled `Actions for {title}`.
- Status glyphs receive the label supplied by `MINGO_DIALOG_STATUS_GLYPHS`.

Row actions are available on hover and keyboard focus. The menu remains visible while open, and automatic focus restoration is suppressed for the list and row menus to preserve the host's navigation behavior.

## Integration Guidance

A host integrating the rail should:

1. Supply dialogs in the order expected by the UI, normally newest first.
2. Supply `activeDialogId` and implement `onSelectDialog` as the single selection path.
3. Use `draftTitle` while a new conversation exists locally but has not been persisted.
4. Provide mutation callbacks only for operations the host supports.
5. Keep `loadError` aligned with the absence of a usable list and provide `onRetry`.
6. Set `hasMore`, `isLoadingMore`, and `onLoadMore` consistently so the sentinel cannot issue redundant requests.
7. Treat `searchQuery` as host-owned server-search state and debounce requests outside the component.
8. Use `variant="section"` when the list belongs inside an existing navigation sidebar rather than a standalone chat panel.

The component does not require a specific API, GraphQL query, NATS subscription, or persistence layer. Those concerns are supplied by the application's chat engine and transport integration around the component.

## Dependency Relationships

The module assembles several frontend-core chat primitives and shared contracts:

```mermaid
flowchart TD
    Rail["MingoChatRail"] --> Shared["MingoChatListProps and status helpers"]
    Rail --> HistorySection["MingoChatHistorySection"]
    Rail --> Sidebar["ChatNavSidebar"]
    Rail --> Items["ChatListItem and loading page"]
    Rail --> Menus["ActionsMenuDropdown"]
    Rail --> Search["ChatHeaderSearchField"]
    Rail --> Empty["ChatListEmptyState"]
    Rail --> DialogMenu["chatDialogMenuItems"]
    Rail --> Loading["Loading scope"]
    Rail --> Icons["Mingo and chat icons"]
```

The shared list contract is the main seam between this component and sibling chat modules. The history section, archive views, chat header, and chat engine can evolve independently as long as they continue to provide compatible dialog data and callbacks.

## Failure Modes And Operational Considerations

- **No rows despite a successful request:** verify that `dialogs` is populated and that `draftTitle` is not being cleared before the dialog is persisted.
- **Search control absent:** `onSearchChange` is required before the list menu and inline search field can appear.
- **Scope controls absent:** both `scope` and `onScopeChange` must be supplied.
- **More pages never load:** verify `hasMore`, `onLoadMore`, and `isLoadingMore`; also verify that the host does not remove the sentinel before the next page is committed.
- **Rows show no actions:** each row action is conditional on its corresponding request callback.
- **Archive does not look active:** pass `archiveActive` in the rail variant; section mode handles archive presentation through its own menu.
- **Wrong layout chrome:** check `variant`; rail-only controls are not rendered by the section variant.

## Source And Maintenance Notes

The documented implementation is from the OpenFrame OSS Library commit linked above. The application consumes the library artifact rather than defining a local copy of this component. When updating the module, review the shared list contract and the history-section behavior together because both variants accept the same base props but intentionally differ in search, scope, navigation, and layout presentation.

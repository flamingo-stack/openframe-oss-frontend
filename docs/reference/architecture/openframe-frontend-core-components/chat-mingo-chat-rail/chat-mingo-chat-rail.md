# Chat Mingo Chat Rail

The Chat Mingo Chat Rail module provides the navigation surface for Mingo conversations. It renders either the dedicated chat-panel rail or the same conversation history as a section inside a host application's main navigation sidebar. The module is implemented by the `MingoChatRail` component in the OpenFrame frontend core library and is consumed at runtime by the OpenFrame OSS Frontend web application.

The module combines current-chat navigation, chat creation, archive access, pinned prompts, ownership filtering, search, incremental history loading, loading placeholders, error recovery, dialog status indicators, and per-dialog actions.

## Ownership and Source

- **Runtime library:** `@flamingo-stack/openframe-frontend-core`
- **Consumed version:** `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`
- **Source file:** [`mingo-chat-rail.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/mingo-chat-rail.tsx)
- **Local application role:** The OpenFrame OSS Frontend web application supplies dialog data, selection callbacks, history operations, and panel integration callbacks.

## Purpose and Responsibilities

Chat Mingo Chat Rail is a presentation and interaction boundary around Mingo dialog history. It does not own the dialog data source. Instead, its props provide the current dialogs and callbacks for actions such as selecting, creating, searching, archiving, renaming, compacting, and loading more history.

Its responsibilities are to:

1. Select the correct layout using the `variant` prop.
2. Build the navigation actions shown above the current-chat list.
3. Build optional scope and search actions for the list menu.
4. Maintain controlled or uncontrolled search-panel visibility.
5. Render loading, empty, search-empty, and load-error states.
6. Render a draft conversation before it has been persisted.
7. Render dialog rows with active state, status glyphs, and contextual actions.
8. Trigger pagination when the list-end sentinel becomes visible.
9. Provide accessible labels and keyboard-visible row action controls.

## Public API

### MingoChatRail

`MingoChatRail` is the public component. It accepts the shared Mingo chat-list contract and adds layout-specific options.

| Prop | Type | Applies To | Description |
|---|---|---|---|
| `variant` | `'rail' \| 'section'` | Both | Selects the dedicated rail or embedded history-section rendering. Defaults to `'rail'`. |
| `onNewChat` | `() => void` | Rail | Starts a new chat. Adds the **Start New Chat** action. |
| `archiveActive` | `boolean` | Rail | Marks the archive action as active when the archive is currently displayed. |
| `panel` | `{ onExpand?: () => void; onClose?: () => void }` | Rail | Adds expand and close controls to the rail header. |
| `dialogs` | `DialogItem[]` | Both | Current dialog records to display. |
| `activeDialogId` | `string` | Both | Identifies the selected dialog. |
| `onSelectDialog` | `(id: string) => void` | Both | Handles selection of a dialog row. |
| `draftTitle` | `string` | Rail list | Displays a temporary chat row before the dialog is persisted. |
| `onOpenArchive` | `() => void` | Rail | Opens the chat archive. |
| `pinned` | Pinned-command state and callback | Rail | Supplies pinned prompts and the callback used to start them. |
| `statusOf` | Dialog-status resolver | Both | Resolves a dialog's current Mingo status. |
| `onRequestRename` | `(dialog: DialogItem) => void` | Rail list | Opens rename handling for a dialog. |
| `onRequestArchive` | `(dialog: DialogItem) => void` | Rail list | Opens archive handling for a dialog. |
| `onRequestCopyLink` | `(dialog: DialogItem) => void` | Rail list | Copies or exposes a dialog link. |
| `onRequestCompact` | `(dialog: DialogItem) => void` | Rail list | Requests conversation compaction. |
| `scope` | `'my' \| 'all'` | Rail | Enables ownership filtering when paired with `onScopeChange`. |
| `onScopeChange` | `(scope: 'my' \| 'all') => void` | Rail | Changes between the user's chats and all available chats. |
| `searchQuery` | `string` | Rail | Current chat-list search text. |
| `onSearchChange` | `(query: string) => void` | Rail | Enables chat search and receives query updates. |
| `searchOpen` | `boolean` | Rail | Controlled search visibility. |
| `onSearchOpenChange` | `(open: boolean) => void` | Rail | Receives search visibility changes. |
| `hasMore` | `boolean` | Both | Indicates that another history page is available. |
| `isLoadingMore` | `boolean` | Both | Prevents duplicate pagination while another page is loading. |
| `onLoadMore` | `() => void` | Both | Loads the next dialog page. |
| `isLoadingHistory` | `boolean` | Both | Displays the first-page or history-loading skeleton. |
| `pageSize` | `number` | Rail list | Number of skeleton rows to render while loading. Defaults to `CHAT_HISTORY_PAGE_SIZE`. |
| `loadError` | `boolean` | Rail list | Switches the list into the retryable error state. |
| `onRetry` | `() => void` | Rail list | Retries a failed history load. |
| `className` | `string` | Rail | Adds classes to the navigation sidebar container. |

The remaining shared list properties come from `MingoChatListProps`. The rail forwards the shared data and callbacks to the section implementation when `variant` is `'section'`; rail-only presentation properties are ignored by that branch.

### MingoChatRailPanel

`MingoChatRailPanel` is an internal implementation used for the default rail variant. It is not exported as the public module API. It owns the rail-specific composition and state required to display the dedicated chat-panel column.

### MingoChatRailRow

`MingoChatRailRow` is an internal row adapter. It translates a `DialogItem` and its resolved status into a `ChatListItem`, then overlays an actions menu when one or more dialog actions are available.

## Layout Variants

The component has two intentionally different placement modes:

- **Rail mode:** A dedicated Mingo column in the v2 chat panel. It supplies the Mingo mark, action list, current-chat heading, list controls, and dialog rows. The documented design target is a fixed 296-pixel column.
- **Section mode:** The shared history section for a host application's main navigation sidebar. It delegates to `MingoChatHistorySection`, which owns the section-specific caption, search, archive and prompt controls, day grouping, and internal scrolling. Rail-only controls such as `panel`, `archiveActive`, and `onNewChat` do not affect this branch.

```mermaid
flowchart TD
    Entry["MingoChatRail"] --> Variant{"variant?"}
    Variant -->|"rail"| Panel["MingoChatRailPanel"]
    Variant -->|"section"| Section["MingoChatHistorySection"]
    Panel --> Sidebar["ChatNavSidebar"]
    Section --> History["Embedded chat history section"]
    Sidebar --> Actions["Navigation actions"]
    Sidebar --> List["Current chat list"]
    List --> Row["MingoChatRailRow"]
```

## Rail Composition

In rail mode, the component builds the following visual structure:

1. **Header logo area**
   - Renders the Mingo `AgentMark`.
   - Adds an optional expand button with the accessible label **Expand chat**.
   - Adds an optional close button with the accessible label **Close**.
2. **Top-level actions**
   - **Start New Chat**, when `onNewChat` is supplied.
   - **Chat Archive**, when `onOpenArchive` is supplied.
   - One action for each pinned command.
   - A loading placeholder action while pinned commands are loading.
3. **Current-chat section**
   - Uses the label **Your Current Chats**.
   - Uses the Mingo accent through `data-accent="mingo"`.
   - Adds the list-options menu when scope filtering or search is available.
4. **Dialog list**
   - Shows a draft row first, when `draftTitle` is present.
   - Shows one row per dialog.
   - Adds the pagination sentinel at the end when `hasMore` is true.

```mermaid
flowchart LR
    Header["Mingo mark and panel controls"] --> Actions["New chat, archive, pinned prompts"]
    Actions --> SectionHeader["Your Current Chats and list options"]
    SectionHeader --> Search["Optional search field"]
    Search --> Dialogs["Draft and dialog rows"]
    Dialogs --> Sentinel["Load-more sentinel"]
```

## Dialog Row Behavior

Each dialog is represented by `MingoChatRailRow` and has the following behavior:

- The display title is `dialog.title`, falling back to **Untitled Chat**.
- The row is active when its ID equals `activeDialogId`.
- Clicking the row invokes `onSelectDialog(dialog.id)` when the callback is available.
- A status resolver maps the dialog to a `MingoDialogStatus` and then to a glyph from `MINGO_DIALOG_STATUS_GLYPHS`.
- The status glyph is exposed as an image with the glyph's accessible label.
- Dialog actions are constructed by `chatDialogMenuItems` and may include copy-link, rename, compact, and archive operations.
- When actions exist, the ellipsis control replaces the status visually on hover. The status is hidden while the menu is open.
- The action control remains available for keyboard users through `:focus-visible` behavior.
- The menu's close-focus behavior is suppressed so opening or closing the row menu does not cause an unexpected visual or focus transition back to the dialog row.

```mermaid
sequenceDiagram
    participant User as User
    participant Rail as MingoChatRailPanel
    participant Row as MingoChatRailRow
    participant Host as Host application
    User->>Row: Select dialog
    Row->>Host: onSelectDialog(dialog.id)
    Host->>Rail: Update activeDialogId and dialog state
    Rail->>Row: Render active row and resolved status
    User->>Row: Open row actions
    Row->>Host: Invoke requested dialog action
```

## Action Menu and Search

The list-options menu is assembled dynamically:

- If `scope` and `onScopeChange` are both present, it contains **Show My Chats** and **Show All Chats** checkbox entries.
- If `onSearchChange` is present, it contains **Search for Chat**.
- A separator is inserted between scope controls and search when both groups are available.
- Selecting search opens the search field through the component's controllable search state.

Search visibility supports both controlled and uncontrolled use. `useControllableState` uses `searchOpen` when supplied, otherwise it derives the initial open state from whether `searchQuery` contains non-whitespace text. Changes are reported through `onSearchOpenChange` when provided.

When search is open, `ChatHeaderSearchField` replaces the normal list header. Its initial value is `searchQuery`, updates are sent to `onSearchChange`, and collapse returns the list to its normal header. An empty result with a non-empty query displays **No chats found** instead of the general empty-state card.

## Loading, Empty, and Error States

The component chooses list content in a deliberate precedence order:

1. **Load error:** Render `ChatListLoadError` and expose `onRetry`.
2. **Loading:** Render `ChatListItemLoadingPage` with `pageSize` rows. Loading is active when either the surrounding loading scope or `isLoadingHistory` is active.
3. **Empty search result:** Render **No chats found** when the list is empty and a search query is present.
4. **Empty current list:** Render `ChatListEmptyState` with a chats icon, the title **No Current Chats**, and the description **Previous Mingo sessions will show here**.
5. **Loaded list:** Render the draft row, dialog rows, and optional pagination sentinel.

A draft title prevents the general empty state from rendering, allowing a newly created but not-yet-persisted conversation to remain visible while history data is empty.

```mermaid
flowchart TD
    Start["Render list"] --> Error{"loadError?"}
    Error -->|"yes"| Retry["ChatListLoadError"]
    Error -->|"no"| Loading{"Loading?"}
    Loading -->|"yes"| Skeleton["ChatListItemLoadingPage"]
    Loading -->|"no"| Empty{"No dialogs and no draft?"}
    Empty -->|"no"| Rows["Draft and dialog rows"]
    Empty -->|"yes"| Query{"Search query present?"}
    Query -->|"yes"| NoResults["No chats found"]
    Query -->|"no"| EmptyState["No Current Chats"]
```

## Pagination and History Loading

The rail supports incremental history loading through `useLoadMoreSentinel`:

- The sentinel is rendered only when `hasMore` is true.
- It receives the current dialog count, allowing the pagination hook to track list changes.
- `isLoadingMore` prevents repeated requests while a page is in flight.
- `onLoadMore` performs the host-supplied next-page operation.
- The observer is designed to observe the end of the scrolling list; the implementation notes that the viewport root is clipped against the list's scrolling container.

Initial history loading and next-page loading are separate concerns. Initial loading replaces the list with a page of skeleton rows, while next-page loading preserves existing rows and uses the sentinel's loading guard.

## Dependency Relationships

The module is assembled from OpenFrame frontend core primitives and Mingo chat-specific collaborators:

```mermaid
flowchart TD
    Rail["MingoChatRail"] --> State["useControllableState"]
    Rail --> Panel["MingoChatRailPanel"]
    Panel --> Sidebar["ChatNavSidebar"]
    Panel --> HeaderSearch["ChatHeaderSearchField"]
    Panel --> Empty["ChatListEmptyState"]
    Panel --> HistorySection["MingoChatHistorySection"]
    Panel --> SharedList["Mingo chat list shared helpers"]
    Panel --> DialogMenu["chatDialogMenuItems"]
    Panel --> LoadingScope["useLoadingScope"]
    Panel --> RailRow["MingoChatRailRow"]
    RailRow --> ListItem["ChatListItem"]
    RailRow --> ActionsMenu["ActionsMenuDropdown"]
    Panel --> Icons["Mingo and navigation icons"]
    Panel --> Agent["AgentMark"]
```

The broader chat runtime supplies the data and orchestration behind these props. In particular, the surrounding application may combine the rail with the chat engine, dialog stores, history adapters, NATS or stream transports, and Mingo session state. Those systems remain outside this component's rendering boundary; the rail only consumes their resulting list state and callbacks.

## Interaction and Data Flow

```mermaid
flowchart LR
    Runtime["Mingo chat runtime"] --> Props["MingoChatRailProps"]
    Props --> Rail["MingoChatRail"]
    Rail --> View["Rail or history section"]
    View --> Select["Select dialog"]
    View --> SearchAction["Search and scope"]
    View --> DialogAction["Rename, archive, compact, copy link"]
    View --> Load["Load more history"]
    Select --> Runtime
    SearchAction --> Runtime
    DialogAction --> Runtime
    Load --> Runtime
```

This data flow keeps side effects in the host application. For example, selecting a row does not mutate the rail's dialog collection; it calls `onSelectDialog`, after which the host updates `activeDialogId` and any associated chat-panel state.

## Accessibility and Interaction Details

The module includes several accessibility-oriented behaviors:

- The navigation container is labelled **Mingo chats**.
- Expand, close, list-options, search, and row-action controls have explicit accessible labels.
- Status glyphs expose their text through `aria-label` on an image-role span.
- The draft row is removed from the tab sequence with `tabIndex={-1}` because it is a transient, non-selectable display row.
- Row action controls are revealed not only on pointer hover but also when they receive keyboard-visible focus.
- Menu close autofocus is prevented for the list menu and row menus to preserve the surrounding navigation context.
- Active dialog state is represented by the shared `ChatListItem`, keeping selection presentation consistent with the rest of the chat navigation system.

## Integration Guidance

When integrating Chat Mingo Chat Rail:

1. Supply a stable `dialogs` collection and a stable `activeDialogId`.
2. Implement `onSelectDialog` in the host state or dialog manager.
3. Provide `onNewChat` and `onOpenArchive` only when those destinations are available.
4. Pair `scope` with `onScopeChange`; supplying only one does not create a useful scope menu.
5. Pair `onSearchChange` with the host's query state. The component can manage visibility, but the host owns the query and filtering operation.
6. Set `hasMore`, `isLoadingMore`, and `onLoadMore` together for reliable infinite scrolling.
7. Use `loadError` with `onRetry` so a failed history request remains recoverable.
8. Provide dialog action callbacks only for operations supported by the host application.
9. Use `variant="section"` when the list belongs inside an existing host navigation sidebar rather than a dedicated chat panel.
10. Keep dialog status resolution aligned with the runtime's dialog lifecycle so status glyphs do not become stale.

## Operational Boundaries

Chat Mingo Chat Rail does not directly establish network connections, fetch dialog history, persist conversations, or execute dialog mutations. Those operations are represented by callbacks and state supplied by the application. The component is therefore reusable across host surfaces, while the host remains responsible for authorization, tenant scoping, persistence, transport selection, retries, and mutation errors.

The module is part of the frontend core artifact published by the OpenFrame OSS Library. In this repository, that artifact is consumed by the OpenFrame OSS Frontend application rather than reimplemented locally.

## Summary

Chat Mingo Chat Rail is the Mingo conversation-navigation surface. Its public component chooses between a dedicated rail and an embedded history section, while the rail implementation composes navigation actions, searchable and scope-aware history, status-bearing dialog rows, contextual actions, loading and error states, and infinite scrolling. Data ownership and side effects remain with the host application, making the component a focused UI boundary for the broader Mingo chat runtime.

# Chat Mingo Chat History Section

The Chat Mingo Chat History Section module provides the history area used by Mingo's navigation sidebar. It renders current and historical chat dialogs, groups dialogs by day, exposes chat-scope and overflow actions, supports loading and retry states, and optionally opens a searchable modal over the page.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package and is consumed by this frontend application through the Mingo chat navigation surface. The source file is [`mingo-chat-history-section.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/mingo-chat-history-section.tsx).

## Responsibilities

The module has two public React components and one public props type:

- `MingoChatHistorySection` is the sidebar section coordinator. It renders the caption, action buttons, grouped history list, and—when search state is uncontrolled—the search modal.
- `MingoChatSearchModal` is the reusable, portalled search overlay. It can be rendered independently when a host needs to control search state or share one modal between multiple sidebar instances.
- `MingoChatSearchModalProps` describes the dialog data, loading state, selection callbacks, and search callbacks required by the modal.

The module deliberately separates presentation from data access. Hosts provide dialogs, pagination state, scope state, status lookup, ownership logic, and mutation callbacks. The module turns those inputs into an accessible navigation surface without fetching data itself.

## Architecture Overview

The section is a view-layer composition around shared Mingo chat primitives. The list owns the visual state transitions and pagination trigger, while the host owns the source of truth for dialogs and search results.

```mermaid
flowchart TD
    Host["Mingo host or chat rail"] --> Section["MingoChatHistorySection"]
    Host --> Modal["MingoChatSearchModal"]
    Section --> Header["History caption and actions"]
    Section --> List["HistoryList"]
    Modal --> SearchContent["SearchModalContent"]
    SearchContent --> List
    List --> Groups["groupDialogsByDay"]
    List --> Rows["ChatListItem rows"]
    Rows --> Menus["Chat dialog action menus"]
    Header --> Scope["My chats or All chats"]
    Header --> More["Archive and additional actions"]
    SearchContent --> Debounce["300 ms search debounce"]
```

## Component Responsibilities

### `MingoChatHistorySection`

`MingoChatHistorySection` is the main integration component. Its responsibilities are:

1. Generate a stable heading identifier with `useId` and associate it with the section through `aria-labelledby`.
2. Manage search visibility with `useControllableState`, allowing either internal state or host-controlled state.
3. Detect the visitor operating system to show the appropriate search shortcut label, such as Command-K or Control-K.
4. Build the overflow menu for chat archive, guided prompts, and host-supplied actions.
5. Build the scope menu for “My chats” and “All chats”.
6. Pass shared list state into `HistoryList`.
7. Construct per-dialog actions for rename, copy link, compact, and archive operations.
8. Render the internal search modal only when search state is uncontrolled.

The component supports two display densities:

- `default` displays the “Chat history” caption, a standalone filter button, search, and overflow actions.
- `compact` displays “Current chats”, uses smaller controls, hides redundant day labels where appropriate, and folds the scope filter into the overflow menu.

### `MingoChatSearchModal`

`MingoChatSearchModal` is a reusable overlay for searching the host-provided dialog collection. It does not render when closed or during server rendering because it requires `document` for portal creation. When open, it creates a portal under `document.body`, which prevents transformed phone drawers or side panels from trapping a fixed modal inside their layout.

Selecting a dialog closes the modal, clears the active search term when necessary, and then invokes `onSelectDialog`. Closing by Escape, the close control, or the component's close path also clears the search term before notifying the host.

### `MingoChatSearchModalProps`

The props type combines the dialog-list inputs needed to display results with modal-specific control:

| Prop Group | Important Inputs | Purpose |
| --- | --- | --- |
| Modal state | `open`, `onOpenChange` | Controls visibility and close behavior. |
| Search state | `searchQuery`, `onSearchChange` | Supplies the current term and receives debounced updates. |
| Dialog data | `dialogs`, `activeDialogId`, `statusOf` | Renders rows and their active/status presentation. |
| Ownership | `ownedByOther`, `currentUserId` | Determines whether another owner's identity is shown. |
| Pagination | `hasMore`, `isLoadingMore`, `onLoadMore` | Supports additional result pages. |
| Loading and errors | `isLoadingHistory`, `loadError`, `onRetry` | Displays skeletons or retry UI. |
| Selection | `onSelectDialog` | Opens the selected chat in the host. |

## Data And State Flow

The host remains responsible for obtaining and updating dialog data. The section receives the current page, optional draft, and pagination callbacks. Search input is debounced locally, then forwarded to the host so the host can refresh the supplied dialog collection.

```mermaid
sequenceDiagram
    participant User
    participant Section as HistorySection
    participant Search as SearchModal
    participant Host
    participant List as HistoryList

    User->>Section: Open search
    Section->>Search: Render portalled modal
    User->>Search: Type a search term
    Search->>Search: Wait 300 ms after typing stops
    Search->>Host: onSearchChange(term)
    Host->>Host: Fetch or filter dialogs
    Host-->>Section: Provide updated dialogs
    Section->>List: Render matching rows
    User->>List: Select a chat
    List->>Search: Close modal and clear term
    List->>Host: onSelectDialog(dialogId)
```

## History List Rendering

`HistoryList` is the shared list implementation used by the sidebar and search modal. It follows a consistent precedence order:

1. Render `ChatListLoadError` when `loadError` is true.
2. Render `HistorySkeleton` while the loading scope or `isLoadingHistory` is active.
3. Render an empty state when there are no dialogs and no draft title.
4. Group dialogs by day with `groupDialogsByDay`.
5. Insert a new unsaved chat draft into the “Today” group, or render it as its own “Today” group when no today group exists.
6. Render each group and dialog row.
7. Render pagination feedback and the next-page trigger.

The draft row represents a chat that has not yet been named by the backend. It uses the title supplied by `draftTitle`, is marked active, cannot be selected, and does not expose dialog actions.

### Empty States

The empty-state copy depends on the context:

- Search results use a search-specific icon and say “No chats found”.
- Compact navigation uses “No current chats” and explains that previous sessions will appear there.
- Default navigation uses “No Current Chats” with the same explanatory text.

Search results never expose per-row menus. Normal history rows can expose the actions produced by `chatDialogMenuItems`.

### Day Groups

Each day is rendered by `DayGroup`, which:

- Creates an accessible group label with `useId`.
- Uses the label supplied by `groupDialogsByDay`, such as “Today” or another day label.
- Applies a fade-in transition as a page arrives or replaces a placeholder.
- Visually hides redundant labels in compact mode while retaining them for assistive technology.

## Pagination And Loading

The list supports two pagination modes through `loadMore`:

- `scroll` uses `useLoadMoreSentinel`. A one-pixel sentinel is placed after the current rows, and the next page is requested when it becomes visible in the scrolling container.
- `button` displays a “Show more” link-style button when another page exists and no page is currently loading.

While a subsequent page loads, three skeleton rows appear below the existing results. Initial loading uses `HistorySkeleton`, which previews two day groups with different row counts. Loading is also coordinated with `useLoadingScope`, so parent loading regions can make the list display its own skeleton state.

```mermaid
flowchart TD
    Start["List receives dialogs"] --> Initial{"Initial history loading?"}
    Initial -->|"Yes"| Skeleton["Render history skeleton"]
    Initial -->|"No"| Error{"Load error?"}
    Error -->|"Yes"| Retry["Render retry action"]
    Error -->|"No"| Empty{"No dialogs and no draft?"}
    Empty -->|"Yes"| EmptyState["Render contextual empty state"]
    Empty -->|"No"| Render["Render day groups and rows"]
    Render --> More{"More dialogs available?"}
    More -->|"No"| Done["Stop"]
    More -->|"Scroll mode"| Sentinel["Observe load-more sentinel"]
    More -->|"Button mode"| Button["Render Show more"]
    Sentinel --> Fetch["Call onLoadMore"]
    Button --> Fetch
    Fetch --> MoreSkeleton["Render loading-more skeleton rows"]
```

## Search Interaction Model

`SearchModalContent` owns transient input interaction while the host owns the committed query.

### Debouncing

- The local input value updates immediately for responsive typing.
- `useDebounce` delays host updates by 300 milliseconds.
- Pressing Enter calls the host immediately through `SearchInput`'s submit callback.
- Clearing the field sends an empty term without waiting for the debounce cycle.
- Duplicate terms are suppressed with `lastSent`, preventing redundant host updates.

### Keyboard Navigation

The search field retains focus while arrow keys navigate dialog rows:

- Arrow Down selects the first row, then advances with wraparound.
- Arrow Up selects the last row when no row is highlighted, then moves backward with wraparound.
- Enter opens the highlighted row, or the first row when the committed term matches the local value.
- A new debounced term resets the effective highlight because the result set may have changed.
- The highlighted row receives `data-highlighted` and is scrolled into view when needed.

The selector `button[data-chat-row]` deliberately excludes the unsaved draft row, so keyboard search navigation only targets persisted dialogs.

```mermaid
stateDiagram-v2
    [*] --> Closed
    Closed --> Open: Search button or shortcut
    Open --> Typing: Input changes
    Typing --> Typing: Debounce pending
    Typing --> Results: Term committed
    Results --> Highlighted: Arrow key
    Highlighted --> Highlighted: Arrow key with wraparound
    Results --> Selected: Enter on first result
    Highlighted --> Selected: Enter on highlighted result
    Selected --> Closed: Close and select dialog
    Open --> Closed: Escape or close control
    Closed --> [*]
```

## Header Actions

The section header composes actions based on callbacks supplied by the host:

- **Search chats** appears when `onSearchChange` exists. The button includes an operating-system-specific keyboard shortcut label when the visitor OS is known.
- **Filter chats** appears in default density when both `scope` and `onScopeChange` are available and the list is not in an error state. Its accent color indicates the broader “All chats” scope.
- **More** contains chat archive when `onOpenArchive` exists, the optional “What to ask” action when both its callback and label exist, and any `moreMenuItems` supplied by the host.
- In compact density, the scope menu becomes the first group inside **More**, preserving the same radio semantics while reducing header width.

The menu triggers use tooltip providers and prevent automatic focus restoration from interfering with the sidebar's navigation focus behavior.

## Dialog Rows And Ownership

`SectionRow` wraps the shared `ChatListItem` primitive. A persisted row:

- Displays the dialog title, falling back to “New Chat” when no title exists.
- Is active when its ID equals `activeDialogId`.
- Calls `onSelect` with its dialog ID when clicked.
- Sets `data-chat-row` so search keyboard navigation can discover it.
- Displays a status glyph returned by `mingoDialogStatusOf` when a status is available.
- Displays the owner's name and avatar only when `dialogOwnedByOther` determines that the dialog belongs to another user.
- Keeps trailing content space reserved so the title does not reflow when the row action menu appears.

When row actions exist, the ellipsis button becomes visible on hover or keyboard focus. The status glyph or owner avatar is hidden while the menu is visible, keeping the action target stable without changing title layout.

## Accessibility Behavior

The module includes several accessibility safeguards:

- The section is labelled by its generated heading ID.
- Search controls have explicit labels, including `aria-label="Search chats"` and a conditional `aria-keyshortcuts` value.
- Dialog groups are labelled for assistive technology even when compact styling hides the visible day label.
- Loading regions announce “Loading chats” and “Loading more chats”.
- Owner avatars expose an accessible owner label and title.
- Row action buttons identify the chat they act on, for example “Actions for New Chat”.
- Keyboard-highlighted rows are represented with `data-highlighted` while the actual field retains focus.
- Decorative skeletons and pagination sentinels are hidden from assistive technology with `aria-hidden`.

## Integration Contract

A host integrating `MingoChatHistorySection` should provide:

1. A dialog collection compatible with the shared `MingoChatListProps` contract.
2. An `onSelectDialog` callback that activates or navigates to a dialog.
3. Search state and `onSearchChange` when search is desired.
4. History loading, pagination, and retry state when dialogs are server-backed.
5. `statusOf`, `ownedByOther`, and `currentUserId` when status and cross-user ownership need to be displayed.
6. Optional callbacks for rename, archive, copy link, compact, archive browsing, and guided prompts.
7. A controlled `searchOpen` and `onSearchOpenChange` pair when the host must share a single modal between multiple sidebar instances.

When `searchOpen` is controlled, the section does not render its own `MingoChatSearchModal`. The host should render one modal instance separately, typically at page level, to avoid duplicate overlays when both desktop and phone navigation surfaces are mounted.

## Dependency Relationships

The module is part of the chat component family in `@flamingo-stack/openframe-frontend-core`. The most relevant neighboring primitives are:

| Dependency | Role In This Module |
| --- | --- |
| `mingo-chat-day-groups` | Groups dialogs by day and provides day timestamps. |
| `mingo-chat-list-shared` | Supplies list props, status glyphs, ownership helpers, load-more behavior, and load-error presentation. |
| `chat-nav-sidebar` | Supplies the `ChatListItem` row used for persisted and draft chats. |
| `chat-dialog-menu-items` | Builds rename, copy-link, compact, and archive actions. |
| `ui/actions-menu` | Renders header and row action menus. |
| `ui/search-input` | Provides the search field and submit interaction. |
| `ui/modal-v2` | Provides the portalled search modal structure. |
| `loading/loading-region` and `loading/unified-skeleton` | Provide announced loading regions and placeholder geometry. |
| `hooks/ui/use-debounce` | Delays host search updates. |
| `hooks/ui/use-visitor-os` and `utils/visitor-os` | Detect the visitor OS and format the shortcut label. |

The frontend consumes this implementation from the pinned package artifact `@flamingo-stack/openframe-frontend-core` at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

```mermaid
flowchart LR
    Package["openframe-frontend-core"] --> Section["MingoChatHistorySection"]
    Section --> Shared["Shared chat-list primitives"]
    Section --> Groups["Day grouping"]
    Section --> Search["Search modal and input"]
    Section --> Menus["Actions menus"]
    Section --> Loading["Loading and skeleton primitives"]
    App["OpenFrame frontend app"] --> Package
    Section --> App
```

## Operational Considerations

- The component does not own dialog fetching, caching, renaming, archiving, or search persistence. Those behaviors belong to the host and its chat data layer.
- Search results are only as complete as the `dialogs` collection supplied after `onSearchChange`; the modal itself does not query a backend.
- Portal rendering requires a browser document. The modal safely returns `null` during server rendering.
- Scroll pagination depends on the actual scrolling ancestor. The sentinel remains harmless when a drawer is closed or a rail is collapsed because it cannot become visible.
- If both a sidebar and phone drawer are mounted, controlled search state is preferred so only one modal is created.
- Compact mode changes labels, spacing, action placement, and empty-state presentation, but preserves the same dialog selection and pagination contract.

## Maintenance Guide

When changing this module, preserve the following invariants:

- Keep the draft row separate from persisted dialog rows so it cannot be accidentally selected or exposed to dialog actions.
- Keep search row discovery based on `data-chat-row`; this prevents keyboard navigation from opening an unsaved draft.
- Clear the search term on modal close and after dialog selection so hidden sidebar lists do not remain filtered.
- Preserve the error-before-loading precedence so retry remains the only actionable state after a failed load.
- Keep the modal portalled to `document.body` to avoid transformed navigation containers affecting positioning.
- Retain accessible labels when compact styling hides visible captions.
- Avoid changing trailing row geometry in a way that causes titles to reflow when status, ownership, or actions appear.

# Chat Mingo Chat History Section

The Chat Mingo Chat History Section module renders the history area of the Mingo chat navigation rail. It combines a section header, chat-scope controls, archive and other actions, day-grouped chat rows, loading and error states, pagination, and an optional search modal.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is used by this repository's web application. The source file is [`mingo-chat-history-section.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/mingo-chat-history-section.tsx).

## Purpose And Scope

Chat Mingo Chat History Section is a presentation and interaction boundary for a host-provided chat list. It does not fetch dialogs, mutate dialog records, or own the chat session store. Instead, the host supplies the current page of dialogs, loading state, search state, scope state, and callbacks. The module turns those inputs into an accessible navigation section and delegates data operations back to the host.

Its responsibilities are to:

- Display current and historical chats grouped by day.
- Represent an unsaved draft chat at the top of the current-day group.
- Show active, owned-by-other, and status information for each dialog.
- Expose search, chat-scope, archive, pinned-command, and row-action controls.
- Support either infinite loading through a scroll sentinel or an explicit “Show more” action.
- Present loading, empty, failed, and incremental-loading states.
- Render search in a document-level modal so transformed mobile drawers do not constrain the modal.
- Provide keyboard navigation and accessible labels for search and row actions.

The module contains three public components:

| Component | Role |
| --- | --- |
| `MingoChatHistorySection` | Main section for the navigation rail or sidebar. |
| `MingoChatSearchModal` | Controlled search-modal wrapper that can be rendered independently by a host. |
| `MingoChatSearchModalProps` | Props contract for the controlled search modal. |

## Architecture Overview

The module is intentionally divided into a host-facing section, a reusable list renderer, and a modal-specific search surface. The section builds menus and accessibility metadata, while `HistoryList` owns the common list-state presentation used by both the sidebar and the modal.

```mermaid
flowchart TD
    Host["Mingo host application"] --> Section["MingoChatHistorySection"]
    Section --> Header["Section header and actions"]
    Section --> History["HistoryList"]
    Section --> SearchModal["MingoChatSearchModal"]
    SearchModal --> ModalContent["SearchModalContent"]
    ModalContent --> History
    History --> DayGroups["DayGroup"]
    DayGroups --> Rows["SectionRow"]
    Rows --> ChatItem["ChatListItem"]
    Section --> Callbacks["Host callbacks"]
    Callbacks --> Host
```

### Component Boundaries

- **`MingoChatHistorySection`** is the integration boundary. It normalizes optional callbacks, creates the section and menu models, manages controllable search-open state, and selects default or compact density.
- **`HistoryList`** is the shared state renderer. It handles loading, failure, empty results, day grouping, draft placement, incremental loading, and row selection.
- **`DayGroup`** gives each date group an accessible label and an animated container. In compact mode, the current-day label can be visually hidden because the section caption already says “Current chats.”
- **`SectionRow`** adapts a dialog or draft to the shared `ChatListItem` design-system component. Saved dialogs are selectable and expose row actions; the draft row is display-only.
- **`MingoChatSearchModal`** supplies a portalled modal around the shared list. It closes and clears search state when a result is selected or the modal is dismissed.
- **`SearchModalContent`** owns local input text, debounce timing, focus, and arrow-key highlight state.

## Main Component Contract

`MingoChatHistorySection` receives a `MingoChatListProps`-compatible object. The most important inputs are summarized below.

### Dialog And Selection Inputs

| Input | Behavior |
| --- | --- |
| `dialogs` | The dialogs currently available to render. They are grouped by day before rendering. |
| `activeDialogId` | Identifies the selected row. |
| `onSelectDialog` | Called with a saved dialog identifier when a row is selected. |
| `draftTitle` | Adds an active, unsaved “New Chat” row using the supplied title. |
| `statusOf` | Resolves the status glyph displayed at the end of a row. |
| `ownedByOther` and `currentUserId` | Determine whether another user's name and avatar should be shown. |

### Action Inputs

| Input | Behavior |
| --- | --- |
| `onOpenArchive` | Adds “Chat archive” to the section's more menu. |
| `pinned` | Adds host-provided pinned commands to the more menu. |
| `moreMenuItems` | Adds additional host-defined actions. |
| `onRequestRename` | Adds Rename to each saved row's action menu when present. |
| `onRequestArchive` | Adds Archive to each saved row's action menu when present. |
| `onRequestCopyLink` | Adds Copy link to each saved row's action menu when present. |
| `onRequestCompact` | Adds Compact to each saved row's action menu when present. |

Row actions are created through `chatDialogMenuItems`, so the history section does not implement the mutation behavior itself.

### Scope And Search Inputs

| Input | Behavior |
| --- | --- |
| `scope` | Enables the My chats / All chats radio menu when supplied. |
| `onScopeChange` | Receives the selected scope. |
| `searchQuery` | The host-visible search term and the basis for the no-results state. |
| `onSearchChange` | Enables search and receives debounced or explicitly submitted terms. |
| `searchOpen` | Optional controlled search-open state. |
| `onSearchOpenChange` | Receives search-open state changes in controlled mode. |

When `searchOpen` is omitted, the section renders its own search modal. When it is controlled, the host is expected to render `MingoChatSearchModal` once at page level. This prevents duplicate modals when both desktop and phone navigation surfaces contain the same section.

### Loading And Pagination Inputs

| Input | Behavior |
| --- | --- |
| `isLoadingHistory` | Shows the initial two-day skeleton. |
| `loadError` and `onRetry` | Replace the list with a retry state. |
| `hasMore` | Indicates that another page exists. |
| `isLoadingMore` | Shows incremental skeleton rows. |
| `onLoadMore` | Loads another page. |
| `loadMore` | Selects scroll-sentinel pagination or a “Show more” button. |

### Layout Inputs

`density` accepts `default` or `compact`:

- **Default density** uses the “Chat history” caption, 20px action icons, visible day labels, and the full empty-state copy.
- **Compact density** uses the “Current chats” caption, smaller controls, tighter spacing, and a layout intended for the three-column shell. The scope filter is folded into the more menu in this mode.

The `className` prop is applied to the outer section, while width, background, and borders remain the responsibility of the containing rail or sidebar.

## Header And Menu Behavior

The section header is an accessible `section` labelled by a generated heading identifier. Its controls are conditionally rendered from available callbacks.

### Search Control

The search button is shown when `onSearchChange` exists. It includes:

- A tooltip describing the search action.
- A platform-aware keyboard shortcut label.
- `Meta+K` on command-key platforms and `Control+K` elsewhere when the visitor operating system is known.
- An explicit `aria-label` and conditional `aria-keyshortcuts` attribute.

The section itself does not install a global keyboard shortcut; it communicates the shortcut through the button metadata and tooltip.

### Scope Filter

When both `scope` and `onScopeChange` are supplied, the default-density header displays a filter button with two radio items:

- `My chats`
- `All chats`

The filter button uses the accent color when the broader `all` scope is active. In compact density, the same scope menu is placed as the first group in the more menu. The scope menu is suppressed when the list is in an error state so retry remains the only recovery action.

### More Menu

The more menu can contain, in order:

1. Chat archive, when `onOpenArchive` is supplied.
2. Pinned commands, when configured.
3. Additional host-provided menu items.

Tooltip and focus behavior is coordinated with `useMenuTriggerTooltip`. Closing a menu prevents automatic focus restoration from producing an unwanted tooltip over the trigger.

## History List Rendering

`HistoryList` follows a deterministic state priority:

1. Render the retry state when `loadError` is true.
2. Render the history skeleton while the loading scope or `isLoadingHistory` is active.
3. Render an empty state when there are no dialogs and no draft.
4. Render grouped dialog rows otherwise.

This ordering prevents an empty-state message from flashing while an initial request is still pending and ensures errors take precedence over normal list content.

### Day Grouping

Dialogs are passed to `groupDialogsByDay`. Each resulting group has a stable key and display label. The first group is treated specially when a draft exists:

- If the first group is today, the draft is inserted before today's saved dialogs.
- If today is not represented, a new “Today” group is created above the returned groups.
- In compact density, today's label is visually hidden because the section heading provides the contextual label.

Rows and groups use a fade-in animation when they arrive. The animation is disabled for reduced-motion users.

### Draft Row

The draft row represents a chat that has not yet been persisted. It is rendered as active but:

- Has no dialog identifier.
- Is not clickable.
- Does not expose row actions.
- Does not receive the `data-chat-row` marker used by search keyboard navigation.

This prevents a newly started chat from being mistaken for a persisted search result.

### Saved Dialog Rows

A saved dialog row displays the dialog title, falling back to “New Chat” when the title is empty. It can also display:

- A status glyph resolved from `mingoDialogStatusOf` and `MINGO_DIALOG_STATUS_GLYPHS`.
- The owner's name and avatar when the dialog belongs to another user.
- A trailing actions menu containing only the callbacks supplied by the host.

The trailing region reserves space so the title does not reflow when the row's ellipsis menu appears. The status and owner metadata fade while the row menu is visible or focused.

```mermaid
flowchart LR
    Dialog["DialogItem"] --> Group["groupDialogsByDay"]
    Group --> Day["DayGroup"]
    Day --> Status["mingoDialogStatusOf"]
    Status --> Row["SectionRow"]
    Dialog --> Owner["dialogOwnedByOther"]
    Owner --> Row
    Row --> Item["ChatListItem"]
    Row --> Actions["chatDialogMenuItems"]
```

## Loading, Empty, And Error States

### Initial Loading

The initial skeleton shows two day groups with five and four placeholder rows. It uses `LoadingRegion` with the label “Loading chats” and `UnifiedSkeleton` rows whose widths vary to resemble chat titles rather than uniform bars.

### Incremental Loading

When another page is loading, three additional skeleton rows appear after the current groups inside a `LoadingRegion` labelled “Loading more chats.” Existing rows remain visible.

### Empty Results

The empty state depends on context:

- Search mode: “No chats found” with guidance to try another search term.
- Compact non-search mode: “No current chats” with compact iconography.
- Default non-search mode: “No Current Chats” with the standard chat icon.

The presence of `draftTitle` suppresses the empty state because the draft itself is meaningful content.

### Load Failure

`ChatListLoadError` replaces all normal list content and receives `onRetry`. This also disables the scope menu so the user is not encouraged to change filters while the current request is failed.

## Pagination And Scroll Behavior

The `loadMore` prop controls pagination mechanics:

- **`scroll`**: `useLoadMoreSentinel` observes a one-pixel sentinel at the bottom of the list. It is enabled only when `hasMore` is true and another page is not already loading.
- **`button`**: a compact “Show more” button is rendered when more data exists, loading is idle, and `onLoadMore` is available.

The sentinel is placed inside the scrolling container supplied by the host. This allows the same list implementation to work in a sidebar body and inside the search modal's scroll region.

```mermaid
flowchart TD
    Start["List rendered"] --> More{{"Has more dialogs?"}}
    More -->|"No"| Done["Keep current page"]
    More -->|"Yes"| Mode{{"Pagination mode"}}
    Mode -->|"Scroll"| Sentinel["Observe load-more sentinel"]
    Mode -->|"Button"| Button["Render Show more"]
    Sentinel --> Loading{{"Already loading?"}}
    Loading -->|"No"| Load["Call onLoadMore"]
    Loading -->|"Yes"| Wait["Wait for current request"]
    Button --> Click["User activates button"]
    Click --> Load
    Load --> Append["Host appends dialogs"]
    Append --> Start
```

## Search Modal

`MingoChatSearchModal` is a controlled wrapper with an `open` prop and `onOpenChange` callback. It returns nothing when closed or when executed without a browser `document`. When open, it uses `createPortal` to render into `document.body`.

Portalling is important for mobile navigation: the phone drawer may be translated with a CSS transform, and a fixed modal nested inside that transformed element would be positioned relative to the drawer instead of the window.

### Search Input State

`SearchModalContent` maintains the editable input value locally. It initializes from `searchQuery`, debounces changes by 300 milliseconds, and sends a term only when it differs from the last term sent to the host.

Search terms are sent immediately when:

- The user submits the field.
- The user clears the field.
- The modal closes.

Closing always sends an empty term before invoking `onClose`, ensuring the sidebar does not remain filtered after the modal disappears.

### Result Selection

Selecting a saved chat:

1. Closes the modal.
2. Clears the host search term when it is non-empty.
3. Calls `onSelectDialog` with the selected dialog identifier.

Search results reuse `HistoryList`, but row menus are omitted because `menuFor` is not passed by the modal.

### Keyboard Navigation

The search field retains focus while arrow keys navigate result rows:

- `ArrowDown` selects the first result, then moves forward with wraparound.
- `ArrowUp` selects the last result when no row is highlighted, then moves backward with wraparound.
- `Enter` opens the highlighted row, or the first row when the submitted value matches the host query and no row is highlighted.
- A new debounced term resets the effective highlight index.
- Highlighted rows receive `data-highlighted` and are scrolled into view when necessary.

The query selector targets `button[data-chat-row]`, which deliberately excludes the unsaved draft row.

```mermaid
sequenceDiagram
    participant User
    participant Field as "Search field"
    participant Modal as "SearchModalContent"
    participant Host
    participant List as "HistoryList"

    User->>Field: "Type search term"
    Field->>Modal: "Update local value"
    Modal->>Modal: "Wait 300 milliseconds"
    Modal->>Host: "onSearchChange(term)"
    Host->>List: "Provide filtered dialogs"
    User->>Field: "Press ArrowDown or ArrowUp"
    Modal->>List: "Mark highlighted row"
    User->>Field: "Press Enter"
    Modal->>List: "Click selected chat row"
    List->>Modal: "Select dialog"
    Modal->>Host: "Close and clear search"
    Modal->>Host: "onSelectDialog(id)"
```

## Accessibility And Interaction Details

The module provides several accessibility protections:

- The outer section is labelled by a generated heading ID.
- Search, filter, more, and row-action buttons have explicit accessible names.
- Day groups use `role="group"` and generated labels.
- Skeleton content is hidden from assistive technology where it is decorative.
- Loading regions provide labels for initial and incremental loading.
- Owner avatars include an owner name in their accessible label and title.
- The search modal uses a search landmark with the label “Search chats.”
- Reduced-motion users do not receive the row and group fade-in animation.
- Search highlight is represented with a data attribute while focus remains in the input, avoiding an unexpected focus jump.

## Integration Flow

The host is expected to own data and side effects. A typical integration supplies a page of dialogs and connects callbacks to the chat engine, dialog lifecycle, archive flow, and navigation rail state.

```mermaid
flowchart TD
    Store["Host dialog state"] --> Props["MingoChatHistorySection props"]
    Props --> Render["Render section and dialogs"]
    Render --> Select["User selects chat"]
    Render --> Search["User searches chats"]
    Render --> Scope["User changes scope"]
    Render --> Action["User opens row or section action"]
    Select --> HostSelect["onSelectDialog"]
    Search --> HostSearch["onSearchChange"]
    Scope --> HostScope["onScopeChange"]
    Action --> HostAction["Host callback"]
    HostSelect --> Store
    HostSearch --> Store
    HostScope --> Store
    HostAction --> Store
    Store --> Props
```

The surrounding chat system is responsible for fetching and transforming dialog records, maintaining the active chat, deciding whether a dialog belongs to another user, resolving status values, and executing mutations. This separation keeps the history section reusable across rail layouts and data transports.

## State And Lifecycle Considerations

### Controlled Versus Uncontrolled Search

Use uncontrolled mode when the section is the only rendered history surface and can own its modal lifecycle. Provide `searchOpen` and `onSearchOpenChange` when a page renders multiple surfaces or needs one shared modal. In controlled mode, render `MingoChatSearchModal` separately and avoid relying on the section's internal modal rendering.

### Loading Scope

`HistoryList` combines the explicit `isLoadingHistory` prop with the ambient `useLoadingScope()` result. A parent loading scope can therefore display the same history skeleton without requiring every host request to duplicate local loading wiring.

### Stable Selection

The active row is determined by comparing `dialog.id` with `activeDialogId`. The draft row is always active when present, but does not participate in persisted-dialog selection. Hosts should update `activeDialogId` in response to `onSelectDialog` so the visual state follows navigation.

### Search Synchronization

The modal keeps a local value for responsive typing while the host owns the authoritative query. The `lastSent` ref prevents duplicate notifications when debounce, submit, clear, and close paths converge on the same term.

## Dependency Map

The module directly composes or relies on these related library concerns:

| Dependency | Contribution |
| --- | --- |
| `chat-nav-sidebar` | Provides `ChatListItem`, the shared dialog-row geometry. |
| `chat-dialog-menu-items` | Builds Rename, Copy link, Compact, and Archive row actions. |
| `mingo-chat-day-groups` | Groups dialogs by day and provides day labels. |
| `mingo-chat-list-shared` | Defines list props, status glyphs, ownership helpers, load-error presentation, and load-more sentinel behavior. |
| UI actions menu | Renders section and row menus, including radio menu items. |
| UI modal and search input | Supplies the portalled search surface and editable query field. |
| UI loading components | Supplies loading regions and skeleton placeholders. |
| UI tooltip and button components | Provides control presentation, labels, and interaction affordances. |
| Visitor operating-system utilities | Determines command-key versus control-key shortcut labels. |
| Debounce hook | Delays host search updates until typing pauses. |

These dependencies are consumed from the `@flamingo-stack/openframe-frontend-core` package rather than implemented by this repository's application layer.

## Operational Guidance

When embedding Chat Mingo Chat History Section:

1. Supply stable dialog identifiers and a stable `activeDialogId`.
2. Pass `onSearchChange` only when the host can handle filtered dialog results.
3. Pair `searchOpen` with `onSearchOpenChange` when multiple navigation surfaces share one modal.
4. Keep `onLoadMore` idempotent while `isLoadingMore` is true because the scroll sentinel can remain visible.
5. Provide `onRetry` with `loadError` so the failure state has a recovery path.
6. Supply only the row-action callbacks supported by the host; absent callbacks are not rendered.
7. Preserve the host's ownership and status resolvers so shared-chat metadata remains accurate.
8. Use compact density only in a shell that supplies the intended flexible height and scrolling container.

## Source And Ownership

The implementation documented here belongs to the OpenFrame OSS Library and is consumed by OpenFrame OSS Frontend through the pinned `@flamingo-stack/openframe-frontend-core` package. Application-specific data fetching, chat session orchestration, and dialog mutations remain outside this component.

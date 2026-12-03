# Chat Mingo Chat History

The Chat Mingo Chat History module renders a returning user's conversation history in the Mingo chat panel. It presents dialogs in date-based groups, highlights the active conversation, exposes row-level actions through host callbacks, and supports either cursor-driven infinite scrolling or an explicit “Show more” control.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` library consumed by OpenFrame OSS Frontend. The source implementation is available in [`mingo-chat-history.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/mingo-chat-history.tsx).

## Purpose And Scope

Chat Mingo Chat History is intentionally a presentation and interaction boundary rather than a data-fetching layer. The host supplies already-fetched dialogs and owns server-side search, pagination requests, navigation, clipboard behavior, and modal presentation. The module is responsible for:

- Grouping dialogs into Today, Yesterday, and Older sections.
- Rendering selectable conversation rows with active-state styling.
- Showing unread message counts and optional owner avatars.
- Exposing rename, archive, copy-link, and context-compaction requests only when matching callbacks are provided.
- Rendering an accessible loading skeleton for the initial page.
- Providing scroll-fade affordances around the scrollable list.
- Requesting additional pages when a sentinel becomes visible or when the user selects Show more.
- Rendering a no-results state when a non-empty search term produces no dialogs.

The module does not filter dialogs locally, fetch dialogs, construct application routes, or perform archive, rename, copy, or compaction operations itself.

## Architecture Overview

The component is a library-owned UI module assembled from shared chat, loading, scrolling, and action-menu primitives. The consuming application supplies the data and callbacks through `MingoChatHistoryProps`.

```mermaid
flowchart TD
    Host["OpenFrame Host Application"] --> History["MingoChatHistory"]
    History --> Grouping["Date Grouping"]
    History --> Rows["Conversation Rows"]
    History --> Loading["Loading Skeleton"]
    History --> Paging["Load More Sentinel or Button"]
    History --> Fades["Scroll Fade Overlays"]
    Rows --> Actions["Chat Dialog Action Menu"]
    Rows --> Avatar["Owner Avatar"]
    Grouping --> Rows
    Host --> Search["Server-Side Search State"]
    Host --> Callbacks["Selection, Modal, and Link Callbacks"]
    Paging --> Host
    Actions --> Callbacks
```

## Runtime Dependencies

The module is part of `openframe-oss-lib` and is consumed by this repository's web application through the published frontend-core artifact. The ecosystem metadata records the dependency as `@flamingo-stack/openframe-frontend-core` at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

The component imports the following library-owned building blocks:

| Dependency | Responsibility |
| --- | --- |
| `cn` | Merges conditional class names for active, loading, hover, and responsive states. |
| `LoadingRegion`, `LoadingItems`, `useLoadingScope`, and `loadingItemProps` | Coordinates loading announcements, skeleton rows, and loading-item metadata. |
| `TextLineSkeleton` | Draws title and group-label placeholders. |
| `ActionsMenuDropdown` and `Button` | Provide row actions and the explicit Show more control. |
| `ScrollFadeOverlay` and `useScrollFade` | Measure scroll position and display top or bottom fade overlays. |
| `SquareAvatar` | Displays an owner's image or initials fallback. |
| `chatDialogMenuItems` | Builds the enabled row action menu entries. |
| `ChatListEmptyState` | Presents the no-search-results state. |
| `dialogTimestamp` | Normalizes a dialog's timestamp for date grouping. |
| `useLoadMoreSentinel` | Triggers the next-page callback when the list end enters the scroll viewport. |
| `DialogItem` | Defines the dialog data shape used by the list and row callbacks. |

The module uses the frontend-core implementation at runtime; this repository does not duplicate the component source locally.

## Component Model

### `MingoChatHistory`

`MingoChatHistory` is the public component. It derives the rendered groups with `useMemo`, determines whether the first page is loading, configures scroll behavior, and selects between the skeleton and loaded-list branches.

Its loaded layout has three layers:

1. A flexible root that fills the available panel space.
2. A scroll region with contained vertical overscroll.
3. Grouped bordered boxes containing rows, plus an optional pagination affordance.

The search input is deliberately outside this component. `searchQuery` is only used to decide whether an empty result message should be shown.

### `MingoChatHistoryRow`

The row is an internal component used for both loaded and loading states. It uses one loading switch: a row is considered loading when the loading scope is active, the row receives `loading`, or no dialog has been supplied.

In the loaded state, a row can contain:

- An active selection background and leading accent bar.
- An unread badge, capped visually at `99+`.
- A truncated dialog title, with `Untitled Chat` as the fallback.
- An owner avatar when the dialog has an owner name or avatar URL.
- A trailing actions menu when at least one action callback is supplied.

The row is keyboard-selectable with Enter and Space. The actions menu stops click propagation so opening a menu does not select the conversation.

### `MingoChatHistorySkeleton`

The skeleton draws one host-sized page across up to two groups. It mirrors the loaded structure by rendering a group label above a bordered box of rows. The default page size is `CHAT_HISTORY_PAGE_SIZE`, which is 20.

The skeleton is used when `loading` is true or when the surrounding `LoadingScope` reports a loading state. Its `LoadingRegion` announces `Loading conversations` and clips the placeholder page to the available panel area.

## Public API

### `MingoChatHistoryProps`

| Property | Type | Behavior |
| --- | --- | --- |
| `dialogs` | `ReadonlyArray<DialogItem>` | Dialogs to render. The host is expected to provide them newest-first. |
| `activeDialogId` | `string` | Identifies the selected dialog and enables active-row styling. |
| `onSelectDialog` | `(id: string) => void` | Called when a loaded row is clicked or activated with Enter or Space. |
| `onRequestRename` | `(dialog: DialogItem) => void` | Enables Rename Chat and delegates modal handling to the host. |
| `onRequestArchive` | `(dialog: DialogItem) => void` | Enables Archive Chat and delegates confirmation handling to the host. |
| `onRequestCopyLink` | `(dialog: DialogItem) => void` | Enables Copy Chat Link. The host owns URL construction and clipboard behavior. |
| `onRequestCompact` | `(dialog: DialogItem) => void` | Enables Compact Chat Memory. |
| `searchQuery` | `string` | Causes the no-results state when trimmed search text is non-empty and no groups exist. It does not filter locally. |
| `hasMore` | `boolean` | Indicates that another page is available. Defaults to `false`. |
| `isLoadingMore` | `boolean` | Shows the loading state for the next-page control or prevents duplicate sentinel loads. |
| `onLoadMore` | `() => void` | Requests the next page. It is used by either pagination mode. |
| `loadMore` | `'scroll' \| 'button'` | Selects infinite scrolling or an explicit Show more button. Defaults to `scroll`. |
| `loading` | `boolean` | Indicates that the first page is loading. Defaults to `false`. |
| `pageSize` | `number` | Controls the number of skeleton rows. Defaults to 20. |
| `className` | `string` | Adds classes to the root component or loading skeleton. |

### `CHAT_HISTORY_PAGE_SIZE`

`CHAT_HISTORY_PAGE_SIZE` is the exported default page size of 20. It represents the normal history page used by the library's conversation readers and is also the fallback number of loading rows when the host does not provide `pageSize`.

## Dialog Grouping

The private `groupDialogs` function creates three possible groups:

- **Today**: timestamps at or after the local start of the current day.
- **Yesterday**: timestamps at or after the local start of the previous day but before today.
- **Older**: all earlier timestamps and dialogs without a usable timestamp.

Empty groups are removed. The function does not sort the input, so the host's ordering is preserved within each date group. This is why the component contract describes `dialogs` as already sorted newest-first.

```mermaid
flowchart LR
    Input["Dialogs in Host Order"] --> Timestamp["Read dialogTimestamp"]
    Timestamp --> Today{"At or After Today Start?"}
    Today -->|"Yes"| TodayGroup["Today"]
    Today -->|"No"| Yesterday{"At or After Yesterday Start?"}
    Yesterday -->|"Yes"| YesterdayGroup["Yesterday"]
    Yesterday -->|"No or Missing"| OlderGroup["Older"]
    TodayGroup --> Render["Render Non-Empty Groups"]
    YesterdayGroup --> Render
    OlderGroup --> Render
```

Date boundaries use the browser's local calendar day. A timestamp-less dialog is intentionally placed in Older rather than being discarded.

## Data Flow And Pagination

The host owns the server-side data lifecycle. The component receives the current page and reports when more data is needed.

```mermaid
sequenceDiagram
    participant Host as Host Application
    participant History as MingoChatHistory
    participant Sentinel as Load More Sentinel
    participant Service as Dialog Data Service
    Host->>History: Provide dialogs and pagination state
    History->>History: Group dialogs by local date
    History->>History: Render rows and scroll fades
    Sentinel-->>History: End of list enters viewport
    History->>Host: Invoke onLoadMore
    Host->>Service: Request next cursor page
    Service-->>Host: Return next dialogs and hasMore
    Host->>History: Re-render with appended page
```

When `loadMore` is `scroll`, the sentinel is enabled only when `hasMore` is true. The sentinel also receives the scroll container as its root, so visibility is measured within the history list rather than the whole document.

When `loadMore` is `button`, the sentinel is disabled and a Show more button is rendered below the groups when `hasMore` and `onLoadMore` are both present. The button receives `isLoadingMore` and delegates the request without local data mutation.

## Row Interaction Flow

```mermaid
flowchart TD
    Row["Conversation Row"] --> Loading{"Loading?"}
    Loading -->|"Yes"| Skeleton["Title Skeleton"]
    Loading -->|"No"| Selectable["Selectable Row"]
    Selectable --> Click["Click, Enter, or Space"]
    Click --> Select["onSelectDialog"]
    Selectable --> MenuCheck{"Action Callback Present?"}
    MenuCheck -->|"No"| Avatar["Optional Owner Avatar"]
    MenuCheck -->|"Yes"| Menu["Chat Actions Menu"]
    Menu --> Rename["Rename"]
    Menu --> Archive["Archive"]
    Menu --> Link["Copy Link"]
    Menu --> Compact["Compact Memory"]
    Rename --> HostAction["Host Callback"]
    Archive --> HostAction
    Link --> HostAction
    Compact --> HostAction
```

The row does not perform the requested operation. It builds menu entries from the callbacks that exist and passes the selected `DialogItem` back to the host. This keeps application-specific modal state, routes, and persistence outside the reusable library component.

## Loading And Empty States

### Initial Loading

Initial loading is distinct from loading more. The initial state replaces the list with a skeleton page. The number of rows comes from `pageSize`, allowing an embedding host with a different page size to keep the loading state visually aligned with its fetch behavior.

The skeleton uses two representative date groups and divides the requested rows between them. Skeleton title widths cycle through the shared `SKELETON_TITLE_WIDTHS` values to avoid identical placeholder geometry.

### No Search Results

The no-results state is shown only when both conditions are true:

1. `groups.length` is zero.
2. `searchQuery` contains non-whitespace text.

It displays a search-empty icon, the title `No Chats Found`, and the description `Try a different search term`. An empty history without a search term does not use this branch; the component simply renders no grouped rows.

### Loading More

Loading the next page does not replace existing rows. In scroll mode, `isLoadingMore` is passed to the sentinel. In button mode, it drives the Show more button's loading presentation.

## Visual And Accessibility Behavior

- The active row uses an accent-secondary background, an accent-colored four-pixel leading bar, and accent-colored title text.
- Inactive rows use the normal background and a hover tint when not loading.
- Dialog titles are truncated visually but expose the full title through the `title` attribute.
- Loaded rows use a button-like interaction surface with keyboard support for Enter and Space.
- Loading rows are marked with loading metadata and hidden from assistive technology through `aria-hidden`.
- The loading region announces the operation as `Loading conversations`.
- The action trigger has the accessible name `Chat actions`.
- Owner avatars use the owner name for accessible alternative text or initials fallback when an image is unavailable.
- Top and bottom scroll fades appear only when content is hidden in the corresponding direction.
- The action affordance is a hover-oriented desktop control. On small screens, the trailing menu gutter is hidden when no avatar is present, while an avatar remains available as the row's trailing visual.

## State And Rendering Invariants

The implementation preserves several invariants that are important when changing the component:

1. **One loading switch per row**: a row with no dialog is treated as loading, preventing partially populated row states.
2. **Stable trailing layout**: the avatar and action menu occupy the same 48-pixel trailing cell, so swapping them does not reflow the title.
3. **Host-owned search**: the list never filters `dialogs`; the host must refetch when `searchQuery` changes.
4. **Host-owned mutations**: rename, archive, copy-link, and compaction are requests, not completed operations.
5. **Input ordering is preserved**: date grouping partitions the supplied sequence but does not sort it.
6. **Pagination mode is exclusive**: scroll mode uses a sentinel, while button mode uses Show more.
7. **Skeleton size follows the host**: `pageSize` controls the placeholder page, with 20 as the default.
8. **Loading-more state is separate from initial loading**: existing content stays visible while another page is requested.

## Integration Guidance

A host integrating `MingoChatHistory` should:

1. Fetch dialogs and pass them in newest-first order.
2. Track the active dialog identifier and implement `onSelectDialog`.
3. Keep search text in the surrounding panel header and pass the same server-side term through `searchQuery`.
4. Pass `hasMore`, `isLoadingMore`, `onLoadMore`, and the chosen `loadMore` mode from the host's pagination state.
5. Provide only the action callbacks that the host is prepared to handle. The corresponding menu entries are gated automatically.
6. Pass the host's actual page size when it differs from 20 so the initial skeleton matches the fetch contract.
7. Keep modal state and mutation errors in the host rather than attempting to add inline mutation behavior to the history list.

## Failure Modes And Troubleshooting

| Symptom | Likely cause | Resolution |
| --- | --- | --- |
| Dialogs appear in unexpected date sections | The supplied timestamp cannot be interpreted by `dialogTimestamp`, or the browser's local date differs from the server's date. | Verify the dialog timestamp shape and account for local-day grouping. |
| Search results do not change while typing | The component does not filter locally. | Refetch server-side and pass the updated `dialogs` and `searchQuery`. |
| The next page never loads | `hasMore` is false, `onLoadMore` is absent, or button mode was selected without a visible button condition. | Verify the pagination state and callback wiring. |
| The list loads repeatedly | The host leaves `isLoadingMore` false while a request is in flight. | Set `isLoadingMore` during the request and update `hasMore` after the response. |
| Rename or archive is missing | The matching callback was not provided. | Supply the callback and let the host open the appropriate modal. |
| The loading state has the wrong number of rows | The host page size differs from the default. | Pass the actual value through `pageSize`. |
| A dialog is not selectable | The row is in a loading scope or the dialog object is absent. | End the loading state and provide a valid `DialogItem`. |

## Source And Ownership

The public component and its props are defined in the `openframe-oss-lib` repository under the frontend-core artifact. OpenFrame OSS Frontend consumes that artifact rather than maintaining a local copy. Changes to layout, callback semantics, grouping, or loading behavior should therefore be coordinated with the library version consumed by the application.

The implementation source is [`mingo-chat-history.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/mingo-chat-history.tsx).
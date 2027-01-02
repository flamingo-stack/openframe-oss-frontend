# Chat Mingo Chat History

The Chat Mingo Chat History module renders the returning-user conversation history for the Mingo chat experience. It is implemented in the OpenFrame Frontend Core library and consumed at runtime by the web application. The module presents dialogs grouped by recency, highlights the active dialog, exposes host-owned row actions, supports cursor pagination, and provides loading and empty states without owning data fetching or routing.

The canonical implementation is [`mingo-chat-history.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/mingo-chat-history.tsx) in the OpenFrame OSS Library.

## Purpose and Scope

Chat Mingo Chat History is a presentational and interaction component for a list of Mingo dialogs. Its responsibilities are deliberately limited to the history surface:

- Grouping already-sorted dialogs into Today, Yesterday, and Older sections.
- Rendering dialog rows with titles, unread counts, optional owner avatars, and active-row styling.
- Delegating dialog selection and row actions to the host application.
- Rendering a page-shaped skeleton while the initial page is loading.
- Showing a search-specific empty state when server-side search returns no dialogs.
- Loading additional pages either through an intersection sentinel or an explicit Show more button.
- Managing the list's scroll container and top and bottom edge fades.

The component does not fetch dialogs, filter dialogs locally, rename or archive dialogs, create share links, compact memory, or decide application routes. Those concerns remain with the host integration and the surrounding Mingo chat orchestration.

## Architectural Position

The module sits at the presentation boundary between the host's dialog state and the reusable OpenFrame chat UI. The host supplies the current page, pagination state, search term, active dialog, and callbacks. Chat Mingo Chat History converts that state into grouped rows and emits user intent through callbacks.

```mermaid
flowchart LR
    HostState["Host Dialog State"] --> History["Chat Mingo Chat History"]
    History --> Grouping["Date Grouping"]
    History --> Rows["Dialog Rows"]
    History --> Loading["Loading State"]
    History --> Pagination["Pagination Trigger"]
    Rows --> Selection["Dialog Selection Callback"]
    Rows --> Actions["Rename, Archive, Copy, Compact Callbacks"]
    Pagination --> HostState
    Selection --> HostState
    Actions --> HostState
```

The implementation belongs to the `openframe-frontend-core-components` area of the OpenFrame OSS Library. It composes shared library primitives for buttons, menus, avatars, loading scopes, skeletons, scroll fades, and empty states. The web application supplies the data and fulfils the emitted intents.

## Component API

### Mingo Chat History Props

`MingoChatHistoryProps` defines the boundary between the history renderer and its host.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `dialogs` | `ReadonlyArray<DialogItem>` | Required | Dialogs to render. The host is expected to provide them newest-first. |
| `activeDialogId` | `string` | `undefined` | Identifier of the currently open dialog. The matching row receives active styling. |
| `onSelectDialog` | `(id: string) => void` | `undefined` | Called when a loaded row is clicked or activated with Enter or Space. |
| `onRequestRename` | `(dialog: DialogItem) => void` | `undefined` | Enables Rename Chat in a row menu and reports the selected dialog to the host. |
| `onRequestArchive` | `(dialog: DialogItem) => void` | `undefined` | Enables Archive Chat in a row menu and reports the selected dialog to the host. |
| `onRequestCopyLink` | `(dialog: DialogItem) => void` | `undefined` | Enables Copy Chat Link and leaves URL generation and clipboard behavior to the host. |
| `onRequestCompact` | `(dialog: DialogItem) => void` | `undefined` | Enables Compact Chat Memory and delegates the operation to the host. |
| `searchQuery` | `string` | `undefined` | Current server-side search term. It controls whether an empty result is rendered as No Chats Found. |
| `hasMore` | `boolean` | `false` | Indicates that another cursor page exists. |
| `isLoadingMore` | `boolean` | `false` | Indicates that the next page is currently loading. |
| `onLoadMore` | `() => void` | `undefined` | Requests the next page when the sentinel or Show more button activates. |
| `loadMore` | `'scroll' \| 'button'` | `'scroll'` | Selects automatic sentinel pagination or explicit button pagination. |
| `loading` | `boolean` | `false` | Indicates that the first page is loading. |
| `pageSize` | `number` | `20` | Number of skeleton rows to draw for the initial loading state. |
| `className` | `string` | `undefined` | Additional class names applied to the root element or skeleton root. |

### Exported Constants

`CHAT_HISTORY_PAGE_SIZE` is exported as `20`. It is the default number of rows represented by the initial loading skeleton and documents the expected default page size for the library's conversation history.

## Rendering Model

The component has two top-level rendering modes:

1. **Loading mode**: enabled by the `loading` prop or an enclosing loading scope. The component returns a skeleton shaped like the loaded list.
2. **Loaded mode**: groups dialogs, renders the scroll region, optionally displays an empty state, and attaches pagination behavior.

The loading decision is intentionally centralized. A row also uses a single loading switch when it has no dialog data, is explicitly marked as loading, or is inside a loading scope. This keeps loaded and skeleton rows aligned and prevents loading-only details such as unread badges or avatars from appearing before their data exists.

```mermaid
flowchart TD
    Start["Render Chat Mingo Chat History"] --> LoadingCheck{"Initial Loading?"}
    LoadingCheck -->|"Yes"| Skeleton["Render Page-Sized Skeleton"]
    LoadingCheck -->|"No"| Group["Group Dialogs by Date"]
    Group --> SearchCheck{"Search Has No Matches?"}
    SearchCheck -->|"Yes"| Empty["Render No Chats Found"]
    SearchCheck -->|"No"| List["Render Date Groups and Rows"]
    List --> MoreCheck{"More Dialogs Exist?"}
    MoreCheck -->|"Scroll Mode"| Sentinel["Attach Load-More Sentinel"]
    MoreCheck -->|"Button Mode"| ShowMore["Render Show More"]
    MoreCheck -->|"No"| Complete["Finish List"]
    Sentinel --> Complete
    ShowMore --> Complete
    Empty --> Complete
    Skeleton --> Complete
```

## Date Grouping

The private `groupDialogs` function creates up to three groups:

- **Today**: dialogs whose timestamp is on or after local midnight today.
- **Yesterday**: dialogs whose timestamp is on or after local midnight yesterday but before today's start.
- **Older**: dialogs before yesterday and dialogs with no usable timestamp.

Empty groups are removed before rendering. This means the user sees only sections containing dialogs. Group order is fixed as Today, Yesterday, Older, while item order within each group is preserved from the host-provided array.

The timestamp is obtained through the shared `dialogTimestamp` helper from the Mingo chat day-grouping area. Because the component expects dialogs to be pre-sorted, grouping does not perform a secondary sort. Hosts should therefore maintain newest-first ordering across pages and merge pages consistently.

## Dialog Row Behavior

Each loaded dialog is represented by `MingoChatHistoryRow`.

### Selection

The main row content acts as a keyboard-accessible button when the row is loaded. A click, Enter, or Space invokes `onSelectDialog` with the dialog identifier. The row prevents the default Space behavior before selecting, avoiding page scrolling during keyboard activation.

Loading rows do not receive button semantics, click handlers, or keyboard handlers. This prevents users and assistive technologies from interacting with placeholders as though they were real dialogs.

### Active Dialog

A row is active when its dialog identifier equals `activeDialogId`. The active presentation includes:

- An accent-secondary background.
- A four-pixel accent bar along the leading edge.
- Accent-colored title text.

Inactive rows use the standard background and receive a hover tint when interaction is available.

### Titles and Unread Counts

The title uses the dialog title or falls back to `Untitled Chat`. Long titles are truncated visually while retaining the full value in the title attribute.

When `unreadMessagesCount` is greater than zero, the row displays an unread badge. Counts above 99 are compacted to `99+`. Loading rows do not show unread information because it is dialog data rather than layout data.

### Owner Avatar

If a loaded dialog has an owner name or avatar URL, the trailing cell displays a round `SquareAvatar`. On desktop, the avatar gives way to the actions trigger when the row is hovered or the trigger receives keyboard focus. On mobile, the avatar remains visible and the hover-only actions affordance is hidden.

The avatar cell remains a fixed trailing region so the title does not reflow while the avatar and menu alternate. Clicking the avatar selects the row.

### Row Actions

The actions menu is created from `chatDialogMenuItems`. An individual action is present only when its corresponding callback is supplied:

- `onRequestRename` enables Rename Chat.
- `onRequestArchive` enables Archive Chat.
- `onRequestCopyLink` enables Copy Chat Link.
- `onRequestCompact` enables Compact Chat Memory.

The list does not execute these operations itself. It invokes the callback with the complete `DialogItem`, allowing the host to open a modal, build a URL, or perform a mutation with application-specific context.

The menu remains visible while open even if focus moves into portalled menu content. Closing the menu prevents automatic focus return to the ellipsis trigger, matching the component's intended row interaction behavior.

## Loading State

`MingoChatHistorySkeleton` mirrors the normal layout rather than replacing it with a generic spinner. It renders:

- A loading region labelled `Loading conversations`.
- Two representative date groups.
- A skeleton group label for each group.
- A bordered group box containing skeleton rows.
- Exactly the requested number of rows, distributed across the two groups.

The row count comes from `pageSize`, defaulting to `CHAT_HISTORY_PAGE_SIZE`. If a host uses a different page size, the skeleton represents that size so the loading state occupies a comparable amount of space to the eventual page.

The skeleton is also activated by `useLoadingScope`. This allows a parent loading boundary to control the history without requiring every caller to pass a separate `loading` prop.

## Search Empty State

Search is owned by the surrounding panel header and host data layer. Chat Mingo Chat History does not filter `dialogs`. Instead, it checks whether the grouped result is empty while `searchQuery` contains non-whitespace text.

When both conditions are true, it renders `ChatListEmptyState` with:

- A search-not-found icon.
- The title `No Chats Found`.
- The description `Try a different search term`.

An empty `dialogs` array without a search query does not trigger this search-specific message. This distinction allows the host or surrounding surface to decide how to represent an account with no history.

## Pagination

The module supports two pagination strategies.

### Scroll Pagination

With the default `loadMore="scroll"`, the component creates a load-more sentinel at the end of the scrollable list. `useLoadMoreSentinel` receives:

- `hasMore`, gated by scroll mode.
- `isLoadingMore` to prevent duplicate requests while a page is in flight.
- `onLoadMore` as the host request callback.
- The current `dialogs.length` as the item count.
- The list scroll element as the observation root.

When the sentinel enters the scroll viewport, the host callback requests the next page. The list itself does not merge, deduplicate, or reorder results.

### Button Pagination

With `loadMore="button"`, the sentinel is not attached. When more dialogs exist and `onLoadMore` is provided, the component renders a Show more link-style button. The button receives the loading state from `isLoadingMore`, so the host can keep the control visibly busy while the next page is requested.

```mermaid
sequenceDiagram
    participant User
    participant History as Chat Mingo Chat History
    participant Host as Host Data Layer
    participant Service as Dialog Service
    User->>History: Scroll to list end or activate Show more
    History->>Host: onLoadMore()
    Host->>Service: Request next cursor page
    Service-->>Host: Return dialogs and pagination state
    Host-->>History: Update dialogs, hasMore, and isLoadingMore
    History-->>User: Render appended history rows or completion state
```

## Scroll and Layout Behavior

The loaded list uses a flex column with a constrained, independently scrollable region. `useScrollFade` tracks whether content is available above or below the viewport and supplies those states to `edgeFadeMask`.

The mask uses `CHAT_LIST_FADE_PX` for the top and bottom fade lengths. Scroll events call the hook's `update` function, and the shared hook also accounts for resize and content changes. This provides a visual indication that the history continues beyond the current viewport without adding a second scrollbar or overlay control.

The component uses a fixed row height, grouped bordered boxes, and a fixed trailing action or avatar cell. These constraints keep loading rows, loaded rows, and action states visually stable.

## Data and Control Flow

The host owns the lifecycle of dialogs. A typical flow is:

1. The host obtains a page of `DialogItem` values from its dialog history transport.
2. The host passes the page to Chat Mingo Chat History in newest-first order.
3. The component groups the values using each dialog's timestamp.
4. The component renders rows and marks the active dialog.
5. A selection or action callback reports user intent to the host.
6. The host navigates, opens a modal, copies a link, compacts memory, or refetches data as appropriate.
7. The host updates the props after the operation or after another page arrives.

```mermaid
flowchart TD
    Fetch["Host Fetches Dialog Page"] --> Props["Pass Dialogs and State"]
    Props --> Normalize["Read Timestamp and Dialog Fields"]
    Normalize --> Sections["Build Today, Yesterday, Older Groups"]
    Sections --> Render["Render History Rows"]
    Render --> UserAction{"User Action"}
    UserAction -->|"Select"| Open["Host Opens Dialog"]
    UserAction -->|"Rename or Archive"| Modal["Host Opens Confirmation Modal"]
    UserAction -->|"Copy Link"| Link["Host Builds and Copies Link"]
    UserAction -->|"Compact Memory"| Compact["Host Starts Compaction"]
    UserAction -->|"Load More"| Fetch
    Open --> Refresh["Host Updates Active State"]
    Modal --> Refresh
    Link --> Refresh
    Compact --> Refresh
```

## Dependencies and Collaboration

The module collaborates with the following OpenFrame Frontend Core areas:

- **Chat Dialog Menu Items**: builds the enabled row-action menu from supplied callbacks.
- **Chat List Empty State**: provides the no-search-results presentation.
- **Mingo Chat Day Groups**: supplies dialog timestamp extraction used for grouping.
- **Mingo Chat List Shared**: supplies the load-more sentinel hook.
- **Loading Scope and Loading Region**: coordinate parent-driven loading and accessible loading announcements.
- **Unified Skeleton**: supplies title and group-label placeholders.
- **Scroll Fade and Edge Fade Mask**: provide scroll-position affordances.
- **Actions Menu, Button, and Square Avatar**: provide the interactive and identity primitives used by rows.
- **Dialog Item Types**: define the dialog shape consumed by the component.

The module is a consumer of the `@flamingo-stack/openframe-frontend-core` artifact. It does not publish an independent runtime service or data API. Runtime dialog retrieval and mutation behavior are supplied by the surrounding application and the broader chat engine, transport, and Mingo history integrations.

## Accessibility and Interaction Notes

The implementation includes several accessibility-oriented behaviors:

- Loaded rows expose button-like keyboard interaction through `role="button"` and `tabIndex`.
- Enter and Space activate selection.
- Loading rows are marked `aria-hidden` and are not focusable.
- The action trigger has the accessible label `Chat actions`.
- The loading region announces `Loading conversations`.
- The active row is visually distinguished without removing the standard selection callback.
- Dialog titles are available through the title attribute when truncated.
- The owner avatar receives an owner-derived alternative text or fallback.

The component does not add a separate ARIA selected state to the active row. Integrations that need semantic selection state beyond the visual treatment should provide it in the surrounding navigation context.

## State Matrix

| State | Dialog rows | Empty state | Pagination control | Loading region |
| --- | --- | --- | --- | --- |
| Initial loading | Skeleton rows | No | No | Yes |
| Loaded with dialogs | Grouped rows | No | Sentinel or Show more when applicable | No |
| Loaded with no search matches | No | No Chats Found | No | No |
| Loaded with no search and no dialogs | No | Not selected by this component | No | No |
| Loading next page | Existing rows | No | Existing control can show busy state | No |
| No more pages | Existing rows | No | No | No |

## Integration Guidance

Hosts integrating Chat Mingo Chat History should:

1. Keep `dialogs` sorted newest-first before passing them to the component.
2. Keep search server-side and pass the current term through `searchQuery`.
3. Preserve stable dialog identifiers so active state and row keys remain correct.
4. Pass the host's actual page size through `pageSize` when it differs from 20.
5. Use `isLoadingMore` to suppress duplicate pagination work and communicate button progress.
6. Supply only the callbacks for actions supported by the host so unavailable actions do not appear.
7. Handle archive, rename, copy-link, and compaction outcomes outside the list, then refresh or update the supplied dialog state.
8. Treat an empty, non-search result as a separate product state because this component intentionally does not render a generic empty history message.

## Non-Responsibilities and Boundaries

Chat Mingo Chat History should not be treated as a dialog store, API client, router, or mutation coordinator. In particular, it does not:

- Fetch or cache dialog pages.
- Interpret cursor tokens.
- Merge or deduplicate pages.
- Sort dialogs.
- Apply search filtering.
- Persist the selected dialog.
- Open rename or archive modals.
- Generate shareable URLs.
- Access the clipboard.
- Execute context compaction.
- Decide whether a dialog belongs to a user or another owner.

Keeping these boundaries explicit makes the component reusable across the main Mingo panel, archive-like surfaces, and hosts with different transports or routing policies.

## Operational Considerations

The most important integration invariants are ordering, identity, and loading consistency. Incorrect ordering produces misleading date sections, unstable identifiers can cause active-row or React-key errors, and a mismatched `pageSize` can make the skeleton visibly diverge from the loaded page.

For pagination, the host should make `onLoadMore` idempotent or guard it with its request state. The component passes loading information to the sentinel and button, but the host remains responsible for request cancellation, cursor management, error handling, and retry behavior.

For row actions, callbacks should be stable where practical because they determine whether the row exposes its menu. A callback that is omitted intentionally removes that action from the menu, which is the supported capability mechanism.

## Summary

Chat Mingo Chat History is a focused history-list renderer for the Mingo chat experience. It transforms host-provided dialog records into a responsive, date-grouped, keyboard-accessible list while delegating data access and business operations to the host. Its primary design choices are a page-shaped skeleton, server-side search boundary, callback-gated actions, stable row layout, and interchangeable scroll or button pagination.
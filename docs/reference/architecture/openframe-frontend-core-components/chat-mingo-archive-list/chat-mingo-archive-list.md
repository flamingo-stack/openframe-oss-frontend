# Chat Mingo Archive List

The Chat Mingo Archive List module renders the archived-chat view for Mingo v2. It presents archived dialogs in a scrollable list, exposes dialog selection to the host application, displays relative activity times and owner avatars, and loads additional archive pages when the user approaches the end of the list.

The implementation is supplied by the OpenFrame OSS Library and consumed by this repository's web application. The source file is [`mingo-archive-list.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/mingo-archive-list.tsx).

## Responsibilities

Chat Mingo Archive List has four primary responsibilities:

- Render the archive heading and list container.
- Represent each archived dialog as a selectable chat-list row.
- Provide loading and empty states that match the surrounding chat navigation experience.
- Trigger pagination through an intersection observer when more dialogs are available.

It is a presentational component. It does not fetch dialogs, mutate archive state, or navigate on its own. The parent supplies dialog data and receives the selected dialog identifier through callbacks.

## Architecture Overview

The component sits between the application-owned archive state and shared OpenFrame chat primitives. Date formatting, loading coordination, row presentation, avatars, empty-state messaging, and archive iconography are delegated to existing library utilities and components.

```mermaid
flowchart TD
    ParentState["Archive State Owner"] -->|"dialogs and paging props"| ArchiveList["MingoArchiveList"]
    ArchiveList -->|"renders"| ChatRows["ChatListItem Rows"]
    ArchiveList -->|"renders"| LoadingPage["ChatListItemLoadingPage"]
    ArchiveList -->|"renders"| EmptyState["ChatListEmptyState"]
    ArchiveList -->|"formats timestamps"| RelativeTime["formatRelativeTime"]
    ArchiveList -->|"renders owner identity"| Avatar["SquareAvatar"]
    ArchiveList -->|"renders archive glyph"| ArchiveIcon["BoxArchiveIcon"]
    ArchiveList -->|"notifies selection"| ParentState
    ArchiveList -->|"requests another page"| ParentState
```

### Library Ownership

The component and its direct dependencies come from the `@flamingo-stack/openframe-frontend-core` artifact in the OpenFrame OSS Library. This repository's application supplies the runtime data and callbacks.

| Concern | Library component or utility | Role |
| --- | --- | --- |
| Archive list | `MingoArchiveList` | Coordinates archive rendering and pagination observation. |
| Dialog row | `ChatListItem` | Displays one archived chat and handles row interaction. |
| Loading state | `ChatListItemLoadingPage` | Draws a page-sized collection of row skeletons. |
| Empty state | `ChatListEmptyState` | Explains that no archived chats are available. |
| Timestamp | `formatRelativeTime` | Converts a dialog timestamp into relative text. |
| Owner identity | `SquareAvatar` | Displays the owner's avatar or name fallback. |
| Archive icon | `BoxArchiveIcon` | Identifies the empty archive state. |
| Loading coordination | `useLoadingScope` | Allows an enclosing loading scope to control the list's loading presentation. |

## Public API

### `MingoArchiveListProps`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `dialogs` | `ReadonlyArray<DialogItem>` | Required | Archived dialog records to render. |
| `onSelectDialog` | `(id: string) => void` | `undefined` | Called when a user selects a dialog row. |
| `isLoading` | `boolean` | `false` | Indicates that the first page is loading. It produces skeleton rows only when no dialogs are currently available. |
| `pageSize` | `number` | `CHAT_HISTORY_PAGE_SIZE` | Number of loading rows drawn for the first-page loading state. |
| `hasMore` | `boolean` | `false` | Indicates that another archive page can be requested. |
| `isLoadingMore` | `boolean` | `false` | Prevents duplicate load-more requests while a pagination request is active. |
| `onLoadMore` | `() => void` | `undefined` | Called when the pagination sentinel enters the observer's preload area. |

The component also consumes `DialogItem` from the chat component types. The visible fields used by the implementation are the dialog identifier, title, timestamp, and optional owner name and avatar URL.

## Rendering States

The list has three mutually exclusive main content states. The `loading` value is true when either the surrounding loading scope is active or the first page is explicitly loading while no dialogs have been received.

```mermaid
stateDiagram-v2
    [*] --> Loading
    Loading --> DialogRows: "loading is false and dialogs exist"
    Loading --> EmptyArchive: "loading is false and dialogs are empty"
    DialogRows --> DialogRows: "additional page is requested"
    DialogRows --> EmptyArchive: "archive becomes empty"
    EmptyArchive --> Loading: "first page request starts"
    EmptyArchive --> DialogRows: "dialogs arrive"
```

### Loading State

When loading is active, the component renders `ChatListItemLoadingPage` with `pageSize` rows. This keeps the loading placeholder aligned with the expected archive page size.

A non-empty dialog list takes precedence over the explicit first-page loading flag because the first-page condition is gated by `dialogs.length === 0`. As a result, existing rows remain visible while a later refresh or pagination operation is represented by the parent state.

### Populated State

Each dialog becomes a `ChatListItem` with these display rules:

- The React key is the dialog's `id`.
- The title is the dialog title, or `Untitled Chat` when no title is present.
- Clicking a row invokes `onSelectDialog` with the dialog identifier when the callback is supplied.
- A timestamp is shown only when the dialog has a timestamp, and it is formatted with `formatRelativeTime`.
- An owner avatar is shown only when the owner has a name or avatar URL.
- The avatar uses a 24-pixel round presentation and falls back to the owner's name when an image is unavailable.

A one-pixel, visually hidden-from-accessibility pagination sentinel is appended after the rows when `hasMore` is true.

### Empty State

When loading is inactive and there are no dialogs, the component renders an archive-specific empty state:

- Title: `No Archived Chats`
- Description: `Archived Mingo sessions will show here`
- Icon: `BoxArchiveIcon` at 24 pixels

The empty state is not interactive and does not create a pagination observer because the sentinel is only mounted with populated rows.

## Data Flow

The parent owns the archive collection and pagination lifecycle. Chat Mingo Archive List derives presentation state from the supplied props and sends user actions back through callbacks.

```mermaid
sequenceDiagram
    participant Parent as "Archive State Owner"
    participant List as "MingoArchiveList"
    participant Observer as "IntersectionObserver"
    participant User as "User"

    Parent->>List: "Provide dialogs and loading flags"
    List->>List: "Resolve loading scope and render state"
    List-->>User: "Show skeletons, rows, or empty archive"
    User->>List: "Select archived dialog"
    List->>Parent: "onSelectDialog(dialog.id)"
    Observer->>List: "Sentinel enters preload area"
    List->>Parent: "onLoadMore() when not loading more"
    Parent->>List: "Append the next dialog page"
```

## Pagination Behavior

Pagination is implemented with a browser `IntersectionObserver` rather than a scroll event handler.

1. The component keeps a ref to the pagination sentinel.
2. An observer is created only when the sentinel exists, `hasMore` is true, and `IntersectionObserver` is available.
3. The observer watches the sentinel with a `rootMargin` of `120px` and a `threshold` of `0.1`.
4. When the sentinel intersects, the component checks the latest `isLoadingMore` value.
5. If another page is not already loading, it invokes the latest `onLoadMore` callback.
6. The observer is disconnected during cleanup.

The callback and loading flag are copied into refs in an effect. This lets the observer callback use current values without requiring the observer to be recreated for every callback identity change. The observer effect is rerun when `hasMore`, the dialog count, or `isLoadingMore` changes.

```mermaid
flowchart TD
    Render["Render populated archive"] --> HasMore{{"More dialogs?"}}
    HasMore -->|"No"| NoObserver["Do not mount sentinel observer"]
    HasMore -->|"Yes"| MountSentinel["Mount one-pixel sentinel"]
    MountSentinel --> Supported{{"IntersectionObserver available?"}}
    Supported -->|"No"| BrowserFallback["No automatic load-more request"]
    Supported -->|"Yes"| Observe["Observe sentinel with 120px root margin"]
    Observe --> Intersects{{"Sentinel intersects?"}}
    Intersects -->|"No"| Observe
    Intersects -->|"Yes"| Busy{{"isLoadingMore?"}}
    Busy -->|"Yes"| Observe
    Busy -->|"No"| Request["Invoke onLoadMore"]
    Request --> Parent["Parent fetches and appends a page"]
    Parent --> Render
```

### Pagination Constraints

- `onLoadMore` is optional, so intersection alone does not fail if no handler is provided.
- `isLoadingMore` is the duplicate-request guard.
- The observer is not installed for an empty archive because the sentinel is not rendered in that state.
- Environments without `IntersectionObserver` do not receive automatic pagination from this component.
- The parent must update `dialogs` and eventually `hasMore` after handling a request.

## Layout and Accessibility

The root element is a `section` with the accessible label `Archived chats`. It is a flexible column layout with a fixed archive heading and a separately scrollable list region.

The list region uses contained vertical overscroll behavior and reserves bottom spacing for the surrounding chat layout. The archive heading remains outside the scrolling area, so it stays visible while rows scroll.

The pagination sentinel is marked `aria-hidden` because it is an implementation detail rather than meaningful content. Dialog rows inherit their interaction and accessibility behavior from `ChatListItem`; the archive component supplies the row title and click handler but does not add a second interaction layer.

## Integration Guidance

A host integration should:

1. Fetch or subscribe to archived dialogs outside this component.
2. Pass a stable dialog identifier and the display fields expected by `DialogItem`.
3. Implement `onSelectDialog` to open or hydrate the selected chat.
4. Set `isLoading` while the initial archive page is unavailable.
5. Set `hasMore` from the server's pagination result.
6. Set `isLoadingMore` around subsequent-page requests.
7. Append or replace `dialogs` in response to the request and turn off `hasMore` when the archive is exhausted.

The component does not define a network protocol, cache, persistence layer, or error UI. Those concerns belong to the archive state owner and the chat history or transport layer that supplies it.

## Failure And Edge Cases

- **Missing title:** The row displays `Untitled Chat`.
- **Missing timestamp:** No relative-time label is rendered.
- **Incomplete owner:** No avatar is rendered when both owner name and avatar URL are absent.
- **Avatar without image:** The owner's name is used as the avatar fallback and accessible text when available.
- **Missing selection handler:** Rows remain rendered, but selecting one has no host callback effect.
- **Missing pagination handler:** The observer may detect the sentinel, but no request is made because the callback is optional.
- **Loading with existing dialogs:** Existing rows remain visible instead of being replaced by first-page skeletons.
- **Unsupported browser observer:** The archive remains usable, but automatic load-more behavior is unavailable.

## Related Runtime Concepts

The module is part of the broader Mingo chat surface. The surrounding chat history, shared chat-list primitives, dialog transport, and archive or unarchive actions are separate concerns. They should remain responsible for data retrieval, lifecycle mutations, and navigation, while Chat Mingo Archive List remains focused on archive-list presentation and pagination signaling.

For the complete implementation and import context, refer to the verified OpenFrame OSS Library source file linked above.

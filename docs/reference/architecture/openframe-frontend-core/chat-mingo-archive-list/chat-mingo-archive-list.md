# Chat Mingo Archive List

The Chat Mingo Archive List module provides the archived-session view for Mingo v2 chat. It is implemented in the shared OpenFrame Frontend Core library and consumed by this repository's web application. The module renders archived dialogs, loading placeholders, relative activity times, owner avatars, an empty state, and an intersection-based pagination trigger.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact at the pinned package source recorded for this application. The verified implementation source is [`mingo-archive-list.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/mingo-archive-list.tsx).

## Purpose And Scope

Chat Mingo Archive List is a presentational and interaction component for the archive surface of the Mingo chat experience. It accepts a list of dialog records and delegates selection and pagination decisions to its parent rather than fetching data itself.

Its responsibilities are to:

- Label the surface as **Archived Chats** for both visual users and assistive technology.
- Render one navigable chat row per archived dialog.
- Provide a stable title fallback when a dialog has no title.
- Show the dialog's relative activity time when a timestamp is available.
- Show the dialog owner's avatar when owner identity data is usable.
- Render a page-sized loading skeleton for the initial load.
- Render a reusable empty state when loading has completed without dialogs.
- Request another page when the bottom sentinel approaches the viewport.
- Avoid duplicate load-more requests while a page request is already active.

It does not own dialog retrieval, dialog mutation, archive and unarchive operations, route construction, or chat-message rendering.

## Architecture Overview

The module sits between the application's Mingo archive state and shared chat presentation primitives from OpenFrame Frontend Core.

```mermaid
flowchart TD
    Parent["Mingo archive container"] -->|"dialogs and state"| Archive["MingoArchiveList"]
    Parent -->|"onSelectDialog"| Archive
    Parent -->|"onLoadMore"| Archive
    Archive --> Rows["ChatListItem"]
    Archive --> Loading["ChatListItemLoadingPage"]
    Archive --> Empty["ChatListEmptyState"]
    Archive --> Avatar["SquareAvatar"]
    Archive --> Time["formatRelativeTime"]
    Archive --> Icon["BoxArchiveIcon"]
    Archive --> Observer["IntersectionObserver"]
```

The component is part of the `openframe-oss-lib` repository, under `openframe-frontend-core/src/components/chat`. This repository consumes the resulting frontend package; therefore, changes to the component's implementation are library changes even when the behavior is exercised by this application's web surface.

## Core Components

### MingoArchiveList

`MingoArchiveList` is the exported React client component. It receives immutable dialog data and optional callbacks, computes the visible state, and renders the archive section.

The component uses a client boundary because it relies on React effects, refs, and the browser's `IntersectionObserver` API.

### MingoArchiveListProps

`MingoArchiveListProps` defines the component's integration contract:

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `dialogs` | `ReadonlyArray<DialogItem>` | Required | Archived dialogs to display. |
| `onSelectDialog` | `(id: string) => void` | Optional | Called when a dialog row is selected. |
| `isLoading` | `boolean` | `false` | Indicates that the first page is loading. |
| `pageSize` | `number` | `CHAT_HISTORY_PAGE_SIZE` | Number of skeleton rows shown during the initial loading state. |
| `hasMore` | `boolean` | `false` | Indicates that another archive page is available. |
| `isLoadingMore` | `boolean` | `false` | Prevents another pagination request while a page is being loaded. |
| `onLoadMore` | `() => void` | Optional | Called when the pagination sentinel becomes visible. |

`DialogItem` is imported from the shared chat component types. The implementation reads these dialog fields:

- `id`, used as the React row key and selection identifier.
- `title`, displayed with the `Untitled Chat` fallback.
- `timestamp`, formatted as relative time when present.
- `owner.name`, used for accessible avatar text, fallback content, and the tooltip title.
- `owner.avatarUrl`, used as the avatar image source when present.

## Rendering States

The list uses one effective loading switch:

```text
loading = useLoadingScope() || (isLoading && dialogs.length === 0)
```

This means a surrounding loading scope can force the skeleton, while an explicit first-page load only shows skeleton rows when no dialogs have arrived yet. Existing dialogs remain visible while a later page is loading.

```mermaid
flowchart TD
    Start["Render archive"] --> Scope["Loading scope active?"]
    Scope -->|"Yes"| Skeleton["Render page-sized skeleton"]
    Scope -->|"No"| First["isLoading and no dialogs?"]
    First -->|"Yes"| Skeleton
    First -->|"No"| HasDialogs["dialogs length greater than zero?"]
    HasDialogs -->|"Yes"| DialogRows["Render archived dialog rows"]
    HasDialogs -->|"No"| EmptyState["Render No Archived Chats"]
    DialogRows --> More["hasMore?"]
    More -->|"Yes"| Sentinel["Render pagination sentinel"]
    More -->|"No"| Complete["Archive list complete"]
```

### Initial Loading

When `loading` is true, the component renders `ChatListItemLoadingPage` with `count={pageSize}` and `trailing`. No dialog rows or empty state are rendered in this branch.

The default skeleton count comes from `CHAT_HISTORY_PAGE_SIZE`, imported from the shared Mingo chat history module. Consumers can override it through `pageSize` when the archive surface uses a different page size.

### Loaded Dialogs

When dialogs are available, each item becomes a `ChatListItem` with:

- A stable `key` based on `dialog.id`.
- A title from `dialog.title`, or `Untitled Chat` when the title is empty.
- An optional click handler that calls `onSelectDialog(dialog.id)`.
- A trailing region containing relative time and, when possible, a 24-pixel round owner avatar.

The optional callback is guarded, so a row remains renderable when a parent does not provide selection behavior.

### Empty Archive

When loading is false and the dialog array is empty, the component renders `ChatListEmptyState` with the archive icon, the title `No Archived Chats`, and the description `Archived Mingo sessions will show here`.

This empty state represents a successfully loaded archive with no rows. It is distinct from the initial loading skeleton.

## Dialog Row Presentation

The row presentation intentionally derives display details at render time:

1. The title is normalized with a local fallback rather than exposing a blank row label.
2. The timestamp is passed to `formatRelativeTime`, keeping date wording consistent with the shared library.
3. The owner avatar is rendered only if the owner has a name or avatar URL.
4. The avatar uses the owner's name as the image alternative text, fallback content, and title when available.
5. A missing avatar URL does not prevent a name-based fallback avatar from appearing.

```mermaid
flowchart LR
    Dialog["DialogItem"] --> Title["Title or Untitled Chat"]
    Dialog --> Timestamp["Timestamp"]
    Timestamp --> Relative["formatRelativeTime"]
    Dialog --> Owner["Owner identity"]
    Owner --> AvatarCheck{{"Name or avatar URL?"}}
    AvatarCheck -->|"Yes"| Avatar["Round SquareAvatar"]
    AvatarCheck -->|"No"| NoAvatar["No avatar"]
    Title --> Row["ChatListItem"]
    Relative --> Row
    Avatar --> Row
    NoAvatar --> Row
```

## Pagination Behavior

Pagination is driven by a one-pixel sentinel rendered after the final dialog when `hasMore` is true. A browser `IntersectionObserver` watches that sentinel with a `120px` root margin and a `0.1` threshold. The margin allows loading to begin shortly before the user reaches the end of the scroll region.

The observer invokes `onLoadMore` only when both conditions are true:

- The sentinel is intersecting.
- `isLoadingMoreRef.current` is false.

The latest `onLoadMore` callback and loading flag are stored in refs. This lets the observer callback use current values without recreating the observer for every callback identity change.

```mermaid
sequenceDiagram
    participant User as User
    participant List as MingoArchiveList
    participant Observer as IntersectionObserver
    participant Parent as Archive container
    participant Data as Archive data source

    List->>Observer: Observe bottom sentinel
    User->>List: Scroll archive
    Observer-->>List: Sentinel is intersecting
    List->>List: Check current isLoadingMore flag
    alt Page request is idle
        List->>Parent: Call onLoadMore
        Parent->>Data: Request next page
        Data-->>Parent: Return next dialogs and pagination state
        Parent-->>List: Update dialogs and hasMore
        List->>Observer: Continue observing updated sentinel
    else Page request is active
        List->>List: Ignore duplicate trigger
    end
```

### Observer Lifecycle

The effect exits without creating an observer when any of these conditions applies:

- The sentinel is not mounted.
- `hasMore` is false.
- `IntersectionObserver` is unavailable in the current environment.

The effect observes the sentinel and disconnects the observer during cleanup. Its dependencies include `hasMore`, the dialog count, and `isLoadingMore`, so the observation is refreshed when the list grows or pagination state changes.

The `IntersectionObserver` availability check also makes the component safe in environments such as server rendering and test runners that do not provide the browser API.

## Component Interaction And Data Flow

```mermaid
flowchart TD
    State["Archive state"] --> Props["MingoArchiveListProps"]
    Props --> LoadingDecision["Loading decision"]
    Props --> DialogMapping["Dialog mapping"]
    Props --> PageDecision["Pagination decision"]
    LoadingDecision --> SkeletonRows["Loading rows"]
    DialogMapping --> ChatRows["ChatListItem rows"]
    ChatRows --> Select["onSelectDialog dialog id"]
    PageDecision --> SentinelNode["Sentinel node"]
    SentinelNode --> LoadMore["onLoadMore"]
    LoadMore --> State
```

The data flow is intentionally unidirectional:

1. The parent obtains or maintains archive state.
2. The parent passes the current page and state flags to `MingoArchiveList`.
3. The component turns those values into rows, skeletons, or an empty state.
4. User selection flows upward through `onSelectDialog`.
5. Pagination demand flows upward through `onLoadMore`.
6. The parent updates props after the data operation completes.

## Layout And Accessibility

The outer element is a semantic `section` with `aria-label="Archived chats"`. The section uses a flexible column layout so it can occupy the available chat-column height. The inner list is vertically scrollable and uses contained overscroll behavior to prevent archive scrolling from unintentionally propagating to surrounding surfaces.

The archive heading is visually rendered as `Archived Chats`. Rows are supplied by the shared `ChatListItem` primitive, which owns the row-level interaction styling and semantics. The pagination sentinel is marked `aria-hidden` because it is an implementation detail rather than user-facing content.

Owner identity is represented through `SquareAvatar` with a round variant. When an owner name exists, it is reused as accessible and fallback text; when only an avatar URL exists, the image remains available without inventing a name.

## Dependency Relationships

| Dependency | Role in Chat Mingo Archive List |
| --- | --- |
| `DialogItem` | Defines the dialog data shape consumed by the component. |
| `CHAT_HISTORY_PAGE_SIZE` | Supplies the default number of initial loading rows. |
| `formatRelativeTime` | Converts dialog timestamps into user-facing relative time. |
| `ChatListItem` | Renders each selectable archived-chat row. |
| `ChatListItemLoadingPage` | Renders the initial page skeleton. |
| `ChatListEmptyState` | Renders the no-results archive state. |
| `SquareAvatar` | Presents optional dialog-owner identity. |
| `BoxArchiveIcon` | Provides the empty-state archive visual. |
| `useLoadingScope` | Allows an enclosing loading scope to control the list's loading presentation. |
| `IntersectionObserver` | Detects when another archive page should be requested. |

These dependencies are imported from the shared OpenFrame Frontend Core library. The frontend application consumes that library through the pinned `@flamingo-stack/openframe-frontend-core` package; the module does not publish a separate application-level API.

## Integration Guidance

A parent integrating this component should:

1. Supply the current archived `DialogItem` page through `dialogs`.
2. Set `isLoading` while the first page is being retrieved.
3. Keep `dialogs` empty during the initial request if the skeleton should be shown.
4. Set `hasMore` from the pagination response.
5. Set `isLoadingMore` before beginning a subsequent-page request and clear it when the request settles.
6. Implement `onLoadMore` as an idempotent page request or guard it in the parent as an additional protection.
7. Implement `onSelectDialog` to open or focus the selected chat dialog.
8. Preserve stable dialog identifiers because they are used as row keys and selection IDs.

A typical state transition is:

```mermaid
stateDiagram-v2
    [*] --> Initial
    Initial --> LoadingFirstPage: isLoading
    LoadingFirstPage --> Empty: no dialogs and no more rows
    LoadingFirstPage --> ShowingRows: dialogs received
    ShowingRows --> LoadingNextPage: sentinel intersects and hasMore
    LoadingNextPage --> ShowingRows: next page received
    ShowingRows --> Complete: hasMore becomes false
    Empty --> LoadingFirstPage: archive reload requested
    Complete --> LoadingFirstPage: archive reload requested
```

## Failure And Edge Conditions

- **No browser observer:** The list still renders its current dialogs, but automatic pagination does not run when `IntersectionObserver` is unavailable.
- **Missing selection callback:** Rows render normally, but selecting a row has no parent callback to invoke.
- **Missing pagination callback:** The sentinel can be observed, but no request is made because `onLoadMore` is optional.
- **Empty title:** The row displays `Untitled Chat`.
- **Missing timestamp:** The relative-time label is omitted.
- **Incomplete owner:** The avatar is omitted when both owner name and avatar URL are absent.
- **Avatar without name:** The image source is used, while name-derived alternative text and fallback text remain unavailable.
- **Zero or unusual page size:** The supplied `pageSize` controls the skeleton count; validation is not performed in this component.
- **Repeated observer notifications:** The current loading-more ref prevents duplicate callbacks while a page request is active.

## Maintenance Notes

The module is intentionally thin. Data fetching and archive policy belong to the consuming application or a higher-level chat history module, while this component concentrates on rendering and viewport-driven intent. When modifying it, preserve the distinction between initial loading and incremental loading: replacing existing rows with skeletons during pagination would interrupt the user's current archive context.

When changing the row shape, update the `DialogItem` contract and the parent that supplies archive data together. When changing pagination behavior, verify both the observer cleanup path and the `isLoadingMore` guard. When changing visible labels, update accessibility expectations and empty-state coverage alongside the visual change.

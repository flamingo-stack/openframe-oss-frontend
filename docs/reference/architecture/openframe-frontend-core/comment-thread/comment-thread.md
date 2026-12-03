# Comment Thread

The Comment Thread module provides the shared presentation and interaction layer for threaded comments in OpenFrame. It renders root comments, one level of replies, reply composers, optional badges and surface-specific actions, deletion affordances, empty states, and loading skeletons. The module is implemented in the shared `@flamingo-stack/openframe-frontend-core` artifact and consumed by applications through the exported React components and types.

Source implementation: [comment-thread.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/comment-thread.tsx)

## Purpose And Scope

Comment Thread standardizes the behavior of comment surfaces that need the same interaction model without embedding domain-specific rules. A host supplies comment data and callbacks; the module owns layout, reply visibility, loading behavior, and the rule that a failed reply submission keeps the draft visible.

The module supports:

- Root comments with a single, non-recursive reply level.
- Optional reply and delete operations supplied by the host.
- Surface-owned root badges and actions, such as status or decision controls.
- Vendor- or commenter-led comment headers.
- Optional title rows for comment surfaces whose comments have titles.
- Collapsible comment blocks with summaries and automatic reopening for new activity.
- Loading skeletons that preserve the shape of the eventual interactive surface.
- Empty-state rendering when no comments are available.

It does not fetch comments, decide permissions, persist mutations, define domain vocabularies, or determine which actions are valid. Those responsibilities remain with the consuming surface.

## Architecture Overview

Comment Thread is a small composition layer around `CommentCard`, `CommentComposer`, loading primitives, and the shared `Button` component.

```mermaid
flowchart TD
    Host["Domain Surface"] --> Block["CommentsBlock"]
    Block --> Thread["CommentThread"]
    Block --> RootComposer["Root Composer"]
    Thread --> Row["Comment Thread Row"]
    Row --> Card["CommentCard"]
    Row --> ReplyComposer["CommentComposer"]
    Row --> ReplyCards["Reply CommentCards"]
    Thread --> Loading["Loading Scope"]
    Loading --> Skeleton["Comment Thread Skeleton"]
    Skeleton --> LoadingCard["Loading CommentCard"]
    Row --> Actions["Host Badges And Actions"]
```

### Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `CommentThread` | Chooses loading, empty, or loaded rendering and maps root comments into rows. |
| `CommentThreadRow` | Owns reply open state for one root and composes its root card, replies, and reply composer. |
| `CommentThreadSkeleton` | Draws representative loading rows and preserves relevant affordance slots. |
| `CommentsBlock` | Provides the collapsible section shell, summary header, and optional root composer. |
| `CommentsBlockHeader` | Renders the loading form of a block header with a real title and summary skeleton. |
| `CommentCard` | Presents an individual root or reply comment and its card-level controls. |
| `CommentComposer` | Collects and submits reply text. |
| `LoadingItems`, `TextLineSkeleton`, and `useLoadingScope` | Coordinate loading-state rendering. |

## Module Boundaries And Dependencies

The module is part of the `openframe-frontend-core` package, which this frontend consumes at the pinned package URL recorded by the repository ecosystem: `@flamingo-stack/openframe-frontend-core@0.0.977`.

```mermaid
flowchart LR
    App["OpenFrame Frontend App"] --> Core["openframe-frontend-core"]
    Core --> CommentThread["Comment Thread"]
    CommentThread --> CommentCard["CommentCard"]
    CommentThread --> CommentComposer["CommentComposer"]
    CommentThread --> LoadingScope["Loading Scope"]
    CommentThread --> Button["Shared Button"]
    CommentThread --> Icons["ChevronDown Icon"]
```

The implementation imports the following local or package-level building blocks:

- `CommentCard` and `CommentCardComment` provide comment presentation and card-level delete behavior.
- `CommentComposer` provides editable reply input, cancellation, pending state, and submit-result handling.
- `TextLineSkeleton`, `LoadingItems`, `LOADING_NOOP`, and `useLoadingScope` provide loading coordination.
- `Button` supplies reply and collapsible-header controls.
- `ChevronDown` supplies the expandable-section indicator.

## Data Model

`ThreadComment` extends the card comment model with an optional `replies` collection. Replies are deliberately typed as `CommentCardComment[]`, rather than as `ThreadComment[]`, which prevents deeper nesting in the public model.

```tsx
export interface ThreadComment extends CommentCardComment {
  replies?: CommentCardComment[];
}
```

A root comment may therefore carry its own display fields plus a list of direct replies. The component uses `comment.id` as the React key for roots and `reply.id` as the key for replies. Missing replies are normalized to an empty list with `comment.replies ?? []`.

## Public API

### `CommentThreadProps`

| Prop | Type | Behavior |
| --- | --- | --- |
| `comments` | `ThreadComment[]` | Root comments to display. Required. |
| `emptyLabel` | `ReactNode` | Displayed when `comments` is empty. If omitted, the component renders nothing. |
| `onReply` | `(parentId, body) => Promise<boolean \| void> \| boolean \| void` | Enables root reply controls and receives the root ID and submitted body. |
| `onDelete` | `(commentId) => Promise<unknown> \| void` | Enables delete callbacks for roots and replies. Card-level permissions still control visibility. |
| `renderBadges` | `(comment) => ReactNode` | Adds host-owned badges to a root footer. |
| `renderActions` | `(comment) => ReactNode` | Adds host-owned actions after the Reply button. |
| `replyPlaceholder` | `string` | Reply input placeholder. Defaults to `Write a reply`. |
| `pending` | `boolean` | Disables Reply buttons and marks reply composers as pending. Defaults to `false`. |
| `leadWith` | `'vendor' \| 'commenter'` | Selects the lead identity for root cards. |
| `onViewProduct` | `(vendorSlug) => void` | Passed to root cards for vendor navigation. |
| `showTitle` | `boolean` | Controls title-row shape during loading. Defaults to `true`. |

The loaded root card always receives `fullBody`. Replies receive both `fullBody` and `compact`, making replies visually subordinate to roots while retaining their complete content.

### `CommentsBlockProps`

| Prop | Type | Behavior |
| --- | --- | --- |
| `title` | `string` | Header title, such as `Comments`. |
| `summary` | `string` | Compact readable summary shown after the title. |
| `defaultOpen` | `boolean` | Initial expanded state. Defaults to `false`. |
| `children` | `ReactNode` | Usually the `CommentThread`, plus any additional block content. |
| `composer` | `ReactNode` | Optional root composer rendered after expanded content. |

## Rendering States

`CommentThread` makes the rendering decision in a fixed order:

1. If `useLoadingScope()` is active, it renders `CommentThreadSkeleton`.
2. If loading is inactive and there are no comments, it renders `emptyLabel` when supplied.
3. Otherwise, it renders the root comment list.

```mermaid
flowchart TD
    Start["Render CommentThread"] --> Scope{{"Loading Scope Active?"}}
    Scope -->|"Yes"| Skeleton["Render Thread Skeleton"]
    Scope -->|"No"| Count{{"Comments Empty?"}}
    Count -->|"Yes"| Empty{{"Empty Label Provided?"}}
    Empty -->|"Yes"| EmptyText["Render Empty Label"]
    Empty -->|"No"| Nothing["Render Nothing"]
    Count -->|"No"| Loaded["Render Root Comment Rows"]
```

### Loaded State

Loaded roots are placed in a vertical list using the shared thread spacing class. Each row contains:

- A full root `CommentCard`.
- Optional badges.
- A reply count when at least one reply exists.
- A Reply button when `onReply` is supplied.
- Surface actions after Reply when `renderActions` returns content.
- An indented reply region when replies exist or the reply composer is open.

The reply region uses a left border and indentation. Reply cards do not render another reply control, so the thread remains single-level.

### Empty State

An empty thread renders a paragraph with secondary text styling only when `emptyLabel` is supplied. This lets hosts choose between an explicit message and no visual output without adding a second empty-state component.

### Loading State

The skeleton uses `COMMENT_THREAD_SKELETON_COUNT`, whose value is `3`, as a representative number of rows. It does not infer the count from the comments collection because comments are intentionally not read from a loading scope.

The skeleton preserves meaningful layout affordances:

- Root title-row shape follows `showTitle`.
- Reply buttons appear when `onReply` exists.
- Delete controls are represented by an inert loading callback when `onDelete` exists.
- A footer bar appears when root badges or actions are expected.
- The skeleton list is marked `aria-hidden="true"` and `inert`.

## Reply Submission Flow

Reply state is local to each root row. Clicking Reply toggles `replyOpen`; `pending` disables the toggle button while the host operation is pending. The composer submits against the current root ID.

```mermaid
sequenceDiagram
    participant User
    participant Row as Comment Thread Row
    participant Composer as Comment Composer
    participant Host as Host Surface

    User->>Row: Click Reply
    Row->>Composer: Open composer for root
    User->>Composer: Submit body
    Composer->>Row: Invoke onReply(rootId, body)
    Row->>Host: Await host mutation
    alt Host returns false
        Host-->>Row: Failure result
        Row-->>Composer: Keep draft and composer open
    else Host succeeds or returns void
        Host-->>Row: Success result
        Row-->>Composer: Close composer and clear submitted state
    end
```

The failure contract is important: resolving `false` prevents the row from closing the composer. Any other result, including `undefined`, is treated as success and closes the composer. This prevents failed posts from silently discarding typed content.

## Deletion Flow

Deletion is delegated completely to the host. When `onDelete` exists, the root and every reply receive `onDeleteComment`. The callback converts the card-provided ID into `void onDelete(id)`, so the thread does not impose an optimistic update, error presentation, or refresh strategy. `CommentCard` remains responsible for deciding whether its delete button is visible through its own permissions or `canDelete` data.

```mermaid
flowchart LR
    User["User Selects Delete"] --> Card["CommentCard"]
    Card --> Callback["onDeleteComment(commentId)"]
    Callback --> Host["Host onDelete"]
    Host --> Refresh["Host-Owned State Refresh"]
```

## Collapsible Comments Block

`CommentsBlock` is the section-level container around a thread. It keeps its own `open` state and renders the title and summary in a transparent button while loaded. The chevron rotates 180 degrees when expanded.

The initial state uses `defaultOpen`. If the host later changes `defaultOpen` to `true`, the block expands again. This supports new activity arriving after mount. A later collapse remains controlled by the reader because only a transition to `true` forces expansion.

When loading is active, the block keeps the real title and replaces the summary text with an inline skeleton. The header is non-interactive and hidden from assistive technology during this state; the child thread supplies its own skeleton.

```mermaid
stateDiagram-v2
    [*] --> Collapsed
    Collapsed --> Expanded: User opens block
    Expanded --> Collapsed: User closes block
    Collapsed --> Expanded: defaultOpen changes to true
    Expanded --> Expanded: New activity while already open
    Collapsed --> Loading: Loading scope active
    Expanded --> Loading: Loading scope active
    Loading --> Collapsed: Open state is false
    Loading --> Expanded: Open state is true
```

## Interaction And Accessibility Notes

- Reply and block-header controls are actual buttons with explicit `type="button"`.
- Reply controls are disabled while `pending` is true.
- Loading rows are inert and hidden from assistive technologies to avoid exposing placeholder content as real comments.
- The loading block header uses `tabIndex={-1}` and `aria-hidden` because it is a visual placeholder rather than an available control.
- The loaded block header includes a chevron whose rotation communicates expanded state visually.
- Root and reply cards use stable IDs as keys, which helps preserve row identity during updates.
- The single-level model avoids ambiguous keyboard and visual nesting caused by recursively nested reply composers.

## Data And Interaction Flow

The host owns data and mutation effects, while Comment Thread owns presentation state. A typical composition places a root composer after the thread inside `CommentsBlock`.

```mermaid
flowchart TD
    Query["Host Loads Comments"] --> Data["ThreadComment[]"]
    Data --> Block["CommentsBlock"]
    Block --> Thread["CommentThread"]
    Thread --> Root["Root Cards"]
    Root --> Replies["Direct Reply Cards"]
    Root --> ReplyInput["Inline Reply Composer"]
    ReplyInput --> ReplyMutation["Host Reply Mutation"]
    ReplyMutation --> Data
    Root --> DeleteMutation["Host Delete Mutation"]
    DeleteMutation --> Data
    Root --> SurfaceAction["Host Root Action"]
    SurfaceAction --> Data
```

## Integration Guidance

Use Comment Thread when multiple surfaces need consistent threaded-comment behavior. Pass domain-specific behavior through props instead of forking the component:

- Supply `renderBadges` for root metadata that belongs to the host surface.
- Supply `renderActions` for state transitions or decision controls owned by the host.
- Supply `onReply` only when replies are permitted; omitting it produces a read-only thread.
- Supply `onDelete` when the host can delete comments; card-level permissions remain authoritative.
- Set `leadWith="vendor"` for vendor-oriented roots and `leadWith="commenter"` for general discussion.
- Set `showTitle={false}` for surfaces whose comments do not have title rows.
- Wrap the thread in `CommentsBlock` when the surface benefits from a summary and collapsible presentation.
- Return `false` from `onReply` for a rejected submission so the typed draft remains available to the user.

## Operational Considerations

Comment Thread has no direct network, storage, or subscription behavior. The consuming surface must provide:

- Initial comment retrieval and refresh behavior.
- Mutation calls for replies and deletion.
- Permission decisions and error handling.
- Optimistic updates, if desired.
- Summary calculation for `CommentsBlock`.
- Root-composer implementation, if the surface supports new top-level comments.

This separation keeps the shared artifact reusable across design-document discussions, decision logs, prompt-library threads, vendor reviews, and other comment surfaces without coupling it to a specific domain model.

## Source Reference

The complete implementation and inline behavioral documentation are maintained in the `openframe-oss-lib` repository at the source link above. This frontend uses the published `@flamingo-stack/openframe-frontend-core` artifact rather than defining a second local implementation.

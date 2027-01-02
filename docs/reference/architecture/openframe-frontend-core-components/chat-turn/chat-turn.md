# Chat Turn

The Chat Turn module provides a reusable, presentation-focused row for a speaker in a scripted conversation, demo card, or other chat-like surface. It combines an optional avatar, speaker name, optional metadata, optional timestamp, and message content into a consistent layout.

The module is implemented by the `ChatTurn` component in the OpenFrame Frontend Core library and is consumed at runtime by applications in OpenFrame OSS Frontend. Its source is available in the [OpenFrame Frontend Core `chat-turn.tsx` implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/chat-turn.tsx).

## Purpose and Scope

Chat Turn is deliberately narrower than a complete chat message system. It does not fetch conversations, interpret protocol events, manage streaming state, or choose an avatar. Instead, it supplies the shared visual contract for one turn after a caller has already assembled the speaker and message data.

The component supports two rendering modes:

- **Content mode:** Renders the supplied avatar, name, metadata, time, and message body.
- **Loading mode:** Renders a layout-matched skeleton when the surrounding loading scope or the component's explicit `loading` prop is active.

This separation allows cards, demos, and chat surfaces to provide their own content while preserving consistent alignment and loading behavior.

## Architecture Overview

```mermaid
flowchart LR
    Caller["Conversation or Card Caller"] --> Props["ChatTurnProps"]
    Props --> Scope["useLoadingScope"]
    Scope --> Decision{{"Loading?"}}
    Decision -->|"No"| Content["ChatTurn Content Layout"]
    Decision -->|"Yes"| Skeleton["ChatTurn Skeleton Layout"]
    Content --> Avatar["Optional Avatar"]
    Content --> Header["Name, Metadata, and Time"]
    Content --> Message["Message Content"]
    Skeleton --> SkeletonAvatar["Optional Avatar Skeleton"]
    Skeleton --> SkeletonHeader["Name, Metadata, and Time Skeletons"]
    Skeleton --> SkeletonMessage["Message Lines or Custom Body"]
```

The layout is shared through `TURN_ROW_CLASS` and `TURN_BODY_CLASS`. The same row and body geometry is used by the content and skeleton branches, preventing loading placeholders from changing the surrounding card dimensions when real content arrives.

## Core Components

### Chat Turn

`ChatTurn` is the public React component. It accepts speaker and content properties, determines whether the turn is loading, and selects either the real content layout or the internal skeleton layout.

The component's main responsibilities are:

1. Combine the explicit `loading` prop with the ambient loading scope.
2. Preserve the caller's avatar and child content without replacing or transforming them.
3. Render string children as a message paragraph with preserved line breaks.
4. Render non-string children as supplied, allowing rich message bodies and custom cards.
5. Keep the name and timestamp on one row while placing metadata below the name row.
6. Provide loading placeholders that match the selected name size and optional fields.

### Chat Turn Props

`ChatTurnProps` defines the public input contract.

| Prop | Type | Behavior |
| --- | --- | --- |
| `avatar` | `ReactNode` | Optional speaker image, agent mark, or custom visual. It is rendered at the size and shape selected by the caller. |
| `name` | `string` | Required speaker name. It occupies the flexible portion of the name row and truncates when necessary. |
| `meta` | `string` | Optional secondary line under the name, such as a role or organization. It is displayed as one truncated line. |
| `nameSize` | `'default' \| 'quiet'` | Controls name emphasis. `default` uses the primary body treatment; `quiet` uses a smaller, secondary treatment for dense cards. Defaults to `default`. |
| `time` | `string \| null` | Optional timestamp at the far end of the name row. A `null` value explicitly means there is no time. |
| `children` | `ReactNode` | Optional message body. Strings receive the component's message styling; nodes are rendered unchanged. |
| `className` | `string` | Optional classes merged with the root row classes through `cn`. |
| `loading` | `boolean` | Forces the loading layout outside a loading scope. It is combined with the ambient loading state. |
| `skeleton` | `Omit<ChatTurnSkeletonProps, 'nameSize' \| 'className'>` | Optional loading-layout overrides, including avatar size, avatar shape, line count, custom body, time, and metadata. |

`ChatTurnSkeletonProps` is an internal type. Callers configure it indirectly through the `skeleton` property on `ChatTurnProps`; the skeleton component itself is not exported as a public component.

## Content Rendering

When loading is false, the component produces a horizontal row with three conceptual regions:

1. **Avatar region:** Rendered only when `avatar` is truthy. The avatar is wrapped in a non-shrinking span so it does not collapse when the message text is long.
2. **Identity and message region:** A flexible column containing the name group and message body.
3. **Name group:** A name row containing the speaker name and optional time, followed by optional metadata.

```mermaid
flowchart TD
    Turn["Chat Turn"] --> Row["TURN_ROW_CLASS"]
    Row --> AvatarRegion["Optional Avatar Region"]
    Row --> Body["TURN_BODY_CLASS"]
    Body --> NameGroup["Name Group"]
    NameGroup --> NameRow["Name Row"]
    NameRow --> Name["Speaker Name"]
    NameRow --> Time["Optional Time"]
    NameGroup --> Meta["Optional Metadata"]
    Body --> ChildCheck{{"Children is a string?"}}
    ChildCheck -->|"Yes"| Paragraph["Styled Paragraph"]
    ChildCheck -->|"No"| Node["Caller Supplied Node"]
```

### Name and Metadata

The `nameSize` option selects one of two visual treatments:

- `default` uses the primary text color and `h4` typography.
- `quiet` uses the secondary text color and `h6` typography, which is suitable for a turn embedded in a denser card.

The speaker name uses a flexible, truncating span. The timestamp is a non-shrinking element at the far end of the row and uses secondary text styling. Metadata is rendered below both elements and is truncated to one line so that different speaker descriptions do not make otherwise comparable cards unexpectedly different in height.

The timestamp check is intentionally based on the value's truthiness during content rendering. Therefore, a non-empty timestamp is visible, while `null`, `undefined`, and an empty string are not displayed. In loading mode, the default skeleton timestamp is inferred with a null check, so an empty string still indicates that a timestamp is expected unless the caller overrides `skeleton.time`.

### Message Body

String children are rendered as a paragraph with:

- preserved whitespace and line breaks through `whitespace-pre-wrap`;
- zero default paragraph margin;
- primary text color; and
- `h4` typography.

A non-string child is passed through directly. This enables callers to render custom message parts, cards, quotations, actions, or other React content without Chat Turn needing to understand those structures.

## Loading Behavior

Chat Turn reads the ambient state returned by `useLoadingScope()` and combines it with the explicit prop:

```typescript
const loading = useLoadingScope() || loadingProp;
```

The turn therefore enters loading mode when either condition is true. This is useful in two situations:

- A parent loading scope should switch many related components to placeholders together.
- A caller needs to load one turn independently and sets `loading` directly.

When loading is active, the real name, avatar, time, metadata, and children are not rendered. Instead, Chat Turn renders `ChatTurnSkeleton` with the selected `nameSize`, the caller's skeleton overrides, and the root `className`.

```mermaid
stateDiagram-v2
    state "Content Mode" as ContentMode
    state "Loading Mode" as LoadingMode
    [*] --> ContentMode
    ContentMode --> LoadingMode: loading scope or loading prop becomes true
    LoadingMode --> ContentMode: both loading sources become false
```

## Skeleton Layout

The skeleton preserves the same high-level geometry as the content layout:

- `avatarPx` adds a `SquareAvatar` loading placeholder; omitting it omits the avatar entirely.
- `avatarShape` selects `square` or `round`, defaulting to `round`.
- `nameSize` selects the name placeholder type, defaulting to `default`.
- `lines` controls the number of message bars and defaults to one.
- `body` replaces the standard message-line skeleton with caller-supplied loading content.
- `time` adds a fixed-width timestamp placeholder.
- `meta` adds a metadata placeholder or renders a supplied static metadata string.

The skeleton's name row uses a fixed-width name bar and, when requested, a fixed-width time bar. The body uses `TextLineSkeleton` with `h4` styling unless a custom `body` is provided. The skeleton root is marked `aria-hidden` because it is visual loading content and should not be exposed as message text to assistive technology.

## Layout Contracts and Styling

The module exports two layout class constants for reuse by related card or skeleton implementations:

- `TURN_ROW_CLASS`: establishes the minimum-width, start-aligned horizontal row and its system spacing.
- `TURN_BODY_CLASS`: establishes the flexible, minimum-width body column and its vertical spacing.

Other class constants remain private to the module and encode the component's visual contract:

- the name row aligns name and time on their text baselines;
- the name group spans the body width;
- the metadata line truncates instead of wrapping; and
- the message preserves intentional whitespace.

The component uses `cn` to merge the caller's `className` with its structural root classes. This allows a host surface to add positioning or surface-specific styling without having to reproduce the row layout.

## Dependencies and Responsibilities

```mermaid
flowchart TD
    ChatTurn["ChatTurn"] --> ClassMerge["cn"]
    ChatTurn --> LoadingScope["useLoadingScope"]
    ChatTurn --> Skeleton["ChatTurnSkeleton"]
    Skeleton --> TextSkeleton["TextLineSkeleton"]
    Skeleton --> AvatarSkeleton["SquareAvatar"]
    ChatTurn --> CallerAvatar["Caller Supplied Avatar"]
    ChatTurn --> CallerBody["Caller Supplied Message Node"]
```

The direct dependencies have focused responsibilities:

- **`cn`:** Merges structural and caller-provided class names.
- **`useLoadingScope`:** Supplies the ambient loading state used to coordinate placeholders across a parent surface.
- **`TextLineSkeleton`:** Draws name, time, metadata, and default message-line placeholders.
- **`SquareAvatar`:** Draws the optional loading avatar box in the requested size and shape.
- **React `ReactNode`:** Allows avatars and message bodies to remain extensible rather than coupling Chat Turn to a particular image or message model.

Chat Turn does not depend directly on transport, NATS, chat protocol parsing, conversation storage, or message-part grouping. Those concerns belong to the surrounding chat and stream layers that prepare the props and children supplied to this component.

## Rendering Flow

```mermaid
sequenceDiagram
    participant Host as "Host Surface"
    participant Turn as "ChatTurn"
    participant Scope as "Loading Scope"
    participant View as "Rendered Layout"
    Host->>Turn: Provide props and children
    Turn->>Scope: Read ambient loading state
    Scope-->>Turn: Return loading state
    alt Loading is active
        Turn->>View: Render matched skeleton
        View-->>Host: Show placeholders
    else Loading is inactive
        Turn->>View: Render avatar, identity, and body
        View-->>Host: Show chat turn
    end
```

## Usage Pattern

A minimal content-mode usage pattern looks like this:

```tsx
<ChatTurn name="Alex Morgan" meta="Office manager" time="2:47 PM" avatar={avatarNode}>
  The device is ready for the next step.
</ChatTurn>
```

A dense card can reduce the name emphasis and provide a custom message node:

```tsx
<ChatTurn name="Mingo" nameSize="quiet" avatar={agentMark}>
  <CustomMessageCard />
</ChatTurn>
```

A loading state can be configured independently of a parent loading scope:

```tsx
<ChatTurn
  name="Alex Morgan"
  loading
  skeleton={{ avatarPx: 32, avatarShape: 'round', lines: 2, time: true, meta: true }}
/>
```

These examples describe the component contract; the actual avatar and custom message nodes remain the responsibility of the host surface.

## Integration Guidance

When integrating Chat Turn into a new surface:

1. Supply a stable `name`, because it is the only required prop.
2. Pass an avatar at the size and shape the surface requires rather than asking Chat Turn to resize it.
3. Use `nameSize="quiet"` when the turn is subordinate to a denser card or grouped activity view.
4. Set `skeleton.avatarPx` when the loaded turn has an avatar. Omitting it intentionally produces an avatar-free skeleton.
5. Match `skeleton.lines`, `skeleton.time`, and `skeleton.meta` to the expected loaded layout to minimize visual shift.
6. Use `skeleton.body` when the message is a structured card that cannot be represented accurately by line bars.
7. Pass rich message content as a node when the content needs links, cards, actions, or other specialized rendering.
8. Avoid duplicating the row and skeleton classes in host components; use the exported layout constants when a related implementation must share the same geometry.

## Accessibility and Responsive Behavior

Chat Turn keeps its structure simple and relies on semantic text elements where it owns the content:

- string messages are paragraphs rather than generic containers;
- the loading tree is hidden from assistive technology with `aria-hidden`; and
- custom nodes remain responsible for their own semantic and interactive accessibility behavior.

The layout uses minimum-width constraints, flexible body sizing, truncation for identity text, and preserved message wrapping. As a result, long names and metadata do not force the avatar or timestamp to shrink, while message text can wrap naturally within the available body width.

## Testing Considerations

Tests for Chat Turn should verify the observable contract rather than private class implementation details:

- content mode renders the name and string message;
- an avatar is omitted when no avatar is supplied;
- metadata appears only when provided;
- a non-empty time appears at the end of the name row;
- `nameSize="quiet"` changes the quiet name treatment;
- a React node child is rendered without string paragraph conversion;
- an explicit `loading` prop renders placeholders;
- an active loading scope renders placeholders even without the prop;
- skeleton overrides control avatar, line count, time, and metadata;
- a custom skeleton body replaces default message lines; and
- the skeleton is marked `aria-hidden`.

## Summary

Chat Turn is the shared visual primitive for one speaker turn. It combines a stable identity header with flexible message content and provides a geometry-preserving loading state. By keeping data acquisition, transport, protocol processing, and rich message interpretation outside the component, it remains reusable across scripted conversations, demo cards, and broader chat surfaces while still supporting custom avatars, message nodes, and skeleton bodies.

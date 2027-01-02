# Chat Message Skeleton

The Chat Message Skeleton module provides loading placeholders for chat threads before message data is available. It is implemented in the `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by applications in this repository through the shared frontend component library.

The module contains two React components:

- `ChatMessageSkeleton`, which renders one placeholder message row.
- `ChatMessageListSkeleton`, which renders a loading-aware collection of placeholder rows for a chat panel or thread.

The implementation preserves the visual structure of the loaded chat message list: avatars, optional speaker metadata, message alignment, message bubbles, body line counts, timestamps, list width, scrolling, and fill behavior.

## Module Location and Source

The source implementation is maintained in the OpenFrame OSS Library rather than directly in this repository:

- [Chat Message Skeleton source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/chat-message-skeleton.tsx)
- Artifact: `@flamingo-stack/openframe-frontend-core`
- Consumed version: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`

## Purpose and Responsibilities

Chat Message Skeleton is responsible for the presentation layer of chat loading states. It does not fetch messages, subscribe to a stream, or determine whether a conversation is ready. Instead, it accepts the loading-surface configuration from its caller and produces a layout-compatible placeholder.

Its responsibilities are to:

1. Announce message loading through `LoadingRegion` when the component owns the loading region.
2. Render one or more rows through `LoadingItems`, allowing the shared loading scope to identify each placeholder.
3. Reproduce the message-list geometry using the same layout classes as the loaded chat list.
4. Represent user turns as right-aligned bubbles and other turns as full-width text.
5. Optionally show avatars, speaker names, and time placeholders.
6. Support narrow and full-width content columns.
7. Support either a bottom-anchored thread-like skeleton or a top-anchored, clipped fill skeleton.

It intentionally contains no message-domain transformation logic. Message ownership and content are represented only by deterministic placeholder patterns.

## Architecture Overview

The module sits between chat presentation components and the shared loading and layout primitives provided by OpenFrame OSS Library.

```mermaid
flowchart TD
    ChatSurface["Chat Surface"] --> ChatMessageListSkeleton["Chat Message List Skeleton"]
    ChatMessageListSkeleton --> LoadingRegion["Loading Region"]
    ChatMessageListSkeleton --> LoadingItems["Loading Items"]
    ChatMessageListSkeleton --> ChatMessageSkeleton["Chat Message Skeleton"]
    ChatMessageSkeleton --> LayoutConstants["Chat Message Layout Constants"]
    ChatMessageSkeleton --> SquareAvatar["Square Avatar"]
    ChatMessageSkeleton --> TextLineSkeleton["Text Line Skeleton"]
    ChatMessageListSkeleton --> Scroller["Scrollable Or Fill Container"]
```

`ChatMessageListSkeleton` is the orchestration component. It creates the loading region and list container, then delegates the visual shape of each row to `ChatMessageSkeleton`. The row component uses shared layout constants so that loading geometry remains aligned with the real message-row implementation.

## Component Responsibilities

### Chat Message Skeleton

`ChatMessageSkeleton` renders a single message placeholder. Its defaults model a normal read message:

- Avatar shown.
- Non-user alignment.
- No speaker name.
- Timestamp shown.
- Three body lines.

The component accepts arbitrary `data-*` attributes through its props. The list component uses this capability to add `data-loading-item`, which allows the loading-scope infrastructure to track individual rows.

### Chat Message List Skeleton

`ChatMessageListSkeleton` renders the loading state for an entire thread. It wraps the rows in a `LoadingRegion` labeled `Loading messages` and uses `LoadingItems` to create the configured number of rows.

Its defaults are designed for a typical thread:

- Six placeholder rows.
- Avatars enabled.
- Narrow content column.
- Standard message body line behavior.
- Bottom anchoring rather than fill mode.
- No named turns from other people.
- An announcing loading region.

## Component Interaction

```mermaid
sequenceDiagram
    participant Surface as Chat Surface
    participant List as Chat Message List Skeleton
    participant Region as Loading Region
    participant Items as Loading Items
    participant Row as Chat Message Skeleton
    participant Primitives as Shared Skeleton Primitives

    Surface->>List: Provide loading configuration
    List->>Region: Create message loading region
    Region->>Items: Render configured row count
    loop For each placeholder index
        Items->>List: Provide row index
        List->>Row: Set alignment and metadata pattern
        Row->>Primitives: Render avatar and text placeholders
    end
    List-->>Surface: Return complete loading layout
```

The row pattern is deterministic. For index `i`:

- `i % 3 === 0` produces a user turn.
- `i % 3 === 1` can produce a named turn when `namedOthers` is enabled.
- The remaining rows represent agent or unnamed non-user turns.

This pattern gives a visually varied thread without requiring real message data.

## Public Components and Props

### `ChatMessageSkeleton`

The component accepts the following props:

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `className` | `string` | Not set | Additional classes for the row container. |
| `showAvatar` | `boolean` | `true` | Shows the speaker face placeholder. |
| `isUser` | `boolean` | `false` | Places the message on the right and renders it as a user bubble. |
| `showName` | `boolean` | `false` | Shows a speaker-name placeholder in the header line. |
| `showTime` | `boolean` | `true` | Shows a time placeholder either in the header or below the message. |
| `bodyLines` | `number` | `3` | Requested number of body skeleton lines. Values below one are normalized to one. |
| `data-*` | `unknown` | Not set | Loading-scope markers or other data attributes passed to the row. |

The component renders the name and time on the header line when `showName` is enabled. When no name is shown, the time is rendered below the message body. This mirrors the loaded-row conventions described by the source implementation.

### `ChatMessageListSkeleton`

The list component accepts the following props:

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `region` | `boolean` | `true` | Controls whether `LoadingRegion` announces the loading state. Set to `false` when an ancestor already owns the announcement. |
| `className` | `string` | Not set | Additional classes for the scrolling or fill container. |
| `messageCount` | `number` | `6` | Number of placeholder rows. |
| `showAvatars` | `boolean` | `true` | Forwards avatar visibility to every row. |
| `fullWidth` | `boolean` | `false` | Selects the full-width list column instead of the centered narrow column. |
| `contentClassName` | `string` | List padding default | Replaces the list's default content-column padding. |
| `bodyLines` | `number` | Contextual | Forwards the requested line count to rows. User turns use one line unless this prop is provided. |
| `fill` | `boolean` | `false` | Top-anchors rows and clips overflow so the placeholders cover the panel. |
| `namedOthers` | `boolean` | `false` | Gives every third non-user-pattern row a name and time placeholder. |

## Layout Behavior

### Row Layout

Each row uses the shared chat layout classes imported from `chat-message-layout`. The row is composed of three conceptual sections:

1. **Header**: optional avatar, speaker name, and time.
2. **Message segments**: either a right-aligned user bubble or non-user text.
3. **Standalone time**: rendered below the message when no name is displayed.

The avatar uses `SquareAvatar` with loading enabled, round styling, and the chat face size constant. Text placeholders use `TextLineSkeleton` with the same typographic categories used by the loaded row: `h4` for message content and `h6` for names and timestamps.

### User and Non-User Turns

User turns use the chat user-row and user-bubble classes. The placeholder bubble is constrained to half the available width, which approximates a short user response while leaving the right side aligned with the loaded user message.

Non-user turns use the chat message text class and span the normal message-text region. This is appropriate for agent responses and other non-user messages that are not represented as right-side bubbles.

### Header Alignment

When `isUser` is true, the header receives `justify-end`, placing the user's avatar and any optional metadata on the right. Non-user headers retain the default layout direction.

### Timestamp Placement

There are two timestamp modes:

- With `showName`, the time placeholder appears on the header line and is pushed to the end of that line.
- Without `showName`, the time placeholder appears below the message, aligned to the end for user turns.

This prevents duplicate time placeholders and follows the loaded message-row structure.

## List Anchoring and Fill Modes

The list has two distinct loading presentations.

### Thread-Like Mode

With `fill={false}`, the content column receives a minimum height of `100%` and includes a flexible spacer before the rows. This bottom-anchors the skeleton, matching the usual appearance of a loaded thread whose newest messages are near the bottom of the panel. The outer container keeps scrolling enabled and uses overscroll containment.

### Fill Mode

With `fill={true}`:

- The flexible spacer is omitted.
- Rows begin at the top of the content column.
- Overflow is hidden.
- The list does not apply the normal scrollbar class.
- A sufficiently large `messageCount` can cover the panel at different heights without measuring each container.

Fill mode is intended for surfaces where the entire panel should read as loading rather than a short conversation waiting near the bottom.

```mermaid
flowchart TD
    Start["Render Chat Message List Skeleton"] --> FillCheck{{"Fill Mode?"}}
    FillCheck -->|"No"| BottomSpacer["Insert Flexible Top Spacer"]
    BottomSpacer --> MinHeight["Keep Content At Least Full Height"]
    MinHeight --> Scroll["Enable Scrollbar And Overscroll Containment"]
    FillCheck -->|"Yes"| TopRows["Start Rows At Content Top"]
    TopRows --> Clip["Clip Overflow"]
    Scroll --> Rows["Render Loading Rows"]
    Clip --> Rows
    Rows --> EndState["Display Loading Placeholder Thread"]
```

## Loading and Accessibility Behavior

`LoadingRegion` receives the label `Loading messages`. By default, the region announces the loading state through `announce={true}`. A caller that already provides a surrounding loading region can pass `region={false}` to avoid nested announcements.

`LoadingItems` owns repeated-item rendering and supplies the row index. Each generated row is marked with `data-loading-item`, making the placeholders compatible with the shared loading-scope behavior.

The module does not add interactive controls or message actions. Its accessibility behavior is therefore centered on communicating that messages are loading and maintaining a stable visual structure while content is unavailable.

## Data Flow

The component data flow is intentionally small and configuration-driven:

```mermaid
flowchart LR
    Props["List Props"] --> Defaults["Apply Defaults"]
    Defaults --> RegionConfig["Configure Loading Region"]
    Defaults --> LayoutConfig["Configure Column And Overflow"]
    Defaults --> ItemCount["Choose Message Count"]
    ItemCount --> Index["Receive Row Index"]
    Index --> Pattern["Derive User And Named Turn Pattern"]
    Pattern --> RowProps["Build Row Props"]
    RowProps --> Skeleton["Render Chat Message Skeleton"]
    Skeleton --> Visuals["Avatar And Text Placeholders"]
```

No network, storage, or chat-state dependency is introduced by this module. A parent chat surface supplies the loading condition and presentation options; the skeleton only renders the result.

## Dependency Summary

The module depends on the following shared primitives and local layout definitions:

| Dependency | Role |
| --- | --- |
| `cn` | Combines conditional and caller-provided class names. |
| `LoadingRegion` | Provides the loading-region boundary and optional announcement. |
| `TextLineSkeleton` | Renders placeholder text lines for names, times, and message bodies. |
| `LoadingItems` | Generates and scopes repeated loading items. |
| `loadingItemProps` | Applies loading-item data attributes to a row. |
| `SquareAvatar` | Renders the loading avatar placeholder. |
| `chat-message-layout` constants | Keep skeleton geometry aligned with the loaded chat message layout. |

These dependencies are assembled by the OpenFrame OSS Library artifact. The frontend application consumes the resulting components rather than reimplementing the skeleton primitives locally.

## Usage Guidance

Use `ChatMessageSkeleton` when a caller needs one placeholder row or needs to compose a custom loading surface. Use `ChatMessageListSkeleton` when loading an entire message list and the caller wants the standard loading announcement, list geometry, and repeated-row behavior.

Recommended configuration patterns:

- Use the defaults for a conventional chat-thread loading state.
- Set `showAvatars={false}` for compact surfaces that do not show faces in their loaded rows.
- Set `fullWidth={true}` when the loaded list uses the full panel width.
- Set `bodyLines={1}` for concise single-line message surfaces.
- Set `fill={true}` for panel-wide loading states where a bottom-anchored short thread would leave a large empty area.
- Set `region={false}` when a parent loading region already announces the same state.
- Set `namedOthers={true}` when the loaded thread displays names and times for another participant's turns.

## Maintenance Considerations

The most important maintenance constraint is visual parity with the loaded chat message implementation. Changes to message-row spacing, avatar sizing, header alignment, text sizing, or list columns should be evaluated alongside the imported `chat-message-layout` constants and the loaded message row.

When changing this module:

1. Preserve the distinction between user bubbles and non-user text.
2. Keep timestamp placement mutually exclusive between header and footer positions.
3. Retain `data-loading-item` on generated rows so loading-scope behavior continues to work.
4. Keep fill mode independent from per-container measurement.
5. Avoid adding data fetching or chat-state ownership to this presentation component.
6. Ensure nested loading regions remain opt-out through the `region` prop.

## Runtime State Flow

```mermaid
stateDiagram-v2
    [*] --> Loading
    Loading --> RowsVisible: Render skeleton rows
    RowsVisible --> LoadedContent: Parent replaces loading surface
    RowsVisible --> Loading: Configuration changes while still loading
    LoadedContent --> [*]
```

The skeleton does not transition itself to loaded content. The parent surface controls whether the skeleton remains mounted and replaces it when the message data and loaded message components are ready.

## Summary

Chat Message Skeleton is a focused presentation module for stable, accessible chat loading states. `ChatMessageListSkeleton` provides the loading-region and repeated-row orchestration, while `ChatMessageSkeleton` reproduces an individual message's layout with avatar, metadata, body, bubble, and timestamp placeholders. Its deterministic row pattern, shared layout constants, and explicit fill and anchoring modes let chat surfaces load without layout jumps or ad hoc placeholder implementations.

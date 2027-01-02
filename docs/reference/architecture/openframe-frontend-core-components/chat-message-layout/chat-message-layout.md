# Chat Message Layout

The Chat Message Layout module defines the shared visual contract for the chat thread: message-row rhythm, sender metadata alignment, message-part spacing, user and assistant message widths, avatar sizing, scrolling behavior, scrollbar treatment, and the full-width or centred narrow message column. It is implemented in the OpenFrame OSS Library and consumed at runtime by this repository's web application through `@flamingo-stack/openframe-frontend-core`.

The module is intentionally presentational. It exports Tailwind utility-class strings and one pixel-size constant; it does not own message state, transport, parsing, or rendering decisions for individual message parts.

## Module Location and Ownership

| Item | Value |
| --- | --- |
| Source repository | [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib) |
| Source file | [`chat-message-layout.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/chat-message-layout.ts) |
| Consumed artifact | `@flamingo-stack/openframe-frontend-core` |
| Pinned package reference | `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124` |
| Local role | Shared layout constants for chat message components |

## Responsibilities

The module provides five layout concerns:

1. **Vertical rhythm** — divides a 16-pixel gap between neighbouring message rows through row padding.
2. **Message structure** — supplies the stack, header, and message-part grid classes.
3. **Speaker differentiation** — aligns the current user's message to the right inside a constrained bubble and allows other messages to use the thread width.
4. **Thread viewport** — defines the scrollable flex container and its thin, transparent-track scrollbar.
5. **Column sizing** — supports a full-width thread and a centred narrow reading column, including bottom clearance for the composer fade.

It also defines the 20-pixel face size used for round pictures and agent marks.

## Architecture Overview

The module sits between chat presentation components and the shared design-token system. It is a styling contract rather than a standalone React component.

```mermaid
flowchart LR
    ChatTypes["Chat message and component types"] --> MessageRow["ChatMessageRow"]
    ChatTypes --> MessageParts["Message part renderers"]
    Layout["Chat Message Layout constants"] --> MessageRow
    Layout --> MessageSkeleton["ChatMessageSkeleton"]
    MessageParts --> MessageRow
    MessageRow --> ThreadColumn["Full or narrow thread column"]
    ThreadColumn --> Scroller["Scrollable message thread"]
    Tokens["ODS colors and spacing tokens"] --> Layout
    Scroller --> Composer["Chat composer boundary"]
```

The directly relevant neighbours in the module tree are:

- `ChatMessageRow`, which uses the row and message-content layout contract.
- `ChatMessageSkeleton`, which mirrors the same box geometry while content is loading.
- `ChatMessageParts`, which supplies headers, message bodies, text, tools, attachments, citations, and other message segments placed by the layout.
- `ChatTypesComponent`, which defines list-level and message-level component types used by the surrounding chat UI.
- `ChatEngine` and `ChatStream`, which provide message state and streaming behavior but are outside this module's styling responsibility.

## Exported Layout Contract

The source file exports the following layout values. The module tree identifies the three principal indexed exports—`CHAT_MESSAGE_LIST_COLUMN_CLASS`, `CHAT_MESSAGE_LIST_SCROLLBAR_CLASS`, and `CHAT_MESSAGE_USER_BUBBLE_CLASS`—while the same source file also contains the supporting row, message, viewport, and sizing constants below.

### Message Row and Content Classes

| Export | Value or shape | Purpose |
| --- | --- | --- |
| `CHAT_MESSAGE_ROW_PADDING_CLASS` | `py-[calc(var(--spacing-system-m)/2)]` | Splits the 16-pixel inter-row rhythm across the top and bottom of each row. |
| `CHAT_MESSAGE_STACK_CLASS` | One-column grid with minimum-width reset and extra-small gap | Places the face/header line above the message parts. |
| `CHAT_MESSAGE_HEADER_CLASS` | Horizontal flex alignment with extra-small gap | Aligns the face, speaker name, and timestamp. |
| `CHAT_MESSAGE_SEGMENTS_CLASS` | One-column grid with a two-unit gap | Separates the parts belonging to one message. |
| `CHAT_MESSAGE_USER_ROW_CLASS` | Right-justified, minimum-width-safe flex row | Positions the current user's bubble at the right edge. |
| `CHAT_MESSAGE_USER_BUBBLE_CLASS` | Maximum width of 85%, wrapping, rounded active-background bubble | Presents the current user's text as a bounded bubble. |
| `CHAT_MESSAGE_TEXT_CLASS` | Full-width, wrapping text block | Presents messages from other speakers across the available thread width. |
| `CHAT_MESSAGE_FACE_PX` | `20` | Standard face or agent-mark diameter in pixels. |

### Thread Viewport and Column Classes

| Export | Value or shape | Purpose |
| --- | --- | --- |
| `CHAT_MESSAGE_LIST_SCROLLER_CLASS` | Full-size, flex-growing column with vertical overflow | Provides the message thread viewport and hides horizontal overflow. |
| `CHAT_MESSAGE_LIST_SCROLLBAR_CLASS` | Thin scrollbar with transparent track and subdued thumb | Keeps scrolling available without visually competing with messages. |
| `CHAT_MESSAGE_LIST_COLUMN_CLASS.full` | Full-width, non-shrinking column with bottom padding | Uses the entire available panel width. |
| `CHAT_MESSAGE_LIST_COLUMN_CLASS.narrow` | Centred, non-shrinking column capped at `max-w-ods-content-narrow` | Provides a focused reading width while retaining responsive full width below the cap. |
| `CHAT_MESSAGE_LIST_CONTENT_PADDING_CLASS` | Horizontal spacing-system medium padding | Supplies side padding when the host does not provide it. |

The `full` and `narrow` column variants intentionally use `shrink-0`. The column can be at least as tall as the scroller, so the bottom padding remains inside the scrolling box beneath the final message. This keeps the last line clear of the visual fade into the composer.

## Layout Hierarchy

The expected nesting is a scrolling viewport containing a width variant, then message rows. Within a row, the header precedes the message segments.

```mermaid
flowchart TD
    Viewport["Chat message scroller"] --> Column["Full or narrow message column"]
    Column --> Row["Message row with vertical rhythm"]
    Row --> Stack["Single-column message stack"]
    Stack --> Header["Face, name, and time header"]
    Stack --> Segments["Message segments grid"]
    Segments --> Body["Text, tool, attachment, citation, or card parts"]
    Row --> UserRow["User row when speaker is current user"]
    UserRow --> UserBubble["User bubble"]
```

## Message Alignment and Sizing

### Current User Messages

The current user's message uses two classes together:

1. `CHAT_MESSAGE_USER_ROW_CLASS` creates a right-aligned row.
2. `CHAT_MESSAGE_USER_BUBBLE_CLASS` constrains the content to 85% of the available width, wraps long words, rounds the corners, and applies active background and primary text tokens.

This keeps user-authored content visually distinct without allowing long messages to consume the entire thread width.

### Other Messages

`CHAT_MESSAGE_TEXT_CLASS` gives non-user content the full available width while retaining `min-w-0` and `break-words`. The minimum-width reset is important when a message contains long URLs, code-like strings, tool output, or other content that could otherwise force a flex or grid ancestor wider than the viewport.

### Speaker Face

`CHAT_MESSAGE_FACE_PX` standardizes the face line at 20 pixels. Consumers can use this value for a round user picture or an agent mark so the header remains aligned across sender types.

## Spacing and Vertical Rhythm

The source comment defines a 16-pixel separation between message rows. Rather than placing the entire gap on one side, `CHAT_MESSAGE_ROW_PADDING_CLASS` applies half the spacing-system medium token to both sides:

```text
row above
   bottom half-gap
message row content
   top half-gap
row below
```

This makes adjacent blocks outside the row—such as loading skeletons or surrounding thread content—participate in the same rhythm. `CHAT_MESSAGE_STACK_CLASS` then adds a spacing-system extra-small gap between the header and message segments, while `CHAT_MESSAGE_SEGMENTS_CLASS` separates multiple parts within a message by the fixed utility gap `2`.

## Scrolling and Composer Clearance

The viewport class establishes the main scroll boundary:

- `h-full` and `w-full` make the viewport fill its host.
- `flex-1` allows it to consume available vertical space beside the composer.
- `flex-col` establishes the vertical thread direction.
- `overflow-y-auto` enables scrolling only when messages exceed the viewport.
- `overflow-x-hidden` prevents wide content from creating a horizontal scrollbar.

The column's bottom spacing-system extra-small padding is deliberately inside the scrollable column. It leaves clearance beneath the last message where the thread transitions visually into the composer. This is why the column is a non-shrinking flex item rather than a normally shrinking child.

```mermaid
sequenceDiagram
    participant Host as Chat host
    participant Scroller as Message scroller
    participant Column as Message column
    participant Composer as Composer boundary
    Host->>Scroller: Allocate remaining panel height
    Scroller->>Column: Render full or narrow non-shrinking column
    Column->>Column: Keep bottom padding below the last message
    Scroller->>Composer: End content before the composer fade
    Host->>Scroller: Scroll vertically when content exceeds viewport
```

## Design Token Usage

The constants depend on shared OpenFrame design tokens instead of hard-coded colors and most spacing values:

- `--spacing-system-m` controls the row rhythm.
- `--spacing-system-xxs` separates the face line from the message parts.
- `--spacing-system-xs` controls the header gap.
- `--spacing-system-sf` and `--spacing-system-xsf` control the user bubble's horizontal and vertical padding.
- `--max-w-ods-content-narrow` provides the narrow reading width.
- `ods-bg-active`, `ods-text-primary`, `ods-border`, and `ods-text-secondary` provide theme-aware surfaces, text, and scrollbar colors.

Because these values are token-based, consumers should compose the exported classes rather than duplicate their utility strings with local colors or spacing.

## Integration Guidance

Use the constants at the boundary where a chat list and its rows are assembled:

```typescript
import {
  CHAT_MESSAGE_FACE_PX,
  CHAT_MESSAGE_HEADER_CLASS,
  CHAT_MESSAGE_LIST_COLUMN_CLASS,
  CHAT_MESSAGE_LIST_CONTENT_PADDING_CLASS,
  CHAT_MESSAGE_LIST_SCROLLBAR_CLASS,
  CHAT_MESSAGE_LIST_SCROLLER_CLASS,
  CHAT_MESSAGE_ROW_PADDING_CLASS,
  CHAT_MESSAGE_SEGMENTS_CLASS,
  CHAT_MESSAGE_STACK_CLASS,
  CHAT_MESSAGE_TEXT_CLASS,
  CHAT_MESSAGE_USER_BUBBLE_CLASS,
  CHAT_MESSAGE_USER_ROW_CLASS,
} from '@flamingo-stack/openframe-frontend-core';
```

A host should select one column variant and apply the viewport and scrollbar classes at the list boundary. A row should apply row padding and the stack/header/segments classes. User content should be placed in the user row and bubble; other content should use the full-width text treatment.

The exact public barrel export path should be confirmed against the installed artifact before adding a new consumer. The source file and package version are recorded above; this module itself does not define a transport or data API.

## Runtime Data Flow

The layout is downstream of chat data but does not transform that data. A typical runtime path is:

```mermaid
flowchart LR
    Transport["Chat stream or history"] --> State["Chat thread state"]
    State --> Row["ChatMessageRow"]
    Row --> Author["Message author and face"]
    Row --> Parts["Message parts"]
    Layout["Chat Message Layout constants"] --> Row
    Layout --> Skeleton["ChatMessageSkeleton"]
    Author --> Header["Header layout"]
    Parts --> Segments["Segments layout"]
    Header --> Column["Thread column"]
    Segments --> Column
    Column --> Viewport["Scrollable viewport"]
```

This separation allows streaming reducers, NATS or SSE adapters, history loaders, and message-part renderers to evolve without changing the layout contract. Conversely, a visual change to the thread width, spacing, scrollbar, or user bubble can be made centrally in the library source and then consumed by the frontend at its pinned library version.

## Loading-State Consistency

The source explicitly states that the message row layout is also read by `ChatMessageSkeleton`. This is a key invariant: loaded rows and loading rows should occupy the same outer box geometry. When changing row padding, stack gaps, face size, or column behavior, update and visually verify both the normal row and skeleton paths to avoid content shifting during loading.

## Accessibility and Responsive Behavior

The module does not create semantic elements or interaction handlers, so accessibility semantics remain the responsibility of the row and message-part components. Its layout choices support accessible presentation by:

- preserving readable wrapping for long content;
- preventing horizontal overflow in the thread;
- maintaining a visible scroll affordance through the scrollbar thumb;
- keeping user messages visually bounded while retaining their full text;
- allowing the narrow column to expand to the available width on smaller screens.

Consumers should preserve meaningful text semantics, keyboard behavior, focus management, and alternative text in the components that render inside this layout.

## Change Considerations

When modifying this module:

1. Preserve the shared design-token references unless a deliberate design-system change is intended.
2. Test both `full` and `narrow` column modes.
3. Test long unbroken strings, code-like output, attachments, citations, and multi-part assistant messages.
4. Verify the final message remains visible above the composer fade.
5. Compare `ChatMessageRow` and `ChatMessageSkeleton` geometry during loading transitions.
6. Check narrow mobile widths and wide desktop panels for horizontal overflow.
7. Keep the source and the consuming library version aligned; this repository consumes the library artifact rather than owning the source file.

## Related Source

- [Chat Message Layout source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/chat-message-layout.ts)
- [OpenFrame OSS Frontend repository](https://github.com/flamingo-stack/openframe-oss-frontend)

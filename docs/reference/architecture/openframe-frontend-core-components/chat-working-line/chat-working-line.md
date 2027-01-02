# Chat Working Line

The Chat Working Line module provides the persistent in-thread activity indicator used while a chat turn is being processed. It is implemented by `WorkingLine` in the OpenFrame Frontend Core library and consumed by this repository's web application through the pinned `@flamingo-stack/openframe-frontend-core` package.

The component has two related responsibilities:

- Reserve visual space beneath the message scroller for the lifetime of an active turn.
- Optionally expose a polite, accessible status message with a loading animation.

This separation is important: the reserved space can remain stable while the answer or tool activity changes, while the visible status can be suppressed when another message part already communicates the current activity.

## Module Location and Ownership

`WorkingLine` is defined in the upstream OpenFrame OSS Library at [`working-line.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/working-line.tsx).

The module belongs to the chat component family and imports two shared library concerns:

- `cn`, the class-name composition utility.
- `DotsLoaderIcon`, the generated loading icon.
- `CHAT_MESSAGE_LIST_CONTENT_PADDING_CLASS`, the standard message-list content padding class.

The frontend repository consumes this library artifact at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`. The component itself does not open a network connection, manage a chat turn, or interpret protocol messages; its host supplies those decisions through props.

## Architectural Role

The Working Line sits at the bottom of the chat message-list region, below the scrolling message content. Its outer wrapper is intentionally retained for the duration of a typing turn, even when its status content is not shown.

```mermaid
flowchart TD
    TurnState["Chat Turn State"] --> Host["Chat Host"]
    Host --> WorkingLine["WorkingLine"]
    WorkingLine --> Layout["Message List Layout"]
    WorkingLine --> Icon["DotsLoaderIcon"]
    WorkingLine --> Utility["cn Utility"]
    Layout --> Scroller["Message Scroller"]
```

The component is therefore a presentation boundary between chat orchestration and message-list layout:

- The host determines whether work is active with `isTyping`.
- The host determines whether an explicit status should be visible with `shown`.
- The host may provide contextual status text with `text`.
- The component determines the stable layout, animation, accessibility semantics, and width behavior.

## Component API

`WorkingLine` accepts the following props:

| Prop | Type | Required | Meaning |
| --- | --- | --- | --- |
| `isTyping` | `boolean` | Yes | Indicates that the turn is still active. Controls whether the reserved row is expanded. |
| `shown` | `boolean` | Yes | Indicates that the visible loader and status should be rendered. |
| `text` | `string` | No | Optional description of the current work. When omitted, the accessible fallback is `Working on the answer`. |
| `fullWidth` | `boolean` | Yes | Controls whether the content uses the full available width or a centered narrow content width. |
| `contentClassName` | `string` | No | Optional class-name override or addition for the content row. When omitted, the standard message-list padding class is used. |

The prop contract is deliberately small. `WorkingLine` does not accept a turn object, message collection, transport instance, or callback. It is a controlled visual component.

### Usage Shape

A host typically derives the props from its chat-thread and activity state. The following example shows the component contract without prescribing a particular state-management implementation:

```typescript
<WorkingLine
  isTyping={turnIsActive}
  shown={shouldShowWorkingStatus}
  text={activityLabel}
  fullWidth={useFullWidthLayout}
  contentClassName={messageContentClassName}
/>
```

The JSX example is illustrative. The actual host decides how the values are computed from chat engine, stream, tool, approval, or message state.

## Layout Behavior

The component uses a three-level layout structure:

1. **Working-line room**: a shrink-resistant grid row that expands or collapses based on `isTyping`.
2. **Overflow wrapper**: clips the animated row while the grid transitions between its expanded and collapsed states.
3. **Content row**: applies vertical spacing, width constraints, and the message-list content padding.

```mermaid
flowchart TD
    Room["Working-Line Room"] --> Rows["Grid Row Transition"]
    Rows --> Overflow["Clipped Overflow Wrapper"]
    Overflow --> Content["Padded Content Row"]
    Content --> Status["Status Content"]
    Status --> Loader["Dots Loader"]
    Status --> Label["Status Label"]
```

### Stable Space During a Turn

When `isTyping` is `true`, the outer room uses an expanded grid row. When `isTyping` becomes `false`, it changes to a zero-height row and applies a 200-millisecond grid-template transition. The transition is disabled for users who request reduced motion.

This design prevents the message thread from repeatedly jumping when individual tool or activity items appear and disappear. The room belongs to the whole turn, not to each intermediate activity event.

### Width Modes

The content row always uses the available width unless `fullWidth` is `false`. In narrow mode, it is centered and constrained by the library's narrow content width. The component then applies either:

- `contentClassName`, when supplied; or
- `CHAT_MESSAGE_LIST_CONTENT_PADDING_CLASS`, the standard chat message-list padding.

This lets a host align the working line with message content without duplicating layout constants.

### Visibility Versus Reservation

`isTyping` and `shown` are intentionally independent:

- `isTyping: true, shown: true`: reserve space and show the loader plus status label.
- `isTyping: true, shown: false`: reserve space but render no visible status content.
- `isTyping: false, shown: true`: collapse the room; the status subtree is not useful after the turn ends.
- `isTyping: false, shown: false`: keep the room collapsed and the status hidden.

The second state is especially useful when another activity component already communicates what the assistant is doing.

## Rendering and Accessibility

When `shown` is true, the visible status container has `role="status"` and `aria-live="polite"`. This allows assistive technologies to receive status changes without interrupting the user's current interaction.

The status text is marked `aria-atomic="true"`, so updates are announced as one status unit rather than as fragmented text changes. If no `text` is supplied, the component displays the accessible fallback `Working on the answer`.

When no custom text is available, the visible text span receives the screen-reader-only class. The dots remain the visual indication, while the fallback phrase remains available to assistive technology. When custom text is supplied, it is shown with truncation styling so a long activity description does not expand the chat row indefinitely.

```mermaid
sequenceDiagram
    participant Host as Chat Host
    participant Line as WorkingLine
    participant Assistive as Assistive Technology
    Host->>Line: Set isTyping true
    Host->>Line: Set shown true and provide status text
    Line-->>Assistive: Publish polite atomic status
    Host->>Line: Update status text in place
    Line-->>Assistive: Announce updated status
    Host->>Line: Set isTyping false
    Line-->>Assistive: Collapse the reserved room
```

The loader icon is decorative from the component's status-design perspective because the adjacent status region supplies the semantic announcement. The component does not add a separate textual label to the icon.

## State and Rendering Flow

The component has no internal React state. Its output is a pure function of the five props, with class composition determining the visual state.

```mermaid
flowchart TD
    Inputs["WorkingLine Props"] --> ActiveCheck{{"isTyping?"}}
    ActiveCheck -->|"true"| Expanded["Expanded Grid Row"]
    ActiveCheck -->|"false"| Collapsed["Collapsed Grid Row"]
    Expanded --> ShownCheck{{"shown?"}}
    Collapsed --> ShownCheck
    ShownCheck -->|"true"| Status["Render Polite Status"]
    ShownCheck -->|"false"| Empty["Render Empty Status Slot"]
    Status --> TextCheck{{"Custom text?"}}
    TextCheck -->|"yes"| Custom["Render Truncated Text"]
    TextCheck -->|"no"| Fallback["Use Accessible Fallback"]
```

The component does not decide what counts as typing. For example, a host may keep `isTyping` true while an assistant response is streaming, while a tool is running, or while an approval-related turn remains active. Those semantics belong to the surrounding chat engine and stream orchestration.

## Integration With Chat Components

The Working Line is designed to cooperate with the broader chat component system rather than replace it. The module tree identifies several neighboring responsibilities that may feed or surround it:

- Chat message layout supplies the shared content alignment class.
- Chat turns and message rows render completed or in-progress message content.
- Chat activity and tool-call components can explain specific work in more detail.
- Chat stream and chat engine components own turn lifecycle and streaming state.
- Chat message types and processing types define the data that hosts interpret before passing display props.

A typical integration keeps the Working Line under the message scroller's content flow:

```mermaid
flowchart LR
    Engine["Chat Engine"] --> Turn["Active Chat Turn"]
    Turn --> Stream["Stream or Activity State"]
    Stream --> Messages["Message Rows"]
    Stream --> Working["WorkingLine"]
    Messages --> Scroll["Message Scroller"]
    Working --> Scroll
```

The important layout invariant is that the Working Line remains associated with the scroller's content column while its reserved room is not allowed to shrink away during an active turn.

## Processing Lifecycle

The expected lifecycle is:

1. The host identifies an active turn and sets `isTyping` to `true`.
2. The component expands its room, preserving space beneath the message content.
3. The host sets `shown` to `true` when a generic working indication is appropriate.
4. The host may replace the fallback label with a stage-specific `text` value.
5. Streaming content, tool activity, or other message parts can update independently without forcing the room to be recreated.
6. When the turn ends, the host sets `isTyping` to `false`.
7. The room collapses with the configured transition, unless reduced motion is enabled.

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Reserved: isTyping becomes true
    Reserved --> Visible: shown becomes true
    Visible --> Visible: text changes
    Visible --> Reserved: shown becomes false
    Reserved --> Collapsing: isTyping becomes false
    Visible --> Collapsing: isTyping becomes false
    Collapsing --> Idle: transition completes
```

## Styling and Motion Considerations

The implementation uses utility classes and design-system variables rather than local hard-coded layout tokens for the primary spacing and text treatment. Relevant behavior includes:

- `shrink-0` keeps the room from being compressed by surrounding flex layout.
- `min-h-0` and `overflow-hidden` allow the grid row to collapse cleanly.
- `py-[var(--spacing-system-xs)]` provides vertical breathing room.
- `gap-[var(--spacing-system-xxs)]` separates the loader from the label.
- `text-ods-text-muted` presents the status as secondary activity information.
- `motion-reduce:transition-none` respects reduced-motion preferences.
- `truncate` prevents long custom labels from destabilizing the row.

Consumers should avoid positioning the component outside the message-list content flow unless they intentionally replace these layout guarantees.

## Failure Modes and Host Responsibilities

`WorkingLine` is intentionally not a transport or error boundary. The host is responsible for:

- Clearing `isTyping` when a turn completes, fails, is cancelled, or is otherwise no longer active.
- Choosing `shown` so that duplicate activity announcements are avoided.
- Supplying concise, meaningful text when a stage-specific label is needed.
- Keeping the component inside the same width and padding context as message content.
- Ensuring that activity state is derived from the authoritative chat engine or stream state.

If `isTyping` remains true after a failed or cancelled turn, the component will correctly follow its contract and leave the room expanded. The resulting stale indicator is therefore an upstream lifecycle issue, not an internal error-handling path in the component.

## Testing Guidance

The component exposes a stable `data-testid="working-line-room"` on its outer room, which supports layout-state tests. Tests and reviews should verify at least the following behavior:

- The room expands while `isTyping` is true.
- The room collapses while `isTyping` is false.
- The visible status is present only when `shown` is true.
- The default accessible phrase is used when `text` is absent.
- Custom text is rendered when supplied.
- Narrow mode applies the centered content constraint, while full-width mode does not.
- A custom content class replaces the default padding class.
- The status region retains polite live-region semantics and atomic updates.
- Reduced-motion styling disables the collapse transition.

No network, timer, storage, or asynchronous behavior is owned by this component, so those concerns belong in tests for the host chat engine, stream, and activity modules.

## Summary

Chat Working Line is a small but structurally important chat presentation component. It separates turn-level layout reservation from visible activity messaging, preventing the message thread from shifting as an answer grows or tool stages change. Its controlled props allow the surrounding chat engine to determine lifecycle and wording, while the component standardizes width, motion, loading presentation, and accessible status announcements.

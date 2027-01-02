# Chat Demo Conversation Player

The Chat Demo Conversation Player is the playback component for the product-owned conversation shown in a chat demonstration. It converts a conversation definition into timed message frames, starts playback when the demo enters the viewport, pauses when autoplay is not active, accepts an approval or rejection response, and advances to another round after the completed conversation has remained visible long enough to read.

The component is implemented in the OpenFrame OSS Library and is consumed at runtime by this repository's web application. Its source is [`demo-conversation-player.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/demo-conversation-player.tsx).

## Purpose and Responsibilities

Chat Demo Conversation Player owns the playback-specific behavior of a scripted chat demonstration. Its responsibilities are deliberately narrower than those of the surrounding chat system:

- Observe whether the player is visible in the viewport.
- Use the shared autoplay policy to begin, pause, or resume playback.
- Build the current conversation's frames from the supplied conversation data.
- Reveal those frames through the scripted-stream hook.
- Render the current messages with the standard `ChatMessageList` renderer.
- Present approval and rejection actions when the scripted conversation reaches an answer point.
- Keep the visitor's answer associated with the round in which it was selected.
- Wait seven seconds after the final frame, then notify the host or begin the next round.
- Defer the expensive chat renderer subtree until the demo is about to be seen, as described by the source module's lazy-rendering rationale.

It does not create a live chat dialog, connect to NATS, send network requests, or persist a conversation. The demo is local and scripted; the rendered chat surface is reused so the demonstration resembles the product's real conversation UI.

## Component Definition

The exported component is `DemoConversationPlayer`. It accepts the shared `DemoConversationProps` contract and requires a `conversation` value of type `DemoConversationData`.

The implementation uses these inputs:

| Input | Role |
| --- | --- |
| `conversation` | Source data used to construct scripted conversation frames. Its identifier also participates in the rendered dialog identifier. |
| `agent` | Identity of the assistant shown in the conversation. Known assistant types use the chat renderer's built-in identity; other values use `AgentAvatar`. |
| `asker` | Optional visitor identity. The player's frame builder receives the visitor name and avatar when a name is available. |
| `onFinished` | Optional completion callback. When supplied, it is invoked after the finished-conversation delay; otherwise the player advances to the next round. |

The component maintains two pieces of local state:

- `round`, initially `0`, selects the current playback cycle.
- `answered`, initially `null`, stores `{ round, answer }`, where `answer` is either `approved` or `rejected`.

The answer is only applied when its stored round equals the current round. This prevents a response from an earlier cycle from changing a later scripted conversation.

## Architecture Overview

The player is an orchestration layer around shared viewport, timing, scripting, identity, and chat-rendering primitives.

```mermaid
flowchart TD
    ConversationData["Demo Conversation Data"] --> FrameBuilder["demoConversationFrames"]
    VisitorState["Asker and Selected Answer"] --> FrameBuilder
    ClockState["Conversation Start Timestamp"] --> FrameBuilder
    FrameBuilder --> ScriptedStream["useScriptedStream"]
    Viewport["useInView"] --> Autoplay["useAutoplay"]
    Autoplay --> ScriptedStream
    ScriptedStream --> MessageList["ChatMessageList"]
    AgentIdentity["Agent Identity"] --> MessageList
    Autoplay --> FinishTimer["useResumableTimeout"]
    ScriptedStream --> FinishTimer
    FinishTimer --> Completion["onFinished or Next Round"]
    MessageList --> VisitorActions["Approve or Reject"]
    VisitorActions --> AnswerState["Answered Round State"]
    AnswerState --> FrameBuilder
```

### Main Collaborators

- **`useInView`** supplies a ref and an `inView` signal. The player uses a `0.3` threshold, so playback can start when approximately thirty percent of the player is visible.
- **`useAutoplay`** turns visibility into a playback policy. Its `playing` state controls whether the scripted stream advances, and its `holdProps` are spread onto the root container so the shared autoplay behavior can manage interaction and holding.
- **`demoConversationFrames`** converts conversation data, visitor identity, answer state, and a timestamp into the ordered frames consumed by the player.
- **`useScriptedStream`** exposes the currently revealed frame. The player passes the current round, enables playback, and pauses advancement when autoplay is not playing.
- **`ChatMessageList`** renders the current frame's messages and typing state using the product chat presentation layer.
- **`AgentAvatar`** supplies a fallback assistant face when the supplied agent is not one of the recognized `ASSISTANT_TYPE` values.
- **`useResumableTimeout`** holds the final frame for `FINISHED_MS`, which is seven seconds, and then either calls the host completion callback or increments the round.

## Playback Lifecycle

A player instance follows this lifecycle:

```mermaid
stateDiagram-v2
    [*] --> WaitingForViewport
    WaitingForViewport --> Playing : "inView and autoplay enabled"
    Playing --> Paused : "autoplay is held"
    Paused --> Playing : "autoplay resumes"
    Playing --> Answered : "visitor selects approval or rejection"
    Answered --> Playing : "selected answer releases autoplay"
    Playing --> Finished : "last frame is visible"
    Finished --> Completed : "seven second timeout elapses and onFinished exists"
    Finished --> Playing : "seven second timeout elapses and next round starts"
    Completed --> [*]
```

### 1. Establish Visibility and Autoplay

`useInView<HTMLDivElement>({ threshold: 0.3 })` attaches a ref to the root flex container. The resulting `inView` value is passed to `useAutoplay`. This keeps a demo from consuming playback time while it is outside the visitor's view and lets the shared autoplay behavior control whether the stream is currently playing.

### 2. Build the Frame Sequence

The component captures a single ISO timestamp when it mounts. That timestamp is passed as `at` to `demoConversationFrames` and remains stable for the instance. The frame list is memoized from the conversation, asker identity, answer, and timestamp.

The answer is derived as follows:

```typescript
const answer = answered?.round === round ? answered.answer : null;
```

Consequently, a round starts without an answer, and only a response selected during that round is included when the frame sequence is rebuilt.

### 3. Reveal Frames as a Stream

`useScriptedStream(frames, round, true, !auto.playing)` receives the complete scripted sequence but returns only the frame currently visible to the visitor. The fourth argument pauses progression when autoplay is not playing. The returned frame supplies both `messages` and `typing` to the chat renderer.

### 4. Render the Chat Surface

The player renders a full-width `ChatMessageList` inside a flexible column. It uses a synthetic dialog identifier composed of the conversation identifier and round:

```text
<conversation id>:<round>
```

The list is configured for a client approval variant, named turns, and unrestricted page-level overscroll. The last setting is intentional: the page should continue scrolling naturally while the visitor is over the demo.

### 5. Handle Visitor Decisions

The player creates two action handlers with a shared factory:

- `approve` stores `approved` for the current round.
- `reject` stores `rejected` for the current round.

Both handlers call `release()` from the autoplay controller after recording the choice. This allows an interaction that temporarily holds autoplay to continue the scripted exchange immediately after the visitor responds.

### 6. Complete or Repeat

The final frame is identified by reference equality with the last element in `frames`. Once the final frame is active and autoplay is playing, `useResumableTimeout` starts a seven-second delay. When the delay elapses:

- If `onFinished` is provided, it is called and the host owns what happens next.
- Otherwise, `round` increments and a new frame sequence is generated for the next cycle.

The timeout's reset key is `${round}:${finished}`, so changing rounds or leaving the finished state resets the completion wait.

## Data and Event Flow

```mermaid
sequenceDiagram
    participant Visitor
    participant Player as "Chat Demo Conversation Player"
    participant View as "Viewport and Autoplay Hooks"
    participant Script as "Conversation Script Utilities"
    participant Stream as "Scripted Stream Hook"
    participant List as "Chat Message List"
    participant Timer as "Completion Timer"

    Player->>View: Observe root container at 30 percent visibility
    View-->>Player: Return inView and playing
    Player->>Script: Build frames with conversation, asker, answer, and timestamp
    Script-->>Player: Return ordered frames
    Player->>Stream: Provide frames, round, and pause state
    Stream-->>Player: Return current frame and typing state
    Player->>List: Render messages, identity, and actions
    Visitor->>List: Select approve or reject
    List-->>Player: Invoke selected action
    Player->>Player: Store answer for current round
    Player->>View: Release autoplay hold
    Player->>Script: Rebuild frames with the selected answer
    Stream-->>Player: Continue with answer-aware frame sequence
    Stream-->>Player: Mark final frame active
    Player->>Timer: Start seven-second resumable delay
    Timer-->>Player: Delay elapsed
    alt Host supplied onFinished
        Player-->>Visitor: Notify host that playback finished
    else No completion callback
        Player->>Player: Increment round and restart scripted playback
    end
```

## Rendering and Identity Behavior

The assistant identity is resolved before rendering:

```typescript
const assistantType = Object.values(ASSISTANT_TYPE).find(known => known === agent);
```

When the supplied `agent` matches a known assistant type, the player passes `assistantType` to `ChatMessageList` and leaves `assistantIcon` undefined so the chat renderer can draw its standard identity. When it does not match, the player passes an `AgentAvatar` sized with `CHAT_MESSAGE_FACE_PX`. This lets demos introduce an arbitrary agent without requiring that identity to be part of the chat renderer's built-in enumeration.

The visitor identity is forwarded to the frame builder only when the asker has a name. An avatar URL may accompany that name. The `nameEveryTurn` option makes the speaker identity explicit throughout the demonstration, which is useful when a visitor is encountering the displayed people for the first time.

## Performance and Visibility Considerations

The source file places the player in its own module because the conversation brings the chat renderers with it. A page therefore pays for those renderers when the demo is about to be viewed rather than as part of unrelated page rendering.

At runtime, the component also limits unnecessary work by:

- Memoizing the generated frame sequence.
- Memoizing the action object until the round or autoplay release function changes.
- Pausing scripted progression when autoplay is not active.
- Resuming the completion timeout rather than discarding elapsed time when autoplay is temporarily held.
- Reusing `ChatMessageList` rather than implementing a separate demo-only message renderer.

## Dependency Boundaries

Chat Demo Conversation Player belongs to the chat presentation area of the OpenFrame OSS Library. The surrounding module tree identifies these closely related capabilities:

- The chat demo conversation module supplies the shared conversation props contract.
- The chat demo conversation script utility supplies frame construction.
- The chat scripted-stream hook supplies timed frame progression.
- The chat message list and chat message layout supply standard message rendering and face sizing.
- The agent-mark component supplies fallback agent presentation.
- The UI autoplay, in-view, and resumable-timeout hooks supply lifecycle control.
- The chat types module supplies the assistant identity values used to select built-in rendering.

Those capabilities are dependencies of the library component, not network services owned by the player. The player itself remains a client-side presentation component and does not directly depend on the NATS transport, dialog stores, or live chat stream adapters.

## Failure Modes and Edge Cases

### Player Is Not Visible

The scripted stream is paused while autoplay is not playing. This prevents the demo from racing through its scripted content while the visitor is elsewhere on the page.

### Unknown Agent Identity

An agent that is not found in `ASSISTANT_TYPE` is still rendered through `AgentAvatar`. The component therefore degrades to a generic agent identity rather than omitting the assistant face.

### Answer From an Older Round

The round check on `answered` prevents an old approval or rejection from contaminating a subsequent cycle. If the current round changes, the old answer resolves to `null`.

### Completion Callback Is Absent

The player is self-repeating when no callback is supplied. After the final frame remains visible for seven seconds, it increments the round and starts the next scripted cycle.

### Completion Callback Is Present

The player stops delegating progression to itself after the delay and calls `onFinished`. The host can then remove the demo, switch to another scenario, or perform any other page-specific action.

## Maintenance Guidance

When changing this component, preserve the following invariants:

1. Keep frame generation deterministic for the same conversation, timestamp, asker, answer, and round inputs.
2. Keep answers scoped to their originating round.
3. Do not bypass the shared `ChatMessageList`; demo output should remain visually and behaviorally aligned with product chat.
4. Keep the final-frame delay resumable so autoplay holds do not produce abrupt completion.
5. Preserve the fallback avatar path for agents outside the built-in assistant enumeration.
6. Avoid introducing live transport or persistence concerns into this scripted playback component.

For implementation details and the authoritative source, see the [`DemoConversationPlayer` implementation in the OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/demo-conversation-player.tsx).

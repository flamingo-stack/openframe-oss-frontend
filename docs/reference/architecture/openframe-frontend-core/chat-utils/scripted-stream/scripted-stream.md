# Scripted Stream

The Scripted Stream module converts a stored chat conversation into deterministic playback frames. These frames let a chat surface replay a conversation with the same broad cadence as a live stream: an optional thinking pause, token-by-token assistant text, progressively revealed tool or approval parts, and a final idle state.

The implementation is supplied by the OpenFrame Frontend Core library and is consumed by applications through the library artifact `@flamingo-stack/openframe-frontend-core`. It is intended for preview and demonstration experiences such as embedded chat previews, marketing demonstrations, documentation, and onboarding tours rather than network-backed message delivery.

## Module Location

- **Library:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** [`scripted-stream.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/scripted-stream.ts)
- **Exported components:** `StreamFrame`, `buildStreamFrames`
- **Primary input:** an ordered array of `ChatMessage` values
- **Primary output:** an ordered array of `StreamFrame` values

## Responsibilities

The module has one central responsibility: transform complete conversation data into the partial message states required to animate a chat interface.

It specifically:

- Preserves non-assistant messages as complete turns.
- Adds a thinking frame before an assistant turn when earlier content is already visible.
- Reveals assistant text one whitespace-preserving token at a time.
- Makes source parts available from the first assistant text frame without adding a separate visual step for them.
- Adds non-text assistant parts, such as tool or approval parts, as complete parts in their own frames.
- Emits idle frames between turns and at the end of each assistant turn.
- Keeps the typing indicator active throughout the replay until the terminal frame.
- Produces stable frame counts for a shared message prefix, allowing a host to append a continuation without changing the existing prefix's playback structure.

## Architecture Overview

The module is a small pure transformation layer. It does not own a timer, network connection, renderer, or chat store. A playback host advances through the returned frames using each frame's delay and supplies the current `messages`, `phase`, and `typing` values to a chat surface.

```mermaid
flowchart LR
    Conversation["Stored Chat Conversation"] --> Builder["buildStreamFrames"]
    Builder --> Frames["Ordered StreamFrame Array"]
    Frames --> Clock["Playback Clock"]
    Clock --> Surface["Chat Surface"]
    Protocol["ChatMessage and ChatPart Types"] --> Builder
    Phase["StreamingPhase Type"] --> Builder
```

The implementation lives in the shared library so multiple hosts can use the same replay semantics. The source describes pairing the builder with `useScriptedStream`, but that playback hook is outside the supplied module and is not reimplemented here.

## Public Components

### `StreamFrame`

`StreamFrame` describes one renderable step in the replay.

| Field | Type | Meaning |
| --- | --- | --- |
| `messages` | `ChatMessage[]` | The partial conversation visible at this step. |
| `phase` | `StreamingPhase` | The logical stream phase, such as `thinking`, `streaming`, or `idle`. |
| `typing` | `boolean` | Whether the chat surface should treat the replay as actively typing. |
| `delayMs` | `number` | How long the playback host should hold this frame before advancing. |

The `messages` array is copied when a frame is created. This prevents later updates to the builder's working arrays from changing already-created frames.

### `buildStreamFrames`

```typescript
function buildStreamFrames(messages: ChatMessage[]): StreamFrame[]
```

`buildStreamFrames` is deterministic: the same ordered message list produces the same frame sequence and timing values. It maintains a working list of revealed messages, adds frames as the conversation progresses, and returns the complete playback script.

## Playback Model

The builder processes messages in order. The following diagram shows the normal path for a conversation containing a user turn followed by an assistant turn with text and a non-text part.

```mermaid
flowchart TD
    Start["Next Chat Message"] --> RoleCheck{"Assistant Turn?"}
    RoleCheck -->|"No"| UserFrame["Append Complete Message"]
    UserFrame --> UserIdle["Idle Frame, 480 ms"]
    RoleCheck -->|"Yes"| ExistingCheck{"Earlier Content Exists?"}
    ExistingCheck -->|"Yes"| Thinking["Thinking Frame, 550 ms"]
    ExistingCheck -->|"No"| Parts["Process Assistant Parts"]
    Thinking --> Parts
    Parts --> PartType{"Part Type"}
    PartType -->|"Text"| Tokenize["Reveal Preserved-Whitespace Token"]
    Tokenize --> TextFrame["Streaming Frame, 55 ms"]
    TextFrame --> MoreText{"More Text Tokens?"}
    MoreText -->|"Yes"| Tokenize
    MoreText -->|"No"| MoreParts{"More Parts?"}
    PartType -->|"Source"| MoreParts
    PartType -->|"Tool or Approval"| PartFrame["Streaming Frame, 340 ms"]
    PartFrame --> MoreParts
    MoreParts -->|"Yes"| Parts
    MoreParts -->|"No"| AssistantIdle["Idle Frame, 240 ms"]
    UserIdle --> Start
    AssistantIdle --> Start
```

## Timing Constants

The implementation uses fixed delays to create a readable, lightweight replay cadence.

| Constant | Value | Applied To |
| --- | ---: | --- |
| `THINK_MS` | 550 ms | Thinking pause before an assistant turn with existing content. |
| `TOKEN_MS` | 55 ms | Each revealed text token. |
| `USER_MS` | 480 ms | Dwell after a complete non-assistant turn. |
| `PART_MS` | 340 ms | A newly revealed non-text assistant part. |
| `POST_MS` | 240 ms | Dwell after a complete assistant turn. |

These values are internal implementation details. Consumers receive the resulting `delayMs` values and should use those values rather than duplicating the constants.

## Message Processing

### Non-Assistant Messages

Any message whose role is not `assistant` is treated as a complete turn:

1. The message is appended to the revealed message list.
2. An `idle` frame is emitted.
3. The frame holds for `USER_MS` milliseconds.

This branch intentionally does not tokenize the message. User messages therefore appear all at once, matching the expected conversational pattern in which the user has already submitted the turn.

### Assistant Messages

Assistant messages are processed as an ordered collection of parts:

1. If the conversation already contains visible content, emit a `thinking` frame with `typing` set to `true` and a `THINK_MS` delay.
2. Copy source parts into the assistant message's initial part collection.
3. Process every part in its original order.
4. Stream text parts token by token.
5. Add non-text, non-source parts as complete parts.
6. Add the complete assistant message to the revealed list.
7. Emit an `idle` post-turn frame with a `POST_MS` delay.

The first assistant turn does not emit an empty thinking frame. This avoids briefly showing an empty-state surface before the opening assistant message appears.

## Part Handling

### Source Parts

Source parts are identified with `isSourcePart`. They are copied into the assistant message before the visible part-processing loop begins. They do not produce a frame by themselves and do not add their own delay.

This models the live-wire behavior described by the implementation: source metadata is present from the first assistant text frame even though it does not independently render as a streamed part.

### Text Parts

Text is revealed incrementally. The private tokenizer uses the pattern `\\s*\\S+\\s*`, which keeps surrounding whitespace attached to each token. For example, the text `a b` becomes tokens equivalent to `a ` and `b`.

Preserving whitespace has two important effects:

- Rejoining the revealed prefix reproduces the original spacing.
- Streaming does not introduce or remove spaces at token boundaries.

Each text token creates a `streaming` frame. The current text part has `state: 'streaming'` during these intermediate frames. Once the part is fully revealed, the original complete part replaces the temporary streaming version in the working representation.

### Tool and Approval Parts

Every assistant part that is neither a source part nor a text part is treated as a complete pop-in. The part is appended in full, and a `streaming` frame is emitted with a `PART_MS` delay.

This behavior supports visual cards and other structured assistant output without attempting to tokenize or partially reconstruct their payloads.

## State and Phase Semantics

`phase` describes the logical operation represented by a frame:

| Phase | Typical Frames | Purpose |
| --- | --- | --- |
| `thinking` | Pre-assistant pause | Indicates that the assistant is preparing a response. |
| `streaming` | Text-token and structured-part frames | Indicates that assistant output is being assembled. |
| `idle` | User-turn, post-assistant, and terminal frames | Indicates that no new content is being assembled in that step. |

The `typing` field is intentionally separate from `phase`. After all frames have been created, the implementation sets `typing` to `true` for every frame except the final frame. This prevents the typing indicator from blinking off between streamed parts or turns, while leaving `phase` accurate for other logic.

A chat renderer may still suppress its visual loader for a frame whose final part represents a pending approval. The builder does not make that renderer-specific decision; it only supplies the replay state.

## Data Flow Through a Replay

```mermaid
sequenceDiagram
    participant Host as "Playback Host"
    participant Builder as "buildStreamFrames"
    participant Surface as "Chat Surface"
    Host->>Builder: "Provide ordered ChatMessage[]"
    Builder->>Builder: "Create partial message snapshots"
    Builder-->>Host: "Return StreamFrame[]"
    loop "For each frame"
        Host->>Surface: "Render messages, phase, and typing"
        Host->>Host: "Wait delayMs"
    end
    Host->>Surface: "Render terminal idle frame"
```

## Determinism and Continuations

Frame generation is prefix-stable for a given conversation prefix. The builder processes the input from the beginning and uses fixed rules for every message and part. Consequently, appending a continuation after an existing script preserves the frames generated for the shared prefix.

This matters for interactive demonstrations that pause at a tool or approval step and then append a follow-up assistant response. The host can rebuild the script with the extended message list without changing the previously established cadence for the messages that were already present.

The builder does not itself resume playback, persist a cursor, or detect approval actions. Those responsibilities belong to the playback host and the surrounding chat experience.

## Edge Cases

### Empty Input

When the input contains no messages, the builder emits one terminal frame with:

- An empty `messages` array.
- `phase: 'idle'`.
- `typing: false` after terminal normalization.
- `delayMs: 0`.

This guarantees that callers always receive at least one frame.

### Assistant Message Without Visible Text

An assistant message containing only source, tool, or approval parts still follows the assistant processing path. Source parts are included in the constructed assistant message without a separate frame; other parts create their own structured-part frames. The completed assistant message then receives the normal post-turn idle frame.

### Assistant Message With No Previous Content

The first assistant message skips the thinking frame. This prevents an empty message list from being displayed before the first visible assistant content.

### Multiple Text Parts

Text parts are processed in their original order. Each text part is streamed independently, while the same constructed assistant message carries the already revealed parts forward into subsequent frames.

### Whitespace-Only Text

The tokenizer returns no matches for whitespace-only text. The part is initially represented as an empty streaming text part, but no token frame is emitted for it; processing then continues with later parts and the final complete part state.

## Integration Guidance

A consumer should:

1. Obtain a complete, ordered `ChatMessage[]` conversation.
2. Call `buildStreamFrames` once for the replay script.
3. Advance through the returned frames using `delayMs`.
4. Render each frame's `messages` with the normal chat message surface.
5. Pass `phase` and `typing` to the same state or presentation paths used by live streaming.
6. Stop after rendering the terminal frame, where `typing` is `false`.

```typescript
const frames = buildStreamFrames(conversation);

for (const frame of frames) {
  renderChat({
    messages: frame.messages,
    phase: frame.phase,
    typing: frame.typing,
  });
  await wait(frame.delayMs);
}
```

The example illustrates the contract only. The module does not provide `renderChat` or `wait`; a host supplies those mechanisms, normally through a playback hook or UI scheduler.

## Testing Considerations

Tests for consumers of Scripted Stream should verify observable frame behavior rather than private helper implementation details. Useful cases include:

- Empty input produces exactly one idle frame with zero delay.
- User messages appear whole and receive the user dwell delay.
- A first assistant turn does not create an empty thinking frame.
- Later assistant turns create a thinking frame before their content.
- Text frames preserve the original whitespace when their partial text values are concatenated.
- Source parts do not create standalone frames but are present in the assistant message from the first text frame.
- Tool and approval parts appear as complete parts with the structured-part delay.
- Intermediate frames keep `typing` enabled and the terminal frame disables it.
- The returned message snapshots do not change after later frames are created.
- Rebuilding from a shared prefix produces the same prefix frame sequence.

## Ownership and Dependencies

The module is implemented in the OpenFrame Frontend Core library and depends on shared chat protocol definitions for `ChatMessage`, `ChatPart`, and `isSourcePart`, plus the shared `StreamingPhase` type. It has no direct dependency on transport, timers, persistence, or a rendering framework.

At runtime, the application supplies the playback clock and chat surface. This separation lets the same scripted conversation drive different hosts while preserving one canonical interpretation of stream cadence.

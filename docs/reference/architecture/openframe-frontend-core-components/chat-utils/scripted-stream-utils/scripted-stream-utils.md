# Scripted Stream Utils

## Overview

The Scripted Stream Utils module converts a stored chat conversation into a deterministic sequence of mock-stream frames. The frames let a preview, onboarding tour, marketing demo, or embedded chat surface behave like a live conversation without opening a network stream.

The module is implemented by `buildStreamFrames` in the OpenFrame OSS Library's `scripted-stream.ts` source file. This repository consumes that library through the pinned npm artifact `@flamingo-stack/openframe-frontend-core` version `0.0.1124`.

[View the Scripted Stream Utils source in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/scripted-stream.ts)

## Purpose

A live chat stream gradually changes several independent aspects of a conversation:

- A user message appears as a complete turn.
- The assistant enters a thinking state.
- Assistant text is revealed incrementally while retaining its original whitespace.
- Tool, approval, and other non-text parts appear as complete cards.
- A completed turn remains visible for a short reading interval.
- The conversation returns to an idle state.

Scripted Stream Utils reproduces that cadence from an existing `ChatMessage[]`. It produces data rather than rendering UI, so the same playback frames can drive different chat surfaces and host applications.

## Module Boundaries

The module has one primary utility and three public contracts:

| Component | Responsibility |
| --- | --- |
| `StreamFrame` | Describes one snapshot of visible messages and its playback state. |
| `StreamFramesOptions` | Allows callers to customize non-text part and completed-answer delays. |
| `buildStreamFrames` | Expands a complete conversation into ordered playback frames. |

The implementation also uses private helpers for tokenization and in-place part identity. Those helpers are intentionally not part of the public module contract.

## Architecture Overview

The utility sits between a scripted conversation and a playback consumer. A playback clock, such as the library's `useScriptedStream` integration described in the source comments, can advance through the resulting array and publish each frame to a chat surface.

```mermaid
flowchart LR
    Script["Stored ChatMessage Conversation"] --> Builder["buildStreamFrames"]
    Builder --> Frames["Ordered StreamFrame Array"]
    Frames --> Clock["Scripted Playback Clock"]
    Clock --> Surface["Chat Preview or Embedded Surface"]
    Protocol["Chat Protocol Types"] --> Builder
    Surface --> Indicator["Typing and Streaming Indicators"]
```

The module does not fetch messages, schedule timers, render cards, or mutate a server conversation. It only creates immutable snapshots and delay metadata. Those responsibilities remain with the caller and the chat rendering layer.

## Public Data Contracts

### Stream Frame

`StreamFrame` is the unit of playback:

- `messages: ChatMessage[]` is the partial conversation visible at the frame.
- `phase: StreamingPhase` describes the logical stream state, such as `thinking`, `streaming`, or `idle`.
- `typing: boolean` controls the chat typing indicator for the frame.
- `delayMs: number` tells the playback consumer how long to hold the frame before advancing.

The message array is copied when a frame is pushed. This prevents later construction of the conversation from changing an already-created frame.

### Stream Frames Options

`StreamFramesOptions` contains two optional pacing hooks:

- `partHoldMs(part)` overrides the delay for an individual non-text part. Returning `undefined` uses the normal part delay.
- `answerHoldMs` overrides the dwell time after an assistant message is complete. Its default is the module's quick replay pace.

Text-token pacing and user-turn pacing are fixed constants in the library implementation. They are deliberately not exposed as options, which keeps scripted replays visually consistent across consumers.

## Playback Pipeline

The builder processes messages in order and maintains a `revealed` list containing the conversation visible so far.

```mermaid
flowchart TD
    Start["Read Next Chat Message"] --> Role{{"Assistant Message?"}}
    Role -->|"No"| User["Append Complete User or Non Assistant Turn"]
    User --> UserFrame["Emit Idle Frame"]
    Role -->|"Yes"| Think["Emit Thinking Frame When Content Exists"]
    Think --> Parts["Process Assistant Parts in Order"]
    Parts --> Text{{"Text Part?"}}
    Text -->|"Yes"| Tokens["Reveal Tokens One at a Time"]
    Text -->|"No"| Card["Insert or Replace Complete Part"]
    Tokens --> More{{"More Parts?"}}
    Card --> More
    More -->|"Yes"| Parts
    More -->|"No"| Complete["Append Complete Assistant Message"]
    Complete --> Idle["Emit Final Idle Frame for Turn"]
    UserFrame --> Next{{"More Messages?"}}
    Idle --> Next
    Next -->|"Yes"| Start
    Next -->|"No"| Finish["Return Frames with Terminal Typing State"]
```

## Message Processing

### User and Non-Assistant Turns

Any message whose role is not `assistant` is appended to the visible conversation as a complete message. The builder emits an `idle` frame with a `USER_MS` hold. This makes user turns land immediately while giving the replay a short pause before the next assistant turn begins.

### Assistant Thinking State

Before an assistant turn, the builder emits a `thinking` frame only if there is already visible content. Suppressing an empty first frame avoids briefly rendering an empty-state view before the opening assistant message.

The thinking frame uses `THINK_MS` as its delay and reports `typing: true` while the assistant is preparing its response.

### Source Parts

Source parts are copied into the assistant message's initial working part list. They do not produce their own visible playback frame because the source metadata is treated as present from the first assistant token, matching the live wire behavior.

### Text Parts

Text is split into tokens that retain surrounding whitespace. For example, a phrase such as `a b` is divided into pieces equivalent to `a ` and `b`, so concatenating the revealed prefix reproduces the original spacing exactly.

For each token, the builder emits a `streaming` frame with:

- The assistant message under construction.
- The accumulated text prefix.
- The part state set to `streaming`.
- A `TOKEN_MS` delay.

After the final token, the original complete text part replaces the temporary streaming part in the completed message.

### Tool And Approval Parts

Non-text parts, including tool and approval parts, are inserted as complete units. Each insertion emits a `streaming` frame with the normal `PART_MS` delay or the value returned by `partHoldMs`.

A part can update an existing card rather than append a duplicate. The private `identityOf` helper identifies tool parts by `toolCallId` and other identifiable parts by their `type` and string `id`. If the same identity appears again, the newer part replaces the existing part in its current position.

## Timing Model

The source defines the following replay cadence:

| Constant | Default duration | Use |
| --- | ---: | --- |
| `THINK_MS` | 550 ms | Pause before an assistant response when content is already visible. |
| `TOKEN_MS` | 55 ms | Hold each newly revealed text token. |
| `USER_MS` | 480 ms | Hold a complete user or non-assistant turn. |
| `PART_MS` | 340 ms | Hold a newly inserted or replaced non-text part. |
| `POST_MS` | 240 ms | Hold a completed assistant answer by default. |

These values create a readable, quick replay rather than a literal reconstruction of network timing. `partHoldMs` and `answerHoldMs` are available when a particular demo needs a different emphasis.

## Typing Indicator Semantics

After all frames are constructed, the builder sets `typing` to `true` on every frame except the terminal frame. This is intentionally broader than the individual frame phase:

- `phase` remains accurate for stream logic and rendering decisions.
- `typing` remains continuously active across turns and token frames.
- The indicator does not blink off between an assistant turn and the next turn.
- The final frame is the only frame with `typing: false`.

The chat message list may still hide its visual streaming loader when the last part represents a pending approval. That allows the rendering layer to distinguish an agent paused for a decision from an agent still producing output.

## Edge Cases and Invariants

### Empty Conversation

If the input contains no messages, the builder emits one idle frame with an empty message list and a zero delay. Consumers can therefore assume that the returned array is never empty.

### First Assistant Turn

An assistant message at the beginning of a script does not produce an empty thinking frame. Its text or non-text parts begin the replay directly.

### Empty Text

The tokenizer returns no tokens for an empty string. The builder still creates the working text part and then restores the original complete part, without generating meaningless token frames.

### Whitespace Preservation

Tokenization keeps leading and trailing whitespace with each token. The resulting streamed text is therefore equivalent to the stored text when all tokens have been revealed.

### Repeated Part Identity

A repeated tool call or identified data part updates the existing position in the working assistant message. This models a card that changes state, such as a tool finishing or an approval becoming resolved.

### Deterministic Prefixes

The number and order of frames for a given message prefix are deterministic. A host can append a continuation after an approval or other pause without changing the frames already produced for the shared prefix.

## Integration Flow

A typical consumer supplies a canned conversation, builds frames once, and lets a playback clock publish each frame at its `delayMs`. The consumer should treat frames as snapshots and should not mutate their message arrays.

```typescript
import { buildStreamFrames } from '@flamingo-stack/openframe-frontend-core/components/chat/utils/scripted-stream';

const frames = buildStreamFrames(scriptedMessages, {
  answerHoldMs: 800,
  partHoldMs: part => (part.type === 'approval' ? 1200 : undefined),
});

for (const frame of frames) {
  // A playback clock normally waits for frame.delayMs before publishing the next frame.
  renderChat(frame.messages, frame.phase, frame.typing);
}
```

The exact package export path should follow the consuming application's configured library exports. The example illustrates the public utility and options rather than prescribing an application-specific import alias.

## Dependency Context

Scripted Stream Utils depends on the OpenFrame chat protocol's message model:

- `ChatMessage` supplies roles and ordered message parts.
- `ChatPart` represents text, source, tool, approval, and other chat content.
- `isSourcePart` identifies metadata that is visible from the beginning of an assistant turn.
- `isToolPart` identifies parts whose `toolCallId` provides stable in-place identity.
- `StreamingPhase` supplies the phase values consumed by the chat rendering pipeline.

The module is part of the reusable `@flamingo-stack/openframe-frontend-core` library rather than a host application. That placement allows marketing demos, documentation surfaces, onboarding flows, and embedded chat consumers to share one replay algorithm.

## Related Library Components Used by the Module

The provided module tree places Scripted Stream Utils beside several chat playback and rendering areas in OpenFrame OSS Library. The most direct runtime relationship is with the scripted-stream playback hook mentioned in the source comments. Chat stream components consume the resulting message snapshots and phase metadata, while chat protocol types define the input and output shapes.

The module also appears alongside shared UI contracts such as `DurationInputProps`, `EntityImageProps`, and `EscapeLayer` in the generated component inventory. Those components are not dependencies of `buildStreamFrames`; they are separate library exports included in the same broader component grouping and should not be treated as part of the stream-building algorithm.

## Operational Guidance

- Build frames from a stable script before playback starts.
- Use `answerHoldMs` when a demo needs readers to have more time with a completed answer.
- Use `partHoldMs` for individual cards that need a longer pause, especially approval states.
- Preserve the returned frame order; it represents the intended conversation chronology.
- Keep the playback clock responsible for timing and cancellation rather than adding timers to `buildStreamFrames`.
- Do not use the utility as a network-stream parser. It assumes that the complete scripted messages are already available.

## Source Reference

The primary implementation and its inline behavioral documentation are maintained in the OpenFrame OSS Library:

[Scripted Stream Utils implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/scripted-stream.ts)

# Scripted Stream Hook

The Scripted Stream Hook provides deterministic, timed playback for chat content that has already been converted into stream frames. It lets a chat surface present a precomputed response progressively, as if the response were arriving from a live stream, without coupling playback to a particular message or rendering model.

The module is part of `@flamingo-stack/openframe-frontend-core`, consumed by the OpenFrame OSS Frontend application through the pinned package reference `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`. The implementation is maintained in the OpenFrame OSS Library:

- [Scripted Stream Hook source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/hooks/use-scripted-stream.ts)
- [Scripted Stream utility source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/scripted-stream.ts)

## Purpose and Scope

Scripted Stream Hook owns the playback clock and cursor for a sequence of `StreamFrame` values. It does not render messages, fetch data, open a network stream, or prescribe a chat message shape. Instead, the caller supplies frames and maps the selected frame into the surface-specific state used by its renderer.

Its responsibilities are:

- Selecting the current frame.
- Waiting for the current frame's `delayMs` before advancing.
- Parking on the final frame after playback completes.
- Restarting only when the conversation identity changes.
- Resuming when additional frames are appended to the same conversation.
- Respecting the user's reduced-motion preference.
- Providing a deterministic empty state when no frames are available.

## Architecture Overview

The hook is a small stateful adapter between frame construction and chat presentation. Frame construction belongs to `buildStreamFrames`; playback belongs to `useScriptedStream`; presentation remains the responsibility of the consuming chat surface.

```mermaid
flowchart LR
    Messages["Chat messages"] --> Builder["buildStreamFrames"]
    Builder --> Frames["StreamFrame array"]
    Frames --> Hook["useScriptedStream"]
    Identity["Conversation resetKey"] --> Hook
    Motion["prefers-reduced-motion"] --> Hook
    Hook --> Selected["Selected frame"]
    Selected --> Surface["Chat surface mapping"]
    Surface --> User["Rendered conversation"]
```

The hook is shipped by the OpenFrame OSS Library and run by applications that consume the library. The frontend repository therefore integrates this module rather than defining its implementation locally.

## Core Components

### `useScriptedStream`

`useScriptedStream(frames, resetKey, enabled = true)` is a client-side React hook that returns one `StreamFrame` from the supplied sequence.

The hook uses two pieces of React state:

- A frame index, which identifies the frame currently being displayed.
- A reduced-motion flag, synchronized with the browser's `prefers-reduced-motion` media query.

It uses an effect for media-query subscription and another effect for timed frame advancement. The source file is marked as a client module because it reads browser APIs and uses React hooks.

### `StreamFrame`

`StreamFrame` is the shared frame contract used by the hook and the frame builder. The documented fields are:

| Field | Role |
| --- | --- |
| `messages` | The messages visible at this point in playback. The caller maps them to its own chat shape. |
| `phase` | The semantic phase of the scripted response, such as an active or idle state. |
| `typing` | Whether the surface should represent the assistant as typing. |
| `delayMs` | How long the current frame remains visible before advancing. |

The hook does not mutate the frame contents. It only chooses which frame is visible.

### `buildStreamFrames`

`buildStreamFrames(messages)` creates the prebuilt sequence consumed by the hook. The utility is intentionally separate from playback: the same deterministic frame list can be passed through different presentation surfaces, and the hook can resume from a shared prefix when a conversation receives appended content.

The builder also uses the chat utility `isSourcePart` while determining how message content contributes to the scripted sequence. Details of message rendering remain outside this module.

## Frame Playback Model

Each frame has its own hold duration. The selected frame is returned immediately, then the hook schedules a timeout using that frame's `delayMs`. When the timeout expires, the index advances by one. The index is clamped to the final frame, so completed playback remains stable rather than cycling or returning `undefined`.

```mermaid
stateDiagram-v2
    [*] --> FirstFrame
    FirstFrame --> Waiting: "frame delayMs"
    Waiting --> NextFrame: "timeout expires"
    NextFrame --> Waiting: "more frames"
    NextFrame --> Complete: "last frame reached"
    Complete --> Complete: "park on final frame"
```

The effective playback condition is:

```text
playing = enabled AND NOT reducedMotion AND frames.length > 0
```

When `playing` is false, the hook returns the final frame immediately. This covers disabled playback, reduced-motion playback, and an empty frame list without starting a timer.

## Conversation Reset and Continuation

`resetKey` identifies the conversation whose scripted playback is being shown. A change to this value resets the frame index to zero during render using React's prop-change state adjustment pattern. This prevents the previous conversation's final frame from flashing while an effect-based reset is waiting to run.

The distinction between identity changes and content growth is important:

- **New conversation:** change `resetKey`; playback starts at the first frame.
- **Same conversation grows:** retain `resetKey`; the existing index is preserved.
- **Approval or continuation appends frames:** the playback effect runs again. If the cursor was parked on the previous final frame, the newly available frames can continue playback.
- **Shorter frame list arrives temporarily:** the selected index is clamped to the new last frame.

```mermaid
flowchart TD
    Input["New frames or conversation state"] --> IdentityCheck{"Conversation identity changed?"}
    IdentityCheck -->|"Yes"| Reset["Set index to first frame"]
    IdentityCheck -->|"No"| Preserve["Preserve current index"]
    Reset --> Select["Select clamped frame"]
    Preserve --> Select
    Select --> GrowthCheck{"More frames available?"}
    GrowthCheck -->|"Yes"| Schedule["Schedule current delayMs"]
    GrowthCheck -->|"No"| Park["Return final frame"]
    Schedule --> Advance["Advance after timeout"]
    Advance --> Select
```

## Reduced Motion and Disabled Playback

On the client, the hook reads the `prefers-reduced-motion: reduce` media query and subscribes to its `change` event. If the preference is active, the hook returns the last frame with all content revealed and an idle presentation state supplied by the frame builder.

The subscription is removed when the hook unmounts. The implementation also handles environments where `matchMedia` or its event methods are unavailable by falling back to the current preference helper and skipping the subscription.

Passing `enabled = false` has the same playback result as reduced motion: no timer is created and the final frame is returned. This is useful for previews, tests, or surfaces that should display the complete scripted response immediately.

## Empty and Boundary Behavior

The hook defines an empty frame with no messages, an idle phase, no typing indicator, and a zero delay. It returns that value when `frames` is empty.

For non-empty input, the returned index is clamped to `frames.length - 1`. This protects against transient prop changes where a shorter frame list arrives before a conversation reset is processed. Timers are cleared when their effect is re-run or unmounted, preventing stale callbacks from advancing a newer playback sequence.

## Data Flow

```mermaid
sequenceDiagram
    participant Caller as "Chat surface"
    participant Builder as "Frame builder"
    participant Hook as "Scripted Stream Hook"
    participant Browser as "Browser timer and media query"
    participant View as "Chat renderer"

    Caller->>Builder: "Provide chat messages"
    Builder-->>Caller: "Return deterministic StreamFrame list"
    Caller->>Hook: "Pass frames, resetKey, enabled"
    Hook-->>View: "Return current frame"
    Hook->>Browser: "Read reduced-motion preference"
    Hook->>Browser: "Schedule frame delayMs"
    Browser-->>Hook: "Timer expires"
    Hook-->>View: "Return next frame"
    View-->>Caller: "Render messages, phase, and typing state"
```

## Integration Contract

A consuming surface should follow this pattern:

1. Build or obtain a deterministic `StreamFrame[]`.
2. Choose a stable `resetKey` representing conversation identity, not message-array identity.
3. Call `useScriptedStream` with the frames and the optional playback flag.
4. Render the returned `messages`, `phase`, and `typing` values using the surface's own chat model.
5. Avoid modifying the returned frame or using a changing object as `resetKey` unless each object identity truly represents a new conversation.

A conceptual usage example is shown below. The exact message mapping is intentionally left to the consuming chat surface because the hook is surface-agnostic.

```typescript
const frames = buildStreamFrames(messages);
const frame = useScriptedStream(frames, conversationId, shouldAnimate);

return renderChatState({
  messages: frame.messages,
  phase: frame.phase,
  typing: frame.typing,
});
```

## Operational Considerations

### Timing

`delayMs` controls client-side presentation timing only. It is not a server timeout, retry policy, or network backoff. Long delays make the interface appear to pause; zero delays advance on the next timer turn while still using the same cleanup and clamping behavior.

### Referential Stability

The playback effect depends on the frame list, the current index, the playback condition, and the final index. A caller should avoid rebuilding an equivalent frame list unnecessarily when it wants uninterrupted playback. When a conversation grows, the new list should preserve the deterministic prefix so the existing cursor continues to represent the same point in the conversation.

### Accessibility

Reduced-motion support is built into the hook rather than delegated to each chat surface. Applications should preserve the returned final state faithfully so users who request reduced motion still see complete content and an idle state without forced animation.

### Rendering Responsibility

The hook exposes state; it does not choose visual treatment. Typing indicators, phase-specific controls, message grouping, source-part presentation, and markdown rendering belong to the consuming chat components and related chat utilities.

## Testing and Troubleshooting

No test files are recorded for this symbol in the available code graph, so behavior should be validated at the consuming-surface level. Useful cases include:

- Empty frames return the empty idle frame.
- A single frame is returned immediately and remains selected.
- Multiple frames advance in `delayMs` order.
- Playback parks on the final frame.
- Changing `resetKey` restarts playback.
- Appending frames without changing `resetKey` resumes from the preserved index.
- A shorter frame list does not cause an out-of-range access.
- `enabled = false` returns the final frame without advancing timers.
- Reduced-motion changes are reflected while the component remains mounted.
- Timer cleanup prevents an old conversation from advancing a new one.

When diagnosing an integration, first inspect the stability of `resetKey` and the frame list. Most apparent playback resets are caused by treating every message update as a new conversation; most apparent stalls are caused by an empty list, disabled playback, reduced-motion preference, or a cursor already parked on the final frame.

## Dependencies and Ownership

| Dependency or boundary | Contribution |
| --- | --- |
| React `useState` | Stores the frame cursor and reduced-motion state. |
| React `useEffect` | Subscribes to media-query changes and manages playback timers. |
| Browser `matchMedia` | Reports the user's reduced-motion preference. |
| Browser `setTimeout` | Advances playback after each frame's delay. |
| `StreamFrame` | Defines the frame data contract. |
| `buildStreamFrames` | Converts chat messages into deterministic scripted frames. |
| `isSourcePart` | Helps the frame builder classify chat message parts. |

The hook and its utility are public, non-private components of `@flamingo-stack/openframe-frontend-core`. The current application dependency is the OpenFrame OSS Frontend app, while the implementation and source documentation belong to the OpenFrame OSS Library.

## Source References

- [Hook implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/hooks/use-scripted-stream.ts)
- [Frame utility implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/scripted-stream.ts)
- [OpenFrame OSS Frontend repository](https://github.com/flamingo-stack/openframe-oss-frontend)

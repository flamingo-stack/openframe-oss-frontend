# Chat Demo Conversation

The Chat Demo Conversation module renders a scripted, replayable chat thread for product demonstrations. It deliberately uses the product's normal message-list surface rather than a separate marketing-only renderer, so visitors see request arrival, agent typing, streamed responses, playbook progress, approval handling, and the final outcome in the same visual structure as a live conversation.

The module is implemented in the OpenFrame Frontend Core library and consumed by this repository's web application. Its primary entry point is `DemoConversation`; the lazy player, conversation data types, visibility hooks, loading primitives, and chat message-list components provide the surrounding behavior.

Source: [`demo-conversation.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/demo-conversation.tsx)

## Purpose and Scope

Chat Demo Conversation solves four presentation problems:

- It provides a stable, full-height conversation region that does not shift surrounding page content.
- It delays loading the relatively large chat implementation until the demo is close to the viewport.
- It plays a scripted conversation while visible, pauses when it is not being watched, and supports replay or completion callbacks.
- It preserves the familiar chat message-list behavior, including scrolling, typing state, named participants, avatars, approvals, and streamed message frames.

The component is a presentation and orchestration layer. It does not create a live chat dialog, connect to NATS, persist messages, or send a production request. The conversation supplied by the caller is transformed by the player into scripted frames and rendered through the shared chat UI.

## Architecture Overview

```mermaid
flowchart TD
    Host["Demo surface"] --> Demo["DemoConversation"]
    Scope["Loading scope"] --> Demo
    Viewport["IntersectionObserver"] --> Demo
    Demo --> Skeleton["ChatMessageListSkeleton"]
    Demo --> Lazy["Lazy DemoConversationPlayer"]
    Lazy --> Player["DemoConversationPlayer"]
    Player --> Frames["Scripted conversation frames"]
    Player --> Playback["Autoplay and resumable timeout"]
    Player --> List["ChatMessageList"]
    List --> Messages["Shared chat message components"]
    Types["DemoConversationData and DemoConversationPerson"] --> Demo
    Types --> Player
```

`DemoConversation` owns visibility-gated mounting and the outer loading state. `DemoConversationPlayer` owns playback state and converts the supplied conversation into the sequence of message frames. `ChatMessageList` owns the actual chat presentation and interaction semantics.

## Component Responsibilities

### DemoConversation

`DemoConversation` is the public component and accepts `DemoConversationProps`. It performs the following work:

1. Combines the explicit `loading` prop with the ambient `LoadingScope` value.
2. Observes the host element with a `600px` root margin so code loading can begin before the demo enters the viewport.
3. Latches the first observed visibility result in `reached`, preventing a previously loaded demo from reverting to the skeleton when it scrolls away.
4. Displays `ChatMessageListSkeleton` while loading, while conversation data is absent, or before the demo has been seen.
5. Lazy-loads `DemoConversationPlayer` with `React.lazy` and renders it inside `Suspense`.
6. Keys the player with `conversation.id`, ensuring a changed conversation starts from its first frame.

The outer container uses a flex column with `min-h-0` and `flex-1`. This allows the host, rather than the demo, to determine the available height and prevents layout movement around the chat.

### DemoConversationPlayer

The player is mounted only after the conversation is near the viewport. It:

- Tracks a replay `round`.
- Builds frames from the conversation and current participant/answer state.
- Uses scripted streaming to reveal those frames progressively.
- Uses the visibility state of the player to pause or resume autoplay.
- Releases playback when the visitor selects approval or rejection.
- Passes the current frame's messages and typing state to `ChatMessageList`.
- Waits briefly after the final frame before either invoking `onFinished` or beginning the next round.

The player uses a dialog identifier in the form `conversation.id:round`. This keeps each replay logically distinct while allowing the same conversation definition to be played again.

### ChatMessageListSkeleton

The skeleton is the module's read-state and loading-state fallback. It is rendered with `fill` and `fullWidth` so its rows occupy the host's panel without introducing an independent scrolling experience. Explicit loading announces a `Loading messages` region, while skeletons shown only while lazy code is fetched remain silent.

### Supporting Data Types

`DemoConversationData` describes the scripted content:

| Field | Meaning |
| --- | --- |
| `id` | Stable identity used to restart the player when the selected conversation changes. |
| `greeting` | Optional initial agent message. |
| `request` | The asker's request; `null` represents an agent-discovered issue. |
| `reply` | The agent's first response. |
| `run` | Optional playbook title and ordered steps. |
| `findings` | Findings presented before the question or after the final step. |
| `approval` | Optional approval question, approver identity, and post-approval text. |
| `outcome` | The final agent statement. |
| `followUps` | Optional follow-up content after the main exchange. |
| `scheduled` | Indicates that the approved change remains scheduled for later. |

`DemoConversationPerson` describes the asker. It includes a display name, optional role and business context, an optional avatar URL, and a `staff` marker for people who manage computers rather than use one directly.

## Visibility and Loading Lifecycle

The component separates three concerns: loading data, loading code, and playing content. `useLoadingScope` can hold the conversation in an announced loading state. `useInView` gates the first player mount. `React.lazy` and `Suspense` defer the chat player's code. Once the host has been observed, the `reached` latch remains true even if the element leaves the viewport.

```mermaid
stateDiagram-v2
    [*] --> Hidden
    Hidden --> Skeleton: Host not yet observed
    Skeleton --> CodeLoading: Host near viewport
    CodeLoading --> Ready: Player code resolves
    Ready --> Playing: Conversation and player mounted
    Playing --> Paused: Player leaves viewport
    Paused --> Playing: Player returns to viewport
    Playing --> Finished: Last frame rendered
    Finished --> Playing: Replay timeout expires
    Finished --> Completed: onFinished handles completion
    Hidden --> Loading: Loading scope or loading prop
    Loading --> Skeleton: Loading state remains visible
```

The `NEAR` margin is `600px`. This is intentionally larger than a one-pixel visibility threshold: the browser can begin fetching and preparing the player while the visitor is approaching the demo, without mounting the interactive player for content that is far away.

## Playback Flow

The player derives its frames from the conversation and the current answer. Before an approval answer is selected, the scripted sequence can stop at the approval prompt. Selecting approve or reject records the answer for the current round and releases autoplay so the sequence continues immediately.

```mermaid
sequenceDiagram
    participant Visitor
    participant Demo as DemoConversation
    participant Player as DemoConversationPlayer
    participant Script as ScriptedStream
    participant List as ChatMessageList

    Demo->>Player: Mount after visibility and lazy loading
    Player->>Script: Build frames for round
    Script-->>Player: Current messages and typing state
    Player->>List: Render current frame
    List-->>Visitor: Show request, typing, and streamed response
    Visitor->>List: Choose approval or rejection
    List-->>Player: Invoke action callback
    Player->>Script: Continue with selected answer
    Script-->>Player: Advance frames
    Player->>List: Render steps and outcome
    Player->>Player: Hold on final frame
    alt Completion callback supplied
        Player-->>Demo: Invoke onFinished
    else Replay mode
        Player->>Player: Increment round and restart
    end
```

The player pauses through its autoplay mechanism when the conversation is not being watched. The pause affects scripted progression rather than removing already rendered content, so returning visitors can continue from the current point.

## Rendering and Interaction Contract

The player passes these important presentation values to `ChatMessageList`:

- `messages`: the messages in the current scripted frame.
- `isTyping`: whether the agent should appear to be composing a response.
- `assistantType`: a known assistant identity when the `agent` slug matches a supported assistant type.
- `assistantIcon`: an `AgentAvatar` fallback for an unrecognized agent slug.
- `approvalVariant`: `client`, which selects the client-facing approval presentation.
- `actions`: callbacks for `approve` and `reject`.
- `overscrollContain`: disabled so the page continues to scroll naturally over the demo.
- `nameEveryTurn`: enabled because the visitor meets the demo participants in this context.
- `fullWidth`: enabled for the demo's wide presentation.

Known assistant slugs use the chat system's native assistant identity. Unknown slugs still receive a visual identity through `AgentAvatar`, which lets callers use custom agents without changing the player.

## Data and State Model

```mermaid
flowchart LR
    Data["DemoConversationData"] --> Build["demoConversationFrames"]
    Person["DemoConversationPerson"] --> Build
    Answer["Current approval answer"] --> Build
    Clock["Mount timestamp"] --> Build
    Round["Replay round"] --> Build
    Build --> Stream["useScriptedStream"]
    Stream --> Frame["Current frame"]
    Frame --> Render["ChatMessageList"]
    Choice["Approve or reject"] --> Answer
    Frame --> Complete["Final-frame detection"]
    Complete --> Timeout["Finished timeout"]
    Timeout --> Callback["onFinished"]
    Timeout --> Round
```

The answer is tagged with the round in which it was selected. Consequently, an answer from an earlier replay cannot accidentally affect a later replay. The current timestamp is captured once when the player mounts, making all frames in that run share a stable conversation time basis.

## Completion and Replay Semantics

`onFinished` controls what happens after the last frame has remained visible for the configured finished interval:

- If `onFinished` is a function, the player invokes it and leaves completion management to the containing surface.
- If `onFinished` is `null`, the conversation stays finished and readable.
- If `onFinished` is omitted, the player advances the round and starts the conversation again.

The timeout runs only while autoplay is active and the final frame is displayed. This prevents an off-screen or paused demo from completing in the background.

At the outer component level, changing `conversation.id` remounts the player. This is distinct from replaying the same conversation: a new ID represents a new conversation definition, while a new round represents another run of the same definition.

## Reduced Motion and Accessibility

The player delegates motion preference handling to its autoplay hook. Under reduced-motion conditions, the scripted conversation is presented in its completed state rather than forcing animated playback. The loading skeleton uses a semantic loading region and only announces when the application is explicitly loading the conversation, avoiding duplicate announcements during code-only suspense.

The conversation also preserves ordinary chat affordances:

- The message list remains readable after completion.
- The host fills the available height, supporting keyboard and screen-reader navigation without page reflow.
- Approval actions are exposed through the shared message-list interaction path.
- Participant names are shown on every turn to establish context for a first-time visitor.

## Dependency Boundaries

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository. Its relevant boundaries are:

| Dependency | Boundary |
| --- | --- |
| Demo conversation types | Define the input contract and participant metadata. |
| Visibility hook | Converts viewport intersection into a mount/playback signal. |
| Loading scope | Propagates application-level loading state. |
| Chat message skeleton | Provides a stable loading and pre-visibility layout. |
| Demo conversation player | Owns scripted playback, approval actions, and replay state. |
| Shared chat message list | Renders frames using production chat presentation behavior. |
| Agent identity components | Render known assistant identities or custom agent avatars. |
| Scripted stream and conversation utilities | Convert declarative demo data into timed message frames. |

The module should not be coupled directly to transport adapters, NATS subscriptions, dialog persistence, or production chat stores. Those concerns belong to the live chat architecture; the demo's input is declarative and its output is rendered locally through shared UI.

## Integration Guidance

A host should provide:

1. A `conversation` object with a stable `id` and content appropriate for the demo surface.
2. An `agent` slug, preferably one recognized by the shared assistant identity system.
3. An optional `asker` when the scenario needs a named person and avatar.
4. An optional `onFinished` callback when a surrounding carousel, sequence, or analytics surface controls what follows.
5. A `loading` value when conversation data is still being prepared.

For a read-only completed state, pass `onFinished={null}`. For looping behavior, omit `onFinished`. For coordinated sequencing, provide a callback and let the containing surface advance to the next demo.

Avoid changing the conversation object in place during playback. Treat the conversation identity as immutable for a run and use a new `id` when the caller needs a fresh player instance.

## Operational Considerations

- **Lazy loading:** The player is fetched only after the host is near the viewport; the skeleton remains visible during the code fetch.
- **Layout stability:** The outer flex container and fill-mode skeleton preserve the host's height while loading and playing.
- **Scroll behavior:** The chat list does not contain overscroll, allowing the page to continue scrolling naturally.
- **Custom agents:** An unknown agent slug is supported through a generated agent avatar fallback.
- **Approval paths:** Approval and rejection are local scripted actions, not production authorization requests.
- **Replay isolation:** The round is included in both state and dialog identity, preventing stale answers from leaking between runs.
- **Reduced motion:** Motion-sensitive users receive the completed conversation rather than a forced animation.

## Testing Focus

Tests and manual verification should cover:

- Skeleton rendering while `loading` is true, the loading scope is active, or `conversation` is absent.
- No player mount while the component is outside the visibility window.
- Player code loading and suspense fallback near the viewport.
- The `reached` latch retaining the loaded state after scrolling away.
- Correct rendering for conversations with and without greetings, requests, playbook runs, findings, approvals, follow-ups, and scheduled outcomes.
- Approval and rejection continuing only the active round.
- Replay when `onFinished` is omitted and stable completion when it is `null`.
- Callback invocation when `onFinished` is supplied.
- Known and unknown agent identity rendering.
- Pause/resume behavior when the player leaves and re-enters the viewport.
- Reduced-motion behavior and accessibility announcements for explicit loading.

## Summary

Chat Demo Conversation is a visibility-aware shell around a scripted chat player. It keeps loading work off-screen, maintains a stable layout, and uses the shared chat message-list presentation to make a scripted scenario feel like a real conversation. Its declarative data model supports ordinary exchanges, playbook steps, approvals, findings, scheduled changes, and follow-ups while its player state provides pause, resume, replay, and coordinated completion behavior.

# Demo Conversation Script Utils

## Overview

The Demo Conversation Script Utils module creates deterministic, stream-like chat demonstrations from a structured conversation definition. It turns a `DemoConversationData` value into either:

- A complete `ChatMessage[]` thread suitable for an initial conversation view.
- A `StreamFrame[]` replay that reveals the same thread in the order a live assistant stream would produce it.

The module is implemented by the OpenFrame Frontend Core artifact and consumed at runtime by applications in this repository. Its primary source is [`demo-conversation-script.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/demo-conversation-script.ts).

The design is intentionally presentation-oriented: it models user and assistant messages, playbook progress, approval pauses, approval outcomes, follow-up turns, and realistic timing without making network requests or mutating external state.

## Module Responsibilities

The Demo Conversation Script Utils module has four principal responsibilities:

1. **Build the conversation thread**: `demoConversationThread` assembles greeting, request, answer, and follow-up messages with stable identifiers.
2. **Model playbook progress**: `stepsPart` emits immutable snapshots in which previous steps are complete, the current step is active or waiting, and later steps remain todo.
3. **Model approval interaction**: `approvalPart` emits the requested, approved, or rejected form of an approval tool card.
4. **Create a timed replay**: `demoConversationFrames` flattens the thread into stream frames and delegates reveal behavior to `buildStreamFrames`.

## Architecture Overview

The module sits between demo data and chat rendering. It uses chat protocol types from OpenFrame Frontend Core, then hands the resulting messages to the scripted-stream utility. The chat surface is responsible for rendering each frame; this module only defines the content and timing of the replay.

```mermaid
flowchart TD
    Data["Demo Conversation Data"] --> Thread["demoConversationThread"]
    Thread --> Messages["Chat Message Thread"]
    Messages --> Frames["demoConversationFrames"]
    Frames --> Stream["buildStreamFrames"]
    Stream --> Replay["Timed Stream Frames"]
    Replay --> Surface["Chat Demo Surface"]
    Thread --> Protocol["Chat Protocol Parts"]
    Protocol --> Messages
```

## Core Components

### `DemoThreadOptions`

`DemoThreadOptions` controls how the generated thread is presented:

- `asker`: optional visitor identity. Its name and avatar are written to user-message metadata.
- `answer`: optional visitor response. The supported values are `approved` and `rejected`. When omitted, the demo defaults to approval for the generated answer logic.
- `at`: optional ISO timestamp copied to generated user and assistant message metadata.

The distinction between an omitted answer and an explicit rejected answer is important. Omission means the scripted demo follows its default approval path, while `answer: 'rejected'` stops the run and replaces the outcome with a fixed refusal message.

### `demoConversationThread`

`demoConversationThread` is the thread-level builder:

```typescript
function demoConversationThread(
  conversation: DemoConversationData,
  options?: DemoThreadOptions,
): ChatMessage[]
```

It emits messages in this order:

1. An assistant greeting, when `greeting` is non-empty.
2. A user request, when `request` is non-null.
3. One assistant answer containing the reply, playbook snapshots, findings, approval parts, and final outcome.
4. User and assistant pairs for each follow-up, unless the visitor rejected the approval.

Generated message identifiers are derived from the conversation identifier. The initial messages use suffixes such as `greeting`, `asked`, and `answer`; follow-up messages use indexed suffixes. This gives replay frames stable identities and lets stream logic replace an existing tool or playbook part rather than append a duplicate.

### `stepsPart`

`stepsPart` creates a `data-playbook-steps` chat part for one point in a playbook run. It uses the conversation identifier plus the `-steps` suffix as the run identifier and maps each step into one of three states:

- `done` for steps before the selected index.
- The supplied state for the selected index.
- `todo` for steps after the selected index.

If the conversation has no run, the part contains an empty title and step list. The helper still preserves the playbook identifier and version metadata so the resulting part conforms to the chat protocol.

### `approvalPart`

`approvalPart` creates a dynamic tool part for the step that requires confirmation. Its state reflects the interaction stage:

| Answer value | Tool state | Approval payload |
|---|---|---|
| `null` | `approval-requested` | The question is waiting for a response. |
| `rejected` | `output-denied` | `approved` is `false`. |
| `approved` | `approval-responded` | `approved` is `true`. |

The part uses a stable tool call identifier derived from the conversation identifier. When an approval is accepted and an approver name is available, that name is added as `resolvedByName` metadata.

### `answerParts`

`answerParts` is the orchestration helper used by `demoConversationThread`. It decides where the answer pauses and whether the run continues:

- It finds the first step marked `waitsForOk`.
- A rejected response stops at that step.
- A scheduled approved change also leaves the approval step todo and ends the run at the approval boundary.
- Findings are emitted before the approval when a step waits for confirmation.
- Findings are emitted after the run when no step waits for confirmation.
- The rejected path ends with `OK, I did not change anything.`.
- The approved path ends with the conversation outcome, when one exists.

The result is a sequence of protocol parts that can be streamed in order. Repeated playbook and approval identities are intentional: `buildStreamFrames` uses those identities to update a card in place as the simulated run progresses.

## Replay Timing

The module uses fixed timing constants and a word-based duration for active steps:

| Timing | Value or rule | Purpose |
|---|---:|---|
| Step word duration | 110 ms per word | Estimates how long an active step takes to read. |
| Minimum step duration | 1,400 ms | Prevents very short steps from flashing. |
| Maximum step duration | 3,200 ms | Prevents long step text from creating an excessive pause. |
| Waiting transition | 500 ms | Shows a step entering its waiting state. |
| Approval question | 3,000 ms | Keeps an unanswered approval visible. |
| Settled card | 700 ms | Holds a completed or inactive playbook card briefly. |
| Answer read time | 2,000 ms | Holds a completed assistant answer before the next turn. |

The active step duration is calculated as follows:

```typescript
workMs(text) = clamp(wordCount(text) * 110, 1400, 3200)
```

A playbook part immediately followed by text receives no additional hold because the text is intended to speak while the card is active. An approval request holds for the full question duration only when the demo has not already received an answer.

## Frame Generation Flow

`demoConversationFrames` first builds the complete thread, then flattens its message parts only for lookahead timing. It calls `buildStreamFrames` with two policies:

- `partHoldMs`: computes the duration for playbook and approval parts.
- `answerHoldMs`: holds the completed assistant answer for 2,000 milliseconds.

The scripted-stream utility handles token-level text streaming, assistant thinking frames, user-turn pauses, part replacement, and the final typing-state cleanup.

```mermaid
sequenceDiagram
    participant Caller
    participant Script as "Demo Conversation Script"
    participant Builder as "Stream Frame Builder"
    participant Surface as "Chat Surface"

    Caller->>Script: demoConversationFrames(data, options)
    Script->>Script: Build thread and answer parts
    Script->>Builder: buildStreamFrames(thread, timing policies)
    Builder->>Builder: Reveal text and replace repeated cards
    Builder-->>Script: StreamFrame array
    Script-->>Caller: Timed replay frames
    Caller->>Surface: Render frames in order
```

## Approval and Scheduling State Flow

The same approval card can appear more than once in the generated answer. The repeated identity is how the scripted stream changes the existing card from requested to resolved. A scheduled approved change uses the approved response but leaves the relevant playbook step todo, because execution is deferred.

```mermaid
flowchart TD
    Start["Build Answer"] --> Find["Find First Waiting Step"]
    Find --> NoWait{{"Waiting Step Exists?"}}
    NoWait -->|"No"| Run["Emit Run Progress"]
    NoWait -->|"Yes"| Pending["Emit Waiting Step and Approval Request"]
    Pending --> Decision{{"Visitor Answer"}}
    Decision -->|"Approved"| Approved["Emit Approval Response"]
    Decision -->|"Rejected"| Rejected["Stop Run and Emit Refusal"]
    Approved --> Scheduled{{"Scheduled Change?"}}
    Scheduled -->|"Yes"| Deferred["Keep Step Todo and Emit Outcome"]
    Scheduled -->|"No"| Continue["Mark Step Doing and Continue"]
    Run --> Outcome["Emit Final Outcome"]
    Continue --> Outcome
    Deferred --> Outcome
    Rejected --> Stopped["Mark Step Stopped"]
```

## Data and Protocol Mapping

`DemoConversationData` is the input contract supplied by the demo experience. The relevant fields map to chat protocol content as follows:

| Input field | Generated content |
|---|---|
| `id` | Message IDs, run ID, tool call ID, and approval ID. |
| `greeting` | Initial assistant text message. |
| `request` | Initial user text message. |
| `reply` | First assistant text part. |
| `run.title` and `run.steps` | `data-playbook-steps` parts. |
| `findings` | Assistant text before approval or after non-blocking steps. |
| `approval.question` | Approval request reason. |
| `approval.approvedBy` | Approval resolution metadata when approved. |
| `outcome` | Final assistant text on the approved path. |
| `followUps` | Additional user request and assistant reply pairs. |
| `scheduled` | Keeps the approved step todo and ends at the approval boundary. |

The module imports `ChatMessage`, `ChatPart`, `ChatToolPart`, `ChatPlaybookStepsPart`, and `PlaybookStepState` from the OpenFrame chat protocol. It imports `DemoConversationData` and `DemoConversationPerson` from the OpenFrame demo-conversation types.

## Edge Cases and Invariants

- A missing greeting, request, reply, findings, or outcome does not create an empty text part.
- A conversation with no run can still produce text and approval content, but its playbook snapshots contain no steps.
- Approval is evaluated against the first waiting step only.
- Rejection suppresses all follow-up turns.
- Approval defaults to the approved path inside `demoConversationThread` when no answer is supplied.
- `demoConversationFrames` preserves the caller's explicit answer when deciding whether the approval question should hold.
- Stable identities are required for in-place card replacement during replay.
- The generated structure is immutable from the caller's perspective; the stream builder creates frame snapshots as it reveals content.

## Associated UI Components

The supplied component set also includes three OpenFrame Frontend Core UI components from separate source files. They are not called directly by `demo-conversation-script.ts`; they are documented here as adjacent reusable primitives that may appear in surfaces using the module.

### `Form`

[`Form`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/form.tsx) wraps the native form element and adds the `HUBSPOT_DO_NOT_COLLECT_FORM_PROPS` attributes. Consumers can pass standard form properties, including `noValidate`, while ensuring HubSpot's collected-forms script does not treat the form as a collected form.

### `GalleryImage`

[`GalleryImage`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/gallery-image.tsx) renders an authenticated image, loading skeleton, or failure state. It supports an optional download link and reports loading or failure text through a supplied status region. It is a client component and relies on the shared authenticated-image and fallback hooks.

### `HiddenTagItem`

[`HiddenTagItem`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/hidden-tags-popup.tsx) is the item contract used by the hidden-tags popup. Each item has a renderable `label` and an opaque `value`; the popup can use that value when removing an item. This type is independent of conversation replay timing.

## Runtime Integration

The runtime integration is deliberately small:

1. Construct or load a `DemoConversationData` value.
2. Pass it to `demoConversationThread` for an already-materialized chat history, or to `demoConversationFrames` for a replay.
3. Render the returned messages or frames with the application's chat components.
4. Treat the returned frames as ordered snapshots and honor each frame's `delayMs`, `phase`, and `typing` values.

The module does not persist conversations, send approvals, call a backend, or resolve images. It is therefore appropriate for product demos, onboarding scenarios, marketing surfaces, and deterministic UI tests where a realistic chat progression is needed without live services.

## Dependency and Ownership Notes

The implementation belongs to the `@flamingo-stack/openframe-frontend-core` artifact, pinned by this repository through the OpenFrame Frontend Core dependency. The repository's application code assembles and renders the library behavior; the conversation script itself is maintained in the OpenFrame OSS Library source.

The script also depends on the shared `scripted-stream` utility for replay mechanics and on the chat protocol and demo-conversation type definitions for structural compatibility. Those dependencies are intentionally used rather than reimplemented here, keeping this module focused on the meaning and order of the demo conversation.

## Source Reference

- [Demo conversation script source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/demo-conversation-script.ts)
- [Form source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/form.tsx)
- [Gallery image source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/gallery-image.tsx)
- [Hidden tags popup source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/hidden-tags-popup.tsx)

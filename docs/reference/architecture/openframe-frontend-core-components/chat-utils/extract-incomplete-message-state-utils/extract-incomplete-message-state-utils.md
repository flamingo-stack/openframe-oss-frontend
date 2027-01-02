# Extract Incomplete Message State Utils

## Overview

The Extract Incomplete Message State Utils module provides the chat-state logic used to determine whether the trailing assistant turn can be resumed after a realtime connection is interrupted. Its central utility, `extractIncompleteTailState`, examines the trailing run of assistant messages, flattens their parts, and returns the reducer-compatible `agentBusy` state when an unfinished turn is present.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. The frontend consumes that artifact at the pinned package URL recorded for this repository:

`https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`

The implementation source is maintained in the OpenFrame OSS Library:

- [Extract incomplete message state source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/extract-incomplete-message-state.ts)
- [Hover dropdown source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/hover-dropdown.tsx)
- [Image gallery modal source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/image-gallery-modal.tsx)

## Responsibilities

The module has three documented responsibilities represented by the supplied core components:

1. **Incomplete-turn extraction** — `extractIncompleteTailState` identifies an unfinished assistant turn and returns the reducer initialization state needed to resume it.
2. **Compaction detection** — `isCompactingTail` detects the narrow case where the final assistant part is an active context compaction, which must lock the composer.
3. **Shared UI contracts** — `HoverDropdownRenderAnchorArgs` defines the callback arguments used when a hover-dropdown consumer supplies its own link renderer. `ImageGalleryModal` provides a reusable, keyboard-accessible image viewer. These UI components are included in the module's component inventory but do not participate in incomplete-turn extraction.

## Architecture Overview

The central state utility sits between persisted or realtime chat messages and the chat stream reducer. It reads message parts, evaluates tool and approval state, and emits either no resumable state or the reducer's `agentBusy` initialization shape.

```mermaid
flowchart LR
    MessageHistory["Chat message history"] --> TailScan["Trailing assistant run scan"]
    TailScan --> PartFlattening["Flatten assistant message parts"]
    PartFlattening --> PartAnalysis["Tool, approval, and compaction analysis"]
    PartAnalysis --> IncompleteState["IncompleteMessageState"]
    IncompleteState --> StreamReducer["Chat stream reducer initialization"]
    PartAnalysis --> ComposerLock["Compaction tail detection"]
    ComposerLock --> Composer["Composer availability"]

    HoverContract["Hover dropdown anchor contract"] --> HoverDropdown["Hover dropdown UI"]
    Gallery["Image gallery modal"] --> GalleryInteractions["Navigation, download, and close"]
```

## Component Inventory

| Component | Kind | Responsibility |
| --- | --- | --- |
| `extractIncompleteTailState` | Function | Scans the trailing assistant run and returns resumable state when an unfinished turn exists. |
| `isCompactingTail` | Function | Returns whether the final assistant part is a context compaction with `started` status. |
| `HoverDropdownRenderAnchorArgs` | Type | Describes the props passed to a caller-provided hover-dropdown anchor renderer. |
| `ImageGalleryModal` | React component | Renders a full-screen image gallery with keyboard navigation, optional download and close actions, and focus restoration. |

## Incomplete Turn Extraction

### Input and Output

`extractIncompleteTailState` accepts `readonly ChatMessage[] | undefined` and returns `IncompleteMessageState | undefined`.

`IncompleteMessageState` is intentionally narrow:

```typescript
 type IncompleteMessageState = Pick<InitializeExtras, 'agentBusy'>;
```

The return value has two meaningful forms:

- `undefined` means the thread has no unfinished resumable tail.
- `{}` means the tail is unfinished but the agent is waiting rather than actively working.
- `{ agentBusy: true }` means the tail is unfinished and the agent is still performing work.

The empty object is significant. A pending approval or escalation offer keeps the turn open, but should not display an activity spinner because the next action belongs to the user.

### Trailing Assistant Run

The utility does not inspect only the last message. It walks backward over all consecutive assistant messages at the end of the history and combines their parts. This handles a logical turn split across multiple assistant bubbles, such as a preamble followed by an approval card and then a continuation.

A final non-assistant message closes the previous turn, so the function returns `undefined`. Empty or missing message history also returns `undefined`.

```mermaid
flowchart TD
    Start["Receive message history"] --> HasMessages{"Messages present?"}
    HasMessages -->|"No"| NoState["Return undefined"]
    HasMessages -->|"Yes"| WalkBack["Walk backward over assistant messages"]
    WalkBack --> NonAssistant{"A non-assistant row ends the run?"}
    NonAssistant -->|"Yes"| Flatten["Flatten the trailing assistant parts"]
    NonAssistant -->|"No"| Flatten
    Flatten --> Analyze["Evaluate each part"]
    Analyze --> FoundIncomplete{"Incomplete part found?"}
    FoundIncomplete -->|"No"| NoState
    FoundIncomplete -->|"Yes, agent working"| Busy["Return agentBusy true"]
    FoundIncomplete -->|"Yes, waiting"| Idle["Return empty resumable state"]
```

### Part Classification

The reducer-facing analysis treats each chat part explicitly:

- **Dynamic tools** use `toolPartState` to distinguish open, working, and completed tool states.
- **Escalation offers** are incomplete while their status is `pending`, but they never set `agentBusy`.
- **Context compaction** is incomplete while its status is `started` and does set `agentBusy`.
- **Text, reasoning, sources, files, records, asks, ticket events, errors, suggestions, email, playbook parts, and applied rules** do not make a turn resumable.

The explicit exhaustive switch is an important maintenance property. Adding a new `ChatPart` variant requires updating this utility rather than silently treating the new variant as a completed turn.

## Tool and Approval Semantics

A dynamic tool can leave the tail in three conceptual states:

| State | Incomplete | `agentBusy` | Meaning |
| --- | ---: | ---: | --- |
| `open` | Yes | No | The agent is blocked on an approval or another user decision. |
| `working` | Yes | Yes | The tool run or follow-up work is active. |
| `null` | No | No | The tool has completed, failed, or been denied in a way that closes the turn. |

Approval batches are evaluated as a group. A single tool row is not sufficient to determine the card's state because multiple rows can belong to one approval batch:

- If any matching row is `output-denied`, the batch is treated as denied.
- If any matching row has a pending approval status, the batch is treated as pending.
- An `input-available` tool without a batch is considered actively running.
- An approved `approval-responded` part is considered active only when it represents the last item or belongs to a batch whose subsequent work establishes that the turn is continuing.

```mermaid
flowchart TD
    ToolPart["Dynamic tool part"] --> Terminal{"Terminal output state?"}
    Terminal -->|"Available, error, or denied"| Closed["Turn contribution closed"]
    Terminal -->|"Approval requested"| Open["Incomplete, agent idle"]
    Terminal -->|"Input available"| Batch{"Approval batch present?"}
    Batch -->|"No"| Working["Incomplete, agent busy"]
    Batch -->|"Yes"| BatchDenied{"Batch denied?"}
    BatchDenied -->|"Yes"| Closed
    BatchDenied -->|"No"| BatchPending{"Batch pending?"}
    BatchPending -->|"Yes"| Open
    BatchPending -->|"No"| Working
    Terminal -->|"Approval responded"| Approved{"Approved?"}
    Approved -->|"No"| Closed
    Approved -->|"Yes"| Continue["Working only when the turn can continue"]
```

## Context Compaction

`isCompactingTail` is a focused predicate for the composer-locking path. It returns `true` only when all of the following are true:

1. A message exists.
2. The last message has the `assistant` role.
3. The last part is `data-context-compaction`.
4. That part has `started` status.

Unlike `extractIncompleteTailState`, this function checks only the final part of the final message. Its purpose is not to determine every resumable condition; it answers the narrower UI question of whether an active compaction currently prevents composing a new message.

## UI Contracts Included in the Inventory

### Hover Dropdown Anchor Contract

`HoverDropdownRenderAnchorArgs` is the render-slot contract for the hover dropdown component. It provides:

- `href` — the destination supplied by the dropdown item.
- `targetPlatform` — an optional platform hint for runtime routing.
- `path` — an optional in-app document-tree path.
- `alwaysNewTab` — a compatibility flag retained for caller-side decisions.
- `className` — the styles the renderer should apply to the primary action.
- `children` — the rendered item content.

The dropdown itself can render a default link, but chat consumers can supply a runtime-aware renderer. The contract keeps navigation policy in the caller instead of hard-coding it into the generic dropdown.

### Image Gallery Modal

`ImageGalleryModal` is a separate reusable UI component represented in the supplied component inventory. It accepts an image list, open state, close callback, optional initial index, and optional download and navigation callbacks.

Its interaction behavior includes:

- Previous and next controls that wrap around the image list.
- Left and right arrow-key navigation while open.
- Capture-phase Escape handling that closes the gallery without propagating the event to an underlying modal.
- Optional download and visible close controls.
- Restoration of focus to the element that was active when the gallery opened.
- A live status region for screen-reader feedback.
- A keyed image presentation so each selected image starts with fresh loading state.

These UI concerns are adjacent in the supplied component inventory, but they do not change the chat tail state returned by `extractIncompleteTailState`.

## End-to-End Resume Flow

```mermaid
sequenceDiagram
    participant History as "Chat history"
    participant Extractor as "Tail state utility"
    participant Reducer as "Chat stream reducer"
    participant UI as "Chat UI"

    History->>Extractor: Provide stored or reconnected messages
    Extractor->>Extractor: Scan trailing assistant run
    Extractor->>Extractor: Classify tools, approvals, and compaction
    Extractor-->>Reducer: Return undefined, empty state, or agentBusy state
    Reducer->>UI: Initialize activity and resume state
    UI->>UI: Show spinner only when agentBusy is true
    UI->>UI: Keep approval or escalation actions available when idle
```

## Operational Guidance

- Use `extractIncompleteTailState` as the single source of truth for deciding whether the assistant tail is incomplete.
- Preserve the distinction between incomplete and busy. A pending approval is unfinished, but spinning would incorrectly imply that the agent is doing work.
- Pass the returned state directly to the stream reducer's initialization path, as intended by the `IncompleteMessageState` type.
- Keep the part switch exhaustive when the chat protocol gains a new part type.
- Use `isCompactingTail` for the composer lock rather than inferring that lock from every incomplete state.
- Treat `HoverDropdownRenderAnchorArgs` as a routing boundary: the generic dropdown renders items, while chat-aware consumers decide how links navigate.

## Dependency and Ownership Notes

The state utility is implemented in the OpenFrame OSS Library and consumed at runtime by applications in this repository through `@flamingo-stack/openframe-frontend-core`. The utility depends on chat-protocol helpers such as tool-part detection, approval-batch identification, approval-status extraction, and the `ChatMessage` and `ChatPart` types. Its returned shape is aligned with the chat stream reducer's `InitializeExtras` contract.

The supplied component inventory also includes UI primitives from the same frontend-core artifact. Their source and ownership remain in the OpenFrame OSS Library rather than this repository. No additional local module links are included because no corresponding local documentation files were provided or generated in this run.

# Chat Message Parts

## Purpose

The Chat Message Parts module renders the body of a chat message from an ordered collection of protocol parts. It is part of the `@flamingo-stack/openframe-frontend-core` artifact, consumed by the OpenFrame OSS Frontend web application.

The module is responsible for translating protocol data into the visible conversation experience, including:

- Markdown text, citations, record links, and attachments.
- Tool execution rows and approval cards.
- Playbook plans and their nested activity.
- Questions, suggestions, escalation offers, ticket events, and error states.
- Reasoning and context-compaction indicators.
- Entity cards embedded at the position where the assistant requested them.
- Message authorship, avatars, names, alignment, and accessibility labels.
- Stable rendering during streamed responses.

The implementation is supplied by the OpenFrame OSS Library. The application-specific memory components extend the host integration points for tool-call summaries and details; they do not replace the core message-part renderer.

## Module Boundaries

The module begins with enhanced message properties and protocol parts, prepares a reusable message view, and dispatches each part to a specialized renderer. It does not own transport, message persistence, or the chat thread reducer. Those concerns provide the message properties and update the ordered part list.

```mermaid
flowchart TD
    Input["Enhanced message properties"] --> Author["messageAuthorOf"]
    Input --> View["useMessageBodyView"]
    Author --> View
    View --> Body["MessageBody"]
    Body --> Part["MessagePart"]
    Part --> Renderers["Specialized part views"]
    View --> Grouping["Ask runs and approval batches"]
    View --> Cards["Record card cache"]
    View --> Markdown["Markdown overrides"]
    Renderers --> Output["Rendered message body"]
    Grouping --> Part
    Cards --> Part
    Markdown --> Part
```

## Architecture Overview

The rendering pipeline has four stages:

1. **Author classification** determines whether a row is a user, another human, an assistant, or a system message. It also determines whether names and faces should be displayed.
2. **View preparation** removes source-only parts from the body, groups related parts, computes activity layout, prepares citations and Markdown overrides, and creates a record-card map.
3. **Ordered dispatch** walks the remaining parts in order. `MessageBody` places parts directly or inside activity folds, while `MessagePart` selects the renderer by protocol type.
4. **Specialized presentation** converts each part into an existing chat card, Markdown block, attachment bubble, tool row, or status message.

```mermaid
flowchart LR
    Protocol["Chat protocol parts"] --> Prepare["Prepare message view"]
    Prepare --> Filter["Filter source parts"]
    Prepare --> Group["Group related parts"]
    Prepare --> Layout["Compute activity layout"]
    Prepare --> Enrich["Resolve citations and record cards"]
    Filter --> Ordered["Ordered body parts"]
    Group --> Ordered
    Layout --> Ordered
    Enrich --> Ordered
    Ordered --> Dispatch["Dispatch by part type"]
    Dispatch --> Text["Text and Markdown"]
    Dispatch --> Tools["Tools and approvals"]
    Dispatch --> Plans["Playbooks and activity"]
    Dispatch --> Cards["Records and special cards"]
    Dispatch --> Files["Attachments"]
```

## Core Data Flow

### Message Author Classification

`messageAuthorOf` derives a `MessageAuthor` object from role, author type, assistant type, viewer identity, and naming policy.

The result distinguishes these concepts:

- `isHuman`: the row was written by a person or represents a system line.
- `isUser`: the row belongs to the viewer and uses the right-aligned bubble.
- `isSystem`: the row is a system statement rather than a conversational author.
- `displayName`: the accessible and hover name, with sensible defaults for Mingo, Fae, or users.
- `showName` and `showSelfName`: presentation rules for incoming and self-authored rows.

A system row uses the combined text of its parts as its name line. In a multi-party thread, `nameEveryTurn` causes both incoming and self-authored turns to show their names where appropriate.

`MessageHeader` renders the name, timestamp, and optional `MessageFace`. Assistant rows use an assistant icon or packaged agent mark when no avatar is available. Human rows use `SquareAvatar` with a fallback name.

### Message View Preparation

`useMessageBodyView` creates the `MessageBodyView` shared by every part renderer. It is the central normalization boundary for the module.

The hook performs the following work:

- Removes source parts from the body because citations and source rows are rendered elsewhere.
- Removes all body parts for system rows because system text is represented by the author line.
- Groups consecutive question parts into one ask card run.
- Groups tool parts with the same approval batch identifier into one approval card.
- Computes activity folds and playbook step placement.
- Detects an email envelope and keeps all text available for the email card.
- Collects files and identifies the first and last meaningful text parts.
- Builds citation numbers and Markdown component overrides.
- Builds cached record cards for assistant messages.
- Exposes `renderPart`, which gives each part a stable React key. Playbook parts use their protocol id so an open plan remains open when surrounding streamed content changes.

The view is intentionally computed once and then passed to each renderer. This avoids repeating grouping, citation, card, and layout work for every part.

### Body Ordering and Folds

`MessageBody` iterates over the normalized parts in their original order. Parts already placed inside a plan or fold are skipped at the top level. A fold is rendered as an `ActivityRow` with a label, terminal icon, and failure count; its child indexes are then rendered through the same `renderPart` function.

If a stream ends unexpectedly, `MessageBody` may append an interruption notice. The notice is suppressed when the protocol already contains a stream-ended message or when an approval has an unknown outcome. If an approval ran before interruption, the wording warns the user not to repeat an action that may already have executed.

## Part Dispatch

`MessagePart` uses the `DRAW_PART` mapping to select a renderer for each `ChatPart` type. Unknown or intentionally non-body parts render nothing. Sources are excluded before dispatch, and email envelopes are handled by the text renderer across the message body.

| Protocol Part | Renderer | Behavior |
| --- | --- | --- |
| `text` | `TextPartView` | Markdown text, citation chips, user bubble alignment, and inline attachments. |
| `dynamic-tool` | `ToolPartView` | Tool execution display or a single approval batch card. |
| `data-playbook-steps` | `PlaybookPartView` | Playbook plan with nested steps and live status. |
| `file` | `FilePartView` and `ChatFileParts` | Attachment bubble rendered once per message. |
| `data-ask` | `AskPartView` | One paged question card for a consecutive run. |
| `data-suggestions` | `SuggestionsDisplay` | Suggested actions with a selection callback. |
| `data-applied-rules` | `AppliedRulesNote` | Rules applied to the response. |
| `data-playbook-inputs` | `PlaybookInputsCard` | Inputs needed before a playbook can continue. |
| `data-escalation-offer` | `EscalationOfferPartView` | Human handoff offer with approve and reject actions. |
| `data-ticket-escalated` | `TicketEscalatedMessage` | Ticket escalation result with the message timestamp. |
| `data-ticket-event` | `TicketEventPartView` | Ticket event at its own occurrence time. |
| `data-error` | `ErrorMessageDisplay` | Protocol-provided error title and details. |
| `data-context-compaction` | `ContextCompactionDisplay` | Context compaction status. |
| `reasoning` | `ReasoningPartView` | Assistant reasoning for operator surfaces only. |
| `data-record-cards` | `RecordCardsPartView` | Entity cards at the position of the record request. |

## Text and Markdown Rendering

`TextPartView` applies the conversation layout policy:

- User text is placed in the right-aligned user bubble.
- Incoming assistant and other-human text spans the message width without a bubble.
- Whitespace-only parts are omitted.
- During streaming, only the final part uses the streaming Markdown path.
- Attachments are appended after the last meaningful text part.

When a message includes an email envelope, the first text part renders one `EmailMessageCard`. Its body is assembled from every text part, so an email is not split into separate message blocks.

`useMessageMarkdown` supplies link overrides to `SimpleMarkdownRenderer`:

1. Citation links become `CitationChip` instances.
2. `record://` links become hosted record chips when the host supplies one, or the library `RecordChip` otherwise.
3. Other links use the host's `NavLinkAnchor` when available.
4. Hash-only links retain native anchor behavior for in-page navigation.
5. A fallback link component is used when a host navigation adapter is not provided.

The host controls navigation and record-chip customization. The message content does not control target or relationship attributes for external navigation.

## Attachment Rendering

`FilePartView` prevents duplicate attachment output. It returns nothing unless it is the first file and the message has no text part to which the files can be appended. This gives attachments one of two layouts:

- Files beside message text inside the text bubble.
- A standalone user bubble when the message contains attachments only.

`ChatFileParts` converts each `ChatFilePart` through `chatFilePartMarkdown`, joins the results, and renders them with compact Markdown. The attachment view URL prefix comes from the chat runtime endpoint configuration. Markdown component overrides remain active so attachment links use the same host rendering policy as message text.

## Tool Calls and Approvals

`ToolPartView` separates ordinary tool execution from gated actions.

- A non-approval tool part becomes a `ToolExecutionDisplay`.
- An input error from a tool that failed before running becomes an error display.
- A single approval-bearing part becomes an approval card.
- Multiple tool parts with one approval batch identifier become one `ApprovalBatchMessage`.
- Parts belonging to a batch but not its first occurrence return nothing, avoiding duplicate cards.
- Rows waiting on another approval tier are hidden until their tier is eligible.

Approval callbacks are bound to the card's request id by `boundTo`. This is important for streamed or batched messages: the visible card can safely call a handler with its own id even if a control does not supply one. Approve handlers preserve optional approval options, while reject and escalation handlers use the same fallback-id behavior.

The module therefore keeps protocol ids close to the action boundary and prevents a generic callback from accidentally resolving a neighboring approval request.

## Ask Runs and Batches

### Ask Runs

`groupAskRuns` treats consecutive `data-ask` parts as pages of one question card. The map is keyed by the first part index. `AskPartView` draws the card only at that index; later indexes are tail members and render nothing.

A non-ask part resets the current run. This preserves the protocol's ordering semantics: questions separated by another part are separate cards.

### Approval Batches

`groupBatches` collects tool parts by approval batch id, regardless of whether other part types occur between them. The map is keyed by the first tool part in each batch. `ToolPartView` draws the aggregate card at that position and suppresses later members.

This differs from ask grouping: ask grouping is based on consecutive part type, while approval grouping is based on a shared batch identity.

## Playbooks and Activity

`PlaybookPartView` uses the activity layout's step map to place tool and other activity parts beneath the correct plan step. It supplies `PlaybookStepsCard` with:

- The plan data normalized with `withBegunStep`.
- Live status from `usePlaybookLiveness`.
- A step renderer that delegates back to `view.renderPart`.
- Failed-call and approval-waiting predicates for each step.

Because nested rendering uses the same message view, tool cards, errors, and other part types retain their normal behavior inside a plan. The plan id is also used as the stable React key.

Activity folds use the same principle at a broader level. `MessageBody` delegates fold contents to the part dispatcher rather than duplicating renderer logic.

## Reasoning and Visibility

`ReasoningPartView` renders `ThinkingDisplay` for operator-facing surfaces. When `approvalVariant` is `client`, it returns nothing. This is a deliberate visibility boundary: assistant reasoning is not exposed to the end client.

When the visible reasoning part is the final part of a typing message, `isStreaming` is enabled so the thinking display can represent an active response.

## Record Cards

`useRecordCards` turns `data-record-cards` protocol requests into cards positioned between the surrounding text.

The hook:

- Indexes source parts by normalized record URI.
- Collects record links from message parts for fallback labels.
- Suppresses cards for human-authored messages.
- Uses a host record-card renderer when the host handles the record type.
- Falls back to library entity-card rendering for supported record types.
- Leaves unsupported record types as inline chips rather than inventing a card.
- Shows each record only once at its first occurrence.
- Uses source title and external URL when a matching source exists.
- Caches rendered nodes by URI, renderer, source part, and label so streamed tokens do not remount cards or close their menus.
- Removes cache entries no longer present in the current message.

`RecordCardsPartView` renders the cached nodes at the exact `data-record-cards` index. This preserves the relationship between an answer's prose and the entity card requested by that answer.

## Application Integration: Mingo Memory Tools

The web application supplies a `ChatHostExtensions.toolCall` implementation for Mingo Memory tools. The core module's tool renderer invokes the host extension for a human-readable summary and details instead of exposing raw arguments and JSON results.

The integration recognizes remember, forget, read, and search operations. It presents:

- Proposed or saved memory text.
- Rule versus note classification.
- Memory audience and customer names.
- Approval edits.
- Counts of forgotten facts.
- Facts found in memory, including contributor and expiry metadata.
- Search terms and matching topic titles.

This integration demonstrates the intended extension model: the core module owns tool-row placement and approval behavior, while the host owns domain-specific interpretation and presentation.

Memory editing surfaces also reuse shared UI components for customer selection, fact-kind selection, and removal confirmation. Those controls are outside the message-part dispatcher but consume the same memory domain model used by the tool-call presentation.

## Rendering Lifecycle

```mermaid
sequenceDiagram
    participant Host as "Chat message host"
    participant View as "useMessageBodyView"
    participant Body as "MessageBody"
    participant Part as "MessagePart"
    participant Card as "Specialized card"

    Host->>View: Provide enhanced message and citations
    View->>View: Filter sources and classify layout
    View->>View: Group asks and approval batches
    View->>View: Prepare Markdown and record cards
    View-->>Host: Return MessageBodyView
    Host->>Body: Render normalized parts
    Body->>Part: Render each visible index
    Part->>Card: Dispatch by protocol type
    Card-->>Part: Return visible React node
    Part-->>Body: Preserve ordered output
    Body-->>Host: Render body and interruption notice
```

## Performance and Stability

The module is designed for streamed messages and long-running tool calls.

- Derived maps use `useMemo` and are recalculated when their source inputs change.
- Markdown overrides keep a deliberately small dependency set so streaming Markdown can retain block memoization.
- Record-card nodes are cached to prevent remounts during token updates.
- Source parts are filtered before rendering so a source arriving mid-answer does not shift every later part index.
- `isSameMessage` compares message fields by reference and compares timestamps by time. The host can keep unchanged messages from re-rendering when copy-on-write parts and stable callbacks are used.
- Stable playbook keys preserve open step state as content around the plan changes.
- Tail members of grouped asks and approval batches do not create duplicate DOM or card instances.

When integrating the module, hosts should keep `parts`, action objects, navigation adapters, card renderers, and context renderers stable whenever their behavior has not changed. Recreating those objects on every token can defeat the module's memoization strategy.

## Edge Cases and Failure Behavior

- **Unknown part type:** no body output is produced by `MessagePart`.
- **Source part:** omitted from the body and handled by citation or source presentation.
- **System message:** body parts are empty; the system text is used as the author line.
- **Whitespace-only text:** omitted to avoid empty gaps between cards.
- **Attachments without text:** rendered in their own bubble.
- **Attachments with text:** rendered after the final meaningful text part.
- **Missing approval action:** approval information remains visible but the card is read-only.
- **Approval waiting on another tier:** the row is hidden until its tier is displayable.
- **Interrupted stream with unknown approval outcome:** no retry notice is added.
- **Interrupted stream after a ran approval:** an after-run notice is shown rather than encouraging duplicate execution.
- **Client approval variant:** reasoning is hidden and activity folds are skipped.
- **Missing record-card host renderer:** supported library cards may still render; unsupported records remain chips.
- **Missing navigation adapter:** ordinary links use the fallback link implementation.
- **Missing avatar:** assistants use their icon or agent mark; humans use avatar fallback initials.

## Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `useMessageBodyView` | Normalize parts and assemble the shared rendering view. |
| `MessageBodyView` | Typed context shared by all part renderers. |
| `MessageBody` | Render ordered parts, folds, and interruption notices. |
| `MessagePart` | Dispatch a part to its type-specific view. |
| `messageAuthorOf` | Derive authorship, alignment, names, and system-line behavior. |
| `MessageHeader` | Render author name, face, and timestamp. |
| `MessageFace` | Render assistant marks or human avatars. |
| `groupAskRuns` | Combine consecutive ask parts into one card run. |
| `groupBatches` | Combine tool parts sharing an approval batch id. |
| `useMessageMarkdown` | Apply citation, record-link, and host-navigation behavior. |
| `useRecordCards` | Resolve, cache, and position assistant entity cards. |
| `boundTo` | Bind card actions to the card's own fallback id. |
| `isSameMessage` | Provide reference-based message equality for memoization. |

## Source Files

The implementation is distributed across the OpenFrame OSS Library and the OpenFrame OSS Frontend application. The links below point to the source revisions represented by the supplied components.

### OpenFrame OSS Library

- [`message-body.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/message/message-body.tsx)
- [`message-part.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/message/message-part.tsx)
- [`message-body.types.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/message/message-body.types.ts)
- [`use-message-body-view.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/message/use-message-body-view.tsx)
- [`use-message-markdown.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/message/use-message-markdown.tsx)
- [`use-record-cards.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/message/use-record-cards.ts)
- [`message-author.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/message/message-author.ts)
- [`message-header.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/message/message-header.tsx)
- [`message-face.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/message/message-face.tsx)
- [`text-part-view.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/message/text-part-view.tsx)
- [`file-part-view.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/message/file-part-view.tsx)
- [`file-parts.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/message/file-parts.tsx)
- [`tool-part-view.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/message/tool-part-view.tsx)
- [`playbook-part-view.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/message/playbook-part-view.tsx)
- [`part-groups.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/message/part-groups.ts)
- [`bound-action.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/message/bound-action.ts)
- [`reasoning-part-view.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/message/reasoning-part-view.tsx)
- [`record-cards-part-view.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/message/record-cards-part-view.tsx)
- [`same-message.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/message/same-message.ts)

### OpenFrame OSS Frontend

- [`memory-tool-calls.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/memory/chat/memory-tool-calls.tsx)
- [`found-fact-row.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/memory/chat/found-fact-row.tsx)
- [`memory-customers-picker.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/memory/components/memory-customers-picker.tsx)
- [`memory-fact-kind-field.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/memory/components/memory-fact-kind-field.tsx)
- [`memory-removal-dialog.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/memory/components/memory-removal-dialog.tsx)

## Maintenance Guidance

When adding a new protocol part:

1. Add its protocol type and data contract in the chat protocol.
2. Decide whether it belongs in the body, sources, an activity fold, or a parent card.
3. Add a focused renderer to the message module.
4. Register the renderer in `DRAW_PART`.
5. Decide whether the part affects grouping, first or last text detection, record-card placement, or interruption behavior.
6. Preserve host action binding and stable keys.
7. Add tests for streamed updates, missing handlers, duplicate grouped parts, and client-versus-operator visibility.

When changing Markdown or card rendering, verify that host navigation, record chips, citations, attachment links, and streaming updates continue to use the same stable component identities.

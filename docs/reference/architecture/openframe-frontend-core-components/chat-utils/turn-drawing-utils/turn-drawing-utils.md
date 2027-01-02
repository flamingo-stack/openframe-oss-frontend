# Turn Drawing Utils

## Overview

The Turn Drawing Utils module defines the presentation rules that determine when an assistant turn has visibly produced content, when its activity is already represented by another row, and when the chat thread should render a working indicator. It is implemented by the OpenFrame OSS Library and consumed by this repository's web application through the `@flamingo-stack/openframe-frontend-core` artifact.

The module has two closely related responsibilities:

- **Turn-state interpretation:** classify assistant messages and chat parts so the UI can distinguish visible output, hidden metadata, plans, tools, approvals, and work delegated to another tier.
- **Small presentation component:** expose `SelectionSourceBadge`, a compact vendor-tag-based badge for AI, manual, or placeholder selection sources.

The turn-state helpers are intentionally presentation-oriented. They do not execute tools, mutate chat state, or fetch data. They inspect the current message list and return boolean or label values for chat rendering decisions.

## Source And Ownership

The primary implementation is maintained in the `openframe-oss-lib` repository:

- [Turn drawing implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/turn-drawing.ts)
- [Selection source badge implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/selection-source-badge.tsx)

The consuming repository publishes the `openframe_console` Cargo application and consumes `@flamingo-stack/openframe-frontend-core` from the pinned package preview version recorded in the repository ecosystem metadata. The module's runtime behavior therefore comes from the library artifact rather than from a local implementation in this repository.

## Architecture Overview

Turn Drawing Utils sits between the chat protocol model and the chat presentation layer. Protocol predicates provide semantic information about parts, plans, approvals, progress, and tools. The utility functions combine that information into rendering decisions.

```mermaid
flowchart TD
    ChatProtocol["Chat protocol messages and parts"] --> Classification["Turn Drawing Utils classification"]
    Classification --> Text["Visible text checks"]
    Classification --> Empty["Empty or metadata-only turn checks"]
    Classification --> Plan["Plan and stage checks"]
    Classification --> Approval["Approval and tier checks"]
    Classification --> Loader["Working-line and loader decisions"]
    Loader --> ChatView["Chat thread presentation"]
    Selection["Selection source value"] --> Badge["SelectionSourceBadge"]
    Badge --> VendorTag["VendorTag presentation"]
```

### Core Data Flow

The central flow is a read-only evaluation of the latest assistant message and, where needed, the preceding messages in the thread.

```mermaid
flowchart LR
    Messages["Message history"] --> Writing["Writing turn"]
    Writing --> Parts["Chat parts"]
    Parts --> Visible["Visible content"]
    Parts --> Waiting["Approval or tier waiting"]
    Parts --> Ended["Ended tool or plan state"]
    Messages --> EarlierPlan["Earlier plan context"]
    Visible --> LoaderDecision["turnNeedsLoader"]
    Waiting --> LoaderDecision
    Ended --> LoaderDecision
    EarlierPlan --> LoaderDecision
    LoaderDecision --> ThreadUI["Thread working indicator"]
```

## Turn Classification

### Visible Text

`hasVisibleText` returns `true` when at least one chat part is a text part with a non-empty string. It deliberately checks length rather than trimmed length, so whitespace-only text is technically visible to this helper even though other turn predicates may treat whitespace as empty. The documented use is to help the top-anchor effect wait for body content instead of reacting to a metadata-only assistant commit.

### Empty Turns

`hasDrawnNothing` determines whether a message has drawn no content of its own. It accepts the following as non-row content:

- Source parts, because sources are not drawn as the message body.
- Text parts whose trimmed value is empty.
- Reasoning parts in the client approval variant, because client-facing chat does not render that reasoning as a row.

Any other part makes the message count as having drawn something. This distinction allows the thread to show a working line while an assistant message contains only protocol metadata, sources, blank text, or hidden client reasoning.

### Content Drawn Under an Earlier Plan

`isDrawnUnderEarlierPlan` handles a specific continuation case. It returns `true` for an assistant message with no parts, unless the message was interrupted, when a current plan exists in the message history through that index. The message is considered represented beneath the earlier plan rather than rendered as an empty standalone answer.

An interrupted empty message is intentionally excluded. Its row remains meaningful because it communicates that the expected answer was cut off.

### Cards Waiting on Another Tier

`holdsOnlyCardsOfAnotherTier` identifies messages whose tool cards are all waiting for another tier to act. Source parts and empty text do not invalidate the result, but any visible or independently owned content does. Interrupted messages are always excluded from this classification.

This prevents the UI from rendering a row that consists only of a name while the actual card content belongs to another tier or processing layer.

## Working-Line Semantics

### Progress Label Selection

`workingLineOf` returns the newest progress label for an assistant message only when the message has not yet drawn its own content. Untouched playbook plans are removed from the temporary classification because a plan that has not started is still an activity description, not completed assistant output.

The function returns `undefined` when:

- The message is absent or is not an assistant message.
- The message has drawn visible or otherwise row-worthy content.
- There is no progress stage.
- The newest progress stage has failed.

A non-failed final progress stage is converted through the chat protocol's progress-label helper. This keeps the wording of the working line consistent with the rest of the chat protocol.

### When a Loader Is Needed

`turnNeedsLoader` is the top-level loader decision. It considers the selected writing turn, the last part in that turn, the approval state of the last part, and whether any tool in the thread has an approval answer in flight.

The decision proceeds in the following order:

1. **Suppress for approval pauses.** A pending escalation offer or pending tool approval means the thread is waiting for the reader, so a loader would be misleading.
2. **Suppress while an approval answer is in flight.** A card somewhere in the thread already communicates that work is progressing through approval handling.
3. **Show for no visible answer.** A missing or non-assistant writing message, or a message classified by `hasDrawnNothing`, needs a working indication.
4. **Otherwise inspect the final part.** A completed tool, failed tool, denied tool, or approved standalone tool whose execution has not answered yet can leave work unsaid. In the client variant, a final reasoning part also requires a loader because that reasoning is not rendered to the client.

This ordering prevents duplicate indicators while preserving feedback during gaps between protocol events.

## Internal State Rules

The module uses several internal predicates to keep the public decisions small and deterministic:

- `leavesTurnUnsaid` treats a plan with no active step as needing a follow-up working line, and treats ended tools as no longer speaking for subsequent work. A standalone approved tool whose approval response has arrived is also considered unsaid until its tool result appears.
- `holdsAnswerInFlight` scans the complete message history for a tool approval answer that is still being processed.
- `isPausedOnApproval` recognizes pending escalation offers and pending tool approvals.
- `isUntouchedPlan` recognizes plans whose steps are still `todo` or `explained`; these plans are removed when deciding whether the turn has drawn its own answer.

These rules encode the difference between **a row that visibly explains the current activity** and **a protocol state that still needs a separate thread-level working line**.

## Selection Source Badge

`SelectionSourceBadge` is a client-side React component that renders a small `VendorTag` for a selection source. Its accepted source values are:

| Source | Meaning |
| --- | --- |
| `ai` | The selection was made by AI. |
| `manual` | The selection was made manually. |
| `placeholder` | The value is a placeholder selection. |

The component accepts an optional CSS class in its declared props, although the implementation forwards only the source-derived tag type, the small size, and the hidden state to `VendorTag`. When the source is absent, it returns no UI. The tag key is derived from the source so each rendered badge has a stable source-specific identity.

```typescript
export type SelectionSourceType = 'ai' | 'manual' | 'placeholder';

interface SelectionSourceBadgeProps {
  source: SelectionSourceType;
  className?: string;
  hidden?: boolean;
}
```

`SelectionSourceBadge` is presentation-only. It does not decide how a vendor was selected; it receives that decision and applies the OpenMSP visual vocabulary through `VendorTag`.

## Component Responsibilities

| Component | Responsibility | Main inputs | Output |
| --- | --- | --- | --- |
| `hasVisibleText` | Detect body text that can anchor visible content. | Chat parts | Boolean |
| `hasDrawnNothing` | Detect metadata-only or hidden-content turns. | Chat message, approval variant | Boolean |
| `isDrawnUnderEarlierPlan` | Detect empty continuation represented by an earlier plan. | Message history, message index | Boolean |
| `holdsOnlyCardsOfAnotherTier` | Detect cards owned by another processing tier. | Chat message, displayed approval types | Boolean |
| `workingLineOf` | Select the current progress label for an otherwise empty assistant turn. | Assistant message, approval variant | Progress label or `undefined` |
| `turnNeedsLoader` | Decide whether a thread-level working indicator is needed. | Message history, writing index, approval variant | Boolean |
| `SelectionSourceBadge` | Render AI, manual, or placeholder source metadata. | Source, hidden state | `VendorTag` or no UI |

## Integration Boundaries

Turn Drawing Utils depends on protocol-level concepts rather than transport details:

- Chat messages and parts, including source, tool, reasoning, text, escalation, and approval states.
- Playbook plans and active-step detection.
- Progress stages and their canonical labels.
- Approval-block variants, especially the client behavior that hides reasoning.
- Tool-part display logic for cards waiting on another tier.
- The `VendorTag` UI primitive for selection-source presentation.

It does not directly depend on NATS, HTTP, persistence, or browser storage. Those systems may produce the messages and states it inspects, but the module itself remains a pure classification and rendering layer.

## Operational Scenarios

### Metadata Arrives Before the Body

An assistant message may first commit sources, empty text, or metadata. `hasVisibleText` remains false and `hasDrawnNothing` remains true, allowing the top-anchor behavior and working-line behavior to wait for actual body content.

### A Plan Is Displayed Before Its First Step

An untouched playbook plan is excluded from the drawn-content test used by `workingLineOf`. The progress stage can therefore continue to describe the work until the first active step or answer content replaces it.

### A Tool Is Waiting for Approval

A pending approval or escalation offer suppresses the loader. The reader is expected to make a decision, so showing “working” would incorrectly imply that the system is still processing autonomously.

### Approval Has Been Answered but the Tool Has Not Returned

A standalone approved tool can leave the turn without a visible completion. `leavesTurnUnsaid` allows `turnNeedsLoader` to keep the user informed until the tool emits an output, error, or denial state.

### Client Chat Hides Reasoning

When the client variant receives a reasoning part, the reasoning does not count as a rendered row. If it is the latest part after other visible work, `turnNeedsLoader` can still request a loader so hidden reasoning does not look like a stalled conversation.

## Testing And Maintenance Guidance

When changing this module, preserve the distinctions between:

- Empty text and visible text.
- Sources and body content.
- Client-hidden reasoning and technician-visible reasoning.
- A pending approval and an approval answer in flight.
- A plan that has not started and a plan whose active step has completed.
- A tool that is still running and a tool that has ended.
- A row owned by the current tier and a card waiting on another tier.

Changes should be validated against sequences of message updates, not only isolated messages. In particular, test the transitions from metadata-only commits to body chunks, from approval pending to approval response, and from tool approval to tool output. Also verify that interrupted empty turns remain visible and that loaders are not duplicated when an existing row already explains the current activity.

## Summary

Turn Drawing Utils is the chat presentation policy layer for “what is the assistant doing right now?” It converts protocol state into stable UI decisions: whether content exists, whether a turn is represented elsewhere, which progress label to show, and whether a loader would add useful information. Its companion `SelectionSourceBadge` applies the same presentation-oriented approach to vendor-selection provenance by delegating visual treatment to `VendorTag`.

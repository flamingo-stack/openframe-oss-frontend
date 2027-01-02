# Chat Openframe Attachment Counter

The Chat Openframe Attachment Counter is a small client-side presentation component from the OpenFrame frontend core library. It renders the composer’s attachment summary immediately before the Send control, giving users a compact view of how many files are attached and how many files are already present in the conversation.

The component is defined in the `@flamingo-stack/openframe-frontend-core` artifact and is used by this repository’s web application at runtime. Its implementation is intentionally stateless: attachment selection, validation, upload and scanning state, limit enforcement, and counter-string construction are handled before rendering.

## Purpose and Scope

The Chat Openframe Attachment Counter has one responsibility:

- Accept an `OpenFrameTraySummary` value.
- Read the preformatted `counter` field from that summary.
- Render the value as a non-wrapping inline label in the chat composer.

It does not upload files, inspect file contents, calculate limits, manage attachment state, or control whether Send is enabled. Those concerns belong to the attachment tray and its supporting hooks and utilities.

## Ownership and Runtime Location

| Aspect | Details |
| --- | --- |
| Source repository | [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib) |
| Source file | [`openframe-attachment-counter.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/openframe-attachment-counter.tsx) |
| Package | `@flamingo-stack/openframe-frontend-core` |
| Consuming application | OpenFrame OSS Frontend web application |
| Component | `OpenFrameAttachmentCounter` |
| Rendering mode | Client component |
| DOM test hook | `data-testid="openframe-attachment-counter"` |

The frontend consumes the core package through the pinned prerelease artifact recorded for this repository: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

## Architecture Overview

The component sits at the presentation edge of the attachment pipeline. Upstream attachment logic produces a normalized tray summary; the counter consumes only its display-ready `counter` string. The rest of the summary remains available to neighboring attachment and composer features, but is not interpreted by this component.

```mermaid
flowchart LR
    AttachmentState["Staged attachment state"] --> AttachmentRules["Upload, scanning, and limit rules"]
    AttachmentRules --> TraySummary["OpenFrameTraySummary"]
    TraySummary --> Counter["OpenFrameAttachmentCounter"]
    Counter --> ComposerRow["Chat composer input row"]
    ComposerRow --> SendControl["Send control"]
```

### Component Boundaries

| Boundary | Responsibility | Relationship to the Counter |
| --- | --- | --- |
| Attachment picker and upload flow | Accepts files and tracks their progress | Produces state that eventually informs the summary |
| Attachment validation and view utilities | Determines accepted, pending, and refused-file presentation data | Supplies the derived summary type and display value |
| Attachment tray | Presents individual files and status notes | Shares the same summary context |
| Chat composer | Arranges the input, counter, and Send interaction | Hosts the counter in the input row |
| Chat Openframe Attachment Counter | Displays the compact count | Does not mutate or validate state |

The module tree places this component beside the OpenFrame attachment button, notes, tile, tray, drop overlay, and message-attachment components. Those neighboring modules represent the broader attachment experience; this module is specifically the count-only display surface.

## Data Contract

The component accepts a single object prop:

```typescript
type OpenFrameAttachmentCounterProps = {
  summary: OpenFrameTraySummary;
};
```

`OpenFrameTraySummary` is a derived view model with both counts and user-facing notes. Its fields are:

| Field | Type | Meaning |
| --- | --- | --- |
| `messageCount` | `number` | Files that the outgoing message will carry, excluding refused files |
| `chatCount` | `number` | Files in the chat after sending, including earlier files and the current selection |
| `counter` | `string` | Preformatted display text, such as `2/10 · 5/20 in chat` |
| `pendingCount` | `number` | Files still uploading or scanning |
| `erroredCount` | `number` | Refused files that Send excludes |
| `sendBlocked` | `boolean` | Whether Send must wait for pending files, file limits, or remaining context |
| `notice` | `string \| null` | Server refusal notice when no individual tile displays it |
| `errorNotes` | `{ id: string; name: string; text: string }[]` | Refusal note for each refused file, in tray order |
| `pendingNote` | `string \| null` | User-facing explanation for files still uploading or scanning |
| `leftOutNote` | `string \| null` | Explanation for files that will not be sent |
| `overMessageLimitNote` | `string \| null` | Explanation when the outgoing message contains too many files |
| `stagedTokens` | `number` | Estimated model-token cost of staged files |
| `overContextNote` | `string \| null` | Explanation when staged files exceed the remaining context |

Only `summary.counter` is rendered by this module. The other fields document the state from which the counter is derived and are consumed by other parts of the attachment experience.

## Rendering Behavior

The implementation renders one `span` with three presentation characteristics:

- `shrink-0` prevents the counter from shrinking when the composer row is space-constrained.
- `whitespace-nowrap` keeps the count and its explanatory suffix together.
- `text-ods-text-secondary text-h6` applies the secondary text color and the compact heading-scale typography used by the composer.

The exact rendered value is passed through unchanged from `summary.counter`. This preserves formatting decisions made by the summary builder, including separators, limits, and the `in chat` suffix.

```mermaid
flowchart TD
    Summary["OpenFrameTraySummary"] --> CounterValue["Read summary.counter"]
    CounterValue --> Span["Render span"]
    Span --> TestHook["Attach test id"]
    Span --> Typography["Apply composer typography"]
    Span --> CounterText["Display formatted count"]
```

The component does not conditionally render based on `pendingCount`, `erroredCount`, `sendBlocked`, or any note field. If those states affect the displayed count or whether the control is usable, that decision has already been represented in the supplied summary or in neighboring UI.

## Attachment Count Flow

The expected data flow is a one-way derivation from staged files to display text:

```mermaid
sequenceDiagram
    participant User as "User"
    participant Composer as "Chat Composer"
    participant State as "Attachment State"
    participant Summary as "Summary Builder"
    participant Counter as "Attachment Counter"

    User->>Composer: Selects or removes files
    Composer->>State: Updates staged attachment state
    State->>Summary: Provides upload, scan, limit, and context state
    Summary-->>Composer: Supplies OpenFrameTraySummary
    Composer->>Counter: Passes summary
    Counter-->>Composer: Renders summary.counter
```

The counter therefore updates whenever its parent supplies a new summary object. Because the component has no local state or effects, it does not independently poll upload status, subscribe to chat events, or initiate recalculation.

## Integration With the Composer

The intended placement is the input row before Send. A typical integration conceptually resembles the following arrangement:

```text
[Attachment controls] [Composer input] [Attachment counter] [Send]
```

The counter is an informational element rather than an action. It should remain visible as a compact, non-wrapping unit while the composer’s other controls respond to available width. Send availability is represented by the parent composer and attachment flow; the counter itself does not disable or enable the control.

## State and Error Semantics

The summary contract distinguishes several attachment states:

1. **Accepted files** contribute to `messageCount` and the formatted counter.
2. **Previously present chat files** contribute to `chatCount` and the chat portion of the counter.
3. **Pending files** remain in the staged flow while uploading or scanning; the summary can expose `pendingNote` and mark Send as blocked.
4. **Refused files** are excluded from the outgoing message and can be described by `errorNotes` and `leftOutNote`.
5. **Message-limit overflow** can block Send until files are removed, represented by `overMessageLimitNote`.
6. **Context overflow** can block Send based on estimated token usage, represented by `stagedTokens` and `overContextNote`.
7. **Server refusal** can be surfaced through `notice` when no individual attachment tile owns the message.

These semantics explain why the counter receives the complete summary object even though it renders only one field: the parent can pass one consistent attachment view model to all related surfaces, while each surface selects the fields it needs.

## Accessibility and Testing Considerations

The implementation uses a native inline text element and does not add interaction. The counter’s text is therefore exposed as ordinary rendered text to assistive technology. The non-wrapping behavior should be verified at narrow composer widths so the label does not collide with the Send control or other controls.

The stable test selector is:

```text
data-testid="openframe-attachment-counter"
```

Useful rendering tests should verify:

- The supplied `summary.counter` appears exactly in the component output.
- The stable test id is present.
- The presentation classes preserve non-shrinking and non-wrapping behavior.
- A changed summary value produces the corresponding changed text.
- The component does not render attachment notes or controls that belong to other modules.

The component itself does not require asynchronous test setup because it has no effects, timers, event handlers, or network calls.

## Maintenance Guidance

When changing this module, preserve the following invariants:

- Keep `summary` typed as `OpenFrameTraySummary` rather than reconstructing a partial local shape.
- Render the derived `counter` value rather than duplicating count or limit calculations here.
- Keep the component presentational and free of upload, scanning, validation, and Send-state mutations.
- Preserve `data-testid="openframe-attachment-counter"` unless all consuming tests are updated intentionally.
- Preserve non-wrapping behavior because the value is designed to occupy a compact slot in the composer row.
- Update the upstream summary builder when counter wording or counting semantics change; do not create a second formatter in this component.

## Summary

The Chat Openframe Attachment Counter is the final display step in the attachment-count pipeline. It receives the attachment system’s already-derived `OpenFrameTraySummary`, renders its formatted `counter` value, and stays deliberately isolated from attachment state management. This narrow boundary keeps counting rules centralized while allowing the composer to present a consistent, compact status immediately before Send.

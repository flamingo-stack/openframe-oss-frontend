# Discuss Ref Prompt Utils

## Overview

The Discuss Ref Prompt Utils module provides the shared presentation and prompt-building pieces behind the inline entity-card “Ask Mingo” or “Discuss” affordance. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this repository’s web application.

The module has two related responsibilities:

- Build a consistent natural-language prompt for discussing a referenced record.
- Provide small reusable React UI components for tag lists and highlighted content cards that can appear around interactive chat and record experiences.

The prompt builder is the module’s behavioral center. It deliberately separates user-facing wording from transport-specific retrieval. SSE or guide callers can attach a structured entity filter, while Mingo or NATS callers can append the record type and identifier to the prompt when structured filtering is unavailable.

## Package and Source Boundary

| Item | Value |
| --- | --- |
| Consumed artifact | `@flamingo-stack/openframe-frontend-core` |
| Pinned package reference | `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124` |
| Owning library | OpenFrame OSS Library |
| Runtime consumer | This repository’s `apps/web` application |
| Published source | [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib) |

The core source files documented here are:

- [`discuss-ref-prompt.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/discuss-ref-prompt.ts), which defines the prompt reference contract and builder.
- [`hidden-tags-popup.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/hidden-tags-popup.tsx), which defines the removable hidden-tag popup.
- [`highlight-card.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/highlight-card.tsx), which defines highlighted category content and its responsive grid.

## Architecture Overview

The module is intentionally lightweight. Prompt construction is a pure function, while the UI exports are client-side React components that receive all state and callbacks through props.

```mermaid
flowchart TD
    RecordCard["Inline Record Card"] --> Ref["DiscussPromptRef"]
    Ref --> Builder["buildDiscussPrompt"]
    Builder --> CleanTitle["sanitizeTitleForChat"]
    Builder --> CleanPrompt["Shared Discuss Prompt"]
    CleanPrompt --> Sse["SSE or Guide Transport"]
    CleanPrompt --> Mingo["Mingo or NATS Transport"]
    Sse --> Filter["Structured Entity ID Filter"]
    Mingo --> Reference["Optional Type and ID Suffix"]
    Tags["Tag Input Context"] --> Popup["HiddenTagsPopup"]
    Highlights["Highlight Data"] --> Card["HighlightCard or HighlightCardGrid"]
```

## Responsibilities by Component

### `DiscussPromptRef`

`DiscussPromptRef` is the input contract for a record being discussed. It contains:

- `type`: the document or record type, such as `roadmap_item`.
- `id`: the primary key extracted from a record reference such as `record://type/id`.
- `title`: an optional display title. Synthetic references may temporarily use the identifier as the title before the record row is loaded.

The contract keeps prompt construction independent of a particular entity-card implementation or transport adapter.

### `BuildDiscussPromptOptions`

`BuildDiscussPromptOptions` controls whether the prompt includes an explicit record reference:

- `includeReference: false` by default produces a clean user-facing sentence.
- `includeReference: true` appends `(<type> <id>)` when an identifier is available.

This option exists for transports that cannot send a structured entity filter along with the message.

### `buildDiscussPrompt`

`buildDiscussPrompt` returns the shared prompt text. Its behavior is deterministic:

1. Trim the reference identifier.
2. Trim the optional title.
3. Treat an empty title as unusable.
4. Treat a title equal to the identifier as unusable. This prevents synthetic references from producing prompts such as “Tell me more about 86ad3qvv5”.
5. Sanitize a usable title with `sanitizeTitleForChat`.
6. Use `this item` when no usable title remains.
7. Append the type and identifier only when `includeReference` is enabled and the identifier is non-empty.

The function does not perform retrieval, network requests, navigation, or record validation. Those concerns remain with the caller and its selected transport.

### `HiddenTagsPopup`

`HiddenTagsPopup` renders a positioned list of hidden or selected tags. Each item has a display `label` and an opaque `value`.

Its behavior includes:

- Rendering each item with a stable key derived from its value.
- Truncating long labels while retaining the remove control.
- Calling `onRemove` with the original opaque value.
- Preventing a remove click from bubbling to an enclosing interactive surface.
- Hiding removal controls when `disabled` is true or `onRemove` is absent.
- Wrapping the list in `EscapeLayer` when `onEscape` is supplied, allowing the popup to consume Escape before an enclosing dialog.
- Supporting forwarded DOM refs, custom classes, and inline styles.

The component is client-side and does not own tag state. Consumers decide which items are present and how removal changes the surrounding form or filter state.

### `HighlightCard`

`HighlightCard` presents a single category-led statement. Its `HighlightCardItem` data contains:

- `category`: the emphasized category text.
- `categoryColor`: the category text color.
- `highlightBg`: the background color of the decorative highlight.
- `description`: the remaining statement text.

The component calculates separate highlight widths for mobile and desktop layouts from the category length. It renders the mobile decoration below the desktop breakpoint and a larger desktop decoration at or above that breakpoint.

### `HighlightCardGrid`

`HighlightCardGrid` arranges highlight items into either two or three desktop columns. On narrow screens it collapses to one column. It also calculates row and item positions to apply the correct right and bottom borders without leaving an unwanted border on the final row or final item.

The grid accepts:

- `items`: the highlight records to render.
- `columns`: either `2` or `3`, defaulting to `2`.
- `className`: classes for the outer grid container.
- `cardClassName`: the outer card treatment, with a bordered card default.

## Prompt Construction Flow

The prompt builder supports two transport strategies without duplicating UX copy.

```mermaid
sequenceDiagram
    participant Card as "Inline Entity Card"
    participant Builder as "buildDiscussPrompt"
    participant Clean as "Title Sanitizer"
    participant SSE as "SSE or Guide Sender"
    participant Mingo as "Mingo or NATS Sender"

    Card->>Builder: Reference and transport options
    Builder->>Clean: Sanitize usable title
    Clean-->>Builder: Clean title or empty result
    Builder-->>Card: Tell me more about item
    Card->>SSE: Prompt plus entity ID filter
    Card->>Mingo: Prompt with optional type and ID suffix
```

### Structured Filtering

The SSE or guide path can send a prompt together with an entity ID filter containing the record table identifier and primary key. In that path, the sentence remains readable because retrieval is narrowed structurally rather than through prose.

The prompt builder therefore defaults to omitting the reference suffix. This keeps the visible request concise and avoids exposing implementation-oriented identifiers when the transport already has the exact record.

### Textual Disambiguation

The Mingo or NATS path does not have the same entity-ID-filtered retrieval capability for content records. When callers enable `includeReference`, the builder adds the record type and identifier to the sentence. The agent can then identify the intended row from the message text even if the title is ambiguous.

The suffix is omitted when the identifier is empty. This avoids output such as a dangling pair of parentheses and keeps fallback prompts readable.

## API Examples

### Clean Prompt for a Structured Transport

```typescript
const prompt = buildDiscussPrompt({
  type: 'roadmap_item',
  id: 'item-42',
  title: 'Improve device onboarding',
});

// Tell me more about Improve device onboarding
```

The caller can pair this prompt with its transport-specific entity filter.

### Prompt for a Transport Without Structured Filtering

```typescript
const prompt = buildDiscussPrompt(
  {
    type: 'roadmap_item',
    id: 'item-42',
    title: 'Improve device onboarding',
  },
  { includeReference: true },
);

// Tell me more about Improve device onboarding (roadmap_item item-42)
```

### Synthetic or Incomplete Reference

```typescript
const prompt = buildDiscussPrompt({
  type: 'ticket',
  id: '86ad3qvv5',
  title: '86ad3qvv5',
});

// Tell me more about this item
```

The identifier-only title is treated as missing rather than displayed as the subject of the request.

### Hidden Tag Removal

```typescript
<HiddenTagsPopup
  items={selectedTags}
  onRemove={value => removeSelectedTag(value)}
  onEscape={() => closeTagPopup()}
/>
```

The popup does not assume that tag values are strings. It returns the original value supplied in each `HiddenTagItem`.

## State and Data Ownership

| Concern | Owner |
| --- | --- |
| Record identity and title | Inline entity-card or record-link caller |
| Prompt wording | `buildDiscussPrompt` |
| Title normalization | `sanitizeTitleForChat` from the owning library’s slash-dispatch utilities |
| Retrieval narrowing | Selected transport adapter |
| Hidden-tag collection | Parent form, filter, or autocomplete component |
| Tag removal mutation | `HiddenTagsPopup` caller through `onRemove` |
| Highlight content and colors | Parent content component |
| Responsive layout and borders | `HighlightCard` and `HighlightCardGrid` |

This separation prevents UI components from embedding transport assumptions and prevents the prompt builder from reaching into application state.

## Edge Cases and Invariants

- A missing title produces `Tell me more about this item`.
- A title containing only surrounding whitespace is treated as missing.
- A title equal to the trimmed identifier is treated as missing.
- A usable title is passed through `sanitizeTitleForChat` before interpolation.
- `includeReference` has no effect when the identifier is empty.
- The reference suffix uses the supplied type and trimmed identifier; the builder does not attempt to infer or rewrite the type.
- `HiddenTagsPopup` can be read-only without requiring a separate component because `disabled` and the optional `onRemove` callback suppress removal controls.
- Escape handling is opt-in. Without `onEscape`, the popup leaves Escape behavior to its surrounding surface.
- Highlight grids support only two or three desktop columns by design; mobile always uses one column.

## Integration Guidance

When adding a new Discuss entry point:

1. Build a `DiscussPromptRef` from the record link or entity-card data.
2. Call `buildDiscussPrompt` rather than composing a second sentence locally.
3. Leave `includeReference` disabled when the transport sends a structured entity filter.
4. Enable `includeReference` only when the transport needs textual record identification.
5. Keep transport-specific retrieval metadata outside the prompt builder.
6. Pass tag state and callbacks into `HiddenTagsPopup` instead of modifying the component’s internal rendering.
7. Use `HighlightCardGrid` for repeated highlight content so responsive border logic stays centralized.

## Failure Modes and Diagnostics

| Symptom | Likely cause | Diagnostic direction |
| --- | --- | --- |
| The prompt shows an identifier instead of a title | The reference title is missing or equals the identifier | Verify record loading and the `title` field before invoking the builder |
| The agent discusses the wrong record | The transport lacks structured filtering and the suffix was omitted | Enable `includeReference` for that transport or add structured filtering when supported |
| The prompt contains unexpected title text | The caller supplied a title that `sanitizeTitleForChat` preserves | Inspect the source title and sanitizer behavior in the owning library |
| Tags cannot be removed | `onRemove` is missing or `disabled` is true | Check the popup props and parent state handler |
| Escape closes the dialog instead of the popup | No `onEscape` callback was supplied | Provide an Escape handler when the popup is nested in a dialog |
| Highlight borders look incorrect | Items, column count, or custom card classes do not match the intended layout | Verify `columns` and the number of supplied items |

## Extension Considerations

The prompt text is intentionally centralized. If the Mingo backend later supports an entity ID filter, callers can migrate to structured filtering and stop passing `includeReference` without changing the visible sentence or the `DiscussPromptRef` contract.

Likewise, UI improvements should preserve the ownership boundaries: `HiddenTagsPopup` should remain a controlled presentation component, and highlight layout changes should remain inside the highlight-card components rather than being repeated by individual pages.

## Summary

Discuss Ref Prompt Utils is a small shared boundary between record-oriented UI and chat transports. Its prompt builder guarantees consistent wording and safe title fallback behavior, while its supporting UI components provide reusable interaction patterns for hidden tags and highlighted content. The module is delivered by OpenFrame OSS Library and consumed through the pinned OpenFrame frontend core artifact used by this application.

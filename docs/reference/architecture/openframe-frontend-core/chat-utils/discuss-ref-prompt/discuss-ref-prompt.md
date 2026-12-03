# Discuss Ref Prompt

The Discuss Ref Prompt module is the shared prompt builder for inline entity-card actions in OpenFrame chat. It produces a consistent “Tell me more about …” request while optionally adding an entity type and identifier for transports that cannot apply structured entity filtering.

The implementation is provided by the `@flamingo-stack/openframe-frontend-core` library and is used by applications in this repository. Its source is [discuss-ref-prompt.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/discuss-ref-prompt.ts).

## Purpose and Scope

The Discuss Ref Prompt module centralizes prompt composition for inline entity references. It separates two concerns:

- **User-facing wording:** every transport uses the same readable prompt.
- **Retrieval disambiguation:** a transport can opt into appending the referenced type and primary key when it cannot pass a structured entity filter.

This keeps the affordance stable across chat transports while allowing each transport to preserve its own retrieval behavior.

## Architecture Overview

The module is a small, pure TypeScript utility with one input model, one options model, and one exported function. It depends on `sanitizeTitleForChat` from the neighboring slash-dispatch utility for title normalization.

```mermaid
flowchart LR
    Card["Inline Entity Card"] --> Builder["Discuss Ref Prompt"]
    Builder --> Sanitizer["Title Sanitization"]
    Builder --> Prompt["User-Facing Prompt"]
    Prompt --> SSE["SSE or Guide Transport"]
    Prompt --> NATS["Mingo or NATS Transport"]
    SSE --> Filter["Structured Entity Filter"]
    NATS --> Reference["Textual Type and ID Reference"]
```

### Library Placement

The source file belongs to the chat utility layer of `openframe-frontend-core`, rather than to a page-specific feature. This placement allows card interactions, guide flows, and Mingo chat flows to share the same wording and fallback rules.

The frontend application consumes this library artifact through the pinned package version recorded for the repository: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

## Core Components

### `DiscussPromptRef`

`DiscussPromptRef` describes the record that the user wants to discuss.

| Property | Type | Required | Meaning |
|---|---|---:|---|
| `type` | `string` | Yes | Document or entity type, such as `roadmap_item`. |
| `id` | `string` | Yes | Primary key from the record reference, conceptually `record://type/id`. |
| `title` | `string \| null` | No | Human-readable display title. It may temporarily contain only the identifier for a synthetic Mingo reference. |

The type and identifier are retained even when they are not shown in the default prompt. They are needed when a transport requests an explicit textual reference.

### `BuildDiscussPromptOptions`

`BuildDiscussPromptOptions` controls whether the output includes the entity reference.

| Property | Type | Default | Meaning |
|---|---|---:|---|
| `includeReference` | `boolean` | `false` | Appends `(<type> <id>)` when enabled and the identifier is usable. |

The default is intentionally conservative. The SSE or guide path uses structured filtering, so adding identifiers to the sentence would add noise without improving retrieval.

### `buildDiscussPrompt`

`buildDiscussPrompt(reference, options)` returns a complete prompt string.

Its behavior is:

1. Trim the reference identifier.
2. Trim the optional title.
3. Treat an empty title or a title equal to the identifier as unusable.
4. Sanitize a usable title with `sanitizeTitleForChat`.
5. Build `Tell me more about <title>` or `Tell me more about this item`.
6. If `includeReference` is enabled and the identifier is non-empty, append `(<type> <id>)`.

The function is pure: it does not perform network requests, inspect application state, or choose a transport.

## Prompt Construction Flow

```mermaid
flowchart TD
    Start["DiscussPromptRef Input"] --> TrimId["Trim Identifier"]
    TrimId --> TrimTitle["Trim Optional Title"]
    TrimTitle --> Compare["Compare Title With Identifier"]
    Compare -->|"Usable title"| Sanitize["Sanitize Title"]
    Compare -->|"Empty or identifier-only title"| Fallback["Use this item"]
    Sanitize --> Base["Build Base Prompt"]
    Fallback --> Base
    Base --> Include["Check includeReference and Identifier"]
    Include -->|"Disabled or missing identifier"| ReturnBase["Return Base Prompt"]
    Include -->|"Enabled with identifier"| ReturnRef["Append Type and Identifier"]
```

## Transport Semantics

The same prose has different retrieval significance depending on the transport.

### SSE and Guide Transport

The SSE or guide path sends a structured command override containing an entity identifier filter. In that path, the prompt is primarily the user-facing description; the filter performs the precise narrowing.

Conceptually, the request contains:

```typescript
sendMessage(prompt, {
  commandOverride: {
    entityIdFilter: { tableId, id },
  },
})
```

For this transport, callers should use the default option so the prompt remains clean:

```typescript
const prompt = buildDiscussPrompt(reference)
```

### Mingo and NATS Transport

The Mingo or NATS agent transport does not expose entity-id-filtered retrieval for content types represented by inline cards. The prompt is therefore the principal context available to the agent. Callers should request the textual reference:

```typescript
const prompt = buildDiscussPrompt(reference, { includeReference: true })
```

A resulting prompt can look like `Tell me more about Password Policy (policy pol-123)`. The appended type and identifier help the agent distinguish the intended row when the title is not unique.

```mermaid
flowchart TD
    CardClick["User Clicks Discuss Action"] --> Build["Build Shared Prompt"]
    Build --> Transport{{"Which transport?"}}
    Transport -->|"SSE or guide"| Clean["Clean Prompt"]
    Clean --> Structured["Structured Entity ID Filter"]
    Transport -->|"Mingo or NATS"| Detailed["Prompt With Type and ID"]
    Detailed --> Agent["Agent Uses Textual Reference"]
```

## Input and Output Examples

| Reference | Options | Result |
|---|---|---|
| `{ type: 'ticket', id: 't-42', title: 'Printer issue' }` | Default | `Tell me more about Printer issue` |
| `{ type: 'ticket', id: 't-42', title: 'Printer issue' }` | `{ includeReference: true }` | `Tell me more about Printer issue (ticket t-42)` |
| `{ type: 'device', id: 'dev-7', title: 'dev-7' }` | Default | `Tell me more about this item` |
| `{ type: 'device', id: 'dev-7', title: 'dev-7' }` | `{ includeReference: true }` | `Tell me more about this item (device dev-7)` |
| `{ type: 'policy', id: 'p-9', title: '  Password Policy  ' }` | Default | Sanitized title in the base prompt |
| `{ type: 'policy', id: '  ', title: null }` | `{ includeReference: true }` | `Tell me more about this item` |

The exact treatment of title content beyond trimming is delegated to `sanitizeTitleForChat`. Consumers should not duplicate title-cleaning logic before calling the builder.

## Edge Cases and Invariants

### Identifier-Only Synthetic Titles

A synthetic Mingo record reference can temporarily expose the identifier as its title before the record row loads. The builder detects this condition and uses `this item`, preventing awkward prompts such as `Tell me more about 86ad3qvv5`.

### Missing or Blank Titles

A missing, null, or whitespace-only title uses the same `this item` fallback. This preserves the long-standing SSE behavior and gives the user a meaningful action even when display data is incomplete.

### Blank Identifiers

The identifier is trimmed before use. A blank identifier prevents the optional reference suffix from being appended, even when `includeReference` is true.

### Optional Reference Noise

The suffix is opt-in because structured-filter transports do not need it. This avoids exposing implementation-oriented identifiers in normal user-facing copy while preserving precision for transports that need textual disambiguation.

### Type Handling

The builder does not normalize or validate `reference.type`; it treats the supplied type as the caller's canonical document type. Callers should provide the type used by the relevant record-reference scheme.

## Integration Contract

Consumers should follow these rules:

1. Pass the record's canonical type and primary key in `DiscussPromptRef`.
2. Pass the best available display title, including a null value when it is not loaded.
3. Use the default options for transports that send a structured entity-id filter.
4. Set `includeReference` for transports where the prompt is the only entity-specific retrieval context.
5. Send the returned string unchanged so all entry points preserve identical wording.
6. Do not reimplement title fallback or identifier comparison in individual card components.

## Evolution Path

The source documentation identifies a future simplification: if the agent transport gains structured entity-id filtering, its callers can switch to that filter and stop setting `includeReference`. The builder itself should remain unchanged because the user-facing prose is independent of the retrieval mechanism.

```mermaid
stateDiagram-v2
    [*] --> TextReference
    TextReference --> StructuredFiltering: Agent transport gains entity filter
    StructuredFiltering --> TextReference: Compatibility fallback required
    TextReference --> [*]
    StructuredFiltering --> [*]
```

## Testing and Maintenance Considerations

Because `buildDiscussPrompt` is deterministic and side-effect free, focused tests should cover:

- A normal titled reference with default options.
- A normal titled reference with `includeReference` enabled.
- A null, empty, and whitespace-only title.
- A title equal to the identifier.
- A title requiring sanitization.
- A missing or whitespace-only identifier.
- Preservation of the type and trimmed identifier in the optional suffix.

When changing the wording, update the shared builder rather than transport-specific callers. When changing retrieval behavior, update the transport integration and keep the builder's output contract stable unless the user experience intentionally changes.

## Source and Ownership

- **Implementation:** `openframe-frontend-core/src/components/chat/utils/discuss-ref-prompt.ts`
- **Owning library:** `@flamingo-stack/openframe-frontend-core`
- **Primary responsibility:** shared composition of inline-entity discussion prompts
- **Direct helper dependency:** `sanitizeTitleForChat` from `slash-dispatch-utils`
- **Side effects:** none

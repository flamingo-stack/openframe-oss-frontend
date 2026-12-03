# Chat Message Citations

The Chat Message Citations module provides per-message citation state for the chat interface. It collects a message's source parts, assigns stable citation numbers, and exposes lookup hooks so rendered record links, citation chips, and related cards can resolve the source represented by a message.

The module is implemented by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. Its source is [message-citations.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/message-citations.tsx).

## Purpose And Scope

Chat responses can contain both source records and text citations. A source record may be rendered in more than one place: as a numbered citation, as an inline record link, or as a card. Reconstructing source identity independently in each renderer would make those surfaces drift apart.

The Chat Message Citations module establishes one React context per message. It provides:

- `useMessageCitations`, which derives message sources and a source-id-to-number map.
- `MessageCitationsProvider`, which makes that derived state available to descendants.
- `useMessageSourceOf`, which resolves a record type and identifier to the message source part that owns it.
- `useMessageSourceOfNumber`, which resolves a displayed citation number to its source part.

The module does not fetch sources, create citations, or navigate to records. Those responsibilities remain with the chat protocol, message renderer, and record-link consumers.

## Architecture Overview

The module sits between chat message data and presentation components. The message parts are the input; protocol helpers derive citation identity; the provider distributes the result to descendants.

```mermaid
flowchart TD
    Parts["Chat message parts"] --> Derive["useMessageCitations"]
    Derive --> Sources["Stable source parts"]
    Derive --> Numbers["Citation number map"]
    Sources --> Provider["MessageCitationsProvider"]
    Numbers --> Provider
    Provider --> RecordLookup["useMessageSourceOf"]
    Provider --> NumberLookup["useMessageSourceOfNumber"]
    RecordLookup --> RecordSurface["Record links and cards"]
    NumberLookup --> CitationSurface["Citation chips and markers"]
```

## Core Components

### MessageCitations

`MessageCitations` is the context value shape:

```typescript
interface MessageCitations {
  sources: readonly ChatSourcePart[];
  numbers: ReadonlyMap<string, number>;
}
```

` sources` contains the source parts belonging to the current message. `numbers` maps each cited source identifier to the number displayed for that source. The map is read-only at the type level, which prevents consumers from treating citation numbering as mutable presentation state.

### MessageCitationsProvider

`MessageCitationsProvider` is the provider exported from the module. It is the React context provider for a single message. A message renderer should place it around all descendants that need to resolve citations, record links, or source-backed cards.

The provider itself does not derive data. Its value is normally created by `useMessageCitations` and passed directly to the provider.

### useMessageCitations

```typescript
function useMessageCitations(parts: readonly ChatPart[]): MessageCitations
```

This hook derives the context value from the complete list of message parts:

1. `useStableSources(parts)` filters the parts down to source parts.
2. `citationNumbers(parts)` scans text parts and assigns numbers to cited source identifiers.
3. `useStableShallow` preserves the previous number object when its shallow contents have not changed.
4. `useMemo` returns a context value containing the stable sources and a `Map` built from the number entries.

The result is designed for streaming chat. As deltas arrive, unchanged source and numbering identities can be reused, reducing unnecessary updates for memoized markdown blocks and their descendants.

### useMessageSourceOf

```typescript
function useMessageSourceOf(type: string, id: string): ChatSourcePart | null
```

This hook resolves a record reference to its source part:

1. It reads `sources` from `MessageCitationsContext`.
2. It converts the record type and identifier to the canonical record URI with `recordHref(type, id)`.
3. It normalizes each source identifier with `normalizeSourceId`.
4. It returns the first source whose normalized identifier equals the record URI.

The hook returns `null` when no provider is present or when the record does not match a source in the message. This makes the hook safe for components that can render both inside and outside a message citation boundary.

### useMessageSourceOfNumber

```typescript
function useMessageSourceOfNumber(number: number): ChatSourcePart | null
```

This hook resolves a citation number to a source part. It returns `null` when no context is available or when no source has the requested number. It iterates over the context map, finds the source identifier whose value equals `number`, and then finds the corresponding source part.

This lookup intentionally uses the source identifier stored in the number map without normalization during the final source lookup. Therefore, the source identifier used by `citationNumbers` and the `sourceId` on the source part must agree for the numbered lookup to succeed.

## Data Model And Numbering

### Source Collection

`useStableSources` filters `ChatPart` values with the protocol's source-part predicate. The resulting list preserves the order in which source parts occur in the message parts array.

### Citation Number Assignment

`citationNumbers(parts)` only processes text parts that contain citations. For each such part, citations are sorted by their position in that part. The helper then assigns the next number the first time it encounters a source identifier.

This produces a first-occurrence numbering scheme:

- A source cited several times receives one number.
- The number is based on the source's first cited position across the message parts.
- Sources that exist in the message but are never cited do not receive a number.
- Numbering starts at `1`.

```mermaid
flowchart LR
    TextParts["Text parts with citations"] --> Sort["Sort citations by position"]
    Sort --> Seen["Check source identifier"]
    Seen -->|"New source"| Assign["Assign next number"]
    Seen -->|"Existing source"| Reuse["Reuse existing number"]
    Assign --> NumberMap["Source id to number map"]
    Reuse --> NumberMap
```

### Record URI Matching

`recordHref(type, id)` creates a record URI from the record type and an encoded identifier. Parentheses are additionally percent-encoded after `encodeURIComponent`, so record links use the same canonical representation expected by source identifiers.

`useMessageSourceOf` applies `normalizeSourceId` to source identifiers before comparing them with the generated record URI. This allows equivalent record identifiers in supported source formats to resolve to the same record link.

## Runtime Data Flow

The typical per-message flow is:

```mermaid
sequenceDiagram
    participant Renderer as Message renderer
    participant Hook as useMessageCitations
    participant Protocol as Chat protocol helpers
    participant Provider as MessageCitationsProvider
    participant Child as Citation or record child

    Renderer->>Hook: Pass message parts
    Hook->>Protocol: Filter source parts
    Hook->>Protocol: Calculate citation numbers
    Protocol-->>Hook: Sources and source-id map
    Hook-->>Renderer: Context value
    Renderer->>Provider: Provide per-message value
    Child->>Provider: Read citation context
    Provider-->>Child: Sources and numbers
    Child->>Protocol: Resolve record URI when needed
    Protocol-->>Child: Matching source or null
```

## Integration Pattern

A message-level integration generally follows this shape:

```tsx
function MessageBody({ parts }: { parts: readonly ChatPart[] }) {
  const citations = useMessageCitations(parts);

  return (
    <MessageCitationsProvider value={citations}>
      <RenderedMessage parts={parts} />
    </MessageCitationsProvider>
  );
}
```

A descendant can then resolve either a record reference or a citation number:

```tsx
function RecordCitation({ type, id, number }: Props) {
  const sourceForRecord = useMessageSourceOf(type, id);
  const sourceForNumber = useMessageSourceOfNumber(number);
  const source = sourceForRecord ?? sourceForNumber;

  if (!source) return null;
  return <SourceChip source={source} />;
}
```

The example illustrates the lookup contract rather than prescribing a particular visual component. Consumers should keep navigation, accessibility labels, and source-card behavior in their own presentation layer.

## React Identity And Streaming Behavior

The module explicitly accounts for streaming message updates:

- `useStableSources` preserves source-array identity when the filtered sources are shallowly unchanged.
- `useStableShallow` preserves the derived citation-number object when its entries are shallowly unchanged.
- `useMemo` avoids constructing a new context value unless either stable dependency changes.

These choices matter because markdown renderers may memoize blocks while new stream deltas update other parts of the message. Stable identities reduce avoidable rerenders and help record-link overrides observe the correct message-level context.

The context is intentionally per message rather than global. Two messages may cite similarly named records while having different source sets or numbering. Each message therefore needs its own provider boundary.

## Lookup Semantics And Edge Cases

### Missing Provider

Both lookup hooks return `null` when called outside `MessageCitationsProvider`. Components can therefore be reused in contexts where citation state is optional.

### Unknown Record

`useMessageSourceOf` returns `null` when the message has no source whose normalized identifier matches the generated record URI. The hook does not synthesize a source from the record arguments.

### Unknown Number

`useMessageSourceOfNumber` returns `null` when the number is not present in the citation map. Consumers should treat this as an absent citation, not as an error.

### Uncited Sources

A source part can be present without appearing in the number map if no text citation references its identifier. Such a source remains available through `sources` to consumers that render source parts directly, but it cannot be resolved by citation number.

### Duplicate Citations

Repeated citations to the same source identifier reuse the original number. The numbering helper does not create duplicate numbers for repeated references.

### Identifier Representation

Record lookup normalizes source identifiers before comparison. Number lookup uses the identifier stored in the number map to find the source part. Integrations should preserve source identifiers consistently across citation metadata and source parts.

## Dependency Boundaries

The module depends on four categories of functionality:

| Dependency | Role |
| --- | --- |
| React context and memoization | Stores per-message state and controls value identity. |
| Chat message protocol types | Supplies `ChatPart` and `ChatSourcePart`. |
| Citation protocol helper | Converts message citations into a source-id-to-number map. |
| Record-link protocol helpers | Builds canonical record URIs and normalizes source identifiers. |
| Stable shallow hooks | Prevents unnecessary identity changes during streaming updates. |

The module does not depend on a transport, cache, API request, or router. It is a pure presentation-state adapter over already available message parts.

## Operational Considerations

- Create one provider per rendered message, not one provider around the entire chat transcript.
- Pass the same complete parts collection used by the message renderer so citation numbering reflects the rendered message.
- Keep provider placement above markdown links, citation chips, and source-backed cards that need lookup state.
- Handle `null` from both lookup hooks as a normal missing-data state.
- Avoid mutating the returned `sources` array or `numbers` map, even though JavaScript does not enforce the read-only TypeScript annotations at runtime.
- Preserve source identifiers when transforming protocol data; changing them can break number-to-source resolution.

## Source Reference

The implementation documented here is maintained in the OpenFrame OSS Library and consumed through `@flamingo-stack/openframe-frontend-core` version `0.0.977` by OpenFrame OSS Frontend.

- [Source implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/message-citations.tsx)

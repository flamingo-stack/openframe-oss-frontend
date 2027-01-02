# Chat Message Citations

The Chat Message Citations module provides the per-message citation context used by chat rendering. It derives the message's source parts and citation-number assignments, keeps those values stable while streamed message parts change, and exposes lookup hooks for citation chips, record links, and source-backed cards.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and runs inside this repository's web application. Its implementation is defined in [`message-citations.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/message-citations.tsx).

## Purpose and Scope

Chat responses can contain both conversational content and source metadata. The Chat Message Citations module establishes a message-scoped contract for that metadata:

- `MessageCitations` stores the message's source parts and a source-ID-to-number map.
- `useMessageCitations` derives that contract from the message's `ChatPart` values.
- `MessageCitationsProvider` makes the contract available to descendants without threading props through every message-rendering layer.
- `useMessageSourceOf` resolves a record type and ID to the source part that owns the corresponding record link.
- `useMessageSourceOfNumber` resolves a displayed citation number to its source part.

The module does not fetch citations, mutate chat state, or render the citation UI by itself. `MessageCitations` is the context data shape; the component named `MessageCitations` in the module tree refers to this exported interface rather than a rendered React component.

## Architectural Position

The module sits between chat-protocol data and message presentation. Protocol helpers identify source parts and citation numbers, while message-level consumers read the context to decorate links, chips, and cards.

```mermaid
flowchart LR
    Parts["Chat Parts"] --> Derive["useMessageCitations"]
    Derive --> Sources["Stable Sources"]
    Derive --> Numbers["Citation Number Map"]
    Sources --> Context["MessageCitations Provider"]
    Numbers --> Context
    Context --> RecordLookup["useMessageSourceOf"]
    Context --> NumberLookup["useMessageSourceOfNumber"]
    RecordLookup --> RecordUI["Record Links and Cards"]
    NumberLookup --> CitationUI["Citation Chips"]
```

The implementation is intentionally a separate module so independently composed consumers can share the same message-level source identity without importing one another. This is particularly important for markdown links and card dispatch: a link's identity can remain stable while streamed tokens are appended to the message.

## Core Data Model

### `MessageCitations`

`MessageCitations` is the context value exposed to message descendants:

| Field | Type | Meaning |
| --- | --- | --- |
| `sources` | `readonly ChatSourcePart[]` | Source parts belonging to the current message. |
| `numbers` | `ReadonlyMap<string, number>` | Citation number keyed by source ID. |

The source IDs in `numbers` are the IDs produced by the chat-protocol citation parser. The source list remains ordered as provided by the message, so a lookup can return the original `ChatSourcePart` rather than a reconstructed object.

### Context Boundary

The module creates a React context whose empty value is `null` and exports its provider as `MessageCitationsProvider`. This gives consumers an explicit no-provider state:

- `useMessageSourceOf` returns `null` if no citation context is available.
- `useMessageSourceOfNumber` returns `null` if no citation context is available.
- A consumer can therefore be rendered outside a cited message without throwing because of a missing provider.

The context is intended to be scoped to one message. It must not be treated as a conversation-wide citation registry because source IDs and citation numbers are derived from the supplied message parts.

## Deriving a Message Citation Context

`useMessageCitations(parts)` performs three related operations:

1. It calls `useStableSources(parts)` to obtain the source parts with stable identity when the relevant source data has not changed.
2. It calls `citationNumbers(parts)` and converts the resulting entries into an object for `useStableShallow`.
3. It memoizes a context value containing the stable sources and a `Map` of the stable citation entries.

The resulting value is memoized with the stable source collection and stable citation entries as dependencies. This prevents unrelated streamed deltas from forcing consumers to observe a new citation context when the citation data itself is unchanged.

```mermaid
flowchart TD
    Input["Message Parts"] --> SourceDerivation["useStableSources"]
    Input --> CitationDerivation["citationNumbers"]
    CitationDerivation --> EntryObject["Object From Citation Entries"]
    EntryObject --> StableEntries["useStableShallow"]
    SourceDerivation --> Memo["Memoized MessageCitations"]
    StableEntries --> Memo
    Memo --> Provider["MessageCitationsProvider"]
```

The implementation creates a new `Map` for the memoized value from the stable entry object. Consumers should use the `ReadonlyMap` interface and should not rely on mutating the map.

## Lookup APIs

### `useMessageSourceOf`

`useMessageSourceOf(type, id)` resolves a record-backed link to its source part:

1. Read `sources` from the current context.
2. Build the canonical record URI with `recordHref(type, id)`.
3. Normalize each source ID with `normalizeSourceId`.
4. Return the first source whose normalized ID matches the record URI.
5. Return `null` when there is no provider or no matching source.

This lookup allows a record link embedded in message markdown to recover the source metadata that belongs to the same message. Normalizing the source ID before comparison makes the lookup tolerant of the source-ID representation accepted by the chat protocol.

```mermaid
flowchart TD
    RecordInput["Record Type and ID"] --> CanonicalHref["recordHref"]
    SourcesInput["Message Sources"] --> Normalize["normalizeSourceId for Each Source"]
    CanonicalHref --> Match["Compare Canonical URI"]
    Normalize --> Match
    Match -->|"Match"| SourcePart["Return ChatSourcePart"]
    Match -->|"No Match"| NullResult["Return null"]
```

### `useMessageSourceOfNumber`

`useMessageSourceOfNumber(number)` resolves a citation marker to its source part:

1. Read the complete `MessageCitations` value from context.
2. Iterate over the source-ID-to-number map.
3. Find the entry whose number equals the requested number.
4. Search the message's source list for the exact source ID from that entry.
5. Return the matching source part, or `null` when either lookup fails.

The number comparison uses strict equality. The source lookup in this path compares the source ID directly, unlike `useMessageSourceOf`, which normalizes source IDs for record-URI matching.

```mermaid
sequenceDiagram
    participant Chip as Citation Chip
    participant Hook as useMessageSourceOfNumber
    participant Context as MessageCitations Context
    participant Sources as Source List
    Chip->>Hook: Request citation number
    Hook->>Context: Read numbers and sources
    Context-->>Hook: Return message citation data
    Hook->>Hook: Find matching number
    Hook->>Sources: Find exact source ID
    Sources-->>Hook: Return source or no match
    Hook-->>Chip: Return ChatSourcePart or null
```

## Integration Flow

A typical message rendering flow derives citations once at the message boundary and provides them to descendants. Citation chips can resolve numeric markers, while markdown record links and source-backed cards can resolve records independently through the same context.

```mermaid
flowchart TD
    Message["Rendered Chat Message"] --> Parts["ChatPart Array"]
    Parts --> CitationState["useMessageCitations"]
    CitationState --> Provider["MessageCitationsProvider"]
    Provider --> Markdown["Message Markdown"]
    Provider --> Chips["Citation Chips"]
    Provider --> Cards["Record Cards"]
    Markdown --> RecordHook["useMessageSourceOf"]
    Chips --> NumberHook["useMessageSourceOfNumber"]
    Cards --> RecordHook
    RecordHook --> SourceMetadata["Source Metadata"]
    NumberHook --> SourceMetadata
```

The module is therefore a coordination boundary rather than a visual component. The surrounding chat message parts and citation-chip modules own presentation, while this module owns message-local source identity and lookup semantics.

## Streaming and Identity Behavior

Chat messages may be assembled incrementally. The module accounts for that by using `useStableSources` and `useStableShallow` before constructing its memoized context value.

This behavior has several consequences:

- A new chat-part array does not necessarily imply a new `sources` identity.
- Citation-number entries that are shallowly unchanged can retain their stable representation.
- Consumers can remain compatible with markdown block memoization and other memoized message-rendering layers.
- When a source or citation assignment genuinely changes, the derived context changes and consumers can update.

The stability optimization does not make the data immutable at the protocol level. It only preserves identities when the relevant derived values are unchanged.

## Failure and Edge Cases

| Situation | Result |
| --- | --- |
| A lookup runs outside `MessageCitationsProvider` | The lookup hook returns `null`. |
| A record has no matching source | `useMessageSourceOf` returns `null`. |
| A citation number is not present in the number map | `useMessageSourceOfNumber` returns `null`. |
| A number maps to an ID absent from `sources` | `useMessageSourceOfNumber` returns `null`. |
| Multiple sources could otherwise be candidates for a record URI | `useMessageSourceOf` returns the first matching source in source order. |
| The requested citation number is not the exact numeric value stored | No match is returned. |

These null results are part of the API contract and let presentation components omit a citation affordance or fall back to ordinary link/card behavior.

## Dependency Relationships

The implementation depends on the following library-level contracts:

- `ChatPart` and `ChatSourcePart` from the chat-message protocol define the input and source-part types.
- `citationNumbers` from the citations protocol derives citation-number entries from message parts.
- `recordHref` and `normalizeSourceId` from the record-link protocol provide canonical record matching.
- `useStableSources` and `useStableShallow` provide identity preservation for streamed rendering.
- React `createContext`, `useContext`, and `useMemo` provide the context boundary and memoized derivation.

At runtime, the frontend consumes these contracts from `@flamingo-stack/openframe-frontend-core`, pinned in this repository through the OpenFrame OSS Library dependency.

## Implementation Reference

The complete implementation and its source-level comments are available in the OpenFrame OSS Library:

- [`message-citations.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/message-citations.tsx)

For related behavior, consult the chat protocol and message-rendering implementations in the same library. This document intentionally does not invent local documentation links for those modules because their generated documentation files were not provided or created in this run.

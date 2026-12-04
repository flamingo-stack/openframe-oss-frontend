# Ui Markdown Heading Ids

The Ui Markdown Heading Ids module provides deterministic, document-wide anchor IDs for headings rendered by the shared Markdown engine. It computes IDs from the processed Markdown source, associates them with source line numbers, and exposes the result through React context and hooks. This keeps rendered anchors aligned with extracted document sections while remaining safe under streaming updates, memoized blocks, and React StrictMode.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact used by this application. The source file is [`heading-ids.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/markdown/heading-ids.ts).

## Purpose And Scope

The Ui Markdown Heading Ids module solves four related problems:

- Assigning stable IDs to every source heading.
- Reusing backend-provided section IDs for eligible H1 and H2 headings.
- Preventing duplicate IDs when headings repeat or backend section titles collide.
- Resolving headings rendered from source positions, including headings parsed inside streaming units.

The module is presentation infrastructure rather than a Markdown parser. Heading discovery and slug generation are delegated to the shared Markdown heading utilities, while this module coordinates those results with React rendering.

## Architecture Overview

```mermaid
flowchart TD
    Source["Processed Markdown Source"] --> Scan["scanHeadings"]
    Source --> Plain["stripInlineMarkdown"]
    Sections["Optional Backend Sections"] --> Build["buildHeadingIdMap"]
    Scan --> Build
    Plain --> Build
    Dedupe["createHeadingIdDeduper"] --> Build
    Build --> Map["Line to Heading ID Map"]
    Map --> Context["HeadingIdMapContext"]
    Context --> Lookup["useHeadingId"]
    Offset["HeadingLineOffsetContext"] --> Lookup
    Lookup --> Renderer["Heading Renderer"]
    Map --> Taken["useAssignedHeadingIds"]
    Taken --> Fallback["resolveFallbackHeadingId"]
```

At the center is a pure line-to-ID map. The renderer does not maintain a counter and does not derive an ID from render order. Instead, it looks up the ID using the heading node's source position.

## Core Data Model

### Heading Section

`HeadingSection` describes a section ID supplied by an upstream extractor or backend:

- `id`: The externally assigned anchor ID.
- `title`: The heading title used to match rendered Markdown.
- `level`: The heading level, such as H1 or H2.

Backend section IDs are considered only for heading levels up to the extractor's configured maximum level, currently level 2. Deeper headings receive locally derived IDs.

### Heading ID Map

`HeadingIdMap` is a read-only map from a one-based, document-wide source line to a heading ID. The map is the contract between source scanning and rendering. It allows a heading renderer to remain pure even when Markdown is rendered in independent or memoized subtrees.

### Contexts

The module exports two contexts:

- `HeadingIdMapContext` stores the current document map.
- `HeadingLineOffsetContext` stores an offset used when a parsed Markdown unit has positions relative to that unit rather than the complete document.

The default map is empty and the default line offset is zero.

## Heading ID Generation

`buildHeadingIdMap(content, sectionIds?)` performs the complete deterministic assignment pass.

### Input Normalization

For each scanned heading, the function:

1. Reads the source line, heading level, and raw heading text.
2. Removes inline Markdown formatting through `stripInlineMarkdown`.
3. Trims the resulting title.
4. Tracks both the total heading ordinal and the extractor-visible section ordinal.

This normalization ensures that headings such as `**Setup**`, `` `Setup` ``, and plain `Setup` produce the same title for matching and slugging purposes.

### Backend Section Matching

When section data is available and the heading is H1 or H2, the function tries several title variations:

- The normalized title.
- The lowercase title.
- The title with heading emojis removed.
- The lowercase, emoji-free title.

A matching backend ID takes precedence over a generated slug. It is still passed through the shared deduper, so backend data cannot create duplicate DOM IDs.

### Generated Slugs

When no backend section ID is assigned, the module calls `slugifyHeadingText`. The resulting base slug is passed to `createHeadingIdDeduper`, which makes repeated IDs unique in document order:

- First occurrence: `setup`
- Second occurrence: `setup-2`
- Third occurrence: `setup-3`

The exact slug rules belong to the shared `utils/markdown-heading-id` implementation. Keeping that implementation shared with section extraction is what preserves extractor-to-renderer parity.

### Fallback Namespaces

Symbol-only or otherwise non-sluggable headings require a fallback:

- H1 and H2 use `section-N`, where `N` is the ordinal among headings visible to the section extractor.
- Deeper headings use `heading-N`, where `N` is the ordinal among all scanned headings.

Separate namespaces prevent a deeper heading from colliding with a section-extractor fallback.

## Rendering Flow

```mermaid
sequenceDiagram
    participant Engine as Markdown Engine
    participant Builder as Heading ID Builder
    participant Provider as Heading ID Context
    participant Node as Heading Renderer
    participant DOM as Rendered Document
    Engine->>Builder: Process current Markdown content
    Builder->>Builder: Scan headings and normalize titles
    Builder-->>Engine: Return line to ID map
    Engine->>Provider: Publish map and line offset
    Node->>Provider: Read map and offset
    Node->>Node: Read node.position.start.line
    Node->>Provider: Look up document-wide line
    Provider-->>Node: Return deterministic heading ID
    Node->>DOM: Render heading with anchor ID
```

`useHeadingId(node)` reads the current map and line offset from context. If the heading has a numeric source line, it returns the ID at `line + offset`. If no usable position exists, it returns `undefined`, allowing the caller to use fallback handling.

## Streaming Markdown Behavior

Streaming Markdown is rendered as multiple atomic units. A heading node can therefore have a position relative to its unit rather than the complete document. The streaming path supplies `HeadingLineOffsetContext` so the lookup is converted to a document-wide line.

The map is rebuilt from the growing processed content, but completed blocks do not need to derive IDs again. This prevents two important classes of errors:

- A completed block retaining an old ID while a newly rendered tail reuses the same ID.
- A heading ID changing because a render pass reset or advanced a mutable counter.

The context design also avoids placing the changing map in the Markdown components-map identity. Only consumers that actually read heading IDs need to update as the document changes.

## Stable Map Identity

`useHeadingIdMap(content, sectionIds?)` memoizes a newly calculated map and then compares it with the previously carried map using `sameHeadingIdMap`.

When the entries are unchanged, the previous map object is returned. This matters during token-by-token streaming: content can change without adding or modifying a heading, and preserving map identity prevents every existing heading consumer from re-rendering.

When heading entries genuinely change, the new map is carried into state. The state-based carry-forward is intentional: it avoids publishing a map from a render attempt that React later abandons.

## Fallback Heading IDs

`resolveFallbackHeadingId(base, taken)` handles headings that do not have a source position, typically headings synthesized by a Markdown plugin.

Its behavior is pure:

1. Return the base ID when it is empty or unused.
2. If the base ID is taken, try `base-2`, `base-3`, and so on.
3. Return the first unused candidate.

The `taken` set is supplied by the caller rather than mutated internally. Consequently, this function does not depend on render order. Position-less headings with identical text still require the caller to provide an appropriate uniqueness strategy if they must be distinguished from one another.

## Assigned ID Cache

`useAssignedHeadingIds()` exposes the set of IDs already present in the current map. The module caches this set in a `WeakMap` keyed by map identity.

This cache has two properties:

- It is automatically scoped to the lifetime of the map object.
- It is computed once for a stable map instead of once per heading and per streamed token.

The result is read-only at the API boundary and is suitable for fallback resolution.

## Text Extraction

`extractText(node)` converts mixed React children into plain text for heading processing:

- Strings are returned directly.
- Arrays are recursively concatenated.
- Valid React elements are traversed through their `children` prop.
- Other values produce an empty string.

This supports headings containing emphasis, links, code, or other inline React nodes without including component structure in the resulting title.

## Dependency Relationships

The module relies on the following shared-library responsibilities:

- `scanHeadings` discovers headings and their source positions.
- `slugifyHeadingText` creates the canonical slug base.
- `stripHeadingEmojis` supports backend-title matching.
- `createHeadingIdDeduper` guarantees document-level uniqueness.
- `stripInlineMarkdown` aligns source text with rendered inline content.
- The Markdown engine provides the processed content and consumes the contexts.
- The section extractor supplies compatible `HeadingSection` records and fallback semantics.

These are runtime library dependencies from `@flamingo-stack/openframe-frontend-core`, not application-local implementations. The Ui Markdown Heading Ids module should therefore be treated as an adapter between shared Markdown utilities and React Markdown rendering.

## Correctness Invariants

Maintainers should preserve these invariants when changing the module:

1. Identical content and identical section data must produce identical map entries.
2. Each source heading line must map to at most one ID.
3. Repeated headings must be deduplicated in document order.
4. H1 and H2 fallback ordinals must match section extraction.
5. A backend ID must still pass through the local deduper.
6. Heading lookup must use source position plus an explicit offset, never render order.
7. A map with unchanged entries should retain its object identity.
8. Fallback resolution must derive taken IDs from the map rather than from mutable renderer state.

## Performance Characteristics

The main map construction is linear in the number of scanned headings plus the cost of scanning the Markdown source. Map identity stabilization adds a comparison proportional to the number of map entries when content changes.

The assigned-ID set is linear in the number of headings for each distinct map identity and is then reused through the `WeakMap` cache. This is especially important for streaming documents, where content updates are frequent but headings often remain unchanged.

## Failure Modes And Diagnostics

### Duplicate Anchors

If duplicate anchors appear, inspect the relationship between `scanHeadings`, `slugifyHeadingText`, and the deduper first. Do not reintroduce a mutable counter into a renderer. Duplicate IDs usually indicate that the renderer and extractor are using different normalization, scanning, or deduplication rules.

### Incorrect Streaming Links

If links target the wrong heading during streaming, verify that the heading renderer receives the document-wide map and that `HeadingLineOffsetContext` is set for unit-relative parsing.

### H1 Or H2 Fallback Mismatch

If extracted sections and rendered anchors disagree for symbol-only headings, compare the section ordinal rules with `EXTRACTOR_MAX_LEVEL`. The section fallback must count only headings visible to extraction.

### Excessive Re-rendering

If completed Markdown blocks re-render for every token, check that the stable map from `useHeadingIdMap` is being provided through context and that the changing map is not used as a dependency that recreates the entire renderer component map.

### Missing IDs For Synthesized Headings

A heading without a source position cannot be found in the line map. Such headings must use `resolveFallbackHeadingId` with the set returned by `useAssignedHeadingIds`, or the caller must provide another deterministic identity.

## Testing Considerations

Tests for this module should cover:

- Plain headings, formatted headings, linked headings, and code-styled headings.
- Repeated titles and repeated backend section titles.
- Emoji-bearing titles and case variations.
- Symbol-only H1, H2, and deeper headings.
- Headings at multiple source lines.
- Unit-relative positions with a non-zero line offset.
- Map identity stability when content changes without changing headings.
- Map identity changes when a heading is added, removed, or renamed.
- StrictMode-style repeated rendering.
- Memoized streaming blocks whose IDs must remain unique.
- Position-less fallback headings and occupied fallback IDs.
- Recursive extraction of text from arrays and nested React elements.

## Operational Summary

The Ui Markdown Heading Ids module establishes a single deterministic path from Markdown source to rendered anchor IDs:

```mermaid
flowchart LR
    Markdown["Processed Markdown"] --> Normalize["Normalize Heading Text"]
    Normalize --> Assign["Match Section ID or Create Slug"]
    Assign --> Deduplicate["Deduplicate IDs"]
    Deduplicate --> LineMap["Store by Source Line"]
    LineMap --> Lookup["Lookup During Render"]
    Lookup --> Anchor["Stable Heading Anchor"]
```

The essential design choice is to calculate IDs before heading rendering and to perform rendering as a pure lookup. That choice keeps deep links correct across streaming, memoization, and StrictMode while preserving compatibility with the shared section extractor.
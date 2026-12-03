# Utils Markdown Heading Id

The Utils Markdown Heading Id module is the shared, server-safe source of truth for discovering Markdown headings and assigning stable, unique anchor identifiers. It is consumed by Markdown section extraction and Markdown renderers so table-of-contents entries, deep links, scroll-spy targets, and rendered heading identifiers remain aligned.

The module is published by the OpenFrame Frontend Core library and consumed by this frontend through `@flamingo-stack/openframe-frontend-core`. The implementation source is [`markdown-heading-id.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/markdown-heading-id.ts).

## Module Role

The module solves two related problems:

1. It converts heading text into predictable URL-fragment-friendly slugs.
2. It scans Markdown source using renderer-compatible rules and deduplicates repeated identifiers.

The implementation centralizes logic that previously existed in separate renderer and section-extraction copies. Keeping these operations together prevents a heading from receiving one identifier in the rendered document and another identifier in extracted navigation metadata.

```mermaid
flowchart LR
    Source["Markdown source"] --> Scan["scanHeadings"]
    Scan --> Slug["slugifyHeadingText"]
    Slug --> Deduper["createHeadingIdDeduper"]
    Deduper --> Render["Rendered heading ids"]
    Scan --> Sections["Section and table-of-contents metadata"]
    Render --> DeepLinks["Deep links and scroll targets"]
    Sections --> DeepLinks
```

## Public Components

| Component | Kind | Responsibility |
| --- | --- | --- |
| `ScanHeadingsOptions` | Interface | Configures frontmatter, raw-HTML, and fenced-code handling. |
| `ScannedHeading` | Interface | Represents a heading level, source line, and raw title text. |
| `stripHeadingEmojis` | Function | Removes supported emoji ranges and trims the result. |
| `slugifyHeadingBase` | Function | Applies the core lowercase, cleanup, whitespace, and hyphen normalization chain. |
| `slugifyHeadingText` | Function | Applies emoji removal followed by the standard slugification chain. |
| `scanHeadings` | Function | Finds headings emitted by the Markdown renderer in document order. |
| `createHeadingIdDeduper` | Function | Returns a closure that gives repeated slugs deterministic numeric suffixes. |

## Heading Slug Generation

### Emoji Normalization

`stripHeadingEmojis` removes characters in three Unicode ranges:

- Miscellaneous Symbols and Pictographs, from `U+1F300` through `U+1F9FF`.
- Miscellaneous Symbols, from `U+2600` through `U+26FF`.
- Dingbats, from `U+2700` through `U+27BF`.

The function then trims surrounding whitespace. Emoji removal is intentionally separate from the base slug operation because section extraction can expose emoji stripping as an option while renderers use the complete default chain.

### Core Slug Chain

`slugifyHeadingBase` performs these transformations in order:

1. Trim leading and trailing whitespace.
2. Convert text to lowercase.
3. Remove characters that are not word characters, whitespace, or hyphens.
4. Convert one or more whitespace characters into a hyphen.
5. Remove leading and trailing hyphens.

Symbol-only input can produce an empty string. The scanner or its consumers must provide a fallback such as `section-N` when no usable slug remains.

`slugifyHeadingText` is the renderer-oriented convenience function. It first calls `stripHeadingEmojis`, then applies `slugifyHeadingBase`.

```typescript
slugifyHeadingText("🚀 Getting Started: API v2")
// "getting-started-api-v2"
```

## Heading Scanning

`scanHeadings` accepts the original Markdown string and returns `ScannedHeading` values in source order. Each result contains:

- `line`: a one-based source line number.
- `level`: a heading level from 1 through 6.
- `text`: the raw title text before inline-Markdown stripping and slugification.

The scanner preserves the original source and line positions. This is important because renderer identifier maps are keyed by source lines, and fence masking is length-preserving.

### Supported Heading Forms

The scanner recognizes the following heading forms:

- ATX headings from level 1 through level 6, with up to three leading spaces.
- Empty ATX headings such as `###`.
- Setext headings, where `===` produces level 1 and `---` produces level 2.
- Raw HTML headings such as `<h2>Title</h2>` when raw-HTML scanning is enabled.
- Headings inside blockquotes and list-item containers, including forms such as `> ## Setup` and `- ## Setup`.

Raw HTML headings are scanned globally on a line, so multiple heading elements on one line are each returned. Markup tags inside the captured title are removed before the title is stored.

### Setext Heading Positioning

For a setext heading, the reported line is the first line of the paragraph run, not the underline line. For example, the run below produces a level-two heading at line 1 with the combined title text:

```markdown
Foo
bar
---
```

This mirrors the position used by the Markdown abstract syntax tree and allows renderer line lookups and extracted section metadata to agree.

Setext runs retain their container prefix. Therefore, a blockquote title followed by a blockquote underline is recognized, while a blockquote title followed by an unprefixed thematic break is not treated as a setext heading.

### Frontmatter, Fences, and HTML Blocks

The default scan behavior is deliberately conservative:

- `skipFrontmatter` defaults to `true`. Only a document-leading `---` block closed by `---` or `...` is skipped.
- `skipFences` defaults to `true`. Heading-looking lines inside fenced code are ignored through the shared `createFenceTracker` utility from the Markdown fence helpers.
- `includeRawHtml` defaults to `true`. Raw HTML headings are included because the renderer can emit them.
- Blank lines and thematic breaks terminate a possible setext paragraph run.
- Raw HTML block openers disqualify a paragraph run from becoming a setext heading, matching CommonMark block behavior.

A `---` found in the middle of a document is not automatically treated as frontmatter. Depending on context, it can be a thematic break or a setext underline.

```mermaid
flowchart TD
    Input["Markdown lines"] --> Frontmatter{{"Leading frontmatter?"}}
    Frontmatter -->|"yes"| Skip["Skip until closing marker"]
    Frontmatter -->|"no"| Fence["Track fenced-code state"]
    Skip --> Fence
    Fence -->|"code"| Ignore["Ignore heading syntax"]
    Fence -->|"text"| Container["Strip blockquote or list prefix"]
    Container --> ATX["Check ATX heading"]
    Container --> Setext["Accumulate setext paragraph run"]
    Container --> HTML["Check raw HTML heading"]
    ATX --> Result["Append scanned heading"]
    Setext --> Result
    HTML --> Result
```

## Identifier Deduplication

`createHeadingIdDeduper` creates a closure with private per-slug counters. The first occurrence of a cleaned identifier is returned unchanged. Later occurrences receive increasing suffixes:

```typescript
const nextId = createHeadingIdDeduper()

nextId("setup") // "setup"
nextId("setup") // "setup-2"
nextId("setup") // "setup-3"
nextId("usage") // "usage"
```

The counter is based on the complete cleaned identifier. This means a heading that naturally contains a suffix and a duplicate generated suffix are tracked as separate keys until they actually collide. Both the extractor and renderer must instantiate and apply the same policy in document order.

## End-To-End Processing

The typical processing sequence is:

1. Receive the original Markdown source.
2. Scan it with `scanHeadings` using renderer-compatible options.
3. Convert each heading title with `slugifyHeadingText`, or use the separated emoji and base functions when extraction needs different control.
4. Pass each cleaned slug through a deduper returned by `createHeadingIdDeduper`.
5. Attach the resulting identifier to rendered headings and publish the same identifier in section metadata.

```mermaid
sequenceDiagram
    participant Document as Markdown document
    participant Scanner as Heading scanner
    participant Slugger as Slug helpers
    participant Deduper as Identifier deduper
    participant Consumers as Renderer and extractor
    Document->>Scanner: scanHeadings(source)
    Scanner-->>Slugger: heading title and level
    Slugger-->>Deduper: cleaned heading slug
    Deduper-->>Consumers: unique heading id
    Consumers-->>Consumers: render heading and section metadata
```

## Integration Boundaries

The module belongs to the OpenFrame Frontend Core library rather than this application repository. The application receives it through the pinned `@flamingo-stack/openframe-frontend-core` package dependency.

Its principal integration boundary is the Markdown rendering stack:

- Markdown renderers use the slug functions when emitting heading identifiers.
- Section extraction uses the scanner and the same identifier policy when producing section records.
- Navigation and scroll-spy features can use those records to resolve in-page targets.
- The shared Markdown fence utility supplies the fence state machine used to distinguish content from code.

The module is server-safe: it does not depend on React or the DOM. That makes it suitable for extraction, rendering preparation, and other non-browser processing paths.

## Compatibility Invariants

Maintainers should preserve these invariants when changing the implementation:

- Renderer-generated IDs and extracted section IDs must remain identical for the same source.
- Source line numbers must remain one-based and must refer to the original, unrewritten source.
- CRLF input must continue to work. Line-anchored expressions explicitly absorb an optional carriage return.
- Fenced code must not create headings unless callers intentionally set `skipFences` to `false`.
- A document-leading frontmatter block must not be confused with a mid-document thematic break.
- Repeated headings must never produce duplicate DOM identifiers.
- Setext headings must be keyed to the first line of their paragraph run.

The library’s parity test compares extractor and renderer identifiers over a fixture corpus. Changes to heading matching, slugification, or suffix handling should update or extend that corpus rather than introducing a second algorithm.

## Edge Cases and Known Limitations

- Empty or symbol-only headings may slugify to an empty string. Consumers are responsible for a non-empty fallback such as `section-N`.
- The scanner intentionally does not re-derive list-item content columns for a setext underline indented into list content. That known gap can omit a table-of-contents entry, but it avoids publishing an incorrect identifier.
- Raw HTML handling approximates CommonMark HTML-block opener rules. The documented bias is to omit a possible section rather than emit a wrong identifier.
- The scanner stores raw heading text. Inline-Markdown interpretation remains a renderer or extractor concern and must be applied consistently before identifier comparison.
- Emoji stripping covers the declared Unicode ranges; it is not a general-purpose Unicode symbol normalizer.

## Maintenance Guidance

When modifying this module:

1. Treat it as the single source of truth for heading discovery and slug behavior.
2. Check both Markdown renderers and section extraction for matching option defaults.
3. Add fixtures for CRLF input, duplicate headings, nested headings, setext runs, frontmatter, raw HTML, and fenced code.
4. Verify that line-number behavior still matches the renderer’s identifier map.
5. Run the Markdown parity tests and any documentation or deep-link tests that consume section identifiers.
6. Keep the implementation independent of React and DOM APIs so server-side consumers remain safe.

## Source Reference

- [OpenFrame Frontend Core `markdown-heading-id.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/markdown-heading-id.ts)

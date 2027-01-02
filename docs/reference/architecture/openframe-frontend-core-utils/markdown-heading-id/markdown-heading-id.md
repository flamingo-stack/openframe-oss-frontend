# Markdown Heading Id

The Markdown Heading Id module provides the shared, server-safe algorithm for discovering Markdown headings and converting heading text into stable, duplicate-safe anchor IDs. It is published by the OpenFrame OSS Library as part of `@flamingo-stack/openframe-frontend-core` and consumed by the OpenFrame OSS Frontend application.

The module centralizes behavior that must remain identical between Markdown section extraction and rendered heading IDs. This keeps table-of-contents entries, deep links, scroll-spy targets, and rendered DOM anchors aligned.

## Purpose And Scope

Markdown Heading Id solves two related problems:

1. **Heading discovery** — determine which source lines produce headings under the renderer's Markdown rules.
2. **Heading identity** — normalize heading text into an anchor slug and add deterministic suffixes when multiple headings produce the same slug.

The implementation is deliberately independent of React and the DOM. It can therefore run during server-side processing, section extraction, rendering preparation, or client-side rendering without changing the algorithm.

```mermaid
flowchart LR
    Source["Markdown source"] --> Scanner["scanHeadings"]
    Scanner --> HeadingList["Scanned headings"]
    HeadingList --> Slugger["slugifyHeadingText"]
    Slugger --> Deduper["createHeadingIdDeduper"]
    Deduper --> Anchors["Stable heading IDs"]
    HeadingList --> Sections["Section extraction"]
    Anchors --> Renderer["Markdown renderer"]
    Sections --> Toc["TOC and deep links"]
```

## Package And Ownership

The implementation lives in the OpenFrame OSS Library at:

[Markdown Heading Id source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/markdown-heading-id.ts)

OpenFrame OSS Frontend consumes the published frontend-core artifact rather than defining a second local implementation. The dependency is pinned in the repository ecosystem metadata to the preview package version `0.0.1124`.

The module also consumes the library's Markdown fence utilities. That shared fence state machine ensures that heading-like text inside fenced code is treated consistently with other Markdown processing paths.

## Public API

### `ScanHeadingsOptions`

`ScanHeadingsOptions` controls the behavior of `scanHeadings`:

| Option | Default | Behavior |
| --- | --- | --- |
| `skipFrontmatter` | `true` | Ignores a document-leading YAML frontmatter block bounded by `---` or `...`. |
| `includeRawHtml` | `true` | Includes headings written as raw HTML, such as an `h2` element. |
| `skipFences` | `true` | Ignores heading-like lines inside fenced code blocks. |

Frontmatter handling is intentionally limited to the beginning of the document. A later `---` remains available for interpretation as a thematic break or setext underline instead of unexpectedly suppressing the remainder of the document.

### `ScannedHeading`

Each result returned by `scanHeadings` has this shape:

| Field | Description |
| --- | --- |
| `line` | The one-based source line where the heading begins. For a setext heading, this is the first title line rather than the underline line. |
| `level` | Heading level from 1 through 6. |
| `text` | Raw heading title text before inline-Markdown cleanup and slugification. |

Preserving source line numbers is important because renderers can key their ID map by source location. The scanner absorbs carriage returns from CRLF input without rewriting the original source, so line-based consumers continue to use the same positions.

### `stripHeadingEmojis`

`stripHeadingEmojis(text)` removes characters in the module's configured emoji ranges and trims the result. It is kept separate from the base slug operation because section extraction can choose whether emoji removal is part of its policy.

### `slugifyHeadingBase`

`slugifyHeadingBase(text)` applies the core normalization chain:

1. Trim surrounding whitespace.
2. Convert text to lowercase.
3. Remove characters other than word characters, whitespace, and hyphens.
4. Convert runs of whitespace to hyphens.
5. Remove leading and trailing hyphens.

Symbol-only input can produce an empty string. The function does not invent a fallback; callers decide how an empty slug should be represented.

### `slugifyHeadingText`

`slugifyHeadingText(text)` is the renderer-oriented composition of `stripHeadingEmojis` followed by `slugifyHeadingBase`. It is the normal entry point when generating an ID from visible heading text.

### `createHeadingIdDeduper`

`createHeadingIdDeduper()` returns a closure that tracks slug occurrences. The first occurrence keeps the original slug. Subsequent occurrences receive one-based numeric suffixes:

| Occurrence | Generated ID |
| --- | --- |
| First | `setup` |
| Second | `setup-2` |
| Third | `setup-3` |

The counter is scoped to the returned closure. Extractor and renderer instances must use the same ordering and suffix policy so that a link to a repeated heading resolves to the same element in both contexts.

## Heading Discovery Rules

`scanHeadings` processes the source line by line and returns headings in document order. It recognizes the following forms.

### ATX Headings

ATX headings use one through six leading number signs, with up to three spaces of indentation. Closing number signs are excluded from the title. Empty ATX headings are still recognized and return an empty title.

The scanner also removes supported container prefixes before applying the ATX rules. This includes blockquotes, unordered list markers, and ordered list markers. Consequently, nested forms such as a heading inside a quoted or listed block can receive the same treatment as the heading emitted by the Markdown renderer.

### Setext Headings

Setext headings use a title paragraph followed by an equals-sign or hyphen underline. Equals signs produce level-one headings, while hyphens produce level-two headings.

The scanner accumulates the complete paragraph run. When it encounters the underline, it reports the run's first line and joins the accumulated title lines. The container prefix on the underline must match the prefix on the title run; otherwise, the lines represent separate Markdown blocks rather than one heading.

A thematic break is not treated as a setext underline. Blank lines also terminate the pending paragraph run. This distinction prevents horizontal rules from creating phantom headings.

### Raw HTML Headings

When `includeRawHtml` is enabled, the scanner recognizes `h1` through `h6` raw HTML headings. The regular expression is global, so multiple raw headings on one source line are all returned. Tags inside the heading body are removed from the reported title text before it is later slugified.

Raw HTML block detection also protects setext scanning. If a paragraph run begins a CommonMark raw HTML block, a later line resembling `---` must not turn that HTML content into a synthetic heading.

### Fenced Code

When `skipFences` is enabled, the scanner uses the shared fence tracker to maintain code-fence state. Lines classified as fenced content cannot create headings, and any pending setext paragraph run is cleared when the scanner enters a non-text fence state.

This prevents examples such as `## Not a heading` inside a fenced code sample from appearing in the table of contents or receiving a rendered anchor.

### Frontmatter

With the default `skipFrontmatter` setting, only a delimiter on the first source line starts frontmatter mode. The scanner stops skipping when it encounters a matching `---` or `...` delimiter. A delimiter elsewhere in the document is processed according to normal Markdown rules.

## Heading Scan Flow

The scanner's order of operations is significant. Fence state is updated before Markdown constructs are evaluated, container prefixes are removed before setext and ATX matching, and paragraph state is reset by constructs that interrupt a heading candidate.

```mermaid
flowchart TD
    Begin["Read next source line"] --> Fence["Update fence tracker"]
    Fence -->|"Inside fence"| Ignore["Clear pending setext run"]
    Fence -->|"Text line"| Prefix["Remove container prefix"]
    Prefix --> Setext["Check setext underline"]
    Setext -->|"Matches compatible run"| EmitSetext["Emit level one or two heading"]
    Setext -->|"No match"| Atx["Check ATX heading"]
    Atx -->|"Matches"| EmitAtx["Emit level one through six heading"]
    Atx -->|"No match"| Raw["Check raw HTML heading"]
    Raw -->|"Matches"| EmitRaw["Emit one or more HTML headings"]
    Raw -->|"No match"| Paragraph["Update paragraph run"]
    Paragraph -->|"Blank or thematic break"| Reset["Clear pending run"]
    Paragraph -->|"Ordinary text"| Accumulate["Start or extend setext run"]
```

## ID Generation Flow

Heading discovery and ID generation are separate stages. This allows consumers to preserve raw source text for section extraction while applying a renderer-specific slug policy at the final stage.

```mermaid
sequenceDiagram
    participant Source as Markdown source
    participant Scan as Heading scanner
    participant Slug as Slug functions
    participant IDs as ID deduper
    participant Consumer as Renderer or extractor
    Source->>Scan: Read document lines
    Scan-->>Consumer: Return ordered headings
    Consumer->>Slug: Normalize heading text
    Slug-->>Consumer: Return base slug
    Consumer->>IDs: Submit base slug
    IDs-->>Consumer: Return unique anchor ID
    Consumer->>Consumer: Associate ID with heading line
```

The renderer and extractor must submit headings in the same order. The deduper is intentionally simple: it does not globally inspect the document or rewrite previously emitted IDs. Deterministic ordering is therefore part of the contract.

## Integration With Markdown Processing

Markdown Heading Id sits at the boundary between source analysis and presentation:

- **Fence handling** comes from the shared Markdown fence utility, avoiding separate interpretations of fenced blocks.
- **Section extraction** uses scanned headings to create section boundaries and IDs.
- **Markdown renderers** use the same slug and deduplication rules when emitting heading anchors.
- **Navigation behavior** can consume those IDs for deep links, table-of-contents entries, and scroll synchronization.

The module's source comments identify a parity test that compares extractor and renderer IDs over a fixture corpus. That test is the main guard against the two consumers drifting apart again.

## Compatibility Considerations

### CRLF Documents

Every line-anchored expression accepts an optional carriage return before the line ending. This is essential for documents stored with CRLF line endings. The scanner does not normalize the document because downstream line-keyed maps and length-preserving masks depend on original positions.

### Inline Markdown

`ScannedHeading.text` is intentionally raw. The scanner identifies the heading and preserves its source title; inline-Markdown removal belongs to the consumer pipeline that renders or extracts the title. Slugification should therefore be applied at the same stage used by the corresponding consumer, not assumed to have already occurred during scanning.

### Empty And Symbol-Only Titles

An empty ATX heading is recognized, and slugification may return an empty string for symbol-only text. Consumers must supply their own fallback, such as a section-number-based ID, when an empty ID is not valid for their output format.

### Known Setext Limitation

The implementation documents a deliberate gap for setext underlines indented to a list item's content column. Handling that case would require reconstructing list-item content columns. The current behavior favors omission over producing a potentially incorrect ID: it can lose a table-of-contents entry, but it does not create a wrong anchor.

## Operational Guidance

When changing this module:

1. Preserve the distinction between heading scanning, text cleanup, slugification, and duplicate handling.
2. Keep line numbers one-based and tied to the original, unrewritten source.
3. Exercise ATX, setext, raw HTML, blockquote, list, fenced-code, frontmatter, thematic-break, empty-heading, duplicate, and CRLF cases.
4. Update both extractor and renderer parity coverage when heading semantics change.
5. Avoid creating a local copy in an application package; consumers should use the shared frontend-core implementation.

## Summary

Markdown Heading Id is the single source of truth for Markdown heading discovery and anchor identity in the OpenFrame frontend stack. Its scanner models the heading forms emitted by the Markdown renderer, while its slug and deduplication helpers ensure that repeated or decorated headings still produce predictable links. The separation between scanning and slugification, together with shared fence handling and parity testing, makes the module safe to use across server-side extraction and client-side rendering paths.

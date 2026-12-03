# Utils Markdown To Plain

The Utils Markdown To Plain module converts Markdown source into reader-facing plain text. It is supplied by the OpenFrame Frontend Core library and is executed by applications in this repository through the pinned `@flamingo-stack/openframe-frontend-core` dependency.

The module serves two presentation needs:

- Article text echoes used by SEO server components and JSON-LD.
- Compact previews used by chat entity cards and Open Graph snippets.

Rather than removing Markdown characters with regular expressions alone, the module follows the same parsing stages as the Markdown renderer, builds an HTML syntax tree, removes non-prose elements, and extracts text from the resulting tree.

## Module Location

The implementation is maintained in the OpenFrame OSS Library repository:

[Source: `markdown-to-plain.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/markdown-to-plain.ts)

The source artifact is `@flamingo-stack/openframe-frontend-core`, consumed by this application from the pinned package preview URL recorded in the repository ecosystem metadata.

## Responsibilities

Utils Markdown To Plain has four primary responsibilities:

1. Parse CommonMark and GitHub-Flavored Markdown using the renderer-compatible extensions.
2. Interpret raw HTML, entities, links, emphasis, escapes, tables, and line breaks as rendered content.
3. Exclude code blocks and images because they are not prose for the module's consumers.
4. Normalize whitespace according to either article or preview presentation requirements, then optionally apply a character cap.

It deliberately does not append an ellipsis when truncating. Callers decide whether and how to indicate truncation.

## Architecture Overview

The module is a synchronous transformation pipeline. Its implementation uses utility functions from the Markdown ecosystem instead of constructing a unified processor object. This keeps the conversion compatible with the CommonJS build and avoids invoking a processor as though it were a plain function.

```mermaid
flowchart LR
    Input["Markdown source"] --> Parse["Parse GFM Markdown"]
    Parse --> Breaks["Convert newlines to breaks"]
    Breaks --> HAST["Build HTML syntax tree"]
    HAST --> Raw["Parse raw HTML"]
    Raw --> Filter["Remove code blocks and images"]
    Filter --> Text["Extract rendered text"]
    Text --> Mode{{"Article or preview mode?"}}
    Mode --> Article["Preserve paragraph breaks"]
    Mode --> Preview["Collapse whitespace"]
    Article --> Cap["Apply optional character cap"]
    Preview --> Cap
    Cap --> Output["Plain text"]
```

## Core Components

### MarkdownToPlainOptions

`MarkdownToPlainOptions` controls output formatting and truncation.

| Option | Type | Default | Behavior |
| --- | --- | --- | --- |
| `mode` | `'article' \| 'preview'` | `'article'` | Selects paragraph-preserving or single-line output. |
| `maxChars` | `number` | Not applied | Slices the final normalized string when it exceeds the limit. |

`maxChars` is applied after parsing and whitespace normalization. The slice is character-based and has no automatic ellipsis.

### markdownToPlainText

`markdownToPlainText(markdown, options)` is the public conversion function.

```typescript
markdownToPlainText(
  markdown: string,
  options?: MarkdownToPlainOptions,
): string
```

The function performs these stages:

1. Reads `mode`, defaulting to `'article'`.
2. Converts Markdown into a prose-oriented syntax tree.
3. Extracts text with `hast-util-to-text`.
4. Normalizes whitespace for the selected mode.
5. Truncates the final result when `maxChars` is set.
6. Returns the resulting string.

### stripInlineMarkdown

`stripInlineMarkdown(s)` removes a deliberately limited set of inline markers from one line of text.

```typescript
stripInlineMarkdown(s: string): string
```

It converts the following forms:

| Input form | Result |
| --- | --- |
| `[text](url)` | `text` |
| `**bold**` | `bold` |
| `*italic*` | `italic` |
| `` `inline code` `` | `inline code` |

This helper is a fixed, regular-expression-only rule shared by heading and section-related utilities in the library. It is not the full Markdown-to-plain conversion pipeline and does not parse block structure, raw HTML, tables, or GFM extensions.

## Parsing And Rendering Pipeline

### Markdown Parsing

`fromMarkdown` parses the input with the GFM extension and `gfmFromMarkdown` extension. This gives the conversion behavior for features such as tables, task-list syntax, and other supported GFM constructs the same general foundation as the renderer.

### Line-Break Handling

`newlineToBreak` converts Markdown newline semantics into explicit break nodes before the syntax tree is converted to HAST. This preserves meaningful line breaks for article output and allows the text extractor to reflect rendered layout.

### Raw HTML Handling

The Markdown AST is converted to HAST with dangerous HTML enabled for the subsequent raw-HTML parse. `hast-util-raw` then interprets raw HTML in the same broad way as the renderer pipeline. As a result, tags themselves are not emitted as prose, while text contained in ordinary rendered elements can be retained.

Script and style content, comments, code blocks, and images are excluded from the prose tree or text result as appropriate.

### Prose Filtering

The internal `proseTree` function removes elements whose content is not considered prose:

- `pre`: removes fenced and block code content.
- `img`: removes image content and its alternative presentation from the plain-text result.

Table section handling also includes a compatibility check. The module probes whether the installed `hast-util-to-text` version inserts a break between table sections. If an older behavior is detected, it adds a break after the final row of a section when another table section follows.

```mermaid
flowchart TD
    Markdown["Markdown input"] --> MDAST["MDAST with GFM"]
    MDAST --> BreakNodes["Explicit break nodes"]
    BreakNodes --> HASTTree["HAST tree with raw HTML"]
    HASTTree --> Visit["Visit element nodes"]
    Visit --> Decision{{"Element is prose?"}}
    Decision -->|"Yes"| Keep["Keep element"]
    Decision -->|"No: pre or img"| Remove["Remove subtree"]
    Keep --> Extract["Extract text"]
    Remove --> Extract
    Extract --> Normalize["Normalize output"]
```

## Output Modes

### Article Mode

Article mode is the default and preserves paragraph structure for article-body echoes. Before returning, it:

1. Removes whitespace around newline characters.
2. Collapses three or more consecutive newlines to two.
3. Trims leading and trailing whitespace.

The result can contain paragraph breaks represented by two newline characters. Heading markers, list bullets, inline formatting markers, and link destinations do not appear in the returned text.

### Preview Mode

Preview mode is intended for chat cards and Open Graph-style snippets. It replaces every run of whitespace with one space and trims the result, producing a single line.

This prevents source formatting from creating awkward wrapping or vertical gaps in compact UI surfaces.

```mermaid
flowchart TD
    Extracted["Extracted rendered text"] --> Select{{"Selected mode"}}
    Select -->|"article"| ArticleWhitespace["Remove edge whitespace around newlines"]
    ArticleWhitespace --> ArticleParagraphs["Limit repeated newlines to two"]
    ArticleParagraphs --> ArticleTrim["Trim outer whitespace"]
    Select -->|"preview"| PreviewSpaces["Replace whitespace runs with spaces"]
    PreviewSpaces --> PreviewTrim["Trim outer whitespace"]
    ArticleTrim --> Limit["Optional maxChars slice"]
    PreviewTrim --> Limit
    Limit --> Result["Returned plain text"]
```

## Data Flow In Application Surfaces

The library function is shared by two different consumers. Both provide Markdown source, but they choose different whitespace semantics.

```mermaid
sequenceDiagram
    participant Source as Content source
    participant Converter as Utils Markdown To Plain
    participant SEO as SEO server component
    participant Card as Chat entity card
    Source->>Converter: Markdown text
    SEO->>Converter: Request article mode
    Converter-->>SEO: Paragraph-preserving plain text
    Card->>Converter: Request preview mode
    Converter-->>Card: Single-line plain-text preview
```

The converter does not perform network requests, access application state, or render UI. Its output is deterministic for a given input string, installed parser behavior, and options.

## Formatting Semantics

### Inline Formatting

Rendered text is retained while syntax is removed. For example, emphasis and link labels remain readable, but the formatting markers and link destinations do not become part of the result.

### Headings

Heading text is retained as readable text. Heading markers are not included, and article-mode whitespace normalization determines how the heading is separated from adjacent content.

### Lists

List item text is retained while list bullets and numbering are omitted from the plain-text result.

### Code

Inline code is treated as inline text by the renderer-compatible text extraction path. Block code is removed because `pre` elements are excluded from the prose tree.

### Images

Images are omitted from the prose tree. This means image URLs and alternative image content are not included in the returned plain text.

### Tables

Table cell text is retained. The implementation contains a compatibility path to avoid concatenating the final row of one table section with the first row of the next section when a supported text-extractor version does not insert that separator itself.

### Escapes And Entities

Markdown escapes and character entities are interpreted through the parser and raw HTML pipeline. The result reflects the text a reader would see rather than the source spelling of the escape or entity.

## Truncation Behavior

When `maxChars` is not `null` or `undefined` and the normalized output is longer than the limit, the function returns `out.slice(0, maxChars)`.

Important properties:

- Truncation occurs after mode-specific whitespace normalization.
- No ellipsis is added.
- A caller can receive a cut in the middle of a word or formatted value.
- The source Markdown is not truncated before parsing.

Callers that need a visual truncation indicator should add it separately and account for its length.

## Dependencies

The implementation relies on the following parsing and tree utilities:

| Dependency | Role |
| --- | --- |
| `mdast-util-from-markdown` | Converts Markdown source into an MDAST tree. |
| `mdast-util-gfm` | Adds GFM interpretation to the MDAST tree. |
| `micromark-extension-gfm` | Supplies GFM tokenizer extensions. |
| `mdast-util-newline-to-break` | Preserves source newline semantics as break nodes. |
| `mdast-util-to-hast` | Converts MDAST into an HTML syntax tree. |
| `hast-util-raw` | Parses raw HTML embedded in the Markdown tree. |
| `hast-util-to-text` | Extracts reader-facing text from HAST. |
| `unist-util-visit` | Traverses the HAST tree for prose filtering and table compatibility handling. |

The function-oriented composition is intentional. The source comments document that a unified processor object is not callable in the CommonJS build path used by the library, while the synchronous utility functions provide the required conversion without a plugin processor.

## Operational Considerations

### Determinism

For identical Markdown, options, and dependency versions, the conversion is synchronous and deterministic. It has no asynchronous work or external I/O.

### Dependency Version Sensitivity

Text extraction details, especially table section separators, can vary between `hast-util-to-text` versions. The module detects the relevant behavior once and applies a compatibility adjustment only when needed.

### Security Boundary

This utility is a text extraction step, not a final HTML renderer. Raw HTML is parsed so that text semantics match the renderer pipeline, but the returned value is plain text. Consumers that render the result as HTML must still use their normal rendering and sanitization boundaries.

### Performance

The conversion constructs Markdown and HAST trees, visits the resulting tree, and then extracts text. It is appropriate for synchronous article echoes and compact previews, but callers should avoid repeatedly converting the same large document in tight render loops without memoization at a higher layer.

## Usage Examples

### Article Text

```typescript
const articleText = markdownToPlainText(markdown, {
  mode: 'article',
});
```

Use article mode when paragraph boundaries carry meaning, such as content echoed into SEO metadata or structured content fields.

### Chat Preview

```typescript
const preview = markdownToPlainText(markdown, {
  mode: 'preview',
  maxChars: 180,
});
```

Use preview mode when the result is displayed in a constrained card or snippet. The caller can decide whether to show a separate truncation affordance.

### Inline Marker Cleanup

```typescript
const headingLabel = stripInlineMarkdown('Read **this** and `that`');
```

Use `stripInlineMarkdown` only for the fixed one-line marker-cleanup scenarios for which it is intended. Use `markdownToPlainText` when block structure, GFM, raw HTML, or rendered text semantics matter.

## Maintenance Guidance

When changing this module:

1. Preserve parity with the Markdown renderer's parsing stages.
2. Keep article and preview whitespace behavior distinct.
3. Verify that non-prose elements remain excluded.
4. Recheck table output when upgrading HAST text-extraction dependencies.
5. Treat `stripInlineMarkdown` as a stable heading and section-label rule; changing it can move generated anchors.
6. Keep truncation caller-controlled by avoiding implicit ellipses.

## Summary

Utils Markdown To Plain provides renderer-aligned, synchronous Markdown-to-text conversion for SEO content and compact UI previews. `markdownToPlainText` handles full document semantics, prose filtering, whitespace modes, and optional caps, while `stripInlineMarkdown` supplies a narrow and stable inline-marker cleanup helper. The module's central design principle is to return the text a reader sees, not a regex approximation of the Markdown source.

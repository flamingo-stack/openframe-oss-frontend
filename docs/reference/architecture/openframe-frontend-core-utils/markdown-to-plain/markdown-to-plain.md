# Markdown To Plain

Markdown To Plain is a synchronous utility from the `@flamingo-stack/openframe-frontend-core` library. It converts Markdown into reader-facing plain text for two frontend use cases: article-body echoes used in SEO JSON-LD and compact previews used by chat entity cards and OG-style snippets.

The utility is intentionally aligned with the application's rendered Markdown pipeline. Rather than removing Markdown punctuation with regular expressions alone, it parses GitHub-Flavored Markdown, builds an HTML syntax tree, parses raw HTML, removes non-prose elements, and extracts text from the resulting tree.

The implementation is provided by the OpenFrame OSS Library:

- [Source: `markdown-to-plain.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/markdown-to-plain.ts)

## Purpose And Scope

Markdown To Plain produces text that approximates what a reader sees in the rendered page. It removes presentation syntax while preserving meaningful prose, including text inside links, emphasis, headings, lists, tables, and supported raw HTML content.

It is not a general-purpose Markdown renderer and does not return HTML. It also does not provide an ellipsis when truncating. Callers decide how a capped result should be presented.

## Architecture Overview

The module is a small adapter around unified ecosystem utility functions. It uses standalone conversion functions instead of constructing a reusable `remark` processor. This is significant for the CommonJS build: a unified processor is callable in a way that can be incompatible with the generated `.call(void 0)` invocation, while the standalone functions used here remain safe for synchronous conversion.

```mermaid
flowchart LR
    Input["Markdown source"] --> Parse["Parse GFM Markdown"]
    Parse --> Breaks["Convert newline nodes to breaks"]
    Breaks --> HAST["Convert MDAST to HAST"]
    HAST --> RawHTML["Parse raw HTML"]
    RawHTML --> Filter["Remove code blocks and images"]
    Filter --> Text["Extract reader-facing text"]
    Text --> Mode["Apply article or preview whitespace"]
    Mode --> Cap["Apply optional character cap"]
    Cap --> Output["Plain text"]
```

## Public API

### `MarkdownToPlainOptions`

`MarkdownToPlainOptions` controls whitespace and output length.

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `mode` | `'article' \| 'preview'` | `'article'` | Selects paragraph-preserving or single-line output. |
| `maxChars` | `number` | Not applied | Truncates the final string to this character count, without adding an ellipsis. |

The options are passed as the second argument to `markdownToPlainText`.

### `markdownToPlainText`

```typescript
function markdownToPlainText(
  markdown: string,
  options?: MarkdownToPlainOptions,
): string
```

This is the main conversion function. It performs parsing, prose filtering, text extraction, whitespace normalization, and optional truncation in that order.

### `stripInlineMarkdown`

```typescript
function stripInlineMarkdown(s: string): string
```

`stripInlineMarkdown` removes a fixed set of inline markers from one line of text:

- Inline links in the form `[label](url)` become `label`.
- Double-asterisk emphasis in the form `**bold**` becomes `bold`.
- Single-asterisk emphasis in the form `*italic*` becomes `italic`.
- Inline code in the form `` `code` `` becomes `code`.

This helper is deliberately regex-based and stable. It is shared by section extraction and heading-ID logic, where changing the normalization rule could move anchors. It is separate from `markdownToPlainText`, which uses the full Markdown parsing pipeline.

## Conversion Pipeline

### 1. Parse GitHub-Flavored Markdown

`htmlTree` calls `fromMarkdown` with the GFM micromark extension and its corresponding MDAST extension. This allows the conversion to understand the same broad Markdown family used by the renderer, including GFM constructs such as tables and task-list syntax.

### 2. Preserve Explicit Line Breaks

`newlineToBreak` converts Markdown newline nodes into break elements before the MDAST is converted to HTML. This preserves the renderer's line-break behavior for later text extraction.

### 3. Build And Normalize The HTML Tree

`toHast` converts the Markdown AST into a HAST tree with dangerous HTML allowed for parsing. `hast-util-raw` then parses raw HTML embedded in the Markdown into actual tree nodes. As a result, HTML tags are treated as structure rather than returned as literal tag syntax.

The conversion is synchronous and produces an in-memory tree. It does not fetch links, load images, execute scripts, or make network requests.

### 4. Remove Non-Prose Content

`proseTree` visits element nodes and removes elements in the `NOT_PROSE` set:

- `pre` removes fenced and indented code blocks, including their contents.
- `img` removes images and their alternative text from the extracted prose.

Markdown heading markers and list bullets are not emitted as text by the AST-to-HAST conversion. Heading and list content remains, because it is prose visible to a reader.

### 5. Handle Table Section Compatibility

The module contains a compatibility check named `toTextBreaksBetweenSections`. It builds a minimal table with one header row and one body row and checks whether the installed `hast-util-to-text` inserts a newline between `thead` and `tbody`.

The result is cached in `sectionsBreak` after the first check. If the dependency does not provide that break, `proseTree` adds a break after the last row of a table section when another table section follows. This prevents header and body text from being joined together across dependency versions.

### 6. Extract Text

`hast-util-to-text` extracts text from the filtered HAST tree. This produces reader-facing content rather than Markdown source syntax. Link destinations, emphasis markers, HTML tags, and entity notation are therefore not included as syntax in the result.

## Output Modes

### Article Mode

Article mode is the default and is intended for article-body echoes on SEO surfaces. It preserves paragraph structure while normalizing unnecessary whitespace around line breaks.

The normalization steps are:

1. Remove horizontal whitespace immediately before or after a newline.
2. Collapse three or more consecutive newlines to two newlines.
3. Trim leading and trailing whitespace.

The result may contain paragraph breaks represented by `\n\n`.

### Preview Mode

Preview mode is intended for chat-card previews and OG-card snippets where a single line is easier to lay out. It replaces every run of whitespace, including newlines, with one space and trims the result.

The result is always a single-line string unless the input contains unusual characters that are not classified as whitespace.

```mermaid
flowchart TD
    Source["Extracted prose"] --> Decision{{"Preview mode?"}}
    Decision -->|"Yes"| Collapse["Replace whitespace runs with one space"]
    Collapse --> TrimPreview["Trim result"]
    Decision -->|"No"| Normalize["Normalize whitespace around newlines"]
    Normalize --> Paragraphs["Limit repeated newlines to paragraph breaks"]
    Paragraphs --> TrimArticle["Trim result"]
    TrimPreview --> Limit["Apply maxChars when needed"]
    TrimArticle --> Limit
    Limit --> Result["Return plain text"]
```

## Truncation Behavior

When `maxChars` is not `null` or `undefined` and the normalized output is longer than the cap, the function returns `out.slice(0, maxChars)`.

Important characteristics:

- The cap is applied after parsing and whitespace normalization.
- The cap counts JavaScript string code units, consistent with `String.prototype.slice`.
- No ellipsis or other truncation indicator is added.
- A caller that needs an ellipsis, word-boundary behavior, or grapheme-aware limits must apply that policy separately.
- A non-positive cap follows JavaScript slicing behavior and can produce an empty result.

## Behavior By Markdown Construct

| Input construct | Plain-text behavior |
| --- | --- |
| Paragraphs | Text is preserved; article mode retains paragraph separation. |
| Headings | Heading text is preserved; heading markers are omitted. |
| Bold and italic | Text is preserved; emphasis markers are omitted by the parsed conversion. |
| Inline code | Inline code text is preserved. |
| Fenced or indented code | The entire `pre` element is removed. |
| Links | Link label text is preserved; the destination is omitted. |
| Images | The entire image element is removed, including alternative text. |
| Lists | Item text is preserved; list bullets and numbering are omitted. |
| Tables | Cell text is preserved, with compatibility handling for section boundaries. |
| Raw HTML | Parsed HTML structure is not emitted as tag text; text content can remain. |
| HTML comments | Comments are not prose and are not returned. |
| Script and style content | These non-reader-facing contents are not returned by the text extraction behavior. |
| Entities and escapes | The extracted text represents the rendered character rather than the source notation where the parser resolves it. |
| Task-list markers | The task-list presentation marker is not treated as prose. |

The exact output for complex nested Markdown should be understood as the text extracted from the renderer-shaped tree, not as the result of a simple sequence of substitutions.

## Data Flow Example

The following example illustrates the intended distinction between source syntax, prose, and omitted content. The example is descriptive rather than a contract for every whitespace edge case.

```typescript
const markdown = `# Incident summary

The **service** is [available](https://example.test).

- First item
- Second item

\`\`\`bash
secret command output
\`\`\`

![Diagram](diagram.png)`;

markdownToPlainText(markdown, { mode: 'article' });
// "Incident summary\n\nThe service is available.\n\nFirst item\nSecond item"

markdownToPlainText(markdown, { mode: 'preview', maxChars: 40 });
// A single-line, capped preview with no added ellipsis.
```

The code block and image do not contribute prose. The heading, link label, emphasis text, and list item text do.

## Component Interaction

```mermaid
sequenceDiagram
    participant Caller
    participant Converter as Markdown To Plain
    participant Parser as GFM Parser
    participant Tree as HAST Tree
    participant Extractor as Text Extractor
    Caller->>Converter: markdownToPlainText(source, options)
    Converter->>Parser: Parse Markdown with GFM
    Parser-->>Converter: MDAST
    Converter->>Tree: Add breaks, convert to HAST, parse raw HTML
    Tree-->>Converter: Renderer-shaped tree
    Converter->>Tree: Remove pre and img elements
    Converter->>Extractor: Extract text from filtered tree
    Extractor-->>Converter: Reader-facing text
    Converter-->>Caller: Normalize whitespace and apply cap
```

## Integration Guidance

Use `markdownToPlainText` when the desired result should match rendered Markdown prose:

- Use the default article mode when paragraph boundaries carry meaning.
- Use preview mode for compact cards, chat rows, and snippets that should not contain line breaks.
- Pass `maxChars` only when the consumer owns the truncation policy and can tolerate truncation without an ellipsis.
- Do not use `stripInlineMarkdown` as a replacement for full conversion when the input can contain blocks, tables, raw HTML, nested formatting, or code blocks.

Because the module is exported by the OpenFrame OSS Library and consumed by applications in this repository, changes to parsing dependencies or renderer behavior can change plain-text output. Keep the conversion pipeline aligned with the Markdown renderer and preserve the table-section compatibility check when upgrading `hast-util-to-text`.

## Operational Characteristics

- **Execution model:** synchronous.
- **Side effects:** none; the function performs no I/O or DOM mutation.
- **Input:** Markdown source as a string.
- **Output:** a string containing extracted prose.
- **Security posture:** raw HTML is parsed as tree content for text extraction, not rendered or executed by this utility. Consumers remain responsible for safely rendering any output elsewhere.
- **Performance:** conversion allocates Markdown and HTML syntax trees, so cost grows with input size and document complexity. The optional character cap does not avoid parsing the complete input because it is applied after extraction.

## Maintenance Notes

The following invariants are important when modifying Markdown To Plain:

1. Keep the utility-function approach instead of replacing it with a callable unified processor unless the CommonJS build behavior is revalidated.
2. Keep GFM extensions and newline handling synchronized with the renderer's Markdown pipeline.
3. Preserve `pre` and `img` filtering because code and images are intentionally excluded from prose previews.
4. Preserve article and preview whitespace semantics because different consumers rely on their distinct layouts.
5. Apply `maxChars` after normalization so callers receive a cap over the returned representation.
6. Treat `stripInlineMarkdown` as a stable, shared regex contract because it participates in heading and section-related anchor behavior.
7. Retain the cached table-section compatibility check unless the supported dependency range guarantees equivalent table text separation.

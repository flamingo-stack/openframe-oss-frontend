# Ui Markdown Streaming

The Ui Markdown Streaming module provides the streaming-specific parsing boundary used by the unified Markdown engine. It divides an incomplete Markdown document into conservatively chosen units, identifies which completed units are safe to render from cache, and makes an incomplete fenced code block parseable while tokens are still arriving.

The module is implemented in the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by the OpenFrame OSS Frontend application through that shared library. Its source is [streaming.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/markdown/streaming.ts).

## Purpose and Scope

Ui Markdown Streaming addresses the tension between incremental rendering and Markdown's document-wide semantics:

- It improves rendering performance by isolating completed, atomic blocks.
- It avoids splitting content when Markdown structure may continue across a blank line.
- It prevents incomplete fenced code from swallowing the remainder of a live response.
- It refuses to memoize units affected by cross-block constructs or unstable raw HTML.
- It does not attempt to auto-close inline emphasis or links, because guessing their intent can change ordinary prose.
- It is temporary stream-time behavior. Once the stream completes, the Markdown engine performs one authoritative whole-document parse.

The module contains no React components and does not perform network, storage, or application-state operations. Its public surface is pure TypeScript logic:

| Symbol | Responsibility |
| --- | --- |
| `StreamingBlock` | Describes a source unit, its document position, and whether it may be memoized. |
| `splitStreamingBlocks` | Splits Markdown into conservatively bounded streaming units. |
| `completeStreamingTail` | Adds a matching closing fence when the live tail ends inside fenced code. |

## Architectural Position

Ui Markdown Streaming sits between streamed text assembly and the Markdown rendering engine. The splitter supplies independently renderable units, while the tail completer supplies a temporary syntactic repair for the final unit.

```mermaid
flowchart LR
    Source["Streamed Markdown text"] --> Split["splitStreamingBlocks"]
    Source --> Complete["completeStreamingTail"]
    Split --> Blocks["StreamingBlock units"]
    Complete --> Tail["Parseable live tail"]
    Blocks --> Renderer["Markdown renderer"]
    Tail --> Renderer
    Renderer --> Whole["Stream-completion whole-document parse"]
```

The implementation imports `createFenceTracker`, `isBlankLine`, and `FenceTracker` from the shared Markdown fence utility. This keeps fence recognition consistent with other Markdown consumers rather than maintaining a second delimiter state machine.

## Component Relationships

```mermaid
flowchart TD
    Tracker["createFenceTracker and isBlankLine"] --> State["ScanState"]
    State --> Split["splitStreamingBlocks"]
    State --> Complete["completeStreamingTail"]
    Split --> Block["StreamingBlock metadata"]
    Block --> Cache["Memoization decision"]
    Complete --> TailRender["Temporary tail render"]
    Sanitize["Markdown sanitization"] -.->|"Independent fail-closed fence view"| State
```

`ScanState` is an internal shared scanner used by both public functions. It tracks two kinds of syntax that affect safe boundaries:

1. **Fenced code state.** The shared fence tracker records the delimiter character and delimiter length. Fence content is opaque to the raw HTML scanner.
2. **Raw HTML state.** The scanner tracks open block-level containers, a start tag whose closing angle bracket has not arrived, and the number of lines for which the raw-HTML latch has remained active.

The module deliberately does not expose `ScanState`; callers use the two pure functions and the `StreamingBlock` result type.

## Streaming Block Model

Each returned `StreamingBlock` has four fields:

| Field | Meaning |
| --- | --- |
| `text` | Raw Markdown for the unit, including trailing blank lines retained by the splitter. |
| `index` | Zero-based unit position. It forms part of a cache key so equal text from different positions does not alias. |
| `startLine` | One-based first line in the original document. This preserves document-relative heading lookup when each unit is parsed independently. |
| `memoizable` | Whether the unit is complete, atomic, and free from constructs that can be changed by later input. |

The final unit is always treated as the live tail and is never memoizable. This protects the renderer from caching content that can still change on the next token.

## How `splitStreamingBlocks` Works

`splitStreamingBlocks(content)` first divides the source with newline boundaries and scans every line through one `ScanState`. It considers a blank line as a candidate boundary only when the scanner proves that cutting is safe.

A candidate blank line does not split when any of these conditions applies:

- The scanner is inside a fenced code block.
- The next non-blank line is indented, so it may be a loose-list or blockquote continuation.
- The next non-blank line starts a list item or blockquote and the current unit began with a list item or blockquote.
- The scanner is inside an open raw HTML block or an incomplete raw HTML start tag, while the HTML latch is below its limit.
- The accumulated unit contains only blank lines.
- The blank line is trailing content with no following non-blank line.

The look-ahead uses `isBlankLine` from the shared fence utility. It does not use a generic trim-based blank-line test, preserving CommonMark behavior for whitespace that is not considered a Markdown blank line.

### List and Blockquote Continuations

The splitter identifies the first non-blank line of the current unit rather than its last non-blank line. This matters when a list item contains a nested fenced block or another paragraph. The final line may be a fence closer, but the unit can still represent a continuing list or blockquote. Keeping the unit together preserves list numbering and prevents separate renderers from creating multiple lists.

### Memoization Rules

A unit is memoizable only when all of the following are true:

- It is not the final unit.
- It did not pass through unstable raw HTML state.
- Its text does not contain reference definitions, reference uses, or footnote markers.

The implementation uses a conservative regular expression to identify cross-block constructs such as reference definitions, `][` reference uses, and footnote references. These constructs can resolve when later text arrives, so affected units remain renderable but are not cached.

```mermaid
flowchart TD
    Blank["Blank-line candidate"] --> Fence{{"Inside fence?"}}
    Fence -->|"Yes"| Keep["Keep accumulating"]
    Fence -->|"No"| Html{{"Raw HTML latch active?"}}
    Html -->|"Yes"| Keep
    Html -->|"No"| Indent{{"Indented next line?"}}
    Indent -->|"Yes"| Keep
    Indent -->|"No"| Continuation{{"List or quote continuation?"}}
    Continuation -->|"Yes"| Keep
    Continuation -->|"No"| Emit["Emit completed unit"]
```

## Raw HTML Boundary Handling

Raw HTML block containers are tracked because parsing fragments independently can change their structure. The module recognizes containers including `details`, `div`, `table`, `section`, `article`, `blockquote`, `pre`, `video`, `iframe`, `svg`, and related block-level tags.

At the beginning of a raw HTML block, the scanner tracks start and end tags. Inside an open container it searches the entire line for closing tags, allowing content such as text followed by a closing tag to release the latch. It also handles a start tag whose `>` arrives on a later line.

The scanner records whether a unit was touched by raw HTML state. A unit that opens or carries an unbalanced raw HTML context is never memoized, even if the latch later permits a cut. A container that opens and closes within one unit can remain memoizable because later tokens cannot invalidate its already-complete structure.

### HTML Latch Limit

`HTML_LATCH_LINE_LIMIT` is 200 lines. Before the limit, the latch suppresses splitting. After the limit, the splitter resumes cutting to avoid turning every still-open streamed HTML container into one unbounded, ever-growing unit.

This is an explicit tradeoff:

- Below the limit, the module prioritizes structurally coherent streaming output.
- After the limit, a long open container may render temporarily as fragmented units.
- Those units remain non-memoizable.
- The stream-completion whole-document parse restores the authoritative structure.

The limit therefore bounds reparsing cost without allowing a potentially incorrect intermediate render to become a stale cached result.

## How `completeStreamingTail` Works

`completeStreamingTail(content)` scans the complete input with the same `ScanState` used by the splitter. If no fence is open, it returns the original string unchanged.

If a fence remains open, it appends a closing delimiter using the recorded opener:

- The delimiter character is preserved, so a tilde fence closes with tildes.
- The delimiter length is preserved, so a longer opener receives a matching-length closer.
- A newline is inserted before the closer only when the content does not already end in one.

This repair is intentionally limited to fenced code. Inline constructs such as emphasis and links are left untouched because an unmatched marker may be intentional prose.

```mermaid
flowchart TD
    Input["Live Markdown tail"] --> Scan["Scan with shared fence tracker"]
    Scan --> Open{{"Fence open at end?"}}
    Open -->|"No"| Original["Return original content"]
    Open -->|"Yes"| Match["Build matching delimiter"]
    Match --> Append["Append newline when needed"]
    Append --> Closed["Temporarily parseable tail"]
```

An end-of-file opener produces a matching empty fence pair. The result can briefly render an empty code surface, but suppressing the closer would leak an unterminated fence into the parser and could cause the rest of the document to be interpreted as code.

## End-to-End Streaming Flow

```mermaid
sequenceDiagram
    participant Producer as Stream producer
    participant Splitter as Ui Markdown Streaming
    participant Renderer as Markdown renderer
    participant Parser as Whole-document parser
    Producer->>Splitter: Append a text delta
    Splitter->>Splitter: Scan fence and raw HTML state
    Splitter->>Renderer: Return completed units and live tail metadata
    Renderer->>Renderer: Cache only memoizable completed units
    Renderer->>Splitter: Complete the live tail for temporary parsing
    Splitter-->>Renderer: Matching fenced-code closer when required
    Producer->>Parser: Signal stream completion
    Parser->>Renderer: Parse the authoritative whole document once
    Renderer->>Renderer: Replace temporary streaming output
```

The final whole-document parse is a correctness boundary. It handles cases that cannot be safely resolved by local splitting, including late reference definitions, footnotes, list numbering, and any temporary raw HTML fragmentation after the latch limit.

## Dependency and Integration Contract

The module is part of the shared library artifact consumed by this repository:

| Dependency | Role |
| --- | --- |
| `utils/markdown-fences` | Supplies `FenceTracker`, `createFenceTracker`, and CommonMark-aware `isBlankLine`. |
| Unified Markdown renderer | Parses each completed unit and the temporarily completed tail. |
| Markdown heading-ID handling | Uses `startLine` to map unit-relative parser positions back to document-relative headings. |
| Markdown sanitization | Has its own fence-aware behavior; scanner disagreement must fail closed rather than invent structure. |
| Stream completion logic | Performs the authoritative whole-document parse and discards temporary streaming assumptions. |

The source is supplied by `@flamingo-stack/openframe-frontend-core` version `0.0.977` through the repository's pinned package preview dependency. The module itself does not publish an independent runtime service or endpoint.

## Correctness and Failure-Closed Behavior

The scanner and sanitization logic may observe different fence states in unusual malformed or mid-token HTML situations. This is safe only because both consumers fail closed:

- The tail completer closes only a fence that its scanner has positively recorded as open.
- Sanitization blanks or transforms only regions it can positively locate.
- Neither path fabricates a structural repair from an uncertain state.
- The completion parse re-evaluates the entire document rather than trusting streaming units.

Future changes to fence scanning, the pending HTML-tag path, or sanitizer coordination must preserve this behavior in both directions: scanner-ahead and scanner-behind must degrade toward less optimization, not toward invented Markdown structure.

## Performance Characteristics

Ui Markdown Streaming is designed to reduce repeated whole-document parses during token arrival:

- Stable completed units can be rendered once and memoized.
- The live tail remains the only continuously changing unit in the common case.
- Cross-block constructs intentionally sacrifice cache hits for correctness.
- The raw HTML latch limit prevents an unclosed container from forcing unbounded growth of one unit.
- Completion always pays for one authoritative whole-document parse, ensuring temporary optimizations do not become permanent semantic divergence.

The tradeoff is conservative by design: a unit that cannot be proven atomic is kept together or marked non-memoizable.

## Testing Considerations

Tests for this module should cover both output text and rendering metadata. Important scenarios include:

- Plain paragraphs separated by ordinary blank lines.
- Trailing blank lines and multiple blank lines between blocks.
- Unicode whitespace that is not a CommonMark blank line.
- Indented continuations, loose lists, and multi-paragraph blockquotes.
- Lists containing fenced code blocks, including preservation of ordered-list numbering.
- Backtick and tilde fences, including different delimiter lengths.
- A stream ending exactly on a fence opener.
- Raw HTML containers nested in list items.
- Multiline start tags and closing tags appearing after inline content.
- Raw HTML that exceeds the 200-line latch limit.
- Reference definitions, reference uses, and footnotes that must remain non-memoizable.
- Identical block text at different positions, which must retain distinct indexes.
- Final whole-document rendering that supersedes temporary unit rendering.

Assertions should verify that `startLine` remains document-relative, the final unit is never memoizable, and `completeStreamingTail` never changes content when no fence is positively open.

## Maintenance Guidelines

When modifying this module:

1. Reuse the shared fence tracker instead of adding a second delimiter heuristic.
2. Keep blank-line decisions routed through `isBlankLine`.
3. Prefer declining a split over guessing that a boundary is safe.
4. Treat raw HTML touched by an unbalanced scanner state as non-memoizable.
5. Preserve matching fence character and length when completing a tail.
6. Keep the final whole-document parse as the source of truth.
7. Update tests for both streamed intermediate output and completed-document output.

## Summary

Ui Markdown Streaming is a conservative streaming optimization layer for Markdown rendering. `splitStreamingBlocks` isolates only boundaries that can be proven safe, `StreamingBlock` records the metadata needed for independent rendering and cache control, and `completeStreamingTail` makes only fenced code temporarily complete. The shared scanner and the final whole-document parse ensure that performance improvements remain subordinate to Markdown correctness.

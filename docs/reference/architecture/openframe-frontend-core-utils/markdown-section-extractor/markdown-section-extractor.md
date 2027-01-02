# Markdown Section Extractor

The Markdown Section Extractor module converts Markdown headings into structured navigation sections. It is implemented in the shared `@flamingo-stack/openframe-frontend-core` library and is consumed at runtime by the OpenFrame OSS Frontend web application.

The extractor is intentionally aligned with the renderer's heading-ID logic. It uses the same heading scanner, slug-generation chain, and duplicate-ID policy so that generated navigation links resolve to the IDs emitted in rendered Markdown.

## Module Responsibilities

The Markdown Section Extractor provides one public operation, `extractSections`, and two public TypeScript interfaces:

- `MarkdownSection` describes one extracted heading.
- `ExtractSectionsOptions` controls heading depth, normalization, duplicate handling, and block skipping.
- `extractSections` scans Markdown and returns an ordered array of `MarkdownSection` objects.

The module does not render Markdown, create DOM nodes, or fetch content. It performs deterministic source analysis for navigation and related section-aware UI behavior.

## Architecture Overview

```mermaid
flowchart LR
    MarkdownInput["Markdown content"] --> SectionExtractor["extractSections"]
    SectionExtractor --> HeadingScanner["scanHeadings"]
    HeadingScanner --> HeadingRecords["Scanned headings"]
    HeadingRecords --> LevelFilter["Maximum level filter"]
    LevelFilter --> TitleNormalizer["Title normalization"]
    TitleNormalizer --> SlugChain["Shared slug chain"]
    SlugChain --> DuplicateHandler["Duplicate ID deduper"]
    DuplicateHandler --> Sections["MarkdownSection array"]
    HeadingIds["Renderer heading IDs"] -.-> SlugChain
    PlainText["stripInlineMarkdown"] --> TitleNormalizer
```

The implementation belongs to the upstream OpenFrame OSS Library rather than this application's local source tree. The source file is available in the library repository at [markdown-section-extractor.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/markdown-section-extractor.ts).

## Public API

### `MarkdownSection`

`MarkdownSection` is the output shape for each included heading.

| Field | Type | Description |
| --- | --- | --- |
| `id` | `string` | Anchor ID generated from the normalized heading title. Duplicate IDs receive a numeric suffix when enabled. |
| `title` | `string` | Heading text after the configured inline-formatting cleanup. |
| `level` | `number` | Markdown heading level, such as `1` for H1 or `2` for H2. |

### `ExtractSectionsOptions`

All options are optional. The implementation merges the caller's values with the defaults before scanning.

| Option | Type | Default | Behavior |
| --- | --- | --- | --- |
| `maxLevel` | `number` | `2` | Includes headings whose level is less than or equal to this value. By default, only H1 and H2 headings are emitted. |
| `removeEmojis` | `boolean` | `true` | Removes heading emoji characters before generating the ID. |
| `handleDuplicateIds` | `boolean` | `true` | Adds `-2`, `-3`, and later suffixes when normalized IDs repeat. |
| `stripFormattingMarkers` | `boolean` | `true` | Removes supported inline Markdown markers from the returned title before slug generation. |
| `skipCodeAndYamlBlocks` | `boolean` | `true` | Skips headings inside fenced code and YAML frontmatter. |

### `extractSections`

```typescript
function extractSections(
  markdown: string,
  options?: ExtractSectionsOptions,
): MarkdownSection[];
```

The function preserves source order. An empty input, input without eligible headings, or input containing only skipped headings produces an empty array.

## Extraction Pipeline

```mermaid
flowchart TD
    Input["Receive Markdown and options"] --> Defaults["Merge default options"]
    Defaults --> Scan["Scan headings and structural blocks"]
    Scan --> Candidate["Read next scanned heading"]
    Candidate --> LevelCheck{{"Heading level within limit?"}}
    LevelCheck -->|"No"| Candidate
    LevelCheck -->|"Yes"| FormatCheck{{"Strip formatting markers?"}}
    FormatCheck -->|"Yes"| StripFormatting["Normalize visible title"]
    FormatCheck -->|"No"| KeepTitle["Keep scanned title"]
    StripFormatting --> EmojiCheck{{"Remove emojis?"}}
    KeepTitle --> EmojiCheck
    EmojiCheck -->|"Yes"| StripEmoji["Remove heading emojis"]
    EmojiCheck -->|"No"| KeepEmoji["Keep title characters"]
    StripEmoji --> Slug["Create slug base"]
    KeepEmoji --> Slug
    Slug --> EmptyCheck{{"Slug base empty?"}}
    EmptyCheck -->|"Yes"| Fallback["Use section ordinal fallback"]
    EmptyCheck -->|"No"| Id["Use slug base"]
    Fallback --> DedupeCheck{{"Handle duplicate IDs?"}}
    Id --> DedupeCheck
    DedupeCheck -->|"Yes"| Dedupe["Apply counter suffix"]
    DedupeCheck -->|"No"| Emit["Append section"]
    Dedupe --> Emit
    Emit --> Candidate
```

### Step One: Merge Defaults

The extractor starts with these effective defaults:

```typescript
{
  maxLevel: 2,
  removeEmojis: true,
  handleDuplicateIds: true,
  stripFormattingMarkers: true,
  skipCodeAndYamlBlocks: true,
}
```

Passing an option replaces only that option. For example, `{ maxLevel: 3 }` retains the default behavior for emoji removal, duplicate handling, formatting cleanup, and block skipping.

### Step Two: Scan Markdown Structures

`extractSections` delegates structural parsing to `scanHeadings`. When `skipCodeAndYamlBlocks` is enabled, the scanner is configured to skip both frontmatter and fenced code.

This shared scanner is important because it recognizes the same heading forms used by the renderer, including:

- ATX headings such as `# Title` and `## Title`.
- Setext headings formed by a text line followed by an equals or dash underline.
- Headings nested in supported container prefixes, such as blockquotes or list items.
- Raw HTML headings when the shared scanner is configured to include them.
- Fenced-code boundaries handled by the shared fence state machine.
- YAML frontmatter delimited by `---` and `...` at the beginning of the document.

The extractor does not maintain a second line-based fence or frontmatter parser. This prevents navigation IDs from diverging from the IDs assigned during rendering.

### Step Three: Filter by Heading Level

A scanned heading is ignored when its level is greater than `maxLevel`. With the default value of `2`, H3 and deeper headings are not returned.

The level filter is applied before the section ordinal fallback is calculated. Consequently, the fallback ordinal counts only headings that the extractor emits, not every heading in the source document.

### Step Four: Normalize the Title

When `stripFormattingMarkers` is enabled, the title is passed through `stripInlineMarkdown`. The shared helper removes the supported forms of:

- Markdown links, retaining their visible label.
- Bold markers.
- Italic markers.
- Inline-code markers.

The normalized title is trimmed before it is used in the output and in ID generation. If formatting cleanup is disabled, the scanned heading text is retained as-is, apart from the scanner's own heading-text normalization.

### Step Five: Generate the Anchor ID

The ID pipeline is:

1. Optionally remove heading emojis with `stripHeadingEmojis`.
2. Convert the result to lowercase with `slugifyHeadingBase`.
3. Remove characters outside word characters, whitespace, and hyphens.
4. Convert whitespace runs to hyphens and trim leading or trailing hyphens.
5. Use the resulting slug as the base ID.

If the slug is empty, the extractor uses `section-N`, where `N` is the one-based ordinal among emitted sections. This protects symbol-only or otherwise non-sluggable headings from producing an empty anchor.

### Step Six: Resolve Duplicate IDs

When duplicate handling is enabled, `createHeadingIdDeduper` tracks each base ID for the current extraction call:

- First occurrence: `setup`
- Second occurrence: `setup-2`
- Third occurrence: `setup-3`

The deduper is created inside `extractSections`, so IDs are unique within one result and counters do not leak between separate calls. When `handleDuplicateIds` is false, repeated normalized titles produce repeated IDs.

## Data Flow And Renderer Consistency

```mermaid
sequenceDiagram
    participant Consumer as "Navigation consumer"
    participant Extractor as "extractSections"
    participant Scanner as "scanHeadings"
    participant Normalizer as "Title and slug helpers"
    participant Renderer as "Markdown renderer"

    Consumer->>Extractor: Request sections from Markdown
    Extractor->>Scanner: Scan with shared fence and frontmatter rules
    Scanner-->>Extractor: Ordered heading records
    loop For each eligible heading
        Extractor->>Normalizer: Clean title and create slug
        Normalizer-->>Extractor: Base ID
        Extractor->>Extractor: Apply duplicate policy
    end
    Extractor-->>Consumer: MarkdownSection array
    Renderer->>Scanner: Use the same heading interpretation
    Renderer->>Normalizer: Use the same heading-ID chain
    Normalizer-->>Renderer: Rendered anchor IDs
    Note over Consumer,Renderer: Shared rules keep navigation anchors aligned with rendered headings
```

The shared scanner and slug chain are the module's most important architectural constraint. A consumer can use the returned `id` to build a section link only because the renderer applies compatible heading-ID rules. Changing one side without changing the other can create silent deep-link failures.

## Examples

### Default Extraction

Input:

```markdown
# Product Guide

## Getting Started

### Installation Details

## Getting Started
```

Result:

```typescript
[
  { id: 'product-guide', title: 'Product Guide', level: 1 },
  { id: 'getting-started', title: 'Getting Started', level: 2 },
  { id: 'getting-started-2', title: 'Getting Started', level: 2 },
]
```

The H3 is excluded by the default `maxLevel: 2`, and the repeated H2 receives a suffix.

### Formatting And Emoji Cleanup

Input:

```markdown
## 🚀 **Quick Start**
```

With default options, the result is:

```typescript
[
  { id: 'quick-start', title: '🚀 Quick Start', level: 2 },
]
```

The title retains the visible emoji but the default ID removes it. Bold markers are removed before the title and ID are finalized.

### Deeper Navigation

```typescript
const sections = extractSections(markdown, {
  maxLevel: 4,
  removeEmojis: false,
  handleDuplicateIds: true,
});
```

This includes H1 through H4 headings, preserves emoji characters for slug generation, and still disambiguates duplicate IDs.

### Symbol-Only Headings

A heading whose normalized text produces no slug receives an ordinal fallback such as `section-1`. The ordinal is based only on headings that pass the level filter, which keeps the fallback sequence stable for a particular extraction configuration.

## Option Trade-Offs

### `maxLevel`

Use a lower value for a compact table of contents and a higher value for deeply nested documentation. Increasing the value can make navigation more complete but may also make a sidebar or in-page outline harder to scan.

### `removeEmojis`

The default keeps titles readable while avoiding emoji-dependent IDs. Disable it only when emoji characters are intentionally part of the anchor contract and the renderer uses the same setting or equivalent behavior.

### `handleDuplicateIds`

Keep this enabled for navigable documents. Disabling it can produce ambiguous links when headings share the same visible text.

### `stripFormattingMarkers`

Keep this enabled when section titles should represent readable text rather than source syntax. Disable it only when consumers explicitly need the original inline markers in `title` and the corresponding renderer behavior is understood.

### `skipCodeAndYamlBlocks`

Keep this enabled for normal Markdown navigation. Disabling it may expose heading-like text in examples or frontmatter as navigation sections and should be reserved for specialized parsing workflows.

## Integration Guidance

Consumers should treat the returned array as an ordered view model:

1. Call `extractSections` with the document Markdown and the navigation policy.
2. Render each section's `title` as the visible navigation label.
3. Use each section's `id` as the fragment target.
4. Preserve the `level` value when rendering indentation or hierarchy.
5. Recompute sections when the source Markdown or extraction options change.

The extractor has no mutable global state. Its only per-call mutable state is the duplicate-ID counter, so repeated calls with the same input and options produce the same result.

## Edge Cases And Limitations

- Headings deeper than `maxLevel` are omitted rather than represented as hidden children.
- Empty or symbol-only normalized headings use an ordinal fallback ID.
- Duplicate detection applies to normalized base IDs, not raw title strings.
- The title cleanup helper handles a defined subset of inline Markdown; it is not a complete Markdown renderer.
- Code and frontmatter skipping depends on the shared scanner and fence tracker, not on a simple prefix check.
- IDs are generated from normalized text and may discard punctuation by design.
- The module returns no source line number, parent relationship, or raw heading text. Consumers that need those fields must use a lower-level scanner or another document model.

## Testing Considerations

Tests for this module should cover both output values and consistency with rendered anchors. Important cases include:

- H1 and H2 inclusion by default.
- H3 exclusion by default and inclusion with a higher `maxLevel`.
- Duplicate headings and suffix numbering.
- Emoji removal and preservation.
- Bold, italic, inline-code, and link-title cleanup.
- Empty or symbol-only heading fallbacks.
- YAML frontmatter headings being ignored.
- ATX and setext headings.
- Headings inside fenced blocks, including alternate fence forms and indentation.
- The same heading source producing matching IDs in the navigation extractor and renderer.

## Dependency Summary

```mermaid
flowchart TD
    Extractor["Markdown Section Extractor"] --> HeadingId["markdown-heading-id utilities"]
    Extractor --> PlainText["markdown-to-plain utility"]
    HeadingId --> Scanner["scanHeadings"]
    HeadingId --> Slugger["slugifyHeadingBase"]
    HeadingId --> EmojiCleaner["stripHeadingEmojis"]
    HeadingId --> Deduper["createHeadingIdDeduper"]
    PlainText --> MarkerCleaner["stripInlineMarkdown"]
    Scanner --> FenceTracker["Shared fence tracking"]
    Extractor --> FrontendLibrary["OpenFrame OSS Library"]
    FrontendLibrary --> FrontendApp["OpenFrame OSS Frontend web app"]
```

The module's direct runtime dependency is the version of `@flamingo-stack/openframe-frontend-core` consumed by the application. The source implementation and its helper utilities are maintained in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib).
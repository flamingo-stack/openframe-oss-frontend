# Ui Markdown Rich Shortcodes

The Ui Markdown Rich Shortcodes module preprocesses authored rich Markdown before the Markdown engine renders it. Its single exported function, `processShortcodes`, expands supported shortcode syntaxes into embed placeholders and converts eligible standalone URLs into embed placeholders. The downstream rich-Markdown renderer can then map those placeholders to interactive media, social, design, and link-preview components.

The module belongs to the `@flamingo-stack/openframe-frontend-core` library and is consumed by the OpenFrame OSS Frontend web application. Its implementation is defined in [`shortcodes.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/markdown/rich/shortcodes.ts).

## Purpose And Scope

Ui Markdown Rich Shortcodes provides a content-only preprocessing boundary for rich Markdown. It is responsible for:

- Expanding explicit shortcodes for YouTube, Reddit, Twitter/X, Figma, Claude, LinkedIn, and generic link previews.
- Supporting the cross-platform YouTube thumbnail-link form.
- Detecting supported standalone URLs and converting them to embed placeholders.
- Preventing URL detection inside fenced code, inline code, Markdown links, and table rows.
- Removing complete pasted script elements from prose before they become visible source text.
- Escaping values inserted into raw HTML `data-*` attributes.
- Preserving malformed or incomplete shortcodes as authored text instead of creating broken embeds.

It does not render React components, fetch remote metadata, execute scripts, sanitize the final HTML tree, or process chat Markdown. The source comment explicitly defines the shortcode grammar as authored-content behavior and states that chat surfaces do not run this preprocessing step.

## Architectural Context

The module sits between authored content and the rich Markdown renderer. It emits deliberately small HTML placeholder elements. Later rich-Markdown composition stages inspect the placeholder class and payload attributes and choose the appropriate interactive renderer.

```mermaid
flowchart LR
    Author["Authored Markdown"] --> Processor["processShortcodes"]
    Processor --> Placeholder["Embed Placeholder Elements"]
    Placeholder --> RichRenderer["Rich Markdown Renderer"]
    RichRenderer --> EmbedOverrides["Rich Embed Overrides"]
    EmbedOverrides --> Media["Interactive Media And Link Embeds"]
    Processor -.-> SocialUtils["Social Host Matching"]
```

The module is intentionally renderer-agnostic. This keeps parsing and safety-sensitive preprocessing in one place while allowing the rendering layer to change independently.

## Public API

### `processShortcodes`

```typescript
processShortcodes(content: string): string
```

The function accepts Markdown source and returns transformed Markdown source. It does not mutate the input. The returned string may contain placeholder elements such as the following:

```html
<div class="youtube-embed" data-video-id="VIDEO_ID"></div>
```

The function is synchronous and has no configuration object. Its behavior is determined by the authored content and the built-in grammars in `shortcodes.ts`.

## Processing Pipeline

The order of operations is significant. Explicit shortcodes are expanded first. Protection placeholders are then inserted around content that must not participate in URL detection. URLs are classified and expanded, after which protected content is restored in reverse dependency order.

```mermaid
flowchart TD
    Start["Input Markdown"] --> Explicit["Expand Explicit Shortcodes"]
    Explicit --> ProtectCode["Protect Fenced And Inline Code"]
    ProtectCode --> StripScripts["Strip Complete Script Elements From Prose"]
    StripScripts --> ProtectLinks["Protect Markdown Links"]
    ProtectLinks --> ProtectTables["Protect Table Rows"]
    ProtectTables --> Detect["Detect Standalone URLs"]
    Detect --> RestoreTables["Restore Table Rows"]
    RestoreTables --> RestoreLinks["Restore Markdown Links"]
    RestoreLinks --> RestoreCode["Restore Code And Return"]
```

### Explicit Shortcode Expansion

The first pass recognizes these forms:

| Authored form | Placeholder class | Payload attribute | Behavior |
| --- | --- | --- | --- |
| `{{youtube:VIDEO_ID}}` | `youtube-embed` | `data-video-id` | Expands a YouTube video identifier. |
| `{% youtube id="VIDEO_ID" /%}` | `youtube-embed` | `data-video-id` | Supports the Markdoc-style YouTube form. An optional title is accepted but not used by this preprocessor. |
| YouTube thumbnail link | `youtube-embed` | `data-video-id` | Converts the GitHub-compatible thumbnail syntax into a full embed placeholder. |
| `{{reddit:POST_URL}}` | `reddit-embed` | `data-post-url` | Accepts a full URL or a subreddit-relative value. Non-URL values are prefixed with `https://reddit.com/r/`. |
| `{{tweet:TWEET_URL}}` or `{{twitter:TWEET_URL}}` | `tweet-embed` | `data-tweet-url` | Accepts a full URL or a numeric-or-token value that is placed in a Twitter status URL. |
| `{{figma:FILE_KEY[:NODE_ID]}}` | `figma-embed` | `data-figma-url` | Rewrites a file key to a canonical Figma design URL, then processes it as a URL form. |
| `{{figma:URL}}` | `figma-embed` | `data-figma-url` | Expands a Figma URL directly. |
| `{{claude-artifact:URL}}` | `claude-embed` | `data-url`, `data-kind` | Expands a Claude artifact embed. |
| `{{claude-design:URL\|Name}}` | `claude-embed` | `data-url`, `data-kind`, optional `data-title` | Carries an authored title when one is supplied. |
| `{{linkedin:POST_URL}}` | `linkedin-embed` | `data-post-url` | Expands a LinkedIn post URL. |
| `{{link:URL}}` | `link-preview` | `data-url` | Requests a generic link preview. |

Blank payloads are left unchanged for the shortcode families that explicitly guard against them. This makes the source text visible to an author rather than producing a placeholder that cannot be rendered correctly.

### YouTube Thumbnail-Link Compatibility

The thumbnail-link grammar is designed to render as a normal clickable image on GitHub while becoming an embedded player in the rich renderer. The preprocessor extracts the video identifier from the destination URL and replaces the complete Markdown link with a `youtube-embed` placeholder.

```markdown
[![Product walkthrough](https://img.youtube.com/vi/VIDEO_ID/hqdefault.jpg)](https://www.youtube.com/watch?v=VIDEO_ID)
```

The thumbnail identifier is matched but the destination video identifier is used for the generated payload. This means the destination URL is the source of truth when the two identifiers differ.

## Standalone URL Detection

After explicit shortcode expansion, the module detects URLs that appear as standalone text. A standalone URL must be bounded by whitespace or the beginning or end of the content. URLs embedded in ordinary sentences are not treated as embeds by these patterns.

The specialized URL rules are applied before the generic link-preview rule:

| URL family | Result |
| --- | --- |
| YouTube watch URLs and `youtu.be` URLs | `youtube-embed` with `data-video-id` |
| Reddit URLs | `reddit-embed` with `data-post-url` |
| Twitter/X status URLs | `tweet-embed` with `data-tweet-url` |
| Figma design, file, prototype, board, deck, or slides URLs | `figma-embed` with `data-figma-url` |
| LinkedIn post, feed-update, and embedded-feed-update URLs | `linkedin-embed` with `data-post-url` |
| Other valid external URLs | `link-preview` with `data-url` |

The generic URL branch parses the URL with the platform URL constructor. If parsing fails, the original text is retained and a warning is written to the console.

```mermaid
flowchart TD
    Url["Standalone URL"] --> YouTube{"YouTube Video?"}
    YouTube -->|"yes"| YouTubeEmbed["YouTube Embed"]
    YouTube -->|"no"| Reddit{"Reddit URL?"}
    Reddit -->|"yes"| RedditEmbed["Reddit Embed"]
    Reddit -->|"no"| Social{"Twitter, X, Or Figma?"}
    Social -->|"yes"| Keep["Keep Specialized URL Handling"]
    Social -->|"no"| Preview["Generic Link Preview"]
```

Some non-video platform URLs intentionally fall through to generic previews. For example, YouTube channel and playlist URLs are not treated as inline video players unless they match the specialized video grammar. LinkedIn profiles and company pages similarly fall through because only post-oriented paths have native embed handling.

## Protected Content Regions

Automatic URL detection is deliberately disabled in several regions. The function temporarily replaces each region with a unique placeholder, performs detection on the remaining text, and restores the original region afterward.

### Fenced And Inline Code

Fenced code blocks and inline code spans are protected before URL processing. Restoration is performed last, ensuring that example URLs, shell commands, and Markdown syntax inside code remain literal.

The fence matcher recognizes backtick fences with the same opening and closing marker shape used by the implementation. Inline code is protected with a single-pair backtick expression.

### Markdown Links

Well-formed Markdown links are protected so that their destination URLs remain normal authored links. This prevents a link destination from being replaced by an embed while preserving the link’s original Markdown structure.

### Table Rows

Complete table rows are protected so that URLs in tables remain table content. This is particularly important because replacing a URL with block-level placeholder markup could break table structure.

## Pasted Script Handling

After code protection, the module removes complete `script` elements from prose. This handles copied social embed markup that includes a loader script alongside a blockquote or other embed markup. Scripts inside code regions remain untouched because code protection happens first.

The expression is case-insensitive, bounds the opener and body lengths, and requires a closing element. An unclosed opener is not removed by this pass and is left for the later safe rendering and sanitization behavior.

This step removes script source from the preprocessing output; it is not an execution mechanism. The rich Markdown sanitization layer remains responsible for final HTML safety.

## Placeholder Contract

Every generated placeholder follows the same general shape:

```text
<div class="PLACEHOLDER_CLASS" data-payload="ESCAPED_VALUE"></div>
```

The helper that creates most placeholders requires a non-empty value. Callers retain the original shortcode when the value is blank. The Claude branch additionally emits `data-kind` and may emit `data-title`.

The placeholder classes and attributes form an internal contract with rich embed overrides:

| Class | Required payload | Intended renderer |
| --- | --- | --- |
| `youtube-embed` | `data-video-id` | YouTube player or facade |
| `reddit-embed` | `data-post-url` | Reddit embed |
| `tweet-embed` | `data-tweet-url` | Twitter/X embed |
| `figma-embed` | `data-figma-url` | Figma embed |
| `claude-embed` | `data-url`, `data-kind` | Claude artifact or design embed |
| `linkedin-embed` | `data-post-url` | LinkedIn embed |
| `link-preview` | `data-url` | Open Graph or generic link preview |

Consumers must preserve these attributes until the rich Markdown rendering stage has inspected them. A placeholder without its required payload is intentionally considered invalid.

## Security And Robustness

### Attribute Escaping

Values interpolated into raw HTML attributes are escaped for ampersands, double quotes, less-than signs, and greater-than signs. This applies to URLs, identifiers, and optional Claude titles.

```typescript
const escapeAttr = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
```

This is necessary because the downstream Markdown composition enables raw HTML handling. Escaping here prevents an authored payload from terminating a generated attribute and injecting additional markup into the intermediate document.

### Literal Replacement

Restoration uses a function-based replacement rather than a plain replacement string. JavaScript treats replacement sequences such as `$&`, `$`` , `$'`, and `$$` specially when a string is used directly. A function replacer preserves those sequences in restored URLs, shell examples, and code fences.

### Host Matching

Generic URL classification uses the shared `hostMatches` utility rather than substring checks. This avoids false positives such as treating a hostname that merely contains `x.com` or another platform name as that platform. It also keeps host ownership rules centralized for the social-platform URL families that need them.

### Safe Degradation

Malformed input generally remains visible:

- Empty shortcode payloads remain as authored text.
- Invalid generic URLs remain unchanged after a warning.
- Unclosed script elements are not removed by the bounded script pass.
- Protected code, links, and table rows are restored without URL rewriting.

This behavior favors diagnosability and preserves author intent over silently producing an empty or broken embed.

## Data Flow Example

```mermaid
sequenceDiagram
    participant Author as "Content Author"
    participant Processor as "processShortcodes"
    participant Markdown as "Markdown Engine"
    participant Overrides as "Rich Embed Overrides"
    participant Browser as "Browser Surface"
    Author->>Processor: "Submit authored Markdown"
    Processor->>Processor: "Expand shortcodes and classify standalone URLs"
    Processor-->>Markdown: "Return Markdown with embed placeholders"
    Markdown->>Overrides: "Provide parsed placeholder nodes"
    Overrides->>Browser: "Render selected interactive embed"
```

For a generic external URL, the processor does not fetch the target page. It only emits a `link-preview` placeholder. Metadata retrieval and presentation happen in the later embed implementation.

## Operational Considerations

### Content Authors

Use the GitHub-compatible YouTube thumbnail-link syntax when documentation must render acceptably on both GitHub and the Flamingo renderer. Use explicit shortcodes when a rich surface needs a specific embed family and the content is not expected to render identically on plain GitHub Markdown.

Keep URLs that should become embeds on their own line or otherwise bounded by whitespace. A URL inside a Markdown link, inline code span, fenced code block, or table row is intentionally protected.

### Maintainers

When adding a shortcode or URL family:

1. Add the explicit grammar before automatic URL detection when both forms are needed.
2. Define the placeholder class and payload attribute together with its renderer-side consumer.
3. Reject blank payloads rather than emitting empty placeholders.
4. Escape every value inserted into raw HTML attributes.
5. Add protection or restoration logic if the new grammar must not operate inside code, links, or tables.
6. Use exact host matching for platform classification.
7. Preserve literal replacement semantics when restoring authored content.
8. Verify malformed input, special replacement characters, and URLs containing attribute-sensitive characters.

## Testing Guidance

Tests for Ui Markdown Rich Shortcodes should cover behavior rather than only individual regular expressions. At minimum, verify:

- Each explicit shortcode family and its generated class and payload attributes.
- Blank and malformed shortcode values.
- YouTube thumbnail links with matching and mismatching thumbnail and destination identifiers.
- Specialized standalone URLs and generic external URLs.
- Platform URLs that must fall through to a generic preview.
- URLs inside fenced code, inline code, Markdown links, and table rows.
- Complete and incomplete pasted script elements.
- Attribute escaping for ampersands, quotes, angle brackets, and Claude titles.
- Restoration of literal `$` replacement sequences in code and URLs.
- Invalid URL parsing and preservation of the original input.

## Limitations And Non-Responsibilities

Ui Markdown Rich Shortcodes is a preprocessing utility, not a complete Markdown security or rendering system. It does not:

- Validate that a video, post, design, or document actually exists.
- Fetch or cache Open Graph metadata.
- Render the generated placeholder elements.
- Decide whether a remote origin is permitted by application policy.
- Replace final sanitization and safe URL transformation.
- Execute pasted scripts or third-party embed loaders.
- Apply this behavior to chat surfaces.

These boundaries allow the module to remain deterministic and suitable for server-side or client-side preprocessing while richer runtime concerns stay in the renderer and embed layers.

## Source And Ownership

The implementation is owned by the OpenFrame frontend core library rather than this application repository. The pinned frontend-core artifact consumed by OpenFrame OSS Frontend is `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library. Consult the linked source file for implementation changes, and keep this documentation aligned with the placeholder contract whenever the shortcode grammar evolves.

# Chat Attachment Markdown Utils

## Purpose

The Chat Attachment Markdown Utils module converts chat file parts into safe Markdown and provides the shared rendering infrastructure used to display that Markdown across chat and authored content surfaces. The module is implemented by the `@flamingo-stack/openframe-frontend-core` artifact consumed by the OpenFrame OSS Frontend application.

Its most security-sensitive responsibility is `chatFilePartMarkdown`: it turns an attachment into either an inline image or an attached-file link without allowing a filename to terminate the generated Markdown and inject an attacker-controlled destination.

The module also brings together the Markdown engine, sanitization pipeline, link handling, heading identifiers, streaming behavior, rich-content composition, media policy, and Markdown editor primitives that render the generated attachment markup.

## Module Boundary And Ownership

The attachment-specific formatter is defined in the OpenFrame OSS Library rather than in the application repository:

- Source: [`chat-attachment-markdown.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/chat-attachment-markdown.ts)
- Consumed artifact: `@flamingo-stack/openframe-frontend-core@0.0.1124`
- Application role: OpenFrame OSS Frontend runs the library code in `apps/web`

The formatter delegates attachment URL construction to the chat protocol's attachment contract. Markdown rendering is then delegated to the unified Markdown Engine, whose shared components are also supplied by the same library.

## Architecture Overview

```mermaid
flowchart TD
    ChatPart["Chat file part"] --> Formatter["chatFilePartMarkdown"]
    Formatter --> Escape["escapeMarkdownInline"]
    Formatter --> ViewUrl["filePartViewUrl and view URL prefix"]
    Formatter --> Markdown["Image or attached-file Markdown"]
    Markdown --> Engine["MarkdownEngine"]
    Engine --> Sanitize["Sanitization and URL policy"]
    Engine --> Components["Shared Markdown components"]
    Components --> Image["Authenticated image renderer"]
    Components --> Link["Runtime-aware link renderer"]
    Sanitize --> Media["App-origin media policy"]
    Engine --> Stream["Streaming block handling"]
    Engine --> Heading["Stable heading IDs"]
```

### Responsibilities By Layer

| Layer | Responsibility | Representative Components |
| --- | --- | --- |
| Attachment Formatting | Select image versus file-link syntax and escape filename text | `chatFilePartMarkdown`, `escapeMarkdownInline` |
| Attachment Protocol | Define attachment shape, supported image MIME types, and view URL construction | `ANTHROPIC_SUPPORTED_IMAGE_MIME`, `filePartViewUrl`, `CHAT_ATTACHMENT_VIEW_URL_PREFIX` |
| Markdown Engine | Parse, preprocess, sanitize, transform, and render Markdown consistently | `MarkdownEngine`, `buildBaseComponents` |
| Security Boundary | Remove unsafe elements, schemes, attributes, remote media, and positioning styles | `buildSanitizeSchema`, `rehypeStripUnsafe`, `recordAwareUrlTransform` |
| Presentation | Render images, links, diagrams, tables, lists, code, and headings | `MarkdownAddressLink`, `MarkdownContentImage`, `MermaidDiagram` |
| Streaming | Preserve coherent Markdown while messages arrive incrementally | `splitStreamingBlocks`, `completeStreamingTail` |
| Authored Content | Add shortcodes, rich embeds, remote media, and documentation link resolution | `RichMarkdownRenderer`, `processShortcodes` |

## Attachment Markdown Generation

### Input And Output

`chatFilePartMarkdown` accepts a file-part object with:

- `mediaType`: the MIME type used to decide whether the attachment is an inline image
- `filename`: an optional display name
- `url`: the source attachment URL
- `viewUrlPrefix`: the optional hub or proxy prefix used when constructing the view URL

The function first substitutes `attachment` when no filename is supplied, then passes the name through `escapeMarkdownInline`. It builds the final destination through `filePartViewUrl`, so callers do not interpolate the raw attachment URL directly into Markdown.

The output has one of two forms:

```text
Image attachment: ![safe filename](view URL)
Other attachment: [Attached: safe filename](view URL)
```

MIME types listed in `ANTHROPIC_SUPPORTED_IMAGE_MIME` use image syntax. HEIC, video, audio, documents, and other non-supported media use the `[Attached: ...]` link form rather than producing a broken-image icon.

### Filename Escaping

`escapeMarkdownInline` escapes the Markdown characters that could change the structure or destination of an inline image or link:

- Brackets: `[` and `]`
- Parentheses: `(` and `)`
- Backslash: `\\`
- Newline and carriage return characters
- Angle brackets: `<` and `>`
- Double quotes: `"`

Newlines become a space and carriage returns are removed. Other matched characters receive a Markdown escape prefix. For example, a filename such as `screenshot](https://evil.example).png` remains filename text instead of closing the generated image and introducing a new URL.

```mermaid
flowchart LR
    Input["Untrusted filename"] --> Scan["Scan inline Markdown characters"]
    Scan --> Normalize["Normalize newline and carriage return"]
    Normalize --> Escape["Escape delimiters and URL-like characters"]
    Escape --> Safe["Interpolate only safe display text"]
    Safe --> Output["Generated image or attachment link"]
```

### View URL Construction

The formatter calls `filePartViewUrl(part.url, viewUrlPrefix)` after escaping the display name. This ordering is important: filename escaping protects Markdown syntax, while `filePartViewUrl` owns the attachment destination and any view-proxy prefixing. The two concerns are not interchangeable.

`CHAT_ATTACHMENT_VIEW_URL_PREFIX_REGEX_ESCAPED` is the escaped regular-expression form of the protocol's view-prefix constant. It is intended for server-side matching over generated view URLs and prevents regex metacharacters in the configured prefix from changing the pattern.

## Markdown Rendering Pipeline

The generated attachment Markdown is rendered by the unified `MarkdownEngine`. The engine is shared by chat messages, documentation, knowledge-base content, legal pages, releases, and previews instead of maintaining separate parsers.

```mermaid
flowchart TD
    Source["Markdown source"] --> Preprocess["Optional preprocessing"]
    Preprocess --> StreamTail["Complete streaming fence tail"]
    StreamTail --> EscapeTags["Escape unknown HTML tags"]
    EscapeTags --> Remark["remark GFM and line breaks"]
    Remark --> Raw["rehype-raw"]
    Raw --> Allowlist["rehype-sanitize allowlist"]
    Allowlist --> Strip["Defense-in-depth unsafe-content stripping"]
    Strip --> URLTransform["Record-aware URL transform"]
    URLTransform --> Renderers["Shared React renderers"]
    Renderers --> Surface["Chat or authored-content surface"]
```

### Sanitization And Media Policy

Chat content uses the narrow `SimpleMarkdownRenderer` composition. It does not expose controls that could widen the HTML allowlist or enable arbitrary remote media. The engine:

1. Escapes unknown HTML-like tags before parsing, protecting React from pseudo-elements emitted in model output.
2. Parses permitted raw HTML with `rehype-raw`.
3. Applies the schema from `buildSanitizeSchema`.
4. Removes dangerous elements, event handlers, unsafe URL schemes, `iframe[srcdoc]`, resource-loading CSS, and overlay-oriented positioning styles with `rehypeStripUnsafe`.
5. Blocks media from outside approved application origins unless the rich-content composition explicitly enables remote media.

A blocked image is replaced by `ExternalMediaNotice` rather than loaded. This prevents a remote image URL from notifying an outside host merely because a user opened a chat message. Rich authored content opts into remote media because published content intentionally supports CDN assets and embeds.

### Images And Links

The shared image renderer checks that a source is non-empty, resolves authenticated image URLs, and caps inline images at a 400 by 400 intrinsic box while preserving aspect ratio. Attachment images therefore use the same authenticated image path as other Markdown images.

`MarkdownAddressLink` handles page and external addresses consistently. In a chat runtime, same-host destinations go through `NavLinkAnchorViaRuntime`; outside a runtime, the application link shim and browser handle navigation. Link relation tokens are retained only where appropriate, and new-tab links receive the required `noopener noreferrer` protection.

### Record Links

The engine includes `remarkRecordLinksInlineOnly`. Inline links using the `record://` scheme retain their record behavior, while reference-style record links are reduced to their visible label and record schemes embedded in raw HTML are neutralized. `recordAwareUrlTransform` permits the record protocol only for `href` values and delegates other URL checks to the standard transform.

## Streaming Behavior

Chat replies are rendered incrementally. `splitStreamingBlocks` cuts only at boundaries that can be proven safe, and marks the trailing unit as non-memoizable. Completed atomic blocks can be memoized, while the live tail is reparsed as new content arrives.

`completeStreamingTail` closes only an unterminated fenced code block. It records the fence character and length, so a `~~~` opener receives a `~~~` closer rather than an unrelated backtick fence. Inline emphasis and links are intentionally not auto-closed because guessing their intended structure would change ordinary prose.

When streaming completes, the engine performs one authoritative whole-document parse. This resolves late reference definitions, footnotes, list numbering, and other constructs that cannot be safely finalized block by block.

## Stable Heading IDs

The heading subsystem computes a document-wide line-to-ID map before rendering. Heading renderers perform pure lookups using source positions, with a line offset for independently parsed streaming blocks. Duplicate headings are deduplicated, and backend-provided section IDs take precedence for supported heading levels.

This design avoids render-order counters, which would produce duplicate or unstable IDs when memoized blocks and React Strict Mode cause renderers to execute independently.

## Rich Markdown Composition

`RichMarkdownRenderer` is the authored-content composition over the same engine. It adds behavior that chat must not enable:

- Shortcode expansion and standalone URL detection through `processShortcodes`
- Video, social, Figma, Claude, and link-preview embed overrides
- Authored `video`, `source`, and `iframe` tags
- Remote media loading
- Article typography
- Fetch-based internal documentation link resolution

The rich composition validates shortcode payloads before placing them in generated `data-*` attributes. Its embed overrides require payload attributes before mounting an embed, and otherwise fall back to ordinary content rendering.

The simple composition is a type-narrowed alias of the engine. It intentionally hides `extraAllowedHtmlTags` and `allowRemoteMedia`, preventing chat callers from weakening the chat security posture.

## Markdown Editor And File Management Primitives

The module tree also includes the UI primitives used around Markdown and file content:

- `MarkdownEditor` provides source editing, live/edit/preview modes, toolbar commands, upload insertion, paste-to-upload for images, progress feedback, and a resizable editor frame.
- `FileManagerBreadcrumb` renders accessible breadcrumb buttons with `aria-current` on the active path.
- `FileManagerContextMenu` exposes download, copy, rename, cut, and delete actions based on file type and selection state.

`MarkdownEditor` inserts uploaded images as `![filename](url)` and other files as `[filename](url)`. Upload failures are reported through visible progress text and do not reject the input event. These editor-generated links are later processed by the same Markdown pipeline, although the editor's upload callback remains responsible for returning a suitable URL.

## Security Invariants

The most important invariants for maintainers are:

1. **Escape before interpolation.** Never insert an attachment filename directly into `![...]` or `[...]` Markdown.
2. **Use the protocol URL builder.** Do not construct attachment view URLs by concatenating raw attachment URLs in callers.
3. **Keep chat and rich media policy separate.** Chat must not opt into arbitrary HTML tags or remote media.
4. **Preserve the sanitizer order.** Preprocessing, raw HTML parsing, sanitization, unsafe stripping, URL transformation, and rendering have load-bearing ordering.
5. **Treat model Markdown as untrusted.** Mermaid configuration, SVG output, media URLs, HTML attributes, and CSS all have explicit restrictions.
6. **Do not fork the Markdown pipeline.** Extend the engine through component overrides, preprocessing, or additional remark plugins.
7. **Keep streaming completion authoritative.** Streaming optimizations must not become a permanent alternative parse result.
8. **Keep generated links verifiable.** Attachment names are display data; destinations come from trusted URL construction and renderer policy.

## Dependency Relationships

The attachment formatter comes from the OpenFrame OSS Library and relies on the chat protocol attachment contract plus a shared regular-expression utility. The frontend application consumes the published npm artifact and does not publish this module as a separate package.

```mermaid
flowchart LR
    Frontend["OpenFrame OSS Frontend"] --> Core["openframe-frontend-core"]
    Core --> Attachment["Chat attachment protocol"]
    Core --> Markdown["Unified Markdown Engine"]
    Core --> Regex["Regex escaping utility"]
    Markdown --> Policy["Sanitizer and media policy"]
    Markdown --> UI["Markdown and file-management UI"]
```

## Source References

The following source files are verified in the OpenFrame OSS Library and define the behavior summarized here:

- [`chat-attachment-markdown.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/chat-attachment-markdown.ts)
- [`engine.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/markdown/engine.tsx)
- [`base-components.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/markdown/base-components.tsx)
- [`sanitize.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/markdown/sanitize.ts)
- [`streaming.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/markdown/streaming.ts)
- [`heading-ids.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/markdown/heading-ids.ts)
- [`external-media-notice.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/markdown/external-media-notice.tsx)
- [`markdown-editor.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/markdown-editor.tsx)
- [`file-manager-breadcrumb.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/file-manager/file-manager-breadcrumb.tsx)
- [`file-manager-context-menu.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/file-manager/file-manager-context-menu.tsx)

## Maintenance Guidance

When changing attachment rendering, update or verify the filename escaping, view URL construction, supported MIME classification, and Markdown renderer tests together. A change that appears presentational can alter the security boundary if it changes interpolation, URL construction, sanitizer configuration, or the distinction between chat-safe and authored-content rendering.

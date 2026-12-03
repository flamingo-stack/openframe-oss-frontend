# Ui Markdown Engine

The Ui Markdown Engine is the shared client-side Markdown rendering pipeline used by the OpenFrame frontend. It turns untrusted or partially streamed Markdown into styled React content while keeping parsing, sanitization, heading IDs, links, media handling, code highlighting, Mermaid rendering, and loading states consistent across chat, documentation, knowledge-base articles, legal content, blogs, releases, and administrative previews.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact. The application consumes the pinned package snapshot documented by the repository ecosystem metadata. The defining source file is [`engine.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/markdown/engine.tsx).

## Purpose And Scope

`MarkdownEngine` is the canonical composition boundary for Markdown. The surrounding renderers are intended to configure this engine rather than create independent parser pipelines. This centralization provides:

- One remark and rehype processing path.
- One sanitizer boundary for raw HTML, URLs, SVG, forms, and media.
- One heading-ID algorithm that remains stable during streaming and React Strict Mode rendering.
- One link model for external links, in-page anchors, broken links, and documentation navigation.
- One component map for headings, paragraphs, links, images, lists, tables, code, and horizontal rules.
- One loading skeleton model for empty and in-flight documents.
- One streaming strategy that reparses only the active tail where possible.

The engine does not fetch Markdown content or own document navigation. Callers provide the content and optional callbacks, plugins, component overrides, and environment-specific policies.

## Architecture Overview

```mermaid
flowchart TD
    Caller["Chat, Docs, Knowledge Base, Legal, Blog, Release, or Admin Surface"] --> Engine["MarkdownEngine"]
    Engine --> Preprocess["Preprocess Content"]
    Preprocess --> StreamTail["Complete Streaming Tail"]
    StreamTail --> Escape["Escape Unknown HTML Tags"]
    Escape --> Remark["Remark Plugins"]
    Remark --> Raw["Parse Raw HTML"]
    Raw --> Sanitize["Sanitize Against Allowlist"]
    Sanitize --> Unsafe["Strip Unsafe URLs and Media"]
    Unsafe --> Fence["Label Bare Code Fences"]
    Fence --> Highlight["Optional Code Highlighting"]
    Highlight --> Components["Base Components and Caller Overrides"]
    Components --> Output["Styled React Document"]
    Engine --> HeadingIds["Heading ID Map"]
    HeadingIds --> Components
    Engine --> Origins["Application Media Origins"]
    Origins --> Unsafe
    Engine --> Loading["MarkdownEngineSkeleton"]
```

The engine is implemented in the external OpenFrame OSS Library, while this repository's applications assemble and configure it for their product surfaces. Library code is therefore part of the runtime behavior of this module.

## Rendering Lifecycle

The normal render path is deliberately ordered. Each stage protects assumptions made by the next stage.

### Normal Content Path

1. The caller supplies `content` and optional composition hooks.
2. `preprocessContent` expands or transforms the raw Markdown, such as rich shortcodes.
3. When `streaming` is enabled, `completeStreamingTail` closes the currently incomplete fence before parsing.
4. `escapeUnknownHtmlTags` protects unknown tags from being interpreted as live HTML.
5. `remarkGfm`, `remarkBreaks`, `remarkRecordLinksInlineOnly`, and caller plugins build Markdown syntax.
6. `rehypeRaw` parses admitted raw HTML into the syntax tree.
7. `rehypeSanitize` applies the generated allowlist schema.
8. `rehypeStripUnsafe` performs defense-in-depth checks for media origins, source sets, and unsafe embedded content.
9. Bare fenced code receives a `language-code` class.
10. `rehype-highlight` is loaded lazily only when the content contains code and then highlights completed code blocks.
11. `recordAwareUrlTransform` normalizes supported record URLs.
12. `ReactMarkdown` renders the tree through the base component map, with `componentOverrides` applied last.

```mermaid
sequenceDiagram
    participant Surface as "Product Surface"
    participant Engine as "MarkdownEngine"
    participant Remark as "Remark Pipeline"
    participant Rehype as "Rehype Pipeline"
    participant React as "ReactMarkdown"
    Surface->>Engine: "Provide content and policies"
    Engine->>Engine: "Preprocess and complete streaming tail"
    Engine->>Engine: "Escape unknown HTML"
    Engine->>Remark: "Parse GFM, breaks, record links, and extensions"
    Remark->>Rehype: "Convert Markdown to HAST"
    Rehype->>Rehype: "Parse raw HTML"
    Rehype->>Rehype: "Sanitize and strip unsafe nodes"
    Rehype->>Rehype: "Label fences and optionally highlight code"
    Rehype->>React: "Provide sanitized tree and renderers"
    React-->>Surface: "Return styled React content"
```

## Public API

The primary public component is `MarkdownEngine`. Its props are grouped below by responsibility.

### Content And Layout Props

| Prop | Purpose |
| --- | --- |
| `content` | Raw Markdown source. This is the required input. |
| `className` | Additional class names on the renderer frame. |
| `textSize` | A named text preset or per-element size overrides. |
| `demoteMarkdownH1ToH2` | Renders authored Markdown H1 content as an H2 when the surrounding page already owns the H1. |
| `sectionIds` | Backend-provided heading sections used to preserve deep-link IDs. |

The renderer uses a stable frame class, `simple-markdown-renderer`, and an article wrapper whose final block does not add trailing margin. This keeps spacing predictable regardless of whether the document ends in a paragraph, table, list, or embedded block.

### Navigation And Link Props

| Prop | Purpose |
| --- | --- |
| `brokenLinks` | Hrefs detected server-side as broken. Matching links become non-navigable and show a `[BROKEN]` marker. |
| `currentPath` | Enables internal documentation-link behavior when set. |
| `onInternalLinkClick` | Receives resolved internal navigation paths. |
| `onResolveLink` | Asynchronously resolves an authored href relative to `currentPath`. |

Internal non-HTTP, non-anchor links can be resolved to a document path or to a folder-expansion action. Not-found results are ignored. In-page anchors retain native modified-click behavior and use the shared hash navigation logic when the target can be resolved.

### Composition Props

| Prop | Purpose |
| --- | --- |
| `preprocessContent` | Transforms source text before parsing. |
| `componentOverrides` | Merges custom React Markdown renderers after the base map, so caller values win. |
| `additionalRemarkPlugins` | Appends remark plugins after the built-in GFM, line-break, and record-link plugins. |
| `extraAllowedHtmlTags` | Extends the raw HTML allowlist. The same effective set is used by both the text pre-pass and sanitizer schema. |

The coupled allowlist is important: adding a tag to only one stage would create inconsistent behavior between text escaping and HAST sanitization.

### Media And Streaming Policy Props

| Prop | Purpose |
| --- | --- |
| `allowRemoteMedia` | Allows media from any origin. The default restricts media to registered application origins. |
| `streaming` | Enables fence completion, block splitting, atomic completed-block memoization, and an `aria-live` wrapper. |
| `loading` | Forces the loading skeleton even when the caller has not entered a loading scope. |

Remote media is disabled by default because an image or other resource can transmit URL-embedded information as soon as it loads. When disabled, disallowed media is replaced by the external-media notice path rather than being fetched.

### Skeleton Props

| Prop | Purpose |
| --- | --- |
| `skeletonSections` | Number of heading sections to display while loading. |
| `skeletonLines` | Responsive line counts for a single-paragraph skeleton. |
| `skeletonTitle` | Adds a title row before the loading body. |

`MarkdownEngineSkeleton` is also exported. It uses the same renderer frame, heading classes, paragraph sizing, and responsive line primitives as the loaded document, so loading geometry is close to the settled layout.

## Component Responsibilities

### `MarkdownEngine`

The exported component is memoized. It selects the skeleton when the caller is loading or when an active loading scope has no content. Otherwise it delegates to the implementation that builds the processing pipeline.

Memoization is operationally significant. Rebuilding a Markdown subtree can remount embedded cards, close menus, and repeat their data fetches. Stable content, plugins, and overrides allow completed documents to remain mounted across unrelated parent renders.

### `MarkdownEngineImpl`

The implementation owns the memoized processing stages:

- Resolves text sizing.
- Derives a stable key for extra HTML tags.
- Preprocesses, completes, and escapes source content.
- Builds the heading-ID map from processed source.
- Constructs remark plugins.
- Tracks application media origins with `useSyncExternalStore`.
- Lazily obtains the code highlighter.
- Builds sanitized and live-streaming rehype plugin lists.
- Builds the base component map and applies caller overrides.
- Chooses the whole-document or block-streaming render path.

### `MarkdownEngineSkeleton`

The skeleton has two layouts:

- A single paragraph bar when no section count is supplied.
- A lead paragraph followed by repeated H2-shaped sections and paragraph bars when sections are supplied.

The skeleton is marked `aria-hidden` because it is a visual loading representation rather than document content.

## Markdown Processing Pipeline

```mermaid
flowchart LR
    Source["Markdown Source"] --> Hook["preprocessContent"]
    Hook --> Tail["completeStreamingTail when streaming"]
    Tail --> Escape["escapeUnknownHtmlTags"]
    Escape --> Gfm["remarkGfm and remarkBreaks"]
    Gfm --> Record["remarkRecordLinksInlineOnly"]
    Record --> Raw["rehypeRaw"]
    Raw --> Schema["rehypeSanitize"]
    Schema --> Media["rehypeStripUnsafe"]
    Media --> Labels["rehypeLabelBareFences"]
    Labels --> Code["rehype-highlight when loaded"]
    Code --> Urls["recordAwareUrlTransform"]
    Urls --> Render["Base renderers plus overrides"]
```

### Preprocessing And Unknown HTML

The preprocessing hook is intentionally before the parser. This allows compositions to expand application syntax while keeping the resulting text within the same sanitizer and renderer path. For streaming content, fence completion happens before unknown HTML escaping. A partial fenced sample can otherwise be mistaken for live HTML until the closing fence arrives.

Unknown tags are escaped as text unless they are explicitly admitted. This protects the raw HTML parser and avoids malformed partial markup consuming the remainder of a streamed response.

### Remark Plugins

The built-in remark list contains:

- `remarkGfm` for tables, task lists, strikethrough, and other GitHub-Flavored Markdown behavior.
- `remarkBreaks` for line-break behavior expected by product surfaces.
- `remarkRecordLinksInlineOnly` for record-link handling that remains inline rather than becoming an unsafe block structure.
- Any caller-supplied plugins, appended after the built-ins.

### Rehype Sanitization

The sanitizer is a layered boundary rather than a single filter:

1. Raw HTML is parsed into HAST.
2. The generated schema admits only effective tags and attributes.
3. Form-related wildcard attributes are narrowed so untrusted content cannot create credential-submission forms.
4. SVG-only elements are constrained to SVG ancestors.
5. URL protocols include the application-specific `record` scheme where supported.
6. `rehypeStripUnsafe` checks media origins and removes unsafe media or embedded content.
7. Bare fences are labeled after sanitization so unlabelled blocks still render as blocks.

The relevant library implementation is [`sanitize.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/markdown/sanitize.ts).

### Code Highlighting

Code highlighting is loaded dynamically because the highlighter and grammars are expensive relative to ordinary prose. The engine first detects whether content contains a code block or code element. If not, it does not request the highlighter. Until the module arrives, code renders without highlighting.

Unlabelled fences receive `language-code`. This distinguishes a block from inline code without invoking language auto-detection, which is both costly and prone to incorrect guesses. The `code` language is configured as plain text so the block stays unhighlighted while retaining block presentation.

## Streaming Behavior

Streaming is intended for the actively changing message only. The caller must turn `streaming` off when the message completes. The settled render then performs one authoritative whole-document parse, ensuring that incremental block decisions cannot permanently diverge from final output.

### Block Splitting

`splitStreamingBlocks` scans line boundaries while tracking fenced code and raw HTML state. It does not cut:

- Inside an open fence.
- Inside an unbalanced raw HTML container.
- Inside an indented continuation whose structure cannot yet be proven.
- Between items in a loose list or multi-paragraph blockquote continuation.

Completed blocks are rendered independently and memoized when safe. The active tail is rendered without highlighting so it can be reparsed cheaply for each new chunk. Heading line offsets map block-local positions back to the document-wide heading-ID map.

```mermaid
stateDiagram-v2
    [*] --> Tail
    Tail --> CompletedBlock: "Safe blank-line boundary"
    Tail --> Tail: "Fence or raw HTML remains open"
    CompletedBlock --> Memoized: "No unstable HTML and not active tail"
    Memoized --> Memoized: "Parent rerender with stable props"
    Tail --> Settled: "streaming becomes false"
    Memoized --> Settled: "Final whole-document parse"
    Settled --> [*]
```

The streaming wrapper uses `aria-live="polite"` and reports additions and text changes, allowing assistive technology to announce coherent chunks instead of every token.

## Heading IDs And Deep Links

Heading IDs are derived once from processed source through `useHeadingIdMap`, not generated from render order. This is necessary because block memoization, Strict Mode, and concurrent render attempts make stateful render-order counters unreliable.

The heading renderer follows this precedence:

1. An authored heading `id`, when present.
2. The ID supplied by the heading map or backend `sectionIds`.
3. A deduplicated fallback derived from heading text for synthesized nodes without source positions.

The sanitizer intentionally preserves authored IDs and disables clobbering. This maintains existing deep links rather than replacing them with generated slugs.

## Base Renderers And Link Semantics

The base component map from [`base-components.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/markdown/base-components.tsx) provides the shared presentation contract.

It renders:

- Headings with text-size classes and stable IDs.
- Paragraphs, lists, list items, tables, table cells, and horizontal rules with OpenFrame design classes.
- External links with new-tab behavior and safe relationship tokens.
- In-page anchors through shared hash navigation and sticky-header offset handling.
- Broken links as non-navigable text with a visible marker.
- Internal documentation links as keyboard-accessible interactive elements when navigation callbacks are configured.
- Images through the authenticated content-image path or an external-media notice.

`componentOverrides` is spread after this map. This is the supported extension point for chat cards, mentions, rich embeds, and other surface-specific renderers.

## Media Origin Policy

The engine subscribes to the application-origin registry and uses the server-provided origin set during hydration. After hydration, it can include the page origin and sanctioned host origins, including origins registered by an authentication adapter.

When `allowRemoteMedia` is false:

- Relative and approved application media can render.
- Third-party media is not fetched.
- The unsafe-media stage preserves enough information for the external-media notice to explain what was blocked.

When `allowRemoteMedia` is true, the origin restriction is disabled for that composition. This should be reserved for surfaces whose content and media policy explicitly require it.

## Loading And Layout Behavior

A loading scope with empty content selects the skeleton automatically. The explicit `loading` prop selects it regardless of scope state. Once content becomes available, normal rendering takes over without a separate caller-side branch.

The skeleton constants describe typical responsive geometry:

- A default single paragraph of three lines at phone, medium, and large widths.
- An optional title with more wrapping room on phone widths.
- A lead paragraph followed by two paragraph groups under each named section.

The `w-full` skeleton frame prevents shrink-to-fit parents from collapsing line bars to zero width.

## Dependency Relationships

```mermaid
flowchart TD
    App["OpenFrame OSS Frontend Application"] --> Package["openframe-frontend-core package"]
    Package --> Engine["MarkdownEngine"]
    Engine --> Base["Base Components"]
    Engine --> Sanitize["Sanitization"]
    Engine --> Headings["Heading IDs"]
    Engine --> Streaming["Streaming Utilities"]
    Engine --> Media["Media Origin Notice"]
    Engine --> Text["Text Size Configuration"]
    Engine --> ReactMarkdown["react-markdown"]
    Engine --> RemarkGfm["remark-gfm"]
    Engine --> RehypeRaw["rehype-raw"]
    Engine --> RehypeSanitize["rehype-sanitize"]
    Engine -.-> Highlight["rehype-highlight loaded on demand"]
    Engine -.-> Mermaid["Mermaid renderer through component composition"]
```

The application directly consumes the package artifact rather than reimplementing these library modules. The engine's direct source dependencies include React Markdown, unified plugin lists, GFM and line-break remark plugins, raw HTML parsing, sanitization, and optional code highlighting. Mermaid behavior is supplied through the component renderer composition in the shared Markdown component family.

## Extension Guidelines

Use the existing extension points in preference to forking the pipeline:

- Use `componentOverrides` for surface-specific rendering.
- Use `additionalRemarkPlugins` for additional Markdown syntax.
- Use `preprocessContent` for source transformations such as shortcode expansion.
- Use `extraAllowedHtmlTags` only when the tag is intentionally safe and the composition can support it.
- Use `allowRemoteMedia` only when the content trust and privacy model justify it.
- Keep `streaming` true only for the active incomplete message.
- Preserve stable identities for arrays, plugin lists, and override objects passed from compositions.

Avoid creating a second Markdown parser, sanitizer stack, heading-ID generator, or link-click model. Such forks can disagree on security policy, anchors, media behavior, loading geometry, or streamed output.

## Operational Considerations

### Performance

The main performance controls are component memoization, memoized derived plugin lists, lazy highlighter loading, and atomic streaming blocks. A fresh object or array supplied on every render can invalidate these optimizations, particularly `componentOverrides`, `additionalRemarkPlugins`, and `brokenLinks`.

### Accessibility

The engine provides keyboard interaction for internal links, polite live announcements for streaming output, semantic headings and lists, and an aria-hidden loading skeleton. Surface-specific overrides remain responsible for preserving equivalent semantics when replacing base renderers.

### Security

Treat Markdown as untrusted input unless the surrounding product explicitly establishes a stronger trust boundary. Keep sanitization enabled, avoid broad HTML allowlist additions, and do not enable remote media merely to make a broken asset appear. The raw HTML parser is intentionally followed by both schema sanitization and unsafe-node stripping.

## Troubleshooting Guide

| Symptom | Likely Cause | Recommended Check |
| --- | --- | --- |
| A code fence appears like inline code | The fence has no language class in a custom renderer, or the labeling stage was bypassed | Keep `rehypeLabelBareFences` in the engine path and avoid replacing the code renderer without preserving block detection. |
| Streamed HTML changes shape after completion | A composition parsed the streaming tail outside the engine | Use `streaming` on the engine and let the final non-streaming render settle the document. |
| A third-party image does not load | Remote media is disabled by policy | Set `allowRemoteMedia` only when the surface explicitly permits it. |
| Internal documentation links do nothing | `currentPath` or `onInternalLinkClick` is missing, or resolution returned not found | Provide the navigation callbacks and inspect the resolver result. |
| Headings have unstable anchors | A custom heading renderer generates IDs from render order | Use the heading component map and `sectionIds` rather than a local counter. |
| Completed chat cards remount repeatedly | Caller props are recreated on every parent render | Memoize overrides, plugins, and broken-link arrays. |
| An admitted raw tag still disappears | It was added to only one processing stage or is rejected by the sanitizer schema | Use `extraAllowedHtmlTags`, which updates the coupled pre-pass and schema allowlists. |

## Source References

- [`MarkdownEngine` implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/markdown/engine.tsx)
- [`Base Markdown components`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/markdown/base-components.tsx)
- [`Markdown sanitization](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/markdown/sanitize.ts)

# Ui Markdown Sanitize

The Ui Markdown Sanitize module is the security boundary for Markdown rendered by the shared OpenFrame frontend Markdown engine. It combines a text pre-pass, an audited `rehype-sanitize` schema, and a pure defense-in-depth tree scrubber. Together, these layers prevent unsafe HTML, executable URL schemes, remote-media leaks, UI redress, RAWTEXT parser confusion, and React 19 unknown-element failures while preserving the authored Markdown and HTML features required by application surfaces.

The module is implemented in the OpenFrame frontend core library and consumed at runtime by the frontend application. Its source is [`sanitize.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/markdown/sanitize.ts).

## Purpose And Scope

Ui Markdown Sanitize is responsible for four related concerns:

- Defining the HTML and SVG tag vocabulary that Markdown compositions may admit.
- Building the `rehype-sanitize` schema that controls tags, attributes, ancestors, required attributes, clobbering, and URL protocols.
- Escaping unsafe or unknown tag-like source text before `rehype-raw` parses it.
- Scrubbing the parsed HAST tree for unsafe elements, attributes, URLs, media origins, CSS declarations, and author-controlled classes.

The module does not render React components itself. Instead, it prepares safe source text, supplies a sanitizer schema to the Markdown engine, and returns a `rehypeStripUnsafe` transformer for the post-sanitize tree.

## Position In The Markdown Pipeline

The module is designed to be used with the Markdown engine and related Markdown components in the same library. The order of the layers is security-sensitive:

```mermaid
flowchart LR
    A["Markdown Source"] --> B["escapeUnknownHtmlTags"]
    B --> C["Markdown Parser"]
    C --> D["rehype-raw"]
    D --> E["rehype-sanitize with buildSanitizeSchema"]
    E --> F["rehypeStripUnsafe"]
    F --> G["Markdown Renderer"]
```

`escapeUnknownHtmlTags` runs before raw HTML parsing. `buildSanitizeSchema` is the primary allow-list boundary after parsing. `rehypeStripUnsafe` runs afterward as an independent safety layer. Moving these stages, especially the pre-pass or the post-sanitize scrub, can reintroduce parser and attribute-sink vulnerabilities.

## Architecture Overview

The implementation has three main subsystems:

| Subsystem | Main exports | Responsibility |
| --- | --- | --- |
| Allow-list construction | `SAFE_HTML_TAGS`, `SVG_TAGS`, `buildEffectiveTagSet`, `buildSanitizeSchema` | Keeps the pre-pass and sanitizer tag sets synchronized and defines permitted attributes and protocols. |
| Source-text protection | `escapeUnknownHtmlTags` | Escapes unsupported tags and unsafe unclosed RAWTEXT or RCDATA openers before `rehype-raw` sees them. |
| Parsed-tree protection | `rehypeStripUnsafe` | Removes dangerous elements and attributes, restricts media origins, cleans CSS, and preserves only approved pipeline classes. |

The module also uses two shared library utilities: the Markdown fence tracker for CommonMark-style code regions and application-origin helpers for media decisions. The source imports these utilities from the frontend core library rather than implementing separate origin or fence policies.

## Allow-List Model

### Safe HTML Tags

`SAFE_HTML_TAGS` is the baseline set for ordinary authored HTML. It includes common block and inline elements, table elements, text semantics, media elements, and a limited set of form elements.

Two notable omissions are intentional:

- `video` is not enabled by the baseline. The chat surface handles video through its dedicated video policy, while rich content may opt in through `extraAllowedHtmlTags`.
- `iframe` is not enabled by the baseline. Rich compositions may opt in for verified embeds, but chat output does not receive an unrestricted third-party document by default.

Some deprecated tags, including `center`, `font`, and `big`, remain admitted for compatibility with existing authored content. `marquee` remains excluded because it is animated chrome rather than text markup.

### Inline SVG

`SVG_TAGS` admits a constrained set of inline SVG elements, including paths, shapes, gradients, masks, markers, and text-related elements. SVG tags that can also be interpreted as HTML elements are constrained by `SVG_ONLY_ANCESTORS` in the sanitizer schema. For example, `title`, `text`, `g`, and `use` are retained only beneath an `svg` ancestor.

SVG `href` and `xlink:href` are deliberately excluded. This means pasted SVG sprite references using `use` with an external or fragment URL render empty, while hand-authored geometry and presentation attributes remain supported.

### Coupled Tag Sets

`buildEffectiveTagSet` and `buildSanitizeSchema` both derive their tag names from the same effective list:

```mermaid
flowchart TD
    A["defaultSchema.tagNames"] --> D["Effective Tag List"]
    B["SAFE_HTML_TAGS"] --> D
    C["SVG_TAGS"] --> D
    X["extraAllowedHtmlTags"] --> D
    D --> E["Lowercase Pre-Pass Set"]
    D --> F["Canonical And Lowercase Sanitizer Names"]
```

This is a deliberate invariant. The pre-pass must not forward a tag that the sanitizer later drops, and it must not escape a tag that the sanitizer would keep. The schema includes both canonical and lowercase spellings because HTML parsing lowercases ordinary tags while parse5 preserves canonical SVG foreign-content names such as `linearGradient`.

## Public API Reference

### `SAFE_HTML_TAGS`

A `Set<string>` containing the baseline HTML tags forwarded by the text pre-pass. It is also part of the effective sanitizer vocabulary.

### `SVG_TAGS`

A `Set<string>` containing the supported inline SVG element names. The set uses the canonical SVG spellings required by the parsed HAST tree.

### `BuildSanitizeSchemaOptions`

The schema-builder options object contains:

- `extraAllowedHtmlTags?: string[]` — additional tags enabled for a particular Markdown composition.

The extra tags are applied to both the pre-pass and the sanitizer schema, preserving the coupled-allowlist invariant.

### `buildEffectiveTagSet(extraAllowedHtmlTags?)`

Builds the lowercased effective tag set used by `escapeUnknownHtmlTags`. It combines the default `rehype-sanitize` tags, the module baseline, SVG tags, and composition-specific additions.

### `buildSanitizeSchema(options?)`

Returns the complete `rehype-sanitize` schema. In addition to tag and attribute policy, it configures:

- Empty clobber prefixes and an empty clobber list so authored IDs remain usable for in-document links.
- The `record` protocol for `href`, allowing `record://` links.
- SVG ancestor restrictions.
- Form-specific attribute restrictions.
- Removal of the default required input attributes that would otherwise rewrite every input into a disabled checkbox.

### `recordAwareUrlTransform(url, key)`

Preserves a `record://` URL when it is used as an `href`. All other URLs, and all other property keys, are delegated to `react-markdown`'s `defaultUrlTransform`.

### `RehypeStripUnsafeOptions`

The post-sanitize transformer accepts:

- `allowRemoteMedia?: boolean` — defaults to `false`. When disabled, media must resolve to an application origin.
- `appOrigins?: AppOrigins` — the application-origin snapshot used for media checks. If omitted, origins are read when the plugin is created.

### `rehypeStripUnsafe(options?)`

Returns a unified transformer that accepts a HAST root and returns either the original tree or a rebuilt tree with unsafe content removed. The implementation is copy-on-write: untouched nodes and property objects retain their identity.

### `escapeUnknownHtmlTags(text, allowedTags?)`

Escapes tag-like source text outside the supplied allow-list. It recognizes fenced and inline code regions, handles unclosed RAWTEXT openers conservatively, and preserves source offsets while checking for valid later closers.

## Schema And Attribute Policy

The sanitizer extends the default schema rather than replacing it. The additional policy is intentionally explicit.

### General Attributes

The wildcard attribute set permits common presentation and metadata properties such as classes, IDs, data attributes, direction, title, and language. Styles are enabled only on audited elements such as `div`, `span`, `p`, `blockquote`, table cells, and SVG elements.

### Media Attributes

The schema supports the attributes required for authored media:

- Images: `src`, `srcSet`, dimensions, alternate text, and loading hints.
- Video: source, poster, playback controls, dimensions, and playback behavior.
- Audio and tracks: source and playback or caption metadata.
- Iframes: source, dimensions, loading, framing, and permission-related attributes when the composition explicitly enables the tag.

The later scrubber still applies URL and origin checks. Schema admission is therefore not equivalent to permission to fetch a resource.

### Form Attributes

Forms are retained for compatibility, but the wildcard form vocabulary is removed and only narrowly defined properties are restored per element. `input` is limited to the GFM task-list contract: its `type` must be `checkbox`, with `checked` and `disabled` support.

This prevents model or authored content from creating a cross-origin credential form using wildcard `action`, `method`, `name`, or arbitrary input attributes. The sanitizer also removes the default required-input behavior because it would incorrectly force ordinary authored inputs into disabled checkboxes.

### SVG Attributes

`SVG_ATTRIBUTES` uses HAST and `property-information` camelCase spellings, such as `viewBox`, `strokeDashArray`, `strokeLinecap`, `fillRule`, and `gradientTransform`. The list covers geometry and presentation but excludes URL-bearing SVG references. The post-sanitize scrub also rejects resource-loading SVG values such as external paint-server references.

## Source-Text Escaping

### Why A Pre-Pass Is Required

Raw HTML parsing happens before the sanitizer can inspect the resulting tree. An unclosed RAWTEXT or RCDATA opener can therefore change how parse5 tokenizes the remainder of the document. Examples include `textarea`, `iframe`, and `title`. Escaping the opener before parsing prevents the tokenizer from swallowing later headings, paragraphs, or list content.

The pre-pass is not itself a security boundary. It is a parser-safety and React compatibility layer. The sanitizer and tree scrubber remain mandatory.

### Tag Recognition

`TAG_LIKE_REGEX` bounds tag names and attribute text. The limits prevent polynomial regular-expression behavior and provide a safe degradation path: a tag-like span that exceeds the bounds is treated as text, with its opening angle bracket escaped.

The escape pass preserves matched source indexes. This matters because RAWTEXT closer searches use offsets into a separate, length-preserving masked copy of the original source.

### RAWTEXT And RCDATA Handling

`RAWTEXT_TAGS` includes `title`, `textarea`, `iframe`, `xmp`, `noembed`, `noframes`, and `plaintext`. An opener is escaped unless a matching closing tag appears later in the masked source.

The self-closing spelling is treated as an opener for these non-void elements. HTML ignores the slash for ordinary non-foreign elements, so `<textarea/>` can still enter a RAWTEXT state.

### Code And Non-Document Regions

The closer haystack masks regions where a closing tag is not real document content. It is length-preserving so source indexes remain stable.

The masking process covers:

- Inline code spans, including spans that cross line breaks within a paragraph.
- Fenced code blocks using the shared fence tracker.
- Indented code with list-aware content columns and tab expansion.
- Code nested inside blockquotes and list items.
- Link reference definitions and their destinations or titles.
- Unreferenced GFM footnote definitions.
- Inline link and image destinations and titles.
- Image alternate text, reference labels, collapsed identifiers, and footnote labels.
- HTML comments.
- HTML attribute runs.

```mermaid
flowchart TD
    A["Source Text"] --> B["ASCII Case Fold"]
    B --> C["Blank Inline Code"]
    C --> D["Blank Fences And Indented Code"]
    D --> E["Blank Definitions And Footnote Shelters"]
    E --> F["Blank Link Payloads And Bracket Labels"]
    F --> G["Blank Nested Container Code"]
    G --> H["Blank Comments And Attributes"]
    H --> I["Closer Haystack"]
    I --> J["Escape Unsafe RAWTEXT Openers"]
```

Every masking operation preserves length. Most operations fail closed: if the parser approximation is uncertain, the implementation blanks more content rather than leaving a possible closer visible. The principal exception is recognition of constructs that Markdown itself would not consume; those regions remain visible so legitimate HTML is not unnecessarily escaped.

### Container Recursion

Blockquote and list-item code are re-scanned at their content columns because top-level fence and indentation rules are absolute-column based, while CommonMark interprets nested content relative to the container. The two passes call each other to cover mixed nesting.

`CONTAINER_NEST_LIMIT` caps recursion at 64 levels. An over-deep run is blanked completely instead of skipped. This avoids call-stack denial of service while retaining the fail-closed direction.

## Parsed-Tree Scrubbing

`rehypeStripUnsafe` walks the sanitized HAST tree without mutating it. It returns the original node when no change is needed and reconstructs only the ancestor spine of changed nodes.

### Removed Elements

The following elements and their subtrees are always dropped by the defense-in-depth pass:

- `script`
- `style`
- `noscript`
- `noembed`
- `object`
- `embed`
- `applet`
- `base`
- `meta`

### Event Handlers And URL Schemes

Attributes matching the event-handler pattern are removed. URL-bearing attributes are checked for `javascript:` and `data:` schemes, including every candidate in a comma-separated `srcset` value. The check covers common fetch and navigation sinks such as `href`, `src`, `poster`, `action`, `background`, and the embed-specific `dataUrl` property.

`iframe[srcdoc]` is always removed because it embeds an entire document directly in the iframe.

### Remote Media

When `allowRemoteMedia` is false, automatically fetched media must be application-local. The policy applies to `src`, `srcset`, and `poster` values on media elements and to resource-bearing CSS and SVG properties.

For a blocked image, the original URL is moved to `data-blocked-src` for the renderer's external-media notice. Content cannot supply its own `data-blocked-src`. If a blocked image appears inside a link, it is converted to its alternate text so the notice itself does not become the link's clickable target.

When `allowRemoteMedia` is true, origin filtering is disabled, but unsafe URL schemes and other structural checks still apply.

### CSS And UI Redress

The scrubber keeps audited decorative styles but removes declarations that can take content out of normal document flow. It strips positioning and stacking declarations such as `position`, `z-index`, `inset`, `top`, `right`, `bottom`, and `left`.

CSS comments are removed before analysis so comments cannot split a dangerous property or resource function. Resource-loading CSS functions, including `url`, `image-set`, `image`, and `src`, are rejected when remote media is disallowed. Fragment-only SVG references such as `url(#gradient)` remain possible where they do not fetch an external resource.

The policy intentionally sacrifices legitimate sticky or positioned authored content. A full-page phishing overlay is a higher-risk outcome than losing a sticky table header.

### Classes

When media-origin filtering is active, content classes are reduced to the classes owned by the Markdown pipeline:

- `task-list-item`
- `contains-task-list`
- `footnotes`
- `sr-only`
- `data-footnote-backref`
- `language-*` code classes

This prevents utility-class injection from turning content into an application-wide overlay.

## End-To-End Data Flow

```mermaid
sequenceDiagram
    participant Author as "Author Or Model"
    participant Pre as "Text Pre-Pass"
    participant Parser as "Markdown And HTML Parsers"
    participant Schema as "Sanitize Schema"
    participant Scrub as "Tree Scrubber"
    participant UI as "Rendered UI"
    Author->>Pre: "Provide Markdown source"
    Pre->>Pre: "Escape unknown tags and unsafe unclosed RAWTEXT openers"
    Pre->>Parser: "Forward safe source text"
    Parser->>Schema: "Produce HAST and apply allow-list"
    Schema->>Scrub: "Pass sanitized tree"
    Scrub->>Scrub: "Remove unsafe elements, URLs, CSS, media, and classes"
    Scrub->>UI: "Return safe render tree"
```

## Security Invariants

The module relies on the following invariants when it is changed:

1. The pre-pass and sanitizer tag sets are derived from the same effective tag list.
2. Length-preserving masking keeps all source offsets aligned with the original input.
3. A masking approximation must fail closed by blanking more, never by silently skipping a recognized shelter.
4. HTML comments, code regions, link payloads, reference definitions, footnotes, and attribute text must not supply false RAWTEXT closers.
5. Ancestor restrictions must prevent SVG-only elements from becoming unconstrained HTML elements.
6. Form attributes must not leak back through wildcard attributes.
7. Media-origin checks are independent of schema admission.
8. Unsafe CSS positioning and resource-loading declarations must be removed even when `style` is allowed for compatibility.
9. Content-controlled classes must not be able to reproduce application utility classes.
10. Deep container nesting must degrade to blanked content rather than recursion failure or skipped coverage.

## Change Guidance

When adding a tag or attribute:

1. Decide whether the feature belongs to every Markdown surface or only a composition such as rich content.
2. Add tags through the shared effective-tag mechanism rather than maintaining a second allow-list.
3. Add attributes using HAST property names and verify the corresponding browser sink.
4. Check whether the attribute can fetch, navigate, execute, submit, or alter layout.
5. Add or update tests for both the sanitizer schema and `rehypeStripUnsafe`.
6. Verify source-text behavior before `rehype-raw`, especially for unclosed RAWTEXT elements and tags inside code.
7. Preserve length when extending closer-haystack masking logic.
8. Recheck performance on large, fence-dense, list-dense, and definition-dense documents.

When changing a masking pass, document which lines or character regions it claims, at which container-relative column, and what happens on recognition or parsing failure. A symmetric call graph is not sufficient evidence of coverage; every line capable of opening a Markdown construct must be examined by an appropriate pass.

## Testing Considerations

The exported test helpers expose the two most important structural properties:

- `__findInlineCodeRangesForTest` supports differential testing of linear inline-code scanning.
- `__buildCloserHaystackForTest` supports length-preservation and shelter-coverage tests.

Tests should cover:

- Allowed, disallowed, and composition-specific tags.
- Canonical and lowercase SVG names.
- SVG-only ancestor restrictions.
- `record://` links and ordinary unsafe URL schemes.
- Self-closing RAWTEXT openers.
- Unclosed and mismatched fences, including nested list and blockquote fences.
- Inline code longer than historical regular-expression limits.
- Link destinations, titles, reference definitions, image alt text, and footnote labels containing tag-like text.
- Remote images, `srcset` candidates, posters, CSS resources, and SVG resource attributes.
- Positioning styles, CSS comments, and utility-class injection.
- Deeply nested containers that exceed the recursion limit.
- Copy-on-write identity for unchanged HAST nodes.

## Runtime Integration

The module is part of the published `@flamingo-stack/openframe-frontend-core` artifact consumed by the frontend application. The application should use the module through the shared Markdown engine's configured pipeline rather than calling only one layer directly. In particular, using `buildSanitizeSchema` without `escapeUnknownHtmlTags`, or using the pre-pass without `rehypeStripUnsafe`, removes a layer that protects against a different class of input.

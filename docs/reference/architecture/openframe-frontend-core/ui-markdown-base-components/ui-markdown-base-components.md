# Ui Markdown Base Components

The Ui Markdown Base Components module provides the shared React renderer map for Markdown content in OpenFrame. It is implemented by the `openframe-frontend-core` artifact and consumed by the frontend application's Markdown engine. The module establishes one consistent presentation and interaction layer for headings, links, images, code, lists, tables, blockquotes, and horizontal rules.

The module is intentionally a composition boundary rather than a complete Markdown parser. Parsing, sanitization, heading analysis, rich embeds, and text-size selection are supplied by neighboring parts of the Markdown system. This module turns parsed Markdown nodes into OpenFrame UI elements and exposes narrow extension points for application-specific navigation and link resolution.

## Module Responsibilities

The Ui Markdown Base Components module is responsible for:

- Building the default `react-markdown` component map through `buildBaseComponents`.
- Providing hook-free leaf renderers through `buildStandardLeafRenderers` so rich compositions can delegate standard behavior safely.
- Applying shared typography and ODS design-token classes to Markdown output.
- Assigning stable heading IDs while preserving authored IDs and supporting optional H1 demotion.
- Resolving internal document links, in-page anchors, external links, and known broken links.
- Rendering authenticated inline images and blocked external-media notices.
- Rendering Mermaid code fences through the shared Mermaid component.
- Preserving ordered-list continuation numbers when Markdown is rendered in pieces.
- Providing responsive, clipped table presentation with consistent cell borders.

It does not own Markdown parsing, unsafe-HTML sanitization, rich shortcode expansion, streaming block splitting, or document-specific navigation state.

## Package And Source Location

| Item | Value |
| --- | --- |
| Owning artifact | `@flamingo-stack/openframe-frontend-core` |
| Consumed version | `0.0.977` preview package |
| Source repository | [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib) |
| Source file | [base-components.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/markdown/base-components.tsx) |
| Local consumer | `apps/web` in OpenFrame OSS Frontend |
| Rendering foundation | `react-markdown` component map |

The source file is part of the upstream library, so changes to this module are delivered to the frontend through the pinned library dependency rather than being implemented locally in the application.

## Architecture Overview

The module sits between parsed Markdown nodes and the rendered OpenFrame UI. Its base map supplies default behavior, while rich Markdown compositions can override selected nodes and delegate all remaining leaf behavior to the standard renderer set.

```mermaid
flowchart LR
    Source["Markdown Source"] --> Pipeline["Markdown Processing Pipeline"]
    Pipeline --> Nodes["Parsed Markdown Nodes"]
    Nodes --> Base["buildBaseComponents"]
    Base --> Standard["Standard Leaf Renderers"]
    Base --> Interactions["Heading And Link Interactions"]
    Base --> Media["Authenticated Media Rendering"]
    Base --> Output["OpenFrame UI Output"]
    Rich["Rich Markdown Composition"] --> Standard
    Rich --> Base
```

### Composition Boundaries

`buildBaseComponents` creates the complete default `Components` map. A rich composition may replace a narrow renderer, such as a Mermaid fence, an embed container, or a shortcode-generated element. `buildStandardLeafRenderers` exists specifically to prevent those compositions from copying standard code, blockquote, and `div` behavior.

The standard leaf renderers must remain hook-free. Rich compositions call them as ordinary functions, not as React components. Hook-dependent behavior, including heading ID context lookups and authenticated image resolution, remains in renderers created by `buildBaseComponents`.

```mermaid
flowchart TD
    Options["Build Options"] --> BaseFactory["buildBaseComponents"]
    BaseFactory --> Map["Default Components Map"]
    LeafFactory["buildStandardLeafRenderers"] --> Leaves["Code, Blockquote, Div"]
    Leaves --> Map
    Override["Rich Composition Override"] --> Leaves
    Override --> Map
    Map --> ReactMarkdown["react-markdown Renderer"]
```

## Public API

### `buildBaseComponents`

`buildBaseComponents` accepts `BuildBaseComponentsOptions` and returns a `react-markdown` `Components` map. It is the primary entry point for a Markdown renderer that wants the standard OpenFrame presentation.

| Option | Type | Purpose |
| --- | --- | --- |
| `textSizes` | `Record<TextSizeElement, string>` | Supplies classes for code, blockquote, headings, paragraphs, list items, and table cells. |
| `demoteMarkdownH1ToH2` | `boolean` | Renders authored Markdown H1 nodes as H2 elements when the surrounding page already owns the H1. |
| `brokenLinks` | `readonly string[]` | Identifies links that should render as visibly unavailable instead of navigable. |
| `currentPath` | `string` | Establishes the current document path for internal-document-link detection. |
| `onInternalLinkClick` | `(path, options?) => void` | Handles application navigation after an internal link is resolved. |
| `onResolveLink` | `(href, currentPath) => Promise<ResolveLinkResult>` | Resolves document-relative links, including folder expansion and not-found outcomes. |

The last three options are optional. Without `currentPath` and `onInternalLinkClick`, relative links use the ordinary link path. Without `onResolveLink`, an internal click is sent directly to `onInternalLinkClick`.

### `buildStandardLeafRenderers`

`buildStandardLeafRenderers` accepts the text-size configuration and returns `StandardLeafRenderers`:

- `code`: Handles Mermaid fences, highlighted code blocks, and inline code.
- `blockquote`: Applies the accent border, surface background, spacing, and blockquote typography.
- `div`: Passes through attributes and children while deliberately dropping the parsed `node` object before DOM output.

These functions are a stable delegation contract for rich compositions. They must remain hook-free because they may be called directly from another renderer.

### `hasRenderableSrc`

`hasRenderableSrc` is the shared image-source guard. It returns `true` only for a string containing at least one non-whitespace character. The same rule is used to prevent empty Markdown image sources from producing empty image UI.

### `MdRenderProps`

`MdRenderProps<Tag>` combines the intrinsic React props for the requested HTML tag with `react-markdown`'s `ExtraProps`. It keeps every renderer assignable to the `Components` map while making the parsed node available where needed.

### Shared Constants

The module exports shared presentation constants for Markdown layout:

- `MARKDOWN_H1_CLASS`: Page-title spacing, font, weight, and primary text color.
- `MARKDOWN_H2_CLASS`: Section-heading spacing, bottom border, padding, font, and primary text color.
- `MARKDOWN_PARAGRAPH_CLASS`: Paragraph spacing, relaxed line height, and primary text color.

## Rendering Behavior

### Code And Mermaid

The `code` renderer distinguishes inline code from fenced code by checking for a `language-*` class. This matches the `react-markdown` v9 contract, where the former `inline` prop is no longer used.

- Mermaid fences are sent to `MermaidDiagram` after the trailing newline is removed.
- Other language fences receive a bordered card, a language header, horizontal scrolling, `hljs`, and the configured code text size.
- Inline code receives a compact bordered surface and the monospace font token.

The fenced-code branch uses the language captured by `language-(\\w+)`; a missing language label falls back to `code` in the visible header.

### Headings And IDs

Heading renderers are created for H1 through H6. Each renderer:

1. Reads a precomputed heading mapping through `useHeadingId`.
2. Preserves a non-empty authored `id` when one exists.
3. Uses the mapped ID when available.
4. Generates a deduplicated fallback from heading text when the source scan cannot identify the node.
5. Optionally changes an H1 element to H2 when `demoteMarkdownH1ToH2` is enabled.

Authored IDs take precedence so existing deep links remain valid. The heading implementation does not maintain a render-order counter; ID assignment is based on the processed source and context.

```mermaid
flowchart TD
    Heading["Heading Node"] --> Authored{"Authored ID?"}
    Authored -->|"yes"| Keep["Keep Authored ID"]
    Authored -->|"no"| Mapped{"Mapped Source ID?"}
    Mapped -->|"yes"| UseMap["Use Mapped ID"]
    Mapped -->|"no"| Fallback["Slugify And Deduplicate"]
    Keep --> Tag{"Demote H1?"}
    UseMap --> Tag
    Fallback --> Tag
    Tag -->|"yes"| H2["Render H2"]
    Tag -->|"no"| Original["Render Original Heading"]
```

### Links

The link renderer supports four paths:

1. **Known broken links** render as non-interactive text with a `[BROKEN]` marker.
2. **Internal document links** are rendered as keyboard-accessible clickable spans when an internal click handler is supplied. The optional resolver can expand folders, ignore not-found results, or return a resolved document path.
3. **In-page anchors** use the shared hash-target resolver and same-page navigation helper. This accounts for heading-slug differences and offsets the destination below the sticky hub header.
4. **Other links** use the shared `Link` shim. HTTP links open in a new tab, and `renderedLinkRel` preserves permitted authored SEO tokens while adding safe new-tab relationship tokens.

Internal links respond to Enter and Space, stop event propagation, and avoid navigation to an absent `resolvedPath`. Modifier clicks on in-page anchors retain native browser behavior.

```mermaid
flowchart TD
    LinkNode["Markdown Link"] --> Broken{"Known Broken?"}
    Broken -->|"yes"| BrokenView["Unavailable Label"]
    Broken -->|"no"| Relative{"Relative Document Link?"}
    Relative -->|"yes"| Resolver{"Resolver Provided?"}
    Resolver -->|"yes"| Resolve["Resolve Document Link"]
    Resolver -->|"no"| Direct["Navigate To Href"]
    Relative -->|"no"| Hash{"In-Page Anchor?"}
    Hash -->|"yes"| HashNav["Resolve Target And Offset Scroll"]
    Hash -->|"no"| External["Link Shim And Safe Rel"]
```

### Images And External Media

Content images use `MarkdownContentImage`, which combines the image shim with `useAuthedImageSrc` and the shared `IMAGE_SLOT.inline` sizing preset.

- Empty or whitespace-only sources render nothing.
- Authenticated images remain hidden until a drawable source is available.
- Images use a 400 by 400 intrinsic hint, `max-h-[400px]`, automatic width and height, containment, and rounded corners.
- During a loading scope, the image shim can draw a loading box without fetching the source.
- A sanitized external source moved to `data-blocked-src` renders `ExternalMediaNotice`; the blocked URL is not loaded.

This keeps the base renderer compatible with the sanitization layer: blocked media is represented as a notice rather than being passed to the browser.

### Lists

Unordered lists use disc markers, indentation, vertical spacing, and primary text color. Ordered lists use decimal markers and explicitly forward `start`. Forwarding `start` is important when streaming or card extraction renders a continuation beginning at a number other than one.

List items receive configured text sizing and relaxed line height. The renderer deliberately does not forward the parsed `node` object to the DOM.

### Tables

Tables are wrapped in one scrollable, bordered frame. The same element supplies horizontal overflow, clipping, rounded corners, and the outer background. The table itself uses a responsive fixed layout that changes to automatic layout at the medium breakpoint.

- Headers use the surface background and accent text.
- Header and data cells wrap long content and use responsive horizontal padding.
- Cell borders separate columns and rows while removing the final right border.
- The final data row removes its bottom border to avoid a doubled frame edge.

The renderer intentionally returns a wrapper `div` for `table`, which makes rounded clipping apply to cell borders as well as the outer frame.

### Blockquotes, Paragraphs, And Rules

Blockquotes use an accent left border, a tinted surface, rounded right corners, generous vertical spacing, and secondary text. Paragraphs use relaxed line height and configured text sizing. Horizontal rules use a thin ODS border with large vertical spacing.

## End-To-End Rendering Flow

```mermaid
sequenceDiagram
    participant App as "Frontend App"
    participant Engine as "Markdown Engine"
    participant Base as "Ui Markdown Base Components"
    participant Resolver as "Link Resolver"
    participant Asset as "Authenticated Asset Source"
    participant UI as "Rendered UI"
    App->>Engine: Provide Markdown and render options
    Engine->>Base: Build component map
    Engine->>Base: Render parsed nodes
    Base->>Resolver: Resolve internal link when clicked
    Resolver-->>Base: Resolved path or navigation outcome
    Base->>Asset: Resolve image source when needed
    Asset-->>Base: Drawable source or no source
    Base-->>UI: Render headings, content, media, and controls
```

## Dependency Relationships

The module depends on shared library services rather than implementing those concerns locally:

| Dependency | Role in this module |
| --- | --- |
| `react-markdown` types and component contract | Defines parsed-node renderer props and the returned `Components` map. |
| Next image shim | Displays authenticated or loading image surfaces. |
| Next link shim | Provides standard link rendering. |
| Authenticated-image hook | Determines whether an inline image has a drawable source. |
| Heading ID utilities | Extract text, use source-derived IDs, and generate deduplicated fallback IDs. |
| Hash-navigation utilities | Resolve in-page targets and account for the sticky header offset. |
| Markdown-link utilities | Derive safe rendered relationship tokens. |
| Loading scope | Allows image placeholders to render without fetching media. |
| External media notice | Communicates that sanitized remote media was blocked. |
| Mermaid diagram renderer | Displays Mermaid code fences. |
| Image-size styles | Supplies the inline image slot sizing preset. |
| Document-source types | Defines link-resolution outcomes. |

The module is part of the `openframe-frontend-core` upstream library consumed by OpenFrame OSS Frontend. The frontend also consumes `async_nats` from the NATS Rust Client, but that runtime dependency is not part of this Markdown rendering path.

## Extension Guidance

When adding a renderer or changing an existing one:

- Keep the base map as the single source of truth for shared Markdown presentation.
- Add narrow rich behavior as an override and delegate ordinary cases to `buildStandardLeafRenderers`.
- Do not introduce hooks into the standard leaf renderer functions.
- Drop `node` before spreading props onto DOM elements.
- Preserve authored heading IDs and link relationship semantics.
- Keep external-media blocking visible and ensure blocked URLs are never loaded.
- Preserve ordered-list `start` values for streaming and split-document rendering.
- Use ODS tokens and the existing text-size configuration instead of duplicating typography choices.
- Update the upstream library source and its pinned package version when behavior changes are intended for this application.

## Operational Invariants

The following invariants are central to the module's behavior:

1. A renderer must not emit an empty image box for an empty source.
2. A blocked external image must become a notice, not a network request.
3. An authored heading ID must never be replaced by a generated slug.
4. A heading fallback must be deterministic and deduplicated.
5. A known broken link must not remain interactive.
6. In-page navigation must preserve modifier-click behavior and sticky-header spacing.
7. Rich compositions must be able to reuse standard leaf renderers without violating React's Rules of Hooks.
8. Ordered-list continuation numbering must survive partial rendering.
9. Parsed `node` metadata must not leak into DOM attributes.
10. Code blocks, tables, and blockquotes must retain the shared visual language across content surfaces.

## Testing Considerations

Tests and manual verification should cover:

- Inline code, language-fenced code, and Mermaid fences.
- H1 demotion, authored IDs, duplicate headings, and fallback heading IDs.
- Internal links with and without a resolver, folder expansion results, and not-found results.
- In-page anchors with emoji or otherwise normalized heading slugs.
- HTTP links, authored `rel` values, modifier clicks, and broken-link markers.
- Empty image sources, authenticated images, loading-scope placeholders, and blocked external media.
- Ordered lists that begin at values greater than one.
- Wide tables, final-row borders, and rounded clipping at both desktop and mobile widths.
- Direct delegation from rich compositions to hook-free standard leaf renderers.

## Summary

Ui Markdown Base Components is the shared rendering contract for Markdown in OpenFrame. It unifies visual presentation, safe navigation, authenticated media handling, heading identity, and composition behavior in one upstream implementation. Higher-level Markdown engines and rich renderers can therefore focus on parsing, sanitization, streaming, and embeds without reimplementing the fundamentals of Markdown presentation.

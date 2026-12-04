# Ui Markdown Rich Embed Overrides

The Ui Markdown Rich Embed Overrides module is the rich-composition adapter for Markdown content that contains external media, social posts, link previews, and publisher-injected embed markup. It extends the shared Markdown renderer with embed-aware handlers while preserving the standard Markdown behavior for content that is not an embed.

The module is implemented by `buildRichEmbedOverrides` and its option contract, `BuildRichEmbedOverridesOptions`, in the OpenFrame Frontend Core library. The application consumes that library through the `@flamingo-stack/openframe-frontend-core` artifact.

Source: [OpenFrame Frontend Core `embed-overrides.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/markdown/rich/embed-overrides.tsx)

## Purpose And Scope

The module provides the rich renderer's component overrides for the following Markdown or HTML forms:

- Fenced embed blocks such as `youtube-embed`, `reddit-embed`, and `link-preview`.
- Shortcode-expanded `div` elements carrying embed payloads in `data-*` attributes.
- Pasted Reddit and Twitter or X blockquote markup.
- Markdown images, with empty-source protection.
- Raw YouTube iframes, converted to the shared click-to-play video facade.
- Other raw iframes, rendered lazily near the viewport.
- Raw video elements, routed through the shared video implementation.

It does not replace the general Markdown renderer. Unknown code fences, ordinary `div` elements, ordinary blockquotes, and other standard leaf nodes delegate to the base renderer. This keeps the rich composition aligned with the standard Markdown composition.

## Position In The Rendering Architecture

Ui Markdown Rich Embed Overrides is a composition-layer module rather than an independent renderer. A rich Markdown renderer supplies the options, calls `buildRichEmbedOverrides`, and spreads the returned map after the base component map. Because the overrides are assembled separately, embed-specific imports stay out of the smaller engine and simple compositions.

```mermaid
flowchart LR
    Content["Stored Markdown Or HTML"] --> Pipeline["Rich Markdown Pipeline"]
    Pipeline --> Base["Standard Leaf Renderers"]
    Pipeline --> Overrides["Ui Markdown Rich Embed Overrides"]
    Overrides --> EmbedComponents["Embed And Media Components"]
    Base --> Rendered["Rendered Rich Content"]
    EmbedComponents --> Rendered
    Overrides -.-> Runtime["Rich Markdown Runtime"]
```

The separation has two architectural effects:

1. **Behavioral reuse:** fall-through cases use `buildStandardLeafRenderers`, so headings, code, blockquotes, and ordinary elements retain the shared behavior.
2. **Bundle isolation:** embed components are imported only by the rich composition, preventing the chat-oriented composition from acquiring embed code merely because a runtime variant exists.

## Core API

### `BuildRichEmbedOverridesOptions`

The option object contains the runtime configuration needed by the override builder.

| Option | Type | Purpose |
| --- | --- | --- |
| `ogApiBaseUrl` | `string` | Base URL used by Open Graph link previews. |
| `ogEndpointPath` | `string` | Endpoint path used to retrieve Open Graph metadata. |
| `textSizes` | `Record<TextSizeElement, string>` | Text-size configuration forwarded to the standard leaf renderer builder. |

### `buildRichEmbedOverrides`

```typescript
buildRichEmbedOverrides(options: BuildRichEmbedOverridesOptions): Partial<Components>
```

The function returns a partial `react-markdown` component map. The returned handlers are intended to be spread **last**, allowing rich embed behavior to take precedence over the base map while retaining base-renderer fallbacks.

## Component Responsibilities

The override map owns these Markdown element handlers:

| Element | Rich behavior | Fallback behavior |
| --- | --- | --- |
| `code` | Recognizes embed fence languages and renders the matching embed component. | Delegates unknown languages to `standard.code`. |
| `div` | Recognizes shortcode-expanded embed classes and validates payload attributes. | Delegates ordinary or incomplete elements to `standard.div`. |
| `blockquote` | Rehydrates pasted Reddit and Twitter or X markup by extracting the first matching link. | Delegates unrelated blockquotes to `standard.blockquote`. |
| `img` | Rejects empty sources and renders valid images through `MarkdownImage`. | No image is rendered when the source is unusable. |
| `iframe` | Converts YouTube sources to the shared video facade and lazy-loads other sources. | Empty sources render nothing. |
| `video` | Routes file playback through the shared `Video` implementation. | Empty sources render nothing. |

## Fence-Based Embeds

The `code` handler reads the `language-*` class from a fenced code block. Its payload is the fence contents with a trailing newline removed and surrounding whitespace trimmed.

| Fence language | Renderer | Configuration |
| --- | --- | --- |
| `youtube-embed` | `Video` | `kind="youtube"` |
| `reddit-embed` | `RedditEmbedClient` | The fence payload is the post URL. |
| `tweet-embed` | `TwitterEmbedClient` | The fence payload is the tweet URL. |
| `link-preview` | `OGLinkPreview` | Compact variant, no placeholder, configured Open Graph endpoint. |
| `figma-embed` | `FigmaEmbed` | Fixed height of `70vh`. |
| `linkedin-embed` | `LinkedInEmbedClient` | The fence payload is the post URL. |

All other fence languages, including Mermaid and syntax-highlighted code, are passed to the standard code renderer. This is important because the embed module recognizes only the fence names it owns and does not attempt to duplicate general code rendering.

```mermaid
flowchart TD
    Fence["Code Fence"] --> Language["Read language-* Class"]
    Language --> Decision{{"Known Embed Language?"}}
    Decision -->|"Yes"| Payload["Trim Fence Payload"]
    Payload --> Embed["Render Matching Embed"]
    Decision -->|"No"| Standard["Standard Code Renderer"]
```

## Shortcode-Expanded Divs

The shortcode processor emits `div` elements with a class and one or more `data-*` attributes. The handler checks both values before constructing an embed. This prevents a malformed shortcode from passing `undefined` to an embed component and leaving a broken player in the document.

| Class | Required payload | Renderer |
| --- | --- | --- |
| `youtube-embed` | `data-video-id` | `Video` with YouTube playback. |
| `reddit-embed` | `data-post-url` | `RedditEmbedClient`. |
| `tweet-embed` | `data-tweet-url` | `TwitterEmbedClient`. |
| `link-preview` | `data-url` | `OGLinkPreview` inside `OGLinkErrorBoundary`. |
| `figma-embed` | `data-figma-url` | `FigmaEmbed` at `70vh`. |
| `claude-embed` | `data-url` | `ClaudeEmbed`, with design or artifact kind. |
| `linkedin-embed` | `data-post-url` | `LinkedInEmbedClient`. |

### Link Preview Validation

Link previews receive more defensive handling than the other shortcode branches:

1. If `data-url` is absent, the handler logs a warning and renders `Invalid link`.
2. If the value is not accepted by the platform URL parser, the handler logs a warning and renders `Malformed URL: <url>`.
3. If the preview component throws while loading, `OGLinkErrorBoundary` renders `Link preview unavailable`.
4. Valid URLs are rendered with compact presentation and placeholder generation disabled.

Incomplete embed `div` elements other than link previews fall through to the standard `div` renderer. This preserves the surrounding content instead of creating a broken embed surface.

## Rehydrating Pasted Social Markup

Published content can contain platform-generated blockquotes instead of the shortcodes produced by the application. The `blockquote` override supports these forms:

- Reddit markup identified by a class containing `reddit-embed-bq`.
- Twitter markup identified by a class containing `twitter-tweet`.

The helper `findFirstLink` performs a depth-first traversal of the HAST element tree. It returns the first anchor whose `href` matches the platform pattern, together with its `rel` value. The `rel` value is normalized from either an array or string before it is passed to the embed client.

```mermaid
flowchart TD
    Blockquote["Pasted Blockquote"] --> Classify["Inspect Blockquote Classes"]
    Classify --> Reddit{{"Reddit Embed Class?"}}
    Reddit -->|"Yes"| RedditLink["Find First reddit.com Link"]
    RedditLink --> RedditEmbed["Render Reddit Embed Client"]
    Reddit -->|"No"| Twitter{{"Twitter Tweet Class?"}}
    Twitter -->|"Yes"| TweetLink["Find First twitter.com Or x.com Status Link"]
    TweetLink --> TweetEmbed["Render Twitter Embed Client"]
    Twitter -->|"No"| Plain["Standard Blockquote Renderer"]
```

If a matching class has no matching link, the blockquote is treated as ordinary content and is rendered by the standard blockquote handler.

## Images, Iframes, And Video

### Markdown Images

The `img` handler uses `hasRenderableSrc` as a shared empty-source guard. Valid sources are trimmed and passed to `MarkdownImage`, which is the rich image presentation boundary. Empty `![]()`-style input renders nothing rather than creating an invalid image request.

The implementation intentionally keeps image presentation in `MarkdownImage`. That component can apply the rich Markdown runtime's image behavior, including application-specific image transformation, without duplicating that policy here.

### Iframes

The `iframe` handler protects against empty sources and trims valid URLs. YouTube URLs are recognized with `extractYouTubeId` and are rendered through `Video` as YouTube content. This replaces a raw YouTube player with the shared click-to-play facade, avoiding immediate loading of the full YouTube player script.

Non-YouTube iframes remain available, but are rendered with `loading="lazy"`. Remaining iframe attributes are forwarded after the source is normalized.

```mermaid
flowchart LR
    Iframe["Raw Iframe"] --> Source["Check And Trim Source"]
    Source --> Empty{{"Renderable Source?"}}
    Empty -->|"No"| Nothing["Render Nothing"]
    Empty -->|"Yes"| Youtube{{"YouTube URL?"}}
    Youtube -->|"Yes"| Facade["Shared YouTube Video Facade"]
    Youtube -->|"No"| Lazy["Lazy-Loaded Iframe"]
```

### Raw Video Tags

Raw `video` tags from stored content are wrapped in an overflow-hidden container with a default aspect-video layout. Playback is delegated to `Video` with `kind="file"`, and a string poster is preserved when present. This makes raw file playback use the same video source of truth as other video surfaces, including HLS-capable playback behavior supplied by the shared video implementation.

## End-To-End Processing Flow

```mermaid
sequenceDiagram
    participant Author as Content Author
    participant Processor as Markdown And Shortcode Processor
    participant Renderer as Rich Markdown Renderer
    participant Overrides as Ui Markdown Rich Embed Overrides
    participant Client as Embed Or Media Client
    Author->>Processor: Provide Markdown Or Stored HTML
    Processor->>Renderer: Produce Markdown AST And Element Props
    Renderer->>Overrides: Resolve Element Handler
    Overrides->>Overrides: Validate Class, Language, And Payload
    alt Recognized Embed
        Overrides->>Client: Render Shared Embed Component
        Client-->>Renderer: Embed Surface
    else Ordinary Or Unknown Content
        Overrides->>Renderer: Delegate To Standard Renderer
        Renderer-->>Renderer: Render Shared Markdown Element
    end
    Renderer-->>Author: Display Rich Content
```

## Dependency Boundaries

The module assembles existing library components rather than implementing provider protocols itself.

| Dependency | Role in this module |
| --- | --- |
| `Video` and `extractYouTubeId` from the video feature set | Shared YouTube and file playback behavior. |
| `RedditEmbedClient` | Reddit post rendering. |
| `TwitterEmbedClient` | Twitter or X post rendering. |
| `LinkedInEmbedClient` | LinkedIn post rendering. |
| `OGLinkPreview` and `OGLinkErrorBoundary` | Open Graph metadata presentation and failure isolation. |
| `FigmaEmbed` | Figma document presentation. |
| `ClaudeEmbed` | Claude artifact and design presentation. |
| `MarkdownImage` | Rich Markdown image rendering and runtime image policy. |
| `buildStandardLeafRenderers` | Shared standard element behavior and fall-through rendering. |
| `hasRenderableSrc` | Consistent protection against empty media sources. |
| `TextSizeElement` | Type-safe text-size configuration for the standard renderer. |
| `ElementContent` and `Components` | HAST traversal and `react-markdown` component-map typing. |

The source implementations for these imported library components live in the OpenFrame Frontend Core library. This repository consumes the library artifact; it does not duplicate the provider-specific rendering logic.

## Security And Resilience Considerations

- Empty media sources are rejected for images, iframes, and video tags.
- YouTube iframe markup is converted to the controlled shared video facade rather than loading the provider player immediately.
- Non-YouTube iframes are lazy-loaded to reduce initial work and defer external content until needed.
- Link preview URL values are parsed before they are passed to the preview component.
- Link preview failures are isolated with `OGLinkErrorBoundary`, so one unavailable preview does not break the surrounding article.
- Pasted social markup is accepted only when its class and first matching provider URL agree.
- Ordinary Markdown always retains the standard renderer path instead of being forced through an embed component.

URL safety and HTML sanitization remain responsibilities of the surrounding Markdown pipeline and its configured sanitization layer. This module validates the inputs needed to select an embed and to avoid broken rendering; it is not a replacement for content sanitization.

## Bundle And Performance Behavior

The module is intentionally isolated from the Markdown engine and simple composition. The design avoids importing embed implementations into compositions that do not render rich embeds. Within the rich composition, it also reduces unnecessary work by:

- Using the shared YouTube facade for recognized YouTube iframes.
- Applying lazy loading to non-YouTube iframes.
- Rejecting empty media before mounting a child component.
- Disabling Open Graph placeholders for these compact inline previews.
- Reusing standard renderers rather than maintaining a second implementation for ordinary content.

## Maintenance Guidance

When adding a new embed type:

1. Add or reuse the provider component in the shared embed or feature layer.
2. Define the source syntax, class name, or payload attribute in the shortcode or content-processing layer.
3. Add the narrowest recognition branch to the appropriate handler in `buildRichEmbedOverrides`.
4. Validate the payload before rendering the child component.
5. Preserve the existing fall-through delegation for unknown or incomplete content.
6. Consider whether the new import belongs only in the rich composition to protect smaller bundles.
7. Add coverage for fence syntax, shortcode syntax, malformed payloads, and ordinary-content fallback.

When changing `findFirstLink`, preserve depth-first behavior and the normalization of `rel`, because published social markup can nest its anchor below several child elements.

## Operational Summary

Ui Markdown Rich Embed Overrides is the rich Markdown boundary between authored content and provider-specific UI. It recognizes a small, explicit set of embed forms, validates the minimum data required for each form, delegates playback and provider behavior to shared components, and falls back to the standard Markdown renderer whenever rich behavior is not applicable. This keeps content rendering resilient while making rich embeds consistent across OpenFrame surfaces.

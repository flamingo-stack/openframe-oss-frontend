# Ui Markdown Rich Markdown Renderer

The Ui Markdown Rich Markdown Renderer module is the rich-content composition used by OpenFrame web applications to render authored Markdown. It is implemented in the `@flamingo-stack/openframe-frontend-core` library and consumed by this repository's web application. The renderer combines the shared `MarkdownEngine` with runtime configuration, shortcode expansion, rich embeds, article typography, internal-link resolution, sanitization controls, and remote-media support.

The public implementation is maintained in [`rich-markdown-renderer.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/markdown/rich/rich-markdown-renderer.tsx).

## Purpose and Responsibilities

Ui Markdown Rich Markdown Renderer is the content-surface adapter for authored documents, blog-like content, and other rich Markdown. It intentionally owns composition rather than parsing or rendering every Markdown element itself.

Its responsibilities are to:

- Provide `RichMarkdownRuntime` values for social proxies, Open Graph scraping, and image transformation.
- Preprocess shortcodes and standalone URLs before Markdown parsing.
- Configure the shared `MarkdownEngine` with the `article` text preset.
- Install rich embed overrides for video, social posts, link previews, Figma, Claude, LinkedIn, images, iframes, and authored video.
- Resolve internal links through a fetch-based endpoint.
- Narrow untrusted link-resolution responses before they reach navigation logic.
- Allow the authored-content media tags `video`, `source`, and `iframe`.
- Permit remote media for authored content while retaining the engine's sanitization pipeline.
- Preserve skeleton rendering and shared heading, table, list, link, and accessibility behavior.

The module does not stream authored content. Streaming is deliberately excluded from the engine properties it accepts.

## Architecture Overview

```mermaid
flowchart TD
    Caller["Web application caller"] --> Renderer["RichMarkdownRenderer"]
    Renderer --> Runtime["RichMarkdownRuntimeProvider"]
    Renderer --> Inner["RichMarkdownInner"]
    Inner --> RuntimeRead["Runtime configuration"]
    Inner --> Shortcodes["processShortcodes"]
    Inner --> Overrides["buildRichEmbedOverrides"]
    Inner --> Resolver["Internal link resolver"]
    Inner --> Engine["MarkdownEngine"]
    Engine --> Sanitize["Sanitization and safe HTML"]
    Engine --> Base["Shared Markdown components"]
    Engine --> Rich["Rich embed component overrides"]
```

The outer component establishes runtime values and supplies defaults. The inner component derives runtime-dependent values and owns the fixed rich-rendering policy. `MarkdownEngine` remains the single parsing and rendering pipeline, which prevents rich content from drifting away from the simpler Markdown composition.

## Component Composition

### RichMarkdownRenderer

`RichMarkdownRenderer` is the memoized public export. It accepts the public rich-rendering props plus optional runtime overrides. It provides defaults for:

- `resolveSource`: `openframe-docs`
- `resolveLinkEndpointUrl`: `/api/docs/resolve-link`
- `brokenLinks`: `NO_BROKEN_LINKS`
- `demoteMarkdownH1ToH2`: `false`
- `className`: an empty string when omitted

The component passes runtime values to `RichMarkdownRuntimeProvider`, then renders `RichMarkdownInner`. This keeps runtime concerns at the boundary and prevents provider-only properties from being forwarded to the Markdown engine.

### RichMarkdownInner

`RichMarkdownInner` reads `ogScraperUrl` from the runtime and derives the Open Graph API base and endpoint path. Full URLs are split into a protocol-and-host base plus pathname. Path-only values are retained as the endpoint path with an empty base. This supports both same-origin and cross-origin Open Graph services.

The inner component also creates memoized values for:

- The link-resolution callback.
- The `article` text-size configuration.
- The rich embed component map.

These values are passed to `MarkdownEngine`, avoiding unnecessary reconstruction when unrelated props remain unchanged.

### RichMarkdownRuntimeProvider

The runtime provider merges explicitly supplied values with an outer runtime context. The runtime contract contains:

- `redditProxyUrl` for Reddit rendering.
- `twitterProxyUrl` for X or Twitter rendering.
- `ogScraperUrl` for Open Graph previews.
- `transformImageSrc` for optional image rewriting, such as hub-side Supabase optimization.

Each nested provider can override only the values it needs; unspecified values inherit from the outer provider.

## Rendering Pipeline

```mermaid
flowchart LR
    Source["Authored Markdown"] --> Preprocess["Shortcode and URL preprocessing"]
    Preprocess --> Parse["MarkdownEngine parsing"]
    Parse --> Raw["Raw HTML handling"]
    Raw --> Sanitize["Sanitize and strip unsafe content"]
    Sanitize --> Components["Base components and rich overrides"]
    Components --> Output["Article content and embeds"]
```

The effective order is:

1. The caller supplies Markdown and optional rendering state.
2. `processShortcodes` expands recognized shortcode forms and selected standalone URLs into stable embed markup.
3. The engine parses Markdown, raw HTML, and supported Markdown extensions.
4. The sanitization stack applies the effective tag and attribute policy. The rich composition adds `video`, `source`, and `iframe` to the allowed tag set.
5. The engine selects shared base renderers or rich overrides for each element.
6. The result is displayed using article typography, media components, navigation behavior, and loading states.

## RichMarkdownRendererProps

`RichMarkdownRendererProps` extends the shared Markdown engine properties, excluding properties that this composition owns, and partially accepts `RichMarkdownRuntime`.

| Property | Purpose |
| --- | --- |
| `content` | Markdown source to render. |
| `className` | Additional class name for the rendered content surface. |
| `sectionIds` | Section metadata used by the shared engine and navigation integrations. |
| `onInternalLinkClick` | Application callback for resolved internal document navigation. |
| `brokenLinks` | Hrefs that should be displayed as broken rather than navigated. Defaults to `NO_BROKEN_LINKS`. |
| `currentPath` | Current document path used for internal-link classification and resolution. |
| `resolveSource` | Document-source registry identifier sent to the resolver. Defaults to `openframe-docs`. |
| `resolveLinkEndpointUrl` | Endpoint used to resolve internal links. Defaults to `/api/docs/resolve-link`. |
| `demoteMarkdownH1ToH2` | Renders Markdown level-one headings as level-two headings when the host page already owns its main heading. |
| `skeletonSections` | Optional section count for the loading skeleton. |
| `skeletonLines` | Optional line configuration for the loading skeleton. |
| `skeletonTitle` | Optional title configuration for the loading skeleton. |
| `redditProxyUrl` | Runtime override for Reddit proxy requests. |
| `twitterProxyUrl` | Runtime override for Twitter or X proxy requests. |
| `ogScraperUrl` | Runtime override for Open Graph scraping. |
| `transformImageSrc` | Runtime image transformation function. Returning `null` preserves the original source. |

The renderer does not expose the following engine controls because it owns them: `extraAllowedHtmlTags`, `allowRemoteMedia`, `preprocessContent`, `componentOverrides`, `textSize`, `onResolveLink`, `additionalRemarkPlugins`, and `streaming`.

## Internal Link Resolution

Internal document links are resolved through a single callback seam on `MarkdownEngine`. For each link, the renderer sends a `POST` request containing:

```typescript
{
  link: href,
  currentPath: path,
  source: resolveSource,
}
```

The response is passed through `toResolveLinkResult` before it is used. Only object responses are accepted, and known fields are retained only when they are strings. Invalid response bodies degrade to `{ success: false }`, which leaves the link alone rather than trusting arbitrary endpoint data.

The shared link renderer handles the result as follows:

- A successful result with `resolvedPath` navigates through `onInternalLinkClick`.
- A `folder-no-readme` result with `action: expand_folder` expands the folder only when a valid `resolvedPath` is present.
- A `not-found` result does not navigate.
- Resolver failures are logged and do not crash the content surface.
- When no resolver callback is available, the original internal href is sent to the navigation callback.

```mermaid
sequenceDiagram
    participant User as User
    participant Renderer as Rich renderer
    participant Engine as Markdown engine
    participant API as Link resolver endpoint
    participant App as Host navigation
    User->>Renderer: Select internal Markdown link
    Renderer->>Engine: Render shared link component
    Engine->>API: POST link, currentPath, source
    API-->>Engine: Candidate resolution result
    Engine->>Engine: Narrow response fields
    alt resolved document
        Engine->>App: Navigate to resolvedPath
    else folder without README
        Engine->>App: Expand folder when resolvedPath exists
    else not found or invalid
        Engine-->>User: Leave link unchanged
    end
```

## Shortcodes and Automatic Embeds

`processShortcodes` converts supported authored syntax into markup consumed by the rich embed override map. Attribute values are escaped before insertion into generated `data-*` attributes, protecting the raw-HTML parsing boundary.

Recognized explicit forms include:

- YouTube shortcodes and GitHub-compatible YouTube thumbnail links.
- Reddit post shortcodes.
- Twitter or X status shortcodes.
- Figma file-key and URL shortcodes.
- Claude artifact and design shortcodes.
- LinkedIn post shortcodes.
- Open Graph link-preview shortcodes.

The preprocessor also detects standalone URLs. It protects fenced code, inline code, Markdown links, and table rows while doing so, then restores those values after detection. This prevents example URLs and URLs already owned by Markdown syntax from becoming unintended embeds.

Pasted social embed scripts are removed from prose before rendering. Scripts inside code fences remain untouched as code examples, and unsafe executable content is still handled by sanitization.

## Embed Overrides

`buildRichEmbedOverrides` owns rich cases and delegates ordinary Markdown elements to the standard renderer. This keeps base typography and behavior consistent with the simple Markdown composition.

| Input | Rich behavior |
| --- | --- |
| `youtube-embed` fence or shortcode div | Renders through the shared video component. |
| `reddit-embed` fence or shortcode div | Renders through the Reddit embed client. |
| `tweet-embed` fence or shortcode div | Renders through the Twitter or X embed client. |
| `link-preview` fence or shortcode div | Renders a compact Open Graph preview with the configured scraper endpoint. |
| `figma-embed` fence or shortcode div | Renders a Figma embed. |
| `linkedin-embed` fence or shortcode div | Renders a LinkedIn embed client. |
| `claude-embed` shortcode div | Renders a Claude artifact or design embed with an optional title. |
| Reddit or Twitter blockquote | Extracts the first matching post URL and rehydrates the native embed client. |
| Markdown image | Uses the rich Markdown image component and runtime image transformation. |
| YouTube iframe | Becomes the shared click-to-play video facade. |
| Other iframe | Loads lazily after source validation. |
| Authored video | Routes through the shared video component so HLS and playback behavior are consistent. |

Missing payload attributes do not create broken embeds. The override falls through to ordinary markup or displays a controlled invalid-preview state, preserving surrounding content.

## Typography and Base Rendering

The renderer fixes the engine text preset to `article`. Shared base components provide the following behavior:

- Heading classes and deterministic heading IDs.
- Optional level-one heading demotion.
- Internal, external, and in-page anchor behavior.
- Broken-link presentation.
- Image fallback or external-media notices where applicable.
- Ordered and unordered list styling, including preservation of ordered-list starting numbers.
- Scrollable, bordered tables with accessible text wrapping.
- Styled blockquotes, code, paragraphs, and horizontal rules.

Heading IDs prefer an authored `id`, then a source-derived mapping, then a deduplicated fallback. This preserves explicit deep links while allowing generated document navigation.

## Security and Media Boundaries

Authored rich content is untrusted input. The renderer relies on the shared sanitize stack and adds only the tags required for its documented content model. The rich allowlist is:

- `video`
- `source`
- `iframe`

Remote media is enabled because authored posts may contain CDN images and pasted embeds. Enabling remote media does not bypass sanitization. Unsafe URLs or unsupported content are either blocked, transformed into a notice, or rendered through a controlled component.

The link resolver is treated as an untrusted wire boundary. JSON responses are narrowed before navigation decisions are made. Embed payloads are attribute-escaped before raw HTML parsing. YouTube iframes are converted to a facade, avoiding unnecessary third-party player script loading until the user interacts.

## Loading and Memoization

`MarkdownEngine` switches to a skeleton when it is in a loading scope without content or when its loading flag is set. The rich renderer forwards skeleton configuration without changing the shared loading contract.

Memoization is used at several levels:

- The public renderer is exported through `memo`.
- The engine is itself memoized.
- The Open Graph URL split is memoized by `ogScraperUrl`.
- The article text-size configuration is created once.
- Embed overrides are recreated only when Open Graph configuration or text sizes change.
- The link resolver callback changes only when its endpoint or source changes.

This arrangement is especially useful for long documents containing many links, tables, and embeds.

## Integration Flow

```mermaid
flowchart TD
    Content["Published or authored Markdown"] --> Renderer["Ui Markdown Rich Markdown Renderer"]
    Runtime["Runtime proxy and image settings"] --> Renderer
    Renderer --> Resolver["Document link resolver"]
    Renderer --> Media["Video, social, Figma, Claude, and OG services"]
    Renderer --> AppSurface["Article content surface"]
    Resolver --> AppSurface
    Media --> AppSurface
```

The module is a presentation boundary. It does not fetch document content itself, own application routing, or define the underlying embed services. Callers provide content and navigation callbacks; the renderer composes the shared library primitives into a consistent rich document surface.

## Operational Considerations

When changing this module or its supporting rich Markdown primitives:

1. Preserve the public `RichMarkdownRendererProps` shape unless a coordinated migration is intended.
2. Keep owned engine properties excluded from the public pass-through type.
3. Treat resolver responses and shortcode payloads as untrusted input.
4. Add embed branches only when both explicit shortcode output and pre-existing authored markup are considered.
5. Keep ordinary Markdown rendering delegated to the shared base components.
6. Verify that remote media remains controlled by the sanitizer and does not silently broaden the tag or URL policy.
7. Preserve code-block, inline-code, Markdown-link, and table-row protection in URL preprocessing.
8. Use the shared video and embed components rather than adding surface-specific players.

## Source and Dependency Context

The implementation documented here is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. The frontend repository publishes the `openframe_console` Cargo artifact and consumes the frontend core package at the pinned package-preview URL recorded in the repository ecosystem metadata. The renderer itself is TypeScript and React code in the upstream library; this repository runs it through its web application rather than defining a second local implementation.

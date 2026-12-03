# Embeds

The Embeds module provides the reusable presentation and runtime primitives used to render external documents, social posts, images, downloadable files, and rich link previews inside OpenFrame content. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/embeds/index.ts) and is consumed by the repository's web application through the pinned frontend-core dependency.

The module is intentionally split between two kinds of surfaces:

- **Viewer embeds** wrap interactive third-party or document content in a consistent header, loading state, empty state, action row, and optional fullscreen frame.
- **Rich content embeds** render social posts, Open Graph cards, markdown images, and direct-download cards with provider-aware fetching, fallbacks, and responsive layouts.

## Architecture Overview

```mermaid
flowchart TD
    Runtime["Rich Markdown Runtime"] --> Social["Social Embed Clients"]
    Runtime --> LinkPreview["Open Graph Link Preview"]
    Runtime --> MarkdownImage["Markdown Image"]
    ViewerShell["Embed Viewer Frame"] --> Iframe["Embed Iframe"]
    ViewerShell --> Loading["Loading and Empty States"]
    Figma["Figma Embed"] --> ViewerShell
    Claude["Claude Embed"] --> ViewerShell
    Sheets["Google Sheets Viewer"] --> ViewerShell
    PDF["PDF Viewer"] --> ViewerShell
    Social --> Containers["Provider Containers"]
    LinkPreview --> Containers
    Containers --> CardSurface["Responsive Card Surface"]
    Iframe --> External["External or Mirrored Content"]
```

The shared shell is the primary architectural boundary. Figma, Claude, Google Sheets, and PDF viewers supply provider-specific URLs, icons, actions, and security options; `EmbedViewerFrame` owns the common frame behavior; and `EmbedIframe` owns iframe lifecycle and loading behavior.

## Component Inventory

| Area | Components | Responsibility |
| --- | --- | --- |
| Viewer shell | `EmbedViewerFrame`, `EmbedViewerFrameProps` | Shared header, action slots, loading form, empty state, and fullscreen behavior. |
| Iframe lifecycle | `EmbedIframe`, `EmbedIframeProps`, `EmbedLoadingSkeleton` | Source remounting, load tracking, cleanup, sizing, sandboxing, and skeleton display. |
| Viewer integrations | `FigmaEmbed`, `ClaudeEmbed`, `GoogleSheetsViewer`, `PdfViewer` | Provider-specific URL conversion, labels, actions, and embed policy. |
| Card layout | `EmbedContainer`, `EMBED_SIZES`, provider containers | Consistent borders, spacing, width limits, and hover treatment for social cards. |
| Social clients | `TwitterEmbedClient`, `RedditEmbedClient`, `LinkedInEmbedClient` | Provider data retrieval, validation, loading states, media rendering, and external fallbacks. |
| Rich content | `OGLinkPreview`, `MarkdownImage` | Open Graph cards and aspect-preserving markdown images. |
| Download surface | `FileDownloadCard` | Metadata and optional download action for generic files. |
| Runtime configuration | `RichMarkdownRuntimeProvider`, `useRichMarkdownRuntime` | Proxy endpoints and image transformation settings for markdown satellites. |

## Viewer Embed Flow

```mermaid
sequenceDiagram
    participant Caller as "Caller"
    participant Viewer as "Provider Viewer"
    participant Shell as "Embed Viewer Frame"
    participant Frame as "Embed Iframe"
    participant Source as "External Source"

    Caller->>Viewer: Provide URL and display options
    Viewer->>Viewer: Convert or validate provider URL
    Viewer->>Shell: Provide title, actions, source, and policy
    Shell->>Frame: Mount source with loading state
    Frame->>Source: Request embedded document
    Source-->>Frame: Load or fail
    Frame-->>Shell: Report loaded state
    Shell-->>Caller: Render interactive viewer or empty state
```

### Embed Viewer Frame

`EmbedViewerFrame` is the common shell for interactive document viewers. Its header combines a caller-provided icon and title with an optional action slot. The `titleVariant` option preserves the visual differences between compact Figma-style headings and the larger document headings used by Sheets and PDF.

The shell supports three body states:

1. **Loading**: the loading scope or explicit `loading` prop replaces the complete frame with title, action, and iframe skeletons.
2. **Resolving**: the title remains visible while the body displays a skeleton. Claude uses this state while checking whether a self-hosted mirror exists.
3. **Ready or unavailable**: a source mounts through `EmbedIframe`; without a source, the shell renders a fixed-height empty state when configured.

When `fullscreenControl` is enabled, the shell fullscreen target is the complete viewer frame rather than only the iframe. `FullscreenSwitchController` synchronizes browser fullscreen events, escape-key exits, and button state.

### Embed Iframe

`EmbedIframe` provides the low-level iframe contract used by the viewer shell. It uses `key={src}` so a source change fully remounts the document, tracks the loaded source rather than a generic loaded flag, and resets an iframe to `about:blank` during cleanup where the browser permits it. These behaviors prevent stale content and reduce retained embedded-document resources.

The component accepts provider-controlled `allow`, `referrerPolicy`, `loading`, `allowFullScreen`, and `sandbox` values. User-authored Claude content is sandboxed, while trusted provider viewers can use the broader frame contract required for clipboard and fullscreen behavior.

## Provider Viewers

### Figma Embed

`FigmaEmbed` accepts Figma design, file, prototype, board, and Slides URLs, or an already-resolved embed URL. It uses the shared URL converters to derive the canonical iframe and original-document URLs. For Slides, local state selects either:

- **Present**: Figma's presentation-oriented viewer.
- **Browse**: Figma's thumbnail and zoom-oriented viewer.

Changing the Slides view changes the iframe source, which causes `EmbedIframe` to remount cleanly. The caller can also choose the iframe height, loading strategy, and explicit loading state.

Source: [figma-embed.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/embeds/figma-embed.tsx)

### Claude Embed

`ClaudeEmbed` presents Claude artifacts and designs using the same viewer shell as Figma. It first calls `useClaudeMirrorSrc` to probe for a host-managed mirror. If a mirror is available, it is preferred; otherwise, the component falls back to the Claude `/embed` URL derived by `toClaudeEmbedUrl`.

The distinction matters for Claude Code artifacts and other content that Claude cannot expose through a browser-embeddable route. While mirror resolution is pending, the body remains a loading skeleton instead of briefly showing an unavailable state. The resulting frame allows clipboard access and fullscreen, but user-authored content is sandboxed and cannot navigate the top-level page.

The `Open in Claude` action always targets the caller's original URL, even when the displayed frame uses a mirror.

Source: [claude-embed.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/embeds/claude-embed.tsx)

### Google Sheets Viewer

`GoogleSheetsViewer` converts the supplied external URL into a Google Sheets embed URL and retains the original URL for the `Open in Google Sheets` action. It preserves a historical standalone empty state when no URL is configured, while loading scopes still render the shared loading form.

Source: [google-sheets-viewer.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/embeds/google-sheets-viewer.tsx)

### PDF Viewer

`PdfViewer` renders a PDF through the shared iframe shell and exposes Preview and Download actions. Each action can either invoke a caller callback or open the source directly. Its two-action loading form is configured through `loadingActionCount`, keeping the loading header faithful to the loaded action row.

Source: [pdf-viewer.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/embeds/pdf-viewer.tsx)

## Social Embed Surfaces

`EmbedContainer` centralizes provider card styling and width constraints:

| Provider | Width class | Intended shape |
| --- | --- | --- |
| YouTube | `max-w-3xl` | Wide video content. |
| Twitter or X | `max-w-md` | Narrow, mobile-oriented post card. |
| Reddit | `max-w-xl` | Medium discussion and media card. |
| LinkedIn | `max-w-lg` | Fixed-height professional post card. |
| Link preview | `max-w-lg` | Balanced metadata card. |

`TwitterEmbedClient` and `RedditEmbedClient` use `socialCache.fetchWithHierarchy`, provider-specific proxy URLs, validation functions, and stale-response guards. This allows cached or proxied data to be reused while preventing an earlier request from painting over a newer URL.

Twitter data comes from an oEmbed response. The client parses the returned blockquote into author, text, links, and a stable external-link fallback. Reddit data comes from the post's JSON listing and supports hosted video, galleries, preview images, direct image or video URLs, and selected Imgur URLs. Removed or deleted Reddit content does not produce media items.

`LinkedInEmbedClient` derives LinkedIn's official feed update embed URL from a post URL or URN. If an activity, share, or user-generated-post identifier cannot be derived, it renders a safe link card rather than mounting an iframe likely to be blocked by the provider.

## Open Graph Link Previews

`OGLinkPreview` renders a scraped or curated external-link card in `default`, `compact`, or `tile` form. The component accepts an embedder-configured API origin and endpoint path, so an embedded surface can request metadata from the host that owns the scraper rather than from the current document origin.

The normal data flow is:

```mermaid
flowchart LR
    Input["External URL"] --> Validate["Validate URL"]
    Validate -->|"public URL"| Fetch["Fetch OG metadata"]
    Validate -->|"invalid or private-range URL"| Plain["Plain external link"]
    Fetch --> Data["Normalize OGData"]
    Data --> Images["Choose image candidate"]
    Images --> Edge["Sample image edge color"]
    Edge --> Card["Render preview card"]
    Fetch -->|"error"| Curated["Use curated fallback"]
    Curated --> Card
```

Image precedence is deliberate: curated image, scraped `image`, scraped `originalImage`, then the runtime placeholder. Failed candidates are retired so the next candidate can take over. A small error boundary ensures a malformed third-party preview falls back without taking down the surrounding article.

The `tile` variant is prop-driven and does not scrape. The default and compact variants can paint curated content immediately while scraping refines the card, reducing layout movement in grids and press walls. Localhost and private-network URLs are not fetched for metadata and remain plain links.

## Markdown Images

`MarkdownImage` measures an image's aspect ratio with a small probe before rendering the display image. When the host supplies a transformer through `RichMarkdownRuntime`, the probe requests a small, aspect-preserving variant. The display image uses `object-contain`, matching width and height hints, and a maximum height of approximately 32 rem so tall screenshots remain readable without dominating an article.

The measured ratio is tagged with its source URL. If a component instance receives a new URL, the old ratio no longer matches and cannot size the new image. During probing or loading scopes, a neutral skeleton reserves layout space.

## File Download Cards

`FileDownloadCard` is the non-iframe surface for generic file documents. It displays a filename, MIME type, formatted size, and an optional Download File action. Missing `fileUrl` does not hide the metadata card; it only removes the action. The same layout is used for its loading skeleton, preserving dimensions while document metadata is being read.

## Rich Markdown Runtime

`RichMarkdownRuntimeProvider` supplies four runtime knobs to markdown satellite components:

- `redditProxyUrl` for Reddit retrieval.
- `twitterProxyUrl` for X or Twitter retrieval.
- `ogScraperUrl` for Open Graph metadata integration.
- `transformImageSrc` for host-specific markdown image transformation.

Values inherit from an outer provider and ultimately use hub-compatible defaults. The provider memoizes the resolved object so unrelated parent renders do not cause all social clients and image components to update. `useRichMarkdownRuntime` is safe outside a provider and returns the default runtime.

## Loading, Failure, and Security Behavior

- **Loading consistency**: viewer shells use `EmbedLoadingSkeleton`, while social and OG cards use skeletons that match their final geometry.
- **Stale-request protection**: social clients and OG previews identify the URL associated with a request before applying data.
- **Graceful degradation**: unavailable social posts, invalid LinkedIn identifiers, failed OG scrapes, and missing file URLs retain an actionable or informative fallback.
- **Iframe isolation**: provider-specific `sandbox` and `allow` attributes are passed explicitly. Claude's user-authored content omits top navigation and uses a constrained sandbox.
- **External navigation**: provider actions and social cards open their original source URL in a new tab, keeping the embedded frame from becoming the only access path.
- **Responsive layout**: container width, action rows, and card variants adapt to content width while preserving readable provider-specific proportions.

## Dependency and Ownership Notes

The Embeds module is implemented in the OpenFrame OSS Library and consumed at the pinned package version recorded for this application: `@flamingo-stack/openframe-frontend-core@0.0.977`. The application therefore owns integration configuration, runtime endpoint values, and caller-specific callbacks, while the library owns the shared rendering and lifecycle behavior.

For implementation details, consult the source files in the OpenFrame OSS Library:

- [embed-container.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/embeds/embed-container.tsx)
- [embed-iframe.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/embeds/embed-iframe.tsx)
- [embed-viewer-frame.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/embeds/embed-viewer-frame.tsx)
- [og-link-preview.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/embeds/og-link-preview.tsx)
- [rich-markdown-runtime.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/embeds/rich-markdown-runtime.tsx)

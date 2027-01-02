# Ticket Types Doc Navigation Context

## Overview

The Ticket Types Doc Navigation Context module is the documentation and embedded-document experience used by the OpenFrame web application. It is consumed from the `@flamingo-stack/openframe-frontend-core` artifact supplied by the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib). The module combines document-tree navigation, route synchronization, content loading, in-page section navigation, document-type rendering, and reusable rich embeds.

The current repository publishes the application artifact `openframe_console` and consumes the frontend library through the pinned package URL recorded in the repository ecosystem metadata. The source implementations described here remain in the library repository; this application runs them through its web app.

## Responsibilities

The module provides five related responsibilities:

- **Navigation registry:** connects document viewers to higher-level features such as search and assistant results without global events.
- **Document-tree state:** loads a document structure and document content, resolves folders and folder indexes, synchronizes browser history, and protects against stale responses.
- **Viewer composition:** presents a responsive sidebar, document body, search, loading states, error states, FAQ content, and a sticky section rail.
- **Document rendering:** maps markdown, PDF, Google Sheets, Figma, and generic files to renderers supplied by the host or by the library defaults.
- **Rich embeds:** provides common iframe shells, social cards, Open Graph previews, image handling, and safe external-content fallbacks.

## Architecture Overview

```mermaid
flowchart TD
    HostApp["OpenFrame Web Host"] --> Hub["DocsHubPage"]
    Hub --> Viewer["DocViewer"]
    Viewer --> Tree["useDocumentTree"]
    Viewer --> Held["useHeldDocumentPage"]
    Viewer --> Spy["useScrollSpy"]
    Viewer --> Nav["DocNavigationProvider"]
    Viewer --> Renderers["Document Type Renderers"]
    Tree --> Structure["Structure Endpoint"]
    Tree --> Content["Content Endpoint"]
    Tree --> Resolve["useDocsResolveLink"]
    Resolve --> LinkEndpoint["Resolve Link Endpoint"]
    Renderers --> Markdown["Host Markdown Renderer"]
    Renderers --> Embeds["PDF, Sheets, Figma, File Embeds"]
    Markdown --> RichRuntime["RichMarkdownRuntimeProvider"]
    RichRuntime --> Social["Social and OG Embed Clients"]
    Nav --> Search["In-Source Search"]
```

The host supplies the source identifier, base route, endpoints when necessary, chat source, and markdown renderer. The library owns the state machine and common page chrome. This separation lets the same viewer run at routes such as `/knowledge-base` and `/data-room`, or behind an embed proxy with alternate endpoint paths.

## Navigation Lifecycle

```mermaid
sequenceDiagram
    participant Host as "Host Application"
    participant Viewer as "DocViewer"
    participant Tree as "useDocumentTree"
    participant API as "Documentation API"
    participant Nav as "DocNavigationProvider"

    Host->>Viewer: Mount with sourceId and baseRoute
    Viewer->>Tree: Initialize with initial document path
    Tree->>API: Fetch structure and initial content in parallel
    Tree->>Nav: Register base route and node selector
    API-->>Tree: Return validated tree and document content
    Tree-->>Viewer: Publish selected node and content
    Viewer-->>Host: Render sidebar, document, and section rail
    Host->>Nav: Request navigation from search or assistant
    Nav->>Tree: Resolve route or storage path
    Tree-->>Viewer: Select node and update browser history
```

## Core Components

### Doc Navigation Context

The [`DocNavigator` and `useDocNavigation`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/docs/doc-navigation-context.tsx) contract is a small registry between a mounted viewer and features higher in the component tree.

`DocNavigationProvider` stores navigators in a `Map` keyed by `baseRoute`. Registration returns an identity-safe cleanup function, so React Strict Mode cannot remove a newer navigator when an older effect is cleaned up. Duplicate registrations warn and replace the previous navigator.

Navigation accepts either:

- A route beneath a registered base route, such as `/knowledge-base/docs/setup.md`.
- A storage path, such as `docs/setup.md`, when exactly one navigator is mounted.

Registered base routes are checked longest-first. This allows a nested viewer to win over a parent viewer. Unknown routes and paths that do not resolve to a node return `false`, allowing the caller to fall back to ordinary link behavior. `useDocNavigation` also returns a safe no-op implementation outside a provider.

### Document Tree State

[`UseDocumentTreeConfig` and `useDocumentTree`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/docs/use-document-tree.ts) are the stateful center of the module.

The hook:

- Fetches structure and initial content in parallel after leaving a loading scope.
- Validates untrusted endpoint payloads before storing nodes, sections, document metadata, and sync metadata.
- Supports configurable folder index files, defaulting to `README.md`.
- Selects a root document, a folder README, a folder-named document, or the first descendant document when a folder has no README.
- Updates browser history with `pushState` for user navigation and `replaceState` for automatic corrections.
- Handles both browser `popstate` and host-router changes delivered through a changed `initialPath`.
- Expands ancestor folders when a path is selected.
- Scrolls the article into view after a cross-document navigation.
- Ignores stale content responses using a request-path guard.
- Derives empty-source and empty-folder states rather than briefly displaying stale content.

Every document tree node requires an identifier, name, path, and file-or-folder type. Invalid rows are discarded so one malformed row does not make the complete tree unusable. Document types are narrowed to `markdown`, `pdf`, `google_sheet`, `figma`, and `file`.

### Held Document Page

[`HeldDocumentPage` and `useHeldDocumentPage`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/docs/use-held-document-page.ts) prevent a document transition from flashing the page back to a blank loading state.

When a new document is being fetched and an older document is available, the old heading, body, and section navigation remain visible with reduced opacity. Once the new content arrives, the page changes as one unit. When there is no document to hold, the hook exposes a loading state and selects the appropriate host title or document title. It also distinguishes the source landing page from a selected document so the document title and source subtitle appear in the intended order.

### Scroll Spy

[`UseScrollSpyOptions` and `useScrollSpy`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/docs/use-scroll-spy.ts) track the active markdown section for the sticky “On this page” rail.

The hook observes the nearest real scroll container, not just the window. Its click and active-section calculations share the same header offset, which keeps the highlighted section aligned with where a click placed it. It supports an optional hash synchronization mode, restored browser positions, nested active anchors, bottom-of-page last-section selection, and an `aboveFirst` mode for pages with a hero before their first section.

### Document Viewer

[`DocViewer` and `DocViewerProps`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/docs/doc-viewer.tsx) provide the shared page shell.

The viewer resolves default structure and content endpoints from `sourceId`, while permitting proxy-specific overrides. It composes:

- A page title, subtitle, optional icon, back button, and data-sync line.
- Responsive desktop and mobile document navigation.
- An optional in-source search bar wired to `useDocNavigation`.
- Error and empty-source states.
- A document article with loading scopes and held-page transitions.
- A markdown-only sticky section rail.
- Shared page FAQs when the host exposes an FAQ endpoint.

`baseRoute` is required because it is used both for URL navigation and for registration with the navigation context. `chatSource` is passed to search and is intended to come from trusted server-side platform configuration rather than user input.

### Docs Hub Page

[`DocsHubPageProps` and `DocsHubPage`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/docs/docs-hub-page.tsx) are the convenience wrapper around `DocViewer`.

The host must provide a markdown renderer. The library supplies default renderers for:

| Document type | Default renderer | Behavior |
|---|---|---|
| `markdown` | Host-provided renderer | Keeps markdown parsing and sanitization under the host's control. |
| `pdf` | `PdfViewer` | Shows a shared viewer frame with preview and download actions. |
| `google_sheet` | `GoogleSheetsViewer` | Converts the external URL to an embedded sheet and provides an external link. |
| `figma` | `FigmaEmbed` | Converts Figma URLs and supports Slides present/browse modes. |
| `file` | `FileDownloadCard` | Presents file name, MIME type, size, and an optional download action. |

Unknown future types use the fallback renderer, which displays an unsupported-document message unless the host overrides it.

### Internal Link Resolution

[`useDocsResolveLink`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/docs/use-docs-resolve-link.ts) resolves relative links from document bodies through a POST request. The endpoint priority is:

1. The per-viewer `resolveLinkEndpoint` prop.
2. `ChatRuntime`'s configured documentation resolver.
3. `/api/docs/resolve-link`.

The hook sends the link, the rendered document path, and the source identifier. It validates both bare and `{ data: ... }` response envelopes and converts network, non-JSON, and non-success responses into a safe unsuccessful result for the markdown renderer.

## Embed Architecture

```mermaid
flowchart LR
    Content["DocContent"] --> TypeMap["Document Type Map"]
    TypeMap --> Pdf["PdfViewer"]
    TypeMap --> Sheets["GoogleSheetsViewer"]
    TypeMap --> Figma["FigmaEmbed"]
    TypeMap --> File["FileDownloadCard"]
    Pdf --> Frame["EmbedViewerFrame"]
    Sheets --> Frame
    Figma --> Frame
    Frame --> Iframe["EmbedIframe"]
    Markdown["Rich Markdown"] --> Social["Twitter, Reddit, LinkedIn"]
    Markdown --> OG["OGLinkPreview"]
    Markdown --> Image["MarkdownImage"]
    Social --> Containers["Embed Containers"]
    OG --> Containers
```

### Shared Embed Shells

[`EmbedViewerFrame`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/embeds/embed-viewer-frame.tsx) standardizes the header, action row, loading form, empty state, and optional fullscreen control for document viewers. [`EmbedIframe`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/embeds/embed-iframe.tsx) remounts when its source changes, resets old frames to `about:blank` during cleanup, and shows a consistent iframe-sized skeleton.

User-authored Claude artifacts use [`ClaudeEmbed`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/embeds/claude-embed.tsx), which probes for a self-hosted mirror before falling back to Claude's embed route. Its sandbox omits top navigation and changes the same-origin token depending on whether the source is first-party mirrored content or cross-origin Claude content.

### Social and Link Embeds

[`EmbedContainer`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/embeds/embed-container.tsx) applies platform-specific widths, borders, backgrounds, and hover treatment. Twitter and Reddit clients use a cache hierarchy and stale-response guards. LinkedIn derives an official embed URL when possible and falls back to a normal external link when it cannot derive a post identifier.

[`OGLinkPreview`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/embeds/og-link-preview.tsx) validates URLs before scraping, rejects local and private-network targets, supports compact, default, and text-first tile variants, and falls back to a plain link when scraping or rendering fails. Curated title, description, and image values take precedence over scraped metadata. Failed image candidates are retired one at a time, allowing the next candidate to render.

[`MarkdownImage`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/embeds/markdown-image.tsx) probes an image's aspect ratio before rendering it, uses contain-style transformation when supplied by the host, and caps tall images without cropping them. [`RichMarkdownRuntimeProvider`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/embeds/rich-markdown-runtime.tsx) supplies proxy endpoints and image transformation behavior without requiring a chat runtime.

## Related Shared Surfaces

The viewer includes or can share library surfaces outside the narrow document files:

- FAQ rendering uses `FaqSection`, `FaqAccordion`, and `SharedPageFaq`, including grouped categories, hash navigation, loading shapes, and optional assistant prompts. The implementation is in the library's [FAQ section](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/faq/faq-section.tsx).
- Empty states use the shared [`EmptyState`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/empty-state.tsx) patterns when a host surface needs an action-oriented no-results view.
- Authentication, AI enrichment, entity lists, and ticket boards are library consumers of the same loading, layout, button, and embed primitives, but are not part of document-tree navigation.

## Data and Configuration Contracts

### Viewer Inputs

At minimum, a `DocsHubPage` consumer supplies:

- `sourceId` to identify the document source.
- `baseRoute` to define URL ownership.
- `chatSource` for search integration.
- `documentTypeRenderers.markdown` for safe host-controlled markdown rendering.

Common optional inputs include `docPath`, `sidebarLabel`, `folderIndexFile`, `showAIChat`, `synced`, `backButton`, and endpoint overrides for structure, content, search, and link resolution.

### Endpoint Expectations

The default endpoints are:

- `/api/docs/sources/{sourceId}/structure`
- `/api/docs/sources/{sourceId}/content?path={encodedPath}`
- `/api/docs/resolve-link`
- `/api/search` when in-source search is enabled

The structure endpoint is expected to return a successful envelope containing an array of document nodes. The content endpoint is expected to return a successful envelope containing document content and metadata. Because these responses may come through an embedder's proxy, the client validates fields rather than trusting `Response.json()`.

### Document Metadata

A document can carry:

- `documentType`, defaulting to markdown when absent.
- `content` and parsed `sections` for markdown.
- `fileUrl`, `externalUrl`, `mimeType`, `fileName`, and `fileSize` for rich documents.
- `brokenLinks` for renderer-level diagnostics.
- `publishedAt` and `updatedAt` timestamps.
- Optional synchronization metadata describing the source and sync time.

## State and Failure Handling

The module deliberately treats loading and failure as part of the visual contract:

1. Structure and content requests begin independently.
2. A speculative root request can be superseded by a targeted folder or descendant request.
3. Request identity checks prevent late failures from replacing newer successful content.
4. A held document remains visible during ordinary transitions.
5. Empty sources and empty folders show a useful empty state rather than an error.
6. Non-markdown documents do not receive a markdown section rail.
7. Link resolution, social scraping, OG scraping, and iframe loading degrade to user-visible fallback content instead of unhandled rejections.
8. Loading scopes let hosts render stable skeletons without starting network work prematurely.

## Extension Guidance

When integrating the module in an application:

- Keep `baseRoute` normalized and stable for the lifetime of the viewer.
- Pass trusted server-derived values for `chatSource` and source configuration.
- Provide a markdown renderer with the host's sanitization and shortcode policy; the library intentionally does not impose one.
- Override endpoint props only when a proxy or embed route requires it.
- Keep renderer callbacks stable where possible so content does not re-render unnecessarily.
- Use `folderIndexFile` consistently between the host's URL shape and the document API.
- Treat `navigate` returning `false` as a normal fallback signal, not an exceptional condition.
- Preserve the response envelopes and document metadata needed by the selected renderer.

## Source Files

The primary implementations are maintained in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib), including:

- [Navigation context](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/docs/doc-navigation-context.tsx)
- [Document viewer](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/docs/doc-viewer.tsx)
- [Document hub](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/docs/docs-hub-page.tsx)
- [Document tree hook](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/docs/use-document-tree.ts)
- [Held document hook](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/docs/use-held-document-page.ts)
- [Scroll spy](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/docs/use-scroll-spy.ts)
- [Embed viewer frame](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/embeds/embed-viewer-frame.tsx)
- [Rich markdown runtime](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/embeds/rich-markdown-runtime.tsx)

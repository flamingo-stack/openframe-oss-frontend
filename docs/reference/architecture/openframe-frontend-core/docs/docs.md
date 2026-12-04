# Docs

The Docs module is the reusable documentation-reading experience supplied by `@flamingo-stack/openframe-frontend-core`. It provides the document tree, document selection, content loading, internal-link resolution, search integration, responsive navigation, loading and error states, and section-aware reading navigation used by documentation surfaces such as the knowledge base and data room.

The module is consumed by this frontend through the OpenFrame frontend core artifact. Its implementation is maintained in the [OpenFrame OSS Library Docs components](https://github.com/flamingo-stack/openframe-oss-lib/tree/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/docs).

## Purpose And Scope

Docs separates document-source concerns from presentation concerns:

- A document source exposes a tree endpoint and a content endpoint.
- `useDocumentTree` validates and normalizes those responses, manages selection, URL state, loading, and stale-request protection.
- `DocViewer` supplies the shared page chrome and responsive navigation while delegating document rendering to the host.
- `DocsHubPage` adds document-type dispatch and safe defaults for common rich document types.
- `useDocsResolveLink` resolves relative links through a source-aware API.
- `DocNavigationProvider` allows higher-level features, including chat results, to select documents without global events or duplicated URL parsing.
- `useScrollSpy` keeps the “On This Page” navigation aligned with the actual scroll container.

The module does not define a default Markdown renderer. Hosts must provide the Markdown renderer so they can choose their own Markdown library and sanitization policy.

## Architecture Overview

```mermaid
flowchart TD
    Host["Host page"] --> Hub["DocsHubPage"]
    Hub --> Viewer["DocViewer"]
    Viewer --> Tree["useDocumentTree"]
    Viewer --> Resolve["useDocsResolveLink"]
    Viewer --> Spy["useScrollSpy"]
    Viewer --> Navigation["DocNavigationProvider"]
    Tree --> Structure["Structure endpoint"]
    Tree --> Content["Content endpoint"]
    Resolve --> LinkApi["Resolve-link endpoint"]
    Viewer --> Sidebar["Responsive document navigation"]
    Viewer --> Search["In-source document search"]
    Hub --> Renderers["Document-type renderers"]
    Renderers --> Markdown["Host Markdown renderer"]
    Renderers --> Rich["PDF, Sheets, Figma, or file renderer"]
    Spy --> Sections["Sticky section navigation"]
```

## Runtime Boundaries

The Docs module runs as client-side React code. The host remains responsible for:

- Supplying `sourceId`, `baseRoute`, and the trusted `chatSource` value.
- Supplying the Markdown renderer and, when needed, custom renderers for rich document types.
- Providing APIs that return the structure, content, search, and link-resolution contracts.
- Providing server-rendered metadata or SEO content when search-engine-visible document output is required.
- Choosing endpoint overrides when the viewer is mounted behind a proxy or embed route.

The default endpoint conventions are:

| Purpose | Default endpoint |
| --- | --- |
| Document tree | `/api/docs/sources/{sourceId}/structure` |
| Document content | `/api/docs/sources/{sourceId}/content` |
| In-source search | `/api/docs/search` |
| Relative-link resolution | `/api/docs/resolve-link` |

`structureEndpoint`, `contentEndpoint`, `searchEndpoint`, and `resolveLinkEndpoint` can override these defaults. Link resolution also falls back to `ChatRuntime.endpoints.docsResolveLinkUrl` before using the default.

## Core Components

### `DocsHubPage`

`DocsHubPage` is the convenient composition root. It accepts a `documentTypeRenderers` map whose `markdown` renderer is required. It supplies default renderers for:

- `pdf`, through `PdfViewer`.
- `google_sheet`, through `GoogleSheetsViewer`.
- `figma`, through `FigmaEmbed`.
- `file`, through `FileDownloadCard`.

Unknown document types use a fallback renderer that displays an unsupported-type message unless the host supplies `fallbackRenderer`. `showAIChat` defaults to enabled for the hub experience, while the underlying viewer defaults it to disabled.

Source: [docs-hub-page.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/docs/docs-hub-page.tsx)

### `DocViewer`

`DocViewer` is the shared layout and orchestration component. It:

1. Derives default API endpoints from `sourceId`.
2. Starts document-tree state management through `useDocumentTree`.
3. Renders the title, subtitle, back button, sync status, search bar, sidebar, document body, and optional section rail.
4. Selects the active layout from the current document type. Markdown receives an article max width and section navigation; rich document types do not receive a Markdown section rail.
5. Calls the host's `renderContent` function with normalized content and render handlers.
6. Supports standalone shell mode or padding-only mode for hosts that already own the page container.

The default palette uses ODS dark tokens. A host may override the palette, but the component is designed for consistent documentation chrome across sources.

Important props include:

| Prop | Responsibility |
| --- | --- |
| `sourceId` | Identifies the document registry source and is sent to link resolution. |
| `renderContent` | Renders normalized content for the active document type. |
| `chatSource` | Trusted chat-source identifier used by document search. |
| `baseRoute` | URL prefix owned by this viewer, such as `/knowledge-base`. |
| `docPath` | Initial route-relative document path. |
| `initialDocumentType` | Selects the first loading skeleton before the tree arrives. |
| `folderIndexFile` | Folder landing filename, defaulting to `README.md`. |
| `synced` | Enables the data-sync status row. |
| `showAIChat` | Enables the in-source search bar. |
| `shell` | Controls whether the viewer renders its own page shell. |

Source: [doc-viewer.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/docs/doc-viewer.tsx)

### `DocNavigationProvider` And `useDocNavigation`

`DocNavigationProvider` maintains a map of navigators keyed by `baseRoute`. A navigator exposes:

- `findNodeByPath`, which maps a storage path to a `DocNode`.
- `selectNode`, which performs the same selection flow as a sidebar click.

Navigation first checks registered base routes from longest to shortest, so nested viewers resolve before parent viewers. A storage path without a route prefix is handled only when exactly one navigator is mounted. Duplicate registration logs a warning and replaces the previous navigator. Cleanup uses identity checks, making registration safe under React Strict Mode.

When the provider is absent, `useDocNavigation` returns a no-op implementation. This allows viewers and search integrations to operate without requiring every host to mount the provider.

Source: [doc-navigation-context.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/docs/doc-navigation-context.tsx)

### `useDocsResolveLink`

`useDocsResolveLink` returns an asynchronous resolver for relative document links. It sends a JSON `POST` containing `link`, `currentPath`, and `source`. The response can be either a result object or a `{ data: ... }` envelope. The hook validates the response shape instead of trusting `Response.json()` and converts network, CORS, non-JSON, and non-success responses into `{ success: false, error }` results.

The resolver is deliberately separate from the Markdown renderer. This keeps the viewer usable with custom renderers and ensures broken links can be represented as a handled result instead of an unhandled promise rejection.

Source: [use-docs-resolve-link.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/docs/use-docs-resolve-link.ts)

### `useDocumentTree`

`useDocumentTree` is the stateful core of the module. It manages:

- The normalized document tree.
- The selected route-relative path.
- The currently loaded `DocContent`.
- Structure and content loading states.
- Expanded sidebar node IDs.
- User-visible errors.
- Browser history and external route synchronization.
- Navigator registration for cross-feature selection.

The hook fetches structure and initial content in parallel. This makes first-load latency approximately the slower of the two requests rather than their sum. It also uses request identity guards so a late speculative request cannot overwrite content loaded for a newer selection.

Source: [use-document-tree.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/docs/use-document-tree.ts)

### `useScrollSpy`

`useScrollSpy` returns the active section ID and a section-click handler. It resolves the nearest real scroll container instead of assuming the browser window is scrolling. This is important for application shells that place page content in a fixed-height, independently scrollable main region.

The hook uses the same header offset for click positioning and active-section detection. It throttles scroll updates, handles bottom-of-page behavior so the final section can become active, and optionally synchronizes the active section to the URL hash without adding browser history entries.

Source: [use-scroll-spy.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/docs/use-scroll-spy.ts)

## Document Data Model

The tree decoder expects each usable node to contain `id`, `name`, `path`, and `type`, where `type` is `file` or `folder`. Optional fields include `slug`, `hasReadme`, `sortOrder`, `documentType`, and `children`. Rows that do not contain the load-bearing fields are discarded so a malformed row does not break the entire sidebar.

The content decoder normalizes these fields:

- `content` as Markdown or text content, defaulting to an empty string for rich document types.
- `sections` as section IDs, titles, and heading levels.
- `path` as the served path, falling back to the requested path.
- `documentType` as `markdown`, `pdf`, `google_sheet`, `figma`, or `file`.
- `fileUrl`, `externalUrl`, `mimeType`, `fileName`, and `fileSize` for rich documents.
- `publishedAt` and `updatedAt` for document metadata.
- `sync` when the source is mirrored from an accepted data-sync source.
- `brokenLinks` when the source reports known broken links.

This normalization is a trust boundary for embed and proxy responses. Invalid fields are omitted or converted to safe defaults rather than passed through as unchecked values.

## Navigation And URL Behavior

### Initial Selection

The initial path is normalized by removing a trailing slash and the configured folder-index filename. At the root, the viewer prefers the root index document. If no root index exists, it selects the first document available through the tree's depth-first rules. A folder with a README is represented by the folder path while its README supplies the content.

### Sidebar Selection

Every node is navigable:

- Selecting a file loads that file.
- Selecting a README folder loads its index document.
- Selecting a folder without a README loads its self-named document or first descendant document when one exists.
- Selecting a folder also changes expansion state; it does not create a separate in-page directory listing.

Selection uses `history.pushState`, preserves the route-relative path, expands ancestors, and scrolls the article into view after navigation.

### Browser And Host Navigation

The hook listens for browser `popstate` events and also mirrors changes delivered by a host through the `initialPath` prop. This covers routers that call `history.pushState` without emitting `popstate`. Same-document hash links use a dedicated path that updates the hash and scrolls immediately; cross-document links update selection, fetch content, and then scroll to the target anchor.

### Cross-Feature Navigation

Search results and chat cards can call `useDocNavigation().navigate`. Route-prefixed paths are matched against the longest registered base route. Storage paths are accepted only when there is one active navigator, preventing ambiguous selection when multiple viewers coexist.

## Content Loading Flow

```mermaid
sequenceDiagram
    participant Host as "Host page"
    participant Viewer as "DocViewer"
    participant Tree as "useDocumentTree"
    participant Structure as "Structure API"
    participant Content as "Content API"
    participant Renderer as "Document renderer"

    Host->>Viewer: Mount with source and route
    Viewer->>Tree: Initialize tree state
    Tree->>Structure: Fetch structure
    Tree->>Content: Fetch initial path in parallel
    Structure-->>Tree: Validated document tree
    Content-->>Tree: Validated document content
    Tree-->>Viewer: Selection, content, and loading state
    Viewer->>Renderer: Render content and handlers
    Renderer-->>Viewer: Document body or type-specific viewer
    Viewer-->>Host: Responsive documentation page
```

While a document is loading, the viewer passes an empty content object with the selected document type to the host renderer inside a loading scope. This lets a PDF, Figma, spreadsheet, or Markdown renderer draw its own loading form. The previous document's layout is retained until the new document is ready, preventing a rich-document load from briefly showing an unrelated Markdown section rail.

## Folder And Missing-Document Rules

The module treats several 404s as expected routing cases:

- A root request for `README.md` may 404 when the source has no root README. The tree then chooses an available landing document.
- A no-README folder may initially be fetched by folder path and 404 before the hook resolves its first child. That request is silent.
- An actually missing Markdown leaf remains an error and is shown through the viewer's error panel.
- An empty source and an empty no-README folder produce an empty state rather than an indefinite spinner.

The selected folder path remains stable even when its content comes from a descendant. This keeps the sidebar highlight and URL aligned with the user's folder selection.

## Rendering And Layout Rules

`DocViewer` uses the selected or loading document type to choose layout behavior:

- Markdown defaults to a centered article with a maximum width and an optional sticky section rail.
- PDF, spreadsheet, Figma, and file content use the full available content area and do not show Markdown section skeletons.
- The sidebar is a persistent multi-level navigation on large screens and a mobile dropdown on smaller screens.
- The search bar is optional and is mounted only when `showAIChat` is true.
- The sync line is mounted only when `synced` is true.
- The page title changes to the selected document title when a document is open; the source title moves into the subtitle position.
- The document's own leading level-one heading is removed when it is the page heading, preventing duplicate titles. A descendant document rendered inside a folder keeps its own heading.

## Internal Links And Search

The content renderer receives `DocRenderHandlers` containing:

- `onInternalLinkClick`, which routes through the document-tree selection and hash logic.
- `currentPath`, which is always the path of the rendered document, including first-descendant fallback cases.
- `sourceId`, which identifies the document source.
- `onResolveLink`, which is supplied by `useDocsResolveLink`.

Relative links must resolve against `content.path`, not merely the selected sidebar path. This distinction matters when a no-README folder displays a descendant document: resolving against the folder would produce incorrect sibling paths.

When enabled, the search bar uses the configured search endpoint and sends in-page result selections through the registered document navigator. Search therefore reuses the same selection and URL behavior as the sidebar.

## Error, Empty, And Loading States

| State | Viewer behavior |
| --- | --- |
| Structure request in progress | Sidebar and mobile navigation show loading forms. |
| Content request in progress | The active document renderer receives an empty typed document inside `LoadingScope`. |
| Structure or content error | A centered error panel displays the normalized error message. |
| Source has no documents | The configured empty text, or `No documents yet.`, is shown. |
| Folder has no README or descendants | The same empty-state path is used for the selected folder. |
| Unknown document type | The fallback renderer displays an unsupported-type message. |
| Broken internal-link resolution | The resolver returns a failure envelope for the Markdown renderer to present as a broken-link state. |

## Integration Guidance

A minimal hub integration supplies a Markdown renderer and the source-specific routing values. The host should also ensure that:

1. `chatSource` is derived from trusted server-side configuration, never from user input.
2. Structure and content responses use the normalized shapes described above.
3. Relative link resolution validates the source and current path server-side.
4. Rich document URLs are authorized before being returned to the client.
5. The host provides an appropriate Markdown sanitizer and renderer.
6. `baseRoute` matches the route prefix used by the host router.
7. The provider is mounted when chat, search, or other high-level features need to select documents programmatically.
8. `initialDocumentType` is supplied when the host knows the first document type server-side and wants a type-specific first-load skeleton.
9. `shell={false}` is used when the surrounding application already owns the page's main container.

## Dependency And Ownership Notes

The Docs module is implemented in the OpenFrame OSS Library and consumed here through `@flamingo-stack/openframe-frontend-core`. The frontend's pinned upstream artifact is the package preview version recorded in the repository ecosystem metadata. The source links above point to the exact library revision represented by the supplied components.

The module composes shared library primitives for page layout, navigation, loading scopes, document search, data-sync presentation, embed viewers, URL navigation, and scroll positioning. Those primitives are implementation dependencies rather than separate Docs-owned state machines; changes to their contracts can affect the viewer's layout or loading behavior.

## Source Reference

The complete source for the supplied implementation is available in the following verified library files:

- [Document navigation context](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/docs/doc-navigation-context.tsx)
- [Document viewer](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/docs/doc-viewer.tsx)
- [Docs hub page](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/docs/docs-hub-page.tsx)
- [Document link resolver](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/docs/use-docs-resolve-link.ts)
- [Document tree hook](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/docs/use-document-tree.ts)
- [Scroll spy hook](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/docs/use-scroll-spy.ts)

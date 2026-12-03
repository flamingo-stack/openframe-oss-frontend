# Page Presentation

## Overview

The Page Presentation module provides the reusable page-level UI for displaying a legal document backed by Markdown. It is implemented by `LegalDocumentPage` in the OpenFrame Frontend Core library and is consumed by this repository's web application through the `@flamingo-stack/openframe-frontend-core` package.

The component unifies the presentation of privacy policies, terms of service, and other legal documents. A host supplies a document type and optional presentation or endpoint overrides. The component then coordinates document retrieval, loading feedback, title and metadata presentation, Markdown rendering, error handling, empty states, navigation, and the shared FAQ region.

The implementation is in the external library source file [legal-document-page.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/legal-document/legal-document-page.tsx).

## Module Context

Page Presentation is a child of the shared legal-document area. Its sibling responsibilities are represented by the library's document-discovery and single-document-retrieval modules:

- Document discovery supplies the optional hub list used to resolve a human-readable title from a document type.
- Single-document retrieval supplies the document data, loading state, and error state for the requested document.
- Page Presentation turns those data contracts into a complete page surface.

The page is part of the published frontend library rather than an application-local implementation. The application consumes the library at the pinned package source `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

## Responsibilities

The module has six primary responsibilities:

1. **Retrieve one document** using `docType`, optional server-prepared `initialData`, and an optional API endpoint.
2. **Resolve page identity** from an explicit title, fetched document metadata, the optional legal-document list, or a safe fallback.
3. **Represent lifecycle states** with a first-fold skeleton, an error block, an empty state, or rendered document content.
4. **Present legal metadata** such as version, effective date, and last synchronization time.
5. **Adapt to host layouts** through configurable back navigation, an injectable Markdown renderer, and the `shell` flag.
6. **Keep common legal-page structure consistent** by using shared page layout, loading, Markdown, link, and FAQ primitives.

## Architecture Overview

The component is a composition layer. It does not define the legal-document API or Markdown parsing itself. Instead, it joins retrieval hooks and shared UI primitives around a single page layout.

```mermaid
flowchart LR
    Host["Host Application"] --> Page["LegalDocumentPage"]
    Page --> DocsHook["useLegalDocs"]
    Page --> ListHook["useLegalDocuments"]
    Page --> Layout["PageLayout and PageShell"]
    Page --> Renderer["MarkdownRenderer"]
    Page --> States["Loading, Error, and Empty States"]
    DocsHook --> DocumentApi["Legal Document Endpoint"]
    ListHook --> ListApi["Optional Legal Document List Endpoint"]
    Renderer --> Markdown["Document Markdown"]
```

### External Library Boundary

The Page Presentation implementation comes from the OpenFrame Frontend Core artifact. The consuming application provides the runtime environment and may provide endpoint paths or a richer renderer, while the library owns the component contract and default composition.

```mermaid
flowchart TD
    App["OpenFrame Frontend Application"] --> Package["openframe-frontend-core package"]
    Package --> LegalPage["LegalDocumentPage"]
    LegalPage --> Retrieval["Legal document retrieval hooks"]
    LegalPage --> SharedUi["Shared page and Markdown UI"]
    Retrieval --> Backend["Configured legal-document API"]
```

## Public Contracts

### `LegalDocumentPageProps`

`LegalDocumentPageProps` defines the integration surface for a host:

| Property | Purpose |
| --- | --- |
| `docType` | Required document identifier. It drives the default document endpoint and error-log prefix. |
| `title` | Optional explicit heading. When omitted, the page derives it from document data, the document list, or `Legal document`. |
| `fallbackDescription` | Subtitle used when the document has neither a version nor an effective date. |
| `contactEmail` | Optional address shown in error and empty-state guidance. |
| `errorContactPrompt` | Optional prompt above the contact link in the error state. |
| `errorTitle` | Optional error heading. The default is `Unable to load <title>`. |
| `emptyStateMessage` | Optional message when no document is returned. |
| `initialData` | Optional SSR-prepared `LegalDocument`, defaulting to `null`. |
| `apiEndpoint` | Optional override for the default `/api/legal/<docType>` endpoint. |
| `MarkdownRenderer` | Optional component override receiving the document content and section metadata. |
| `backButton` | Optional back-button configuration, or `false` to hide it. |
| `documentsEndpoint` | Optional endpoint for the legal-document list used for title resolution. |
| `shell` | Controls whether the component renders its own `PageShell`; defaults to `true`. |

The endpoint overrides make the component suitable for reverse-proxy and embedded deployments without changing its page logic.

### `LegalDocumentMarkdownRendererProps`

The injected Markdown renderer receives:

| Property | Purpose |
| --- | --- |
| `content` | Markdown body returned for the legal document. |
| `sectionIds` | Optional heading metadata containing an ID, title, and heading level for each section. |
| `demoteMarkdownH1ToH2` | Optional rendering instruction used here to prevent the document's internal H1 from competing with the page heading. |

The default renderer is `RichMarkdownRenderer`, but the component contract also supports a simpler or host-specific renderer.

## Rendering Lifecycle

The page combines two loading signals: document retrieval state from `useLegalDocs` and the surrounding loading scope from `useLoadingScope`. While either signal is active, the document is treated as unread and the page renders its skeleton rather than partial content.

```mermaid
flowchart TD
    Start["Render Page"] --> Load["Read Loading Scope and Document State"]
    Load --> Loading{{"Still Loading?"}}
    Loading -->|"Yes"| Skeleton["Render Document Skeleton"]
    Loading -->|"No"| ErrorCheck{{"Request Failed?"}}
    ErrorCheck -->|"Yes"| ErrorState["Render Error and Optional Contact"]
    ErrorCheck -->|"No"| DataCheck{{"Document Returned?"}}
    DataCheck -->|"Yes"| Content["Render Markdown Content"]
    DataCheck -->|"No"| Empty["Render Empty State and Optional Contact"]
    Skeleton --> EndState["Render Shared FAQ"]
    ErrorState --> EndState
    Content --> EndState
    Empty --> EndState
```

### Loading State

`LegalDocumentSkeleton` wraps the Markdown engine's loading form in a `LoadingRegion` labeled `Loading the document`. It requests the article-sized skeleton with a title row and three sections. The fixed first-fold size keeps the layout stable without attempting to draw the entire document before it arrives.

While loading:

- The subtitle is held rather than replaced by fallback copy.
- The synchronization line remains in a loading state.
- The main content column is forced to full width.
- The document body is not rendered.

### Success State

When data is available, the component passes `data.content` and `data.sections` to the selected Markdown renderer. It also sets `demoteMarkdownH1ToH2` to `true`, preserving a single page-level H1 while allowing the document body to contain its own headings.

### Error State

When retrieval fails, the page renders an error block using the derived or configured error title and the returned error text. If `contactEmail` is supplied, it adds a mail link and configurable contact prompt.

### Empty State

When retrieval completes without an error but returns no document, the page renders the configured empty-state message or the default `<title> is not available at this time.` If an address is supplied, the state also provides contact guidance.

## Title and Metadata Resolution

### Title Resolution

The title is selected in this order:

1. Explicit `title` prop.
2. Title on the fetched document.
3. Matching title from the optional `documentsEndpoint` list.
4. `Legal document` fallback.

This ordering lets a host preserve a stable heading during a failed request when the list endpoint is available, while still allowing a caller to override all server-provided labels.

### Version and Effective Date

`legalDocumentStampLabel` creates one consistent metadata string from a document's version and effective date:

- With both values: `Version <version> · Effective <date>`
- With only one value: that value's corresponding label
- With neither value: `null`

The page uses this stamp as the subtitle after loading. If no stamp exists, it falls back to `fallbackDescription`. During loading, the subtitle is intentionally undefined and the subtitle row is kept in place to avoid layout movement.

### Synchronization Attribution

`DataSyncLine` receives a GitHub source and the document's `lastSynced` value when data exists. It receives a loading flag while the page is loading. This makes the document's repository synchronization provenance visible without coupling the page to a specific document type.

## Navigation and Layout Modes

### Back Navigation

The default back button is labeled `Back to home` and navigates to `/` through the embedded navigation shim. A host can change the label and destination with `backButton`, or pass `false` when the surrounding application owns navigation chrome.

### Shell Ownership

With the default `shell={true}`, the page returns `PageShell` around the inner layout. With `shell={false}`, it returns a `page-shell-content` container instead. The second mode is intended for hosts that already provide the outer page container and should avoid nested main-page structure.

### Page Composition

The inner page always uses `PageLayout` with a title, optional subtitle, title wrapping, and H1 sizing. The document is placed in a flexible content column, followed by `SharedPageFaq`. This keeps legal pages aligned with the shared help-center and content-page presentation model.

## Data Flow

```mermaid
sequenceDiagram
    participant Host as Host Application
    participant Page as LegalDocumentPage
    participant DocHook as useLegalDocs
    participant ListHook as useLegalDocuments
    participant API as Legal API
    participant Renderer as Markdown Renderer

    Host->>Page: Provide docType and optional overrides
    Page->>DocHook: Request document with initialData and apiEndpoint
    Page->>ListHook: Request optional list when documentsEndpoint exists
    DocHook->>API: Fetch document
    ListHook->>API: Fetch document list
    API-->>DocHook: Document, loading, or error
    API-->>ListHook: Available document metadata
    DocHook-->>Page: Resolve lifecycle state
    Page->>Page: Resolve title, subtitle, and sync metadata
    Page->>Renderer: Render content and section IDs
    Renderer-->>Host: Display formatted legal document
```

The list request is enabled only when `documentsEndpoint` is truthy. It is therefore an optional enhancement for title resolution and does not replace the required single-document retrieval path.

## Dependency Roles

| Dependency | Role in Page Presentation |
| --- | --- |
| `useLegalDocs` | Retrieves the requested document and exposes data, loading, and error state. |
| `useLegalDocuments` | Optionally retrieves the legal-document hub list for title lookup. |
| `PageShell` and `PageLayout` | Provide the shared outer shell, heading, subtitle, and page structure. |
| `LoadingRegion` and `useLoadingScope` | Coordinate accessible loading feedback and surrounding loading state. |
| `MarkdownEngine` | Supplies the document skeleton while content is loading. |
| `RichMarkdownRenderer` | Default renderer for completed Markdown content. |
| `DataSyncLine` | Displays source and synchronization metadata. |
| `SharedPageFaq` | Adds the shared FAQ region below the document content. |
| `Link` and `useRouter` shims | Keep mail links and navigation compatible with the host runtime. |
| `cn` | Combines layout classes, including the loading full-width behavior. |

These dependencies are assembled by the OpenFrame Frontend Core library; the Page Presentation module coordinates them but does not duplicate their implementations.

## Integration Guidance

A typical host provides at least `docType`:

```tsx
<LegalDocumentPage docType="privacy-policy" />
```

For an embedded host with its own page shell and API paths, the integration can provide the relevant overrides:

```tsx
<LegalDocumentPage
  docType="terms-of-service"
  apiEndpoint="/proxy/legal/terms-of-service"
  documentsEndpoint="/proxy/legal"
  shell={false}
  backButton={false}
/>
```

A host that needs richer content presentation can inject a renderer. The renderer must accept `LegalDocumentMarkdownRendererProps` and should preserve the supplied section metadata and H1-demotion behavior where applicable.

## Operational Considerations

- **Server rendering:** Use `initialData` when the host already has the document, reducing the need for an immediate client fetch and allowing the component to render with prepared data.
- **Endpoint portability:** Use `apiEndpoint` and `documentsEndpoint` for reverse proxies or alternate API routes rather than changing the page component.
- **Stable headings:** Prefer `documentsEndpoint` when a legal-document hub owns canonical display titles and individual document requests may fail.
- **Navigation ownership:** Pass `backButton={false}` in embedded contexts where the host controls navigation.
- **Markdown safety:** The default rich renderer is the library-owned presentation path. A custom renderer should retain the host application's Markdown safety and media policies.
- **Loading consistency:** Keep the loading scope behavior intact so the page does not expose stale or partially loaded legal content.

## Testing Focus

Tests and reviews for this module should cover the observable contract:

1. Explicit title precedence over fetched and listed titles.
2. Fallback title when neither document nor list metadata supplies a title.
3. Correct stamp formatting for both, one, or neither of version and effective date.
4. Skeleton rendering while either local fetching or an outer loading scope is active.
5. Error rendering with and without contact information.
6. Empty-state rendering with and without contact information.
7. Default and custom back-button behavior, including the hidden state.
8. Default shell versus embedded `shell={false}` output.
9. Default rich renderer versus an injected Markdown renderer.
10. Passing document section metadata and H1-demotion configuration to the renderer.
11. Conditional use of the document-list endpoint.
12. Rendering of synchronization metadata and the shared FAQ region.

## Source Reference

- [OpenFrame Frontend Core legal-document-page.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/legal-document/legal-document-page.tsx)

The source file defines the three documented core contracts: `LegalDocumentMarkdownRendererProps`, `LegalDocumentPageProps`, and `legalDocumentStampLabel`. It also contains the `LegalDocumentPage` implementation and its internal loading skeleton.

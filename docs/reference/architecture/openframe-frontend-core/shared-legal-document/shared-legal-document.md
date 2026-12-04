# Shared Legal Document

The Shared Legal Document module provides the reusable presentation and data-loading layer for markdown-backed legal content such as privacy policies, terms of service, payment terms, licenses, and security policies. It is implemented in the `@flamingo-stack/openframe-frontend-core` artifact and consumed by the web application as a host-configurable surface.

The module separates three concerns:

- **Document discovery** through `useLegalDocuments`, which reads the hub's published-document list.
- **Document retrieval and normalization** through `useLegalDocs`, which loads one document, validates its wire shape, and exposes retryable state.
- **Document presentation** through `LegalDocumentPage`, which provides a consistent page shell, metadata, loading skeleton, markdown rendering, error handling, empty states, synchronization attribution, and FAQ placement.

The source implementation is in the OpenFrame frontend core library:

- [Legal Document Page source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/legal-document/legal-document-page.tsx)
- [Single-document hook source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/legal-document/use-legal-docs.ts)
- [Document-list hook source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/legal-document/use-legal-documents.ts)

## Architecture Overview

The module uses a list-then-detail model. A host can first discover the legal documents published by the hub, then pass a selected `docType` to the detail page. The detail page can also receive server-prepared data, a custom endpoint, or a custom markdown renderer.

```mermaid
flowchart TD
    Host["Host application"] --> ListHook["useLegalDocuments"]
    ListHook --> ListApi["GET /api/legal"]
    ListApi --> ListState["Published document summaries"]
    Host --> Page["LegalDocumentPage"]
    Page --> DetailHook["useLegalDocs"]
    DetailHook --> DetailApi["GET /api/legal/{docType}"]
    DetailApi --> Normalized["Validated LegalDocument"]
    Normalized --> Renderer["Markdown renderer"]
    Page --> Layout["Page layout and shell"]
    Page --> States["Loading, error, and empty states"]
    Page --> Sync["Data synchronization attribution"]
```

## Module Responsibilities

### Document Discovery

[Document Discovery](shared-legal-document/document-discovery/document-discovery.md) describes `useLegalDocuments` and its summary model. The hook reads the configured list endpoint, rejects malformed rows that do not identify a document, and returns publication metadata suitable for a legal-document hub or navigation card.

### Single-Document Retrieval

[Single-Document Retrieval](shared-legal-document/single-document-retrieval/single-document-retrieval.md) describes `useLegalDocs` and the `LegalDocument` wire model. The hook supports server-provided initial data, endpoint overrides for reverse-proxy deployments, loading-scope suspension, response normalization, 404-as-unpublished behavior, retry, and stale-response protection.

### Page Presentation

[Page Presentation](shared-legal-document/page-presentation/page-presentation.md) describes `LegalDocumentPage`, `LegalDocumentPageProps`, the markdown renderer contract, and `legalDocumentStampLabel`. The page composes the data hooks with the shared page layout and presents the document consistently across legal surfaces.

The generated detailed references are also available as [Document Discovery](document-discovery.md), [Single Document Retrieval](single-document-retrieval.md), and [Page Presentation](page-presentation.md).
## End-to-End Data Flow

```mermaid
sequenceDiagram
    participant Host as "Host application"
    participant List as "Document list hook"
    participant Detail as "Document page"
    participant API as "Legal API"
    participant Markdown as "Markdown renderer"

    Host->>List: Request published document summaries
    List->>API: GET /api/legal
    API-->>List: Summary rows
    List-->>Host: Validated summaries
    Host->>Detail: Select docType and render page
    Detail->>API: GET /api/legal/{docType}
    API-->>Detail: Document payload or 404
    Detail->>Detail: Normalize payload and derive stamp
    Detail->>Markdown: Render content and section identifiers
    Markdown-->>Host: Legal document content
```

## Configuration and Extension Points

- `docType` is the opaque identifier used to select a document and to derive the default detail endpoint.
- `apiEndpoint` overrides the default detail endpoint, while `documentsEndpoint` overrides the list endpoint.
- `initialData` allows SSR or RSC callers to avoid an initial client request.
- `MarkdownRenderer` can replace the default rich markdown renderer when a host needs a different rendering policy.
- `backButton` configures or hides page-level navigation.
- `shell` controls whether the component owns the outer page shell, which supports embedded layouts without nested main containers.
- Legal metadata is displayed through a single stamp format: version, effective date, or both joined by a middle dot.

## State and Failure Semantics

The detail hook distinguishes three important outcomes:

1. **Loading**: the page displays a first-fold markdown skeleton and holds the subtitle rather than showing fallback copy prematurely.
2. **Unavailable**: a successful `404` produces no document and renders the configured empty state. This represents a document that is not published yet.
3. **Failure**: non-success responses, malformed payloads, and fetch failures produce an error state and may include a contact link.

Requests are guarded by a monotonic request identifier. If a document type, endpoint, or retry changes while an earlier request is still in flight, only the newest request may update state. This prevents an old document from replacing the selected document.

## Runtime Dependencies

The module is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by this repository. It delegates to shared library facilities for authenticated content fetching, loading scopes, page layout, markdown rendering, FAQ display, and data synchronization presentation. The application-specific host is responsible for exposing compatible legal endpoints and supplying any host-specific renderer or navigation behavior.

## Maintenance Notes

When changing the legal-document payload, update both the summary and detail normalization paths. Preserve the distinction between unpublished documents and failed requests, keep endpoint overrides compatible with embedded deployments, and retain stale-response protection when changing request scheduling. New legal document types should be added to the hub's API response rather than hard-coded into the shared page.

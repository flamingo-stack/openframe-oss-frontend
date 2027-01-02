# Legal Document Page

The Legal Document Page module provides a reusable, markdown-backed page for privacy policies, terms of service, and other legal documents. It centralizes document loading, title resolution, version and effective-date presentation, loading skeletons, error and empty states, contact links, navigation, synchronization metadata, and optional host-provided page layout and markdown rendering.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. Its implementation is maintained in the [Legal Document Page source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/legal-document/legal-document-page.tsx).

## Purpose and Scope

Legal Document Page replaces separate, near-identical privacy-policy and terms-of-service page implementations with one configurable page component. The caller identifies the document using `docType` and supplies only the copy or integration overrides that differ between document types.

The module is responsible for:

- Loading a document through `useLegalDocs`.
- Optionally resolving a display title from the host's legal-document list through `useLegalDocuments`.
- Supporting server-rendered or otherwise preloaded data through `initialData`.
- Rendering markdown through an injectable renderer.
- Showing a consistent title, subtitle, back button, synchronization line, document body, FAQ section, and page shell.
- Presenting distinct loading, request-error, and no-document states.
- Providing an optional mail contact link in error and empty states.
- Supporting embedded layouts that already own the page shell or navigation chrome.

It does not define the legal-document API itself, persist legal content, or implement markdown parsing. Those responsibilities remain with the legal-document hooks, the host API, and the selected markdown renderer.

## Module Position in the Frontend

OpenFrame OSS Frontend consumes Legal Document Page from the OpenFrame OSS Library's frontend-core package. At runtime, the page combines the library's legal-document hooks and shared UI primitives with host-configurable endpoints and rendering behavior.

```mermaid
flowchart LR
    HostApp["OpenFrame OSS Frontend Host"] --> LegalPage["Legal Document Page"]
    LegalPage --> DocsHook["useLegalDocs"]
    LegalPage --> ListHook["useLegalDocuments"]
    LegalPage --> Markdown["Markdown Renderer"]
    LegalPage --> SharedUI["Shared Page UI"]
    DocsHook --> DocumentApi["Document Endpoint"]
    ListHook --> DocumentsApi["Documents List Endpoint"]
    Markdown --> DocumentBody["Rendered Legal Content"]
```

The component is part of the shared component family under `components/shared/legal-document`. The adjacent `useLegalDocs` and `useLegalDocuments` modules are the integration boundary for document retrieval; Legal Document Page consumes their results rather than duplicating fetch logic.

## Architecture Overview

The component is a client-side React component. Its orchestration can be divided into five layers:

1. **Configuration** — `LegalDocumentPageProps` identifies the document and supplies endpoint, copy, navigation, shell, and renderer overrides.
2. **Document resolution** — `useLegalDocs` loads the selected document, while `useLegalDocuments` can supply a title from the host's list.
3. **Presentation state** — loading scope and hook state determine whether the page shows a skeleton, error, document, or empty state.
4. **Shared layout** — `PageShell`, `PageLayout`, `DataSyncLine`, `LoadingRegion`, typography, links, and FAQ provide consistent application presentation.
5. **Markdown rendering** — the default `RichMarkdownRenderer` can be replaced with any component matching `LegalDocumentMarkdownRendererProps`.

```mermaid
flowchart TD
    Props["Legal Document Page Props"] --> Resolve["Resolve Document And Title"]
    Resolve --> LoadingDecision{"Loading?"}
    LoadingDecision -->|"Yes"| Skeleton["Legal Document Skeleton"]
    LoadingDecision -->|"No"| ErrorDecision{"Request Error?"}
    ErrorDecision -->|"Yes"| ErrorState["Error State And Optional Contact"]
    ErrorDecision -->|"No"| DataDecision{"Document Available?"}
    DataDecision -->|"Yes"| Renderer["Markdown Renderer"]
    DataDecision -->|"No"| EmptyState["Empty State And Optional Contact"]
    Skeleton --> Layout["Page Layout"]
    ErrorState --> Layout
    Renderer --> Layout
    EmptyState --> Layout
    Layout --> Sync["Synchronization Metadata"]
    Sync --> FAQ["Shared Page FAQ"]
    FAQ --> ShellDecision{"Shell Enabled?"}
    ShellDecision -->|"Yes"| PageShellNode["Page Shell"]
    ShellDecision -->|"No"| HostContainer["Host Layout Container"]
```

## Core Components and Symbols

### `LegalDocumentMarkdownRendererProps`

This interface defines the contract for an injected markdown renderer:

- `content` — the document body to render.
- `sectionIds` — optional heading metadata containing an `id`, `title`, and heading `level` for each section.
- `demoteMarkdownH1ToH2` — optional renderer instruction used by the page to prevent the document's own H1 from competing with the page-level title.

`LegalDocumentPage` invokes the renderer with the loaded content, the document's section metadata, and `demoteMarkdownH1ToH2` set to `true`.

The default renderer is `RichMarkdownRenderer`. A host can provide another renderer when it needs behavior that differs from the library default, such as richer embeds or a platform-specific markdown pipeline.

### `LegalDocumentPageProps`

The props interface exposes the page's identity, content, presentation, and integration controls.

#### Document Identity and Copy

| Prop | Type | Default | Behavior |
|---|---|---:|---|
| `docType` | `string` | Required | Identifies the document and drives the default document endpoint and error-log prefix used by the legal-document hook. |
| `title` | `string` | Derived | Explicit heading override. If absent, the page uses loaded document data, then the legal-document list. |
| `fallbackDescription` | `string` | `''` | Subtitle used only when the document has neither version nor effective date. |
| `contactEmail` | `string` | Absent | Adds contact information to error and empty states. |
| `errorContactPrompt` | `string` | `For questions about this document, please contact:` | Prompt displayed above the error-state contact link. |
| `errorTitle` | `string` | `Unable to load <title>` | Error block heading. |
| `emptyStateMessage` | `string` | `<title> is not available at this time.` | Message shown when the request succeeds without a document. |

#### Data and Endpoint Integration

| Prop | Type | Default | Behavior |
|---|---|---:|---|
| `initialData` | `LegalDocument \| null` | `null` | SSR-prepared or otherwise preloaded document data. |
| `apiEndpoint` | `string` | Hook default | Overrides the default `/api/legal/<docType>` endpoint. |
| `documentsEndpoint` | `string` | Absent | Enables lookup of the host's legal-document list and its title for the current `docType`. |

The list hook is enabled only when `documentsEndpoint` is truthy. This allows a host to avoid the list request when the page already knows its title or does not need list-backed title resolution.

#### Rendering and Navigation

| Prop | Type | Default | Behavior |
|---|---|---:|---|
| `MarkdownRenderer` | `ComponentType<LegalDocumentMarkdownRendererProps>` | `RichMarkdownRenderer` | Replaces the default markdown renderer. |
| `backButton` | `{ label?: string; href?: string } \| false` | Back to home, `/` | Configures the back action or hides it when set to `false`. |
| `shell` | `boolean` | `true` | Renders a standalone `PageShell` when true. When false, renders the page content inside the host-compatible `page-shell-content` container. |

### `legalDocumentStampLabel`

`legalDocumentStampLabel` creates the shared document stamp used as the page subtitle. It accepts a value containing `version` and `effectiveDate` and returns one of the following forms:

- `Version 1.0 · Effective October 14, 2026` when both values are present.
- `Version 1.0` when only the version is present.
- `Effective October 14, 2026` when only the effective date is present.
- `null` when neither value is present.

The function filters absent values rather than emitting dangling separators. Its `LegalDocument` input is intentionally narrowed with `Pick`, which keeps the formatting helper independent of unrelated document fields.

## Rendering Lifecycle

### Initial Resolution

The component starts with the document type, optional initial data, and endpoint overrides. It calls `useLegalDocs(docType, { initialData, apiEndpoint })`. If a documents-list endpoint is provided, it also calls `useLegalDocuments({ apiEndpoint: documentsEndpoint, enabled: Boolean(documentsEndpoint) })`.

The heading is resolved in this order:

1. Explicit `title` prop.
2. `data.title` from the loaded document.
3. The matching entry's `title` from the legal-document list.
4. The temporary fallback `Legal document`.

This order lets a host display a meaningful title from its list even while the document body is unavailable. During loading, the heading enters its loading form only when no known title exists.

### Loading State

Loading is true when either the page's loading scope is active or `useLegalDocs` reports that it is fetching. While loading:

- The subtitle is deliberately held rather than replaced by `fallbackDescription`.
- `DataSyncLine` renders its loading form.
- The document body is replaced with `LegalDocumentSkeleton`.
- The skeleton uses `LoadingRegion` with the accessible label `Loading the document`.
- The markdown engine draws a title row and three first-fold sections.

The fixed skeleton depth is represented by `LEGAL_DOCUMENT_SKELETON_SECTIONS`, whose value is `3`. This keeps the loading surface visually useful without attempting to draw the full length of a potentially long legal document.

```mermaid
sequenceDiagram
    participant Host as Host Page
    participant Page as Legal Document Page
    participant Docs as useLegalDocs
    participant List as useLegalDocuments
    participant API as Legal API
    Host->>Page: Render with docType and optional overrides
    Page->>Docs: Request document data
    Page->>List: Request list when documentsEndpoint exists
    Docs->>API: Fetch document endpoint
    API-->>Docs: Loading or document result
    List-->>Page: Optional title list
    Page-->>Host: Render skeleton while loading
    Docs-->>Page: Document, error, or no document
    Page-->>Host: Render resolved state
```

### Loaded Document State

When `data` is available and no error is present:

1. The subtitle becomes the value from `legalDocumentStampLabel(data)`, or `fallbackDescription` when the stamp is null.
2. `DataSyncLine` receives `{ source: 'github', syncedAt: data.lastSynced }`.
3. `MarkdownRenderer` receives the document content and section metadata.
4. The renderer is instructed to demote the document H1 to H2.
5. The shared FAQ remains below the document content.

The page-level title and the document body title are therefore kept distinct. The page title is controlled by the resolved page title, while the renderer receives the demotion instruction for a document that includes its own H1.

### Error State

When the document hook reports an error, the page renders a centered error region containing:

- A bordered error block using the application's error color tokens.
- The configured or generated error title.
- The error value returned by the hook.
- An optional contact prompt and `mailto:` link when `contactEmail` is provided.

The email URL is produced through the shared `mailtoHref` utility rather than assembled directly in the component. The contact address is rendered as the link text and is styled as an accent link.

### Empty State

When loading has finished, no error exists, and no document data is available, the page renders a centered empty state. It uses the configured message or the generated default based on the resolved title. If `contactEmail` is supplied, it adds a second line directing the reader to contact that address.

An empty result is distinct from an error: it indicates that the request completed without a document, while the error state indicates a failed load.

## Layout and Navigation

The page creates a `PageLayout` containing the title block, optional subtitle, back action, synchronization line, document content, and FAQ.

### Back Button

The back-button behavior mirrors the shared development-section page pattern:

- Omitting `backButton` creates a `Back to home` action that routes to `/`.
- Providing `label` changes the visible label.
- Providing `href` changes the destination.
- Passing `false` removes the back button entirely, which is appropriate when an embed host owns navigation chrome.

Navigation uses the library's router shim, so the component remains compatible with the host's routing environment.

### Page Shell Modes

With the default `shell={true}`, the component wraps the layout in `PageShell` and can render as a standalone page. With `shell={false}`, it returns the inner layout inside `page-shell-content`, allowing a parent application or embed surface to provide the outer page container without creating a nested main page shell.

The content column is full width, has a zero minimum width, and remains flexible inside the responsive row. This prevents wide markdown content such as tables from forcing the layout column to size itself unexpectedly.

## Data Flow and State Model

```mermaid
flowchart TD
    Start["Render Legal Document Page"] --> Inputs["Read Props And Loading Scope"]
    Inputs --> FetchDocument["useLegalDocs"]
    Inputs --> FetchList["useLegalDocuments When Enabled"]
    FetchDocument --> ResolveTitle["Resolve Explicit, Document, List, Or Fallback Title"]
    FetchList --> ResolveTitle
    ResolveTitle --> IsLoading{"Loading Scope Or Fetching?"}
    IsLoading -->|"Yes"| HoldSubtitle["Hold Subtitle And Show Skeleton"]
    IsLoading -->|"No"| HasError{"Error Present?"}
    HasError -->|"Yes"| ContactError["Show Error And Optional Mail Link"]
    HasError -->|"No"| HasData{"Data Present?"}
    HasData -->|"Yes"| Stamp["Build Version And Effective Date Stamp"]
    Stamp --> RenderContent["Render Markdown Content"]
    HasData -->|"No"| ContactEmpty["Show Empty Message And Optional Mail Link"]
    HoldSubtitle --> Finish["Render Shared FAQ And Page Container"]
    ContactError --> Finish
    RenderContent --> Finish
    ContactEmpty --> Finish
```

The component does not maintain a separate local document state machine. It derives its presentation directly from hook output and loading scope. This keeps server-prepared data, client fetching, and host loading overlays aligned with the same rendering rules.

## Markdown Renderer Contract

The default renderer is suitable for the library's standard legal markdown. Hosts can inject a renderer when they need richer or application-specific behavior. The injected component must accept the following values:

```typescript
interface LegalDocumentMarkdownRendererProps {
  content: string;
  sectionIds?: Array<{ id: string; title: string; level: number }>;
  demoteMarkdownH1ToH2?: boolean;
}
```

The page supplies `sectionIds` from `data.sections` and falls back to an empty array when the document has no section metadata. This lets renderers build a table of contents or heading navigation without re-parsing the document solely to discover section identifiers.

A custom renderer should preserve the page's document semantics, including the H1 demotion request. Rich rendering features should also follow the host surface's media and sanitization policies.

## Endpoint Configuration

The default document endpoint is derived from `docType` as `/api/legal/<docType>`, through `useLegalDocs`. `apiEndpoint` replaces that endpoint when a reverse proxy, alternate API route, or embedded host supplies the document elsewhere.

`documentsEndpoint` is independent of `apiEndpoint`. It controls the optional list request used to resolve a title by `docType`. This separation is useful when the document body and document catalog are exposed by different routes.

The component passes endpoint values to hooks instead of concatenating request URLs itself. Endpoint validation, transport behavior, caching, and response interpretation therefore remain centralized in the legal-document hooks.

## Accessibility and User Experience

The module includes several user-facing safeguards:

- Loading content is wrapped in `LoadingRegion` with the label `Loading the document`.
- Error and empty states are text-based and centered for clear scanning.
- Contact addresses use a semantic mail link generated by `mailtoHref`.
- The title remains meaningful when a list entry can identify the document even if its body fails to load.
- The page title and document H1 are coordinated through `demoteMarkdownH1ToH2`.
- The loading subtitle row is kept in place so the title area does not shift when document metadata arrives.
- Responsive width constraints prevent long tables and other markdown content from collapsing the surrounding layout.

## Integration Guidance

A minimal host integration supplies a document type:

```tsx
<LegalDocumentPage docType="privacy-policy" />
```

A host with preloaded data and a custom endpoint can provide both without changing the page's rendering model:

```tsx
<LegalDocumentPage
  docType="terms-of-service"
  title="Terms of Service"
  initialData={initialDocument}
  apiEndpoint="/legal/terms-of-service"
  fallbackDescription="The terms governing use of the service."
  contactEmail="legal@example.com"
/>
```

An embedded surface can avoid both the standalone shell and the default navigation action:

```tsx
<LegalDocumentPage
  docType="privacy-policy"
  documentsEndpoint="/api/legal"
  backButton={false}
  shell={false}
/>
```

These examples illustrate supported prop combinations; the host remains responsible for supplying valid endpoints and data in the shapes expected by the legal-document hooks.

## Failure Modes and Operational Considerations

### Unknown Title During Loading

If neither the explicit title, document data, nor document list has supplied a title, the page uses `Legal document` and marks the heading as loading. Once a title becomes available, the heading updates without requiring a separate title-fetching path.

### Document Request Failure

A failed document request does not fall through to the empty state. The returned error is displayed in the error block, and the optional contact information is shown when configured.

### Successful Request With No Document

A successful request without document data renders the empty state. This is intentionally separate from request failure so hosts can distinguish unavailable content from a transport or server problem.

### Missing Version and Effective Date

If the document does not define either metadata field, the component uses `fallbackDescription` as the subtitle. During loading, it does not show that fallback because the document's own stamp may still be pending.

### Embed Layout Ownership

Hosts embedding the page should set `shell={false}` when they already provide the outer page container. They should set `backButton={false}` when the host owns navigation controls. Using both defaults inside an embed can create duplicated layout or navigation affordances.

## Testing Priorities

Tests for this module should focus on observable behavior rather than implementation details:

- Explicit title takes precedence over document and list titles.
- Document title takes precedence over list title when no explicit title is supplied.
- List title is used when the document body is still unavailable.
- The fallback title is used only when no title source is available.
- `legalDocumentStampLabel` formats both metadata fields, either field alone, and neither field.
- The loading state renders the loading region and does not show fallback subtitle text.
- Loaded data reaches the markdown renderer with section IDs and H1-demotion enabled.
- Errors render the configured title, returned error, and optional contact link.
- Empty results render the generated or configured message and optional contact link.
- Back-button defaults, overrides, and hidden behavior work as documented.
- `shell={false}` avoids the standalone page shell.
- The document-list hook is disabled when `documentsEndpoint` is absent.

## Source and Dependency Notes

Legal Document Page is not implemented directly in the OpenFrame OSS Frontend application source shown here. It is assembled at runtime from the `@flamingo-stack/openframe-frontend-core` dependency published by OpenFrame OSS Library. The repository ecosystem records the frontend-core package at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

The page also relies on shared library concerns for legal-document fetching, router shims, markdown rendering, page layout, loading state, typography, FAQ presentation, and mailto URL construction. Keeping those concerns behind existing hooks and primitives is what allows the same Legal Document Page to run in a full application page and in an embedded host surface.

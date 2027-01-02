# Doc Source Types

The Doc Source Types module defines the shared contracts used to represent documentation trees, document content, source-specific data access, link resolution, and rendering callbacks. It is implemented in the OpenFrame OSS Library and consumed by OpenFrame OSS Frontend applications through the `@flamingo-stack/openframe-frontend-core` artifact.

The module provides one source-neutral vocabulary for document viewers such as the knowledge base, data room, and future documentation sources. It replaces source-specific node and content shapes with a common model that can support both Markdown and rich document formats.

## Module Location And Ownership

The types are defined in the OpenFrame OSS Library rather than directly in this repository:

- **Package:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** [`doc-source.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/doc-source.ts)
- **Consumed by:** OpenFrame OSS Frontend applications and doc-viewer consumers
- **Role:** Compile-time contracts and renderer integration types

The frontend consumes the library through the pinned package reference recorded for this repository:

```text
https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124
```

## Purpose And Design Goals

Doc Source Types addresses several integration problems:

1. **Common tree representation:** Files and folders from different sources are represented by `DocNode`.
2. **Renderer flexibility:** `documentType` lets viewers choose Markdown or rich-content rendering without redefining source-specific unions.
3. **Consistent content delivery:** `DocContent` carries the fields needed by Markdown and rich-document renderers in one response shape.
4. **Replaceable storage backends:** `DocSourceDal` standardizes structure and content retrieval while remaining independent of a concrete Supabase client type.
5. **Source-aware navigation:** `DocSourceId` identifies the registry entry associated with a document viewer.
6. **Centralized link handling:** `ResolveLinkResult` and `DocRenderHandlers.onResolveLink` allow relative and internal links to be resolved through the embedder or hub.

## Architecture Overview

The module sits between document-source data access and the document viewer. A source-specific data-access implementation produces the shared models, while the viewer supplies the render handlers to a consumer renderer.

```mermaid
flowchart LR
    Source["Documentation Source"] --> Dal["DocSourceDal"]
    Dal --> Structure["DocNode Tree"]
    Dal --> Content["DocContent"]
    Structure --> Viewer["DocViewer"]
    Content --> Viewer
    Viewer --> Handlers["DocRenderHandlers"]
    Handlers --> Renderer["Markdown Or Rich Renderer"]
    Renderer --> Resolver["Resolve Link Endpoint"]
    Resolver --> Result["ResolveLinkResult"]
    Result --> Renderer
```

The contracts deliberately separate responsibilities:

- A **DAL** retrieves structure and content.
- A **viewer** selects a node and coordinates navigation.
- A **renderer** displays Markdown or rich content.
- A **link resolver** translates raw href values into source-aware document paths.
- **Render handlers** connect viewer navigation and link resolution to the renderer.

## Core Type Inventory

| Type | Kind | Responsibility |
| --- | --- | --- |
| `DocNode` | Interface | Represents one file or folder in a documentation tree. |
| `DocumentType` | Type alias | Provides the non-nullable document-type union for renderer maps. |
| `DocContent` | Interface | Carries document text, sections, metadata, and optional rich-content fields. |
| `DocSourceDal` | Generic interface | Defines structure and content retrieval for a documentation source. |
| `DocSourceId` | String-literal union | Narrows the registry identifiers accepted by the viewer. |
| `ResolveLinkResult` | Interface | Describes the result of resolving an href against a document source. |
| `DocRenderHandlers` | Interface | Supplies navigation and asynchronous link-resolution callbacks to renderers. |

## `DocNode`: Documentation Tree Entries

`DocNode` is the canonical tree node. It is used for both folders and documents, so consumers can build a single navigation model regardless of the underlying source.

### Required Fields

- `id: string` uniquely identifies the node in the source.
- `name: string` is the display name shown in navigation.
- `slug: string` is the source-relative or URL-friendly identifier.
- `path: string` is the document path used for selection and content lookup.
- `type: 'file' | 'folder'` distinguishes leaf documents from containers.

### Optional Fields

- `hasReadme?: boolean` marks a folder or source entry with an associated README.
- `sortOrder?: number` supplies a per-row ordering value. The source comments identify this as primarily data-room metadata.
- `documentType?: 'markdown' | 'pdf' | 'google_sheet' | 'figma' | 'file'` selects the renderer family. An omitted value is treated as `markdown`.
- `children?: DocNode[]` contains nested entries, normally for folders.

The `documentType` discriminator supports these formats:

| Value | Intended handling |
| --- | --- |
| `markdown` | Render text content and sections as Markdown. |
| `pdf` | Render or link to a PDF asset. |
| `google_sheet` | Render or open a Google Sheet-backed document. |
| `figma` | Render or open a Figma-backed document. |
| `file` | Render or download a generic file asset. |

```mermaid
flowchart TD
    Root["DocNode: Folder"] --> ChildFolder["DocNode: Folder"]
    Root --> MarkdownFile["DocNode: File, Markdown"]
    ChildFolder --> PdfFile["DocNode: File, PDF"]
    ChildFolder --> ExternalFile["DocNode: File, Google Sheet, Figma, Or File"]
```

### Default Document Type

`documentType` is optional for compatibility with Markdown-first sources. Consumers must interpret `undefined` as `markdown` rather than treating it as an unsupported format. This default applies to both `DocNode` and the corresponding `DocContent` payload.

## `DocumentType`: Renderer Map Key

`DocumentType` is a named alias for the non-nullable `DocNode['documentType']` union. It prevents consumers from duplicating the literal union or reaching into the `DocNode` definition when creating renderer registries.

A renderer map can therefore be conceptually keyed by the five supported values:

```typescript
type RendererMap = Record<DocumentType, RenderDocument>;
```

The alias is a type-level convenience only. It does not add runtime behavior or change the `DocNode` payload.

## `DocContent`: Renderer Input

`DocContent` is the response shape returned by `DocSourceDal.getContent`. It combines the common fields required by every viewer with optional fields for source-specific and rich-document rendering.

### Common Fields

- `content: string` contains the document body or content payload.
- `sections: Array<{ id: string; title: string; level: number }>` contains section metadata for navigation, anchors, or a table of contents.
- `path: string` identifies the content location.
- `documentType?: DocNode['documentType']` repeats the renderer discriminator. Omitted values default to Markdown.

Each section includes:

- `id` for stable anchor or navigation references
- `title` for display
- `level` for heading hierarchy

### Markdown Metadata

- `brokenLinks?: string[]` records links that could not be resolved while processing Markdown content. A renderer can use this field for diagnostics or a broken-link indicator.

### Rich-Content Metadata

The following fields are optional because Markdown documents do not require them:

- `fileUrl?: string` points to an accessible file representation.
- `externalUrl?: string` points to an external document provider.
- `mimeType?: string` identifies the asset media type.
- `fileName?: string` provides the source file name.
- `fileSize?: number` reports the file size when known.
- `publishedAt?: string` contains an ISO timestamp for SEO `datePublished` metadata.
- `updatedAt?: string` contains an ISO timestamp for SEO `dateModified` metadata.
- `sync?: DataSync` describes where a synchronized document is mirrored from and when it was last read.

The optional design lets one viewer fetch a single content shape while choosing behavior from `documentType`.

## `DataSync` Integration

`DocContent.sync` imports the shared `DataSync` type from the library's data-sync types. It is intended for synchronized document sources, especially when the viewer needs to show a shared synchronization line.

```mermaid
flowchart LR
    SyncedRow["Synchronized Source Row"] --> Sync["DataSync"]
    Sync --> Content["DocContent.sync"]
    Content --> Viewer["Document Viewer"]
    Viewer --> SyncLine["Shared Sync Line"]
```

A source that does not synchronize content can omit `sync` without changing the rest of the `DocContent` contract.

## `DocSourceDal`: Data-Access Contract

`DocSourceDal<Client = unknown>` defines the minimum operations required from a document source:

```typescript
interface DocSourceDal<Client = unknown> {
  getStructure(client: Client): Promise<DocNode[]>;
  getContent(client: Client, path: string): Promise<DocContent | null>;
}
```

### `getStructure`

`getStructure(client)` returns the complete or source-appropriate `DocNode` tree. It is asynchronous because the implementation may query a database, call an API, or assemble a tree from synchronized records.

### `getContent`

`getContent(client, path)` retrieves the content associated with a selected path. The `null` result is intentional and represents a missing, inaccessible, or no-longer-available document without forcing every caller to catch an exception for normal absence.

### Generic Client Design

The generic `Client` defaults to `unknown`. This keeps the shared library independent of `@supabase/supabase-js` while allowing an application to specialize the interface with its actual client type:

```typescript
type AppDocSourceDal = DocSourceDal<SupabaseClient>;
```

The interface does not prescribe how authentication, caching, retries, or error translation are implemented. Those concerns remain in the source-specific DAL or its caller.

## `DocSourceId`: Source Registry Identity

`DocSourceId` is the type-only registry union:

- `openframe-docs`
- `data-room-docs`
- `company-policies`

The identifier flows into `DocRenderHandlers.sourceId` so a consumer can make source-aware link-resolution requests without casting an arbitrary string.

Adding a new source requires two coordinated changes:

1. Add its identifier to the `DocSourceId` union.
2. Register the same identifier in the hub's `DOC_SOURCES` registry.

The shared library does not reach into or own the registry. The union provides compile-time narrowing while the application registry supplies runtime configuration.

## `ResolveLinkResult`: Link Resolution Outcome

`ResolveLinkResult` describes the result returned by a resolve-link endpoint. The renderer uses the combination of `success` and the optional discriminator fields to decide whether to navigate, expand a folder, or display a broken-link state.

| Field | Type | Meaning |
| --- | --- | --- |
| `success` | `boolean` | Indicates whether the href was resolved. |
| `resolvedPath?` | `string` | Source-relative path to navigate to when resolution succeeds. |
| `type?` | `string` | Resolved target classification supplied by the endpoint. |
| `action?` | `string` | Suggested renderer or navigation action. |
| `error?` | `string` | Machine-readable or concise failure information. |
| `message?` | `string` | User-facing or diagnostic explanation. |

The type intentionally remains open-ended for `type` and `action`, allowing the endpoint and renderer to evolve without changing the shared base contract.

## `DocRenderHandlers`: Viewer-to-Renderer Boundary

`DocRenderHandlers` is passed to a consumer's `renderContent` callback. It is the integration boundary between the generic viewer shell and source-specific rendering logic.

### Navigation Callback

`onInternalLinkClick(path, options?)` handles navigation to a path already understood by the document source. The optional flags are:

- `expandFolder?: boolean` requests expansion of a folder while navigating.
- `fromInternalLink?: boolean` records that navigation originated inside rendered content.

### Current Path

`currentPath` identifies the document currently being rendered. It is supplied to link resolution so a relative href can be interpreted against its source document.

### Source Identity

`sourceId` identifies the active documentation source using `DocSourceId`. A resolver can use it to disambiguate identical paths that belong to different source trees.

### Asynchronous Link Resolution

`onResolveLink?(href, currentPath)` accepts the raw href and the current document path, then returns a `Promise<ResolveLinkResult>`. The viewer can auto-wire this callback when it knows a resolve-link endpoint through one of these mechanisms:

- a `resolveLinkEndpoint` property
- `ChatRuntime.endpoints.docsResolveLinkUrl`
- the `/api/docs/resolve-link` default

Consumers should pass the callback into their Markdown renderer's `onResolveLink` option. Without this handoff, relative references such as `./intro.md` may be fetched literally and result in a 404 instead of being translated to a source tree path.

```mermaid
sequenceDiagram
    participant Viewer as DocViewer
    participant Renderer as Content Renderer
    participant Resolver as Resolve Link Endpoint
    participant Navigation as Internal Navigation
    Viewer->>Renderer: renderContent(content, handlers)
    Renderer->>Viewer: onResolveLink(href, currentPath)
    Viewer->>Resolver: POST href, currentPath, sourceId
    Resolver-->>Viewer: ResolveLinkResult
    alt Resolution succeeds
        Viewer->>Navigation: onInternalLinkClick(resolvedPath)
        Navigation-->>Viewer: Select or expand target
    else Resolution fails
        Viewer-->>Renderer: Broken-link result
    end
```

## End-To-End Data Flow

A typical document-viewing flow is:

1. The application selects a registered `DocSourceDal` and supplies its client.
2. The DAL returns a `DocNode[]` structure.
3. The viewer displays the tree and tracks a selected `path`.
4. The viewer asks the DAL for `DocContent` for that path.
5. The viewer chooses a renderer from `documentType`, defaulting to Markdown.
6. The viewer passes `DocRenderHandlers` to the renderer.
7. The renderer uses `onInternalLinkClick` for known paths and `onResolveLink` for raw href values.
8. The resolver returns a `ResolveLinkResult`, which drives navigation or broken-link presentation.

```mermaid
flowchart TD
    Start["Open Documentation Viewer"] --> LoadTree["DAL.getStructure"]
    LoadTree --> ShowTree["Render DocNode Tree"]
    ShowTree --> Select["Select Path"]
    Select --> LoadContent["DAL.getContent"]
    LoadContent --> Found{{"Content Found?"}}
    Found -->|"No"| Empty["Show Missing Content State"]
    Found -->|"Yes"| Choose{{"Document Type"}}
    Choose -->|"Markdown Or Undefined"| Markdown["Markdown Renderer"]
    Choose -->|"PDF, Google Sheet, Figma, Or File"| Rich["Rich Document Renderer"]
    Markdown --> Handlers["Use DocRenderHandlers"]
    Rich --> Handlers
    Handlers --> Rendered["Rendered Document"]
```

## Compatibility And Invariants

Consumers should preserve these invariants:

- Treat an absent `documentType` as `markdown`.
- Use `path`, not only `slug`, for content retrieval and navigation because `path` is the DAL lookup key.
- Keep `sourceId` aligned with the runtime source registry.
- Pass the current document path to link resolution for relative href support.
- Handle `getContent` returning `null` as a normal missing-content case.
- Keep rich-content fields optional when implementing Markdown-only sources.
- Preserve ISO timestamp formatting for `publishedAt` and `updatedAt` when those values are provided.
- Avoid coupling the shared DAL contract to a concrete database client.

## Extension Guidance

### Adding A Document Format

To add a new document format:

1. Extend the `documentType` literal union in `DocNode`.
2. Re-evaluate the `DocumentType` renderer map, which derives from that union automatically.
3. Ensure `DocContent` includes any format-specific metadata as optional fields.
4. Add viewer and renderer behavior for the new discriminator.
5. Confirm that source-specific DALs can populate the required content fields.

### Adding A Documentation Source

To add a source:

1. Add its registry identifier to `DocSourceId`.
2. Register the identifier in the runtime `DOC_SOURCES` registry.
3. Implement `DocSourceDal` for the source's client and storage system.
4. Return a valid `DocNode` tree from `getStructure`.
5. Return `DocContent` or `null` from `getContent`.
6. Configure link resolution so the source identifier is included in resolver requests.

### Adding Renderer Metadata

Prefer optional fields in `DocContent` when metadata is not universal across sources. This maintains compatibility with existing Markdown sources and prevents each renderer from inventing a parallel response shape.

## Operational Considerations

Doc Source Types contains no runtime fetching, caching, persistence, or rendering implementation. It cannot validate that a path exists, that a URL is safe, or that a timestamp is correctly formatted. Those responsibilities belong to the DAL, endpoint, viewer, and renderer implementations that consume these contracts.

The types do, however, establish the boundaries where those concerns meet. Keeping those boundaries stable allows new document sources and renderer formats to be added without duplicating the core tree, content, and navigation models.

## Summary

Doc Source Types is the shared type layer for OpenFrame documentation viewers. `DocNode` models navigation, `DocContent` models renderer input, `DocSourceDal` abstracts source access, `DocSourceId` carries registry identity, `ResolveLinkResult` standardizes link outcomes, and `DocRenderHandlers` connects viewer behavior to consumer renderers. Together they provide a source-neutral foundation for Markdown and rich-document experiences across the frontend.

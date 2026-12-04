# Types Doc Source

The Types Doc Source module defines the shared contracts used to represent documentation trees, retrieve document content, resolve links, and connect source-specific data-access layers to document viewers. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and consumed by the OpenFrame frontend's documentation surfaces, including knowledge-base and data-room viewers.

The module is type-only. It does not fetch data, render Markdown, access Supabase, or decide navigation behavior. Instead, it gives those layers a common vocabulary and a stable boundary between a document source and its viewer.

## Module Scope

The module centralizes the following concerns:

- Hierarchical document structure through `DocNode`.
- Document payloads and optional rich-media metadata through `DocContent`.
- A generic retrieval contract through `DocSourceDal`.
- Link-resolution responses through `ResolveLinkResult`.
- Viewer-to-consumer callbacks through `DocRenderHandlers`.
- Named discriminators through `DocumentType` and `DocSourceId`.

The canonical implementation is the upstream `doc-source.ts` file in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/doc-source.ts). The frontend consumes this library artifact rather than maintaining a second local copy of these contracts.

## Architectural Role

Types Doc Source sits between source-specific infrastructure and generic document presentation. A source implementation supplies a tree and content through `DocSourceDal`; a document viewer uses those values to build navigation and rendering; render handlers connect the viewer to application-specific navigation and link resolution.

```mermaid
flowchart LR
    Source["Documentation Source"] --> Dal["DocSourceDal"]
    Dal --> Structure["DocNode Tree"]
    Dal --> Content["DocContent"]
    Structure --> Viewer["Document Viewer"]
    Content --> Viewer
    Viewer --> Handlers["DocRenderHandlers"]
    Handlers --> Renderer["Consumer Renderer"]
    Handlers --> Resolver["Resolve Link Endpoint"]
    Content --> Sync["DataSync Metadata"]
```

### Separation Of Responsibilities

| Layer | Responsibility | Types Doc Source Role |
| --- | --- | --- |
| Source adapter | Reads a source-specific database, API, or storage system | Implements `DocSourceDal<Client>` |
| Data model | Describes folders, files, content, and metadata | Provides `DocNode` and `DocContent` |
| Viewer | Presents navigation and document content | Consumes the shared contracts |
| Consumer renderer | Renders Markdown or rich content | Receives `DocRenderHandlers` |
| Link endpoint | Maps authored links to source-tree paths | Returns `ResolveLinkResult` |
| Synchronization layer | Describes origin and freshness of mirrored content | Supplies optional `DataSync` in `DocContent.sync` |

## Type Relationships

`DocNode` describes where a document is in the source tree. `DocContent` describes what is returned when that path is opened. `DocRenderHandlers` supplies the context required to turn rendered links into navigation. `DocumentType` and `DocSourceId` narrow values used to select renderers and source-specific endpoints.

```mermaid
classDiagram
    class DocNode {
        +string id
        +string name
        +string slug
        +string path
        +file_or_folder type
        +boolean hasReadme
        +number sortOrder
        +DocumentType documentType
        +DocNode[] children
    }
    class DocContent {
        +string content
        +Section[] sections
        +string path
        +DocumentType documentType
        +string[] brokenLinks
        +string fileUrl
        +string externalUrl
        +string mimeType
        +string fileName
        +number fileSize
        +string publishedAt
        +string updatedAt
        +DataSync sync
    }
    class DocSourceDal {
        +getStructure(client) Promise~DocNode[]~
        +getContent(client, path) Promise~DocContent_null~
    }
    class DocRenderHandlers {
        +onInternalLinkClick(path, options) void
        +string currentPath
        +DocSourceId sourceId
        +onResolveLink(href, currentPath) Promise~ResolveLinkResult~
    }
    class ResolveLinkResult {
        +boolean success
        +string resolvedPath
        +string type
        +string action
        +string error
        +string message
    }
    class DataSync {
        +source metadata
        +timestamp lastRead
    }
    DocNode "1" o-- "0..*" DocNode : children
    DocContent "0..1" o-- "1" DataSync : sync
    DocSourceDal ..> DocNode : returns
    DocSourceDal ..> DocContent : returns
    DocRenderHandlers ..> ResolveLinkResult : resolves
```

## `DocNode`

`DocNode` is the normalized tree node for every supported document source. It supports both files and folders, allowing a viewer to use one navigation model regardless of whether the source is a knowledge base, data room, or another registered source.

### Required Fields

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Stable identity for the node. |
| `name` | `string` | Display name shown in navigation. |
| `slug` | `string` | Source-level or URL-friendly segment. |
| `path` | `string` | Canonical path used to retrieve or identify the node. |
| `type` | `'file' \| 'folder'` | Whether the node is a document or a container. |

### Optional Fields

| Field | Type | Meaning |
| --- | --- | --- |
| `hasReadme` | `boolean` | Indicates that a folder has an associated introductory document. |
| `sortOrder` | `number` | Per-row ordering value, primarily populated by data-room rows. |
| `documentType` | `DocumentType` | Rich-rendering discriminator. Undefined means Markdown. |
| `children` | `DocNode[]` | Nested nodes for a folder. |

A folder can contain child nodes, while a file normally terminates navigation. Consumers should still treat `children` as optional because a source may load structure lazily or omit an empty collection.

### Document Type Discriminator

The supported document types are:

- `markdown`: Default when `documentType` is absent.
- `pdf`: Rendered as a PDF document.
- `google_sheet`: Rendered or opened through a Google Sheets integration.
- `figma`: Rendered or opened through a Figma integration.
- `file`: Generic file handling.

`DocumentType` is the non-nullable alias of `DocNode['documentType']`. Renderer registries should use this alias rather than repeating the literal union.

## `DocContent`

`DocContent` is the payload returned by `DocSourceDal.getContent`. It deliberately combines Markdown fields and rich-content fields so a generic viewer can request content without knowing which source-specific representation it will receive.

### Core Content Fields

| Field | Type | Meaning |
| --- | --- | --- |
| `content` | `string` | Primary document body or source content. |
| `sections` | `Array<{ id: string; title: string; level: number }>` | Parsed heading structure used for navigation, scroll tracking, or a table of contents. |
| `path` | `string` | Canonical path of the returned document. |
| `documentType` | `DocNode['documentType']` | Rendering discriminator; absent means Markdown. |

### Markdown Metadata

| Field | Type | Meaning |
| --- | --- | --- |
| `brokenLinks` | `string[]` | Links that could not be resolved during content processing. |

The field is optional because not every source performs link analysis and rich documents may not contain Markdown links.

### Rich-Content Metadata

| Field | Type | Meaning |
| --- | --- | --- |
| `fileUrl` | `string` | URL for a stored file or asset. |
| `externalUrl` | `string` | URL for an externally hosted document. |
| `mimeType` | `string` | Media type of the underlying file. |
| `fileName` | `string` | Original or display filename. |
| `fileSize` | `number` | File size, when known. |

All rich-content fields are optional. This allows the same contract to represent Markdown-only content without manufacturing file metadata.

### Publication And Synchronization Metadata

`publishedAt` and `updatedAt` are ISO timestamp strings used by consumers for SEO metadata such as `datePublished` and `dateModified`. They are optional because the underlying source may not expose reliable timestamps.

`sync` contains optional `DataSync` information for mirrored document sources. It can identify where a document originated and when it was last read, allowing a shared viewer to display freshness information without knowing the source's storage schema.

## `DocSourceDal<Client>`

`DocSourceDal` is the data-access contract implemented by each document source. It is generic over `Client` so the shared library does not need to depend directly on `@supabase/supabase-js`. An application can specialize the generic with its concrete client type.

```typescript
interface DocSourceDal<Client = unknown> {
  getStructure(client: Client): Promise<DocNode[]>;
  getContent(client: Client, path: string): Promise<DocContent | null>;
}
```

### `getStructure`

`getStructure` receives a source client and returns the source's normalized root nodes. The result may contain folders, files, or both. The adapter is responsible for translating source-specific rows into `DocNode` values, including canonical paths and any source-specific ordering.

### `getContent`

`getContent` receives a source client and a canonical path. It returns a `DocContent` payload when the path exists, or `null` when the source cannot find a document at that path. Returning `null` gives the viewer a typed not-found outcome without forcing every adapter to throw an exception for normal absence.

### Adapter Boundary

```mermaid
sequenceDiagram
    participant Viewer as Document Viewer
    participant Adapter as Source DAL
    participant Client as Source Client
    Viewer->>Adapter: getStructure(client)
    Adapter->>Client: Read source hierarchy
    Client-->>Adapter: Source rows
    Adapter-->>Viewer: DocNode tree
    Viewer->>Adapter: getContent(client, path)
    Adapter->>Client: Read document payload
    Client-->>Adapter: Source content
    Adapter-->>Viewer: DocContent or null
```

## `DocSourceId`

`DocSourceId` is the registry identifier passed through viewer callbacks and link resolution. The current type-only union contains:

- `openframe-docs`
- `data-room-docs`
- `company-policies`

The library does not own the source registry. The application registry must use the same identifiers and add a new identifier in both places when a new source is introduced. Keeping the union in the shared contract lets the viewer preserve source identity without requiring consumers to cast an arbitrary string.

## `ResolveLinkResult`

`ResolveLinkResult` models the response from a link-resolution endpoint. A result is interpreted primarily through `success` and, when successful, `type` and `action`.

| Field | Type | Meaning |
| --- | --- | --- |
| `success` | `boolean` | Whether the raw link was resolved. |
| `resolvedPath` | `string` | Canonical path to navigate to when resolution succeeds. |
| `type` | `string` | Resolution classification used by the renderer. |
| `action` | `string` | Suggested viewer action, such as navigation or folder expansion. |
| `error` | `string` | Machine-readable failure information. |
| `message` | `string` | Human-readable failure information. |

Optional fields allow an endpoint to return useful diagnostics for failures while keeping successful responses compact.

### Link Resolution Flow

Relative links such as `./intro.md` cannot safely be treated as already-canonical paths. The viewer passes the raw href and current document path to `onResolveLink`, which delegates to the source-aware endpoint. The resolved result then determines whether the consumer navigates, expands a folder, or displays a broken-link state.

```mermaid
flowchart TD
    Markdown["Rendered Markdown Link"] --> Handler["onResolveLink"]
    Handler --> Endpoint["Resolve Link Endpoint"]
    Endpoint --> Decision{"Resolved?"}
    Decision -->|"yes"| Result["resolvedPath and action"]
    Decision -->|"no"| Failure["error or message"]
    Result --> Navigate["Navigate or Expand Folder"]
    Failure --> Broken["Show Broken Link State"]
```

## `DocRenderHandlers`

`DocRenderHandlers` is the callback context supplied to a consumer's `renderContent` function. It avoids an intermediate renderer interface: the page shell wires the callback directly to the consumer's rendering logic.

| Member | Type | Purpose |
| --- | --- | --- |
| `onInternalLinkClick` | `(path: string, options?) => void` | Navigates to an internal path and can request folder expansion or identify a click originating in content. |
| `currentPath` | `string` | Provides the path of the document currently being rendered. |
| `sourceId` | `DocSourceId` | Identifies the active source for source-aware link resolution. |
| `onResolveLink` | `(href: string, currentPath: string) => Promise<ResolveLinkResult>` | Resolves authored links into canonical source paths. |

`onResolveLink` is optional because a viewer may render content without an endpoint or may not need link resolution for a particular content type. When it is available, consumers should thread it directly into their Markdown renderer so relative links are resolved against the current document rather than fetched verbatim.

## End-To-End Content Flow

```mermaid
flowchart LR
    Registry["Source Registry"] --> Adapter["DocSourceDal"]
    Adapter --> Tree["DocNode Tree"]
    Tree --> Navigation["Tree Navigation"]
    Navigation --> Path["Selected Path"]
    Path --> Fetch["getContent"]
    Fetch --> Payload["DocContent"]
    Payload --> Type{"Document Type"}
    Type -->|"markdown"| MarkdownRenderer["Markdown Renderer"]
    Type -->|"pdf"| PdfRenderer["PDF Renderer"]
    Type -->|"google_sheet"| SheetRenderer["Google Sheets Renderer"]
    Type -->|"figma"| FigmaRenderer["Figma Renderer"]
    Type -->|"file"| FileRenderer["File Renderer"]
    MarkdownRenderer --> Handlers["DocRenderHandlers"]
    Handlers --> Navigation
```

## Compatibility And Defaults

The contracts are designed to support sources with different maturity levels:

- Missing `documentType` means `markdown`, preserving compatibility with existing Markdown sources.
- Missing rich-content fields are valid for Markdown-only sources.
- Missing `sync` is valid for documents that are not mirrored.
- Missing `children` is valid for leaf nodes, empty folders, and lazy-loaded trees.
- `getContent` may return `null` for a missing path instead of throwing.
- `DocSourceDal` defaults `Client` to `unknown`, keeping the library independent of a specific client implementation.

Consumers should normalize these defaults at the rendering boundary rather than requiring every source adapter to populate fields that are not meaningful for its data.

## Extension Guidance

When adding a document source:

1. Implement `DocSourceDal` using the application's client type.
2. Map source records into `DocNode` and use canonical paths consistently.
3. Return `DocContent` with `documentType` set only when the content is not Markdown.
4. Add the source identifier to `DocSourceId` and the application's source registry.
5. Provide a source-aware link-resolution endpoint when authored links need path translation.
6. Populate `sync`, `publishedAt`, and `updatedAt` only from trustworthy source metadata.
7. Keep renderer selection based on `DocumentType`, not on filename heuristics alone.

## Testing Considerations

Tests for adapters and viewers should cover:

- File and folder nodes, including nested `children`.
- Missing and explicit `documentType` values.
- Folder `hasReadme` and data-room `sortOrder` behavior.
- Successful content retrieval and `null` for an unknown path.
- Markdown content with sections and broken-link metadata.
- Rich content with file and external URL metadata.
- Source-specific `sourceId` propagation.
- Relative-link resolution using both `href` and `currentPath`.
- Failed resolution responses with actionable error or message fields.
- Optional synchronization and publication timestamps.

## Design Summary

Types Doc Source is a portability layer for documentation experiences. It standardizes the shape of document trees and content while leaving storage, networking, navigation policy, and rendering to the application. Its most important design choices are the generic DAL boundary, Markdown-compatible defaults, explicit rich-document discriminators, and source-aware link-resolution handlers. Together, these allow one document viewer architecture to support multiple content systems without duplicating source-specific types.

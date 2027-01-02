# Doc Path Utils

The Doc Path Utils module is the shared path-normalization boundary for document viewers. It converts document names into URL-oriented slugs, converts tree paths into stable DOM node identifiers, builds safe document route paths, and reconstructs canonical tree paths from route tails. It is implemented in the OpenFrame OSS Library and consumed by this repository's web application through the `@flamingo-stack/openframe-frontend-core` artifact.

The module is intentionally small, but it sits at the boundary between three representations of a document path:

- **Document names and tree keys**, which may contain spaces and mixed case.
- **Browser route paths**, whose segments must be safely encoded.
- **DOM and UI state identifiers**, which need stable, separator-free values.

Source implementation: [Doc Path Utils in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/doc-path-utils.ts).

## Module Role

Doc Path Utils provides one canonical implementation for path and slug operations used by document-source viewers, including knowledge-base and data-room experiences. Its route functions are designed as a pair: `docRoutePath` writes a document tree path into a URL, and `docTreePathOfRoute` reads the route tail back into the tree-path representation.

The module also exports `normalizeDocPath`, which route handlers can use to remove the configured folder-index document and normalize encoded path segments before content lookup. Although the supplied component index highlights four core components, `normalizeDocPath` is part of the same file and is an important part of the module's route contract.

```mermaid
flowchart LR
    SourceName["Document Name"] --> Slug["toDocSlug"]
    TreePath["Document Tree Path"] --> Route["docRoutePath"]
    Route --> Tail["Browser Route Tail"]
    Tail --> ReadPath["docTreePathOfRoute"]
    ReadPath --> TreeLookup["Tree Lookup"]
    TreePath --> NodeId["pathToNodeId"]
    NodeId --> Sidebar["Tree Node and UI State"]
    RouteTail["Raw Route Segments"] --> Normalize["normalizeDocPath"]
    Normalize --> ContentLookup["Content Lookup"]
```

## Architecture Overview

Doc Path Utils is a utility layer rather than a stateful service. It has no network calls, persistent storage, framework lifecycle, or mutable module state. Its only internal dependency is `DEFAULT_FOLDER_INDEX_FILE` from the document-tree navigation utilities. That constant supplies the default folder-index filename used by `normalizeDocPath`.

At runtime, the library artifact supplies the implementation to the web application. The application-side route handlers provide URL segments, while document-tree and content-resolution code consumes the normalized paths. The same implementation can therefore be shared by multiple document viewers without each viewer inventing its own encoding or case-normalization rules.

```mermaid
flowchart TD
    App["OpenFrame OSS Frontend Web App"] --> Artifact["OpenFrame Frontend Core Artifact"]
    Artifact --> Utils["Doc Path Utils"]
    Utils --> TreeNav["Document Tree Navigation Constant"]
    Utils --> Viewers["Knowledge Base and Data Room Viewers"]
    Viewers --> RouteHandlers["Catch-All Route Handlers"]
    Viewers --> Mappers["Document Mappers and Resolvers"]
```

### Dependency And Ownership

- **Implementation owner:** OpenFrame OSS Library, in `openframe-frontend-core/src/utils/doc-path-utils.ts`.
- **Consumed artifact:** `@flamingo-stack/openframe-frontend-core`, pinned by this repository to the package-preview version recorded in the repository ecosystem metadata.
- **Local dependency:** `DEFAULT_FOLDER_INDEX_FILE` from `doc-tree-nav`.
- **Consumers described by the implementation:** document-source viewers, host-owned document routes, document-tree mappers, and library resolvers.

## Path Representations

The module keeps several representations separate because each has a different correctness requirement.

| Representation | Produced By | Main Requirement | Example |
| --- | --- | --- | --- |
| Document slug | `toDocSlug` | Human-readable, URL-oriented naming | `investor-thesis` |
| Tree path | `docTreePathOfRoute`, `normalizeDocPath` | Match decoded document-tree keys | `legal/Cap Table/safe.md` |
| Route path | `docRoutePath` | Encode each segment without allowing traversal segments | `/legal/Cap%20Table/safe.md` |
| DOM node ID | `pathToNodeId` | Stable, lowercase identifier without path separators | `legal-cap-table-safe.md` |

A slug is not a complete substitute for a tree path. `toDocSlug` is intended for document creation, moving, and renaming; route construction preserves each original segment's content and encodes it rather than applying slugification.

## Public API

### `toDocSlug`

```typescript
function toDocSlug(name: string): string
```

Converts a document name into a lower-case, hyphen-separated slug.

Processing steps:

1. Trim leading and trailing whitespace.
2. Convert the result to lower case.
3. Replace each run of whitespace with one hyphen.

```typescript
const slug = toDocSlug('  Investor Thesis  ')
// 'investor-thesis'
```

This function does not remove punctuation, encode URL characters, or collapse existing hyphens. It is a naming helper, not the route encoder.

### `pathToNodeId`

```typescript
function pathToNodeId(path: string): string
```

Converts a full document path into an identifier suitable for document-tree nodes and sidebar expand/collapse state. It replaces every slash and whitespace character with a hyphen, then lowercases the result.

```typescript
const nodeId = pathToNodeId('legal/cap-table/safe.md')
// 'legal-cap-table-safe.md'
```

The function preserves characters other than slash and whitespace, including the period in a filename. Callers that require stricter HTML or application-specific identifier rules should apply those rules separately.

### `normalizeDocPath`

```typescript
function normalizeDocPath(
  segments: string[],
  folderIndexFile?: string,
): string
```

Normalizes route-handler segments before a document content lookup. It:

- Joins the supplied segments with `/`.
- Decodes the route using the same `decodeURI` semantics used by route reading.
- Lowercases the decoded path and the configured folder-index filename before comparison.
- Removes a trailing folder-index suffix, such as `/README.md`.
- Returns an empty string when the entire path is the folder-index filename.
- Preserves the normalized path when no folder-index suffix is present.

The default folder-index filename comes from `DEFAULT_FOLDER_INDEX_FILE`. A caller can provide a different filename when a document source uses another index convention.

```typescript
normalizeDocPath(['legal', 'Cap%20Table', 'README.md'])
// 'legal/cap table'

normalizeDocPath(['README.md'])
// ''

normalizeDocPath(['legal', 'safe.md'])
// 'legal/safe.md'
```

The function accepts an optional array defensively: a missing or empty value is treated as an empty route before normalization. Folder-index matching is case-insensitive because both sides are lowercased before the suffix test.

### `docRoutePath`

```typescript
function docRoutePath(...parts: string[]): string
```

Builds a route path from one or more path fragments. The implementation:

1. Splits every fragment on `/`.
2. Drops empty segments and the traversal segments `.` and `..`.
3. Encodes each remaining segment independently.
4. Prefixes the result with `/`.

The segment-level behavior preserves path boundaries while allowing document names to contain spaces and other reserved characters. `encodeURI` is used as the base encoding, with `?` and `#` additionally encoded so they cannot start a query or fragment inside a document segment.

```typescript
docRoutePath('docs', 'execution history tests', 'README.md')
// '/docs/execution%20history%20tests/README.md'

docRoutePath('/docs/', './legal', '../ignored', 'safe.md')
// '/docs/legal/safe.md'
```

The function does not append a trailing slash and always returns a leading slash, including when no usable segments are supplied.

### `docTreePathOfRoute`

```typescript
function docTreePathOfRoute(tail: string): string
```

Reads the document tree path from a route tail. It first removes the query string or fragment at the first `?` or `#`, then decodes the remaining route with `decodeURI`.

```typescript
docTreePathOfRoute('/docs/execution%20history%20tests/README.md?view=raw')
// '/docs/execution history tests/README.md'
```

This function is the inverse of the encoding performed by `docRoutePath` for valid route paths. It does not remove a viewer's route prefix; callers should pass the tail that represents the document path. It also does not strip the folder-index filename; use `normalizeDocPath` when content lookup requires that behavior.

## Route Round Trip

The central invariant is that a document tree path can be carried through a route without losing segment boundaries or spaces.

```mermaid
sequenceDiagram
    participant Viewer as Document Viewer
    participant Writer as docRoutePath
    participant Browser as Browser Route
    participant Reader as docTreePathOfRoute
    participant Tree as Document Tree
    Viewer->>Writer: Supply route prefix and tree path
    Writer-->>Browser: Encode each path segment
    Browser->>Reader: Provide route tail
    Reader-->>Tree: Decode path and remove query or fragment
    Tree-->>Viewer: Resolve the matching document node
```

For a path such as `legal/Cap Table/safe.md`, route construction encodes the space in `Cap Table`, while route reading decodes it back to the tree key. This avoids the common failure mode where a route handler compares an encoded URL segment with a decoded tree key and returns a false 404.

## Normalization And Content Lookup Flow

`normalizeDocPath` is intended for route handlers that need a canonical lookup key rather than the literal route spelling.

```mermaid
flowchart TD
    Start["Route Segments"] --> Join["Join Segments"]
    Join --> Decode["Decode URI Path"]
    Decode --> Lower["Lowercase Path and Index Name"]
    Lower --> IsIndex{{"Folder Index Suffix?"}}
    IsIndex -->|"Yes, nested"| StripSuffix["Strip Index Suffix"]
    IsIndex -->|"Yes, root"| Empty["Return Empty Path"]
    IsIndex -->|"No"| Keep["Keep Normalized Path"]
    StripSuffix --> Lookup["Canonical Content Lookup"]
    Empty --> Lookup
    Keep --> Lookup
```

The lowercasing occurs before suffix comparison. This matters when the route contains `readme.md` but the configured canonical value is `README.md`; comparing before lowercasing would leave the folder index in the lookup path.

## Edge Cases And Safety Properties

### Encoding

- Spaces are encoded in route segments and decoded when reading the route back.
- `?` and `#` are encoded while constructing a segment so they remain document-name data rather than starting a query or fragment.
- `docTreePathOfRoute` removes an actual query or fragment before decoding.
- A malformed percent escape is preserved as written by the private decoder instead of throwing from the route utility.

### Traversal-Like Segments

`docRoutePath` drops segments equal to `.` or `..`, as well as empty segments. This prevents route fragments from contributing path traversal-like components and makes joining `/a/b`, `a/`, and `a/b/` deterministic. This filtering is segment-based; it does not attempt to interpret `..` embedded inside a larger filename.

### Folder Indexes

Folder-index stripping is case-insensitive and supports both nested indexes and a root index. The configured index filename is not hard-coded in this module, which lets the document-tree navigation layer remain the source of truth.

### Invalid Input

The public functions use string inputs and do not perform schema validation. In particular, `toDocSlug('')` returns an empty string, `pathToNodeId('')` returns an empty string, and `docRoutePath()` returns `/`. Route handlers should validate required document identity before invoking these helpers.

## Recommended Usage Patterns

1. **Creating or renaming a document:** use `toDocSlug` for the name-derived slug.
2. **Building a document URL:** use `docRoutePath` rather than concatenating raw path strings.
3. **Reading a route tail:** use `docTreePathOfRoute` to recover decoded tree-key data.
4. **Resolving route content:** use `normalizeDocPath` when folder indexes should resolve to their containing folder.
5. **Managing tree UI state:** use `pathToNodeId` for stable node and expansion identifiers.
6. **Avoiding duplicate implementations:** do not independently mix `encodeURIComponent`, ad hoc slash trimming, or case normalization with these helpers; doing so can make route writing and reading disagree.

## Testing Considerations

Tests for integrations around this module should cover the following contract cases:

- Leading, trailing, and repeated whitespace in document names.
- Paths containing spaces in one or more segments.
- Reserved segment characters, especially `?`, `#`, `&`, `+`, `,`, `:`, `=`, and `$`.
- Empty segments, leading and trailing slashes, `.` and `..` segments.
- Query strings and fragments attached to route tails.
- Valid and malformed percent escapes.
- Root and nested folder-index filenames with different casing.
- Round trips where `docTreePathOfRoute(docRoutePath(path))` retains the original segment structure for valid path data.
- Node IDs generated from paths containing both spaces and slashes.

## Operational Boundaries

Doc Path Utils does not fetch documents, authorize access, resolve a document source, or decide whether a user may view a path. It only establishes deterministic representations. Authorization and source-specific content resolution remain responsibilities of the surrounding route handlers, document mappers, and resolvers.

Because the implementation is supplied by the OpenFrame OSS Library, changes to these helpers affect every application surface that imports the shared artifact. Any change to encoding, lowercasing, folder-index handling, or traversal filtering should therefore be reviewed as a cross-viewer routing change rather than as a local formatting change.

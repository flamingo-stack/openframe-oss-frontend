# Utils Doc Path Utils

The Utils Doc Path Utils module is the shared path-normalization and URL-addressing layer for document viewers. It converts document names into slugs, maps tree paths to stable DOM identifiers, sanitizes route-derived paths, and provides a reversible representation for document paths embedded in viewer URLs.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is used by the host application's document-source viewers, including knowledge-base and data-room flows.

## Module Responsibilities

Utils Doc Path Utils establishes a single set of rules for the boundary between document-tree data and browser routes:

- Convert human-readable names into URL-friendly slugs with `toDocSlug`.
- Convert slash-separated document paths into stable node identifiers with `pathToNodeId`.
- Remove unsafe path content and traversal segments with `sanitizeDocPath`.
- Join route prefixes and document paths while encoding each path segment with `docRoutePath`.
- Recover a document-tree path from a route tail with `docTreePathOfRoute`.
- Normalize route-handler segments and remove the configured folder-index document with `normalizeDocPath`.

The utilities are deliberately small and mostly stateless. They do not fetch documents, render content, or own navigation state. They provide deterministic transformations that callers can use before tree lookup, route generation, or sidebar-state management.

## Architecture Overview

The module sits between document-tree models and the browser's URL and DOM surfaces. The document tree supplies canonical names and paths; route handlers supply encoded segments; viewer components consume normalized paths and node IDs.

```mermaid
flowchart LR
    Tree["Document tree paths"] --> Transform["Utils Doc Path Utils"]
    Transform --> Route["Viewer route address"]
    Transform --> Lookup["Normalized tree lookup"]
    Transform --> Node["DOM node ID and sidebar state"]
    Route --> Transform
    Viewer["Knowledge-base or data-room viewer"] --> Transform
```

### Source And Ownership

The source file is maintained in the OpenFrame frontend library rather than duplicated in this application:

- [doc-path-utils.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/doc-path-utils.ts) — implementation of the document path utilities.
- Consumed artifact: `@flamingo-stack/openframe-frontend-core`.
- Consumed version in this repository: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

The module imports `DEFAULT_FOLDER_INDEX_FILE` from the library's document-tree navigation utilities. That value defines which file acts as a folder's default document when route paths are normalized.

## Path Representations

A document can appear in several representations during a request or render cycle:

| Representation | Example | Primary utility | Purpose |
| --- | --- | --- | --- |
| Display name | `Investor Thesis` | `toDocSlug` | Create a stable name-derived slug. |
| Tree path | `legal/cap-table/safe.md` | `sanitizeDocPath`, `normalizeDocPath` | Identify a document in the source tree. |
| Route path | `/docs/legal/cap-table/safe.md` | `docRoutePath` | Carry the tree path in a browser address. |
| Node ID | `legal-cap-table-safe.md` | `pathToNodeId` | Identify a tree node in the DOM and UI state. |
| Route tail | `legal/cap-table/safe.md?mode=preview` | `docTreePathOfRoute` | Recover the tree path from a viewer route. |

The route representation is segment-aware: slashes preserve hierarchy, while characters inside each segment are encoded so a document name remains one route segment. The inverse operation decodes the route tail and removes query and fragment suffixes before tree lookup.

## Core Components

### `toDocSlug`

`toDocSlug(name: string): string` converts a document name into a lower-case, space-separated slug.

Its behavior is intentionally narrow:

1. Trim leading and trailing whitespace.
2. Convert the name to lower case.
3. Replace one or more whitespace characters with `-`.

```typescript
const slug = toDocSlug('  Investor Thesis  ')
// 'investor-thesis'
```

This helper is intended for document creation, moving, and renaming workflows. It does not perform general URL escaping and does not remove punctuation. Callers that need a complete route should use `docRoutePath` after the document path has been established.

### `pathToNodeId`

`pathToNodeId(path: string): string` derives a lower-case DOM-safe identifier from a document path.

It replaces slashes and whitespace with hyphens. For example:

```typescript
const nodeId = pathToNodeId('legal/cap-table/safe.md')
// 'legal-cap-table-safe.md'
```

The resulting identifier is used for document-tree nodes and sidebar expand/collapse state. Because it is based on the full path rather than only the leaf name, documents with the same filename in different folders remain distinguishable.

### `sanitizeDocPath`

`sanitizeDocPath(path: string): string` removes unsafe characters and path segments before a path is treated as a route-owned document path.

The sanitizer:

- Keeps only ASCII letters, digits, `/`, `_`, `-`, and `.`.
- Removes empty segments.
- Removes `.` and `..` segments.
- Preserves the remaining segment order.

```typescript
const safePath = sanitizeDocPath('../legal/../cap-table/safe.md?view=full')
// 'legal/cap-table/safe.mdviewfull'
```

The function is defensive rather than semantic. It does not validate that the resulting path exists in the document tree, and it does not decode route escapes. A caller must still perform document lookup after sanitization.

### `docRoutePath`

`docRoutePath(...parts: string[]): string` joins route and document-path parts into a leading-slash route path.

The function:

1. Splits every input part on `/`.
2. Discards empty, `.`, and `..` segments.
3. Encodes each remaining segment with the module's route-segment encoder.
4. Joins the encoded segments with `/`.
5. Prefixes the result with `/`.

The encoder uses `encodeURI` so normal route punctuation remains readable, then explicitly encodes `?` and `#`, which otherwise would begin a query string or fragment.

```typescript
const route = docRoutePath('docs', 'execution history tests', 'README.md')
// '/docs/execution%20history%20tests/README.md'
```

This segment-by-segment approach preserves document hierarchy and prevents a document name containing spaces from being split or misread by a route handler. It also avoids a slash-trimming regular expression identified as vulnerable to polynomial regular-expression denial of service.

### `docTreePathOfRoute`

`docTreePathOfRoute(tail: string): string` is the route-side inverse of `docRoutePath` for a route tail.

It first removes everything from the first `?` or `#` onward, then decodes the remaining path with `decodeURI`. The result is the path format used as a document-tree key.

```typescript
const treePath = docTreePathOfRoute('/legal/execution%20history/safe.md?tab=content')
// '/legal/execution history/safe.md'
```

The function does not remove a leading slash. Callers should pass the route tail in the same shape expected by their tree lookup logic, or normalize the leading separator at the route boundary.

If the route contains a malformed escape sequence, the internal decoder keeps the original text rather than throwing. This makes route processing resilient while leaving the eventual lookup to decide whether the path is valid.

### `normalizeDocPath`

`normalizeDocPath(segments: string[], folderIndexFile = DEFAULT_FOLDER_INDEX_FILE): string` converts route-handler segments into a normalized tree path.

The function joins the route segments, decodes them with the same `decodeURI` behavior used by `docTreePathOfRoute`, lowercases the path and configured folder-index filename for comparison, and strips the folder-index suffix when present.

Examples, assuming the default folder index is `README.md`:

```typescript
normalizeDocPath(['legal', 'README.md'])
// 'legal'

normalizeDocPath(['legal', 'safe.md'])
// 'legal/safe.md'

normalizeDocPath(['README.md'])
// ''
```

Lowercasing both sides before suffix comparison is important. Browser route segments may contain `readme.md`, while the canonical folder-index constant may be `README.md`. Comparing before lowercasing would leave some folder-index routes unresolved and could cause incorrect content lookups.

Although the module tree identifies the five primary exported components above, `normalizeDocPath` is part of the implementation and should be treated as a public path-normalization operation alongside them.

## Route And Lookup Flow

The normal route flow is reversible until the lookup-specific normalization step. Route construction encodes document names; route handling decodes them; folder-index normalization then maps a folder's default file to the folder path itself.

```mermaid
flowchart TD
    Name["Document name"] --> Slug["toDocSlug"]
    TreePath["Canonical tree path"] --> Safe["sanitizeDocPath"]
    Safe --> Build["docRoutePath"]
    Slug --> Build
    Build --> Address["Browser route"]
    Address --> Tail["Route tail"]
    Tail --> Decode["docTreePathOfRoute"]
    Decode --> Normalize["normalizeDocPath"]
    Normalize --> Lookup["Document-tree lookup"]
```

### Component Interaction

```mermaid
sequenceDiagram
    participant Viewer as Viewer
    participant PathUtils as PathUtils
    participant Router as Router
    participant Tree as DocumentTree
    Viewer->>PathUtils: Build route from viewer prefix and tree path
    PathUtils-->>Viewer: Encoded route path
    Viewer->>Router: Navigate to route
    Router->>PathUtils: Provide encoded route tail
    PathUtils-->>Router: Decoded tree path
    Router->>PathUtils: Normalize route segments
    PathUtils-->>Router: Lowercase path without folder index
    Router->>Tree: Resolve normalized path
    Tree-->>Viewer: Document node or not found result
```

## Security And Correctness Boundaries

Utils Doc Path Utils addresses several route-boundary risks, but it is not an authorization layer:

- `sanitizeDocPath` removes traversal segments and characters outside its allowlist.
- `docRoutePath` discards `.` and `..` segments before constructing an address.
- `docRoutePath` encodes `?` and `#` inside document names so they cannot become route delimiters.
- `docTreePathOfRoute` strips query and fragment data before decoding a tree path.
- `decodeDocRoutePath` catches malformed URI escapes so route handling does not fail by exception.
- No utility confirms that a path belongs to a tenant, user, or authorized document source. Authorization and source-level access checks remain responsibilities of the caller and backend.

A sanitized or normalized path should therefore be treated as a safe candidate for lookup, not as proof that the requested document may be read.

## Usage Guidance

### Building A Viewer Address

Use `sanitizeDocPath` when a path originates from untrusted or loosely typed data, then use `docRoutePath` to combine it with a viewer route prefix.

```typescript
const safeTreePath = sanitizeDocPath(document.path)
const href = docRoutePath('/knowledge', safeTreePath)
```

Avoid manually concatenating encoded and unencoded segments. Manual concatenation can turn spaces into ambiguous route text or allow `?` and `#` in a document name to alter the route meaning.

### Resolving A Route

For a catch-all route, use `normalizeDocPath` when the router already supplies an array of segments. Use `docTreePathOfRoute` when the caller has a raw route tail and needs the decoded path first.

```typescript
const path = normalizeDocPath(routeSegments, 'README.md')
const node = findDocumentByPath(path)
```

The lookup layer should define how an empty normalized path is handled. An empty value represents the root folder when the route names only the configured folder-index document.

### Sidebar And Tree State

Use `pathToNodeId` for stable UI identity and `docTreePathOfRoute` or `normalizeDocPath` for the selected tree path. Do not use a display name alone as a node ID because names can repeat in different folders.

## Testing Considerations

Tests for this module should cover both ordinary paths and route-boundary cases:

- Leading, trailing, and repeated whitespace in `toDocSlug`.
- Nested paths and whitespace in `pathToNodeId`.
- Empty paths, repeated slashes, traversal segments, and disallowed characters in `sanitizeDocPath`.
- Spaces and route punctuation, especially `?`, `#`, `@`, `&`, `+`, `,`, `:`, `=`, and `$`, in `docRoutePath`.
- Query and fragment removal in `docTreePathOfRoute`.
- Malformed percent escapes and preservation of undecodable route text.
- Upper- and lower-case forms of the configured folder-index filename in `normalizeDocPath`.
- A root folder index resolving to an empty path.
- Round-trip behavior: a path passed through `docRoutePath` and then `docTreePathOfRoute` should recover the original segment text, subject to the route's leading-slash convention.

## Failure Modes And Diagnostics

| Symptom | Likely cause | Diagnostic action |
| --- | --- | --- |
| A document containing spaces returns not found | Route segments were not decoded before lookup | Verify the route was produced by `docRoutePath` and read with `docTreePathOfRoute` or `normalizeDocPath`. |
| A folder index is displayed as a document | Folder-index comparison was case-sensitive or skipped | Pass the correct `folderIndexFile` and inspect `normalizeDocPath` input segments. |
| A document name changes route structure | The path was concatenated without segment encoding | Replace manual concatenation with `docRoutePath`. |
| Sidebar expansion collides between documents | The UI used a leaf name instead of the complete tree path | Derive the node ID with `pathToNodeId`. |
| A route is safe but still fails | Sanitization does not prove that a document exists | Check document-tree contents and source-specific access rules. |

## Design Summary

Utils Doc Path Utils is the canonical conversion layer for document paths in OpenFrame's shared frontend library. Its central design choice is to keep tree paths as decoded hierarchical data while representing them in URLs as independently encoded segments. This preserves readable hierarchy, supports document names containing spaces and reserved punctuation, and gives route handlers a predictable inverse operation.

The module should remain focused on pure path transformations. New document-source viewers should reuse these operations rather than introducing source-specific slugging, encoding, traversal filtering, or folder-index removal rules.

# Doc Tree Nav

The Doc Tree Nav module provides pure TypeScript helpers for navigating a documentation-source tree. It converts a selected document path into the storage path to fetch, identifies the document that should be displayed for a folder or source root, derives expanded sidebar node identifiers, and resolves nodes within a recursively nested tree.

The implementation is supplied by the OpenFrame OSS Library and consumed by the web application through the `@flamingo-stack/openframe-frontend-core` artifact. It is intentionally free of framework and browser dependencies so the same rules can be used by client-side navigation and server-rendered content.

## Source And Ownership

- **Library:** OpenFrame OSS Library
- **Source file:** [`doc-tree-nav.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/doc-tree-nav.ts)
- **Consumed by:** OpenFrame OSS Frontend web applications
- **Primary input:** A recursive `DocNode` structure from the library's document-source types
- **Default folder index:** `README.md`

## Responsibilities

Doc Tree Nav centralizes the rules that determine how a documentation tree is presented and loaded:

1. Normalize folder-index paths such as `guides/README.md` to the folder path `guides`.
2. Find a document node anywhere in a nested tree.
3. Convert a document path into the ancestor identifiers used by an accordion-style navigation sidebar.
4. Decide which storage path corresponds to the currently selected tree path.
5. Determine which sidebar nodes should initially be expanded.
6. Select a default path when a source has no root-level folder index.
7. Select the first usable document under a folder while skipping diagram sources.
8. Select a folder's self-named document when available, falling back to its first document.
9. Select the document shown at a source root.

## Architecture Overview

The module is a pure navigation layer between a document tree and two consumers: the navigation UI and content loading or server rendering. The adjacent path and tree utilities provide related concepts, but the functions in this module own the selection and fallback policy described below.

```mermaid
flowchart LR
    SourceTree["DocNode tree"] --> Lookup["findDocNodeByPath"]
    SourceTree --> Defaults["Default path resolution"]
    SelectedPath["Selected path"] --> Fetch["resolveContentFetchPath"]
    SelectedPath --> Expand["getInitialExpandedNodeIds"]
    Lookup --> Fetch
    Defaults --> Root["rootDocumentPath"]
    Defaults --> SourceDefault["getDocSourceDefaultPath"]
    Root --> Content["Document content"]
    Fetch --> Content
    Expand --> Sidebar["Expanded navigation nodes"]
```

## Core Data Model

The helpers operate on `DocNode` values. The supplied code demonstrates these node properties:

| Property | Role |
|---|---|
| `path` | Storage-style path used to identify a file or folder. |
| `type` | Distinguishes a `file` from a `folder`. |
| `children` | Optional nested nodes for folders. |
| `hasReadme` | Indicates that a folder has the configured folder-index document. |
| `id`, `name`, `slug` | Tree metadata used by the broader document-tree model. |

A folder path is represented without its folder-index filename for navigation. For example, the folder `guides` can resolve to the storage document `guides/README.md` when that index exists.

## Folder-Index Convention

`DEFAULT_FOLDER_INDEX_FILE` defines the canonical default as `README.md`. The implementation also retains a deprecated internal alias, `DEFAULT_FOLDER_INDEX`, for compatibility with existing defaults inside the module.

The folder-index filename can be supplied to helpers that accept a `folderIndexFile` argument. This supports document sources whose index file follows a convention other than `README.md`.

```mermaid
flowchart TD
    FolderPath["guides"] --> HasIndex{{"Folder index exists?"}}
    HasIndex -->|"Yes"| IndexPath["guides/README.md"]
    HasIndex -->|"No"| FolderFallback["Folder document or first document"]
    RootPath["Empty selected path"] --> RootIndex["README.md"]
```

## API Reference

### `stripFolderIndexFromPath`

Removes the configured folder-index filename from the end of a path.

| Input | Result with the default index |
|---|---|
| `guides/README.md` | `guides` |
| `README.md` | Empty string |
| `guides/setup.md` | `guides/setup.md` |

The operation only strips an exact suffix or an exact root-level filename. It does not remove a similarly named file from the middle of a path.

### `findDocNodeByPath`

Recursively searches a list of nodes and returns the first node whose `path` exactly equals the requested path. It searches each node before descending into that node's children. If no match exists, it returns `null`.

This function is used by content-path resolution to determine whether a selected path refers to a folder and whether that folder has an index document.

### `getDocAncestorNodeIds`

Converts a slash-separated path into cumulative, lower-case node identifiers for the navigation accordion.

For `Guides/Setup/Windows`, the result is:

```text
["guides", "guides-setup", "guides-setup-windows"]
```

The function does not inspect the tree. It derives identifiers from path segments alone, so callers should provide the same path form used when the navigation tree creates its DOM-style identifiers.

### `resolveContentFetchPath`

Maps a selected navigation path to the storage path that should be loaded.

| Condition | Result |
|---|---|
| Selected path is empty | The configured folder-index filename, normally `README.md` |
| Selected path points to a folder without an index | `null`, because no content fetch should occur for that folder |
| Selected path points to a folder with an index | The folder path plus the index filename |
| Selected path points to a file or is not found in the structure | The selected path unchanged |

The function first resolves the selected node. This means the same string can be treated differently depending on whether the supplied structure identifies it as a folder with an index.

### `getInitialExpandedNodeIds`

Derives the initial expanded sidebar nodes from an initial path.

- An empty path produces an empty list.
- A path containing a dot is treated as a document path; its final segment is removed before ancestors are calculated.
- A path without a dot is treated as a folder path and is expanded through that path.
- The returned identifiers are cumulative and lower-case, as produced by `getDocAncestorNodeIds`.

The dot check is deliberately path-oriented rather than extension-specific. Callers should therefore pass the cleaned path representation expected by the navigation system.

### `getDocSourceDefaultPath`

Determines whether a document source should open at its first folder containing an index document when the source has no root-level index.

- An empty structure returns `null`.
- If any root node is a file whose path equals the configured index filename, the function returns `null`; the caller can use the root index directly.
- Otherwise, it scans all root nodes and returns the path of the first folder with `hasReadme` set and a non-empty path.
- If no such folder exists, it returns `null`.

The scan covers every root node rather than only the first node. This prevents a leading file or folder without an index from hiding a later valid folder.

### `findFirstDocPath`

Finds the first document below a folder using a two-stage traversal:

1. Inspect the folder's direct children in order and return the first file that is not an `.mmd` diagram.
2. If no direct document qualifies, recursively inspect child folders in order.

A missing `children` array is treated as an empty list. If no non-diagram document exists anywhere below the folder, the result is `null`.

### `folderDocumentPath`

Selects the document that represents a folder without relying exclusively on a folder index.

The helper first looks for a Markdown file whose filename stem matches the folder's filename stem, ignoring case and the `.md` extension. For example, a folder path ending in `setup` can select `setup/setup.md`. If that self-named document is absent, it falls back to `findFirstDocPath`.

The fallback inherits the diagram exclusion behavior of `findFirstDocPath`.

### `rootDocumentPath`

Selects the document displayed for a source root.

- If a root-level file exactly matches the configured folder-index filename, it returns that index path.
- Otherwise, it creates a synthetic folder around the root nodes and applies `findFirstDocPath`.
- A source with no usable document returns `null`.

This gives root selection the same first-document behavior as folder selection while preferring an explicit root index.

## Content Resolution Flow

The following flow describes the normal content-loading decision for a selected path.

```mermaid
flowchart TD
    Start["Selected navigation path"] --> Empty{{"Path is empty?"}}
    Empty -->|"Yes"| RootIndex["Return configured folder index"]
    Empty -->|"No"| LookupNode["Find node by exact path"]
    LookupNode --> Folder{{"Node is a folder?"}}
    Folder -->|"No"| Original["Return selected path"]
    Folder -->|"Yes"| Readme{{"Folder has index?"}}
    Readme -->|"No"| NoFetch["Return null"]
    Readme -->|"Yes"| AppendIndex["Append folder index filename"]
```

Returning `null` for a folder without an index is significant: it prevents the content layer from attempting to fetch the folder path as if it were a document. Folder-level fallback display is handled separately by `folderDocumentPath` and `rootDocumentPath`.

## Navigation Expansion Flow

```mermaid
sequenceDiagram
    participant Route as Route state
    participant Nav as Doc Tree Nav
    participant Sidebar as Sidebar
    Route->>Nav: Provide cleaned initial path
    Nav->>Nav: Detect file-like path
    Nav->>Nav: Remove final segment when needed
    Nav->>Nav: Build cumulative lower-case IDs
    Nav-->>Sidebar: Return initial expanded node IDs
```

The expansion calculation is deterministic and does not require document content or a network request. It can therefore be shared between server-rendered markup and hydrated client navigation, provided both sides use the same cleaned path.

## Default Selection Rules

The default-selection functions form a layered policy:

```mermaid
flowchart TD
    Source["Document source"] --> RootIndexCheck{{"Root index exists?"}}
    RootIndexCheck -->|"Yes"| RootIndex["Use root index"]
    RootIndexCheck -->|"No"| FirstDocument["Find first non-diagram document"]
    FirstDocument --> FolderNamedCheck{{"Self-named folder document exists?"}}
    FolderNamedCheck -->|"Yes"| FolderNamed["Use self-named document"]
    FolderNamedCheck -->|"No"| FirstNested["Use first document in folder order"]
    FirstNested --> EmptyResult["Null if no document exists"]
```

In practice, `getDocSourceDefaultPath` answers whether navigation should redirect into the first indexed folder, while `rootDocumentPath` and `folderDocumentPath` identify the actual document to render when a root or folder has no conventional index.

## Component Interaction

Doc Tree Nav is related to, but distinct from, the other document utilities represented in the module tree:

- **Doc Path Utils** owns route and slug transformations such as converting a route into a document-tree path.
- **Tree Builder** creates and orders the recursive document tree.
- **Doc Page Title** derives page-title and selected-document behavior.
- **Doc Tree Nav** applies navigation selection, expansion, and content-fetch fallback rules to the already-built tree.

These relationships separate concerns: tree construction supplies structure, path utilities define route representation, and Doc Tree Nav decides what a user should see and what storage path should be loaded.

## Data Flow Across Runtime Boundaries

```mermaid
flowchart LR
    TreeBuilder["Tree construction"] --> Tree["Recursive DocNode structure"]
    PathUtils["Route and path utilities"] --> Selected["Clean selected path"]
    Tree --> NavResolution["Doc Tree Nav helpers"]
    Selected --> NavResolution
    NavResolution --> SidebarState["Expanded and selected sidebar state"]
    NavResolution --> FetchPath["Content fetch path"]
    FetchPath --> Client["Client content loader"]
    FetchPath --> Server["Server-rendered content loader"]
```

Because the helpers return ordinary strings, arrays, `DocNode` values, or `null`, they do not prescribe the client data-fetching library, router, rendering framework, or storage provider.

## Edge Cases And Invariants

- **Empty tree:** Default and root-selection helpers return `null` rather than inventing a path.
- **Root index precedence:** A root-level index wins over every other root document.
- **No folder index:** A folder selected for navigation can intentionally produce `null` for content fetching.
- **Nested lookup:** Node lookup traverses arbitrary folder depth.
- **Diagram exclusion:** `.mmd` files are excluded only by first-document fallback helpers; direct path lookup and direct file selection do not exclude them.
- **Case behavior:** Folder self-name matching and diagram detection are case-insensitive. Root-index comparisons use exact path equality against the configured filename.
- **Path formatting:** Ancestor identifiers are lower-case and use hyphens between cumulative path segments.
- **Ordering:** First-document selection preserves the input tree order: direct files first, then nested folders.
- **Custom index names:** Callers must pass the same custom filename consistently to tree construction, selection, and fetch-path resolution.

## Complexity Characteristics

- `stripFolderIndexFromPath`, `getDocAncestorNodeIds`, and `getInitialExpandedNodeIds` are linear in the number of path segments.
- `findDocNodeByPath`, `findFirstDocPath`, and the fallback portions of `folderDocumentPath` may visit every node in the relevant subtree.
- `getDocSourceDefaultPath` scans the root list once.
- The helpers allocate result arrays and strings but do not mutate the supplied tree.

## Maintenance Guidance

When changing document navigation behavior:

1. Keep the folder-index convention synchronized with the document-tree builder and content loader.
2. Preserve the distinction between a folder path and the storage path of its index document.
3. Test both root-level and nested folders.
4. Include trees with leading files, folders without indexes, later folders with indexes, and diagram-only folders.
5. Verify server-rendered and client-side callers use the same path-cleaning rules.
6. Treat `null` as an intentional no-document or no-fetch result, not as an empty string replacement.

## Summary

Doc Tree Nav is the policy layer for documentation-tree navigation. It provides deterministic path lookup, folder-index resolution, sidebar expansion, and document fallback behavior while remaining framework-independent. Its most important invariant is that navigation paths and storage paths are related but not interchangeable: a folder can be represented by `guides`, while its content may be loaded from `guides/README.md` or from a carefully selected fallback document.

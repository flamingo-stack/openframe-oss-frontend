# Utils Doc Tree Nav

The Utils Doc Tree Nav module provides pure TypeScript helpers for navigating documentation trees. It centralizes folder-index handling, path lookup, default-document selection, sidebar expansion, and content-fetch decisions.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is used by this repository's frontend application through the shared library. Its helpers are framework-independent so client hooks and server-rendered content can apply the same navigation rules.

**Source:** [doc-tree-nav.ts in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/doc-tree-nav.ts)

## Responsibilities

- Treat `README.md` as the default folder-index document.
- Find a `DocNode` by its repository-relative path.
- Remove folder-index filenames from display-oriented paths.
- Convert document paths into accordion-style ancestor node IDs.
- Select a path for content retrieval from a selected tree node.
- Select a source default when no root index exists.
- Select the first usable document below a folder or root.
- Prefer a folder's self-named Markdown document when no folder index exists.

## Architectural Context

The module consumes a `DocNode` tree produced by the document-tree layer. It does not fetch files, mutate state, or render UI. Instead, it supplies deterministic decisions to document hooks, server-rendered pages, sidebars, and Markdown viewers.

```mermaid
flowchart LR
    A["Document Source"] --> B["DocNode Tree"]
    B --> C["Utils Doc Tree Nav"]
    C --> D["Client Document Hook"]
    C --> E["Server Renderer"]
    D --> F["Sidebar And Viewer"]
    E --> G["Fetched Markdown"]
```

## Core Data Model

The helpers expect nodes with the following observable properties:

| Property | Meaning |
| --- | --- |
| `path` | Repository-relative path used for matching and fetching. |
| `type` | Either `file` or `folder`. |
| `children` | Nested nodes for folders. |
| `hasReadme` | Whether a folder contains its configured folder-index file. |
| `id`, `name`, `slug` | Tree metadata used by surrounding document components. |

The tree is ordered. Several helpers intentionally preserve that order when selecting a default or first document.

## Folder-Index Convention

`DEFAULT_FOLDER_INDEX_FILE` is the canonical exported filename and defaults to `README.md`. The source also retains the deprecated internal alias `DEFAULT_FOLDER_INDEX` for existing consumers.

The filename can be overridden by helpers that accept `folderIndexFile`. This allows a documentation source to use a different index convention while keeping the default behavior unchanged.

```text
folder/README.md  -> folder
README.md         -> empty path
folder/article.md -> folder/article.md
```

## Navigation Flow

```mermaid
flowchart TD
    A["Selected Path"] --> B{{"Root Path?"}}
    B -->|"Yes"| C["Fetch Folder Index"]
    B -->|"No"| D["Find Matching Node"]
    D --> E{{"Folder With Index?"}}
    E -->|"Yes"| F["Fetch Folder Index Path"]
    E -->|"No"| G{{"Folder Without Index?"}}
    G -->|"Yes"| H["Do Not Fetch Directly"]
    G -->|"No"| I["Fetch Selected File"]
```

## Function Reference

### `stripFolderIndexFromPath`

Removes the configured folder-index filename only when it is the final path segment. With the default configuration, `folder/README.md` becomes `folder`, and `README.md` becomes the empty string. Other paths remain unchanged.

This is a lexical transformation. It does not inspect the tree and does not verify that the path exists.

### `findDocNodeByPath`

Performs a depth-first recursive search through the supplied node array. It returns the first node whose `path` exactly equals the requested path, or `null` when no node matches.

The comparison is case-sensitive and does not normalize slashes, extensions, or folder-index names.

### `getDocAncestorNodeIds`

Converts a slash-separated path into cumulative, lowercased node IDs for an accordion sidebar. For `folder/subfolder/article.md`, the result is:

```text
folder
folder-subfolder
folder-subfolder-article.md
```

The function treats every path segment uniformly. It does not remove file extensions or folder-index names; callers should pass the path intended for expansion.

### `resolveContentFetchPath`

Determines which storage path should be loaded for a selected path:

| Input condition | Result |
| --- | --- |
| `selectedPath` is empty | The configured folder-index filename. |
| Selected node is a folder without an index | `null`; there is no direct document to fetch. |
| Selected node is a folder with an index | The folder path plus the index filename. |
| Selected node is a file or is absent from the tree | The selected path unchanged. |

This function distinguishes navigation to a folder from retrieval of a concrete Markdown file. A folder without an index is expected to be resolved by a higher-level folder-document policy.

### `getInitialExpandedNodeIds`

Builds initial sidebar expansion IDs from a cleaned initial path. If the path contains a period, the helper treats the final segment as a file and expands only its parent directory. Otherwise, it expands the complete path. Empty or root-level paths return an empty array.

### `getDocSourceDefaultPath`

Chooses a source-level fallback when the tree has no top-level folder-index file. It returns `null` when the root already contains the configured index, when the structure is empty, or when no folder with an index exists.

When a fallback is needed, the function scans every root node in order and returns the first folder that has both a non-empty path and `hasReadme === true`. It does not incorrectly stop at the first root node.

### `findFirstDocPath`

Finds the first non-diagram file under a folder. The search has two phases:

1. Inspect direct child files in their existing order.
2. Recursively inspect child folders in their existing order.

Files ending in `.mmd`, compared case-insensitively, are excluded because they are diagram sources rather than ordinary documents. The function returns `null` if no eligible document exists.

### `folderDocumentPath`

Chooses the document represented by a folder without a folder index. It first searches direct Markdown children for a file whose stem matches the folder stem, ignoring case and a trailing `.md`. For example, a folder at `guides` can prefer `guides/guides.md`.

If no self-named Markdown file exists, it falls back to `findFirstDocPath`. This makes folder pages stable when a source uses either self-named documents or ordinary nested documents.

### `rootDocumentPath`

Chooses the document shown for a source root. If the root contains the configured folder-index file, that index is returned. Otherwise, the helper creates a synthetic folder around the root nodes and applies the first-document search policy. An empty or document-free tree returns `null`.

## Process Examples

### Root With An Index

```text
Structure: README.md, setup.md
rootDocumentPath(...)          -> README.md
getDocSourceDefaultPath(...)   -> null
```

### Root Without an Index

```text
Structure: intro/, changelog.md
intro/ contains README.md
rootDocumentPath(...)          -> intro/README.md or the first eligible path under intro/
getDocSourceDefaultPath(...)   -> intro
```

The exact root fallback depends on the available child files. The source-level default points to the indexed folder, while the root document helper resolves the document path to display.

### Folder With an Index

```text
Selected path: guides
resolveContentFetchPath("guides", structure) -> guides/README.md
```

### Folder Without an Index

```text
Selected path: guides
resolveContentFetchPath("guides", structure) -> null
folderDocumentPath(guides)                 -> guides/guides.md, or its first eligible document
```

## Interaction With Neighboring Utilities

The module is designed to complement, rather than replace, the document-path and tree-building utilities in the shared frontend core artifact. Path sanitization, route conversion, slug generation, and tree construction remain separate concerns. The Utils Doc Tree Nav module assumes those layers have already produced a valid `DocNode` structure and a cleaned path.

The document navigation components and document-tree hook should use these helpers instead of reproducing folder-index or first-document logic. This prevents client and server behavior from diverging.

## Invariants And Edge Cases

- Folder-index matching uses exact string comparison in the supplied helper calls; case normalization is not performed.
- Recursive searches preserve the order of the input tree.
- Diagram files are excluded only by `findFirstDocPath`; a directly selected diagram path is not otherwise rejected.
- A missing node does not prevent `resolveContentFetchPath` from returning the selected path.
- A folder marked without an index intentionally produces `null` from `resolveContentFetchPath`.
- Empty structures consistently resolve to `null` or an empty expansion list.
- The helper does not perform I/O, URL parsing, authentication, or error reporting.

## Testing Guidance

Tests should cover:

- Root and nested folder-index stripping.
- Exact path lookup through multiple nesting levels.
- Lowercased cumulative ancestor IDs.
- Root, indexed-folder, unindexed-folder, file, and unknown selections.
- Initial expansion for folder paths, file paths, and empty paths.
- Default selection when the first root node is not the first indexed folder.
- Diagram exclusion and direct-file precedence in first-document selection.
- Case-insensitive matching of self-named Markdown files.
- Empty trees and folders without eligible documents.

Because the functions are pure, tests can construct small in-memory `DocNode` fixtures and assert results without a browser, network, filesystem, or document renderer.

## Summary

The Utils Doc Tree Nav module is the policy layer for documentation-tree navigation. Its central rule is to treat folder indexes as navigable documents while providing explicit fallbacks for folders and roots that lack indexes. By keeping lookup, expansion, selection, and fetch-path decisions pure and shared, it gives the frontend application consistent behavior across interactive navigation and server rendering.

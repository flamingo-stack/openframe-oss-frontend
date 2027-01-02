# Tree Builder

The Tree Builder module is a shared TypeScript utility from the OpenFrame OSS Library. It converts flat document records into a hierarchical tree, applies predictable display-name formatting, and orders every level consistently. The OpenFrame OSS Frontend consumes it through the `@flamingo-stack/openframe-frontend-core` artifact.

Source implementation: [Tree Builder source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/tree-builder.ts)

## Purpose

Document sources commonly return records as a flat collection. Each record has a path that identifies its location and may have a parent path that identifies the folder containing it. The Tree Builder module provides the common transformation used by document-source data-access layers, including OpenFrame documentation and data-room documentation.

Its responsibilities are deliberately narrow:

- Define the minimum shape required for a tree node.
- Convert document names into readable labels.
- Assemble flat records into parent-child relationships.
- Preserve consumer-specific node fields through generics.
- Sort the root and nested children using the same ordering policy.
- Tolerate missing parents and an unexpectedly missing node without throwing.

The module does not fetch documents, validate a source schema, read the filesystem, or render a navigation component.

## Architecture Overview

Tree Builder sits at the boundary between source-specific document records and UI or navigation consumers. A caller supplies the record mapping and path rules, while the module owns hierarchy construction and ordering.

```mermaid
flowchart LR
    SourceRecords["Flat Document Records"] --> Mapping["Consumer mapFn"]
    Mapping --> NodeMap["Path-Keyed Node Map"]
    SourceRecords --> ParentResolver["getParentPath"]
    SourceRecords --> PathResolver["getPath"]
    NodeMap --> Hierarchy["Parent-Child Assembly"]
    ParentResolver --> Hierarchy
    PathResolver --> Hierarchy
    Hierarchy --> Ordering["sortTreeChildren"]
    Ordering --> DocumentTree["Hierarchical Document Tree"]
    DocumentTree --> Navigation["Documentation Navigation"]
    DocumentTree --> DataRoom["Data-Room Document Views"]
```

The implementation is supplied by the OpenFrame OSS Library rather than being defined locally in the OpenFrame OSS Frontend. The library artifact is pinned by the frontend at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

## Core Components

### TreeNodeBase

`TreeNodeBase` is the minimum contract for nodes passed through the generic tree helpers:

- `id`: Stable node identifier.
- `name`: Node name used for display and sorting.
- `path`: Path associated with the node.
- `type`: Either `file` or `folder`.
- `sortOrder`: Optional numeric ordering hint.
- `children`: Optional nested nodes, normally present on folders after assembly.

Consumers can extend this interface with source-specific metadata, such as document identifiers, URLs, permissions, or content type information. The generic functions preserve those additional fields because they operate on `TNode extends TreeNodeBase` rather than reducing nodes to the base interface.

### formatDocName

`formatDocName(name: string): string` produces a display-oriented document label.

Its behavior is:

1. Remove a trailing `.md` extension.
2. Render any case variation of `readme` as `README`.
3. Uppercase the first character of all other names.
4. Replace hyphens with spaces after the first character is handled.
5. Leave other punctuation and existing spaces unchanged.

Examples:

| Input | Result |
| --- | --- |
| `readme.md` | `README` |
| `README` | `README` |
| `getting-started.md` | `Getting started` |
| `api-reference` | `Api reference` |

The function is intentionally simple. It does not title-case every word, normalize underscores, or remove extensions other than `.md`.

### sortTreeChildren

`sortTreeChildren<TNode extends TreeNodeBase>(nodes: TNode[]): TNode[]` sorts a node collection in place and recursively sorts the children of every folder.

The comparison order is:

1. README nodes first.
2. Folders before files.
3. Explicit `sortOrder` values in ascending order.
4. Alphabetical name order using `localeCompare` with base sensitivity.

Missing `sortOrder` values are treated as `Infinity`, so they follow nodes with explicit ordering unless the alphabetical tie-breaker is needed. README detection accepts both `readme` and `readme.md`, without regard to case.

The function returns the same array reference after mutation. Folder children are also replaced with their recursively sorted arrays. Callers should therefore treat the supplied arrays as mutable during the build step.

### buildDocumentTree

`buildDocumentTree<TNode extends TreeNodeBase, TDoc>(docs, mapFn, getParentPath, getPath): TNode[]` transforms flat records into sorted root nodes.

The parameters are:

- `docs`: Flat source records.
- `mapFn`: Converts one source record into an extended tree node.
- `getParentPath`: Returns the intended parent path or `null` when the record has no explicit parent.
- `getPath`: Returns the stable path used to identify the record and resolve relationships.

The return value contains only root nodes. Descendants are stored in a folder node's `children` array.

## Tree Construction Algorithm

The builder uses three conceptual passes over the input records.

```mermaid
flowchart TD
    Start["Input Flat Records"] --> PassOne["Pass One: Map Records"]
    PassOne --> KeyNodes["Store Nodes by getPath"]
    KeyNodes --> PassTwo["Pass Two: Resolve Parents"]
    PassTwo --> ExplicitParent{{"Explicit Parent Available?"}}
    ExplicitParent -->|"Yes"| UseExplicit["Use getParentPath Result"]
    ExplicitParent -->|"No"| InferParent["Infer Parent from Last Slash"]
    UseExplicit --> FindParent["Look Up Parent in Node Map"]
    InferParent --> FindParent
    FindParent --> ParentFound{{"Parent Found?"}}
    ParentFound -->|"Yes"| Attach["Attach Node to children"]
    ParentFound -->|"No"| RootFallback["Keep Node at Root"]
    PassTwo --> RootCheck["No Parent Path"]
    RootCheck --> RootFallback
    Attach --> PassThree["Pass Three: Recursively Sort"]
    RootFallback --> PassThree
    PassThree --> Output["Sorted Root Nodes"]
```

### Pass One: Create the Node Map

For every document, the builder calls `mapFn` and stores the resulting node under the value returned by `getPath(doc)`.

The map provides constant-time parent lookup during the next pass. If two records produce the same path, the later record replaces the earlier node in the map. The source is therefore expected to provide unique, deterministic paths.

### Pass Two: Attach Nodes to Parents

The builder revisits each document and retrieves its mapped node. If the lookup unexpectedly fails, the record is skipped. This defensive branch prevents a non-deterministic `getPath` implementation from aborting the entire tree build.

Parent resolution follows this order:

1. Use the value returned by `getParentPath(doc)` when it is truthy.
2. If no explicit parent is returned, derive a parent path from the substring before the final slash in the node path, provided that slash is not the first character.
3. If no parent path can be resolved, classify the node as a root node.
4. If a parent path is resolved but no matching parent exists in the map, also classify the node as a root node.
5. If the parent exists, lazily create `parent.children` when necessary and append the node.

This means an orphaned document remains visible at the root rather than being discarded. It also means a caller does not need to pre-seed `children` in `mapFn`.

### Pass Three: Sort Recursively

After all relationships are assembled, the builder calls `sortTreeChildren` on the root collection. The sorter recursively visits folder children, so ordering is consistent at every depth rather than only at the top level.

## Data Flow

```mermaid
sequenceDiagram
    participant Caller as Source DAL
    participant Builder as Tree Builder
    participant Mapper as mapFn
    participant Resolver as Path Resolvers
    participant Consumer as Navigation Consumer
    Caller->>Builder: Provide flat docs and callbacks
    loop Each document
        Builder->>Mapper: mapFn(doc)
        Mapper-->>Builder: Extended tree node
        Builder->>Resolver: getPath(doc)
        Resolver-->>Builder: Stable path key
    end
    loop Each document
        Builder->>Resolver: getParentPath(doc)
        Resolver-->>Builder: Parent path or null
        Builder->>Builder: Attach node or classify as root
    end
    Builder->>Builder: Recursively sort roots and descendants
    Builder-->>Consumer: Sorted hierarchical tree
```

## Parent Resolution Rules

The fallback from `getParentPath` to path-derived resolution is important for sources that do not expose a dedicated parent field. For a path such as `guides/setup/install.md`, a source can return `null` from `getParentPath`; the builder derives `guides/setup` as the parent path.

The fallback does not manufacture missing folder nodes. If `guides/setup` is not represented by a document in `docs`, the document is retained as a root node. This behavior favors discoverability and avoids silently dropping records when a source is incomplete.

A path with no slash is a root candidate. A slash at index zero does not produce an inferred parent, which prevents an empty string from being treated as a folder path.

## Ordering Semantics

The ordering policy creates a stable, navigation-friendly presentation:

```text
README
Folder A
Folder B
File A
File B
```

Within each category, `sortOrder` takes precedence over the displayed name. When two nodes have the same order, or both lack an order, names are compared case-insensitively through base-sensitive locale comparison.

README priority is evaluated before node type and `sortOrder`. Consequently, a README file remains ahead of folders and files even if another node has a lower explicit `sortOrder`.

## Generic Extension Pattern

A source can add fields while retaining the shared behavior:

```typescript
interface SourceDocumentNode extends TreeNodeBase {
  sourceId: string;
  href: string;
}

const tree = buildDocumentTree(
  documents,
  (doc): SourceDocumentNode => ({
    id: doc.id,
    name: formatDocName(doc.name),
    path: doc.path,
    type: doc.isFolder ? 'folder' : 'file',
    sortOrder: doc.sortOrder,
    sourceId: doc.id,
    href: doc.href,
  }),
  (doc) => doc.parentPath,
  (doc) => doc.path,
);
```

The example illustrates the extension point without prescribing a particular source schema. In practice, `mapFn`, `getParentPath`, and `getPath` should be adapted to the record contract returned by the source DAL.

## Complexity And Mutation

For `n` records, node-map creation and parent attachment are linear on average, assuming normal `Map` operations. Sorting contributes the usual comparison-based cost at each sibling level. Across the complete tree, the dominant cost is approximately `O(n log n)` in the common case where a substantial number of nodes share sibling collections.

Memory usage is `O(n)` for the node map and the resulting tree references.

The implementation mutates arrays during sorting and initializes `children` on parent nodes when a child is attached. Callers should avoid sharing the input node arrays with immutable state until construction and sorting are complete. The source records themselves are not mutated by the builder.

## Error Tolerance And Assumptions

The module has a small defensive surface rather than a validation layer:

- A missing node-map lookup is skipped.
- A missing parent is promoted to the root.
- Missing `children` arrays are initialized lazily.
- Missing `sortOrder` values are supported.

The module still assumes that callbacks are deterministic for a given record and that node paths identify the intended hierarchy. It does not detect cycles, duplicate paths, malformed node types, or conflicting parent relationships. Source-specific validation belongs outside the Tree Builder module.

## Integration Boundary

The OpenFrame OSS Frontend receives this capability from the OpenFrame OSS Library. The library implementation is assembled into the frontend's document-related runtime through the `@flamingo-stack/openframe-frontend-core` dependency. The Tree Builder module is therefore a reusable domain utility, not an application-specific React component or route handler.

At runtime, a document source supplies records and mapping callbacks, Tree Builder produces the normalized tree, and the consuming navigation or document view decides how to render and interact with that tree.

## Testing Considerations

Tests for integrations using Tree Builder should cover the behavior that depends on the source callbacks:

- Markdown extension removal and README normalization.
- Hyphen-to-space display formatting.
- README priority over folders and files.
- Folder priority over files.
- Explicit order and alphabetical tie-breaking.
- Recursive sorting at multiple levels.
- Explicit parent attachment.
- Parent inference from a slash-delimited path.
- Orphan promotion to the root.
- Lazy initialization of `children`.
- Empty input and root-only input.
- Duplicate or non-deterministic path behavior, if the source can produce it.

The most valuable integration assertion is that every expected document appears exactly once in the returned tree, either under its resolved parent or at the root when its parent cannot be found.

## Summary

Tree Builder provides a focused, generic foundation for document navigation. `TreeNodeBase` defines the shared contract, `formatDocName` creates readable labels, `buildDocumentTree` assembles flat records using path-based relationships, and `sortTreeChildren` enforces recursive presentation order. Its fallback behavior keeps incomplete source data visible while its generic node type allows each document source to retain its own metadata.

# Utils Tree Builder

The Utils Tree Builder module provides the shared, generic algorithm used to turn flat document records into a navigable hierarchy. It is published by the OpenFrame Frontend Core library and consumed by applications that need consistent document naming, parent-child relationships, and ordering.

Source implementation: [OpenFrame Frontend Core `tree-builder.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/tree-builder.ts)

## Purpose

The module addresses a common document-source problem: records often arrive as a flat list, while navigation and presentation require a tree. It centralizes three concerns:

- Defining the minimum node shape required by the tree algorithm.
- Converting stored document names into display-friendly labels.
- Building and recursively ordering a hierarchy from flat records.

The implementation is deliberately source-agnostic. Callers supply the document-to-node mapping, parent-path lookup, and path lookup functions, so the same algorithm can support multiple document stores without coupling the utility to a particular record schema.

## Module Architecture

```mermaid
flowchart TD
    Records["Flat document records"] --> Mapping["mapFn: create tree nodes"]
    Mapping --> NodeMap["Path keyed node map"]
    Records --> ParentLookup["getParentPath: resolve parent"]
    Records --> PathLookup["getPath: resolve node path"]
    NodeMap --> Linking["Attach nodes to parents"]
    ParentLookup --> Linking
    PathLookup --> Linking
    Linking --> Sorting["sortTreeChildren: recursive ordering"]
    Sorting --> Tree["Hierarchical document tree"]
```

At runtime, the application supplies records and callback functions to `buildDocumentTree`. The utility creates nodes, indexes them by path, links each node to an available parent, and returns sorted root nodes. `formatDocName` and `sortTreeChildren` can also be used independently when a caller only needs presentation or ordering behavior.

## Core Types and Functions

### `TreeNodeBase`

`TreeNodeBase` is the minimum contract for nodes handled by the builder. Consumers can extend it with source-specific metadata.

| Property | Type | Description |
| --- | --- | --- |
| `id` | `string` | Stable node identifier. |
| `name` | `string` | Display or source name used for ordering and README detection. |
| `path` | `string` | Path used to identify the node in the hierarchy. |
| `type` | `'file' \| 'folder'` | Determines grouping and whether descendants are traversed. |
| `sortOrder` | `number \| undefined` | Optional ordering value within the applicable group. |
| `children` | `TreeNodeBase[] \| undefined` | Optional child nodes, normally present on folders after linking. |

The generic constraints on `sortTreeChildren` and `buildDocumentTree` ensure that extended node types retain these fields while preserving their additional properties.

### `formatDocName`

`formatDocName(name: string): string` converts a stored filename into a display label.

Its behavior is intentionally small and predictable:

1. Remove a lowercase `.md` suffix when present.
2. Render any case variation of `readme` as `README`.
3. Capitalize the first character of all other names.
4. Replace hyphens with spaces in the remaining text.

Examples:

| Input | Result |
| --- | --- |
| `overview.md` | `Overview` |
| `getting-started.md` | `Getting started` |
| `README.md` | `README` |
| `readme` | `README` |
| `API.md` | `API` |

The function does not normalize underscores, trim whitespace, or apply title casing to every word. Those behaviors must be handled by the caller if required by a particular user interface.

### `sortTreeChildren`

`sortTreeChildren<TNode extends TreeNodeBase>(nodes: TNode[]): TNode[]` sorts a node array in place and recursively sorts the children of folder nodes.

The comparison order is:

1. README nodes first.
2. Folders before files.
3. Lower `sortOrder` values before higher values.
4. Alphabetical name order using case-insensitive locale comparison when the previous criteria tie.

An absent `sortOrder` is treated as positive infinity, so explicitly ordered nodes precede nodes without an order. Recursion only follows nodes whose `type` is `folder` and whose `children` property exists.

Because sorting mutates the supplied array and replaces recursively sorted child arrays, callers should pass a copy when their source collection must remain unchanged.

### `buildDocumentTree`

`buildDocumentTree<TNode extends TreeNodeBase, TDoc>(docs, mapFn, getParentPath, getPath): TNode[]` builds the complete hierarchy.

| Argument | Role |
| --- | --- |
| `docs` | Flat source records to convert. |
| `mapFn` | Converts each source record into an extended tree node. |
| `getParentPath` | Returns the intended parent path, or `null` when no explicit parent is available. |
| `getPath` | Returns the exact path used as the node-map key. |

The result is an array of sorted root nodes. Descendants are stored in their parent node's `children` array.

## Tree-Building Process

The implementation uses a three-stage process. The source comments describe it as a three-pass algorithm; the first stage creates the map, the second stage links records, and the final stage sorts the resulting tree.

```mermaid
flowchart LR
    Start["Start with flat records"] --> PassOne["Create one mapped node per record"]
    PassOne --> Index["Index nodes by exact path"]
    Index --> PassTwo["Resolve explicit parent path"]
    PassTwo --> Fallback["Fallback to path prefix when needed"]
    Fallback --> Attach{{"Parent exists?"}}
    Attach -->|"Yes"| Child["Append to parent children"]
    Attach -->|"No"| Root["Keep as root node"]
    Child --> Sort["Sort roots and descendants"]
    Root --> Sort
    Sort --> Done["Return document tree"]
```

### Stage One: Map Records to Nodes

For every source record, `mapFn` creates a node and `getPath(doc)` supplies its exact key. The node is stored in a `Map<string, TNode>`.

This stage keeps source-specific conversion outside the utility. For example, a caller can add permissions, URLs, timestamps, or content metadata to the node without changing the tree algorithm.

Paths are expected to be unique. Since the map is keyed by path, a later record with the same path replaces the earlier node in the map.

### Stage Two: Resolve Parent-Child Relationships

The builder visits the records again and retrieves each mapped node using its path. If the lookup unexpectedly fails, that record is skipped rather than causing the entire tree build to throw.

Parent resolution follows this order:

1. Ask `getParentPath(doc)` for an explicit parent path.
2. If no parent path is returned, derive a parent from the portion of the node path before its final slash, when such a portion exists.
3. Look up the resolved parent in the node map.
4. Append the node to `parent.children` when the parent exists.
5. Otherwise, place the node in `rootNodes`.

A missing parent therefore produces a visible root node instead of silently discarding the document. A `mapFn` does not need to pre-create `children`; the builder initializes that array when it attaches a child.

### Stage Three: Sort the Result

The builder passes the root collection to `sortTreeChildren`. Sorting then recurses through folder descendants, producing consistent ordering at every level.

## Data Flow and Invariants

```mermaid
flowchart TD
    Doc["Source document"] --> MapFn["Caller mapping function"]
    MapFn --> Node["Extended TreeNodeBase"]
    Doc --> DocPath["Exact document path"]
    DocPath --> Key["Map key"]
    Key --> ParentResolution["Parent resolution"]
    Node --> ParentResolution
    ParentResolution -->|"Known parent"| Children["Folder children array"]
    ParentResolution -->|"Unknown parent"| Roots["Root node array"]
    Children --> Ordered["Ordered descendants"]
    Roots --> Ordered
```

Important invariants are:

- Every successfully mapped record is considered during hierarchy construction.
- A node can be attached only through a path key present in the node map.
- An unresolved parent does not remove the node; it promotes the node to the root level.
- Folder descendants are recursively ordered, while file nodes are leaves for sorting purposes.
- The returned roots and child arrays contain the same extended node type supplied by the caller.

## Complexity and Performance

Let `n` be the number of source records and `h` be the maximum tree depth:

- Node mapping and path indexing are expected to be `O(n)` average time because `Map` lookups are constant time on average.
- Parent linking is expected to be `O(n)` average time.
- Sorting costs `O(n log n)` in the general case, distributed across sibling groups.
- Recursive traversal uses `O(h)` call-stack space, in addition to the node map and output tree.

The implementation stores both the path map and the resulting hierarchy during construction, so its additional indexing space is `O(n)`.

## Integration Guidance

### Choosing Paths

Use the same canonical path representation for `getPath` and the paths returned by `getParentPath`. A mismatch causes an existing parent to appear missing and promotes the child to the root collection.

When relying on automatic parent inference, ensure that paths use slash-separated segments and that the final segment identifies the document. If a source uses another path format, provide an explicit `getParentPath` implementation instead of relying on the fallback.

### Designing `mapFn`

A mapping function should populate at least `id`, `name`, `path`, and `type`. It may omit `children`, because the builder lazily initializes that property when needed. It should also preserve the name form expected by the sorting rules if README placement matters.

For display labels, apply `formatDocName` either while mapping the node or at the presentation boundary. If the raw filename is needed for path or source operations, keep it separately from the display `name`.

### Handling Orphans

The builder intentionally keeps records whose parent cannot be found at the root. This makes incomplete or partially synchronized document sources inspectable. Consumers that need to distinguish true roots from orphans should add source metadata during mapping or validate the returned roots afterward.

### Preserving Input Collections

`sortTreeChildren` mutates the array passed to it, and `buildDocumentTree` ultimately sorts its root array and child arrays. Treat the returned tree as the canonical ordered representation, or clone source arrays before invoking standalone sorting logic.

## Failure Modes and Edge Cases

| Condition | Behavior |
| --- | --- |
| `mapFn` and `getPath` produce a normal node and key | The node is indexed and linked normally. |
| `getParentPath` returns `null` for a nested slash path | The builder derives a parent path from the node path. |
| The derived or explicit parent is absent | The node becomes a root node. |
| A path lookup unexpectedly misses during linking | The record is skipped defensively. |
| A folder has no `children` array | The builder creates it before attaching a child. |
| A file has a `children` array | It is not recursively sorted because recursion is limited to folders. |
| `sortOrder` is absent | The node sorts after nodes with finite order values, subject to name comparison among equal effective orders. |
| A name is `README`, `readme`, or their `.md` forms | The node is placed before other nodes in its sibling group. |
| A name has an uppercase `.MD` suffix | The suffix is not removed by `formatDocName`, which checks for lowercase `.md`. |
| Two records share a path | The path map keeps the later mapped node, so path uniqueness should be enforced by callers. |

## Testing Considerations

Tests for integrations should cover both the generic algorithm and the source-specific callbacks:

- Empty input returns an empty root list.
- Flat records become root nodes.
- Explicit parent paths create nested children.
- Nested paths infer parents when no explicit parent is returned.
- Missing parents remain visible as roots.
- Children are initialized lazily.
- README nodes precede folders and files.
- Folders precede files.
- Finite `sortOrder` values and alphabetical tie-breaking behave consistently.
- Sorting recurses through multiple folder levels.
- Duplicate paths follow the documented path-map behavior.
- Name formatting handles Markdown suffixes, README casing, hyphens, and already formatted names.

## Role in the Frontend Core Library

Utils Tree Builder is a reusable infrastructure utility rather than a UI component. It supplies the normalized tree and ordering behavior that document navigation or document presentation layers can consume. Its dependency direction is intentionally simple: the builder depends on no application-specific document model, while callers depend on its generic node contract and callback-based integration boundary.

The implementation is part of the pinned OpenFrame Frontend Core artifact consumed by this frontend application. Changes to the shared source can therefore affect every document source that uses the exported functions, especially ordering, orphan handling, and display-name behavior.

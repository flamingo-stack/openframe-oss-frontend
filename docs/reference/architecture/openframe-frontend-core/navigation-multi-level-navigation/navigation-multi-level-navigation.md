# Navigation Multi Level Navigation

The Navigation Multi Level Navigation module provides the recursive documentation-tree navigation used by OpenFrame frontend applications. It renders the same navigation model in two presentation modes: a desktop tree and a mobile dropdown-style tree. Both modes support nested folders, selectable files, expandable branches, loading skeletons, and the convention that a folder's index document is the visually active destination.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository. Its implementation is defined in [`multi-level-navigation.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/multi-level-navigation.tsx).

## Purpose And Scope

Navigation Multi Level Navigation translates a tree of `NavigationNode` values into an interactive document browser. It is deliberately presentation-focused: callers own the selected path, expanded-node set, loading state, and navigation behavior, while the module is responsible for rendering those states consistently.

Its responsibilities are to:

- Display files and folders with distinct icons.
- Render arbitrary nesting through recursive navigation items.
- Separate selecting a node from expanding or collapsing its children.
- Apply a visual selection ribbon to the active document.
- Resolve folder selection through a configurable index filename, defaulting to `README.md`.
- Preserve layout dimensions while the document tree is loading.
- Provide desktop and mobile row heights and indentation without changing the navigation model.
- Expose a structural node type that can accept compatible document-tree data without a cast.

It does not fetch the document tree, perform routing, persist expansion state, or decide which document should be opened. Those behaviors remain with the host application.

## Architecture Overview

The module has one shared data model and two recursive renderers. The desktop renderer adds list semantics and accessible labels; the mobile renderer uses the same state and selection rules with compact sizing.

```mermaid
flowchart TD
    Data["NavigationNode tree"] --> Desktop["MultiLevelNavigation"]
    Data --> Mobile["MobileNavigationDropdown"]
    State["selectedPath and expandedNodes"] --> Desktop
    State --> Mobile
    Events["onNodeClick and onToggleExpand"] --> Desktop
    Events --> Mobile
    Desktop --> DesktopItem["Recursive desktop NavigationItem"]
    Mobile --> MobileItem["Recursive mobile MobileNavigationItem"]
    DesktopItem --> Visual["Selected state, icons, rows, and children"]
    MobileItem --> Visual
    Loading["Loading scope or isLoading"] --> Skeleton["Responsive tree skeleton"]
    Skeleton --> Desktop
    Skeleton --> Mobile
```

## Public Components And Types

### NavigationNode

`NavigationNode` is the shared tree node contract:

| Field | Type | Purpose |
| --- | --- | --- |
| `id` | `string` | Stable identity used as the React key and expansion-state key. |
| `name` | `string` | Display label. A trailing `.md` is removed from the rendered label. |
| `path` | `string` | Raw document or folder path used for selection comparisons. |
| `type` | `'file' \| 'folder'` | Selects file or folder iconography and folder behavior. |
| `hasReadme` | `boolean` | Marks a folder whose index document should receive the selection ribbon instead of the folder. |
| `children` | `NavigationNode[]` | Nested entries. Missing children are treated as an empty array. |
| `slug` | `string` | Optional caller metadata retained on the node. |
| `documentType` | `'markdown' \| 'pdf' \| 'google_sheet' \| 'figma' \| 'file'` | Optional document-tree compatibility metadata. |
| `sortOrder` | `number` | Optional ordering metadata retained on the node. |

The last two optional fields are intentionally not read by the renderer. They allow a structurally compatible document node to be passed to the navigation without a type assertion.

### MultiLevelNavigation

`MultiLevelNavigation` is the desktop tree component. It accepts the shared navigation props and renders a list labelled `Navigation list`. Each node has a primary row action, and nodes with children receive a separate expand or collapse control.

### MobileNavigationDropdown

`MobileNavigationDropdown` is the mobile presentation of the same tree. It uses the same node model, selected-path rules, expansion state, callbacks, and folder-index behavior. It differs in row height, indentation, and the absence of desktop list semantics on the outer container.

## Component Inputs And State Ownership

Both public components accept the following inputs:

| Input | Required | Description |
| --- | --- | --- |
| `nodes` | Yes | Root nodes to render. The component does not sort or mutate them. |
| `selectedPath` | Yes | Folder or file path representing the current document context. An empty value represents the landing state. |
| `expandedNodes` | Yes | A `Set<string>` containing expanded node IDs. |
| `onNodeClick` | Yes | Callback invoked when the main row is clicked. |
| `onToggleExpand` | No | Callback for the expand or collapse button. Without it, the toggle delegates to `onNodeClick`. |
| `isLoading` | No | Explicit loading flag. |
| `className` | No | Additional class names for the root or skeleton container. |
| `folderIndexFile` | No | Index filename used for implicit folder selection. It defaults to `README.md`, and comparison is case-insensitive. |

The components are controlled components. Clicking a row does not update `selectedPath` or `expandedNodes` internally. A parent must update those values and render again with the new state.

```mermaid
sequenceDiagram
    participant Host as Host application
    participant Nav as Navigation component
    participant User as Reader
    User->>Nav: Click document row
    Nav->>Host: onNodeClick(node)
    Host->>Host: Resolve route and selectedPath
    Host->>Nav: Render with updated selectedPath
    User->>Nav: Click expand control
    Nav->>Host: onToggleExpand(node.id)
    Host->>Nav: Render with updated expandedNodes
```

## Rendering And Interaction Flow

Each root node is rendered as a recursive item. A node's children are rendered only when both conditions are true: the node has at least one child and its ID is present in `expandedNodes`.

The main row always calls `onNodeClick`. For a folder with children, the adjacent icon button stops event propagation and invokes `onToggleExpand`. If that callback is absent, the control calls `onNodeClick` instead. This fallback lets a host use a single navigation callback when it does not need independent expansion state.

```mermaid
flowchart TD
    Start["Render node"] --> Children["Read node.children or empty array"]
    Children --> Row["Render file or folder row"]
    Row --> Click["Main row click"]
    Click --> Select["Call onNodeClick"]
    Row --> HasChildren{{"Has children?"}}
    HasChildren -->|"No"| Done["Finish node"]
    HasChildren -->|"Yes"| Toggle["Render expand control"]
    Toggle --> ToggleClick["Toggle control click"]
    ToggleClick --> Callback{{"onToggleExpand provided?"}}
    Callback -->|"Yes"| Expand["Call onToggleExpand"]
    Callback -->|"No"| SelectFallback["Call onNodeClick"]
    Expand --> Expanded{{"Node is expanded?"}}
    SelectFallback --> Expanded
    Expanded -->|"Yes"| Recurse["Render child items recursively"]
    Expanded -->|"No"| Done
    Recurse --> Done
```

## Selection Semantics

Selection is calculated by the private `isNodeVisuallySelected` function. It compares paths, not display names. This distinction matters because document-tree formatting can remove the `.md` extension from `name` while `path` retains it.

The rules are:

1. An exact `selectedPath` and `node.path` match selects the node.
2. An exact folder match is suppressed when the folder has an index file. The folder is treated as a container, not the active document.
3. A file is implicitly selected when its path is the selected folder path followed by the configured index filename.
4. When `selectedPath` is empty, the root index file is implicitly selected.
5. The configured index filename is compared case-insensitively.

The default index filename is imported from the shared document-tree navigation utility as the canonical `README.md` constant. The local alias preserves the component's call-site naming without creating a second source of truth.

```mermaid
flowchart TD
    Input["Node and selectedPath"] --> Exact{{"Paths match?"}}
    Exact -->|"Yes"| FolderIndex{{"Folder with index file?"}}
    FolderIndex -->|"Yes"| NotSelected["Folder is not visually selected"]
    FolderIndex -->|"No"| Selected["Visually selected"]
    Exact -->|"No"| File{{"Node is a file?"}}
    File -->|"No"| NotSelected
    File -->|"Yes"| ChildIndex{{"Path is selected folder plus index file?"}}
    ChildIndex -->|"Yes"| Selected
    ChildIndex -->|"No"| Landing{{"selectedPath is empty and path is root index?"}}
    Landing -->|"Yes"| Selected
    Landing -->|"No"| NotSelected
```

The selected row receives an active row state, a muted border and background treatment, and a narrow accent ribbon on the right edge. The open row intentionally suppresses hover variation so the active document remains visually stable.

## Loading Behavior And Skeletons

Loading is resolved before the tree is rendered. If `useLoadingScope()` reports loading or `isLoading` is true, the component renders a skeleton instead of navigation rows.

The desktop and mobile skeletons share the same structural helper:

- One root row is rendered first.
- Remaining rows are rendered as indented children of that open root.
- Each row contains an icon skeleton and a text-line skeleton.
- The skeleton uses the same list spacing, row frame, indentation, and row height as the loaded tree.
- The default row count is 17 for both variants.
- A caller can provide a different row count only through the internal skeleton configuration; the public components use the defaults.

Desktop rows use `h-12` and `ml-4`. Mobile rows use `h-11` and `ml-3`. Reusing the loaded layout constants helps avoid a large layout shift when the document tree becomes available.

The loading scope comes from the shared `useLoadingScope` utility, while the visual placeholders come from `MediaSkeleton` and `TextLineSkeleton`. These dependencies are assembled by the `@flamingo-stack/openframe-frontend-core` library.

## Desktop And Mobile Differences

The two renderers intentionally remain parallel so behavior does not diverge across breakpoints.

| Concern | Desktop | Mobile |
| --- | --- | --- |
| Public component | `MultiLevelNavigation` | `MobileNavigationDropdown` |
| Recursive item | `NavigationItem` | `MobileNavigationItem` |
| Row height | `h-12` | `h-11` |
| Child indentation | `ml-4` | `ml-3` |
| Root semantics | `role="list"` and `aria-label="Navigation list"` | Plain root container |
| Selected ribbon | Right-side accent ribbon | Right-side accent ribbon |
| Selection rules | Shared | Shared |
| Expansion rules | Shared | Shared |

Both variants use `Folder` for a collapsed folder, `FolderOpen` for an expanded folder, and `FileText` for files. The folder's `README` badge is shown when `type` is `folder` and `hasReadme` is true.

## Accessibility And Interaction Details

The desktop tree provides list and list-item roles, while each row is a button with an accessible action label such as `Select Policies` or `Selected Policies`. Expand controls expose `Expand` or `Collapse` labels and include the node name.

The mobile primary row does not add an explicit aria label, but it preserves native button behavior and the same visual and keyboard interaction model. Hosts should provide meaningful `name` values because those names are exposed through desktop labels and are the visible navigation text in both variants.

The expansion button stops propagation before invoking its callback. This prevents an expansion click from also triggering the primary row's selection callback.

## Styling And Layout Invariants

The implementation centralizes layout classes to keep loaded and loading states aligned:

- `NAV_LIST_CLASS` controls vertical spacing between entries.
- `NAV_ITEM_CLASS` controls spacing within a recursive item.
- `NAV_ROW_FRAME_CLASS` supplies the relative, bordered, rounded row frame and transition.
- `NAV_ROW_LAYOUT_CLASS` lets the main row consume available width beside the toggle.
- `NAV_ROW_PAD_CLASS` applies the entry's horizontal padding.
- `NAV_CHILDREN_CLASS` spaces expanded child lists.
- `NAV_INDENT_CLASS` controls depth indentation per presentation mode.

The main row truncates long names and retains a left-aligned label. Markdown filenames ending in `.md` are displayed without that suffix; other names are displayed unchanged.

## Data And Dependency Boundaries

Navigation Multi Level Navigation is a UI layer over a document-tree model. Its important dependency boundaries are:

```mermaid
flowchart LR
    TreeSource["Document tree source"] --> HostState["Host selected and expanded state"]
    HostState --> NavModule["Navigation Multi Level Navigation"]
    NavModule --> UiPrimitives["Button and loading primitives"]
    NavModule --> TreeRules["Canonical document-tree navigation rules"]
    NavModule --> Reader["Document viewer or routed page"]
```

The module imports the following shared library capabilities:

- `cn` for conditional class composition.
- `DEFAULT_FOLDER_INDEX_FILE` from document-tree navigation utilities for the canonical folder-index convention.
- `MediaSkeleton` and `TextLineSkeleton` for loading placeholders.
- `BUTTON_KIND_CLASS` and `Button` for consistent row and icon-button behavior.
- `useLoadingScope` for inherited loading state.
- Lucide icons for folder, file, and expansion affordances.

The source of these library capabilities is the external OpenFrame OSS Library file identified at the top of this document. This repository consumes them through the pinned `@flamingo-stack/openframe-frontend-core` preview artifact rather than defining local copies.

## Integration Guidance

A host integrating the module should:

1. Build or obtain a tree whose nodes have stable IDs and raw paths.
2. Keep `selectedPath` synchronized with the document viewer or router.
3. Keep `expandedNodes` in parent state, typically as a `Set` of node IDs.
4. Use `onNodeClick` to resolve folder and file destinations according to the host's document-viewing rules.
5. Supply `onToggleExpand` when expansion must be independent from selection.
6. Pass `folderIndexFile` only when the document system uses an index filename other than `README.md`.
7. Pass `isLoading` or use the shared loading scope while the tree is being assembled.

A minimal controlled integration shape is shown below:

```typescript
const [selectedPath, setSelectedPath] = useState('guides');
const [expandedNodes, setExpandedNodes] = useState<Set<string>>(new Set(['guides']));

const toggleNode = (nodeId: string) => {
  setExpandedNodes(previous => {
    const next = new Set(previous);
    if (next.has(nodeId)) next.delete(nodeId);
    else next.add(nodeId);
    return next;
  });
};

<MultiLevelNavigation
  nodes={navigationTree}
  selectedPath={selectedPath}
  expandedNodes={expandedNodes}
  onNodeClick={node => setSelectedPath(node.path)}
  onToggleExpand={toggleNode}
/>
```

The example demonstrates the control flow only. A production host may need to navigate to a folder's index document rather than storing the folder path directly, especially when `hasReadme` is true.

## Error And Edge-Case Considerations

- Empty `nodes` produces an empty navigation list after loading completes.
- Missing `children` is safe and is treated as no children.
- A folder with `hasReadme` but no materialized README child can suppress its own selection without displaying an implicitly selected child. The tree source should keep the flag and children consistent.
- Duplicate node IDs can cause React key collisions and incorrect expansion behavior. IDs should be unique across the rendered tree.
- A `folderIndexFile` value should be a filename, not a path. The comparison appends it to the selected folder path.
- The selection comparator uses exact path structure and case-insensitive index-file matching; it does not normalize arbitrary path separators or trailing slashes.
- Very deep trees remain functional because rendering is recursive, but hosts should consider the visual and accessibility cost of excessive nesting.

## Testing And Maintenance Focus

Changes to this module should preserve the following behaviors:

- File and folder icons reflect node type and expansion state.
- Main-row clicks invoke `onNodeClick` exactly once.
- Toggle clicks do not bubble into the main row.
- The fallback from `onToggleExpand` to `onNodeClick` remains intact.
- Expanded nodes render their descendants in source order.
- Folder index selection works for the default and custom index filename, including case differences.
- The root index file is selected when `selectedPath` is empty.
- Loading scope and explicit loading flags both render the correct skeleton.
- Desktop and mobile variants remain behaviorally equivalent apart from documented layout differences.
- Skeleton rows retain the loaded tree's spacing and approximate geometry.

## Summary

Navigation Multi Level Navigation is a controlled, recursive navigation surface for documentation trees. It separates navigation state from presentation, centralizes the folder-index selection convention, and keeps desktop and mobile behavior aligned. The module's small public API makes it reusable across document viewers while its shared loading and UI primitives keep its appearance consistent with the broader OpenFrame frontend.

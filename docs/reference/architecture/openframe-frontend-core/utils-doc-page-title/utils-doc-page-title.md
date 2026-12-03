# Utils Doc Page Title

The Utils Doc Page Title module defines how a documentation viewer chooses a page heading, identifies the document represented by a selected tree node, and removes a duplicated leading title heading from rendered Markdown. It is implemented in the shared `@flamingo-stack/openframe-frontend-core` artifact and is used by applications that render document trees and document content.

Source implementation: [doc-page-title.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/doc-page-title.ts).

## Purpose and Scope

The Utils Doc Page Title module keeps the navigation tree, server-rendered heading, and document body consistent. Its central rule is:

1. Use the document's first level-one heading when the displayed content is the selected node's own document.
2. Otherwise, use the selected tree node's trimmed name.
3. When the body begins with the same title heading, remove that heading before rendering the body so the page does not display the title twice.

The module also resolves a route-like document address to a tree node and distinguishes between content that belongs to a selected node and content that is merely still loading after navigation.

## Architecture Overview

The module is a small coordination layer over three document concerns:

- `DocContent`, which supplies the document path, parsed sections, and source content.
- `DocNode`, which supplies the tree node type, path, and display name.
- Shared document helpers, including tree-path lookup and Markdown heading scanning.

```mermaid
flowchart TD
    Route["Document route"] --> Find["findDocumentNode"]
    Find --> Tree["Document tree"]
    Tree --> Node["Selected DocNode"]
    Content["Loaded DocContent"] --> Own["isOwnDocument"]
    Node --> Own
    Own --> Title["documentPageTitle"]
    Content --> Title
    Content --> Clean["withoutTitleHeading"]
    Scan["Markdown heading scanner"] --> Clean
    Title --> Viewer["Document viewer heading"]
    Clean --> Viewer
```

The module does not fetch content, build the document tree, or render HTML. Those responsibilities remain with the surrounding documentation application and the shared document-source and tree-navigation utilities.

## Component Responsibilities

### `documentPageTitle`

Selects the heading shown for a documentation page. It reads the first level-one section from `content.sections` only when the loaded content is the node's own document. If that heading is unavailable, it falls back to the tree node's trimmed `name`.

This prevents a folder from temporarily adopting the title of a child document when the folder is displaying that child's body. A folder therefore retains its own tree name unless its own index or same-named document supplies the body title.

### `isOwnDocument`

Determines whether a content path represents the selected node's own document.

- Non-folder nodes are always treated as owning the displayed content.
- A folder owns content addressed by the folder path itself.
- A direct `README` file under the folder is considered the folder's own document.
- A direct file whose stem matches the folder stem is also considered the folder's own document.
- A nested child document is not the folder's own document.
- A missing node is treated as owning the content, preserving a useful title behavior while tree data is unavailable.

Paths are compared without trailing slashes, without `.md` or `.mmd` extensions, and without case sensitivity.

### `isSelectedDocument`

Determines whether loaded content belongs to the currently selected tree node. A direct path match succeeds. For folders, any descendant path also succeeds.

This deliberately differs from `isOwnDocument`: a folder can have selected descendant content while that content is not the folder's own landing document. The distinction prevents stale content and folder headings from being conflated during navigation.

### `findDocumentNode`

Resolves a route address against a document tree. It first searches for the supplied path, then retries with `.md` appended. Empty paths and empty structures return `null`.

The extension fallback supports routes such as `quick-start` when the stored tree entry is `quick-start.md`.

### `withoutTitleHeading`

Returns a `DocContent` value with the opening level-one title removed when all of the following are true:

- A first level-one section title exists.
- The content body is non-empty.
- The Markdown heading scanner identifies a leading level-one heading.
- The heading uses ATX syntax with up to three leading spaces, followed by `#` and whitespace.
- Only frontmatter and blank lines occur before the heading.

When the heading is removed, the corresponding first level-one entry is also removed from `sections`. All other content and metadata are preserved through a shallow copy. If any condition fails, the original object is returned unchanged.

## Title Resolution Flow

```mermaid
flowchart TD
    Start["Loaded content and selected node"] --> OwnCheck{"Own document?"}
    OwnCheck -->|"Yes"| First["Read first level-one section"]
    OwnCheck -->|"No"| NodeName["Read selected node name"]
    First --> HasTitle{"Title present?"}
    HasTitle -->|"Yes"| UseHeading["Use document heading"]
    HasTitle -->|"No"| NodeName
    NodeName --> HasName{"Trimmed name present?"}
    HasName -->|"Yes"| UseName["Use tree name"]
    HasName -->|"No"| Undefined["Return undefined"]
    UseHeading --> Result["Page title"]
    UseName --> Result
    Undefined --> Result
```

The first level-one title is obtained from the parsed section list rather than by independently parsing the body. This ensures the title agrees with the section structure already supplied to the viewer.

## Path Classification

The path predicates use two related normalization strategies:

- `addressOf` removes trailing slashes and a final `.md` or `.mmd` extension, then lowercases the result.
- `stemOf` takes the final path segment, removes its extension, and lowercases it.

For a folder path `guides`, direct candidates include `guides`, `guides/README.md`, and `guides/guides.md`. A path such as `guides/setup/README.md` is a descendant document, but not the folder's own document.

```mermaid
flowchart LR
    Folder["Folder: guides"] --> Direct["guides"]
    Folder --> Readme["guides/README.md"]
    Folder --> SameName["guides/guides.md"]
    Folder --> Child["guides/setup.md"]
    Direct --> Own["Own document"]
    Readme --> Own
    SameName --> Own
    Child --> Descendant["Selected descendant, not own document"]
```

## Rendering and Navigation Interaction

A typical viewer flow is:

1. Resolve the route with `findDocumentNode`.
2. Keep the selected `DocNode` while content is fetched.
3. Use `isSelectedDocument` to avoid presenting a previous document as if it were the newly selected node.
4. Use `documentPageTitle` to choose the stable page heading.
5. Pass content through `withoutTitleHeading` before rendering the body.

```mermaid
sequenceDiagram
    participant Router
    participant Tree
    participant Utils as "Title utilities"
    participant Viewer
    Router->>Tree: Resolve route
    Tree-->>Utils: Selected node
    Router->>Viewer: Request document content
    Viewer->>Utils: Check selected and own paths
    Utils-->>Viewer: Page title and cleaned content
    Viewer-->>Viewer: Render heading and body
```

`isSelectedDocument` is especially important immediately after a tree click. Selection can move before the new document request finishes, so the previous content may still be present. The predicate lets the viewer distinguish transitional content from content belonging to the selected folder or document.

## Frontmatter and Heading Removal

`withoutTitleHeading` recognizes a leading YAML frontmatter block only when the first line is `---` and a later line also contains only `---`. The heading can follow frontmatter and blank lines, but any other text before the heading prevents removal.

For example, this body is eligible for title removal:

```markdown
---
layout: guide
---

# Quick Start

Begin here.
```

After processing, the body starts with the blank-line structure that followed the heading, while the title section is removed from the section list. A heading that is not the first meaningful content, a setext heading, a heading inside a code fence, or a level-two heading is left intact.

The function relies on `scanHeadings` to locate the first parsed heading, which protects against treating a heading inside a fenced code block as the document title. It then applies a stricter source-line check before editing the content.

## Public API Summary

| Component | Inputs | Result | Main Use |
|---|---|---|---|
| `documentPageTitle` | Optional content and node | `string` or `undefined` | Compute the viewer page heading |
| `findDocumentNode` | Optional path and `DocNode[]` | `DocNode` or `null` | Resolve a route to a tree node |
| `isOwnDocument` | Optional node and content path | `boolean` | Identify a folder's own document |
| `isSelectedDocument` | Optional node and content path | `boolean` | Detect content belonging to the selection |
| `withoutTitleHeading` | `DocContent` | `DocContent` | Avoid duplicate page titles in the body |

The functions accept nullable or optional inputs where the application may not yet have route, tree, or content data. Their fallback behavior is intentional and avoids forcing loading-state checks into every caller.

## Invariants and Edge Cases

- Empty or whitespace-only node names do not produce a fallback title.
- A missing node causes `isOwnDocument` and `isSelectedDocument` to return `true`, which preserves permissive behavior while data is incomplete.
- A non-folder node is considered its own document regardless of the content path.
- Path matching is case-insensitive and extension-insensitive for Markdown and Mermaid Markdown files.
- Folder ownership is limited to the folder itself and direct index or same-named files.
- Descendant content can be selected without being the folder's own content.
- `withoutTitleHeading` does not mutate the supplied `DocContent` object.
- Content with no removable heading is returned by identity, which avoids unnecessary updates.
- The section list is kept synchronized with the body when the opening title is removed.
- A malformed or unclosed frontmatter block is not treated as frontmatter for removal purposes.

## Dependency Boundaries

The implementation imports document types from the shared document-source types and delegates tree lookup to the shared document tree-navigation utility. Markdown heading discovery is delegated to the shared heading-ID scanner. These dependencies provide structure and parsing primitives; the Utils Doc Page Title module supplies the policy for title ownership and display.

The consuming application is responsible for fetching content, constructing `DocNode` trees, deciding when to render loading states, and applying the returned `DocContent` to a Markdown renderer.

## Maintenance Guidance

When changing this module, preserve the distinction between:

- the node selected in navigation,
- the document currently loaded, and
- the selected node's own landing document.

Changes to path normalization should be tested against trailing slashes, extensionless routes, uppercase paths, folder indexes, same-named folder documents, and nested descendants. Changes to heading removal should be tested with frontmatter, blank lines, fenced code, non-ATX headings, multiple level-one headings, and content that begins with explanatory text.

The title policy should remain aligned with server-side document title generation. If the server and viewer choose different headings, users can see a title change during hydration or navigation.

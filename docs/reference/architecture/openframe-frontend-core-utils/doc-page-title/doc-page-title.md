# Doc Page Title

The **Doc Page Title** module defines the title and body-normalization rules for rendered documentation pages. It determines which heading a viewer should see, resolves a documentation-tree node from an address, distinguishes a node's own document from a nested document, and removes a duplicated leading level-one Markdown heading when the host already renders that heading as the page title.

The module is supplied by the OpenFrame OSS Library's `@flamingo-stack/openframe-frontend-core` artifact and is used by this application's documentation surfaces at runtime. Its implementation is available in [`doc-page-title.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/doc-page-title.ts).

## Purpose and Scope

Doc Page Title centralizes the relationship between three pieces of documentation state:

- **Document content**: the loaded path, parsed sections, and Markdown body.
- **Selected tree node**: the folder or document the viewer considers selected.
- **Rendered page heading**: the first level-one heading from the document, or the tree node's display name when no heading is available.

The module also protects navigation transitions. A user can select a folder while the previous document is still being fetched; during that interval, the old content must not be treated as the newly selected page. `isSelectedDocument` provides that distinction.

## Architecture Overview

```mermaid
flowchart TD
    DocContent["Loaded documentation content"] --> Title["documentPageTitle"]
    DocNode["Selected documentation node"] --> Title
    Title --> Heading["Rendered page heading"]
    DocContent --> Own["isOwnDocument"]
    DocNode --> Own
    ContentPath["Loaded content path"] --> Own
    DocNode --> Selected["isSelectedDocument"]
    ContentPath --> Selected
    Structure["Documentation tree"] --> Find["findDocumentNode"]
    Address["Route or address"] --> Find
    Markdown["Markdown body"] --> Strip["withoutTitleHeading"]
    Sections["Parsed section list"] --> Strip
    Strip --> Body["Body without duplicate title heading"]
```

The module delegates tree lookup to the Doc Tree Navigation utilities and heading parsing to the Markdown Heading ID utilities. It does not fetch documents, mutate the browser title directly, or render a component. It returns title strings, tree nodes, or normalized `DocContent` values for a host page to render.

## Core Components

### `documentPageTitle`

`documentPageTitle` computes the heading for the current documentation page.

```typescript
export function documentPageTitle(
  content: Pick<DocContent, 'sections' | 'path'> | null | undefined,
  node: Pick<DocNode, 'type' | 'path' | 'name'> | null | undefined,
): string | undefined
```

Its decision order is:

1. If content exists and represents the selected node's own document, use the first parsed level-one section title after trimming whitespace.
2. If no usable content title is available, use the selected node's trimmed `name`.
3. If neither source provides a non-empty value, return `undefined`.

A folder can display the body of a nested document while it is loading or when it has no own index document. In that case, the nested document's level-one heading is deliberately not used as the folder page heading; the folder's own name remains authoritative.

### `isOwnDocument`

`isOwnDocument` answers whether loaded content is the selected node's own document.

```typescript
export function isOwnDocument(
  node: Pick<DocNode, 'type' | 'path'> | null | undefined,
  contentPath: string,
): boolean
```

The rules are:

- A missing node is treated as own content.
- A non-folder node is always treated as own content.
- A folder is own content when the content path addresses the folder itself.
- A direct child named `README` is considered the folder's own index document.
- A direct child whose stem matches the folder stem is also considered the folder's own document.
- A nested path below that direct-child level is not the folder's own document.

Path comparisons are case-insensitive, ignore trailing slashes, and ignore `.md` or `.mmd` extensions. Folder index handling therefore supports both an address such as `guides` and a stored file such as `guides/README.md`.

### `isSelectedDocument`

`isSelectedDocument` determines whether the loaded content belongs to the currently selected tree node.

```typescript
export function isSelectedDocument(
  node: Pick<DocNode, 'type' | 'path'> | null | undefined,
  contentPath: string,
): boolean
```

For a document node, the normalized selected and shown addresses must match exactly. For a folder node, the shown address may be the folder itself or any path below the folder. A missing node returns `true`, allowing callers to treat an unresolved selection as non-blocking.

This check is intentionally broader than `isOwnDocument`: a folder selection can legitimately encompass a document nested under the folder, while only the folder's index or same-named document is considered its own document for title selection.

### `findDocumentNode`

`findDocumentNode` resolves an address against a documentation tree.

```typescript
export function findDocumentNode(
  path: string | null | undefined,
  structure: DocNode[],
): DocNode | null
```

The function returns `null` for a missing address or an empty structure. Otherwise it first asks the tree navigation helper to resolve the address as given. If that fails, it retries with `.md` appended. This supports routes that omit the extension while the underlying document tree stores the file with an extension.

The function does not perform broad fuzzy matching: resolution is delegated to `findDocNodeByPath`, followed by one explicit extension fallback.

### `withoutTitleHeading`

`withoutTitleHeading` removes a body heading only when it is exactly the heading already selected for the page title.

```typescript
export function withoutTitleHeading(content: DocContent): DocContent
```

The input is returned unchanged unless all of the following are true:

- The parsed sections contain a non-empty level-one title.
- The body exists.
- The first scanned heading is level one.
- The first heading is an ATX heading beginning with `#` and optional leading indentation.
- Only frontmatter and blank lines occur before that heading.

When removal occurs, the function returns a new content object with the heading line removed and the corresponding first level-one section removed from `sections`. Other fields are preserved through object spread. The original `DocContent` object is not mutated.

## Title Resolution Flow

```mermaid
flowchart TD
    Start["Receive content and selected node"] --> HasOwn["Content is the node's own document?"]
    HasOwn -->|"Yes"| FirstTitle["Read first level-one section title"]
    HasOwn -->|"No"| NodeName["Read trimmed node name"]
    FirstTitle --> HasTitle{{"Usable title?"}}
    HasTitle -->|"Yes"| ReturnTitle["Return document title"]
    HasTitle -->|"No"| NodeName
    NodeName --> HasName{{"Usable node name?"}}
    HasName -->|"Yes"| ReturnName["Return tree name"]
    HasName -->|"No"| ReturnUndefined["Return undefined"]
```

The title is based on parsed section metadata rather than rescanning Markdown directly. This keeps the displayed title consistent with the document's section list and avoids selecting a later level-one heading when the first one is absent or malformed.

## Document Identity Rules

The module uses two related but distinct identity tests.

| Test | Question | Folder behavior |
| --- | --- | --- |
| `isOwnDocument` | Is this content the folder's own page document? | Only the folder path, direct `README`, or direct same-named document qualifies. |
| `isSelectedDocument` | Does this content belong to the selected node? | Any content path at or below the selected folder qualifies. |

The distinction prevents a nested document's heading from replacing a folder heading while still allowing the folder selection to remain active during navigation.

Address normalization is shared conceptually by both checks:

- Remove trailing slashes.
- Remove a final `.md` or `.mmd` extension.
- Compare using lowercase text.

`isOwnDocument` additionally extracts a final path segment, removes any extension, and compares the resulting stem for `README` and same-named folder documents.

## Body Normalization Flow

```mermaid
flowchart TD
    Input["DocContent"] --> TitleCheck["Find first level-one section title"]
    TitleCheck --> BodyCheck{{"Title and body exist?"}}
    BodyCheck -->|"No"| Unchanged["Return original content"]
    BodyCheck -->|"Yes"| Scan["Scan Markdown headings"]
    Scan --> LeadingCheck{{"First heading is level-one ATX heading?"}}
    LeadingCheck -->|"No"| Unchanged
    LeadingCheck -->|"Yes"| PrefixCheck{{"Only frontmatter and blanks precede it?"}}
    PrefixCheck -->|"No"| Unchanged
    PrefixCheck -->|"Yes"| Remove["Remove heading and matching section"]
    Remove --> Normalized["Return normalized DocContent"]
```

Frontmatter recognition is deliberately narrow. It requires the first line to be `---` and a later line, after the first line, to contain only `---`. If the closing delimiter is missing, the module treats the frontmatter boundary as unknown and leaves the content unchanged.

## Integration With Documentation Rendering

A typical host page can apply the module in this order:

1. Resolve the route address with `findDocumentNode`.
2. Load the document content for the resolved node.
3. Use `isSelectedDocument` to avoid presenting stale content as the newly selected page.
4. Compute the page heading with `documentPageTitle`.
5. Pass the content through `withoutTitleHeading` before rendering the Markdown body.
6. Render the returned heading separately from the normalized body.

```mermaid
sequenceDiagram
    participant Viewer
    participant Host as "Documentation host"
    participant Tree as "Documentation tree"
    participant Content as "Content loader"
    participant Titles as "Doc Page Title"
    Viewer->>Host: Select route or tree node
    Host->>Titles: findDocumentNode(address, structure)
    Titles->>Tree: Resolve exact path
    Tree-->>Titles: Node or null
    Host->>Content: Load node content
    Content-->>Host: DocContent
    Host->>Titles: isSelectedDocument(node, content.path)
    Titles-->>Host: Selection status
    Host->>Titles: documentPageTitle(content, node)
    Titles-->>Host: Heading or undefined
    Host->>Titles: withoutTitleHeading(content)
    Titles-->>Host: Renderable content
    Host-->>Viewer: Heading and body
```

## Behavior Examples

### Own Markdown Document

Given a selected document at `guides/quick-start.md` with a first section title of `Quick Start`, `documentPageTitle` returns `Quick Start`. If the body begins with `# Quick Start` and only frontmatter or blank lines precede it, `withoutTitleHeading` removes that line from the body so the title is not shown twice.

### Folder Index

Given a selected folder at `guides` and content loaded from `guides/README.md`, `isOwnDocument` returns `true`. The first level-one title from the README is therefore eligible to become the page heading.

### Same-Named Folder Document

Given a folder at `guides` and content loaded from `guides/guides.md`, the direct child's stem matches the folder stem. The content is treated as the folder's own document.

### Nested Document Under a Folder

Given a selected folder at `guides` and content loaded from `guides/advanced/networking.md`, `isSelectedDocument` returns `true`, but `isOwnDocument` returns `false`. The folder remains the selected branch, while `documentPageTitle` falls back to the folder's name rather than adopting the nested document's heading.

### Extensionless Address

Given a tree containing `quick-start.md`, `findDocumentNode('quick-start', structure)` first tries the extensionless path and then retries as `quick-start.md`.

### Unsafe Heading Removal Candidate

If a level-one heading is preceded by non-blank prose, appears after an unclosed frontmatter block, or is not the first scanned heading, `withoutTitleHeading` returns the original content. This avoids deleting a heading that is part of the document body rather than the page's title declaration.

## Edge Cases and Guarantees

- Whitespace-only section titles and node names are ignored.
- `null` and `undefined` content or nodes are supported by the title and identity helpers.
- Non-folder nodes do not require special path conventions for own-document detection.
- Only `.md` and `.mmd` extensions are stripped during address normalization.
- The title-heading removal operation preserves all content fields not explicitly changed.
- The body and section list are changed together, preventing the removed heading from remaining in navigation metadata.
- Content is never modified in place.
- A title is not inferred from a nested document when the selected node is a folder and the nested document is not its own index or same-named page.

## Dependencies and Ownership

The module is part of `@flamingo-stack/openframe-frontend-core`, consumed by the OpenFrame OSS Frontend application at the pinned package version recorded for this repository. Its direct code-level dependencies are:

- **Doc Tree Navigation**: supplies `findDocNodeByPath` for documentation-tree lookup.
- **Markdown Heading ID**: supplies `scanHeadings` for locating the first Markdown heading.
- **Doc Source types**: supplies `DocContent` and `DocNode` contracts.

These dependencies provide lookup, parsing, and type contracts; Doc Page Title owns the policy that decides which title is authoritative and when a heading can safely be removed.

## Maintenance Guidance

When changing this module, preserve the distinction between selected content and own content. Changes to path normalization should be evaluated against folder indexes, same-named documents, extensionless routes, case differences, and trailing slashes. Changes to heading removal should be tested with frontmatter, indentation, blank-line prefixes, non-ATX headings, multiple headings, and content without a parsed section title.

The most important invariant is that a page heading and its Markdown body must not duplicate the same leading title, while a legitimate body heading must never be removed merely because it is level one.

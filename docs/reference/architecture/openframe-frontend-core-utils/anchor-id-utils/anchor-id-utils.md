# Anchor Id Utils

The Anchor Id Utils module provides tolerant, GitHub-compatible resolution for in-page heading links. It bridges differences between GitHub's generated fragment identifiers and the shared heading identifiers rendered by OpenFrame frontend applications.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/anchor-id.ts). It is consumed at runtime by applications in this repository through the shared same-page hash navigation flow.

## Purpose and Scope

Anchor Id Utils owns the compatibility layer between two valid but slightly different heading-id conventions:

- GitHub-compatible links can retain a leading hyphen after an emoji is stripped.
- GitHub can preserve repeated hyphens around removed punctuation.
- Duplicate headings can use a different numeric suffix offset than the shared heading-id deduper.
- The shared slugging implementation remains the single source of truth for the base slug shape.

The module does not generate heading ids, mutate the document, scroll the page, or intercept every failed browser fragment navigation. It only normalizes a requested fragment and searches for the corresponding heading element. The caller can then decide how to perform navigation.

## Architecture Overview

```mermaid
flowchart TD
    Author["Markdown Heading"] --> Github["GitHub Fragment Convention"]
    Author --> SharedSlug["Shared Heading Slugger"]
    Github --> RequestedHash["Requested Hash"]
    SharedSlug --> RenderedHeading["Rendered Heading ID"]
    RequestedHash --> Resolver["Anchor Id Utils Resolver"]
    RenderedHeading --> Resolver
    Resolver --> ExactPass["Normalized Direct Lookup"]
    ExactPass --> ScanPass["Normalized Heading Scan"]
    ScanPass --> DuplicatePass["Duplicate Suffix Shift"]
    DuplicatePass --> Target["Heading Element or Null"]
```

The module depends on `slugifyHeadingText` from the sibling [Markdown Heading ID](../markdown-heading-id/markdown-heading-id.md) module. This keeps emoji removal, case conversion, punctuation handling, whitespace conversion, and edge trimming centralized. Anchor Id Utils adds only the compatibility behavior that is specific to comparing external and rendered ids.

## Public Components

| Component | Role | Result |
| --- | --- | --- |
| `normalizeAnchorId` | Converts an anchor id into a comparable slug form | A normalized string |
| `findAnchorElementByNormalizedId` | Resolves a requested fragment against heading elements in a document | A matching `HTMLElement` or `null` |

## Normalization Pipeline

`normalizeAnchorId` accepts a raw anchor id and delegates the main slug transformation to `slugifyHeadingText`. It then performs two compatibility steps:

1. Collapses every run of hyphens into one hyphen.
2. Removes leading and trailing hyphens.

Conceptually, the resulting pipeline is:

```text
raw id
  -> shared heading slug transformation
  -> collapse repeated hyphens
  -> trim edge hyphens
  -> comparable anchor id
```

This makes ids from both conventions comparable without changing the ids already present in the document.

### Normalization Examples

| Input | Normalized result | Why it matters |
| --- | --- | --- |
| `-getting-started` | `getting-started` | Removes a GitHub-style leading separator |
| `-community--support` | `community-support` | Collapses a leading separator and an interior repeated separator |
| `Getting Started` | `getting-started` | Applies the shared slug transformation |
| `community-support` | `community-support` | Leaves an already compatible id stable |

Normalization is intentionally string-only and has no document dependency. That makes it suitable for comparing a URL fragment with an element id before any DOM lookup occurs.

## Resolution Algorithm

`findAnchorElementByNormalizedId` resolves a raw fragment in three ordered passes. The ordering is important because each later pass makes a broader assumption than the previous one.

```mermaid
flowchart TD
    Start["Raw Fragment ID"] --> Normalize["Normalize Anchor ID"]
    Normalize --> Empty{{"Normalized ID Empty?"}}
    Empty -->|"Yes"| NoMatch["Return null"]
    Empty -->|"No"| Changed{{"Normalization Changed ID?"}}
    Changed -->|"Yes"| Direct["getElementById Normalized ID"]
    Changed -->|"No"| Scan["Scan Heading Elements"]
    Direct --> DirectFound{{"Direct Match Found?"}}
    DirectFound -->|"Yes"| ReturnDirect["Return Direct Match"]
    DirectFound -->|"No"| Scan
    Scan --> ScanFound{{"Normalized Heading Match?"}}
    ScanFound -->|"Yes"| ReturnHeading["Return Heading"]
    ScanFound -->|"No"| Shift["Try Duplicate Suffix Shift"]
    Shift --> ReturnShift["Return Shifted Match or null"]
```

### Pass 1: Normalized Direct Lookup

If normalization changes the raw id, the resolver first calls `document.getElementById` with the normalized value. This is a fast path for the common emoji-and-edge-hyphen mismatch. It avoids scanning the document when the normalized id already corresponds directly to a rendered heading.

If the raw id is already normalized, this direct lookup is skipped. The exact browser lookup has already been attempted by the surrounding navigation flow, and the module reserves its work for tolerant matching.

### Pass 2: Normalized Heading Scan

The resolver scans only heading elements with ids:

- `h1`
- `h2`
- `h3`
- `h4`
- `h5`
- `h6`

For each candidate, it normalizes the element's id and compares the result with the normalized requested id. This catches cases where the rendered element id itself contains a non-canonical hyphen pattern, such as repeated hyphens created by a literal separator in a heading.

Restricting the candidate set to identified headings keeps the fallback semantically aligned with the module's purpose. A non-heading element with an arbitrary matching id is not selected by this fuzzy pass.

### Pass 3: Duplicate-Heading Suffix Shift

The final fallback handles the numbering difference between GitHub and the shared heading-id deduper. For repeated headings, GitHub starts duplicate numbering at one, while the shared deduper uses the occurrence count. For example:

| Heading occurrence | GitHub id | Shared rendered id |
| --- | --- | --- |
| First `Setup` | `setup` | `setup` |
| Second `Setup` | `setup-1` | `setup-2` |

When the normalized request ends in `-N`, the resolver attempts the corresponding rendered id with `N + 1`. This pass runs only after the direct lookup and full heading scan fail. That ordering prevents a valid, independently rendered id such as `step-2` from being incorrectly redirected while an exact candidate exists.

The suffix parser requires a non-empty base followed by a decimal ordinal. It also rejects ordinals that are not safe JavaScript integers before constructing the shifted id.

## Integration With Hash Navigation

Anchor Id Utils is a lower-level resolver, not the public navigation entry point. The source module documents `getHashTargetElement` in [Same Page Hash Navigation](../same-page-hash-nav/same-page-hash-nav.md) as the single resolver used by hash consumers. That navigation utility applies Anchor Id Utils as its final compatibility pass.

The resulting responsibility boundary is:

```mermaid
sequenceDiagram
    participant User as User
    participant Nav as Same Page Hash Navigation
    participant Anchor as Anchor Id Utils
    participant Doc as Document
    User->>Nav: Activate in-page hash link
    Nav->>Doc: Try normal hash target resolution
    Nav->>Anchor: Resolve unresolved fragment
    Anchor->>Doc: Normalize and inspect headings
    Doc-->>Anchor: Matching heading or no match
    Anchor-->>Nav: HTMLElement or null
    Nav-->>User: Navigate to match or preserve default behavior
```

Returning `null` is deliberate. When no heading matches, the caller can leave the browser's normal behavior intact rather than hijacking a fragment that does not belong to the module.

## Data and Runtime Characteristics

### Inputs

- `normalizeAnchorId` receives a raw `string`.
- `findAnchorElementByNormalizedId` receives a raw id and a `Document`.
- The document is expected to contain rendered heading elements when resolution is attempted.

### Outputs

- `normalizeAnchorId` always returns a string, which may be empty when the input contains no meaningful slug content.
- `findAnchorElementByNormalizedId` returns the first matching heading in document query order or `null`.

### Side Effects

The functions are read-only with respect to the document. They do not:

- Change element ids.
- Change the URL.
- Scroll the viewport.
- Add event listeners.
- Modify application state.

### Complexity

The normalized direct lookup is constant-time with respect to the number of headings from the perspective of the module's algorithm. If that lookup misses, the heading fallback performs one document query and a linear scan of identified headings. The duplicate shift performs one final id lookup. The resolver therefore favors the fast path while keeping the compatibility fallback bounded to the heading set.

## Usage Guidance

Use `normalizeAnchorId` when two anchor-id representations must be compared without selecting an element. Use `findAnchorElementByNormalizedId` when a navigation flow needs a tolerant DOM target.

```typescript
const target = findAnchorElementByNormalizedId(fragmentId, document)

if (target) {
  target.scrollIntoView()
}
```

The example shows the resolver's narrow contract. Production navigation should continue to use the shared same-page hash navigation entry point so scrolling, URL handling, and fallback behavior remain centralized.

## Edge Cases and Safeguards

- An input that normalizes to an empty string returns `null` immediately.
- A direct lookup is attempted only when normalization changes the requested id, avoiding redundant work for already canonical fragments.
- The fuzzy scan considers identified headings only.
- Duplicate shifting occurs only after other matching strategies fail.
- Non-safe numeric suffixes are ignored rather than coerced into potentially incorrect ids.
- A missing match returns `null`, preserving the caller's ability to use default browser behavior.

## Maintenance Considerations

The shared slugging chain is intentionally imported rather than reimplemented. Changes to heading-id generation should therefore be made in [Markdown Heading ID](../markdown-heading-id/markdown-heading-id.md) first, then evaluated against the normalization and duplicate-compatibility rules here.

When changing this module, preserve the pass ordering. In particular, moving duplicate shifting earlier can resolve a fragment to an unrelated heading, while changing the heading selector can broaden fuzzy matching beyond document headings.

## Dependency Summary

```mermaid
flowchart LR
    App["OpenFrame Frontend App"] --> Core["openframe-frontend-core"]
    Core --> Anchor["Anchor Id Utils"]
    Anchor --> Heading["Markdown Heading ID"]
    Hash["Same Page Hash Navigation"] --> Anchor
    App --> Hash
```

- **Provided by:** `@flamingo-stack/openframe-frontend-core`.
- **Primary internal dependency:** [Markdown Heading ID](../markdown-heading-id/markdown-heading-id.md), through `slugifyHeadingText`.
- **Primary integration caller:** [Same Page Hash Navigation](../same-page-hash-nav/same-page-hash-nav.md), which applies this resolver as its final hash-target lookup.
- **Runtime role:** Compatibility support for in-page navigation in applications that render shared OpenFrame heading ids.

## Source

The implementation is maintained in the [OpenFrame OSS Library anchor-id source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/anchor-id.ts).

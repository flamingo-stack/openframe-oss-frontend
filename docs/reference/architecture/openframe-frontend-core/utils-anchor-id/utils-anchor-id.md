# Utils Anchor Id

The Utils Anchor Id module provides tolerant, GitHub-compatible resolution for in-page heading links. It is implemented in the OpenFrame Frontend Core library and consumed by applications through the shared same-page hash navigation path.

The module addresses a narrow compatibility gap: GitHub can preserve hyphens left by stripped leading emoji and can produce repeated hyphens around removed punctuation, while the shared heading slug implementation trims edge hyphens and emits a cleaner separator form. Utils Anchor Id lets both forms identify the same heading without changing the canonical heading IDs used by the document rail or existing URLs.

## Module Location

- **Library:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** `openframe-frontend-core/src/utils/anchor-id.ts`
- **Core components:** `normalizeAnchorId`, `findAnchorElementByNormalizedId`
- **Primary integration:** `getHashTargetElement` from the same-page hash navigation utilities
- **Source:** [anchor-id.ts in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/anchor-id.ts)

## Purpose And Scope

Utils Anchor Id is a compatibility adapter, not a second heading slugger. The canonical slug chain remains owned by the Markdown heading ID utilities. This module only adds the normalization and lookup tolerance required when an incoming fragment was authored using GitHub's anchor behavior.

Its responsibilities are:

- Normalize an incoming anchor ID and an existing heading ID into a comparable form.
- Resolve headings whose IDs differ only by repeated hyphens or edge hyphens.
- Account for the one-based duplicate-heading suffix difference between GitHub and the shared heading ID deduper.
- Return an existing heading element when a compatible match is found.
- Return `null` when no compatible heading exists, allowing the caller to preserve normal browser behavior.

Its responsibilities do not include:

- Generating or assigning heading IDs.
- Updating the URL hash.
- Scrolling an element into view.
- Handling non-heading elements as fuzzy candidates.
- Reimplementing emoji stripping or the base slug algorithm.

## Architectural Role

The module sits at the boundary between authored Markdown links and rendered document headings. The same-page hash resolver first performs ordinary browser-compatible lookups and decoding. Only when those checks fail does it invoke `findAnchorElementByNormalizedId`.

```mermaid
flowchart LR
    Authoring["Markdown heading and link"] --> GitHub["GitHub-compatible fragment"]
    Authoring --> SharedSlug["Shared heading slug chain"]
    GitHub --> HashResolver["Same-page hash resolver"]
    SharedSlug --> RenderedHeading["Rendered heading with canonical id"]
    HashResolver --> AnchorModule["Utils Anchor Id"]
    AnchorModule --> RenderedHeading
    AnchorModule --> Match["Matched heading element or null"]
```

The frontend therefore keeps one canonical ID-producing implementation while making link resolution tolerant at runtime.

## Component Overview

| Component | Role | Input | Output |
| --- | --- | --- | --- |
| `normalizeAnchorId` | Produces a comparable anchor representation | A raw anchor ID string | A normalized string |
| `findAnchorElementByNormalizedId` | Finds a heading matching the normalized fragment | A raw ID and a `Document` | A matching `HTMLElement` or `null` |
| `getHashTargetElement` | Shared entry point for hash consumers | A fragment ID | A direct, decoded, normalized, or absent target | 

### `normalizeAnchorId`

`normalizeAnchorId(raw: string): string` delegates the heading text transformation to `slugifyHeadingText`, then applies the compatibility rules owned by this module:

1. Strip heading emoji through the shared slug chain.
2. Lowercase and remove unsupported punctuation through the shared slug chain.
3. Convert word separators to hyphens through the shared slug chain.
4. Collapse every run of consecutive hyphens into one hyphen.
5. Remove leading and trailing hyphens.

The final two operations are important because GitHub may leave a leading hyphen after removing an emoji or leave a double hyphen where punctuation was removed.

Examples:

| Raw value | Normalized value | Reason |
| --- | --- | --- |
| `-getting-started` | `getting-started` | Removes the edge hyphen left by a stripped prefix |
| `-community--support` | `community-support` | Collapses the interior separator run |
| `Getting Started` | `getting-started` | Applies the shared slug transformation |
| `setup-1` | `setup-1` | Preserves the base and numeric suffix for later duplicate handling |

Normalization is intended for comparison. It does not mutate the DOM or rewrite the URL.

### `findAnchorElementByNormalizedId`

`findAnchorElementByNormalizedId(rawId: string, doc: Document): HTMLElement | null` resolves a fragment using three increasingly tolerant passes.

#### Pass One: Normalized Direct Lookup

The function normalizes the incoming ID. If normalization changes the raw value, it tries `doc.getElementById(normalized)`. This is an efficient lookup for the common emoji-hyphen family, where the rendered heading already has the normalized canonical ID.

An empty normalized value immediately returns `null`, preventing a broad or ambiguous document search.

#### Pass Two: Heading Scan

If the direct lookup does not match, the function scans only elements matching:

```text
h1[id], h2[id], h3[id], h4[id], h5[id], h6[id]
```

Each heading ID is normalized and compared with the normalized input. This pass handles cases where the existing heading ID itself contains a non-canonical hyphen pattern, such as an ID with three hyphens created by literal title punctuation.

The scan is deliberately restricted to headings with IDs. It does not fuzzy-match arbitrary page elements, which keeps anchor resolution aligned with document structure.

#### Pass Three: Duplicate Suffix Shift

If the heading scan fails, the function checks whether the normalized input ends in `-N`, where `N` is a safe integer. It then tries the corresponding heading ID with `N + 1`.

This handles the duplicate-heading convention difference:

- GitHub numbers the second duplicate as `setup-1`.
- The shared heading ID deduper numbers the second duplicate as `setup-2`.

The shifted lookup runs last because it can resolve an ID that was not literally requested. Running it after exact and normalized matching ensures a real heading such as `step-2` is preferred over an inferred shifted candidate.

## Resolution Flow

```mermaid
flowchart TD
    Start["Incoming fragment ID"] --> Normalize["Normalize the fragment"]
    Normalize --> Empty{"Normalized ID empty?"}
    Empty -->|"Yes"| NoMatch["Return null"]
    Empty -->|"No"| Changed{"Normalization changed the raw ID?"}
    Changed -->|"Yes"| Direct["Look up normalized ID directly"]
    Changed -->|"No"| Scan["Scan headings with IDs"]
    Direct --> DirectFound{"Direct match found?"}
    DirectFound -->|"Yes"| ReturnDirect["Return matching heading"]
    DirectFound -->|"No"| Scan
    Scan --> ScanFound{"Normalized heading match found?"}
    ScanFound -->|"Yes"| ReturnScan["Return matching heading"]
    ScanFound -->|"No"| Duplicate["Try duplicate suffix shift"]
    Duplicate --> ShiftFound{"Shifted match found?"}
    ShiftFound -->|"Yes"| ReturnShift["Return shifted heading"]
    ShiftFound -->|"No"| NoMatch
```

## End-To-End Hash Navigation

Utils Anchor Id is the final fallback in `getHashTargetElement`. The surrounding resolver preserves normal behavior whenever possible:

1. Reject an empty ID.
2. Try the raw ID with `document.getElementById`.
3. Decode the fragment and try the decoded ID when decoding changes it.
4. Invoke `findAnchorElementByNormalizedId` for GitHub-compatible tolerance.
5. Return `null` if no target exists.

```mermaid
flowchart LR
    Link["In-page link"] --> Resolver["Hash resolver"]
    Resolver --> Raw["Raw ID lookup"]
    Resolver --> Decode["Decoded ID lookup"]
    Resolver --> Anchor["Utils Anchor Id fallback"]
    Anchor --> Direct["Normalized direct lookup"]
    Anchor --> Scan["Heading scan"]
    Anchor --> Shift["Duplicate suffix shift"]
    Raw --> Target["Heading target or null"]
    Decode --> Target
    Direct --> Target
    Scan --> Target
    Shift --> Target
```

## Compatibility Cases

### Leading Emoji

A heading such as `📚 Table of Contents` can produce a GitHub fragment with a leading hyphen, while the shared canonical ID trims that edge separator. Normalization maps both forms to `table-of-contents`.

### Removed Punctuation

GitHub can retain adjacent separators when punctuation is removed. For example, `💬 Community & Support` can produce a fragment with a leading hyphen and a double hyphen around the removed ampersand. Consecutive hyphens are collapsed before comparison.

### Literal Hyphen Patterns

The heading scan compares the normalized form of each existing heading ID rather than assuming every existing ID was already normalized. This allows a heading containing a literal hyphen pattern to be matched without changing its stored ID.

### Duplicate Headings

Duplicate headings require special handling because the numbering offset differs between GitHub and the shared deduper. The suffix shift is conservative: it runs only after direct and scanned matching have failed, and it accepts only a safe integer suffix.

## Dependency Relationships

The dependency boundary is intentionally small:

```mermaid
flowchart TD
    AnchorModule["Utils Anchor Id"] --> SlugUtility["slugifyHeadingText"]
    SlugUtility --> EmojiStrip["Strip heading emoji"]
    SlugUtility --> SlugBase["Build shared slug base"]
    HashUtility["Same-page hash navigation"] --> AnchorModule
    HashUtility --> BrowserLookup["Raw and decoded ID lookup"]
    MarkdownRenderer["Markdown heading rendering"] --> SlugUtility
    DocumentRail["On-page document navigation"] --> CanonicalIds["Canonical heading IDs"]
    CanonicalIds --> SlugUtility
```

The dependency direction prevents drift: heading rendering and anchor comparison share the same slug source of truth, while Utils Anchor Id contributes only compatibility normalization.

## Data And Invariants

| Invariant | Description |
| --- | --- |
| Canonical IDs remain unchanged | The module never rewrites heading IDs or shared URLs. |
| Empty normalized IDs do not match | An empty result returns `null` before DOM scanning. |
| Heading-only fuzzy matching | The scan considers `h1` through `h6` elements that carry an ID. |
| Exact candidates win | Direct and scanned matches run before inferred duplicate shifts. |
| Safe numeric shifts only | Duplicate handling requires a safe integer suffix. |
| No-match behavior is non-invasive | `null` lets the caller retain browser default behavior. |

## Performance Characteristics

The normal compatibility case uses one normalization operation and, when the normalized form differs from the raw fragment, a single `getElementById` call. The heading scan is a document-wide fallback over headings with IDs. Duplicate suffix handling performs one final ID lookup and does not scan again.

This ordering avoids a DOM scan for the most common mismatch while preserving support for unusual existing IDs. The function receives a `Document` explicitly, which also makes the lookup logic easier to test against isolated document fixtures.

## Usage Guidance

Application code should normally call the shared `getHashTargetElement` resolver rather than invoking Utils Anchor Id directly. That shared entry point owns raw lookup, URI decoding, and the final normalized fallback, ensuring every hash consumer follows the same behavior.

Use `normalizeAnchorId` directly only when a caller needs to compare an incoming fragment with an anchor representation without resolving a DOM element. Use `findAnchorElementByNormalizedId` when implementing a lower-level resolver that already owns its `Document` context and intentionally needs the heading-only fallback behavior.

Avoid adding a second slugging implementation near a caller. Changes to emoji stripping, case conversion, punctuation handling, or canonical slug shape belong in the shared Markdown heading ID utilities; changes to cross-implementation tolerance belong here.

## Testing Considerations

Tests for Utils Anchor Id should cover both the pure normalization contract and the ordered lookup behavior:

- Leading emoji with a retained GitHub separator.
- Repeated interior hyphens caused by removed punctuation.
- Leading and trailing hyphen trimming.
- Empty or punctuation-only input.
- A direct normalized match.
- A match found only by scanning existing heading IDs.
- A duplicate match using the GitHub-to-shared suffix shift.
- A real `base-2` heading taking precedence over an inferred shift when direct or scan matching succeeds.
- Malformed URI encoding handled by the surrounding hash resolver.
- No match returning `null` without selecting an unrelated element.

The duplicate-shift behavior deserves explicit regression tests because it intentionally resolves an inferred ID only after all literal and normalized heading matches have failed.

## Operational Summary

Utils Anchor Id keeps document navigation compatible with links authored against GitHub's anchor rules while preserving the shared canonical heading ID system. Its small surface area and ordered fallback strategy make it a focused interoperability layer:

- Shared slug utilities define canonical IDs.
- Utils Anchor Id normalizes differences for comparison.
- Same-page hash navigation coordinates raw, decoded, and tolerant resolution.
- Document rails and rendered headings continue using canonical IDs.

# Utils Faq Anchor

The Utils Faq Anchor module is the single source of truth for deep links on the `/faqs` page. It defines stable identifiers for FAQ sections and individual FAQ rows, then parses those identifiers back into a typed navigation target. This keeps FAQ rendering, category navigation, scroll behavior, and chat citation links aligned.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by this application. Its implementation is maintained in [`faq-anchor.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/faq-anchor.ts).

## Purpose And Scope

Utils Faq Anchor supports two complementary deep-link forms:

- `#faq-<section-slug>` identifies a category section.
- `#faq-item-<digits>` identifies one FAQ row.

The module does not render the FAQ page, expand rows, or perform scrolling. Instead, it provides the deterministic identifiers and parser that those presentation layers use. The surrounding FAQ components consume these values to implement category jump navigation, scroll-spy behavior, row expansion, and citation-driven navigation.

## Architecture Overview

```mermaid
flowchart LR
    SectionName["FAQ section name"] --> SectionSlug["faqSectionSlug"]
    SectionSlug --> SectionAnchor["Section DOM id"]
    FaqId["FAQ integer id"] --> ItemAnchor["faqItemAnchor"]
    ItemAnchor --> ItemDomId["FAQ row DOM id"]
    LocationHash["Browser location hash"] --> HashParser["parseFaqHash"]
    HashParser --> SectionTarget["Section target"]
    HashParser --> ItemTarget["Item target"]
    SectionTarget --> SectionBehavior["Jump navigation and scroll spy"]
    ItemTarget --> ItemBehavior["Expand row and scroll to question"]
```

The format helpers create identifiers at render or link-generation time. The parser recognizes both formats when a page is opened with a hash or when navigation state changes.

## Public Components

### `faqSectionSlug`

`faqSectionSlug(section: string): string` converts a non-blank FAQ section name into a stable, URL-safe anchor.

Transformation steps:

1. Convert the section name to lowercase.
2. Replace every run of non-ASCII-alphanumeric characters with one dash.
3. Remove leading and trailing dashes.
4. Prefix the result with `faq-`.

Examples:

| Input | Output |
| --- | --- |
| `Pricing` | `faq-pricing` |
| `Getting Started` | `faq-getting-started` |
| `Remote / Support` | `faq-remote-support` |
| `Item 42` | `faq-item-42` |

The caller is expected to validate that the section is a non-blank string before calling this helper. That precondition is shared with the FAQ grouping logic used by the FAQ page.

### `faqItemAnchor`

`faqItemAnchor(id: number | string): string` creates the anchor for an individual FAQ row by interpolating the supplied identifier without additional normalization.

```typescript
faqItemAnchor(42) // "faq-item-42"
faqItemAnchor("42") // "faq-item-42"
```

FAQ identifiers are represented by integer primary keys in the FAQ schema. Consequently, production item anchors use decimal digits and are recognized by `parseFaqHash`.

Because the value is stringified verbatim, callers should pass the canonical FAQ identifier rather than display text or an arbitrary external value.

### `parseFaqHash`

`parseFaqHash(hash: string | null | undefined): FaqHashTarget | null` converts a URL hash into a discriminated target.

The return type is:

```typescript
type FaqHashTarget =
  | { kind: "item"; rawId: string }
  | { kind: "section"; slug: string };
```

Parsing behavior:

| Hash | Result |
| --- | --- |
| `#faq-item-42` | `{ kind: "item", rawId: "42" }` |
| `faq-item-42` | `{ kind: "item", rawId: "42" }` |
| `#faq-pricing` | `{ kind: "section", slug: "faq-pricing" }` |
| `#faq-item-whatever` | `{ kind: "section", slug: "faq-item-whatever" }` |
| `#anything-else` | `null` |
| `null`, `undefined`, or an empty hash | `null` |

The parser removes one leading `#`, rejects an empty value, checks the item pattern first, and then treats any remaining value beginning with `faq-` as a section slug.

For item targets, `rawId` intentionally remains a string. Consumers compare it with `String(item.id)` at the point where the FAQ data is available, avoiding implicit coercion inside the utility.

## Hash Classification Rules

The item namespace is deliberately narrow:

```text
^faq-item-(digits only)$
```

Any other value beginning with `faq-` is classified as a section target. This ordering prevents ordinary section slugs from being mistaken for item links while allowing section names such as `Item Whatever` to remain valid.

A theoretical collision exists when a section name slugifies to `faq-item-<digits>`, such as `Item 42`. The production FAQ section set does not contain such a category. Consumers that introduce new sections should preserve this constraint or explicitly handle the collision at the content-model level.

## FAQ Navigation Flow

```mermaid
sequenceDiagram
    participant Browser
    participant FaqPage
    participant AnchorUtils
    participant FaqData
    Browser->>FaqPage: Open /faqs with hash
    FaqPage->>AnchorUtils: parseFaqHash(location.hash)
    AnchorUtils-->>FaqPage: Section or item target
    alt item target
        FaqPage->>FaqData: Compare rawId with String(item.id)
        FaqData-->>FaqPage: Matching FAQ row
        FaqPage->>FaqPage: Expand row and scroll to row anchor
    else section target
        FaqPage->>FaqPage: Select section and scroll to section anchor
    else unrecognized target
        FaqPage->>FaqPage: Keep default FAQ state
    end
```

The row and section DOM identifiers are generated by the same helpers that interpret the hash. This symmetry is important: a parser result is actionable only when the rendered page uses the corresponding identifier.

## Component Relationships

The module participates in the following application concerns:

- The FAQ section grouping and section navigation use `faqSectionSlug` to produce category anchors.
- The FAQ accordion uses `faqItemAnchor` for each row container.
- The FAQ section behavior uses `parseFaqHash` to decide whether to expand and scroll to a specific question or navigate to a section.
- The hub chat or RAG citation mapper uses `faqItemAnchor` when linking a citation to an individual question.
- Browser-native same-page navigation can use the generated identifiers without a second anchor format.

These relationships are integration contracts rather than additional implementations in this module. The module should remain focused on formatting and classification.

## Data And State Contract

Utils Faq Anchor is stateless:

- It performs no network requests.
- It does not read or write browser storage.
- It does not retain the current hash.
- It does not depend on React state or lifecycle behavior.
- It returns deterministic values for the same inputs.

This makes the helpers suitable for server rendering, link generation, client-side navigation, and unit tests.

## Edge Cases And Compatibility

### Empty Inputs

`parseFaqHash` returns `null` for `null`, `undefined`, an empty string, or a hash containing only `#`. This allows page code to exit early without duplicating guard clauses.

`faqSectionSlug` does not provide an empty-section fallback. Its caller must enforce the non-blank section precondition. If an empty string were passed, the result would be `faq-`, which is syntactically prefixed but not a meaningful category anchor.

### Hash Prefixes

The parser strips only one leading `#`. A normal browser hash such as `#faq-pricing` is supported, as is a prefix-free value supplied by a caller that already removed the hash. Values with additional leading hash characters are not normalized into valid targets.

### Case And Formatting

Section slug generation lowercases and dash-normalizes section names. Hash parsing does not lowercase or normalize its input. Therefore, generated links should use `faqSectionSlug`, and callers should not expect differently cased or differently formatted hashes to be canonicalized during parsing.

### Numeric Identifiers

The item parser accepts one or more decimal digits and returns them as text. It does not verify that the identifier exists in the currently loaded FAQ collection. Data-aware consumers perform that lookup and decide how to handle a missing row.

## Usage Guidelines

1. Generate section links with `faqSectionSlug`; do not hand-build section slugs.
2. Generate question links with `faqItemAnchor`; do not concatenate `faq-item-` at call sites.
3. Parse incoming hashes with `parseFaqHash` before applying navigation behavior.
4. Branch on `target.kind` rather than inspecting object fields heuristically.
5. Compare item targets with `String(item.id)` so the parser's string contract remains explicit.
6. Keep the item namespace reserved for decimal FAQ identifiers.
7. Treat a `null` parser result as an ordinary no-target state, not as an error.

## Testing Strategy

Tests for this module should cover both individual helpers and their round-trip relationship with rendered identifiers.

### Recommended Unit Cases

- Lowercasing of section names.
- Replacement of spaces and punctuation with a single dash.
- Removal of leading and trailing separators.
- Stable `faq-` prefixing for numeric and punctuation-heavy section names.
- Numeric and string inputs to `faqItemAnchor`.
- Item hashes with and without a leading `#`.
- Section hashes with and without a leading `#`.
- Empty, missing, and unrelated hashes returning `null`.
- Digit-only item matching.
- Word-suffixed values such as `faq-item-whatever` being treated as sections.
- Preservation of the item identifier as a string.

### Round-Trip Invariants

For a valid section name `section`, the generated value should be classified as a section target:

```typescript
const slug = faqSectionSlug(section);
const target = parseFaqHash(`#${slug}`);
// target?.kind === "section"
```

For a valid numeric FAQ identifier `id`, the generated value should be classified as an item target:

```typescript
const anchor = faqItemAnchor(id);
const target = parseFaqHash(`#${anchor}`);
// target === { kind: "item", rawId: String(id) }
```

The collision constraint around section names that produce `faq-item-<digits>` should also be represented in content validation or a focused regression test.

## Maintenance Considerations

Changes to the anchor prefixes, normalization rules, or item regular expression are URL-contract changes. Before changing them, update all producers and consumers together, including FAQ DOM identifiers, navigation behavior, citation links, and tests. Existing links may be present in bookmarks, browser history, external documentation, or chat messages, so backward compatibility should be considered.

The source implementation and its inline contract comments are maintained in the OpenFrame OSS Library [`faq-anchor.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/faq-anchor.ts).

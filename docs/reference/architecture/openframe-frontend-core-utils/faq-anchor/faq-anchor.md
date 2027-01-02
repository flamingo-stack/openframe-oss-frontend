# Faq Anchor

The Faq Anchor module is the single source of truth for deep links on the `/faqs` page. It defines stable anchor identifiers for FAQ sections and individual questions, then parses incoming URL hashes into a discriminated target that page components and chat citation features can consume consistently.

The module is provided by the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend. Its source is [`faq-anchor.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/faq-anchor.ts).

## Purpose and Scope

Faq Anchor solves three related problems:

- Generating URL-safe, stable identifiers for FAQ category sections.
- Generating deterministic identifiers for individual FAQ rows.
- Interpreting a URL hash as either a section target, an item target, or no supported target.

The helpers intentionally keep formatting and parsing together. This prevents the FAQ page, chat retrieval-and-generation citation mapping, and future consumers from implementing slightly different hash conventions.

## Module Architecture

Faq Anchor is a small, pure utility module. It has no network, storage, rendering, or framework dependencies. Callers render the returned values into DOM `id` attributes or use parsed targets to control scrolling and accordion state.

```mermaid
flowchart LR
    SectionName["FAQ category name"] --> SectionHelper["faqSectionSlug"]
    SectionHelper --> SectionId["faq-prefixed section id"]
    ItemId["FAQ numeric or string id"] --> ItemHelper["faqItemAnchor"]
    ItemHelper --> ItemAnchor["faq-item-prefixed row id"]
    UrlHash["URL hash"] --> Parser["parseFaqHash"]
    Parser --> ItemTarget["Item target"]
    Parser --> SectionTarget["Section target"]
    Parser --> NoTarget["Null for unsupported hash"]
```

## Anchor Formats

Faq Anchor supports two complementary deep-link forms:

| Target | Format | Example | Typical behavior |
|---|---|---|---|
| Section | `faq-<slug>` | `#faq-pricing` | Jumps to a category header and supports section navigation or scroll-spy behavior. |
| Item | `faq-item-<digits>` | `#faq-item-42` | Identifies one question row so the row can be expanded and brought into view. |

The `faq-` prefix creates a reserved namespace for FAQ page anchors. The item form is more specific and is recognized only when the suffix contains digits.

## Core Components

### `faqSectionSlug`

`faqSectionSlug(section: string): string` creates a stable section anchor.

Its transformation pipeline is:

1. Prefix the result with `faq-`.
2. Convert the section name to lowercase.
3. Replace every run of non-ASCII-lowercase-letter or non-digit characters with one dash.
4. Remove leading and trailing dashes from the transformed section text.

```typescript
faqSectionSlug('Pricing & Plans')
// 'faq-pricing-plans'

faqSectionSlug('  Getting Started  ')
// 'faq-getting-started'

faqSectionSlug('Item 42')
// 'faq-item-42'
```

The function assumes that the caller has already enforced the FAQ section precondition that the input is a non-blank string. It does not validate or reject blank input itself. As a consequence, callers should perform section grouping and validation before generating section identifiers.

#### Collision Considerations

Section identifiers can technically resemble item identifiers. For example, a section named `Item 42` becomes `faq-item-42`. The parser reserves `faq-item-<digits>` for item targets, so such a section name would be interpreted as an item hash. The source documentation notes that production sections avoid this collision. Word-suffixed names such as `Item Whatever` become `faq-item-whatever` and remain section targets because the item parser accepts digits only.

### `faqItemAnchor`

`faqItemAnchor(id: number | string): string` creates the identifier for an individual FAQ row by returning:

```text
faq-item-<id>
```

The value is stringified through template interpolation without normalization. In the intended FAQ schema, identifiers are integer primary keys, so generated values are expected to match the parser's digits-only item format.

```typescript
faqItemAnchor(42)
// 'faq-item-42'

faqItemAnchor('42')
// 'faq-item-42'
```

The resulting identifier is rendered by the FAQ accordion row container. It is also the target used by citation links that need to identify a specific question rather than only its category.

### `parseFaqHash`

`parseFaqHash(hash: string | null | undefined): FaqHashTarget | null` converts a URL hash into a typed target.

The parser proceeds in this order:

1. Return `null` when the value is missing or empty.
2. Remove one leading `#`.
3. Return `null` if nothing remains.
4. Match `faq-item-(\\d+)` exactly. If it matches, return an item target with the captured digits as `rawId`.
5. Otherwise, classify any value beginning with `faq-` as a section target and preserve the complete hash body as `slug`.
6. Return `null` for all other values.

The item check must happen before the general section-prefix check because item hashes also begin with `faq-`.

## Type Contract

`FaqHashTarget` is a discriminated union:

```typescript
type FaqHashTarget =
  | { kind: 'item'; rawId: string }
  | { kind: 'section'; slug: string };
```

The `kind` property provides a safe narrowing point for consumers. Item targets expose `rawId`, while section targets expose `slug`.

`rawId` intentionally remains a string. A caller can compare it with `String(item.id)` at the point where FAQ data is available, avoiding an implicit numeric coercion inside the generic URL utility.

## Parsing Examples

| Input | Result | Meaning |
|---|---|---|
| `null` | `null` | No hash was supplied. |
| `undefined` | `null` | No hash was supplied. |
| `''` | `null` | Empty hash. |
| `'#'` | `null` | Hash marker without a target. |
| `'#faq-item-42'` | `{ kind: 'item', rawId: '42' }` | Target FAQ item 42. |
| `'faq-item-42'` | `{ kind: 'item', rawId: '42' }` | Hash without a leading marker is accepted. |
| `'#faq-pricing'` | `{ kind: 'section', slug: 'faq-pricing' }` | Target the pricing section. |
| `'#faq-item-whatever'` | `{ kind: 'section', slug: 'faq-item-whatever' }` | Section target, because the item suffix is not numeric. |
| `'#anything-else'` | `null` | Unsupported namespace. |
| `'#faq-item-42-extra'` | `{ kind: 'section', slug: 'faq-item-42-extra' }` | `faq-` prefix is valid, but the exact item pattern does not match. |

The parser removes only a leading hash marker. It does not lowercase, trim whitespace, decode URL encoding, or canonicalize section slugs. Callers should pass the hash in the form produced by the browser location and should use `faqSectionSlug` when constructing canonical section links.

## FAQ Navigation Flow

The following flow describes how a page can use the module during initial navigation:

```mermaid
flowchart TD
    BrowserHash["Browser location hash"] --> ParseHash["parseFaqHash"]
    ParseHash --> TargetCheck{{"Recognized target?"}}
    TargetCheck -->|"No"| DefaultView["Render default FAQ view"]
    TargetCheck -->|"Section"| FindSection["Find section by slug"]
    FindSection --> ScrollSection["Scroll to section header"]
    TargetCheck -->|"Item"| CompareId["Compare rawId with FAQ row id"]
    CompareId --> ExpandRow["Expand matching FAQ row"]
    ExpandRow --> ScrollItem["Scroll to row anchor"]
```

This utility does not perform the lookup, expansion, or scrolling itself. Those responsibilities remain with the FAQ page and accordion components. Faq Anchor only establishes the shared identifiers and target shape needed to coordinate those behaviors.

## Component Interaction

The intended interaction boundaries are:

- A section-grouping or navigation component calls `faqSectionSlug` and assigns the returned value to a section element.
- `FaqAccordion` calls `faqItemAnchor` and assigns the result to each row container.
- `FaqSection` or an equivalent page controller calls `parseFaqHash` during mount or navigation changes.
- Chat citation mapping uses item anchors to link directly to a question row.
- Browser-native fragment navigation can use the same identifiers once they are present in the DOM.

```mermaid
sequenceDiagram
    participant User as "User"
    participant Page as "FAQ page"
    participant Parser as "Faq Anchor parser"
    participant Row as "FAQ accordion row"
    participant Chat as "Chat citation"
    User->>Page: "Open /faqs#faq-item-42"
    Page->>Parser: "parseFaqHash(hash)"
    Parser-->>Page: "Item target with rawId 42"
    Page->>Row: "Match id and expand row"
    Row-->>Page: "Row is rendered at faq-item-42"
    Page-->>User: "Scroll to the question"
    Chat->>Page: "Navigate to item anchor"
    Page->>Parser: "Parse citation hash"
    Parser-->>Page: "Same item target"
```

## Design Invariants

- **One namespace:** FAQ anchors begin with `faq-`.
- **Specific item matching:** Only the exact `faq-item-<digits>` pattern is an item target.
- **Stable output:** Section and item helpers are deterministic for the same input.
- **Pure operations:** The helpers do not mutate browser state or depend on runtime services.
- **Typed branching:** Consumers can branch on `kind` instead of repeating string-prefix checks.
- **No implicit ID coercion:** `rawId` remains a string until a data-aware caller compares it with an FAQ identifier.
- **Caller-owned side effects:** Scrolling, expansion, focus, and history updates are outside this module.

## Usage Guidance

Use the helpers rather than manually concatenating or parsing strings:

```typescript
const sectionId = faqSectionSlug(section.name);
const itemId = faqItemAnchor(item.id);
const target = parseFaqHash(window.location.hash);

if (target?.kind === 'item') {
  const matchingItem = items.find((item) => String(item.id) === target.rawId);
  // Expand and scroll the matching item in the page layer.
}

if (target?.kind === 'section') {
  // Resolve target.slug against section elements in the page layer.
}
```

When adding a new FAQ deep-link behavior, preserve the existing item namespace and update the parser and formatter together. Avoid broadening the item regular expression unless the FAQ identifier schema changes; the current digits-only rule is what distinguishes numeric item anchors from similarly prefixed section slugs.

## Dependency and Runtime Context

Faq Anchor is part of the `openframe-frontend-core` utility collection published by OpenFrame OSS Library. OpenFrame OSS Frontend consumes `@flamingo-stack/openframe-frontend-core` at the pinned package snapshot recorded for the application. The module itself is client-safe and has no external runtime calls, but it supports the browser-facing FAQ page and chat citation navigation assembled by the frontend application.

## Testing Considerations

Tests for Faq Anchor should cover both the formatting contract and parser boundaries:

- Lowercasing, punctuation replacement, repeated separators, and dash trimming for section names.
- Numeric and string inputs for item anchors.
- Missing, empty, and hash-marker-only inputs.
- Exact numeric item matches.
- Section hashes with the `faq-` prefix.
- Rejection of unrelated hash namespaces.
- The distinction between `faq-item-42` and `faq-item-whatever`.
- Exact-match behavior for item hashes with extra suffixes.
- Comparison of `rawId` with stringified FAQ identifiers at the caller boundary.

Because the functions are pure, these cases can be tested without a browser, DOM, network, or application provider setup.

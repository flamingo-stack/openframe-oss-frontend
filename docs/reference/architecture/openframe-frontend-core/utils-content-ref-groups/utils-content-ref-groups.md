# Utils Content Ref Groups

## Overview

The Utils Content Ref Groups module is the shared configuration and ordering layer for related content references. It defines the canonical metadata for each supported `content_ref` type, provides consistent human-readable labels, and keeps content ordering identical across the related-content rail and investor-email generation.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by this application. The source file is [content-ref-groups.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/content-ref-groups.ts).

## Purpose and Scope

The module centralizes decisions that would otherwise be duplicated by individual surfaces:

- Which content reference types are registered.
- How each type is named in the user interface.
- The order in which groups appear.
- Whether a group uses a list or responsive grid layout.
- Which entity-card size variant should be used.
- How unknown content types are labeled and positioned.
- How many items a related-content group displays before pagination.

This makes the configuration a single source of truth for both the related-content section and the investor-email builder. Adding a registered type is intended to be a configuration change rather than a coordinated update to multiple hardcoded type lists.

## Architecture Overview

The module is server-safe and contains no React component or browser-only dependency. It exports data and pure functions that can be consumed by both client-rendered related-content UI and server-side email-building code.

```mermaid
flowchart LR
    Config["CONTENT_REF_GROUPS"] --> Rail["Related-content rail"]
    Config --> Email["Investor-email builder"]
    Config --> Labels["Shared label helpers"]
    Config --> Ordering["Shared ordering helper"]
    Labels --> Rail
    Labels --> Email
    Ordering --> Rail
    Ordering --> Email
    PageSize["GROUP_PAGE_SIZE"] --> Rail
```

### Runtime Role

The module does not fetch records, render cards, or choose suggestion candidates directly. Instead, downstream consumers use its exports to transform a set of content references into consistently labeled and ordered groups. The related-content renderer then uses the selected layout and card-size metadata when rendering each group.

A new entry can also participate in the hub's suggestion pipeline when the type is resolvable through the hub's type-to-entity and retrieval configuration. The grouping module itself only defines the canonical group metadata; it does not guarantee that an entry is retrievable by every consumer.

## Core Configuration

### `ContentRefGroupConfig`

`ContentRefGroupConfig` describes the metadata associated with one content reference type.

| Field | Type | Meaning |
| --- | --- | --- |
| `label` | `string` | Human-readable section heading. |
| `order` | `number` | Canonical group order; lower values appear first. |
| `layout` | `'list' \| 'grid'` | Presentation mode for the related-content section. |
| `gridSize` | `'lg' \| 'default' \| 'sm'` | Card-size variant passed to entity-card dispatch. |

The `ContentRefGridSize` union is intentionally duplicated as a literal type in the utility module to avoid a configuration-to-component import cycle. It must remain aligned with the entity-card size type when card-size variants change.

### `CONTENT_REF_GROUPS`

`CONTENT_REF_GROUPS` is a `Record<string, ContentRefGroupConfig>` keyed by the raw content reference type.

| Content reference type | Label | Order | Layout | Card size |
| --- | --- | ---: | --- | --- |
| `investor_update` | Investor Updates | 1 | Grid | `default` |
| `product_release` | Product Releases | 2 | List | `lg` |
| `podcast` | Podcasts | 3 | List | `default` |
| `webinar` | Webinars | 4 | List | `default` |
| `case_study` | Case Studies | 5 | Grid | `default` |
| `event` | Events | 6 | List | `default` |
| `blog_post_existing` | Blog Posts | 7 | Grid | `default` |
| `customer_interview` | Customer Interviews | 8 | Grid | `default` |
| `onboarding_guide` | Onboarding Guides | 9 | List | `default` |
| `what_i_shipped` | What I Shipped | 10 | Grid | `default` |
| `how_i_work` | How I Work | 11 | Grid | `default` |
| `ai_prompt` | Squawkbox | 12 | Grid | `default` |

The order is explicit rather than derived from object insertion order. Consumers can therefore sort registered types by `order` without relying on JavaScript object-order behavior.

## Public Functions and Constants

### `getContentRefLabel`

`getContentRefLabel(type: string): string | null` returns the registered label for a content reference type.

- Registered type: returns the configured `label`.
- Unknown type: returns `null`.

This function leaves fallback policy to the caller. It is appropriate when the caller needs to distinguish an unregistered type from a configured type.

### `getContentRefLabelOrTitleCase`

`getContentRefLabelOrTitleCase(type: string): string` returns the configured label when available. For an unknown type, it converts underscores to spaces and title-cases word initials.

For example, an unregistered type such as `podcast_guest` is presented as `Podcast Guest`. Sharing this fallback between the related-content section and investor-email builder prevents surface-specific variations in labels.

### `orderContentRefTypes`

`orderContentRefTypes(present: Iterable<string>): string[]` creates a canonical ordered list from the supplied types.

Its behavior is:

1. Materialize the input into a `Set`, removing duplicates.
2. Select registered types that are present.
3. Sort registered types by their configured `order`.
4. Append unregistered types in the insertion order preserved by the set.
5. Return the combined list.

This means registered types always take their configured position relative to one another, while unknown types remain visible instead of being silently discarded.

### `GROUP_PAGE_SIZE`

`GROUP_PAGE_SIZE` is `12`. It defines the number of items shown on the first page within one related-content type group before the standard pagination control is used.

The value is deliberately kept at or above the largest suggestion fill size used by the hub. As a result, normal suggestion groups do not paginate, while genuinely large groups, such as groups on author pages, can paginate without introducing a nested scroll area.

## Data Flow

The following flow describes how a collection of content references is prepared for display or email generation.

```mermaid
flowchart TD
    Input["Present content reference types"] --> Deduplicate["Deduplicate with Set"]
    Deduplicate --> Registered["Find registered types"]
    Registered --> Sort["Sort by configured order"]
    Deduplicate --> Unknown["Find unregistered types"]
    Unknown --> Preserve["Preserve insertion order"]
    Sort --> Merge["Merge registered and unknown types"]
    Preserve --> Merge
    Merge --> Resolve["Resolve shared display label"]
    Resolve --> Group["Build labeled content groups"]
    Group --> Layout["Apply layout and card-size metadata"]
    Layout --> Output["Related-content or email output"]
```

The ordering operation and label resolution are separate concerns. A consumer can use `orderContentRefTypes` to determine group order and then use either label helper depending on whether unknown-type handling should be explicit or automatic.

## Group Presentation Model

Registered metadata drives presentation without embedding per-type conditionals in the rendering surface:

```mermaid
flowchart TD
    Type["Content reference type"] --> Lookup["CONTENT_REF_GROUPS lookup"]
    Lookup --> Known{{"Registered?"}}
    Known -->|"yes"| Metadata["Label, order, layout, card size"]
    Known -->|"no"| Fallback["Title-cased fallback label"]
    Metadata --> ListOrGrid{{"List or grid?"}}
    ListOrGrid --> List["One card per row"]
    ListOrGrid --> Grid["Responsive card grid"]
    Fallback --> UnknownGroup["Unregistered group"]
```

- `list` is intended for one-per-row, full-width cards.
- `grid` is intended for responsive columns.
- `gridSize` selects the card-size variant supplied to the per-type entity-card dispatch.
- `lg` is the canonical larger-card variant where supported; `default` is the denser legacy variant.

## Process Flow for Adding a Content Type

Adding a supported content type should begin with this configuration rather than with a new branch in each consumer.

```mermaid
sequenceDiagram
    participant Maintainer
    participant Config as CONTENT_REF_GROUPS
    participant Rail as Related-content rail
    participant Email as Investor-email builder
    Maintainer->>Config: Add type metadata
    Config-->>Rail: Expose group label and presentation metadata
    Config-->>Email: Expose shared label and order
    Rail->>Config: Order present types
    Email->>Config: Order present types
    Rail->>Config: Resolve display labels
    Email->>Config: Resolve display labels
```

When adding a type, maintainers should verify the following:

1. The key matches the content reference type emitted by upstream data.
2. The label is suitable for both section headings and email output.
3. The order does not conflict with the intended canonical sequence.
4. The selected layout is supported by the corresponding card renderer.
5. The selected card size exists in the entity-card dispatch.
6. The type can resolve through any downstream suggestion or retrieval configuration that is expected to use it.

## Unknown-Type Behavior

Unknown types are intentionally supported rather than treated as errors:

- `getContentRefLabel` returns `null`, allowing strict callers to choose their own fallback.
- `getContentRefLabelOrTitleCase` supplies a deterministic title-cased fallback.
- `orderContentRefTypes` appends unknown types after all registered types while preserving their first-seen order.

This behavior supports forward compatibility when data contains a type that has not yet been added to the registry. It also prevents an unrecognized type from disappearing from a related-content result solely because configuration is incomplete.

## Integration Boundaries

### Related-Content Rendering

The related-content surface consumes the registry to determine section headings, section order, layout, card size, and group pagination. The module's metadata allows the renderer to dispatch content cards without reimplementing content-type-specific presentation rules.

### Investor-Email Generation

The investor-email builder uses the same label and ordering helpers. This ensures that an email and the related-content rail present the same content types in the same canonical order and use the same fallback label for unregistered types.

### Suggestion Candidate Derivation

The hub can derive suggestion candidates from the registry keys, subject to its explicit exclusion and retrieval-resolution rules. A registry entry therefore expresses eligibility for consideration, but downstream resolution determines whether it can actually become a suggestion candidate.

## Invariants and Maintenance Notes

- Keep `ContentRefGridSize` aligned with the entity-card size union.
- Treat `CONTENT_REF_GROUPS` as shared configuration, not as a per-surface preference list.
- Use `orderContentRefTypes` instead of sorting independently in consumers.
- Use `getContentRefLabelOrTitleCase` when labels must remain consistent across surfaces.
- Preserve the distinction between registered and unregistered types when strict validation is required.
- Avoid reducing `GROUP_PAGE_SIZE` below the largest suggestion fill size, or ordinary related-content groups may paginate unexpectedly.
- Keep the module server-safe so server-side consumers can import it without pulling in client-only code.

## Testing and Troubleshooting Guidance

When behavior appears inconsistent, inspect the following in order:

1. Confirm the raw `content_ref` type exactly matches a registry key.
2. Confirm the registry entry has the intended `order`, `layout`, and `gridSize`.
3. Check whether the consumer uses the strict label helper or the title-case fallback helper.
4. Check whether duplicate input types are being intentionally collapsed by `orderContentRefTypes`.
5. For suggestion behavior, verify the downstream type-to-entity and retrieval configuration rather than assuming registry membership is sufficient.
6. For pagination, compare the group size with `GROUP_PAGE_SIZE` and the configured suggestion fill size.

## Summary

The Utils Content Ref Groups module provides a small but important cross-surface contract. `CONTENT_REF_GROUPS` defines what a content reference group looks like, the label helpers define how it is named, `orderContentRefTypes` defines how it is sequenced, and `GROUP_PAGE_SIZE` defines its pagination boundary. Together, these exports keep related-content presentation and investor-email output synchronized while allowing unknown content types to degrade predictably.

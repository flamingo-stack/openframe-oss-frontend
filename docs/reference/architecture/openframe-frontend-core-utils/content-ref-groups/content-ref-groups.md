# Content Ref Groups

The Content Ref Groups module provides the shared registry and presentation helpers for groups of `content_ref` records. It gives related-content surfaces and investor-email generation one canonical vocabulary, label policy, ordering policy, and page size.

The module is implemented in the published OpenFrame frontend core library and is consumed at runtime by this repository's web application. The source file is [`content-ref-groups.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/content-ref-groups.ts).

## Purpose and Scope

Content references can arrive as a heterogeneous set of types, such as product releases, webinars, or customer interviews. The Content Ref Groups module normalizes how those types are presented:

- `CONTENT_REF_GROUPS` maps a raw reference type to its human-readable label and canonical position.
- `getContentRefLabel` resolves only registered types and returns `null` for unknown types.
- `getContentRefLabelOrTitleCase` resolves a registered label or applies a consistent title-case fallback.
- `orderContentRefTypes` produces a deterministic list with registered types first and unknown types afterward.
- `GROUP_PAGE_SIZE` defines the number of rows exposed on one group page.

The module is intentionally server-safe. It contains static configuration and pure functions, so it can be used by both browser and server-rendering paths without relying on browser APIs or runtime state.

## Architectural Role

The module sits at the boundary between raw content-reference data and presentation-oriented surfaces. It does not fetch records, render components, construct URLs, or decide whether a reference is eligible for inclusion. Instead, it supplies the shared grouping metadata those consumers need.

```mermaid
flowchart LR
    RefData["Content Reference Data"] --> Grouping["Content Ref Groups"]
    Grouping --> Related["Related Content Section"]
    Grouping --> Investor["Investor Email Builder"]
    Grouping --> Labels["Consistent Group Labels"]
    Grouping --> Ordering["Canonical Group Ordering"]
    Grouping --> Paging["Group Page Size"]
```

The source comments identify three presentation contexts that share this policy:

1. The related-content section.
2. An author's page.
3. The hub's investor emails.

Keeping the registry in the library prevents each surface from independently defining labels or sort order.

## Module Components

### ContentRefGroupConfig

`ContentRefGroupConfig` is the configuration shape for one group:

- `label: string` is the human-readable heading.
- `order: number` is the canonical position among registered groups.

The interface deliberately stays small. It describes presentation metadata rather than the content record itself.

### CONTENT_REF_GROUPS

`CONTENT_REF_GROUPS` is a `Record<string, ContentRefGroupConfig>` keyed by the raw `content_ref` type. The current registry contains the following entries:

| Type | Display Label | Order |
| --- | --- | ---: |
| `investor_update` | Investor Updates | 1 |
| `product_release` | Product Releases | 2 |
| `podcast` | Podcasts | 3 |
| `webinar` | Webinars | 4 |
| `case_study` | Case Studies | 5 |
| `event` | Events | 6 |
| `blog_post_existing` | Blog Posts | 7 |
| `customer_interview` | Customer Interviews | 8 |
| `onboarding_guide` | Onboarding Guides | 9 |
| `what_i_shipped` | What I Shipped | 10 |
| `how_i_work` | How I Work | 11 |
| `ai_prompt` | Squawkbox | 12 |
| `security_advisory` | Security stories | 13 |

The registry is the source of truth for both naming and ordering. Adding a new registered type requires one configuration entry containing both values.

### getContentRefLabel

`getContentRefLabel(type: string): string | null` performs a strict registry lookup.

- For a registered type, it returns the configured label.
- For an unregistered type, it returns `null`.
- It does not guess a label or transform the input.

This behavior is useful when the caller needs to distinguish known content types from unsupported or newly introduced types and choose its own fallback or omission policy.

### getContentRefLabelOrTitleCase

`getContentRefLabelOrTitleCase(type: string): string` provides the shared display fallback.

For registered values, it returns the configured label. For unknown values, it replaces underscores with spaces and capitalizes the first word character of each word. For example, `podcast_guest` becomes `Podcast Guest`.

The helper exists to keep fallback rendering identical across the related-content section and investor-email builder. Consumers that want consistent user-facing text should prefer this function over duplicating title-case logic.

### orderContentRefTypes

`orderContentRefTypes(present: Iterable<string>): string[]` converts the supplied iterable into the canonical group order.

Its behavior is:

1. Materialize the input as a `Set`, removing duplicate types.
2. Enumerate registered entries in ascending `order`.
3. Keep only registered entries present in the input.
4. Append unregistered types in their first-seen insertion order.
5. Return the combined list.

The result is deterministic for a given iterable and preserves forward compatibility: a new type can still appear even before it has been added to the registry.

```mermaid
flowchart TD
    Start["Present Content Reference Types"] --> Unique["Remove Duplicates"]
    Unique --> Registered["Select Registered Types"]
    Registered --> Sort["Sort by Configured Order"]
    Unique --> Unknown["Select Unregistered Types"]
    Unknown --> Preserve["Preserve Insertion Order"]
    Sort --> Combine["Combine Registered and Unregistered Types"]
    Preserve --> Combine
    Combine --> Result["Ordered Type List"]
```

### GROUP_PAGE_SIZE

`GROUP_PAGE_SIZE` is set to `12`. It defines the number of rows on one group page for an `EntityList`.

The value is chosen to be at least as large as the largest related-content suggestion fill identified by the source comments. This lets a server-rendered first page contain the complete suggestion set without requiring a pager for that use case.

## End-to-End Data Flow

The module operates on type identifiers rather than complete content records. A consuming surface is responsible for obtaining records and determining which types are present; the module then supplies labels, order, and page sizing.

```mermaid
sequenceDiagram
    participant Source as Content Source
    participant Consumer as Presentation Consumer
    participant Groups as Content Ref Groups
    participant View as Rendered Surface
    Source->>Consumer: Provide content references
    Consumer->>Consumer: Collect present type identifiers
    Consumer->>Groups: Request canonical type order
    Groups-->>Consumer: Registered types, then unknown types
    Consumer->>Groups: Resolve display label for each type
    Groups-->>Consumer: Configured label or title-case fallback
    Consumer->>Groups: Read group page size
    Groups-->>Consumer: Page size of 12
    Consumer->>View: Render grouped content
```

## Behavioral Contracts

### Known Types

Registered types have stable semantics:

- Their labels come from `CONTENT_REF_GROUPS`.
- Their relative ordering comes from `order`.
- They appear only when present in the supplied input.

The ordering helper does not emit every registered group automatically. It filters the registry against the supplied set, so empty groups are not introduced by ordering alone.

### Unknown Types

Unknown types are supported as a deliberate compatibility path:

- `getContentRefLabel` returns `null`.
- `getContentRefLabelOrTitleCase` produces a readable fallback.
- `orderContentRefTypes` appends them after all registered types.
- Their relative order follows the insertion order of the deduplicated input.

This means a producer can introduce a new type without making existing consumers fail, while the registry can be updated later to give that type a curated label and canonical position.

### Duplicate Types

`orderContentRefTypes` deduplicates input through `Set` semantics. A type appears at most once in the returned array. This is appropriate because the function orders groups, not individual records.

### Empty Input

An empty iterable produces an empty array. No default group or page is created.

## Integration Guidance

### Choosing a Label Helper

Use `getContentRefLabel` when the caller needs strict registration semantics. A `null` result can be used to omit a type, log a configuration issue, or apply a context-specific policy.

Use `getContentRefLabelOrTitleCase` when the caller must always display a label and should share the same fallback behavior as other content-reference surfaces.

### Choosing an Ordering Strategy

Pass the set or iterable of types actually present to `orderContentRefTypes`. Do not sort the returned values again by label or by raw type, because that would discard the canonical editorial order.

Because unregistered types are appended in insertion order, callers should provide a stable input order when reproducible output for unknown types matters.

### Pagination

Use `GROUP_PAGE_SIZE` for group-level `EntityList` pagination rather than repeating the literal value. This keeps server-side first-page reads and client-side group views aligned.

## Extension and Maintenance Workflow

When introducing a new content-reference type:

1. Confirm that the type is a valid producer-side `content_ref` value.
2. Add one entry to `CONTENT_REF_GROUPS`.
3. Choose a human-readable label that matches the product vocabulary.
4. Assign an order that places the group correctly among existing content categories.
5. Reuse the shared label and ordering helpers in every consuming surface.
6. Check unknown-type behavior if the producer may deploy before the shared library update.

When changing an existing entry, treat the label and order as cross-surface behavior. A label change affects visible headings and email copy; an order change affects related-content and investor-email layouts.

## Complexity and Runtime Characteristics

The helpers are synchronous and side-effect free.

- Registry lookup is constant-time on average.
- Label fallback performs a linear string transformation based on the type length.
- Ordering is proportional to the number of registered groups plus the number of supplied types.
- The input is materialized into a `Set`, so duplicate elimination requires memory proportional to the number of distinct supplied types.

The static registry is small, and the functions are suitable for server rendering, email generation, and browser rendering.

## Failure Modes and Observability

The module does not throw for an unregistered type. Unknown values are represented through `null`, a title-case fallback, or the appended portion of an ordered result, depending on the helper used.

The source comments note that the hub may derive suggestion kinds from registry keys and leave out a kind that does not resolve to a source of its own, with an error logged by that consuming system. That validation belongs to the hub; this module only defines the shared registry and pure presentation behavior.

## Summary

Content Ref Groups is a small policy module with broad consistency impact. It centralizes:

- The supported content-reference group vocabulary.
- Human-readable labels for registered types.
- A predictable fallback for new or unregistered types.
- Canonical ordering across related-content and investor-email surfaces.
- The shared group page size of 12.

Its static, server-safe design makes it a dependable boundary between content-reference identifiers and user-facing grouped content.

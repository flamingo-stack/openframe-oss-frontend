# Content Ref Types

The Content Ref Types module defines the canonical data contract for related content links and embeds. It is provided by the OpenFrame OSS Library's `openframe-frontend-core` package and consumed by the frontend application through the pinned `@flamingo-stack/openframe-frontend-core` dependency.

The module contains one primary interface, `ContentRef`, and one derived type, `ContentRefWithReason`. Together, they provide a stable, server-safe representation for content that can appear in related-content rails, investor updates, performance baselines, and other entity views.

## Module Purpose

`ContentRef` standardizes the metadata required to display or navigate to a related record without coupling the consuming UI to a particular content domain. A reference identifies the content, describes how it should be presented, and records its visibility and ordering.

The type is intentionally data-only. It does not fetch records, resolve URLs, determine authorization, or render a card or rail. Those responsibilities remain with the services, utilities, and components that produce and consume the reference.

## Package and Ownership

The implementation is defined in the OpenFrame OSS Library at `openframe-frontend-core/src/types/content-ref.ts`. This frontend repository consumes the published package rather than defining a second local copy. The source file documents that the type was moved to a server-safe location so library code and chat-related code can share exactly one definition.

```text
Consumer application
        |
        | imports ContentRef from the pinned frontend-core package
        v
OpenFrame OSS Library
        |
        | exports the type from openframe-frontend-core
        v
content-ref.ts
        |
        +-- ContentRef
        +-- ContentRefWithReason
```

The dependency is pinned in this repository's ecosystem metadata to `@flamingo-stack/openframe-frontend-core@0.0.1124` through the package preview registry. The implementation source is maintained in the OpenFrame OSS Library, not in the application repository.

## Architecture Overview

The module sits at the boundary between content-producing services and presentation features. Producers may assemble references from records or a suggestion engine. Consumers can use the same shape for links, embeds, related-content rails, and ordering decisions.

```mermaid
flowchart LR
    Producer["Content Producer"] --> Ref["ContentRef Contract"]
    Suggestion["Related Content Suggestion Service"] --> Reasoned["ContentRefWithReason"]
    Ref --> Rail["Related Content Rail"]
    Reasoned --> Rail
    Ref --> Link["Link Or Embed Consumer"]
    Rail --> Record["Displayed Related Record"]
    Link --> Destination["Resolved Content Destination"]
```

The contract deliberately separates the required identity and presentation fields from optional enrichment. A consumer can render a minimal reference while retaining richer metadata when it is available.

## Core Types

### Content Ref

`ContentRef` is the canonical reference shape. It contains the following fields:

| Field | Type | Required | Purpose |
|---|---|---:|---|
| `type` | `string` | Yes | Identifies the kind of referenced content. |
| `id` | `string` | Yes | Identifies the referenced record. |
| `slug` | `string` | Yes | Provides a human-readable or route-friendly record key. |
| `url` | `string` | Yes | Supplies the destination used for navigation or embedding. |
| `targetPlatform` | `string \| null` | No | Identifies the platform associated with the content, when applicable. |
| `title` | `string` | Yes | Supplies the primary display title. |
| `summary` | `string` | No | Provides a short description for previews or cards. |
| `image_url` | `string` | No | Provides an optional image URL for visual presentation. |
| `image_bg_color` | `string` | No | Provides an optional background color for image presentation. |
| `publishedAt` | `string \| null` | No | Records the publication, release, or event-start day. |
| `visibility` | `'public' \| 'internal'` | Yes | Indicates whether the reference is public or internal. |
| `display_order` | `number` | Yes | Determines the reference's position in an ordered content rail. |

The implementation uses `string` for identifiers such as `type`, `id`, `slug`, and `url` because the contract is shared across multiple content domains. Domain-specific validation and route semantics are therefore outside this type.

### Content Ref With Reason

`ContentRefWithReason` is an intersection type:

```typescript
export type ContentRefWithReason = ContentRef & { reason: string };
```

It models the variant returned by the related-content suggestion service at `/api/related-content`. The additional `reason` field records the suggestion engine's placement rationale. The type uses a broad `string` rather than a narrow reason union because the narrower vocabulary belongs to the hub server. The reason is data-only metadata and is not intended to be rendered by the related-content rail.

## Type Definition

The canonical source currently defines the contract as follows:

```typescript
export interface ContentRef {
  type: string;
  id: string;
  slug: string;
  url: string;
  targetPlatform?: string | null;
  title: string;
  summary?: string;
  image_url?: string;
  image_bg_color?: string;
  publishedAt?: string | null;
  visibility: 'public' | 'internal';
  display_order: number;
}

export type ContentRefWithReason = ContentRef & { reason: string };
```

The optional fields use two distinct patterns:

- `field?: string` means the producer may omit the property when no value exists.
- `field?: string | null` means the producer may omit the property or explicitly provide `null`.

Consumers should account for both absence and nullability where the declaration permits them.

## Data Flow

A typical related-content flow starts with content records and ends with an ordered presentation. The contract travels through the flow without performing transformation or side effects.

```mermaid
flowchart TD
    Source["Content Records"] --> Build["Build Reference Metadata"]
    Build --> Validate["Apply Producer Validation"]
    Validate --> Suggest["Optional Suggestion Service"]
    Suggest --> Enrich["Add Suggestion Reason"]
    Validate --> Ordered["ContentRef Collection"]
    Enrich --> ReasonedCollection["ContentRefWithReason Collection"]
    Ordered --> Sort["Order by display_order"]
    ReasonedCollection --> Sort
    Sort --> Render["Render Related Content"]
    Render --> Navigate["Navigate or Embed via url"]
```

`display_order` is part of the data contract rather than a presentation-only concern. Producers can establish an order once, while different consumers can preserve that order consistently.

## Visibility And Presentation Semantics

The `visibility` field is a required literal union with two values:

- `public` indicates content intended for public-facing presentation.
- `internal` indicates content intended for authenticated or internal presentation.

The type records the classification but does not enforce access control. A consumer must apply the relevant authorization and surface rules before exposing an internal reference. Likewise, the presence of a `url` does not guarantee that the destination is accessible to the current user.

Optional presentation properties support progressive rendering:

- `title` is always available for the primary label.
- `summary` can be used for a secondary description when supplied.
- `image_url` and `image_bg_color` support image-backed cards without requiring every reference to have media.
- `publishedAt` can represent publication, release, or event-start timing depending on the referenced record's domain.
- `targetPlatform` allows a consumer to preserve platform context without imposing a platform enumeration on the shared contract.

## Relationship to the Suggestion Service

The related-content suggestion endpoint at `/api/related-content` returns the enriched form represented by `ContentRefWithReason`. The relationship can be summarized as follows:

```mermaid
sequenceDiagram
    participant Consumer as "Content Consumer"
    participant Service as "Suggestion Service"
    participant Contract as "ContentRef Contract"
    participant Rail as "Related Content Rail"
    Consumer->>Service: Request related content
    Service->>Contract: Create ContentRef values
    Service-->>Consumer: Return ContentRefWithReason values
    Consumer->>Rail: Pass references for display
    Rail->>Rail: Use identity, presentation, visibility, and ordering data
```

The rail does not need to understand the suggestion engine's internal ranking vocabulary. It can treat `reason` as opaque metadata and render the shared reference fields.

## Integration Guidance

### Producing A Reference

A producer should populate every required field and should preserve the source record's stable identity and destination. Optional fields should be omitted or set to `null` according to the declaration, rather than replaced with invented defaults.

```typescript
const reference: ContentRef = {
  type: 'article',
  id: 'article-123',
  slug: 'example-article',
  url: '/articles/example-article',
  title: 'Example Article',
  visibility: 'public',
  display_order: 1,
};
```

### Consuming A Reference

A consumer should use the required fields directly and guard optional values before rendering them.

```typescript
function getReferenceLabel(reference: ContentRef): string {
  return reference.summary
    ? `${reference.title}: ${reference.summary}`
    : reference.title;
}
```

A consumer should also treat `visibility` as a policy input, not merely as a display label. Authorization and surface selection should be evaluated before navigation or embedding.

### Consuming Suggestion Metadata

When a suggestion response is received, the consumer can preserve the reason while passing the object through APIs that accept `ContentRef` because `ContentRefWithReason` structurally extends `ContentRef`.

```typescript
function orderSuggestions(
  references: ContentRefWithReason[],
): ContentRefWithReason[] {
  return [...references].sort(
    (left, right) => left.display_order - right.display_order,
  );
}
```

The `reason` value should remain opaque unless the consuming feature explicitly owns a compatible vocabulary. The contract does not promise a fixed set of reason values.

## Invariants and Boundaries

The module establishes several useful invariants:

1. Every reference has enough identity data to distinguish a record and enough destination data to navigate to it.
2. Every reference has a title and an explicit visibility classification.
3. Every reference has a numeric display position.
4. Suggestion results retain the complete reference shape and add only opaque reason metadata.
5. Optional content and media fields do not make the base reference unusable.

The module does not establish these behaviors:

- URL safety or authorization checks.
- URL construction or route resolution.
- Record existence or freshness.
- Deduplication of references.
- Validation of `type`, `targetPlatform`, `slug`, or `reason` vocabularies.
- Sorting beyond exposing the `display_order` value.
- Rendering, tracking, or user interaction.

These boundaries keep the shared type reusable across server-safe library code, chat paths, and other presentation surfaces.

## Compatibility Considerations

`ContentRef` is a package-wide contract. Changes to required fields, literal values, field names, or nullability can affect producers and consumers in multiple applications and library modules.

When evolving the type:

- Prefer adding optional fields for backward-compatible enrichment.
- Preserve the existing field names, including the established snake-case names `image_url`, `image_bg_color`, and `display_order`.
- Avoid narrowing broad string fields without confirming all producers and consumers share the same vocabulary.
- Keep `ContentRefWithReason` structurally compatible with `ContentRef`.
- Update the library package and its consumers together when a required field or semantic changes.

## Source Reference

The canonical implementation is maintained in the OpenFrame OSS Library:

[Content Ref Type Source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/content-ref.ts)

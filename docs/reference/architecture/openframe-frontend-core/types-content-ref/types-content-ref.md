# Types Content Ref

The Types Content Ref module defines the shared, server-safe data contract for related content surfaced by OpenFrame frontend applications. Its `ContentRef` interface describes a link or embed target stored in JSONB-backed records, while `ContentRefWithReason` extends that shape for responses from the related-content suggestion service.

The implementation is provided by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library and is consumed at runtime by this repository's `apps/web` application.

## Purpose and Scope

The Types Content Ref module provides one canonical representation for content references used by multiple product areas, including investor updates, performance baselines, and related-content rails. Centralizing the type prevents competing definitions between the chat components, server-side data utilities, and shared library components.

The module is intentionally data-only:

- It defines the shape of a content reference.
- It allows callers to identify, link to, and present related content.
- It carries visibility and ordering metadata for downstream filtering and presentation.
- It optionally carries platform targeting and media presentation data.
- It does not fetch content, resolve URLs, render cards, or determine recommendation quality.

## Module Architecture

The module sits at the boundary between persisted content metadata, service responses, and frontend presentation. The type is defined in the shared library so server-safe code and UI code can use the same contract.

```mermaid
flowchart LR
    Storage["JSONB Content Records"] --> Contract["ContentRef Contract"]
    Suggestion["Related Content Service"] --> Extended["ContentRefWithReason"]
    Contract --> Rail["Related Content Rail"]
    Extended --> Rail
    Contract --> Chat["Chat Content Consumers"]
    Library["OpenFrame Frontend Core"] --> Contract
    Library --> Extended
    App["OpenFrame Web App"] --> Library
```

### Ownership and Source

The source of truth is the `ContentRef` definition in the OpenFrame OSS Library:

- **Package:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** `openframe-frontend-core/src/types/content-ref.ts`
- **Repository:** [OpenFrame OSS Library source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/content-ref.ts)
- **Consumer:** This repository's `apps/web` application
- **Dependency recorded for this repository:** `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`

The source comments state that the type was moved from hub-side investor-update utilities into a server-safe shared location. The chat path re-exports the shared definition, ensuring there is one package-wide `ContentRef` contract.

## Core Types

### ContentRef

`ContentRef` is the canonical reference for a related content item. It combines identity, navigation, presentation, visibility, and ordering fields.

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
  visibility: 'public' | 'internal';
  display_order: number;
}
```

#### Required Fields

| Field | Type | Meaning |
| --- | --- | --- |
| `type` | `string` | The content entity type. The module does not constrain the vocabulary; consumers supply the value appropriate to their content registry. |
| `id` | `string` | The stable identifier of the referenced entity. |
| `slug` | `string` | The human-readable or route-oriented identifier for the entity. |
| `url` | `string` | The destination used to open or embed the referenced content. |
| `title` | `string` | The display title for the reference. |
| `visibility` | `'public' \| 'internal'` | Whether the referenced content is intended for public or internal audiences. |
| `display_order` | `number` | The ordering position used when presenting multiple references. |

#### Optional Fields

| Field | Type | Meaning |
| --- | --- | --- |
| `targetPlatform` | `string \| null` | An optional platform or product target. `null` explicitly represents no target platform. |
| `summary` | `string` | Optional supporting description for cards, rails, or previews. |
| `image_url` | `string` | Optional image associated with the referenced content. |
| `image_bg_color` | `string` | Optional background color to use when presenting the associated image. |

The interface uses `snake_case` for persisted media fields and `camelCase` for `targetPlatform`. Consumers should preserve those names when serializing and deserializing data rather than silently renaming fields.

### ContentRefWithReason

`ContentRefWithReason` is an intersection type:

```typescript
export type ContentRefWithReason = ContentRef & { reason: string };
```

It represents a suggestion-service response that includes the placement reason produced by the related-content engine. The reason is deliberately typed as a general `string` because the narrower reason union belongs to hub-server vocabulary. The field is data-only and is not rendered by the related-content rail.

## Field Relationships

The fields fall into four functional groups:

```mermaid
flowchart TD
    Identity["Identity: type, id, slug"] --> Navigation["Navigation: url"]
    Presentation["Presentation: title, summary, image_url, image_bg_color"] --> Rail["Related Content Presentation"]
    Audience["Audience: visibility, targetPlatform"] --> Rail
    Ordering["Ordering: display_order"] --> Rail
    Navigation --> Rail
```

- **Identity** distinguishes the referenced entity and gives consumers stable lookup and route information.
- **Navigation** supplies the destination used by a link or embed.
- **Presentation** supplies enough metadata for a compact related-content card without requiring the full entity payload.
- **Audience** lets downstream code distinguish public and internal content and optionally target a platform.
- **Ordering** makes the intended sequence explicit when several references are returned together.

## Data Flow

A typical flow starts with persisted related-content metadata or a suggestion-service response and ends with a consumer rendering a related-content surface. The module itself remains passive throughout the flow.

```mermaid
sequenceDiagram
    participant Store as JSONB Storage
    participant Service as Related Content Service
    participant Contract as Shared Type Contract
    participant Consumer as Frontend Consumer
    participant Rail as Related Content Rail
    Store->>Service: Read related content metadata
    Service-->>Contract: Return ContentRefWithReason data
    Contract-->>Consumer: Provide typed reference shape
    Consumer->>Consumer: Apply visibility and platform rules
    Consumer->>Consumer: Order references by display_order
    Consumer->>Rail: Pass reference metadata for presentation
```

The contract does not prescribe how consumers apply visibility, platform targeting, or ordering. Those policies belong to the consuming feature. The type only guarantees that the relevant metadata is available.

## Lifecycle and Processing Boundaries

The following process describes the responsibilities around the module:

```mermaid
flowchart TD
    Input["Persisted or Service Data"] --> Validate["Validate Required ContentRef Fields"]
    Validate --> Visibility["Evaluate visibility"]
    Visibility --> Platform["Evaluate targetPlatform when present"]
    Platform --> Order["Sort by display_order"]
    Order --> Navigate["Use url, id, or slug"]
    Navigate --> Present["Present title, summary, and media"]
    Reason["Optional suggestion reason"] -.-> Present
```

The validation, filtering, sorting, navigation, and presentation steps are consumer responsibilities. They are shown to clarify how the contract fits into the wider system, not to imply that this file implements those operations.

## Integration Guidance

### Constructing a Reference

When creating a value, provide all required fields and preserve the optional fields when the source contains them.

```typescript
const reference: ContentRef = {
  type: 'investor-update',
  id: 'update-123',
  slug: 'q1-progress',
  url: '/updates/q1-progress',
  title: 'Q1 Progress',
  visibility: 'public',
  display_order: 1,
};
```

The example illustrates the shape only. Entity-type vocabularies, route conventions, and ordering policies are owned by the feature that supplies the value.

### Handling Suggestion Results

A suggestion-service result can be consumed as a `ContentRefWithReason` while being passed to presentation code as a normal `ContentRef` when the reason is not needed:

```typescript
function toContentRef(result: ContentRefWithReason): ContentRef {
  const { reason: _reason, ...reference } = result;
  return reference;
}
```

The suggestion reason should be retained if diagnostics, analytics, or recommendation explanations need it. It should not be assumed to be a stable public enum in frontend code.

### Visibility and Platform Safety

Consumers should treat `visibility` and `targetPlatform` as policy inputs:

- Do not expose `internal` references in public-facing surfaces without an explicit authorization decision.
- Treat `targetPlatform: null` and an absent `targetPlatform` as distinct wire states if the consuming feature needs to preserve source semantics.
- Do not infer a platform from `type`; `targetPlatform` is the explicit targeting field.
- Preserve `url` as supplied by the content source unless the consuming application has a documented URL-resolution policy.

## Persistence and Serialization

The source documentation describes `ContentRef` as a shape stored in JSONB columns. This means values are serialized data rather than class instances. Consumers should therefore:

1. Treat the object as plain data.
2. Validate required fields at external boundaries.
3. Preserve optional `null` values where they are meaningful.
4. Avoid adding application-only properties to persisted records unless the storage contract is extended deliberately.
5. Keep the field names stable across API, storage, and UI boundaries.

`ContentRefWithReason` is an enriched response shape, not a replacement for the persisted base contract. The `reason` field represents service metadata and may not belong in a stored content reference.

## Error and Edge-Case Considerations

The interface does not encode runtime validation, so consumers should account for the following cases:

- An empty string in `title`, `slug`, or `url` can satisfy TypeScript while still being unusable in the UI.
- `display_order` is a number but has no range constraint; callers should define whether negative, fractional, or duplicate values are valid.
- `type` is open-ended; unknown types should be handled defensively by registries and renderers.
- Optional media fields may be absent or contain unusable URLs; presentation code should provide a fallback.
- `targetPlatform` may be absent or explicitly `null`.
- `visibility` is a compile-time union, but untrusted runtime data still requires validation.
- A suggestion reason is an opaque string and should not be parsed as a frontend-owned enum.

## Testing Considerations

Tests for consumers of this module should focus on behavior at the integration boundary rather than testing the interface itself. Useful cases include:

- Required fields are rejected when missing at a runtime boundary.
- Public and internal references are separated correctly.
- Platform-specific references are included or excluded according to the consuming feature's policy.
- References are presented in `display_order` order.
- Missing summaries and media fields render safely.
- `ContentRefWithReason` retains the reason for service-level diagnostics while remaining compatible with `ContentRef` consumers.
- Unknown `type` values do not crash the related-content surface.

## Dependency and Ownership Summary

```mermaid
flowchart LR
    App["OpenFrame Web App"] --> Package["openframe-frontend-core package"]
    Package --> Module["Types Content Ref module"]
    Module --> Base["ContentRef"]
    Base --> Stored["JSONB related-content data"]
    Base --> Consumers["Rails and chat consumers"]
    Base --> Enriched["ContentRefWithReason"]
    Enriched --> Suggestions["Related-content suggestion responses"]
```

| Concern | Owner |
| --- | --- |
| Canonical TypeScript shape | OpenFrame OSS Library, `content-ref.ts` |
| Package delivery | `@flamingo-stack/openframe-frontend-core` |
| Persisted JSONB records | The feature or service that owns the related-content entity |
| Suggestion reason vocabulary | Hub-side suggestion service |
| Filtering, authorization, sorting, and rendering | Each consuming frontend feature |

## Maintenance Notes

Changes to `ContentRef` are contract changes because the type is shared across storage, service responses, and multiple frontend surfaces. Before changing a field:

1. Identify producers and consumers of the serialized shape.
2. Decide whether the change affects persisted JSONB data, API responses, or only presentation.
3. Preserve backwards compatibility for optional fields where possible.
4. Keep server-only vocabulary out of the shared frontend type unless it is required by all consumers.
5. Update runtime validation and integration tests in the affected features.
6. Confirm that the package version consumed by this repository contains the intended contract.

The central design principle is single ownership: `ContentRef` should remain defined once in the shared, server-safe package and re-exported by consumers that need it.

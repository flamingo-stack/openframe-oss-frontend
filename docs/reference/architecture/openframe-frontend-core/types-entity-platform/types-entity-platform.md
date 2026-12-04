# Types Entity Platform

The Types Entity Platform module defines the shared association shape used when content entities are connected to platform records. It is a small, contract-focused module with one exported interface: `EntityPlatformAssoc`.

The interface represents a hydrated row from the `entity_platforms` junction table. It is used by the OpenFrame frontend core library and is shared by entity-specific platform association fields, including case studies, blog posts, and customer interviews. Centralizing this shape prevents each entity from developing a subtly different representation of the same relationship.

## Module Role

Types Entity Platform sits in the shared type layer of the `@flamingo-stack/openframe-frontend-core` artifact. It does not perform network requests, persist data, render UI, or transform records at runtime. Instead, it describes the data contract produced by the hub's platform attachment process and consumed by frontend components and URL composition logic.

The OpenFrame OSS Frontend consumes this library artifact through the pinned package preview version `@flamingo-stack/openframe-frontend-core@0.0.977`. The source definition is maintained in the OpenFrame OSS Library repository:

[View the EntityPlatformAssoc source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/entity-platform.ts)

## Responsibilities

Types Entity Platform has four primary responsibilities:

- Define the required platform relationship identifier, `platform_id`.
- Preserve whether an association is featured through `is_featured`.
- Preserve optional ordering information through `featured_order`.
- Describe hydrated platform fields that may be spread onto the junction row by the hub.

The type is intentionally tolerant of different fetch paths. Some fields are always expected from the junction row, while other fields are optional because they are supplied only when the platform record is embedded or when an administrative query adds an alias.

## Architecture Overview

The module is a shared contract between the data-producing hub, entity-specific data models, and frontend presentation or navigation code.

```mermaid
flowchart LR
    Hub["Hub platform attachment process"] -->|"Hydrates junction rows"| Assoc["EntityPlatformAssoc"]
    Assoc --> CaseStudy["Case study platform associations"]
    Assoc --> BlogPost["Blog post platform associations"]
    Assoc --> Interview["Customer interview platform associations"]
    Assoc --> Urls["Platform-aware URL composition"]
    Assoc --> Admin["Administrative entity fetches"]
```

The association type is the stable boundary. Entity-specific types reference it rather than redefining the platform relationship independently.

## EntityPlatformAssoc

`EntityPlatformAssoc` is an exported TypeScript interface with required relationship fields and optional hydrated platform metadata.

### Required Fields

| Field | Type | Meaning |
| --- | --- | --- |
| `platform_id` | `string` | Identifier of the related platform record. |
| `is_featured` | `boolean` | Indicates whether the platform association is featured. |

These fields are present for every hydrated association and are sufficient to identify the relationship and its featured state.

### Optional Fields

| Field | Type | Meaning |
| --- | --- | --- |
| `featured_order` | `number \| null` | Optional ordering value for featured platforms. A null value represents an explicitly unset order. |
| `name` | `string` | Platform name spread from the embedded platform record. Used by platform-aware URL composition. |
| `display_name` | `string` | Human-readable platform name when supplied by the embedded record. |
| `platform_name` | `string` | Alias that may be added by administrative fetches, such as a case study administration query. |
| `id` | `string` | Optional identifier supplied by a fetch path that includes the junction or platform record identity. |
| `created_at` | `string` | Optional association creation timestamp. |

The optionality reflects the shape of the data at different query boundaries. Consumers should not assume that embedded presentation fields are available unless their fetch path includes the platform record.

## Data Shape

The following example illustrates the conceptual shape of a hydrated association. It is an example of structure, not a guaranteed record value.

```typescript
const association: EntityPlatformAssoc = {
  platform_id: "platform-123",
  is_featured: true,
  featured_order: 1,
  name: "Example Platform",
  display_name: "Example Platform",
  created_at: "2025-01-15T12:00:00Z",
};
```

A minimal association is also valid:

```typescript
const minimalAssociation: EntityPlatformAssoc = {
  platform_id: "platform-123",
  is_featured: false,
};
```

The minimal form is useful when a query returns only junction data. The hydrated form is used when platform fields have been spread onto the association row.

## Hydration And Ordering

The hub's `attachPlatformsToRows` process places hydrated associations on entity-specific arrays such as `<entity>_platforms[]`. According to the source contract, rows arrive featured-first. The `featured_order` field provides optional ordering information for featured entries, but consumers should treat the array order supplied by the hub as meaningful rather than reconstructing it from optional fields alone.

The hydration flow is:

```mermaid
flowchart TD
    Source["Entity row"] --> Junction["entity_platforms junction rows"]
    Junction --> Attach["attachPlatformsToRows"]
    Platform["Platform record"] --> Embed["PLATFORM_EMBED fields"]
    Embed --> Attach
    Attach --> Output["Featured-first EntityPlatformAssoc array"]
    Output --> Display["Entity presentation"]
    Output --> Compose["composeContentUrlFromPlatforms"]
```

The `name` field is especially important in this flow. It is documented as being spread from the platform record and is used by platform-aware URL composition without requiring consumers to cast the association to another shape.

## Component Interactions

The module has no child modules. Its primary interactions are type-level and contract-level:

1. A hub query retrieves entity-to-platform junction rows.
2. The platform attachment process enriches those rows with selected platform fields.
3. Entity-specific types reuse `EntityPlatformAssoc` for their platform arrays.
4. UI and navigation code reads the association fields to display platform context or compose platform-aware URLs.
5. Administrative fetches may provide `platform_name` as an alias, so consumers that support admin data should account for that variant.

```mermaid
sequenceDiagram
    participant Hub as Hub data layer
    participant Type as EntityPlatformAssoc contract
    participant Entity as Entity model
    participant UI as Frontend consumer
    Hub->>Hub: Read junction rows
    Hub->>Hub: Embed platform fields
    Hub-->>Entity: Return hydrated association array
    Entity-->>Type: Conform to shared association shape
    Entity-->>UI: Provide platform associations
    UI->>UI: Read featured state and platform metadata
```

## Consumer Guidance

### Treat Required Fields As Stable

Use `platform_id` to identify the related platform and `is_featured` to determine featured presentation. These fields are required and should be available for every association.

### Guard Optional Metadata

Check optional fields before using them. In particular:

- Use `name` only when the fetch includes embedded platform fields.
- Support `platform_name` when handling administrative fetch results.
- Treat `featured_order` as nullable and optional.
- Do not require `created_at` for display or relationship identity.

### Prefer the Shared Type

Entity-specific platform association types should reference `EntityPlatformAssoc` rather than declaring duplicate object shapes. This preserves compatibility when the hub adds a supported hydrated field or when a shared field's semantics are clarified.

### Preserve Hub Ordering

Because hydrated rows are returned featured-first, avoid sorting the array unless the product behavior explicitly requires a different order. If custom sorting is necessary, define how null or missing `featured_order` values are handled.

## Runtime And Build Characteristics

Types Entity Platform is erased during TypeScript compilation. `EntityPlatformAssoc` contributes compile-time validation only and has no runtime initialization, side effects, or bundle behavior.

The module therefore has these characteristics:

- No runtime dependencies.
- No exported functions or constants.
- No configuration requirements.
- No network or storage access.
- No independent test or lifecycle behavior.
- Compatibility determined by the published frontend-core artifact version.

## Testing Considerations

Tests for consumers of this type should cover the data variants that the interface permits:

- A minimal junction row containing only `platform_id` and `is_featured`.
- A hydrated row containing `name` and `display_name`.
- An administrative row containing `platform_name`.
- A featured row with a numeric `featured_order`.
- A featured row with `featured_order` set to `null`.
- An association with optional identity and timestamp fields omitted.
- Featured-first ordering when multiple platform associations are returned.

The type itself does not require runtime tests because it contains no executable implementation. Validation belongs at the boundaries that fetch, hydrate, sort, and render association data.

## Failure Modes And Defensive Handling

| Situation | Risk | Defensive approach |
| --- | --- | --- |
| `name` is absent | Platform-aware URL composition may lack the preferred platform key. | Use the fetch path that embeds platform fields or provide an explicit fallback. |
| `platform_name` and `name` differ | Admin and public views may display different aliases. | Establish a clear precedence rule for the consuming surface. |
| `featured_order` is null | Numeric sorting can produce inconsistent results. | Handle null explicitly and preserve hub ordering where possible. |
| `created_at` is absent | A consumer may incorrectly assume every row is timestamped. | Use relationship identity and feature state instead of timestamp presence. |
| Duplicate platform associations occur | UI lists or URL selection may become ambiguous. | Deduplicate at the data boundary when the product contract requires unique platforms. |

## Relationship To The Frontend Platform Model

`EntityPlatformAssoc` describes an association with a platform, while the broader platform type model describes platform records and platform configuration. The association should not be treated as a complete platform record: it contains only selected embedded fields and relationship metadata.

This separation keeps responsibilities clear:

- Platform record types describe the platform itself.
- `EntityPlatformAssoc` describes how an entity relates to that platform.
- Entity-specific models describe where the association appears on a content entity.
- Presentation and navigation utilities decide how platform information is rendered or translated into URLs.

## Maintenance Notes

When changing `EntityPlatformAssoc`, verify all producers and consumers of entity platform arrays. Pay particular attention to:

- The hub's `attachPlatformsToRows` hydration behavior.
- The `PLATFORM_EMBED` field selection.
- Public and administrative entity fetches.
- Platform-aware URL composition.
- Entity-specific association declarations for case studies, blog posts, and customer interviews.

New fields should be added only when they are part of the shared hydrated contract. Entity-specific exceptions should be modeled at the entity boundary rather than weakening the common interface for a single query.

## Summary

Types Entity Platform provides the canonical association contract for hydrated entity-to-platform relationships. Its single interface, `EntityPlatformAssoc`, combines required junction data with optional embedded platform metadata and supports consistent handling across content entities, administrative fetches, presentation code, and platform-aware navigation.
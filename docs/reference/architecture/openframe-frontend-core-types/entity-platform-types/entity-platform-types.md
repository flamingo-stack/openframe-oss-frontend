# Entity Platform Types

The Entity Platform Types module defines the shared TypeScript shape for a hydrated association between a content entity and a platform. Its single exported interface, `EntityPlatformAssoc`, represents rows in the `entity_platforms` junction data after platform fields have been embedded. The shared shape allows case studies, blog posts, and customer interviews to expose the same platform-association contract instead of maintaining separate, potentially divergent definitions.

## Module Purpose

Entity Platform Types is a small boundary-types module rather than a runtime service. It provides a stable contract for code that:

- Identifies the associated platform with `platform_id`.
- Records whether the association is featured.
- Optionally controls featured ordering.
- Carries hydrated platform naming fields when the platform record has been spread into the association.
- Preserves optional metadata such as the association identifier and creation timestamp.

The interface is defined in the OpenFrame OSS Library and consumed at runtime by applications using the OpenFrame frontend core artifact.

[View the Entity Platform Types source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/entity-platform.ts)

## Position in the System

The module sits at the type boundary between entity-specific content models, the hub's platform-attachment hydration, and presentation or URL-building logic. The association begins as junction-row data and may be enriched with fields from the referenced platform record before it reaches an entity's `*_platforms[]` collection.

```mermaid
flowchart LR
    EntityRecord["Content Entity Record"] --> JunctionRow["entity_platforms Junction Row"]
    PlatformRecord["Platform Record"] --> Hydrator["Platform Association Hydration"]
    JunctionRow --> Hydrator
    Hydrator --> Assoc["EntityPlatformAssoc"]
    Assoc --> EntityArray["Entity-specific platforms Array"]
    EntityArray --> Presentation["Presentation and URL Logic"]
```

`EntityPlatformAssoc` is the shared contract at the center of this flow. It does not perform hydration, sorting, URL composition, or rendering itself.

## Core Contract

The module exports one interface:

```typescript
export interface EntityPlatformAssoc {
  platform_id: string;
  is_featured: boolean;
  featured_order?: number | null;
  name?: string;
  display_name?: string;
  platform_name?: string;
  id?: string;
  created_at?: string;
}
```

### Required Fields

| Field | Type | Meaning |
| --- | --- | --- |
| `platform_id` | `string` | Identifier of the associated platform. |
| `is_featured` | `boolean` | Indicates whether the association is featured. |

These fields are always required by the TypeScript contract. A consumer can therefore use them as the minimum identity and classification data for an association.

### Optional Fields

| Field | Type | Meaning |
| --- | --- | --- |
| `featured_order` | `number \| null` | Optional ordering value for featured associations. `null` explicitly represents an absent order. |
| `name` | `string` | Platform name spread from the hydrated platform record. |
| `display_name` | `string` | Optional display-oriented platform name. |
| `platform_name` | `string` | Optional alias supplied by some administrative fetches. |
| `id` | `string` | Optional identifier for the junction association itself. |
| `created_at` | `string` | Optional association creation timestamp. |

The naming fields are intentionally optional because not every data path provides the same degree of hydration. In particular, `platform_name` exists as a compatibility alias for administrative responses, while `name` is the hydrated platform name described by the source contract.

## Hydrated Association Model

The type models two related records as one frontend value:

1. The junction association, represented by `platform_id`, `is_featured`, `featured_order`, `id`, and `created_at`.
2. The referenced platform record, represented by optional naming fields such as `name` and `display_name`.

The source documentation describes the hydrated rows as being placed on entity-specific platform arrays and arriving featured-first. That ordering is a property of the producing hydration path, not a TypeScript guarantee enforced by the interface. Consumers that require ordering should treat the incoming order as an input convention and avoid assuming that arbitrary arrays remain sorted after local transformations.

```mermaid
flowchart TD
    Junction["Association Data"] --> Identity["platform_id and id"]
    Junction --> FeatureState["is_featured and featured_order"]
    Platform["Hydrated Platform Data"] --> Names["name, display_name, or platform_name"]
    Identity --> AssocValue["EntityPlatformAssoc Value"]
    FeatureState --> AssocValue
    Names --> AssocValue
```

## Data Flow

A typical data flow for this contract is:

1. A content entity has one or more rows in the `entity_platforms` junction relation.
2. A hub hydration step associates each junction row with its platform record.
3. The platform fields are spread onto the association object.
4. The resulting objects are exposed through an entity-specific `*_platforms[]` collection.
5. UI or content logic reads the shared fields, including platform names and featured state.

```mermaid
sequenceDiagram
    participant Entity as Content Entity
    participant Hub as Platform Hydration
    participant Platform as Platform Record
    participant Consumer as Entity Consumer
    Entity->>Hub: Provide entity platform associations
    Hub->>Platform: Resolve referenced platform
    Platform-->>Hub: Return platform fields
    Hub-->>Consumer: Return hydrated EntityPlatformAssoc values
    Consumer->>Consumer: Read feature state and platform metadata
```

The interface does not prescribe a transport protocol, database client, query shape, or serialization format. It only describes the object shape expected after the producing code has assembled the value.

## Featured Platform Semantics

`is_featured` and `featured_order` work together:

- `is_featured: true` marks an association as featured.
- `featured_order` can provide an explicit position among featured associations.
- `featured_order: null` means that no order value is present while still satisfying the type.
- A missing `featured_order` means the producing response omitted the field entirely.

The contract does not state how ties, missing orders, or non-featured rows should be sorted. Sorting policy belongs to the consumer or to the upstream hydration/query layer. Consumers should not silently treat a missing order as the numeric value zero unless that behavior is explicitly part of their application policy.

## Naming And Compatibility Fields

The interface exposes several names for platform identity because different response paths can provide different fields:

- Prefer `name` when handling the standard hydrated platform record described by the module source.
- Use `display_name` when the consumer needs a presentation-oriented label and the field is present.
- Support `platform_name` when handling administrative data paths that provide that alias.
- Do not assume that all three fields are populated or equivalent in every response.

A consumer that needs a display label should define an explicit fallback policy rather than relying on an undocumented precedence rule. For example, an application may choose `display_name`, then `name`, then `platform_name`, but that choice is application behavior and is not encoded by `EntityPlatformAssoc`.

## Component Relationships

The module has one core component, `EntityPlatformAssoc`. The source comments identify three families of entity-specific platform associations that reference this shared shape:

- Case study platform associations.
- Blog post platform associations.
- Customer interview platform associations.

These entity models remain responsible for their own entity-specific fields. `EntityPlatformAssoc` supplies only the common platform-association portion, which keeps the platform contract centralized.

```mermaid
classDiagram
    class EntityPlatformAssoc {
        +string platform_id
        +boolean is_featured
        +number featured_order
        +string name
        +string display_name
        +string platform_name
        +string id
        +string created_at
    }
    class CaseStudyPlatformCollection {
        +EntityPlatformAssoc[] platforms
    }
    class BlogPostPlatformCollection {
        +EntityPlatformAssoc[] platforms
    }
    class CustomerInterviewPlatformCollection {
        +EntityPlatformAssoc[] platforms
    }
    CaseStudyPlatformCollection --> EntityPlatformAssoc
    BlogPostPlatformCollection --> EntityPlatformAssoc
    CustomerInterviewPlatformCollection --> EntityPlatformAssoc
```

The diagram shows the relationship conceptually. The interface itself does not define the collection types or entity records.

## Consumer Guidance

### Reading An Association Safely

Consumers should treat optional fields as genuinely optional and handle both `undefined` and, for `featured_order`, `null`.

```typescript
function platformLabel(association: EntityPlatformAssoc): string {
  return association.display_name ?? association.name ?? association.platform_name ?? association.platform_id;
}

function featuredPosition(association: EntityPlatformAssoc): number | undefined {
  return association.featured_order ?? undefined;
}
```

The fallback shown above is an example of a defensive consumer policy. It is not a rule imposed by the module.

### Writing An Association

When constructing a minimal value, provide the required fields and add optional fields only when the source actually supplies them.

```typescript
const association: EntityPlatformAssoc = {
  platform_id: "platform-123",
  is_featured: true,
  featured_order: 1,
};
```

Avoid manufacturing `id`, `created_at`, or platform naming values for data that has not been hydrated. A structurally valid object is not necessarily semantically complete for every screen or API operation.

### Preserving Association Identity

Use `platform_id` as the stable reference to the platform. The optional `id` field may identify the junction row, but the interface does not guarantee that it is present. If a consumer needs to deduplicate platform associations, it should define whether uniqueness is based on `platform_id`, the junction `id`, or a composite of entity and platform context.

## Boundaries And Non-Responsibilities

Entity Platform Types deliberately does not provide:

- Runtime validation of API responses.
- Database or GraphQL queries.
- Platform lookup or hydration logic.
- Featured sorting or filtering functions.
- URL composition functions.
- React components or hooks.
- A required timestamp format beyond the source type being `string`.

The source comment notes that a host rule for a record's address can read the hydrated platform `name` when composing a content URL. That behavior belongs to the host or consumer logic; this module only makes the field available when supplied.

## Change Considerations

Because this interface is shared by multiple entity-specific platform collections, changes can affect all consumers at once. Maintainers should consider the following before modifying it:

1. Preserve the required-field contract unless all producing and consuming paths can migrate together.
2. Prefer adding optional fields for backward-compatible enrichment.
3. Keep aliases documented when they represent real response variants.
4. Distinguish `undefined` from `null` where the response contract uses both states.
5. Confirm that hydration and administrative fetches still produce the fields consumers rely on.
6. Avoid placing behavior in this types-only module; keep transformation and presentation policy in the appropriate runtime modules.

## Summary

Entity Platform Types centralizes the hydrated platform-association contract used across content entities. `EntityPlatformAssoc` combines required junction identity and featured-state fields with optional hydrated platform names and metadata. Its value is consistency: entity-specific models can share one association shape, while hydration, sorting, URL composition, and rendering remain the responsibility of the surrounding application layers.

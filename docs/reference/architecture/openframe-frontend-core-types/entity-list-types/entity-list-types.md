# Entity List Types

The Entity List Types module defines the compact, presentation-ready contracts used to represent grouped lists of content records. It belongs to the OpenFrame frontend core type library and is consumed by this repository through the pinned `@flamingo-stack/openframe-frontend-core` package.

The module contains two public TypeScript types:

- `EntityListItem`, a reduced content reference for one list entry.
- `EntityListGroupData`, a labeled, counted group of list entries.

The module is type-only. It does not fetch data, transform records at runtime, render UI, or define navigation behavior. Its purpose is to keep list-oriented components and data sources aligned on a small, stable shape.

## Module Location And Ownership

The definitions are maintained in the OpenFrame OSS Library rather than in the frontend application itself:

- **Source file:** [`openframe-frontend-core/src/types/entity-list.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/entity-list.ts)
- **Consumed artifact:** `@flamingo-stack/openframe-frontend-core`
- **Pinned package reference:** `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`
- **Immediate type dependency:** `ContentRef`, from the same frontend core library

The frontend application receives these contracts through the library boundary. Changes to field names or optionality should therefore be treated as shared API changes, even though the definitions are compile-time only.

## Responsibilities

Entity List Types separates list concerns into two layers:

1. **Item shape:** the identity, destination, display title, image, platform, and date needed for a single list row or card.
2. **Group shape:** the semantic kind, human-readable heading, total count, and first collection of items needed to render a section of related records.

This design avoids exposing every field available on a full `ContentRef`. In particular, list consumers do not receive fields such as `summary`, `image_bg_color`, `visibility`, or `display_order` through `EntityListItem` unless another contract supplies them explicitly.

## Architecture Overview

The module is a leaf-level type adapter over the broader content reference contract. The dependency direction is from the list item to `ContentRef`, and from the group to the list item.

```mermaid
flowchart TD
    ContentRef["ContentRef source contract"] -->|"Pick selected fields"| EntityListItem["EntityListItem"]
    EntityListItem -->|"items array"| EntityListGroupData["EntityListGroupData"]
    EntityListGroupData --> ListConsumer["List or grouped-content consumer"]
```

`EntityListItem` narrows the source contract, while `EntityListGroupData` adds collection-level metadata without changing the item representation.

## Type Definitions

The source module declares the following contracts:

```typescript
import type { ContentRef } from './content-ref';

/** One record in a list of records: the page it opens, its cover and its day. */
export type EntityListItem = Pick<
  ContentRef,
  'type' | 'id' | 'slug' | 'url' | 'title' | 'image_url' | 'targetPlatform' | 'publishedAt'
>;

/** The records of one kind: how many there are, and the first page of them. */
export interface EntityListGroupData {
  type: string;
  label: string;
  total: number;
  items: EntityListItem[];
}
```

## Entity List Item

`EntityListItem` is a TypeScript `Pick` of `ContentRef`. It preserves the fields that a list entry commonly needs to identify a record, display it, and open its destination.

| Field | Type | Required | Purpose |
|---|---|---:|---|
| `type` | `string` | Yes | Identifies the record kind. |
| `id` | `string` | Yes | Stable record identifier. |
| `slug` | `string` | Yes | Slug suitable for content-oriented identity or URL handling. |
| `url` | `string` | Yes | Destination associated with the record. |
| `title` | `string` | Yes | Human-readable item title. |
| `image_url` | `string \| undefined` | No | Optional cover or thumbnail URL. |
| `targetPlatform` | `string \| null \| undefined` | No | Optional platform associated with the record. The `null` possibility is inherited from `ContentRef`. |
| `publishedAt` | `string \| null \| undefined` | No | Optional date string for publication, release, or event start. |

The selected fields retain the nullability and optionality of `ContentRef`. A consumer should not assume that every item has an image, platform, or date.

### Item Identity And Navigation

The combination of `type`, `id`, and `slug` gives consumers multiple identity forms:

- `id` is appropriate for stable keys and record-level operations.
- `type` distinguishes records from different content families.
- `slug` supports human-readable content identity.
- `url` is the already-provided destination and should be preferred over reconstructing a route in a generic list component.

The type does not validate URL syntax, normalize slugs, or enforce a route convention. Those responsibilities remain with the producer of the `ContentRef` and the consuming navigation layer.

### Item Presentation Data

`title` is required because every list entry needs a primary label. `image_url` is optional so the same contract supports both visual cards and text-only rows. `publishedAt` is also optional because the source comment defines it broadly as the day a record is listed under, which may represent publication, release, or an event start rather than one universal lifecycle field.

## Entity List Group Data

`EntityListGroupData` represents one category of records and the initial items available for that category.

| Field | Type | Required | Purpose |
|---|---|---:|---|
| `type` | `string` | Yes | Machine-readable group or record kind. |
| `label` | `string` | Yes | Human-readable heading for the group. |
| `total` | `number` | Yes | Total number of records represented by the group, not necessarily the number currently present in `items`. |
| `items` | `EntityListItem[]` | Yes | The available first page or current slice of records. |

The source documentation describes `label` as the heading over the group, with examples such as `Blog Posts` and `Stories checked`. This makes the group suitable for rendering a section header without requiring the UI to derive display text from `type`.

### Count And Page Semantics

`total` and `items.length` have different meanings:

- `total` communicates the size of the complete group.
- `items` contains the records currently supplied to the consumer, described by the source as the first page of records.
- `items.length` reports only the number of records available in the current payload.

A UI should use `total` for count labels and pagination decisions, while using `items` for the records it can render immediately. The contract does not define cursor fields, page size, next-page tokens, loading state, or error state; those belong to the API or hook that supplies the group.

## Data Flow

The expected data flow is a compile-time narrowing followed by runtime consumption of ordinary JavaScript objects.

```mermaid
sequenceDiagram
    participant Producer as "Content producer"
    participant Reference as "ContentRef records"
    participant Mapper as "List shaping layer"
    participant Consumer as "List consumer"
    Producer->>Reference: "Provide content references"
    Reference->>Mapper: "Select list fields"
    Mapper->>Consumer: "Provide EntityListGroupData"
    Consumer->>Consumer: "Render label, count, and items"
```

`Pick` does not perform a runtime mapping. It only constrains TypeScript assignments. If a producer must remove fields at runtime, that filtering must be implemented by the producer or an application-level mapper.

## Component Interaction Model

A typical consumer treats the group as the section boundary and each item as an independently renderable destination.

```mermaid
flowchart LR
    Group["EntityListGroupData"] --> Heading["Group heading from label"]
    Group --> Count["Count from total"]
    Group --> Items["items collection"]
    Items --> Item["EntityListItem"]
    Item --> Identity["type, id, slug"]
    Item --> Destination["url"]
    Item --> Presentation["title, image_url, publishedAt"]
    Item --> Platform["targetPlatform"]
```

This model supports cards, rows, grouped search results, and related-content sections without coupling the shared type to a particular visual component.

## Example Shape

The following example shows the structural relationship between a group and its items. The values are illustrative and do not define a route or endpoint.

```typescript
const group: EntityListGroupData = {
  type: 'blog',
  label: 'Blog Posts',
  total: 42,
  items: [
    {
      type: 'blog',
      id: 'post-123',
      slug: 'managed-security-basics',
      url: '/blog/managed-security-basics',
      title: 'Managed Security Basics',
      image_url: 'https://cdn.example.test/images/security-basics.jpg',
      targetPlatform: 'web',
      publishedAt: '2025-01-15',
    },
  ],
};
```

The example demonstrates that `total` can exceed `items.length`, and that optional fields can be present when the source record provides them. Consumers should also handle valid items where `image_url`, `targetPlatform`, or `publishedAt` is absent or null.

## Relationship To Content References

`ContentRef` is the source contract from which `EntityListItem` is derived. The selected fields are intentionally narrower than the full reference:

| `ContentRef` field | Included in `EntityListItem` | List implication |
|---|---:|---|
| `type` | Yes | Record-kind identification is retained. |
| `id` | Yes | Stable identity is retained. |
| `slug` | Yes | Slug-based identity is retained. |
| `url` | Yes | Navigation destination is retained. |
| `targetPlatform` | Yes | Platform targeting is retained. |
| `title` | Yes | Primary display text is retained. |
| `summary` | No | Summary text is outside this compact list contract. |
| `image_url` | Yes | Optional cover imagery is retained. |
| `image_bg_color` | No | Image presentation background is outside the contract. |
| `publishedAt` | Yes | List date metadata is retained. |
| `visibility` | No | Visibility filtering is expected upstream. |
| `display_order` | No | Ordering is expected upstream or in a separate contract. |

This boundary is useful when a list should not depend on the complete content model. It also means that a consumer requiring summaries, visibility, or ordering metadata must use a richer type rather than assuming those fields exist on `EntityListItem`.

## Integration With The Frontend

The module is supplied by the shared OpenFrame frontend core package. Application code should import the public type from the package's supported export surface rather than reaching into an internal source path. The exact package export path is determined by the package configuration used by the application.

At runtime, these declarations have no effect because TypeScript types are erased during compilation. The runtime data still needs to satisfy the contracts at the boundaries where it is received, transformed, or passed to a component. API validation, normalization, and fallback handling are therefore separate concerns.

## Usage Guidelines

### Preserve The Group Boundary

Keep `EntityListGroupData` intact when passing grouped results between data and presentation layers. The `label` and `total` fields carry information that cannot be reliably reconstructed from the item array.

### Use Stable Keys

When rendering items, prefer `id` as the stable key. Include `type` in a composite key only when the same identifier can occur across record kinds.

### Treat Optional Fields Defensively

Provide a text-only fallback when `image_url` is unavailable. Treat both `undefined` and `null` as possible for `targetPlatform` and `publishedAt` because those possibilities are inherited from `ContentRef`.

### Do Not Reconstruct Destinations Unnecessarily

Use `url` supplied by the content producer for generic navigation. A consumer that reconstructs URLs from `type` and `slug` assumes routing rules that this module does not define.

### Keep Pagination Outside The Item Contract

Do not add page cursors or loading flags to `EntityListItem`. If pagination metadata is required, add it to the API or collection-level contract that owns fetching rather than putting transport concerns on individual records.

## Validation And Error Handling Boundaries

The module expresses shape, not validity. It does not guarantee that:

- `url` is reachable or belongs to an allowed origin.
- `image_url` points to an available image.
- `publishedAt` is a parseable date.
- `total` is non-negative or consistent with a backend count.
- `type` values are from a closed set.
- `items` contains unique records.

Those invariants should be enforced where data enters the application. List consumers should still be resilient to empty arrays, missing optional presentation fields, and a `total` larger than the currently loaded item count.

## Change Considerations

Because `EntityListItem` is derived from `ContentRef`, changes to the source contract can affect the list contract indirectly. When changing this module or its source:

1. Confirm that the selected field remains part of `ContentRef`.
2. Preserve optionality and nullability unless all producers and consumers are updated together.
3. Check consumers that use the type as a rendering or navigation input.
4. Keep collection concerns such as pagination and loading state on `EntityListGroupData` or a higher-level response type, not on individual items.
5. Update the shared library artifact consumed by the frontend after the source change is released.

## Summary

Entity List Types provides a small, reusable vocabulary for grouped content lists:

- `EntityListItem` is a focused projection of `ContentRef` for identity, navigation, and basic presentation.
- `EntityListGroupData` adds the group kind, display heading, total count, and current item collection.
- Optional source fields remain optional, so list UIs must support missing images, platforms, and dates.
- The module defines compile-time contracts only; fetching, runtime validation, routing, and rendering remain outside its scope.

# Types Categories

The Types Categories module defines the shared TypeScript contracts used to represent product or vendor categories, their subcategories, category-card input, and category-level display statistics. It is part of the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend applications.

The module is type-only: it does not fetch data, transform records, render cards, or persist state. Its role is to keep category data consistent between API-facing code, database-shaped records, and presentation components.

Source: [categories.ts in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/categories.ts)

## Module Scope

The module exports five interfaces:

- `Category`: a normalized category view with string identifiers and pluralized count fields.
- `CategoryCardProps`: the legacy card contract retained for backward compatibility.
- `RealCategory`: a database-shaped category record with numeric identifiers and nested vendor subcategories.
- `RealCategoryCardProps`: component props for cards that consume `RealCategory` records.
- `CategoryWithStats`: a `RealCategory` enriched with vendor and subcategory counts.

The two category models are intentionally distinct. `Category` is suited to a normalized or API-facing view, while `RealCategory` mirrors the persisted category structure. Consumers should not silently interchange them because their identifier types, field names, and nested data differ.

## Architecture Overview

The Types Categories module sits between category data providers and category-focused presentation surfaces. The library owns the contracts; application-level hooks, API clients, and card components supply and consume values that conform to those contracts.

```mermaid
flowchart LR
    Provider["API or database provider"] --> Models["Category models"]
    Models --> Normalized["Category"]
    Models --> Persisted["RealCategory"]
    Persisted --> Stats["CategoryWithStats"]
    Normalized --> LegacyCard["Legacy category card"]
    Persisted --> RealCard["Real category card"]
    Stats --> RealCard
    Models --> Hooks["Category data hooks"]
    Hooks --> Cards["Category presentation"]
```

The module itself has no runtime dependency edges. The relationships in the diagram describe the intended data flow around the exported contracts rather than calls implemented in `categories.ts`.

## Data Model

### Category

`Category` represents a normalized category summary:

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Stable category identifier in the normalized view. |
| `title` | `string` | Display title. |
| `description` | `string` | Human-readable category description. |
| `subcategoriesCount` | `number` | Number of associated subcategories. |
| `productsCount` | `number` | Number of associated products. |
| `iconUrls` | `string[]` | URLs for category-related icons. |
| `slug` | `string` | URL- or lookup-friendly category key. |

This model uses display-oriented names such as `title`, `subcategoriesCount`, and `productsCount`. It is appropriate when a consumer needs a compact summary and does not need the complete nested subcategory records.

### RealCategory

`RealCategory` mirrors the database-oriented category structure:

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `number` | Numeric persisted category identifier. |
| `name` | `string` | Category name as stored by the source system. |
| `slug` | `string` | Stable lookup or route segment. |
| `description` | `string` | Required category description. |
| `created_at` | `string` or omitted | Optional creation timestamp. |
| `vendor_subcategory` | `VendorSubcategory[]` | Nested vendor subcategory records. |

Each nested `vendor_subcategory` entry has the following shape:

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `number` | Numeric subcategory identifier. |
| `name` | `string` | Subcategory name. |
| `slug` | `string` | Stable subcategory key. |
| `description` | `string` or omitted | Optional subcategory description. |

The `description` field on `RealCategory` is required. The source comment identifies this as a deliberate change made to support real category descriptions. The nested subcategory description remains optional because source records may not contain one.

### CategoryWithStats

`CategoryWithStats` extends `RealCategory` and adds display-ready aggregate counts:

| Field | Type | Meaning |
| --- | --- | --- |
| `vendorCount` | `number` | Number of vendors associated with the category. |
| `subcategoryCount` | `number` | Number of subcategories represented by the category. |

It retains every `RealCategory` field, including the complete `vendor_subcategory` array. Therefore, it can support both summary displays and views that need to inspect nested subcategories.

## Presentation Contracts

### CategoryCardProps

`CategoryCardProps` is the legacy card contract. It contains a nested `category` object with these fields:

- `name`: display name.
- `description`: explanatory text.
- `categoryCount`: category-level count used by the legacy surface.
- `productCount`: product count used by the legacy surface.
- `iconUrls`: icon URL collection.

The outer `className` is optional and allows a caller to add styling to the card container. The legacy contract deliberately uses singular `categoryCount` and `productCount`, which differ from the normalized `Category` names and from `CategoryWithStats`.

### RealCategoryCardProps

`RealCategoryCardProps` is the card contract for database-shaped records. It requires:

- `category`: a complete `RealCategory` object.
- `className`: an optional styling class name.

This keeps the card component strongly typed against the nested subcategory structure instead of requiring callers to flatten or rename the source record first.

## Relationships Between Types

The type relationships are structural rather than inheritance-based, except for `CategoryWithStats`:

```mermaid
classDiagram
    class Category {
        +string id
        +string title
        +string description
        +number subcategoriesCount
        +number productsCount
        +string[] iconUrls
        +string slug
    }
    class CategoryCardProps {
        +LegacyCategory category
        +string className
    }
    class LegacyCategory {
        +string name
        +string description
        +number categoryCount
        +number productCount
        +string[] iconUrls
    }
    class RealCategory {
        +number id
        +string name
        +string slug
        +string description
        +string created_at
        +VendorSubcategory[] vendor_subcategory
    }
    class VendorSubcategory {
        +number id
        +string name
        +string slug
        +string description
    }
    class RealCategoryCardProps {
        +RealCategory category
        +string className
    }
    class CategoryWithStats {
        +number vendorCount
        +number subcategoryCount
    }
    CategoryCardProps --> LegacyCategory : contains
    RealCategory --> VendorSubcategory : contains
    RealCategoryCardProps --> RealCategory : contains
    CategoryWithStats --|> RealCategory : extends
```

Important distinctions for maintainers:

1. `Category.id` is a string, whereas `RealCategory.id` is a number.
2. `Category.title` maps conceptually to `RealCategory.name`, but no conversion is provided by this module.
3. `Category` stores aggregate counts directly; `RealCategory` stores nested subcategories and `CategoryWithStats` stores selected aggregate counts.
4. `CategoryCardProps` is not an alias of `RealCategoryCardProps`. It represents an older, flattened input shape.
5. `CategoryWithStats` adds `vendorCount` and `subcategoryCount`; it does not replace or remove `vendor_subcategory`.

## Typical Data Flow

A category record generally moves through an application in one of two ways. The module provides the shapes at each boundary, but conversion and aggregation remain the responsibility of the consuming application or library code.

```mermaid
flowchart TD
    Source["Category source"] --> Decision{{"Which contract is required?"}}
    Decision -->|"Normalized summary"| Category["Build Category"]
    Decision -->|"Database-shaped record"| Real["Build RealCategory"]
    Real --> Aggregate["Add vendorCount and subcategoryCount"]
    Aggregate --> Enriched["CategoryWithStats"]
    Category --> LegacySurface["Legacy card surface"]
    Real --> RealSurface["Real category card"]
    Enriched --> RealSurface
    LegacySurface --> Rendered["Rendered category UI"]
    RealSurface --> Rendered
```

A consumer choosing the normalized path should provide the count and naming conventions expected by `Category`. A consumer choosing the database-shaped path should preserve numeric identifiers and the `vendor_subcategory` field. If a card needs aggregate statistics in addition to the persisted record, `CategoryWithStats` is the appropriate contract.

## Component Interaction

The module is consumed by category-oriented data and presentation code in the shared frontend library. The module tree identifies category-related library surfaces such as category API hooks, a categories cart, and a category card. Those consumers should import the model that matches their boundary:

- API or data hooks can expose `Category`, `RealCategory`, or `CategoryWithStats` depending on the source response.
- A card receiving a normalized legacy payload should use `CategoryCardProps`.
- A card receiving a database-shaped record should use `RealCategoryCardProps`.
- A listing or summary that needs counts alongside nested category data should use `CategoryWithStats`.

```mermaid
sequenceDiagram
    participant Hook as Category data hook
    participant Model as Types Categories
    participant View as Category view
    participant Card as Category card
    Hook->>Model: Produce a supported category shape
    Model-->>View: Type-check category data
    View->>Card: Pass matching card props
    Card-->>View: Render names, descriptions, counts, and icons
```

This sequence describes compile-time contracts, not runtime calls made by the type definitions. Interfaces disappear after TypeScript compilation and do not perform validation or conversion at runtime.

## Usage Guidance

### Select The Narrowest Matching Model

Use `Category` when the caller needs a compact, normalized summary. Use `RealCategory` when the caller needs database identifiers or nested vendor subcategories. Use `CategoryWithStats` when the caller needs both the database-shaped record and aggregate counts.

Use the card prop interfaces at component boundaries rather than passing untyped objects. This makes differences between legacy and current category surfaces explicit.

### Preserve Identifier Semantics

Do not coerce numeric `RealCategory.id` values to strings merely to satisfy `Category`. If a normalized view is required, perform an explicit mapping at the boundary and document the conversion. Conversely, do not parse a normalized string identifier as a number unless the source contract guarantees that behavior.

### Preserve Optionality

Treat `created_at` as optional because it may be absent from a `RealCategory`. Treat nested `vendor_subcategory[].description` as optional for the same reason. The top-level `RealCategory.description` is required and should not be omitted from new records.

### Keep Counts Consistent

`CategoryWithStats.subcategoryCount` is an aggregate field, while `RealCategory.vendor_subcategory` is the nested collection. If both are present, the producer should define whether the count represents the full source collection or a filtered result. The type contract does not calculate or reconcile them.

## Runtime And Validation Boundaries

The module contains only TypeScript interfaces. It provides no:

- API endpoint definitions.
- Runtime schema validation.
- Database queries.
- Mapping functions between `Category` and `RealCategory`.
- Count calculation or reconciliation.
- Icon URL validation.
- Slug normalization.
- Rendering behavior.

Applications that receive untrusted network data should validate or normalize it before treating it as one of these interfaces. A TypeScript assertion alone does not verify field presence, identifier types, timestamp format, or nested array contents at runtime.

## Compatibility Considerations

`CategoryCardProps` is explicitly retained for backward compatibility. Changes to its nested field names can break existing category-card consumers even if the newer `RealCategory` model remains unchanged. When evolving the module:

1. Prefer adding a new interface when the source shape is materially different.
2. Avoid renaming legacy fields in place.
3. Keep conversions at an application or adapter boundary.
4. Preserve optional fields unless the source contract is proven to require them.
5. Update consumers and tests when changing identifier types or count semantics.

## Dependency And Ownership Context

OpenFrame OSS Frontend consumes these definitions from the `@flamingo-stack/openframe-frontend-core` artifact. The implementation is maintained in the OpenFrame OSS Library rather than in the application repository. The dependency is pinned by the consuming frontend to the package preview version recorded in the repository ecosystem metadata.

The source file is the authoritative implementation reference: [OpenFrame OSS Library `categories.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/categories.ts).

## Maintenance Checklist

When modifying the Types Categories module, verify the following:

- The display-oriented and database-oriented models remain clearly distinguished.
- Identifier types remain intentional and documented.
- Required and optional fields match the source data contract.
- Legacy card consumers remain compatible, or receive an explicit migration path.
- Aggregate counts have defined producer semantics.
- Nested subcategory data is preserved when using `RealCategory` or `CategoryWithStats`.
- Documentation and tests cover any new category shape or conversion boundary.

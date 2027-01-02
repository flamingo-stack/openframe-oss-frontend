# Categories Types

The Categories Types module defines the TypeScript contracts used to represent product categories, their database-backed form, category-card inputs, and category summary statistics. It is a type-only boundary supplied by the `@flamingo-stack/openframe-frontend-core` package and consumed by the OpenFrame frontend application.

The module currently contains five public interfaces:

- `Category`, a normalized or presentation-oriented category shape.
- `CategoryCardProps`, a legacy card contract retained for backward compatibility.
- `RealCategory`, the database-aligned category shape.
- `RealCategoryCardProps`, the card input for database-backed categories.
- `CategoryWithStats`, a database-backed category enriched with aggregate counts.

The implementation is maintained in the OpenFrame OSS Library source file [`openframe-frontend-core/src/types/categories.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/categories.ts).

## Module Role

Categories Types separates category data contracts from rendering and data-access code. Components can accept stable, compile-time-checked values without knowing whether those values came from an API response, a database query, a transformed view model, or fixture data.

The module serves two related models:

1. **Presentation-oriented categories** use string identifiers and explicitly named aggregate fields such as `subcategoriesCount` and `productsCount`.
2. **Database-backed categories** use numeric identifiers, database naming conventions, and nested `vendor_subcategory` records.

This distinction allows newer category views to use the database representation while existing card consumers continue to compile against the legacy representation.

## Package And Ownership

The OpenFrame OSS Frontend consumes this module from the published `@flamingo-stack/openframe-frontend-core` artifact. The repository ecosystem records the dependency at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

The source of these contracts belongs to the OpenFrame OSS Library rather than this frontend repository. Changes to field names, optionality, or identifier types therefore affect both the library package and every frontend consumer that imports the types.

```mermaid
flowchart LR
    Library["OpenFrame OSS Library"] -->|"publishes frontend-core types"| Package["frontend-core package"]
    Package -->|"supplies categories contracts"| Frontend["OpenFrame OSS Frontend"]
    Frontend -->|"passes typed values"| CategoryUI["Category views and cards"]
```

## Type Inventory

| Type | Purpose | Identifiers | Notable fields |
| --- | --- | --- | --- |
| `Category` | Normalized category model for presentation-oriented consumers | `id: string` | `title`, `subcategoriesCount`, `productsCount`, `iconUrls`, `slug` |
| `CategoryCardProps` | Legacy card properties | No category identifier in the nested object | `name`, `categoryCount`, `productCount`, `iconUrls`, optional `className` |
| `RealCategory` | Database-aligned category model | `id: number` | `name`, `slug`, required `description`, optional `created_at`, nested `vendor_subcategory` |
| `RealCategoryCardProps` | Props for a card rendering a database-backed category | Delegates to `RealCategory.id` | `category`, optional `className` |
| `CategoryWithStats` | Database-backed category enriched for display | Inherits `id: number` from `RealCategory` | `vendorCount`, `subcategoryCount` |

## Category

`Category` is the normalized category contract. It uses a string identifier and presentation-friendly names for the category title and aggregate counts.

```typescript
export interface Category {
  id: string;
  title: string;
  description: string;
  subcategoriesCount: number;
  productsCount: number;
  iconUrls: string[];
  slug: string;
}
```

### Field Semantics

- `id` is a string, which supports identifiers already converted to a route-safe or client-facing representation.
- `title` is the display label. This differs from the database-backed `RealCategory.name` field.
- `description` is required and should be ready for display or presentation-layer formatting.
- `subcategoriesCount` and `productsCount` are explicit aggregate values. They are not derived by this module.
- `iconUrls` is an ordered list of icon URLs. An empty list is structurally valid.
- `slug` is the stable URL or lookup identifier for the category.

`Category` is appropriate when a consumer needs a simple read model and does not need the database's nested subcategory records.

## Category Card Props

`CategoryCardProps` is the legacy category-card contract. The category data is nested under `category`, and its field names reflect an earlier presentation API.

```typescript
export interface CategoryCardProps {
  category: {
    name: string;
    description: string;
    categoryCount: number;
    productCount: number;
    iconUrls: string[];
  };
  className?: string;
}
```

The contract deliberately does not include an identifier or slug. It is therefore suited to a card that only renders descriptive and aggregate information, not one that must construct a category-specific route or perform a category lookup.

The aggregate names also differ from `Category`:

- `categoryCount` is the legacy count field and should not be assumed to mean `subcategoriesCount` without checking the calling API.
- `productCount` is singular in the property name, while `Category.productsCount` is plural.

Consumers should preserve this interface for compatibility, but new integrations should avoid expanding its use when a more specific model is available.

## Real Category

`RealCategory` models the database-oriented category record and its associated vendor subcategories.

```typescript
export interface RealCategory {
  id: number;
  name: string;
  slug: string;
  description: string;
  created_at?: string;
  vendor_subcategory: {
    id: number;
    name: string;
    slug: string;
    description?: string;
  }[];
}
```

### Database Alignment

- `id` is numeric, matching the database record identity.
- `name` is the source field for the display name. It is the database-oriented counterpart to `Category.title`.
- `slug` is shared conceptually with `Category.slug` and should remain stable when used in links or lookups.
- `description` is required. The source comment indicates that this was made required to support real descriptions.
- `created_at` is optional because callers may receive a partial record, a projection, or a response that omits audit metadata. Its string representation leaves date parsing to the consuming layer.
- `vendor_subcategory` is always an array. Each nested record has required `id`, `name`, and `slug` fields, while its `description` is optional.

The nested subcategory shape is intentionally local to `RealCategory`; the module does not expose a separate named subcategory interface. Consumers should treat the array as the authoritative relationship between a category and its vendor subcategories.

## Real Category Card Props

`RealCategoryCardProps` binds a card directly to the database-backed representation while keeping styling concerns optional.

```typescript
export interface RealCategoryCardProps {
  category: RealCategory;
  className?: string;
}
```

This design keeps the card contract small:

- The complete `RealCategory` is available to the card, including nested subcategories.
- `className` is optional and allows a caller to add presentation-specific styling.
- The card does not duplicate category fields, reducing the chance that a card contract diverges from the data model.

## Category With Stats

`CategoryWithStats` extends `RealCategory` with aggregate values intended for list, dashboard, or summary presentations.

```typescript
export interface CategoryWithStats extends RealCategory {
  vendorCount: number;
  subcategoryCount: number;
}
```

Because it extends `RealCategory`, a `CategoryWithStats` value includes the complete category identity, description, creation metadata when available, and nested `vendor_subcategory` records. It then adds:

- `vendorCount`, the aggregate number of vendors associated with the category.
- `subcategoryCount`, the aggregate number of subcategories associated with the category.

The count fields are required and are not computed by the interface. The service or query producing the value must provide them, and consumers should not silently substitute the length of `vendor_subcategory` unless that equivalence is guaranteed by the data source.

## Relationship Between The Models

The interfaces describe related but non-interchangeable shapes. In particular, identifier types and field names prevent direct assignment between `Category` and `RealCategory` without an explicit transformation.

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
    class RealCategory {
        +number id
        +string name
        +string slug
        +string description
        +string created_at
        +VendorSubcategory[] vendor_subcategory
    }
    class RealCategoryCardProps {
        +RealCategory category
        +string className
    }
    class CategoryWithStats {
        +number vendorCount
        +number subcategoryCount
    }
    class VendorSubcategory {
        +number id
        +string name
        +string slug
        +string description
    }
    CategoryWithStats --|> RealCategory
    RealCategoryCardProps --> RealCategory
    RealCategory --> VendorSubcategory
    CategoryCardProps --> Category
```

The diagram shows conceptual relationships. `CategoryCardProps` contains a legacy nested object rather than a `Category` value directly; the association indicates that both contracts serve category-card presentation, not that they are structurally assignable.

## Typical Data Flow

The module participates in a type flow rather than executing a runtime pipeline. A data source produces a category record, an optional adapter normalizes or enriches it, and a UI component receives the corresponding contract.

```mermaid
flowchart TD
    Source["API or database response"] --> Real["RealCategory"]
    Real --> Stats["CategoryWithStats enrichment"]
    Real --> Card["RealCategoryCardProps"]
    Stats --> Summary["Category summary view"]
    Source --> Adapter["Explicit mapping or normalization"]
    Adapter --> Normalized["Category"]
    Normalized --> Presentation["Presentation-oriented view"]
    Legacy["Legacy card data"] --> LegacyProps["CategoryCardProps"]
    LegacyProps --> LegacyCard["Legacy category card"]
```

### Recommended Processing Steps

1. Read the source response into the database-aligned `RealCategory` shape when it retains database identifiers and nested subcategories.
2. Add aggregate values at the query or service boundary when producing `CategoryWithStats`.
3. Map to `Category` only when the consumer needs normalized display fields or string identifiers.
4. Pass `RealCategory` or `CategoryWithStats` directly to a database-backed card through `RealCategoryCardProps`.
5. Keep legacy `CategoryCardProps` adapters at the boundary so legacy naming does not spread into new code.

## Mapping Between Representations

A transformation between `RealCategory` and `Category` must make policy decisions explicit. The type definitions do not specify how to convert numeric IDs, how to calculate product counts, or how to select a title from a name.

```typescript
function toCategory(input: RealCategory, productsCount: number): Category {
  return {
    id: String(input.id),
    title: input.name,
    description: input.description,
    subcategoriesCount: input.vendor_subcategory.length,
    productsCount,
    iconUrls: [],
    slug: input.slug,
  };
}
```

This example illustrates the required decisions rather than defining a module utility. In production code, `productsCount` and `iconUrls` should come from authoritative data when available. Deriving `subcategoriesCount` from the nested array is valid only when the response includes the complete relationship rather than a partial projection.

A legacy adapter similarly requires an explicit semantic mapping:

```typescript
function toLegacyCardProps(input: Category): CategoryCardProps {
  return {
    category: {
      name: input.title,
      description: input.description,
      categoryCount: input.subcategoriesCount,
      productCount: input.productsCount,
      iconUrls: input.iconUrls,
    },
  };
}
```

The adapter should be used only when the receiving card expects the legacy contract. It should not be treated as evidence that `categoryCount` and `subcategoriesCount` are universally equivalent across all APIs.

## Component Interaction

The module does not render UI, perform requests, or calculate statistics. Its interaction boundary is structural:

- Data-fetching code supplies `RealCategory` or `CategoryWithStats` values.
- Mapping code translates between database and presentation representations.
- Category cards consume either `RealCategoryCardProps` or the legacy `CategoryCardProps` contract.
- Summary views consume `CategoryWithStats` when aggregate vendor and subcategory counts are required.

```mermaid
sequenceDiagram
    participant Data as Data source
    participant Mapper as Mapping boundary
    participant View as Category view
    participant Card as Category card
    Data->>Mapper: Provide category record
    Mapper->>Mapper: Validate or normalize representation
    Mapper->>View: Supply Category or CategoryWithStats
    View->>Card: Supply typed card props
    Card-->>View: Render category information
```

## Invariants And Validation Expectations

The interfaces enforce shape at compile time but do not validate runtime values. Consumers should validate external data before treating it as one of these types.

Important expectations include:

- `id` must remain consistent with the selected representation: strings for `Category`, numbers for `RealCategory` and `CategoryWithStats`.
- `slug` should be stable and suitable for the route or lookup convention used by the consumer.
- `description` is required on `Category` and `RealCategory`; absent descriptions should be handled before constructing either type.
- `vendor_subcategory` must be an array on `RealCategory`, even when no subcategories exist.
- Nested subcategory descriptions may be absent.
- `created_at` may be absent and should not be formatted without an existence check.
- Aggregate counts must be non-negative values from a trusted source. The type only expresses that they are numbers.
- URL consumers should treat `iconUrls` as untrusted external data and apply the application's normal URL and media policies.

## Compatibility Guidance

### Adding Fields

Adding a required field to any interface can break every object literal that constructs that interface. Prefer optional fields for genuinely partial or version-dependent data, or update all producers and fixtures in the same change.

### Renaming Fields

Field renames are breaking changes for consumers. In particular, do not rename `name` to `title`, or `productCount` to `productsCount`, without an adapter or coordinated migration.

### Changing Identifier Types

Changing `RealCategory.id` from `number` or `Category.id` from `string` changes both assignment compatibility and likely route behavior. Use an explicit conversion at a boundary instead of weakening the type to `string | number`.

### Extending Statistics

New aggregate values should generally be added to a dedicated enriched interface or to `CategoryWithStats` when they apply to every stats-bearing category. Avoid adding derived values to `RealCategory` if they are not present in the underlying record.

## Testing Considerations

Tests for consumers of this module should cover the representation they actually use:

- A normalized `Category` with zero subcategories and products.
- A `RealCategory` with an empty `vendor_subcategory` array.
- A `RealCategory` with nested subcategories both with and without descriptions.
- A `RealCategory` without `created_at`.
- A `CategoryWithStats` whose aggregate counts are present independently of the nested array length.
- Legacy `CategoryCardProps` field names and optional `className` behavior.
- Explicit mapping between numeric database IDs and string presentation IDs.

Because these are interfaces, there is no runtime module initialization to test. Runtime tests belong to the adapters, query functions, validation layer, and UI components that consume the contracts.

## Maintenance Notes

When modifying this module, review the following boundaries together:

1. The source file in the OpenFrame OSS Library.
2. The pinned `@flamingo-stack/openframe-frontend-core` dependency used by the frontend.
3. API or database adapters that construct `RealCategory` and `CategoryWithStats`.
4. Category-card consumers that depend on either legacy or database-backed props.
5. Fixtures and tests that encode field names, identifier types, or count semantics.

The module has no child modules in the supplied module tree. Related category behavior may exist in category components, hooks, utilities, or other type modules, but those concerns are intentionally kept outside this type-definition boundary.

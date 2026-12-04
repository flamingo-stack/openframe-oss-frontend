# Types Category

## Overview

The Types Category module defines the TypeScript contracts used to represent category cards and category collection state in the OpenFrame frontend. It is a type-only boundary: it does not fetch data, render cards, calculate counts, or transform records at runtime.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` package and is consumed by applications such as `apps/web`. Its definitions describe two card-facing shapes and one collection-facing shape:

- `CategoryCardProps` supports a category card with optional aggregate counts and a list of icon URLs.
- `RealCategoryCardProps` supports a category card backed by real category data, optional vendors, and independent loading states.
- `CategoryData` represents the result of a category data layer, including categories, vendors, loading state, and an un-narrowed error.

## Module Location And Ownership

The source file is maintained in the OpenFrame OSS Library rather than in the frontend application repository:

- [category.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/category.ts)
- Package: `@flamingo-stack/openframe-frontend-core`
- Consumed version: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`

The frontend application uses these contracts at compile time. Because the file contains interfaces and type-only imports, it contributes no JavaScript runtime behavior by itself.

## Architectural Role

Types Category sits between category-oriented presentation components and the data layer. Card components receive a deliberately narrow category object, while the collection contract can retain the richer `RealCategory` and `Vendor` records returned by upstream application logic.

```mermaid
flowchart LR
    DataLayer["Category Data Layer"] --> CategoryData["CategoryData"]
    CategoryData --> RealCategory["RealCategory Records"]
    CategoryData --> Vendor["Vendor Records"]
    CategoryData --> CardProps["Card Props"]
    CardProps --> CategoryCard["Category Card Presentation"]
    CategoryData --> LoadingState["Loading And Error State"]
```

The module therefore establishes three boundaries:

1. **Presentation input** — `CategoryCardProps` and `RealCategoryCardProps` define what a card may display.
2. **Domain references** — `CategoryData.data` uses `RealCategory[]`, and `RealCategoryCardProps.vendors` uses `Vendor[]`.
3. **Collection state** — `CategoryData` carries records and asynchronous state together without prescribing a particular fetch implementation.

## Type Inventory

| Type | Primary Responsibility | Main Consumers |
| --- | --- | --- |
| `CategoryCardProps` | Describes a category card with icon URLs and optional aggregate counts. | Generic category-card presentation. |
| `RealCategoryCardProps` | Describes a card using a real category record plus vendor and count loading state. | Category cards that display vendor strips or asynchronously loaded counts. |
| `CategoryData` | Describes the category collection and its data-layer state. | Category listing or category retrieval hooks and their page-level consumers. |

## Category Card Props

`CategoryCardProps` is the broader card contract. Its `category` field is an inline view model rather than a direct `RealCategory` reference.

```typescript
interface CategoryCardProps {
  category: {
    id: string;
    name: string;
    slug: string;
    description?: string;
    icon_url?: string;
    iconUrls: string[];
    subcategory_count?: number;
    categoryCount?: number;
    productCount?: number;
  };
  vendorCount?: number;
  subcategoryCount?: number;
  index?: number;
  className?: string;
}
```

### Category Identity

The `id`, `name`, and `slug` fields are required. Together they provide a stable identity, display label, and URL-friendly identifier for the card.

### Category Description And Icons

- `description` is optional because a category may not have descriptive copy.
- `icon_url` is an optional singular icon source.
- `iconUrls` is required and supports a collection of icon sources, such as a card's icon strip or fallback set.

The distinction between `icon_url` and `iconUrls` is intentional: callers must always provide the array while the singular source may be absent.

### Category And Product Counts

The inline category model supports `subcategory_count`, `categoryCount`, and `productCount`. These values are optional because cards can be rendered before all aggregate data is available, or because a particular endpoint may expose only some counts.

The top-level `vendorCount` and `subcategoryCount` fields provide card-level aggregates independently of the inline category object. A consumer should establish one display precedence when both an inline and top-level count are available rather than silently presenting conflicting values.

### Presentation Metadata

- `index` is an optional positional value for ordering, staggered presentation, or analytics context.
- `className` allows a presentation caller to add styling without changing the category model.

## Real Category Card Props

`RealCategoryCardProps` is optimized for cards that work with a `RealCategory`-shaped record and progressively loaded related data.

```typescript
interface RealCategoryCardProps {
  category: {
    id: string;
    name: string;
    slug: string;
    description?: string;
    icon_url?: string;
  };
  vendorCount?: number;
  subcategoryCount?: number;
  vendors?: Vendor[];
  isLoading?: boolean;
  vendorLimit?: number;
  isLoadingVendorCount?: boolean;
  isLoadingSubcategoryCount?: boolean;
  className?: string;
}
```

### Related Vendors

`vendors` is optional and contains `Vendor` records used by a card, typically for a vendor icon strip or related-vendor preview. The card does not require vendors to be present in order to render its category identity.

`vendorLimit` communicates the intended fetch or display limit for vendors. The source documentation identifies `CATEGORIES_CART_SKELETON_VENDORS` as the default used by the loading card. The interface itself does not assign that default; the owning component or data layer must apply it.

### Loading States

The contract separates general and count-specific loading:

- `isLoading` indicates that the card's primary data is loading.
- `isLoadingVendorCount` indicates that the vendor aggregate is loading.
- `isLoadingSubcategoryCount` indicates that the subcategory aggregate is loading.

These flags allow a card to preserve already available category content while showing a targeted loading treatment for a related count. They are independent optional booleans, so consumers should define their own default behavior for `undefined`.

## Category Data

`CategoryData` models the state returned by a category data layer.

```typescript
interface CategoryData {
  data: RealCategory[];
  isLoading: boolean;
  error: unknown;
  vendors: Vendor[];
  loading: boolean;
}
```

### Collection Fields

- `data` is always an array of `RealCategory` records. An empty array can represent an empty result or a not-yet-populated result; consumers must use the loading flag to distinguish those states.
- `vendors` is always an array of `Vendor` records, giving the consumer a normalized collection shape even when no vendors are available.

### Loading Fields

The type contains both `isLoading` and `loading`. This preserves the data-layer contract as published, but it means consumers must know which field their specific producer updates. They should not assume the fields are interchangeable without checking the producing hook or adapter.

### Error Boundary

`error` is typed as `unknown` deliberately. The data layer may receive errors from different transports or libraries. Display code should narrow the value before reading properties or converting it into user-facing copy.

## Dependencies And Data Flow

The module imports two domain types:

- `RealCategory` from `./categories`
- `Vendor` from `./vendor`

These imports are type-only, so they provide compile-time relationships without introducing runtime module dependencies.

```mermaid
flowchart TD
    CategoryTypes["Types Category"] --> CategoryRecord["RealCategory"]
    CategoryTypes --> VendorRecord["Vendor"]
    CategoryRecord --> CategoryCollection["CategoryData.data"]
    VendorRecord --> VendorCollection["CategoryData.vendors"]
    CategoryRecord --> RealCard["RealCategoryCardProps.category"]
    VendorRecord --> RealCardVendors["RealCategoryCardProps.vendors"]
```

A typical data-to-card flow is:

```mermaid
sequenceDiagram
    participant Source as Category Data Layer
    participant State as CategoryData State
    participant Card as Category Card
    Source->>State: Populate RealCategory records
    Source->>State: Populate Vendor records and loading flags
    State->>Card: Supply category identity and optional aggregates
    Card->>Card: Render available content
    Card->>Card: Show targeted loading state when a flag is true
```

## Contract Selection Guidance

Use `CategoryCardProps` when the card needs a compact, presentation-oriented model, especially when it requires multiple icon URLs or aggregate values already shaped for display.

Use `RealCategoryCardProps` when the card is coupled to real category records and may display related vendors or independently loading counts.

Use `CategoryData` at the collection boundary when a hook, adapter, or page needs to carry categories, vendors, loading state, and an error together.

Avoid passing `CategoryData` directly to a card. Map collection state into one of the card contracts so that the card remains concerned with presentation rather than transport errors or collection-level loading behavior.

## Invariants And Edge Cases

- Category identity fields are required in both card contracts; callers should not create a card without `id`, `name`, or `slug`.
- Icon data is asymmetric: `CategoryCardProps` requires `iconUrls`, while `RealCategoryCardProps` exposes only optional `icon_url`.
- Counts are optional and can be loaded independently from the category identity.
- Vendor data is optional on `RealCategoryCardProps` but normalized to an array on `CategoryData`.
- `CategoryData.error` must be narrowed before use.
- `CategoryData.data` and `CategoryData.vendors` should remain arrays, including for empty, loading, and recovered states.
- The module does not define count precedence, loading skeleton rendering, error copy, fetch limits, or retry behavior. Those policies belong to the consuming data and presentation layers.

## Maintenance Considerations

When changing these interfaces, check every producer and consumer in the package and application layers. In particular:

1. Preserve the required-versus-optional distinction for identity, icon, count, and related-record fields.
2. Keep `RealCategory` and `Vendor` imports type-only unless runtime behavior is intentionally introduced.
3. Treat changes to `CategoryData` loading fields as compatibility-sensitive because both `isLoading` and `loading` are public contract members.
4. Narrow `unknown` errors at the display boundary rather than weakening the type to an assumed error shape.
5. Update the published frontend-core artifact before relying on a changed contract in an application.

## Summary

Types Category is a small but important contract module. It separates compact card view models from real category and vendor records, supports progressive loading of related counts, and packages category collection state for page-level consumers. Its value is consistency: category presentation and data layers can evolve independently while sharing explicit TypeScript boundaries.

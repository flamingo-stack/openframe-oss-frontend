# Category Types

The Category Types module defines the TypeScript contracts used to render category cards and to represent category data returned by the category fetch layer. It belongs to the `@flamingo-stack/openframe-frontend-core` artifact supplied by OpenFrame OSS Library and is consumed by applications in this repository, including the web application.

The module is intentionally presentation-oriented. It separates the compact category-card shape from the richer category collection state used by a page or data hook, while reusing vendor and category types from neighboring type modules.

## Module Responsibilities

The Category Types module provides four related contracts:

- `CategoryCartVendor` — a compact vendor shape for the vendor strip shown inside a category card.
- `CategoryCardProps` — props for a category card that can display icon data and aggregate counts.
- `RealCategoryCardProps` — props for a category card backed by real category data, optional vendor rows, and independent loading states.
- `CategoryData` — the state envelope returned by a category data-loading layer.

The module does not fetch data, transform records, render UI, or decide how errors are displayed. Those responsibilities remain with the host application and the components or hooks that consume these contracts.

## Source And Ownership

The definitions are implemented in the OpenFrame OSS Library rather than directly in this repository:

- Source file: [`category.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/category.ts)
- Published artifact: `@flamingo-stack/openframe-frontend-core`
- Consuming application area: `apps/web`

The module is part of the `openframe-frontend-core-types` family in the module tree. It sits beside the broader category contracts and the vendor contracts that supply `RealCategory` and `Vendor`.

## Architectural Position

Category Types is a boundary layer between category data sources and category-card presentation. The boundary keeps UI-facing props stable while allowing the data layer to carry richer records and loading state.

```mermaid
flowchart LR
    Source["Category Data Source"] --> Loader["Category Fetch Layer"]
    Loader --> State["CategoryData"]
    State --> RealCard["RealCategoryCardProps"]
    Input["Category Card Input"] --> CompactCard["CategoryCardProps"]
    VendorSource["Vendor Records"] --> VendorShape["CategoryCartVendor"]
    VendorShape --> RealCard
    RealCard --> UI["Category Card UI"]
    CompactCard --> UI
```

### Dependency Relationships

The module uses type-only dependencies. These imports do not add runtime behavior or runtime bundle edges.

```mermaid
flowchart TD
    CategoryModule["Category Types"] --> RealCategory["RealCategory from Categories Types"]
    CategoryModule --> Vendor["Vendor from Vendor Types"]
    CategoryModule --> VendorMedia["VendorWithMedia from Vendor Media Utilities"]
    CategoryModule --> CardConsumers["Category Card Consumers"]
    CategoryModule --> DataConsumers["Category Data Consumers"]
```

The dependency roles are:

- `RealCategory` supplies the element type for `CategoryData.data`.
- `Vendor` supplies the base `id` and `title` fields selected by `CategoryCartVendor`.
- `VendorWithMedia` supplies the media-related fields required by the vendor strip.
- Category-card consumers use the two card prop interfaces to render compact or data-backed views.

## Core Type Contracts

### CategoryCartVendor

`CategoryCartVendor` is a type alias for the vendor data needed by a category card's vendor strip:

```typescript
type CategoryCartVendor = Pick<Vendor, 'id' | 'title'> & VendorWithMedia;
```

It combines:

- `id` and `title` selected from the shared `Vendor` type.
- The fields defined by `VendorWithMedia`, which provide the vendor's media representation, such as the icon data expected by the card.

The alias deliberately avoids passing an entire vendor record to the card. This reduces the presentation contract to identity, display name, and media information. The source comment also identifies this as the payload read by the card for each vendor and notes that a host can otherwise serialize unnecessarily large vendor rows.

> The source name is `CategoryCartVendor`. Despite the name, it represents a vendor associated with a category card; consumers should preserve the exported spelling when importing it.

### CategoryCardProps

`CategoryCardProps` describes a category card that receives category metadata and optional aggregate counts.

| Property | Type | Optional | Purpose |
| --- | --- | --- | --- |
| `category.id` | `string` | No | Stable category identifier. |
| `category.name` | `string` | No | Human-readable category name. |
| `category.slug` | `string` | No | URL or routing-friendly category key. |
| `category.description` | `string` | Yes | Short category description. |
| `category.icon_url` | `string` | Yes | Singular category icon URL. |
| `category.iconUrls` | `string[]` | No | Category icon URL collection. |
| `category.subcategory_count` | `number` | Yes | Category-provided subcategory count. |
| `category.categoryCount` | `number` | Yes | Optional category aggregate count. |
| `category.productCount` | `number` | Yes | Optional product aggregate count. |
| `vendorCount` | `number` | Yes | Vendor count displayed by the card. |
| `subcategoryCount` | `number` | Yes | Subcategory count displayed by the card. |
| `index` | `number` | Yes | Position supplied by a list renderer. |
| `className` | `string` | Yes | Additional styling class names. |

The nested `category` object is intentionally structural rather than a direct `Category` alias. This lets a card accept the fields it needs while supporting both singular and plural icon representations and optional aggregate values.

### RealCategoryCardProps

`RealCategoryCardProps` describes a category card backed by a `RealCategory`-compatible object. Its category payload is narrower than the shared `RealCategory` type and is tailored to card rendering.

| Property | Type | Optional | Purpose |
| --- | --- | --- | --- |
| `category.id` | `string` | No | Stable category identifier. |
| `category.name` | `string` | No | Human-readable category name. |
| `category.slug` | `string` | No | URL or routing-friendly category key. |
| `category.description` | `string` | Yes | Short category description. |
| `category.icon_url` | `string` | Yes | Category icon URL. |
| `vendorCount` | `number` | Yes | Vendor count for the category. |
| `subcategoryCount` | `number` | Yes | Subcategory count for the category. |
| `vendors` | `CategoryCartVendor[]` | Yes | Vendor strip rows rendered in the card. |
| `isLoading` | `boolean` | Yes | Overall card loading state. |
| `vendorLimit` | `number` | Yes | Maximum vendor rows supplied for the strip. |
| `isLoadingVendorCount` | `boolean` | Yes | Loading state for the vendor count. |
| `isLoadingSubcategoryCount` | `boolean` | Yes | Loading state for the subcategory count. |
| `className` | `string` | Yes | Additional styling class names. |

`vendorLimit` is a rendering contract, not a fetch implementation. The host may use it to limit the vendor rows passed to the card, while the card can use the same value to determine how many loading placeholders or vendor slots to draw. The source documents `CATEGORIES_CART_SKELETON_VENDORS` as the default used by the loading card, but that constant is not declared in this module.

The separate count-loading flags allow the card to show partial data. For example, vendor rows may be available while the vendor count is still loading, or the category itself may be ready while the subcategory count remains pending.

### CategoryData

`CategoryData` is the state envelope for category retrieval and related vendor data.

| Property | Type | Optional | Purpose |
| --- | --- | --- | --- |
| `data` | `RealCategory[]` | No | Categories returned by the data source. |
| `isLoading` | `boolean` | No | Whether the category request or initial load is active. |
| `error` | `unknown` | No | The error thrown by the fetch layer, if any. |
| `vendors` | `Vendor[]` | No | Vendor records available to category consumers. |
| `loading` | `boolean` | No | Loading state for the related vendor operation or aggregate data path. |

The two loading flags are intentionally distinct:

- `isLoading` describes the category data path.
- `loading` describes the additional vendor or related loading path represented by the host data layer.

The `error` field remains `unknown` so the fetch layer can preserve the original thrown value. Display code is expected to narrow it before reading properties or producing user-facing text, as indicated by the source comment.

## Data Flow

A typical data flow uses `CategoryData` as the collection-level state and `RealCategoryCardProps` as the card-level projection.

```mermaid
sequenceDiagram
    participant Host as Category Host
    participant Fetch as Fetch Layer
    participant State as Category Data State
    participant Card as Category Card
    Host->>Fetch: Request categories and related vendors
    Fetch-->>State: Set data, vendors, and loading flags
    State-->>Host: Expose CategoryData
    Host->>Card: Project category counts and vendor rows
    Card-->>Host: Render loading, data, or error-aware state
```

The module's type contracts do not prescribe whether the fetch layer uses REST, GraphQL, local fixtures, or another transport. They only describe the state and props crossing the boundary.

## Rendering State Model

The card contracts support several presentation states without requiring separate interfaces:

```mermaid
stateDiagram-v2
    [*] --> Loading
    Loading --> Partial: "Category metadata available"
    Loading --> Ready: "All required values available"
    Partial --> Ready: "Counts or vendors resolved"
    Partial --> Loading: "Additional request restarted"
    Ready --> Partial: "Related count refresh started"
```

The states map to the fields as follows:

- **Loading:** `isLoading` is true, optionally with `vendorLimit` controlling vendor placeholders.
- **Partial:** category information is available, but `isLoadingVendorCount` or `isLoadingSubcategoryCount` remains true.
- **Ready:** category metadata, counts, and any vendor rows needed by the view are available.
- **Error-aware:** `CategoryData.error` contains the original failure and must be narrowed by the host before display.

## Usage Pattern

A host component can project collection state into card props without coupling the card to the fetch implementation:

```typescript
function toCardProps(
  category: RealCategory,
  categoryData: CategoryData,
): RealCategoryCardProps {
  return {
    category: {
      id: category.id,
      name: category.name,
      slug: category.slug,
      description: category.description,
      icon_url: category.icon_url,
    },
    vendors: categoryData.vendors.slice(0, 6).map((vendor) => ({
      id: vendor.id,
      title: vendor.title,
      // Add the fields required by VendorWithMedia here.
    })),
    isLoading: categoryData.isLoading,
    isLoadingVendorCount: categoryData.loading,
  };
}
```

The example illustrates the projection boundary only. A concrete host must provide every required field from `VendorWithMedia`; the Category Types module does not define how vendor media is obtained.

## Design Considerations

### Compact Payloads

`CategoryCartVendor` avoids exposing complete vendor records to a card. This is useful when a page renders many category cards because the card needs only a vendor identity, title, and media representation.

### Independent Loading Indicators

`RealCategoryCardProps` separates overall loading from count-specific loading. Consumers can preserve already-rendered category information while showing a targeted placeholder for a pending aggregate value.

### Flexible Category Inputs

The two card interfaces use nested structural objects rather than forcing every consumer to provide a full shared category record. This supports category data from different host surfaces while keeping the required card fields explicit.

### Explicit Collection State

`CategoryData` groups category records, vendor records, loading flags, and the untyped fetch error into one transport-neutral state object. It is suitable for hooks or services that coordinate multiple category-related requests.

## Implementation Guidance

- Use `CategoryCardProps` when a card receives precomputed category metadata and aggregate values.
- Use `RealCategoryCardProps` when the card displays vendor rows or needs independent loading flags.
- Use `CategoryCartVendor` instead of passing full `Vendor` objects to a category card whenever only card-visible vendor fields are needed.
- Narrow `CategoryData.error` at the point where an error is logged or displayed.
- Keep category count derivation in the host data layer or a dedicated utility; these types do not compute counts.
- Treat `vendorLimit` as a presentation and payload-size control, not as proof that the complete vendor collection has been loaded.
- Preserve the distinction between `isLoading` and `loading` when wiring asynchronous category and vendor operations.

## Module Boundaries

The Category Types module defines contracts only. The following concerns are outside its boundary:

- Fetching categories or vendors.
- Mapping API responses into `RealCategory` or `Vendor`.
- Resolving category routes from `slug`.
- Selecting icons or applying fallback media.
- Calculating vendor and subcategory counts.
- Rendering skeletons, cards, or error messages.
- Choosing the default vendor skeleton limit.

Keeping these concerns outside the type module allows the same contracts to be used by different web surfaces and data sources without introducing runtime dependencies.

## Summary

Category Types is a small but important presentation contract layer in OpenFrame OSS Frontend. It defines compact vendor-card data, two category-card prop shapes, and a collection-level category state envelope. Its design emphasizes payload minimization, explicit optional fields, and independent loading states while reusing shared category, vendor, and vendor-media contracts from OpenFrame OSS Library.

# Vendor Types

The Vendor Types module defines the TypeScript contracts used to represent vendors, vendor metadata, pricing, classifications, media, feature support, and comparison data. It is supplied by the OpenFrame OSS Library and consumed by applications in OpenFrame OSS Frontend through the `@flamingo-stack/openframe-frontend-core` package.

The module is a type-only integration boundary. It does not fetch data, transform records, render UI, or persist state. Instead, it gives vendor-oriented UI, stack-building, search, and comparison flows a shared vocabulary for normalized records and display-ready projections.

The canonical implementation is [`vendor.ts` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/vendor.ts). In this repository, the library dependency is pinned to the `@flamingo-stack/openframe-frontend-core` package version `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

## Module Role

Vendor Types covers four related concerns:

1. **Vendor identity and normalized relations** — `Vendor`, `VendorSearchResult`, `VendorSubcategory`, `VendorMedia`, `VendorPricing`, `VendorGithub`, and `VendorClassification`.
2. **Commercial and qualitative metadata** — `VendorProsCons`, `ProsConsItem`, and the vendor scoring fields on `Vendor`.
3. **Feature capability records** — `SubcategoryFeature`, `VendorFeatureValue`, `EnhancedVendorFeature`, and `DetailedVendorFeature`.
4. **Comparison projections** — `RelatedVendorFeature`, `RelatedFeature`, `CategoryWithFeatures`, `SubcategoryWithFeatures`, `FeatureWithVendors`, and `VendorFeatureData`.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend"] -->|"imports type contracts"| Package["OpenFrame Frontend Core Package"]
    Package -->|"exports"| VendorModule["Vendor Types Module"]
    VendorModule --> Identity["Vendor Identity"]
    VendorModule --> Metadata["Vendor Metadata"]
    VendorModule --> Features["Feature Capability Types"]
    VendorModule --> Comparison["Comparison Projections"]
```

## Architecture Overview

The module separates a vendor's canonical identity from optional relations and from feature-comparison views. This allows callers to select an appropriately sized contract for a page or operation:

- Use `VendorSearchResult` for compact search and related-vendor lists.
- Use `Vendor` when a caller needs the normalized vendor record and its associated metadata.
- Use `VendorFeatureValue` when working with a feature value tied to a vendor and subcategory.
- Use `DetailedVendorFeature` or `EnhancedVendorFeature` when rendering a flattened feature row.
- Use the category and feature index types when rendering a feature matrix across vendors.

```mermaid
flowchart TD
    Search["Vendor Search"] --> Result["VendorSearchResult"]
    Result --> Vendor["Vendor"]
    Vendor --> Relations["Normalized Relations"]
    Relations --> Media["VendorMedia"]
    Relations --> Pricing["VendorPricing"]
    Relations --> Github["VendorGithub"]
    Relations --> Classification["VendorClassification"]
    Vendor --> FeatureValues["VendorFeatureValue"]
    FeatureValues --> Feature["SubcategoryFeature"]
    Feature --> Flat["EnhancedVendorFeature"]
    Flat --> Detailed["DetailedVendorFeature"]
    Detailed --> Matrix["CategoryWithFeatures"]
```

## Core Vendor Contracts

### `Vendor`

`Vendor` is the complete normalized vendor record. Its required fields identify the vendor and track lifecycle metadata:

- `id`, `title`, and `slug` identify the record.
- `description` and `about` provide nullable descriptive content.
- `openmsp_impact_score` and `openmsp_score` provide nullable numeric scores.
- `created_at`, `updated_at`, and `last_updated` record temporal metadata.
- `created_by` and `updated_by` identify the actors responsible for changes and may be null.

Its relation fields model the associated normalized data:

- `vendor_subcategories` is an optional or nullable list of subcategory links. Each link contains a `subcategory_id` and may include a nullable `VendorSubcategory`.
- `vendor_media` is a required array of `VendorMedia` records.
- `vendor_pricing` is an optional array of `VendorPricing` records.
- `vendor_github` is an optional or nullable `VendorGithub` record.
- `vendor_classification` is an optional array of `VendorClassification` records.

The optional `selection_source` field is a client-side annotation. It is either `ai` or `manual`, and indicates how a vendor was selected in stack-building flows. The source comment explicitly states that this value is propagated for UI badges rather than stored in the core vendors table.

`VendorForComparison` is an alias of `Vendor`. It preserves compatibility for code that uses the older comparison-oriented name without creating a second schema.

### `VendorSearchResult`

`VendorSearchResult` is a compact vendor projection with `id`, `title`, `slug`, nullable `description`, and optional `vendor_media`. It is appropriate when a caller needs enough information to label or link a vendor without loading the full normalized record.

### Vendor Metadata Records

| Type | Purpose | Important Fields |
| --- | --- | --- |
| `VendorMedia` | Represents a vendor logo, image, or video | `media_type`, `media_url` |
| `VendorPricing` | Stores a pricing entry | `id`, `vendor_id`, nullable `model`, nullable `price`, timestamps |
| `VendorGithub` | Stores GitHub-derived signals | nullable stars, forks, commits, license, last commit, and score, plus timestamps |
| `VendorClassification` | Associates a vendor with a classification | `vendor_id`, `classification`, timestamps |
| `VendorSubcategory` | Identifies a vendor subcategory and its optional category | `id`, `name`, `slug`, optional `vendor_category` |

`VendorClassification.classification` uses `VendorClassificationValue` imported from the library's vendor-classification utility. The vendor type therefore centralizes the record shape while reusing the classification vocabulary defined by that utility.

## Pros And Cons Contracts

`ProsConsItem` represents one qualitative observation with a numeric `id` and a `description`. `VendorProsCons` groups two arrays of these items:

- `pros` contains positive observations.
- `cons` contains limitations or trade-offs.

These types intentionally do not prescribe ordering, severity, or scoring. Those presentation decisions remain with the consuming feature.

## Feature Model

The feature model has three levels:

1. A feature definition belongs to a subcategory.
2. A vendor receives a value for that feature.
3. Consumers can flatten or aggregate those records for display and comparison.

### Feature Definitions

`SubcategoryFeature` defines the feature itself:

- `id` identifies the feature.
- `subcategory_id` associates it with a subcategory.
- `name` and nullable `description` provide display content.
- `importance` is one of `Critical`, `Important`, or `Nice-to-have`.
- `display_order` controls presentation order.

### Vendor Feature Values

`VendorFeatureValue` associates a vendor with a feature context. It contains `id`, `vendor_id`, `subcategory_id`, and a boolean `feature_value`. The optional `feature` property can carry the related `SubcategoryFeature` definition.

The value also supports display-oriented information:

- `display_value` can show a human-readable value instead of only a boolean.
- `notes` can provide additional context.

### Flattened Feature Records

`EnhancedVendorFeature` is a display-ready shape that combines feature metadata and the vendor's result. It uses a numeric-or-null `subcategory_id`, retains the importance and ordering fields, and includes `feature_value`, `display_value`, and `notes`.

`DetailedVendorFeature` is another flattened shape with explicit category and subcategory context. Unlike `EnhancedVendorFeature`, its identifiers are numeric for the feature, vendor, subcategory, and category, and it uses camelCase field names such as `featureId`, `vendorId`, `displayValue`, `displayOrder`, `subcategoryName`, and `categoryName`. This makes it suitable for a detailed row or API projection where the hierarchy is already joined.

```mermaid
sequenceDiagram
    participant Source as "Vendor Data Source"
    participant Model as "Feature Model"
    participant View as "Feature View"
    participant Compare as "Comparison View"
    Source->>Model: "Load subcategory feature"
    Source->>Model: "Load vendor feature value"
    Model->>View: "Combine metadata and value"
    View->>Compare: "Provide flattened feature"
    Compare->>Compare: "Classify advantage, disadvantage, or neutral"
```

## Comparison Contracts

### `RelatedVendorFeature`

`RelatedVendorFeature` explains how one feature relates to a current vendor and alternative vendors. It includes:

- Feature identity and descriptive metadata.
- `currentVendorHasFeature`, indicating whether the current vendor supports it.
- `vendorsWithFeature` and `vendorsWithoutFeature`, both arrays of `VendorSearchResult`.
- `comparisonType`, restricted to `advantage`, `disadvantage`, or `neutral`.
- An optional `displayValue` for the current comparison context.

The type supports comparison reasoning without embedding a ranking algorithm. A consumer or service is responsible for determining the comparison classification.

### `RelatedFeature`

`RelatedFeature` describes a feature surfaced from other vendors. It includes the feature's identity, name, nullable description, importance, the relevant vendors, and optional display and notes fields. Unlike `RelatedVendorFeature`, it does not state whether a single current vendor has the feature.

### Feature Matrix Indexes

The following types form a nested lookup structure for feature comparison:

- `CategoryWithFeatures` maps numeric category IDs to category records.
- Each category maps numeric subcategory IDs to `SubcategoryWithFeatures`.
- Each subcategory maps string feature IDs to `FeatureWithVendors`.
- Each feature maps numeric vendor IDs to `VendorFeatureData`.
- `VendorFeatureData` stores the boolean support value, optional display value, and optional notes.

```mermaid
flowchart TD
    Categories["CategoryWithFeatures"] --> Subcategories["SubcategoryWithFeatures"]
    Subcategories --> Features["FeatureWithVendors"]
    Features --> Vendors["VendorFeatureData"]
    Vendors --> Support["feature_value"]
    Vendors --> Display["display_value"]
    Vendors --> Notes["notes"]
```

This index is optimized for matrix-style rendering: a caller can find a category, descend to a subcategory, locate a feature, and then look up each vendor's support data by ID.

## Data Flow

A typical vendor comparison flow can be understood as follows:

1. A search or list operation returns compact `VendorSearchResult` records.
2. A selected result is expanded into a `Vendor` record with normalized relations.
3. Feature definitions are represented by `SubcategoryFeature`.
4. Vendor-specific support is represented by `VendorFeatureValue` or `VendorFeatureData`.
5. A UI-facing adapter may produce `EnhancedVendorFeature` or `DetailedVendorFeature` rows.
6. A comparison surface may produce `RelatedVendorFeature`, `RelatedFeature`, or a nested category feature matrix.

```mermaid
flowchart LR
    Query["Search Or Selection"] --> Compact["VendorSearchResult"]
    Compact --> Full["Vendor"]
    Full --> Definition["SubcategoryFeature"]
    Definition --> Value["VendorFeatureValue"]
    Value --> Row["EnhancedVendorFeature"]
    Row --> Comparison["RelatedVendorFeature"]
    Comparison --> Matrix["Category Feature Matrix"]
```

## Type Conventions

- **Nullable versus optional:** A nullable field is present in the contract but may contain `null`; an optional field may be absent. Several relation fields intentionally use both forms to model incomplete or selectively loaded data.
- **Normalized versus display-ready shapes:** `Vendor` and `VendorFeatureValue` retain normalized relationships, while `EnhancedVendorFeature` and `DetailedVendorFeature` flatten data for presentation.
- **Identifier types:** Vendor, category, and subcategory IDs are generally numeric, while feature IDs are strings in feature-definition and matrix types. `DetailedVendorFeature` is a joined projection that uses numeric IDs for its hierarchy.
- **Database naming versus UI naming:** Normalized records use snake_case fields such as `vendor_id` and `display_value`. The detailed projection uses camelCase fields such as `vendorId` and `displayValue`. Consumers should not assume these shapes are interchangeable.
- **Restricted vocabularies:** Feature importance and selection source are string unions. Classification is delegated to the shared `VendorClassificationValue` type.

## Operational Guidance

When adding a vendor-facing feature:

1. Use `VendorSearchResult` for lightweight lists and related-vendor cards.
2. Use `Vendor` only when the caller needs full vendor metadata or normalized relations.
3. Keep feature definitions in `SubcategoryFeature` and vendor-specific outcomes in `VendorFeatureValue`.
4. Choose `EnhancedVendorFeature` for a general flattened row and `DetailedVendorFeature` when category and subcategory names are already part of the result.
5. Use `RelatedVendorFeature` when the UI must explain a comparison against a current vendor.
6. Preserve the distinction between `null` and an omitted optional relation when adapting API responses.
7. Treat `selection_source` as presentation metadata rather than persistent vendor data.

## Boundaries And Non-Responsibilities

Vendor Types does not define:

- API clients or request methods.
- Search, sorting, or ranking behavior.
- Feature comparison algorithms.
- React components, hooks, or state stores.
- Validation or persistence logic.
- Media URL authorization or rendering behavior.

Those responsibilities belong to the consuming application or to other library modules. Vendor Types should remain a stable contract layer that can be imported without introducing runtime behavior.

## Source And Version Context

The implementation documented here comes from the OpenFrame OSS Library rather than a local application source file. The source file is pinned in the documentation pipeline at commit `cd31c6ba7e8df90494b24b217e489cac942e3e3d`. OpenFrame OSS Frontend consumes the exported contracts through `@flamingo-stack/openframe-frontend-core`; changes to these interfaces should therefore be evaluated as library contract changes and checked against all consumers before release.

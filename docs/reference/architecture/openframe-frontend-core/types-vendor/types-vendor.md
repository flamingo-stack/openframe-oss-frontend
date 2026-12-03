# Types Vendor

The Types Vendor module defines the shared TypeScript contracts for vendor records, vendor metadata, feature support, comparison views, and category hierarchies. It is provided by the `@flamingo-stack/openframe-frontend-core` library and consumed by the OpenFrame OSS Frontend application through the normalized vendor model and its related feature structures.

Source implementation: [`vendor.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/vendor.ts) in the OpenFrame OSS Library.

## Purpose And Scope

Types Vendor is a data-contract module rather than a runtime service. It standardizes the shape of information used by vendor directories, vendor detail pages, comparison experiences, stack-building flows, feature matrices, and vendor search results.

The module covers five related areas:

- **Vendor identity and presentation:** IDs, titles, slugs, descriptions, scores, media, and audit timestamps.
- **Vendor metadata:** pricing, GitHub statistics, classifications, and optional selection provenance.
- **Feature definitions:** feature names, descriptions, importance, ordering, and vendor-specific values.
- **Comparison models:** related features and the vendors that do or do not provide them.
- **Hierarchy models:** categories, subcategories, and feature maps keyed for efficient lookup.

## Architecture Overview

The module separates normalized vendor data from presentation-oriented comparison data. A `Vendor` contains the canonical record and optional relationships. Feature-specific types then project that record into forms optimized for detail views, comparisons, and matrix rendering.

```mermaid
flowchart TD
    VendorRecord["Vendor record"] --> VendorMetadata["Pricing, GitHub, and classification"]
    VendorRecord --> VendorRelations["Media and subcategory relations"]
    VendorRelations --> FeatureValues["Vendor feature values"]
    FeatureDefinitions["Feature definitions"] --> FeatureValues
    FeatureValues --> DisplayFeatures["Enhanced and detailed feature views"]
    DisplayFeatures --> Comparisons["Related vendor feature comparisons"]
    CategoryTree["Category and subcategory hierarchy"] --> FeatureMatrix["Feature matrix keyed by vendor"]
    FeatureValues --> FeatureMatrix
```

## Type Families

### Core Vendor Records

`Vendor` is the primary normalized entity. It contains required identity and audit fields, optional descriptive content, scoring values, and related records.

| Type | Role |
| --- | --- |
| `Vendor` | Complete normalized vendor record used throughout the application. |
| `VendorSearchResult` | Lightweight vendor representation for search, comparison, and related-vendor lists. |
| `VendorSubcategory` | Vendor-to-subcategory reference with an optional category summary. |
| `VendorForComparison` | Backward-compatible alias for `Vendor`. |

A vendor has the following important characteristics:

- `id`, `title`, and `slug` identify the record.
- `description` and `about` provide nullable descriptive content.
- `openmsp_impact_score` and `openmsp_score` are nullable numeric assessments.
- `created_at`, `updated_at`, and `last_updated` preserve lifecycle information.
- `created_by` and `updated_by` identify authorship when available.
- `vendor_media` is a required array, while pricing, GitHub data, classifications, and subcategory relations are optional.
- `selection_source` is client-side provenance and can be either `ai` or `manual`; it is not persisted in the core vendor table.

```mermaid
classDiagram
    class Vendor {
        +number id
        +string title
        +string slug
        +string description
        +string about
        +number openmsp_score
        +VendorMedia[] vendor_media
        +VendorPricing[] vendor_pricing
        +VendorGithub vendor_github
        +VendorClassification[] vendor_classification
        +selection_source ai_or_manual
    }
    class VendorMedia {
        +media_type logo_or_image_or_video
        +string media_url
    }
    class VendorPricing {
        +number id
        +number vendor_id
        +string model
        +string price
    }
    class VendorGithub {
        +number github_stars
        +number github_forks
        +number github_commits
        +string github_license
        +number github_score
    }
    class VendorClassification {
        +number id
        +VendorClassificationValue classification
    }
    class VendorSubcategory {
        +number id
        +string name
        +string slug
    }
    Vendor "1" --> "0..*" VendorMedia
    Vendor "1" --> "0..*" VendorPricing
    Vendor "1" --> "0..1" VendorGithub
    Vendor "1" --> "0..*" VendorClassification
    Vendor "1" --> "0..*" VendorSubcategory
```

### Media And Pricing Metadata

`VendorMedia` represents one media asset and constrains `media_type` to `logo`, `image`, or `video`. The model intentionally stores a URL rather than embedding rendering behavior, allowing consuming components to choose the appropriate image, video, or fallback presentation.

`VendorPricing` stores one pricing record for a vendor. `model` and `price` are nullable strings because pricing may be unavailable, qualitative, tiered, or formatted for display rather than calculated as a numeric amount.

### GitHub Metadata

`VendorGithub` captures repository-oriented signals associated with a vendor:

- `github_stars`, `github_forks`, and `github_commits` measure repository activity.
- `github_license` records the detected license.
- `github_last_commit` records the latest known commit timestamp or value.
- `github_score` provides an optional aggregate score.
- `created_at` and `updated_at` identify metadata freshness.

All GitHub metrics are nullable so that vendors without a public or connected repository remain representable.

### Classification Metadata

`VendorClassification` associates a vendor with a `VendorClassificationValue` imported from the vendor-classification utility layer. The type preserves the normalized relationship through `vendor_id` and includes creation and update timestamps.

The classification value itself is deliberately not redefined in this module. This keeps classification vocabulary and vendor entity shape separate, while allowing classification utilities and presentation components to evolve independently.

## Feature Modeling

The feature types describe whether a vendor supports a capability and how that capability should be displayed.

### Feature Definitions And Values

`SubcategoryFeature` defines a capability under a subcategory. It includes:

- A string `id`.
- The owning `subcategory_id`.
- A display `name` and nullable `description`.
- An `importance` level of `Critical`, `Important`, or `Nice-to-have`.
- A numeric `display_order`.

`VendorFeatureValue` connects a vendor to a feature. It stores the boolean `feature_value`, optional human-readable `display_value`, optional `notes`, and an optional embedded `feature` definition.

`VendorFeatureData` is the compact value-only form used inside keyed feature matrices. It omits the feature identity because the surrounding `FeatureWithVendors` object already supplies it.

### Display And Detail Projections

`EnhancedVendorFeature` is a presentation-ready, flattened feature value. It combines feature metadata and vendor-specific state while using nullable `subcategory_id` to support views where the parent relationship is not available.

`DetailedVendorFeature` is a fully expanded detail model. It uses camelCase property names and includes both category and subcategory identifiers and names. This makes it suitable for detail panels, administrative views, or API responses that need the complete breadcrumb context without traversing nested objects.

```mermaid
flowchart LR
    Definition["SubcategoryFeature"] --> Value["VendorFeatureValue"]
    Vendor["Vendor"] --> Value
    Value --> Enhanced["EnhancedVendorFeature"]
    Value --> Detailed["DetailedVendorFeature"]
    Definition --> Enhanced
    Definition --> Detailed
```

## Comparison Models

`RelatedVendorFeature` explains how one feature compares across vendors. It records:

- The feature identity and descriptive metadata.
- Whether the current vendor has the feature.
- Vendors that have the feature in `vendorsWithFeature`.
- Vendors that do not have it in `vendorsWithoutFeature`.
- A `comparisonType` of `advantage`, `disadvantage`, or `neutral`.
- An optional display value.

`RelatedFeature` represents a feature surfaced from other vendors. It includes the feature definition, the relevant vendors, and optional display notes. Together, these types support comparison narratives without requiring consumers to reconstruct relationships from the normalized vendor record.

`VendorProsCons` groups qualitative evaluation into `pros` and `cons`. Each entry is a `ProsConsItem` with a numeric ID and description.

```mermaid
sequenceDiagram
    participant View as Comparison view
    participant Data as Vendor data
    participant Feature as Feature model
    View->>Data: Load current vendor
    View->>Feature: Load feature values
    Feature-->>View: Return current vendor capability
    Feature-->>View: Return vendors with capability
    Feature-->>View: Return vendors without capability
    View->>View: Classify advantage, disadvantage, or neutral
    View-->>View: Render comparison result
```

## Category And Feature Matrix Models

The matrix model is optimized for lookup rather than sequential traversal.

`CategoryWithFeatures` is an object keyed by numeric category ID. Each category contains its ID, name, and a `subcategories` object keyed by numeric subcategory ID.

`SubcategoryWithFeatures` contains a subcategory ID, name, and a `features` object keyed by feature ID.

`FeatureWithVendors` contains feature metadata and a `vendors` object keyed by numeric vendor ID. Each entry is a `VendorFeatureData` value.

This structure supports direct access such as category → subcategory → feature → vendor without repeatedly scanning arrays. It is particularly suitable for comparison tables and feature coverage grids.

```mermaid
erDiagram
    CATEGORY ||--o{ SUBCATEGORY : contains
    SUBCATEGORY ||--o{ FEATURE : defines
    FEATURE ||--o{ VENDOR_FEATURE : evaluates
    VENDOR ||--o{ VENDOR_FEATURE : supports
    CATEGORY {
        number id
        string name
    }
    SUBCATEGORY {
        number id
        string name
    }
    FEATURE {
        string id
        string name
        string importance
    }
    VENDOR {
        number id
        string title
        string slug
    }
    VENDOR_FEATURE {
        boolean feature_value
        string display_value
        string notes
    }
```

## Data Flow Through The Frontend

The module is consumed as a shared contract across data retrieval, normalization, and presentation layers. It does not perform fetching or persistence itself.

1. A data source returns vendor, category, subcategory, media, pricing, or feature records.
2. Consumers map those records to the types in this module.
3. Vendor detail views use `Vendor` and its optional relations.
4. Search and related-content surfaces use `VendorSearchResult`.
5. Comparison views use `EnhancedVendorFeature`, `DetailedVendorFeature`, `RelatedVendorFeature`, and `RelatedFeature`.
6. Matrix views group values through `CategoryWithFeatures`, `SubcategoryWithFeatures`, and `FeatureWithVendors`.
7. UI components render media, classifications, scores, selection badges, and feature importance without changing the underlying contracts.

```mermaid
flowchart TD
    Source["API or persisted data"] --> Normalize["Normalize vendor and feature records"]
    Normalize --> VendorView["Vendor detail view"]
    Normalize --> SearchView["Search and related-vendor view"]
    Normalize --> CompareView["Comparison view"]
    Normalize --> MatrixView["Category feature matrix"]
    VendorView --> Media["Media and metadata presentation"]
    CompareView --> ProsCons["Pros and cons"]
    MatrixView --> Importance["Importance and coverage display"]
```

## Nullability And Optional Relationships

The contracts distinguish between unavailable values and absent relationships:

- Nullable scalar fields such as `description`, scores, pricing fields, and GitHub metrics represent known records with unavailable data.
- Optional relation properties such as `vendor_pricing`, `vendor_github`, and `vendor_classification` allow lightweight payloads to omit expensive or unrelated data.
- `vendor_media` is required on `Vendor`, but it may be an empty array when no media is available.
- `vendor_subcategories` can be `null` or omitted, reflecting whether the relationship was loaded.
- Optional nested objects such as `VendorSubcategory.vendor_category` may be `null` when category context was not joined.

Consumers should preserve these distinctions instead of coercing missing relationships into fabricated defaults.

## Naming And Serialization Conventions

The module reflects multiple backend and frontend serialization conventions:

- Normalized vendor and persistence-oriented models use snake_case fields such as `vendor_media`, `created_at`, and `feature_value`.
- Display-oriented detail models use camelCase fields such as `featureId`, `displayValue`, and `subcategoryName`.
- Feature IDs are strings in feature definition and value models, while category, subcategory, vendor, and relational database IDs are numbers.
- Importance values are a closed union: `Critical`, `Important`, or `Nice-to-have`.

When transforming between these representations, consumers should map fields explicitly and avoid assuming that similarly named properties have identical serialization semantics.

## Usage Example

The following example shows how a consumer can create a lightweight vendor record and inspect a feature value while preserving the module's nullable and optional fields.

```typescript
import type {
  Vendor,
  VendorFeatureValue,
} from '@flamingo-stack/openframe-frontend-core'

const vendor: Vendor = {
  id: 42,
  title: 'Example Vendor',
  slug: 'example-vendor',
  description: 'A vendor used in a comparison catalog.',
  about: null,
  openmsp_impact_score: null,
  openmsp_score: 87,
  created_at: '2025-01-01T00:00:00Z',
  updated_at: '2025-01-02T00:00:00Z',
  last_updated: '2025-01-02T00:00:00Z',
  created_by: null,
  updated_by: null,
  vendor_media: [],
  vendor_pricing: [],
  vendor_github: null,
  vendor_classification: [],
  selection_source: 'manual',
}

const featureValue: VendorFeatureValue = {
  id: 'feature-1',
  vendor_id: vendor.id,
  subcategory_id: 'subcategory-1',
  feature_value: true,
  display_value: 'Included',
  notes: null,
}
```

## Extension Guidelines

When extending Types Vendor:

- Add fields to the narrowest type that owns the data.
- Keep normalized persistence shapes separate from flattened display projections.
- Use nullable fields for unavailable values rather than sentinel strings.
- Preserve the existing importance and comparison unions unless the product vocabulary changes intentionally.
- Keep relation properties optional when callers may legally load a partial vendor payload.
- Add a dedicated type for a new projection instead of overloading `Vendor` with view-specific fields.
- Document client-only metadata explicitly, as `selection_source` does, when a property is not stored in the canonical vendor table.

## Operational Considerations

Types Vendor has no runtime initialization, configuration, network endpoint, cache, or background process. Its operational impact comes from contract compatibility:

- Changes to field names can break API adapters and UI consumers.
- Changes to nullable or optional properties can alter loading and empty-state behavior.
- Changes to union values can affect filters, badges, comparison logic, and exhaustive switch statements.
- Changes to ID types can break keyed maps and comparison joins.

For that reason, changes should be reviewed together with the vendor detail, search, comparison, and feature-matrix consumers that depend on the affected type family.

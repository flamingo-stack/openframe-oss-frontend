# Vendor Links Types

The Vendor Links Types module defines the shared TypeScript contracts used to represent vendor links, configure their presentation, and support migration from legacy vendor URL columns to a normalized link collection. It is supplied by the OpenFrame OSS Library package and consumed by applications in OpenFrame OSS Frontend.

The module is type-only at runtime. It does not fetch, validate, persist, or render links. Instead, it gives database records, write payloads, grouped collections, display metadata, and compatibility adapters a consistent shape across vendor pages and related UI components.

## Module Location and Ownership

The source file belongs to the OpenFrame OSS Library repository rather than the application repository:

- Package: `@flamingo-stack/openframe-frontend-core`
- Source module: `openframe-frontend-core/src/types/vendor-links.ts`
- Source: [Vendor Links Types source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/vendor-links.ts)
- Consuming application: OpenFrame OSS Frontend

The module sits alongside broader vendor and stack contracts. Those neighboring types describe vendor identity, features, pricing, and stack membership; Vendor Links Types focuses specifically on external destinations and the transition between legacy and normalized storage.

## Responsibilities

Vendor Links Types provides six core contracts and one supporting grouped-link alias:

| Contract | Role |
| --- | --- |
| `VendorLinkType` | Closed vocabulary of supported destination categories |
| `VendorLink` | Persisted normalized link record |
| `VendorLinkInput` | Input payload for creating or updating a normalized link |
| `VendorLinksGrouped` | Partial mapping from link category to link records |
| `LinkDisplayConfig` | Presentation metadata for a link category |
| `VendorWithLinks` | Vendor shape containing both legacy columns and normalized links |
| `VendorLinkFallback` | Resolved link shape that records whether the source was new or legacy |

## Architectural Position

The module forms a contract boundary between vendor data sources and presentation code. Persisted normalized records enter through `VendorLink`, write operations use `VendorLinkInput`, and UI code can use `LinkDisplayConfig` to render a consistent link affordance. During migration, `VendorWithLinks` can carry both schemas and `VendorLinkFallback` preserves provenance after resolution.

```mermaid
flowchart LR
    Database["Normalized Vendor Link Records"] --> Record["VendorLink"]
    Legacy["Legacy Vendor URL Columns"] --> Vendor["VendorWithLinks"]
    Record --> Vendor
    Write["Create Or Update Payload"] --> Input["VendorLinkInput"]
    Input --> Database
    Vendor --> Resolve["Fallback Resolution"]
    Resolve --> Fallback["VendorLinkFallback"]
    Fallback --> UI["Vendor Link UI"]
    Config["LinkDisplayConfig"] --> UI
```

## Type System Overview

### VendorLinkType

`VendorLinkType` is a string-literal union that limits link categories to the destinations recognized by the frontend:

- `website`
- `github_repo`
- `docs`
- `twitter`
- `linkedin`
- `youtube`
- `discord`
- `slack`
- `support`
- `blog`
- `demo`
- `pricing`

The union is used by `VendorLink`, `VendorLinkInput`, `VendorLinksGrouped`, and `VendorLinkFallback`. Adding a new category therefore affects persistence, grouping, fallback resolution, and presentation configuration together.

```typescript
type VendorLinkType =
  | 'website'
  | 'github_repo'
  | 'docs'
  | 'twitter'
  | 'linkedin'
  | 'youtube'
  | 'discord'
  | 'slack'
  | 'support'
  | 'blog'
  | 'demo'
  | 'pricing';
```

The type is intentionally semantic rather than URL-based. A URL is not inferred from its hostname by this contract; callers assign the category that describes how the destination should be presented.

### VendorLink

`VendorLink` models a normalized database record:

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Record identifier |
| `vendor_id` | `number` | Numeric vendor association |
| `link_type` | `VendorLinkType` | Semantic destination category |
| `link_url` | `string` | Destination URL |
| `link_title` | `string \| null \| undefined` | Optional custom title |
| `is_primary` | `boolean` | Whether the link is the preferred link of its category or context |
| `display_order` | `number` | Ordering value for display |
| `created_at` | `string` | Creation timestamp |
| `updated_at` | `string` | Last update timestamp |

The required fields distinguish a complete persisted record from a write payload. In particular, timestamps and the record identifier are present on records but absent from `VendorLinkInput`.

### VendorLinkInput

`VendorLinkInput` is the write contract for creation and updates. It requires the vendor association, category, and URL, while allowing the title, primary flag, and display order to be omitted:

```typescript
interface VendorLinkInput {
  vendor_id: number;
  link_type: VendorLinkType;
  link_url: string;
  link_title?: string;
  is_primary?: boolean;
  display_order?: number;
}
```

The optional fields let a persistence or API layer apply defaults. Unlike the record type, `link_title` does not explicitly accept `null`; callers should omit it when no title is supplied unless the receiving API defines a separate nullable transport shape.

### VendorLinksGrouped

`VendorLinksGrouped` represents links indexed by category:

```typescript
type VendorLinksGrouped = Partial<Record<VendorLinkType, VendorLink[]>>;
```

The `Partial` wrapper is significant. A vendor does not need to have every supported destination category, so absent categories are represented by missing keys rather than empty arrays. Consumers should handle both forms when iterating or rendering category sections.

```mermaid
flowchart TD
    Links["VendorLink Collection"] --> Group["Group By link_type"]
    Group --> Website["website: VendorLink[]"]
    Group --> Docs["docs: VendorLink[]"]
    Group --> Github["github_repo: VendorLink[]"]
    Group --> Missing["Other Categories May Be Absent"]
```

### LinkDisplayConfig

`LinkDisplayConfig` describes how a link category should appear in the UI:

```typescript
interface LinkDisplayConfig {
  icon: ComponentType<{ className?: string }>;
  label: string;
  color: string;
  priority: number;
}
```

- `icon` is a React component that accepts an optional CSS class name.
- `label` is the human-readable category name.
- `color` carries the presentation color token or value selected by the consuming UI.
- `priority` supplies the default ordering for categories.

This type deliberately stores presentation metadata without coupling the data model to a specific component implementation. A configuration map can associate each `VendorLinkType` with an icon, label, color, and ordering value, while the link record remains transport-oriented.

### VendorWithLinks

`VendorWithLinks` is a broad vendor contract that combines ordinary vendor metadata, legacy URL columns, and the normalized link collection. It supports a transition period in which both systems can be read by the same screen or service.

#### Vendor Metadata

The base fields identify and describe the vendor:

- Required identity fields: `id`, `title`, and `slug`.
- Optional descriptive fields: `description` and `about`.
- Optional state flags: `is_open_source`, `is_verified`, and `openframe_recommendation`.
- Optional rating and commercial data: `openmsp_rating`, `pricing_model`, and `price`.
- Optional repository metadata: `github_stars`, `github_forks`, `github_license`, and `github_last_commit`.
- Optional categorization: `sub_cat_id`.
- Optional audit fields: `created_at`, `updated_at`, `created_by`, `updated_by`, and `last_updated`.

Most fields are optional because the contract is intended to represent vendor data assembled from different queries or migration states, not only one fully populated database projection.

#### Legacy Link Columns

The legacy system is represented by three nullable columns:

- `website`
- `repository`
- `other_link`

These fields are retained because existing records or database projections may still expose them. They are not replaced by the normalized collection in this compatibility type.

#### Normalized Links

The new system is represented by `vendor_links?: VendorLink[]`. It is optional so callers can safely handle vendor responses that do not include the relationship, including partial selections and older API responses.

### VendorLinkFallback

`VendorLinkFallback` is the normalized result of resolving a destination from either the new collection or a legacy column:

```typescript
interface VendorLinkFallback {
  url: string;
  title?: string;
  type: VendorLinkType;
  source: 'new' | 'legacy';
}
```

The `source` discriminator is important for migration observability and behavior. A caller can render both sources identically while still knowing whether a link came from normalized data or a legacy field. The type does not prescribe the precedence algorithm; it only records the result after that policy has been applied.

## Data Flow

The typical lifecycle starts with a vendor response, optionally resolves normalized links, and ends with a presentation-ready destination. Write flows use the input contract, while read flows use records and fallback results.

```mermaid
sequenceDiagram
    participant Store as Vendor Data Store
    participant Adapter as Link Resolution Adapter
    participant Config as Display Configuration
    participant View as Vendor View
    Store-->>Adapter: VendorWithLinks
    Adapter->>Adapter: Inspect vendor_links and legacy columns
    Adapter-->>View: VendorLinkFallback
    Config-->>View: LinkDisplayConfig
    View->>View: Render category, icon, title, and URL
```

A normalized write follows a separate path:

```mermaid
flowchart TD
    Form["Vendor Link Form"] --> Payload["VendorLinkInput"]
    Payload --> Service["Persistence Or API Layer"]
    Service --> Record["VendorLink"]
    Record --> Collection["vendor_links Collection"]
    Collection --> Grouped["VendorLinksGrouped"]
    Grouped --> Display["Ordered Link Sections"]
```

## Compatibility And Migration Model

The module supports incremental migration rather than requiring an all-at-once schema change.

1. A vendor may expose only legacy columns.
2. A vendor may expose only normalized `vendor_links`.
3. A vendor may expose both during migration.
4. A resolver chooses the preferred available destination and emits `VendorLinkFallback`.
5. UI code renders the resolved link without needing to know which storage system supplied it.

The contract does not define whether normalized links always win, whether only primary links win, or how `other_link` maps to a category. Those rules belong to the adapter or feature using these types. Keeping the policy outside the types prevents the shared contract from embedding product-specific precedence behavior.

```mermaid
stateDiagram-v2
    state "Legacy Only" as LegacyOnly
    state "Normalized Only" as NormalizedOnly
    state "Both Available" as BothAvailable
    state "Resolved Link" as Resolved
    LegacyOnly --> Resolved: Legacy column selected
    NormalizedOnly --> Resolved: Normalized link selected
    BothAvailable --> Resolved: Precedence policy applied
```

## Ordering And Primary Selection

Two independent fields influence link selection and display:

- `is_primary` identifies the preferred record when multiple records share a category or when a category has a designated main destination.
- `display_order` provides a numeric ordering value for records or links within a presentation sequence.
- `LinkDisplayConfig.priority` provides the default ordering of categories, independent of the order of records within a category.

Consumers should avoid treating these fields as interchangeable. A common rendering strategy is to order categories by configuration priority, select or emphasize the primary link within each category, and then order additional links by `display_order`.

## Component Interaction Responsibilities

```mermaid
flowchart LR
    Types["Vendor Links Types"] --> Persistence["Persistence Contracts"]
    Types --> Resolver["Legacy Compatibility Resolver"]
    Types --> Grouping["Category Grouping"]
    Types --> Presentation["Link Presentation"]
    Persistence --> Records["VendorLink Records"]
    Resolver --> Fallbacks["VendorLinkFallback Results"]
    Grouping --> Collections["VendorLinksGrouped"]
    Presentation --> Configs["LinkDisplayConfig Values"]
```

### Persistence Contracts

Persistence-facing code uses `VendorLinkInput` to describe writes and `VendorLink` to describe stored results. The types identify the vendor, destination category, URL, optional title, primary status, display order, and record timestamps, but they do not implement database operations.

### Compatibility Resolver

A compatibility layer consumes `VendorWithLinks`, examines normalized and legacy fields, applies the application’s precedence rules, and returns `VendorLinkFallback`. The result’s `source` discriminator makes the migration path explicit without forcing UI code to understand database details.

### Grouping And Presentation

Grouping code can transform `VendorLink[]` into `VendorLinksGrouped`. Presentation code can pair each category with a `LinkDisplayConfig` and render the result using the configured icon, label, color, and priority. This separates link meaning and storage from visual treatment.

## Usage Pattern

The following example shows the intended relationship between a normalized record, a write payload, grouping, and display configuration. It is illustrative and does not introduce a runtime helper into this module.

```typescript
const input: VendorLinkInput = {
  vendor_id: 42,
  link_type: 'docs',
  link_url: 'https://vendor.example/docs',
  link_title: 'Documentation',
  is_primary: true,
  display_order: 10,
};

const grouped: VendorLinksGrouped = {
  docs: [
    {
      id: 'link-1',
      vendor_id: 42,
      link_type: 'docs',
      link_url: input.link_url,
      link_title: input.link_title,
      is_primary: true,
      display_order: 10,
      created_at: '2025-01-01T00:00:00Z',
      updated_at: '2025-01-01T00:00:00Z',
    },
  ],
};
```

## Validation And Safety Considerations

These types provide shape safety, not URL safety or business validation:

- `link_url` is typed as a string and is not restricted to an HTTP or HTTPS scheme.
- `link_title` is optional and may be null on persisted records.
- `is_primary` and `display_order` do not enforce uniqueness or ordering constraints.
- `vendor_id` is numeric and is not validated against a loaded vendor.
- `ComponentType` ensures the icon accepts the expected optional class name, but does not guarantee the icon is available or accessible.

URL sanitization, allowed protocols, duplicate detection, authorization, and database constraints must therefore be implemented by the consuming service or UI boundary.

## Maintenance Guidance

When extending this module:

1. Add new destination categories to `VendorLinkType` first.
2. Update any category-to-display configuration maps in consuming code.
3. Decide how the new category interacts with legacy columns, if at all.
4. Preserve the distinction between persisted records and write inputs.
5. Keep fallback provenance explicit through `VendorLinkFallback.source`.
6. Treat `VendorWithLinks` as a compatibility projection and avoid making unrelated vendor fields required without checking all consumers.
7. Update ordering behavior when adding a category so its display priority is deterministic.

## Summary

Vendor Links Types is the shared type boundary for vendor destinations in OpenFrame OSS Frontend. It standardizes supported link categories, separates persisted records from write inputs, supports grouped rendering, supplies presentation metadata, and enables a controlled migration from legacy vendor URL columns to normalized links. Its contracts are intentionally policy-light: they describe the data and provenance that application services and UI components need, while leaving persistence, URL validation, fallback precedence, and rendering behavior to their respective layers.

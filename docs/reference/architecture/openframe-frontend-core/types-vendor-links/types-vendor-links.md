# Types Vendor Links

The Types Vendor Links module defines the normalized data model used to represent vendor-facing links in OpenFrame. It supplies shared TypeScript contracts for persisted links, create and update payloads, grouped link collections, presentation metadata, compatibility with legacy vendor columns, and the vendor object that exposes both link systems during migration.

The module is provided by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. Its source is [`vendor-links.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/vendor-links.ts).

## Purpose and Scope

Types Vendor Links is a type-only integration boundary rather than a user-interface feature or network client. It standardizes how applications describe links associated with a vendor while allowing existing records to continue using legacy columns such as `website`, `repository`, and `other_link`.

The module supports these responsibilities:

- Restricting link categories to the supported `VendorLinkType` union.
- Describing complete database records with identifiers, ordering, primary-link state, and timestamps.
- Describing inputs used when creating or updating links.
- Grouping links by their category without requiring every category to be present.
- Supplying display metadata for link controls and lists.
- Representing a vendor with both legacy link columns and normalized `vendor_links`.
- Recording whether a resolved link came from the normalized system or a legacy field.

It does not define persistence operations, URL validation, migration logic, rendering components, or fallback resolution functions. Consumers are responsible for implementing those behaviors using these contracts.

## Module Architecture

The module is organized around a small set of related contracts. `VendorLink` is the canonical persisted record, while `VendorLinkInput` is the smaller write model. `VendorWithLinks` embeds normalized links alongside the legacy vendor representation. `VendorLinkFallback` expresses the result of choosing either source during the transition period. `LinkDisplayConfig` adapts a link type to presentation concerns.

```mermaid
flowchart TD
    TypeEnum["VendorLinkType"] --> Record["VendorLink"]
    TypeEnum --> Input["VendorLinkInput"]
    TypeEnum --> Grouped["VendorLinksGrouped"]
    TypeEnum --> Fallback["VendorLinkFallback"]
    Record --> Vendor["VendorWithLinks"]
    Display["LinkDisplayConfig"] --> Presentation["Link controls and lists"]
    Legacy["Legacy vendor link columns"] --> Vendor
    Vendor --> Fallback
```

## Core Type Contracts

### VendorLinkType

`VendorLinkType` is a string-literal union that provides the allowed categories for vendor links:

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

The union is used by persisted records, write inputs, grouped collections, and fallback results. Adding a new category requires updating consumers that provide icons, labels, colors, ordering, validation, or migration behavior.

### VendorLink

`VendorLink` represents a normalized vendor-link database record.

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Unique link-record identifier. |
| `vendor_id` | `number` | Numeric identifier of the associated vendor. |
| `link_type` | `VendorLinkType` | Category of the link. |
| `link_url` | `string` | URL stored for the link. |
| `link_title` | `string \| null \| undefined` | Optional custom title. |
| `is_primary` | `boolean` | Whether this is the preferred link for its category or use case. |
| `display_order` | `number` | Explicit ordering value for presentation. |
| `created_at` | `string` | Creation timestamp in the source representation. |
| `updated_at` | `string` | Last-update timestamp in the source representation. |

The interface models persistence metadata as well as display-relevant state. The timestamp fields remain strings because the module does not prescribe a date library or runtime representation.

### VendorLinkInput

`VendorLinkInput` is the write-oriented shape for creation and updates. It requires the vendor association, category, and URL, while allowing callers to omit optional title, primary status, and display order values.

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `vendor_id` | `number` | Yes | Vendor to which the link belongs. |
| `link_type` | `VendorLinkType` | Yes | Supported link category. |
| `link_url` | `string` | Yes | URL to create or update. |
| `link_title` | `string` | No | Custom display title. |
| `is_primary` | `boolean` | No | Primary-link designation. |
| `display_order` | `number` | No | Presentation order. |

`VendorLinkInput` intentionally excludes record identity and timestamps. Those values are expected to be assigned or managed by the persistence layer.

### VendorLinksGrouped

`VendorLinksGrouped` is a partial record keyed by `VendorLinkType`, with each present key mapping to an array of `VendorLink` records:

```typescript
Partial<Record<VendorLinkType, VendorLink[]>>
```

Because the record is partial, an absent key means that no collection was supplied for that category; it does not by itself distinguish between an empty category and data that has not been loaded. Consumers should define that distinction at the data-fetching or view-model layer.

### LinkDisplayConfig

`LinkDisplayConfig` describes how a link category should appear in the interface.

| Field | Type | Meaning |
| --- | --- | --- |
| `icon` | `ComponentType<{ className?: string }>` | React component used to render the category icon. |
| `label` | `string` | Human-readable category label. |
| `color` | `string` | Presentation color associated with the category. |
| `priority` | `number` | Default ordering value. |

The `icon` contract accepts an optional `className`, allowing consumers to apply layout or theme classes without requiring a particular component implementation. `priority` is metadata for default ordering; it does not replace the per-record `display_order` field.

### VendorWithLinks

`VendorWithLinks` describes a vendor during the coexistence period between legacy link columns and normalized links. It includes core vendor identity and descriptive fields, optional catalog and GitHub metadata, audit fields, recommendation and pricing data, and both link representations.

#### Vendor Identity and Description

- `id: number` is the required numeric vendor identifier.
- `title: string` is the required display name.
- `slug: string` is the required URL- or lookup-oriented identifier.
- `description` and `about` are optional nullable descriptive fields.

#### Vendor Status and Catalog Metadata

- `is_open_source?: boolean` indicates open-source status when available.
- `is_verified?: boolean | null` represents verification state, including an unknown or unset state.
- `openmsp_rating?: number | null` stores an optional rating.
- `pricing_model?: string | null` and `price?: string | null` represent pricing information.
- `sub_cat_id?: number | null` associates the vendor with a subcategory.
- `openframe_recommendation?: boolean | null` records an optional recommendation state.

#### GitHub Metadata

The optional nullable GitHub fields are:

- `github_stars`
- `github_forks`
- `github_license`
- `github_last_commit`

These values are descriptive vendor metadata. `github_repo` links remain separate link records and should not be inferred solely from these statistics.

#### Audit Metadata

The optional audit and lifecycle fields are `created_at`, `updated_at`, `created_by`, `updated_by`, and `last_updated`. The contract leaves their timestamp and actor formats open to the consuming application.

#### Link Representations

The legacy representation consists of:

- `website?: string | null`
- `repository?: string | null`
- `other_link?: string | null`

The normalized representation is `vendor_links?: VendorLink[]`. It is optional because callers may receive a vendor from a legacy endpoint, a partially loaded response, or a transitional data source.

## Compatibility and Fallback Flow

The coexistence model allows an application to prefer normalized records while retaining legacy data until migration is complete. `VendorLinkFallback` makes the selected source explicit.

```mermaid
flowchart TD
    VendorData["VendorWithLinks"] --> HasNormalized{{"Normalized links available?"}}
    HasNormalized -->|"yes"| Normalized["Select vendor_links"]
    HasNormalized -->|"no"| LegacyData["Inspect website, repository, or other_link"]
    Normalized --> NewResult["VendorLinkFallback source = new"]
    LegacyData --> LegacyResult["VendorLinkFallback source = legacy"]
    NewResult --> Consumer["Link presentation or navigation"]
    LegacyResult --> Consumer
```

`VendorLinkFallback` contains:

| Field | Type | Meaning |
| --- | --- | --- |
| `url` | `string` | Resolved URL. |
| `title?` | `string` | Optional display title. |
| `type` | `VendorLinkType` | Normalized category assigned to the result. |
| `source` | `'new' \| 'legacy'` | Origin of the resolved value. |

The type records provenance but does not prescribe precedence rules. A consumer must decide, for example, whether a normalized link always wins, whether an empty normalized array permits legacy fallback, and how `other_link` maps to a normalized category.

## Data and Presentation Flow

The contracts separate stored data from visual configuration. A typical consumer loads a vendor, normalizes or groups link records, resolves compatibility when necessary, then applies display configuration for rendering.

```mermaid
sequenceDiagram
    participant Source as Vendor data source
    participant Model as Types Vendor Links model
    participant Resolver as Consumer normalization logic
    participant View as Link presentation
    Source->>Model: Provide VendorWithLinks or VendorLink records
    Model-->>Resolver: Enforce shared TypeScript shapes
    Resolver->>Resolver: Prefer normalized records or map legacy columns
    Resolver-->>View: Provide VendorLinkFallback or VendorLinksGrouped
    View->>View: Apply LinkDisplayConfig
    View-->>Source: Navigate to selected link URL
```

## Ordering Semantics

Two ordering fields serve different purposes:

- `display_order` belongs to an individual `VendorLink` or `VendorLinkInput` and represents record-level ordering.
- `priority` belongs to `LinkDisplayConfig` and represents the default ordering of link categories in a presentation surface.

A consumer should not silently treat these fields as interchangeable. A common approach is to order categories by display priority and records within a category by `display_order`, while preserving explicit primary-link behavior separately.

## Integration Boundaries

Types Vendor Links is consumed as part of the shared `@flamingo-stack/openframe-frontend-core` package. In OpenFrame OSS Frontend, it is therefore an upstream library contract rather than a locally owned implementation module. The package is consumed from the pinned package-preview URL recorded for the frontend application.

The module has no direct dependency on API clients, stores, route definitions, or UI components beyond the React `ComponentType` type used by `LinkDisplayConfig`. It can consequently be reused by data-access, view-model, and presentation code without coupling the data contracts to a specific persistence implementation.

## Usage Guidance

### Creating a Normalized Link

Use `VendorLinkInput` when sending a create or update request. Supply only fields that describe the intended record; do not manufacture `id`, `created_at`, or `updated_at` values in the client model.

```typescript
const input: VendorLinkInput = {
  vendor_id: 42,
  link_type: 'docs',
  link_url: 'https://docs.example.test/vendor',
  link_title: 'Documentation',
  is_primary: true,
  display_order: 0,
};
```

### Grouping Records

A grouping helper can produce a `VendorLinksGrouped` value while retaining the union as the source of valid keys:

```typescript
const grouped: VendorLinksGrouped = {
  website: websiteLinks,
  docs: documentationLinks,
  github_repo: repositoryLinks,
};
```

The example demonstrates the shape only; the module itself does not provide the grouping implementation.

### Representing a Transitional Vendor

A response may contain both legacy fields and normalized records:

```typescript
const vendor: VendorWithLinks = {
  id: 42,
  title: 'Example Vendor',
  slug: 'example-vendor',
  website: 'https://example.test',
  repository: 'https://github.com/example/vendor',
  vendor_links: normalizedLinks,
};
```

When exposing a selected link to a consumer, retain whether it came from the new or legacy representation using `VendorLinkFallback`.

## Validation and Error Handling Considerations

The interfaces do not validate URLs, enforce uniqueness, guarantee that one link is primary, or validate ordering values. Implementations should address these concerns at the appropriate boundary:

- Validate URL syntax and allowed schemes before persistence or navigation.
- Decide whether multiple primary links are allowed per vendor and category.
- Normalize or reject duplicate links according to product rules.
- Define how null, missing, and empty values differ for legacy columns.
- Treat `vendor_links` being absent differently from it being present but empty when fallback behavior depends on load state.
- Escape or safely render `link_title` when it is displayed as user- or database-provided content.

## Extension Guidance

When extending this module:

1. Add new link categories to `VendorLinkType` first.
2. Add display metadata for the new category wherever `LinkDisplayConfig` is constructed.
3. Update legacy-to-normalized mapping logic if the category can be derived from an existing legacy field.
4. Review grouping, primary-link, ordering, filtering, and navigation consumers.
5. Preserve nullable and optional semantics unless the upstream data contract changes deliberately.
6. Update tests and documentation for both normalized and transitional vendor responses.

## Summary

Types Vendor Links provides the shared vocabulary for vendor links across OpenFrame. `VendorLink` and `VendorLinkInput` define read and write shapes, `VendorLinksGrouped` supports category-oriented views, `LinkDisplayConfig` supplies presentation metadata, and `VendorWithLinks` plus `VendorLinkFallback` support a controlled migration from legacy columns to normalized records. The module deliberately leaves persistence, validation, resolution precedence, and rendering behavior to its consumers.
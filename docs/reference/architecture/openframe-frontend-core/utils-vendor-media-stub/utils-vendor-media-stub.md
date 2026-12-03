# Utils Vendor Media Stub

The Utils Vendor Media Stub module provides a small, immutable utility layer for reading and editing vendor media metadata. It normalizes vendor logo, image, and video URLs, supports both lightweight and detailed vendor response shapes, and exposes collection helpers for administration and presentation code.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. The source file is [`vendor-media-stub.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/vendor-media-stub.ts).

## Purpose and Scope

Utils Vendor Media Stub addresses the differences between vendor payloads returned by lightweight and detailed APIs:

- Lightweight payloads can expose `logo_url` or the legacy `logo` field.
- Detailed payloads can expose a `vendor_media` collection.
- Media URLs can require Supabase Storage URL normalization before they are rendered.
- Consumers often need either the first matching asset, all assets of a type, grouped assets, or counts.

The module does not upload files, fetch remote media, mutate a vendor object, or validate whether a URL is reachable. Its collection operations return new arrays and leave the input vendor unchanged.

## Module Architecture

```mermaid
flowchart LR
    VendorPayload["Vendor payload"] --> VendorShape["VendorWithMedia"]
    VendorShape --> LogoResolver["getVendorLogo"]
    VendorShape --> ImageResolver["getVendorImage"]
    VendorShape --> VideoResolver["getVendorVideo"]
    VendorShape --> CollectionHelpers["Collection and mutation helpers"]
    LogoResolver --> UrlFix["fixSupabaseStorageUrl"]
    ImageResolver --> MediaClassifier["isImageMedia"]
    VideoResolver --> MediaClassifier
    CollectionHelpers --> MediaClassifier
    ImageResolver --> UrlFix
    VideoResolver --> UrlFix
    CollectionHelpers --> UrlFix
```

### Dependencies

Utils Vendor Media Stub delegates two concerns rather than reimplementing them:

- `isImageMedia` and `isVideoMedia` from the media-type utilities classify media records for image and video operations.
- `fixSupabaseStorageUrl` from the URL-fix utilities normalizes storage URLs before they are returned to UI consumers.

The module therefore acts as an adapter between vendor API shapes and presentation code. The classification and URL-repair implementations remain owned by their respective utility modules.

## Data Model

### VendorMedia

`VendorMedia` is the normalized media record used by the module:

| Field | Type | Description |
|---|---|---|
| `media_type` | `'logo' \| 'image' \| 'video'` | The intended role of the asset. |
| `media_url` | `string` | The source URL for the asset. |

### VendorWithMedia

`VendorWithMedia` represents the vendor fields needed by these helpers:

| Field | Type | Description |
|---|---|---|
| `id` | `number` or absent | Optional vendor identifier. |
| `title` | `string` | Vendor display name. |
| `slug` | `string` or absent | Optional route or lookup slug. |
| `logo` | `string`, `null`, or absent | Legacy logo field. |
| `logo_url` | `string` or absent | Direct logo field used by a lightweight API. |
| `vendor_media` | `VendorMedia[]` or absent | Detailed media collection. |

Missing `vendor_media` is treated as an empty collection by all collection helpers. Missing logo fields produce `null` from logo lookup and `false` or zero from presence and count helpers.

## Resolution and Normalization Flow

```mermaid
flowchart TD
    Start["Resolve vendor media"] --> LogoQuestion{{"Request is logo?"}}
    LogoQuestion -->|"yes"| DirectUrl["Check logo_url"]
    DirectUrl --> LegacyLogo["Check legacy logo"]
    LegacyLogo --> MediaLogo["Check vendor_media logo"]
    MediaLogo --> LogoResult["Return normalized logo or null"]
    LogoQuestion -->|"no"| TypeQuestion{{"Request is image or video?"}}
    TypeQuestion -->|"image"| ImageMatch["Find first image media"]
    TypeQuestion -->|"video"| VideoMatch["Find first video media"]
    ImageMatch --> AssetResult["Normalize URL and return asset or null"]
    VideoMatch --> AssetResult
```

`getVendorLogo` uses a deliberate precedence order:

1. `logo_url`, when it is truthy.
2. The legacy `logo` field, when it is truthy.
3. The first `vendor_media` record whose `media_type` is `logo`.
4. `null` when no usable logo exists.

This precedence lets a lightweight API response override stale or incomplete detailed media without requiring callers to know which response shape they received.

## Public API

### `getVendorLogo`

`getVendorLogo(vendor)` returns a normalized logo URL or `null`.

It supports all three logo representations: `logo_url`, `logo`, and a `vendor_media` record with `media_type: 'logo'`. Only the selected URL is normalized.

### `getVendorImage`

`getVendorImage(vendor)` finds the first media record classified as an image and returns its normalized URL. It returns `null` when the vendor has no image media.

Image classification is delegated to `isImageMedia`, so the helper follows the media-type module's interpretation rather than relying solely on the literal `'image'` value.

### `getVendorVideo`

`getVendorVideo(vendor)` finds the first media record classified as a video and returns its normalized URL. It returns `null` when the vendor has no video media.

As with image lookup, video classification is delegated to `isVideoMedia`.

### `getVendorMediaByType`

`getVendorMediaByType(vendor, type)` returns every media URL whose explicit `media_type` equals `type`. The result is always an array and every returned URL is normalized.

Unlike `getVendorImage` and `getVendorVideo`, this helper uses direct type equality. It is useful when the caller needs all records for one storage category rather than the first classified asset.

### `getVendorMediaGrouped`

`getVendorMediaGrouped(vendor)` returns an object with three arrays:

- `logos`: records with `media_type: 'logo'`.
- `images`: records classified by `isImageMedia`.
- `videos`: records classified by `isVideoMedia`.

Every URL in the grouped result is normalized. The helper preserves the source order within each group.

### `addVendorMedia`

`addVendorMedia(vendor, type, url)` creates a new `VendorMedia` record and returns a new array containing the existing records followed by the new record.

The helper does not normalize the supplied URL and does not deduplicate existing records. This makes it suitable for an editing workflow where URL normalization or duplicate policy is handled at the boundary that owns persistence.

### `removeVendorMedia`

`removeVendorMedia(vendor, url)` returns all media records whose raw `media_url` is not equal to `url`.

Removal compares the stored URL exactly. It does not compare normalized URLs, media type, or object identity. When `vendor_media` is absent, it returns an empty array.

### `hasVendorMedia`

`hasVendorMedia(vendor, type)` returns `true` when at least one record has the requested explicit `media_type`; otherwise it returns `false`.

This is a presence check only. It does not normalize URLs or verify that a media URL is non-empty.

### `getVendorMediaCount`

`getVendorMediaCount(vendor)` returns counts for `logos`, `images`, `videos`, and `total`.

`logos` uses explicit logo type equality, while `images` and `videos` use the shared media classifiers. Consequently, the category counts are based on the same rules as the corresponding grouped and first-match helpers, with `total` representing every record in `vendor_media`.

## Collection Behavior

```mermaid
flowchart TD
    Input["VendorWithMedia"] --> Read["Read vendor_media or use empty array"]
    Read --> Select["Select by explicit type or classifier"]
    Select --> Normalize["Normalize selected media URLs"]
    Normalize --> Return["Return URL arrays, groups, or counts"]
    Read --> Append["Append new record"]
    Read --> Filter["Filter matching URL"]
    Append --> NewArray["New VendorMedia array"]
    Filter --> NewArray
```

The module has two distinct operation families:

1. **Read and presentation operations**: logo, image, video, grouped, and type-specific lookup normalize URLs as they return them.
2. **Editing and state operations**: add and remove return raw media records and do not alter the input object.

This distinction is important for callers that persist the output. A caller adding a URL should apply any required canonicalization before storage, or normalize the URL explicitly before passing it to `addVendorMedia`.

## Typical Usage Patterns

### Rendering a Vendor Card

A card can call `getVendorLogo` for a primary brand mark and use `getVendorImage` as a secondary visual. Both helpers accept the same vendor shape regardless of whether the data came from a lightweight or detailed endpoint.

### Building a Media Gallery

Use `getVendorMediaGrouped` when a page needs separate logo, image, and video sections. Use `getVendorMediaByType` when the page only needs one explicit category and does not need classifier-based selection.

### Editing Vendor Media

An editor can derive a draft collection without mutating the fetched vendor:

```typescript
const withNewImage = addVendorMedia(vendor, 'image', imageUrl)
const withoutOldImage = removeVendorMedia({ ...vendor, vendor_media: withNewImage }, oldImageUrl)
```

The returned arrays should be assigned to the application state or persistence payload by the caller.

## Edge Cases and Invariants

- A vendor without `vendor_media` behaves like a vendor with an empty media array.
- `getVendorLogo`, `getVendorImage`, and `getVendorVideo` return `null` rather than throwing when no matching asset exists.
- `getVendorMediaByType` and `getVendorMediaGrouped` return arrays even when no assets exist.
- `hasVendorMedia` returns a boolean for all inputs.
- `getVendorMediaCount` reports `total` from the complete source collection, including records that do not fall into a recognized output group.
- Read helpers normalize URLs with `fixSupabaseStorageUrl`; add and remove operate on the raw records supplied by the caller.
- The helpers do not mutate `vendor` or its `vendor_media` array.
- Duplicate records are allowed. Adding an existing URL creates another record, and removing a URL removes every record with that exact raw URL.
- A truthy direct `logo_url` takes precedence over `logo`, and `logo` takes precedence over a media-array logo.

## Integration Boundaries

```mermaid
sequenceDiagram
    participant Api as Vendor API
    participant App as OpenFrame OSS Frontend
    participant Utils as Utils Vendor Media Stub
    participant Media as Media Type Utilities
    participant Storage as URL Fix Utilities
    participant View as Vendor View
    Api->>App: Vendor payload
    App->>Utils: Resolve logo, image, or video
    Utils->>Media: Classify image or video records
    Utils->>Storage: Normalize selected URLs
    Storage-->>Utils: Usable media URL
    Utils-->>App: URL, array, group, or count
    App->>View: Render normalized media
```

The module belongs at the boundary between API data and UI state. API clients and domain models can preserve the source payload, while views consume stable return shapes and normalized URLs. Persistence code should treat `addVendorMedia` and `removeVendorMedia` as pure array transformations and retain ownership of validation, deduplication, and saving.

## Testing Considerations

Tests for consumers of Utils Vendor Media Stub should cover:

- Logo precedence across `logo_url`, `logo`, and `vendor_media`.
- Empty and missing `vendor_media` behavior.
- First-match behavior for image and video lookup.
- Grouping and count consistency for mixed media collections.
- Exact raw-URL removal and duplicate removal.
- Immutability of the vendor object and its original media array.
- URL normalization on read operations and preservation of the supplied URL during add operations.

## Summary

Utils Vendor Media Stub is a compatibility and presentation utility for vendor media. It unifies multiple vendor response shapes, delegates media classification and storage URL repair to shared utilities, and provides predictable pure functions for lookup, grouping, editing, presence checks, and counts. Its most important contract is the separation between normalized read results and raw immutable collection transformations used by editors.

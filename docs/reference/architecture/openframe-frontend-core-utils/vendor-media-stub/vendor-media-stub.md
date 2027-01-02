# Vendor Media Stub

The Vendor Media Stub module is a small TypeScript utility layer for reading and editing vendor media metadata in OpenFrame frontend applications. It provides a consistent interface across lightweight vendor responses, legacy logo fields, and detailed responses that expose a `vendor_media` collection.

The module is implemented in the shared OpenFrame frontend library and consumed by this repository through the `@flamingo-stack/openframe-frontend-core` artifact. Its source is available in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/vendor-media-stub.ts).

## Purpose And Scope

Vendor Media Stub centralizes three related concerns:

- Describing vendor records and their media items with the `VendorWithMedia` and `VendorMedia` interfaces.
- Resolving a preferred logo, image, or video URL for presentation.
- Managing and inspecting the `vendor_media` array for administrative and UI workflows.

The module does not fetch media, upload files, persist vendor changes, or render UI. It returns derived values and new arrays, leaving network operations and state ownership to the caller.

## Architecture Overview

```mermaid
flowchart LR
    VendorRecord["VendorWithMedia record"] --> LogoResolver["Logo resolution"]
    VendorRecord --> TypeResolvers["Image and video resolution"]
    VendorRecord --> CollectionHelpers["Collection helpers"]
    LogoResolver --> UrlFix["fixSupabaseStorageUrl"]
    TypeResolvers --> MediaPredicates["isImageMedia and isVideoMedia"]
    TypeResolvers --> UrlFix
    CollectionHelpers --> MediaArray["VendorMedia array"]
    UrlFix --> Presentation["Normalized media URLs"]
    MediaArray --> Presentation
```

The module is a boundary between vendor data shapes and presentation code. URL-producing read helpers normalize Supabase Storage URLs before returning them, while mutation helpers operate on the original media values and return updated arrays.

## Data Model

### Vendor Media

`VendorMedia` represents one media entry:

| Field | Type | Meaning |
| --- | --- | --- |
| `media_type` | `'logo' \| 'image' \| 'video'` | The semantic role of the media item. |
| `media_url` | `string` | The source URL stored for the media item. |

### Vendor With Media

`VendorWithMedia` is intentionally tolerant of several API shapes:

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `number \| undefined` | Optional vendor identifier. |
| `title` | `string` | Vendor display title. |
| `slug` | `string \| undefined` | Optional vendor slug. |
| `logo` | `string \| null \| undefined` | Legacy logo field. |
| `logo_url` | `string \| undefined` | Direct logo field used by a lightweight API. |
| `vendor_media` | `VendorMedia[] \| undefined` | Detailed media collection. |

The optional fields allow callers to use the same helpers with partial list responses and richer detail responses.

## Resolution Rules

### Logo Resolution

`getVendorLogo` uses the following precedence order:

1. `logo_url`, when it is truthy.
2. The legacy `logo` field, when it is truthy.
3. The first `vendor_media` entry whose `media_type` is `logo`.
4. `null` when no usable logo is available.

Every returned logo URL is passed through `fixSupabaseStorageUrl`. This makes the result suitable for presentation even when the source record contains a Supabase Storage URL in a form that needs correction.

### Image And Video Resolution

`getVendorImage` returns the first media item recognized by `isImageMedia`. `getVendorVideo` returns the first item recognized by `isVideoMedia`. Both return `null` when the vendor has no matching item and normalize the selected URL with `fixSupabaseStorageUrl`.

These helpers use the media-type predicates rather than duplicating MIME or extension logic. The semantic `logo` type is handled directly because logos are a distinct vendor-media role.

## Data Flow

```mermaid
flowchart TD
    Input["Vendor response"] --> ShapeCheck{{"Which fields are available?"}}
    ShapeCheck -->|"logo_url"| DirectLogo["Use direct logo URL"]
    ShapeCheck -->|"legacy logo"| LegacyLogo["Use legacy logo URL"]
    ShapeCheck -->|"vendor_media"| MediaSearch["Search vendor_media"]
    ShapeCheck -->|"none"| Empty["Return null or empty result"]
    MediaSearch -->|"logo"| LogoItem["Select logo item"]
    MediaSearch -->|"image predicate"| ImageItem["Select first image"]
    MediaSearch -->|"video predicate"| VideoItem["Select first video"]
    DirectLogo --> Normalize["Normalize with fixSupabaseStorageUrl"]
    LegacyLogo --> Normalize
    LogoItem --> Normalize
    ImageItem --> Normalize
    VideoItem --> Normalize
    Normalize --> Result["Return URL"]
```

The first-match behavior is significant: when multiple logos, images, or videos exist, the single-item helpers do not rank or merge them. Use the collection helpers when all matching media must be displayed.

## Public API

### `getVendorLogo`

```typescript
getVendorLogo(vendor: VendorWithMedia): string | null
```

Returns the preferred vendor logo URL using the precedence described above. The result is normalized, or `null` when no logo is available.

### `getVendorImage`

```typescript
getVendorImage(vendor: VendorWithMedia): string | null
```

Returns the first image recognized in `vendor_media`, normalized for presentation, or `null`.

### `getVendorVideo`

```typescript
getVendorVideo(vendor: VendorWithMedia): string | null
```

Returns the first video recognized in `vendor_media`, normalized for presentation, or `null`.

### `getVendorMediaByType`

```typescript
getVendorMediaByType(
  vendor: VendorWithMedia,
  type: 'logo' | 'image' | 'video',
): string[]
```

Returns every media URL whose declared `media_type` exactly matches `type`. The returned URLs are normalized. An absent media collection produces an empty array.

This helper filters by the stored semantic type, unlike `getVendorImage` and `getVendorVideo`, which use the shared media predicates.

### `getVendorMediaGrouped`

```typescript
getVendorMediaGrouped(vendor: VendorWithMedia): {
  logos: string[];
  images: string[];
  videos: string[];
}
```

Partitions the vendor media collection into `logos`, `images`, and `videos`. Logo entries are selected by exact `media_type`; image and video entries use `isImageMedia` and `isVideoMedia`. All returned URLs are normalized.

### `addVendorMedia`

```typescript
addVendorMedia(
  vendor: VendorWithMedia,
  type: 'logo' | 'image' | 'video',
  url: string,
): VendorMedia[]
```

Returns a new array containing the existing media followed by one new item. It does not mutate `vendor.vendor_media`, normalize the new URL, or prevent duplicates.

### `removeVendorMedia`

```typescript
removeVendorMedia(vendor: VendorWithMedia, url: string): VendorMedia[]
```

Returns a new array excluding every item whose raw `media_url` equals `url`. Removal is an exact string comparison, so callers should use the same representation stored in the vendor record. An absent media collection produces an empty array.

### `hasVendorMedia`

```typescript
hasVendorMedia(
  vendor: VendorWithMedia,
  type: 'logo' | 'image' | 'video',
): boolean
```

Returns whether at least one media item has the requested exact `media_type`. It returns `false` when the collection is absent or contains no matching entry.

### `getVendorMediaCount`

```typescript
getVendorMediaCount(vendor: VendorWithMedia): {
  logos: number;
  images: number;
  videos: number;
  total: number;
}
```

Counts all media entries and classifies them into logo, image, and video counts. Logos use exact semantic type matching; images and videos use the shared media predicates. `total` is the length of the original media array and therefore includes every entry, including any entry that is not classified by an image or video predicate.

## Component Interaction

```mermaid
sequenceDiagram
    participant View as Vendor view
    participant Utility as Vendor Media Stub
    participant Types as Media type utilities
    participant URL as URL fix utility

    View->>Utility: Request preferred media URL
    Utility->>Utility: Read vendor fields and media array
    Utility->>Types: Classify image or video entries
    Types-->>Utility: Return media classification
    Utility->>URL: Normalize selected media URL
    URL-->>Utility: Return corrected URL
    Utility-->>View: Return URL, null, or collection
```

The same collaboration applies to grouped results and counts, except that those operations inspect all matching entries rather than stopping at the first match.

## Operational Processes

### Reading A Vendor Logo

```mermaid
flowchart TD
    Start["Start"] --> Direct{{"Has logo_url?"}}
    Direct -->|"yes"| DirectResult["Normalize logo_url"]
    Direct -->|"no"| Legacy{{"Has legacy logo?"}}
    Legacy -->|"yes"| LegacyResult["Normalize logo"]
    Legacy -->|"no"| Collection{{"Has logo media?"}}
    Collection -->|"yes"| MediaResult["Normalize first logo media URL"]
    Collection -->|"no"| NullResult["Return null"]
    DirectResult --> Finish["Return result"]
    LegacyResult --> Finish
    MediaResult --> Finish
    NullResult --> Finish
```

### Updating The Media Collection

The mutation helpers are pure array transformations:

1. Read `vendor.vendor_media`, or use an empty array when it is absent.
2. Create a new array rather than changing the vendor object.
3. Append one entry for `addVendorMedia`, or filter matching raw URLs for `removeVendorMedia`.
4. Let the caller persist or assign the returned array.

```mermaid
flowchart LR
    Vendor["Vendor record"] --> Existing["Existing media array"]
    Existing --> Add["Append new entry"]
    Existing --> Remove["Filter matching raw URL"]
    Add --> NewArray["New VendorMedia array"]
    Remove --> NewArray
    NewArray --> Caller["Caller state or persistence layer"]
```

## Dependencies

### Media Type Utilities

The module imports `isImageMedia` and `isVideoMedia` from the shared `media-type` utility. These predicates are used for selecting and counting image and video entries. The module therefore delegates media classification instead of maintaining a second classification rule set.

### URL Fix Utilities

The module imports `fixSupabaseStorageUrl` from the shared `url-fix` utility. All read helpers that return URLs call this function before returning media to the UI.

Both dependencies are part of the OpenFrame frontend core library. Their implementation is outside the provided component set, so this document describes only their observed integration points and does not infer additional behavior.

## Integration Guidance

- Use `getVendorLogo` when a component needs one logo and must support multiple vendor API shapes.
- Use `getVendorImage` or `getVendorVideo` when a component needs the first suitable image or video.
- Use `getVendorMediaGrouped` for galleries, tabs, or media management screens that need every item grouped by role.
- Use `addVendorMedia` and `removeVendorMedia` to derive updated arrays, then explicitly save the result through the owning application or API layer.
- Treat read-helper results as presentation URLs. Mutation helpers preserve the supplied raw URL and do not apply URL normalization.
- Do not assume that `getVendorMediaByType` and `getVendorImage` classify entries identically: the former checks `media_type` directly, while the latter delegates to `isImageMedia`.
- Do not assume that `getVendorLogo` returns the first logo from `vendor_media` when a direct `logo_url` or legacy `logo` field is present; those fields take precedence.

## Edge Cases And Invariants

- Missing `vendor_media` is handled safely by all collection helpers.
- Missing logo data returns `null`, while missing multi-item data returns an empty array.
- `addVendorMedia` permits duplicate URLs and duplicate media roles.
- `removeVendorMedia` removes all exact raw URL matches, not only the first match.
- URL normalization occurs on read paths, not on array mutation paths.
- `getVendorMediaCount.total` counts the complete source array, even if an entry is not recognized as an image or video.
- The interfaces allow an optional vendor identifier and slug, but the utility functions require only the media-related fields.

## Source And Ownership

Vendor Media Stub belongs to the `@flamingo-stack/openframe-frontend-core` library consumed by OpenFrame OSS Frontend. The authoritative implementation, including the interfaces and helper behavior documented here, is the [vendor-media-stub.ts source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/vendor-media-stub.ts).

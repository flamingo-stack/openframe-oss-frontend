# Utils Media Type

The Utils Media Type module is the shared media-classification boundary for OpenFrame frontend applications. It defines the canonical image and video discriminator, identifies publishable media, classifies browser-selected files, partitions media collections, and creates stable keys for comparing media by name or content.

The module is implemented in the OpenFrame frontend core library and consumed at runtime by this repository's `apps/web` application through the `@flamingo-stack/openframe-frontend-core` artifact. The implementation is a leaf module with zero imports, which makes it suitable as the single source of truth for media predicates across uploaders, galleries, publishing flows, and media-management interfaces.

Source: [`media-type.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/media-type.ts)

## Module Scope

The Utils Media Type module covers two related concerns:

- **Media-row classification:** Determine whether a media row represents an image or video using its optional `media_type` field.
- **File and duplicate classification:** Determine the type of a browser-selected file and produce comparison keys that remain useful when filenames differ.

The module supports the two media types that a post can publish:

| Media Type | Canonical Value | Typical Sources |
| --- | --- | --- |
| Image | `image` | Images, photographs, illustrations, and supported image file extensions |
| Video | `video` | Video clips and supported video file extensions |

Unknown, missing, or unsupported media types are not treated as publishable media.

## Architecture Overview

The module has no local dependencies. It exposes constants and pure or browser-platform utility functions that can be consumed by higher-level upload, gallery, publishing, and presentation code.

```mermaid
flowchart LR
    App["OpenFrame Web Application"] --> Core["OpenFrame Frontend Core"]
    Core --> MediaType["Utils Media Type"]
    MediaType --> Classify["Media Row Predicates"]
    MediaType --> Files["File Classification"]
    MediaType --> Keys["Comparison Keys"]
    Classify --> Publishing["Publishing and Gallery Flows"]
    Files --> Uploaders["Uploaders and File Inputs"]
    Keys --> Deduplication["Duplicate Detection"]
```

The module's design centralizes the discriminator and avoids scattering literal comparisons such as `media_type === 'video'` throughout consumers. Because the module does not import application code, its behavior is independent of UI state, network clients, and framework-specific components.

## Public API

### `MEDIA_TYPE`

`MEDIA_TYPE` is the canonical immutable value map:

- `MEDIA_TYPE.IMAGE` is `image`.
- `MEDIA_TYPE.VIDEO` is `video`.

The map is also the source for `PublishableMediaType`, ensuring that the runtime values and the TypeScript union remain aligned.

### `PublishableMediaType`

`PublishableMediaType` is the type union derived from `MEDIA_TYPE`. It currently permits only `image` and `video`. It is used as the return type for successful file classification and as the narrowed result of `isPublishableMediaType`.

### `isVideoMedia`

`isVideoMedia(media)` returns `true` only when the supplied media-like object has `media_type` equal to `MEDIA_TYPE.VIDEO`.

The function accepts `null`, `undefined`, and objects with missing or nullable `media_type` values. All of those cases return `false` rather than throwing.

### `isImageMedia`

`isImageMedia(media)` follows the same null-safe behavior as `isVideoMedia`, returning `true` only for the canonical image discriminator.

### `isPublishableMediaType`

`isPublishableMediaType(mediaType)` checks whether a string-like value is one of the two publishable values. It is a TypeScript type guard, so a successful check narrows the value to `PublishableMediaType` for subsequent code.

This function is appropriate when the caller has a discriminator value rather than a complete media row.

### `partitionMediaByType`

`partitionMediaByType(media)` returns an object with two arrays:

- `videos`: media items identified by `isVideoMedia`.
- `images`: media items identified by `isImageMedia`.

Each array preserves the relative order of matching items from the input. The function does not mutate the input collection. Items with missing or unsupported types appear in neither output array.

The generic type parameter preserves the caller's media item shape in both result arrays.

### `fileMediaType`

`fileMediaType(file)` classifies a selected file and returns `image`, `video`, or `null`.

Classification uses a deliberate fallback sequence:

1. Normalize the browser-provided MIME type to lower case.
2. Treat values beginning with `image/` as images.
3. Treat values beginning with `video/` as videos.
4. If the MIME type is absent or unrecognized, inspect the lower-case filename extension.
5. Return `null` when neither the MIME type nor extension is supported.

The extension fallback is important for phone-originated HEIC and HEIF photos. Some browsers provide an empty or unhelpful MIME type for those files, even though the filename identifies the media as an image.

Supported image extensions are `jpg`, `jpeg`, `png`, `webp`, `gif`, `avif`, `svg`, `heic`, `heif`, `bmp`, and `tiff`. Supported video extensions are `mp4`, `mov`, `webm`, and `m4v`.

A recognized MIME type takes precedence over the filename extension. This means callers should use the returned classification rather than independently combining MIME and extension checks.

### `IMAGE_FILE_ACCEPT`

`IMAGE_FILE_ACCEPT` is the file-input accept value for image-oriented pickers:

```text
image/*,.heic,.heif
```

The explicit HEIC and HEIF suffixes supplement `image/*`, which can otherwise fail to expose those files in some browser and operating-system combinations.

### `MEDIA_FILE_ACCEPT`

`MEDIA_FILE_ACCEPT` extends `IMAGE_FILE_ACCEPT` with `video/*`:

```text
image/*,.heic,.heif,video/*
```

Use this value for file inputs that accept both pictures and videos so the picker behavior matches the runtime classification rules.

### `mediaNameKey`

`mediaNameKey(name)` creates a normalized name comparison key. It:

1. Removes query parameters and path prefixes.
2. Decodes percent-encoded characters.
3. Removes the final extension.
4. Removes a trailing hyphen followed by at least ten digits, which accommodates upload timestamps.
5. Converts the result to lower case.
6. Removes all characters other than ASCII letters and digits.

This key is intended for loose filename comparisons. It is not a cryptographic identity and should not be used as proof that two files have identical bytes.

### `fileContentKey`

`fileContentKey(file)` computes the SHA-256 digest of a `Blob`'s bytes and returns the digest as a lower-case hexadecimal string.

The implementation first uses `Blob.arrayBuffer()` when available. It falls back to `FileReader.readAsArrayBuffer()` for older WebKit environments and test DOMs that do not implement `Blob.arrayBuffer()`. The digest is then calculated with `crypto.subtle.digest('SHA-256', bytes)`.

This key is content-based: two selections of the same file produce the same key even if their names differ. Reading or digesting a file can reject, so callers should handle the returned promise and surface file-read or cryptographic failures appropriately.

## Classification Flow

The following flow describes the decision path for a selected file.

```mermaid
flowchart TD
    Start["Selected File"] --> Mime["Read and Normalize MIME Type"]
    Mime --> ImageMime{"Image MIME?"}
    ImageMime -->|"Yes"| Image["Return image"]
    ImageMime -->|"No"| VideoMime{"Video MIME?"}
    VideoMime -->|"Yes"| Video["Return video"]
    VideoMime -->|"No"| Extension["Read Lower-Case Extension"]
    Extension --> ImageExt{"Supported Image Extension?"}
    ImageExt -->|"Yes"| Image
    ImageExt -->|"No"| VideoExt{"Supported Video Extension?"}
    VideoExt -->|"Yes"| Video
    VideoExt -->|"No"| Unsupported["Return null"]
```

This flow deliberately distinguishes classification from acceptance. The accept constants help the browser present a useful picker, while `fileMediaType` remains the authoritative runtime decision for the file that was actually selected.

## Media Collection Flow

Media rows are classified by their `media_type` discriminator. Partitioning applies the same predicates used by individual checks, so collection-level and item-level behavior remain consistent.

```mermaid
sequenceDiagram
    participant Consumer as "Media Consumer"
    participant Utility as "Utils Media Type"
    participant Rows as "Media Rows"
    Consumer->>Utility: partitionMediaByType(rows)
    Utility->>Rows: Evaluate each media_type
    Rows-->>Utility: Image, video, or unknown result
    Utility-->>Consumer: Ordered videos and images
```

Unknown rows are excluded rather than assigned to an arbitrary bucket. This prevents unsupported media from being presented as publishable content by accident.

## Comparison And Duplicate Detection

The two key functions serve different levels of confidence:

| Key | Input | Identity Basis | Appropriate Use |
| --- | --- | --- | --- |
| `mediaNameKey` | File or media name | Normalized textual name | Loose matching, filename reconciliation, upload timestamp normalization |
| `fileContentKey` | `Blob` | SHA-256 of bytes | Content-based duplicate detection across different names |

A typical duplicate-checking flow can use the inexpensive name key first and the content key when a stronger comparison is needed.

```mermaid
flowchart TD
    Candidate["Candidate File"] --> NameKey["Create mediaNameKey"]
    NameKey --> NameMatch{"Name Key Match?"}
    NameMatch -->|"No"| NewFile["Treat as a distinct candidate"]
    NameMatch -->|"Yes"| ContentKey["Create fileContentKey"]
    ContentKey --> ContentMatch{"Content Key Match?"}
    ContentMatch -->|"Yes"| Duplicate["Treat as duplicate content"]
    ContentMatch -->|"No"| SameName["Same-name, different-content candidate"]
```

The module itself does not maintain a cache or decide how duplicate results are displayed. It supplies deterministic keys for the consuming workflow.

## Runtime And Type Safety Behavior

- Media-row predicates are null-safe and return booleans for all supported input states.
- `isPublishableMediaType` narrows only the two canonical values.
- `partitionMediaByType` preserves order and does not mutate the input.
- File classification is case-insensitive for both MIME types and filename extensions.
- Unsupported file types return `null`, allowing callers to reject them with application-specific messaging.
- Content hashing is asynchronous and depends on Web Crypto support through `crypto.subtle`.
- The FileReader fallback supports environments where `Blob.arrayBuffer()` is unavailable.

## Integration Guidance

### Use Canonical Predicates

Prefer `isImageMedia`, `isVideoMedia`, and `isPublishableMediaType` over repeating string comparisons. This keeps consumers aligned if the representation changes and makes null and unknown values behave consistently.

### Use Shared Accept Values

Use `IMAGE_FILE_ACCEPT` and `MEDIA_FILE_ACCEPT` for file-input configuration. Do not rely on `image/*` alone when HEIC or HEIF support is required.

### Validate Selected Files At Runtime

The browser's file picker is not a security or correctness boundary. After selection, call `fileMediaType` and handle `null` before beginning upload or publication.

### Choose The Correct Duplicate Key

Use `mediaNameKey` for name-oriented reconciliation and `fileContentKey` for byte-level identity. A matching name key alone does not prove that two files contain the same content.

### Handle Hashing Failures

Because `fileContentKey` returns a promise, consumers should handle rejected reads and unavailable cryptographic operations. The UI should distinguish an unreadable file from an unsupported media type.

## Boundaries And Non-Responsibilities

The Utils Media Type module does not:

- Upload files or issue network requests.
- Decode image or video content.
- Validate file size, dimensions, duration, or codec support.
- Persist media rows or duplicate indexes.
- Render media previews.
- Decide authorization or publication permissions.
- Guarantee that a browser can display every extension it classifies.

Those concerns belong to the higher-level uploader, media gallery, publishing, and backend validation flows that consume this library utility.

## Maintenance Considerations

When adding a new publishable media type, update the discriminator map, type guard, file-extension table, accept constants, partition behavior, and associated consumer expectations together. A new extension should be added only when the application can safely process the resulting media.

When changing filename normalization, consider encoded URLs, query strings, upload timestamps, case differences, punctuation, and names that contain multiple dots. When changing content hashing, preserve the hexadecimal representation and asynchronous contract unless all consumers are migrated.

The source implementation is maintained in the OpenFrame frontend core library at the verified source link above. This repository consumes the published frontend-core artifact rather than defining a local copy of the utility.

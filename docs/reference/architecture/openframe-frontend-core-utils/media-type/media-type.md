# Media Type

The Media Type module is the shared media-classification utility used by OpenFrame frontend applications. It is the single source of truth for the `media_type` discriminator on media records and for classifying files selected through upload controls.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/media-type.ts). It is intentionally a leaf module with zero imports, allowing uploaders, media presenters, and content workflows to share identical classification behavior without duplicating string comparisons.

## Purpose and Scope

Media Type provides four related capabilities:

- Defines the canonical `image` and `video` discriminator values.
- Tests media records for image and video membership.
- Validates whether a discriminator is publishable and narrows its TypeScript type.
- Classifies selected files using MIME type first and filename extension as a fallback.
- Creates stable filename and content keys for duplicate detection or correlation.
- Partitions a media collection into ordered video and image collections.
- Exposes file-input `accept` values for image-only and image-plus-video uploaders.

The module does not upload files, decode media, inspect file bytes to infer MIME types, or persist records. Those responsibilities remain with the consuming upload and storage workflows.

## Architecture Overview

Media Type has no internal dependencies. It is consumed as a small shared contract by application code that handles media rows and browser-selected files.

```mermaid
flowchart LR
    MediaRows["Media Records"] --> Predicates["Media Predicates"]
    SelectedFiles["Selected Files"] --> Classification["File Classification"]
    Classification --> Keys["Filename and Content Keys"]
    Predicates --> Partition["Ordered Partition"]
    Classification --> Uploaders["Uploaders and Media Workflows"]
    Partition --> Presenters["Media Presenters"]
    Keys --> Uploaders
    Constants["Canonical Constants"] --> Predicates
    Constants --> Classification
```

### Dependency Boundary

The implementation imports nothing. Its only external runtime assumptions are browser or compatible Web API primitives supplied by the caller:

- `Blob` and `File`-compatible objects for content hashing.
- `FileReader` as a fallback when `Blob.arrayBuffer()` is unavailable.
- `crypto.subtle.digest` for SHA-256 hashing.
- A file-like object containing `name` and optionally `type` for MIME and extension classification.

```mermaid
flowchart TD
    Consumer["Frontend Consumer"] --> MediaType["Media Type Module"]
    MediaType --> NoImports["No Project Imports"]
    MediaType --> BrowserApis["Browser APIs When Hashing"]
    BrowserApis --> ArrayBuffer["Blob ArrayBuffer"]
    BrowserApis --> FileReaderApi["FileReader Fallback"]
    BrowserApis --> SubtleCrypto["Web Crypto SHA-256"]
```

## Canonical Media Contract

### `MEDIA_TYPE`

`MEDIA_TYPE` is an immutable constant object containing the two supported publishable values:

| Key | Value | Meaning |
| --- | --- | --- |
| `IMAGE` | `image` | Still-image media |
| `VIDEO` | `video` | Video media |

The values are declared with `as const`, so TypeScript preserves the literal types rather than widening them to general strings.

### `PublishableMediaType`

`PublishableMediaType` is derived from `MEDIA_TYPE` and is therefore the union:

```typescript
'image' | 'video'
```

This type is used by `isPublishableMediaType` and `fileMediaType`. A `null` result from `fileMediaType` means that the file could not be classified as one of these two publishable types.

### Media Record Shape

The predicates accept any object compatible with the module's minimal internal shape:

```typescript
type MediaTyped = {
  media_type?: string | null;
};
```

The field is optional and nullable to accommodate incomplete records, API responses, and uninitialized media objects. Unknown discriminator values are treated as neither image nor video.

## Media Predicates

### `isVideoMedia`

`isVideoMedia(media)` returns `true` only when `media.media_type` equals `MEDIA_TYPE.VIDEO`, which is currently `video`.

It safely returns `false` for:

- `null` or `undefined` records.
- Records without `media_type`.
- Records with `null` or an unsupported discriminator.

### `isImageMedia`

`isImageMedia(media)` mirrors `isVideoMedia` and checks for `MEDIA_TYPE.IMAGE`, currently `image`. It has the same safe behavior for absent or unknown values.

### `isPublishableMediaType`

`isPublishableMediaType(mediaType)` checks whether an arbitrary string, `null`, or `undefined` is one of the two canonical values. It is a TypeScript type guard, so a successful check narrows the value to `PublishableMediaType`.

```typescript
function publishMedia(mediaType: string | null | undefined) {
  if (!isPublishableMediaType(mediaType)) return;

  // mediaType is narrowed to 'image' | 'video' here.
  publishWithType(mediaType);
}
```

The predicate deliberately validates only the discriminator. It does not verify that a record has a URL, bytes, dimensions, duration, or a publishable storage location.

## Partitioning Media Collections

### `partitionMediaByType`

`partitionMediaByType(media)` splits a read-only media list into two new arrays:

```typescript
type PartitionedMedia<T> = {
  videos: T[];
  images: T[];
};
```

The function applies the shared predicates through two `filter` operations. The original list is not mutated, and the relative order of matching items is retained within each output array.

```mermaid
flowchart TD
    Input["Read-only Media List"] --> VideoFilter["Filter with isVideoMedia"]
    Input --> ImageFilter["Filter with isImageMedia"]
    VideoFilter --> Videos["videos: T[]"]
    ImageFilter --> Images["images: T[]"]
    Videos --> Result["Partition Result"]
    Images --> Result
```

Consequences of the implementation:

- A video appears only in `videos`.
- An image appears only in `images`.
- An unsupported or missing `media_type` appears in neither output.
- Input order is preserved within each result.
- The function is generic and retains the concrete item type `T`.

## File Classification

### Accepted File Controls

The module exports two strings intended for file-input configuration:

| Constant | Value | Intended selection |
| --- | --- | --- |
| `IMAGE_FILE_ACCEPT` | `image/*,.heic,.heif` | Images, including explicitly named HEIC and HEIF extensions |
| `MEDIA_FILE_ACCEPT` | `image/*,.heic,.heif,video/*` | Images and videos |

The explicit HEIC and HEIF suffixes address browsers that do not report those phone-photo formats as ordinary `image/*` selections.

### `fileMediaType`

`fileMediaType(file)` returns `IMAGE`, `VIDEO`, or `null` for a file-like value with a `name` and optional `type`.

Classification follows this order:

1. Normalize the supplied MIME type to lowercase.
2. If the MIME type starts with `image/`, return `image`.
3. If the MIME type starts with `video/`, return `video`.
4. If the MIME type is empty or unrecognized, inspect the lowercase filename extension.
5. Return `image` for a supported image extension.
6. Return `video` for a supported video extension.
7. Return `null` when neither MIME type nor extension is recognized.

```mermaid
flowchart TD
    File["File-like Input"] --> Mime["Normalize MIME Type"]
    Mime --> ImageMime{{"Starts with image/?"}}
    ImageMime -->|"Yes"| ImageResult["Return image"]
    ImageMime -->|"No"| VideoMime{{"Starts with video/?"}}
    VideoMime -->|"Yes"| VideoResult["Return video"]
    VideoMime -->|"No"| Extension["Inspect Lowercase Extension"]
    Extension --> ImageExtension{{"Known Image Extension?"}}
    ImageExtension -->|"Yes"| ImageResult
    ImageExtension -->|"No"| VideoExtension{{"Known Video Extension?"}}
    VideoExtension -->|"Yes"| VideoResult
    VideoExtension -->|"No"| Unknown["Return null"]
```

#### Recognized Image Extensions

The fallback list includes:

- `jpg`
- `jpeg`
- `png`
- `webp`
- `gif`
- `avif`
- `svg`
- `heic`
- `heif`
- `bmp`
- `tiff`

#### Recognized Video Extensions

The fallback list includes:

- `mp4`
- `mov`
- `webm`
- `m4v`

MIME type takes precedence over the extension. For example, a file named with an image suffix but carrying a `video/*` MIME type is classified as video. This prioritizes the browser's declared content type when it is available, while still allowing extension-based fallback for formats such as HEIC when the browser reports an empty type.

## Media Identity Keys

### `mediaNameKey`

`mediaNameKey(name)` turns a media name or URL-like value into a normalized comparison key. The transformation is:

1. Remove query text after `?`.
2. Keep the final path segment after `/`.
3. Decode percent-encoded characters.
4. Remove the final extension.
5. Remove a trailing hyphen followed by at least ten digits, which represents an upload timestamp or similar generated suffix.
6. Lowercase the result.
7. Remove every character other than ASCII letters and digits.

Examples:

| Input | Result |
| --- | --- |
| `Hero Image.PNG` | `heroimage` |
| `folder/Team%20Photo.jpg?download=1` | `teamphoto` |
| `logo-1700000000000.webp` | `logo` |

The key is intended for name-based comparison, not cryptographic identity. Distinct files can intentionally produce the same name key.

### `fileContentKey`

`fileContentKey(file)` asynchronously computes the SHA-256 digest of a file's bytes and returns the digest as a lowercase hexadecimal string.

```mermaid
sequenceDiagram
    participant Caller
    participant Keyer as Media Type
    participant BlobApi as Blob API
    participant Reader as FileReader
    participant Crypto as Web Crypto

    Caller->>Keyer: fileContentKey(file)
    Keyer->>BlobApi: Request arrayBuffer()
    alt arrayBuffer is available
        BlobApi-->>Keyer: File bytes
    else arrayBuffer is unavailable
        Keyer->>Reader: readAsArrayBuffer(file)
        Reader-->>Keyer: File bytes or error
    end
    Keyer->>Crypto: digest(SHA-256, bytes)
    Crypto-->>Keyer: Digest bytes
    Keyer-->>Caller: Lowercase hexadecimal key
```

The function uses `Blob.arrayBuffer()` when available. For older WebKit environments and test DOM implementations without that method, it falls back to `FileReader.readAsArrayBuffer`. Read failures reject the returned promise with the reader's error when available, or with a generic error otherwise.

The resulting content key is independent of the filename, extension, or upload timestamp. Two byte-identical files therefore produce the same key, while a changed byte produces a different SHA-256 digest with the usual cryptographic assumptions.

## End-to-End Processing Flow

A typical media workflow combines the module's APIs without coupling them to a particular uploader or presenter.

```mermaid
flowchart LR
    Pick["User Selects Files"] --> Accept["File Input Accept Filter"]
    Accept --> Classify["fileMediaType"]
    Classify -->|"image or video"| Hash["fileContentKey"]
    Classify -->|"null"| Reject["Reject or Report Unsupported File"]
    Hash --> Name["mediaNameKey"]
    Name --> Compare["Compare Candidate Media"]
    Hash --> Compare
    Compare --> Upload["Uploader Decides Whether to Upload"]
    Upload --> Record["Persist Media Record"]
    Record --> Check["isImageMedia or isVideoMedia"]
    Check --> Partition["partitionMediaByType"]
    Partition --> Render["Render Ordered Media Groups"]
```

This flow describes how the utilities can be composed; the module itself does not enforce upload policy, perform deduplication, or persist records.

## Error and Edge-Case Behavior

| Situation | Behavior |
| --- | --- |
| Media record is `null` or `undefined` | Image and video predicates return `false` |
| `media_type` is missing or unknown | Predicates return `false`; partitioning excludes the item |
| MIME type is uppercase | Lowercased before classification |
| MIME type is empty or unknown | Filename extension is used as fallback |
| Filename has no extension | `fileMediaType` returns `null` unless MIME type classifies it |
| Filename has query parameters | `mediaNameKey` ignores the query portion |
| Filename is URL-encoded | `mediaNameKey` decodes the selected path segment |
| File has no `arrayBuffer` method | `fileContentKey` uses `FileReader` |
| File reading fails | `fileContentKey` rejects its promise |
| Web Crypto is unavailable or fails | The digest operation rejects according to the runtime's `crypto.subtle` behavior |

## Usage Guidance

Use the module's constants and predicates rather than repeating literal comparisons such as `media_type === 'video'`. This keeps record classification and future changes centralized.

Recommended practices:

- Use `IMAGE_FILE_ACCEPT` or `MEDIA_FILE_ACCEPT` for matching file-input intent.
- Call `fileMediaType` before upload validation when a workflow accepts browser-selected files.
- Use `isPublishableMediaType` when narrowing an API value before passing it to publish logic.
- Use `isImageMedia` and `isVideoMedia` for existing media records.
- Use `partitionMediaByType` when a view needs separate image and video collections.
- Use `mediaNameKey` for tolerant, human-oriented name comparison.
- Use `fileContentKey` for content-based identity when the actual bytes must be compared.
- Treat `null` from `fileMediaType` as an unsupported or unresolved classification rather than guessing.

## Testing Considerations

Tests for consumers of Media Type should cover both the canonical path and the fallback paths:

- Canonical `image` and `video` discriminator values.
- Nullish, missing, and unknown media records.
- MIME type classification with uppercase values.
- Extension classification when MIME type is empty.
- HEIC and HEIF files with an empty MIME type.
- Unsupported extensions and extensionless files.
- Preservation of order during partitioning.
- Removal of query strings, extensions, timestamps, and punctuation from name keys.
- Content-key equality for identical bytes with different names.
- The `FileReader` fallback in an environment without `Blob.arrayBuffer()`.
- Rejection when file reading fails.

## Source and Ownership

The implementation documented here is defined in the OpenFrame OSS Library rather than directly in this frontend repository:

- [Media Type source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/media-type.ts)
- Consumed artifact: `@flamingo-stack/openframe-frontend-core`

Changes to the discriminator values, recognized extensions, normalization rules, or hashing behavior should be made in the library source and then consumed through the frontend's pinned library dependency.

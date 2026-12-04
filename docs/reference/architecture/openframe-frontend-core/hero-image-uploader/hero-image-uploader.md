# Hero Image Uploader

The Hero Image Uploader is a reusable client-side React component from the `@flamingo-stack/openframe-frontend-core` library. It provides a dashed hero-image picker with client-side validation, optional immediate upload, deferred preview support, replacement, removal, progress feedback, and toast-based error reporting.

The OpenFrame OSS Frontend consumes this component from the OpenFrame frontend core artifact. The implementation is maintained in the library source file [`hero-image-uploader.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/hero-image-uploader.tsx).

## Purpose and Scope

Hero Image Uploader standardizes cover-image selection for editors and other authenticated or unauthenticated flows. It owns the browser-facing interaction and upload lifecycle, while the parent owns the resulting URL or data URL through the `onChange` callback.

The component supports two persistence strategies:

- **Immediate upload:** Sends the selected file to `uploadEndpoint`, or delegates the upload to `onUpload`.
- **Deferred upload:** Converts the selected file to a base64 data URL and returns it without making a network request.

It does not persist the image URL itself, define an API route, or manage application-level form submission. Those responsibilities remain with the caller.

## Architecture Overview

Hero Image Uploader is a leaf UI component with a small set of injected boundaries. Browser file selection and local validation happen inside the component. Network persistence and deletion can either use the component's default behavior or be supplied by the caller.

```mermaid
flowchart LR
    Parent["Parent Form or Editor"] -->|"imageUrl and callbacks"| Uploader["Hero Image Uploader"]
    Uploader --> Input["Hidden File Input"]
    Uploader --> Preview["Image Preview"]
    Uploader --> Toast["Toast Notifications"]
    Uploader -->|"default POST"| Endpoint["Caller-Supplied Upload Endpoint"]
    Uploader -->|"optional custom handler"| CustomUpload["onUpload Handler"]
    Uploader -->|"optional custom handler"| CustomDelete["onDelete Handler"]
    Endpoint --> Response["Upload Response"]
    Response --> Uploader
    Uploader -->|"onChange(url or undefined)"| Parent
```

### Library Ownership

The component belongs to `openframe-oss-lib`, not to an application-specific route. The frontend application uses the published `@flamingo-stack/openframe-frontend-core` package and supplies the upload endpoint or handlers appropriate to its deployment.

The implementation directly uses these library-level concerns:

- The Next image shim for rendering the selected image.
- The toast hook for validation and upload errors.
- Shared image sizing for the `sizes` attribute.
- Shared media-type constants for the file input's `accept` attribute.
- Shared error formatting for human-readable failure messages.
- The library Button component for replace and remove actions.

## Component Contract

The public component is `HeroImageUploader`.

| Prop | Type | Default | Description |
|---|---|---:|---|
| `imageUrl` | `string \| undefined` | — | Existing image URL. When present, the component renders the image state; when absent, it renders the upload drop-zone appearance. |
| `onChange` | `(url: string \| undefined) => void` | required | Receives the uploaded URL, a deferred data URL, or `undefined` after removal. |
| `uploadEndpoint` | `string` | required | Endpoint used by the default upload implementation. It is not used when `deferUpload` is true or when `onUpload` is supplied. |
| `height` | `number \| string` | `300` | Drop-zone and preview height. Numbers are converted to pixels; strings are passed through as CSS values. |
| `objectFit` | `'cover' \| 'contain' \| 'fill' \| 'none' \| 'scale-down'` | `'cover'` | CSS object-fit mode applied to the preview image. |
| `showReplaceButton` | `boolean` | `true` | Controls whether the replace button appears over an existing image. |
| `deferUpload` | `boolean` | `false` | Returns a base64 data URL preview instead of uploading the file. |
| `onUpload` | `(file: File) => Promise<string>` | — | Optional custom upload implementation. Its resolved string is treated as the uploaded image URL. |
| `onDelete` | `() => Promise<void>` | — | Optional custom deletion implementation. The image is cleared only after this handler resolves successfully. |

`uploadEndpoint` is required by the TypeScript contract even when a caller uses deferred uploads or custom upload and delete handlers. This keeps the component contract consistent across usage modes.

## Render States

The component has two primary visual states, selected from the presence of `imageUrl`.

### Empty State

When `imageUrl` is absent, the component renders a dashed, clickable upload surface. It displays:

- An image icon.
- An upload-cover-image label.
- Instructions to click or drag and drop.
- Supported image formats and the 5 MB limit.
- A spinner while an upload or deferred file read is in progress.

The implementation attaches a click handler to open the hidden file input. It does not define drag-and-drop event handlers; the instructional copy describes the intended surface affordance, while the implemented interaction is click-to-select.

### Image State

When `imageUrl` is present, the component renders an optimized-image-compatible preview using the library's image shim. The preview:

- Uses `fill` layout and the shared `IMAGE_SLOT.full` size hint.
- Uses `unoptimized` rendering.
- Applies the requested `objectFit` value.
- Uses `Cover` as its alternative text.
- Reveals action buttons on hover through an overlay.

The overlay can contain a replace button and always contains a remove button. The replace button is omitted when `showReplaceButton` is false.

```mermaid
stateDiagram-v2
    [*] --> Empty
    Empty --> Reading: "deferUpload selected"
    Empty --> Uploading: "Immediate upload selected"
    Empty --> Empty: "Validation rejected"
    Reading --> Image: "FileReader succeeds"
    Reading --> Empty: "FileReader fails"
    Uploading --> Image: "Upload succeeds"
    Uploading --> Empty: "Upload fails"
    Image --> Empty: "Removal succeeds or no delete handler"
    Image --> Uploading: "Replace selected"
```

## File Validation

Validation occurs before either reading or uploading the file. A missing file is ignored.

The accepted runtime MIME types are:

- `image/jpeg`
- `image/jpg`
- `image/png`
- `image/webp`
- `image/gif`

Files larger than 5 MiB are rejected. Rejections produce destructive toast notifications and do not call `onChange`.

The file input's browser-level `accept` attribute comes from the shared `IMAGE_FILE_ACCEPT` constant. The explicit runtime checks remain authoritative because browser file-picker filtering does not prevent all invalid input sources.

## Upload and Preview Flows

### Immediate Upload

The default upload flow creates a `FormData` object with the selected file under the `file` field and sends a `POST` request to `uploadEndpoint`. A non-successful HTTP response produces an upload error.

The component accepts three response envelopes through `readUploadedUrl`:

| Response shape | Extracted value |
|---|---|
| `{ data: { url: string } }` | `data.url` |
| `{ url: string }` | `url` |
| `{ file_url: string }` | `file_url` |

If no non-empty string can be extracted, the component reports an invalid upload response. On success, it calls `onChange` with the extracted URL.

```mermaid
flowchart TD
    Select["User Selects File"] --> Validate["Validate MIME Type and Size"]
    Validate -->|"Invalid"| Reject["Show Destructive Toast"]
    Validate -->|"Valid"| CustomCheck{{"Custom Upload Handler?"}}
    CustomCheck -->|"Yes"| Custom["Await onUpload(file)"]
    CustomCheck -->|"No"| FormDataStep["Build FormData with file"]
    FormDataStep --> Post["POST to uploadEndpoint"]
    Post --> Status{{"HTTP Success?"}}
    Status -->|"No"| Failure["Show Upload Error"]
    Status -->|"Yes"| Parse["Parse JSON Response"]
    Parse --> Extract["Extract data.url, url, or file_url"]
    Extract --> UrlCheck{{"Usable URL?"}}
    UrlCheck -->|"No"| Invalid["Show Invalid Response Error"]
    UrlCheck -->|"Yes"| Changed["Call onChange(uploaded URL)"]
    Custom --> Changed
```

### Deferred Upload

When `deferUpload` is true, the component does not call `fetch`, `onUpload`, or `uploadEndpoint`. Instead, it uses `FileReader.readAsDataURL` and calls `onChange` with the resulting data URL when reading completes.

This mode is useful when a parent needs to preview or store the image locally and perform persistence later. A successful read transitions the caller's value to a data URL; the component does not convert that data URL into a remote URL by itself.

### Replacement

Replacing an existing image opens the same hidden file input used by the empty state. A successful replacement calls `onChange` with the new URL or data URL. The previous value is not explicitly deleted as part of replacement; callers that need remote cleanup must coordinate that behavior through their own upload and deletion logic.

### Removal

When `onDelete` is absent, removal immediately calls `onChange(undefined)`. When `onDelete` is present, the component awaits it first:

1. If the handler resolves, the component calls `onChange(undefined)`.
2. If the handler rejects, the component returns without clearing the current image.
3. The component does not display a deletion toast; the custom handler is expected to report its own errors.

## Interaction and State Management

The component maintains only one internal state value, `uploading`. It also keeps a ref to the hidden file input so buttons and the upload surface can open the native file picker.

`uploading` is set while:

- A deferred `FileReader` operation is running.
- A custom upload handler is pending.
- The default `fetch` upload is pending.

The file input value is cleared after deferred reads and upload attempts. This allows users to select the same file again after an operation completes. Validation returns before the upload lifecycle begins, so invalid selections are not part of the uploading state.

```mermaid
sequenceDiagram
    participant User
    participant Component
    participant Browser
    participant Server
    participant Parent
    User->>Component: Click upload or replace
    Component->>Browser: Open hidden file input
    Browser-->>Component: Selected File
    Component->>Component: Validate type and size
    alt Deferred preview
        Component->>Browser: Read file as data URL
        Browser-->>Component: Data URL
        Component-->>Parent: onChange(data URL)
    else Immediate upload
        Component->>Server: POST multipart file
        Server-->>Component: JSON upload response
        Component->>Component: Extract stored URL
        Component-->>Parent: onChange(stored URL)
    end
    Component->>Component: Clear input value
```

## Error Handling

Errors are handled locally and surfaced through the toast hook unless a custom deletion handler owns the error.

| Condition | User feedback | Value update |
|---|---|---|
| Unsupported MIME type | `Invalid file` destructive toast | No change |
| File over 5 MiB | `File too large` destructive toast | No change |
| FileReader error | `File error` destructive toast | No change |
| File processing exception | Formatted `File error` destructive toast | No change |
| Non-successful upload response | Formatted `Upload error` destructive toast | No change |
| Missing URL in upload response | `Invalid upload response` through upload error handling | No change |
| Custom upload rejection | Formatted `Upload error` destructive toast | No change |
| Custom delete rejection | No component toast | Existing image remains |

The shared `errorMessage` utility supplies a readable description when an exception contains useful information and falls back to a component-specific default otherwise.

## Layout and Styling Behavior

The outer container is full width, full height within its parent, and constrained by a minimum height of 300 pixels. The supplied `height` value is applied to both the empty upload surface and the populated preview:

- A numeric value such as `300` becomes `300px`.
- A string such as `100%` is passed through unchanged.

The populated preview uses a square aspect ratio on smaller layouts and switches to the supplied height on medium and larger layouts. The overlay is hidden until the image container is hovered. The empty state uses the OpenFrame design-system border, background, accent, and text classes.

## Integration Guidance

A parent editor should treat `onChange` as the source of truth for the image field. A typical integration should:

1. Pass the current persisted image URL as `imageUrl`.
2. Provide an upload endpoint or an authenticated `onUpload` function.
3. Store the URL received by `onChange` in the editor state.
4. Provide `onDelete` when remote deletion must happen before clearing the field.
5. Use `deferUpload` only when the parent intentionally supports local data URL previews and later persistence.
6. Decide how to handle replacement of an existing remote asset, because replacement itself does not invoke `onDelete` for the old image.

The component does not prescribe authentication headers. Applications requiring authenticated uploads should use `onUpload`, which keeps credentials and request construction outside this reusable UI component.

## Security and Resource Considerations

The component limits file type and size before reading or uploading, reducing accidental large uploads and common unsupported formats. It does not perform content inspection, image sanitization, server-side authorization, or URL trust validation. Those controls belong at the upload service and application boundary.

Deferred mode stores the complete image in a base64 data URL, which is larger than the original binary representation. Callers should avoid placing large data URLs in long-lived URL state or sending them through APIs without an explicit design for that payload.

## Testing Considerations

Tests for an integration using Hero Image Uploader should cover:

- Accepted JPEG, PNG, WebP, and GIF files.
- Rejection of unsupported MIME types.
- Rejection of files larger than 5 MiB.
- Default multipart `POST` behavior.
- All three supported upload response envelopes.
- Invalid upload responses and failed HTTP responses.
- Custom `onUpload` precedence over the default fetch path.
- Deferred data URL generation without a network request.
- Removal with and without `onDelete`.
- Preservation of the current image when `onDelete` rejects.
- Resetting the input so the same file can be selected again.
- Preview rendering with each supported `objectFit` value and custom height.

## Source Reference

- [Hero Image Uploader implementation in OpenFrame frontend core](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/hero-image-uploader.tsx)

# Ui Image Uploader

The Ui Image Uploader is a reusable client-side image selection and preview control supplied by the `@flamingo-stack/openframe-frontend-core` artifact. It provides a dashed dropzone, hidden file input, drag-and-drop handling, keyboard activation, client-side validation, authenticated-image preview support, and replace or remove actions.

The component does not upload files itself. After a valid file is selected or dropped, it calls the consumer-provided `onChange` callback with the `File` object. The surrounding application is responsible for persistence, upload progress, and updating `value` with the resulting remote, blob, or data URL.

## Module Scope

- **Artifact:** `@flamingo-stack/openframe-frontend-core`
- **Source component:** `ImageUploader`
- **Documented core identity:** `ImageUploaderProps`
- **Source:** [Image Uploader implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/image-uploader.tsx)
- **Execution context:** Client component, because it uses React state, refs, browser file events, and a programmatic file-input click.

## Responsibilities

The Ui Image Uploader owns presentation and local interaction concerns:

1. Render an empty dropzone or an image preview.
2. Open the browser file picker when the empty state is clicked or activated with the keyboard.
3. Accept the first selected or dropped file.
4. Validate the file type and byte size before notifying the consumer.
5. Display internal validation errors through the field wrapper.
6. Resolve authenticated image URLs for preview rendering.
7. Expose replace and optional remove actions when an image exists.
8. Suppress interaction while disabled or loading.

The component intentionally does not own server state. It does not perform a network upload, retry a failed upload, transform the image, or call `onRemove` automatically after a validation failure.

## Architecture Overview

The component is a presentation boundary between browser file events and an application-managed upload flow.

```mermaid
flowchart LR
    Consumer["Application Form"] --> Props["ImageUploaderProps"]
    Props --> Uploader["ImageUploader"]
    Uploader --> Input["Hidden File Input"]
    Uploader --> Dropzone["Dropzone And Preview"]
    Uploader --> AuthImage["Authenticated Image Resolver"]
    Uploader --> Field["Field Wrapper"]
    Input --> Validation["Type And Size Validation"]
    Dropzone --> Validation
    Validation -->|"valid File"| Change["onChange Callback"]
    Change --> Upload["Application Upload Logic"]
    Upload --> Value["Updated value"]
    Value --> Uploader
```

### Dependency Roles

| Dependency | Role in the Ui Image Uploader |
|---|---|
| React `useRef` and `useState` | Stores the file input reference, drag state, pressed state, and validation error. |
| `Image` embed shim | Renders the selected image using the shared image abstraction. |
| `useAuthedImageSrc` | Converts protected image URLs to a browser-loadable preview source when required, while passing through local blob and data URLs. |
| `IMAGE_SLOT` | Supplies the responsive `sizes` value for the preview image. |
| `fileMediaType` and `IMAGE_FILE_ACCEPT` | Provide shared media classification and the default accepted image types. |
| `FieldWrapper` | Renders the optional field label and current error state around the dropzone. |
| `Button` | Provides the replace and remove action button behavior and visual treatment. |
| Image, trash, refresh, and loader icons | Communicate upload, remove, replace, and loading states. |

## Component States

The visible state is derived from the controlled `value`, interaction flags, and loading state.

```mermaid
stateDiagram-v2
    [*] --> Empty
    Empty --> Empty: Invalid selection or drop
    Empty --> Uploading: Valid file and consumer starts upload
    Empty --> Preview: Consumer supplies value
    Uploading --> Preview: Consumer supplies uploaded value
    Uploading --> Empty: Consumer clears value
    Preview --> Uploading: Replace action and consumer starts upload
    Preview --> Empty: Remove action clears value
    Preview --> Preview: Replace action with unresolved value
```

The implementation distinguishes these conditions:

- **Empty:** `value` is absent and the component displays the image-plus icon, label, description, and hint.
- **Preview:** `value` is truthy and the component displays the preview surface and action controls.
- **Loading:** `loading` is true. The empty state becomes a centered spinner; the preview state receives a full-surface overlay spinner.
- **Disabled:** `disabled` is true. Interaction is blocked and the surface is visually muted.
- **Drag active:** A drag is over the empty dropzone, so the border and background use the active styling.
- **Validation error:** The most recent selection failed type or size validation. The component returns to the current empty or preview presentation and exposes the error through `FieldWrapper`.

## Data Flow

```mermaid
sequenceDiagram
    participant User
    participant Uploader as ImageUploader
    participant Browser
    participant App as Application
    participant Storage as Upload Service

    User->>Uploader: Click, press Enter or Space, or drop a file
    Uploader->>Browser: Open picker or read dropped files
    Browser-->>Uploader: First File candidate
    Uploader->>Uploader: Validate accepted type and maximum size
    alt Candidate is invalid
        Uploader-->>User: Show validation error
    else Candidate is valid
        Uploader->>App: onChange(file)
        App->>Storage: Upload file
        Storage-->>App: Remote image URL or local preview URL
        App->>Uploader: Update value
        Uploader->>Uploader: Resolve preview source and render image
    end
```

Only the first file is processed. For picker selection, the input value is cleared after handling so selecting the same file again can trigger another change event.

## Public API

The public API is represented by `ImageUploaderProps`.

### Value And Callbacks

| Prop | Type | Default | Description |
|---|---|---|---|
| `value` | `string` | `undefined` | Current remote, blob, or data URL. A truthy value selects preview mode. |
| `onChange` | `(file: File) => void` | Required | Receives a valid selected or dropped file. The consumer performs the upload. |
| `onRemove` | `() => void` | `undefined` | Called by the remove action. Omitting it hides the remove button. |

### Validation And Empty-State Copy

| Prop | Type | Default | Description |
|---|---|---|---|
| `accept` | `string` | Shared image accept value | Comma-separated MIME patterns or file extensions used by both the input and local validation. |
| `maxSize` | `number` | `25 * 1024 * 1024` | Maximum file size in bytes. |
| `label` | `string` | `Cover Image` | Primary empty-state label. |
| `description` | `string` | `(Click Here or Drag and Drop)` | Secondary empty-state description. |
| `hint` | `ReactNode \| null` | Derived from `maxSize` | Hint below the description. Passing `null` hides it. |

When `hint` is omitted, the component displays a formatted maximum-size message such as `Max. size: 25MB`.

### Field And Interaction State

| Prop | Type | Default | Description |
|---|---|---|---|
| `fieldLabel` | `string` | `undefined` | Label rendered above the control by `FieldWrapper`. |
| `labelVariant` | `'default' \| 'large'` | `undefined` | Label scale passed to `FieldWrapper`. |
| `disabled` | `boolean` | `false` | Disables selection, dropping, replacement, removal, and keyboard activation. |
| `loading` | `boolean` | `false` | Disables interaction and displays a spinner. |
| `error` | `string` | `undefined` | External error message. Internal validation errors take precedence when present. |
| `className` | `string` | `undefined` | Additional class name for the `FieldWrapper` root. |
| `dropzoneClassName` | `string` | `undefined` | Additional class name merged last on the dropzone, allowing sizing overrides. |

### Preview Presentation

| Prop | Type | Default | Description |
|---|---|---|---|
| `aspectRatio` | `string` | Fixed height | CSS aspect-ratio value such as `16 / 9` or `1 / 1`. When supplied, it replaces the default fixed height. |
| `objectFit` | `'cover' \| 'contain' \| 'fill' \| 'none' \| 'scale-down'` | `cover` | CSS object-fit behavior for the preview. |
| `alt` | `string` | `Uploaded image` | Alternative text passed to the preview image. |

## Validation Behavior

Validation runs in `validateAndEmit` before `onChange` is called:

1. If no file is supplied, the function returns without changing state.
2. Any previous internal validation error is cleared.
3. The file is tested against `accept`.
4. The file size is compared with `maxSize`.
5. If either check fails, an internal error is stored and the callback is not called.
6. If both checks pass, the file is passed to `onChange`.

### Accepted-Type Matching

The accepted string is split on commas, trimmed, lowercased, and evaluated against the first file. Matching supports:

- An empty accept value or `*/*`, which accepts every file.
- Extensions such as `.png`, matched against the lowercased filename.
- Wildcard MIME patterns such as `image/*`.
- Exact MIME types such as `image/png`.

For wildcard image or video patterns, the shared `fileMediaType` fallback is used when the browser does not provide a MIME type. This allows file extensions such as HEIC to remain classifiable when browser metadata is incomplete.

The component reports two internal validation messages:

- `Unsupported file type`
- `File exceeds maximum size of <formatted size>`

The input element also receives `accept`, so the browser picker can filter candidates. That browser filtering is supplemental; local validation remains authoritative for both picker and drag-and-drop paths.

## Interaction And Accessibility

The empty dropzone behaves as a button-like control:

- It has `role="button"` only when no image is present.
- It receives `tabIndex=0` only when empty and interactive.
- `Enter` and `Space` open the file picker.
- Pointer clicks open the picker when the component is empty.
- Drag events prevent default browser behavior and stop propagation.
- `aria-disabled` communicates disabled or loading state when interaction is unavailable.

When an image is present, the root no longer acts as the picker trigger. Instead, explicit action buttons are rendered:

- **Replace image:** Opens the file picker and is disabled when interaction is unavailable.
- **Remove image:** Appears only when `onRemove` is supplied and invokes that callback.

The action buttons stop event propagation so their clicks do not activate a surrounding dropzone handler. The preview image is marked `pointer-events-none`, keeping pointer interaction focused on the action controls.

Consumers should provide a meaningful `alt` value when the uploaded image conveys information. If the image is purely decorative, the consuming accessibility policy should determine whether the default text should be replaced.

## Preview And Authentication Behavior

The component uses the caller's `value` to decide whether preview chrome should be shown, but it uses `useAuthedImageSrc(value)` to obtain the actual image source. This distinction avoids a transient empty-state flash while an authenticated image URL is being resolved.

The preview image is rendered with:

- A fill layout inside an overflow-hidden rounded frame.
- `sizes={IMAGE_SLOT.full}` for the shared responsive image sizing policy.
- `unoptimized`, because authenticated bearer-mode resolution can produce a `blob:` URL that an image optimizer cannot fetch.
- The selected `objectFit` class.

Remote URLs, blob URLs, and data URLs are therefore supported at the component boundary, while authentication and URL fetching remain encapsulated in the shared hook.

## Styling And Layout

The dropzone uses a full-width flex column with a dashed border, rounded corners, shared spacing tokens, and transition styling. Its default empty-state height is `h-44`. Supplying `aspectRatio` removes that default height and applies the provided CSS ratio instead.

The class merge order is significant:

1. Base layout and border classes are applied.
2. State-specific classes are selected for preview, empty, active drag, disabled, and hover states.
3. `dropzoneClassName` is merged last.

This allows a consumer to override built-in sizing or other utility classes without changing the component implementation. The `className` prop affects the outer field wrapper rather than the dropzone itself.

## Consumer Integration Pattern

The following example shows the intended controlled integration. The upload implementation is deliberately application-owned.

```tsx
import { useState } from 'react';
import { ImageUploader } from '@flamingo-stack/openframe-frontend-core';

export function CoverImageField() {
  const [imageUrl, setImageUrl] = useState<string>();
  const [loading, setLoading] = useState(false);

  async function handleChange(file: File) {
    setLoading(true);
    try {
      const uploadedUrl = await uploadCoverImage(file);
      setImageUrl(uploadedUrl);
    } finally {
      setLoading(false);
    }
  }

  return (
    <ImageUploader
      fieldLabel="Cover image"
      value={imageUrl}
      onChange={handleChange}
      onRemove={() => setImageUrl(undefined)}
      loading={loading}
      aspectRatio="16 / 9"
      alt="Selected cover image"
    />
  );
}
```

The example assumes that `uploadCoverImage` belongs to the consuming application. The Ui Image Uploader should receive the resulting URL only after the consumer has decided that the upload succeeded.

## Error And Loading Coordination

The component supports two error channels:

- **Internal validation error:** Generated locally after a type or size failure.
- **External error:** Supplied through `error`, typically by the upload workflow or form validation.

The displayed value is `error || validationError`, so an internal validation error takes precedence whenever it exists. Consumers should clear or replace the external error in response to a new upload attempt if they want the server error to disappear immediately.

Loading is also consumer-controlled. A common sequence is:

1. Receive a valid file through `onChange`.
2. Set `loading` to true.
3. Upload the file and handle the result.
4. Set `value` to the accepted preview URL.
5. Set `loading` to false.

If loading is true without a value, the empty-state content is replaced by a spinner. If loading is true with a value, the current preview remains visible beneath a dark overlay spinner.

## Edge Cases And Maintenance Notes

- Only the first selected or dropped file is considered.
- The file input is reset after picker handling, including invalid selections, so the same file can be selected again.
- A dropped file is validated but does not reset the hidden input because no picker change event is involved.
- `value` controls preview mode; an upload in progress can continue to show the previous image until the consumer changes it.
- Omitting `onRemove` removes the remove action rather than making removal a no-op button.
- `disabled` and `loading` both make the component non-interactive; loading additionally communicates progress with a spinner.
- `dropzoneClassName` can override default height only when the component is not using `aspectRatio`. When `aspectRatio` is supplied, the browser ratio remains the primary sizing constraint.
- Authentication-aware preview resolution is not the same as upload authorization. The consumer still owns upload credentials and error handling.
- The component does not revoke object URLs. If the consumer creates blob URLs, the consumer should manage their lifecycle.

## Testing Considerations

Tests for consumers or maintainers should cover:

1. Rendering the empty state with default and customized copy.
2. Picker selection of a valid image and invocation of `onChange`.
3. Drag-and-drop selection of a valid image.
4. Rejection of an unsupported extension or MIME type.
5. Rejection of a file larger than `maxSize`.
6. Resetting the picker so the same file can be selected again.
7. Keyboard activation with `Enter` and `Space`.
8. No interaction while disabled or loading.
9. Preview rendering from remote, blob, and data URLs.
10. Replace and optional remove actions.
11. External error rendering and precedence against internal validation errors.
12. Aspect-ratio and object-fit presentation options.

## Operational Boundaries

The Ui Image Uploader is a shared library control, not an application upload service. Changes to this module can affect forms across the OpenFrame frontend ecosystem, especially any consumer that depends on the published `@flamingo-stack/openframe-frontend-core` artifact. Keep upload transport, authorization policy, persistence, retry strategy, and server-side validation in the consuming application or its API layer.

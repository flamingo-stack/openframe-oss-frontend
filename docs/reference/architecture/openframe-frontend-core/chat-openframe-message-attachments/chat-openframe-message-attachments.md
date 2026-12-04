# Chat Openframe Message Attachments

The Chat Openframe Message Attachments module renders the files attached to a sent OpenFrame chat message. It separates ordinary files from images, preserves the attachment order supplied by the caller, resolves missing image previews through a host callback, and provides image lightbox and download interactions.

The module is implemented by `OpenFrameMessageAttachments` and its public `OpenFrameMessageAttachmentsProps` contract in the `@flamingo-stack/openframe-frontend-core` artifact. The application consumes that artifact at version `0.0.977` through the package preview URL recorded for this repository.

Source: [openframe-message-attachments.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/openframe-message-attachments.tsx)

## Purpose and Scope

The module is the presentation layer for attachments already associated with a sent Mingo or Fae message. It does not upload files, construct attachment URLs, sign downloads, or define attachment metadata. Those responsibilities remain with the host application and the shared chat attachment protocol.

Its responsibilities are to:

- Render non-image attachments as file tiles.
- Render image attachments as fixed-size thumbnail buttons.
- Ask the host for a signed preview when an image has no `thumbnailUrl` or `previewUrl`.
- Keep unresolved image positions in the image grid while a preview is pending.
- Treat an image as a file when preview resolution fails or produces no usable picture.
- Open viewable images in `ImageGalleryModal`.
- Delegate attachment opening and downloading to the host through `onOpenAttachment`.
- Provide keyboard-accessible thumbnail controls through the shared `Button` component.

## Architecture Overview

The module sits between the chat message model and host-specific attachment operations. Shared protocol types describe the attachment, shared hooks manage preview resolution and image fallback, and shared UI components provide file tiles, image buttons, loading skeletons, and the lightbox.

```mermaid
flowchart TD
    Message["Sent OpenFrame message"] --> Attachments["OpenFrameMessageAttachments"]
    Attachments --> Classify["Classify files and images"]
    Classify --> FileTiles["OpenFrameAttachmentTile"]
    Classify --> ImageGrid["Sent image grid"]
    ImageGrid --> PreviewHook["useOpenFrameAttachmentPreviews"]
    PreviewHook --> HostPreview["Host resolveAttachmentPreview callback"]
    ImageGrid --> Gallery["ImageGalleryModal"]
    FileTiles --> HostOpen["Host onOpenAttachment callback"]
    Gallery --> HostOpen
    ImageGrid --> ImageFallback["useImageFallback"]
```

The component is intentionally host-neutral. A thumbnail URL is passed to the boxed shared `Image` component, allowing the host's image configuration and authentication behavior to remain in control. The module does not derive a storage path or invent a URL from attachment fields.

## Public API

### OpenFrameMessageAttachmentsProps

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `attachments` | `readonly OpenFrameMessageAttachment[]` | Required | Attachments to render. An empty array produces no output. |
| `align` | `'start' \| 'end'` | `'end'` | Controls whether file and image rows are aligned to the start or end of the message bubble. `end` represents the viewer's own right-aligned message. |
| `onOpenAttachment` | `(attachment: OpenFrameMessageAttachment) => void` | Optional | Host callback for opening or downloading a non-image attachment, and for downloading an image from the gallery. |
| `resolveAttachmentPreview` | `(attachment: OpenFrameMessageAttachment) => Promise<string>` | Optional | Host callback that returns a signed preview address for an image without its own preview address. |
| `className` | `string` | Optional | Additional class names for the outer attachment grid. |

`OpenFrameMessageAttachment` comes from the shared attachment profile protocol. The implementation reads the attachment identifier, name, media type, optional size, optional thumbnail address, and optional preview address.

## Rendering Model

The component uses three derived collections:

1. `files` contains attachments that cannot currently be drawn as image previews.
2. `images` contains images with a usable picture and images waiting for host preview resolution.
3. `viewable` contains only image entries with a usable picture and therefore indexes the lightbox.

This distinction prevents the grid from jumping while a signed preview is being resolved. A pending image occupies its intended position with a skeleton. If resolution fails, the image leaves the grid and is rendered as a regular file tile instead.

```mermaid
flowchart TD
    Input["Attachment list"] --> ImageCheck{"Image media type?"}
    ImageCheck -->|"No"| File["File tile"]
    ImageCheck -->|"Yes"| PictureCheck{"Own picture available?"}
    PictureCheck -->|"Yes"| Thumbnail["Image thumbnail"]
    PictureCheck -->|"No"| Resolve["Resolve host preview"]
    Resolve -->|"Pending"| Skeleton["Pending thumbnail skeleton"]
    Resolve -->|"Ready"| Thumbnail
    Resolve -->|"Rejected or unavailable"| File
```

### File Attachments

Files are rendered in an unordered list labeled `Attached files`. Each file is adapted to `OpenFrameAttachmentTile` with:

- The original attachment identifier, name, media type, and size.
- A ready state.
- The shared Mingo attachment profile.
- A caption generated by `sentCaption`.
- Token estimates hidden because this view is a sent-message receipt, not an upload or estimation surface.

The caption is the formatted file size when `size` is defined. When the size is unknown, it uses the uppercase extension derived from the name, or `File` if no extension is available.

If `onOpenAttachment` is absent, the file tile has no host open action. The component still renders the file information, but it does not attempt to create a destination itself.

### Image Attachments

Images are rendered in an unordered list labeled `Attached images`. Every thumbnail uses a 112 by 112 pixel presentation frame, rounded borders, object-cover sizing, and a button surface with a focus ring.

The accessible name is `Open {name}`. Clicking a thumbnail selects the corresponding entry in `viewable` and opens the lightbox. Images that are pending preview resolution render a `UnifiedSkeleton` in the same 112 pixel frame.

An image's picture is selected in this order:

1. `thumbnailUrl`.
2. `previewUrl`.
3. The URL returned by `resolveAttachmentPreview`.

Only image media types participate in this selection. Other media types never become image thumbnails merely because a URL is present.

### Image Gallery and Downloads

`ImageGalleryModal` receives the currently viewable image URLs and the selected image index. The modal includes a close button. When `onOpenAttachment` is supplied, the gallery's download action delegates to that callback using the corresponding original attachment, including the image shown in the gallery.

This means the module does not directly download an image. The host decides how to sign, open, or download the original attachment and can apply its own authentication policy.

## Preview Resolution

The `unpictured` collection is memoized from image attachments that have neither `thumbnailUrl` nor `previewUrl`. It is passed to `useOpenFrameAttachmentPreviews` together with the optional host resolver.

The preview hook is responsible for coordinating asynchronous preview state. The component consumes a preview entry by attachment identifier and recognizes at least these states:

- `pending`: retain the image's position and show a skeleton.
- `ready`: use the resolved URL as the image source.
- A failed or unavailable result: omit the image from the grid and render it as a file tile.

The component also passes the resolved preview's image-load failure to `retryOpenFrameAttachmentPreview`. A failed resolved image can therefore ask the host to resolve the preview again once, rather than silently presenting a broken image. The retry path is not used for an attachment that already supplied its own thumbnail or preview address.

The preview contract is deliberately asynchronous because the host may need to authorize or sign an asset. The component's documentation indicates that preview answers are cached per attachment identifier while fresh, for approximately ten minutes; the cache and freshness behavior belong to the shared preview hook rather than to the rendering component.

## Interaction and Data Flow

```mermaid
sequenceDiagram
    participant Bubble as Message bubble
    participant Component as Attachments component
    participant Hook as Preview hook
    participant Host as Host application
    participant Gallery as Image gallery

    Bubble->>Component: Pass attachment list and callbacks
    Component->>Component: Separate files, pending images, and viewable images
    Component->>Hook: Request previews for unpictured images
    Hook->>Host: Resolve signed preview address
    Host-->>Hook: Return preview address or failure
    Hook-->>Component: Publish pending, ready, or failed state
    Component->>Component: Render tile, thumbnail, or skeleton
    Bubble->>Component: Select image thumbnail
    Component->>Gallery: Open selected viewable image
    Gallery->>Host: Delegate image download
    Bubble->>Component: Select file tile
    Component->>Host: Delegate attachment open
```

## State and Failure Handling

### Empty Input

When `attachments.length` is zero, the component returns `null`. No empty wrapper, list, or gallery is rendered.

### Missing Image Preview

An image without both built-in preview fields is still classified as an image while its host preview is pending. This preserves layout and communicates progress with a skeleton.

### Preview Rejection

If the host cannot resolve a preview, the image is classified as a file. It is rendered through `OpenFrameAttachmentTile`, allowing the user to use the file action when the host supplied `onOpenAttachment`.

### Image Load Failure

For a host-resolved preview, an image load error invokes the shared fallback handler and requests a preview retry. For an attachment with its own picture, the component uses the normal image fallback behavior without invoking host preview retry.

### Missing Host Callbacks

The component remains renderable without either callback:

- Without `resolveAttachmentPreview`, an unpictured image has no resolved source and eventually follows the file rendering path.
- Without `onOpenAttachment`, file tiles and gallery download controls do not invoke host operations.

## Dependency Responsibilities

| Dependency | Responsibility in this module |
| --- | --- |
| `OpenFrameMessageAttachment` | Shared attachment data contract. |
| `OPENFRAME_MINGO_ATTACHMENT_PROFILE` | Supplies the attachment tile profile used for sent Mingo-style file tiles. |
| `isOpenFrameImageType` | Determines whether an attachment is eligible for image rendering. |
| `openFrameFileExtension` | Derives the fallback file-type caption. |
| `useOpenFrameAttachmentPreviews` | Coordinates host preview resolution and preview state. |
| `retryOpenFrameAttachmentPreview` | Requests another host preview after a resolved preview fails to load. |
| `useImageFallback` | Provides image source fallback and error handling. |
| `OpenFrameAttachmentTile` | Presents non-viewable attachments and their open action. |
| `ImageGalleryModal` | Presents viewable images and exposes the gallery download action. |
| `Image` | Draws host-provided thumbnail and preview addresses. |
| `UnifiedSkeleton` | Represents a thumbnail while a preview is pending. |
| `Button` | Provides semantic, keyboard-accessible thumbnail interaction. |
| `formatFileSize` | Formats known attachment sizes for file captions. |
| `cn` | Combines layout and caller-provided class names. |

These dependencies are supplied by the shared `@flamingo-stack/openframe-frontend-core` library. Their implementations and host integrations should be treated as library concerns; this module consumes their public contracts rather than duplicating them.

## Layout and Accessibility

The outer container is a grid with the shared extra-small spacing token. File and image rows use wrapping flex layouts with the same gap and switch between `justify-end` and `justify-start` according to `align`.

Accessibility behavior includes:

- Semantic unordered lists for file and image groups.
- Group labels of `Attached files` and `Attached images`.
- A button per image rather than a non-interactive image wrapper.
- An `aria-label` that identifies the image action by file name.
- Keyboard activation and focus styling inherited from `Button`.
- A close button in the image gallery.

The implementation supplies the attachment name as the image `alt` text. Consumers should provide meaningful attachment names because the name is also exposed through the thumbnail's accessible label.

## Implementation Notes for Maintainers

- Keep `viewable` as the source of truth for lightbox indexing. `images` can contain pending entries, so indexing directly into it would misalign the selected image.
- Preserve the attachment identifier when adapting data for `OpenFrameAttachmentTile`; preview state is keyed by that identifier.
- Do not construct storage or signed URLs in this component. The host callback is the boundary for authorization and asset addressing.
- Keep the fallback caption behavior aligned with the sent-message context: known sizes take precedence over extensions.
- Preserve the distinction between an image with a host-resolved preview and an image with its own preview. Only the former should use preview retry behavior.
- Avoid adding upload behavior here. Upload staging belongs to the chat attachment and file-intake surfaces, while this module represents attachments after they have been sent.

## Testing Considerations

Tests for this module should verify the observable contract rather than implementation details:

- Empty attachments render nothing.
- Files appear in the file list with formatted size captions.
- Unknown sizes use the uppercase extension or `File`.
- `align` changes row justification without changing attachment order.
- Images with `thumbnailUrl` or `previewUrl` render thumbnails immediately.
- Images without pictures request host previews.
- Pending previews retain their grid position and show skeletons.
- Failed preview resolution moves an image to the file list.
- Clicking an image opens the correct lightbox index.
- Gallery downloads call `onOpenAttachment` with the original attachment.
- File clicks call `onOpenAttachment` only when the callback is provided.
- A failed host-resolved image invokes the preview retry path.
- A failed built-in image preview does not invoke host preview retry.

## Runtime Boundaries

The module runs as a client component because it owns interactive state for the selected gallery image and consumes asynchronous preview hooks. It expects its host to provide any authentication-aware asset resolution required for image previews and downloads.

At runtime, the repository consumes the shared implementation from `@flamingo-stack/openframe-frontend-core`; the source link above identifies the exact library revision represented by the documented component. Changes to attachment shape, image-type classification, preview caching, or signing behavior should therefore be coordinated with the shared library and its host application boundary.

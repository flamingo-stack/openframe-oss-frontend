# Chat Openframe Message Attachments

The Chat Openframe Message Attachments module renders the files and images attached to a sent OpenFrame chat message. It is implemented in the reusable OpenFrame frontend library and consumed at runtime by the frontend application. The component separates non-image files from images, presents files as compact attachment tiles, displays images as thumbnails, and opens images in a gallery modal.

The module also coordinates host-provided preview URLs. It does not construct attachment URLs itself. Instead, the host can sign or resolve a preview URL through `resolveAttachmentPreview`, allowing authenticated media delivery to remain an application concern.

## Module Location And Ownership

- **Library:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** `openframe-frontend-core/src/components/chat/openframe-message-attachments.tsx`
- **Source repository:** [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/openframe-message-attachments.tsx)
- **Consuming application:** OpenFrame OSS Frontend
- **Client boundary:** The source file is a client component and uses React state, memoization, and browser image interactions.

## Purpose And Responsibilities

The Chat Openframe Message Attachments module has five primary responsibilities:

1. Render sent attachments beneath a message bubble.
2. Split attachments into file tiles and image thumbnails.
3. Resolve missing image previews through a host callback without assuming a URL format.
4. Open viewable images in an image gallery and refresh expiring previews when needed.
5. Delegate non-image file opening and gallery downloads to the host through `onOpenAttachment`.

It intentionally does not upload files, sign URLs, persist attachment state, or decide how a host downloads a file. Those operations are supplied by surrounding application code and the attachment-preview hook.

## Architecture Overview

```mermaid
flowchart LR
    Message["Sent Chat Message"] --> Attachments["OpenFrameMessageAttachments"]
    Attachments --> Classify["Classify Attachments"]
    Classify --> Files["File Attachment Tiles"]
    Classify --> Images["Image Thumbnail Grid"]
    Images --> Gallery["Image Gallery Modal"]
    Attachments --> PreviewHook["Attachment Preview Hook"]
    PreviewHook --> HostResolver["Host Preview Resolver"]
    HostResolver --> SignedUrl["Fresh Signed Preview URL"]
    Files --> HostOpen["Host File Open Callback"]
    Gallery --> HostOpen
```

The component is a presentation and interaction boundary between chat message data and host-specific attachment operations. The reusable library owns layout, classification, preview lifecycle coordination, and gallery behavior. The host owns URL resolution and file opening.

## Core Components

### OpenFrameMessageAttachments

`OpenFrameMessageAttachments` is the primary React component. It accepts an ordered attachment list, derives renderable files and images, and renders the appropriate child UI.

Its behavior is driven by these stages:

1. Filter image attachments that have neither a `thumbnailUrl` nor a `previewUrl`.
2. Ask `useOpenFrameAttachmentPreviews` to resolve those missing pictures when a resolver is available.
3. Build a derived representation for every attachment, retaining its original order.
4. Render non-viewable entries as file tiles and image entries as thumbnails or loading placeholders.
5. Open viewable images in `ImageGalleryModal` and notify the preview lifecycle when an image is viewed or navigated to.

If `attachments` is empty, the component returns no UI.

### OpenFrameMessageAttachmentsProps

`OpenFrameMessageAttachmentsProps` defines the host integration surface:

| Property | Type | Description |
| --- | --- | --- |
| `attachments` | `readonly OpenFrameMessageAttachment[]` | Attachments to render. |
| `align` | `'start' \| 'end'` | Controls horizontal alignment. Defaults to `end`, which is appropriate for the viewer's own message. |
| `onOpenAttachment` | `(attachment) => void` | Called for non-image file clicks and gallery downloads. Optional. |
| `resolveAttachmentPreview` | `(attachment) => Promise<string>` | Resolves a signed preview URL for an image without its own picture. Optional. |
| `className` | `string` | Additional class names for the outer container. |

`onOpenAttachment` is not called when a thumbnail is clicked to view an image. It is called from the gallery's download action when that action is enabled.

### singlePictureBoxStyle

`singlePictureBoxStyle` calculates the dimensions for a message containing exactly one image with valid positive `width` and `height` metadata. It returns CSS properties that preserve the source aspect ratio while constraining the rendered image:

- The width is limited by the message column, the source width, and the maximum-height calculation.
- The maximum height is `320px`.
- Very wide panoramas receive a minimum rendered side of `80px`, unless the source image itself is shorter.
- The dimensions are applied before the image loads, preventing layout movement.

The image uses `object-cover`, so cropping occurs only when the minimum-side rule requires it. Multiple images, or a single image without valid dimensions, use square thumbnails instead.

## Attachment Classification

The component derives three related collections:

- **Files:** Entries that do not currently have a drawable picture and are not waiting for a host preview.
- **Images:** Entries with a picture or a pending host preview request. Pending entries remain in the image grid to preserve their attachment position.
- **Viewable images:** Image entries with an actual picture URL. Only these become gallery items.

An image with no intrinsic `thumbnailUrl` or `previewUrl` can therefore pass through several states:

1. It is requested from the host.
2. It remains in the image grid while the request is pending.
3. It becomes a thumbnail when a URL is ready.
4. It becomes a file tile if the host cannot provide a preview.

```mermaid
flowchart TD
    Input["Attachment"] --> ImageType{{"Image Media Type?"}}
    ImageType -->|"No"| File["Render File Tile"]
    ImageType -->|"Yes"| OwnPicture{{"Has Thumbnail Or Preview?"}}
    OwnPicture -->|"Yes"| DrawOwn["Render Image Thumbnail"]
    OwnPicture -->|"No"| Resolve["Ask Host For Preview"]
    Resolve --> Pending["Keep Grid Slot Pending"]
    Resolve --> Ready["Render Resolved Thumbnail"]
    Resolve --> Failed["Render As File Tile"]
```

The classification uses `isOpenFrameImageType` from the attachment profile and does not infer image status solely from a filename extension.

## Rendering Layout

The outer element is a one-column grid with a gap between the file row and image row. Within each row, items wrap and use the requested message alignment:

- File attachments are rendered in an unordered list labeled `Attached files`.
- Image attachments are rendered in an unordered list labeled `Attached images`.
- Files use `OpenFrameAttachmentTile` with the OpenFrame Mingo attachment profile.
- Images use the local `SentImage` presentation helper.
- Image thumbnails are square `112px` boxes unless the message contains one image with valid dimensions.
- A single shaped image is placed in a full-width list item so its width can shrink relative to the message column.

The file tile caption is the formatted byte size when `size` is known. When size is unavailable, the caption is the uppercase extension, or `File` when no extension can be derived. Token estimates are hidden because these are already-sent attachments rather than upload candidates.

## Image Preview Lifecycle

The component delegates preview caching and renewal to `useOpenFrameAttachmentPreviews`. The callback contract is designed for authenticated or expiring URLs:

- A missing preview is requested by attachment ID.
- A fresh resolved result is used for thumbnails and the gallery.
- A pending result produces a skeleton-like gallery state while retaining the image slot.
- A stale result can be renewed when the image is opened or navigated to.
- An image load error invokes `retryOpenFrameAttachmentPreview` for a resolved preview, allowing the host to issue a new signed address.
- If renewal fails, the image becomes unavailable rather than displaying a broken image.

The source comments describe the cache as fresh for about ten minutes. This module relies on the hook for the exact freshness policy and does not implement its own timer.

```mermaid
sequenceDiagram
    participant User as "User"
    participant View as "Message Attachments"
    participant Hook as "Preview Hook"
    participant Host as "Host Resolver"
    participant Gallery as "Image Gallery"
    User->>View: "Open image thumbnail"
    View->>Hook: "Mark preview as viewed"
    Hook->>Host: "Renew when stale"
    Host-->>Hook: "Signed preview URL"
    Hook-->>Gallery: "Ready image slot"
    Gallery-->>User: "Show image"
    User->>Gallery: "Navigate or download"
    Gallery->>Hook: "Mark selected image as viewed"
    Gallery->>View: "Delegate download to host"
```

## Gallery Behavior

When a thumbnail is opened, the component records an `OpenLightbox` state containing:

- `ids`: the IDs of all currently viewable images.
- `index`: the selected image's index in that list.

The gallery maps those IDs back through `byId` rather than storing attachment objects directly. This lets the component preserve gallery slots if a preview changes while the modal is open. A slot can be ready, pending, or unavailable.

The gallery behavior is as follows:

- `showCloseButton` is enabled.
- Closing the modal clears the lightbox state.
- Navigating to an image marks that attachment's preview as viewed.
- A resolved preview is shown only while it is current and not being renewed.
- A pending or renewing preview displays a pending gallery slot.
- An unavailable preview displays an unavailable gallery slot.
- The gallery download action calls `onOpenAttachment` for the selected attachment, if the host supplied that callback.

## File Opening Behavior

Non-image files are passed to `OpenFrameAttachmentTile`. If `onOpenAttachment` is supplied, clicking a file calls the callback with the complete `OpenFrameMessageAttachment`. The library does not build a download URL or assume whether the host opens, downloads, or otherwise handles the file.

The same callback is used for the gallery's download action, including the image currently shown. This gives the host one consistent operation for authenticated file access.

## Accessibility And Interaction

The module provides several accessibility affordances through its rendered primitives:

- File and image collections have descriptive list labels.
- Image thumbnails are buttons with an `aria-label` in the form `Open {name}`.
- The thumbnail button supplies keyboard activation, focus behavior, and a focus ring.
- The image itself receives the attachment name as its alternative text.
- The gallery exposes its close and navigation behavior through `ImageGalleryModal`.

The thumbnail image is not itself responsible for click handling. The surrounding card button owns the interaction, avoiding duplicate click targets.

## Error And Empty States

The module handles the following states without requiring a parent-level renderer:

| State | Result |
| --- | --- |
| No attachments | The component renders nothing. |
| Missing preview URL | A host preview request is made when a resolver is available. |
| Preview request pending | A placeholder remains in the image grid. |
| Preview request rejected | The attachment is rendered as a file tile. |
| Resolved image fails to load | The preview is retried through the attachment-preview lifecycle. |
| Gallery preview expires | The preview is renewed before or during viewing. |
| No file callback | File tiles remain visible but have no host-open action; gallery download is unavailable. |

## Dependency Boundaries

The component imports and coordinates functionality from several library areas:

- **Attachment profiles:** `OpenFrameMessageAttachment`, the Mingo attachment profile, image-type detection, and file-extension formatting.
- **Image embed shim:** The library's `Image` wrapper, rendered with `unoptimized` so the host-provided URL is used directly.
- **Image fallback hook:** Provides a fallback source and error handling for image loads.
- **Formatting utilities:** Formats known file sizes.
- **Loading UI:** Supplies `UnifiedSkeleton` for unresolved image boxes.
- **UI primitives:** Supplies the card-style `Button` and `ImageGalleryModal`.
- **Attachment preview lifecycle:** Resolves, renews, and marks host-provided previews as viewed.
- **Attachment tile:** Renders non-image file metadata and the file-opening affordance.

The component depends on the library's attachment and chat contracts but does not depend on a specific backend transport. A host can implement preview resolution over HTTP, NATS-backed services, or another application mechanism as long as it returns a usable image URL.

## Data Flow Summary

```mermaid
flowchart TD
    Parent["Chat Message Renderer"] --> Props["attachments and callbacks"]
    Props --> Component["OpenFrameMessageAttachments"]
    Component --> Derived["Memoized Drawn Attachments"]
    Derived --> FileEntries["Files"]
    Derived --> ImageEntries["Images"]
    ImageEntries --> Existing["Existing Preview URL"]
    ImageEntries --> Missing["Missing Preview"]
    Missing --> Resolver["resolveAttachmentPreview"]
    Resolver --> Fresh["Fresh URL"]
    Fresh --> Thumbnail["Thumbnail"]
    Existing --> Thumbnail
    Thumbnail --> GalleryState["OpenLightbox IDs"]
    GalleryState --> Modal["ImageGalleryModal"]
    FileEntries --> FileCallback["onOpenAttachment"]
    Modal --> FileCallback
```

`useMemo` is used for the unpictured list, the derived file and image collections, and the ID lookup map. These derived values keep rendering logic deterministic for a given attachment list and preview state.

## Integration Guidance

A host integrating the module should:

1. Pass the message's attachments without changing their IDs.
2. Provide `resolveAttachmentPreview` for image attachments that may lack embedded preview URLs.
3. Return a signed or otherwise authorized URL from the resolver.
4. Provide `onOpenAttachment` when files or gallery downloads must be opened by the host.
5. Treat the callback attachment as the source of truth for authorization and download behavior.
6. Preserve stable attachment IDs so preview caching, retries, and gallery selection remain associated with the correct file.
7. Pass `align="start"` for incoming or other-user messages and retain the default `align="end"` for the current user's message when appropriate.

The host should not expect the component to upload, persist, or delete attachments. Those concerns belong to the message composer, attachment upload flow, or application service that owns the conversation.

## Operational Considerations

### URL Security

Because the component renders host-provided URLs directly through the library image shim, the host must validate access before returning a preview URL. Short-lived signed URLs are compatible with the renewal behavior, while stable public URLs can be returned without renewal if the preview hook considers them fresh.

### Layout Stability

For a known single-image size, the component creates the image box before the image loads. This reduces content shifting in the message thread. If dimensions are absent or invalid, the component intentionally uses the predictable square grid instead.

### Preview Failure Recovery

A failed resolved image does not require the parent to reconstruct the message. The component reports the failed URL to the preview lifecycle, which can request a newly signed URL. If a new preview is not available, the UI falls back to an unavailable or file representation according to the current preview state.

## Public API Summary

| Export | Role |
| --- | --- |
| `OpenFrameMessageAttachments` | Renders sent files, thumbnails, and the image gallery. |
| `OpenFrameMessageAttachmentsProps` | Describes attachment data, alignment, callbacks, and styling inputs. |
| `singlePictureBoxStyle` | Calculates the constrained aspect-ratio box for a single known-size image. |

The implementation also defines internal helpers and layout constants for image classification, caption generation, gallery slots, and thumbnail sizing. These are implementation details unless exported by the library's package surface.

## Source Reference

For the authoritative implementation, see [openframe-message-attachments.tsx in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/openframe-message-attachments.tsx).

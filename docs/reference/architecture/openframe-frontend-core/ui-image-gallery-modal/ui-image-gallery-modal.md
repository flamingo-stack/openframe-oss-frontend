# Ui Image Gallery Modal

The Ui Image Gallery Modal module provides a reusable, full-screen image viewer for OpenFrame frontend applications. It is implemented by `ImageGalleryModal` in the `@flamingo-stack/openframe-frontend-core` library and is consumed at runtime by applications in this repository.

The component presents one image at a time inside a modal, supports cyclic previous and next navigation, responds to keyboard controls, displays an optional image counter, and can expose optional close and download actions.

## Module Ownership and Source

| Item | Value |
| --- | --- |
| Component | `ImageGalleryModal` |
| Library | `@flamingo-stack/openframe-frontend-core` |
| Source file | `src/components/ui/image-gallery-modal.tsx` |
| Source repository | [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/image-gallery-modal.tsx) |
| Frontend dependency | `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977` |
| Rendering model | Client-side React component |

The implementation belongs to the OpenFrame OSS Library rather than this application repository. Changes to the gallery behavior should therefore be made in the library and then consumed through the frontend dependency update process.

## Responsibilities

Ui Image Gallery Modal is responsible for:

- Rendering nothing when the gallery is closed or has no images.
- Opening at a caller-selected image index.
- Resetting the selected image whenever a new open request or initial index is received.
- Navigating through images with cyclic wrapping.
- Handling `ArrowLeft`, `ArrowRight`, and `Escape` keyboard events while open.
- Rendering optional close and download controls.
- Rendering a one-based image counter when more than one image exists.
- Showing an original-file download link when an image cannot be rendered.
- Displaying images without optimization so original or externally hosted media can be used.

It does not fetch image data, manage uploads, persist gallery state, or perform application-specific authorization. Callers provide image URLs and own the close and download callbacks.

## Architecture Overview

The module is a thin presentation and interaction layer. The parent supplies the image collection and lifecycle callbacks; the modal owns only the currently selected index and the keyboard listener.

```mermaid
flowchart TD
    Caller["Parent Feature"] -->|"images, open state, callbacks"| Gallery["ImageGalleryModal"]
    Gallery --> Modal["Modal"]
    Gallery --> Image["Image Embed Shim"]
    Gallery --> Buttons["Navigation and Action Buttons"]
    Gallery --> Counter["Image Counter"]
    Gallery -->|"close and download events"| Caller
```

### Component Relationships

| Component | Role |
| --- | --- |
| `ImageGalleryModal` | Coordinates visibility, selection, navigation, keyboard handling, and image error presentation. |
| `Modal` | Provides the overlay and modal lifecycle surface, including backdrop-driven close behavior through `onClose`. |
| `Image` from `embed-shims/next-image` | Renders the selected image using the library's image abstraction. |
| `Button` | Supplies the close, download, previous, and next controls. |
| `IMAGE_SLOT.full` | Supplies the responsive image size hint used by the image component. |
| Lucide chevrons | Render previous and next navigation glyphs. |
| `Download01Icon` and `XmarkIcon` | Render download and close action glyphs. |

## Public API

The props interface is defined in the source module and is used by the exported `ImageGalleryModal` component.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `images` | `string[]` | Required | Image URLs in display order. |
| `isOpen` | `boolean` | Required | Controls whether the gallery is rendered and whether keyboard handling is active. |
| `onClose` | `() => void` | Required | Called when the modal requests closure, including Escape, the modal close surface, or the optional close button. |
| `initialIndex` | `number` | `0` | Image index selected when the gallery opens or when the opening request changes. |
| `showCloseButton` | `boolean` | `false` | Opts into a visible top-corner Close button. |
| `onDownload` | `(index: number) => void` | Absent | Opts into a Download button and receives the currently selected zero-based index. |

### Index Semantics

The component uses zero-based indexes internally and in the `onDownload` callback. The counter and image alternative text are one-based for user-facing display:

- Internal index `0` is displayed as image `1`.
- `onDownload` receives `selectedImageIndex`, not the displayed counter value.
- The caller should provide an `initialIndex` within the intended image range.

## State and Lifecycle

The component maintains one piece of interactive state:

```typescript
const [selectedImageIndex, setSelectedImageIndex] = useState(initialIndex);
```

It also tracks the opening inputs with `openedWith`. When `isOpen` or `initialIndex` changes, the component synchronously updates its opening record and, when opening, selects the requested initial image. This avoids painting one frame of the image selected during a previous open session.

The close callback is mirrored into a ref. This allows the document keyboard listener to use the latest callback without being recreated on every parent render. The listener is installed only while the gallery is open and is removed when the gallery closes or the component unmounts.

```mermaid
stateDiagram-v2
    [*] --> Closed
    Closed --> Opened: isOpen becomes true
    Opened --> Viewing: images are available
    Viewing --> Viewing: ArrowLeft or ArrowRight
    Viewing --> Viewing: previous or next button
    Viewing --> Closed: Escape, backdrop, or Close
    Opened --> Closed: images are empty
    Closed --> Opened: opening request changes
```

## Navigation Behavior

Previous and next navigation use functional state updaters. This keeps the callbacks stable and prevents them from closing over a stale selected index.

For a gallery with `N` images:

- Previous from index `0` moves to `N - 1`.
- Next from index `N - 1` moves to `0`.
- Navigation controls are omitted when `N` is one or less.
- The same wrapping rules apply to the left and right arrow keys.

```mermaid
flowchart LR
    First["First image"] -->|"Previous"| Last["Last image"]
    Last -->|"Next"| First
    First -->|"Next"| Middle["Intermediate image"]
    Middle -->|"Previous or next"| Middle
```

The `Middle` node represents the normal sequence of images between the two endpoints; the actual implementation computes the destination from the current index and image count.

## Rendering Flow

The render path is intentionally guarded:

1. If `isOpen` is false, return `null`.
2. If `images` is empty, return `null`.
3. Render the modal with a maximum width of `95vw`.
4. Render a black, centered gallery surface.
5. Render optional top-corner actions.
6. Render navigation buttons when multiple images exist.
7. Render the selected image inside a `90vw` by `90vh` frame with `object-contain`.
8. Render the image counter when multiple images exist.

```mermaid
flowchart TD
    Start["Render request"] --> OpenCheck{"Gallery open?"}
    OpenCheck -->|"No"| Empty["Render nothing"]
    OpenCheck -->|"Yes"| ImageCheck{"Images available?"}
    ImageCheck -->|"No"| Empty
    ImageCheck -->|"Yes"| Surface["Render black modal surface"]
    Surface --> Actions["Render optional actions"]
    Actions --> Navigation["Render navigation when needed"]
    Navigation --> Selected["Render selected image"]
    Selected --> ErrorPath["Attach image error handler"]
    ErrorPath --> Counter["Render counter when needed"]
```

## Keyboard and Modal Interaction

While `isOpen` is true, a document-level `keydown` listener handles three keys:

| Key | Behavior |
| --- | --- |
| `ArrowLeft` | Selects the previous image and prevents the browser's default action. |
| `ArrowRight` | Selects the next image and prevents the browser's default action. |
| `Escape` | Prevents the browser's default action and invokes the latest `onClose` callback. |

The listener is not installed while closed. Cleanup removes the exact listener function that was registered, preventing stale listeners from accumulating across open and close cycles.

The component passes `onClose` into `Modal`, so modal-level close behavior remains delegated to the shared modal primitive. The visible close button is opt-in because Escape and backdrop closure are the default close paths described by the component's API comments.

## Image Presentation and Failure Handling

The selected image is rendered with the following presentation behavior:

- `fill` allows the image to occupy the gallery frame.
- `object-contain` preserves the complete image without cropping.
- `sizes={IMAGE_SLOT.full}` provides the library's full-slot responsive size hint.
- `priority={true}` requests eager priority for the currently displayed image.
- `unoptimized` bypasses image optimization and preserves the supplied source URL.
- The visible alternative text follows the pattern `Screenshot {n}`.

If the image fails to load, the error handler hides the failed image and appends a fallback surface containing:

- A HEIC-specific message when the source URL ends in `.heic`.
- A generic failure message for other formats.
- A `Download original file` link pointing at the original image URL.

The handler checks for an existing `.image-error` element before appending the fallback, so repeated error events do not create duplicate messages.

### Error Handling Considerations

The fallback is implemented by directly creating an element and assigning its `innerHTML`. This keeps the error surface independent of React state, but it also means callers should provide trusted image URLs. If image URLs can originate from untrusted input, URL validation and a safer rendering strategy should be applied before passing them to the component.

## Data and Event Flow

The component has no network or persistence layer. Image data flows in through `images`; user actions flow out through callbacks.

```mermaid
sequenceDiagram
    participant Parent as Parent Feature
    participant Gallery as ImageGalleryModal
    participant Modal as Modal Surface
    participant Browser as Browser Events

    Parent->>Gallery: Render with images and isOpen true
    Gallery->>Gallery: Select initialIndex
    Gallery->>Modal: Render selected image
    Browser->>Gallery: ArrowLeft or ArrowRight
    Gallery->>Gallery: Apply cyclic index update
    Gallery->>Modal: Render new selected image
    Browser->>Gallery: Escape
    Gallery->>Parent: Invoke onClose
    Parent->>Gallery: Render with isOpen false
    Gallery->>Gallery: Remove keyboard listener
```

## Usage Guidance

A caller should:

1. Keep the image order stable for the duration of a viewing session.
2. Set `isOpen` from the parent rather than attempting to mount and unmount the component manually for every navigation event.
3. Provide an `onClose` callback that updates the parent's open state.
4. Treat `initialIndex` and download indexes as zero-based.
5. Use `onDownload` when the application needs custom download tracking, authorization, or file handling.
6. Decide explicitly whether a visible close button is needed; it is disabled by default.
7. Avoid passing an empty `images` array when a gallery should be visible, because the component intentionally renders nothing in that case.

## Accessibility and Interaction Details

The implementation includes accessible names for interactive controls:

- Previous button: `Previous image`.
- Next button: `Next image`.
- Optional close button: `Close`.
- Decorative action icons are marked with `aria-hidden="true"`.

The image itself uses descriptive positional alternative text rather than exposing the raw URL. Keyboard navigation is available while open, and navigation buttons are provided for pointer interaction when multiple images are present.

The component relies on the shared `Modal` primitive for the broader dialog semantics and focus behavior. Any accessibility changes to dialog focus management, backdrop handling, or modal announcements should be made in that shared primitive or coordinated with it.

## Performance Characteristics

The component is intentionally lightweight:

- It renders only the currently selected image.
- Navigation callbacks use functional state updates and remain stable while the image count is unchanged.
- The keyboard listener is recreated only when the open state or gallery length changes.
- The latest close callback is updated through a ref rather than causing listener churn on parent renders.
- The selected image is marked as priority, which favors immediate display for the active full-screen asset.

Because all image URLs are supplied by the caller and only one image is rendered at a time, the component does not preload adjacent images. Applications that require instant next-image transitions may preload assets separately.

## Testing and Maintenance Notes

Tests for this module should cover:

- Closed galleries and empty image arrays render nothing.
- The default initial index is zero.
- A supplied initial index is selected on open.
- Reopening with a different initial index selects the new image immediately.
- Previous and next controls wrap at both ends.
- Arrow keys navigate only while the gallery is open.
- Escape invokes the current `onClose` callback.
- The counter is hidden for one image and shown for multiple images.
- The visible close button appears only when `showCloseButton` is true.
- The download button appears only when `onDownload` is supplied and receives the selected zero-based index.
- Image-load failures show the correct generic or HEIC-specific fallback.
- Repeated image errors do not duplicate the fallback message.

When changing the component, preserve the distinction between internal zero-based indexes and user-facing one-based labels. Also preserve listener cleanup and the callback ref, since both prevent subtle stale-state and event-leak regressions.

## Related Library Concepts

The module uses shared library primitives for the modal surface, buttons, image embedding, and image sizing. Their implementation details are intentionally not duplicated here. Refer to the source file linked in [Module Ownership and Source](#module-ownership-and-source) for the authoritative imports and current behavior.

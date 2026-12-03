# Chat Attachment Image Gallery Hook

## Overview

The Chat Attachment Image Gallery Hook provides click-to-expand behavior for image attachments rendered inside a chat message. It is implemented in the OpenFrame Frontend Core library and consumed by applications through the chat runtime.

The hook exposes one integration surface:

- `panelRef` — a React ref attached to the chat content wrapper.
- `modal` — the gallery modal element to render beside the chat panel, or `null` while closed.

The hook uses delegated click handling rather than attaching handlers to every image. It identifies only images served through the runtime attachment-view endpoint, groups matching images by message bubble, and opens the shared `ImageGalleryModal` at the image that was clicked.

The implementation is maintained in the [OpenFrame Frontend Core source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/hooks/use-chat-attachment-image-gallery.tsx).

## Module Boundaries

Chat Attachment Image Gallery Hook is a focused adapter between chat markup, runtime endpoint configuration, and the shared image-gallery UI. It does not upload attachments, fetch image data, or render chat messages itself.

| Responsibility | Owner |
|---|---|
| Identify attachment images | `useChatAttachmentImageGallery` |
| Provide the attachment URL prefix | `ChatRuntimeContext` through `useRequiredChatRuntime` |
| Group images by message | `[data-message-role]` DOM boundary supplied by the chat shell |
| Display and navigate images | `ImageGalleryModal` |
| Fetch authenticated image bytes when required | The image component or host application that renders the attachment |

The neighboring Chat Attachment Hooks module handles staged attachment state and intake. This module begins after an attachment image has already been rendered in the chat thread.

## Architecture Overview

```mermaid
flowchart LR
    Host["Chat host component"] --> Panel["Chat content wrapper"]
    Panel --> Hook["useChatAttachmentImageGallery"]
    Runtime["ChatRuntimeContext"] --> Hook
    Hook --> Prefix["attachmentViewUrlPrefix"]
    Hook --> Modal["ImageGalleryModal"]
    Modal --> Images["Expanded attachment images"]
    Panel --> Bubble["Message bubble boundary"]
    Bubble --> Attachment["Attachment image elements"]
```

The host attaches `panelRef` to the wrapper that contains message bubbles and renders `modal` as a sibling of that wrapper. Rendering the modal outside the potentially clipped message content is important: an expanded image must not be constrained by an `overflow-hidden` message bubble.

## Public API

### `useChatAttachmentImageGallery`

The hook takes no arguments and returns an object with two properties:

```typescript
const { panelRef, modal } = useChatAttachmentImageGallery();
```

| Property | Shape | Description |
|---|---|---|
| `panelRef` | `RefObject<HTMLDivElement \| null>` | Attach to the chat content wrapper. The hook installs one delegated click listener on the referenced element. |
| `modal` | `ReactNode \| null` | Render beside the chat content wrapper. It is `null` while no attachment gallery is open. |

The hook requires a `ChatRuntimeContext` provider. If it is rendered above the provider tree, `useRequiredChatRuntime` throws a configuration error rather than allowing an incomplete runtime to be used.

## Runtime Dependency

The hook reads `runtime.endpoints.attachmentViewUrlPrefix`. This prefix is the allow-list boundary for gallery activation. An image is eligible only when its effective source begins with the absolutized prefix.

The prefix may be either:

- An absolute `http://` or `https://` URL, which is used unchanged.
- A relative path, which is prefixed with `window.location.origin` in a browser.

This normalization makes comparisons consistent with the browser's `HTMLImageElement.src` property, which exposes relative `src` values as absolute URLs.

## Click Processing

The delegated listener follows a deterministic sequence whenever a click occurs inside `panelRef`.

```mermaid
flowchart TD
    Start["Click inside chat content"] --> Target["Read event target"]
    Target --> Image["Find nearest img element"]
    Image --> Match{"Attachment view prefix matches?"}
    Match -->|"No"| Ignore["Ignore click"]
    Match -->|"Yes"| Boundary["Find nearest data-message-role ancestor"]
    Boundary --> Fallback{"Message boundary exists?"}
    Fallback -->|"No"| Single["Open gallery with clicked image"]
    Fallback -->|"Yes"| Collect["Collect images in DOM order"]
    Collect --> Filter["Keep images with matching attachment prefix"]
    Filter --> Any{"Matching images remain?"}
    Any -->|"No"| Ignore
    Any -->|"Yes"| Index["Compute clicked image index"]
    Index --> Open["Open gallery at initial index"]
```

### Target Filtering

The listener first calls `closest('img')` on the event target. This supports clicks on descendants or wrappers associated with an image while keeping unrelated chat controls out of the gallery path.

It then checks the image source against `absolutize(viewUrlPrefix)`. Ordinary content images, avatars, screenshots from other systems, and unrelated media do not intercept clicks unless their address belongs to the configured attachment-view endpoint.

### Message Grouping

The nearest ancestor matching `[data-message-role]` is treated as the message-bubble boundary. Within that boundary, the hook queries all `img` elements and filters them again by the attachment prefix. The second filter is necessary because a message bubble can contain non-attachment images such as avatars or decorative content.

The remaining images retain DOM order. That order becomes the gallery order, and the clicked image's position becomes `initialIndex`.

### Fallback Without a Message Boundary

If an eligible image is not inside a `[data-message-role]` ancestor, the hook still opens a gallery containing only the clicked image. This keeps the interaction useful for host layouts that render an attachment outside the standard message wrapper.

## Data Flow

```mermaid
sequenceDiagram
    participant User as "User"
    participant Panel as "Chat panel"
    participant Hook as "Gallery hook"
    participant Runtime as "Chat runtime"
    participant Modal as "Image gallery modal"
    User->>Panel: Click attachment image
    Panel->>Hook: Delegated click event
    Hook->>Runtime: Read attachment view URL prefix
    Hook->>Panel: Locate message boundary and images
    Hook->>Modal: Pass image URLs and initial index
    Modal-->>User: Show selected image
    User->>Modal: Navigate or press Escape
    Modal->>Hook: Invoke onClose
    Hook-->>User: Unmount modal
```

The hook does not transform the image bytes. It passes source addresses to `ImageGalleryModal`. In environments where authentication is attached to the image request and the rendered image uses a blob URL, `assetSrcOf` reads `data-asset-src` first so the original declared address remains available for matching and gallery display.

## State Management

The internal `GalleryState` shape is:

```typescript
interface GalleryState {
  isOpen: boolean;
  images: string[];
  initialIndex: number;
}
```

The closed sentinel is an immutable-shaped constant with no images and an index of zero:

```typescript
const CLOSED = { isOpen: false, images: [], initialIndex: 0 };
```

Opening replaces the state with the selected image collection and index. Closing restores `CLOSED` through a stable `handleClose` callback.

The modal is conditionally created only while `state.isOpen` is true. Consequently, closing unmounts the modal and releases any temporary image resources held by the modal or its image implementation.

## Modal Behavior

`ImageGalleryModal` supplies the presentation and navigation behavior that the hook intentionally does not duplicate:

- Displays the selected image in a large, contained viewport.
- Uses `initialIndex` to select the clicked attachment when opening.
- Provides previous and next controls for multiple images.
- Loops from the first image to the last and from the last image to the first.
- Supports `ArrowLeft`, `ArrowRight`, and `Escape` keyboard handling.
- Shows an image counter when the message contains more than one attachment.
- Returns no UI when it is closed or receives an empty image list.
- Displays a download fallback when an image cannot be rendered, including a specific message for HEIC files.

The hook renders the modal with `isOpen`, `images`, `initialIndex`, and `onClose`. It does not enable the optional modal close button or download callback itself.

## Source Resolution

The `assetSrcOf` helper resolves an image address using this precedence:

1. Read `data-asset-src` when present.
2. Resolve that declared address against `window.location.href`.
3. Otherwise use the browser-resolved `img.src` value.

This distinction matters for authenticated image components. Such components may fetch the protected image with headers, create a blob URL for display, and preserve the original attachment URL in `data-asset-src`. Matching the blob URL would fail because it does not begin with the attachment endpoint prefix.

The `absolutize` helper applies the corresponding normalization to the runtime prefix:

1. Preserve absolute HTTP and HTTPS prefixes.
2. In a browser, prepend the current origin to relative prefixes.
3. During server-side evaluation, return a relative prefix unchanged because `window` is unavailable.

The hook is marked as a client module because it uses browser event listeners, DOM traversal, `window`, and React client hooks.

## Integration Pattern

A host chat component should attach the ref to the content wrapper and render the returned modal outside that wrapper's clipped content region.

```tsx
function ChatPanel() {
  const { panelRef, modal } = useChatAttachmentImageGallery();

  return (
    <>
      <div ref={panelRef} className="chat-content-wrapper">
        {/* Render chat messages here. */}
      </div>
      {modal}
    </>
  );
}
```

The host must also ensure that:

- The subtree is below a configured `ChatRuntimeContext` provider.
- Chat message wrappers use `data-message-role` when multi-image grouping is expected.
- Attachment images use the runtime's attachment-view prefix.
- The modal is not placed inside an ancestor that clips or hides expanded content.

## Lifecycle and Event Handling

The effect that installs the delegated listener depends on the normalized runtime prefix value exposed by the hook. On setup it captures the current `panelRef` element, registers `click`, and returns a cleanup function that removes the same listener.

The listener is intentionally delegated:

- It uses one listener for the entire chat panel.
- It works with images added after the effect is installed, which is useful for streamed or incrementally rendered chat content.
- It avoids per-image callback allocation and per-image registration.

The listener calls `preventDefault()` only after it has identified an eligible attachment and is about to open the gallery. Non-attachment clicks continue through the normal browser and host behavior.

## Failure Modes and Diagnostics

| Condition | Result |
|---|---|
| Hook is outside `ChatRuntimeContext.Provider` | `useRequiredChatRuntime` throws an explicit provider configuration error. |
| Click target is not associated with an image | The listener returns without changing state. |
| Image source does not match the attachment prefix | The click is ignored. |
| Eligible image has no message boundary | A single-image gallery opens. |
| Message boundary contains no matching images after filtering | The click is ignored. |
| Gallery is closed | `modal` is `null`; no modal subtree is rendered. |
| Image cannot be displayed | The modal presents a failure or HEIC fallback with a download link. |

When debugging activation, inspect the rendered image's `src`, `data-asset-src`, the runtime attachment prefix, and the nearest `[data-message-role]` ancestor. Comparing the effective values after URL resolution is more reliable than comparing the original JSX `src` strings.

## Performance and Correctness Considerations

The hook performs DOM traversal only in response to a click. It does not scan the chat tree during render and does not maintain a separate attachment registry that could become stale as messages stream in.

The full message image collection is intentionally rebuilt for the clicked message. This guarantees that the gallery reflects the current DOM order, including images inserted after the hook mounted. It also prevents unrelated images in the same message from being exposed.

The prefix check is performed both for the clicked image and for the complete message image collection. The first check provides early rejection; the second protects the gallery from avatars and other non-attachment images.

## Testing Guidance

Tests for this module should verify behavior at the public `{ panelRef, modal }` boundary rather than reaching into the hook's private state. Useful scenarios include:

1. Clicking an attachment image opens the modal with that image as the initial selection.
2. Clicking the second of several attachment images opens the same message's gallery at index two.
3. Images from another URL prefix do not open the modal.
4. An avatar inside the message bubble is excluded from the gallery.
5. An eligible image outside a message boundary opens a single-image gallery.
6. A `data-asset-src` value is used when the element's `src` is a blob URL.
7. A relative runtime prefix matches the browser-resolved image URL.
8. Closing the modal returns the hook to the closed state.
9. The event listener is removed when the panel unmounts or the prefix changes.
10. Rendering without a runtime provider produces the expected configuration error.

## Related Runtime Concepts

Chat Attachment Image Gallery Hook participates in the wider chat attachment flow but owns only viewing. For upload, staged-file, and intake behavior, consult the Chat Attachment Hooks and OpenFrame File Intake Hooks modules in the module tree. For attachment status, previews, and authenticated source handling, consult the OpenFrame Attachment Status Poll Hooks, OpenFrame Attachment Previews Hooks, and Proxied Image URL Hook modules. Those names are referenced here as architectural boundaries; this page does not duplicate their implementation details.

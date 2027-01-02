# Chat Openframe Attachment Tile

The Chat Openframe Attachment Tile module provides the compact, reusable presentation for one file attached to an OpenFrame chat. It is used both while a file is staged in the composer and after a file has been sent with a message. The tile renders the file identity, an appropriate leading visual, a state-dependent caption, and optional actions for opening or removing the file.

The module is intentionally presentational. It does not upload, scan, cancel, persist, or download files. The host supplies the attachment item and profile, and receives user intent through `onRemove` and `onOpen` callbacks.

The implementation is provided by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this repository's web application. The pinned package reference in the repository ecosystem is `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

## Source And Ownership

- **Source file:** [`openframe-attachment-tile.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/openframe-attachment-tile.tsx)
- **Package:** `@flamingo-stack/openframe-frontend-core`
- **Runtime role:** Shared client-side React component
- **Primary consumers:** Chat composer attachment trays and sent-message attachment presentations
- **State ownership:** The host or uploader owns `OpenFrameAttachmentItem` and its lifecycle state

## Purpose And Scope

A tile has a fixed visual footprint of 48 pixels in height, with a width constrained between 200 and 220 pixels. This makes it suitable for a horizontal attachment tray while preserving enough space for a file name and its extension. The component supports two presentation modes:

1. **Staged attachment mode:** The tile is a non-interactive card with an optional remove control. Uploading, scanning, and error states can be removed or dismissed when the host supplies `onRemove`.
2. **Sent attachment mode:** The tile becomes a card-shaped button when the host supplies `onOpen`. The button opens the file, while an optional remove control can still be supplied independently.

The component does not decide whether an item is valid or whether an action is permitted. Those decisions are made by the host before callbacks are invoked.

## Architecture Overview

The module has one public component and one public props interface. Its private rendering helpers divide the visual responsibilities into the leading status visual and the filename layout. Shared attachment-view utilities provide the semantic caption, accessible name, image classification, and filename splitting.

```mermaid
flowchart LR
    Host["Chat Host"] -->|"item and profile"| Tile["OpenFrame Attachment Tile"]
    Host -->|"onRemove callback"| Remove["Remove or Dismiss Action"]
    Host -->|"onOpen callback"| Open["Open Action"]
    Tile --> Leading["Tile Leading"]
    Tile --> Name["Tile File Name"]
    Tile --> Caption["Caption and Accessible Name"]
    Leading --> ViewUtils["Attachment View Utilities"]
    Caption --> ViewUtils
    Tile --> UI["Button and Image Primitives"]
```

### Public Surface

#### `OpenFrameAttachmentTile`

`OpenFrameAttachmentTile` renders the complete tile. It accepts an attachment item and an attachment profile, then derives the visual and semantic details from the item's state and metadata.

#### `OpenFrameAttachmentTileProps`

The props interface defines the component's host contract:

| Prop | Type | Required | Responsibility |
| --- | --- | --- | --- |
| `item` | `OpenFrameAttachmentItem` | Yes | File name, state, identifier, optional thumbnail, and error metadata |
| `profile` | `OpenFrameAttachmentProfile` | Yes | Caption and token-estimate display policy |
| `onRemove` | `(id: string) => void` | No | Removes a ready file, cancels an in-flight file, or dismisses an error |
| `onOpen` | `() => void` | No | Opens a sent attachment and changes the tile body into a button |
| `hideTokenEstimate` | `boolean` | No | Overrides the profile to hide the token estimate |
| `caption` | `string` | No | Replaces the computed second line and its derived accessible label content |
| `className` | `string` | No | Adds host-provided styling to the outer tile group |

The callback arguments deliberately remain small. The component returns the item identifier for removal and no event or item object for opening, leaving state updates and navigation in the host.

## Component Structure

The rendered structure consists of an outer semantic group, a tile frame, a two-line content area, and an optional remove button.

```mermaid
flowchart TD
    Group["Outer group"] --> Frame["Tile frame"]
    Group --> RemoveButton["Optional remove button"]
    Frame --> OpenFrame["Open button when onOpen exists"]
    Frame --> StaticFrame["Static div otherwise"]
    OpenFrame --> Body["Shared tile body"]
    StaticFrame --> Body
    Body --> Leading["32px leading area"]
    Body --> Text["Two-line text area"]
    Text --> FileName["Filename with middle truncation"]
    Text --> Caption["State, size, type, or custom caption"]
```

### `TileLeading`

`TileLeading` chooses the 32-pixel leading visual in this order:

1. An error state renders `FileBannedIcon` using the error color.
2. Uploading or scanning renders `DotsLoaderIcon` using the secondary text color.
3. A ready image with `thumbnailUrl` renders the thumbnail through the embed-safe `Image` shim. The image is 32 by 32 pixels, unoptimized, rounded, bordered, and intentionally has an empty alt value because the surrounding group supplies the file semantics.
4. An image without a thumbnail renders `FileImageIcon`.
5. Any other ready file renders `FileContentIcon`.

This keeps state feedback ahead of file-type feedback: an errored image shows the banned icon rather than an image thumbnail, and an upload in progress shows the loader rather than a stale preview.

### `TileFileName`

`TileFileName` calls `splitFileNameForTile` and renders the returned head and tail separately. The head can shrink with an ellipsis, while the tail is non-shrinking and preserves the final characters and extension. This keeps useful extension information visible in narrow tiles.

For example, a long PNG name can display as `outlook-erro…2026.png`, depending on the available width. The helper does not alter the source name; it only controls its visual presentation.

## State And Action Behavior

The tile reads the attachment state from `item.state` and applies both visual and interaction rules.

```mermaid
flowchart TD
    Start["Render item"] --> State{"Attachment state?"}
    State -->|"error"| Error["Banned icon and error styling"]
    State -->|"uploading or scanning"| Progress["Loader and always-visible remove"]
    State -->|"ready"| Ready["Preview or file icon"]
    Error --> RemoveAvailable{"onRemove supplied?"}
    Progress --> RemoveAvailable
    Ready --> OpenAvailable{"onOpen supplied?"}
    RemoveAvailable -->|"yes"| Remove["Invoke onRemove with item.id"]
    RemoveAvailable -->|"no"| NoRemove["No remove control"]
    OpenAvailable -->|"yes"| Button["Render tile frame as button"]
    OpenAvailable -->|"no"| Static["Render tile frame as static card"]
```

### State Presentation

| Item state | Leading visual | Frame treatment | Remove control |
| --- | --- | --- | --- |
| `uploading` | Dots loader | Standard card | Always visible when `onRemove` exists |
| `scanning` | Dots loader | Standard card | Always visible when `onRemove` exists |
| `ready` | Thumbnail, image icon, or file icon | Standard card | Visible on hover and keyboard focus when `onRemove` exists |
| `error` | Banned icon | Error border and secondary error background | Always visible when `onRemove` exists |

The implementation treats every state other than `ready` as requiring an always-visible remove control. This supports cancellation during upload or scanning and dismissal after validation or scanning failure.

## Caption And Semantics

By default, the second line is produced by `attachmentCaption(item, captionProfile)`. The profile controls whether a token estimate is shown. When `hideTokenEstimate` is true, the component creates a shallow profile override with `showTokenEstimate: false` before deriving the caption.

A caller-provided `caption` takes precedence over the profile-derived caption. It is appropriate when a sent-message tile should show a known size or a fallback file type rather than the current upload-oriented state text.

The outer group receives an accessible name from `attachmentAccessibleName` when no custom caption is supplied. With a custom caption, the label is built from the file name, the image-or-file classification, and the supplied caption. The body is marked `aria-hidden` because the group label is the single semantic summary for screen readers.

The action labels remain explicit:

- Opening uses `Open <file name>`.
- Removing uses `Remove <file name>`.

The `title` on the outer group exposes the unmodified file name as a browser tooltip, while the visible name may be middle-truncated.

## Interaction Contract

### Opening

When `onOpen` is present, the tile frame is rendered using the shared `Button` primitive with `variant="card"`. The button owns click, keyboard activation, and focus-ring behavior. The component does not add a second visual box around the button, so the card itself is the interactive target.

When `onOpen` is absent, the same body is rendered in a static `div`. This is the composer-oriented mode and avoids making an attachment appear actionable when the host cannot open it.

### Removing

When `onRemove` is present, the component renders a separate bare button positioned three pixels from the tile's top and right edges. Clicking it calls `onRemove(item.id)`.

The remove button is intentionally separate from the opening button. This prevents a removal click from being interpreted as an open action and allows the host to provide independent behavior for staged and sent attachments.

For a ready item, the remove control starts transparent and becomes visible on tile hover or keyboard focus. For uploading, scanning, and error items, it remains visible at all times. The `focus-visible` rule keeps keyboard access discoverable even when the pointer is not over the tile.

## Rendering And Styling Details

The tile frame uses the following layout characteristics:

- `h-12`, corresponding to a 48-pixel tile height.
- `min-w-[200px]` and `max-w-[220px]` for the attachment-tray width range.
- A six-pixel corner radius.
- A one-pixel border.
- Compact vertical padding and a leading/trailing spacing system token.
- A standard card background for non-error items.
- An error border and secondary error background for error items.

The content area uses `min-w-0` and `flex-1`, allowing the filename head and caption to truncate without forcing the tile beyond its width constraint. The filename tail uses `shrink-0` and `whitespace-pre` so the extension remains intact.

`className` is applied to the outer group rather than the inner frame. Host styling can therefore control placement or grouping without replacing the component's internal layout rules.

## Data And Event Flow

The tile is a leaf in the attachment lifecycle. Upload and validation hooks prepare the item, while the tile only reflects the current snapshot and emits user intent.

```mermaid
sequenceDiagram
    participant Host as Chat Host
    participant Tile as Attachment Tile
    participant User as User
    Host->>Tile: Pass item and profile
    Tile->>Tile: Derive leading visual and caption
    Tile-->>User: Render name, state, and action affordances
    alt User removes the attachment
        User->>Tile: Activate Remove button
        Tile->>Host: onRemove(item.id)
        Host->>Host: Update upload or attachment state
        Host->>Tile: Render updated item or remove tile
    else User opens a sent attachment
        User->>Tile: Activate tile button
        Tile->>Host: onOpen()
        Host->>Host: Resolve preview or download behavior
    end
```

The component has no internal attachment state and no effect hooks. A new prop snapshot is the only mechanism by which state changes become visible.

## Dependencies And Boundaries

The module imports the following categories of dependencies:

| Dependency | Role in the tile |
| --- | --- |
| `OpenFrameAttachmentItem` and `OpenFrameAttachmentProfile` | Attachment data and caption policy types from the chat protocol |
| `Image` from the embed shim | Safe image rendering abstraction for thumbnails |
| `cn` | Conditional class-name composition |
| Document and loader icons | Error, image, generic file, and progress visuals |
| `XmarkIcon` | Remove affordance |
| `Button` | Accessible open and remove actions |
| Attachment view utilities | Caption generation, accessible-name generation, image classification, and filename splitting |

The component does not directly depend on upload transport, NATS, message persistence, preview fetching, or token accounting services. Those concerns remain outside the tile and are represented only through the item, profile, caption, and callbacks supplied by the host.

## Testing Surface

The implementation exposes stable selectors for the behavior most likely to need component-level verification:

- `data-testid="openframe-attachment-frame"` identifies the card or open button.
- `data-testid="openframe-attachment-thumbnail"` identifies a rendered image thumbnail.
- `data-testid="openframe-attachment-name-head"` identifies the truncatable filename head.
- `data-testid="openframe-attachment-name-tail"` identifies the preserved filename tail and extension.
- `data-state` mirrors `item.state` on the outer group.
- `data-error` mirrors `item.error` on the outer group.

Useful behavioral assertions include:

1. Uploading and scanning render the loader and expose a remove action when `onRemove` is supplied.
2. Error items use error styling, the banned icon, and an always-visible remove action.
3. Ready image items use a thumbnail only when both `thumbnailUrl` and image classification are present.
4. Ready non-image items use the generic file icon.
5. `onOpen` changes the frame into a button and invokes the callback once when activated.
6. A supplied caption replaces the profile-derived caption and is reflected in the accessible group label.
7. Long names preserve the tail and extension while allowing the head to truncate.
8. `hideTokenEstimate` suppresses token-estimate text without mutating the caller's profile object.
9. A ready tile's remove control is hidden by default but becomes available on hover and keyboard focus.

## Maintenance Guidance

When changing this module, preserve the separation between presentation and lifecycle ownership. New upload states should define their visual treatment and removal affordance without introducing upload logic into the tile. Changes to captions, accessible names, image classification, or filename splitting should generally be made in the shared attachment-view utilities so all attachment surfaces remain consistent.

Keep the open and remove controls independently accessible. In particular, avoid nesting a second interactive element inside the opening button or moving removal behavior into `onOpen`; the current structure gives each action a distinct keyboard and screen-reader contract.

Finally, preserve the width and truncation constraints. The attachment tile is designed to fit into a horizontal tray, and displaying the filename extension is an intentional usability feature rather than incidental styling.

# Chat Openframe Attachment Tile

The Chat Openframe Attachment Tile module provides the compact, presentational tile used to display one file attached to an OpenFrame chat. It supports both composer attachments and attachments rendered beneath sent messages. The tile displays the file identity, visual type, caption or state, and optional actions for removing or opening the file.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package and is consumed by this repository's web application. The host owns the attachment item, upload lifecycle, and action handlers; the tile only renders the current state and invokes the callbacks it receives.

## Source And Ownership

- **Artifact:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** [`openframe-attachment-tile.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/openframe-attachment-tile.tsx)
- **Primary export:** `OpenFrameAttachmentTile`
- **Exported contract:** `OpenFrameAttachmentTileProps`
- **Runtime boundary:** the file is a client component and renders in the browser

## Purpose And Scope

The module solves a focused UI problem: represent a single attachment consistently across the upload tray and sent-message views without embedding upload or download policy in the component.

Its responsibilities are to:

- Render a fixed-height, constrained-width attachment card.
- Choose a leading visual for errors, in-progress work, images, and other files.
- Display a readable filename while preserving the filename tail and extension.
- Derive a state-aware caption when the caller does not provide one.
- Expose an optional remove action for ready, uploading, scanning, or errored items.
- Expose an optional open action that turns the tile card into a keyboard-accessible button.
- Provide accessible group and action labels.
- Apply error styling and expose attachment state through DOM attributes.

The component does not upload, scan, retry, fetch, remove, or open files itself. Those behaviors remain in the host or in the attachment hooks and transport layers that provide `item` and the callbacks.

## Architecture Overview

The tile sits at the presentation edge of the chat attachment flow. Protocol types describe the item and its display profile, view utilities derive labels and captions, and shared UI primitives provide the image and button behavior.

```mermaid
flowchart LR
    Host["Chat host or attachment tray"] --> Tile["OpenFrameAttachmentTile"]
    Protocol["Attachment item and profile"] --> Tile
    ViewUtils["Attachment view utilities"] --> Tile
    Tile --> Leading["TileLeading"]
    Tile --> FileName["TileFileName"]
    Tile --> Actions["Open and remove actions"]
    Tile --> Browser["Rendered chat UI"]
    Actions --> Host
```

### Dependency Roles

| Dependency | Role in the module |
| --- | --- |
| `OpenFrameAttachmentItem` | Supplies the file identity, lifecycle state, type information, thumbnail URL, error data, and item ID. |
| `OpenFrameAttachmentProfile` | Controls profile-dependent caption and token-estimate presentation. |
| `attachmentAccessibleName` | Builds the default screen-reader label when the caller does not override the caption. |
| `attachmentCaption` | Builds the default secondary line, including state or profile-driven information. |
| `isImageAttachment` | Determines whether the item should use image semantics and image visuals. |
| `splitFileNameForTile` | Splits a long filename into a shrinking head and a preserved tail. |
| `Image` | Renders an available thumbnail through the package's image shim. |
| `Button` | Supplies accessible interaction, focus behavior, and the card or bare-button visual variants. |
| Document and loader icons | Represent file, image, banned, and in-progress states. |

## Component Structure

`OpenFrameAttachmentTile` is the public component. Two private rendering helpers keep state-specific presentation local to the module:

- `TileLeading` selects the 32-pixel leading visual.
- `TileFileName` renders the split filename with middle truncation.

```mermaid
classDiagram
    class OpenFrameAttachmentTile {
        +item: OpenFrameAttachmentItem
        +profile: OpenFrameAttachmentProfile
        +onRemove?: (id: string) => void
        +onOpen?: () => void
        +hideTokenEstimate?: boolean
        +caption?: string
        +className?: string
    }
    class TileLeading {
        +render(item)
    }
    class TileFileName {
        +render(name)
    }
    class AttachmentViewUtilities {
        +attachmentAccessibleName(item, profile)
        +attachmentCaption(item, profile)
        +isImageAttachment(item)
        +splitFileNameForTile(name)
    }
    OpenFrameAttachmentTile --> TileLeading
    OpenFrameAttachmentTile --> TileFileName
    OpenFrameAttachmentTile --> AttachmentViewUtilities
```

## Public API

### `OpenFrameAttachmentTileProps`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `item` | `OpenFrameAttachmentItem` | Required | The attachment to render. Its state drives the icon, styling, caption, and removal behavior. |
| `profile` | `OpenFrameAttachmentProfile` | Required | Profile settings used when deriving the caption and accessibility label. |
| `onRemove` | `(id: string) => void` | Omitted | Removes, cancels, or dismisses the item. When omitted, no remove control is rendered. |
| `onOpen` | `() => void` | Omitted | Opens a sent-message attachment. When supplied, the tile body becomes a button. |
| `hideTokenEstimate` | `boolean` | `false` | Overrides the profile and suppresses the token estimate in derived captions. |
| `caption` | `string` | Omitted | Replaces the state/profile-derived secondary line. It also changes the accessible label construction. |
| `className` | `string` | Omitted | Adds caller-provided classes to the outer group wrapper. |

### Action Semantics

The callback meanings are intentionally host-oriented:

- `onRemove` receives `item.id`, not the whole item. The caller decides whether that means cancel, remove, or dismiss based on the current lifecycle state.
- `onOpen` takes no arguments because the host already closes over the attachment destination or viewer behavior.
- Providing `onOpen` changes the tile frame from a non-interactive `div` into a `Button` with the card variant.
- Providing `onRemove` is the only condition for rendering the remove control. The component does not invent a fallback action.

## State And Visual Behavior

The component recognizes the following item-state categories in its rendering logic:

| Item state or condition | Leading visual | Caption and styling | Remove control |
| --- | --- | --- | --- |
| `error` | Banned-file icon | Error-colored caption and error border/background | Always visible when `onRemove` is supplied |
| `uploading` | Dots loader | Derived state caption unless `caption` is supplied | Always visible when `onRemove` is supplied |
| `scanning` | Dots loader | Derived state caption unless `caption` is supplied | Always visible when `onRemove` is supplied |
| `ready` image with `thumbnailUrl` | 32-pixel thumbnail | Ready caption or caller caption | Hover/focus visible when `onRemove` is supplied |
| `ready` image without thumbnail | Image icon | Ready caption or caller caption | Hover/focus visible when `onRemove` is supplied |
| `ready` non-image | File-content icon | Ready caption or caller caption | Hover/focus visible when `onRemove` is supplied |
| Other non-ready states | File or state-specific presentation as determined by the item | Derived caption | Always visible when `onRemove` is supplied |

A ready tile uses the normal card surface. An error tile uses the error border and secondary error background. The outer wrapper always exposes `data-state`, and it exposes `data-error` from `item.error`, which supports inspection and targeted styling without making the component responsible for error interpretation.

## Rendering And Data Flow

The component derives a caption profile before rendering. When `hideTokenEstimate` is true, it creates a shallow profile override with `showTokenEstimate: false`; otherwise it passes the original profile to the view utilities.

```mermaid
flowchart TD
    Start["Receive item, profile, and optional callbacks"] --> Profile["Apply hideTokenEstimate override"]
    Profile --> Error["Check item state"]
    Error -->|"error"| ErrorView["Banned icon and error surface"]
    Error -->|"uploading or scanning"| ProgressView["Loader and cancellable surface"]
    Error -->|"ready"| ImageCheck["Check image type and thumbnail"]
    ImageCheck -->|"image with thumbnail"| Thumbnail["Render 32px thumbnail"]
    ImageCheck -->|"image without thumbnail"| ImageIcon["Render image icon"]
    ImageCheck -->|"other file"| FileIcon["Render file icon"]
    ErrorView --> Content["Render filename and caption"]
    ProgressView --> Content
    Thumbnail --> Content
    ImageIcon --> Content
    FileIcon --> Content
    Content --> OpenCheck["Check onOpen"]
    OpenCheck -->|"provided"| OpenButton["Render card as button"]
    OpenCheck -->|"omitted"| StaticFrame["Render static card"]
    OpenButton --> RemoveCheck["Check onRemove"]
    StaticFrame --> RemoveCheck
    RemoveCheck -->|"provided"| RemoveButton["Render remove control"]
    RemoveCheck -->|"omitted"| Complete["Finish tile"]
    RemoveButton --> Complete
```

## Filename Presentation

`TileFileName` uses `splitFileNameForTile` to preserve the useful end of a filename. The head is allowed to shrink with an ellipsis, while the tail is kept at its intrinsic width and includes the final characters and extension when applicable.

This approach prevents long names from pushing the tile beyond its visual constraints while retaining the part users commonly need to identify a file type or revision. The two portions have test IDs:

- `openframe-attachment-name-head`
- `openframe-attachment-name-tail`

The outer tile also sets the complete `item.name` as its `title`, so the untruncated name remains available as a native hover hint.

## Accessibility And Interaction

The module makes the following accessibility decisions:

- The outer wrapper uses `role="group"` and an attachment-specific `aria-label`.
- The visual body is marked `aria-hidden` because the group label provides the consolidated spoken description.
- A supplied `caption` produces a label in the form of the filename, image/file classification, and caption.
- Without a supplied caption, `attachmentAccessibleName` derives the label from the item and effective profile.
- An openable tile uses a real button, keyboard activation, and a focus ring rather than placing an unlabelled click handler on a generic element.
- The open action is labelled `Open {filename}`.
- The remove action is labelled `Remove {filename}`.
- The remove action is visible for keyboard focus even when the ready-state control is visually hidden until hover.
- The thumbnail has an empty alternative because the parent group label describes the attachment; it is not treated as an independent content image.

## Layout And Styling Contract

The tile's frame is deliberately constrained:

- Height: 48 pixels.
- Minimum width: 200 pixels.
- Maximum width: 220 pixels.
- Leading visual: 32 pixels square.
- Filename and caption: flexible, left-aligned content.
- Filename: middle truncation with a non-shrinking tail.
- Ready surface: card background with the standard attachment border.
- Error surface: error border and secondary error background.
- Remove affordance: 16 pixels square, positioned 3 pixels from the top and right edges.

The caller can add classes through `className`, but the component retains responsibility for its structural sizing and state-specific styles. A host should therefore place tiles in a flex or grid container that can accommodate the minimum width and allow the tile's `shrink-0` behavior to work as intended.

## Typical Integration Patterns

### Composer Attachment

Use a static tile with `onRemove` so the user can cancel an upload, dismiss a rejected file, or remove a ready staged file. Do not provide `onOpen` unless the composer explicitly supports opening the staged file.

```tsx
<OpenFrameAttachmentTile
  item={attachment}
  profile={attachmentProfile}
  onRemove={removeAttachment}
/>
```

### Sent-Message Attachment

Use `onOpen` to make the complete tile a button. Provide a caller-owned caption when the message view has a known file size or type and hide the token estimate when that estimate is not relevant to a sent message.

```tsx
<OpenFrameAttachmentTile
  item={attachment}
  profile={attachmentProfile}
  onOpen={() => openAttachment(attachment)}
  hideTokenEstimate
  caption={attachmentSizeLabel}
/>
```

These examples describe the component contract; the host remains responsible for choosing the actual attachment state source and implementing `removeAttachment` or `openAttachment`.

## Process Flows

### Removing Or Cancelling An Attachment

```mermaid
sequenceDiagram
    participant User
    participant Tile as Attachment Tile
    participant Host as Chat Host
    participant State as Attachment State
    User->>Tile: Activates Remove button
    Tile->>Host: Calls onRemove(item.id)
    Host->>State: Removes, cancels, or dismisses item
    State-->>Host: Produces updated item list
    Host-->>Tile: Re-renders without or with updated item
```

### Opening A Sent Attachment

```mermaid
sequenceDiagram
    participant User
    participant Tile as Attachment Tile
    participant Host as Chat Host
    participant Viewer as Attachment Viewer
    User->>Tile: Activates tile button
    Tile->>Host: Calls onOpen()
    Host->>Viewer: Opens or navigates to attachment
    Viewer-->>User: Presents attachment
```

## Testing And Diagnostics

The source exposes stable test hooks that are useful for component-level and integration tests:

| Test ID or attribute | Purpose |
| --- | --- |
| `openframe-attachment-frame` | Locates the interactive or static tile frame. |
| `openframe-attachment-thumbnail` | Confirms that a ready image thumbnail rendered. |
| `openframe-attachment-name-head` | Inspects the shrinking filename head. |
| `openframe-attachment-name-tail` | Inspects the preserved filename tail. |
| `data-state` | Verifies the rendered attachment lifecycle state. |
| `data-error` | Verifies the item error value exposed by the wrapper. |

Recommended coverage should verify:

1. Each visual branch for error, uploading, scanning, ready image, and ready non-image items.
2. Thumbnail rendering only when both an image classification and `thumbnailUrl` are present.
3. Filename splitting for short names, long names, and names with extensions.
4. Caption precedence: explicit `caption` over profile-derived caption.
5. Token-estimate suppression through `hideTokenEstimate`.
6. `onRemove` invocation with the item ID.
7. `onOpen` conversion of the tile frame into a button.
8. Accessible labels for the group, open action, and remove action.
9. Remove-control visibility for ready versus non-ready states.
10. Error styling and the `data-error` diagnostic attribute.

## Design Constraints And Maintenance Notes

- Keep lifecycle decisions outside the tile. Adding upload retries, network calls, or viewer state here would violate its presentational boundary.
- Preserve the distinction between `caption` and profile-derived caption. A caller-supplied caption is an explicit message-view presentation choice and must remain authoritative.
- Preserve the `onRemove` guard. A sent-message tile must not show a remove control accidentally.
- Preserve the real button when `onOpen` is supplied. Replacing it with a clickable `div` would regress keyboard and focus behavior.
- Keep the filename tail non-shrinking so extensions and identifying suffixes remain visible.
- Treat the image shim and shared `Button` as package integration points rather than replacing them with application-specific primitives.
- When adding a new attachment state, update the leading visual, caption utility contract, accessibility wording, removal policy, and test coverage together.

## Module Boundary Summary

```mermaid
flowchart LR
    Item["OpenFrameAttachmentItem"] --> Tile["Chat Openframe Attachment Tile"]
    Profile["OpenFrameAttachmentProfile"] --> Tile
    Callbacks["Host callbacks"] --> Tile
    Tile --> Visual["State-aware visual tile"]
    Tile --> Accessible["Accessible labels and actions"]
    Tile --> Diagnostics["State and error data attributes"]
    Visual --> Chat["Composer tray or sent message"]
    Accessible --> Chat
    Diagnostics --> Chat
```

In summary, the Chat Openframe Attachment Tile is a small boundary component with a deliberately narrow responsibility: faithfully render one attachment and delegate all ownership and side effects to its host.
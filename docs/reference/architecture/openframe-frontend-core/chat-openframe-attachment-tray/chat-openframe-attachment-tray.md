# Chat Openframe Attachment Tray

The Chat Openframe Attachment Tray is the presentational tray used by the OpenFrame chat composer to display files that have already been staged for attachment. It receives attachment records, an OpenFrame attachment profile, and a removal callback from its host. It does not own upload state, perform validation, upload files, or communicate with a backend.

The implementation is provided by the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend. Its source is [`openframe-attachment-tray.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/openframe-attachment-tray.tsx).

## Purpose And Scope

The component bridges staged attachment state and the chat composer presentation layer:

- It renders nothing when there are no staged items.
- It renders one attachment tile per item.
- It delegates tile-level rendering and removal behavior to `OpenFrameAttachmentTile`.
- It chooses a tray layout from the explicit `placement` prop or `profile.trayPlacement`.
- It reports removal intent through `onRemove`, leaving the owning hook, uploader, or composer to update the item list.
- It provides an accessible list name, placement metadata, and tile-level accessible labels.

Guide-mode chips from the separate chat attachment bar are intentionally outside this module. This tray is for the OpenFrame composer attachment flow.

## Architecture Overview

The tray is a thin rendering boundary. The host supplies the current immutable item collection and the attachment profile; the tray supplies layout and forwards each item to a tile.

```mermaid
flowchart LR
    Host["Chat Composer Host"] -->|"items, profile, onRemove"| Tray["OpenFrame Attachment Tray"]
    Profile["OpenFrame Attachment Profile"] --> Tray
    Tray -->|"one item per list entry"| Tile["OpenFrame Attachment Tile"]
    Tile -->|"remove id"| Host
    Host -->|"updated items"| Tray
```

### Runtime Ownership

| Concern | Owner | Tray Responsibility |
|---|---|---|
| Attachment collection | Host, uploader, or attachment hook | Read-only rendering of `items` |
| File validation | Attachment validation layer | None |
| Upload and progress updates | Attachment upload layer | Reflect the current item state through the tile |
| Attachment limits and accepted types | `OpenFrameAttachmentProfile` and its surrounding flow | Use profile values indirectly through tile presentation and placement |
| Removal mutation | Host callback | Invoke `onRemove(item.id)` through the tile |
| Layout and overflow treatment | `OpenFrameAttachmentTray` | Select below or above layout |
| Individual file presentation | `OpenFrameAttachmentTile` | Pass `item`, `profile`, and `onRemove` through |

## Component API

### `OpenFrameAttachmentTrayProps`

The public props are:

| Prop | Type | Required | Description |
|---|---|---:|---|
| `items` | `readonly OpenFrameAttachmentItem[]` | Yes | Staged files to display. An empty array suppresses the tray entirely. |
| `profile` | `OpenFrameAttachmentProfile` | Yes | Product-specific attachment policy and presentation settings. |
| `onRemove` | `(id: string) => void` | Yes | Callback invoked when a tile's remove action is activated. |
| `placement` | `OpenFrameAttachmentTrayPlacement` | No | Overrides `profile.trayPlacement` for this render. |
| `className` | `string` | No | Additional class names applied to the outer tray wrapper. |

The component accepts a read-only item array, which documents that it does not mutate the collection in place. The callback is the only mutation boundary exposed by this component.

### `OpenFrameAttachmentItem`

Each item contains the identity and display data needed by the tile:

- `id`: stable identity used as the React list key and removal callback value.
- `name`: displayed file name and accessible label input.
- `size`: file size in bytes.
- `mediaType`: the sniffed media type when known, used to distinguish image presentation from generic file presentation.
- `state`: current attachment lifecycle state, such as a staged, uploading, ready, or error state as defined by the shared attachment protocol.
- `error`: optional error code when the state is `error`.
- `progress`: optional upload percentage while the item is uploading.
- `thumbnailUrl`: optional local blob URL or host-provided thumbnail address for image tiles.
- `tokenEstimate`: optional model token estimate for profiles that display it.

The tray does not inspect these fields directly. It passes the complete item to `OpenFrameAttachmentTile`, preserving the separation between collection layout and item rendering.

### `OpenFrameAttachmentProfile`

The profile describes product policy and visual behavior, including:

- maximum file size and file counts,
- accepted attachment types,
- archive and video feature switches,
- default tray placement,
- attachment entry point,
- whether ready files show token estimates.

The tray uses the profile's `trayPlacement` as the default and passes the profile to every tile. Validation and upload code can use the other policy fields before items reach the tray.

## Layout Behavior

The resolved placement is calculated as:

```text
resolved placement = placement ?? profile.trayPlacement
```

The two supported layout modes have distinct interaction behavior.

### Below Placement

The `below` layout is intended for the Mingo composer:

- The tray appears below the input row.
- Tiles wrap onto additional lines when needed.
- Padding includes an indentation intended to align the tiles after the composer’s plus affordance.
- No overflow gradient is rendered.

### Above Placement

The `above` layout is intended for the Fae composer:

- The tray appears above the input row.
- Tiles remain in one horizontal row.
- Horizontal scrolling is enabled when the collection is wider than the available space.
- Native scrollbars are visually hidden.
- A right-edge gradient indicates that additional content may continue beyond the visible area.
- The outer wrapper has a bottom border.

```mermaid
flowchart TD
    Start["Render tray"] --> Empty{"Items empty?"}
    Empty -->|"Yes"| Null["Render nothing"]
    Empty -->|"No"| Resolve["Resolve placement"]
    Resolve --> Below{"Placement below?"}
    Below -->|"Yes"| Wrap["Render wrapping list below composer"]
    Below -->|"No"| Scroll["Render horizontal scrolling list above composer"]
    Scroll --> Fade["Add right-edge fade and bottom border"]
    Wrap --> Tiles["Render attachment tiles"]
    Fade --> Tiles
```

## Rendering And Interaction Flow

For every render with one or more items, the component builds an unordered list with the accessible label `Attached files`. Each item is rendered in a non-shrinking list entry, keyed by its stable `id`, and receives the same profile and removal callback.

```mermaid
sequenceDiagram
    participant Host as Chat Composer Host
    participant Tray as Attachment Tray
    participant Tile as Attachment Tile
    Host->>Tray: Provide items, profile, and onRemove
    Tray->>Tray: Resolve placement from prop or profile
    Tray->>Tile: Render each item with profile and callback
    Tile-->>Host: Invoke onRemove with item id
    Host->>Host: Remove or update the staged item
    Host->>Tray: Render the updated item collection
```

Removal is intentionally event-based. The tile invokes the callback with the item identifier; the tray does not filter `items`, revoke blob URLs, cancel uploads, or display a confirmation dialog. Those responsibilities remain with the owning attachment flow.

## Dependency Relationships

The module has a small dependency surface:

```mermaid
flowchart LR
    Protocol["Chat Attachment Protocol Types"] --> Tray["OpenFrame Attachment Tray"]
    Styles["cn Class Utility"] --> Tray
    Tray --> Tile["OpenFrame Attachment Tile"]
    Tile --> Policy["Attachment Profile Presentation"]
    Tile --> Item["Attachment Item State"]
```

### Shared Protocol Types

`OpenFrameAttachmentItem`, `OpenFrameAttachmentProfile`, and `OpenFrameAttachmentTrayPlacement` come from the shared chat attachment profile definitions in the library. These types make the tray compatible with the same item and product-profile model used by the surrounding attachment flow.

### `cn`

The `cn` utility combines the base layout classes, placement-specific classes, and the optional consumer-provided `className`. It is used for both the list and the `above` wrapper.

### `OpenFrameAttachmentTile`

The tile owns the visual representation of an individual attachment. It handles the file name, thumbnail or leading icon, status caption, error styling, progress or token presentation supplied by the profile, and the remove control. The tray supplies the item and callback but does not duplicate those concerns.

## State And Empty Behavior

The tray is derived entirely from props and has no local React state. Its observable states are therefore controlled by the host:

1. **Empty**: `items.length === 0`; the component returns `null`.
2. **Populated below**: items render in a wrapping list below the input row.
3. **Populated above**: items render in a horizontally scrollable list above the input row.
4. **Item-specific status**: each tile reflects the `state`, `error`, `progress`, thumbnail, and token estimate on its item.

This design avoids a second source of truth for upload state. When an upload progresses or fails, the host replaces or updates the corresponding item and re-renders the tray.

## Accessibility And Semantics

The component establishes several accessibility affordances:

- The collection is an unordered list with `aria-label="Attached files"`.
- The resolved layout is exposed as `data-placement` on the list, which can support targeted styling or automated checks without changing the accessible name.
- Decorative overflow treatment is marked `aria-hidden` and cannot receive pointer events.
- The tile supplies the item-level group label and accessible remove action.
- Horizontal scrolling is available in the `above` layout without requiring a custom scroll control.

The tray itself does not add an interactive role. Interaction belongs to the tile’s remove control and any optional tile open action supported elsewhere by the tile API.

## Integration Guidance

A host integrating the tray should:

1. Maintain a stable `id` for every staged attachment.
2. Pass the current item snapshot rather than mutating the array during render.
3. Implement `onRemove` so it removes the item from the host state and performs any related cleanup, such as cancelling an upload or releasing a local object URL.
4. Supply the product profile used by the relevant OpenFrame chat surface.
5. Use `placement` only when a surface-specific override is required; otherwise let the profile select the product default.
6. Keep guide-mode attachment chips separate from this tray, as the component is not designed to render those chips.

The tray does not prescribe how items are created. An application may combine it with the shared attachment hooks, upload logic, validation utilities, or a custom host-owned queue, provided the resulting objects satisfy `OpenFrameAttachmentItem`.

## Operational Considerations

### Upload Failures

An error item remains visible because the tray renders every supplied item. The tile is responsible for error styling and status text. The host decides whether a failed item can be retried, removed, or replaced.

### Large Collections

The `above` layout avoids wrapping and uses horizontal scrolling, while the `below` layout wraps naturally. File-count limits should be enforced by the owning attachment flow using the profile; the tray does not truncate or reject items.

### Visual Customization

Use `className` for host-level placement or spacing adjustments. The component retains its semantic structure and placement-specific behavior while allowing the consumer to add classes to the outer wrapper.

### Product-Specific Defaults

The default placement comes from `profile.trayPlacement`, so the same component can support different product surfaces without duplicating layout components. An explicit prop override is useful for a temporary surface variation, but it should remain consistent with the host’s composer geometry.

## Testing Considerations

Tests for this module should verify behavior rather than implementation details:

- An empty `items` array renders no tray or list.
- One item renders one list entry and one tile.
- Multiple items preserve input order and use stable item identity.
- An explicit placement overrides the profile placement.
- The profile placement is used when no override is provided.
- `below` applies wrapping layout behavior.
- `above` applies horizontal overflow behavior and renders the decorative fade.
- Activating a tile’s remove action calls `onRemove` with the correct item ID.
- Item state and error data remain available to the tile.
- The list exposes the `Attached files` accessible name and resolved placement metadata.

## Summary

Chat Openframe Attachment Tray is a deliberately stateless presentation component for staged chat files. Its core contract is simple: render the supplied items using the supplied profile, choose a product-appropriate tray placement, and send removal intent back to the owner. Uploading, validation, lifecycle mutation, and resource cleanup remain outside the tray, making it reusable across OpenFrame chat surfaces while keeping attachment state centralized in the host flow.

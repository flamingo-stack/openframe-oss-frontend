# Chat Openframe Attachment Tray

The Chat Openframe Attachment Tray is the presentational composer surface for staged files in OpenFrame chat experiences. It renders one attachment tile per item, delegates tile-level rendering and removal controls to `OpenFrameAttachmentTile`, and leaves ownership of attachment data and upload state to the host or uploader.

The implementation is provided by the OpenFrame OSS Library and consumed at runtime by this repository's web application. It is intentionally separate from the hub chat attachment chips exposed by the Chat Attachment Bar.

**Source:** [OpenFrame Attachment Tray implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/openframe-attachment-tray.tsx)

## Purpose and Scope

The Chat Openframe Attachment Tray has four responsibilities:

- Render nothing when there are no staged items.
- Select the tray position from an explicit `placement` override or the attachment profile's default.
- Render staged items as a semantic list of non-shrinking attachment tiles.
- Forward removal requests using each item's stable identifier.

It does **not** upload files, validate file contents, manage progress, mint storage URLs, or own attachment state. Those concerns belong to the host integration and attachment hooks, such as the attachment staging and upload flow represented by `useChatAttachments`.

## Architecture Overview

The module sits between chat composition state and the reusable attachment tile. The profile supplies presentation and product policy inputs, while the item collection supplies the current staged-file view.

```mermaid
flowchart LR
    Host["Chat composer host"] --> Tray["OpenFrameAttachmentTray"]
    Profile["OpenFrame attachment profile"] --> Tray
    Items["Staged attachment items"] --> Tray
    Tray --> Tile["OpenFrameAttachmentTile"]
    Tile --> Remove["onRemove item identifier"]
    Remove --> Host
```

The tray is a view adapter rather than a state container. A parent can replace the item array after an upload transition, remove an item in response to the callback, or change the selected profile without requiring the tray to synchronize local state.

## Public API

### `OpenFrameAttachmentTray`

`OpenFrameAttachmentTray` accepts `OpenFrameAttachmentTrayProps`:

| Property | Type | Required | Behavior |
| --- | --- | --- | --- |
| `items` | `readonly OpenFrameAttachmentItem[]` | Yes | Items to display in their supplied order. |
| `profile` | `OpenFrameAttachmentProfile` | Yes | Product and attachment presentation policy passed to each tile. |
| `onRemove` | `(id: string) => void` | Yes | Called when a tile's remove control is activated. |
| `placement` | `OpenFrameAttachmentTrayPlacement` | No | Overrides `profile.trayPlacement` for this render. |
| `className` | `string` | No | Additional class names applied to the outer wrapper. |

The `items` property is readonly at the component boundary. This documents that the tray does not mutate the caller's collection.

### Item Contract

Each `OpenFrameAttachmentItem` supplies the tile with the identity and display state it needs:

- `id` is the stable key used for React list reconciliation and removal callbacks.
- `name` is the displayed file name and accessible label input.
- `size` contains the file size in bytes.
- `mediaType`, when known, is the sniffed media type used to distinguish image and file presentation.
- `state` describes the current staged-file state.
- `error` may identify the failure when `state` is `error`.
- `progress` may contain upload progress from 0 to 100 while uploading.
- `thumbnailUrl` may identify a local blob URL or host-provided thumbnail.
- `tokenEstimate` may be displayed when the profile enables token estimates.

The tray does not interpret these fields. It passes each complete item and the profile to `OpenFrameAttachmentTile`.

### Profile Contract

`OpenFrameAttachmentProfile` contains both product policy and tray presentation defaults. Relevant fields include:

- `product`, identifying the OpenFrame product surface.
- `maxFileBytes`, `maxFilesPerMessage`, and `maxFilesPerChat`, which describe attachment limits enforced by surrounding flows.
- `types`, `allowArchives`, and `allowVideo`, which describe accepted attachment classes.
- `trayPlacement`, the default position used when the component-level override is absent.
- `entryPoint`, identifying how the attachment flow was opened.
- `showTokenEstimate`, controlling whether ready-file token estimates can appear on tiles.

The tray itself does not enforce the limits or allowlist. It is a rendering component and assumes the supplied items have already been admitted or represented as an error state by the owning flow.

## Rendering Behavior

### Empty State

When `items.length` is zero, the component returns `null`. This prevents an empty wrapper, list, or gradient from consuming space in the composer.

### Placement Selection

The effective placement is calculated as:

```text
placement ?? profile.trayPlacement
```

An explicit placement therefore has precedence over the profile. If no override is supplied, the product profile determines the layout.

### Below Placement

The `below` layout is intended for a tray under the composer input row:

- Items wrap onto additional lines.
- The list has bottom spacing and horizontal indentation.
- Tiles remain non-shrinking so each tile preserves its minimum presentation width.
- The outer wrapper receives the supplied `className` without adding a border or scroll-fade layer.

### Above Placement

The `above` layout is intended for a tray above the input row:

- Items remain in one horizontal row.
- The list scrolls horizontally when the collection is wider than its container.
- Native scrollbars are visually hidden while scrolling remains available.
- A right-edge gradient indicates that more content may continue off-screen.
- The outer wrapper adds a bottom border and is positioned relatively so the gradient can overlay the list.

```mermaid
flowchart TD
    Start["Receive items and profile"] --> Empty{{"Items empty?"}}
    Empty -->|"Yes"| Null["Render nothing"]
    Empty -->|"No"| Resolve["Resolve explicit placement or profile placement"]
    Resolve --> Position{{"Placement"}}
    Position -->|"below"| Wrap["Render wrapping list below the input row"]
    Position -->|"above"| Scroll["Render horizontal scrolling list with edge fade"]
    Wrap --> Tiles["Render one attachment tile per item"]
    Scroll --> Tiles
```

## Component Interaction

For every item, the tray creates a list item keyed by `item.id` and renders `OpenFrameAttachmentTile` with the item, profile, and tray callback. The tile owns the visual state of an individual file, including its name, status caption, thumbnail or leading mark, and remove control.

```mermaid
sequenceDiagram
    participant Host as Chat composer host
    participant Tray as OpenFrameAttachmentTray
    participant Tile as OpenFrameAttachmentTile
    Host->>Tray: Pass items, profile, and onRemove
    Tray->>Tray: Return null when items is empty
    Tray->>Tray: Resolve effective placement
    Tray->>Tile: Pass item, profile, and onRemove
    Tile-->>Host: Render file state and remove control
    Host->>Tray: Update items after removal
    Tray-->>Host: Re-render without removed item
```

The tray does not pass an `onOpen` handler, so the tile is rendered as a non-openable attachment card in this composition surface. Removal remains available through the tile's remove button.

## Data and Upload Lifecycle

The tray can display items at any point in a host-managed lifecycle. A typical uploader may expose stages such as content sniffing, uploading, ready, and error. The tray simply re-renders as the item objects change.

The broader attachment flow represented by `useChatAttachments` performs work outside this module:

1. Add files with stable client-side identifiers.
2. Deduplicate files and apply local size limits.
3. Sniff file bytes rather than trusting a user-supplied extension or MIME value.
4. Request an authenticated upload URL.
5. Upload bytes while updating progress.
6. Mark the item ready with server-issued storage metadata, or mark it as an error.
7. Remove or clear items, aborting in-flight work when appropriate.

```mermaid
stateDiagram-v2
    [*] --> Staged
    Staged --> Uploading: "Accepted by host"
    Uploading --> Ready: "Upload completed"
    Uploading --> Error: "Validation or upload failed"
    Staged --> Error: "Local validation failed"
    Error --> [*]: "Removed"
    Ready --> [*]: "Removed"
```

This separation is important: the tray can display an error tile or an in-progress tile without needing to know why the state changed or how cancellation is implemented.

## Accessibility and Semantics

The tray uses a semantic unordered list with the accessible label `Attached files`. Each file is represented by a list item containing the tile. This gives assistive technology a discoverable collection boundary while preserving the caller's item order.

Placement is exposed through `data-placement`, which supports inspection and styling without making layout state part of the visible text. The tile is responsible for its own accessible group label and removal button label, including the file name.

The above layout's gradient is marked `aria-hidden` and is pointer-events-free. It is decorative and does not interfere with horizontal scrolling or keyboard interaction. Hidden scrollbars do not disable scrolling; keyboard and touch scrolling remain available through the list.

## Styling and Layout Details

The tray uses the shared `cn` utility to combine base classes, placement-specific classes, and the caller's `className`.

| Area | Layout characteristics |
| --- | --- |
| List base | Flex layout, no list marker, no default margin or padding, shared small gap. |
| Below list | Wrapping flex row with bottom and horizontal padding. |
| Above list | Horizontal overflow, compact padding, hidden scrollbar styling, right-side padding for the fade. |
| Above wrapper | Relative positioning and a bottom border. |
| Edge fade | Decorative, right-aligned gradient from the card surface to transparent. |
| Child items | `shrink-0`, preserving tile width during wrapping or scrolling. |

The gradient uses the card surface color and therefore assumes the tray is placed against the standard OpenFrame card background. Consumers should use `className` for surrounding layout adjustments rather than changing the tray's item ownership model.

## Integration Guidance

Use the tray when the host already has an array of OpenFrame attachment items and needs a compact visual representation in the composer. Pair it with the surrounding attachment controls and upload hook rather than embedding upload logic in a tile or tray wrapper.

A host integration should:

- Keep item identifiers stable across renders.
- Pass the latest immutable item collection after every upload or removal transition.
- Make `onRemove` remove the item from the owning state and cancel any associated work when applicable.
- Select a placement that matches the product profile unless a local composition requires an explicit override.
- Keep validation and upload policy in the attachment flow, not in this presentational component.
- Render the tray close to the composer input so the `below` and `above` spacing conventions remain meaningful.

The tray can coexist with the separate Chat Attachment Bar, but the two surfaces represent different interaction patterns and should not be treated as interchangeable components.

## Operational Invariants

The implementation relies on the following invariants:

1. Empty input produces no DOM output.
2. Every rendered item has a stable React key derived from its attachment identifier.
3. Every item receives the same profile and removal callback.
4. Explicit placement wins over the profile default.
5. The tray never mutates `items` or `profile`.
6. Attachment lifecycle transitions are reflected by the caller replacing item data.
7. Above-placement decoration is non-interactive and hidden from assistive technology.

## Testing Considerations

Tests for the Chat Openframe Attachment Tray should cover behavior rather than implementation details:

- Empty items render no tray.
- A non-empty collection renders an `Attached files` list with one entry per item.
- Items preserve input order and use their identifiers for stable list identity.
- The profile placement is used when no override is provided.
- An explicit `placement` overrides the profile placement.
- `below` receives wrapping layout behavior.
- `above` receives horizontal overflow behavior, a border wrapper, and a decorative fade.
- Removing a tile calls `onRemove` with the correct item identifier.
- Item state changes are reflected by re-rendering the corresponding tile.
- The component does not initiate uploads or alter caller-owned arrays.

## Ownership and Dependencies

The component is defined in the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. Its direct implementation dependencies are:

- `OpenFrameAttachmentItem`, `OpenFrameAttachmentProfile`, and `OpenFrameAttachmentTrayPlacement` from the attachment profile protocol.
- `cn` from the shared utility layer.
- `OpenFrameAttachmentTile` from the sibling attachment tile component.

The OpenFrame OSS Frontend consumes this library artifact as its frontend component dependency. Runtime upload behavior, authenticated storage access, and chat submission are supplied by the consuming application and the surrounding OpenFrame attachment hooks.

## Summary

The Chat Openframe Attachment Tray is a small, deliberately stateless boundary in the OpenFrame composer. It converts host-owned staged attachment data into either a wrapping tray below the input or a horizontally scrolling tray above it, while delegating file-specific rendering to `OpenFrameAttachmentTile` and lifecycle decisions to the host. Its empty-state handling, placement override, stable item keys, semantic list, and decorative overflow cue define the component's primary contract.

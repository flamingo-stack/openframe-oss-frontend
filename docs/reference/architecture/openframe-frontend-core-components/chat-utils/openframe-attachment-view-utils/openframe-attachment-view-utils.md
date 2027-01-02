# Openframe Attachment View Utils

## Purpose

The Openframe Attachment View Utils module provides the presentation and gating logic used by OpenFrame attachment tiles, the attachment tray, and ticket attachment surfaces. It is implemented in the `@flamingo-stack/openframe-frontend-core` library and run by this repository's `apps/web` application.

The module keeps display decisions pure and separate from React components. Given attachment records and an attachment profile, it determines:

- How file names, sizes, token estimates, progress, and errors are displayed.
- Whether an attachment is treated as an image.
- What assistive technology announces for an attachment.
- Which files can be sent immediately.
- Whether sending must wait for uploads, scans, message limits, or context limits.
- How the tray counter and explanatory notices are assembled.

The source of the core utility implementation is [`openframe-attachment-view.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/openframe-attachment-view.ts).

## Position in the System

Openframe Attachment View Utils sits between attachment protocol data and user-facing attachment controls. Attachment profiles and item states come from the chat attachment protocol. Upload and validation code produces or updates those states. This module then converts them into render-ready strings, counts, and send guards.

```mermaid
flowchart LR
    protocol["Attachment protocol items and profiles"] --> view["Openframe Attachment View Utils"]
    upload["Upload and validation state"] --> view
    view --> tiles["Attachment tiles"]
    view --> tray["Attachment tray and composer"]
    view --> accessibility["Accessible names and status text"]
    view --> send["Send eligibility"]
    view --> ticket["Ticket attachment presentation"]
```

The module is not an upload transport and does not mutate attachment state. It is a read-only projection layer. The host owns state transitions such as selecting a file, uploading it, scanning it, retrying it, or removing it.

## Architecture Overview

The module contains one utility source file with three closely related responsibilities:

1. **Tile presentation** — file-name splitting, image detection, token formatting, captions, and accessible names.
2. **Send readiness** — filtering ready items and identifying pending work.
3. **Tray summarization** — deriving counters, notices, error notes, token totals, and blocking conditions.

Two UI components are included in the documented component set because they consume the same attachment-oriented presentation concepts:

- `TicketAttachmentsList` renders persisted ticket attachments with optional thumbnails, source labels, deletion, and download actions.
- `DeletedUserAvatar` preserves an accessible identity placeholder when an attachment-related ticket or message row refers to a deleted user.

```mermaid
flowchart TD
    items["OpenFrame attachment items"] --> tile["Tile presentation helpers"]
    items --> summary["Tray summarization"]
    profile["Attachment profile"] --> tile
    profile --> summary
    context["Chat file count and context remaining"] --> summary
    tile --> copy["Captions, names, and labels"]
    summary --> counter["Counter and notices"]
    summary --> gate["Send gate"]
    summary --> ready["Ready attachments"]

    subgraph presentation["Presentation surfaces"]
        copy --> tile_surface["Attachment tile"]
        counter --> tray_surface["Attachment tray"]
        gate --> composer["Composer send control"]
        ready --> host["Host send payload"]
    end
```

## Core Utility API

### `splitFileNameForTile`

Splits a file name into a shrinking head and a fixed tail. The tail preserves the final four characters of the stem and the extension, allowing a long name to retain identifying ending text such as `2026.png`. Names whose stem is short enough are returned unchanged with an empty tail.

This supports a tile layout where the head can receive an ellipsis while the extension remains visible. The function does not change the underlying file name.

### `formatTokenEstimate`

Formats a numeric token estimate for compact UI text:

- Values below 1,000 are rounded and displayed as `~840`.
- Values from 1,000 to below 10,000 use one decimal place when needed, such as `~2.6k`.
- Larger values are rounded to whole thousands, such as `~12k`.

The result is presentation text, not a replacement for the numeric estimate used in context calculations.

### `isImageAttachment`

Determines whether an item should be rendered as an image. It prefers the declared media type. If no media type is available, it falls back to the file extension and the attachment protocol's supported image-extension list.

This precedence allows a trusted protocol media type to override an ambiguous or missing filename extension while still supporting files that only have a name.

### `attachmentErrorCaption`

Maps an attachment error code to the short line shown on an attachment tile. Examples include `Over ... MB`, `Format not allowed`, `Scanning`-related upload states, and `Blocked by security scan`.

The maximum-size caption is profile-dependent because the allowed size comes from the attachment profile.

### `attachmentErrorNote`

Maps an attachment error code to the longer explanatory note shown below the tray. These notes provide remediation guidance, such as removing an item, attaching files inside an archive, shortening a text file, or starting a new upload.

The message and chat limit notes use the profile's configured file limits. This keeps the copy aligned with the actual policy rather than hard-coding a limit in a component.

### `attachmentCaption`

Builds the secondary line for a tile using the item's state and the profile:

- Error items use the short error caption.
- Scanning items display `Scanning`.
- Uploading items display the formatted size and, when available, a progress percentage clamped to 0–100.
- Ready items display the size and optionally a token estimate when the profile enables token estimates.

The function centralizes state precedence so components do not accidentally show ready-file metadata for a failed or still-processing item.

### `attachmentAccessibleName`

Builds a screen-reader name from the file name, inferred kind, formatted size, and spoken state. The kind is `image` when `isImageAttachment` returns true and `file` otherwise.

Uploading progress is announced as a state such as `uploading 64%`. Error states reuse the human-readable error caption. This means the accessible name reflects the same user-visible state model as the tile caption without requiring assistive technology to interpret visual progress indicators.

### `isOpenFrameSendBlocked`

Returns true when any item is uploading or scanning. It intentionally does not treat an error item as pending work: refused files are excluded from the send payload, while the tray separately explains that they will be left out.

This helper is the narrow item-level gate. `summarizeOpenFrameTray` adds message-limit and context-limit blocking for the complete tray state.

### `readyOpenFrameAttachments`

Returns only items whose state is `ready`. The host can use this result to construct the attachment portion of a message without sending uploading, scanning, or errored records.

The function returns a new array and does not mutate the input collection.

## Tray Summarization

### `summarizeOpenFrameTray`

`summarizeOpenFrameTray` derives the complete view model for the attachment tray. It accepts:

- The staged attachment items.
- The active attachment profile.
- The number of files already held by the chat.
- An optional number of context tokens remaining.
- An optional server notice from a previously refused send.

It returns an `OpenFrameTraySummary` with counts, display strings, error details, token totals, and the final send gate.

```mermaid
flowchart TD
    start["Staged attachment items"] --> classify["Classify ready, pending, and errored items"]
    classify --> counts["Compute message and chat counts"]
    classify --> pending["Count uploading and scanning items"]
    classify --> errors["Build per-file error notes"]
    classify --> tokens["Sum non-error token estimates"]
    tokens --> context["Compare with context tokens left"]
    counts --> message_limit["Compare with message limit"]
    pending --> gate["Send blocked"]
    context --> gate
    message_limit --> gate
    errors --> notes["Tray notices"]
    pending --> notes
    context --> notes
    message_limit --> notes
    gate --> summary["OpenFrameTraySummary"]
    notes --> summary
```

#### Counts and Counter

`messageCount` counts all staged items except errored items. `chatCount` adds that message count to the existing `chatFileCount`. The formatted counter follows the pattern:

`message count / message limit · chat count / chat limit in chat`

Errored files are therefore visible in the tray but do not consume the outgoing message count in this summary.

#### Pending Work

An item is pending when its state is `uploading` or `scanning`. `pendingCount` records the number of such items. The pending note says that sending becomes available when the files finish uploading, or says `uploading and scanning` when at least one item is currently being scanned.

#### Error Handling

`erroredCount` counts failed items, `leftOutNote` explains that those files will not be sent, and `errorNotes` preserves each failed item's identifier and name alongside its profile-aware remediation text. An item in the error state without an explicit error code is treated as `UPLOAD_FAILED` for presentation.

The optional `notice` is preserved as `null` when absent. It is intended for a server refusal that is not represented by an individual tile error.

#### Message and Context Limits

The summary blocks sending when either of these conditions applies:

- The number of non-error staged files exceeds `profile.maxFilesPerMessage`.
- The sum of non-error token estimates exceeds the available context, after treating a missing or negative remaining-context value as zero.

The message-limit note tells the user how many files to remove. The context-limit note includes token quantities when `showTokenEstimate` is enabled; otherwise it uses profile-appropriate plain-language guidance.

`stagedTokens` excludes errored items and clamps each included estimate to zero or greater. Files without an estimate contribute zero.

#### Send Gate Semantics

The returned `sendBlocked` value is true when there is pending upload or scan work, the message file limit is exceeded, or the context budget is exceeded. An errored item alone does not block sending because it is left out of the ready attachment payload, but the summary makes that omission explicit to the user.

## Data Flow and State Semantics

```mermaid
sequenceDiagram
    participant Host as "Chat host"
    participant State as "Attachment state"
    participant Utils as "View utilities"
    participant UI as "Tray and tiles"

    Host->>State: Select files
    State->>Utils: Provide staged items and profile
    Utils->>UI: Build captions and accessible names
    Host->>Utils: Request tray summary
    Utils->>UI: Return counts, notes, and send gate
    Host->>Utils: Request ready attachments
    Utils->>Host: Return ready items only
    Host->>State: Send or wait, according to summary
```

The state model has four presentation-relevant paths:

1. **Uploading** — show size and bounded progress, announce upload progress, and block send.
2. **Scanning** — show `Scanning`, announce scanning, and block send.
3. **Ready** — show size and optional token estimate, include the item in the send payload.
4. **Error** — show the short error caption, exclude the item from the payload, and expose a longer remediation note.

## Related UI Components

### `TicketAttachmentsList`

`TicketAttachmentsList` is a client-side presentation component for attachments already associated with a ticket. Its `TicketAttachment` contract includes an identifier, file name, formatted file size, an optional thumbnail, an optional source label, and optional download and delete callbacks.

The component renders nothing for an empty list. For non-empty lists it renders a bordered list with:

- A thumbnail when `thumbnailSrc` exists, otherwise a file icon.
- A truncated file-name line.
- A secondary line combining file size and source label.
- Optional delete and download controls with file-specific accessible labels.
- A `default` layout and a denser `compact` layout for in-message rendering.

The source is [`ticket-attachments-list.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/ticket-attachments-list.tsx).

This component represents persisted ticket attachments rather than the staged OpenFrame composer queue. The utility functions in this module should therefore be used for composer state and send gating, while this component's callbacks handle actions on already-listed ticket files.

### `DeletedUserAvatar`

`DeletedUserAvatar` provides a consistent accessible placeholder for a deleted user. It supports `sm`, `md`, and `lg` size buckets, an optional CSS class, and an optional accessible label. When no label is supplied, assistive technology hears `Deleted user`.

The component uses a user-removal icon and error-tinted styling instead of initials, because initials can incorrectly imply that a deleted account is still active. The source is [`deleted-user-avatar.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/deleted-user-avatar.tsx).

## Dependencies and Ownership

The core view utility imports attachment-profile types and helpers from the OpenFrame chat protocol, including image detection, extension parsing, and profile-based maximum file size. It also uses the shared file-size formatter. Those dependencies define the input contract and policy values; this module supplies the presentation projection.

The module is supplied by the upstream OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core`, consumed by this repository through its pinned package preview dependency. The utility source and the two UI component sources are maintained in that library, not duplicated in this repository.

## Testing and Maintenance Considerations

Because the core functions are pure, they can be tested with table-driven inputs without mounting UI components. Important cases include:

- Names with and without extensions, including short names and long stems.
- Image media types that disagree with or are absent from the filename extension.
- Upload progress below zero, above 100, and not yet available.
- Error items with and without an explicit error code.
- Mixed ready, uploading, scanning, and errored items.
- Exact message and chat limit boundaries, plus one item over each limit.
- Missing, negative, and insufficient context-token budgets.
- Profiles with token estimates enabled and disabled.
- Singular and plural pending and error notices.

When attachment policy changes, update the protocol profile and its error-code contract together with this presentation mapping. When copy changes, preserve the distinction between short tile captions, longer tray notes, and spoken accessible states so each surface remains concise and useful.

## Source References

- [`openframe-attachment-view.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/openframe-attachment-view.ts)
- [`ticket-attachments-list.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/ticket-attachments-list.tsx)
- [`deleted-user-avatar.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/deleted-user-avatar.tsx)

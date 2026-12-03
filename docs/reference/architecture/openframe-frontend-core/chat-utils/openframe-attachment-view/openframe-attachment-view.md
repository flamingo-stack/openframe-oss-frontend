# Openframe Attachment View

The Openframe Attachment View module is the presentation and send-readiness policy layer for chat attachments. It is a pure TypeScript utility module from the `@flamingo-stack/openframe-frontend-core` artifact, consumed at runtime by applications in the OpenFrame OSS Frontend repository.

It does not upload files, mutate attachment state, or render UI components directly. Instead, it converts attachment records and profile limits into stable display values for attachment tiles and the attachment tray: filenames, captions, accessible names, counters, notices, validation notes, token estimates, and the conditions that keep Send disabled.

The implementation is maintained in the [Openframe Attachment View source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/openframe-attachment-view.ts).

## Module Role

Openframe Attachment View sits between attachment protocol data and chat-composer presentation. It consumes attachment items, attachment profiles, image-type helpers, and file-size formatting. It produces strings and a summary object that a host component can render without duplicating policy decisions.

The module has four responsibilities:

1. **Tile presentation** — split long filenames, identify image attachments, format sizes, show progress or scanning status, and produce error captions.
2. **Accessibility** — generate a concise accessible name containing the filename, media kind, size, and current state.
3. **Send gating** — determine whether uploads or scans are still in progress and whether message or context limits prevent sending.
4. **Tray summarization** — combine staged files and existing chat files into counters, notes, token totals, and error details.

## Architecture Overview

```mermaid
flowchart LR
    Profile["Attachment Profile"] --> View["Openframe Attachment View"]
    Item["Attachment Items"] --> View
    Protocol["Attachment Protocol Helpers"] --> View
    Format["File Size Formatter"] --> View
    View --> Tile["Attachment Tile Copy"]
    View --> A11y["Accessible Attachment Name"]
    View --> Tray["Tray Summary"]
    View --> Gate["Send Readiness Gate"]
    Tile --> Composer["Chat Composer UI"]
    A11y --> Composer
    Tray --> Composer
    Gate --> Composer
```

The module is deliberately pure. Given the same item list, profile, current chat file count, context budget, and optional server notice, it returns the same results. This makes presentation and gating behavior testable without mounting the composer or running an upload request.

## Dependency Boundaries

### Upstream Data

The central input is `OpenFrameAttachmentItem`. The implementation reads the following item properties:

- `id` for per-file error notes.
- `name` for filenames and accessible names.
- `mediaType` for image detection when available.
- `size` for tile captions and accessible names.
- `state` for ready, uploading, scanning, and error behavior.
- `progress` for upload percentages.
- `tokenEstimate` for context-budget calculations and optional token copy.
- `error` for typed error captions and notes.

`OpenFrameAttachmentProfile` supplies policy values:

- Maximum file size, resolved through `openFrameMaxFileMegabytes`.
- Maximum files per message.
- Maximum files per chat.
- Whether token estimates should be shown.

The module also uses protocol helpers for image extensions, media types, and file extensions, plus `formatFileSize` for human-readable byte values.

### Downstream Presentation

The returned values are intended for attachment tiles and the tray. A host component owns rendering, event handling, file removal, upload orchestration, and sending. Openframe Attachment View only supplies the derived text and boolean decisions needed by those components.

The upload and validation lifecycle is supplied by neighboring attachment utilities and hooks in the shared frontend library. This module should not be treated as a replacement for upload queues, status polling, file validation, or attachment state management.

## Data Flow

```mermaid
flowchart TD
    Pick["User Picks Files"] --> Items["Attachment Items"]
    Items --> TileData["Tile Presentation Helpers"]
    Items --> Summary["Tray Summary Calculation"]
    Profile["Profile Limits"] --> TileData
    Profile --> Summary
    Context["Remaining Context Tokens"] --> Summary
    Notice["Optional Server Notice"] --> Summary
    TileData --> Tiles["Rendered Attachment Tiles"]
    Summary --> Counter["Counter and Tray Notes"]
    Summary --> Send["Send Enabled or Blocked"]
```

At send time, the host should attach only the result of `readyOpenFrameAttachments`. Files in uploading, scanning, or error states are not ready payloads. The summary still counts non-error pending items in the message count because they are expected to become part of the message, while errored items are left out.

## Public API

### `splitFileNameForTile`

```typescript
splitFileNameForTile(name: string): { head: string; tail: string }
```

Produces the two visual portions of a tile filename. The extension and the final four characters of the stem remain in `tail`; the earlier portion is returned as `head` and can be ellipsized by the UI.

Names whose stem is at most eight characters are returned unchanged in `head` with an empty `tail`. Longer names preserve the extension and a four-character stem suffix, so the user can distinguish similarly named files while the leading portion is allowed to shrink.

For example, a long name such as `outlook-error-2026.png` becomes a head portion and a tail that preserves the final stem characters and `.png`. The function does not add an ellipsis itself; the tile is responsible for styling the head.

### `formatTokenEstimate`

```typescript
formatTokenEstimate(tokens: number): string
```

Formats a token estimate for compact UI copy:

- Values below `1000` are rounded and displayed as `~N`.
- Values from `1000` to below `10000` use one decimal place when needed, such as `~2.6k`.
- Values of `10000` or more are rounded to whole thousands, such as `~12k`.

The function is used both in tile captions and context-limit messages when the profile enables token estimates.

### `isImageAttachment`

```typescript
isImageAttachment(
  item: Pick<OpenFrameAttachmentItem, 'mediaType' | 'name'>,
): boolean
```

Determines whether an attachment should be represented as an image. A recognized `mediaType` takes precedence. If no media type is available, the function falls back to the file extension and the shared image-extension list.

This helper affects presentation and accessibility wording; it does not validate whether the file is allowed to upload.

### `attachmentCaption`

```typescript
attachmentCaption(
  item: OpenFrameAttachmentItem,
  profile: OpenFrameAttachmentProfile,
): string
```

Returns the tile's secondary line according to the item state. The precedence is important:

1. Error state returns the mapped error caption.
2. Scanning returns `Scanning`.
3. Uploading returns the formatted size, optionally followed by a clamped rounded percentage.
4. A ready item with a token estimate and an enabled profile returns size plus token count.
5. All other states return the formatted size.

Upload progress is clamped to the inclusive range from `0` to `100`, preventing malformed progress values from producing misleading UI copy.

### `attachmentAccessibleName`

```typescript
attachmentAccessibleName(
  item: OpenFrameAttachmentItem,
  profile: OpenFrameAttachmentProfile,
): string
```

Builds an accessible name in the form `name, kind, size, state`. The kind is `image` or `file`, and the state is derived from the same error, upload, scanning, or ready rules used by the visible tile.

For an uploading item with progress, the spoken state includes the rounded percentage. Error items use the human-readable error caption rather than exposing an internal error code.

### `isOpenFrameSendBlocked`

```typescript
isOpenFrameSendBlocked(
  items: readonly OpenFrameAttachmentItem[],
): boolean
```

Returns `true` when any item is uploading or scanning. It answers only the asynchronous-work portion of the send gate. It does not check message limits, chat limits, context capacity, or server notices; those checks are included by `summarizeOpenFrameTray`.

### `readyOpenFrameAttachments`

```typescript
readyOpenFrameAttachments(
  items: readonly OpenFrameAttachmentItem[],
): OpenFrameAttachmentItem[]
```

Filters the staged list to items whose state is exactly `ready`. The returned array is new and preserves the original order. Error, uploading, and scanning items are excluded.

### `summarizeOpenFrameTray`

```typescript
summarizeOpenFrameTray(
  items: readonly OpenFrameAttachmentItem[],
  profile: OpenFrameAttachmentProfile,
  chatFileCount: number,
  contextTokensLeft?: number,
  notice?: string,
): OpenFrameTraySummary
```

Calculates the complete tray state. Its result is the main integration point for a composer or attachment tray.

## Tray Summary Semantics

`OpenFrameTraySummary` contains these derived fields:

| Field | Meaning |
| --- | --- |
| `messageCount` | Staged files that are not in error, including pending files. |
| `chatCount` | Existing chat files plus the non-error staged files. |
| `counter` | A compact message and chat limit string, such as `2/10 · 5/20 in chat`. |
| `pendingCount` | Files currently uploading or scanning. |
| `erroredCount` | Files in error state. |
| `sendBlocked` | Whether pending work, message overage, or context overage prevents sending. |
| `notice` | The optional server refusal notice, normalized to `null` when absent. |
| `errorNotes` | Ordered per-file explanations for refused files. |
| `pendingNote` | Guidance telling the user to wait for pending work. |
| `leftOutNote` | Guidance that errored files will not be sent. |
| `overMessageLimitNote` | Guidance to remove files when the message limit is exceeded. |
| `stagedTokens` | Sum of non-error token estimates, with missing and negative values treated as zero. |
| `overContextNote` | Guidance when staged token demand exceeds the remaining context budget. |

The counter uses `messageCount` against `profile.maxFilesPerMessage` and `chatCount` against `profile.maxFilesPerChat`. The current implementation does not block sending solely because the chat-wide count is over its limit; chat-limit enforcement is represented by profile data and upstream validation, while this summary blocks for pending work, message overage, and context overage.

## Tray Processing Flow

```mermaid
flowchart TD
    Start["Staged Attachment Items"] --> Errors["Separate Error Items"]
    Errors --> Tokens["Sum Non-Error Token Estimates"]
    Errors --> Counts["Compute Message and Chat Counts"]
    Start --> Pending["Count Uploading and Scanning Items"]
    Tokens --> Context["Compare With Context Remaining"]
    Counts --> MessageLimit["Compare With Message Limit"]
    Pending --> Gate["Compute Send Block"]
    Context --> Gate
    MessageLimit --> Gate
    Errors --> Notes["Build Error Notes"]
    Pending --> PendingNote["Build Pending Note"]
    Context --> ContextNote["Build Context Note"]
    Gate --> Summary["OpenFrameTraySummary"]
    Notes --> Summary
    PendingNote --> Summary
    ContextNote --> Summary
```

### Error Items

An item is considered errored when its state is `error`. If the state is error but no error code is present, the implementation uses `UPLOAD_FAILED` for its note and caption. Error items are excluded from `messageCount`, `chatCount`, and `stagedTokens`.

Supported error codes and their user-facing language are:

| Error code | Tile caption | Tray note |
| --- | --- | --- |
| `TOO_LARGE` | `Over N MB` | `Larger than N MB` |
| `EMPTY_FILE` | `Empty file` | `This file is empty` |
| `TYPE_NOT_ALLOWED` | `Format not allowed` | `This file type can't be sent` |
| `ARCHIVE_NOT_ALLOWED` | `Format not allowed` | `Archives can't be sent yet. Attach the files inside` |
| `CHAT_LIMIT` | `Chat limit reached` | Chat file limit message from the profile |
| `MESSAGE_LIMIT` | `Message limit reached` | Message file limit message from the profile |
| `UNREADABLE` | `Can't be read` | The file may be damaged |
| `TEXT_TOO_LONG` | `Too much text` | The file contains too much text |
| `NOT_FOUND` | `No longer available` | The file is no longer available in the chat |
| `BLOCKED` | `Blocked by scan` | `Blocked by security scan` |
| `UPLOAD_FAILED` | `Upload failed` | Remove the file and try again |

Error notes retain the original item order and include the item identifier and filename so the host can associate each message with its tile.

### Pending Items

Uploading and scanning items contribute to `pendingCount` and cause `sendBlocked` to be true. The pending note changes based on whether at least one item is scanning:

- Upload-only pending work says that Send becomes available when the files finish uploading.
- If any item is scanning, the note says `uploading and scanning`, even if other pending items are only uploading.

A pending item remains part of `messageCount` because it is expected to be sent once processing finishes.

### Message Limit

The implementation computes `overMessageLimit` as the non-error message count minus `profile.maxFilesPerMessage`. When this value is positive, the tray explains the limit and tells the user how many files to remove. Message-limit overage blocks Send.

The number to remove is the amount above the limit, not the total number of staged files. A zero or negative overage produces no limit note.

### Context Limit

When `contextTokensLeft` is provided, the module compares it with the sum of non-error token estimates. Both the staged estimate and remaining context are normalized so negative values cannot create a false available budget.

If staged demand exceeds available context:

- Profiles with token estimates enabled receive a numeric note showing required and remaining tokens.
- Profiles without token estimates receive a plain-language note explaining that there is not enough room and suggesting removal or a new chat.

Context overage blocks Send. If `contextTokensLeft` is omitted, the module does not infer a context limit and produces no context note.

## State And Presentation Matrix

| Item state | Tile caption | Accessible state | Included in message count | Included in ready payload | Blocks Send |
| --- | --- | --- | --- | --- | --- |
| `ready` | Size, optionally with tokens | `ready` | Yes | Yes | No |
| `uploading` | Size and optional percentage | `uploading` or `uploading N%` | Yes | No | Yes |
| `scanning` | `Scanning` | `scanning` | Yes | No | Yes |
| `error` | Error caption | Error caption | No | No | No, unless another rule blocks |

This separation is intentional: errored files are left out rather than treated as pending, while pending files remain part of the intended message and prevent a premature send.

## Accessibility Behavior

The accessible name contains enough context for a screen reader user to identify the attachment and understand whether it can be sent. It includes:

1. The original filename.
2. A broad kind, either `image` or `file`.
3. The formatted file size.
4. A state or human-readable error.

The visible caption and spoken state are related but not identical. For example, an uploading tile may display `18 MB · 64%`, while its accessible name expresses the state as `uploading 64%`. This avoids requiring assistive technology users to infer state from punctuation or layout.

## Integration Guidance

### Rendering A Tile

A tile host should use `splitFileNameForTile` for the filename, `attachmentCaption` for the secondary line, and `attachmentAccessibleName` for the accessible label. Use `isImageAttachment` to select image-oriented presentation, but continue to use protocol validation for deciding whether an image is allowed.

### Rendering The Tray

Compute one `OpenFrameTraySummary` for the current staged list and chat file count. Render the optional notes in a stable order:

1. `notice`, when present.
2. Per-file `errorNotes`.
3. `pendingNote`, when pending work exists.
4. `leftOutNote`, when refused files remain.
5. `overMessageLimitNote`, when the message limit is exceeded.
6. `overContextNote`, when the context budget is insufficient.

The implementation does not prescribe visual priority, but this order reflects the summary's distinction between a server-level refusal, item-level failures, pending work, file-count limits, and context limits.

### Sending

Use `sendBlocked` as the attachment-related gate and pass `readyOpenFrameAttachments(items)` as the attachment collection when the message is sent. The host should still perform server-side validation and should not assume that a client-side ready state guarantees successful delivery.

## Worked Example

```typescript
const summary = summarizeOpenFrameTray(
  items,
  profile,
  3,
  4_000,
  undefined,
);

const attachmentsToSend = readyOpenFrameAttachments(items);

if (!summary.sendBlocked) {
  sendMessage({ attachments: attachmentsToSend });
}
```

In this example, the summary accounts for the staged items, the three files already in the chat, and the remaining context budget. The send operation still uses only ready items, and the host can render all notes from the summary before enabling the action.

## Edge Cases And Invariants

- A missing error code on an error item is treated as `UPLOAD_FAILED`.
- Upload progress is clamped to `0` through `100` for visible captions, but the accessible percentage uses the rounded raw progress value.
- Negative token estimates contribute zero to `stagedTokens`.
- Error items contribute neither file counts nor token estimates.
- Missing token estimates contribute zero, even when token display is enabled.
- An absent `notice` becomes `null`; an empty string is also normalized to `null` by the `notice || null` expression.
- A file extension is preserved in the filename tail when a name is split.
- Image detection prefers media type and falls back to extension only when media type is absent.
- `readyOpenFrameAttachments` preserves item order and returns a filtered copy.
- `isOpenFrameSendBlocked` is narrower than the `sendBlocked` field in the tray summary.

## Testing Strategy

Because the module is pure, tests should focus on input/output tables rather than component snapshots. Recommended cases include:

- Short, long, extensionless, and multi-dot filenames.
- Token values below one thousand, in the low-thousands range, and above ten thousand.
- Image media types, missing media types, image extensions, and non-image extensions.
- Every attachment state, with and without upload progress.
- Progress below zero, above one hundred, and undefined.
- Every supported error code, including an error item with no code.
- Empty item lists and lists containing only errored items.
- Message-limit overage and exactly-at-limit counts.
- Context budgets that are undefined, zero, negative, equal to staged tokens, and smaller than staged tokens.
- Mixed uploading and scanning items to verify pending-note wording.
- Profiles with token estimates enabled and disabled.
- Preservation of item order in ready attachments and error notes.

## Ownership And Source

Openframe Attachment View is supplied by the `@flamingo-stack/openframe-frontend-core` npm artifact, which this repository consumes from the pinned package preview URL recorded in the repository ecosystem metadata. The source implementation belongs to the OpenFrame OSS Library repository, not to the application repository.

For changes, keep attachment state transitions and upload behavior in their respective protocol, hook, or upload modules. Keep this module focused on pure derivation of copy, accessibility text, tray summaries, and send-readiness policy.
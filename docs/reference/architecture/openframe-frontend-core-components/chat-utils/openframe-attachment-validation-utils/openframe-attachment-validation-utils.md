# Openframe Attachment Validation Utils

## Purpose

The Openframe Attachment Validation Utils module provides the client-side checks used before files are uploaded to an Openframe chat. Its primary responsibility is to reject files that are obviously invalid before an upload begins, while leaving authoritative enforcement to the server.

The module validates three classes of constraints:

- File size, including the distinction between an empty file and a file that exceeds the configured maximum.
- File identity, determined from file signatures and text-content probing rather than trusting the filename extension or browser-provided media type.
- Per-message and per-chat attachment limits, evaluated in input order so every accepted file consumes a slot before the next file is checked.

The documented component set also includes the shared `DropdownButton` and `DurationInput` UI contracts that are associated with this module's component group. They do not participate in byte or attachment validation; they provide reusable controls used by surrounding frontend surfaces.

## Scope and Ownership

The attachment validation implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. The source file is:

[Openframe attachment validation source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/openframe-attachment-validation.ts)

The associated UI component sources are:

- [Dropdown button source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/dropdown-button.tsx)
- [Duration input source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/duration-input.tsx)

## Architecture Overview

The central boundary is `validateOpenFrameAttachments`. It receives files, an attachment profile, and the counts already committed by the current message and chat. It resolves the profile's allowed types, validates each file sequentially, and returns one structured verdict per input file.

```mermaid
flowchart TD
    Caller["Chat attachment caller"] --> Validator["validateOpenFrameAttachments"]
    Profile["Openframe attachment profile"] --> Validator
    Counts["Existing message and chat counts"] --> Validator
    Validator --> Size["Size check"]
    Size -->|"Within limit"| Type["Type and content check"]
    Size -->|"Too large"| TooLarge["TOO_LARGE verdict"]
    Type -->|"Rejected"| TypeError["Type or archive error"]
    Type -->|"Accepted"| ChatLimit["Chat limit check"]
    ChatLimit -->|"Limit reached"| ChatError["CHAT_LIMIT verdict"]
    ChatLimit -->|"Capacity available"| MessageLimit["Message limit check"]
    MessageLimit -->|"Limit reached"| MessageError["MESSAGE_LIMIT verdict"]
    MessageLimit -->|"Capacity available"| Accepted["Accepted verdict with media type"]
```

## Validation Pipeline

### Input and Profile Resolution

`validateOpenFrameAttachments` accepts:

- `files`: a read-only ordered collection of browser `File` objects.
- `profile`: an `OpenFrameAttachmentProfile` containing allowed types, size and count limits, and the archive policy.
- `counts`: an `OpenFrameAttachmentCounts` object containing the current message and chat totals.

The function calls `openFrameAllowedTypes(profile)` once, then maintains local message and chat counters while processing the input. The counters are not mutated by files that fail size or type checks. A file that passes type validation but is refused by a count limit receives its detected media type and does not consume a slot.

### Size Check

The file size check runs before file bytes are read. If `file.size` exceeds `profile.maxFileBytes`, the result is:

```typescript
{ file, ok: false, error: 'TOO_LARGE' }
```

An empty file is handled separately during type resolution. It produces `EMPTY_FILE` and is rejected without attempting to read or sniff its contents.

### Real Type Detection

The module deliberately does not use the filename extension or the browser's `File.type` as proof of identity. It uses the following sequence:

1. Derive the normalized extension with `openFrameFileExtension`.
2. Reject a known extension that is not included in the profile.
3. Read the file bytes through `Blob.arrayBuffer` when available, with a `FileReader` fallback for older webviews.
4. Pass the bytes to `fileTypeFromBuffer` from `file-type`.
5. Accept a signature only when its MIME type is included in the profile.
6. If no signature is found, permit only a configured text type whose extension matches and whose initial bytes decode as text.

This means a renamed binary file cannot pass merely because its name has an allowed suffix. Conversely, text formats without magic bytes need a separate content-based path.

```mermaid
flowchart TD
    File["File input"] --> KnownExtension{{"Known extension outside profile?"}}
    KnownExtension -->|"Yes"| ArchiveExtension{{"Archive extension and archives disabled?"}}
    ArchiveExtension -->|"Yes"| ArchiveError["ARCHIVE_NOT_ALLOWED"]
    ArchiveExtension -->|"No"| TypeError["TYPE_NOT_ALLOWED"]
    KnownExtension -->|"No"| Empty{{"File is empty?"}}
    Empty -->|"Yes"| EmptyError["EMPTY_FILE"]
    Empty -->|"No"| Read["Read file bytes"]
    Read --> Sniff["file-type signature probe"]
    Sniff --> Signature{{"Signature found?"}}
    Signature -->|"Allowed MIME type"| MediaType["Return detected media type"]
    Signature -->|"Disallowed archive"| ArchiveError
    Signature -->|"Other disallowed type"| TypeError
    Signature -->|"No signature"| TextType{{"Allowed text type matches extension?"}}
    TextType -->|"No"| TypeError
    TextType -->|"Yes"| TextProbe["Probe text decoding and NUL bytes"]
    TextProbe -->|"Valid text"| MediaType
    TextProbe -->|"Invalid text"| TypeError
```

### Text Probing

The implementation reads at most `8192` bytes for the text probe. It recognizes UTF-16 little-endian and big-endian byte-order marks, and otherwise checks UTF-8 decoding. Decoding is fatal, so malformed sequences fail the probe. A NUL character is treated as evidence of binary content.

CSV receives a compatible special case: when it has no UTF-8 mark, any probe without a NUL is accepted as the client-side approximation of the server's UTF-8 or Windows-1252 handling. The client comments explicitly describe this as a mirror of server behavior, not as a general-purpose text detector.

### Archive Policy

Archives are reported distinctly from other disallowed types. An archive is classified as `ARCHIVE_NOT_ALLOWED` when either its known extension or its detected MIME signature belongs to `OPENFRAME_ARCHIVE_ATTACHMENT_TYPES` and the profile has `allowArchives` disabled.

A signature always takes precedence over a misleading extension. For example, an archive renamed with a text extension is still treated as an archive if the byte signature identifies it as one.

### Count Enforcement

Count checks occur after size and type checks. For each accepted type:

1. The chat count is checked first.
2. The message count is checked second.
3. If both limits have capacity, both local counters increment.

This ordering makes the chat limit the stronger outer bound. The function returns results in the same order as the input, and the 11th message file or 21st chat file is rejected when those are the configured limits, even if the file itself is valid.

```mermaid
sequenceDiagram
    participant Caller as "Chat caller"
    participant Validator as "Attachment validator"
    participant Reader as "Browser file reader"
    participant Sniffer as "file-type"

    Caller->>Validator: Provide files, profile, and current counts
    loop Each file in input order
        Validator->>Validator: Check size and empty-file condition
        Validator->>Reader: Read bytes when type inspection is required
        Reader-->>Validator: Return byte buffer
        Validator->>Sniffer: Inspect file signature
        Sniffer-->>Validator: Return MIME type or no signature
        Validator->>Validator: Check archive policy and text fallback
        Validator->>Validator: Check chat limit, then message limit
        Validator-->>Caller: Append one structured verdict
    end
    Validator-->>Caller: Return ordered verdict array
```

## Public Contracts

### `OpenFrameAttachmentCheck`

`OpenFrameAttachmentCheck` is a discriminated union for one file:

- Accepted files have `ok: true`, the original `file`, and the detected `mediaType`.
- Rejected files have `ok: false`, the original `file`, and an `OpenFrameAttachmentErrorCode`.
- A rejected file may also include `mediaType` when it passed size and type checks but was refused only because the message or chat limit was reached.

That optional media type supports later retry behavior: a file refused only for capacity can be uploaded when a slot becomes available without repeating type detection.

### `OpenFrameAttachmentCounts`

`OpenFrameAttachmentCounts` has two counters:

| Field | Meaning |
| --- | --- |
| `messageFileCount` | Files already staged in the current message that have not been refused. |
| `chatFileCount` | Files already sent in the chat plus files staged in the current message. |

The validator copies these values into local counters, so validation does not mutate caller-owned state.

### `validateOpenFrameAttachments`

```typescript
async function validateOpenFrameAttachments(
  files: readonly File[],
  profile: OpenFrameAttachmentProfile,
  counts: OpenFrameAttachmentCounts,
): Promise<OpenFrameAttachmentCheck[]>
```

The function is asynchronous because byte reads and file-signature detection are asynchronous. It returns one result for every input file, including files rejected before their bytes are read.

## Error Behavior

| Error | Detection point | Bytes read? | Slot consumed? |
| --- | --- | ---: | ---: |
| `TOO_LARGE` | File size exceeds profile maximum | No | No |
| `EMPTY_FILE` | File has zero bytes | No | No |
| `TYPE_NOT_ALLOWED` | Extension, signature, read failure, or text probe is not acceptable | Usually yes | No |
| `ARCHIVE_NOT_ALLOWED` | Archive detected while archives are disabled | Depends on detection path | No |
| `CHAT_LIMIT` | Valid file arrives when chat capacity is exhausted | Yes | No |
| `MESSAGE_LIMIT` | Valid file arrives when message capacity is exhausted | Yes | No |

The server must validate again. Client validation is an early rejection and usability optimization, not a trust boundary or a replacement for server-side checks.

## Associated UI Contracts

### `DropdownButton`

`DropdownButton` is a client-side React component that renders a labeled action with a menu of alternatives. It supports either a single flat `items` collection or grouped menu entries, a leading icon, standard button variants, loading and disabled states, full-width layout, alignment, and placement.

When `action` is supplied, the label is its own button and the chevron opens the alternatives menu. Without `action`, the trigger opens the menu as a single surface. The component closes an open menu synchronously when it becomes disabled or loading, and blocks new open transitions while either state is active.

The `DropdownButtonAction` contract supports navigation through `href`, optional download behavior, opening in a new tab, and a click handler. `onCloseAutoFocus` exists for actions that open a modal so menu focus restoration does not steal focus from the newly opened dialog.

### `DurationInput`

`DurationInput` is a segmented `HH:MM:SS` input. Its public value is one string, while the component maintains separate hour, minute, and second fields internally.

Its behavior includes:

- Hours clamped to `00` through `99`.
- Minutes and seconds clamped to `00` through `59`.
- Automatic advancement after a complete segment is entered.
- Arrow keys for incrementing or decrementing the focused segment.
- Left and right navigation between segments.
- Colon navigation and backspace navigation to the preceding segment.
- Prop synchronization for edit prefill and form reset without overwriting in-progress typing.
- An `invalid` presentation state for the surrounding control.

`DurationInput` is independent of attachment byte validation. It is documented here because it is part of the supplied component group and provides a reusable UI contract alongside the attachment utilities.

## Integration Guidance

1. Obtain the active attachment profile from the chat or attachment-profile layer.
2. Track already staged and sent files as `OpenFrameAttachmentCounts`.
3. Call `validateOpenFrameAttachments` before starting uploads.
4. Present the returned error code for each refused file.
5. Preserve the returned `mediaType` for files rejected only by `CHAT_LIMIT` or `MESSAGE_LIMIT` so they can be retried when capacity is restored.
6. Upload only accepted files, while retaining server-side validation as the final authority.

The upload queue, tray state, status polling, and attachment presentation layers are separate concerns. They should consume the validator's structured results rather than reimplementing magic-byte detection, text probing, or count accounting.

## Design Invariants

- Input order is preserved in the result array.
- Size rejection precedes byte reading.
- Empty files are rejected before byte reading.
- A recognized signature overrides the filename extension.
- Text fallback is restricted to profile-allowed text types with matching extensions.
- A file refused solely by a count limit retains its detected media type.
- Only files accepted by all checks increment local message and chat counters.
- Client results are advisory because the server validates independently.

## Source and Version Context

This module is consumed from the `@flamingo-stack/openframe-frontend-core` package version pinned by the OpenFrame OSS Frontend ecosystem metadata. The source links above point to the exact library revision represented by the supplied component definitions.

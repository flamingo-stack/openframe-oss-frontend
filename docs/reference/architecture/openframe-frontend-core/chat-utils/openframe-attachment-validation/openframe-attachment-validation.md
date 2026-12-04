# Openframe Attachment Validation

The Openframe Attachment Validation module performs client-side admission checks for files selected, dropped, or pasted into an OpenFrame chat. It rejects files that are too large, empty, disallowed by the active attachment profile, archive files excluded by that profile, or beyond the per-message and per-chat limits.

The module is implemented by the shared `@flamingo-stack/openframe-frontend-core` artifact and is used by this repository's web application. It is a preflight guard rather than an authorization boundary: the server validates the upload again.

[View the source implementation in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/openframe-attachment-validation.ts).

## Purpose And Scope

The module centralizes three related decisions:

1. **File-level validity** — whether the file is empty, too large, an allowed media type, a disallowed type, or a disallowed archive.
2. **Content authenticity** — whether the file's actual bytes match an allowed type, rather than trusting its filename extension or browser-provided MIME type.
3. **Capacity accounting** — whether an otherwise valid file can consume a remaining message or chat attachment slot.

The function preserves input order and returns one verdict for every input file. Accepted files affect the capacity available to later files in the same call, so validation is intentionally sequential.

## Architecture Overview

The module is a small, asynchronous policy engine. Attachment profiles provide policy; the validation module reads and classifies file bytes; callers receive typed results that can be passed to upload and presentation layers.

```mermaid
flowchart LR
    Profile["Attachment Profile"] --> Validator["validateOpenFrameAttachments"]
    Files["Selected, Dropped, Or Pasted Files"] --> Validator
    Counts["Existing Message And Chat Counts"] --> Validator
    Validator --> TypeCheck["Size And Type Checks"]
    TypeCheck --> Sniffer["Magic-Byte Detection"]
    Sniffer --> TextProbe["Text Probe When No Signature Exists"]
    TextProbe --> Limits["Message And Chat Limit Accounting"]
    Limits --> Verdicts["Ordered Attachment Checks"]
```

### Runtime Ownership

The implementation belongs to the OpenFrame OSS Library's chat utility package and is consumed by the OpenFrame OSS Frontend application through the pinned `@flamingo-stack/openframe-frontend-core` package version `0.0.977`.

The file imports attachment profile definitions from the library's chat protocol layer and uses the third-party `file-type` package to inspect file signatures. The module itself does not upload files, render errors, or communicate with the server.

## Public API

### `OpenFrameAttachmentCheck`

`OpenFrameAttachmentCheck` is a discriminated union describing the verdict for one file:

| Variant | Fields | Meaning |
| --- | --- | --- |
| Accepted | `file`, `ok: true`, `mediaType` | The file passed all checks and `mediaType` is the detected type to use downstream. |
| Refused | `file`, `ok: false`, `error` | The file failed a size, type, archive, or capacity check. |

The `ok` field is the discriminator. Consumers should branch on `ok` before reading `mediaType` or `error`.

### `OpenFrameAttachmentCounts`

`OpenFrameAttachmentCounts` supplies the current occupancy used for capacity checks:

| Field | Description |
| --- | --- |
| `messageFileCount` | Files already staged in the current message that have not been refused. |
| `chatFileCount` | Files already sent in the chat plus files staged in the current message. |

The function treats these values as the starting counters. It does not mutate the input object.

### `validateOpenFrameAttachments`

```typescript
validateOpenFrameAttachments(
  files: readonly File[],
  profile: OpenFrameAttachmentProfile,
  counts: OpenFrameAttachmentCounts,
): Promise<OpenFrameAttachmentCheck[]>
```

The result array has the same length and order as `files`. Validation is asynchronous because file contents may need to be read and passed to `file-type`.

## Validation Pipeline

Each file moves through the checks in the following order:

```mermaid
flowchart TD
    Start["Next File"] --> Size{"Within Maximum Size?"}
    Size -->|"No"| TooLarge["Reject: TOO_LARGE"]
    Size -->|"Yes"| Extension["Inspect Known Extension"]
    Extension --> Empty{"File Is Empty?"}
    Empty -->|"Yes"| EmptyReject["Reject: EMPTY_FILE"]
    Empty -->|"No"| Bytes["Read File Bytes"]
    Bytes --> Signature["Inspect Magic Bytes"]
    Signature --> Match{"Allowed Signature?"}
    Match -->|"Yes"| Capacity["Check Remaining Capacity"]
    Match -->|"No Signature"| Text["Check Profile Text Type And Decode Probe"]
    Match -->|"Disallowed Signature"| TypeReject["Reject: TYPE_NOT_ALLOWED Or ARCHIVE_NOT_ALLOWED"]
    Text -->|"Looks Like Allowed Text"| Capacity
    Text -->|"Does Not Match"| TextReject["Reject: TYPE_NOT_ALLOWED"]
    Capacity --> ChatLimit{"Chat Slot Available?"}
    ChatLimit -->|"No"| ChatReject["Reject: CHAT_LIMIT"]
    ChatLimit -->|"Yes"| MessageLimit{"Message Slot Available?"}
    MessageLimit -->|"No"| MessageReject["Reject: MESSAGE_LIMIT"]
    MessageLimit -->|"Yes"| Accept["Accept And Increment Both Counters"]
```

### Size Check

The function compares `file.size` with `profile.maxFileBytes` before reading file bytes. A file larger than the configured maximum receives `TOO_LARGE` and is not passed to content inspection.

This early check avoids unnecessary I/O for files that cannot be accepted regardless of type.

### Extension Check

`openFrameFileExtension(file.name)` extracts the recognized extension. If a known extension is not present in the profile's allowed types, the file is refused before content sniffing. This means a disallowed extension cannot be made acceptable by renaming an otherwise valid file.

When archives are disabled, an extension belonging to `OPENFRAME_ARCHIVE_ATTACHMENT_TYPES` receives the more specific `ARCHIVE_NOT_ALLOWED` error. Other disallowed extensions receive `TYPE_NOT_ALLOWED`.

### Empty Files

A zero-byte file receives `EMPTY_FILE`. This check occurs before reading bytes because an empty file cannot provide a signature or a text probe.

### Byte Reading And Compatibility

The private `readBytes` helper supports two browser environments:

- It uses `Blob.arrayBuffer()` when available.
- It falls back to `FileReader.readAsArrayBuffer()` for older webviews.

A read failure is treated as `TYPE_NOT_ALLOWED`. The function does not expose the read exception to callers, keeping the public result within the attachment error-code vocabulary.

### Magic-Byte Type Detection

For non-empty files, the module passes the complete byte buffer to `fileTypeFromBuffer`. When a signature is recognized, that detected MIME type is authoritative:

- If the MIME type is in the profile's allowed types, the file is eligible for capacity checks.
- If the MIME type is not allowed, the file receives `TYPE_NOT_ALLOWED`.
- If the detected MIME type is an archive and archives are disabled, the file receives `ARCHIVE_NOT_ALLOWED`.

The browser's `File.type` value is not used. A renamed executable or archive therefore remains disallowed when its bytes identify it as such.

### Text-Type Fallback

Plain-text files often have no magic-byte signature. When sniffing produces no result, the module permits a fallback only when all of the following are true:

1. The extension maps to an allowed profile type whose `kind` is `text`.
2. The first `TEXT_PROBE_BYTES` bytes, currently 8,192, pass the text decoding rules.
3. The bytes do not contain a NUL character.

The `looksLikeText` helper mirrors the server's decoding expectations:

- UTF-16 little-endian and big-endian byte-order marks are decoded with the corresponding UTF-16 decoder.
- CSV without a UTF-8 mark is accepted when its probe contains no NUL byte. This approximates the server's UTF-8 or Windows-1252 handling.
- Other text is decoded as UTF-8, with or without a UTF-8 byte-order mark.
- Fatal decoding is used, so malformed sequences are rejected.
- A probe ending halfway through a character is allowed by streaming decode behavior.

A file that has no signature and does not satisfy the text fallback receives `TYPE_NOT_ALLOWED`.

## Capacity Accounting

Capacity checks happen only after a file passes size and type checks. This ordering means a malformed or disallowed file does not consume a message or chat slot.

For each accepted file:

```text
messageFileCount = messageFileCount + 1
chatFileCount = chatFileCount + 1
```

The effective policy is:

1. If the current chat count is already at least `profile.maxFilesPerChat`, reject with `CHAT_LIMIT`.
2. Otherwise, if the current message count is already at least `profile.maxFilesPerMessage`, reject with `MESSAGE_LIMIT`.
3. Otherwise, accept the file and increment both local counters.

Because counters are incremented immediately, an input batch can partially succeed. For example, when one message slot remains, the first valid file can be accepted and the next valid file can receive `MESSAGE_LIMIT`.

```mermaid
sequenceDiagram
    participant Caller
    participant Validator
    participant TypeDetector
    participant Counters
    Caller->>Validator: Submit files, profile, and existing counts
    loop Each file in input order
        Validator->>Validator: Check size and empty state
        Validator->>TypeDetector: Read bytes and detect type
        TypeDetector-->>Validator: Allowed type, text fallback, or refusal
        Validator->>Counters: Check chat and message capacity
        Counters-->>Validator: Accept or capacity error
        Validator->>Counters: Increment accepted counts
    end
    Validator-->>Caller: Ordered per-file checks
```

## Error Semantics

The module can return the following refusal codes through `OpenFrameAttachmentErrorCode`:

| Error | Condition |
| --- | --- |
| `TOO_LARGE` | `file.size` exceeds `profile.maxFileBytes`. |
| `EMPTY_FILE` | The file has zero bytes. |
| `TYPE_NOT_ALLOWED` | The extension, detected signature, read operation, or text fallback does not satisfy the profile. |
| `ARCHIVE_NOT_ALLOWED` | The extension or detected signature identifies an archive while `profile.allowArchives` is false. |
| `CHAT_LIMIT` | The current chat count has reached the profile's maximum. |
| `MESSAGE_LIMIT` | The current message count has reached the profile's maximum after the chat limit check passes. |

The exact error presentation is outside this module. Callers should map these stable codes to user-facing copy and should not rely on internal helper failures or exception text.

## Important Invariants

- **One result per input:** every input file produces exactly one result.
- **Stable order:** result `n` corresponds to input file `n`.
- **No counter mutation on refusal:** only accepted files increment the local counters.
- **Refused files do not consume capacity:** type and size failures are resolved before limit accounting.
- **Detected type wins:** a recognized signature is not overridden by a filename extension.
- **Text is bounded:** only the first 8,192 bytes are used for text classification, although signature detection receives the bytes read by `readBytes`.
- **Client checks are advisory:** server-side validation remains authoritative.

## Integration Boundaries

The module sits between attachment selection and upload orchestration:

```mermaid
flowchart LR
    Input["Chat Attachment Input"] --> Validation["Openframe Attachment Validation"]
    Validation --> Accepted["Accepted Files And Detected MIME Types"]
    Validation --> Refused["Error Codes For UI Feedback"]
    Accepted --> Upload["Attachment Upload Flow"]
    Accepted --> Tray["Attachment Tray And Status State"]
    Refused --> UI["Validation Messages"]
    Upload --> Server["Server-Side Validation"]
```

The validation module does not own the following responsibilities:

- File upload transport, progress, retry, or server status polling.
- Attachment preview generation or accessible captions.
- Attachment tray state, counts displayed in the UI, or send-button blocking.
- Server policy enforcement.

Those concerns should remain in their respective attachment upload, tray, view, and server layers. Keeping the boundary narrow allows the same validation result to support both Mingo and Fae chat flows.

## Security And Reliability Considerations

### Content-Based Classification

Using magic bytes prevents the most dangerous class of extension-only bypasses: a file renamed to an allowed extension is still classified by its content when `file-type` recognizes a signature. The server must retain an equivalent check because browser-side code can be modified or bypassed.

### Archive Policy

Archive handling is explicit. The module distinguishes archive refusal from general type refusal so the interface can explain a profile policy without exposing implementation details.

### Malformed Text

Text fallback uses fatal decoding and rejects NUL-containing probes. This avoids treating arbitrary binary data as text merely because a filename ends in a text extension. The server's decoder remains the final authority, especially for character encodings and Windows-1252 edge cases.

### Resource Use

Oversized and empty files are rejected before content reads. Text classification is limited to a fixed probe length, but callers should still consider the cost of reading files required for signature detection and should not assume this utility is a complete resource quota.

## Testing Guidance

Tests for this module should cover behavior rather than private helper names. At minimum, exercise:

- A valid signed file whose extension is allowed.
- A file whose extension is allowed but whose signature is disallowed.
- A known disallowed extension, including an archive when archives are disabled.
- An archive identified by content after being renamed to an allowed-looking extension.
- Empty, oversized, and unreadable files.
- Plain UTF-8, UTF-8 with a byte-order mark, UTF-16 little-endian, UTF-16 big-endian, and malformed text.
- CSV text without a byte-order mark and probes containing NUL bytes.
- The exact message and chat boundaries.
- A batch where accepted files consume the final available slots.
- Preservation of input order and one result per input file.

When changing attachment profile definitions, update tests for both the policy and this validator. A profile change can alter whether extension checks, archive classification, text fallback, and capacity accounting are reached.

## Operational Summary

Openframe Attachment Validation is a deterministic, ordered preflight check for chat attachments. It combines profile policy with byte-level type detection, carefully constrained text recognition, and local capacity accounting. Its accepted result supplies a detected MIME type for downstream upload handling; its refused result supplies a stable error code for user feedback. No result should be interpreted as replacing server-side validation.

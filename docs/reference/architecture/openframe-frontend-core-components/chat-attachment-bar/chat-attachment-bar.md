# Chat Attachment Bar

The Chat Attachment Bar module provides the attachment controls used by OpenFrame chat composers. It separates file selection from staged-file presentation so a composer can place the add control below the text field while displaying selected files above it.

The module is implemented in the OpenFrame OSS Library and consumed at runtime by applications in OpenFrame OSS Frontend. Its source is [`chat-attachment-bar.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/chat-attachment-bar.tsx).

## Purpose And Scope

Chat Attachment Bar covers the user-interface boundary for attaching files:

- Provides a hidden, reusable file input and an imperative picker opener.
- Enforces the client-side concurrent attachment-slot limit before opening the picker.
- Restricts the native picker to the MIME types defined by the chat attachment protocol.
- Renders an icon-only add control with stable layout behavior while attachment capability is resolved.
- Renders staged attachments as removable chips with image previews, file-type labels, upload progress, and errors.
- Supports `default` and `compact` densities for the global chat composer and narrow surfaces such as a ticket-drawer reply composer.

The module does not upload files itself. It forwards selected files through `onAddFiles`; upload, validation, status transitions, and persistence belong to the surrounding attachment hook or host application.

## Architecture Overview

The module is a presentational and picker layer between the chat composer and the attachment-management state. `StagedAttachment` instances arrive from the attachment hook, while the host owns the callbacks that add and remove files.

```mermaid
flowchart LR
    Host["Chat Composer Or Host"] --> Picker["useChatAttachmentPicker"]
    Picker --> Input["ChatAttachmentFileInput"]
    Picker --> AddButton["ChatAttachmentAddButton"]
    Input -->|"selected File objects"| AddCallback["onAddFiles callback"]
    AddCallback --> AttachmentState["Attachment State And Upload Manager"]
    AttachmentState -->|"StagedAttachment[]"| ChipStrip["ChatAttachmentChipStrip"]
    ChipStrip -->|"remove id"| RemoveCallback["onRemove callback"]
```

### Runtime Ownership

| Responsibility | Owner |
| --- | --- |
| Attachment capability gate | Host, commonly the chat identity integration |
| File picker element | Chat Attachment Bar |
| MIME allow-list | Chat protocol attachment constants |
| Concurrent slot calculation | `useChatAttachmentPicker` |
| File upload and validation | Host attachment state or attachment hooks |
| Staged status and progress | `StagedAttachment` state supplied by the host |
| Chip rendering and removal interaction | Chat Attachment Bar |
| Composer placement | Parent chat composer |

## Component Inventory

### `useChatAttachmentPicker`

`useChatAttachmentPicker` is the shared picker hook. It returns three values:

- `canAddMore`: whether at least one attachment slot remains and the picker is not externally disabled.
- `openPicker`: a guarded action that clicks the hidden input when selection is allowed.
- `inputProps`: props for `ChatAttachmentFileInput`, including the ref, MIME filter, multi-select behavior, and change handler.

The hook calculates available slots as:

```typescript
const slotsAvailable = Math.max(
  0,
  CHAT_ATTACHMENT_CONCURRENT_UPLOADS_PER_USER - attachmentsCount,
);
const canAddMore = slotsAvailable > 0 && !disabled;
```

The picker is therefore blocked when the current count has reached the protocol-defined concurrent limit or when the host passes `disabled: true`.

### `ChatAttachmentFileInput`

`ChatAttachmentFileInput` is a thin rendering wrapper around a native file input. It is intentionally hidden and receives the `inputProps` returned by `useChatAttachmentPicker`.

The generated input has these behaviors:

- `multiple` is enabled.
- `accept` is built from `CHAT_ATTACHMENT_MIME_TYPES`.
- The input is hidden with the `hidden` class.
- Selected files are passed to `onAddFiles`.
- The input value is cleared after every change so selecting the same file again triggers another change event.

The implementation deliberately does not set `capture="environment"`. On iOS Safari, that attribute can force camera-only selection and prevent ordinary file picking.

### `ChatAttachmentAddButton`

`ChatAttachmentAddButton` is the standalone `+` control intended for the composer controls row below the textarea. It composes the picker hook and the hidden file input.

Its behavior is determined by three conditions:

1. If `attachmentsEnabled` is false, it renders an invisible placeholder with the same footprint as the eventual button.
2. If attachments are enabled but no slot is available, the button remains visible but disabled.
3. If attachments are enabled and a slot is available, clicking the button opens the hidden picker.

The button uses an accessible name of `Add attachments` during normal operation and `Attachment limit reached` when the limit or external disabled state prevents selection. Its title also reports the configured limit when no slot is available.

### `ChatAttachmentChipStrip`

`ChatAttachmentChipStrip` renders staged files above the input. It returns `null` when `attachments` is empty, so an empty composer has no permanent chip-strip footprint.

For each staged attachment, it renders an internal attachment chip containing:

- An image thumbnail for MIME types in `ANTHROPIC_SUPPORTED_IMAGE_MIME`.
- A three-character lowercase extension label for non-image files.
- The file name with truncation and a title containing the complete name.
- A status line for sniffing, uploading, ready, or error states.
- A progress bar while uploading.
- A remove button labeled with the file name.

The strip invokes `onRemove` with the attachment identifier, leaving actual state removal to the parent.

## Data And State Model

The module consumes `StagedAttachment` values from the attachment hook. The source reads the following fields:

| Field | Use In Chat Attachment Bar |
| --- | --- |
| `id` | React key and removal identifier |
| `file` | Name, size, MIME type, image preview, and extension label |
| `status` | Selects sniffing, uploading, ready, or error presentation |
| `progress` | Sets the uploading percentage and progress-bar width |
| `errorMessage` | Provides the error detail, with `Upload failed` as fallback |

The component does not mutate a staged attachment. Status and progress are render-only inputs, which keeps upload orchestration independent from visual presentation.

```mermaid
stateDiagram-v2
    [*] --> Selected
    Selected --> Sniffing: "host starts validation"
    Sniffing --> Uploading: "file accepted"
    Sniffing --> Error: "validation fails"
    Uploading --> Uploading: "progress changes"
    Uploading --> Ready: "upload completes"
    Uploading --> Error: "upload fails"
    Selected --> Removed: "user removes chip"
    Sniffing --> Removed: "user removes chip"
    Uploading --> Removed: "user removes chip"
    Ready --> Removed: "user removes chip"
    Error --> Removed: "user removes chip"
    Removed --> [*]
```

The exact state transitions are owned by the attachment-management layer. The state diagram describes the states that Chat Attachment Bar knows how to display, not an upload implementation supplied by this module.

## File Selection Flow

```mermaid
sequenceDiagram
    participant User
    participant AddButton as "Chat Attachment Add Button"
    participant Picker as "Picker Hook"
    participant Input as "Hidden File Input"
    participant Host as "Attachment Host"
    User->>AddButton: "Click plus control"
    AddButton->>Picker: "Call openPicker"
    Picker->>Picker: "Check disabled and available slots"
    Picker->>Input: "Trigger native file dialog"
    User->>Input: "Choose one or more allowed files"
    Input->>Host: "Call onAddFiles with FileList"
    Input->>Input: "Reset value for repeat selection"
    Host-->>User: "Render staged chips"
```

Selection is guarded twice at the control boundary: `openPicker` returns without clicking when selection is disallowed, and the button itself is disabled when `canAddMore` is false. The native `accept` attribute improves picker filtering, while the host remains responsible for authoritative validation.

## Attachment Chip Rendering Flow

```mermaid
flowchart TD
    Attachments["StagedAttachment[]"] --> Empty{"Any attachments?"}
    Empty -->|"No"| Nothing["Render nothing"]
    Empty -->|"Yes"| Strip["Render chip strip above input"]
    Strip --> Each["Render one chip per attachment"]
    Each --> Image{"Supported image MIME?"}
    Image -->|"Yes"| Preview["Create temporary blob preview"]
    Image -->|"No"| Extension["Render extension initials"]
    Preview --> Status{"Attachment status"}
    Extension --> Status
    Status -->|"Uploading"| Progress["Render percentage and progress bar"]
    Status -->|"Error"| ErrorText["Render error message"]
    Status -->|"Ready"| Size["Render formatted file size"]
    Status -->|"Sniffing"| Checking["Render checking message"]
    Progress --> Remove["Render remove action"]
    ErrorText --> Remove
    Size --> Remove
    Checking --> Remove
```

## Image Preview Lifecycle

Image chips use a transient `blob:` URL generated from the local `File`. This makes an image visible immediately, before upload completion. The implementation uses a `WeakMap<File, string>` to reuse a URL for the same `File` object, which avoids duplicate allocations during React development renders or suspended rendering.

The lifecycle is:

1. `useObjectUrl` returns `null` for non-images, server rendering, and hydration before a user-selected file exists.
2. For a browser-side image file, it reuses an existing URL or calls `URL.createObjectURL` once for that `File`.
3. The image uses the blob URL directly because the file is local and has not entered the uploaded history path.
4. The cleanup effect removes the file entry from the map and calls `URL.revokeObjectURL` when the file changes or the chip unmounts.

This keeps local preview memory bounded by the mounted chip lifecycle. The implementation intentionally avoids publishing the URL into React state, preventing an extra render with an empty preview tile.

## Density Modes

Both the add button and chip strip accept `size: 'default' | 'compact'`.

| Surface | Default | Compact |
| --- | --- | --- |
| Add button footprint | `28 × 28` | `24 × 24` |
| Add icon | `16 × 16` | `14 × 14` |
| Chip maximum width | `240px` | `180px` |
| Thumbnail | `32 × 32` | `24 × 24` |
| Chip strip padding | Wider | Narrower |
| Ready-file status line | Visible | Hidden |

Compact mode still surfaces the status sub-line for uploading and error states. This preserves operational feedback while keeping ready chips to a single line in narrow composers.

## Layout Stability

Attachment capability can resolve asynchronously, particularly when it comes from a chat identity request. The add button avoids a first-paint layout jump by reserving its footprint whenever `attachmentsEnabled` is false:

```mermaid
flowchart LR
    FirstPaint["First paint"] --> Gate{"attachmentsEnabled?"}
    Gate -->|"False"| Placeholder["Invisible fixed-size placeholder"]
    Gate -->|"True"| RealButton["Visible plus button"]
    Placeholder --> Resolve["Identity resolves enabled"]
    Resolve --> RealButton
    Placeholder --> Stable["No row width change"]
    RealButton --> Stable
```

The placeholder uses the same `h-7 w-7` or `h-6 w-6` footprint as the real button, depending on density. Anonymous users retain the invisible spacer as a deliberate trade-off for stable composer geometry.

## Styling And Design Constraints

The module follows the chat composer conventions encoded in the source:

- Uses borderless, icon-only controls for add and remove actions.
- Uses `Button` with the `transparent` variant and `small` size for interactive controls.
- Uses ODS color tokens such as `text-ods-text-muted`, `text-ods-text-primary`, `bg-ods-card`, `bg-ods-bg`, `bg-ods-accent`, and `text-ods-error`.
- Contains no hard-coded hex colors.
- Keeps the chip strip above the text input and the add control in the lower controls row.
- Uses `cn` for conditional class composition.
- Uses the shared `formatFileSize` utility rather than maintaining a local size-formatting copy.

## Integration Contract

A host composer can wire the module with the following pattern:

```tsx
const picker = useChatAttachmentPicker({
  attachmentsCount: stagedAttachments.length,
  onAddFiles: files => addFiles(files),
  disabled: isStreaming,
});

<ChatAttachmentChipStrip
  attachments={stagedAttachments}
  onRemove={removeAttachment}
  disabled={isStreaming}
  size="default"
/>

<ChatAttachmentFileInput {...picker.inputProps} />

<ChatAttachmentAddButton
  attachmentsEnabled={attachmentsEnabled}
  attachmentsCount={stagedAttachments.length}
  onAddFiles={addFiles}
  disabled={isStreaming}
  size="default"
/>
```

In normal usage, `ChatAttachmentAddButton` already renders its own hidden input. The explicit hook and input composition is useful when a host needs a custom labeled picker button or wants to position the file input independently. A host should avoid mounting two active picker inputs for one control unless it intentionally manages both.

### Prop Reference

#### `ChatAttachmentAddButtonProps`

| Prop | Type | Required | Description |
| --- | --- | --- | --- |
| `attachmentsEnabled` | `boolean` | Yes | Capability or authorization gate. False renders an invisible layout placeholder. |
| `attachmentsCount` | `number` | Yes | Current count used to calculate remaining slots. |
| `onAddFiles` | `(files: FileList \| File[]) => void` | Yes | Receives files selected by the user. |
| `disabled` | `boolean` | No | Externally disables opening the picker. |
| `size` | `'default' \| 'compact'` | No | Selects global or narrow-surface density. |

#### `ChatAttachmentPickerOptions`

| Prop | Type | Required | Description |
| --- | --- | --- | --- |
| `attachmentsCount` | `number` | Yes | Current count used by the slot calculation. |
| `onAddFiles` | `(files: FileList \| File[]) => void` | Yes | Callback invoked after a non-empty selection. |
| `disabled` | `boolean` | No | Prevents the picker from opening. |

#### `ChatAttachmentChipStripProps`

| Prop | Type | Required | Description |
| --- | --- | --- | --- |
| `attachments` | `StagedAttachment[]` | Yes | Files and statuses to display. |
| `onRemove` | `(id: string) => void` | Yes | Called with the selected attachment identifier. |
| `disabled` | `boolean` | No | Disables each chip's remove action. |
| `size` | `'default' \| 'compact'` | No | Selects chip and spacing density. |

## Accessibility Behavior

- The add control has an explicit accessible label that describes whether attachments can be added.
- Each chip is a `group` labeled with its file name.
- The remove control includes the file name in its accessible label, for example `Remove report.pdf`.
- The image preview uses the file name as alternate text.
- The hidden input is only the picker mechanism; the visible control supplies the user-facing interaction.
- Disabled states prevent removal or selection while preserving the surrounding layout.

## Operational Considerations

### Attachment Limits

The picker uses `CHAT_ATTACHMENT_CONCURRENT_UPLOADS_PER_USER` and subtracts `attachmentsCount`. The module assumes the count supplied by the host represents all attachments occupying the relevant limit, including files still being inspected or uploaded. If a host counts a different population, the add button's disabled state may not match server-side acceptance.

### MIME Filtering

`CHAT_ATTACHMENT_MIME_TYPES` is used for the native picker `accept` value. Native picker filtering is advisory and is not a security boundary. Hosts must validate file type, size, content, and upload authorization in the attachment pipeline.

### Streaming And Submission

The parent may pass `disabled` while chat is streaming or a form is submitting. This blocks new selection and, for the chip strip, can block removal. Existing staged data remains supplied by the host and is not discarded by Chat Attachment Bar.

### Server Rendering

The module is marked as a client component because it uses React hooks, browser file APIs, and interactive controls. Blob preview creation is guarded by `typeof window === 'undefined'`, so server rendering and hydration do not attempt to create object URLs.

## Testing Guidance

A focused test suite should verify:

1. The picker does not open when externally disabled.
2. The picker does not open when `attachmentsCount` reaches the concurrent limit.
3. The native input accepts multiple files and uses the protocol MIME allow-list.
4. The input value resets after selection, including repeated selection of the same file.
5. The add button renders an invisible, correctly sized placeholder when attachments are disabled.
6. The chip strip returns no UI for an empty attachment list.
7. Image chips show a local preview and revoke the object URL on cleanup.
8. Non-image chips show a lowercase extension label, including `?` for files without a usable extension.
9. Uploading chips show progress and formatted size.
10. Error chips show the supplied error or the `Upload failed` fallback.
11. Remove actions pass the correct attachment identifier and honor the disabled state.
12. Compact mode changes dimensions and hides only the ready-file sub-line.

## Summary

Chat Attachment Bar is a small, composable boundary for chat file selection and staged-file presentation. `useChatAttachmentPicker` centralizes native picker behavior and slot gating, `ChatAttachmentAddButton` supplies a stable inline control, `ChatAttachmentFileInput` exposes the hidden input, and `ChatAttachmentChipStrip` presents staged files with immediate previews and upload feedback. The host retains ownership of attachment state, validation, upload execution, and message submission.
# Ui File Upload

The Ui File Upload module provides a reusable client-side file selection and presentation control for OpenFrame applications. It supports browser file selection, drag and drop, optional window-level drops, host-provided native pickers, synchronous controlled values, and asynchronous upload workflows.

The implementation is supplied by the OpenFrame Frontend Core library rather than being defined directly in this repository. The source is available in [`file-upload.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/file-upload.tsx).

## Purpose and Scope

Ui File Upload is a presentation and intake boundary. It performs client-side validation and reports accepted files to its parent through `onChange`; it does not upload bytes itself. Consumers remain responsible for sending files to an API, a presigned URL, or a native host service and for converting the resulting upload state into `managedFiles`.

The component is designed for two related usage modes:

- **Simple mode** uses `value` and `onChange` for controlled file selection.
- **Managed mode** uses `managedFiles` to render asynchronous upload state while `onChange` delivers newly selected browser files to the upload orchestration layer.

```mermaid
flowchart LR
    User["User selects or drops files"] --> Intake["FileUpload intake"]
    Intake --> Validate["Accept, size, and count validation"]
    Validate -->|"Rejected"| Error["Field error"]
    Validate -->|"Accepted"| Change["onChange callback"]
    Change --> Simple["Controlled value"]
    Change --> Upload["Consumer upload workflow"]
    Upload --> Managed["managedFiles state"]
    Managed --> Render["Managed file list"]
    Simple --> Render
```

## Architecture Overview

Ui File Upload is a client component with three layers:

1. **Input layer**: a hidden browser file input, an optional `pickFiles` adapter, and a dropzone.
2. **Validation and state layer**: local drag state and validation errors, plus controlled values supplied by the consumer.
3. **Presentation layer**: a `FieldWrapper`, file rows, status indicators, removal actions, and optional download actions.

The component uses the shared `Button` and `FieldWrapper` primitives from OpenFrame Frontend Core. File and action icons are also provided by that library. The component does not own persistent upload state.

```mermaid
flowchart TD
    Props["FileUploadProps"] --> Component["FileUpload"]
    Component --> BrowserInput["Hidden browser input"]
    Component --> HostPicker["Optional pickFiles adapter"]
    Component --> Dropzone["Button-based dropzone"]
    Component --> Wrapper["FieldWrapper"]
    Wrapper --> ErrorSlot["External or validation error"]
    Component --> Rows["File rows"]
    Rows --> SimpleRows["value rows"]
    Rows --> ManagedRows["managedFiles rows"]
```

## Core Types

### FileUploadCandidate

`FileUploadCandidate` is the structural minimum required from a selectable item:

- `name`: display name and extension source for extension validation.
- `size`: size in bytes used by the maximum-size check.
- `type`: MIME type used by MIME validation.

Browser `File` objects satisfy this shape. Native hosts can provide another handle type when a WebView cannot expose the file bytes directly.

### FileUploadValue

The source file also defines `FileUploadValue<T>`, which is `T | File`. Browser input and drag-and-drop always produce `File` objects. A custom picker may return a host-specific `T`, where `T` extends `FileUploadCandidate`.

### ManagedFileEntry

`ManagedFileEntry` represents a file whose upload lifecycle is controlled outside the component:

| Property | Type | Description |
| --- | --- | --- |
| `id` | `string` | Stable identifier used for remove and download actions. |
| `fileName` | `string` | Name displayed in the file row. |
| `fileSize` | `number` | Size in bytes, formatted for display. |
| `status` | `uploading \| uploaded \| error` | Current asynchronous upload state. |
| `error` | `string` optional | Error detail shown for an errored entry. |

## Selection and Validation Flow

All intake paths converge on the same validation function. This keeps browser selection, drag-and-drop, and native picker behavior consistent.

```mermaid
flowchart TD
    Source["Input source"] --> Normalize["Normalize to an array"]
    Normalize --> Single["Limit to first item in single mode"]
    Single --> TypeCheck["Check accept patterns"]
    TypeCheck -->|"Invalid"| TypeError["Set validation error"]
    TypeCheck --> SizeCheck["Check maxSize"]
    SizeCheck -->|"Too large"| SizeError["Set validation error"]
    SizeCheck --> CountCheck["Check maxFiles in multiple mode"]
    CountCheck -->|"Too many"| CountError["Set validation error"]
    CountCheck -->|"Valid"| Notify["Call onChange"]
```

### Accepted Types

The `accept` prop accepts comma-separated MIME patterns and extensions:

- `image/*` matches a MIME type prefix.
- `.pdf,.doc` matches file-name suffixes.
- `application/pdf` matches an exact MIME type.
- An empty value or `*/*` accepts every candidate.

Matching is case-insensitive. Validation checks the candidate's MIME type and name; it does not inspect file contents.

### Size and Count Limits

- `maxSize` defaults to 10 MiB, expressed in bytes.
- `maxFiles` defaults to 10 and applies only when `multiple` is enabled.
- In multiple mode, the count check includes the existing controlled or managed count.
- A failed validation rejects the complete incoming batch rather than partially accepting it.

The component formats sizes using binary units: B, KB, MB, and GB, with one decimal place when needed.

## Operating Modes

### Simple Controlled Mode

Use simple mode when the parent can retain selected `File` objects and perform any upload or form submission later. In single mode, `onChange` receives one value or `undefined`. In multiple mode, accepted files are appended to the existing `value` array.

```tsx
import { useState } from 'react';
import { FileUpload } from '@flamingo-stack/openframe-frontend-core';

export function AttachmentField() {
  const [files, setFiles] = useState<File[]>([]);

  return (
    <FileUpload
      value={files}
      multiple
      accept="image/*,.pdf"
      maxSize={5 * 1024 * 1024}
      onChange={(next) => setFiles(Array.isArray(next) ? next : next ? [next] : [])}
    />
  );
}
```

When a simple-mode row is removed, the component filters it out and calls `onChange` with the updated value. Removing the final item calls `onChange(undefined)`.

### Managed Asynchronous Mode

Use managed mode when uploads begin as soon as files are selected or when the backend assigns identifiers and statuses. The rendered list comes from `managedFiles`, not from `value`.

The sequence is:

1. The user selects or drops one or more files.
2. Ui File Upload validates the candidates.
3. Ui File Upload calls `onChange` with the accepted `File` objects.
4. The consumer starts the upload and updates its managed entries.
5. Ui File Upload renders `uploading`, `uploaded`, or `error` state from `managedFiles`.

```tsx
<FileUpload
  multiple
  managedFiles={entries}
  onChange={(next) => {
    const selected = Array.isArray(next) ? next : next ? [next] : [];
    startUploads(selected);
  }}
  onRemoveManagedFile={(id) => removeUpload(id)}
  onDownloadManagedFile={(id) => downloadUpload(id)}
/>
```

`onRemoveManagedFile` is optional at the type level, but it should be supplied whenever managed entries are removable. The remove button is rendered whenever the component is not disabled; without the callback, clicking it has no effect.

Uploaded entries show a download button only when `onDownloadManagedFile` is provided. Uploading entries show a spinner and errored entries show the supplied error or `Upload failed`.

## Input Sources

### Browser Input

Without `pickFiles`, clicking the dropzone triggers the hidden `input` element. Its `accept` and `multiple` attributes mirror the component props. After a successful selection or removal, the input value is cleared so selecting the same file again can trigger a change event.

### Drag and Drop

The dropzone handles drag-enter, drag-over, drag-leave, and drop events. Browser defaults are prevented, and the dropzone changes to an accent border while a file is dragged over it. Disabled instances ignore drag and drop.

Set `acceptWindowDrops` when the component is the only intended drop target for a screen or modal. In that mode, Ui File Upload registers window listeners, tracks nested drag-enter and drag-leave events with a counter, routes window drops through the same validation path, and suppresses the browser's default file-open behavior. The listeners are removed when the option is disabled or the component unmounts.

### Host-Provided Picker

`pickFiles` replaces the browser dialog when a native shell or WebView needs to provide its own picker. It must resolve to an array of values compatible with `T`:

- Resolve with an empty array when the user cancels.
- Resolve with candidates containing `name`, `size`, and `type`.
- Reject with an `Error` to show its message in the component error slot.
- Leave it unset for normal web usage.

The hidden browser input remains mounted even when `pickFiles` is supplied. This preserves stable server-rendered and hydrated markup; it is simply not activated by clicks in host-picker mode.

## Rendering Behavior

The component renders inside `FieldWrapper`, which receives the field label, label scale, class name, and effective error. The effective error precedence is:

1. The externally supplied `error` prop.
2. The component's local validation or picker error.
3. No error.

The file list appears above the dropzone. Each row includes a file icon, truncated name, formatted size, and a remove action. Managed rows additionally display upload state and may display a download action.

In single-file mode, the dropzone disappears after a file is present. In multiple mode, it remains visible so more files can be added. Set `maxListHeight` to make the list independently scrollable; numeric values are converted to pixel units.

The default dropzone copy is `Upload Files` with `(Click Here or Drag and Drop)`. Use `label`, `description`, `fieldLabel`, and `icon` to adapt the control to a particular form or workflow.

## Props Reference

| Prop | Type | Default | Role |
| --- | --- | --- | --- |
| `value` | `FileUploadValue<T> \| FileUploadValue<T>[]` | — | Controlled simple-mode selection. |
| `onChange` | callback | required | Receives accepted files or `undefined`. |
| `managedFiles` | `ManagedFileEntry[]` | — | Controlled asynchronous file list. Its presence selects managed rendering. |
| `onRemoveManagedFile` | `(id: string) => void` | — | Removes a managed entry. |
| `onDownloadManagedFile` | `(id: string) => void` | — | Downloads an uploaded managed entry. |
| `accept` | `string` | `*/*` | MIME and extension filters. |
| `maxSize` | `number` | 10 MiB | Maximum size per file in bytes. |
| `maxFiles` | `number` | `10` | Maximum total files in multiple mode. |
| `multiple` | `boolean` | `false` | Enables multiple selection and accumulation. |
| `label` | `string` | `Upload Files` | Dropzone heading. |
| `description` | `string` | `(Click Here or Drag and Drop)` | Dropzone supporting text. |
| `fieldLabel` | `string` | — | Label rendered above the control. |
| `labelVariant` | `default \| large` | — | Field label scale. |
| `disabled` | `boolean` | `false` | Disables selection, dropping, and removal. |
| `error` | `string` | — | External error shown by the field wrapper. |
| `className` | `string` | — | Additional wrapper classes. |
| `icon` | `ReactNode` | image-plus icon | Custom dropzone icon. |
| `maxListHeight` | `number \| string` | — | Enables an independently scrolling file list. |
| `acceptWindowDrops` | `boolean` | `false` | Routes file drops from the entire window to this instance. |
| `pickFiles` | `() => Promise<T[]>` | — | Replaces the browser picker for host integrations. |

## Integration Guidance

- Treat `FileUpload` as a controlled component. Keep `value` or `managedFiles` in the parent and update it from callbacks.
- Use managed mode for uploads that need progress, server identifiers, retry behavior, or download actions.
- Keep `maxSize` and `maxFiles` aligned with server-side limits. Client validation improves usability but is not a security boundary.
- Validate file contents, authorization, and storage policy on the server or upload service.
- Provide stable managed IDs so React rows and remove/download callbacks remain associated with the correct upload.
- Use `acceptWindowDrops` only when broad window-level interception is intentional, because it suppresses the browser's normal dropped-file open behavior.
- For native integrations, preserve the candidate metadata contract even when the actual bytes remain outside the WebView.

## Process Summary

```mermaid
sequenceDiagram
    participant User as User
    participant Upload as Ui File Upload
    participant Host as Consumer
    participant Storage as Upload Service
    User->>Upload: Select, drop, or pick files
    Upload->>Upload: Normalize and validate candidates
    alt validation fails
        Upload-->>User: Show field error
    else validation succeeds
        Upload->>Host: onChange(accepted files)
        Host->>Storage: Upload file bytes
        Storage-->>Host: Return identifier and status
        Host->>Upload: Update managedFiles
        Upload-->>User: Render upload status and actions
    end
```

## Source and Ownership

The four documented public symbols are implemented in the OpenFrame Frontend Core artifact consumed by this application:

- `FileUpload`
- `FileUploadCandidate`
- `FileUploadProps`
- `ManagedFileEntry`

For implementation details, inspect the pinned source file in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/file-upload.tsx).

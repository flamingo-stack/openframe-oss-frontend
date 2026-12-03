# Openframe File Intake Hooks

## Overview

The Openframe File Intake Hooks module provides the browser-facing entry points for adding files to an OpenFrame chat composer. It is implemented in the OpenFrame Frontend Core library and consumed by applications such as the web app.

The module exposes two React hooks:

- `useOpenFrameFilePicker`, which owns a hidden file input and opens the native file-selection dialog.
- `useOpenFrameDropZone`, which supplies drag-and-drop handlers and reports whether files are currently being dragged over a host element.

Both hooks deliberately stop at file intake. They return plain `File[]` values to the host application. Validation, staging, upload, preview, and attachment-status handling remain separate responsibilities in the surrounding chat attachment pipeline.

Source implementation: [use-openframe-file-intake.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/hooks/use-openframe-file-intake.tsx)

## Role in the Chat Attachment Pipeline

The module is an input adapter rather than an uploader. It normalizes two browser interactions into the same callback contract:

1. A caller opens the hidden picker and selects one or more files.
2. A user drags files onto a host element and drops them.
3. The hook converts the browser event into `File[]`.
4. The host validates the files and stages or uploads them through the rest of the attachment system.

```mermaid
flowchart LR
    User["User"] --> Picker["File picker"]
    User --> Drop["Drop zone"]
    Picker --> Files["Plain File array"]
    Drop --> Files
    Files --> Host["Chat host callback"]
    Host --> Validate["Attachment validation"]
    Validate --> Stage["Staging and upload pipeline"]
```

The hook does not decide whether a file is ultimately valid. The attachment profile influences the picker’s `accept` hint, but the source explicitly expects checks to run after selection or drop as well.

## Public API

### `useOpenFrameFilePicker`

Signature:

```typescript
useOpenFrameFilePicker(
  profile: OpenFrameAttachmentProfile | undefined,
  onFiles: ((files: File[]) => void) | undefined,
): OpenFrameFilePicker
```

The returned `OpenFrameFilePicker` object contains:

| Member | Type | Purpose |
| --- | --- | --- |
| `open` | `() => void` | Triggers the hidden native file input. |
| `input` | `ReactNode` | The hidden input element to render once in the component tree. |

The hook accepts an optional `OpenFrameAttachmentProfile`. When a profile is present, it derives the browser `accept` attribute through `openFrameAcceptAttribute`. When no profile is present, the hook returns `input: null` and does not create a usable picker input.

### `useOpenFrameDropZone`

Signature:

```typescript
useOpenFrameDropZone(
  onFiles: ((files: File[]) => void) | undefined,
): OpenFrameDropZone
```

The returned `OpenFrameDropZone` object contains:

| Member | Type | Purpose |
| --- | --- | --- |
| `dragging` | `boolean` | Indicates that a file drag is active over the zone. |
| `handlers` | object | Optional drag handlers to spread onto the host element. |

The handler object includes `onDragEnter`, `onDragOver`, `onDragLeave`, and `onDrop`. If `onFiles` is undefined, the hook returns an empty handler object and `dragging` is false.

## File Picker Behavior

### Hidden Input Ownership

`useOpenFrameFilePicker` owns the input element and its ref. The host renders the returned `input` and can connect any visible control to `open`, for example an upload button, menu row, or attachment action.

The input is configured with:

- `type="file"`.
- `multiple`, allowing a single interaction to select several files.
- A profile-derived `accept` value when a profile is available.
- `hidden`, because the visible trigger belongs to the host UI.
- `data-testid="openframe-attachment-input"`, providing a stable test selector.

The hook does not expose the DOM input directly; callers render the returned React node and invoke the stable `open` callback.

### Selection Normalization

On change, the hook converts the browser `FileList` into a normal array. Empty selections are ignored. After reading the selection, it clears the input value before invoking the callback. This reset is important because browsers otherwise may not emit another change event when the user selects the same file again.

```mermaid
flowchart TD
    Trigger["Host calls open()"] --> Dialog["Native file dialog"]
    Dialog --> Change["Input change event"]
    Change --> Read["Convert FileList to File array"]
    Read --> Reset["Clear input value"]
    Reset --> HasFiles{"Files selected?"}
    HasFiles -->|"No"| Ignore["Ignore selection"]
    HasFiles -->|"Yes"| Callback["Invoke onFiles"]
```

### Callback Stability

The callback is stored in a ref and refreshed by an effect. The input’s change handler can therefore continue using the current callback without requiring the generated input node or its event handler to be rebuilt whenever the host callback changes.

## Drop-Zone Behavior

### File-Only Detection

The hook accepts only drag events whose `dataTransfer.types` include `Files`. Text selections, links, and other dragged content are ignored. This prevents a chat surface from changing state when a user drags unrelated content across it.

### Event Handling

When a file drag is detected:

- `dragenter` prevents the browser default, increments an internal depth counter, and sets `dragging` to true.
- `dragover` prevents the browser default and sets `dropEffect` to `copy`, ensuring the browser treats the zone as a valid file target.
- `dragleave` decrements the depth counter and clears `dragging` only after the pointer has left the zone and its descendants.
- `drop` prevents the default, stops propagation, resets the depth and visual state, converts the dropped `FileList` to `File[]`, and invokes `onFiles` when at least one file is present.

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Dragging: file drag enters
    Dragging --> Dragging: file drag crosses child
    Dragging --> Idle: final file drag leaves
    Dragging --> Dropped: files dropped
    Dropped --> Idle: state reset and callback invoked
    Idle --> Idle: non-file drag ignored
```

### Nested Zones

The depth counter prevents flicker when a dragged file crosses child elements inside the zone. On drop, propagation is stopped so that an inner zone, such as a composer inside a larger chat surface, handles the file exactly once rather than allowing an outer zone to process the same drop.

### Disabled Mode

Passing `undefined` as `onFiles` disables the drop zone completely. The hook returns no handlers rather than attaching no-op browser listeners. This allows the same host element to render with or without drop support while preserving its ordinary behavior when disabled.

## Component Interaction

The following diagram shows the responsibilities at the hook boundary and the responsibilities intentionally left to the caller.

```mermaid
flowchart TD
    Profile["OpenFrame attachment profile"] --> Accept["Profile accept attribute"]
    Accept --> Input["Hidden file input"]
    Open["Visible host control"] --> PickerHook["useOpenFrameFilePicker"]
    PickerHook --> Input
    Input --> PickerFiles["Selected File array"]
    Zone["Composer or chat surface"] --> DropHook["useOpenFrameDropZone"]
    DropHook --> DropHandlers["Drag handlers and dragging state"]
    DropHandlers --> DropFiles["Dropped File array"]
    PickerFiles --> Host["Host onFiles callback"]
    DropFiles --> Host
    Host --> Validation["validateOpenFrameAttachments"]
    Validation --> AttachmentState["Staged and uploaded attachment state"]
```

The profile is used here as a browser filtering hint only. A host must still apply its authoritative attachment validation policy to both picker and drop results.

## Integration Pattern

A host component normally renders the picker input, uses `open` as the action for its visible control, and spreads drop handlers onto the intended drop surface.

```tsx
const picker = useOpenFrameFilePicker(profile, files => {
  validateAndStage(files);
});

const dropZone = useOpenFrameDropZone(files => {
  validateAndStage(files);
});

return (
  <section {...dropZone.handlers} data-dragging={dropZone.dragging}>
    {picker.input}
    <button type="button" onClick={picker.open}>
      Upload file
    </button>
    {/* Composer content and optional drag overlay */}
  </section>
);
```

The example demonstrates the boundary only. The module does not define `validateAndStage`; that operation belongs to the consuming application or a higher-level attachment hook.

## Data and Control Flow

### File Picker Flow

1. The host supplies an attachment profile and an `onFiles` callback.
2. The hook derives an `accept` attribute from the profile.
3. The host renders the returned hidden input.
4. A visible host control calls `open`.
5. The browser displays its file-selection dialog.
6. The hook converts the selection to `File[]`, resets the input, and calls the latest callback.
7. The host validates and stages the files.

### Drop Flow

1. The host supplies an `onFiles` callback.
2. The hook returns drag handlers and a `dragging` state.
3. File-only drag events update the depth counter and visual state.
4. `dragover` advertises a copy operation and prevents browser navigation or file opening.
5. `drop` consumes the event, prevents ancestor zones from handling it, and emits `File[]`.
6. The host applies the same validation and staging path used by picker selections.

## Design Properties and Invariants

- **One callback shape:** both intake mechanisms emit `File[]`.
- **No upload side effects:** the hooks do not perform network requests or mutate attachment storage.
- **Profile-aware picker UX:** the browser dialog receives a profile-derived accept hint.
- **Validation remains authoritative:** selected and dropped files must be checked by the host pipeline.
- **Repeat-selection support:** clearing the input permits selecting the same file twice consecutively.
- **Nested-zone safety:** stopping propagation prevents duplicate processing by ancestor drop zones.
- **Non-file drag safety:** only drags advertising `Files` affect the zone.
- **Opt-in behavior:** undefined callbacks disable the corresponding interaction.
- **Current callback delivery:** refs allow event handlers to call the latest callback supplied by the host.

## Testing Considerations

Tests for consumers or the library should verify:

- The picker renders no input when its profile is undefined.
- A configured picker renders a multiple-file input with the profile-derived accept value.
- Calling `open` clicks the hidden input.
- Picker changes emit selected files and clear the input value.
- Empty picker selections do not invoke `onFiles`.
- A file drag sets `dragging` and prevents the default browser behavior.
- Non-file drags do not change state or invoke callbacks.
- Nested drag enter and leave events do not prematurely clear `dragging`.
- A drop emits all dropped files, resets the visual state, and stops propagation.
- A disabled drop zone returns an empty handler object.
- The latest callback is used after a render updates `onFiles`.

## Boundaries and Non-Responsibilities

The module does not provide:

- MIME-type, extension, size, count, or security validation.
- Upload progress or retry handling.
- Attachment IDs, previews, thumbnails, or status polling.
- Chat-message mutation or composer state management.
- Authentication, authorization, or storage integration.
- A visible drop overlay or upload button design.

Those concerns should remain in the host application and the higher-level OpenFrame attachment pipeline so that file intake stays reusable across Mingo, Fae, and other composer surfaces.

## Source and Ownership

The implementation belongs to the `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository. The source file defines the four documented public components: `OpenFrameDropZone`, `OpenFrameFilePicker`, `useOpenFrameDropZone`, and `useOpenFrameFilePicker`.

For changes to behavior, update the library source first, then verify the consuming application’s picker and drop-zone integrations, especially validation, staging, and nested composer surfaces.

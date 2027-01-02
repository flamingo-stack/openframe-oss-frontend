# Openframe File Intake Hooks

The Openframe File Intake Hooks module provides the browser-facing entry points for getting files into an OpenFrame chat composer. It covers two complementary intake paths:

- A hidden file picker owned by the OpenFrame frontend library.
- A drag-and-drop zone that can be attached to a chat or composer surface.

Both paths normalize browser input into plain `File[]` values. The host application remains responsible for validating and staging those files, so this module does not upload files, enforce attachment policy, or mutate chat state.

The implementation is provided by the `openframe-frontend-core` artifact consumed by this application. The source file is [use-openframe-file-intake.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-openframe-file-intake.tsx).

## Purpose and Scope

Openframe File Intake Hooks separates browser interaction from the rest of the attachment pipeline. It owns the mechanics of opening a file chooser, reading the browser's selected or dropped files, and reporting whether a drop is currently over a zone.

It deliberately leaves the following responsibilities to the caller or to other attachment modules:

- Attachment validation, including type, size, and profile-specific policy.
- Uploading and upload progress.
- Preview generation and attachment status polling.
- Composer state, message submission, and persistence.
- Rendering the visual drop overlay or picker trigger.

This boundary allows the same intake behavior to be reused by different chat surfaces while keeping product-specific attachment policy outside the hook.

## Architecture Overview

The module sits between browser events and the host's attachment workflow. An attachment profile controls the file chooser's `accept` attribute, while the hook forwards the resulting files without transforming them.

```mermaid
flowchart LR
    User["User"] -->|"selects files or drags files"| Browser["Browser file APIs"]
    Browser --> Picker["useOpenFrameFilePicker"]
    Browser --> DropZone["useOpenFrameDropZone"]
    Picker -->|"File[]"| Host["Host attachment handler"]
    DropZone -->|"File[]"| Host
    Profile["OpenFrameAttachmentProfile"] -->|"accept attribute"| Picker
    Host --> Validate["Attachment validation"]
    Validate --> Stage["Attachment staging and upload"]
```

The picker and drop-zone hooks are independent. A surface can use either one or both, and each can be disabled by omitting its callback or profile as described below.

## Public API

### `OpenFrameFilePicker`

`OpenFrameFilePicker` is the return shape of `useOpenFrameFilePicker`:

- `open`: a stable callback that attempts to open the hidden file input.
- `input`: a renderable node containing the configured hidden input, or `null` when no profile is supplied.

The host renders `input` once and calls `open` from its own button, menu item, or equivalent interaction. The hook does not render a visible button.

### `useOpenFrameFilePicker`

Signature:

```typescript
useOpenFrameFilePicker(
  profile: OpenFrameAttachmentProfile | undefined,
  onFiles: ((files: File[]) => void) | undefined,
): OpenFrameFilePicker
```

The hook behaves as follows:

1. It creates a persistent input reference.
2. When `profile` is defined, it derives an `accept` string with `openFrameAcceptAttribute(profile)`.
3. It configures the input for multiple selection.
4. When the host calls `open`, the hook invokes `click` on the input if it is mounted.
5. On change, it copies the browser `FileList` into a plain array.
6. It clears the input value before notifying the host.
7. It invokes the latest `onFiles` callback only when at least one file was selected.

Clearing the input value is important: it allows the user to choose the same file again in a later interaction, which browsers otherwise may not report as a new change.

### `OpenFrameDropZone`

`OpenFrameDropZone` is the return shape of `useOpenFrameDropZone`:

- `dragging`: whether a file drag is currently over the enabled zone.
- `handlers`: drag event handlers intended to be spread onto the host's chosen zone element.

The hook does not render an overlay or impose visual styling. The host can use `dragging` to show or hide its own drop affordance.

### `useOpenFrameDropZone`

Signature:

```typescript
useOpenFrameDropZone(
  onFiles: ((files: File[]) => void) | undefined,
): OpenFrameDropZone
```

When `onFiles` is absent, the hook is disabled. It returns `dragging: false` and an empty handler object, allowing the host element to behave as though no drop zone had been configured.

When enabled, the returned handlers accept only drags whose `dataTransfer.types` includes `Files`. Text selections and links dragged from the page are ignored.

## File Picker Behavior

The file picker is profile-aware but policy-neutral. The profile is used to improve the browser dialog's initial filtering through the `accept` attribute. The implementation still forwards whatever the browser reports, so the downstream validator remains authoritative.

The input is configured with these observable properties:

- Multiple files can be selected in one dialog interaction.
- The input is hidden and identified with `data-testid="openframe-attachment-input"` for testing.
- The input exists only while a profile is available.
- The callback is read through a ref, allowing the event handler to use the latest callback without rebuilding the input event logic on every render.

The hook also keeps `open` stable with `useCallback`. Calling it before the input is mounted is safe because the optional reference access simply performs no action.

## Drag-and-Drop Behavior

### File Detection

The private `carriesFiles` helper checks the drag event's `dataTransfer.types` for `Files`. Every drag handler uses this check before changing browser behavior or local state. This prevents ordinary text and link drags from activating the zone.

### Enter and Leave Tracking

A drag can enter and leave nested elements inside the zone several times. To avoid flickering, the hook maintains a depth counter:

- Each qualifying `dragenter` increments the counter and sets `dragging` to `true`.
- Each qualifying `dragleave` decrements the counter, never below zero.
- `dragging` becomes `false` only when the counter reaches zero.

This makes the state represent the whole zone rather than a single child boundary.

### Drag Over

For file drags, `dragover` calls `preventDefault` so the browser permits a drop instead of opening the file. It also sets `dataTransfer.dropEffect` to `copy`, communicating that the operation adds a copy to the application.

### Drop

On a qualifying drop, the hook:

1. Prevents the browser's default file-opening behavior.
2. Stops propagation so a nested zone, such as a composer inside a chat surface, handles the drop only once.
3. Resets the depth counter and `dragging` state.
4. Copies `dataTransfer.files` into a plain array.
5. Calls the latest callback only when the array is non-empty.

The dropped files are not validated or uploaded by this hook.

## Interaction and Data Flow

The following sequence shows the picker path and the handoff boundary. The same host callback can also receive files from the drop-zone path.

```mermaid
sequenceDiagram
    participant User
    participant Trigger as "Host trigger"
    participant Picker as "File picker hook"
    participant Browser
    participant Host as "Host attachment handler"
    participant Pipeline as "Validation and staging"
    User->>Trigger: Activates upload action
    Trigger->>Picker: Calls open()
    Picker->>Browser: Clicks hidden file input
    User->>Browser: Selects one or more files
    Browser-->>Picker: Dispatches change event
    Picker->>Picker: Copies FileList and resets input value
    Picker-->>Host: Sends File[]
    Host->>Pipeline: Validates and stages files
```

For drag and drop, `dragenter`, `dragover`, and `dragleave` manage presentation state. Only `drop` crosses the intake boundary with a `File[]` payload.

```mermaid
flowchart TD
    Enter["File drag enters zone"] --> DepthUp["Increment drag depth"]
    DepthUp --> Active["Set dragging true"]
    Active --> Over["Prevent default and set copy effect"]
    Over --> Decision{{"Drop or leave?"}}
    Decision -->|"leave"| DepthDown["Decrement drag depth"]
    DepthDown --> LeaveDecision{{"Depth is zero?"}}
    LeaveDecision -->|"yes"| Inactive["Set dragging false"]
    LeaveDecision -->|"no"| Over
    Decision -->|"drop"| Drop["Prevent default and stop propagation"]
    Drop --> Reset["Reset depth and dragging state"]
    Reset --> Files["Copy dropped files"]
    Files --> Callback["Call host onFiles with File[]"]
```

## State and Lifecycle Details

The hooks use refs for values that must remain current without forcing event-handler reconstruction:

- The picker stores the input element in `inputRef`.
- The picker stores the latest file callback in `onFilesRef`.
- The drop zone stores the latest file callback in `onFilesRef`.
- The drop zone stores nested drag state in `depth`.

The callback refs are updated in an effect after rendering. This lets consumers replace their callback as application state changes while browser event handlers continue to use the newest callback.

The drop-zone handler collection is memoized from the enabled state. Enabling or disabling the callback changes whether handlers are returned. Changes to the callback itself do not require a new handler collection because the callback is read through its ref.

## Integration Contract

A host integration should follow this division of responsibilities:

1. Choose an `OpenFrameAttachmentProfile` appropriate for the surface.
2. Pass the profile and a callback to `useOpenFrameFilePicker` when file-dialog intake is needed.
3. Render the returned `input` node once in the relevant component tree.
4. Connect `open` to the host's visible upload action.
5. Pass the same or a suitable callback to `useOpenFrameDropZone` when drag-and-drop is needed.
6. Spread the returned `handlers` onto the intended drop surface.
7. Use `dragging` only for presentation state.
8. Validate, stage, upload, and report errors in the host attachment pipeline.

A minimal conceptual composition is:

```typescript
const picker = useOpenFrameFilePicker(profile, handleFiles);
const dropZone = useOpenFrameDropZone(handleFiles);

return {
  pickerInput: picker.input,
  openPicker: picker.open,
  dropZoneDragging: dropZone.dragging,
  dropZoneHandlers: dropZone.handlers,
};
```

The example intentionally stops at the intake boundary. `handleFiles` must perform the application's attachment validation and staging work.

## Error and Edge-Case Semantics

The hooks are intentionally defensive at the browser boundary:

- An undefined profile produces no picker input and an `accept` value is not generated.
- An undefined callback disables drop-zone handlers and prevents file delivery.
- A picker change with no files does nothing after resetting the input value.
- A drop with no files resets the visual state but does not invoke the callback.
- Non-file drags do not prevent default browser behavior and do not alter `dragging`.
- A nested drop zone can stop the event at the first handler that accepts it.
- The depth counter is clamped at zero to avoid inconsistent state after unusual browser event sequences.

These behaviors make the hooks suitable for progressive enhancement: a host can add file intake without changing the behavior of a surface when the feature is not configured.

## Testing and Maintenance Guidance

Tests for this module should focus on the browser contract rather than downstream upload implementation:

- `open` clicks the input when the input is mounted.
- The picker accepts multiple files and forwards a plain array.
- The picker resets the input value, including when the selected file is reselected.
- The profile produces the expected `accept` value through the attachment-profile helper.
- A disabled picker renders no input node.
- Non-file drags do not activate the drop zone.
- Nested enter and leave events keep `dragging` active until the depth returns to zero.
- `dragover` prevents the default action and requests a copy operation.
- A drop prevents default behavior, stops propagation, resets state, and forwards files once.
- Empty drops do not call the host callback.

Changes to attachment validation, upload, previews, or status polling should remain outside this module unless the browser intake contract itself changes. Keeping those concerns separate preserves reuse across chat composers and reduces the risk that a UI event handler starts owning transport or policy logic.

## Dependency and Ownership Summary

| Concern | Owner |
|---|---|
| File-dialog and drag event mechanics | Openframe File Intake Hooks |
| Profile-to-`accept` conversion | OpenFrame attachment-profile contract |
| File validation | Host attachment pipeline |
| File staging and upload | Host attachment pipeline and related attachment services |
| Preview and processing status | Related attachment preview and status modules |
| Composer submission | Chat composer and message workflow |

The module is consumed at runtime from the `@flamingo-stack/openframe-frontend-core` library. In this application, it is therefore a library-provided browser integration used by the web app rather than an upload service or standalone backend endpoint.

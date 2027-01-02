# Chip Styles Utils

## Overview

The Chip Styles Utils module documents two reusable frontend building blocks supplied by the `@flamingo-stack/openframe-frontend-core` artifact:

- `chatChipClass`, a shared class-name generator for citation chips, inline entity-card pills, search-result rows, and card tracking strips.
- `FileUpload`, a client-side React file-selection and upload-list component that supports drag and drop, validation, managed asynchronous uploads, and host-provided file pickers.

The module is part of the OpenFrame frontend component library consumed by this repository's web application. The source files are maintained in the OpenFrame OSS Library rather than this repository:

- [`chip-styles.ts` source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/chip-styles.ts)
- [`file-upload.tsx` source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/file-upload.tsx)

## Module Boundaries

The module tree places Chip Styles Utils under `openframe-frontend-core-components`, alongside the broader `chat-utils` family. Its core components are:

| Source area | Core components | Responsibility |
| --- | --- | --- |
| Chat utilities | `ChipClassOptions`, `chatChipClass` | Produce consistent classes for related chip and row surfaces. |
| UI components | `FileUpload`, `FileUploadCandidate` | Select, validate, display, remove, and manage uploaded files. |

Although both source files are grouped in this module view, they address different UI concerns. `chatChipClass` is a pure presentation helper. `FileUpload` is an interactive client component with controlled state, browser event handling, and optional host integration.

## Architecture Overview

```mermaid
flowchart TD
    Consumer["OpenFrame frontend consumer"] --> CoreArtifact["openframe-frontend-core artifact"]
    CoreArtifact --> ChatStyles["chip-styles.ts"]
    CoreArtifact --> FileUploadSource["file-upload.tsx"]
    ChatStyles --> ChipHelper["chatChipClass"]
    ChipHelper --> Citation["Citation chips"]
    ChipHelper --> EntityPills["Inline entity pills"]
    ChipHelper --> SearchRows["Search result rows"]
    ChipHelper --> CardRows["Card tracking strips"]
    FileUploadSource --> FileUploadComponent["FileUpload"]
    FileUploadComponent --> BrowserInput["Browser file input"]
    FileUploadComponent --> DragDrop["Drop events"]
    FileUploadComponent --> HostPicker["Optional host picker"]
    FileUploadComponent --> Validation["Type, size, and count validation"]
    Validation --> ChangeCallback["onChange callback"]
```

## Chip Class Generation

### `ChipClassOptions`

`ChipClassOptions` defines the inputs accepted by `chatChipClass`:

| Option | Type | Default | Meaning |
| --- | --- | --- | --- |
| `tone` | `'primary' \| 'secondary'` | Required | Selects the resting text color. |
| `density` | `'chip' \| 'list-row' \| 'card-row'` | `'chip'` | Selects padding, text size, and spacing. |
| `extra` | `string` | None | Appends caller-supplied classes verbatim. |

### `chatChipClass`

`chatChipClass` assembles a single class string from three layers:

1. **Tone**: `primary` maps to `text-ods-text-primary`; `secondary` maps to `text-ods-text-secondary`.
2. **Density**: the density determines dimensions and gap values.
3. **Frame and interaction**: ordinary chips receive the ODS card background, border, rounded corners, hover accent treatment, color transition, and baseline alignment.

The helper always produces an inline-flex, vertically centered surface. This keeps citation chips, inline record links, and search rows visually related while allowing each surface to use an appropriate touch target.

### Density Variants

| Density | Classes | Intended use | Frame behavior |
| --- | --- | --- | --- |
| `chip` | `px-2 py-0.5 text-h6 gap-1.5` | Citation chips and inline record links | Card background, border, and rounded corners. |
| `list-row` | `px-3 py-2 text-sm gap-2` | Search-bar dropdown rows | Same frame and hover semantics, with a larger target. |
| `card-row` | `px-2 py-1 text-h6 gap-1.5` | Tracking strips below card frames | No background, border, or card frame. |

All variants use `hover:text-ods-accent`, `hover:border-ods-accent`, `transition-colors`, and `align-baseline`. The `card-row` variant intentionally retains hover color behavior while omitting the border so it can sit beneath an existing card without creating a second visual frame.

### Class Assembly Flow

```mermaid
flowchart LR
    Options["ChipClassOptions"] --> Tone["Resolve tone class"]
    Options --> Density["Resolve density classes"]
    Density --> Frame["Resolve frame classes"]
    Tone --> Base["Assemble shared base"]
    Frame --> Base
    Options --> Extra["Read optional extra classes"]
    Base --> Result["Return class string"]
    Extra --> Result
```

### Usage Contract

Callers should choose `secondary` when a chip is metadata, such as a citation or tertiary label. Use `primary` when the chip is part of the sentence's subject and should match body text. Use `extra` only for local behavior that is not part of the shared visual family, such as making a chip clickable.

The helper does not validate `extra`, merge duplicate classes, or inspect runtime theme state. It is deliberately a deterministic class-string builder, leaving class precedence and behavior to the caller and the CSS utility system.

## File Upload Component

### `FileUploadCandidate`

`FileUploadCandidate` is the structural minimum needed by the component to validate and display a selected file:

| Property | Type | Purpose |
| --- | --- | --- |
| `name` | `string` | Display name and extension matching. |
| `size` | `number` | Maximum-size validation and display formatting. |
| `type` | `string` | MIME-type validation. |

A browser `File` satisfies this contract. Native shells can provide another handle type with the same metadata while keeping file bytes outside the WebView.

### `FileUpload` Props

| Prop | Type or behavior | Purpose |
| --- | --- | --- |
| `value` | One value or an array | Controlled selection for simple file handling. |
| `onChange` | Callback | Receives the accepted file, files, or `undefined` after removal. |
| `managedFiles` | Array of managed entries | Switches display to asynchronous upload state. |
| `onRemoveManagedFile` | Callback by ID | Removes a managed entry. |
| `onDownloadManagedFile` | Callback by ID | Downloads an uploaded managed entry. |
| `accept` | MIME patterns or extensions | Defaults to `*/*`. |
| `maxSize` | Bytes | Defaults to 10 MiB. |
| `maxFiles` | Count | Defaults to 10 in multiple mode. |
| `multiple` | Boolean | Enables multiple selection and keeps the dropzone visible. |
| `pickFiles` | Async callback | Replaces the browser picker for a host environment. |
| `acceptWindowDrops` | Boolean | Routes file drops from the window to the component. |
| `disabled` | Boolean | Prevents selection and removal actions. |
| `error` | String | External error displayed through the field wrapper. |
| `fieldLabel`, `labelVariant` | Field metadata | Integrates with the shared field wrapper. |
| `label`, `description`, `icon` | Presentation options | Customizes the dropzone. |
| `maxListHeight` | Number or CSS size | Makes the file list independently scrollable. |
| `className` | String | Adds classes to the field wrapper. |

### Managed File Entries

Managed mode is intended for asynchronous workflows such as presigned URL uploads. Each `ManagedFileEntry` contains an application identifier, display name, byte size, status, and an optional error message:

- `uploading` displays a spinner and an uploading label.
- `uploaded` can expose a download action when `onDownloadManagedFile` is supplied.
- `error` displays the managed error or a fallback upload-failed message.

When `managedFiles` is present, the component renders the managed list instead of the controlled `value` list. New browser or host-selected files still reach `onChange`, allowing the parent to start an upload and then update `managedFiles`.

## File Selection and Validation Flow

```mermaid
flowchart TD
    Start["User selects or drops files"] --> Source{"Input source"}
    Source --> Browser["Browser input or drop event"]
    Source --> Host["Optional host picker"]
    Browser --> CandidateList["Build candidate list"]
    Host --> CandidateList
    CandidateList --> AcceptCheck{"Accepted type"}
    AcceptCheck -->|"No"| TypeError["Set validation error"]
    AcceptCheck -->|"Yes"| SizeCheck{"Within size limit"}
    SizeCheck -->|"No"| SizeError["Set validation error"]
    SizeCheck -->|"Yes"| CountCheck{"Within file count"}
    CountCheck -->|"No"| CountError["Set validation error"]
    CountCheck -->|"Yes"| Update["Call onChange"]
    Update --> Render["Render selected or managed files"]
```

Validation is performed before the parent callback runs:

1. Empty selections are ignored.
2. Single-file mode truncates the incoming list to its first item.
3. Each candidate is checked against `accept`.
4. Each candidate is checked against `maxSize`.
5. Multiple mode checks the existing count plus incoming candidates against `maxFiles`.
6. A validation failure updates the component error slot and does not call `onChange`.
7. Accepted files are appended in simple multiple mode, or replace the current value in single-file mode.

Accepted patterns support exact MIME types, wildcard MIME types such as `image/*`, and filename extensions such as `.pdf`. An empty pattern list and `*/*` accept all candidates.

## Interaction and Lifecycle Behavior

### Browser Input

The component keeps a hidden browser file input in the render tree. This preserves stable prerendered and hydrated markup even when `pickFiles` is supplied. When no host picker is configured, clicking the dropzone opens that input.

After a selection is processed, the input value is cleared so the user can select the same file again. Removing the final simple-mode file also clears the input.

### Drag and Drop

The dropzone prevents browser default behavior, tracks an active drag state, and uses the accent border while files are dragged over it. Disabled components ignore drag and drop.

When `acceptWindowDrops` is enabled, the component installs window-level listeners for file drags. A drag counter prevents nested `dragenter` and `dragleave` events from prematurely clearing the active state. Cleanup removes every listener when the feature is disabled or the component unmounts.

The window drop listener uses a ref to the latest file handler. This avoids stale closure behavior while allowing the listener lifecycle to depend only on the window-drop and disabled settings.

### Dropzone Visibility

In single-file mode, the dropzone disappears after a file is selected. In multiple mode, it remains visible so more files can be attached. Managed mode determines whether the displayed list is populated from `managedFiles`; the same visibility rule is then applied to the managed count.

### Error Precedence

The rendered error is selected in this order:

1. The externally supplied `error` prop.
2. The component's current validation or picker error.
3. No error when neither exists.

A successful non-empty selection clears the local validation error before validation proceeds. Cancelling a host picker does not clear an existing message because an empty result is ignored. A rejected host picker operation surfaces its exception message, or a generic fallback when the rejection is not an `Error`.

## Component Relationships

```mermaid
classDiagram
    class ChipClassOptions {
        +tone
        +density
        +extra
    }
    class chatChipClass {
        +buildClassName(options) string
    }
    class FileUploadCandidate {
        +name string
        +size number
        +type string
    }
    class FileUpload {
        +value
        +onChange
        +managedFiles
        +pickFiles
        +acceptWindowDrops
    }
    ChipClassOptions --> chatChipClass : configures
    FileUpload --> FileUploadCandidate : validates
```

`chatChipClass` has no runtime dependency on `FileUpload`. The relationship between them is organizational: both are reusable UI primitives exported by the same frontend-core component artifact and consumed by application surfaces.

## Integration Guidance

### Choosing a Chip Variant

- Use `chip` for compact inline content.
- Use `list-row` when the item behaves like a dropdown result or needs a larger interaction target.
- Use `card-row` when the surrounding component already supplies a frame.
- Choose `secondary` for supporting metadata and `primary` for content-bearing labels.

### Choosing a File Upload Mode

- Use `value` and `onChange` for simple controlled forms.
- Use `managedFiles` when the parent owns upload progress, backend IDs, or retry state.
- Use `pickFiles` only when a host environment supplies a picker unavailable to the browser WebView.
- Enable `acceptWindowDrops` only when this component is the intended drop target for the whole screen or modal.
- Keep `maxSize`, `maxFiles`, and `accept` aligned with the server's upload constraints so client validation provides an early, understandable failure.

## Operational Considerations

- `FileUpload` is a client component and depends on browser APIs such as `window`, `FileList`, drag events, and an input element.
- The component does not upload bytes itself. It validates candidates and delegates accepted files through `onChange`.
- Managed upload state is authoritative for the rendered managed list; parent code must update `managedFiles` after upload progress or completion changes.
- `chatChipClass` centralizes ODS tokens so a token change in the library propagates across all supported chip surfaces.
- Neither source file defines a network endpoint or persistence behavior.

## Source and Ownership

Chip Styles Utils is implemented in the `openframe-oss-lib` repository and consumed through the pinned `@flamingo-stack/openframe-frontend-core` package used by this repository. Consult the linked source files for implementation changes, exact prop signatures, and the current class-token definitions.

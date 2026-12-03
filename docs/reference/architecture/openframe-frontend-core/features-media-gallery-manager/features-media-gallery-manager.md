# Features Media Gallery Manager

The Features Media Gallery Manager module provides the shared, client-side workflow for collecting, uploading, displaying, editing, reordering, and removing image and video media. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is used at runtime by the OpenFrame OSS Frontend application.

The module has two layers:

- `useMediaIntake` handles file selection, drag-and-drop, media-kind filtering, duplicate detection, sequential uploads, progress state, and upload notices.
- `MediaGalleryManager` builds an editable gallery on top of that intake workflow. It appends successfully uploaded files, renders image and video previews, supports optional metadata editing, and allows drag-based reordering and removal.

The canonical implementation is [`media-gallery-manager.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/media-gallery-manager.tsx) in the OpenFrame OSS Library.

## Module Position

This application consumes the media gallery implementation from the OpenFrame OSS Library rather than defining a local copy. The dependency is pinned to the preview package reference recorded for this repository: `@flamingo-stack/openframe-frontend-core@0.0.977`.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend"] --> Core["OpenFrame Frontend Core"]
    Core --> Intake["useMediaIntake"]
    Core --> Gallery["MediaGalleryManager"]
    Gallery --> UploadArea["MediaUploadArea"]
    Gallery --> Preview["Image and Video Previews"]
    Intake --> MediaRules["Media Type Utilities"]
    Intake --> UploadHandler["Application Upload Callback"]
```

The module is presentation and workflow code. The consuming application owns persistence by supplying `onUpload` and receives the resulting gallery state through `onChange`.

## Responsibilities

### File Intake

`useMediaIntake` accepts files from either a native file picker or a desktop drop operation. It can accept images, videos, or both, and exposes an `accept` value appropriate for the selected mode.

The intake workflow:

1. Ignores empty selections.
2. Determines each file's publishable media type through the shared media-type utilities.
3. Rejects files outside the configured `kinds` value.
4. Computes a content key for each accepted file, falling back to a name-and-size key if content hashing fails.
5. Skips duplicate content within the current batch.
6. Skips files whose normalized name matches an existing title or stored URL.
7. Uploads accepted files one at a time.
8. Calls `onUploaded` after each successful upload.
9. Tracks pending file names and reports skipped or failed files through `notice`.
10. Clears the native file input after processing.

Sequential processing is intentional. It keeps progress predictable and lets consumers append each stored result as soon as its upload completes.

### Gallery Editing

`MediaGalleryManager` maintains the UI for a media collection. It:

- Renders an upload area above the collection.
- Shows an empty state when there is no media and no upload is active.
- Displays image media through the shared image shim.
- Displays video and demo media through the shared `Video` component.
- Shows pending uploads as loading tiles.
- Removes an item through the tile action.
- Reorders items by dragging a tile over another tile.
- Persists the resulting order through `display_order` values.
- Optionally exposes a media-type selector and title input.

A file dragged from the desktop onto a tile is treated as an upload. A tile dragged within the gallery is treated as a reorder. This distinction prevents desktop file drops from being mistaken for internal gallery movement.

## Component Relationships

```mermaid
flowchart TD
    Consumer["Feature Screen"] --> Gallery["MediaGalleryManager"]
    Consumer --> Upload["onUpload Callback"]
    Gallery --> Intake["useMediaIntake"]
    Gallery --> Area["MediaUploadArea"]
    Gallery --> Tiles["Media Tiles"]
    Intake --> Picker["Hidden File Input"]
    Intake --> Drop["Drop Handlers"]
    Intake --> Upload
    Intake --> Uploaded["onUploaded"]
    Uploaded --> Change["onChange"]
    Tiles --> Change
    Area --> Intake
```

`MediaUploadArea` is deliberately reusable. It can own the drop target when `ownDrop` is true, which is suitable for a screen that has no surrounding gallery. `MediaGalleryManager` instead spreads the intake drop handlers over its outer container so that users can drop files anywhere in the gallery.

## Public Data Model

### Media Item

`MediaItem` is the persisted and rendered representation of one gallery entry.

| Field | Type | Purpose |
| --- | --- | --- |
| `id` | `string \| number \| undefined` | Stable identifier for an existing item. New uploads may omit it. |
| `media_type` | `image \| video \| screenshot \| demo` | Semantic type used by the editor and display logic. |
| `media_url` | `string` | Stored media reference returned by the upload callback. |
| `title` | `string \| undefined` | Optional caption or original upload name. |
| `description` | `string \| undefined` | Optional descriptive metadata retained by the model. |
| `display_order` | `number \| undefined` | Ordering value assigned during reorder and upload operations. |

The preview decision treats `video` and `demo` as video items. `image` and `screenshot` use the image path.

### Media Gallery Manager Props

| Prop | Type | Description |
| --- | --- | --- |
| `media` | `MediaItem[]` | Current gallery state supplied by the parent. |
| `onChange` | `(media: MediaItem[]) => void` | Receives the gallery after an upload, removal, reorder, or editable-field change. |
| `onUpload` | `(file: File, mediaType: PublishableMediaType) => Promise<string>` | Stores one file and returns its URL or another non-empty media reference. |
| `editableDetails` | `boolean` | Enables type selection and title editing. Defaults to `false`. |
| `columns` | `2 \| 3` | Wide-screen tile count. Defaults to `3`. |
| `className` | `string` | Additional gallery classes. |

The component does not directly persist records. A parent should update its `media` prop in response to `onChange` and persist that state using the owning feature's API or form workflow.

### Media Intake Options

| Option | Type | Description |
| --- | --- | --- |
| `existing` | `ReadonlyArray<MediaIntakeExisting>` | Existing URLs and titles used for name-based duplicate detection. |
| `onUpload` | `(file: File, mediaType: PublishableMediaType) => Promise<string>` | Per-file storage callback. |
| `onUploaded` | callback or `undefined` | Called after a successful upload with the file, detected type, and returned URL. |
| `kinds` | `image \| video \| both` | Accepted file category. Defaults to `both`. |

`MediaIntakeExisting` contains optional `media_url` and `title` values. Either value can identify a file already present in a gallery or library.

## Upload and Duplicate Handling

```mermaid
flowchart TD
    Start["Select or Drop Files"] --> Kind["Detect Media Type"]
    Kind --> Supported{{"Supported Kind?"}}
    Supported -->|"No"| Unsupported["Record Unsupported File"]
    Supported -->|"Yes"| Hash["Compute Content Key"]
    Hash --> Duplicate{{"Duplicate In Batch or Existing?"}}
    Duplicate -->|"Yes"| Skipped["Record Duplicate"]
    Duplicate -->|"No"| Queue["Queue File"]
    Queue --> Upload["Upload One File"]
    Upload --> Stored{{"Non-Empty URL?"}}
    Stored -->|"No or Error"| Failed["Record Failure"]
    Stored -->|"Yes"| Notify["Call onUploaded"]
    Notify --> Next{{"More Files?"}}
    Failed --> Next
    Next -->|"Yes"| Upload
    Next -->|"No"| Notice["Publish Notice and Clear Input"]
    Unsupported --> Notice
    Skipped --> Notice
```

Duplicate detection has two scopes:

- **Within one selection:** files share a content key when their bytes match. This prevents the same file from being uploaded twice in one batch, even when names differ.
- **Against existing media:** the normalized picked-file name is compared with the normalized title and stored URL file name of each existing item.

A failed upload does not stop the remaining accepted files. The failed file is listed in the final notice, while successful files still reach `onUploaded`.

## Upload State And User Feedback

The intake exposes the following runtime state and actions:

| Member | Meaning |
| --- | --- |
| `kinds` | Effective accepted media category. |
| `pending` | Names of files awaiting or undergoing upload. |
| `notice` | Combined duplicate, unsupported-file, and upload-failure message, or `null`. |
| `busy` | Whether at least one file remains pending. |
| `dropActive` | Whether a file drag is currently over the configured drop target. |
| `open` | Opens the hidden file picker. |
| `dropHandlers` | Drag-over, drag-leave, and drop handlers. |
| `inputProps` | Props for the hidden multiple-file input. |

`MediaUploadArea` uses `busy` and `pending` to change its heading and button state. `MediaGalleryManager` uses `pending` to render one loading card per in-flight file, allowing newly selected files to remain visible before the parent renders the completed media list.

## Gallery State Flow

The gallery keeps refs to the latest parent media and the in-progress batch. This matters because several files can be uploaded sequentially before the parent has rendered every `onChange` result.

```mermaid
sequenceDiagram
    participant User
    participant Gallery as MediaGalleryManager
    participant Intake as useMediaIntake
    participant Store as Upload Callback
    participant Parent as Consumer State

    User->>Gallery: Select or drop multiple files
    Gallery->>Intake: Start intake batch
    loop Each accepted file
        Intake->>Store: Upload file and media type
        Store-->>Intake: Return stored URL
        Intake-->>Gallery: onUploaded(file, type, URL)
        Gallery->>Gallery: Append to batchRef or latest mediaRef
        Gallery-->>Parent: onChange(next media)
        Gallery-->>User: Remove one pending tile
    end
    Intake-->>Gallery: busy becomes false
    Gallery->>Gallery: Clear batchRef
```

`mediaRef` protects against a stale render when an upload batch outlives the render that started it. `batchRef` provides an immediately updated base for the next successful upload in the same batch. When the intake is no longer busy, the batch reference is cleared.

## Reordering And Removal

Internal tile dragging uses the browser drag events already attached to each `Card`:

1. `onDragStart` records the source index.
2. `onDragOver` permits the event when it is not a desktop file drag.
3. `onDrop` exits early for file drags so the outer intake can process them.
4. For an internal drag, the source item is removed and inserted at the target index.
5. Every item receives a new zero-based `display_order`.
6. The updated array is sent through `onChange`.

Removal filters the selected index from the current `media` array and sends the reduced array through `onChange`. The component leaves deletion persistence to the parent.

## Rendering and Editing Behavior

### Preview Selection

The tile preview uses the semantic media type as follows:

- `video` and `demo` render through the shared `Video` component with file playback and cover fitting.
- `image` and `screenshot` render through the shared image shim with a filled aspect-video frame.
- Image sizing uses the shared `IMAGE_SLOT.card` configuration.

This keeps gallery previews consistent with the library's image and video infrastructure while allowing the upload callback to return either hosted file URLs or another supported media reference.

### Editable Details

When `editableDetails` is enabled, each tile provides:

- A media-type selector with `image`, `video`, `screenshot`, and `demo` options.
- An optional title input.
- The same preview and removal controls as the read-only presentation.

Pressing Enter in the title field is prevented so editing does not accidentally submit a surrounding form. Each edit immediately produces a new array through `onChange`.

When editing is disabled, the tile shows an icon, the media type, and a truncated title when one exists.

## Integration Contract

A consuming feature should provide an upload callback that follows this contract:

```typescript
const onUpload = async (file: File, mediaType: PublishableMediaType): Promise<string> => {
  // Store the file using the feature's API or storage integration.
  // Return a non-empty URL or media reference after storage succeeds.
};
```

The callback should:

- Accept one file at a time.
- Preserve or use the detected `mediaType` when selecting storage metadata.
- Return a non-empty reference only after the file is available to the gallery.
- Throw or return an empty string when storage fails.
- Leave gallery record creation and persistence to the `onChange` consumer unless the application deliberately handles records inside `onUploaded`.

For a standalone intake surface, compose `useMediaIntake` with `MediaUploadArea` and set `ownDrop` to `true`. For a gallery, use `MediaGalleryManager`, which already composes both components and manages successful-upload append behavior.

## Accessibility and Interaction Notes

- The hidden picker has the accessible label `Select media files`.
- Upload progress is exposed through changing text and `aria-busy` on pending cards.
- Intake notices use `role="status"` so duplicate, unsupported, and failed-file feedback can be announced.
- Remove controls have labels based on the item title, falling back to `media`.
- The upload button is disabled while uploads are active and can also be disabled by the consumer.
- Drag feedback changes the upload-area border and background while a file drag is active.
- The component supports a one-column narrow layout and two- or three-column wide layouts through responsive classes.

## Failure Modes and Recovery

| Situation | Behavior |
| --- | --- |
| No files selected | Intake returns without changing state. |
| Unsupported media kind | File is skipped and named in `notice`. |
| Duplicate in the same batch | File is skipped based on its content key. |
| Name matches existing title or URL | File is skipped as already present. |
| Content-key calculation fails | Intake falls back to file name and size. |
| Upload throws or returns an empty string | File is marked failed, remaining files continue, and `notice` reports it. |
| Parent has not rendered a previous upload yet | `mediaRef` and `batchRef` preserve the latest append base. |
| Desktop file dropped over a tile | Event is left for the gallery intake rather than treated as reorder. |
| Internal tile dropped over itself | No reorder is emitted and drag state is cleared. |

The module logs upload exceptions to the browser console for diagnostics but intentionally presents a consolidated user-facing notice rather than exposing exception details.

## Maintenance Guidance

When changing this module:

- Preserve the distinction between file drops and internal tile drags.
- Keep duplicate detection independent of the parent render cadence.
- Preserve sequential upload behavior unless the caller contract and progress model are redesigned together.
- Treat an empty upload result as failure; a tile without a stored reference cannot be rendered reliably.
- Update `display_order` whenever the array order changes through drag-and-drop.
- Keep media preview selection aligned with the semantic treatment of `demo` as video.
- Reuse the shared media-type, image, and video utilities rather than introducing feature-specific MIME or preview logic.
- Validate any new visible documentation links against an existing source file; this module has no local child documentation files listed in the supplied module tree.

## Summary

Features Media Gallery Manager centralizes media intake and gallery editing for OpenFrame feature screens. `useMediaIntake` provides controlled, duplicate-safe, sequential uploads with progress and notices. `MediaUploadArea` exposes that workflow as a picker and drop surface. `MediaGalleryManager` adds previews, optional metadata editing, reordering, removal, and parent-controlled state updates. Together, these components give consuming features one consistent contract for managing mixed image and video collections without coupling the shared UI to a specific persistence API.

# Features Highlight Video Preview

The Features Highlight Video Preview module provides a reusable client-side interface for displaying, uploading, and deleting a highlight video. It is supplied by the OpenFrame Frontend Core library and is used by applications that manage highlight videos for content entities such as customer interviews and product releases.

The module deliberately separates presentation from media playback. It owns the upload affordance, metadata badges, progress slot, and empty state, while the consuming application supplies the actual video preview renderer and asynchronous upload and delete operations.

## Module Location and Ownership

- **Component:** `HighlightVideoPreview`
- **Props contract:** `HighlightVideoPreviewProps`
- **Source library:** [`openframe-oss-lib/openframe-frontend-core/src/components/features/highlight-video-preview.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/highlight-video-preview.tsx)
- **Consumed artifact:** `@flamingo-stack/openframe-frontend-core`
- **Pinned application dependency:** `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`

The source file is part of the external OpenFrame Frontend Core library rather than this application's source tree. This repository consumes the library component at runtime through its frontend application.

## Responsibilities

The component is responsible for:

1. Rendering a configurable label for the highlight video field.
2. Showing an AI-generated badge when the video source is marked as AI generated.
3. Showing the formatted duration when a duration is supplied.
4. Opening a browser video-file picker from the upload button.
5. Passing the selected `File` to the caller's asynchronous upload handler.
6. Disabling the upload button and changing its label while an upload is in progress.
7. Rendering an optional caller-provided upload-progress region.
8. Delegating populated video rendering to `renderVideoPreview`.
9. Delegating deletion to the caller's `onDelete` handler.
10. Rendering a configurable empty state when no video URL is available.

It does not upload bytes itself, persist the returned URL, render a specific player, or implement deletion. Those concerns remain with the consuming application.

## Architecture Overview

The module is a thin orchestration component around application-owned media operations and a library-owned presentation shell.

```mermaid
flowchart LR
    App["Consuming Application"] --> Props["HighlightVideoPreview Props"]
    Props --> Component["HighlightVideoPreview"]
    Component --> FilePicker["Browser Video File Picker"]
    FilePicker --> UploadHandler["onUpload File Handler"]
    UploadHandler --> MediaStore["Application Media Storage"]
    MediaStore --> UploadHandler
    UploadHandler --> Component
    Component --> PreviewRenderer["renderVideoPreview Callback"]
    PreviewRenderer --> Player["Application Video Preview"]
    Component --> DeleteHandler["onDelete Handler"]
    DeleteHandler --> MediaStore
```

The component has no direct dependency on a storage provider, API client, video CDN, player implementation, or entity-specific data model. The callback boundary allows the same UI to work with different upload and playback implementations.

## Component Interface

### `HighlightVideoPreviewProps`

The props interface defines the data displayed by the component and the operations supplied by its caller.

| Prop | Type | Required | Behavior |
| --- | --- | --- | --- |
| `highlightVideoUrl` | `string \| null` | No | Determines whether the populated preview path or empty state is rendered. |
| `highlightVideoThumbnail` | `string \| null` | No | Optional thumbnail passed to `renderVideoPreview`. |
| `highlightVideoDurationMs` | `number \| null` | No | Duration in milliseconds, formatted for the duration badge. |
| `highlightVideoSource` | `manual \| ai_generated \| null` | No | Shows `AIGeneratedBadge` only for the AI-generated value. |
| `onUpload` | `(file: File) => Promise<string>` | Yes | Receives the selected video file and returns an uploaded URL. |
| `onDelete` | `() => Promise<void>` | Yes | Deletes or otherwise removes the current highlight video. |
| `isUploading` | `boolean` | No | Disables upload and changes the button text to `Uploading...` when true. |
| `label` | `string` | No | Replaces the default `Highlight Video` field label. |
| `emptyMessage` | `string` | No | Replaces the default empty-state message. |
| `uploadProgressComponent` | `ReactNode` | No | Optional content rendered between the header and preview or empty state. |
| `renderVideoPreview` | callback | Yes | Renders the populated preview using the URL, title, optional thumbnail, and delete handler. |

The upload handler returns a string URL, but the component does not use that return value directly. The caller is expected to update the value supplied through `highlightVideoUrl`, causing the component to render the uploaded video on the next render.

### Preview Renderer Contract

The required `renderVideoPreview` callback receives the following object:

```typescript
{
  videoUrl: string;
  title: string;
  thumbnailUrl?: string;
  onDelete: () => Promise<void>;
}
```

The component always supplies `title: 'Highlight Video'`. A nullable thumbnail is normalized to `undefined` before it is passed to the callback. The preview renderer decides how to display the video and how to expose the supplied deletion operation.

## Render Structure

The rendered structure consists of four logical regions:

1. **Header:** label, optional AI-generated badge, optional duration badge, and upload button.
2. **Progress region:** the caller-provided `uploadProgressComponent`, if any.
3. **Preview region:** the caller-provided renderer when a video URL exists.
4. **Empty region:** the caller-provided or default message when no video URL exists.

```mermaid
flowchart TD
    Start["Render Component"] --> Header["Render Label and Upload Controls"]
    Header --> SourceCheck["Source Is AI Generated?"]
    SourceCheck --> DurationCheck["Duration Is Truthy?"]
    DurationCheck --> Progress["Render Optional Upload Progress"]
    Progress --> UrlCheck["Highlight Video URL Exists?"]
    UrlCheck -->|"Yes"| Preview["Call renderVideoPreview"]
    UrlCheck -->|"No"| Empty["Render Empty Message"]
```

The duration check follows the implementation's truthiness condition. A duration of `0` does not produce a badge; positive durations do.

## Upload Flow

The upload button creates a temporary browser file input when clicked. The input accepts `video/*`, and only the first selected file is processed. If the user cancels the picker or selects no file, the handler returns without calling `onUpload`.

```mermaid
sequenceDiagram
    participant User
    participant Preview as HighlightVideoPreview
    participant Browser as Browser File Picker
    participant App as Consuming Application
    participant Storage as Media Storage
    User->>Preview: Select Upload Highlight
    Preview->>Browser: Open video file picker
    Browser-->>Preview: Return selected File
    Preview->>App: onUpload(File)
    App->>Storage: Upload video bytes
    Storage-->>App: Return uploaded URL
    App-->>Preview: Update highlightVideoUrl through props
    Preview-->>User: Render video preview
```

The component does not expose a progress calculation API. A caller can display progress by passing `uploadProgressComponent` and controlling `isUploading` alongside its own upload state.

## Delete Flow

Deletion is callback-driven. The component passes the existing `onDelete` function into the preview renderer; the renderer can invoke it from its delete control. The component itself does not display a confirmation dialog or clear the URL locally.

```mermaid
sequenceDiagram
    participant User
    participant Player as Video Preview Renderer
    participant App as Consuming Application
    participant Storage as Media Storage
    User->>Player: Select Delete
    Player->>App: onDelete()
    App->>Storage: Remove highlight video
    Storage-->>App: Confirm deletion
    App-->>Player: Update owning entity state
    Player-->>User: Remove or refresh preview
```

## Metadata and Presentation Behavior

### Label

The default label is `Highlight Video`. Supplying `label` replaces it without changing any other behavior.

### Source Badge

`AIGeneratedBadge` is rendered only when `highlightVideoSource` equals `ai_generated`. A manually uploaded video does not receive a source badge from this component.

### Duration Badge

When `highlightVideoDurationMs` is truthy, the duration is passed to `formatDuration` and displayed in an outlined `Badge`. The input is expressed in milliseconds, while formatting is delegated to the library utility.

### Upload Button

The button:

- Uses an outline visual variant.
- Uses the `small-legacy` size.
- Displays an upload icon.
- Reads `Upload Highlight` by default.
- Displays `Uploading...` while `isUploading` is true.
- Is disabled while `isUploading` is true.
- Is explicitly marked as `type="button"`, so it does not submit a surrounding form.

### Empty State

The default empty message is:

> No highlight video yet. Use AI generation above or upload manually.

The message is rendered as italic secondary text and can be replaced through `emptyMessage`.

## State and Data Ownership

The component is intentionally stateless with respect to the stored media record. Its behavior is derived from props on each render.

| Concern | Owner |
| --- | --- |
| Current video URL | Consuming application |
| Thumbnail URL | Consuming application |
| Duration and source metadata | Consuming application |
| File selection | Component, through a temporary browser input |
| Upload request and persistence | Consuming application through `onUpload` |
| Upload progress state | Consuming application, surfaced through `isUploading` and `uploadProgressComponent` |
| Video playback UI | Consuming application through `renderVideoPreview` |
| Deletion request and persistence | Consuming application through `onDelete` |
| Empty-state wording | Component default or caller override |

This ownership model means that a successful upload must be reflected by the parent or host application. Returning a URL from `onUpload` alone does not mutate `highlightVideoUrl` inside the component.

## Integration Guidance

A consumer should provide the component with the current persisted media values, implement upload and delete operations, and supply a renderer appropriate for the application's playback stack.

```typescript
<HighlightVideoPreview
  highlightVideoUrl={highlightVideoUrl}
  highlightVideoThumbnail={highlightVideoThumbnail}
  highlightVideoDurationMs={highlightVideoDurationMs}
  highlightVideoSource={highlightVideoSource}
  isUploading={isUploading}
  uploadProgressComponent={progressContent}
  onUpload={uploadHighlightVideo}
  onDelete={deleteHighlightVideo}
  renderVideoPreview={({ videoUrl, title, thumbnailUrl, onDelete }) => (
    <VideoPreview
      src={videoUrl}
      title={title}
      poster={thumbnailUrl}
      onDelete={onDelete}
    />
  )}
/>
```

The example illustrates the callback boundary. The concrete `VideoPreview` component and the upload implementation are application concerns and are not defined by this module.

## Error and Cancellation Considerations

The implementation does not catch errors from `onUpload` or `onDelete`. Consumers should decide how to handle rejected promises, including displaying an error, resetting upload state, preserving the existing preview, or reporting telemetry.

The file picker path has two benign early-exit cases:

- The user cancels the picker.
- The picker returns no first file.

In either case, `onUpload` is not called. The component also does not perform file-size, MIME-content, duration, or extension validation; any required validation belongs in the upload handler or an upstream upload service.

## Accessibility and Interaction Notes

- The visible field label is rendered through the shared `Label` component.
- The upload control is a button and is disabled during upload.
- The native file input is created on demand rather than kept in the rendered tree.
- The component does not define keyboard behavior for the supplied preview renderer; the renderer remains responsible for accessible playback and deletion controls.
- Consumers should ensure that the preview renderer provides an accessible title and delete action, especially when the thumbnail is the primary visual context.

## Related Library Capabilities

The module is part of a larger video-oriented component family in OpenFrame Frontend Core. The supplied component itself only depends directly on shared formatting and UI primitives, but neighboring capabilities can provide the media behavior around it:

- Video playback and file handling can be implemented with the library's shared video types and playback utilities.
- A file-based player can be supplied by the library's file-player capability.
- Video hover or teaser behavior can be composed by the consuming feature when appropriate.
- AI generation and highlight configuration remain separate concerns and should update the props consumed by this preview component.

These capabilities are not invoked directly by `HighlightVideoPreview`; they are integration options for the host feature.

## Operational Summary

`HighlightVideoPreview` is a reusable presentation boundary for highlight-video management. It standardizes the field header, source and duration metadata, upload affordance, progress slot, empty state, and preview callback while leaving storage, persistence, playback, validation, and error handling to the consuming application. This design allows the same component to support manually uploaded and AI-generated videos without coupling the UI to a particular backend or media player.

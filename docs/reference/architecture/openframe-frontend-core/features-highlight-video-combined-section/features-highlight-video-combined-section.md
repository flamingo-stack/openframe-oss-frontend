# Features Highlight Video Combined Section

The Features Highlight Video Combined Section is a client-side React component from the `@flamingo-stack/openframe-frontend-core` package. It presents one coordinated workflow for configuring, generating, previewing, uploading, deleting, and captioning a highlight video.

The component is intentionally orchestration-focused. It owns layout, defaults, local browser file selection, duration formatting, and prop wiring, while the consuming application owns persistence, generation, upload, deletion, cancellation, and video rendering behavior.

Source implementation: [highlight-video-combined-section.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/highlight-video-combined-section.tsx)

## Purpose And Scope

The Features Highlight Video Combined Section combines three product concerns into a single reusable surface:

1. **Highlight configuration** — selects the target highlight duration.
2. **AI enrichment** — starts, monitors, and optionally cancels highlight generation.
3. **Highlight media management** — previews the current video, displays its origin and duration, uploads a replacement, and edits SRT subtitles.

It is designed for modal workflows such as customer interviews and product releases. The component does not call an API directly and does not perform video processing itself.

## Architecture Overview

The component is a composition layer over feature-library primitives. The parent supplies state and callbacks; the combined section places those values into the configuration, generation, preview, and subtitle subareas.

```mermaid
flowchart TD
    Parent["Consuming Modal"] --> Combined["HighlightVideoCombinedSection"]
    Combined --> Enrich["AIEnrichSection"]
    Enrich --> Config["HighlightConfigSection"]
    Combined --> Preview["Consumer Video Preview"]
    Combined --> Subtitles["SubtitlesEditor"]
    Parent --> State["Generation And Media State"]
    State --> Combined
    Combined --> Callbacks["Generate, Cancel, Upload, Delete, And Edit Callbacks"]
    Callbacks --> Parent
```

The component is published by the OpenFrame frontend core library and consumed at runtime by applications in the frontend repository. The repository ecosystem records the dependency at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

## Component Responsibilities

### HighlightVideoCombinedSection

`HighlightVideoCombinedSection` is responsible for:

- Applying user-facing defaults for labels, descriptions, cancellation, and empty states.
- Passing duration configuration to `HighlightConfigSection`.
- Passing generation state and controls to `AIEnrichSection`.
- Creating a browser file input for manual video uploads.
- Passing video metadata to the caller-provided `renderVideoPreview` function.
- Formatting a video duration in milliseconds as `minutes:seconds`.
- Showing AI-generated and duration badges.
- Rendering `SubtitlesEditor` against the highlight SRT value.
- Maintaining the vertical spacing and ordering of the complete workflow.

It is not responsible for:

- Calling a generation endpoint.
- Uploading bytes to storage.
- Deleting media from storage.
- Cancelling an in-flight generation request.
- Rendering a specific video player implementation.
- Validating or parsing SRT content.

### Composed Feature Areas

| Area | Composed element | Responsibility delegated to it |
| --- | --- | --- |
| Configuration | `HighlightConfigSection` | Presents and changes the target duration. |
| Generation | `AIEnrichSection` | Presents the AI action, required fields, status, loading state, and cancellation controls. |
| Preview | `renderVideoPreview` | Lets the application choose the player and deletion presentation. |
| Subtitles | `SubtitlesEditor` | Presents and edits highlight SRT content. |
| UI primitives | `Label`, `Badge`, `Button`, `Sparkles`, and `Upload` | Supplies labels, metadata styling, the upload action, and icons. |

## Data Flow

The data flow is controlled rather than internally stateful. The parent owns the authoritative values and receives user actions through callbacks.

```mermaid
sequenceDiagram
    participant Parent as Consuming Modal
    participant Section as Combined Section
    participant Enrich as AI Enrich Area
    participant Preview as Video Preview Renderer
    participant Editor as Subtitles Editor

    Parent->>Section: Pass configuration, status, media, and subtitle props
    Section->>Enrich: Pass duration config and generation state
    Enrich-->>Parent: Invoke onGenerateHighlight or onCancel
    Parent-->>Section: Re-render with updated processing or status values
    Section->>Preview: Pass video URL, title, thumbnail, and onDelete
    Preview-->>Parent: Invoke deletion callback when requested
    Section->>Editor: Pass subtitles and onSubtitlesChange
    Editor-->>Parent: Emit edited SRT content
```

### Generation Flow

1. The parent supplies `targetDurationSeconds`, `requiredFields`, `canEnrich`, and the current status.
2. `AIEnrichSection` displays the configuration slot and generation controls.
3. A user action invokes `onGenerateHighlight` when generation is allowed.
4. The parent updates `isProcessing`, `status`, and related messages.
5. The combined section re-renders with the new state.
6. If cancellation is enabled, the generation area can invoke `onCancel`; `isCancelling` controls cancellation feedback.

The combined section does not infer whether generation succeeded. The parent communicates the result through `hasResult`, `highlightVideoUrl`, metadata, and status props.

### Manual Upload Flow

The upload button is implemented by `handleUploadClick`:

1. The component creates an `<input type="file">` element programmatically.
2. It restricts selection to `video/*` MIME types.
3. It opens the browser file picker.
4. When a file is selected, it invokes `onUpload(file)`.
5. The parent resolves the returned promise and updates the highlight URL and upload state.

The component does not render a persistent file input, expose a selected file in local state, or transform the file. If no file is selected, the callback is not invoked.

```mermaid
flowchart LR
    User["User Selects Upload Highlight"] --> Input["Programmatic Video File Input"]
    Input --> File["Selected File"]
    File --> Upload["onUpload(file)"]
    Upload --> Parent["Parent Upload Handler"]
    Parent --> Url["Updated Highlight Video URL"]
    Url --> Preview["Rendered Video Preview"]
```

### Preview And Deletion Flow

When `highlightVideoUrl` is truthy, the component calls `renderVideoPreview` with:

- `videoUrl`: the current highlight URL.
- `title`: always `Highlight Video`.
- `thumbnailUrl`: the thumbnail, omitted when no thumbnail was supplied.
- `onDelete`: the parent-provided asynchronous deletion handler.

When no URL is available, the component renders `emptyMessage` instead. The preview renderer is deliberately injected so different consuming surfaces can use different players or layouts without changing the orchestration component.

### Subtitle Flow

`SubtitlesEditor` receives the highlight-specific subtitle value rather than the main video subtitle field:

- `subtitles` receives the current SRT content.
- `onSubtitlesChange` receives edits.
- `isSubtitlesAIGenerated` controls the generated indicator.
- The label identifies the field as `Highlight Subtitles (SRT)`.

The helper text explains that the captions originate from AssemblyAI, are served as a selectable text track, and remain editable for fine-tuning. The component does not itself attach the SRT data to a player.

## Props Reference

### Configuration Props

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `targetDurationSeconds` | `number` | Required | Target duration used by the configuration control and default generation description. |
| `onTargetDurationChange` | `(seconds: number) => void` | Required | Receives duration changes. |
| `configDisabled` | `boolean` | `false` | Disables the configuration area. |

### Generation Props

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `onGenerateHighlight` | `() => void` | Required | Starts highlight generation in the parent workflow. |
| `isProcessing` | `boolean` | Required | Indicates that generation is active. |
| `canEnrich` | `boolean` | Required | Controls whether generation can be triggered. |
| `requiredFields` | `AIRequiredField[]` | Required | Fields displayed by the AI enrichment area. |
| `status` | `'loading' \| 'success' \| 'error' \| undefined` | `undefined` | Current generation status. |
| `statusMessage` | `string` | `undefined` | Status detail shown to the user. |
| `disabledMessage` | `string` | `Upload a video and run transcription first` | Explanation shown when generation is unavailable. |
| `showCancel` | `boolean` | `true` | Shows cancellation controls when supported. |
| `onCancel` | `() => void` | `undefined` | Cancels processing. |
| `isCancelling` | `boolean` | `false` | Indicates cancellation is active. |
| `hasResult` | `boolean` | `false` | Changes the default action label to `Regenerate Highlight`. |
| `title` | `string` | `Highlight Video` | Generation section title. |
| `description` | `string` | Generated from duration | Custom generation description. |
| `buttonLabel` | `string` | Generated from result state | Custom action label. |
| `loadingLabel` | `string` | `Generating highlight...` | Label shown while processing. |

### Video Props

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `highlightVideoUrl` | `string \| null` | `undefined` | Current highlight video URL. |
| `highlightVideoThumbnail` | `string \| null` | `undefined` | Optional preview thumbnail URL. |
| `highlightVideoDurationMs` | `number \| null` | `undefined` | Duration displayed beside the preview label. |
| `highlightVideoSource` | `'manual' \| 'ai_generated' \| null` | `undefined` | Determines whether the AI-generated badge is shown. |
| `onUpload` | `(file: File) => Promise<string>` | Required | Uploads a selected video and returns its URL. |
| `onDelete` | `() => Promise<void>` | Required | Deletes the current highlight video. |
| `isUploading` | `boolean` | `false` | Disables upload and changes the button label while uploading. |
| `previewLabel` | `string` | `Highlight Video` | Label above the preview. |
| `emptyMessage` | `string` | `No highlight video yet. Use AI generation above or upload manually.` | Empty-state copy. |
| `uploadProgressComponent` | `ReactNode` | `undefined` | Optional progress content rendered below the preview header. |
| `renderVideoPreview` | function | Required | Renders the video and receives URL, title, thumbnail, and deletion props. |

### Subtitle And Layout Props

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `subtitles` | `string` | `undefined` | Highlight SRT content. |
| `onSubtitlesChange` | `(value: string) => void` | `undefined` | Receives edited SRT content. |
| `isSubtitlesAIGenerated` | `boolean` | `false` | Marks subtitles as AI generated. |
| `className` | `string` | `''` | Additional class name appended to the root container. |

## Default Behavior And Display Rules

- The root element uses `space-y-4` followed by the caller-provided `className`.
- The default generation button is `Generate Highlight`; it becomes `Regenerate Highlight` when `hasResult` is true.
- The default description is generated from `Math.floor(targetDurationSeconds / 60)` and describes a summary video using Claude AI and Shotstack.
- The preview header defaults to `Highlight Video`.
- The upload button reads `Upload Highlight`, or `Uploading...` while `isUploading` is true.
- The AI-generated badge appears only when `highlightVideoSource === 'ai_generated'`.
- The duration badge appears only when `highlightVideoDurationMs` is truthy.
- Duration formatting floors milliseconds into whole minutes and seconds and pads seconds to two digits.
- The empty message appears when `highlightVideoUrl` is absent.
- The upload progress node is rendered whenever supplied, regardless of upload state.

## State Ownership And Integration Contract

The parent should treat the combined section as a controlled component. A typical integration maintains state for:

- Target duration.
- Generation eligibility and required fields.
- Processing, success, error, and cancellation status.
- Current video URL, thumbnail, duration, and source.
- Upload progress and upload state.
- Highlight SRT content and its generated origin.

The parent callbacks should update that state after completing their respective operations. In particular, `onUpload` must resolve to the URL that should be rendered next, and `onDelete` must complete only after the media has been removed or the application has decided how to surface the failure.

## Accessibility And User Experience Considerations

The component uses a visible `Label` for the preview area and a button for upload rather than exposing a permanently visible file control. The consuming preview renderer remains responsible for player accessibility, captions-track wiring, keyboard controls, and deletion confirmation.

Consumers should preserve the following UX expectations:

- Keep `isProcessing` synchronized with the actual generation lifecycle.
- Keep `isUploading` synchronized with the upload promise so duplicate uploads are not started.
- Provide meaningful `statusMessage` and `disabledMessage` values when the workflow cannot proceed.
- Ensure `renderVideoPreview` exposes the supplied `onDelete` action accessibly.
- Attach the edited SRT content to the rendered player as a selectable text track when the player supports captions.

## Error And Edge-Case Behavior

The component intentionally leaves asynchronous error handling to its callers:

- A rejected `onUpload` promise is not caught in `handleUploadClick`; the parent or surrounding error boundary must handle it.
- A rejected `onDelete` promise is passed to the preview renderer and is not interpreted by the combined section.
- A missing selected file exits the file-input handler without invoking `onUpload`.
- A missing video URL displays the empty state instead of invoking `renderVideoPreview`.
- A zero or negative duration can produce a zero-minute default description because the component only floors the value; duration validation belongs to the configuration or parent workflow.
- A duration of `0` milliseconds does not display a duration badge because the conditional check treats it as absent.
- A missing subtitle change handler still allows `SubtitlesEditor` to render, but the consumer cannot persist edits unless it supplies the callback.

## Testing Guidance

Tests for consumers and the shared component should cover:

1. Initial rendering with no video URL and the default empty message.
2. Generation label selection with and without `hasResult`.
3. Forwarding of `targetDurationSeconds` and duration changes.
4. Forwarding of processing, eligibility, required fields, status, and cancellation values.
5. Manual upload selection with a video file and with no selected file.
6. The `isUploading` disabled state and upload label.
7. Preview rendering with URL, thumbnail, and deletion callback.
8. AI-generated and duration badge conditions.
9. Duration formatting at minute boundaries and single-digit seconds.
10. Subtitle value, editing callback, generated indicator, and fixed label/helper text.
11. Custom labels, descriptions, empty states, loading labels, and progress content.
12. Rejected upload and deletion promises being surfaced through the consuming workflow.

## Operational Summary

The Features Highlight Video Combined Section is best understood as a presentation and coordination boundary:

```mermaid
flowchart TD
    Configure["Configure Target Duration"] --> Eligible{{"Generation Allowed?"}}
    Eligible -->|"No"| Explain["Show Required Fields Or Disabled Message"]
    Eligible -->|"Yes"| Generate["Start Highlight Generation"]
    Generate --> Processing["Show Processing And Optional Cancel"]
    Processing --> Result["Parent Supplies Result State"]
    Result --> Video["Render Highlight Video"]
    Video --> Manage["Upload Replacement Or Delete Video"]
    Video --> Captions["Edit Highlight SRT Captions"]
    Manage --> Video
    Captions --> Video
```

The module centralizes a consistent highlight-video experience while keeping domain operations in the consuming application and reusable visual primitives in the OpenFrame frontend core library.

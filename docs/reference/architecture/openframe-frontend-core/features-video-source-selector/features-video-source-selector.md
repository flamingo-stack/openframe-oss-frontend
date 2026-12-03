# Features Video Source Selector

The Features Video Source Selector module provides a reusable client-side control for choosing between a YouTube video URL and an uploaded video. It keeps both source values under host-application control while managing upload progress, attachment completion, deletion errors, previews, and optional AI-generated labeling.

The module is implemented by `VideoSourceSelector` and `VideoSourceSelectorProps` in the published `@flamingo-stack/openframe-frontend-core` library. The source file is [video-source-selector.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/video-source-selector.tsx).

## Purpose And Scope

The selector addresses a common form requirement: present one video field while supporting two different media origins.

- **YouTube source:** accepts and displays a host-managed YouTube URL.
- **Uploaded source:** opens a browser file picker, accepts video files, uploads the selected file through a caller-provided function, and displays the resulting URL.
- **Source switching:** changes the active editing surface without clearing either URL value.
- **Persistence coordination:** waits for the host callback after an upload so URL persistence and any post-upload poster processing can finish before the loading state ends.
- **Preview and removal:** renders a caller-supplied preview when provided, otherwise uses the shared `Video` player and an overlay delete action.

The component does not own the YouTube URL, uploaded URL, or selected source type. Those values remain controlled by the embedding form.

## Architecture Overview

`VideoSourceSelector` is a presentation and upload-orchestration component. The host owns durable form state and the upload implementation; the selector owns only transient upload state and error presentation.

```mermaid
flowchart LR
    Host["Host Form"] -->|"Controlled values and callbacks"| Selector["VideoSourceSelector"]
    Selector -->|"Select source"| Toggle["Source Toggle"]
    Selector -->|"Edit URL"| Youtube["YouTube URL Input"]
    Selector -->|"Choose file"| Picker["Browser File Picker"]
    Picker -->|"Video file"| Upload["Host Upload Function"]
    Upload -->|"Uploaded URL and progress"| Selector
    Selector -->|"Persist URL and poster"| Host
    Selector -->|"Preview URL"| Preview["Custom Preview or Shared Video"]
```

### Component Responsibilities

| Area | Responsibility |
| --- | --- |
| Source selection | Renders YouTube and uploaded-video buttons and reports the selected `VideoSourceType`. |
| YouTube editing | Binds the text input to `youtubeUrl` and calls `onYoutubeUrlChange` for every edit. |
| File selection | Creates a temporary file input configured for `video/*` and starts the upload flow after a file is selected. |
| Upload lifecycle | Tracks uploading state, percentage, status text, and errors locally. |
| Host integration | Calls `onUploadVideo` for the transfer and `onMainVideoUrlChange` for attaching or removing the uploaded URL. |
| Preview | Uses `VideoPreviewComponent` when supplied; otherwise uses the default shared `Video` preview. |
| Presentation | Provides labels, helper copy, title visibility, AI badge display, disabled behavior, and class-name customization. |

## Component Interaction

The source toggle controls which editing surface is visible. The values are independent, so switching to the other surface does not reset the inactive value.

```mermaid
sequenceDiagram
    participant User
    participant Selector as VideoSourceSelector
    participant Form as Host Form
    participant Uploader as Host Upload Function
    participant Preview as Video Preview

    User->>Selector: Choose YouTube URL or Upload Video
    Selector->>Form: onVideoSourceTypeChange(type)
    Form-->>Selector: Render controlled source type
    alt YouTube source
        User->>Selector: Type URL
        Selector->>Form: onYoutubeUrlChange(url)
        Form-->>Selector: Render controlled YouTube URL
    else Uploaded source
        User->>Selector: Choose a video file
        Selector->>Uploader: onUploadVideo(file, onProgress)
        Uploader-->>Selector: Progress updates
        Uploader-->>Selector: Resolve uploaded URL
        Selector->>Form: Await onMainVideoUrlChange(url)
        Form-->>Selector: Complete persistence and poster work
        Selector->>Preview: Render attached video
    end
```

## Public API

### VideoSourceSelectorProps

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `videoSourceType` | `VideoSourceType` | — | Active source, either `youtube` or `uploaded`. |
| `onVideoSourceTypeChange` | `(type: VideoSourceType) => void` | — | Reports source changes. |
| `youtubeUrl` | `string` | — | Controlled YouTube URL value. |
| `onYoutubeUrlChange` | `(url: string) => void` | — | Receives text input changes. |
| `mainVideoUrl` | `string` | — | Controlled uploaded-video URL or playback manifest. |
| `onMainVideoUrlChange` | `(url: string) => void \| Promise<void>` | — | Attaches or removes the uploaded URL. The upload path awaits this callback. |
| `onUploadVideo` | `(file: File, onProgress?: (progress: number) => void) => Promise<string>` | — | Uploads a selected file and resolves to its playback URL. |
| `showAIBadge` | `boolean` | `true` | Enables the AI-generated badge when the uploaded source is marked as AI generated. |
| `isAIGenerated` | `boolean` | `false` | Indicates that the uploaded video was AI generated. |
| `youtubeLabel` | `string` | `YouTube Video URL` | Label for the YouTube input. |
| `uploadLabel` | `string` | `Uploaded Video` | Label for the uploaded-video section. |
| `youtubePlaceholder` | `string` | `https://youtube.com/watch?v=...` | YouTube input placeholder. |
| `youtubeHelperText` | `string` | YouTube embed and AI-processing guidance | Helper text below the YouTube input. An empty string hides it. |
| `uploadEmptyText` | `string` | No-video guidance | Empty state shown when no uploaded URL exists. |
| `disabled` | `boolean` | `false` | Disables source buttons, input, upload, and delete controls. |
| `VideoPreviewComponent` | Component type | — | Optional custom preview receiving `videoUrl`, `onDelete`, and `isAIGenerated`. |
| `UploadProgressComponent` | Component type | — | Optional progress renderer receiving `progress`, `message`, and `className`. |
| `title` | `string` | `Video` | Section heading text. |
| `showTitle` | `boolean` | `true` | Controls whether the section heading is rendered. |
| `className` | `string` | `''` | Additional class name appended to the root container. |

### VideoSourceType

`VideoSourceType` is the union `'youtube' | 'uploaded'`. The selector does not infer the type from the values and does not validate the YouTube URL itself. The host should decide how to validate and persist the selected source.

## Upload State Machine

The upload state is local to the selector and is intentionally separate from the controlled URL state.

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Uploading: File selected
    Uploading --> Uploading: Progress callback
    Uploading --> Attaching: Upload resolves
    Attaching --> Attached: Host URL callback resolves
    Attached --> Idle: Status timeout expires
    Uploading --> Failed: Upload or attach rejects
    Attaching --> Failed: Host URL callback rejects
    Failed --> Idle: Status timeout expires
    Idle --> Idle: No file selected
```

The implementation represents `Uploading` and `Attaching` with `isUploading: true`. The status message distinguishes the phases:

1. `Uploading video...` is shown while `onUploadVideo` runs.
2. Progress callbacks update the percentage.
3. After the upload resolves, progress is set to `100`.
4. `Upload complete — selecting thumbnail...` is shown while `onMainVideoUrlChange` runs.
5. `Video attached!` is shown after the host callback resolves.
6. Uploading is cleared in `finally`, and the progress text is reset after one second.

This waiting behavior is significant for hosts that persist the URL and capture a poster asynchronously. It prevents the selector from appearing finished while the host is still completing attachment work.

## Data Flow And Controlled State

The host form should treat the selector as a controlled component:

```mermaid
flowchart TD
    State["Host Form State"] -->|"videoSourceType"| Selector["VideoSourceSelector"]
    State -->|"youtubeUrl"| Selector
    State -->|"mainVideoUrl"| Selector
    Selector -->|"onVideoSourceTypeChange"| State
    Selector -->|"onYoutubeUrlChange"| State
    Selector -->|"onMainVideoUrlChange"| State
    Selector -->|"onUploadVideo"| Service["Upload Service"]
    Service -->|"Promise<string>"| Selector
```

The component never directly mutates the host's URL values. This makes it suitable for forms that need to synchronize the selected source with a larger draft, API mutation, poster-generation workflow, or optimistic update layer.

## Source-Specific Behavior

### YouTube Source

When `videoSourceType` is `youtube`, the component renders:

- A label controlled by `youtubeLabel`.
- A text input controlled by `youtubeUrl`.
- `youtubePlaceholder` as the input placeholder.
- Optional helper text controlled by `youtubeHelperText`.

The component forwards raw input text through `onYoutubeUrlChange`. URL parsing, YouTube ID extraction, validation, embedding, and persistence are outside this module.

### Uploaded Source

When `videoSourceType` is `uploaded`, the component renders:

- The uploaded-video label.
- An optional `AIGeneratedBadge` when both `showAIBadge` and `isAIGenerated` are true.
- An upload button.
- A custom progress component or the built-in progress bar.
- An upload error message when an operation fails.
- A custom preview, the default preview, or `uploadEmptyText`.

The temporary file input uses `accept = 'video/*'`. If the user cancels the picker, no upload state changes occur.

## Preview Behavior

A custom `VideoPreviewComponent` receives the following values:

- `videoUrl`: current `mainVideoUrl`.
- `onDelete`: callback that requests removal of the uploaded URL.
- `isAIGenerated`: current AI-generated flag.

Without a custom component, `DefaultVideoPreview` renders the shared `Video` component with `kind="file"` and the supplied URL. The preview reserves an aspect-video container with a maximum height of 300 pixels and places a delete button over its upper-right corner.

The preview comment documents support for both an MP4 URL and a Mux HLS manifest. Playback is delegated to the shared `Video` component rather than implementing an HLS-to-MP4 conversion in the selector.

## Error Handling

Upload and attachment errors are presented in one local error slot.

- If `onUploadVideo` rejects, the error message is taken from `Error.message` when available; otherwise `Failed to upload video` is shown.
- If `onMainVideoUrlChange` rejects during upload attachment, the same upload error path is used.
- If deletion rejects, the preview remains controlled by `mainVideoUrl`, while the error slot shows the failure. The rejection is explicitly observed with `Promise.resolve(...).catch(...)`, avoiding an unhandled promise.
- Starting a new upload clears the previous error.
- Deleting a video clears the previous error before attempting removal.

The selector does not retry operations, validate file size, inspect MIME contents, or generate a fallback URL. Those policies belong in the host upload function or the surrounding form.

## Accessibility And Interaction Details

- Source controls and the upload button use `type="button"`, so they do not accidentally submit an enclosing form.
- The default delete control has `aria-label="Delete video"`.
- The file picker is restricted to video selections through its accept hint.
- `disabled` prevents source changes, URL editing, uploads while disabled, and deletion through the default preview.
- The custom preview receives the delete callback but is responsible for applying disabled behavior to its own controls.
- The component exposes labels and status text through normal text content, allowing a custom progress component to preserve or improve the host application's accessibility semantics.

## Integration Guidance

A host integrating the selector should:

1. Store `videoSourceType`, `youtubeUrl`, and `mainVideoUrl` in form state.
2. Implement `onUploadVideo` so it reports progress in the range expected by the progress display and resolves to a playable URL.
3. Make `onMainVideoUrlChange` persist the URL and await any poster capture or related post-upload work.
4. Clear or retain the inactive source according to the product's data model; the selector intentionally does not clear it when toggling.
5. Validate YouTube URLs and uploaded media at the appropriate application boundary.
6. Provide a custom preview only when the default shared `Video` presentation does not meet the product's playback or design requirements.
7. Use `disabled` while the surrounding form cannot accept edits, and rely on the selector's own `isUploading` guard to prevent concurrent uploads.

## Dependency Boundaries

The implementation depends on library-level presentation primitives and a shared playback component:

- `YoutubeClassicIcon` supplies YouTube branding for the source toggle.
- `AIGeneratedBadge` communicates AI origin for uploaded media.
- `Button`, `Input`, and `Label` provide the shared control surface.
- `Video` is the default playback implementation for uploaded URLs.
- `lucide-react` supplies upload, video, and delete icons.
- React state and callbacks provide transient lifecycle management and host-controlled values.

The module does not call a network endpoint directly. Network transfer and persistence are injected through `onUploadVideo` and `onMainVideoUrlChange`, which keeps the component independent of any particular storage provider or API client.

## Maintenance Considerations

When changing this module, preserve the following contracts:

- Keep URL values controlled through the existing callbacks.
- Continue awaiting `onMainVideoUrlChange` after upload completion so asynchronous poster persistence cannot race the loading state.
- Continue observing rejected deletion promises so the UI does not falsely imply successful removal.
- Keep the custom preview and progress component contracts backward compatible where possible.
- Treat `mainVideoUrl` as a playback URL, which may be an MP4 asset or a Mux HLS manifest.
- Keep source switching non-destructive unless the product explicitly changes the controlled-form contract.

## Summary

Features Video Source Selector unifies YouTube linking and uploaded-video management behind one controlled interface. Its central design choice is to separate host-owned media state from selector-owned upload lifecycle state. That separation allows applications to customize persistence, processing, previews, and progress presentation while retaining consistent source selection, error handling, and playback behavior.
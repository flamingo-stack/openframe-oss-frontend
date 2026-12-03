# Features Highlight Video Section

The Features Highlight Video Section is a reusable React client component for configuring, generating, uploading, previewing, and deleting a highlight video. It is supplied by the `@flamingo-stack/openframe-frontend-core` library and is consumed at runtime by this repository's web application.

The component presents two ways to create a highlight video:

- **AI generation**, backed by the caller's generation workflow and represented in the UI through `AIEnrichSection`.
- **Manual upload**, initiated through a browser file picker and delegated to the caller through `onUploadHighlight`.

It also displays the current video's source, duration, thumbnail, playback preview, and optional deletion control.

## Module Scope

The module is implemented in the OpenFrame OSS Library rather than directly in this repository:

- **Library source:** [`highlight-video-section.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/highlight-video-section.tsx)
- **Exported component:** `HighlightVideoSection`
- **Exported contract:** `HighlightVideoSectionProps`
- **Runtime consumer:** the `apps/web` application in OpenFrame OSS Frontend
- **Consumed artifact:** `@flamingo-stack/openframe-frontend-core@0.0.977`

The module owns presentation state for upload errors and delegates persistence, generation, cancellation, and deletion to its parent. It does not directly call an API, start an AI job, or upload bytes itself.

## Architecture Overview

```mermaid
flowchart TD
    Parent["Entity Form or Page"] --> Section["HighlightVideoSection"]
    Section --> Duration["Target Duration Select"]
    Section --> Enrich["AIEnrichSection"]
    Section --> Upload["Browser Video File Picker"]
    Section --> Preview["Video Preview"]
    Enrich --> Generate["Generation Callback"]
    Upload --> UploadCallback["Upload Callback"]
    Preview --> Delete["Delete Callback"]
    Generate --> Backend["Caller-Owned Generation Workflow"]
    UploadCallback --> Storage["Caller-Owned Upload Workflow"]
```

The section acts as an orchestration surface for UI interactions. The parent supplies the current entity state and callbacks, while the section translates user actions into callback invocations.

## Component Responsibilities

### `HighlightVideoSection`

`HighlightVideoSection` renders the complete highlight-video management surface. Its responsibilities are:

1. Render the target-duration selector.
2. Present AI-generation status and controls.
3. Start a manual video upload through a temporary file input.
4. Display upload failures locally.
5. Render either a caller-provided preview or the default `Video` preview.
6. Show source and duration metadata.
7. Expose deletion through the supplied callback.
8. Disable controls when the parent marks the section as unavailable.

The component is declared with `'use client'`, so it requires a client-capable React rendering environment.

### `HighlightVideoSectionProps`

`HighlightVideoSectionProps` is the integration contract between the component and its parent. It combines current video data, generation state, upload state, and action callbacks.

## Data And Control Flow

```mermaid
sequenceDiagram
    participant User as User
    participant Section as HighlightVideoSection
    participant Parent as Parent Workflow
    participant Service as Generation or Upload Service

    User->>Section: Choose duration
    Section->>Parent: onTargetDurationChange(seconds)
    User->>Section: Request AI generation
    Section->>Parent: onGenerateHighlight()
    Parent->>Service: Start generation
    Service-->>Parent: Progress and status updates
    Parent-->>Section: isGenerating, generationProgress, generationStatus
    Section-->>User: Updated status and preview
    User->>Section: Choose video file
    Section->>Parent: onUploadHighlight(file)
    Parent->>Service: Upload file
    Service-->>Parent: Uploaded video URL
    Parent-->>Section: highlightVideoUrl and metadata
    Section-->>User: Video preview
```

The section does not maintain the authoritative video URL or generation state. Those values are controlled by the parent and can change after asynchronous work completes.

## Duration Configuration

The target duration is controlled by `targetDurationSeconds`. The selector exposes the following values:

| Value | Label |
| ---: | --- |
| `60` | 1 minute |
| `120` | 2 minutes |
| `180` | 3 minutes (Recommended) |
| `240` | 4 minutes |
| `300` | 5 minutes |

When the user selects a value, the component parses the string value supplied by the select control and calls `onTargetDurationChange` with a number. The selected duration also appears in the AI-generation description, where it is converted to whole minutes with `Math.floor(targetDurationSeconds / 60)`.

The duration selector is disabled when `disabled` is true. The component does not validate arbitrary values supplied programmatically, so callers should provide one of the supported duration values when they want the selector to reflect an available option.

## AI Generation

AI generation is presented through `AIEnrichSection`. The section configures that child with:

- A `Highlight Video` title.
- A sparkle icon.
- A description identifying Claude AI and Shotstack as the generation technology.
- `Generate Highlight` as the initial action label.
- `Regenerate Highlight` when `hasExistingHighlight` is true.
- `Generating highlight...` as the loading label.
- The parent-provided `onGenerateHighlight` callback.
- Parent-provided loading, status, progress, required-field, and cancellation state.

Generation is enabled only when both `canGenerateHighlight` and `disabled` allow it. In particular, `disabled` prevents enrichment even if `canGenerateHighlight` is true. The disabled message changes in that case to indicate that the user should switch to `Upload Video`.

### Generation Status

The component passes `generationStatus` through to `AIEnrichSection`. The supported values are:

- `idle`
- `loading`
- `success`
- `error`

The component also combines `generationStatusMessage` and `generationProgress`. When a status message exists and progress is greater than zero, the displayed message has the form `message (progress%)`. Otherwise, it displays the message unchanged.

Cancellation controls are shown when `onCancelGeneration` is supplied. The callback and `isCancelling` state are passed to `AIEnrichSection`, allowing the parent to represent cancellation as an asynchronous operation.

## Manual Upload Flow

The `Upload Highlight` button creates a temporary browser file input when clicked. The input is configured with:

- `type = "file"`
- `accept = "video/*"`

After the user selects a file, the component clears the previous local error and calls `onUploadHighlight(file)`. Because the callback returns a promise, rejected uploads are caught and converted into a local error message:

- An `Error` instance uses its message.
- Any other rejection uses `Failed to upload video`.

The upload button is disabled while `isUploading` is true or while the whole section is disabled. Its label changes from `Upload Highlight` to `Uploading...` during upload.

The component does not enforce file size, codec, duration, or MIME-type validation beyond the browser's `video/*` picker filter. Any additional validation belongs in `onUploadHighlight` or the caller-owned upload workflow.

## Video Metadata And Preview

The metadata row contains:

- The `Highlight Video` label.
- `AIGeneratedBadge` when `highlightVideoSource` is `ai_generated`.
- A duration badge when `highlightVideoDurationMs` is truthy.
- The upload action.

Duration is formatted from milliseconds as `minutes:seconds`, with seconds padded to two digits. For example, a duration near two minutes is rendered as `2:00`. Because the implementation checks the duration for truthiness, a zero-millisecond duration does not render a badge.

When `highlightVideoUrl` is present, the component chooses one of two preview paths:

1. **Custom preview:** If `VideoPreviewComponent` is supplied, it receives the video URL, an optional thumbnail URL, and the deletion callback.
2. **Default preview:** Otherwise, the section renders the library `Video` component with `kind="file"`, the video URL, and the optional thumbnail as `poster`.

The default preview is placed in a bordered black container with an aspect-video layout and a maximum height of 300 pixels. If `onDeleteHighlight` exists, an overlay delete button is rendered in the upper-right corner.

When no `highlightVideoUrl` exists, the section displays an italic empty-state message directing the user to AI generation or manual upload.

## State Model

```mermaid
stateDiagram-v2
    [*] --> Empty
    Empty --> Uploading: User selects file
    Empty --> Generating: User starts AI generation
    Uploading --> Previewing: Upload resolves
    Uploading --> Empty: Upload rejects
    Generating --> Previewing: Generation succeeds
    Generating --> Empty: Generation fails or is cancelled
    Previewing --> Generating: User regenerates
    Previewing --> Uploading: User uploads replacement
    Previewing --> Empty: User deletes highlight
```

The state diagram describes the UI states represented by parent-controlled props and the component's local upload error. The component itself does not store a formal state-machine value; the parent determines the current state through its props.

## Prop Reference

### Video Data

| Prop | Type | Purpose |
| --- | --- | --- |
| `highlightVideoUrl` | `string \| null \| undefined` | Current highlight video URL. Its presence selects the preview path. |
| `highlightVideoThumbnail` | `string \| null \| undefined` | Optional thumbnail or poster URL. |
| `highlightVideoDurationMs` | `number \| null \| undefined` | Current video duration in milliseconds. |
| `highlightVideoSource` | `manual \| ai_generated \| null \| undefined` | Identifies whether the current video was manually uploaded or AI-generated. |
| `hasExistingHighlight` | `boolean` | Changes the generation action to regeneration when true. |

### Generation Configuration And State

| Prop | Type | Purpose |
| --- | --- | --- |
| `targetDurationSeconds` | `number` | Controlled target duration for AI generation. |
| `onTargetDurationChange` | `(seconds: number) => void` | Receives duration changes from the selector. |
| `onGenerateHighlight` | `() => void` | Starts the caller-owned generation workflow. |
| `isGenerating` | `boolean` | Shows generation loading state. Defaults to `false`. |
| `generationProgress` | `number` | Optional progress percentage from 0 to 100. |
| `generationStatusMessage` | `string` | Optional status text during generation. |
| `generationStatus` | `idle \| loading \| success \| error` | Current generation status. |
| `canGenerateHighlight` | `boolean` | Enables or disables generation independently of section-wide disabling. Defaults to `true`. |
| `requiredFields` | `AIRequiredField[]` | Required-field information passed to `AIEnrichSection`. Defaults to an empty list. |
| `disabledMessage` | `string` | Message shown when generation is unavailable. Defaults to `Upload a video and run transcription first`. |
| `onCancelGeneration` | `() => void` | Optional cancellation callback. Its presence enables cancellation UI. |
| `isCancelling` | `boolean` | Indicates that cancellation is in progress. Defaults to `false`. |

### Upload And Deletion

| Prop | Type | Purpose |
| --- | --- | --- |
| `onUploadHighlight` | `(file: File) => Promise<string>` | Handles the selected video and resolves when upload processing completes. |
| `isUploading` | `boolean` | Disables upload and changes its label while an upload is active. Defaults to `false`. |
| `onDeleteHighlight` | `() => void` | Optional deletion callback. Also passed to custom previews. |

### Rendering And Availability

| Prop | Type | Purpose |
| --- | --- | --- |
| `VideoPreviewComponent` | `React.ComponentType<...>` | Optional replacement for the default preview. |
| `disabled` | `boolean` | Disables duration selection, AI generation, and upload. Defaults to `false`. |
| `className` | `string` | Additional class name appended to the root container. Defaults to an empty string. |

## Dependency Relationships

```mermaid
flowchart LR
    Section["HighlightVideoSection"] --> AI["AIEnrichSection"]
    Section --> Badge["AIGeneratedBadge"]
    Section --> UI["Badge, Button, Label, Select"]
    Section --> Video["Video"]
    AI --> Required["AIRequiredField"]
    Video --> Playback["File Playback Abstraction"]
```

The directly imported UI primitives provide the section's controls and status presentation. `AIEnrichSection` supplies the standardized enrichment interaction, while `Video` is the single source of truth for the default file preview. The section imports `AIRequiredField` only as a type for its required-field contract.

## Integration Guidance

A parent integrating the section should:

1. Keep the current URL, thumbnail, duration, and source in its own state or entity model.
2. Implement `onTargetDurationChange` to persist or stage the selected duration.
3. Implement `onGenerateHighlight` to start the generation job and update progress and status props as work advances.
4. Implement `onUploadHighlight` to validate and upload the selected file, then update `highlightVideoUrl` and related metadata.
5. Provide `onCancelGeneration` when the generation workflow supports cancellation.
6. Provide `onDeleteHighlight` when deletion is supported.
7. Set `disabled` when the surrounding workflow cannot accept or process a highlight video.
8. Supply `VideoPreviewComponent` only when the default file preview does not meet the host screen's needs.

The component is suitable for more than one entity type because it contains no entity-specific API or data-access logic. The caller supplies the workflow and the component supplies the consistent user interface.

## Accessibility And Interaction Notes

- The duration control is associated with the visible `Target Duration` label through the composed select UI.
- The upload control is a real button and uses a native file input for selection.
- The default delete control provides the accessible name `Delete`.
- Upload and disabled states prevent conflicting actions through button and select disabling.
- Custom preview implementations should preserve equivalent keyboard and screen-reader behavior, including an accessible deletion action when deletion is available.

## Error And Edge-Case Behavior

- Upload errors remain local to the section and are shown above the preview.
- A rejected upload does not clear an existing video URL; the caller remains responsible for deciding whether the previous video stays current.
- A missing URL produces the empty-state message rather than a video player.
- A missing thumbnail is accepted by both custom and default preview paths.
- A missing cancellation callback hides cancellation controls.
- A missing deletion callback prevents the default delete button from rendering.
- The `disabled` prop blocks user-initiated duration changes, generation, and uploads, but it does not remove an already-rendered preview.

## Testing Considerations

Tests for consumers of this module should cover:

- Duration selection calls `onTargetDurationChange` with a number.
- Generation uses the initial or regeneration label appropriately.
- Generation progress is appended to the status message when progress is greater than zero.
- Generation and upload controls respond to `disabled`, `canGenerateHighlight`, `isGenerating`, and `isUploading`.
- Selecting a file invokes `onUploadHighlight` with the selected `File`.
- Rejected uploads display the error message and support non-`Error` rejection values.
- AI-generated videos show the generated badge.
- Duration formatting renders minutes and zero-padded seconds.
- Custom preview components receive the expected URL, thumbnail, and deletion callback.
- The default preview and delete button render only when their corresponding data or callback is available.

## Source Of Truth

The implementation and public prop contract are maintained in the OpenFrame OSS Library source file linked above. This documentation describes the versioned source snapshot supplied with the module context and the library artifact consumed by OpenFrame OSS Frontend.

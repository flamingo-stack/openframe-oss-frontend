# Features Transcript Summary Editor

The Features Transcript Summary Editor module provides a reusable, controlled editor for three related video-content fields: a Markdown-capable video summary, a transcript, and optional SRT subtitles. It is implemented by the shared OpenFrame Frontend Core library and consumed by applications in this repository through the pinned `@flamingo-stack/openframe-frontend-core` package.

The component combines consistent field presentation, AI-generation indicators, confidence scores, disabled-state handling, configurable copy, and shared subtitle editing behavior in one UI surface.

## Module Scope

The module contains two public symbols:

| Symbol | Role |
|---|---|
| `TranscriptSummaryEditor` | Controlled React component that renders the summary, transcript, and optional subtitles editors. |
| `TranscriptSummaryEditorProps` | TypeScript contract for field values, change handlers, presentation options, and interaction state. |

The implementation is supplied by [OpenFrame Frontend Core](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/transcript-summary-editor.tsx). The consuming application receives it through the repository's pinned package dependency rather than defining a local duplicate.

## Architectural Position

Features Transcript Summary Editor is a presentation-layer component. It does not fetch recordings, invoke transcription services, persist edits, or decide how AI processing is performed. The parent owns the content state and persistence boundary, while the editor translates user input into callback events.

```mermaid
flowchart LR
    Parent["Feature or Entity Form"] -->|"values and callbacks"| Editor["Transcript Summary Editor"]
    Editor --> Summary["Video Summary Textarea"]
    Editor --> Transcript["Transcript Textarea"]
    Editor --> Subtitles["Shared Subtitles Editor"]
    Editor --> Badges["AI and Confidence Indicators"]
    Summary -->|"onVideoSummaryChange"| Parent
    Transcript -->|"onTranscriptChange"| Parent
    Subtitles -->|"onSubtitlesChange"| Parent
```

### Library Ownership

The component and its supporting primitives come from the `@flamingo-stack/openframe-frontend-core` artifact published by the OpenFrame OSS Library. The application integrates the artifact at version `0.0.977` through the package URL recorded in the repository ecosystem metadata.

The component imports the following library pieces:

- `AIGeneratedBadge` for the summary and transcript AI markers.
- `Label` for accessible field labels.
- `Textarea` for the two directly rendered controlled text fields.
- `ConfidenceBadge` for optional percentage and confidence-level presentation.
- `SubtitlesEditor` for the shared SRT editing surface.

## Component Structure

The root component renders a vertical stack with four spacing units between sections. The summary and transcript sections follow the same structure; subtitles are delegated to `SubtitlesEditor`.

```mermaid
flowchart TD
    Root["TranscriptSummaryEditor"] --> Stack["Vertical Field Stack"]
    Stack --> SummarySection["Video Summary Section"]
    Stack --> TranscriptSection["Transcript Section"]
    Stack --> SubtitleSection["Subtitles Section"]
    SummarySection --> SummaryLabel["Label and Helper Text"]
    SummarySection --> SummaryIndicators["AI Badge and Confidence Badge"]
    SummarySection --> SummaryInput["Controlled Textarea"]
    TranscriptSection --> TranscriptLabel["Label and Helper Text"]
    TranscriptSection --> TranscriptIndicators["AI Badge and Confidence Badge"]
    TranscriptSection --> TranscriptInput["Controlled Textarea"]
    SubtitleSection --> SharedEditor["SubtitlesEditor"]
```

### Video Summary Section

The video summary section is intended for concise, human-editable content generated from video transcription. Its default label states that Markdown is supported. The section includes:

- A label associated with the `video-summary` textarea identifier.
- Optional `AIGeneratedBadge` output when `isAIGenerated` is true.
- Optional `ConfidenceBadge` output when `videoSummaryConfidence` is a non-null number.
- Helper text explaining that the summary is generated from video content.
- A controlled textarea whose value is `videoSummary`.

The default minimum height is 200 pixels. The textarea uses a code-oriented text style, disables resizing, and applies a line height of 1.6 for readable multi-line content.

### Transcript Section

The transcript section is intended for full transcript content, including speaker diarization and timestamps. Its default placeholder demonstrates the expected presentation format:

```text
**[00:00] Speaker Name:** Text here...
```

The section includes a label, helper text, optional AI and confidence indicators, and a controlled textarea bound to `transcript`. Its default minimum height is 300 pixels, making it larger than the summary field for long-form content.

### Subtitles Section

The subtitles section is rendered by the shared `SubtitlesEditor` component. This keeps SRT behavior consistent with other video and highlight workflows instead of reimplementing subtitle editing locally.

The default subtitle placeholder demonstrates a standard SRT block:

```text
1
00:00:00,000 --> 00:00:02,500
Hello, welcome to...
```

The default minimum height is 200 pixels. `SubtitlesEditor` renders nothing when both `subtitles` and `onSubtitlesChange` are absent. When the section is present but no change handler is supplied, it displays the value as disabled, preserving a read-only presentation.

## Public Contract

### Content Values And Handlers

The three editable values are controlled by the parent:

| Prop | Type | Behavior |
|---|---|---|
| `videoSummary` | `string` | Summary value; defaults to an empty string. |
| `onVideoSummaryChange` | `(value: string) => void` | Required callback invoked for every summary textarea change. |
| `transcript` | `string` | Transcript value; defaults to an empty string. |
| `onTranscriptChange` | `(value: string) => void` | Required callback invoked for every transcript textarea change. |
| `subtitles` | `string` | Optional SRT value. |
| `onSubtitlesChange` | `(value: string) => void` | Optional subtitle change callback. Its presence controls whether subtitle editing is enabled. |

Because the component is controlled, it does not maintain an internal draft for any field. A parent that needs draft state, validation, autosave, or persistence must implement those behaviors around the callbacks.

### AI And Confidence Metadata

`isAIGenerated` defaults to false. When true, the component shows an AI-generated badge beside both the summary and transcript labels. The value is also passed to `SubtitlesEditor`; the shared subtitle editor shows its AI badge only when subtitle content exists.

`videoSummaryConfidence` and `transcriptConfidence` accept a number from 0 to 100 or `null`. A confidence badge is rendered only when the corresponding value is neither `undefined` nor `null`. The badge is configured to show both its confidence label and percentage, using the small size variant. The underlying confidence component can suppress a badge for a confidence level classified as `none`.

### Presentation Options

The component supports custom copy and sizing without changing its data flow:

| Prop Group | Props | Defaults |
|---|---|---|
| Summary copy | `videoSummaryLabel`, `videoSummaryHelperText`, `videoSummaryPlaceholder` | Video summary label, AI-generated helper text, and a short-summary placeholder. |
| Transcript copy | `transcriptLabel`, `transcriptHelperText`, `transcriptPlaceholder` | Transcript label, diarization and timestamp helper text, and a timestamped placeholder. |
| Subtitle copy | `subtitlesLabel`, `subtitlesHelperText`, `subtitlesPlaceholder` | SRT label, fine-tuning helper text, and an SRT example. |
| Sizing | `videoSummaryMinHeight`, `transcriptMinHeight`, `subtitlesMinHeight` | 200, 300, and 200 pixels respectively. |
| Shared state | `disabled`, `className` | Fields enabled and no additional container class. |

## Data Flow And Interaction

Every editable textarea reads from a prop and emits the textarea's current string through its matching callback. There is no transformation, parsing, debouncing, validation, or normalization in this component.

```mermaid
sequenceDiagram
    participant User as "User"
    participant Editor as "Transcript Summary Editor"
    participant Parent as "Parent Form State"
    User->>Editor: "Types in a field"
    Editor->>Parent: "Emit changed string"
    Parent->>Editor: "Render updated controlled value"
    Editor-->>User: "Display current value"
```

The same pattern applies independently to summary, transcript, and subtitles. A change in one field does not modify the other fields.

### Rendering And State Rules

1. `videoSummary` and `transcript` are normalized to empty strings through destructuring defaults when omitted.
2. `subtitles` remains optional and is normalized to an empty string inside `SubtitlesEditor` when it renders its textarea.
3. Summary and transcript handlers are required by the public type and are called directly on input changes.
4. Subtitle changes use optional chaining, so the callback is safe to omit.
5. `disabled` is passed to all three field editors.
6. Subtitle editing is also disabled when `onSubtitlesChange` is missing.
7. Confidence indicators are omitted for `undefined` and `null` values.
8. The subtitle section is omitted entirely when it has neither content nor an editing callback.

## Accessibility And Styling

The summary and transcript labels use stable identifiers, `video-summary` and `transcript`, that match their textarea `id` attributes. The subtitle field receives the `subtitles` identifier from the parent component. Consumers rendering more than one editor instance on a page should provide a unique subtitle identifier through a lower-level `SubtitlesEditor` usage when necessary; the current wrapper uses the fixed `subtitles` identifier.

Each text editor uses the same visual treatment:

- Card-like background and border around the field.
- Borderless textarea inside the outer container.
- Full-width, non-resizable editing area.
- Primary text color and subdued placeholder color.
- Focus outline and ring removed in favor of the surrounding design-system surface.
- Configurable minimum height applied both to the outer surface and textarea.

The `disabled` prop prevents editing but does not remove the field or its explanatory metadata. This allows parent forms to present generated or persisted content consistently while an operation is unavailable.

## Integration Pattern

A parent form should keep each value in its own state slot and pass the state setter or an equivalent callback to the editor. The editor can then be used as a shared field group in customer-interview, product-release, or other video-content forms.

```tsx
<TranscriptSummaryEditor
  videoSummary={videoSummary}
  onVideoSummaryChange={setVideoSummary}
  transcript={transcript}
  onTranscriptChange={setTranscript}
  subtitles={subtitles}
  onSubtitlesChange={setSubtitles}
  isAIGenerated={isAIGenerated}
  videoSummaryConfidence={videoSummaryConfidence}
  transcriptConfidence={transcriptConfidence}
  disabled={isSaving}
/>
```

For read-only or partially editable presentations, omit `onSubtitlesChange` while still passing `subtitles`. The summary and transcript remain editable according to their required callbacks; disable the whole editor with `disabled` when all fields should be read-only.

## Processing And Persistence Boundaries

The module deliberately stops at the UI boundary:

```mermaid
flowchart TD
    Source["Video or Transcription Source"] --> ParentState["Parent-Owned Content State"]
    ParentState --> Editor["Transcript Summary Editor"]
    Editor --> UserEdits["User Edits"]
    UserEdits --> Callbacks["Change Callbacks"]
    Callbacks --> ParentState
    ParentState --> Persistence["Parent-Owned Save or API Workflow"]
```

The component does not establish an API endpoint, storage format, request lifecycle, or error model. Applications should validate and persist summary, transcript, and SRT content in the owning feature. In particular, SRT syntax validation is outside the component's responsibilities even though the subtitle field presents SRT-oriented guidance.

## Operational Considerations

### AI Generated Content

The AI badge communicates provenance; it does not make the fields immutable. Users can edit AI-generated summary, transcript, and subtitle content unless the parent disables the editor.

### Confidence Values

Confidence values are displayed as received. The component documents the expected 0-to-100 range but does not clamp, convert, or calculate confidence scores. Producers should provide normalized values before rendering.

### Empty And Partial Content

Summary and transcript fields always render, including when their values are empty. Subtitles are intentionally conditional, allowing consumers to avoid presenting a subtitle editor when the workflow does not support subtitles.

### Long Text

The textareas are designed for multi-line content and receive configurable minimum heights. The component does not impose a maximum length or virtualize long transcripts, so parents should consider persistence limits and browser performance for unusually large content.

## Testing Guidance

Tests for consumers should verify the controlled contract rather than internal DOM styling:

- Initial values appear in the summary and transcript fields.
- Typing invokes the corresponding callback with the new string.
- Subtitle content renders only when subtitle content or its callback is supplied.
- Omitting the subtitle callback makes the subtitle textarea disabled.
- `isAIGenerated` shows the expected AI indicators.
- Null or undefined confidence values do not render confidence badges.
- Custom labels, helper text, placeholders, and minimum heights are forwarded.
- The disabled state reaches all rendered fields.
- Independent edits do not alter another field's value.

## Summary

Features Transcript Summary Editor standardizes editing of video summaries, transcripts, and optional SRT subtitles across application features. Its controlled design keeps domain state and persistence in the parent, while its shared badges, labels, textareas, and subtitle editor provide a consistent and accessible editing experience from the OpenFrame Frontend Core library.

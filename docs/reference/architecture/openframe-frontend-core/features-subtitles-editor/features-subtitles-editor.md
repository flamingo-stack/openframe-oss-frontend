# Features Subtitles Editor

The Features Subtitles Editor module provides the shared SRT subtitle-editing surface used by OpenFrame frontend applications. It is implemented in the `@flamingo-stack/openframe-frontend-core` library and consumed by this repository through the `apps/web` application.

The module gives callers one consistent way to display, edit, and label subtitle content for both primary videos and highlight reels. It centralizes the textarea presentation, helper text, optional AI-generated indicator, disabled-state behavior, and empty-render convention.

## Module Scope

The module contains two exported symbols from the library source file:

| Symbol | Kind | Responsibility |
| --- | --- | --- |
| `SubtitlesEditor` | React component | Renders the subtitle field and handles user edits. |
| `SubtitlesEditorProps` | TypeScript interface | Defines the content, presentation, accessibility, and interaction options. |

Source implementation: [`subtitles-editor.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/subtitles-editor.tsx).

## Architectural Position

Features Subtitles Editor is a presentation component at the boundary between video-content workflows and the shared frontend component library. The host workflow owns subtitle retrieval and persistence. The editor owns field rendering and emits changed text through an optional callback.

```mermaid
flowchart LR
    Workflow["Video or Highlight Workflow"] -->|"subtitle text and options"| Editor["SubtitlesEditor"]
    Editor -->|"edited SRT text"| Workflow
    Editor --> Shared["Shared UI Primitives"]
    Shared --> Textarea["Textarea"]
    Shared --> Label["Label"]
    Shared --> Badge["Badge"]
    Shared --> Icon["StandardCcIcon"]
```

The component does not fetch data, call an API, parse SRT text, validate cue timing, or save changes itself. Those responsibilities remain with the consuming feature and its data-access layer.

## Component Responsibilities

### Subtitle Presentation

`SubtitlesEditor` renders a labeled, multiline text area containing the supplied SRT string. The field is styled for code-like text, uses a fixed-width visual surface, and preserves a readable line height for timestamp and cue editing.

The default label is `Subtitles (SRT)`. The default helper text explains that the content was generated from transcription and can be fine-tuned. Both values can be replaced by the caller.

### Controlled Editing

The component follows a controlled-input pattern:

- `subtitles` supplies the current value.
- `onSubtitlesChange` receives the complete textarea value after each edit.
- When no callback is supplied, the field is disabled.
- When no subtitle value is supplied, the textarea receives an empty string rather than an undefined value.

The component does not maintain an internal draft. A parent must update `subtitles` in response to `onSubtitlesChange` if it wants edits to remain visible after rerendering.

### AI-Generated Indication

When `isAIGenerated` is true and subtitle content exists, the component displays a secondary badge beside the label. The badge includes the shared closed-caption icon and the text `AI Generated`.

The content check is intentional: the badge is not shown for an empty subtitle value, even when the flag is enabled.

### Conditional Rendering

The component returns no UI when both conditions are true:

- `subtitles` is empty or absent.
- `onSubtitlesChange` is absent.

This preserves the behavior of the earlier inline subtitle block and allows an optional subtitle section to disappear when a workflow has neither content to show nor an editing handler to use.

```mermaid
flowchart TD
    Start["Render SubtitlesEditor"] --> HasSurface{{"Content or change handler?"}}
    HasSurface -->|"No"| Empty["Render nothing"]
    HasSurface -->|"Yes"| Build["Build label, helper text, and textarea"]
    Build --> HasBadge{{"AI flag and subtitle content?"}}
    HasBadge -->|"Yes"| WithBadge["Render AI Generated badge"]
    HasBadge -->|"No"| WithoutBadge["Render label without badge"]
    WithBadge --> Field["Render subtitle textarea"]
    WithoutBadge --> Field
```

## Public Interface

`SubtitlesEditorProps` exposes the following options:

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `subtitles` | `string \| undefined` | — | Current SRT subtitle content. |
| `onSubtitlesChange` | `(value: string) => void \| undefined` | — | Receives edited subtitle content. |
| `label` | `string` | `Subtitles (SRT)` | Text associated with the textarea. |
| `helperText` | `string` | Transcription guidance | Supporting text below the label. |
| `placeholder` | `string` | Example SRT cue | Placeholder shown when the field is empty. |
| `minHeight` | `number` | `200` | Minimum height in pixels for the field container and textarea. |
| `isAIGenerated` | `boolean` | `false` | Enables the AI-generated badge when content is present. |
| `disabled` | `boolean` | `false` | Disables editing even when a callback exists. |
| `id` | `string` | `subtitles` | DOM identifier shared by the label relationship and textarea. |
| `className` | `string` | Empty string | Additional class name applied to the outer wrapper. |

The default placeholder demonstrates the expected SRT shape: a cue number, a timestamp range, and subtitle text. It is illustrative only; the component does not enforce that format.

## Rendering And Interaction Flow

The following sequence describes a typical edit cycle. The parent supplies the current value, the component renders it, and the parent receives the changed value when the user types.

```mermaid
sequenceDiagram
    participant Parent as "Host Workflow"
    participant Editor as "SubtitlesEditor"
    participant Field as "Textarea"
    Parent->>Editor: Provide subtitles and onSubtitlesChange
    Editor->>Field: Render controlled value
    Field-->>Editor: User changes text
    Editor-->>Parent: Call onSubtitlesChange with full value
    Parent->>Editor: Rerender with updated subtitles
    Editor->>Field: Display updated SRT content
```

## Layout And Visual Composition

The rendered structure has three layers:

1. An outer wrapper receiving `className`.
2. A heading area containing the label, optional badge, and helper text.
3. A bordered card containing the textarea.

The editor uses the shared `Label`, `Badge`, and `Textarea` primitives from the same frontend component library. The field removes the textarea's own border and background so the outer card supplies the visible surface. The textarea is non-resizable and fills the available width.

The `minHeight` value is applied to both the card and the textarea. This keeps the visual container and editing surface aligned for custom sizes.

```mermaid
flowchart TD
    Outer["Outer wrapper"] --> Heading["Label and helper region"]
    Heading --> LabelNode["Label"]
    Heading --> BadgeNode["Optional AI Generated badge"]
    Heading --> Helper["Helper text"]
    Outer --> Card["Bordered subtitle card"]
    Card --> TextareaNode["Controlled SRT textarea"]
```

## State And Accessibility Behavior

### Label Association

The `id` prop is passed to the textarea and used as the label's `htmlFor` target. When multiple editors appear on one page, callers should provide distinct identifiers to preserve an unambiguous label relationship.

### Disabled States

The textarea is disabled when either of these conditions applies:

- `disabled` is true.
- `onSubtitlesChange` is not provided.

The second condition prevents a read-only-looking field from implying that changes can be persisted. It also makes the component safe to use for display-only content while retaining the same rendering surface.

### Empty Values

The textarea value is normalized with an empty-string fallback. This avoids passing an undefined value to the input and keeps the field controlled when subtitle content has not yet loaded.

## Data Flow And Ownership

The module deliberately separates UI state from content ownership. A consuming workflow should decide how to load, draft, validate, and save the SRT content. Features Subtitles Editor only translates the current value into an editing surface and reports changes upward.

```mermaid
flowchart LR
    Source["Workflow data source"] --> Load["Host loads SRT content"]
    Load --> Props["subtitles prop"]
    Props --> Editor["SubtitlesEditor"]
    Editor --> Change["onSubtitlesChange(value)"]
    Change --> Draft["Host draft state"]
    Draft --> Validate["Host validation or processing"]
    Validate --> Save["Host persistence"]
```

This design allows the same editor to support multiple content paths without duplicating markup or creating separate subtitle-specific controls.

## Integration Patterns

### Editable Subtitle Content

Provide both `subtitles` and `onSubtitlesChange` when the host workflow owns an editable draft. The callback should update the parent state or form model.

```typescript
<SubtitlesEditor
  id="main-video-subtitles"
  subtitles={draftSubtitles}
  onSubtitlesChange={setDraftSubtitles}
/>
```

### Read-Only Subtitle Content

Provide subtitle content without a change handler when the content should be displayed but not edited. The editor renders the field and disables the textarea.

```typescript
<SubtitlesEditor
  id="highlight-subtitles"
  subtitles={highlightSubtitles}
  isAIGenerated
/>
```

### Optional Subtitle Section

When both `subtitles` and `onSubtitlesChange` are absent, no placeholder section is rendered. This is useful for workflows where subtitles are optional and should not occupy layout space until content or editing capability is available.

## Relationship To Video Workflows

The component was extracted so that main-video subtitles and highlight-reel subtitles use the same editing surface. Related video workflows may also use the library's caption URL helpers, captions hook, transcript summary editor, or video processing types, but those concerns are outside this component's implementation.

Features Subtitles Editor should therefore be treated as a reusable leaf component rather than a video-processing coordinator:

- It accepts already-available subtitle text.
- It displays and edits plain SRT content.
- It can communicate that content originated from AI generation.
- It does not know whether the content belongs to a main video, highlight, transcript, or another media entity.

## Error Handling And Validation Boundaries

No subtitle parsing or error handling is implemented in this module. In particular, the component does not verify:

- Cue numbering.
- Timestamp syntax or ordering.
- Overlapping cues.
- Encoding or newline conventions.
- Maximum subtitle length.
- Whether edited content can be uploaded or persisted.

Applications that require these guarantees should validate the value received by `onSubtitlesChange` or before saving it. Keeping validation outside the component allows different workflows to apply different policies without changing the shared editor.

## Testing Considerations

Tests for a host integration should cover the behavior that crosses the component boundary:

- Subtitle text appears in the textarea.
- Editing calls `onSubtitlesChange` with the updated value.
- Missing `onSubtitlesChange` disables the textarea.
- The explicit `disabled` prop disables the textarea.
- The AI-generated badge appears only when the flag and content are both present.
- Custom label, helper text, placeholder, height, identifier, and class name are applied.
- The component renders no output when both subtitle content and the change handler are absent.
- Distinct `id` values preserve label-to-textarea association when multiple editors are rendered.

The component's own implementation is in the upstream shared library, so library-level rendering tests and application-level workflow tests should be kept separate. The application tests should focus on how each workflow loads, drafts, validates, and persists the value.

## Maintenance Guidance

When changing Features Subtitles Editor, preserve these invariants unless all consumers are intentionally migrated:

1. Keep the component controlled by the `subtitles` prop.
2. Keep edit events flowing through `onSubtitlesChange`.
3. Keep missing callbacks from creating an editable field.
4. Keep the label associated with the textarea through `id`.
5. Keep the empty-content and missing-handler render convention.
6. Keep main-video and highlight subtitle workflows visually consistent.

Changes to SRT parsing, persistence, transcription, caption URLs, or video processing should be made in the owning workflow or its dedicated library module rather than in this presentation component.

## Dependency Summary

The component is supplied at runtime by the pinned preview artifact consumed by OpenFrame OSS Frontend:

- Artifact: `@flamingo-stack/openframe-frontend-core`
- Source repository: `flamingo-stack/openframe-oss-lib`
- Consumed version: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`
- Implementation file: `openframe-frontend-core/src/components/features/subtitles-editor.tsx`

Its direct UI dependencies are the shared icon, badge, label, and textarea primitives imported from the same library. No repository-local child modules are listed for Features Subtitles Editor, and no unverified internal documentation links are required.

# Features Entity Summary Editor

The Features Entity Summary Editor is a reusable React client component for editing an entity-level summary in OpenFrame applications. It provides a controlled textarea, consistent field guidance, optional AI-generated metadata, and an optional confidence indicator.

The component is published by the OpenFrame Frontend Core library and consumed by this repository through the `@flamingo-stack/openframe-frontend-core` package. Its implementation is available in the [OpenFrame Frontend Core source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/entity-summary-editor.tsx).

## Purpose And Scope

The Features Entity Summary Editor standardizes summary editing for entities such as releases and customer interviews. It is deliberately focused on presentation and value editing:

- It renders a labeled summary field with helper text.
- It exposes the current summary through a controlled `summary` value.
- It reports edits through `onSummaryChange`.
- It identifies AI-generated content with an `AIGeneratedBadge`.
- It displays a confidence badge when a confidence score is supplied.
- It supports disabled state, custom copy, minimum height, and container styling.

The component does not own persistence, validation, autosave, markdown parsing, or API communication. A parent feature supplies those responsibilities.

## Architecture Overview

The module is a thin composition layer around shared UI and AI-enrichment primitives from OpenFrame Frontend Core.

```mermaid
flowchart TD
    Parent["Parent Entity Form"] --> Editor["EntitySummaryEditor"]
    Editor --> Label["Label"]
    Editor --> Badge["AIGeneratedBadge"]
    Editor --> Confidence["ConfidenceBadge"]
    Editor --> Textarea["Textarea"]
    Editor --> Callback["onSummaryChange callback"]
    Callback --> Parent
```

### Library And Runtime Boundary

The component belongs to `openframe-oss-lib`, while the OpenFrame OSS Frontend application runs it through the pinned Frontend Core artifact. This means application code configures the editor and handles state, while the shared library defines the visual contract.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend"] --> Package["openframe-frontend-core package"]
    Package --> Module["Features Entity Summary Editor"]
    Module --> UI["Shared UI primitives"]
    Module --> AI["AI enrichment primitives"]
```

## Component Composition

`EntitySummaryEditor` renders four functional areas:

1. **Field header** — A label associated with the textarea, using the configurable `label` prop.
2. **Metadata indicators** — An AI-generated badge when `isAIGenerated` is true and a confidence badge when `summaryConfidence` is a non-null number.
3. **Helper copy** — Supporting text below the label, controlled by `helperText`.
4. **Editing surface** — A borderless, full-width `Textarea` inside a styled container. The textarea receives the summary value and sends new text to the parent callback.

The editor sets the textarea identifier to `entity-summary` and associates the label with that identifier through `htmlFor`. Consumers should therefore avoid rendering multiple instances in the same DOM scope without considering identifier uniqueness.

## Data Flow

The editor follows a one-way controlled-component data flow. The parent owns the canonical value and re-renders the editor after each change.

```mermaid
sequenceDiagram
    participant Parent as Parent Form
    participant Editor as EntitySummaryEditor
    participant Field as Textarea

    Parent->>Editor: Pass summary and display options
    Editor->>Field: Render controlled value
    Field-->>Editor: User changes text
    Editor-->>Parent: onSummaryChange(nextValue)
    Parent->>Editor: Re-render with updated summary
```

The callback receives the textarea's complete current string, not a patch or event object. A parent that persists data can debounce or submit that value according to its own lifecycle.

## Public API

### EntitySummaryEditorProps

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `summary` | `string` | `''` | Current summary text. Undefined values are normalized to an empty string during destructuring. |
| `onSummaryChange` | `(value: string) => void` | Required | Called whenever the textarea value changes. |
| `isAIGenerated` | `boolean` | `false` | Controls whether the AI Generated badge is shown. |
| `summaryConfidence` | `number \| null` | No value | Confidence score from 0 to 100. The confidence badge is rendered only when the value is neither undefined nor null. |
| `label` | `string` | `Summary (Markdown supported)` | Text shown beside the field label. |
| `helperText` | `string` | `Entity summary. Displayed on cards and detail page.` | Supporting description below the label. |
| `placeholder` | `string` | `Brief summary...` | Placeholder displayed when the summary is empty. |
| `minHeight` | `number` | `200` | Minimum editor height in pixels. Applied to both the wrapper and textarea. |
| `disabled` | `boolean` | `false` | Disables editing when true. |
| `className` | `string` | `''` | Additional class name applied to the outer container. |

### Exported Symbols

The module exports:

- `EntitySummaryEditorProps`, the TypeScript props interface.
- `EntitySummaryEditor`, the named React component.
- `EntitySummaryEditor`, the default export.

## Rendering And State Behavior

### Controlled Value

The component defaults an omitted `summary` prop to an empty string, then passes that value directly to `Textarea`. It does not maintain an internal draft. The parent must implement `onSummaryChange` and normally update the `summary` prop in response.

```typescript
<EntitySummaryEditor
  summary={entity.summary}
  onSummaryChange={value => setEntity(current => ({ ...current, summary: value }))}
/>
```

The example shows the component contract only: persistence, validation, and state ownership remain with the parent.

### AI Metadata

The `isAIGenerated` flag is independent of the text value. When true, the editor adds the shared `AIGeneratedBadge`, which presents an AI Generated label and sparkle icon.

`summaryConfidence` is also independent of the text value. When it is a number, the editor passes it to `ConfidenceBadge` with labels, percentage text, and the small size variant enabled. The confidence component determines the visual confidence level and can render nothing for a value classified as having no confidence.

```mermaid
flowchart TD
    Start["Render editor"] --> Generated{"AI generated?"}
    Generated -->|"Yes"| ShowAI["Show AI Generated badge"]
    Generated -->|"No"| Confidence["Check confidence"]
    ShowAI --> Confidence
    Confidence -->|"Number supplied"| ShowConfidence["Render confidence badge"]
    Confidence -->|"Undefined or null"| Field["Render summary field"]
    ShowConfidence --> Field
```

### Disabled State

When `disabled` is true, the value remains visible but the textarea cannot be edited. The component does not change the label, helper text, badges, or container styling based on disabled state.

### Sizing And Styling

`minHeight` is converted to a pixel value and applied inline to the outer editor frame and textarea. The textarea is configured to fill the available width, avoid manual resizing, and use a line height of `1.6`.

The outer frame uses shared design tokens and utility classes for the border, card background, typography, padding, focus treatment, and placeholder color. Consumers can add layout-specific styling through `className` on the outer container.

## Interaction And Process Flow

The normal editing process is intentionally small:

```mermaid
flowchart TD
    Mount["Mount with entity summary"] --> Header["Render label and metadata"]
    Header --> Input["Render controlled textarea"]
    Input --> Edit["User enters or removes text"]
    Edit --> Notify["Call onSummaryChange with full text"]
    Notify --> ParentState["Parent updates entity state"]
    ParentState --> Input
```

There is no submit action inside the component. If the entity requires saving, the surrounding form should provide the save control and decide whether to save on every callback, on blur, or on explicit submission.

## Integration Guidance

### Basic Integration

Provide a stable string value and a callback that updates the parent state.

```tsx
<EntitySummaryEditor
  summary={summary}
  onSummaryChange={setSummary}
/>
```

### AI-Enriched Integration

When a backend or enrichment workflow supplies provenance and confidence, pass those values separately from the summary text.

```tsx
<EntitySummaryEditor
  summary={summary}
  onSummaryChange={setSummary}
  isAIGenerated={summarySource === 'ai'}
  summaryConfidence={summaryConfidence}
  helperText="Review the generated summary before publishing."
/>
```

The component displays these values; it does not infer whether text was generated or calculate a confidence score.

### Read-Only Review State

Use `disabled` when the same editor layout should remain visible during a review or while an enclosing workflow prevents editing.

```tsx
<EntitySummaryEditor
  summary={summary}
  onSummaryChange={setSummary}
  disabled={isSaving || !canEdit}
/>
```

The parent should still provide a callback because it is a required prop, even when editing is disabled.

## Dependencies And Responsibilities

| Dependency | Role In This Module |
| --- | --- |
| `AIGeneratedBadge` | Visual indication that the summary originated from AI. |
| `Label` | Accessible field label associated with the summary textarea. |
| `Textarea` | Shared text input used as the controlled editing surface. |
| `ConfidenceBadge` | Visual confidence level and percentage presentation. |
| React client component runtime | Allows interactive input handling in the browser. |

The module does not directly depend on GraphQL, NATS, storage, routing, or a persistence client. Those concerns belong to the consuming feature or its data layer.

## Accessibility Considerations

- The label is associated with the textarea through `htmlFor="entity-summary"` and `id="entity-summary"`.
- The native textarea disabled state is used rather than simulating disabled behavior with styling alone.
- Helper text is presented as explanatory content near the field, but the component does not assign it an explicit description identifier.
- If multiple editors are rendered together, the fixed `entity-summary` identifier may require a surrounding integration strategy to preserve unique form control identifiers.
- The editor does not impose a character limit or validation message. Parents should expose those requirements through surrounding form UI.

## Error Handling And Validation

The component performs no validation and emits no errors. It accepts any string delivered through the `summary` prop and forwards any textarea string from the change event to `onSummaryChange`.

Consumers should handle concerns such as:

- Required or minimum summary length.
- Markdown syntax or sanitization.
- Maximum payload size.
- Persistence failures and retry behavior.
- Confidence score validation before passing a value.
- Unsaved-change detection.

## Testing Guidance

Tests for consumers and maintainers should verify the observable contract rather than implementation details:

1. An omitted summary renders an empty editing value.
2. Typing invokes `onSummaryChange` with the updated string.
3. Custom label, helper text, placeholder, and minimum height are applied.
4. The AI Generated badge appears only when `isAIGenerated` is true.
5. The confidence badge is omitted for undefined and null confidence values.
6. The disabled prop prevents user editing.
7. The supplied class name is applied to the outer container.
8. The label and textarea retain their expected association.

Because persistence and enrichment are external responsibilities, integration tests should separately verify the parent callback, save lifecycle, and provenance mapping.

## Maintenance Notes

When changing this module, preserve the separation between display behavior and entity persistence. Changes to shared badges or form controls may affect every feature that consumes the OpenFrame Frontend Core package, so compatibility should be evaluated at the library boundary.

The source implementation is maintained in the OpenFrame OSS Library rather than in this application repository. For implementation-level changes, consult the [versioned source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/entity-summary-editor.tsx) and update the consuming package version through the normal dependency workflow.

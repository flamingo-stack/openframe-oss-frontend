# Confidence Helpers

The Confidence Helpers module provides shared presentation utilities for AI enrichment scores. It converts an optional numeric confidence score into a semantic level, a human-readable label, and Tailwind CSS classes for borders, text, and subtle backgrounds.

The module is supplied by the [OpenFrame OSS Library confidence helpers source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/confidence-helpers.ts) and consumed by this repository through the `@flamingo-stack/openframe-frontend-core` dependency.

## Purpose and Scope

Confidence Helpers centralizes the visual treatment of AI-generated or AI-enriched results. Consumers can use the same score thresholds and color vocabulary without duplicating conditional logic in components.

The module has three related responsibilities:

- Classify a score as `high`, `medium`, `low`, or `none`.
- Provide display text such as `High`, `Medium`, `Low`, or `Unknown`.
- Provide Tailwind classes for combined color, border color, text color, or subtle background color.

It does not calculate confidence, validate a model response, clamp scores to a range, or render a UI component.

## Architecture Overview

Confidence Helpers is a small, dependency-free utility layer. A caller supplies an optional score, and the module independently derives the semantic and visual representations needed by a badge, card, label, or other presentation surface.

```mermaid
flowchart LR
    AiResult["AI Enrichment Result"] --> ConfidenceScore["Optional Confidence Score"]
    ConfidenceScore --> Level["getConfidenceLevel"]
    ConfidenceScore --> Label["getConfidenceLabel"]
    ConfidenceScore --> Combined["getConfidenceColorClass"]
    ConfidenceScore --> Border["getConfidenceBorderClass"]
    ConfidenceScore --> Text["getConfidenceTextClass"]
    ConfidenceScore --> Background["getConfidenceBgClass"]
    Level --> Presentation["Confidence Presentation"]
    Label --> Presentation
    Combined --> Presentation
    Border --> Presentation
    Text --> Presentation
    Background --> Presentation
```

## Module Location and Ownership

| Item | Value |
| --- | --- |
| Source artifact | `@flamingo-stack/openframe-frontend-core` |
| Source file | `openframe-frontend-core/src/utils/confidence-helpers.ts` |
| Consuming application | OpenFrame OSS Frontend web application |
| Input domain | Optional confidence score, normally `0` through `100` |
| Output domain | Semantic level, display label, or Tailwind class string |
| Runtime side effects | None |

The repository ecosystem records the frontend-core package at the pinned preview version `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`. The implementation itself belongs to the OpenFrame OSS Library rather than this application repository.

## Confidence Categories

All six helpers use the same threshold model. Scores are evaluated from highest threshold to lowest threshold.

| Input | Level | Label | Color family | Meaning |
| --- | --- | --- | --- | --- |
| Missing or absent | `none` | `Unknown` | No class | No confidence value is available |
| `80` or higher | `high` | `High` | Green | Strong confidence |
| `50` through `79` | `medium` | `Medium` | Yellow | Intermediate confidence |
| Below `50` | `low` | `Low` | Red | Weak confidence |

The boundaries are inclusive at `80` and `50`:

```text
80 -> high, High, green
50 -> medium, Medium, yellow
49 -> low, Low, red
0  -> low, Low, red
```

## Public Functions

### getConfidenceLevel

`getConfidenceLevel(confidence?: number): 'high' | 'medium' | 'low' | 'none'`

Returns the semantic category for the supplied score.

- Returns `none` when the argument is absent or does not provide a value under the module's missing-value check.
- Returns `high` for scores greater than or equal to `80`.
- Returns `medium` for scores greater than or equal to `50` and below `80`.
- Returns `low` for scores below `50`.

This is the best choice when a consumer needs to select its own presentation or behavior rather than use the provided Tailwind classes.

### getConfidenceLabel

`getConfidenceLabel(confidence?: number): string`

Returns the user-facing label corresponding to the same categories:

- `Unknown` for a missing score
- `High` for a score of at least `80`
- `Medium` for a score from `50` through `79`
- `Low` for a score below `50`

The function intentionally returns display text rather than a localization key. Consumers that require localization should map the semantic level themselves or provide a localized wrapper.

### getConfidenceColorClass

`getConfidenceColorClass(confidence?: number): string`

Returns a combined border and text class:

| Category | Result |
| --- | --- |
| Missing | Empty string |
| High | `border-green-500 text-green-500` |
| Medium | `border-yellow-500 text-yellow-500` |
| Low | `border-red-500 text-red-500` |

This helper is convenient for an outlined badge or chip that uses the same color for its border and text.

### getConfidenceBorderClass

`getConfidenceBorderClass(confidence?: number): string`

Returns only the border color class. It produces an empty string for a missing score, then returns `border-green-500`, `border-yellow-500`, or `border-red-500` according to the confidence category.

### getConfidenceTextClass

`getConfidenceTextClass(confidence?: number): string`

Returns only the text color class. It produces an empty string for a missing score, then returns `text-green-500`, `text-yellow-500`, or `text-red-500` according to the confidence category.

### getConfidenceBgClass

`getConfidenceBgClass(confidence?: number): string`

Returns a subtle background class. It produces an empty string for a missing score, then returns one of the following:

- `bg-green-500/10` for high confidence
- `bg-yellow-500/10` for medium confidence
- `bg-red-500/10` for low confidence

The opacity suffix keeps the background less prominent than the border or text treatment.

## Classification and Presentation Flow

The helpers do not call one another. Each function repeats the same threshold checks so it can return its specific output type. As a result, consumers can choose one representation without depending on an intermediate object.

```mermaid
flowchart TD
    Start["Receive Optional Score"] --> Present["Does the Score Provide a Value?"]
    Present -->|"No"| Missing["Return none, Unknown, or Empty Class"]
    Present -->|"Yes"| HighCheck["Is Score at Least 80?"]
    HighCheck -->|"Yes"| High["Use High and Green"]
    HighCheck -->|"No"| MediumCheck["Is Score at Least 50?"]
    MediumCheck -->|"Yes"| Medium["Use Medium and Yellow"]
    MediumCheck -->|"No"| Low["Use Low and Red"]
```

## Usage Pattern

A component can combine the semantic label with a selected class helper. The following example shows a representative usage pattern; it is not a source file from this repository.

```typescript
import {
  getConfidenceBgClass,
  getConfidenceLabel,
  getConfidenceTextClass,
} from '@flamingo-stack/openframe-frontend-core/utils/confidence-helpers'

const confidence = enrichment.confidence
const label = getConfidenceLabel(confidence)
const textClass = getConfidenceTextClass(confidence)
const backgroundClass = getConfidenceBgClass(confidence)
```

For a compact outlined treatment, use `getConfidenceColorClass` instead of combining the border and text helpers manually:

```typescript
import {
  getConfidenceColorClass,
  getConfidenceLabel,
} from '@flamingo-stack/openframe-frontend-core/utils/confidence-helpers'

const className = getConfidenceColorClass(confidence)
const label = getConfidenceLabel(confidence)
```

## Input Semantics and Edge Cases

### Missing Values

Every helper accepts an optional number. When no usable value is supplied, the functions return the neutral result for their output type:

- `getConfidenceLevel` returns `none`.
- `getConfidenceLabel` returns `Unknown`.
- All class helpers return an empty string.

This allows a caller to render a neutral or unstyled state without adding a separate guard around every helper call.

### Zero Is a Real Score

The implementation explicitly preserves `0` as a value. A score of `0` is therefore classified as `low`, labeled `Low`, and rendered with the red classes rather than being treated as missing.

### Boundary Values

The implementation does not round scores. Decimal values are compared directly against the thresholds. For example, `79.9` is medium and `49.9` is low.

### Values Outside the Documented Range

The API documentation describes confidence as a `0` to `100` score, but the helpers do not clamp or reject out-of-range values:

- Negative numbers are classified as `low`.
- Values above `100` are classified as `high`.

Callers that receive untrusted or model-generated values should validate or normalize them before presentation if strict range handling is required.

### Non-finite Values

The parameter is typed as `number`, and the module does not perform explicit numeric validation. Consumers should normalize malformed external data before passing it to the helpers. In particular, values that behave as absent under the implementation's initial check can produce the neutral result, while other non-standard numeric values may fall through to the low category.

## Component Interaction Guidance

Confidence Helpers is presentation-oriented and should remain downstream of data acquisition and AI processing.

```mermaid
sequenceDiagram
    participant Source as "AI Enrichment Source"
    participant Container as "Feature Container"
    participant Helper as "Confidence Helpers"
    participant View as "Confidence View"
    Source-->>Container: "Return enrichment and optional score"
    Container->>Helper: "Pass confidence score"
    Helper-->>Container: "Return level, label, or class"
    Container->>View: "Provide presentation values"
    View-->>Container: "Render confidence state"
```

Recommended responsibilities are:

1. The data or service layer obtains the confidence score.
2. The feature container decides which representation is needed.
3. Confidence Helpers maps the score to stable semantic and visual values.
4. The view renders the returned label and classes.

The helpers should not be used as a substitute for model-quality evaluation, authorization, or a decision to accept an AI result automatically. They describe confidence visually; they do not establish correctness.

## Styling Contract

The class helpers return Tailwind utility class strings using the green, yellow, and red color families. They do not include layout, spacing, typography, shape, hover, focus, or dark-mode classes. The consuming component remains responsible for composing the returned classes with its own base styles.

Because the missing state returns an empty string, the caller should supply any neutral-state styling separately when an absent score must remain visibly distinct from an unstyled element.

## Testing Considerations

Tests for consumers or future changes should cover the shared threshold matrix rather than only a single representative score:

| Case | Expected level | Expected label | Expected color family |
| --- | --- | --- | --- |
| Missing value | `none` | `Unknown` | None |
| `0` | `low` | `Low` | Red |
| `49.9` | `low` | `Low` | Red |
| `50` | `medium` | `Medium` | Yellow |
| `79.9` | `medium` | `Medium` | Yellow |
| `80` | `high` | `High` | Green |
| `100` | `high` | `High` | Green |
| Negative value | `low` | `Low` | Red |
| Value above `100` | `high` | `High` | Green |

The combined color helper should also be checked independently from the single-purpose border, text, and background helpers because each function is a separate public API.

## Maintenance Notes

- Keep the threshold values synchronized across all six functions.
- Preserve the special handling of `0`; it represents the lowest confidence, not an absent score.
- Treat changes to labels as a user-interface change because callers may display them directly.
- Treat changes to Tailwind class names as a styling contract change for every consumer.
- If confidence becomes localized, prefer adding a localization-aware layer rather than silently changing the existing English labels.
- If the input contract changes from `0` through `100`, update both the documentation and validation at the data boundary.

## Source Reference

The implementation documented here is maintained in the OpenFrame OSS Library:

- [confidence-helpers.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/confidence-helpers.ts)

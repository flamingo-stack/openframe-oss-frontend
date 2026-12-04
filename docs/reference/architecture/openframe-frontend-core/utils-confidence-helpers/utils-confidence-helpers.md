# Utils Confidence Helpers

The Utils Confidence Helpers module provides the shared presentation logic for AI confidence scores in OpenFrame. It converts an optional numeric score into a semantic level, a human-readable label, and Tailwind CSS classes for borders, text, and subtle backgrounds.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend applications. It is not implemented locally in this repository.

## Module Overview

The module has six pure functions and no state, network access, browser APIs, or configuration. Every function accepts the same optional confidence score and applies the same three score bands:

- **High**: `80` or greater
- **Medium**: `50` through `79.999...`
- **Low**: less than `50`
- **None**: no usable score was supplied

Scores are interpreted as values on a nominal `0`–`100` scale. The helpers do not clamp values, round values, or validate that a score is within that range.

## Architecture Overview

The module sits at the boundary between AI result data and UI presentation. AI enrichment or other application code supplies an optional score, while consuming components select the helper output appropriate for a badge, label, or styled container.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend"] --> Core["openframe-frontend-core package"]
    Core --> Helpers["Utils Confidence Helpers"]
    Helpers --> Level["Confidence Level"]
    Helpers --> Label["Human-Readable Label"]
    Helpers --> Classes["Tailwind CSS Classes"]
    Level --> UI["AI Enrichment UI"]
    Label --> UI
    Classes --> UI
```

The module is part of the upstream library artifact consumed by this repository:

- Package: `@flamingo-stack/openframe-frontend-core`
- Consumed version: `0.0.977` preview artifact
- Source file: [confidence-helpers.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/confidence-helpers.ts)

## Score Classification

All helpers share equivalent threshold behavior. The classification process first checks whether a score is present. A score of `0` is deliberately treated as present, then falls into the low category. Present scores at or above `80` are high; remaining scores at or above `50` are medium; all other present scores are low.

```mermaid
flowchart TD
    Start["Optional confidence score"] --> Present{"Score is present?"}
    Present -->|"No"| None["None or Unknown output"]
    Present -->|"Yes"| High{"Score is at least 80?"}
    High -->|"Yes"| HighResult["High, green styling"]
    High -->|"No"| Medium{"Score is at least 50?"}
    Medium -->|"Yes"| MediumResult["Medium, yellow styling"]
    Medium -->|"No"| LowResult["Low, red styling"]
```

### Boundary Behavior

| Input | Level | Label | Color treatment |
| --- | --- | --- | --- |
| `undefined` | `none` | `Unknown` | Empty string |
| Omitted argument | `none` | `Unknown` | Empty string |
| `0` | `low` | `Low` | Red |
| `49.99` | `low` | `Low` | Red |
| `50` | `medium` | `Medium` | Yellow |
| `79.99` | `medium` | `Medium` | Yellow |
| `80` | `high` | `High` | Green |
| `100` | `high` | `High` | Green |
| Negative number | `low` | `Low` | Red |
| Number above `100` | `high` | `High` | Green |

The presence check also treats runtime `NaN` as absent. TypeScript callers should provide numbers or omit the optional argument; runtime values outside that contract are not normalized.

## Public Functions

### `getConfidenceLevel`

Returns the semantic category as the union `'high' | 'medium' | 'low' | 'none'`.

```typescript
getConfidenceLevel(confidence?: number): 'high' | 'medium' | 'low' | 'none'
```

Use this function when application logic needs a stable category rather than a CSS class or display string. It is the canonical representation of the score bands used by the other helpers.

### `getConfidenceLabel`

Returns the display text for a confidence score.

```typescript
getConfidenceLabel(confidence?: number): string
```

It returns `High`, `Medium`, or `Low` for present scores, and `Unknown` when no score is available. The function is intended for user-facing text such as a badge label or accessible description.

### `getConfidenceColorClass`

Returns both border and text color classes.

```typescript
getConfidenceColorClass(confidence?: number): string
```

| Level | Return value |
| --- | --- |
| High | `border-green-500 text-green-500` |
| Medium | `border-yellow-500 text-yellow-500` |
| Low | `border-red-500 text-red-500` |
| None | Empty string |

### `getConfidenceBorderClass`

Returns only the border color class.

```typescript
getConfidenceBorderClass(confidence?: number): string
```

It returns `border-green-500`, `border-yellow-500`, or `border-red-500` for high, medium, and low scores respectively. Missing scores return an empty string so callers can omit confidence-specific styling.

### `getConfidenceTextClass`

Returns only the text color class.

```typescript
getConfidenceTextClass(confidence?: number): string
```

It returns `text-green-500`, `text-yellow-500`, or `text-red-500` for high, medium, and low scores respectively. Missing scores return an empty string.

### `getConfidenceBgClass`

Returns a subtle background color class.

```typescript
getConfidenceBgClass(confidence?: number): string
```

| Level | Return value |
| --- | --- |
| High | `bg-green-500/10` |
| Medium | `bg-yellow-500/10` |
| Low | `bg-red-500/10` |
| None | Empty string |

The opacity suffix keeps the background treatment subdued while preserving the same green, yellow, and red semantic mapping.

## Component Interaction

A typical confidence presentation combines the semantic label with one or more independent class helpers. The class helpers intentionally provide different granularity so a component does not need to parse or split a combined class string.

```mermaid
sequenceDiagram
    participant Result as AI Result
    participant View as Confidence View
    participant Helper as Confidence Helpers
    participant Browser as Rendered UI
    Result->>View: Optional score
    View->>Helper: getConfidenceLevel(score)
    Helper-->>View: Semantic level
    View->>Helper: getConfidenceLabel(score)
    Helper-->>View: Display label
    View->>Helper: getConfidenceBgClass(score)
    Helper-->>View: Background class
    View->>Helper: getConfidenceTextClass(score)
    Helper-->>View: Text class
    View->>Browser: Render label and classes
```

## Data Flow And Invariants

The helpers are deterministic and side-effect free. The same input always produces the same output, which makes them suitable for render-time derivation and unit testing.

```mermaid
flowchart LR
    Input["confidence?: number"] --> Classify["Apply presence and threshold rules"]
    Classify --> Semantic["high, medium, low, or none"]
    Semantic --> LevelOut["getConfidenceLevel"]
    Semantic --> LabelOut["getConfidenceLabel"]
    Semantic --> BorderOut["getConfidenceBorderClass"]
    Semantic --> TextOut["getConfidenceTextClass"]
    Semantic --> BackgroundOut["getConfidenceBgClass"]
    Semantic --> CombinedOut["getConfidenceColorClass"]
```

Important invariants are:

1. A missing score never receives a misleading color; class helpers return an empty string.
2. A score of `0` is not treated as missing. It is classified as low.
3. The threshold comparisons are inclusive at `50` and `80`.
4. The combined color helper is equivalent to composing the border and text helpers for a present score.
5. The helpers return class names only. They do not apply classes, render markup, or choose a UI component.

## Usage Guidance

### Choose The Smallest Helper

Use the narrowest function that matches the component's needs:

- Use `getConfidenceLevel` for branching, analytics labels, or test assertions.
- Use `getConfidenceLabel` for visible text and accessible descriptions.
- Use `getConfidenceColorClass` for a badge that owns both its border and text color.
- Use `getConfidenceBorderClass` or `getConfidenceTextClass` when the other visual dimension is controlled separately.
- Use `getConfidenceBgClass` for a tinted surface or row background.

### Preserve Unknown State

Do not convert an absent score to `0` before calling the helpers. Doing so changes `Unknown` into `Low` and adds red styling. Pass the optional value through unchanged when the upstream AI operation has not returned a confidence score.

### Keep Score Interpretation Centralized

Avoid duplicating `80` and `50` comparisons in UI components. Calling these helpers keeps labels, levels, and styling aligned when confidence presentation is updated.

### Treat Styling As Presentation Only

The color mapping communicates confidence to users; it is not a validation result or an authorization decision. Application behavior should not grant or deny an operation solely because a CSS class is green, yellow, or red.

## Testing Considerations

Tests for consumers or for the upstream module should cover the shared boundaries and missing-value behavior:

- Omitted or `undefined` input returns `none`, `Unknown`, and empty class strings.
- `0` returns low-level outputs and red classes.
- `49` and `50` verify the low-to-medium boundary.
- `79` and `80` verify the medium-to-high boundary.
- `100`, values above `100`, and negative values document the absence of clamping.
- All helpers agree on the same category for a given input.

A useful consistency assertion is that a present score's combined color class contains the border and text classes returned by the two specialized helpers. This verifies the public presentation contract without coupling tests to a component implementation.

## Operational Characteristics

| Characteristic | Behavior |
| --- | --- |
| State | None |
| Side effects | None |
| I/O | None |
| Configuration | None |
| Network calls | None |
| Browser dependency | None |
| Complexity | Constant time per call |
| Mutation | None |
| Output | Category, label, or Tailwind class string |

## Source And Ownership

The source of truth for this module is the upstream OpenFrame frontend core library. Changes to thresholds, labels, or Tailwind classes must be made there and then consumed through the frontend-core package version used by this application.

See the verified implementation in [confidence-helpers.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/confidence-helpers.ts).

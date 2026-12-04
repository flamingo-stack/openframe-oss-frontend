# Yes No Display

The Yes No Display module provides a small, reusable presentation component and a normalization helper for feature-style values. It converts boolean or loosely formatted source values into a consistent visual result: a positive state with a check-circle icon, or a negative state with an X-circle icon.

The module is supplied to this application through the `@flamingo-stack/openframe-frontend-core` artifact. Its implementation is maintained in the [Yes No Display source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/yes-no-display.tsx).

## Purpose and Scope

Yes No Display separates two concerns:

- `YesNoDisplay` renders an already-resolved boolean value.
- `evaluateFeatureValue` converts nullable, string-like feature data into a boolean before rendering.

This keeps display code consistent across feature tables, detail views, and other interfaces that need to show whether a capability is present. The module does not fetch data, mutate state, perform navigation, or define a route. It is a presentation and value-normalization boundary.

## Architecture Overview

```mermaid
flowchart TD
    Source["Feature source value"] --> Evaluator["evaluateFeatureValue"]
    Evaluator --> Boolean["Normalized boolean"]
    Boolean --> Display["YesNoDisplay"]
    Display --> Positive["Positive state"]
    Display --> Negative["Negative state"]
    Positive --> Check["Check-circle icon and positive text"]
    Negative --> Cross["X-circle icon and secondary text"]
    Custom["Optional custom text"] --> Display
```

The normal path is deliberately one-directional: a caller supplies a raw value and data type, the evaluator resolves it, and the display component maps the result to the appropriate visual branch. Callers may bypass the evaluator when they already have a reliable boolean.

## Module Components

| Component | Responsibility | Input | Output |
| --- | --- | --- | --- |
| `YesNoDisplay` | Presents a boolean or custom positive state | `value`, optional labels, optional custom text, optional class name | A styled inline visual group |
| `evaluateFeatureValue` | Normalizes common empty, boolean, text, and numeric representations | Nullable string-like value and a data type | `true` or `false` |

The component and helper are exported from the same module file, so consumers can use the smallest appropriate part of the behavior.

## `YesNoDisplay`

### Rendering Contract

`YesNoDisplay` accepts the following properties:

| Property | Type | Default | Behavior |
| --- | --- | --- | --- |
| `value` | `boolean` | Required | Selects the standard Yes or No branch. |
| `yesText` | `string` | `Yes` | Text shown for a truthy value when custom text is not supplied. |
| `noText` | `string` | `No` | Text shown for a falsy value when custom text is not supplied. |
| `customText` | `string` | Not set | Replaces the standard Yes or No text and always uses the positive check-circle presentation when non-empty. |
| `className` | `string` | Empty string | Appended to the component's layout classes. |

The rendered wrapper always uses a flex layout with centered items and a gap. Text uses the `text-h6` style. Positive text uses the primary text color, while negative text uses the secondary text color.

### Rendering Precedence

`customText` has precedence over `value`. When it contains a truthy string, the component renders:

- A check-circle icon.
- The custom string.
- Primary text styling.

When `customText` is absent or an empty string, the component evaluates `value`:

- `true` renders the check-circle icon and `yesText`.
- `false` renders the X-circle icon and `noText`.

```mermaid
flowchart TD
    Start["Receive display props"] --> CustomCheck{{"Custom text present?"}}
    CustomCheck -->|"Yes"| CustomBranch["Render custom text with check icon"]
    CustomCheck -->|"No"| ValueCheck{{"Value is true?"}}
    ValueCheck -->|"Yes"| YesBranch["Render yesText with check icon"]
    ValueCheck -->|"No"| NoBranch["Render noText with X icon"]
```

### Styling and Icons

The component applies the following presentation details directly:

- Wrapper classes: `flex items-center gap-2`, followed by the caller-provided `className`.
- Icon size: `h-6 w-6` for both branches.
- Positive text: `text-ods-text-primary text-h6`.
- Negative text: `text-ods-text-secondary text-h6`.
- Positive icon: the imported check-circle icon.
- Negative icon: the imported X-circle icon.

Because `className` is appended rather than merged through a class utility, callers should provide compatible utility classes and account for the base layout classes remaining present.

## `evaluateFeatureValue`

### Signature and Inputs

```typescript
function evaluateFeatureValue(
  value: string | null | undefined,
  dataType: 'boolean' | 'text' | 'number',
): boolean
```

The helper first normalizes the value by converting it to a string, lowercasing it, and trimming surrounding whitespace. It then applies rules based on `dataType`.

### Shared Empty-Value Rules

The following inputs always resolve to `false` before data-type-specific handling:

- `null`
- `undefined`
- The empty string
- `null` after normalization
- `n/a`
- `none`
- `-`

This behavior prevents missing, placeholder, and explicitly unavailable values from being treated as enabled features.

### Boolean Data Type

For `dataType: 'boolean'`, the following normalized values resolve to `true`:

- `true`
- `1`
- `yes`
- `✓`
- `✅`

All other non-empty values resolve to `false`. In particular, values such as `false`, `0`, and arbitrary text do not become positive merely because they are non-empty.

### Text Data Type

For `dataType: 'text'`, the helper uses a more permissive convention:

- `✅` and `✓` resolve to `true`.
- `❌` and `✗` resolve to `false`.
- `no`, `false`, and `0` resolve to `false`.
- Any other non-empty text resolves to `true`.

This treats descriptive feature text as evidence of a positive value unless the text is an explicit negative marker.

### Number Data Type

For `dataType: 'number'`, the helper parses the normalized string with `parseFloat` and returns `true` only when the result is a valid number greater than zero.

Therefore:

- Positive numbers resolve to `true`.
- Zero resolves to `false`.
- Negative numbers resolve to `false`.
- Non-numeric strings resolve to `false`.

The use of `parseFloat` means numeric prefixes can be accepted when JavaScript can parse them as a valid leading number. Callers that require strict numeric validation should validate upstream before calling this helper.

### Evaluation Flow

```mermaid
flowchart TD
    Input["Raw value and data type"] --> Empty{{"Null, undefined, empty, or placeholder?"}}
    Empty -->|"Yes"| FalseResult["Return false"]
    Empty -->|"No"| TypeCheck{{"Data type"}}
    TypeCheck -->|"boolean"| BooleanRules["Match true, 1, yes, or check symbols"]
    TypeCheck -->|"text"| TextRules["Accept non-empty text except explicit negatives"]
    TypeCheck -->|"number"| NumberRules["Parse and require a value greater than zero"]
    BooleanRules --> Result["Return boolean result"]
    TextRules --> Result
    NumberRules --> Result
```

## End-to-End Data Flow

A typical consumer flow has three stages:

1. Obtain a feature value from an API response, table row, configuration record, or other data source.
2. Call `evaluateFeatureValue` with the value and its declared data type.
3. Pass the resulting boolean to `YesNoDisplay`, optionally supplying domain-specific labels.

```mermaid
sequenceDiagram
    participant Consumer as Consumer view
    participant Evaluate as Value evaluator
    participant Display as Yes No Display
    participant Icons as Icon primitives
    Consumer->>Evaluate: Pass raw value and data type
    Evaluate-->>Consumer: Return normalized boolean
    Consumer->>Display: Pass boolean and optional labels
    Display->>Icons: Select check or X icon
    Icons-->>Display: Provide icon presentation
    Display-->>Consumer: Render aligned state display
```

The display step is synchronous and has no external side effects. The evaluator also has no external dependencies or asynchronous behavior.

## Usage Patterns

### Boolean Data Already Available

Use the component directly when the caller already owns a boolean value:

```tsx
<YesNoDisplay value={feature.enabled} />
```

### Domain-Specific Labels

Use `yesText` and `noText` when the interface needs labels other than the defaults:

```tsx
<YesNoDisplay
  value={policy.isEnabled}
  yesText="Enabled"
  noText="Disabled"
/>
```

### Raw Feature Values

Normalize an API or imported value before rendering it:

```tsx
const enabled = evaluateFeatureValue(feature.value, feature.dataType);

return <YesNoDisplay value={enabled} />;
```

### Custom Positive Copy

Use `customText` when the UI needs a positive label that is not a standard Yes or No response:

```tsx
<YesNoDisplay value={true} customText="Supported by this plan" />
```

When `customText` is present, its content is displayed as a positive state regardless of the supplied `value`.

## Behavioral Examples

| Input | Data type | Result | Rationale |
| --- | --- | --- | --- |
| `true` | `boolean` | `true` | Explicit boolean marker. |
| `" YES "` | `boolean` | `true` | Trimmed and lowercased before matching. |
| `"false"` | `boolean` | `false` | Not one of the accepted positive markers. |
| `"Available"` | `text` | `true` | Non-empty text is positive unless explicitly negative. |
| `"N/A"` | `text` | `false` | Shared placeholder rule. |
| `"❌"` | `text` | `false` | Explicit negative text symbol. |
| `"2"` | `number` | `true` | Parsed number is greater than zero. |
| `"0"` | `number` | `false` | Zero is not positive. |
| `"-3"` | `number` | `false` | Negative numbers are not positive. |
| `undefined` | `number` | `false` | Missing values are false. |

## Integration Considerations

### Data-Type Selection

The `dataType` argument controls the meaning of the same source string. For example, arbitrary text is positive under the text rules but negative under the boolean rules. Consumers should select the type that matches the source contract rather than relying on the value's appearance.

### Missing and Placeholder Values

The helper intentionally collapses several representations of unavailable data into `false`. If an interface must distinguish “No” from “Unknown” or “Not Applicable,” that distinction must be modeled before calling the helper; `YesNoDisplay` itself only renders positive and negative states.

### Custom Text Semantics

`customText` is a presentation override, not a second evaluation path. A non-empty custom string always uses the positive icon and primary text styling. Do not use it when the value may be negative unless that behavior is intentional.

### Accessibility and Semantics

The component presents an icon and text in a layout wrapper. The source implementation does not add a separate accessible label, ARIA attribute, tooltip, or interactive behavior. Consumers embedding the component in a context where the icon or state needs additional semantics should provide that context at the surrounding UI layer.

### Styling Compatibility

The component depends on the application's existing utility classes and icon primitives, including the ODS text color tokens and heading text style. Consumers should preserve those design-system assumptions when overriding `className`.

## Testing Guidance

Tests for this module should cover both the normalization matrix and the rendering precedence:

- Verify every shared empty or placeholder value returns `false`.
- Verify all accepted positive boolean markers.
- Verify explicit negative text markers and arbitrary positive text.
- Verify positive, zero, negative, and invalid numeric values.
- Verify default Yes and No labels.
- Verify custom labels in both standard branches.
- Verify non-empty `customText` takes precedence over `value`.
- Verify an empty custom string falls back to the standard Yes or No branch.
- Verify positive and negative branches use their respective icons and text color classes.

## Maintenance Notes

Changes to accepted value markers affect every consumer that uses `evaluateFeatureValue`, so additions or removals should be treated as a shared data-contract change. Changes to icon choice, text color tokens, or layout classes affect the visual language of every `YesNoDisplay` instance. Keep normalization policy in the helper and visual policy in the component so those concerns remain independently reviewable.

## Summary

Yes No Display is a focused frontend-core module with two responsibilities: normalize common feature-value representations and render the resulting state consistently. Its evaluator is deterministic and side-effect free, while its display component provides configurable labels, a custom positive presentation, and design-system-aligned icon and text styling.

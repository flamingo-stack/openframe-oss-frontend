# Json Detail List Ui

The Json Detail List Ui module provides a schema-independent React renderer for machine-generated payloads. It turns objects, arrays, scalar values, and JSON strings into readable key/value content without requiring a predefined data model. The component is intended for evidence blobs, audit payloads, webhook bodies, and other detail views where field names and value shapes may vary at runtime.

The implementation is supplied by the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core`. The canonical source is [`json-detail-list.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/json-detail-list.tsx).

## Purpose And Scope

Json Detail List Ui standardizes the presentation of arbitrary JSON-like data in an application detail surface. It is designed to:

- Accept an unknown value rather than requiring a specific interface.
- Parse JSON supplied as a string when possible.
- Render object properties as a definition list with human-readable labels.
- Render nested objects recursively with indentation and a visual border.
- Convert ISO-like timestamps into relative-time labels while preserving the original timestamp in a tooltip.
- Keep arrays of strings or numbers compact by joining their values.
- Preserve more complex arrays and deeply nested values through recursive or raw JSON rendering.
- Display malformed JSON strings as readable prose instead of failing or showing an empty state.

The module is a presentation component. It does not fetch data, validate a schema, mutate the input, or provide editing controls.

## Architecture Overview

Json Detail List Ui has one public component, one public props interface, and a small set of internal rendering helpers. The component delegates individual values to `Value`, while `Value` delegates nested objects back to `JsonDetailList`.

```mermaid
flowchart TD
    Caller["Application Detail View"] --> JsonDetailList["JsonDetailList"]
    JsonDetailList --> Parse["Parse JSON String When Needed"]
    Parse --> ShapeDecision{{"Object Value?"}}
    ShapeDecision -->|"Yes"| DefinitionList["Definition List"]
    ShapeDecision -->|"No"| Value["Value Renderer"]
    DefinitionList --> HumanizeKey["Humanize Property Key"]
    DefinitionList --> Value
    Value --> Scalar["Scalar Rendering"]
    Value --> Array["Array Rendering"]
    Value --> NestedObject["Nested JsonDetailList"]
    Value --> RawFallback["Raw JSON Fallback"]
    Scalar --> DateUtils["formatRelativeTime"]
    JsonDetailList --> ClassNames["cn Class Composition"]
```

## Public API

### `JsonDetailList`

`JsonDetailList` is a client-side React component that accepts a single `data` value and an optional nesting `depth`.

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `data` | `unknown` | Required | An object, array, JSON string, scalar, or `null` value to render. |
| `depth` | `number` | `0` | Internal nesting level used to control indentation and recursion. Callers should normally omit it. |

The public props are defined by `JsonDetailListProps`. The `data` property deliberately remains `unknown` because the component is intended for payloads whose schema is not guaranteed.

### `Value`

`Value` is an internal recursive renderer. It receives an unknown value and a depth and selects a display strategy based on the runtime type. It is not exported as part of the module API.

## Rendering Pipeline

The component follows a predictable sequence from input normalization to output selection.

```mermaid
flowchart LR
    Input["Unknown Data"] --> StringCheck{{"String Input?"}}
    StringCheck -->|"Yes"| ParseAttempt["JSON.parse"]
    StringCheck -->|"No"| Normalized["Original Value"]
    ParseAttempt --> ParseResult{{"Parse Succeeds?"}}
    ParseResult -->|"Yes"| Normalized
    ParseResult -->|"No"| Prose["Original String as Prose"]
    Normalized --> ObjectCheck{{"Non-null Object and Not Array?"}}
    ObjectCheck -->|"Yes"| Entries["Object.entries"]
    ObjectCheck -->|"No"| ValueRenderer["Value Renderer"]
    Entries --> Labels["Humanized Keys"]
    Entries --> Values["Rendered Values"]
    Labels --> DetailList["Definition List Output"]
    Values --> DetailList
```

### Input Normalization

When `data` is a string, the component attempts `JSON.parse`:

- A valid JSON string is rendered according to its parsed value. For example, a JSON array is rendered as an array rather than as literal JSON source text.
- A malformed JSON string is treated as prose and rendered as-is in a paragraph with preserved whitespace.
- Non-string values bypass parsing and are rendered directly.

The parser catches failures locally, so malformed input does not throw from the component.

### Object Rendering

A non-null, non-array object is rendered as a definition list:

- Each enumerable property becomes a `dt` label and a corresponding `dd` value.
- Property names are passed through `humanizeKey`.
- The list uses vertical spacing between entries.
- Nested lists add a left border and padding to communicate hierarchy.

Objects are treated as records for display. The renderer does not assume a domain-specific property set or ordering beyond the order returned by `Object.entries`.

### Key Humanization

`humanizeKey` converts common machine-oriented names into readable labels:

1. Underscores and hyphens become spaces.
2. A lowercase-to-uppercase transition becomes a word boundary.
3. Leading and trailing whitespace is removed.
4. The first character is capitalized.

Examples include `created_at` becoming `Created at`, `device-id` becoming `Device id`, and `lastSeenAt` becoming `Last Seen At`.

## Value Rendering Rules

The `Value` helper handles values in the following order.

| Runtime value | Presentation |
| --- | --- |
| `null` or `undefined` | An em dash using secondary text styling. |
| String matching the ISO date prefix | Relative time from `formatRelativeTime`, with the original string in the element title. |
| Other string | Preserved text with whitespace wrapping. |
| Number or boolean | Stringified value using code-oriented text styling. |
| Array of strings or numbers | Values joined with `, `. |
| Other array | Each item rendered recursively on its own line. |
| Object with depth below three | A nested `JsonDetailList`. |
| Other object or deeply nested object | Pretty-printed JSON in a `pre` element. |

The ISO date check uses the prefix pattern `YYYY-MM-DDTHH:mm:ss`. It does not require a complete timezone suffix or perform full date validation before calling `formatRelativeTime`; the original value remains available through the title attribute for inspection.

## Nested Data And Depth Handling

Nested object rendering is intentionally bounded. When an object is encountered below the maximum supported recursive depth, the renderer creates another definition list and increments `depth`. Once the current depth is no longer below three, the value falls back to `JSON.stringify(value, null, 2)`.

This approach provides readable structure for ordinary payloads while limiting excessive nesting and reducing the risk of an unbounded recursive render for deeply nested data.

```mermaid
flowchart TD
    CurrentValue["Current Value"] --> IsObject{{"Object?"}}
    IsObject -->|"No"| StandardValue["Standard Value Rules"]
    IsObject -->|"Yes"| DepthCheck{{"Depth Less Than Three?"}}
    DepthCheck -->|"Yes"| NestedList["Nested Definition List"]
    DepthCheck -->|"No"| PrettyJson["Pretty JSON Fallback"]
    NestedList --> Increment["Increment Depth"]
    Increment --> CurrentValue
```

Arrays do not use the object-depth branch directly. Arrays of simple strings or numbers are compacted into a single line. Other arrays render each item through `Value`, allowing nested objects and arrays to follow the same rules.

## Component Interaction And Dependencies

The module has two direct utility dependencies from the OpenFrame frontend core library:

- `cn` composes the conditional class list for the definition list, including the nested border and padding classes.
- `formatRelativeTime` converts recognized timestamp strings into relative-time text.

The component also relies on React and the client-component boundary indicated by `'use client'`. It uses standard JSX elements rather than a separate design-system primitive, with OpenFrame design tokens expressed through class names such as `text-ods-text-primary`, `text-ods-text-secondary`, and `text-ods-border`.

```mermaid
flowchart LR
    JsonDetailList["JsonDetailList"] --> React["React Client Runtime"]
    JsonDetailList --> Cn["cn Utility"]
    JsonDetailList --> DateFormatter["formatRelativeTime"]
    JsonDetailList --> DesignTokens["OpenFrame ODS Utility Classes"]
```

## Output Structure And Styling

For object input, the root output is a `dl` element. Each property is wrapped in a `div` containing:

- A `dt` element for the humanized property name.
- A `dd` element for the corresponding rendered value.

For scalar, array, or null input, the component wraps the `Value` output in a `div` using the `text-h6` style. Malformed JSON prose uses a `p` element with preserved whitespace.

Nested object lists add `border-l`, `pl-[var(--spacing-system-sf)]`, and the relevant ODS border token. List spacing and array item spacing use ODS spacing variables, keeping the component aligned with the surrounding design system.

## Data Flow Examples

### Object Payload

Given an object such as:

```json
{
  "device_id": "abc-123",
  "last_seen": "2026-01-02T10:30:00Z",
  "healthy": true
}
```

The component produces a definition list with labels equivalent to `Device id`, `Last Seen`, and `Healthy`. The timestamp is shown as relative time, while the boolean is shown as `true` in code-oriented text.

### JSON String Payload

A string containing valid JSON is parsed before rendering:

```text
{"tags":["production","managed"],"retry_count":2}
```

The output treats `tags` as an array of simple values and displays it compactly as `production, managed`. It displays `retry_count` as a numeric value rather than exposing the original JSON string.

### Malformed JSON String

A string such as `Unable to decode response` is not treated as an error state. The parser failure is recorded internally, and the original string is rendered as prose with line breaks preserved.

### Nested Object

Nested objects render as an indented definition list until the depth limit is reached. This makes evidence and audit payloads readable without requiring a bespoke renderer for every possible nested shape.

## Design Decisions And Guarantees

### Schema Independence

The component does not define or import a domain schema. This makes it suitable for payloads that change shape across integrations or that are only known at runtime.

### Faithful Fallbacks

Values that do not fit the compact display rules remain visible. Malformed strings are shown verbatim, and deeply nested objects are pretty-printed rather than discarded.

### Safe Unknown Handling

The implementation narrows arrays to `unknown[]` rather than leaking `any` into element processing. Each array item is then passed back through the same unknown-aware `Value` renderer.

### Readability Over Raw Fidelity

The renderer intentionally transforms some values for human consumption: keys are humanized, ISO-like dates become relative times, and simple arrays are joined. The original date string remains available in a title attribute, while complex values retain a JSON representation when necessary.

## Usage Guidance

Use Json Detail List Ui when:

- The payload is arbitrary JSON or an unknown record.
- The primary goal is inspection rather than editing.
- A readable detail view is preferable to a raw `JSON.stringify` block.
- The application needs one renderer for multiple integration payload shapes.

Prefer a domain-specific component when:

- Fields require custom actions, links, validation, or permissions.
- A value needs specialized formatting that is not covered by the generic rules.
- The UI requires stable layout guarantees for a known schema.
- Users must edit or submit the displayed data.

Callers should normally provide only `data`. The `depth` property exists to support recursive rendering and should be left at its default when the component is used from an application view.

## Operational Considerations

- The component renders on the client because the source file declares a client-component boundary.
- JSON parsing occurs during rendering for string inputs, so very large JSON strings may increase render cost.
- Object entries and array items are rendered directly from the supplied value; callers should avoid passing unstable, continuously recreated payloads when unnecessary.
- Array item keys use the item index. This is adequate for a read-only renderer but is not intended to represent stable identity for reorderable or interactive lists.
- The component does not sanitize or interpret HTML inside strings. Strings are rendered as text through JSX.

## Source And Ownership

Json Detail List Ui is consumed from the OpenFrame OSS Library dependency used by this repository's frontend applications. For implementation details, changes, or review of the exact behavior, consult the pinned source file in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/json-detail-list.tsx).

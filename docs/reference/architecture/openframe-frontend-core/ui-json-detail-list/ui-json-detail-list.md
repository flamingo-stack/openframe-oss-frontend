# Ui Json Detail List

The Ui Json Detail List module provides a generic, readable renderer for machine-generated JSON-like payloads. It converts objects into labeled key/value detail lists, humanizes field names, formats ISO-style timestamps as relative times, displays primitive values consistently, and recursively presents nested structures without requiring a schema.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library and is consumed by the web application in this repository. Its implementation is defined in [`json-detail-list.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/json-detail-list.tsx).

## Purpose And Scope

Ui Json Detail List is intended for payloads whose field names and shapes are not known ahead of time, including evidence blobs, audit payloads, and webhook bodies. It is the generic alternative to rendering serialized data with a raw `JSON.stringify` block or maintaining a renderer for every possible payload shape.

The module supports these input categories:

- Objects, rendered as labeled detail rows.
- JSON strings, parsed before rendering when parsing succeeds.
- Non-JSON strings, rendered as prose without exposing parsing errors.
- Arrays, rendered inline when they contain only strings or numbers, and recursively when they contain more complex values.
- Numbers and booleans, rendered as code-styled scalar values.
- `null` and `undefined`, rendered as an em dash.
- Nested objects, rendered with indentation and a visual border up to the configured nesting depth.
- Values that cannot be expanded at the supported depth, rendered as formatted JSON fallback text.

## Architecture Overview

Ui Json Detail List is a small presentation component with one public component, one public props interface, and a private recursive value renderer. It depends on shared utility functions from the OpenFrame OSS Library for class-name composition and relative-date formatting.

```mermaid
flowchart TD
    Caller["Application Caller"] --> JsonDetailList["JsonDetailList"]
    JsonDetailList --> InputNormalization["Input Normalization"]
    InputNormalization --> ObjectRows["Object Detail Rows"]
    InputNormalization --> ScalarValue["Value Renderer"]
    ScalarValue --> JsonDetailList
    JsonDetailList --> ClassNames["cn Utility"]
    ScalarValue --> RelativeTime["formatRelativeTime Utility"]
    ObjectRows --> RenderedDetails["Rendered Detail List"]
    ScalarValue --> RenderedDetails
```

### Component Responsibilities

| Component or utility | Responsibility |
| --- | --- |
| `JsonDetailList` | Accepts arbitrary data, parses JSON strings, chooses object or value rendering, and emits the detail-list structure. |
| `JsonDetailListProps` | Defines the public `data` input and optional internal `depth` value. |
| `Value` | Privately renders nullish values, strings, dates, primitive scalars, arrays, nested objects, and fallback JSON. |
| `isUnknownArray` | Narrows an unknown value to `unknown[]` without introducing an unsafe element type. |
| `humanizeKey` | Converts underscores, hyphens, and camel-case boundaries into readable title-like labels. |
| `ISO_DATE` | Identifies strings beginning with the supported ISO-style date prefix. |
| `cn` | Combines conditional CSS class names. |
| `formatRelativeTime` | Converts recognized date strings into relative-time text while preserving the original value in a tooltip. |

## Public Interface

### Json Detail List Props

`JsonDetailListProps` exposes two properties:

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `data` | `unknown` | Required | An object, array, JSON string, scalar, or other JSON-like value. |
| `depth` | `number` | `0` | Internal nesting level used to control indentation and recursion. Callers should normally leave this at its default. |

The deliberately broad `unknown` type allows the component to faithfully handle data from untyped or loosely typed payload sources without claiming a schema that the payload does not provide.

## Input Normalization Flow

When `data` is a string, the component attempts to parse it with `JSON.parse`. A successful parse replaces the source string with the parsed value for subsequent rendering. A failed parse is treated as ordinary prose. Non-string inputs are passed through unchanged.

```mermaid
flowchart TD
    Start["Receive Data"] --> IsString{{"Is Input A String?"}}
    IsString -->|"Yes"| Parse["Attempt JSON.parse"]
    IsString -->|"No"| UseInput["Use Input As-Is"]
    Parse --> Parsed{{"Did Parsing Succeed?"}}
    Parsed -->|"Yes"| Classify["Classify Parsed Value"]
    Parsed -->|"No"| Prose["Render Original String As Prose"]
    UseInput --> Classify
    Classify --> IsObject{{"Is A Non-Array Object?"}}
    IsObject -->|"Yes"| Rows["Render Object Rows"]
    IsObject -->|"No"| Value["Render Through Value"]
```

The distinction between the parsed value and the original source is important. For example, a JSON string containing an array is rendered as an array rather than as raw JSON text. Conversely, a string that cannot be parsed is displayed unchanged because it is treated as user-readable prose.

## Object Rendering

Non-array objects are rendered as a definition list. Each enumerable object entry becomes one row containing:

1. A `dt` label generated from the original key.
2. A `dd` value rendered by `Value`.
3. Spacing between rows.
4. A left border and additional padding when the object is nested.

The object is treated as `Record<string, unknown>` only at the point where `Object.entries` is required. This keeps the public input boundary safely typed while allowing key/value iteration for an object that has already been classified as non-null and object-like.

### Key Humanization

`humanizeKey` performs these transformations in order:

1. Replaces one or more underscores or hyphens with spaces.
2. Inserts a space between a lowercase character and a following uppercase character.
3. Trims surrounding whitespace.
4. Capitalizes the first character.

Examples:

| Source key | Display label |
| --- | --- |
| `last_seen` | `Last seen` |
| `device-name` | `Device name` |
| `createdAt` | `Created At` |

The function changes presentation only. It does not mutate the source object or alter the key used for data access.

## Value Rendering Behavior

The private `Value` component receives an `unknown` value and the current nesting depth. It chooses a rendering branch based on runtime type.

```mermaid
flowchart TD
    Input["Value And Depth"] --> Nullish{{"Null Or Undefined?"}}
    Nullish -->|"Yes"| Empty["Render Em Dash"]
    Nullish -->|"No"| String{{"String?"}}
    String -->|"Yes"| Date{{"ISO-Style Date?"}}
    Date -->|"Yes"| Relative["Render Relative Time With Original Tooltip"]
    Date -->|"No"| Text["Render Preserved Text"]
    String -->|"No"| Primitive{{"Number Or Boolean?"}}
    Primitive -->|"Yes"| CodeValue["Render Code-Styled Scalar"]
    Primitive -->|"No"| Array{{"Array?"}}
    Array -->|"Yes"| SimpleArray{{"Only Strings Or Numbers?"}}
    SimpleArray -->|"Yes"| Joined["Join With Commas"]
    SimpleArray -->|"No"| ArrayItems["Render Each Item Recursively"]
    Array -->|"No"| Nested{{"Object And Depth Below Three?"}}
    Nested -->|"Yes"| NestedList["Render Nested JsonDetailList"]
    Nested -->|"No"| Fallback["Render Formatted JSON Fallback"]
```

### Nullish Values

`null` and `undefined` are represented by an em dash with secondary text styling. This gives missing values a compact, consistent presentation without displaying JavaScript-specific words such as `null` or `undefined`.

### Strings

Ordinary strings preserve whitespace and use primary text styling. The `whitespace-pre-wrap` class allows line breaks and other meaningful whitespace in payload text to remain visible.

Strings matching the module's ISO-style date prefix are passed to `formatRelativeTime`. The resulting relative time is shown as the visible value, while the original date string is assigned to the element's `title` attribute for inspection.

### Numbers And Booleans

Numbers and booleans are converted with `String(value)` and rendered using code-oriented text styling. This distinguishes machine-like scalar values from prose without changing their value.

### Arrays

Arrays are narrowed with `isUnknownArray`, which returns `unknown[]` rather than `any[]`. This prevents an unsafe element type from leaking into recursive rendering.

- Arrays containing only strings or numbers are joined with `, ` and rendered on one line.
- Other arrays render each item separately through `Value`.
- Array item indexes are used as React keys for the generated item rows, matching the component's current implementation.

### Nested Objects And Fallback Values

A nested object is rendered through `JsonDetailList` while `depth < 3`. Nested lists receive an incremented depth, causing them to display a border and indentation.

At depth three or beyond, or for object-like values that do not enter the recursive branch, the component falls back to a `pre` element containing `JSON.stringify(value, null, 2)`. This preserves information rather than silently dropping deeply nested or otherwise unsupported data.

## Component Interaction

The following sequence shows the normal interaction between the public component, its recursive renderer, and the shared utilities.

```mermaid
sequenceDiagram
    participant Caller as Application Caller
    participant List as JsonDetailList
    participant Value as Value Renderer
    participant Date as formatRelativeTime
    participant Class as cn Utility
    Caller->>List: Pass data and optional depth
    List->>List: Parse string input when applicable
    List->>Class: Compose list classes
    alt Input is an object
        List->>List: Humanize each object key
        List->>Value: Render each field value
        Value-->>List: Return field presentation
    else Input is a scalar or array
        List->>Value: Render normalized value
        alt Value is an ISO-style date string
            Value->>Date: Format original date
            Date-->>Value: Return relative label
        end
        Value-->>List: Return scalar or recursive presentation
    end
    List-->>Caller: Return rendered detail content
```

## Styling And Accessibility Structure

The component uses utility classes from the shared design system rather than defining local styles.

- Object fields use `dl`, `dt`, and `dd` semantics to represent labels and their values.
- Nested objects use a left border and padding to communicate hierarchy visually.
- Secondary text styling is used for missing values and relative-date presentations.
- Primary text styling is used for ordinary payload text and scalar values.
- Code text styling is used for numbers, booleans, and JSON fallback output.
- Whitespace-preserving classes keep multiline strings and formatted fallback content readable.
- The original ISO-style date is available through the rendered element's `title` attribute.

The component does not introduce interactive controls, application state, network requests, or side effects. It is a deterministic presentation layer for the value supplied by its caller.

## Dependency And Runtime Placement

The source file is part of the OpenFrame OSS Library's `openframe-frontend-core` package. In this repository, the application consumes that package at the pinned package-preview reference recorded for the frontend ecosystem. The module therefore executes in the browser as a client component and relies on the library's shared utility implementations for class-name composition and relative-time formatting.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend"] --> Package["openframe-frontend-core"]
    Package --> Module["Ui Json Detail List"]
    Module --> Utilities["cn And formatRelativeTime"]
    Module --> Browser["Client-Side Rendering"]
```

## Rendering Examples

The following examples describe the observable output behavior without relying on a fixed application schema.

### Object Payload

An input such as an object with `device_name`, `last_seen`, and `enabled` fields becomes three labeled rows: `Device name`, a relative representation of `last_seen` when it matches the supported date prefix, and a code-styled `true` or `false` value for `enabled`.

### JSON String Payload

A valid JSON string is parsed first. If it contains an object, it is rendered as labeled rows. If it contains an array of primitive values, the parsed array is joined for display. The original serialized form is not shown merely because the input arrived as a string.

### Plain-Text Payload

A string that fails JSON parsing is rendered as text with preserved line breaks. The parser failure is intentionally not surfaced as an error because the component treats the value as prose.

### Deeply Nested Payload

Nested objects are expanded through three levels of rendering. Deeper content is shown as indented JSON text, retaining the full value while preventing an unbounded recursive detail-list tree.

## Maintenance Guidance

When changing this module:

- Preserve the `unknown` boundary for arbitrary payloads unless the component's purpose changes from schema-free rendering.
- Keep JSON parsing failure behavior user-friendly by rendering the original string as prose.
- Update the ISO-date detection and relative-time behavior together so visible dates and their source tooltips remain consistent.
- Maintain the depth limit or replace it with an equally explicit recursion guard before adding new recursive branches.
- Use shared library utilities and design-system classes instead of introducing module-specific formatting conventions.
- Preserve definition-list semantics for object fields unless there is a deliberate accessibility review of an alternative structure.

## Source Reference

- [Ui Json Detail List source in the OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/json-detail-list.tsx)

# Utils Clickup Drop Down

The Utils Clickup Drop Down module provides a pure, server-safe reader for ClickUp drop-down custom-field values. It converts the value stored on a task into the selected option's stable identifier and current display name by consulting the custom field's own option configuration.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is used by this application's web runtime. The source is maintained in the [ClickUp drop-down utility](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/clickup-drop-down.ts).

## Purpose and Scope

ClickUp can represent a selected drop-down value in more than one way. Older task payloads use the option's numeric `orderindex`, while newer payloads may use the option's stable `id`. The Utils Clickup Drop Down module hides that representation difference and returns one consistent result:

- `id`: the selected option's stable ClickUp identifier.
- `name`: the selected option's current trimmed label, or `null` when no usable label exists.
- `null`: when the field is absent, empty, malformed, unmatched, or missing an option identifier.

The module does not mutate input data, call ClickUp, access browser APIs, or throw for ordinary malformed payloads. It only reads the supplied field collection.

## Architecture Overview

The module is a small normalization boundary between untyped task data and application code that needs a dependable selected-option representation.

```mermaid
flowchart LR
    TaskPayload["ClickUp Task Payload"] --> FieldLookup["Field Lookup"]
    FieldLookup --> ValueRead["Read Custom Field Value"]
    ValueRead --> OptionConfig["Read Field Option Configuration"]
    OptionConfig --> IdentifierMatch["Match By Option ID"]
    OptionConfig --> PositionMatch["Match By Order Index"]
    IdentifierMatch --> NormalizedResult["Normalized Option Result"]
    PositionMatch --> NormalizedResult
    ValueRead --> EmptyResult["Null Result"]
    IdentifierMatch --> EmptyResult
    PositionMatch --> EmptyResult
```

The implementation is intentionally local to the field payload. It does not use a separate global option registry, because the field's option name can change independently of its stable identifier.

## Core Components

### ClickUpDropDownOption

`ClickUpDropDownOption` describes an option embedded in a ClickUp custom field configuration. Every property is optional because the utility is designed to tolerate incomplete external payloads.

| Property | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Stable identifier for the ClickUp option. |
| `name` | `string` | Current human-readable option label. |
| `orderindex` | `number \| string` | Position used by some ClickUp task payloads to identify the selected option. |

### ClickUpCustomFieldValue

`ClickUpCustomFieldValue` represents the subset of a ClickUp custom-field object required by the reader.

| Property | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Identifier of the custom field. |
| `value` | `unknown` | Selected value, which may be an option identifier, numeric position, empty string, `null`, or another payload value. |
| `type_config.options` | `ClickUpDropDownOption[]` | Options currently configured for the field. |

### clickUpDropDownOption

`clickUpDropDownOption(fields, fieldId)` is the module's public function. It accepts an unknown field collection and a custom-field identifier, then returns either a normalized selected option or `null`.

```typescript
function clickUpDropDownOption(
  fields: unknown,
  fieldId: string,
): { id: string; name: string | null } | null
```

The function is pure and server-safe. The same inputs produce the same result, and the input collection is never changed.

## Resolution Algorithm

The resolver follows a deliberate order so stable identifiers take precedence over positional values:

1. Confirm that `fields` is an array.
2. Find the field whose `id` equals `fieldId`.
3. Read the field's `value`.
4. Return `null` for `null`, `undefined`, or empty-string values.
5. Read `type_config.options`; use an empty list when the configuration is absent or not an array.
6. If the value is a string, first look for an option whose `id` equals that value.
7. Convert the value to a number and, when finite, look for an option whose numeric `orderindex` equals it.
8. Use the identifier match when available; otherwise use the positional match.
9. Return `null` if no matching option exists or the matched option has no `id`.
10. Return the option identifier and a trimmed name. An absent or whitespace-only name becomes `null`.

```mermaid
flowchart TD
    Start["Start With Fields And Field ID"] --> IsArray{{"Fields Array?"}}
    IsArray -->|"No"| ReturnNull["Return Null"]
    IsArray -->|"Yes"| FindField["Find Field By ID"]
    FindField --> HasField{{"Field Found?"}}
    HasField -->|"No"| ReturnNull
    HasField -->|"Yes"| ReadValue["Read Value"]
    ReadValue --> HasValue{{"Value Present?"}}
    HasValue -->|"No"| ReturnNull
    HasValue -->|"Yes"| ReadOptions["Read Options Or Empty List"]
    ReadOptions --> StringValue{{"Value Is String?"}}
    StringValue -->|"Yes"| MatchID["Try Option ID Match"]
    StringValue -->|"No"| ConvertPosition["Convert Value To Number"]
    MatchID --> ConvertPosition
    ConvertPosition --> MatchPosition["Try Order Index Match"]
    MatchPosition --> SelectMatch["Prefer ID Match, Then Position Match"]
    SelectMatch --> HasOption{{"Option Has ID?"}}
    HasOption -->|"No"| ReturnNull
    HasOption -->|"Yes"| NormalizeName["Trim Name Or Use Null"]
    NormalizeName --> ReturnOption["Return ID And Name"]
```

## Matching Semantics

### Identifier Matching

When the selected value is a string, the reader checks option identifiers first. This is the preferred path because the identifier remains stable when a ClickUp administrator renames an option.

The identifier match is exact. The reader does not trim or coerce the selected identifier before comparing it with `option.id`.

### Positional Matching

The reader also converts the selected value with `Number(value)` and compares it with `Number(option.orderindex)`. This supports numeric values and numeric strings, as well as ClickUp payloads that represent a selected option by position.

Only finite numeric positions are eligible. Non-numeric values do not produce a positional match.

### Name Normalization

The returned name is derived from the matched option, not from the task value. Leading and trailing whitespace is removed. A missing, empty, or whitespace-only option name is represented as `null`.

This allows callers to use the stable `id` for persistence and the current `name` for display without relying on stale labels stored elsewhere.

## Data Flow

```mermaid
sequenceDiagram
    participant Caller as Caller
    participant Reader as Drop Down Reader
    participant Fields as Task Fields
    Caller->>Reader: Provide fields and field ID
    Reader->>Fields: Find field by ID
    Fields-->>Reader: Field or no match
    Reader->>Reader: Check value and option configuration
    Reader->>Reader: Try stable option ID
    Reader->>Reader: Try numeric order index when needed
    Reader-->>Caller: Selected ID and trimmed name, or null
```

The reader has no network or persistence edge. All data required for resolution must already be present in the task's custom-field payload.

## Input And Output Examples

### Identifier-Based Value

```typescript
const fields = [
  {
    id: 'team-field',
    value: 'option-product',
    type_config: {
      options: [
        { id: 'option-design', name: 'Design', orderindex: 0 },
        { id: 'option-product', name: ' Product ', orderindex: 1 },
      ],
    },
  },
];

const result = clickUpDropDownOption(fields, 'team-field');
// { id: 'option-product', name: 'Product' }
```

### Positional Value

```typescript
const fields = [
  {
    id: 'priority-field',
    value: '1',
    type_config: {
      options: [
        { id: 'low', name: 'Low', orderindex: 0 },
        { id: 'high', name: 'High', orderindex: 1 },
      ],
    },
  },
];

const result = clickUpDropDownOption(fields, 'priority-field');
// { id: 'high', name: 'High' }
```

### Empty Or Unresolvable Values

The function returns `null` for each of the following cases:

- The field collection is not an array.
- No field has the requested identifier.
- The field value is `null`, `undefined`, or `''`.
- The field has no usable options array.
- The value matches neither an option identifier nor an option position.
- The matched option does not have an identifier.

```typescript
const result = clickUpDropDownOption([], 'missing-field');
// null
```

## Dependency And Runtime Placement

The source file belongs to the separately maintained `openframe-oss-lib` repository and is consumed here through the `@flamingo-stack/openframe-frontend-core` package. The repository ecosystem records the package at the pinned preview version `0.0.977`.

```mermaid
flowchart LR
    Frontend["OpenFrame OSS Frontend"] -->|"Consumes npm package"| CorePackage["openframe-frontend-core"]
    CorePackage --> Utility["Utils Clickup Drop Down"]
    Utility -->|"Reads"| ClickUpPayload["ClickUp Custom Field Payload"]
    Utility -->|"Returns"| AppLogic["Application Logic"]
```

The module is a utility rather than a UI component. It can therefore be reused by server-side loaders, API adapters, tests, and client-side presentation code without introducing browser-only behavior.

## Error Handling And Defensive Behavior

The function uses defensive checks instead of exceptions for expected payload irregularities:

- Unknown `fields` values are treated as an empty field collection.
- Missing `type_config` or non-array options are treated as an empty option collection.
- Empty selected values resolve to `null`.
- Invalid numeric conversions are ignored for positional matching.
- Missing option identifiers prevent a result from being returned.

This contract lets callers use a null check rather than wrapping ordinary ClickUp payload parsing in exception handling. It does not validate the complete ClickUp schema, and it does not report why a value could not be resolved.

## Usage Guidance

Use the function when application code needs to interpret a ClickUp custom-field array and should remain independent of whether ClickUp supplied an option ID or an order position.

Recommended practices:

- Treat the returned `id` as the durable value for comparisons and persistence.
- Treat the returned `name` as presentation data that may change when the ClickUp option is renamed.
- Handle `null` as an expected absence or unresolved-value state.
- Pass the field's own `type_config.options` through the original task payload rather than maintaining a duplicated option list.
- Keep the utility at the boundary where external ClickUp data enters typed application logic.

Avoid assuming that a numeric-looking string is always an identifier. The implementation intentionally attempts an exact string ID match first and only then applies numeric position matching.

## Testing Considerations

Tests for integrations using this module should cover both ClickUp representations and defensive cases:

- Exact option ID selection.
- Numeric order-index selection.
- Numeric string order-index selection.
- ID match taking precedence when a value could also be converted to a number.
- Empty values.
- Missing fields and missing options.
- Non-finite numeric values.
- Options without IDs.
- Trimming of option names and conversion of blank names to `null`.
- Non-array input passed as `fields`.

Because the resolver is pure, these cases can be tested with direct input/output assertions without a browser, network mock, or ClickUp service.

## Source Reference

- [ClickUp drop-down utility source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/clickup-drop-down.ts)

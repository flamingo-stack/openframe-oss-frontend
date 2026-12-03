# Hooks State Url Converter

The Hooks State Url Converter module provides the bidirectional boundary between browser query parameters and nested GraphQL variables. It belongs to the shared `@flamingo-stack/openframe-frontend-core` artifact and is used by applications that need filter, search, pagination, or other request state to be shareable through a URL.

The module is framework-neutral: it consumes the standard `URLSearchParams` type and returns plain objects or `URLSearchParams` instances. It does not perform navigation, execute GraphQL requests, or manage React state.

## Module Location And Ownership

The implementation is supplied by the OpenFrame frontend library rather than being defined directly in this repository:

- Artifact: `@flamingo-stack/openframe-frontend-core`
- Source file: [`url-converter.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/state/url-converter.ts)
- Consumed by: the OpenFrame OSS Frontend application through the pinned package artifact
- Primary companion concepts: flattened parameter schemas, search-parameter parsing, and API-parameter hooks

## Purpose And Responsibilities

The Hooks State Url Converter module has four responsibilities:

1. Read URL keys and reconstruct nested GraphQL variable paths.
2. Coerce URL strings into strings, numbers, integers, booleans, or arrays.
3. Serialize nested GraphQL variables into clean query parameters.
4. Provide small update, clearing, and validation helpers for callers that maintain URL-backed state.

It deliberately keeps URL serialization policy separate from routing. A router or state hook can call `variablesToUrlParams`, then decide whether to use a replace or push navigation.

## Architecture Overview

```mermaid
flowchart LR
    UrlState["URL Search Parameters"] -->|"Read And Coerce"| ToVariables["urlParamsToVariables"]
    Schema["Flattened Parameter Schema"] --> ToVariables
    ToVariables --> GraphqlState["Nested GraphQL Variables"]
    GraphqlState -->|"Read And Omit"| ToUrl["variablesToUrlParams"]
    Schema --> ToUrl
    ToUrl --> UrlState
    GraphqlState -->|"Partial Update"| Merge["mergeVariables"]
    GraphqlState -->|"Remove Values"| Clear["clearParams"]
    GraphqlState -->|"Check Contract"| Validate["validateVariables"]
```

The schema is the contract shared by both directions. Each flattened entry identifies a URL-facing parameter, its GraphQL path, its JavaScript type, and optional default or required-value behavior.

## Schema Contract

The converter expects a `Record<string, FlattenedParam>`. The relevant fields are:

| Field | Meaning |
| --- | --- |
| `urlParamName` | The intended URL parameter name recorded by the flattened schema. |
| `graphqlPath` | A dot-separated path such as `filter.severity`. |
| `type` | The URL conversion type: `string`, `number`, `int`, `boolean`, or `array`. |
| `defaultValue` | A value applied when the URL omits the parameter. |
| `required` | Whether validation reports a missing value. |
| `isArray` | Whether the URL value is read with repeated-key semantics. |

The implementation iterates the schema entries as `paramName` and uses that entry key when calling `URLSearchParams.get`, `getAll`, `append`, or `set`. Consequently, callers should ensure that schema keys and the URL names they expose are aligned with the schema produced for the application. `urlParamName` describes the flattened contract, but this file does not independently substitute it for the record key.

## Reading URL Parameters

`urlParamsToVariables(searchParams, schema)` converts a query string into a nested variables object.

For every schema entry, the function:

1. Reads one value with `get`, or all repeated values with `getAll` when `type` is `array` or `isArray` is true.
2. Uses `defaultValue` when the URL has no value.
3. Converts the raw value with `coerceValue`.
4. Writes the result to `graphqlPath` with `setNestedValue`.

```mermaid
flowchart TD
    Start["Read Schema Entry"] --> ArrayCheck{"Array Parameter?"}
    ArrayCheck -->|"Yes"| ReadMany["Read All Repeated Values"]
    ArrayCheck -->|"No"| ReadOne["Read One Value"]
    ReadMany --> Present{"Value Present?"}
    ReadOne --> Present
    Present -->|"No, Default Exists"| Default["Use Default Value"]
    Present -->|"No Default"| Next["Continue"]
    Present -->|"Yes"| Coerce["Coerce Value"]
    Default --> Set["Set Nested GraphQL Path"]
    Coerce --> Set
    Set --> Next
```

### Example Input And Output

```typescript
const schema = {
  search: { graphqlPath: 'search', type: 'string' },
  severity: { graphqlPath: 'filter.severity', type: 'array' },
  cursor: { graphqlPath: 'cursor', type: 'string' },
};

const searchParams = new URLSearchParams(
  'search=error&severity=critical&severity=error&cursor=abc',
);

const variables = urlParamsToVariables(searchParams, schema);
```

The resulting shape is equivalent to:

```typescript
{
  search: 'error',
  filter: { severity: ['critical', 'error'] },
  cursor: 'abc',
}
```

## Writing URL Parameters

`variablesToUrlParams(variables, schema)` performs the reverse operation. It reads each `graphqlPath`, applies `shouldIncludeInUrl`, and serializes included values.

- Arrays become repeated keys, such as `tag=foo&tag=bar`.
- `null`, `undefined`, empty strings, and empty arrays are omitted.
- Values equal to a declared default are omitted by the shared inclusion policy.
- Array elements that are nullish or empty strings are skipped.
- Scalar values are converted with `String` and written with `set`.

```typescript
const variables = {
  search: 'error',
  filter: { severity: ['critical'], toolType: [] },
  cursor: null,
};

const params = variablesToUrlParams(variables, schema);
// params.toString() is equivalent to: search=error&severity=critical
```

This omission behavior keeps copied URLs stable and avoids encoding state that can be reconstructed from schema defaults.

## Type Coercion

`coerceValue` handles both scalar and repeated URL values. URL values are initially strings, so conversion is explicit and predictable.

| Declared type | Conversion behavior |
| --- | --- |
| `string` | Preserves the URL string. |
| `number` | Uses `parseFloat`; an unparseable value becomes `null`. |
| `int` | Uses the shared `positiveInt` helper; values below the minimum or otherwise invalid become `null`. |
| `boolean` | Only `true` and `1` become `true`; other strings become `false`. |
| `array` | A repeated value becomes an array of strings. A single value becomes a one-element array. |

For an array parameter whose declared type is `array`, each element is treated as a string. For a repeated parameter with another type, each element is coerced using that scalar type.

```typescript
coerceValue('42.5', 'number');       // 42.5
coerceValue('42', 'int');             // 42
coerceValue('true', 'boolean');       // true
coerceValue('anything', 'boolean');   // false
coerceValue('critical', 'array');     // ['critical']
coerceValue(['1', '2'], 'number');     // [1, 2]
coerceValue('not-a-number', 'number'); // null
```

The integer path delegates to `positiveInt` so integer parsing follows the shared positive-integer grammar rather than maintaining a second implementation in this module. Because this converter has no per-call fallback configuration, invalid integers resolve to `null`.

## Nested Path Helpers

### `setNestedValue`

`setNestedValue(obj, path, value)` creates intermediate objects for a dot-separated path and writes the final value. Existing non-object or null intermediate values are replaced with objects, preventing dereference failures when a path is partially populated with incompatible data.

```typescript
const variables = {};
setNestedValue(variables, 'filter.severity', ['error']);
// { filter: { severity: ['error'] } }
```

The helper treats arrays as indexable objects because path segments may address array indices. It does not perform schema validation or special array construction; it assigns the supplied value at the final path segment.

### `getNestedValue`

`getNestedValue(obj, path)` walks the same dot-separated form and returns `undefined` when a segment cannot be traversed. Null and primitive intermediate values terminate the lookup safely.

Together, these helpers ensure that serialization and deserialization use the same path convention.

## Incremental Variable Updates

`mergeVariables(currentVariables, updates, schema)` applies flat URL-parameter updates to a shallow copy of the current variables object. Unknown update keys are ignored. Known keys are mapped to their configured GraphQL paths.

```typescript
const next = mergeVariables(
  { filter: { severity: ['warning'] }, search: 'disk' },
  { severity: ['critical'], search: 'error', unknown: true },
  schema,
);
```

The helper preserves unrelated top-level properties, but the copy is shallow. Nested objects not touched by an update remain shared with the original object. Consumers that require full immutability should clone at the appropriate application boundary.

## Clearing Parameters

`clearParams(variables, paramNames, schema)` returns a shallow copy and sets each known parameter path to `undefined`. It does not delete parent objects or physically remove the final property. The resulting values are excluded by URL serialization because `shouldIncludeInUrl` rejects `undefined`.

Unknown parameter names are ignored. This makes it safe for a caller to pass a reset list that contains keys owned by another state group, although only keys present in the supplied schema are changed.

## Validation

`validateVariables(variables, schema)` returns an array of human-readable errors. An empty array means the supplied values satisfy the checks implemented here.

Validation covers:

- Required values: a required value is invalid when it is `null` or `undefined`.
- Type consistency: arrays must be arrays, and scalar values must match the declared JavaScript type.
- Objects are tolerated as `object`, allowing nested GraphQL input values to pass this shallow validation step.

Validation does not check numeric ranges, enum membership, string formats, nested field contracts, or whether an array contains values of the expected element type. Those concerns belong to the GraphQL schema, API layer, or a more specific validation utility.

```typescript
const errors = validateVariables(
  { filter: { severity: 12 } },
  { severity: {
      graphqlPath: 'filter.severity',
      type: 'array',
      required: true,
    } },
);

// ["Parameter \"severity\" has wrong type: expected array, got number"]
```

## End-To-End Data Flow

```mermaid
sequenceDiagram
    participant Browser as "Browser URL"
    participant Converter as "Hooks State Url Converter"
    participant Schema as "Flattened Schema"
    participant Client as "GraphQL Client"
    Browser->>Converter: "Provide URLSearchParams"
    Converter->>Schema: "Read parameter definitions"
    Schema-->>Converter: "Paths, types, defaults"
    Converter-->>Client: "Return nested variables"
    Client-->>Converter: "Return updated variables"
    Converter->>Schema: "Apply omission rules"
    Converter-->>Browser: "Return URLSearchParams"
```

## Integration Guidance

Use this module when URL state must be translated into a request model, especially for:

- Search and filter controls.
- Repeated multi-select filters.
- Cursor or page state.
- Deep links to a pre-filtered view.
- Resetting pagination when a filter changes.

A typical integration sequence is:

1. Build or obtain a flattened schema from the GraphQL query definition.
2. Call `urlParamsToVariables` during initial state derivation.
3. Validate or pass the resulting variables to the request layer.
4. On UI changes, call `mergeVariables` or update the variables state directly.
5. Call `variablesToUrlParams` when writing state back to the router.
6. Use `clearParams` for reset actions and `validateVariables` before submitting when client-side feedback is useful.

The related API-parameter hook can add routing behavior such as URL prefixes, reset keys, history mode, and debug logging. Those behaviors are outside this converter's scope; this module only performs conversion and basic checks.

## Edge Cases And Operational Notes

- A missing scalar parameter with no default is not inserted into the result.
- A missing array parameter is not inserted unless a default exists.
- A present but invalid number becomes `null`, and that null is later omitted if serialized.
- Boolean parsing is intentionally narrow. Values such as `yes`, `on`, or `0` become `false`.
- Repeated array values preserve their URL order.
- Empty array values are omitted during serialization.
- A null intermediate path segment is replaced while setting a value.
- Unknown keys in merge and clear operations are ignored rather than throwing.
- The converter does not mutate the input variables object at the top level for merge and clear operations, but nested references may be shared because copying is shallow.
- URL encoding and decoding are delegated to `URLSearchParams`.

## Testing Considerations

Tests for this module should cover both directions and their round-trip properties:

1. Scalar string, number, integer, and boolean conversion.
2. Repeated parameters and single-value array fallback.
3. Nested paths with missing, null, and primitive intermediate values.
4. Defaults during URL reads and default omission during URL writes.
5. Null, undefined, empty-string, and empty-array omission.
6. Unknown keys passed to merge and clear helpers.
7. Required and incorrect-type validation errors.
8. Stable ordering for repeated URL values.
9. Round trips where representable values are converted to URL parameters and read back into equivalent variables.

Because integer parsing is owned by `positiveInt`, integer tests should also verify the shared minimum and invalid-value behavior rather than assuming ordinary `parseInt` semantics.

## Summary

The Hooks State Url Converter module is a small, deterministic serialization layer. Flattened schema entries describe how URL keys map to nested GraphQL paths; the converter handles coercion, repeated values, defaults, omission, incremental updates, clearing, and shallow validation. Routing, React state ownership, GraphQL execution, and server-side validation remain responsibilities of the modules that compose it.

# State Url Converter Hooks

The State Url Converter Hooks module provides the URL-state boundary for GraphQL variables in the OpenFrame frontend. It converts flat URL search parameters into nested variables, converts nested variables back into shareable query parameters, and supplies small helpers for nested access, incremental updates, clearing values, and validation.

The implementation is supplied by the OpenFrame OSS Library artifact, `@flamingo-stack/openframe-frontend-core`, and is run by the web application in this repository. See the verified [source implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/state/url-converter.ts).

## Purpose And Scope

The module solves a representation mismatch:

- Browser URLs expose flat, string-based search parameters.
- GraphQL operations commonly require typed, nested variable objects.
- UI state may contain arrays, defaults, null values, and values that should not be serialized.

A flattened schema is the contract between these representations. Each schema entry associates a URL parameter name with a GraphQL path and metadata such as type, array behavior, defaults, requiredness, and URL-inclusion rules.

```mermaid
flowchart LR
    BrowserUrl["Browser URL search params"] -->|"urlParamsToVariables"| TypedVariables["Nested GraphQL variables"]
    TypedVariables -->|"variablesToUrlParams"| BrowserUrl
    Schema["Flattened parameter schema"] --> TypedVariables
    Schema --> BrowserUrl
    TypedVariables -->|"validateVariables"| Validation["Validation errors"]
```

## Architectural Role

State Url Converter Hooks is a stateless utility layer. It does not own router state, perform network requests, call React hooks, or execute GraphQL operations. Callers provide the current `URLSearchParams`, variables, and flattened schema, and receive new values or a validation result.

The module depends on two library-level contracts:

1. `FlattenedParam` from the state flatten-schema utilities describes how a flat parameter maps to a GraphQL path.
2. `JSType`, `positiveInt`, and `shouldIncludeInUrl` from the shared search-parameter utilities define supported types, integer parsing, and URL inclusion policy.

Related state modules in the supplied module tree include State Flatten Schema Hooks, State GraphQL Parser Hooks, State Introspection Hooks, State API Params Hooks, State Cursor Pager Hooks, and State Query Params Hooks. They are separate concerns: this module consumes flattened schema metadata and performs the URL/value conversion itself.

```mermaid
flowchart TD
    SchemaSource["Schema construction"] --> FlattenedSchema["Flattened parameter schema"]
    FlattenedSchema --> Converter["State Url Converter Hooks"]
    UrlState["URL search parameters"] --> Converter
    UiState["UI or GraphQL variable state"] --> Converter
    Converter --> QueryVariables["Nested typed variables"]
    Converter --> QueryString["URLSearchParams"]
    Converter --> Errors["Validation error strings"]
```

## Core Data Model

### URL Values

The converter models a URL-decodable scalar as a string, number, boolean, or null. A parameter value may also be an array of those scalars. URL input is initially always a string or a string array because it comes from `URLSearchParams`.

### GraphQL Variables

GraphQL variables are represented as `Record<string, unknown>`. The module deliberately treats nested values as opaque except when it traverses a dot-separated path or checks the JavaScript type during validation.

### Flattened Parameter Schema

The schema is a record keyed by URL parameter name. The implementation reads these fields from each entry:

| Field | Use in this module |
| --- | --- |
| `graphqlPath` | Dot-separated destination or source path, such as `filter.severity`. |
| `type` | Coercion and validation target, such as `string`, `number`, `int`, `boolean`, or `array`. |
| `isArray` | Causes URL decoding to use all repeated values, even when `type` is not `array`. |
| `defaultValue` | Value assigned when the parameter is absent from the URL. |
| `required` | Causes validation to report a missing value when the resolved value is nullish. |
| Other schema metadata | Passed to `shouldIncludeInUrl` to determine whether a variable belongs in the URL. |

## Public API

### `urlParamsToVariables`

`urlParamsToVariables(searchParams, schema)` reads every schema entry and builds a new nested variables object.

Processing behavior:

1. Array parameters use `searchParams.getAll(paramName)`; other parameters use `searchParams.get(paramName)`.
2. Missing values are skipped. If `defaultValue` is defined, the default is written at `graphqlPath`.
3. Present values are passed to `coerceValue` using the schema type.
4. The coerced value is written with `setNestedValue`.

Example input and output:

```typescript
const schema = {
  search: { graphqlPath: 'search', type: 'string' },
  severity: { graphqlPath: 'filter.severity', type: 'array' },
  page: { graphqlPath: 'page', type: 'int', defaultValue: 1 },
}

const variables = urlParamsToVariables(
  new URLSearchParams('search=error&severity=critical&severity=error'),
  schema,
)

// {
//   search: 'error',
//   filter: { severity: ['critical', 'error'] },
//   page: 1,
// }
```

### `variablesToUrlParams`

`variablesToUrlParams(variables, schema)` walks each schema entry, reads the value at `graphqlPath`, and returns a new `URLSearchParams` instance.

Before serialization, it delegates inclusion decisions to `shouldIncludeInUrl`. Consequently, null, undefined, empty values, and schema-defined defaults can be excluded according to the shared policy. Arrays are emitted as repeated parameter names, and non-array values are emitted once.

```typescript
const params = variablesToUrlParams(
  {
    search: 'error',
    filter: { severity: ['critical', 'error'], toolType: [] },
    cursor: null,
  },
  schema,
)

params.toString()
// 'search=error&severity=critical&severity=error'
```

### `coerceValue`

`coerceValue(value, type)` converts one URL string or a string array to the requested URL parameter type.

| Type | Conversion behavior |
| --- | --- |
| `string` | Returns the original string. |
| `number` | Uses `parseFloat`; an unparseable value becomes `null`. |
| `int` | Uses the shared `positiveInt` parser; invalid input becomes `null` because this function has no schema default available. |
| `boolean` | Returns `true` only for `true` or `1`; every other string becomes `false`. |
| `array` | A scalar becomes a one-element string array; a string array remains an array of strings. |

For an input array, each element is coerced as a scalar. The `array` type intentionally degrades element coercion to string because `array` describes the container rather than an element type.

### `setNestedValue`

`setNestedValue(object, path, value)` writes a value at a dot-separated path and creates intermediate objects as needed. If an existing intermediate value is null or non-object, it is replaced with a new object before traversal.

```typescript
const variables = { filter: null }
setNestedValue(variables, 'filter.severity', ['error'])

// { filter: { severity: ['error'] } }
```

The helper supports array objects because arrays are JavaScript objects and can be addressed by string keys. It does not create arrays for numeric path segments.

### `getNestedValue`

`getNestedValue(object, path)` traverses a dot-separated path and returns the value at the destination. If traversal reaches a null, primitive, or missing property, it returns `undefined` instead of throwing.

### `mergeVariables`

`mergeVariables(currentVariables, updates, schema)` applies flat parameter-name updates to the corresponding nested GraphQL paths. Unknown update names are ignored. The root object is shallow-copied before writes.

```typescript
const merged = mergeVariables(
  { search: 'warning', filter: { severity: ['low'] } },
  { severity: ['critical'] },
  schema,
)

// { search: 'warning', filter: { severity: ['critical'] } }
```

Because the initial copy is shallow, existing nested objects may be reused and then modified when a path is updated. Callers that require deep immutability should provide or clone nested state accordingly.

### `clearParams`

`clearParams(variables, paramNames, schema)` clears known parameters by writing `undefined` at each mapped GraphQL path. Unknown parameter names are ignored. The returned root object is shallow-copied, and the undefined values are intended to be omitted by URL serialization.

Clearing does not delete object properties or restore schema defaults. A caller that needs defaults must apply them separately, for example by rebuilding state through the URL conversion or schema layer.

### `validateVariables`

`validateVariables(variables, schema)` returns an array of human-readable errors. An empty array means the values passed the checks implemented by this module.

Validation consists of:

- Requiredness: a required parameter fails when its resolved value is `null` or `undefined`.
- Type consistency: arrays must be arrays; other values must have the JavaScript type named by the schema.
- Object tolerance: an actual object is accepted even when it does not exactly match a primitive expected type. This is intentional in the current implementation and means this helper is not a complete GraphQL input validator.

Typical messages are `Required parameter "search" is missing` and `Parameter "page" has wrong type: expected int, got string`.

## Conversion Data Flow

```mermaid
sequenceDiagram
    participant Router as Router
    participant Converter as Converter
    participant Schema as Flattened schema
    participant Query as GraphQL client
    Router->>Converter: URLSearchParams and schema
    Converter->>Schema: Read type, path, default, and array metadata
    Converter->>Converter: Read, coerce, and nest each parameter
    Converter-->>Router: GraphQL variables
    Router->>Query: Execute operation with variables
    Query-->>Router: New UI state
    Router->>Converter: Variables and schema
    Converter->>Converter: Read nested values and apply inclusion policy
    Converter-->>Router: URLSearchParams
```

## Process Flows

### URL To Variables

```mermaid
flowchart TD
    Start["Start with URLSearchParams"] --> Entry["Read next schema entry"]
    Entry --> IsArray{{"Array parameter?"}}
    IsArray -->|"Yes"| ReadMany["Read all repeated values"]
    IsArray -->|"No"| ReadOne["Read one value"]
    ReadMany --> Present{{"Value present?"}}
    ReadOne --> Present
    Present -->|"No"| HasDefault{{"Default exists?"}}
    HasDefault -->|"Yes"| WriteDefault["Write default at GraphQL path"]
    HasDefault -->|"No"| Next["Continue to next entry"]
    Present -->|"Yes"| Coerce["Coerce value to schema type"]
    Coerce --> Write["Write value at GraphQL path"]
    WriteDefault --> Next
    Write --> Next
    Next --> More{{"More schema entries?"}}
    More -->|"Yes"| Entry
    More -->|"No"| Finish["Return nested variables"]
```

### Variables To URL

```mermaid
flowchart TD
    Start["Start with nested variables"] --> Entry["Read next schema entry"]
    Entry --> Lookup["Get value at GraphQL path"]
    Lookup --> Include{{"Include in URL?"}}
    Include -->|"No"| Next["Continue to next entry"]
    Include -->|"Yes"| Array{{"Value is an array?"}}
    Array -->|"Yes"| Append["Append each non-empty item"]
    Array -->|"No"| Set["Set one serialized value"]
    Append --> Next
    Set --> Next
    Next --> More{{"More schema entries?"}}
    More -->|"Yes"| Entry
    More -->|"No"| Finish["Return URLSearchParams"]
```

## Interaction Patterns

### URL Initialization

Use `urlParamsToVariables` when a route is first loaded or when the router supplies a new query string. The schema determines which parameters are recognized, so unrelated query parameters are not copied into the GraphQL variables object.

### UI Updates

Use `mergeVariables` when a control changes one or more flat parameter names. The helper preserves unrelated root-level values and maps each recognized name to its nested destination.

### Reset Controls

Use `clearParams` for reset buttons, filter removal, or cursor invalidation. It marks mapped values as undefined rather than mutating the URL directly. The caller can then serialize the result with `variablesToUrlParams`.

### Validation Before Execution

Use `validateVariables` before sending variables to a GraphQL client when the UI needs immediate, schema-oriented feedback. Treat its result as lightweight validation; GraphQL server validation remains authoritative for input-object shape, enums, custom scalars, and operation-specific rules.

```mermaid
flowchart LR
    Control["Filter control"] --> Merge["mergeVariables"]
    Merge --> Validate["validateVariables"]
    Validate -->|"No errors"| Serialize["variablesToUrlParams"]
    Serialize --> Router["Update route URL"]
    Validate -->|"Errors"| Feedback["Show local feedback"]
    Router --> Decode["urlParamsToVariables on load"]
    Decode --> Query["Execute GraphQL query"]
```

## Edge Cases And Invariants

- **Repeated parameters:** Array parameters preserve URL order through `getAll` and repeated `append` calls.
- **Absent parameters:** Defaults are applied only while decoding an absent URL parameter. Serialization relies on `shouldIncludeInUrl` to decide whether defaults should be omitted.
- **Empty scalar values:** A missing or empty scalar read is treated as absent by `urlParamsToVariables`, so an available default may be selected.
- **Empty array values:** An array read uses the returned list from `getAll`; a zero-length list is absent. Individual empty items are later filtered during serialization.
- **Invalid numbers:** Invalid floating-point and integer input becomes `null`, not zero and not a thrown error.
- **Boolean strictness:** Values such as `TRUE`, `yes`, and `0` decode to `false`; only `true` and `1` decode to `true`.
- **Null path segments:** Nested writes replace null intermediate segments with objects, preventing dereference failures.
- **Unknown update names:** `mergeVariables` and `clearParams` silently ignore names absent from the schema.
- **Nested mutation:** Both update helpers only shallow-copy the root. Nested references can be shared with the input object.
- **URL safety and encoding:** `URLSearchParams` performs standard query-string encoding. The converter does not implement custom escaping or URL parsing.

## Operational Boundaries

State Url Converter Hooks has no persistent state and no runtime configuration of its own. Its behavior is controlled by the schema and the shared search-parameter policy. In particular, changes to `FlattenedParam`, `positiveInt`, or `shouldIncludeInUrl` can change conversion behavior without changing this file.

The module also does not decide routing policy. A consuming route or state hook must choose when to read the URL, when to write it, whether to replace or push browser history, and how to handle validation errors.

## Testing Considerations

Tests for consumers or the library should cover the conversion contract rather than implementation details:

1. Scalar string, number, integer, and boolean coercion.
2. Invalid numeric input and the resulting null value.
3. Repeated array parameters and one-element array coercion.
4. Nested reads and writes, including a null intermediate segment.
5. Default values when parameters are absent.
6. Omission of null, undefined, empty, and default values according to the inclusion policy.
7. Merge and clear behavior for known and unknown parameter names.
8. Required and wrong-type validation messages.
9. Round trips where URL serialization followed by decoding preserves the intended typed state.
10. Shallow-copy behavior when callers rely on immutable nested state.

## Summary

State Url Converter Hooks is the translation layer between URL-friendly query state and typed, nested GraphQL variables. Its primary path is `urlParamsToVariables` for decoding and `variablesToUrlParams` for encoding. The remaining helpers provide coercion, safe nested access, mapped updates, clearing, and lightweight validation. The module remains deterministic and stateless, leaving routing, schema construction, persistence, and server validation to its callers and neighboring state utilities.

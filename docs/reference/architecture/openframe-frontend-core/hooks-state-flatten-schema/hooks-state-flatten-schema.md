# Hooks State Flatten Schema

The Hooks State Flatten Schema module provides the schema-normalization layer for URL-backed GraphQL state. It converts top-level GraphQL query variables and nested GraphQL input objects into a flat collection of URL parameter definitions. The resulting definitions preserve the original GraphQL variable path while giving URL state handlers a simple parameter name, JavaScript type, default value, and required or array metadata.

The module is implemented in the OpenFrame frontend core library and consumed by applications through the `@flamingo-stack/openframe-frontend-core` package. Its source is [`flatten-schema.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/state/flatten-schema.ts).

## Purpose and Responsibilities

Hooks State Flatten Schema sits between GraphQL variable analysis and URL state conversion. It does not parse GraphQL documents, perform URL serialization, or execute queries. Instead, it produces and validates the intermediate schema required by those layers.

Its responsibilities are to:

- Keep scalar variables and top-level arrays addressable by their original variable names.
- Expand introspected GraphQL input-object fields into top-level URL parameters.
- Preserve the nested GraphQL destination through `graphqlPath`.
- Attach array and required metadata needed by URL state handling.
- Merge URL-parameter defaults without mutating the source schema.
- Detect duplicate URL parameter names before conversion begins.
- Expose lists of array-valued and required parameters for downstream consumers.

```mermaid
flowchart LR
    Query["GraphQL Query"] --> Parser["GraphQL Variable Parser"]
    Parser --> Variables["Variable Definitions"]
    Variables --> Flatten["Hooks State Flatten Schema"]
    Introspection["GraphQL Introspection"] --> Flatten
    Flatten --> Schema["Flattened Parameter Schema"]
    Schema --> Url["URL State Conversion"]
    Schema --> Validation["Schema Validation"]
```

## Module Architecture

The module has one data contract and five transformation or inspection operations:

| Component | Responsibility |
| --- | --- |
| `FlattenedParam` | Describes one URL parameter and its GraphQL destination. |
| `flattenQueryVariables` | Converts parsed GraphQL variables into a flat schema. |
| `mergeDefaults` | Adds or preserves default values for URL parameters. |
| `validateSchema` | Rejects duplicate URL parameter names. |
| `getArrayParams` | Lists parameters that represent arrays. |
| `getRequiredParams` | Lists parameters marked as required. |

The implementation is intentionally functional. `flattenQueryVariables` creates a new result, `mergeDefaults` creates a new result, and the inspection helpers return derived arrays. `validateSchema` is the only operation that signals failure by throwing an error.

## `FlattenedParam` Contract

`FlattenedParam` is the central representation used by the module:

| Property | Type | Meaning |
| --- | --- | --- |
| `urlParamName` | `string` | The parameter name exposed in the URL. |
| `graphqlPath` | `string` | The dot-separated path where the value belongs in GraphQL variables. |
| `type` | `JSType` | The JavaScript-oriented type used for URL handling. |
| `defaultValue` | `unknown` | Optional default value associated with the URL parameter. |
| `required` | `boolean` | Whether the parameter is required by the GraphQL definition. |
| `isArray` | `boolean` | Whether the parameter represents an array value. |

For a nested input field, `urlParamName` is the field name while `graphqlPath` retains the parent variable. For example, a field named `severity` inside a variable named `filter` becomes `severity` at the URL boundary and `filter.severity` at the GraphQL boundary.

## Flattening Algorithm

`flattenQueryVariables(queryVariables, introspector)` processes each top-level variable independently.

### Primitive and Array Variables

When a variable is not an object, it remains at the top level. Its URL name and GraphQL path are both the original variable name. The type is copied directly unless the variable is marked as an array, in which case the URL-facing type becomes `array`.

For example, a `search` string and a `cursor` string remain `search` and `cursor`. A top-level array remains addressable by its variable name and retains `isArray: true`.

### Nested Input Objects

When a variable has type `object`, the function attempts to expand it by using the supplied `GraphQLIntrospector`:

1. Check whether introspection is loaded.
2. Check whether the declared GraphQL input type exists.
3. Read the input object's fields.
4. Create one flattened parameter for each field.
5. Use the field name as the URL parameter name.
6. Prefix the field name with the parent variable name for `graphqlPath`.

A nested value such as `filter.severity` therefore becomes a URL parameter named `severity` while remaining nested when reconstructed for GraphQL execution.

### Introspection Fallback

If the introspector is not loaded or does not contain the declared input type, the object is not expanded. Instead, the original variable is retained as one object-valued parameter:

- `urlParamName` remains the variable name.
- `graphqlPath` remains the variable name.
- `type` is `object`.
- `isArray` is `false`.
- The top-level variable's `required` flag is preserved.

This fallback prevents the flattening step from inventing field mappings when the schema is unavailable. Downstream code must then handle the object manually.

```mermaid
flowchart TD
    Start["Read Variable Definition"] --> ObjectCheck{"Is Type Object?"}
    ObjectCheck -->|"No"| Keep["Keep Variable at Top Level"]
    ObjectCheck -->|"Yes"| Loaded{"Introspection Loaded and Type Found?"}
    Loaded -->|"Yes"| Fields["Read Input Object Fields"]
    Fields --> Expand["Create One Parameter per Field"]
    Loaded -->|"No"| Fallback["Keep Object as Top-Level Parameter"]
    Keep --> Next["Process Next Variable"]
    Expand --> Next
    Fallback --> Next
```

## Default Handling

`mergeDefaults(schema, defaults)` returns a new schema in which each parameter receives a default value when one is supplied for the parameter's schema key.

The selection rule is:

- Use `defaults[key]` when it is not `undefined`.
- Otherwise preserve the parameter's existing `defaultValue`.

The function does not add new schema entries for keys that exist only in `defaults`. It only enriches parameters already present in the flattened schema. Because each parameter is copied with object spread, the input schema and its parameter objects are not mutated.

A default value of `null`, `false`, `0`, or an empty string is retained because only `undefined` means “not supplied.”

## Schema Validation

`validateSchema(schema)` checks that every `urlParamName` is unique. It maintains a `Set` while iterating through the schema values. If a name appears more than once, it throws:

```text
[FlattenSchema] Conflict: Multiple parameters map to URL param "<name>"
```

The check is important for nested input objects. Two different GraphQL paths can otherwise expose the same short field name, making URL-to-variable reconstruction ambiguous. Validation should be performed after flattening and before URL state conversion.

The validator checks URL names only. It does not validate GraphQL path syntax, JavaScript types, default-value compatibility, or whether required parameters have actually been supplied.

## Array and Required Parameter Queries

### `getArrayParams`

`getArrayParams(schema)` returns schema keys whose parameter has either:

- `type === 'array'`, or
- `isArray === true`.

This dual check supports both the normalized URL-facing type and the explicit array marker. The returned values are the schema keys, which normally match `urlParamName`, rather than the GraphQL paths.

These names can be used by URL conversion code to support repeated query values such as:

```text
?severity=error&severity=warning
```

### `getRequiredParams`

`getRequiredParams(schema)` returns schema keys whose `required` property is truthy. It does not inspect values or throw for missing parameters; it only reports the metadata declared in the schema.

## End-to-End Data Flow

The module commonly participates in a pipeline that begins with a GraphQL document and ends with URL-backed query variables.

```mermaid
sequenceDiagram
    participant Query as GraphQL Query
    participant Parser as Variable Parser
    participant Introspector as Schema Introspector
    participant Flatten as Flatten Schema
    participant Url as URL State Layer
    Query->>Parser: Extract variable definitions
    Parser-->>Flatten: Provide top-level variables
    Introspector-->>Flatten: Provide input-object fields
    Flatten->>Flatten: Flatten variables and nested fields
    Flatten->>Flatten: Merge defaults
    Flatten->>Flatten: Validate URL names
    Flatten-->>Url: Provide parameter metadata
    Url->>Url: Read or write URL values
```

## Example Transformation

Given parsed variables conceptually equivalent to the following:

```typescript
const queryVariables = {
  search: { type: 'string', required: false },
  filter: {
    type: 'object',
    graphqlTypeName: 'LogFilterInput',
    required: false,
  },
  cursor: { type: 'string', required: false },
}
```

If introspection reports `severity` and `toolType` as array fields of `LogFilterInput`, the flattened result is conceptually:

```typescript
const schema = {
  search: {
    urlParamName: 'search',
    graphqlPath: 'search',
    type: 'string',
    required: false,
    isArray: false,
  },
  severity: {
    urlParamName: 'severity',
    graphqlPath: 'filter.severity',
    type: 'array',
    required: false,
    isArray: true,
  },
  toolType: {
    urlParamName: 'toolType',
    graphqlPath: 'filter.toolType',
    type: 'array',
    required: false,
    isArray: true,
  },
  cursor: {
    urlParamName: 'cursor',
    graphqlPath: 'cursor',
    type: 'string',
    required: false,
    isArray: false,
  },
}
```

The corresponding URL can expose a flat representation while the GraphQL layer continues to use nested variables:

```text
?search=error&severity=critical&toolType=rmm&cursor=abc
```

## Relationship to Adjacent State Modules

Hooks State Flatten Schema is part of the state-management area of OpenFrame frontend core. The surrounding responsibilities are separated as follows:

- The GraphQL parser identifies variable names, types, requiredness, and array status from a query.
- The introspection layer supplies fields for GraphQL input-object types.
- Hooks State Flatten Schema converts that information into URL parameter metadata.
- URL conversion uses `urlParamName` for query-string interaction and `graphqlPath` for nested variable reconstruction.
- API-parameter hooks can use the flattened metadata to infer supported parameter values and write behavior.

The separation keeps schema discovery, flattening, URL conversion, and React hook behavior independently testable. This module should not be expanded to include URL parsing or GraphQL document parsing logic that belongs to those neighboring layers.

## Operational Considerations

### Parameter Name Collisions

Flattening uses short field names for URL parameters. If two nested objects contain the same field name, they can collide. Call `validateSchema` before using the result and resolve the naming policy at the schema or caller level if a collision is found.

### Missing Introspection

A missing or incomplete introspection result is not treated as an exception by `flattenQueryVariables`. The affected object remains top-level and is marked as `object`. Callers should recognize this fallback and avoid assuming that every nested field was flattened.

### Defaults and `undefined`

Defaults are selected by an `undefined` check, not a truthiness check. This preserves meaningful falsy values. A caller that needs to remove an inherited default must explicitly construct the desired schema or use a different defaulting policy.

### Requiredness Is Metadata

The module reports required parameters but does not enforce them. Missing-value enforcement belongs to the consumer that reads or writes URL state, where the consumer has enough context to decide whether a required value is available.

### Mutation Safety

`mergeDefaults` returns copied parameter objects. Consumers can safely retain the original schema for comparison or reuse, but values nested inside `defaultValue` are not deep-cloned by this module.

## Testing Guidance

Tests for this module should cover:

- Scalar variables remaining at the top level.
- Top-level arrays receiving `type: 'array'` and `isArray: true`.
- Loaded input-object introspection producing nested `graphqlPath` values.
- Unloaded introspection producing the object fallback.
- Unknown GraphQL input types producing the same fallback.
- Defaults overriding existing values only when the new value is not `undefined`.
- Falsy defaults such as `false`, `0`, `null`, and `''` being preserved.
- Duplicate URL parameter names causing the documented conflict error.
- Array detection through either the type or the explicit array flag.
- Required parameter extraction without value validation.

## Summary

Hooks State Flatten Schema is a small but important boundary module. It transforms GraphQL-oriented variable metadata into a URL-oriented schema without losing the original nested paths. Its core invariants are unique URL parameter names, accurate GraphQL paths, preserved required and array metadata, and safe fallback behavior when introspection is unavailable. Downstream URL and API state utilities can rely on this normalized contract to serialize flat query parameters and reconstruct GraphQL variables consistently.

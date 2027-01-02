# State Flatten Schema Hooks

The **State Flatten Schema Hooks** module provides schema utilities for turning GraphQL query-variable definitions into a flat URL-parameter model. It is implemented in the OpenFrame frontend core library and consumed by this repository's web application through the `@flamingo-stack/openframe-frontend-core` artifact.

Although the module is grouped with state hooks, the documented implementation is a collection of pure TypeScript utilities. It does not use React state or effects. Its role is to bridge three representations:

- GraphQL variables, which may contain nested input objects.
- A flat URL query string, where parameters are easier to read, persist, and share.
- URL handling metadata, including JavaScript type, defaults, requiredness, and array behavior.

## Module Location and Ownership

The implementation is supplied by the OpenFrame OSS Library rather than defined locally in this repository.

- **Artifact:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** [`flatten-schema.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/state/flatten-schema.ts)
- **Local module group:** `openframe-frontend-core-hooks`
- **Primary neighboring state concerns:** GraphQL variable parsing, schema introspection, URL conversion, and API parameter handling

## Responsibilities

The module exposes six core components centered on a `FlattenedParam` record:

| Component | Responsibility |
| --- | --- |
| `FlattenedParam` | Describes the relationship between one URL parameter and one GraphQL variable path. |
| `flattenQueryVariables` | Converts top-level GraphQL variable definitions and input-object fields into flat parameter entries. |
| `mergeDefaults` | Adds URL-parameter defaults without replacing an existing default with `undefined`. |
| `validateSchema` | Detects duplicate URL parameter names. |
| `getArrayParams` | Lists schema keys representing array-valued parameters. |
| `getRequiredParams` | Lists schema keys marked as required. |

## Architecture Overview

The module sits between GraphQL metadata and URL-state utilities. A GraphQL parser supplies top-level variable definitions, while a `GraphQLIntrospector` supplies the fields of nested input objects. The resulting flattened schema can then be passed to URL conversion or API-parameter logic elsewhere in the frontend core library.

```mermaid
flowchart LR
    QueryText["GraphQL Query"] --> Parser["GraphQL Variable Parser"]
    Parser --> Variables["VariableDefinition Map"]
    Variables --> Flatten["flattenQueryVariables"]
    Introspection["GraphQLIntrospector"] --> Flatten
    Flatten --> Schema["Flattened Parameter Schema"]
    Defaults["Default Values"] --> Merge["mergeDefaults"]
    Schema --> Merge
    Merge --> Validate["validateSchema"]
    Validate --> UrlState["URL State Utilities"]
    Validate --> ApiParams["API Parameter Utilities"]
```

## Core Data Model

### `FlattenedParam`

`FlattenedParam` is the contract used by all utilities in the module.

| Property | Type | Meaning |
| --- | --- | --- |
| `urlParamName` | `string` | Name used in the URL query string, such as `severity`. |
| `graphqlPath` | `string` | Path back to the GraphQL variable, such as `filter.severity`. |
| `type` | `JSType` | JavaScript-oriented URL handling type, such as `string`, `number`, `boolean`, `array`, or `object`. |
| `defaultValue` | `unknown` | Optional value to use when the URL omits the parameter. |
| `required` | `boolean` | Whether the GraphQL variable or input field is non-null. |
| `isArray` | `boolean` | Whether the GraphQL definition is a list. |

The schema is represented as `Record<string, FlattenedParam>`. The record key normally matches `urlParamName`, but consumers should use the explicit `urlParamName` field when serializing parameters.

## Flattening Behavior

### Top-Level Primitive and Array Variables

Variables whose `type` is not `object` remain at the top level. Their GraphQL path and URL parameter name are both the variable name.

For example, a variable definition equivalent to `search: String` becomes a parameter with:

```typescript
{
  search: {
    urlParamName: 'search',
    graphqlPath: 'search',
    type: 'string',
    required: false,
    isArray: false,
  },
}
```

Top-level arrays remain top-level and are marked as arrays. The utility preserves the definition's `required` and `isArray` flags.

### Nested Input Objects

For a variable whose type is `object`, `flattenQueryVariables` attempts to expand its fields. Expansion occurs only when both conditions are true:

1. `introspector.isLoaded()` returns `true`.
2. `introspector.hasType(varDef.graphqlTypeName)` returns `true`.

Each discovered field becomes a top-level URL parameter. The field name is used as the URL parameter name, while the GraphQL path is composed from the parent variable and field name.

```text
GraphQL input: filter.severity
URL parameter: severity
GraphQL path: filter.severity
```

The field's type, requiredness, and list status come from `GraphQLIntrospector.getInputTypeFields`.

### Introspection Fallback

If introspection is unavailable or the named GraphQL type cannot be found, the object is not expanded. Instead, the original variable becomes an `object` parameter whose path and URL name are the variable name.

This fallback allows callers to retain the variable in the schema, but it signals that nested fields require manual handling by later URL-state code.

## Flattening Process

```mermaid
flowchart TD
    Start["Receive query variables and introspector"] --> Iterate["Visit each variable"]
    Iterate --> Primitive{{"Primitive or array?"}}
    Primitive -->|"Yes"| Keep["Create top-level parameter"]
    Primitive -->|"No"| Loaded{{"Introspection loaded and type exists?"}}
    Loaded -->|"Yes"| Fields["Read input-object fields"]
    Fields --> Expand["Create one parameter per field"]
    Loaded -->|"No"| Fallback["Keep object as top-level parameter"]
    Keep --> More{{"More variables?"}}
    Expand --> More
    Fallback --> More
    More -->|"Yes"| Iterate
    More -->|"No"| Result["Return flattened schema"]
```

## `flattenQueryVariables`

### Signature

```typescript
function flattenQueryVariables(
  queryVariables: Record<string, VariableDefinition>,
  introspector: GraphQLIntrospector,
): Record<string, FlattenedParam>
```

### Inputs

- `queryVariables`: Definitions extracted from a GraphQL query. Each definition includes its JavaScript type, GraphQL type name, requiredness, and array status.
- `introspector`: Schema-aware helper used to inspect input-object fields.

### Output Example

Given top-level variables named `search`, `filter`, and `cursor`, where `filter` refers to an introspected `LogFilterInput`, the output has the following shape:

```typescript
{
  search: {
    urlParamName: 'search',
    graphqlPath: 'search',
    type: 'string',
  },
  severity: {
    urlParamName: 'severity',
    graphqlPath: 'filter.severity',
    type: 'array',
    isArray: true,
  },
  toolType: {
    urlParamName: 'toolType',
    graphqlPath: 'filter.toolType',
    type: 'array',
    isArray: true,
  },
  cursor: {
    urlParamName: 'cursor',
    graphqlPath: 'cursor',
    type: 'string',
  },
}
```

The corresponding URL can use flat keys such as:

```text
?search=error&severity=critical&toolType=rmm&cursor=abc
```

### Scope of Flattening

The implementation expands one level of input-object fields. It does not recursively inspect nested input objects inside those fields. A nested field returned as `object` remains represented as one parameter entry.

## Default Values

### `mergeDefaults`

```typescript
function mergeDefaults(
  schema: Record<string, FlattenedParam>,
  defaults: Record<string, unknown>,
): Record<string, FlattenedParam>
```

`mergeDefaults` creates a new schema record and shallow-copies every parameter. If `defaults[key]` is not `undefined`, it becomes the parameter's `defaultValue`; otherwise, an existing `defaultValue` is retained.

The function does not mutate the input schema or the individual parameter records. It also applies defaults by schema key, not by `graphqlPath` or by a separately searched URL name.

```mermaid
flowchart LR
    SchemaInput["Flattened schema"] --> Copy["Copy each parameter"]
    DefaultsInput["Defaults by schema key"] --> Choose["Choose default"]
    Copy --> Choose
    Choose --> ResultSchema["New schema with defaultValue"]
```

A default explicitly set to `undefined` is treated as absent. Defaults such as `false`, `0`, an empty string, or an empty array are preserved because the implementation checks for `undefined` rather than truthiness.

## Schema Validation

### `validateSchema`

```typescript
function validateSchema(schema: Record<string, FlattenedParam>): void
```

`validateSchema` scans every parameter's `urlParamName` and throws when two entries use the same URL name:

```text
[FlattenSchema] Conflict: Multiple parameters map to URL param "severity"
```

The function returns `void` when no duplicate is found. It does not validate types, defaults, GraphQL paths, required values, or whether a parameter key matches `urlParamName`.

### Validation Timing

A typical caller should validate after flattening and after applying defaults:

```typescript
const schema = flattenQueryVariables(queryVariables, introspector);
const schemaWithDefaults = mergeDefaults(schema, defaults);
validateSchema(schemaWithDefaults);
```

In practice, validation is especially important when multiple input objects contain fields with the same name. The flattening function uses field names as URL names, so an application should not assume that distinct GraphQL paths remain distinct after flattening.

## Array and Required Parameter Queries

### `getArrayParams`

```typescript
function getArrayParams(schema: Record<string, FlattenedParam>): string[]
```

Returns the record keys for parameters where either `type === 'array'` or `isArray` is truthy. This list can guide URL serializers that support repeated query values, for example:

```text
?severity=error&severity=warning
```

The function returns schema keys rather than reading `urlParamName` from each value. With the normal schema shape these are identical, but callers that construct custom records should account for the distinction.

### `getRequiredParams`

```typescript
function getRequiredParams(schema: Record<string, FlattenedParam>): string[]
```

Returns the record keys whose `required` property is truthy. This is a metadata query only: the function does not throw, fill values, or validate a URL. A separate URL or API validation layer must enforce the returned requirements.

## Component Interaction

```mermaid
sequenceDiagram
    participant Caller as "State Consumer"
    participant Parser as "GraphQL Parser"
    participant Introspector as "GraphQL Introspector"
    participant Flatten as "Schema Flattening"
    participant Validator as "Schema Validator"
    participant Url as "URL State Consumer"
    Caller->>Parser: Extract variable definitions
    Caller->>Introspector: Load or reuse GraphQL schema
    Parser-->>Caller: VariableDefinition map
    Caller->>Flatten: flattenQueryVariables(map, introspector)
    Flatten->>Introspector: Inspect input-object fields when needed
    Introspector-->>Flatten: Field definitions
    Flatten-->>Caller: Flattened parameter schema
    Caller->>Flatten: mergeDefaults(schema, defaults)
    Caller->>Validator: validateSchema(schema)
    Validator-->>Caller: Success or conflict error
    Caller->>Url: Read or write URL parameters using schema
```

## Integration Considerations

### Schema Availability

The quality of flattening depends on introspection state. A loaded, matching schema produces field-level entries. A missing schema produces an object-level fallback. Consumers should decide whether that fallback is acceptable or whether they need to delay URL-state initialization until introspection completes.

### URL Name Collisions

Flattening uses field names without the parent variable name. For example, `ticket.status` and `device.status` would both request the URL name `status`. Call `validateSchema` and handle its exception before serializing or applying URL state.

### GraphQL Requiredness Versus URL Requiredness

The `required` flag is copied from GraphQL metadata. It describes the variable or input field's non-null status, not whether the current page must include the value in its URL. A caller may use `getRequiredParams` as input to a broader policy, but should not treat it as complete request validation.

### Nested Input Objects

Only the first input-object level is flattened. Recursive GraphQL input structures need an additional transformation strategy or a URL converter that understands object-valued parameters.

### Mutation and Identity

All three transformation utilities return new records. `validateSchema`, `getArrayParams`, and `getRequiredParams` are read-only operations. No utility mutates the caller's schema, defaults object, or parameter entries.

## Recommended Processing Order

```mermaid
flowchart TD
    Query["GraphQL query"] --> Extract["Extract variables"]
    Extract --> Introspect["Ensure schema is available"]
    Introspect --> FlattenStep["Flatten variables"]
    FlattenStep --> DefaultsStep["Merge defaults"]
    DefaultsStep --> ValidateStep["Validate URL names"]
    ValidateStep --> Arrays["Determine array parameters"]
    ValidateStep --> Required["Determine required parameters"]
    Arrays --> Serialize["URL serialization or parsing"]
    Required --> Serialize
```

1. Extract `VariableDefinition` values from the query.
2. Make a `GraphQLIntrospector` available when nested input fields should be expanded.
3. Call `flattenQueryVariables`.
4. Call `mergeDefaults` if the page has URL-state defaults.
5. Call `validateSchema` before relying on the schema for URL serialization.
6. Use `getArrayParams` and `getRequiredParams` to provide focused metadata to downstream state logic.

## Testing Guidance

Tests for this module should cover both successful transformations and boundary behavior:

- Primitive top-level variables retain their names and paths.
- Top-level list variables are reported as arrays.
- Loaded input-object types expand into field-level parameters.
- Unloaded or unknown input-object types use the object fallback.
- Required and array flags are preserved from variable and field definitions.
- Defaults preserve existing values when the supplied default is `undefined`.
- Falsy defaults such as `false` and `0` are not discarded.
- Duplicate URL names cause `validateSchema` to throw the documented conflict error.
- `getArrayParams` recognizes both array type and the `isArray` flag.
- `getRequiredParams` returns only required schema keys.
- Nested input objects are not assumed to be recursively flattened.

## Operational Summary

State Flatten Schema Hooks provides the metadata layer needed to make GraphQL-backed page state addressable through compact, shareable URL parameters. It delegates GraphQL structure discovery to `GraphQLIntrospector`, converts the discovered structure into `FlattenedParam` records, optionally applies defaults, and exposes focused checks for conflicts, arrays, and required values.

The module is intentionally lightweight: it does not fetch data, serialize URLs, execute GraphQL operations, or enforce required values itself. Those responsibilities remain with the surrounding state and API utilities that consume the flattened schema.

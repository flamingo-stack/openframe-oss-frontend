# State Query Params Hooks

The State Query Params Hooks module provides the `useQueryParams` React hook from the OpenFrame frontend core library. It turns GraphQL query variable definitions into URL-backed state, allowing filter, search, pagination, and other query inputs to be shared through links, restored on navigation, and passed directly to a GraphQL client.

The implementation belongs to the `@flamingo-stack/openframe-frontend-core` dependency consumed by OpenFrame OSS Frontend applications. The source is available in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/state/use-query-params.ts).

## Purpose and Scope

State Query Params Hooks coordinates four concerns:

- Extracting GraphQL variable definitions from a `DocumentNode`.
- Optionally introspecting the GraphQL schema to expand input-object variables.
- Converting between flat URL parameters and nested GraphQL variables.
- Updating the browser URL without a page reload or additional history entry.

The hook is client-side code. It uses the repository's navigation shim for `useRouter` and `useSearchParams`, so applications can use the same contract across supported embedding and application environments.

## Architecture Overview

```mermaid
flowchart LR
    Query["GraphQL DocumentNode"] --> Parser["GraphQL AST Parser"]
    Endpoint["GraphQL Introspection Endpoint"] --> Introspector["Schema Introspector"]
    Parser --> Flattener["Schema Flattener"]
    Introspector --> Flattener
    Defaults["Defaults and Parameter Mapping"] --> Flattener
    Flattener --> Schema["Validated Flattened Schema"]
    Url["Browser Search Parameters"] --> Reader["URL to Variables Converter"]
    Schema --> Reader
    Reader --> Variables["GraphQL Variables"]
    Variables --> Writer["Variables to URL Converter"]
    Schema --> Writer
    Writer --> Router["Router Replace"]
    Router --> Url
    Hook["useQueryParams Hook"] --> Parser
    Hook --> Introspector
    Hook --> Flattener
    Hook --> Reader
    Hook --> Writer
    Hook --> Router
```

The hook is the orchestration layer. Parsing, schema flattening, introspection, and URL conversion are separate state helpers in the OpenFrame frontend core library.

## Core Components

### `useQueryParams`

`useQueryParams` is the public hook. It accepts a GraphQL `DocumentNode` and an optional `UseQueryParamsOptions` object, then returns the current variables, raw parameters, schema, mutation helpers, and initialization status.

The hook performs initialization in an effect:

1. Parse variable definitions from the query AST.
2. Fetch and cache the GraphQL schema unless introspection is disabled or already loaded.
3. Flatten variable definitions into URL-oriented parameter descriptors.
4. Apply custom URL names and default values.
5. Validate URL parameter-name uniqueness.
6. Publish the schema and mark the hook ready.

Initialization failures are stored in `error`; the asynchronous initializer does not reject to the caller. If a query changes while initialization is in flight, the previous run is cancelled so an obsolete schema cannot overwrite the new query's schema.

### `UseQueryParamsOptions`

| Option | Type | Behavior |
| --- | --- | --- |
| `defaultValues` | `GraphQLVariables` | Values used when corresponding URL parameters are absent. |
| `introspectionEndpoint` | `string` | Overrides the default GraphQL endpoint used for introspection. |
| `introspectionHeaders` | `Record<string, string>` | Headers sent with the introspection request, such as authentication headers. |
| `skipIntrospection` | `boolean` | Uses AST information only and does not fetch the schema. Nested input types are not expanded without schema information. |
| `paramMapping` | `Record<string, string>` | Renames flattened schema keys and their URL parameter names. |
| `debug` | `boolean` | Enables diagnostic logging during initialization, conversion, and URL updates. |

The default introspection endpoint is derived from `NEXT_PUBLIC_API_URL` with `/graphql` appended when that environment value is available in a browser context.

### `UseQueryParamsReturn`

| Member | Description |
| --- | --- |
| `variables` | GraphQL variables derived from the current URL and defaults. |
| `params` | Raw URL values before conversion. Repeated keys are represented as arrays in URL order. |
| `schema` | Flattened parameter descriptors used for conversion and validation. |
| `setParam` | Merges and writes one parameter value. |
| `setParams` | Merges and writes multiple parameter values. |
| `clearParams` | Removes selected parameters from the generated URL. |
| `resetParams` | Removes all search parameters while preserving the current pathname. |
| `isReady` | Indicates that schema initialization completed successfully. |
| `isLoading` | Indicates that initialization is still in progress. |
| `error` | Initialization error, or `null` when no initialization error occurred. |

## Query Parsing and Schema Construction

### GraphQL Variable Extraction

The GraphQL parser visits every `VariableDefinition` node in the supplied query. For each variable it records:

- The variable name.
- A JavaScript-oriented type such as `string`, `number`, `boolean`, or `object`.
- Whether the variable is non-null and therefore required.
- Whether the variable is a list.
- The original GraphQL type name.

Primitive variables remain top-level parameters. For example, a `String` variable named `search` becomes a parameter whose GraphQL path and URL name are both `search`.

### Input-Object Flattening

When introspection is available and a variable is an input object, the schema flattener reads that input type's fields and creates a URL parameter for each field. The field retains a nested GraphQL path even though its URL representation is flat.

For example, a variable named `filter` with a `LogFilterInput` field named `severity` can be represented as follows:

```text
URL parameter: severity
GraphQL path: filter.severity
```

If introspection is unavailable, the input object remains a top-level object parameter. This fallback preserves the variable but does not discover or flatten its nested fields.

### Defaults, Mapping, and Validation

The schema is processed in this order:

1. Flatten variable definitions.
2. Apply `paramMapping`, when supplied.
3. Merge `defaultValues` into parameter descriptors.
4. Validate that no two descriptors use the same URL parameter name.

A mapping changes the URL-facing name while retaining the parameter's GraphQL path. A collision causes initialization to fail with a schema conflict error rather than allowing ambiguous URL state.

## Introspection and Caching

The shared `GraphQLIntrospector` fetches the standard GraphQL introspection query with a `POST` request. It sends `Content-Type: application/json` plus any configured headers. A successful response is converted into a client schema and cached in browser local storage.

The cache uses:

- Cache key: `graphql-schema-cache-v1`.
- Cache lifetime: 24 hours.
- Schema cache version: `1.0.0`.

A cached schema is used when it is valid and within its lifetime. If cache parsing or schema construction fails, the introspector attempts a fresh request. If the request fails during `useQueryParams` initialization, the hook logs the failure and continues with AST-only flattening rather than failing solely because nested type metadata is unavailable.

## URL and GraphQL State Conversion

```mermaid
flowchart TD
    Search["Current URL Search Parameters"] --> Read["Read Parameters by Schema"]
    Read --> Coerce["Coerce Scalar and Array Values"]
    Coerce --> Nest["Set Values at GraphQL Paths"]
    Defaults["Default Values"] --> Merge["Merge Defaults with URL Values"]
    Nest --> Merge
    Merge --> Current["Current GraphQL Variables"]
    Current --> Update["setParam, setParams, or clearParams"]
    Update --> MergeValues["Merge Requested Changes"]
    MergeValues --> Serialize["Serialize Values by Schema"]
    Serialize --> NewUrl["New URLSearchParams"]
    NewUrl --> Replace["router.replace with scroll disabled"]
    Replace --> Search
```

### URL to Variables

For every schema entry, the converter reads either one value or all repeated values depending on whether the parameter is an array. Values are coerced according to the flattened type and placed at the descriptor's GraphQL path.

Absent URL values use a descriptor default when one exists. The hook then merges the URL-derived variables over the hook's top-level `defaultValues`, so explicit URL state takes precedence over defaults.

### Variables to URL

When writing state, the converter reads each value using its GraphQL path. Values that should not be represented in the URL are omitted. Arrays are serialized as repeated keys, for example:

```text
?tag=security&tag=network
```

Scalar values are serialized as one key-value pair. The resulting `URLSearchParams` is passed to the router and does not trigger a full page reload.

### Repeated Raw Parameters

The returned `params` member is independent of GraphQL conversion. It iterates over the current search parameters and preserves repeated values in order:

```text
?status=open&status=pending&search=error
```

becomes:

```json
{
  "status": ["open", "pending"],
  "search": "error"
}
```

## Update Operations

### Setting One Parameter

`setParam(key, value)` first verifies that the schema is ready. It merges the requested value with the current variables, serializes the merged result using the schema, and replaces the current URL.

Calls made before readiness are ignored with a warning. Conversion errors are caught and logged without propagating through the component render.

### Setting Multiple Parameters

`setParams(updates)` follows the same process as `setParam` but accepts a record of updates. It is useful when a user action changes several filters or query controls together.

### Clearing Parameters

`clearParams(keys)` removes selected values from the current variable state before serialization. The resulting URL retains unrelated parameters that remain included by the schema.

### Resetting Parameters

`resetParams()` replaces the current URL with only its pathname. It therefore clears all search parameters, including parameters not represented in the current schema, while preserving the current route and disabling scroll behavior.

## Interaction and Lifecycle

```mermaid
sequenceDiagram
    participant View as "Filter View"
    participant Hook as "useQueryParams"
    participant Parser as "GraphQL Parser"
    participant Schema as "Schema and Flattener"
    participant Router as "Navigation Shim"
    participant Url as "Browser URL"
    View->>Hook: Call with DocumentNode and options
    Hook->>Parser: Extract variable definitions
    Hook->>Schema: Introspect and flatten when enabled
    Schema-->>Hook: Validated flattened schema
    Hook->>Url: Read current search parameters
    Url-->>Hook: Raw values
    Hook-->>View: Variables, params, schema, status
    View->>Hook: setParam or setParams
    Hook->>Router: replace serialized URL
    Router->>Url: Update search parameters
    Url-->>Hook: Updated search parameters
    Hook-->>View: Recomputed variables
```

The hook memoizes derived values and callbacks. Search parameters, schema readiness, defaults, and debug mode participate in the relevant memoization dependencies. Initialization-specific object options are kept in a ref so ordinary object literals for headers, mappings, or defaults do not repeatedly trigger introspection.

## Readiness and Error States

| State | Meaning | Recommended Consumer Behavior |
| --- | --- | --- |
| Loading | Query parsing or schema initialization is underway. | Avoid calling update methods and show a loading state if the page depends on converted variables. |
| Ready | The schema was created and validated. | Use `variables` with the GraphQL query and enable URL-backed controls. |
| Error | Initialization failed, such as an invalid query-derived schema or a parameter-name conflict. | Surface a recoverable error and avoid assuming `variables` has the intended schema. |
| Ready without introspection | Schema construction completed after introspection was skipped or unavailable. | Treat nested object parameters as unflattened unless the query itself supplies sufficient primitive information. |

Introspection failure alone is intentionally non-fatal. In that case, `isReady` can still become true using the AST-derived schema, while nested input-object support is reduced.

## Integration Pattern

A consuming page passes the same GraphQL document to `useQueryParams` and its GraphQL data hook. The returned variables can then be supplied directly to the query client.

```typescript
const { variables, setParam, isReady, isLoading, error } = useQueryParams(GET_LOGS_QUERY, {
  defaultValues: { search: '' },
});

const result = useQuery(GET_LOGS_QUERY, {
  variables,
  skip: !isReady,
});
```

The exact GraphQL client is outside this module's scope. The hook only produces and maintains the variables object and URL state.

## Design Considerations

### URL State Is the Shareable Source

Because updates are written to the URL, browser refreshes, copied links, and back-forward navigation can reproduce the selected query state. `router.replace` avoids adding a browser history entry for every filter change.

### Flat URL, Nested Variables

Flattening keeps URLs readable while preserving the nested structure expected by GraphQL. Each flattened descriptor records both the URL parameter name and the original GraphQL path, which makes the conversion reversible for supported types.

### Schema-Driven Coercion

Coercion is based on the flattened schema rather than ad hoc component logic. This keeps numeric, boolean, scalar, and repeated-array values consistent between reading and writing.

### Defensive Asynchronous Initialization

The initializer guards against stale asynchronous work. If the query changes before introspection and flattening finish, the superseded run cannot publish its schema or readiness state.

## Limitations and Operational Notes

- Nested input objects require successful introspection to expose their fields as individual URL parameters.
- `skipIntrospection` intentionally trades nested input flattening for avoiding a schema request.
- Parameter mappings must remain one-to-one after mapping; duplicate URL names cause validation failure.
- Update methods do nothing until `isReady` is true.
- The hook uses `window.location.pathname` when constructing reset and empty-query URLs, so these operations are intended for client-side execution.
- Introspection headers may contain authentication material and should be supplied through the application's established client configuration.
- The generic `TVariables` return type is a caller-selected view. The hook casts the generated object to that type and cannot independently verify the caller's type claim.

## Related State Components

The State Query Params Hooks module is part of the state hook family in OpenFrame frontend core. Its responsibilities are divided among the GraphQL parser, schema flattener, introspector, URL converter, API parameter hooks, and cursor pager hooks shown in the module tree. Those components provide adjacent capabilities, but `useQueryParams` is the public coordinator that combines query parsing, schema readiness, URL synchronization, and update operations for a consuming page.

# Hooks State Use Query Params

The Hooks State Use Query Params module provides a React hook for making GraphQL query variables shareable, bookmarkable, and restorable through URL query parameters. It derives a parameter schema from a GraphQL `DocumentNode`, optionally enriches nested input objects through GraphQL introspection, converts URL values into GraphQL variables, and exposes callbacks for updating or clearing URL state.

The implementation is supplied by the OpenFrame Frontend Core library and consumed by this repository's web application. Source: [OpenFrame Frontend Core `use-query-params.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/state/use-query-params.ts).

## Purpose And Scope

Hooks State Use Query Params is intended for list, report, and search screens whose filters are represented as GraphQL variables. It centralizes four concerns:

- Discovering variable names and GraphQL types from a query AST.
- Turning nested GraphQL input objects into flat URL keys when schema metadata is available.
- Coercing URL strings into values suitable for an Apollo or other GraphQL client request.
- Updating the URL without a full page reload or adding a browser-history entry for every filter change.

The hook manages URL state; it does not execute the GraphQL query, fetch business data, or validate server-side authorization.

## Module Architecture

The hook is an orchestration layer over five responsibilities: React and router state, GraphQL AST parsing, optional schema introspection, schema flattening, and URL conversion.

```mermaid
flowchart LR
    Query["GraphQL DocumentNode"] --> Parser["AST Variable Parser"]
    Parser --> Flatten["Schema Flattener"]
    Introspect["GraphQL Introspector"] --> Flatten
    Options["Hook Options"] --> Flatten
    Flatten --> Schema["Flattened Parameter Schema"]
    Search["Browser Search Params"] --> ConvertIn["URL To Variables"]
    Schema --> ConvertIn
    ConvertIn --> Variables["GraphQL Variables"]
    Variables --> Update["Parameter Updates"]
    Update --> ConvertOut["Variables To URL Params"]
    Schema --> ConvertOut
    ConvertOut --> Router["Router Replace"]
    Router --> Search
```

### Core Components

#### `useQueryParams`

The `useQueryParams` hook owns lifecycle, memoization, URL reads, URL writes, and the public return object. It initializes a schema once for the current query and protects asynchronous initialization with cancellation state so a superseded query cannot overwrite the schema for a newer query.

#### `UseQueryParamsOptions`

The options object configures default values, introspection, authentication headers, custom URL names, and debug logging.

| Option | Type | Behavior |
| --- | --- | --- |
| `defaultValues` | `GraphQLVariables` | Values used when a URL parameter is absent and as the pre-initialization fallback. |
| `introspectionEndpoint` | `string` | Overrides the default GraphQL introspection endpoint. |
| `introspectionHeaders` | `Record<string, string>` | Headers sent with the introspection request. |
| `skipIntrospection` | `boolean` | Uses only AST information. Nested input objects are not expanded without schema metadata. |
| `paramMapping` | `Record<string, string>` | Replaces generated URL parameter names. |
| `debug` | `boolean` | Enables diagnostic logging for initialization, conversion, and URL updates. |

#### `UseQueryParamsReturn`

The return value contains the current state and mutation operations:

| Member | Description |
| --- | --- |
| `variables` | GraphQL variables ready to pass to a query client. |
| `params` | Raw URL values. Repeated keys become arrays in URL order. |
| `schema` | The flattened URL-to-GraphQL mapping. |
| `setParam` | Updates one parameter. |
| `setParams` | Updates multiple parameters atomically. |
| `clearParams` | Removes selected parameters from the generated URL. |
| `resetParams` | Removes all query parameters from the current path. |
| `isReady` | Indicates that schema construction completed successfully. |
| `isLoading` | Indicates that initialization is still in progress. |
| `error` | Initialization error, or `null` when no initialization error occurred. |

## Initialization Flow

Initialization runs when the query, introspection endpoint, introspection mode, or debug setting changes. The flow extracts variable definitions, loads introspection when needed, flattens the schema, applies mapping and defaults, validates URL-name uniqueness, and publishes the ready state.

```mermaid
flowchart TD
    Start["Hook Mounts Or Query Changes"] --> Parse["Extract Variable Definitions"]
    Parse --> NeedIntrospection{{"Introspection Enabled And Not Loaded?"}}
    NeedIntrospection -->|"Yes"| Endpoint{{"Endpoint Available?"}}
    Endpoint -->|"Yes"| Fetch["Fetch Or Load Cached Schema"]
    Endpoint -->|"No"| Flatten["Flatten Query Variables"]
    Fetch --> Flatten
    NeedIntrospection -->|"No"| Flatten
    Flatten --> Mapping["Apply Parameter Mapping"]
    Mapping --> Defaults["Merge Default Values"]
    Defaults --> Validate["Validate URL Names"]
    Validate --> Ready["Publish Schema And Set Ready"]
    Validate --> Failure["Store Initialization Error"]
```

### Query AST Parsing

The parser visits every GraphQL variable definition and records:

- Variable name.
- Base GraphQL type mapped to a JavaScript-oriented type such as `string`, `number`, `boolean`, or `object`.
- Whether the variable is non-null.
- Whether the variable is a list.
- The original GraphQL type name.

Primitive variables and lists remain top-level parameters. For example, a `search: String` variable initially maps to the URL key `search` and GraphQL path `search`.

### Optional GraphQL Introspection

The shared `GraphQLIntrospector` fetches a standard GraphQL introspection document with a POST request. It caches the resulting schema in local storage for up to 24 hours and reuses the in-memory schema for later hook instances.

When introspection is available, an input object such as `LogFilterInput` is inspected field by field. This allows a variable such as `filter: LogFilterInput` to expose URL keys like `severity` while preserving the GraphQL path `filter.severity`.

If introspection is disabled, no endpoint is available, or fetching fails, initialization continues. In that degraded mode, an input object remains a top-level object parameter and nested fields are not automatically flattened. A fetch failure is logged as a warning rather than returned as the hook's initialization error.

### Flattened Parameter Schema

Each `FlattenedParam` describes one URL-facing value:

| Field | Meaning |
| --- | --- |
| `urlParamName` | Name read from and written to the URL. |
| `graphqlPath` | Dot-separated path where the value belongs in the variables object. |
| `type` | JavaScript-oriented conversion type. |
| `defaultValue` | Optional fallback when the URL omits the parameter. |
| `required` | Whether the GraphQL definition requires a value. |
| `isArray` | Whether repeated URL values should be treated as a list. |

Custom mappings replace both the schema key used by update methods and the `urlParamName`. The validator rejects collisions where two schema entries would write the same URL key.

## URL And GraphQL Data Flow

The hook reads the router's current search parameters and converts only keys known to the schema. It then merges URL-derived values over defaults, giving explicit URL values precedence.

```mermaid
sequenceDiagram
    participant View as "Filter View"
    participant Hook as "useQueryParams"
    participant URL as "Browser URL"
    participant Client as "GraphQL Client"
    View->>Hook: "Read variables and schema"
    Hook->>URL: "Read search parameters"
    URL-->>Hook: "Raw string and repeated values"
    Hook->>Hook: "Coerce values and set nested paths"
    Hook-->>Client: "GraphQL variables"
    View->>Hook: "setParam or setParams"
    Hook->>Hook: "Merge update with current variables"
    Hook->>Hook: "Serialize according to schema"
    Hook->>URL: "router.replace(path and query, scroll false)"
    URL-->>Hook: "Updated search parameters"
```

### Reading URL Values

For scalar parameters, the converter reads the first value for a key. For array parameters, it reads every occurrence with `getAll`, preserving URL order. Values are coerced according to the schema before being placed at their GraphQL paths.

For an input query with a nested filter, the resulting shape can be conceptually represented as follows:

```typescript
const variables = {
  search: "error",
  filter: {
    severity: ["critical"],
  },
};
```

The corresponding URL can use a flat representation such as `?search=error&severity=critical` when introspection has exposed `filter.severity` as a flattened field.

### Writing URL Values

`setParam` and `setParams` merge updates with the current variables, serialize every included schema value, and call `router.replace`. The update is shallow and preserves the current pathname. It does not reload the page and does not add a history entry for each filter change.

Arrays use repeated keys, for example:

```text
?tag=security&tag=network
```

Empty, null, undefined, and otherwise excluded values are omitted by the URL converter. This makes clearing a value equivalent to removing its query key.

### Clearing And Resetting

`clearParams` sets selected GraphQL paths to `undefined` before serialization, so those values disappear from the URL while unrelated parameters remain. `resetParams` bypasses schema conversion and replaces the current pathname with no query string, removing all URL parameters.

## State And Lifecycle Behavior

### Loading And Ready States

The initial render starts with `isLoading: true` and `isReady: false`. Until schema construction completes, `variables` returns the configured defaults and update operations warn and return without changing the URL.

After successful initialization:

1. `schema` contains the validated flattened mapping.
2. `isReady` becomes `true`.
3. `isLoading` becomes `false`.
4. URL values are converted into the returned `variables` object.

If schema construction throws, the hook stores an `Error` in `error` and ends loading without marking the schema ready.

### Cancellation And Query Changes

Initialization is asynchronous because introspection may require a network request. Each run has a cancellation flag. Cleanup marks the run cancelled, preventing stale schema, ready, or loading updates from winning a race after the query changes.

The latest introspection headers, parameter mapping, and defaults are held in a ref. This avoids restarting introspection merely because a calling component creates a new object literal on render, while still allowing the initializer to use current option values.

### Memoization And Stable Updates

The hook memoizes defaults, converted variables, raw parameter extraction, and callback functions. This reduces unnecessary conversion work and keeps consumers from receiving new derived values when their inputs have not changed.

## Integration Example

The typical consumer supplies a GraphQL document, passes the returned variables to its data hook, and binds controls to the update methods.

```typescript
const LOGS_QUERY = gql`
  query GetLogs($search: String, $filter: LogFilterInput) {
    logs(search: $search, filter: $filter) {
      id
      message
    }
  }
`;

function LogsPage() {
  const queryParams = useQueryParams(LOGS_QUERY, {
    defaultValues: { search: "" },
    paramMapping: { severity: "level" },
  });

  const { data } = useQuery(LOGS_QUERY, {
    variables: queryParams.variables,
    skip: !queryParams.isReady,
  });

  if (queryParams.isLoading) {
    return <LoadingState />;
  }

  if (queryParams.error) {
    return <ErrorState error={queryParams.error} />;
  }

  return (
    <LogsTable
      data={data}
      search={queryParams.params.search ?? ""}
      onSearchChange={value => queryParams.setParam("search", value)}
      onSeverityChange={value => queryParams.setParam("level", value)}
      onReset={() => queryParams.resetParams()}
    />
  );
}
```

The example uses `level` for the mapped URL key. Consumers should use the mapped key when calling `setParam`, because the update methods look up entries by the keys exposed in the final schema.

## Dependencies And System Boundaries

Hooks State Use Query Params is part of the published `@flamingo-stack/openframe-frontend-core` package, consumed by this application at the pinned package URL recorded in the repository ecosystem metadata. Its runtime dependencies for this module are:

- React hooks for state, effects, memoization, callbacks, and refs.
- The GraphQL `DocumentNode` type and AST visitor utilities in the library's parser.
- The library's Next navigation embed shim for `useRouter` and `useSearchParams`.
- The sibling schema flattener, GraphQL parser, introspector, and URL converter modules in OpenFrame Frontend Core.

The hook does not depend on a particular GraphQL client. Its `variables` result is deliberately shaped so it can be passed to Apollo Client or another client that accepts GraphQL variables.

## Operational Considerations

### Introspection Availability

Use `skipIntrospection` when the query contains only scalar or list variables, or when an application cannot make an authenticated introspection request. For nested input objects, introspection provides the metadata required for convenient flat URL keys.

If introspection is protected, provide `introspectionHeaders`. The introspector sends these headers only with the schema request and caches the successful result locally.

### URL Stability

Treat parameter names as part of the screen's deep-link contract. Changing a generated name or a `paramMapping` entry can invalidate shared links and bookmarks. Use explicit mappings when a stable public URL vocabulary is important.

### Defaults And Security

Defaults are merged into the variables object when a URL key is absent, but they are not necessarily written into the URL until an update serializes them. Do not place secrets, access tokens, or sensitive records in query parameters: URLs can be copied, logged, cached, and displayed in browser history or analytics systems.

### Error Handling

Initialization failures are exposed through `error`. Introspection fetch failures are intentionally recoverable and fall back to AST-only behavior, so applications should not assume that a missing `error` means nested input flattening succeeded. Inspect `isReady` and `schema` before enabling controls that rely on introspected nested fields.

## Testing Guidance

Tests for consumers of Hooks State Use Query Params should cover:

- Scalar values read from the URL and passed to the GraphQL client.
- Repeated keys becoming arrays in URL order.
- Nested input paths produced through introspection.
- Default values when parameters are absent.
- Custom parameter mappings and mapping collisions.
- `setParam`, `setParams`, `clearParams`, and `resetParams` URL behavior.
- Updates attempted before `isReady`.
- Introspection failure and AST-only fallback.
- Query changes during an in-flight introspection request.
- Preservation of the pathname and suppression of scroll changes during router replacement.

A useful test arrangement mocks the navigation shim's search parameters and router replacement function, then asserts both the generated variables and the exact query string passed to `router.replace`.

## Limitations

- The module flattens input-object fields exposed by the introspector at one input-object field level; it is not a general-purpose arbitrary-depth URL serializer.
- Without introspection, nested input objects remain object-valued parameters and require manual handling by the caller.
- The hook only serializes parameters present in its generated schema. Unknown URL keys remain visible in the raw browser URL but do not enter `variables`.
- Required GraphQL metadata is recorded and schema names are validated, but the hook does not replace server-side GraphQL validation.
- URL values are inherently string-based and should be treated as untrusted input even after client-side coercion.

## Summary

Hooks State Use Query Params turns a GraphQL query definition into a bidirectional URL-state adapter. AST parsing establishes the variable vocabulary, optional introspection expands nested input types, schema flattening defines URL names and GraphQL paths, and URL conversion keeps the browser location synchronized with GraphQL variables. Its public API separates raw URL state, converted variables, readiness, and mutation operations so screens can build stable, shareable filter and search experiences without coupling URL mechanics to data-fetching code.

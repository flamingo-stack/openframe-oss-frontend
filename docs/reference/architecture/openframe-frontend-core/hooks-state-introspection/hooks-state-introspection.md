# Hooks State Introspection

The Hooks State Introspection module provides runtime GraphQL schema discovery for URL-backed application state. It fetches an authenticated GraphQL introspection result, converts that result into a client-side schema, and exposes input-object field metadata to the state-management pipeline.

The module is implemented by `GraphQLIntrospector` and a shared `introspector` instance in the OpenFrame Frontend Core library. The consuming application receives the library artifact at the pinned package URL recorded for this repository. The implementation source is [introspection.ts in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/state/introspection.ts).

## Purpose And Scope

Hooks State Introspection sits between a GraphQL API and the URL-state utilities that need to interpret query variables. Its responsibilities are to:

- Retrieve a schema through the standard GraphQL introspection query.
- Support authenticated endpoints by accepting caller-provided HTTP headers.
- Reuse a schema from memory or `localStorage` when the cached value is current.
- Reconstruct a usable `GraphQLSchema` with `buildClientSchema`.
- Describe fields on named GraphQL input-object types.
- Convert GraphQL scalar names into the JavaScript types expected by URL state handling.
- Report whether a schema or named type is available.
- Clear both the in-memory schema and persisted cache when a refresh is required.

The module does not execute business GraphQL queries, serialize URL parameters, or validate complete query-variable objects. Those concerns belong to the surrounding state utilities, which consume the field metadata produced here.

## Architectural Position

The module is part of the state-hook layer of OpenFrame Frontend Core. The introspector is deliberately stateful: one instance holds the reconstructed schema for the current runtime and coordinates access to the browser cache.

```mermaid
flowchart LR
    App["OpenFrame Application"] --> Shared["Shared introspector instance"]
    Shared --> Manager["GraphQLIntrospector"]
    Manager --> Cache["Memory and localStorage cache"]
    Manager --> Endpoint["Authenticated GraphQL endpoint"]
    Manager --> Schema["GraphQLSchema"]
    Schema --> Fields["Input field metadata"]
    Fields --> State["URL state utilities"]
```

### Library Ownership

The Hooks State Introspection implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. In this repository, it is a runtime library capability rather than an application-owned implementation. The library source link above is therefore the authoritative implementation reference.

The repository ecosystem records the following relevant dependency:

- Artifact: `@flamingo-stack/openframe-frontend-core`
- Pinned package source: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`

## Core Components

### `GraphQLIntrospector`

`GraphQLIntrospector` is the schema lifecycle manager. Each instance stores the currently reconstructed schema in a private field and provides methods for loading, querying, and invalidating it.

Its internal policy is:

- Cache key: `graphql-schema-cache-v1`.
- Cache lifetime: 24 hours.
- Cache format version: `1.0.0`.
- Schema representation in memory: `GraphQLSchema`.
- Schema representation in persistent storage: `IntrospectionQuery` plus timestamp and version.

The class is safe to call when browser storage is unavailable. Storage failures are logged and ignored rather than preventing a fresh schema from being used.

### `introspector`

`introspector` is the exported shared instance of `GraphQLIntrospector`. Applications can use it to keep schema state consistent across components without creating separate caches.

A typical lifecycle is:

1. Initialize the instance after authentication is available.
2. Call `fetchSchema` with the GraphQL endpoint and authorization headers.
3. Query readiness with `isLoaded` or inspect a named type with `hasType`.
4. Obtain input field metadata with `getInputTypeFields`.
5. Call `clearCache` after a schema-changing deployment, tenant switch, or explicit refresh requirement.

## Schema Loading Lifecycle

`fetchSchema` first attempts to restore a valid cached introspection result unless `skipCache` is true. If the cache is absent, expired, version-mismatched, malformed, or cannot be converted into a schema, the method performs a network request.

```mermaid
flowchart TD
    Start["fetchSchema called"] --> Skip{"Skip cache?"}
    Skip -->|"No"| Read["Read localStorage cache"]
    Skip -->|"Yes"| Request["POST introspection query"]
    Read --> Present{"Cache present and fresh?"}
    Present -->|"Yes"| BuildCached["Build GraphQLSchema from cache"]
    BuildCached --> CachedValid{"Schema built?"}
    CachedValid -->|"Yes"| Ready["Schema ready"]
    CachedValid -->|"No"| Request
    Present -->|"No"| Request
    Request --> Http["Validate HTTP response"]
    Http --> Payload["Parse data and errors"]
    Payload --> GraphErrors{"GraphQL errors or no data?"}
    GraphErrors -->|"Yes"| Failed["Log and throw error"]
    GraphErrors -->|"No"| BuildFresh["Build and persist GraphQLSchema"]
    BuildFresh --> Ready
```

### Cache Restoration

The cache loader performs the following checks:

1. Read the configured cache key from `localStorage`.
2. Parse the stored JSON as the module cache structure.
3. Reject entries whose version differs from `1.0.0`.
4. Return the introspection payload and timestamp to the caller.
5. Let `fetchSchema` reject entries older than 24 hours.

A valid cache entry still has to pass `buildClientSchema`. This protects the application from using a structurally valid JSON object that does not represent a buildable GraphQL schema.

### Network Request

The fresh request is a `POST` with:

- `Content-Type: application/json`.
- Any caller-provided headers, such as an authorization header.
- A JSON body containing the query returned by `getIntrospectionQuery`.

The response is accepted only when the HTTP status is successful, no GraphQL `errors` array is present, and `data` exists. The `data` object is passed to `buildClientSchema`, then persisted with a current timestamp.

Errors are logged with the `[Introspector]` prefix and rethrown. Callers can therefore display a failure state or retry while preserving the original failure semantics.

## Input Type Metadata

`getInputTypeFields` turns a named GraphQL input-object type into a `Record<string, VariableDefinition>`. This is the main integration point with URL state management.

For each field, the returned definition includes:

| Property | Meaning |
| --- | --- |
| `name` | The GraphQL input field name. |
| `type` | A JavaScript-oriented type: `string`, `number`, `boolean`, or `object`. |
| `required` | Whether the outer GraphQL type is non-null. |
| `isArray` | Whether the field is list-wrapped. |
| `graphqlTypeName` | The underlying named GraphQL type. |

If the schema is not loaded, the named type does not exist, or the named type is not an input object, the method returns an empty record. This makes the method non-throwing for normal discovery misses.

```mermaid
flowchart LR
    Input["Input object type name"] --> Lookup["Find type in GraphQLSchema"]
    Lookup --> IsInput{"Input object?"}
    IsInput -->|"No"| Empty["Return empty record"]
    IsInput -->|"Yes"| Enumerate["Enumerate input fields"]
    Enumerate --> Unwrap["Unwrap NonNull and List"]
    Unwrap --> Map["Map scalar to JavaScript type"]
    Map --> Definition["Create VariableDefinition"]
    Definition --> Result["Return field metadata"]
```

### Supported Scalar Mapping

The mapper recognizes the standard GraphQL scalars below:

| GraphQL type | JavaScript type |
| --- | --- |
| `String` | `string` |
| `ID` | `string` |
| `Int` | `number` |
| `Float` | `number` |
| `Boolean` | `boolean` |
| Custom scalar or input type | `object` |

The fallback to `object` is intentional. Custom scalars and nested input objects cannot be safely reduced to a primitive based only on their names.

## GraphQL Wrapper Handling

The private `unwrapType` helper interprets the common GraphQL wrappers around a field type:

- Outer `NonNull`, for example `String!`, sets `required` to true.
- Outer `List`, for example `[String]`, sets `isArray` to true.
- Inner `NonNull`, for example `[String!]`, is removed while retaining the list classification.
- The base named type is preserved as `graphqlTypeName`.

The implementation records only the outer non-null requirement. It does not distinguish the nullability of individual list elements from the list itself. Consumers that need element-level nullability must use the complete `GraphQLSchema` returned by `getSchema`.

## Public API

### `fetchSchema(endpoint, headers, skipCache)`

Fetches or restores a schema and resolves when the instance is ready.

- `endpoint`: GraphQL HTTP endpoint.
- `headers`: Optional HTTP headers, defaulting to an empty record.
- `skipCache`: Optional flag that forces a network fetch.
- Returns: `Promise<void>`.
- Throws: HTTP, GraphQL, payload, schema-build, or fetch errors.

The method stores the schema only after a successful build. A failed refresh therefore does not replace an already loaded schema unless the caller clears it first.

### `getInputTypeFields(typeName)`

Returns field definitions for a named GraphQL input object.

- `typeName`: GraphQL input-object type name.
- Returns: `Record<string, VariableDefinition>`.
- Missing or incompatible types: empty record.

### `hasType(typeName)`

Checks whether the currently loaded schema contains a named type.

- Returns `false` before loading and for unknown names.
- Does not trigger network activity.

### `getSchema()`

Returns the reconstructed `GraphQLSchema`, or `null` before successful loading. This supports advanced consumers that need schema details beyond the normalized input-field metadata.

### `isLoaded()`

Returns whether the instance currently holds a reconstructed schema in memory. It does not independently verify that the persisted cache remains present.

### `clearCache()`

Removes the persisted cache entry and sets the in-memory schema to `null`. Storage exceptions are ignored, so the method remains safe in restricted browser contexts.

## Runtime Interaction

The following sequence shows the expected application interaction after authentication.

```mermaid
sequenceDiagram
    participant App as Application
    participant Int as GraphQLIntrospector
    participant Store as Browser Storage
    participant Api as GraphQL Endpoint
    App->>Int: fetchSchema(endpoint, authHeaders)
    Int->>Store: Read schema cache
    alt Fresh cache is available
        Store-->>Int: Cached introspection payload
        Int->>Int: Build GraphQLSchema
    else Cache is missing or stale
        Int->>Api: POST standard introspection query
        Api-->>Int: data or errors
        Int->>Int: Build GraphQLSchema
        Int->>Store: Save payload, timestamp, and version
    end
    Int-->>App: Resolve when schema is ready
    App->>Int: getInputTypeFields(typeName)
    Int-->>App: VariableDefinition record
```

## Integration With URL State

Hooks State Introspection supplies schema-derived facts to the broader state pipeline:

1. A URL-state consumer identifies a GraphQL input type.
2. The shared introspector returns field names and normalized type information.
3. URL conversion and query-parameter utilities use that information to coerce values, identify arrays, and apply required-field rules.
4. The application can preserve a stable URL representation without hard-coding every GraphQL filter field.

This separation keeps schema transport and schema interpretation in one manager while leaving URL serialization and validation to their dedicated utilities.

```mermaid
flowchart TD
    Url["URL parameters"] --> Converter["URL state converter"]
    Converter --> Introspection["Hooks State Introspection"]
    Introspection --> SchemaFields["GraphQL input field metadata"]
    SchemaFields --> Converter
    Converter --> Variables["Typed GraphQL variables"]
    Variables --> Query["GraphQL query execution"]
```

## Error And Degraded-State Behavior

The module has distinct behavior for operational failures and discovery misses:

- Network or GraphQL failures from `fetchSchema` are logged and thrown to the caller.
- A failed cache build is logged, then followed by a fresh network attempt.
- A cache read or write failure is logged and ignored.
- `getInputTypeFields` returns an empty record when the schema is not ready or the type is incompatible.
- `hasType` returns `false` when the schema is unavailable.
- `getSchema` returns `null` before successful loading.

Consumers should treat an empty metadata record as “not available” rather than as proof that an input object has no fields. A loading or retry state is preferable when schema initialization is asynchronous.

## Cache And Invalidation Considerations

The cache is scoped to the browser origin through `localStorage` and is shared by all `GraphQLIntrospector` instances using the same cache key. The cache is not keyed by endpoint, tenant, user, or authorization identity.

As a result:

- Use the shared instance for normal application behavior.
- Call `clearCache` when switching between GraphQL environments that can expose different schemas under the same origin.
- Use `skipCache` when a schema deployment must be reflected immediately.
- Consider the 24-hour cache window when introducing or removing GraphQL input fields.
- Do not store credentials in the schema cache; the cache contains introspection data only.

## Usage Pattern

The following TypeScript example illustrates the intended lifecycle. The endpoint and header values are application configuration and should be supplied by the authentication layer.

```typescript
import { introspector } from '@flamingo/ui-kit/hooks/state'

await introspector.fetchSchema(graphqlEndpoint, {
  Authorization: accessToken,
})

if (introspector.isLoaded() && introspector.hasType('LogFilterInput')) {
  const fields = introspector.getInputTypeFields('LogFilterInput')
  // Pass fields to the URL-state conversion layer.
}
```

For a forced refresh:

```typescript
await introspector.fetchSchema(graphqlEndpoint, authHeaders, true)
```

For explicit invalidation:

```typescript
introspector.clearCache()
```

## Testing And Maintenance Guidance

When changing this module, preserve coverage for the following scenarios:

- Fresh introspection fetch with successful `data`.
- Authenticated request header merging.
- Non-successful HTTP response.
- GraphQL response containing errors.
- GraphQL response without data.
- Fresh cache restoration.
- Expired cache and version-mismatched cache.
- Invalid cached schema followed by a network fallback.
- Scalar, list, non-null, and list-element non-null field wrappers.
- Unknown types and non-input-object types.
- Custom scalar fallback to `object`.
- Storage read, write, and removal failures.
- Cache clearing and readiness transitions.

The most important compatibility boundary is the `VariableDefinition` shape consumed by the state hooks. Changes to field names, requiredness, list detection, or JavaScript type mapping can alter URL parsing and serialization behavior even when the GraphQL request itself remains valid.

## Operational Summary

Hooks State Introspection is a small but central runtime adapter. It turns an authenticated GraphQL introspection endpoint into cached, queryable schema metadata for URL state management. Its singleton instance minimizes duplicate requests, its versioned 24-hour cache improves startup performance, and its conservative fallback behavior allows applications to distinguish unavailable schema information from ordinary GraphQL field metadata.

# State Introspection Hooks

The State Introspection Hooks module provides runtime GraphQL schema discovery for URL-backed application state. Its core class, `GraphQLIntrospector`, sends an authenticated GraphQL introspection query, converts the response into a usable `GraphQLSchema`, and exposes input-object field metadata to state-management code. The module also provides a shared `introspector` instance so applications can reuse one in-memory schema and one browser cache across views.

The implementation is supplied by the OpenFrame OSS Library and consumed by this repository's web application through the `@flamingo-stack/openframe-frontend-core` artifact.

## Module Scope

The module contains one public class and one public singleton:

| Component | Responsibility |
| --- | --- |
| `GraphQLIntrospector` | Fetches, validates, builds, caches, and queries a GraphQL schema. |
| `introspector` | Shared `GraphQLIntrospector` instance for application-wide use. |

The module is intentionally focused on schema metadata. It does not execute arbitrary application queries, transform URL parameters, or parse GraphQL variable declarations itself. Those responsibilities belong to adjacent state utilities such as the GraphQL parser, schema flattener, URL converter, and API-parameter hooks.

## Architecture Overview

```mermaid
flowchart LR
    App["Web Application"] --> Shared["Shared Introspector"]
    Shared --> Manager["GraphQLIntrospector"]
    Manager --> Cache["Memory Schema"]
    Manager --> Storage["localStorage Cache"]
    Manager --> Endpoint["GraphQL Endpoint"]
    Endpoint --> Response["Introspection Response"]
    Response --> Schema["GraphQLSchema"]
    Schema --> Fields["Input Field Metadata"]
    Fields --> State["URL State Handling"]
```

`GraphQLIntrospector` bridges a remote GraphQL endpoint and browser-side state handling:

1. The application initializes the shared introspector after authentication is available.
2. The manager checks the browser cache unless a fresh fetch is requested.
3. A valid cache entry is rebuilt into a `GraphQLSchema` in memory.
4. If no usable cache exists, the manager posts the standard GraphQL introspection query.
5. The response is validated and converted into a schema.
6. State-management code requests metadata for named input object types.

## Dependencies And Boundaries

```mermaid
flowchart TD
    GraphQLPackage["graphql Package"] --> QueryBuilder["getIntrospectionQuery"]
    GraphQLPackage --> SchemaBuilder["buildClientSchema"]
    GraphQLPackage --> TypeGuard["isInputObjectType"]
    GraphQLPackage --> SchemaTypes["GraphQLSchema And Input Types"]
    Parser["GraphQL Parser Types"] --> VariableDefinition["VariableDefinition Contract"]
    SearchParams["Search Parameter Types"] --> JSType["JSType Contract"]
    QueryBuilder --> Introspector["GraphQLIntrospector"]
    SchemaBuilder --> Introspector
    TypeGuard --> Introspector
    SchemaTypes --> Introspector
    VariableDefinition --> Introspector
    JSType --> Introspector
```

### External Runtime Dependency

The implementation imports GraphQL utilities for query generation, schema construction, input-object detection, and type inspection. The GraphQL package is the source of truth for schema semantics; the module adds browser caching and JavaScript-oriented metadata mapping around it.

### Adjacent State Contracts

- `VariableDefinition` defines the shape returned by `getInputTypeFields` for each input field.
- `JSType` describes the JavaScript type classification used by URL handling.
- The GraphQL parser can consume variable declarations, but the introspector does not invoke the parser directly.
- URL conversion and schema-flattening utilities can use the introspector's field metadata when converting nested state to and from URL parameters.

No local documentation links are included because the supplied module tree does not verify the paths of sibling documentation files.

## Component Interaction

```mermaid
sequenceDiagram
    participant App as Web Application
    participant Intro as GraphQLIntrospector
    participant Store as localStorage
    participant API as GraphQL Endpoint
    participant GraphQL as GraphQL Library

    App->>Intro: fetchSchema(endpoint, headers, skipCache)
    alt Cache allowed and fresh
        Intro->>Store: Read graphql-schema-cache-v1
        Store-->>Intro: Versioned introspection payload
        Intro->>GraphQL: buildClientSchema(cached schema)
        GraphQL-->>Intro: GraphQLSchema
    else Cache missing, expired, invalid, or skipped
        Intro->>GraphQL: getIntrospectionQuery()
        GraphQL-->>Intro: Introspection query document
        Intro->>API: POST query with headers
        API-->>Intro: data or errors
        Intro->>GraphQL: buildClientSchema(data)
        GraphQL-->>Intro: GraphQLSchema
        Intro->>Store: Save schema, timestamp, and version
    end
    Intro-->>App: Promise resolves or rejects
    App->>Intro: getInputTypeFields(typeName)
    Intro->>GraphQL: Inspect input object fields
    GraphQL-->>Intro: Field types and wrappers
    Intro-->>App: Record of VariableDefinition values
```

## Fetching And Caching Schemas

### Fetch Contract

`fetchSchema(endpoint, headers = {}, skipCache = false)` returns a `Promise<void>`.

- `endpoint` is the GraphQL URL receiving the introspection request.
- `headers` allows callers to provide authentication and other HTTP headers. The implementation always adds `Content-Type: application/json`; caller-provided headers are merged afterward.
- `skipCache` forces a network request and ignores an otherwise valid cached schema.
- A successful call stores the constructed schema in memory and persists the introspection result in browser storage.
- A failed call logs the failure and rethrows the original error so callers can handle initialization failure.

The request uses `POST` and sends the object returned by `getIntrospectionQuery` as the `query` property:

```typescript
await introspector.fetchSchema(endpoint, {
  Authorization: `Bearer ${token}`,
});
```

### Cache Record

The browser cache uses the key `graphql-schema-cache-v1` and stores a `SchemaCache` record with three properties:

| Property | Meaning |
| --- | --- |
| `schema` | The complete GraphQL introspection result required by `buildClientSchema`. |
| `timestamp` | The time the record was written, expressed as milliseconds since the Unix epoch. |
| `version` | The cache format version, currently `1.0.0`. |

Entries are considered usable for 24 hours. A version mismatch makes the entry unusable without requiring a migration. Cache parsing, storage quota failures, and unavailable storage are treated as non-fatal; the manager can continue with a network fetch or an in-memory schema.

### Cache And Network Decision Flow

```mermaid
flowchart TD
    Start["fetchSchema Called"] --> Skip{{"Cache Skipped?"}}
    Skip -->|"Yes"| Network["Fetch Introspection Query"]
    Skip -->|"No"| Read["Read localStorage Entry"]
    Read --> Present{{"Entry Present And Current?"}}
    Present -->|"No"| Network
    Present -->|"Yes"| BuildCached["Build Schema From Cache"]
    BuildCached --> CachedValid{{"Schema Builds?"}}
    CachedValid -->|"Yes"| Ready["Store Schema In Memory"]
    CachedValid -->|"No"| Network
    Network --> Http["POST GraphQL Introspection Request"]
    Http --> HttpValid{{"HTTP Response OK?"}}
    HttpValid -->|"No"| Failure["Throw Error"]
    HttpValid -->|"Yes"| GraphqlValid{{"Data Present And No Errors?"}}
    GraphqlValid -->|"No"| Failure
    GraphqlValid -->|"Yes"| BuildFresh["Build Fresh Schema"]
    BuildFresh --> Save["Save Versioned Cache"]
    Save --> Ready
```

## Input Object Field Introspection

`getInputTypeFields(typeName)` returns a `Record<string, VariableDefinition>` for a named GraphQL input object.

The method is deliberately safe before initialization and for unknown types:

- If no schema is loaded, it returns an empty record.
- If the name is absent from the schema, it returns an empty record.
- If the named type is not an input object, it returns an empty record.
- Otherwise, it visits every field and records normalized metadata.

Each field contains:

| Property | Description |
| --- | --- |
| `name` | The GraphQL field name. |
| `type` | JavaScript-oriented type classification. |
| `required` | Whether the outer GraphQL type is non-null. |
| `isArray` | Whether the outer value is a GraphQL list. |
| `graphqlTypeName` | The unwrapped named GraphQL type. |

### Type Mapping

| GraphQL Type | JavaScript Type |
| --- | --- |
| `String` | `string` |
| `ID` | `string` |
| `Int` | `number` |
| `Float` | `number` |
| `Boolean` | `boolean` |
| Any other named type, including input objects and enums | `object` |

The mapping is intended for URL-state behavior rather than complete GraphQL type modeling. Custom scalars, enums, and nested input objects therefore use the fallback `object` classification.

## GraphQL Wrapper Normalization

The private `unwrapType` method normalizes the wrappers around a GraphQL input field. It identifies:

- An outer non-null wrapper, such as `String!`.
- An outer list wrapper, such as `[String]`.
- An inner non-null wrapper, such as `[String!]`.
- The base named type, such as `String`.

Only the outer non-null and list wrappers affect the returned `required` and `isArray` flags. Inner non-null information is removed while finding the base type. This produces a compact contract for URL handling, where the key decisions are whether a value is required, whether it is an array, and how its base type should be coerced.

```mermaid
flowchart LR
    GraphQLField["GraphQL Field Type"] --> OuterNonNull["Remove Outer NonNull"]
    OuterNonNull --> OuterList["Detect And Remove List"]
    OuterList --> InnerNonNull["Remove Inner NonNull"]
    InnerNonNull --> NamedType["Resolve Base Named Type"]
    NamedType --> Metadata["Required, IsArray, Type Name"]
    Metadata --> JavaScriptType["Map To JSType"]
```

## Schema State And Lifecycle

The manager maintains two layers of state:

1. **In-memory state**: the private `schema` property is the active `GraphQLSchema` used by all read methods in the current JavaScript instance.
2. **Persistent browser state**: localStorage contains the serialized introspection result, timestamp, and cache version for reuse across page loads.

The lifecycle is:

1. Construct the shared `introspector` instance.
2. Call `fetchSchema` after the application can supply any required authentication headers.
3. Query readiness with `isLoaded()` when a consumer needs to know whether introspection has completed.
4. Read the complete schema with `getSchema()` only when GraphQL-level inspection is required.
5. Read normalized input fields with `getInputTypeFields(typeName)` for URL-state logic.
6. Call `clearCache()` when a schema must be discarded and re-fetched.

`hasType(typeName)` provides a lightweight existence check without exposing field details. It returns `false` before loading and for unknown type names.

## Error Handling And Recovery

The module distinguishes recoverable cache problems from request failures:

- A malformed or incompatible cached payload is ignored, followed by a fresh fetch.
- A failure while building the cached schema is logged as a warning and does not prevent a network attempt.
- A non-success HTTP response becomes an error containing the status code and status text.
- A GraphQL response containing `errors` becomes an error containing the serialized error collection.
- A successful HTTP response without `data` becomes an error because there is no schema payload to build.
- Network, GraphQL, and schema-construction failures are logged and rethrown by `fetchSchema`.
- Storage read and write errors are logged where useful but do not crash the cache path.
- `clearCache()` ignores storage errors and still clears the in-memory schema when possible.

## Usage Pattern

Initialize the singleton once for the authenticated application session, then use the metadata methods from state-related code:

```typescript
import { introspector } from '@flamingo-stack/openframe-frontend-core/hooks/state';

await introspector.fetchSchema(graphqlEndpoint, {
  Authorization: accessToken,
});

if (introspector.hasType('LogFilterInput')) {
  const fields = introspector.getInputTypeFields('LogFilterInput');
  // Use fields to select URL coercion and validation behavior.
}
```

When a user changes tenant, permissions, or API environment, callers should consider whether the active schema is still valid. If it is not, call `clearCache()` and then invoke `fetchSchema` with the new endpoint or credentials. The module does not automatically partition its cache by endpoint, tenant, or authentication identity.

## Operational Considerations

### Authentication

Introspection requests use the caller-provided headers. The module does not acquire credentials, refresh tokens, or infer authentication state. Applications must initialize it with headers accepted by the configured GraphQL endpoint.

### Cache Scope

The cache key is global to the browser origin and is not derived from the endpoint or tenant. Deployments that expose materially different schemas under the same origin should explicitly clear the cache or force a fresh fetch when switching schema contexts.

### Freshness

The fixed cache duration is 24 hours. Applications that need immediate schema changes can pass `skipCache: true`; otherwise, a previously saved schema may remain active until it expires.

### Browser Availability

Cache operations assume browser `localStorage`, but storage failures are contained. The active in-memory schema remains usable after a storage read or write failure as long as the network fetch succeeds.

## Source Reference

The implementation is defined in the OpenFrame OSS Library:

[State Introspection Implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/state/introspection.ts)

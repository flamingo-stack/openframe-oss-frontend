# Hooks State Graphql Parser

The Hooks State Graphql Parser module is the runtime type-discovery layer for GraphQL-backed URL state management. It walks a GraphQL `DocumentNode`, extracts declared variables, and produces metadata that query-state and URL-parameter code can use without duplicating variable definitions.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the [OpenFrame OSS Library source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/state/graphql-parser.ts). OpenFrame OSS Frontend consumes that library as its upstream frontend-core dependency.

## Purpose And Scope

The Hooks State Graphql Parser module has a deliberately narrow responsibility:

- Discover GraphQL variable definitions from an AST.
- Unwrap the supported GraphQL type wrappers.
- Record required and list metadata.
- Map built-in GraphQL scalars to the `JSType` values used by URL state handling.
- Classify unknown type names as input objects for downstream introspection and flattening.

It does not execute GraphQL operations, validate values against a server schema, serialize URLs, or inspect the fields inside input objects.

## Architecture Overview

The module is a pure adapter between GraphQL’s AST representation and the state-management type model.

```mermaid
flowchart LR
    A["GraphQL DocumentNode"] --> B["GraphQL AST Visitor"]
    B --> C["Type Wrapper Parser"]
    C --> D["GraphQL To JavaScript Mapper"]
    D --> E["VariableDefinition Record"]
    E --> F["URL State Handling"]
```

The parser imports `DocumentNode`, `VariableDefinitionNode`, `TypeNode`, and `visit` from the `graphql` package. It also imports `JSType` from the search-parameter utility layer; that type is imported for ownership clarity and is not re-exported.

## Core Data Model

### Variable Definition

`VariableDefinition` is the public result shape returned for each variable:

| Field | Meaning |
| --- | --- |
| `name` | Variable name without the GraphQL `$` prefix. |
| `type` | JavaScript-oriented type: `string`, `number`, `boolean`, or `object`. |
| `required` | Whether the outer GraphQL type is non-null. |
| `isArray` | Whether the outer type is a GraphQL list. |
| `graphqlTypeName` | The underlying named GraphQL type, such as `String` or `LogFilterInput`. |

The result is a record keyed by variable name. If an AST contains the same variable name more than once, the later visitor assignment replaces the earlier record; valid GraphQL operations normally avoid that situation.

## Processing Flow

```mermaid
sequenceDiagram
    participant Caller
    participant Parser
    participant Graphql
    participant State
    Caller->>Parser: extractVariablesFromQuery(document)
    Parser->>Graphql: visit(document, VariableDefinition visitor)
    Graphql-->>Parser: VariableDefinitionNode values
    Parser->>Parser: parseGraphQLType(node.type)
    Parser->>Parser: mapGraphQLTypeToJS(typeName)
    Parser-->>Caller: Record keyed by variable name
    Caller->>State: Use metadata for URL state handling
```

For each `VariableDefinitionNode`, the parser reads the variable name, parses its type, maps the base type, and stores a complete `VariableDefinition` record.

## Public Components

### `extractVariablesFromQuery`

`extractVariablesFromQuery(query: DocumentNode): Record<string, VariableDefinition>` visits the complete document and returns all discovered variable definitions.

Example input:

```typescript
const variables = extractVariablesFromQuery(LOGS_QUERY)
```

For a query declaring `$search: String` and `$filter: LogFilterInput`, the result identifies `search` as a string and `filter` as an object. The `graphqlTypeName` field preserves the original names for consumers that need to perform further schema-aware work.

### `isScalarType`

`isScalarType(graphqlTypeName: string): boolean` returns `true` for the five scalar names recognized by this module:

- `String`
- `Int`
- `Float`
- `Boolean`
- `ID`

The comparison is exact and case-sensitive.

### `isInputObjectType`

`isInputObjectType(graphqlTypeName: string): boolean` is the inverse of `isScalarType`. Any name not in the recognized scalar list is treated as an input object, including custom scalars or unknown names. Callers that need to distinguish custom scalars from input objects must add schema-aware logic outside this module.

### `VariableDefinition`

`VariableDefinition` is the public TypeScript interface describing normalized variable metadata. It is intended to be shared by URL-state logic and any code that needs to display or inspect query parameters.

## Type Normalization Rules

The private `parseGraphQLType` helper handles the following AST wrappers:

1. An outer `NonNullType` sets `required` to `true` and is unwrapped.
2. An outer `ListType` sets `isArray` to `true` and is unwrapped.
3. A `NonNullType` directly inside a list is unwrapped before reading the named type.
4. A `NamedType` supplies `graphqlTypeName`.
5. The named type is mapped to a JavaScript-oriented `JSType`.

The scalar mapping is:

| GraphQL Type | JavaScript Type |
| --- | --- |
| `String` | `string` |
| `ID` | `string` |
| `Int` | `number` |
| `Float` | `number` |
| `Boolean` | `boolean` |
| Any other name | `object` |

The implementation records the outer nullability and list shape. It is not a general recursive type printer: deeply nested list wrappers are not represented beyond the first list level, and inner element nullability is not exposed in `VariableDefinition`.

## Integration With State Handling

The parser is useful when a page defines GraphQL variables and wants URL state behavior to be inferred from the query itself. A typical flow is:

```mermaid
flowchart TD
    Q["GraphQL Query Definition"] --> P["Extract Variable Metadata"]
    P --> S{{"Scalar or Input Object?"}}
    S -->|"Scalar"| U["Coerce URL Value"]
    S -->|"Input Object"| I["Use Schema-Aware Flattening"]
    U --> R["Read or Write URL State"]
    I --> R
```

Scalar metadata allows downstream code to choose string, number, or boolean coercion. Object metadata signals that the value may require schema-based flattening rather than a single primitive URL value. The parser itself remains independent of URL formats and browser APIs.

## Operational Characteristics

- **Runtime cost:** traversal is proportional to the number of AST nodes visited by `graphql.visit`; variable processing is linear in the number of variable definitions.
- **Mutation behavior:** the input `DocumentNode` is read through the visitor and is not modified.
- **Error behavior:** the parser returns an empty record when a document contains no variable definitions. It does not throw for unknown type names; those names become `object`.
- **Schema dependency:** no server introspection is required for scalar mapping, but accurate handling of custom scalars and input-object fields requires downstream schema knowledge.
- **Environment:** the module is suitable for application and server-side use because it only reads an AST and performs deterministic transformations.

## Maintenance Guidance

When extending this module:

- Keep the recognized scalar list synchronized between `mapGraphQLTypeToJS` and `isScalarType`.
- Preserve `graphqlTypeName`; downstream code may need the original name for introspection.
- Decide explicitly whether a new GraphQL type is a scalar, an input object, or another schema category before changing the fallback behavior.
- Add tests for nullable and non-null variables, scalar lists, input objects, and unknown names.
- Treat nested list support as a compatibility change because the current public interface exposes only one `isArray` flag.

## Source Reference

The authoritative implementation and file-level comments are maintained in the [OpenFrame OSS Library `graphql-parser.ts` source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/state/graphql-parser.ts).

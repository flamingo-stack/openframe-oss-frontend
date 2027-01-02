# State Graphql Parser Hooks

The State Graphql Parser Hooks module provides the GraphQL AST parsing primitives used to derive URL-state metadata from query variables. It is implemented in the OpenFrame OSS Library and consumed at runtime by applications in this repository through the `@flamingo-stack/openframe-frontend-core` artifact.

The module does not execute a GraphQL request, inspect a server schema, or serialize URL values itself. Instead, it converts variable declarations from a GraphQL `DocumentNode` into a normalized record describing each variable's JavaScript-oriented type, requiredness, list status, and original GraphQL type name.

## Source And Ownership

The implementation is supplied by the OpenFrame OSS Library rather than defined locally in OpenFrame OSS Frontend:

- [graphql-parser.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/state/graphql-parser.ts) contains the implementation.
- The consumed artifact is `@flamingo-stack/openframe-frontend-core` at the pinned prerelease version recorded for this repository.
- `JSType` is owned by the library's search-parameter utilities. The parser imports that type and does not re-export it.
- The parser is adjacent conceptually to the state URL conversion and schema-flattening utilities, but those responsibilities remain separate: this module extracts top-level GraphQL variable metadata, while conversion and flattening handle values and nested input objects.

## Responsibilities

The module has four public concepts:

| Component | Responsibility |
| --- | --- |
| `VariableDefinition` | Describes one extracted GraphQL variable. |
| `extractVariablesFromQuery` | Walks a GraphQL AST and returns definitions keyed by variable name. |
| `isScalarType` | Recognizes the five scalar names explicitly supported by the parser. |
| `isInputObjectType` | Treats every non-recognized scalar name as an input-object-like type. |

The implementation also contains private helpers for unwrapping GraphQL type nodes and mapping GraphQL type names to `JSType` values.

## Architecture Overview

```mermaid
flowchart LR
    QuerySource["GraphQL DocumentNode"] --> Visitor["GraphQL AST visitor"]
    Visitor --> TypeParser["Private type parser"]
    TypeParser --> TypeMapper["GraphQL to JavaScript type mapper"]
    TypeMapper --> Definitions["Record of VariableDefinition"]
    Definitions --> StateLayer["URL state handling"]
    StateLayer --> QueryExecution["Application query variables"]
```

The parser sits at the boundary between a static GraphQL query document and state-management code. It supplies metadata; downstream state code decides how values are represented in URLs and how they are reconstructed before a request is made.

## Data Model

### `VariableDefinition`

Each variable is represented by the following fields:

| Field | Type | Meaning |
| --- | --- | --- |
| `name` | `string` | The variable name without the GraphQL `$` prefix. |
| `type` | `JSType` | The JavaScript-oriented type used by URL parameter handling. Possible mappings in this module are `string`, `number`, `boolean`, and `object`. |
| `required` | `boolean` | Whether the outer GraphQL variable type is wrapped in `NonNullType`. |
| `isArray` | `boolean` | Whether the outer type is a GraphQL list. |
| `graphqlTypeName` | `string` | The unwrapped named GraphQL type, such as `String` or `LogFilterInput`. |

The return value of `extractVariablesFromQuery` is a `Record<string, VariableDefinition>`. Its keys are the variable names, which makes lookup direct for consumers that need to merge query definitions with URL parameters.

## Type Classification

The parser recognizes these GraphQL scalar names:

| GraphQL type | JavaScript type |
| --- | --- |
| `String` | `string` |
| `Int` | `number` |
| `Float` | `number` |
| `Boolean` | `boolean` |
| `ID` | `string` |

Any other named type is mapped to `object`. This supports custom input types such as `LogFilterInput`, which can subsequently be flattened or handled by schema-aware state utilities.

`isScalarType` uses the same five-name allowlist. `isInputObjectType` is deliberately complementary: it returns the negation of `isScalarType`. Consequently, the helper is a classification convenience rather than a complete GraphQL schema validator. A custom scalar or an unknown type name is treated as input-object-like because the parser has no schema introspection input at this stage.

## GraphQL Type Parsing

The private type parser recursively unwraps the relevant `TypeNode` wrappers in a controlled sequence:

1. If the outer node is `NonNullType`, it records `required: true` and unwraps it.
2. If the resulting node is `ListType`, it records `isArray: true` and unwraps the list.
3. If the list item node is itself `NonNullType`, it unwraps that item wrapper.
4. If the remaining node is `NamedType`, it records the named type.

This means the metadata captures outer variable requiredness and whether the variable is a list, but it does not expose a separate item-level requiredness flag. For example, both `$items: [String!]` and `$items: [String]` produce `isArray: true` and the same base type name, while `$items: [String!]!` additionally produces `required: true` because the variable itself is non-null.

```mermaid
flowchart TD
    Start["Variable TypeNode"] --> OuterNonNull{{"Outer NonNullType?"}}
    OuterNonNull -->|"Yes"| Required["Set required to true and unwrap"]
    OuterNonNull -->|"No"| CheckList["Check for ListType"]
    Required --> CheckList
    CheckList --> ListType{{"ListType?"}}
    ListType -->|"Yes"| Array["Set isArray to true and unwrap"]
    ListType -->|"No"| Named["Read NamedType"]
    Array --> ItemNonNull{{"List item NonNullType?"}}
    ItemNonNull -->|"Yes"| UnwrapItem["Unwrap item wrapper"]
    ItemNonNull -->|"No"| Named
    UnwrapItem --> Named
    Named --> Result["Return type name, required flag, and list flag"]
```

## Processing Flow

`extractVariablesFromQuery` uses GraphQL's `visit` function to traverse the supplied `DocumentNode`. For every `VariableDefinition` node, it:

1. Reads the variable name from `node.variable.name.value`.
2. Parses `node.type` to obtain the base type, requiredness, and list status.
3. Maps the base GraphQL type to a `JSType`.
4. Creates a `VariableDefinition` object.
5. Stores the object under the variable name in the result record.

```mermaid
sequenceDiagram
    participant Consumer
    participant Parser
    participant GraphQL
    participant State
    Consumer->>Parser: extractVariablesFromQuery(document)
    Parser->>GraphQL: visit(document, VariableDefinition visitor)
    GraphQL-->>Parser: VariableDefinition nodes
    loop For each variable node
        Parser->>Parser: Parse wrappers and named type
        Parser->>Parser: Map GraphQL type to JSType
        Parser->>Parser: Store definition by variable name
    end
    Parser-->>Consumer: Record of VariableDefinition
    Consumer->>State: Use metadata for URL-state handling
```

## Example

The following example demonstrates the shape returned for scalar, required, list, and input-object variables. The query document is assumed to have been created with a GraphQL `gql` template tag.

```typescript
const variables = extractVariablesFromQuery(LOGS_QUERY)

// Conceptual result shape:
{
  search: {
    name: 'search',
    type: 'string',
    required: false,
    isArray: false,
    graphqlTypeName: 'String',
  },
  limit: {
    name: 'limit',
    type: 'number',
    required: true,
    isArray: false,
    graphqlTypeName: 'Int',
  },
  statuses: {
    name: 'statuses',
    type: 'string',
    required: false,
    isArray: true,
    graphqlTypeName: 'String',
  },
  filter: {
    name: 'filter',
    type: 'object',
    required: false,
    isArray: false,
    graphqlTypeName: 'LogFilterInput',
  },
}
```

The example illustrates that `graphqlTypeName` preserves the GraphQL name even when `type` is normalized for JavaScript and URL handling. That distinction allows downstream code to make generic decisions while retaining enough information for schema-aware processing.

## Component Interaction

```mermaid
classDiagram
    class DocumentNode {
        GraphQL AST
    }
    class VariableDefinition {
        string name
        JSType type
        boolean required
        boolean isArray
        string graphqlTypeName
    }
    class Parser {
        extractVariablesFromQuery(DocumentNode)
        isScalarType(string)
        isInputObjectType(string)
    }
    class StateUtilities {
        URL parameter conversion
        input object flattening
    }
    Parser --> DocumentNode : visits
    Parser --> VariableDefinition : creates
    StateUtilities --> VariableDefinition : consumes metadata
```

## Error And Edge-Case Behavior

The parser is intentionally lightweight and has no explicit error channel:

- An empty document or a document without variable definitions returns an empty record.
- A valid named scalar returns its mapped JavaScript type.
- An unknown named type returns `object` rather than throwing.
- A non-null wrapper controls `required` only when it is the outer wrapper of the variable type.
- A list sets `isArray` based on the outer list wrapper. Nested list structure is not represented beyond that boolean.
- If a document contains repeated variable-definition names, later visitor assignments overwrite earlier entries in the result record. Valid GraphQL operations normally enforce variable-name uniqueness, so callers should provide a valid document.
- The implementation does not validate the document against a GraphQL schema. Schema validation and input-object field discovery belong to other layers.

## Integration Boundaries

The module participates in a broader state pipeline:

```mermaid
flowchart TD
    QueryDocument["GraphQL query document"] --> GraphQLParser["State Graphql Parser Hooks"]
    GraphQLParser --> VariableMetadata["Variable metadata"]
    VariableMetadata --> Flattening["Schema-aware input flattening"]
    VariableMetadata --> UrlConversion["URL parameter conversion"]
    Flattening --> QueryVariables["Reconstructed query variables"]
    UrlConversion --> QueryVariables
    QueryVariables --> GraphQLRequest["GraphQL request layer"]
```

The parser should therefore remain focused on AST inspection. It should not absorb URL encoding, default-value merging, schema introspection, or network concerns. Keeping those boundaries separate makes the metadata reusable for query-state synchronization and keeps GraphQL parsing independent of a particular router or transport.

## Maintenance Guidance

When changing this module:

1. Keep the scalar allowlist synchronized across the type mapper and `isScalarType`.
2. Preserve `graphqlTypeName` when adding new JavaScript mappings so downstream schema-aware code retains the original type identity.
3. Add coverage for both outer and list-wrapped non-null types when changing type unwrapping.
4. Treat changes to `VariableDefinition` as contract changes for URL-state consumers.
5. Update the source-library implementation and its published artifact together; this repository consumes the library rather than owning the implementation.

## Summary

State Graphql Parser Hooks transforms GraphQL variable declarations into compact, stable metadata for state management. Its central path is AST traversal, type-wrapper extraction, scalar classification, and JavaScript-type mapping. It deliberately leaves schema validation and value conversion to neighboring state utilities, providing a small boundary object that connects GraphQL query definitions with URL-aware application state.

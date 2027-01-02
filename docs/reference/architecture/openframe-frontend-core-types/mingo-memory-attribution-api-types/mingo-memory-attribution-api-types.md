# Mingo Memory Attribution Api Types

The Mingo Memory Attribution Api Types module defines the response contract and read operation used to retrieve the memory context applied to a chat message. It is a small boundary module in the Mingo memory API layer: it builds a GraphQL node query, delegates transport to the memory API client, normalizes message identifiers, and validates that the response belongs to the requested message.

Source: [memory-attribution-api.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/memory/api/memory-attribution-api.ts)

## Module Role

Mingo Memory Attribution Api Types sits under the Mingo memory API area and supports message-level attribution. The module does not write memory, mutate chat state, or render UI. Its responsibility is to read the viewer's applied memory snapshots for one message and expose them through a typed result.

The module is intentionally defensive at the API boundary:

- A missing GraphQL node is returned as `null`.
- A node representing a different GraphQL object is returned as `undefined`.
- A matching message is returned only when `appliedMingoRules` is an array.
- The caller supplies an `AbortSignal`, allowing the request to be cancelled with the surrounding operation.

## Architecture Overview

```mermaid
flowchart LR
    Caller["Mingo Caller"] --> Fetch["fetchMessageMemoryAttribution"]
    Fetch --> Ids["Relay ID Normalization"]
    Fetch --> Query["Applied Rules GraphQL Query"]
    Query --> Client["memoryGraphql Transport"]
    Client --> GraphQL["GraphQL Node API"]
    GraphQL --> Client
    Client --> Validate["Message Identity Validation"]
    Validate --> Result["Attribution Result"]
```

The module coordinates four concerns:

1. **Query construction** — `APPLIED_RULES_QUERY` requests a GraphQL `node` and narrows it to a `Message`.
2. **Identifier conversion** — `ensureGlobalIdForType` converts the caller's message identifier into the Relay-style global ID expected by GraphQL; `rawIdOfType` compares the returned identifier with the requested identifier.
3. **Transport delegation** — `memoryGraphql` performs the request and accepts the cancellation signal.
4. **Response validation** — the function distinguishes a missing node, an unrelated node, and a valid message attribution response.

## Core Contract

### Message Memory Attribution

`MessageMemoryAttribution` is the exported interface for the accepted message attribution payload.

| Field | Type | Meaning |
| --- | --- | --- |
| `lastChunkStreamSeq` | `number \| null` | The latest stream sequence associated with the message, when available. |
| `appliedMingoRules` | `unknown[]` | The Mingo rules applied to the message. The selection shape is supplied by the shared chat protocol package. |
| `appliedMingoSessionNotes` | `unknown[]` | Session notes applied to the message. The selection shape is supplied by the shared chat protocol package. |

The two attribution collections are typed as `unknown[]` because this module preserves the GraphQL selection result without defining or transforming the detailed wire shape. Consumers that need to inspect individual entries must apply the appropriate protocol-level interpretation.

## Query Definition

`APPLIED_RULES_QUERY` is a GraphQL document with the following behavior:

- Accepts an `$id` variable of type `ID!`.
- Resolves the object through the GraphQL `node` field.
- Selects `id` and `lastChunkStreamSeq` for a `Message` node.
- Expands `MINGO_APPLIED_RULES_SELECTION` for applied Mingo rules.
- Expands `MINGO_APPLIED_SESSION_NOTES_SELECTION` for applied session notes.

The inline fragment is important. A GraphQL node lookup may resolve to an object of another type, so the response must be checked rather than assumed to be a message.

```graphql
query MingoAppliedRules($id: ID!) {
  node(id: $id) {
    ... on Message {
      id
      lastChunkStreamSeq
      MINGO_APPLIED_RULES_SELECTION
      MINGO_APPLIED_SESSION_NOTES_SELECTION
    }
  }
}
```

The two uppercase names in the example represent selection fragments interpolated into the query string from `@flamingo-stack/openframe-frontend-core/chat-protocol`. They are not literal GraphQL fields emitted by this module.

## Request Flow

```mermaid
sequenceDiagram
    participant Caller
    participant Attribution as "Attribution API"
    participant Relay as "Relay ID Helpers"
    participant Memory as "Memory GraphQL Client"
    participant Graph as "GraphQL Node API"

    Caller->>Attribution: fetchMessageMemoryAttribution(messageId, signal)
    Attribution->>Relay: ensureGlobalIdForType("Message", messageId)
    Relay-->>Attribution: globalMessageId
    Attribution->>Memory: memoryGraphql(query, variables, signal)
    Memory->>Graph: node(id: globalMessageId)
    Graph-->>Memory: node payload
    Memory-->>Attribution: typed response
    Attribution->>Relay: rawIdOfType("Message", node.id)
    Relay-->>Attribution: normalized returned ID
    Attribution-->>Caller: attribution, null, or undefined
```

## Fetch Operation

### `fetchMessageMemoryAttribution`

```text
fetchMessageMemoryAttribution(
  messageId: string,
  signal: AbortSignal,
): Promise<MessageMemoryAttribution | null | undefined>
```

The operation follows these steps:

1. Convert `messageId` to a global ID for the `Message` GraphQL type.
2. Execute `APPLIED_RULES_QUERY` through `memoryGraphql` with `{ id: globalMessageId }` and the supplied `AbortSignal`.
3. Read the returned `node`.
4. Return `null` when the node is absent.
5. Normalize both the returned node ID and the requested message ID with `rawIdOfType`.
6. Return `undefined` when the normalized IDs do not match.
7. Return the node only when the IDs match and `appliedMingoRules` is an array.

The returned node includes an `id` internally for validation, but the public result is compatible with `MessageMemoryAttribution` because the additional identifier does not alter the required attribution fields.

## Result Semantics

The union return type communicates three distinct states:

| Result | Interpretation | Typical caller behavior |
| --- | --- | --- |
| `MessageMemoryAttribution` | The requested message was found and returned with an array of applied rules. | Render or process attribution data. |
| `null` | The GraphQL node lookup found no message for the supplied global ID. | Treat the message as having no available attribution, or handle it as missing. |
| `undefined` | The response was not a valid match for the requested message, or the applied rules field was not an array. | Treat the response as unrelated or malformed and avoid displaying it as this message's attribution. |

This distinction prevents a node for another object or an unexpected response shape from being silently associated with the requested message.

## Validation And Safety Boundaries

### Identifier Safety

The request does not pass the caller's raw identifier directly to GraphQL. `ensureGlobalIdForType('Message', messageId)` establishes the expected type namespace before the query is sent. On response, `rawIdOfType('Message', ...)` makes the comparison type-aware and prevents a global-ID representation difference from causing a false mismatch.

### Node-Type Safety

The GraphQL query uses an inline `Message` fragment, but the function still validates the returned identifier. The implementation therefore does not rely solely on the query shape to prove that the response corresponds to the requested message.

### Collection-Shape Safety

The function checks `Array.isArray(node.appliedMingoRules)` before returning the node. This guards the public contract's `unknown[]` field against a missing, scalar, or otherwise malformed runtime value. The session-notes collection is part of the returned contract and query selection, but this function does not perform an equivalent explicit runtime check on that field.

### Cancellation

The caller-provided `AbortSignal` is forwarded unchanged to `memoryGraphql`. Cancellation policy and transport error behavior remain owned by the memory API client rather than being duplicated in this module.

## Component Interaction

```mermaid
flowchart TD
    Input["Message ID and Abort Signal"] --> Normalize["ensureGlobalIdForType"]
    Normalize --> Request["memoryGraphql with Query and Variables"]
    Request --> Node["GraphQL Node Response"]
    Node --> Missing{{"Node Missing?"}}
    Missing -->|"Yes"| Null["Return null"]
    Missing -->|"No"| Identity["Compare normalized Message IDs"]
    Identity --> Same{{"Same Message?"}}
    Same -->|"No"| Unknown["Return undefined"]
    Same -->|"Yes"| Rules{{"Rules Are an Array?"}}
    Rules -->|"No"| Unknown
    Rules -->|"Yes"| Attribution["Return MessageMemoryAttribution"]
```

## Dependencies

### Shared Chat Protocol Selections

The module imports `MINGO_APPLIED_RULES_SELECTION` and `MINGO_APPLIED_SESSION_NOTES_SELECTION` from `@flamingo-stack/openframe-frontend-core/chat-protocol`. These shared selections define the GraphQL fields included for applied rules and session notes. Keeping those selections in the shared protocol package keeps the query aligned with the broader chat message contract.

### Relay ID Helpers

The local relay-ID helpers provide the request and comparison boundary:

- `ensureGlobalIdForType` prepares the GraphQL input ID.
- `rawIdOfType` extracts a comparable type-scoped raw ID.

### Memory GraphQL Client

`memoryGraphql` is imported from the neighboring `memory-api` implementation. This module uses it as a transport abstraction and does not create a second client, configure authentication, or handle response transport details itself.

## Usage Guidance

A caller should preserve the tri-state result rather than collapsing `null` and `undefined` immediately. The distinction is useful when diagnosing missing messages versus responses that cannot safely be attributed to the requested message.

```typescript
const attribution = await fetchMessageMemoryAttribution(messageId, signal);

if (attribution === null) {
  // The requested message was not found.
} else if (attribution === undefined) {
  // The response was unrelated or did not satisfy the runtime shape check.
} else {
  // Use attribution.appliedMingoRules and attribution.appliedMingoSessionNotes.
}
```

For UI behavior, consumers should also account for request cancellation and transport failures from `memoryGraphql`. Those failures are not converted into one of the three successful return states by this module.

## Scope And Non-Responsibilities

Mingo Memory Attribution Api Types does not:

- create or update memory entries;
- decide which rules or notes should be applied;
- define the detailed shapes of rule or session-note records;
- manage chat message state or streaming state;
- render attribution controls;
- retry requests or translate transport errors;
- provide authorization or authentication configuration.

Those concerns belong to the memory API client, shared chat protocol definitions, and higher-level Mingo chat components.

## Testing Considerations

Tests for this module should cover the observable contract rather than the implementation string itself:

1. A matching message with an array of applied rules returns the attribution payload.
2. A missing node returns `null`.
3. A node with a different message ID returns `undefined`.
4. A matching node whose applied-rules value is not an array returns `undefined`.
5. The request uses a type-qualified global message ID.
6. The supplied `AbortSignal` is passed to the memory GraphQL client.
7. The query requests the last stream sequence, applied rules, and applied session notes.

The test setup should mock the memory GraphQL transport and relay-ID helpers at their boundaries so the tests can verify request variables and result classification without depending on a live GraphQL service.

## Summary

Mingo Memory Attribution Api Types is the typed read boundary for message-level Mingo memory attribution. Its single exported interface describes the accepted payload, while its fetch operation combines shared GraphQL selections, Relay ID normalization, cancellable memory transport, and response identity checks. The result is deliberately tri-state, allowing callers to distinguish a missing message from an unrelated or invalid response before displaying memory attribution to a user.

# Ai Chat Graphql Types

The Ai Chat Graphql Types module defines the shared contracts and error-normalization behavior used by raw POST hooks that communicate with the AI agent's `/chat/graphql` endpoint. It provides a small, explicit boundary between transport responses, GraphQL-level failures, and mutation-specific `userErrors`.

The module is intentionally focused on the sanctioned non-Relay GraphQL domain. It does not define a schema, execute requests, or render chat UI. Instead, it gives request hooks a consistent response envelope and a single error policy.

## Module Responsibilities

The Ai Chat Graphql Types module has three responsibilities:

- Represent an optional GraphQL `data` result and optional top-level GraphQL errors through `GraphqlResponse<T>`.
- Represent the common mutation payload shape through `MutationPayloadGql`.
- Convert transport failures, missing response data, top-level GraphQL errors, and mutation `userErrors` into thrown `Error` instances through `throwOnErrors`.

The implementation lives in `apps/web/src/app/(app)/settings/ai-settings/hooks/chat-graphql.ts`.

## Architecture Overview

The module sits between a raw POST hook and the AI agent's GraphQL endpoint. A hook supplies the endpoint result and a fallback message to `throwOnErrors`; successful responses pass through without mutation, while any recognized failure becomes a JavaScript error.

```mermaid
flowchart LR
    Hook["AI Settings Raw POST Hook"] -->|"response and fallback message"| Guard["throwOnErrors"]
    Guard -->|"transport or missing data"| TransportError["Transport Error"]
    Guard -->|"top-level errors"| GraphqlError["GraphQL Error"]
    Guard -->|"first mutation payload userErrors"| UserError["Mutation User Error"]
    Guard -->|"no recognized errors"| Continue["Continue With Response"]
    Guard --> Endpoint["AI Agent /chat/graphql"]
```

## Core Contracts

### GraphqlResponse

`GraphqlResponse<T>` is a generic envelope for a GraphQL response:

```typescript
export interface GraphqlResponse<T> {
  data?: T;
  errors?: { message: string }[];
}
```

Both properties are optional because a failed GraphQL operation may provide errors without usable data, while a transport adapter may expose a response with data but no top-level errors. The generic parameter allows the caller to preserve the shape of the operation-specific GraphQL result.

The `errors` array contains only the message field required by this module. This is sufficient for user-facing or hook-level error aggregation, but it intentionally does not model GraphQL locations, paths, extensions, or error codes.

### MutationPayloadGql

`MutationPayloadGql` models the common mutation payload contract:

```typescript
export interface MutationPayloadGql {
  userErrors: { message: string }[];
}
```

The payload requires `userErrors`, even when the array is empty. Each entry contains a message and represents a domain or validation failure reported by the mutation rather than by the GraphQL transport itself.

This contract is used inside the response type accepted by `throwOnErrors`:

```typescript
GraphqlResponse<Record<string, MutationPayloadGql>>
```

The record allows the mutation's root field name to vary. The helper does not need to know whether that field is named for creating, updating, or deleting an AI chat setting.

## Error Handling Behavior

### Function Contract

`throwOnErrors` accepts two arguments:

```typescript
export function throwOnErrors(
  response: {
    ok: boolean;
    error?: string;
    data?: GraphqlResponse<Record<string, MutationPayloadGql>>;
  },
  fallbackMessage: string,
): void
```

The response object combines an HTTP or transport status (`ok`), an optional adapter error, and an optional GraphQL response envelope. The function returns `void` when the response is acceptable and throws an `Error` as soon as it finds a failure.

### Validation Order

Checks happen in a deliberate order:

1. **Transport or envelope failure**: if `response.ok` is false, or if `response.data` is absent, the helper throws `response.error` when available; otherwise it throws `fallbackMessage`.
2. **Top-level GraphQL failure**: if `response.data.errors` contains entries, their messages are joined with `, ` and thrown as one error.
3. **Mutation payload failure**: the helper reads the first root field in `response.data.data`, obtains its `userErrors`, joins their messages with `, `, and throws when the list is non-empty.
4. **Success**: if none of the checks report an error, the function returns without throwing.

```mermaid
flowchart TD
    Start["Response Received"] --> Transport{"Response OK and Data Present?"}
    Transport -->|"No"| AdapterMessage["Use response.error or fallbackMessage"]
    AdapterMessage --> ThrowTransport["Throw Error"]
    Transport -->|"Yes"| GraphqlErrors{"Top-Level GraphQL Errors?"}
    GraphqlErrors -->|"Yes"| JoinGraphql["Join Error Messages"]
    JoinGraphql --> ThrowGraphql["Throw Error"]
    GraphqlErrors -->|"No"| RootField["Read First Root Mutation Field"]
    RootField --> UserErrors{"Payload userErrors Present?"}
    UserErrors -->|"Yes"| JoinUser["Join User Error Messages"]
    JoinUser --> ThrowUser["Throw Error"]
    UserErrors -->|"No"| Success["Return Without Throwing"]
```

### Transport and Missing-Data Failures

The first guard is:

```typescript
if (!response.ok || !response.data) {
  throw new Error(response.error || fallbackMessage);
}
```

This treats a non-OK transport result and a missing GraphQL envelope as the same class of failure. If the lower-level response adapter provides a meaningful `error`, that message wins. Otherwise, the caller-provided fallback gives the hook a stable operation-specific message.

Because the check uses `!response.data`, an absent envelope is rejected before any GraphQL error or payload inspection occurs.

### Top-Level GraphQL Errors

When the envelope contains errors, the helper aggregates every message:

```typescript
if (response.data.errors?.length) {
  throw new Error(response.data.errors.map(e => e.message).join(', '));
}
```

This preserves all reported messages in one thrown error and prevents a potentially partial mutation payload from being treated as successful when the GraphQL operation itself failed.

### Mutation User Errors

After top-level GraphQL errors have been cleared, the helper examines the first root field in the mutation result:

```typescript
const payload = response.data.data && Object.values(response.data.data)[0];
const userErrors = payload?.userErrors ?? [];
if (userErrors.length > 0) {
  throw new Error(userErrors.map(e => e.message).join(', '));
}
```

This supports mutations with different root field names while relying on their shared payload convention. Optional chaining and the empty-array fallback make absent mutation data non-throwing at this stage; the helper only throws when actual `userErrors` entries are present.

```mermaid
sequenceDiagram
    participant Hook as AI Settings Hook
    participant Guard as throwOnErrors
    participant Agent as AI Agent GraphQL
    Hook->>Agent: Raw POST to /chat/graphql
    Agent-->>Hook: Transport status and GraphQL envelope
    Hook->>Guard: Response and fallback message
    alt Transport failed or data missing
        Guard-->>Hook: Throw adapter error or fallback message
    else GraphQL errors exist
        Guard-->>Hook: Throw joined GraphQL messages
    else Mutation user errors exist
        Guard-->>Hook: Throw joined user error messages
    else No errors
        Guard-->>Hook: Return normally
    end
```

## Response Shapes

### Successful Mutation

A successful response has an OK transport result, a GraphQL `data` object, and a mutation root field whose `userErrors` array is empty:

```typescript
const response: {
  ok: boolean;
  data: GraphqlResponse<Record<string, MutationPayloadGql>>;
} = {
  ok: true,
  data: {
    data: {
      updateAiChat: {
        userErrors: [],
      },
    },
  },
};

throwOnErrors(response, 'Unable to update AI chat settings');
```

The call returns normally.

### GraphQL Error Response

A top-level GraphQL failure can contain messages without a usable mutation result:

```typescript
const response = {
  ok: true,
  data: {
    errors: [{ message: 'The mutation is not available' }],
  },
};

throwOnErrors(response, 'Unable to update AI chat settings');
```

The thrown message is `The mutation is not available`.

### Mutation Domain Error Response

A mutation can be transport- and GraphQL-successful while still rejecting the requested operation:

```typescript
const response = {
  ok: true,
  data: {
    data: {
      updateAiChat: {
        userErrors: [
          { message: 'The selected model is not enabled' },
          { message: 'A valid organization is required' },
        ],
      },
    },
  },
};

throwOnErrors(response, 'Unable to update AI chat settings');
```

The thrown message is `The selected model is not enabled, A valid organization is required`.

## Integration Guidance

### For Raw POST Hooks

A hook should preserve the response adapter's `ok`, `error`, and GraphQL `data` fields, then call `throwOnErrors` immediately after receiving the response. The fallback message should describe the operation the user attempted, not the implementation detail of the helper.

```typescript
const response = await postChatGraphql<MutationResult>(input);

throwOnErrors(response, 'Unable to save AI chat settings');
return response.data;
```

The module does not perform the POST, select authentication, retry requests, or unwrap operation-specific data. Those concerns remain with the calling hook and its transport adapter.

### For Mutation Payload Design

New mutations using this helper should expose a root payload with a `userErrors` array containing message-bearing objects. The root field name may differ, but the first root field must follow the shared payload convention for the helper to inspect it correctly.

### For Error Presentation

Callers can catch the thrown `Error` and present its message through the existing hook or UI error path. Since multiple errors are joined into one message, callers do not need to duplicate aggregation logic. If a caller needs structured error codes or field paths, this module's message-only contracts are not sufficient and the operation should define a richer contract rather than inferring fields from the thrown string.

## Design Constraints and Edge Cases

- **First root field selection**: mutation payload inspection uses `Object.values(response.data.data)[0]`. The helper assumes the response contains one relevant mutation root field. It does not search for a named field or inspect multiple root fields.
- **Empty or absent mutation data**: when GraphQL errors are absent and the `data` object is empty or missing, the payload resolves to `undefined`, `userErrors` resolves to an empty array, and the helper returns normally. This reflects the current implementation and should be considered when adding stricter validation.
- **Message-only errors**: both GraphQL errors and mutation errors retain only `message`. Other server metadata is intentionally outside this module's contract.
- **Error aggregation**: messages are joined with a comma and a space. The helper does not deduplicate, reorder, or localize messages.
- **No error mutation**: on success, the helper returns `void`; it does not transform or return the response envelope.
- **Non-Relay boundary**: the module is documented for the sanctioned raw POST `/chat/graphql` path and should not be treated as a general Relay or GraphQL client abstraction.

## Dependency Relationships

The module has no child modules in the supplied module tree. It belongs to the AI settings type and hook area and provides a shared contract for adjacent AI settings hooks. Related concerns are separated into other modules in the tree, including AI guardrail types, AI agent configuration types, AI organization configuration types, and AI supported model types; this module only normalizes the chat GraphQL response boundary.

At runtime, the endpoint and transport implementation are supplied by the consuming hook. The module itself depends only on TypeScript's structural typing and built-in `Error` behavior.

```mermaid
flowchart TD
    Settings["AI Settings Features"] --> ChatHooks["Raw Chat GraphQL Hooks"]
    ChatHooks --> Contracts["Ai Chat Graphql Types"]
    Contracts --> Envelope["GraphqlResponse"]
    Contracts --> Payload["MutationPayloadGql"]
    Contracts --> ErrorGuard["throwOnErrors"]
    ErrorGuard --> Endpoint["AI Agent /chat/graphql"]
    Settings --> SiblingTypes["Adjacent AI Settings Types"]
```

## Maintenance Checklist

When changing this module:

1. Preserve the distinction between transport failure, top-level GraphQL failure, and mutation `userErrors`.
2. Keep `GraphqlResponse<T>` generic so operation-specific response data remains type-safe.
3. Keep mutation payloads message-compatible if they are expected to use `throwOnErrors`.
4. Add tests for precedence when a response contains more than one error category.
5. Add tests for multiple top-level errors and multiple mutation `userErrors` to verify message joining.
6. Decide explicitly whether empty mutation data should remain tolerated or become a validation error before tightening the helper.

## Source Reference

The implementation is in [chat-graphql.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/ai-settings/hooks/chat-graphql.ts).

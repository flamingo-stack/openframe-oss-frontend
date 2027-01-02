# Mingo Memory Loaded Rules Api Types

The Mingo Memory Loaded Rules Api Types module defines the client-side contract for reading a summary of memory rules loaded for an organization. It pairs a small GraphQL query with the `LoadedRulesSummary` response type and the `fetchLoadedRulesSummary` request function.

The module is intentionally focused on summary data rather than rule contents. Consumers can use it to display how many workspace and customer rules are active and how the estimated token usage compares with the configured maximum.

## Module Location

The implementation is in [`memory-loaded-rules-api.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/memory/api/memory-loaded-rules-api.ts). Within the Mingo memory area, it is an API-facing type and request module. The GraphQL transport is delegated to the sibling `memory-api` module through the imported `memoryGraphql` function.

## Responsibilities

The Mingo Memory Loaded Rules Api Types module has three responsibilities:

- Define the GraphQL operation used to request the loaded-rule summary.
- Describe the response with the `LoadedRulesSummary` interface.
- Execute the request through `memoryGraphql` and return either the summary or `null`.

It does not fetch individual rules, calculate token usage, render UI, or transform the response into presentation-specific data.

## Architecture Overview

```mermaid
flowchart LR
    Consumer["Mingo memory consumer"] -->|"organization ID and optional abort signal"| Fetch["fetchLoadedRulesSummary"]
    Fetch -->|"query and variables"| Transport["memoryGraphql transport"]
    Transport -->|"GraphQL operation"| MemoryApi["Mingo memory GraphQL API"]
    MemoryApi -->|"summary or null"| Transport
    Transport --> Fetch
    Fetch -->|"LoadedRulesSummary or null"| Consumer
```

The module is a thin boundary between application code and the memory GraphQL transport. It owns the operation shape and result contract, while `memoryGraphql` owns the mechanics of issuing the request.

## Core Components

### LoadedRulesSummary

`LoadedRulesSummary` is the response interface returned when the GraphQL field `mingoMemoryLoadedSummary` contains a value.

| Field | Type | Meaning |
| --- | --- | --- |
| `workspaceRuleCount` | `number` | Number of workspace-level rules included in the loaded summary. |
| `customerRuleCount` | `number` | Number of customer-level rules included in the loaded summary. |
| `estimatedTokens` | `number` | Estimated token consumption of the loaded rules. |
| `maxTokens` | `number` | Maximum token capacity reported for the loaded rules. |

The interface is structural and contains no optional fields. A missing summary is represented by the function result being `null`, not by a partially populated object.

### `fetchLoadedRulesSummary`

```typescript
fetchLoadedRulesSummary(
  organizationId: string | null,
  signal?: AbortSignal,
): Promise<LoadedRulesSummary | null>
```

The function accepts an organization identifier and an optional abort signal. It invokes `memoryGraphql` with the loaded-rules query and variables shaped as `{ organizationId }`. The resolved GraphQL field is returned directly.

Behavior at the boundary is therefore:

- A non-null GraphQL summary is returned as a `LoadedRulesSummary` object.
- A null GraphQL summary is returned as `null`.
- Transport, GraphQL, or abort failures are not caught in this module and propagate to the caller through the rejected promise.

## GraphQL Contract

The module sends the following operation:

```graphql
query MingoMemoryLoadedRules($organizationId: ID) {
  mingoMemoryLoadedSummary(organizationId: $organizationId) {
    workspaceRuleCount
    customerRuleCount
    estimatedTokens
    maxTokens
  }
}
```

The variable is declared as `ID` and is nullable. The caller may therefore pass either an organization identifier or `null`. The response field is also nullable, matching the return type `Promise<LoadedRulesSummary | null>`.

## Request And Response Flow

```mermaid
sequenceDiagram
    participant Consumer as Mingo memory consumer
    participant Loader as fetchLoadedRulesSummary
    participant Transport as memoryGraphql
    participant API as Memory GraphQL API
    Consumer->>Loader: Pass organizationId and optional signal
    Loader->>Transport: Send MingoMemoryLoadedRules and variables
    Transport->>API: Request mingoMemoryLoadedSummary
    API-->>Transport: Counts and token limits, or null
    Transport-->>Loader: Typed GraphQL response
    Loader-->>Consumer: LoadedRulesSummary or null
```

## Data Flow And Token Capacity

The response exposes both an estimate and a maximum. The module does not derive a percentage or decide whether capacity has been exceeded; consumers can perform that presentation or policy calculation from the returned values.

```mermaid
flowchart TD
    Start["Loaded rules request"] --> Scope["Organization scope"]
    Scope --> Query["mingoMemoryLoadedSummary"]
    Query --> Counts["Workspace and customer rule counts"]
    Query --> Tokens["Estimated and maximum token values"]
    Counts --> Summary["LoadedRulesSummary"]
    Tokens --> Summary
    Summary --> Decision["Consumer-specific display or policy"]
```

A consumer that needs a utilization ratio can calculate `estimatedTokens / maxTokens`, but the module itself does not guarantee that `maxTokens` is non-zero or define behavior for a zero capacity. Such handling belongs at the consumption site.

## Usage Pattern

The following example illustrates the contract without assuming a particular UI framework:

```typescript
const summary = await fetchLoadedRulesSummary(organizationId, abortController.signal);

if (summary === null) {
  // The memory service returned no loaded-rule summary.
  return;
}

const ruleCount = summary.workspaceRuleCount + summary.customerRuleCount;
const tokenUsage = `${summary.estimatedTokens} / ${summary.maxTokens}`;
```

When a request should no longer be used, callers can abort it with the same `AbortController` whose signal was passed to the function. Because the module does not intercept abort errors, callers should apply their normal request-lifecycle handling around the promise.

## Integration Boundaries

### Memory GraphQL Transport

The imported `memoryGraphql` function is the only dependency used to perform I/O. This keeps the module independent of the underlying HTTP, authentication, serialization, and error-handling implementation. The loaded-rules module supplies:

- The operation text.
- The variables object containing `organizationId`.
- The optional `AbortSignal`.
- The expected response envelope type.

### Mingo Memory Consumers

Consumers receive a stable, small contract suitable for dashboards, context indicators, capacity warnings, or other memory-related views. Consumers should treat `null` as an absent summary rather than assuming all numeric fields are zero.

### Related Memory Contracts

The loaded summary describes aggregate state only. Detailed memory records, revisions, scope information, and actor metadata belong to the broader Mingo memory type layer. Rule creation, approval, conflict, and chat-memory payloads are separate contracts and should not be inferred from this summary interface.

## Error And Empty-State Semantics

The function has two distinct non-success cases:

1. **Empty or unavailable summary:** the GraphQL field resolves to `null`, and the function resolves to `null`.
2. **Request failure:** `memoryGraphql` rejects, and the function's promise rejects because no error is caught locally.

This distinction allows callers to render an intentional empty state for a null summary while handling network, authorization, validation, or cancellation failures through their existing error path.

## Testing Considerations

Tests for this module should verify the observable contract at the `memoryGraphql` boundary:

- The operation requests exactly the four summary fields.
- The variables contain the supplied organization identifier, including `null`.
- The abort signal is passed through unchanged when provided.
- A populated response is returned without changing its numeric values.
- A null `mingoMemoryLoadedSummary` field produces `null`.
- A rejected transport promise remains rejected to the caller.

The module contains no local calculations, so tests do not need to duplicate token arithmetic or rule-count logic that belongs to consumers.

## Operational Notes

- The query is organization-scoped through the optional `organizationId` variable.
- The response is an aggregate snapshot for the time at which the GraphQL request is processed; the module does not cache or refresh it.
- Numeric fields are typed as JavaScript numbers. Formatting, rounding, and utilization thresholds are consumer responsibilities.
- Cancellation is supported through the optional `AbortSignal` and depends on the behavior of the delegated `memoryGraphql` transport.

## Summary

The Mingo Memory Loaded Rules Api Types module is a narrow, typed read boundary for loaded memory-rule capacity. `LoadedRulesSummary` defines the four returned metrics, while `fetchLoadedRulesSummary` supplies organization scope, delegates transport to `memoryGraphql`, preserves nullable service semantics, and exposes cancellation to callers. Keeping these concerns separate lets the surrounding Mingo memory features decide how to display or act on the summary without coupling them to GraphQL request mechanics.

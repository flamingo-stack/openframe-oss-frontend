# Mingo Approval Rules Api Types

The Mingo Approval Rules Api Types module defines the client-side contract and GraphQL operations used to read and disable Mingo tool-approval rules. It sits at the boundary between the Mingo memory API and the web application: the `ApprovalRule` interface describes the returned domain object, while the query and mutation helpers enforce the module's read and write behavior.

The implementation is located in [`approval-rules-api.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/memory/api/approval-rules-api.ts).

## Purpose And Scope

The Mingo Approval Rules Api Types module supports two user-facing operations:

- Fetch enabled tool-approval rules for the current memory organization.
- Disable one approval rule by identifier.

The module is deliberately small, but it is an important compatibility boundary. It prefers a GraphQL schema that accepts an `enabled` filter and falls back to a legacy query when that filter is rejected by the server. Writes use a dedicated mutation and convert GraphQL user errors into the memory-layer `MemoryWriteError` type.

This module does not evaluate tool calls, persist local UI state, or render approval controls. Those responsibilities belong to the consuming Mingo memory, chat, and UI modules.

## Architecture Overview

```mermaid
flowchart TD
    Consumer["Mingo Consumer"] --> API["Approval Rules Api"]
    API --> Contract["ApprovalRule Contract"]
    API --> QueryKey["Approval Rules Query Key"]
    API --> GraphQL["Memory GraphQL Client"]
    GraphQL --> Server["Tool Approval Rules API"]
    API --> Error["Memory Write Error"]
```

The module composes three existing concerns:

1. **Domain contract** — `ApprovalRule` describes the rule returned by GraphQL.
2. **Memory transport** — `memoryGraphql` sends queries and mutations, while `memoryQueryKeys` supplies the cache-key namespace.
3. **Write-error normalization** — `MemoryWriteError` exposes server-reported mutation failures in the memory API's error model.

The implementation imports `MemoryOrganization`, `memoryGraphql`, and `memoryQueryKeys` from the sibling `memory-api` module, and imports `MemoryWriteError` from `memory-write-error`. Those modules are dependencies of this implementation; this document does not duplicate their broader APIs.

## Domain Model

### Approval Rule

`ApprovalRule` is the only exported type from this module. It represents a tool-approval policy associated with one organization.

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Stable identifier used when disabling the rule. |
| `toolName` | `string` | Machine-oriented tool name used by the tool system. |
| `toolTitle` | `string` | Human-readable tool name. It describes the tool independently of a particular call's arguments. |
| `organization` | `MemoryOrganization` | Organization to which the rule belongs. The GraphQL selection includes `id` and `name`. |
| `scope` | `'SESSION' \| 'ALWAYS'` | Lifetime of the approval rule. `SESSION` limits it to a session; `ALWAYS` makes it persistent until disabled. |
| `enabled` | `boolean` | Whether the rule is currently active. |

The `scope` union is intentionally closed. Consumers should handle the two server-supported values explicitly rather than treating scope as an arbitrary string.

### Type Shape

```typescript
interface ApprovalRule {
  id: string;
  toolName: string;
  toolTitle: string;
  organization: MemoryOrganization;
  scope: 'SESSION' | 'ALWAYS';
  enabled: boolean;
}
```

`ApprovalRule` is used both for query results and for the optional rule returned by the disable mutation. Consequently, consumers can reuse the same presentation and cache-update model for both read and write responses.

## Query Operations

### Query Field Selection

Both read paths request the same fields:

- `id`
- `toolName`
- `toolTitle`
- `organization { id name }`
- `scope`
- `enabled`

Keeping the selection in `APPROVAL_RULE_FIELDS` ensures that the preferred and legacy queries return equivalent client shapes.

### Preferred Query

`fetchApprovalRules` first sends `MingoApprovalRules` with the following server-side filter:

```graphql
query MingoApprovalRules {
  toolApprovalRules(filter: { enabled: true }) {
    id
    toolName
    toolTitle
    organization { id name }
    scope
    enabled
  }
}
```

The preferred path asks the server to return only enabled rules. The returned `toolApprovalRules` array is passed through without additional transformation.

### Legacy Query And Compatibility Fallback

Some deployments expose `toolApprovalRules` without the `filter` argument. The module detects that schema mismatch by testing the error message against `UNKNOWN_APPROVAL_RULES_FILTER`.

When the error matches, the module sends `MingoApprovalRulesLegacy`, which requests all rules and then applies the enabled check in the client:

```typescript
const data = await memoryGraphql<{ toolApprovalRules: ApprovalRule[] }>(
  LEGACY_APPROVAL_RULES_QUERY,
  {},
  signal,
);

return data.toolApprovalRules.filter(rule => rule.enabled);
```

Errors that are not recognized as the unsupported-filter condition are rethrown. This prevents network failures, authorization failures, malformed responses, and unrelated server errors from being hidden as compatibility behavior.

## Read Flow

```mermaid
flowchart TD
    Start["fetchApprovalRules called"] --> Preferred["Send filtered GraphQL query"]
    Preferred -->|"Success"| ReturnPreferred["Return enabled rules"]
    Preferred -->|"Unknown filter argument"| Legacy["Send legacy GraphQL query"]
    Preferred -->|"Other error"| Rethrow["Rethrow original error"]
    Legacy --> Filter["Filter rules where enabled is true"]
    Filter --> ReturnLegacy["Return enabled rules"]
```

The optional `AbortSignal` is forwarded to the preferred query and, if required, to the legacy query. This preserves cancellation behavior across the fallback boundary.

## Write Operations

### Disabling A Rule

`disableApprovalRule` accepts a rule identifier and sends `DisableMingoApprovalRule` with the input shape `{ ruleId: id }`:

```graphql
mutation DisableMingoApprovalRule($input: DisableToolApprovalRuleInput!) {
  disableToolApprovalRule(input: $input) {
    rule {
      id
      toolName
      toolTitle
      organization { id name }
      scope
      enabled
    }
    userErrors { code message }
  }
}
```

The mutation response contains:

- `rule`, which may be `null` or an `ApprovalRule`.
- `userErrors`, an array whose entries contain a nullable `code` and a message.

The function inspects the first user error. If one exists, it throws `MemoryWriteError` with the server message and optional code. A successful response must also contain a rule whose `enabled` value is false. If the rule is missing or remains enabled, the function throws the generic error `Approval rule was not disabled.`

### Write Validation Flow

```mermaid
flowchart TD
    Disable["disableApprovalRule id"] --> Mutation["Send disable mutation"]
    Mutation --> UserError{{"User errors?"}}
    UserError -->|"Yes"| WriteError["Throw MemoryWriteError"]
    UserError -->|"No"| RulePresent{{"Rule returned and disabled?"}}
    RulePresent -->|"Yes"| Success["Resolve void"]
    RulePresent -->|"No"| Invalid["Throw disable confirmation error"]
```

The postcondition check is significant: a mutation response without a disabled rule is not treated as success, even if the GraphQL request itself completed.

## Component Interaction

```mermaid
sequenceDiagram
    participant Consumer as Mingo Consumer
    participant Rules as Approval Rules Api
    participant Memory as Memory GraphQL Client
    participant Server as GraphQL Server
    Consumer->>Rules: fetchApprovalRules(signal)
    Rules->>Memory: filtered toolApprovalRules query
    Memory->>Server: GraphQL request
    alt Filter supported
        Server-->>Memory: enabled ApprovalRule array
        Memory-->>Rules: query data
        Rules-->>Consumer: enabled rules
    else Filter unsupported
        Server-->>Memory: unknown filter argument error
        Memory-->>Rules: compatibility error
        Rules->>Memory: legacy toolApprovalRules query
        Memory->>Server: GraphQL request
        Server-->>Memory: all ApprovalRule records
        Memory-->>Rules: query data
        Rules-->>Consumer: client-filtered enabled rules
    end
    Consumer->>Rules: disableApprovalRule(id)
    Rules->>Memory: disableToolApprovalRule mutation
    Memory->>Server: GraphQL request
    Server-->>Memory: rule and userErrors
    Memory-->>Rules: mutation data
    Rules-->>Consumer: void or normalized error
```

## Query-Key Integration

The exported `approvalRulesQueryKey` is a readonly tuple created by appending `'approval-rules'` to `memoryQueryKeys.all`:

```typescript
export const approvalRulesQueryKey = [...memoryQueryKeys.all, 'approval-rules'] as const;
```

This gives approval-rule data a stable identity within the memory query-key namespace. Query and cache consumers should use this exported key rather than recreating an equivalent array. The `as const` assertion preserves literal tuple types and makes the key suitable for strongly typed query libraries.

The module itself does not perform cache invalidation after disabling a rule. A caller that caches `fetchApprovalRules` results should decide whether to invalidate, refetch, or update the cached list after `disableApprovalRule` resolves.

## Error Handling

The module has three distinct error paths:

1. **Transport or unexpected read error** — `fetchApprovalRules` rethrows the original error unless it specifically identifies an unsupported `filter` argument.
2. **GraphQL user error during disable** — the first `{ code, message }` entry becomes a `MemoryWriteError`.
3. **Unexpected disable result** — a missing rule or still-enabled rule produces `Error('Approval rule was not disabled.')`.

This separation preserves the distinction between compatibility handling and operational failure. Only the known schema mismatch triggers fallback.

## Data And Invariants

The implementation establishes the following invariants for callers:

- A resolved `fetchApprovalRules` result contains only rules with `enabled === true`, regardless of whether the preferred or legacy query was used.
- Every returned rule has the fields in `ApprovalRule`, including organization identity and name.
- A resolved `disableApprovalRule` call represents a response in which the returned rule exists and is disabled.
- A rejected disable call may expose a server error code through `MemoryWriteError`.
- Cancellation is supported for both read attempts when the preferred query falls back.

The server remains authoritative for rule state. The client-side enabled filter in the legacy path is a compatibility measure, not an alternative rule-evaluation engine.

## Usage Guidance

A typical consumer should:

1. Use `approvalRulesQueryKey` when registering or invalidating cached approval-rule data.
2. Call `fetchApprovalRules` with the active request's `AbortSignal` where available.
3. Display `toolTitle` to people and use `toolName` when matching tool-system identifiers.
4. Treat `scope` as the explicit `SESSION` or `ALWAYS` union.
5. Call `disableApprovalRule` with the server-provided `id`.
6. Handle `MemoryWriteError` separately when the UI needs to show a server-provided message or error code.
7. Refetch or invalidate approval-rule data after a successful disable operation if the caller maintains a cache.

Avoid assuming that the preferred filtered query is available in every environment. The fallback is part of the module's compatibility contract and should not be bypassed by duplicating the GraphQL request in a consumer.

## Boundary And Maintenance Notes

- Changes to `ApprovalRule` must remain compatible with both query selections and the mutation's nested `rule` response.
- If the server changes its unknown-argument error format, update `UNKNOWN_APPROVAL_RULES_FILTER`; otherwise older deployments may fail without reaching the legacy query.
- If a new approval-rule scope is introduced, update the TypeScript union and all consumers that branch on `scope`.
- If disable mutations begin returning multiple actionable user errors, the current first-error policy may need to become an aggregate or selection strategy.
- If mutation responses stop returning a rule, the postcondition check must be revised deliberately rather than silently treating the operation as successful.

## Source And Related Boundaries

The implementation source is [approval-rules-api.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/memory/api/approval-rules-api.ts). The module relies on the sibling memory API transport and organization types in the same source area, but no additional documentation links are included here because their generated documentation paths were not provided or verified.

# Ai Organization Guardrails Types

The **Ai Organization Guardrails Types** module defines the client-side contracts and React Query hooks used to read, materialize, and reset AI guardrails for an individual organization. It sits in the web application's AI settings area and communicates with the `ai-agent` GraphQL API through the raw `/chat/graphql` endpoint.

The module has two responsibilities:

- Provide normalized TypeScript representations of organization guardrails and individual policy rules.
- Encapsulate query, save, reset, loading, error, and cache-invalidation behavior for organization-level guardrail settings.

The implementation is located in `apps/web/src/app/(app)/settings/ai-settings/components/guardrails/use-organization-guardrails.ts`.

## Module Scope

Ai Organization Guardrails Types models the **effective** guardrail configuration for one organization. The effective configuration can come from either the tenant default policy or an organization-specific materialized policy:

- `inheritDefault: true` means the organization is using tenant defaults.
- `inheritDefault: false` means the organization has its own materialized policy.
- `sourceTemplate` identifies the template used when the organization's policy was materialized, when one is available.
- `overrides` records organization-specific approval-level changes by rule natural key.

Tenant-level policy templates are outside this module's implementation. This module receives a template identifier when saving an organization configuration and delegates materialization to the GraphQL API.

## Architecture Overview

```mermaid
flowchart TD
    SettingsUI["AI Settings UI"] --> ReadHook["useOrganizationGuardrails"]
    SettingsUI --> SaveHook["useUpdateOrganizationGuardrails"]
    SettingsUI --> ResetHook["useResetOrganizationGuardrails"]
    ReadHook --> QueryCache["React Query Cache"]
    SaveHook --> QueryCache
    ResetHook --> QueryCache
    ReadHook --> GraphQL["apiClient POST /chat/graphql"]
    SaveHook --> GraphQL
    ResetHook --> GraphQL
    GraphQL --> AgentAPI["ai-agent GraphQL API"]
    AgentAPI --> ReadHook
    AgentAPI --> SaveHook
    AgentAPI --> ResetHook
```

The hooks deliberately keep UI feedback in the caller. The save and reset hooks report mutation state and errors through the returned mutation promise, while confirmation dialogs, notifications, and page-specific messaging remain the responsibility of the consuming screen.

## Core Type Contracts

### GuardrailRuleGql

`GuardrailRuleGql` describes the rule shape returned by GraphQL:

| Field | Type | Purpose |
| --- | --- | --- |
| `tool` | `string` | Tool or capability to which the rule applies. |
| `function` | `string \| null` | Optional function-level qualifier. |
| `policyGroup` | `string \| null` | Optional logical policy grouping. |
| `category` | `string \| null` | Optional rule category. |
| `operation` | `string \| null` | Optional operation covered by the rule. |
| `commandPattern` | `string \| null` | Optional command or invocation pattern. |
| `approvalLevel` | `ApprovalLevel` | Required approval behavior for the rule. |
| `naturalKey` | `string` | Stable identifier used to match and override the rule. |

The descriptive fields are nullable because the GraphQL response can omit information that is not applicable to a rule. `tool`, `approvalLevel`, and `naturalKey` are required by the client contract.

### OrganizationGuardrailsGql

`OrganizationGuardrailsGql` is the wire-level organization response. It contains:

- `organizationId`: The organization server identifier.
- `inheritDefault`: Whether the organization inherits the tenant default policy.
- `sourceTemplate`: The source policy template identifier, or `null`.
- `active`: Whether guardrails are active for the organization.
- `rules`: GraphQL rules using nullable descriptive fields.
- `overrides`: Approval-level overrides keyed by `naturalKey`.

This interface is intentionally internal to the module because consumers should work with the normalized `OrganizationGuardrails` type instead of the raw GraphQL representation.

### OrganizationGuardrails

`OrganizationGuardrails` exposes the same organization metadata as `OrganizationGuardrailsGql`, but replaces the raw rule list with normalized `PolicyRule` values:

```typescript
interface OrganizationGuardrails extends Omit<OrganizationGuardrailsGql, 'rules'> {
  rules: PolicyRule[];
}
```

The shared `PolicyRule` contract is imported from `guardrails.types`. The normalization step converts nullable descriptive values to empty strings so callers can render and group rules without repeatedly handling `null`.

### OrganizationGuardrailsInput

`OrganizationGuardrailsInput` is the write contract accepted by the update hook:

| Field | Type | Purpose |
| --- | --- | --- |
| `templateId` | `string` | Server identifier of the base template policy. |
| `overrides` | `{ naturalKey: string; approvalLevel: ApprovalLevel }[]` | Organization-specific approval changes. |

The input does not contain a complete rule list. The server materializes the organization's policy from the selected template and the supplied overrides.

## Rule Normalization

`toPolicyRule` is the boundary between the GraphQL representation and the shared client representation. It preserves the rule identity and approval behavior while replacing nullable descriptive fields with empty strings.

```typescript
export function toPolicyRule(rule: GuardrailRuleGql): PolicyRule {
  return {
    tool: rule.tool,
    function: rule.function ?? '',
    policyGroup: rule.policyGroup ?? '',
    category: rule.category ?? '',
    operation: rule.operation ?? '',
    commandPattern: rule.commandPattern ?? '',
    approvalLevel: rule.approvalLevel,
    naturalKey: rule.naturalKey,
  };
}
```

This normalization provides three useful guarantees:

1. Rule consumers receive a consistent `PolicyRule` shape.
2. Optional rule metadata is safe for display, filtering, and grouping.
3. `naturalKey` and `approvalLevel` remain unchanged, preserving policy identity and enforcement semantics.

## Query Keys And Cache Identity

The module centralizes React Query keys in `organizationGuardrailsQueryKeys`:

```typescript
export const organizationGuardrailsQueryKeys = {
  all: ['organization-guardrails'] as const,
  detail: (organizationId: string) =>
    [...organizationGuardrailsQueryKeys.all, { organizationId }] as const,
};
```

The organization identifier is part of the cache key, so each organization's effective policy is cached independently. Mutations invalidate the corresponding detail key rather than clearing every organization guardrail query.

## Reading Organization Guardrails

### `useOrganizationGuardrails`

```typescript
useOrganizationGuardrails(
  organizationId: string,
  options?: { enabled?: boolean },
)
```

The hook returns:

| Property | Description |
| --- | --- |
| `guardrails` | `OrganizationGuardrails` when loaded, otherwise `null`. |
| `isLoading` | React Query loading state. |
| `error` | Query error, if loading or response processing failed. |
| `refetch` | React Query refetch function. |

The query runs only when both conditions are true:

- The optional `enabled` setting is not `false`.
- `organizationId` is non-empty.

The query sends `GetOrganizationGuardrails` to `/chat/graphql` with the organization identifier as a GraphQL variable. It requests organization metadata, effective rules, and approval overrides. The response is passed through `extractGraphQlData`, then every rule is normalized with `toPolicyRule`.

If the GraphQL response contains no `organizationGuardrails` value, the query throws `Failed to load organization guardrails`. This prevents a missing payload from being presented as a valid empty policy.

### Read Flow

```mermaid
sequenceDiagram
    participant UI as Settings UI
    participant Hook as Organization Query Hook
    participant Cache as React Query Cache
    participant Client as API Client
    participant API as ai-agent GraphQL API
    UI->>Hook: Request organization guardrails
    Hook->>Cache: Read organization detail key
    Hook->>Client: POST GetOrganizationGuardrails
    Client->>API: organizationId variable
    API-->>Client: Effective guardrails payload
    Client-->>Hook: GraphQL response
    Hook->>Hook: Extract data and normalize rules
    Hook->>Cache: Store normalized result
    Hook-->>UI: guardrails, loading, error, refetch
```

## Updating Organization Guardrails

### `useUpdateOrganizationGuardrails`

```typescript
useUpdateOrganizationGuardrails(organizationId: string)
```

The hook returns:

| Property | Description |
| --- | --- |
| `update` | Async mutation function accepting `OrganizationGuardrailsInput`. |
| `isPending` | Indicates whether the save mutation is in progress. |

The update mutation sends `UpdateOrganizationGuardrails` with:

- `organizationId` as the organization variable.
- `templateId` and `overrides` inside the `input` variable.

The GraphQL mutation requests the resulting organization metadata and `userErrors.message`. `throwOnErrors` converts GraphQL or mutation-level errors into a rejected mutation promise using the message `Failed to save customer guardrails` as the fallback context.

On success, the hook invalidates the organization's detail query key. The next read therefore obtains the server's newly materialized effective policy rather than relying on stale rule data.

### Save Flow

```mermaid
flowchart TD
    Edit["User edits organization guardrails"] --> Build["Build OrganizationGuardrailsInput"]
    Build --> Mutation["useUpdateOrganizationGuardrails"]
    Mutation --> Post["POST UpdateOrganizationGuardrails"]
    Post --> Server["Materialize template plus overrides"]
    Server --> Result{{"Mutation succeeded?"}}
    Result -->|"Yes"| Invalidate["Invalidate organization detail key"]
    Result -->|"No"| Error["Reject mutation promise"]
    Invalidate --> Reload["React Query refetches on next read"]
    Error --> Caller["Caller owns feedback"]
```

## Resetting Organization Guardrails

### `useResetOrganizationGuardrails`

```typescript
useResetOrganizationGuardrails(organizationId: string)
```

The hook returns:

| Property | Description |
| --- | --- |
| `reset` | Async mutation function with no input arguments. |
| `isPending` | Indicates whether the reset mutation is in progress. |

The reset mutation sends `ResetOrganizationGuardrails` with the organization identifier. The server removes the organization's materialized override state so the organization inherits tenant defaults again. The mutation requests `userErrors.message`, and `throwOnErrors` uses `Failed to reset customer guardrails` as the fallback error context.

On success, the organization detail query is invalidated. A subsequent query should return `inheritDefault: true` and the effective tenant rules supplied by the server.

### Reset Flow

```mermaid
stateDiagram-v2
    state "Organization Policy" as OrganizationPolicy
    state "Reset Pending" as ResetPending
    state "Inherited Defaults" as InheritedDefaults
    state "Reset Failed" as ResetFailed
    OrganizationPolicy --> ResetPending: reset()
    ResetPending --> InheritedDefaults: mutation succeeds
    ResetPending --> ResetFailed: GraphQL or transport error
    InheritedDefaults --> OrganizationPolicy: update with new template
    ResetFailed --> OrganizationPolicy: caller retries
```

## GraphQL Operations

### Get Operation

The read operation is `GetOrganizationGuardrails` and requests:

- Organization identity and inheritance metadata.
- Active status.
- The effective rule list using `GUARDRAIL_RULE_FIELDS`.
- The organization's approval overrides.

The shared field fragment is represented as a string constant rather than a GraphQL document because this endpoint is intentionally sent as a raw POST. The `ai-agent` schema is not included in the application's generated `schema.graphql`.

### Update Operation

The update operation is `UpdateOrganizationGuardrails`. Its input is a GraphQL `OrganizationGuardrailsInput!`, and its response contains the resulting organization metadata plus user-facing errors.

The client does not locally merge the update response into the rule list. Instead, it invalidates the cached detail query and allows the server to return the authoritative effective configuration.

### Reset Operation

The reset operation is `ResetOrganizationGuardrails`. It accepts only the organization identifier and returns user errors. Like update, it relies on query invalidation rather than optimistic local state replacement.

## Error And Loading Semantics

The module distinguishes between query and mutation behavior:

- **Read failures** are exposed through `error`; missing organization data becomes an explicit query error.
- **Save failures** reject `update`, allowing the caller to show save-specific feedback.
- **Reset failures** reject `reset`, allowing the caller to show confirmation-flow feedback.
- **Save and reset pending states** are exposed through `isPending` so callers can disable controls and prevent duplicate submissions.
- **Cache refresh** occurs only after successful mutations.

No optimistic update is performed. This is important because the server resolves the effective policy from a template and overrides, and the server remains the source of truth for the resulting rule set.

## End-To-End Interaction Model

```mermaid
flowchart LR
    Organization["Organization Selection"] --> Read["Load Effective Guardrails"]
    Read --> Normalize["Normalize Nullable Rule Fields"]
    Normalize --> Display["Display Rules And Overrides"]
    Display --> Choice{{"Choose Action"}}
    Choice -->|"Save"| Input["Template ID And Overrides"]
    Choice -->|"Reset"| Confirm["Confirm Reset"]
    Input --> Update["Update Mutation"]
    Confirm --> Reset["Reset Mutation"]
    Update --> Invalidate["Invalidate Organization Cache"]
    Reset --> Invalidate
    Invalidate --> Read
```

## Integration Guidance

Consumers should use the hooks rather than making direct requests to `/chat/graphql`. This preserves the module's query-key convention, response extraction, normalization, error handling, and invalidation behavior.

A typical save interaction is:

```typescript
const { guardrails, isLoading, error } = useOrganizationGuardrails(organizationId);
const { update, isPending: isSaving } = useUpdateOrganizationGuardrails(organizationId);

await update({
  templateId,
  overrides: selectedOverrides,
});
```

A typical reset interaction is:

```typescript
const { reset, isPending: isResetting } = useResetOrganizationGuardrails(organizationId);

await reset();
```

The consuming screen should handle confirmation, success notifications, error notifications, and navigation. The hooks intentionally return only data and operation state so they remain reusable across customer-edit and organization-settings flows.

## Design Considerations

### Server-Authoritative Effective Policy

The module treats the server response as authoritative. It does not reconstruct effective rules from `sourceTemplate`, `overrides`, or the local rule list. This avoids duplicating policy materialization logic in the frontend.

### Explicit Inheritance State

Inheritance is represented directly by `inheritDefault`, rather than inferred from an empty override list. An organization can have no visible overrides while still owning a materialized policy, so callers should use `inheritDefault` to render inheritance status.

### Stable Rule Identity

`naturalKey` is the stable identity used by both returned rules and override inputs. UI code should retain this value when editing approval levels and should not derive a replacement key from display fields.

### Nullable Wire Fields And Non-Nullable UI Fields

The conversion in `toPolicyRule` is intentional. GraphQL nullability reflects the server contract, while the shared `PolicyRule` model is optimized for client-side grouping and rendering. New rule fields should follow the same boundary rule: preserve the wire contract and normalize only at the conversion point.

## Maintenance Notes

When changing this module:

1. Keep GraphQL selection fields synchronized with `GuardrailRuleGql` and `OrganizationGuardrailsGql`.
2. Preserve `organizationId` in every query key and mutation invalidation.
3. Use `throwOnErrors` for mutation-level GraphQL errors so `userErrors` are not silently ignored.
4. Re-run the normalization path whenever a nullable rule field is added.
5. Prefer a refetch after policy changes because materialization is performed by the server.
6. Keep UI-specific feedback outside the hooks unless the module's responsibility is intentionally expanded.

# Ai Organization Config Types

The Ai Organization Config Types module defines the client-side contract and React Query operations for an organization's customer-facing AI configuration. It loads the effective configuration for one organization, updates organization-specific overrides, restores tenant inheritance, and restores inherited quick actions.

The implementation is located in [`use-organization-ai-config.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/ai-settings/hooks/use-organization-ai-config.ts). It is part of the web application's AI settings area and communicates with the ai-agent GraphQL API through the raw `/chat/graphql` endpoint.

## Purpose And Scope

The module addresses configuration that affects the AI experience presented to a customer's users. It models both explicitly customized values and effective values resolved by the backend:

- Provider and model selection.
- Answer style and an optional custom prompt.
- Organization-specific quick actions.
- Whether the organization inherits the tenant defaults.
- The timestamp of the most recent configuration update.

The module deliberately excludes client appearance settings such as the name, avatar, theme, and accent. Those settings are owned by the separate Client View configuration flow, as noted in the implementation comments.

## Position In The Application

The module sits below the AI settings UI and above the shared API and caching layers. Its public surface consists of one data interface, query-key helpers, and four hooks.

```mermaid
flowchart TD
    SettingsUi["AI Settings UI"] --> ConfigHooks["Ai Organization Config Types Hooks"]
    ConfigHooks --> ReactQuery["TanStack React Query"]
    ConfigHooks --> ApiClient["apiClient"]
    ApiClient --> GraphqlEndpoint["POST /chat/graphql"]
    GraphqlEndpoint --> AiAgent["ai-agent GraphQL API"]
    ConfigHooks --> SharedContracts["AI Settings Types and GraphQL Error Helpers"]
    ClientView["Client View Configuration"] -.->|"Owns appearance settings"| SettingsUi
```

## Core Contract

### Organization Client AI Configuration

`OrganizationClientAiConfig` is the effective configuration returned by the read operation.

| Field | Type | Meaning |
| --- | --- | --- |
| `organizationId` | `string` | Organization whose effective configuration was resolved. |
| `inheritDefault` | `boolean` | `true` when the organization has no AI configuration override and receives tenant defaults. |
| `llmProvider` | `AIProvider \| null` | Effective language-model provider. `AIProvider` is imported from the shared AI settings types. |
| `providerModel` | `string \| null` | Effective model identifier for the selected provider. |
| `answerStyle` | `AnswerStyle \| null` | Effective response style. Supported shared values are `SHORT`, `STANDARD`, `DETAILED`, and `CUSTOM`. |
| `customPrompt` | `string \| null` | Optional organization or tenant prompt customization. |
| `quickActions` | `AiQuickAction[] \| null` | Effective quick-action list. `null` indicates that neither the organization nor tenant has configured a list and the runtime may use its bundled fallback. |
| `quickActionsIsDefault` | `boolean` | `true` while the organization follows the tenant's live quick-action list. |
| `updatedAt` | `string \| null` | Timestamp associated with the effective configuration update. |

The API returns effective values rather than only persisted organization values. Consequently, an inherited organization can have populated provider, model, answer-style, prompt, and quick-action fields even though those values are supplied by the tenant default.

### Update Input

The update hook accepts `AgentAiConfigInput` from the shared AI settings type definitions. Its optional fields are:

- `llmProvider`.
- `providerModel`.
- `answerStyle`.
- `customPrompt`.
- `quickActionsIsDefault`.
- `quickActions`.

The backend handles inheritance semantics. In particular, the implementation comments document that `quickActionsIsDefault` is not sufficient to re-enable inherited quick actions during an organization update; the dedicated reset-quick-actions mutation must be used.

### GraphQL Response Contracts

The hooks use the shared GraphQL response types:

- `GraphqlResponse<T>` allows `data` and a list of top-level GraphQL errors.
- `MutationPayloadGql` exposes mutation-level `userErrors`.
- `throwOnErrors` converts GraphQL or mutation errors into a failed mutation result with a user-facing operation-specific error message.

## Query-Key Design

The exported `organizationAiConfigQueryKeys` object provides stable cache keys:

```typescript
const organizationAiConfigQueryKeys = {
  all: ['organization-client-ai-config'] as const,
  detail: (organizationId: string) => [
    ...organizationAiConfigQueryKeys.all,
    { organizationId },
  ] as const,
};
```

The detail key scopes cached data to one organization. All mutation hooks invalidate the matching detail key after a successful operation, ensuring that the next read reflects the server's newly resolved effective configuration.

## Hook Reference

### `useOrganizationClientAiConfig`

Loads the effective client AI configuration for an organization.

```typescript
useOrganizationClientAiConfig(
  organizationId: string,
  options?: { enabled?: boolean },
): {
  config: OrganizationClientAiConfig | null;
  isLoading: boolean;
  error: Error | null;
  refetch: () => unknown;
}
```

Behavior:

1. Builds the organization-specific React Query key.
2. Sends `GetOrganizationClientAiConfig` to `/chat/graphql` with the `organizationId` variable.
3. Extracts `organizationClientAiConfig` using `extractGraphQlData`.
4. Throws `Failed to load customer AI configuration` if the response contains no configuration object.
5. Runs only when the caller enables the hook and `organizationId` is non-empty.
6. Returns `null` for `config` until data has loaded.

The hook does not transform the effective values. The backend's inheritance resolution is preserved for the UI.

### `useUpdateOrganizationClientAiConfig`

Stores an organization-specific client AI configuration and therefore breaks inheritance for the organization.

```typescript
useUpdateOrganizationClientAiConfig(organizationId: string): {
  update: (input: AgentAiConfigInput) => Promise<unknown>;
  isPending: boolean;
}
```

The mutation sends `UpdateOrganizationClientAiConfig` with the organization identifier and input object. On success, it invalidates the organization's detail query. Feedback is intentionally left to the caller, which owns the save flow and its notifications.

### `useResetOrganizationClientAiConfig`

Removes the organization's AI override so the organization inherits tenant defaults again.

```typescript
useResetOrganizationClientAiConfig(organizationId: string): {
  reset: () => Promise<unknown>;
  isPending: boolean;
}
```

The mutation sends `ResetOrganizationClientAiConfig` with no configuration payload. A successful response invalidates the organization detail query. Confirmation and user feedback are owned by the caller.

### `useResetOrganizationClientAiQuickActions`

Removes only the organization's custom quick-action list while retaining the remainder of the organization override.

```typescript
useResetOrganizationClientAiQuickActions(organizationId: string): {
  resetQuickActions: () => Promise<unknown>;
  isPending: boolean;
}
```

The mutation sends `ResetOrganizationClientAiQuickActions`. After success, the effective response should indicate that quick actions are inherited by setting `quickActionsIsDefault` to `true`, subject to the server's effective configuration rules.

## GraphQL Operations

The module defines four raw GraphQL documents.

| Operation | GraphQL kind | Variables | Returned data |
| --- | --- | --- | --- |
| `GetOrganizationClientAiConfig` | Query | `organizationId: ID!` | Full effective organization client AI configuration. |
| `UpdateOrganizationClientAiConfig` | Mutation | `organizationId: ID!`, `input: AgentAiConfigInput!` | Organization ID, inheritance flag, update timestamp, and `userErrors`. |
| `ResetOrganizationClientAiConfig` | Mutation | `organizationId: ID!` | `userErrors`. |
| `ResetOrganizationClientAiQuickActions` | Mutation | `organizationId: ID!` | `userErrors`. |

The read operation requests the complete effective configuration, including quick-action presentation fields such as `iconName`, `iconUrl`, and `iconProps`. The update operation intentionally requests a smaller result because the hook refreshes the full effective record through query invalidation.

## Read Flow

```mermaid
sequenceDiagram
    participant UI as "AI Settings UI"
    participant Hook as "useOrganizationClientAiConfig"
    participant Query as "TanStack Query"
    participant Client as "apiClient"
    participant API as "ai-agent GraphQL API"

    UI->>Hook: "Provide organizationId and enabled"
    Hook->>Query: "Read organization detail key"
    Query->>Client: "POST GetOrganizationClientAiConfig"
    Client->>API: "organizationId variable"
    API-->>Client: "Effective configuration or GraphQL errors"
    Client-->>Query: "GraphQL response"
    Query-->>Hook: "config, loading, error, refetch"
    Hook-->>UI: "Render effective settings"
```

## Mutation And Cache Flow

```mermaid
flowchart LR
    Edit["Edit organization AI settings"] --> Update["Update organization config"]
    Update --> SaveApi["GraphQL update mutation"]
    SaveApi --> Invalidate["Invalidate organization detail key"]
    Invalidate --> Reload["Refetch effective configuration"]
    Reload --> Effective["Tenant defaults or organization override"]

    ResetAll["Reset organization override"] --> ResetApi["GraphQL reset mutation"]
    ResetApi --> Invalidate

    ResetActions["Use tenant quick actions"] --> ResetActionsApi["GraphQL quick-action reset mutation"]
    ResetActionsApi --> Invalidate
```

## Inheritance Model

The module exposes two related inheritance indicators:

- `inheritDefault` describes inheritance for the broader organization AI configuration.
- `quickActionsIsDefault` describes inheritance for quick actions independently.

This separation permits an organization to customize provider, model, answer style, or prompt while still following the tenant's current quick-action list. Conversely, an organization can have custom quick actions while its other AI settings follow tenant defaults, depending on the backend state.

```mermaid
stateDiagram-v2
    [*] --> TenantEffective
    TenantEffective --> OrganizationOverride: "Update organization config"
    OrganizationOverride --> TenantEffective: "Reset organization config"
    TenantEffective --> CustomQuickActions: "Persist organization quick actions"
    CustomQuickActions --> TenantQuickActions: "Reset organization quick actions"
    TenantQuickActions --> CustomQuickActions: "Persist organization quick actions"
```

When `quickActions` is `null`, the absence represents no configured list at either level, not an empty customized list. Consumers should preserve that distinction when deciding whether to show a configured list, an inherited list, or the product's bundled fallback.

## Error Handling And Loading Semantics

The hooks follow React Query's asynchronous state model:

- Reads expose `isLoading`, `error`, `config`, and `refetch`.
- Writes expose only the mutation function and `isPending`; caller-owned UI handles success messages, confirmation, and error presentation.
- A missing read payload becomes a failed query with `Failed to load customer AI configuration`.
- Update, full reset, and quick-action reset use distinct error prefixes so callers and logs can identify the failed operation.
- Query invalidation happens only after a mutation succeeds; failed mutations do not discard the last cached configuration.

## Integration Considerations

### Organization Identity

The organization identifier is required by every operation. The read hook prevents execution for an empty identifier, while mutation hooks assume the caller supplies a valid identifier. Pages that change the selected organization should create hooks with the current organization ID and avoid reusing a mutation bound to a previous organization.

### Effective Versus Persisted Values

The query result is not a raw persistence record. It is the server-resolved effective configuration. A form that edits organization overrides should therefore distinguish between:

- The values currently displayed to the user.
- Whether those values are inherited.
- The values that should be sent as an organization override.

### Quick-Action Reset

Do not model the quick-action "use defaults" action as an ordinary update that only toggles `quickActionsIsDefault`. The implementation explicitly uses a separate mutation because the backend ignores that flag for organization updates.

### Appearance Configuration

Client AI content configuration and client appearance configuration are separate concerns. Name, avatar, theme, and accent should be obtained through the Client View flow rather than added to `OrganizationClientAiConfig`.

## Related Module Boundaries

The module consumes shared definitions from the AI settings type and GraphQL helper modules in the same settings area, including `AgentAiConfigInput`, `AiQuickAction`, `AnswerStyle`, `GraphqlResponse`, and `MutationPayloadGql`. The module tree also identifies adjacent AI settings contracts for agent configuration, client view, guardrails, supported models, and update inputs. Those contracts should remain separate unless the API operation itself crosses their boundaries.

## Maintenance Guidance

When changing this module:

1. Keep query-key changes coordinated with every invalidation call.
2. Update the GraphQL selection set and `OrganizationClientAiConfig` together.
3. Preserve effective-value semantics; do not silently reinterpret inherited fields as missing values.
4. Keep quick-action reset as a dedicated operation unless the backend contract changes.
5. Preserve caller-owned feedback responsibilities so hooks remain reusable across settings surfaces.
6. Add or update tests for inherited configuration, organization overrides, full reset, quick-action-only reset, missing query data, and mutation errors.

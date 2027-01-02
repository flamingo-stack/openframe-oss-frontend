# Ai Agent Config Types

The Ai Agent Config Types module defines the typed boundary and React Query behavior for tenant-wide AI configuration. It supports two agent experiences: the `CLIENT` agent, used by Fae, and the `ADMIN` agent, used by Mingo. The module reads configuration through GraphQL, normalizes nullable server values into stable frontend values, and exposes mutations that keep dependent caches synchronized.

The implementation is located in `apps/web/src/app/(app)/settings/ai-settings/hooks/use-agent-ai-config.ts`. Although the module is categorized as a types module, its core components include the GraphQL response types and the hooks that fetch and update those types.

## Responsibilities

The module has five primary responsibilities:

1. Define the GraphQL response shape for an agent configuration and its quick actions.
2. Convert nullable GraphQL values into the frontend `AgentAiConfig` model.
3. Fetch client and admin configuration through React Query.
4. Update configuration through GraphQL mutations with consistent error handling.
5. Invalidate related React Query caches after successful updates.

It does not render settings UI, display toasts, or own form state. Callers are responsible for user feedback and for composing configuration updates with other settings updates.

## Module Context

Ai Agent Config Types belongs to the web application's AI settings area. It consumes shared AI settings types and GraphQL query documents, while its cache invalidation connects AI settings to dialog-model and organization-scoped configuration state.

```mermaid
flowchart LR
    SettingsUI["AI Settings UI"] --> ClientHook["useClientAiConfig"]
    SettingsUI --> AdminHook["useAdminAiConfig"]
    SettingsUI --> ClientMutation["useUpdateClientAiConfig"]
    SettingsUI --> AdminMutation["useUpdateAdminAiConfig"]
    ClientHook --> QueryClient["React Query Cache"]
    AdminHook --> QueryClient
    ClientMutation --> GraphQL["Chat GraphQL Endpoint"]
    AdminMutation --> GraphQL
    ClientHook --> GraphQL
    AdminHook --> GraphQL
    ClientMutation --> OrgCache["Organization AI Config Cache"]
    AdminMutation --> DialogCache["Dialog Model Cache"]
```

## Core Types

### QuickActionGql

`QuickActionGql` describes one quick action as returned by GraphQL:

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Stable quick-action identifier. |
| `name` | `string` | Display name of the action. |
| `instructions` | `string` | Instructions supplied when the action is invoked. |
| `iconName` | `string \| null \| undefined` | Optional registered icon name. |
| `iconUrl` | `string \| null \| undefined` | Optional icon URL. |
| `iconProps` | `Record<string, unknown> \| null \| undefined` | Optional JSON icon configuration, such as a color value. |

The response type permits omitted and null icon fields because the GraphQL response can represent an action without an icon configuration.

### AgentAiConfigGql

`AgentAiConfigGql` is the raw GraphQL configuration shape. It contains:

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Configuration identifier. |
| `agentType` | `AgentType` | Identifies the `CLIENT` or `ADMIN` agent. |
| `llmProvider` | `AIProvider` | Selected language-model provider. |
| `providerModel` | `string` | Provider-specific model identifier. |
| `answerStyle` | `AnswerStyle \| null` | Optional response-style preference. |
| `customPrompt` | `string \| null` | Optional tenant-specific prompt. |
| `quickActionsIsDefault` | `boolean \| null` | Whether quick actions still come from product defaults. |
| `quickActions` | `QuickActionGql[] \| null` | Configured quick actions, when present. |
| `createdAt` | `string` | Creation timestamp. |
| `updatedAt` | `string \| null` | Last update timestamp, when the server provides one. |

`AgentAiConfigGql` is deliberately separate from the frontend model. The separation keeps GraphQL nullability and transport details at the boundary.

### UseAiConfigOptions

`UseAiConfigOptions` controls whether a configuration query is active:

```typescript
interface UseAiConfigOptions {
  enabled?: boolean;
}
```

The default is `enabled: true`. Settings screens can disable a query for an inactive tab or otherwise defer a request.

### Frontend Model

The normalized return value is the shared `AgentAiConfig` type imported from the AI settings types module. The normalizer guarantees these values:

- `answerStyle` is always present as a value or `null`.
- `customPrompt` is always present as a value or `null`.
- `quickActionsIsDefault` defaults to `true` when the server returns `null`.
- `quickActions` is always an array.
- Each quick action has `null` rather than `undefined` for optional icon fields.
- `updatedAt` is always present as a value or `null`.

This gives consumers a stable model without requiring repeated null checks for omitted collections or optional GraphQL fields.

## Normalization Flow

The private `toAgentAiConfig` function maps `AgentAiConfigGql` to `AgentAiConfig`. It preserves identifiers and scalar configuration values, then applies frontend defaults to nullable fields.

```mermaid
flowchart TD
    Raw["AgentAiConfigGql response"] --> ConfigMap["toAgentAiConfig"]
    ConfigMap --> NullableFields["Normalize nullable scalar fields"]
    ConfigMap --> DefaultFlag["Default quickActionsIsDefault to true"]
    ConfigMap --> ActionList["Map quickActions or use an empty array"]
    ActionList --> IconFields["Normalize icon fields to null"]
    NullableFields --> Model["AgentAiConfig"]
    DefaultFlag --> Model
    IconFields --> Model
```

A missing configuration is not treated as an error. `fetchAiConfig` returns `null` when the selected GraphQL response field is empty, and the query hook exposes `config: null` in that state.

## Query Hooks

### Query Key

All agent configuration queries use the key produced by `agentAiConfigQueryKeys.detail(agentType)`:

```typescript
['agent-ai-config', agentType]
```

This separates client and admin configurations while allowing each configuration to be updated or invalidated precisely.

### useClientAiConfig

`useClientAiConfig` loads the tenant-wide client configuration by calling the shared query helper with:

- Agent type: `CLIENT`
- Query document: `GET_CLIENT_AI_CONFIG_QUERY`
- Response field: `clientAiConfig`

The client configuration is the effective default for organizations that have not overridden it with organization-scoped settings.

### useAdminAiConfig

`useAdminAiConfig` loads the tenant-wide admin configuration by calling the same helper with:

- Agent type: `ADMIN`
- Query document: `GET_ADMIN_AI_CONFIG_QUERY`
- Response field: `adminAiConfig`

The admin configuration controls Mingo's AI behavior and is also connected to the dialog-model cache when provider and model values are changed.

### Query Return Shape

Both hooks return the shared query-state information plus:

| Property | Description |
| --- | --- |
| `config` | Normalized `AgentAiConfig`, or `null` when no configuration has been returned. |
| Query-state properties | Loading, error, and gate state supplied by `queryState`. |
| `refetch` | React Query's refetch function. |

The query gate is set to `open` when the query is enabled and `closed` when it is disabled. This prevents an inactive settings tab from being reported as loading when its query has intentionally not run.

## GraphQL Reads

`fetchAiConfig` posts a query to `/chat/graphql` through `apiClient` and expects a response shaped as a record containing the requested response field. It then:

1. Extracts the GraphQL data with `extractGraphQlData`.
2. Reads the field named by `responseKey`.
3. Returns `null` for an absent configuration.
4. Normalizes a present configuration with `toAgentAiConfig`.

The function is shared by both public read hooks, which keeps request and normalization behavior consistent between agent types.

## Update Hooks

### useUpdateClientAiConfig

`useUpdateClientAiConfig` sends `UPDATE_CLIENT_AI_CONFIG_MUTATION` and reads the `updateClientAiConfig` response field. After a successful update it:

1. Invalidates the client agent configuration query.
2. Invalidates every organization AI configuration query.

The second invalidation is important because organizations using `inheritDefault` obtain their effective client configuration from the tenant-wide value. Mounted customer pages must therefore refetch after a tenant-level client update.

### useUpdateAdminAiConfig

`useUpdateAdminAiConfig` sends `UPDATE_ADMIN_AI_CONFIG_MUTATION` and reads the `updateAdminAiConfig` response field. When both `llmProvider` and `providerModel` are present in the mutation input, it:

1. Cancels the admin configuration and dialog-model queries.
2. Writes the returned normalized configuration directly into the admin configuration cache when one is returned.
3. Invalidates both the admin configuration and dialog-model queries.

When the provider and model are not both present, it invalidates only the admin configuration query. This avoids unnecessary dialog-model work for updates unrelated to the selected language model.

## Mutation Return Contract

The update hooks return an object with:

| Property | Description |
| --- | --- |
| `update` | `mutateAsync` accepting an `AgentAiConfigInput`. |
| `isPending` | Whether the update mutation is currently running. |

The use of `mutateAsync` allows a caller to await the configuration update and combine it with another save operation, such as updating a client view, before displaying one result to the user.

The hooks intentionally do not display toasts. Feedback remains owned by the calling screen so that a caller can control message content and coordinate multiple operations.

## Error Handling

`postUpdateAiConfig` rejects the mutation for three classes of failure:

1. Transport or response failure when `apiClient` reports an unsuccessful response or no response data.
2. Top-level GraphQL errors in `response.data.errors`.
3. Domain-level `userErrors` returned in the mutation payload.

Multiple errors are joined into one comma-separated `Error` message. A failed mutation does not execute the success cache updates.

```mermaid
flowchart TD
    Submit["Submit AgentAiConfigInput"] --> Request["POST mutation to /chat/graphql"]
    Request --> ResponseCheck{{"Response and data available?"}}
    ResponseCheck -->|"No"| TransportError["Throw transport error"]
    ResponseCheck -->|"Yes"| GraphqlCheck{{"GraphQL errors present?"}}
    GraphqlCheck -->|"Yes"| GraphqlError["Throw combined GraphQL error"]
    GraphqlCheck -->|"No"| UserErrorCheck{{"Mutation user errors present?"}}
    UserErrorCheck -->|"Yes"| UserError["Throw combined user error"]
    UserErrorCheck -->|"No"| Normalize["Normalize returned AI config"]
    Normalize --> CacheUpdate["Run success cache updates"]
```

## Component Interaction

The following sequence describes a typical admin model update. Client updates follow the same request path but additionally invalidate organization-scoped AI configuration caches.

```mermaid
sequenceDiagram
    participant Screen as Settings Screen
    participant Hook as Update Hook
    participant Client as API Client
    participant GraphQL as Chat GraphQL
    participant Cache as Query Cache

    Screen->>Hook: Call update with AgentAiConfigInput
    Hook->>Client: POST mutation and variables
    Client->>GraphQL: Execute agent configuration mutation
    GraphQL-->>Client: Mutation payload or errors
    Client-->>Hook: GraphQL response
    Hook->>Hook: Validate errors and normalize aiConfig
    Hook->>Cache: Cancel affected queries when required
    Hook->>Cache: Set returned config and invalidate affected queries
    Hook-->>Screen: Resolve or reject mutateAsync
```

## Dependencies And Boundaries

The module imports or coordinates with the following boundaries:

| Dependency | Role |
| --- | --- |
| `@tanstack/react-query` | Query, mutation, cache, cancellation, and invalidation primitives. |
| `DIALOG_MODEL_QUERY_PREFIX` | Identifies dialog-model queries affected by admin provider/model changes. |
| `extractGraphQlData` | Extracts the usable data portion of GraphQL responses. |
| `AIProvider` | Generated provider enum used by the GraphQL configuration shape. |
| `apiClient` | Sends requests to the chat GraphQL endpoint. |
| `queryState` | Converts React Query state into the application's query-state and gate representation. |
| AI settings query documents | Define the four read and update GraphQL operations. |
| AI settings shared types | Provide `AgentAiConfig`, `AgentAiConfigInput`, `AgentType`, and `AnswerStyle`. |
| Organization AI configuration query keys | Identify tenant-organization configuration caches that depend on client defaults. |

The module does not define the GraphQL documents or the canonical shared `AgentAiConfig` model. It adapts those contracts for React Query consumers.

## State And Cache Invariants

Maintainers should preserve these invariants when changing the module:

- `CLIENT` and `ADMIN` use distinct query keys.
- A disabled query reports a closed gate rather than pretending to be active and loading.
- A missing configuration remains `null`; it is not synthesized into an empty object.
- Quick actions are always normalized to an array for consumers.
- A null `quickActionsIsDefault` means the backend default applies, represented as `true` in the frontend model.
- Successful client updates invalidate organization-scoped configuration caches.
- Admin provider/model changes invalidate dialog-model queries.
- Mutation errors from transport, GraphQL, and payload-level validation are all surfaced to the caller.
- Toasts and other user feedback remain outside the hooks.

## Typical Usage Pattern

A settings screen can read and update a client configuration as follows:

```typescript
const { config, isLoading } = useClientAiConfig({ enabled: activeTab === 'client' });
const { update, isPending } = useUpdateClientAiConfig();

await update({
  agentType: 'CLIENT',
  llmProvider,
  providerModel,
  answerStyle,
  customPrompt,
  quickActions,
});
```

The exact `AgentAiConfigInput` fields are defined by the shared AI settings types and mutation schema. Callers should use that shared input contract rather than constructing a raw GraphQL payload outside the hook.

## Operational Considerations

### Product Defaults

The `quickActionsIsDefault` flag distinguishes product-provided quick actions from customized actions. Because the backend may return `null` for the default state, the frontend treats null as the default-enabled state. Code that changes this interpretation can alter whether settings screens show inherited or customized quick actions.

### Tenant And Organization Scope

Client configuration is tenant-wide but can be consumed by organization pages through inheritance. Any change to client defaults must therefore invalidate both the tenant-level query and organization-level queries. Admin configuration does not use that organization invalidation path.

### Model Selection

The admin provider and model are coupled to dialog-model availability. The explicit cancellation and invalidation sequence ensures that consumers do not continue using stale model metadata while the configuration update is being applied.

## Testing Guidance

Tests for this module should cover:

- Normalization of null and omitted quick-action fields.
- Defaulting `quickActionsIsDefault` to `true`.
- Empty and absent GraphQL configuration responses.
- Disabled query behavior and the closed query gate.
- Client update invalidation of organization configuration queries.
- Admin provider/model update invalidation of dialog-model queries.
- Transport errors, top-level GraphQL errors, and payload `userErrors`.
- The returned `mutateAsync` behavior and `isPending` state.

The most valuable tests assert cache effects as well as returned values, because cache synchronization is a central responsibility of the module.

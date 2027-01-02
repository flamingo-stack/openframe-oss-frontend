# Ai Update Configuration Types

The Ai Update Configuration Types module defines the input contract used when the settings experience synchronizes the active AI provider and model with the chat backend. Its core component is the `UpdateAiConfigurationInput` interface, which keeps the provider selection and model name together as one mutation payload.

The module is intentionally small. It does not own settings state, perform validation, issue network requests, or display success feedback. Those responsibilities are coordinated by the `useUpdateAiConfiguration` hook in the same source file.

Source: [Update AI configuration implementation](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/ai-settings/hooks/use-update-ai-configuration.ts)

## Module Scope

The module sits at the boundary between the AI settings UI and the chat GraphQL API:

- The settings UI supplies a provider and model selection.
- `UpdateAiConfigurationInput` gives that selection a stable TypeScript shape.
- `useUpdateAiConfiguration` sends the shape as the GraphQL `input` variable.
- The chat backend applies the active tenant AI model configuration.
- Mutation failures are converted into destructive toast feedback.

The contract contains exactly two fields:

| Field | Type | Purpose |
| --- | --- | --- |
| `provider` | `AIProvider` | Identifies the selected AI provider. `AIProvider` is imported from the AI settings type definitions. |
| `modelName` | `string` | Identifies the model to activate for the selected provider. |

## Architecture Overview

```mermaid
flowchart LR
    SettingsView["AI Settings UI"] -->|"provider and modelName"| InputContract["UpdateAiConfigurationInput"]
    InputContract --> UpdateHook["useUpdateAiConfiguration"]
    UpdateHook --> ReactQuery["TanStack Query mutation"]
    ReactQuery --> ApiClient["apiClient.post"]
    ApiClient --> ChatGraphql["Chat GraphQL endpoint"]
    ChatGraphql --> TenantConfig["saveTenantAiModelConfig"]
    TenantConfig --> ActiveConfig["Active tenant AI configuration"]
    ChatGraphql --> ErrorParser["throwOnErrors"]
    ErrorParser --> Toast["Destructive error toast"]
```

## Component Responsibilities

### UpdateAiConfigurationInput

`UpdateAiConfigurationInput` is an internal interface for the mutation function. It expresses the minimum information required to update the active AI configuration:

```typescript
interface UpdateAiConfigurationInput {
  provider: AIProvider;
  modelName: string;
}
```

The interface is deliberately narrower than the broader AI settings models. It does not include agent configuration, answer style, custom prompts, quick actions, identifiers, timestamps, or other persisted settings. This prevents the synchronization mutation from depending on unrelated settings fields.

### useUpdateAiConfiguration

The hook exposes two values:

| Return value | Description |
| --- | --- |
| `updateAiConfiguration` | TanStack Query's mutation function. Call it with an `UpdateAiConfigurationInput` value. |
| `isPending` | Indicates that the mutation is currently in progress. |

The hook uses `useToast` for failure feedback and `useMutation` from TanStack Query for asynchronous mutation state. The mutation function posts to `/chat/graphql` through the shared `apiClient`.

### GraphQL Mutation

The hook sends the following operation:

```graphql
mutation SaveTenantAiModelConfig($input: TenantAiModelConfigInput!) {
  saveTenantAiModelConfig(input: $input) {
    userErrors { field message }
  }
}
```

The variables object has this shape:

```json
{
  "input": {
    "provider": "<selected provider>",
    "modelName": "<selected model>"
  }
}
```

The exact serialized value of `provider` is governed by the imported `AIProvider` type and the backend's `TenantAiModelConfigInput` schema. This module does not translate or normalize either field.

## Request and Response Flow

```mermaid
sequenceDiagram
    participant User as Settings User
    participant View as AI Settings View
    participant Hook as useUpdateAiConfiguration
    participant Client as apiClient
    participant Chat as Chat GraphQL
    participant Backend as Tenant Configuration
    participant Toast as Toast System
    User->>View: Select provider and model
    View->>Hook: updateAiConfiguration(input)
    Hook->>Client: POST /chat/graphql
    Client->>Chat: SaveTenantAiModelConfig(input)
    Chat->>Backend: Persist active provider and model
    Backend-->>Chat: Payload with userErrors
    Chat-->>Client: GraphQL response
    Client-->>Hook: GraphqlResponse
    Hook->>Hook: throwOnErrors(response, message)
    alt Mutation succeeds
        Hook-->>View: isPending becomes false
    else GraphQL or request failure
        Hook->>Toast: Show destructive failure feedback
        Hook-->>View: isPending becomes false
    end
```

## Error Handling

Error handling is centralized in two layers:

1. The response is typed as `GraphqlResponse<Record<string, MutationPayloadGql>>`.
2. `throwOnErrors` interprets transport-level GraphQL errors and mutation-level `userErrors`.

When an error is thrown, the mutation's `onError` callback displays:

- **Title:** `AI configuration not updated`
- **Description:** the thrown error message when the error is an `Error`; otherwise `Failed to update AI configuration`
- **Variant:** `destructive`

The hook does not show success feedback. The implementation comments specify that success feedback belongs to the settings save operation, while this synchronization step reports failures only. This avoids duplicate success notifications when one settings action updates multiple backend concerns.

## State and Cache Behavior

The mutation exposes pending state through `isPending`, allowing the caller to disable controls or show progress while the request is active.

The hook does not invalidate or update a query cache after success. The implementation documents that model badges read from `adminAiConfig` or `organizationClientAiConfig`, and that the settings mutations already invalidate the relevant data. Keeping cache ownership outside this hook avoids duplicate invalidation and preserves a single source of truth for settings refreshes.

## Integration Contract

A caller should construct the payload from the currently selected provider and model, then pass it to the returned mutation function:

```typescript
const { updateAiConfiguration, isPending } = useUpdateAiConfiguration();

updateAiConfiguration({
  provider: selectedProvider,
  modelName: selectedModel,
});
```

The caller is responsible for:

- Choosing values compatible with `AIProvider`.
- Providing a model name appropriate for the selected provider.
- Deciding when synchronization should occur, such as during a broader settings save.
- Using `isPending` to represent request progress in the surrounding UI.

The hook is responsible for:

- Packaging the input under the GraphQL `input` variable.
- Sending the request to the chat GraphQL endpoint.
- Checking GraphQL and mutation errors.
- Reporting failures through a destructive toast.

## Relationship to AI Settings Models

The input contract is a write-side projection of the broader AI settings domain. For example, an agent configuration may contain a provider and model alongside answer style, custom prompt, quick actions, and lifecycle metadata. The update contract intentionally carries only the provider and model because its backend operation synchronizes the active chat model rather than replacing the complete AI settings record.

```mermaid
flowchart TD
    PersistedSettings["AI settings state"] -->|"select provider and model"| Selection["Current AI selection"]
    Selection --> Input["UpdateAiConfigurationInput"]
    Input --> Mutation["saveTenantAiModelConfig"]
    PersistedSettings -->|"other settings remain owned by settings save"| SettingsMutation["Settings mutation"]
    SettingsMutation --> CacheRefresh["Existing settings cache invalidation"]
    Mutation --> ChatRuntime["Chat runtime uses active model"]
```

## Process Invariants

The following behaviors are part of the module's effective contract:

- A request always contains both `provider` and `modelName`.
- The input is passed through without local provider or model transformation.
- The request uses the non-null GraphQL variable type `TenantAiModelConfigInput!`.
- GraphQL response errors and mutation `userErrors` are not silently ignored because `throwOnErrors` is called for every response.
- Successful synchronization does not generate a toast from this hook.
- This hook does not perform cache invalidation.
- Request progress is observable through `isPending`.

## Maintenance Guidance

When changing this module, keep the TypeScript and GraphQL contracts aligned:

1. Update `UpdateAiConfigurationInput` if the backend input requires a new field or changes a field type.
2. Confirm that the imported `AIProvider` definition still matches the values accepted by the chat backend.
3. Preserve the `input` variable nesting expected by `saveTenantAiModelConfig`.
4. Continue routing failures through `throwOnErrors` so transport errors and returned mutation errors have consistent behavior.
5. Avoid adding cache invalidation here unless cache ownership in the surrounding settings flow changes.
6. Keep success notifications in the owning settings save flow to prevent duplicate feedback.

## Limitations and Non-Responsibilities

This module does not document or implement provider discovery, model availability, authorization, billing, prompt configuration, agent configuration, or chat message execution. Those concerns belong to their respective settings, API, or runtime layers. The module's documented responsibility is the typed provider/model handoff and its failure-reporting behavior.

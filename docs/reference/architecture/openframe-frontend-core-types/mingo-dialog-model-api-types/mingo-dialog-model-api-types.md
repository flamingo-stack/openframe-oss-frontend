# Mingo Dialog Model Api Types

The Mingo Dialog Model Api Types module defines the client-side contract for reading and changing the AI model assigned to a Mingo chat. It combines TypeScript model types with GraphQL operations, query-key construction, response extraction, and user-error handling.

The module is intentionally narrow: it does not select models, render model controls, or manage cache invalidation. It provides the typed boundary that those higher-level features can use to inspect a dialog's pinned model, determine the effective model, and update or reset the selection.

Source: [dialog-model-api.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/models/dialog-model-api.ts)

## Responsibilities

Mingo Dialog Model Api Types owns four related responsibilities:

- Describing model choices and the model state returned for a dialog.
- Defining the GraphQL field selection shared by reads and updates.
- Fetching the model state for a dialog through the application's GraphQL endpoint.
- Updating a dialog's model, including restoring the tenant default and surfacing server-reported user errors.

The module uses the application API client and GraphQL response helpers rather than issuing browser requests directly. This keeps authentication, transport configuration, GraphQL extraction, and mutation error semantics consistent with the rest of the application.

## Architecture Overview

```mermaid
flowchart LR
    Consumer["Mingo model UI or hook"] -->|"fetchDialogModel"| ReadApi["GraphQL read operation"]
    Consumer -->|"updateDialogModel"| WriteApi["GraphQL mutation"]
    ReadApi --> ApiClient["apiClient"]
    WriteApi --> ApiClient
    ApiClient --> GraphQl["GraphQL endpoint"]
    ReadApi --> Extractor["extractGraphQlData"]
    WriteApi --> Extractor
    WriteApi --> UserErrors["throwOnUserErrors"]
    Extractor --> State["DialogModelState"]
    UserErrors --> State
```

The consumer supplies a dialog identifier and, for updates, either a `DialogModelChoice` or `null`. Both operations post to the GraphQL endpoint identified by `API_ENDPOINTS.GRAPHQL`. Successful operations return the same `DialogModelState` shape, allowing read and write flows to converge on one state representation.

## Public Types

### DialogModelChoice

`DialogModelChoice` is the minimal model identity accepted by dialog creation and model updates:

```typescript
interface DialogModelChoice {
  provider: AIProvider;
  modelName: string;
}
```

- `provider` identifies the AI provider and is constrained by the generated `AIProvider` schema enum.
- `modelName` identifies the provider-specific model.

The type intentionally excludes `displayName`. A caller chooses a model by its provider and model name, while presentation metadata is returned by the server.

### DialogModel

`DialogModel` extends `DialogModelChoice` with an optional display label:

```typescript
interface DialogModel extends DialogModelChoice {
  displayName: string | null;
}
```

A `null` display name is valid. Consumers should therefore use the provider and model name as the stable identity and treat the display name as presentation data.

### DialogModelState

`DialogModelState` describes the model-related state of one chat:

```typescript
interface DialogModelState {
  model: DialogModel | null;
  effectiveModel: DialogModel;
  modelTokenBudget: number | null;
}
```

- `model` is the dialog's explicit selection. It is `null` when the dialog follows the tenant default.
- `effectiveModel` is the model that answers the chat after tenant defaults and dialog-level overrides have been resolved. It is always present in a successful response.
- `modelTokenBudget` is the server-reported token budget for the effective model. It may be `null` until the server has returned the value, such as immediately after creating a chat from a draft.

The distinction between `model` and `effectiveModel` is central. A chat can have no pinned model while still having a concrete effective model supplied by tenant configuration.

## GraphQL Contract

The module defines one shared field selection:

```graphql
model { provider modelName displayName }
effectiveModel { provider modelName displayName }
modelTokenBudget
```

Using the same selection in both operations ensures that a successful update returns a state shape equivalent to a subsequent read.

### Read Operation

`fetchDialogModel(dialogId)` sends the `GetDialogModel` query with an `ID` variable:

```graphql
query GetDialogModel($id: ID!) {
  dialog(id: $id) {
    model { provider modelName displayName }
    effectiveModel { provider modelName displayName }
    modelTokenBudget
  }
}
```

The expected response is a GraphQL envelope containing `dialog`. The response is passed through `extractGraphQlData`. If the extracted dialog is `null`, the function throws `This chat is not available` instead of returning an incomplete state.

### Update Operation

`updateDialogModel(dialogId, model)` sends the `UpdateDialogModel` mutation:

```graphql
mutation UpdateDialogModel($input: UpdateDialogModelInput!) {
  updateDialogModel(input: $input) {
    dialog {
      model { provider modelName displayName }
      effectiveModel { provider modelName displayName }
      modelTokenBudget
    }
    userErrors { field message }
  }
}
```

The variables map the local choice to the GraphQL input shape:

```typescript
const variables = {
  input: {
    id: dialogId,
    model: model && {
      provider: model.provider,
      modelName: model.modelName,
    },
  },
};
```

When `model` is `null`, the input contains `model: null`. This is the reset operation: it removes the dialog-level choice and returns the chat to the tenant default. The server then calculates and returns the resulting `effectiveModel`.

## Request and Response Flow

```mermaid
sequenceDiagram
    participant Consumer as Mingo consumer
    participant Module as Model API module
    participant Client as API client
    participant Server as GraphQL server

    Consumer->>Module: fetchDialogModel(dialogId)
    Module->>Client: POST GetDialogModel with id
    Client->>Server: GraphQL request
    Server-->>Client: dialog state
    Client-->>Module: GraphQL response
    Module->>Module: extractGraphQlData
    Module-->>Consumer: DialogModelState

    Consumer->>Module: updateDialogModel(dialogId, choice)
    Module->>Client: POST UpdateDialogModel with input
    Client->>Server: GraphQL mutation
    Server-->>Client: dialog, userErrors
    Client-->>Module: GraphQL response
    Module->>Module: extractGraphQlData
    Module->>Module: throwOnUserErrors
    Module-->>Consumer: updated DialogModelState
```

For a failed mutation, the sequence stops at `throwOnUserErrors`. This prevents a consumer from treating a server validation or authorization error as a successful model change.

## Query Identity

The module exports a stable query-key prefix and a dialog-specific key:

```typescript
export const DIALOG_MODEL_QUERY_PREFIX = ['mingo-dialog-model'] as const;

export const dialogModelQueryKey = (dialogId: string) =>
  [...DIALOG_MODEL_QUERY_PREFIX, dialogId] as const;
```

The resulting key has the following logical structure:

```text
["mingo-dialog-model", dialogId]
```

This identity is suitable for a query cache or state library. Each dialog receives an independent cache entry, while the shared prefix makes it possible for consumers to target all dialog-model queries. The module does not itself read from or write to a cache, so cache invalidation and optimistic updates remain the responsibility of the caller.

## State Transitions

```mermaid
stateDiagram-v2
    [*] --> Loading
    Loading --> Available: dialog returned
    Loading --> Unavailable: dialog is null
    Available --> ExplicitModel: model is selected
    Available --> TenantDefault: model is null
    ExplicitModel --> ExplicitModel: update with choice
    ExplicitModel --> TenantDefault: update with null
    TenantDefault --> ExplicitModel: update with choice
    TenantDefault --> TenantDefault: update with null
    Available --> Error: request or extraction failure
    ExplicitModel --> Error: userErrors returned
    TenantDefault --> Error: userErrors returned
    Error --> [*]
```

The state diagram distinguishes the explicit model from the effective model. `TenantDefault` does not mean that no model is available; it means that the dialog does not override the tenant configuration.

## Error Semantics

The module exposes three important failure behaviors:

1. **Unavailable dialog**: both read and update operations throw `This chat is not available` when the server returns a `null` dialog.
2. **GraphQL or transport failure**: errors raised by `apiClient` or `extractGraphQlData` propagate to the caller.
3. **Mutation user errors**: `updateDialogModel` passes the mutation payload to `throwOnUserErrors`, which converts server-reported field and message errors into the shared application error behavior.

Consumers should handle these failures at the UI or orchestration boundary. They should not infer success solely from the completion of the HTTP request, because a GraphQL mutation can return structured `userErrors`.

## Typical Usage

A consumer can read the current state and then update or reset the dialog model:

```typescript
const current = await fetchDialogModel(dialogId);

const updated = await updateDialogModel(dialogId, {
  provider: current.effectiveModel.provider,
  modelName: current.effectiveModel.modelName,
});

const reset = await updateDialogModel(dialogId, null);
```

The example uses the effective model as a choice only to illustrate the input shape. A model picker would normally obtain its available choices from its own model catalog and pass the selected provider and model name.

## Integration Boundaries

| Boundary | Contract | Responsibility |
|---|---|---|
| Model selection UI | `DialogModelChoice` | Supplies the provider and model name selected by the user. |
| Dialog model API | `fetchDialogModel` and `updateDialogModel` | Performs typed GraphQL reads and updates. |
| GraphQL server | `dialog` and `updateDialogModel` | Resolves tenant defaults, effective models, token budgets, and user errors. |
| Query or state layer | `dialogModelQueryKey` | Associates cached state with a specific dialog. |
| Shared chat protocol | `MingoUserErrors` and `throwOnUserErrors` | Defines consistent mutation error handling. |
| Application transport | `apiClient` and `API_ENDPOINTS.GRAPHQL` | Provides configured HTTP communication with the GraphQL API. |

## Design Considerations

### Explicit Versus Effective Configuration

Never use `model === null` as evidence that the chat has no model. It means only that the dialog inherits the tenant default. Use `effectiveModel` when displaying or describing the model that will answer the chat.

### Nullable Display Metadata

`displayName` can be `null` on both `model` and `effectiveModel`. UI code should provide a fallback based on `modelName` or provider metadata rather than assuming a display label exists.

### Server-Owned Token Budget

`modelTokenBudget` is returned by the server and may initially be `null`. Consumers should render a loading or unavailable state for the budget rather than treating `null` as zero.

### Shared Field Selection

The read and update operations use `DIALOG_MODEL_FIELDS` so their returned state remains structurally aligned. If the model contract changes, the field selection and the TypeScript interfaces should be updated together.

## Summary

Mingo Dialog Model Api Types is the typed GraphQL boundary for per-dialog AI model configuration. `DialogModelChoice` represents an update input, `DialogModel` adds display metadata, and `DialogModelState` separates a dialog's explicit choice from its effective model and token budget. The read and update functions share a response contract, support resetting to the tenant default with `null`, and use common transport and user-error helpers to keep model configuration behavior consistent across Mingo features.

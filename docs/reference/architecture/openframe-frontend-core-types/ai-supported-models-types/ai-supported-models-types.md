# Ai Supported Models Types

The Ai Supported Models Types module defines the client-side contract and query helpers used to discover, normalize, and present AI models supported by the chat backend. It is implemented in [`use-supported-models.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/ai-settings/hooks/use-supported-models.ts).

The module sits in the AI settings area and bridges three concerns:

- Querying the chat GraphQL endpoint for the current provider/model catalog.
- Converting grouped GraphQL results into provider-indexed model options suitable for selectors.
- Resolving a stored model identifier to a human-readable label, including graceful fallbacks for models that are no longer in the catalog.

## Scope And Responsibilities

Ai Supported Models Types is a small TypeScript module with both type definitions and runtime query utilities. Its primary responsibilities are:

1. Represent a GraphQL model group returned by the chat backend.
2. Represent a selectable provider/model option.
3. Represent the normalized catalog grouped by `AIProvider`.
4. Fetch the catalog only when Mingo access is available.
5. Expose loading and error state to settings consumers.
6. Preserve raw model names when a display label cannot be resolved.

The module does not own model configuration persistence, provider selection, billing, or model inference. It only supplies the supported-model catalog and label-resolution behavior used by those surrounding features.

## Architecture Overview

```mermaid
flowchart LR
    SettingsUI["AI Settings UI"] --> Hook["useSupportedModels"]
    Hook --> Access["useMingoAccess"]
    Hook --> Client["apiClient"]
    Client --> ChatGraphql["Chat GraphQL endpoint"]
    ChatGraphql --> Extractor["extractGraphQlData"]
    Extractor --> Normalize["Provider-indexed normalization"]
    Normalize --> Catalog["SupportedModelsByProvider"]
    Catalog --> SettingsUI
    Catalog --> Labels["Model label helpers"]
```

The hook is the orchestration boundary. It checks access state, executes the query through the shared API client, extracts the GraphQL payload, and normalizes each provider group into selector options. Consumers receive the normalized catalog rather than the backend response shape.

## Core Types

### `SupportedAiModelGroupGql`

`SupportedAiModelGroupGql` is an internal interface matching one item from the `supportedAiModels` GraphQL field:

- `provider`: an `AIProvider` value.
- `models`: an array of model records.
- `models[].modelName`: the stable model identifier returned by the backend.
- `models[].displayName`: an optional human-readable label.

The interface is intentionally close to the GraphQL response. It is used as an intermediate representation before normalization.

### `ProviderModelOption`

`ProviderModelOption` is the selector-facing representation of a model:

- `value`: the model identifier used when reading or writing configuration.
- `label`: the text displayed to a user.

The label is selected as `displayName` when available and falls back to `modelName` when the backend does not provide a display name.

### `SupportedModelsByProvider`

`SupportedModelsByProvider` is defined as a partial record keyed by `AIProvider`, with each populated key containing an array of `ProviderModelOption` values.

The record is partial because the backend may return only a subset of providers. Consumers must therefore handle missing provider keys and an initially undefined catalog.

```typescript
 type SupportedModelsByProvider = Partial<Record<AIProvider, ProviderModelOption[]>>;
```

The type is suitable for provider-specific controls because a consumer can select a provider first and then read that provider's model options without reprocessing the GraphQL response.

### `supportedModelsQueryKey`

`supportedModelsQueryKey` is the immutable TanStack Query key:

```typescript
['ai-configuration', 'supported-models']
```

Using a stable tuple allows the catalog to be cached and shared by consumers that use the same query identity.

## Query Contract

The hook sends the following operation to the chat GraphQL endpoint:

```graphql
query SupportedAiModels {
  supportedAiModels {
    provider
    models {
      modelName
      displayName
    }
  }
}
```

The request is posted through the shared `apiClient` to `/chat/graphql`. The response is typed as a `GraphqlResponse` containing a `supportedAiModels` array. `extractGraphQlData` is then used to obtain the successful payload and enforce the application's common GraphQL extraction behavior.

The backend is the source of truth for the available catalog. The frontend does not embed a fixed list of providers or model names in this module.

## Data Flow

```mermaid
flowchart TD
    AccessState["Mingo access state"] --> AccessCheck{{"Access shown?"}}
    AccessCheck -->|"No"| NoRequest["Do not request catalog"]
    AccessCheck -->|"Yes"| Query["Execute SupportedAiModels query"]
    Query --> Response["GraphQL response"]
    Response --> Extract["Extract supportedAiModels"]
    Extract --> Groups["Provider model groups"]
    Groups --> Map["Map modelName and displayName"]
    Map --> ProviderRecord["Store by provider"]
    ProviderRecord --> Consumer["Return modelsByProvider"]
    NoRequest --> Pending["Keep catalog pending while access is unknown"]
    Pending --> AccessState
```

For every returned group, the hook assigns an array to `byProvider[group.provider]`. Each model is converted as follows:

- `value` receives `model.modelName`.
- `label` receives `model.displayName` when non-null.
- `label` otherwise receives `model.modelName`.

The normalized object is returned as `modelsByProvider` in the hook result.

## `useSupportedModels`

`useSupportedModels` is a client-side React hook backed by TanStack Query. Its result has three fields:

- `modelsByProvider`: the normalized catalog, or undefined before query data is available.
- `isLoading`: whether access resolution or catalog loading is still in progress.
- `error`: the query error, if the request fails.

### Access-Gated Fetching

The query's `enabled` value is true only when `useMingoAccess()` returns `shown`. This prevents a catalog request when the Mingo surface is unavailable or access has not yet been granted.

While access is `loading` and there is no query data, the hook reports `isLoading` as true even though the TanStack Query request is disabled. This lets the UI represent the complete readiness state rather than treating an access decision as an immediate empty catalog.

```mermaid
stateDiagram-v2
    [*] --> AccessLoading
    AccessLoading --> QueryEnabled: access is shown
    AccessLoading --> QueryDisabled: access is hidden
    QueryEnabled --> CatalogLoading: request starts
    CatalogLoading --> CatalogReady: response normalized
    CatalogLoading --> CatalogError: request fails
    QueryDisabled --> HiddenState: no request made
    CatalogReady --> CatalogReady: cached query reused
    CatalogError --> QueryEnabled: query retry or refetch
```

### Caching And Refetching

Caching and request lifecycle behavior are delegated to TanStack Query through `supportedModelsQueryKey`. This module does not specify a stale time, retry policy, polling interval, or explicit invalidation policy. Those behaviors therefore remain governed by the application's shared TanStack Query defaults and any consumer-triggered refetching.

## Label Resolution

### `getProviderModelLabel`

`getProviderModelLabel` resolves a model for a known provider. It searches the provider's option list for an option whose `value` equals the supplied `modelName` and returns the matching `label`.

If any of the following is true, it returns the raw `modelName`:

- The catalog is undefined.
- The provider has no catalog entry.
- The model is not present in that provider's catalog.

This fallback is important for persisted configuration. A previously stored model remains visible even if the current backend catalog no longer advertises it.

### `getModelLabelByName`

`getModelLabelByName` resolves a model without requiring an `AIProvider`. It iterates through all provider option arrays and returns the label from the first matching model value.

The helper is intended for sources that carry a provider display name or no usable enum provider, such as historical rows or stream chunks. The implementation assumes model names are unique across providers. If a name appears under multiple providers, the first match wins according to object iteration order.

If no match exists, the raw model name is returned.

```mermaid
flowchart TD
    StoredName["Stored model name"] --> ProviderAware{{"Provider available?"}}
    ProviderAware -->|"Yes"| ProviderLookup["Search provider options"]
    ProviderAware -->|"No"| CrossLookup["Search all provider options"]
    ProviderLookup --> Match{{"Matching value found?"}}
    CrossLookup --> CrossMatch{{"Matching value found?"}}
    Match -->|"Yes"| DisplayLabel["Return display label"]
    Match -->|"No"| RawName["Return raw model name"]
    CrossMatch -->|"Yes"| DisplayLabel
    CrossMatch -->|"No"| RawName
```

## Component Interaction

```mermaid
sequenceDiagram
    participant UI as AI Settings UI
    participant Hook as useSupportedModels
    participant Access as useMingoAccess
    participant Query as TanStack Query
    participant API as apiClient
    participant Backend as Chat GraphQL

    UI->>Hook: Request supported models
    Hook->>Access: Read Mingo access state
    Access-->>Hook: Access state
    alt Access is shown
        Hook->>Query: Enable query with supportedModelsQueryKey
        Query->>API: POST /chat/graphql
        API->>Backend: SupportedAiModels operation
        Backend-->>API: Provider groups and model records
        API-->>Query: Typed GraphQL response
        Query-->>Hook: Query data or error
        Hook-->>UI: modelsByProvider, isLoading, error
    else Access is loading or hidden
        Hook-->>UI: Loading or disabled-query state
    end
```

## Process Flows

### Loading The Catalog

1. A consumer calls `useSupportedModels`.
2. The hook reads the current Mingo access state.
3. TanStack Query remains disabled until access is `shown`.
4. Once enabled, the hook posts the `SupportedAiModels` operation to `/chat/graphql`.
5. The response is passed through `extractGraphQlData`.
6. Provider groups are mapped into `ProviderModelOption` arrays.
7. The normalized catalog, loading state, and error state are returned to the consumer.

### Displaying A Stored Model

1. A consumer reads a stored provider and model identifier.
2. It calls `getProviderModelLabel` when the provider is known.
3. The helper searches the provider's normalized options.
4. It returns the configured display label when found.
5. Otherwise, it returns the raw stored identifier so the value is not hidden or discarded.

### Displaying A Model Without A Provider Enum

1. A consumer receives a model name from a history or stream source.
2. It calls `getModelLabelByName`.
3. The helper scans the available provider lists.
4. The first matching model value supplies the display label.
5. If the catalog is unavailable or no match exists, the raw name is returned.

## Error And Edge-Case Behavior

| Situation | Behavior |
|---|---|
| Mingo access is hidden | The query is disabled and no catalog request is made. |
| Mingo access is still loading | The query remains disabled; `isLoading` stays true when no data exists. |
| Backend returns a null display name | The model identifier becomes the option label. |
| A provider is absent from the response | Its key is absent from the partial record. |
| Catalog data is not available | Label helpers return the supplied model name. |
| A stored model is no longer supported | The raw stored model name remains displayable. |
| The GraphQL request fails | The hook exposes the query error through `error`. |
| A model name occurs across providers | The cross-provider helper returns the first match. |

## Integration Boundaries

### AI Settings Types

The module imports `AIProvider` from the AI settings type definitions. That type controls the valid provider keys for `SupportedModelsByProvider` and the provider field in the GraphQL group shape. Provider-specific configuration fields remain outside this module.

### Chat GraphQL Types

The GraphQL response wrapper is shared with the chat GraphQL helper types. `GraphqlResponse` allows optional `data` and an optional list of GraphQL errors; extraction is centralized in `extractGraphQlData` rather than duplicated in the hook.

### Mingo Access

`useMingoAccess` determines whether the catalog may be requested. This keeps access policy outside the model normalization logic and ensures the hook does not call the chat backend before the Mingo surface is available.

### API Client

`apiClient` provides the HTTP transport used for the chat GraphQL request. Authentication, request serialization, and transport-level behavior are delegated to that shared client.

## Usage Guidance

Use `useSupportedModels` when a component needs the current provider/model catalog, especially for model selectors or configuration screens. Use `getProviderModelLabel` when both provider and model identifier are available. Use `getModelLabelByName` only when the source cannot reliably provide an `AIProvider` value.

Consumers should:

- Treat `modelsByProvider` as optional during initial rendering.
- Render a loading state while `isLoading` is true.
- Surface or handle `error` according to the surrounding settings experience.
- Preserve stored model values even when they are absent from the latest catalog.
- Avoid assuming every provider has models or that every model has a distinct display name.

Consumers should not duplicate the GraphQL query, provider grouping logic, or label fallback rules. Keeping those behaviors here ensures selectors, historical views, and streaming-related displays use the same model naming semantics.

## Maintenance Notes

Changes to the backend `supportedAiModels` response should be reflected in `SupportedAiModelGroupGql` and the normalization mapping. Changes to provider identity should be made in the AI settings `AIProvider` definition so the record type and GraphQL model group remain aligned.

When changing access behavior, preserve the distinction between `access === 'loading'`, `access === 'shown'`, and hidden access. The current `isLoading` calculation intentionally prevents a premature empty state while access is still being resolved.

When changing label resolution, preserve raw-name fallbacks. They protect configuration and historical data from becoming unreadable when the backend catalog changes.

## Summary

Ai Supported Models Types is the frontend boundary for supported AI model discovery. It fetches the backend catalog only when Mingo access permits, normalizes provider groups into selector-friendly options, and provides resilient label helpers for current and historical model identifiers. Its small contract allows AI settings consumers to remain independent of GraphQL response details while retaining visibility into stored models that are not currently advertised.

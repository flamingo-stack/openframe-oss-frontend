# Settings Integrated Tools Hooks

The Settings Integrated Tools Hooks module provides the client-side data boundary for retrieving the tools configured for the OpenFrame platform. It exposes a React hook that sends a GraphQL query through the application API client, tracks request state, reports failures through the shared toast system, and returns normalized integrated-tool data to settings and architecture views.

The implementation is located in [`apps/web/src/app/(app)/settings/hooks/use-integrated-tools.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/hooks/use-integrated-tools.ts).

## Purpose and Scope

The Settings Integrated Tools Hooks module is responsible for:

- Defining the `GetIntegratedTools` GraphQL operation.
- Describing the tool, URL, API-key, and credential shapes consumed by the hook.
- Applying enabled-tool and category filtering by default.
- Supporting free-text search and request cancellation.
- Managing the initial loading, success, and error states for a tools request.
- Translating API and GraphQL failures into both hook state and a destructive toast notification.

The module does not create, update, or delete integrated tools. It also does not render a settings screen. Consumers decide when to call `fetchIntegratedTools`, how to display the returned tools, and whether to provide custom filters or search text.

## Architecture Overview

The hook sits between a settings-oriented React consumer and the application GraphQL endpoint. The shared `useToast` hook supplies user-facing error feedback, while `apiClient` performs the HTTP request and supplies the response envelope used for transport-level error handling.

```mermaid
flowchart LR
    Consumer["Settings or Architecture Consumer"] --> Hook["useIntegratedTools"]
    Hook --> Toast["Shared useToast"]
    Hook --> Client["Application apiClient"]
    Client --> GraphQL["POST /api/graphql"]
    GraphQL --> Resolver["integratedTools Resolver"]
    Resolver --> Hook
    Hook --> Consumer
```

The module belongs to the application’s local hooks layer, while the toast capability comes from `@flamingo-stack/openframe-frontend-core`. The GraphQL resolver and server-side tool catalog are outside the provided component and are therefore treated as external runtime dependencies.

## Public Hook Contract

### `useIntegratedTools`

`useIntegratedTools()` takes no arguments and returns four values:

| Value | Type | Description |
| --- | --- | --- |
| `tools` | `IntegratedTool[]` | The most recently successful result. It starts as an empty array. |
| `isLoading` | `boolean` | Indicates that a request is in progress. It starts as `true`. |
| `error` | `string \| null` | The latest handled error message, or `null` when no handled error exists. |
| `fetchIntegratedTools` | Function | Starts a query with optional filter, search, and abort signal arguments. |

The returned fetch function resolves to the retrieved `IntegratedTool[]` on success. It returns an empty array when the request is aborted after the HTTP call returns. Handled failures update `error`, show a toast, and rethrow the original error.

### `fetchIntegratedTools` Arguments

```typescript
fetchIntegratedTools(
  filter?: Record<string, unknown>,
  search?: string,
  signal?: AbortSignal,
): Promise<IntegratedTool[]>
```

The defaults are:

```typescript
{
  enabled: true,
  category: null,
}
```

and an empty search string. Because `filter` is intentionally typed as `Record<string, unknown>`, the hook can pass server-supported filter fields without coupling this module to a narrower client-side filter type. The GraphQL operation declares the variable as `ToolFilterInput`, so the supplied object must still be accepted by the server schema at runtime.

## Data Model

The module defines four exported data types and one internal response type.

### `ToolUrl`

Represents a URL or endpoint associated with a tool.

| Field | Type | Notes |
| --- | --- | --- |
| `url` | `string` | Required URL value. |
| `port` | `number \| null \| undefined` | Optional network port. |
| `type` | `string \| null \| undefined` | Optional URL classification. |

### `ApiKey`

Represents an API-key credential exposed by the integrated-tools response.

| Field | Type | Notes |
| --- | --- | --- |
| `key` | `string` | Required key value. |
| `type` | `string \| null \| undefined` | Optional key type. |
| `keyName` | `string \| null \| undefined` | Optional display or lookup name. |

### `Credentials`

Represents optional authentication material for a tool.

| Field | Type | Notes |
| --- | --- | --- |
| `username` | `string \| null \| undefined` | Optional username. |
| `password` | `string \| null \| undefined` | Optional password. |
| `apiKey` | `ApiKey \| null \| undefined` | Optional API key object. |

Consumers should treat credential fields as sensitive data. The hook does not redact, transform, or persist them; display and logging layers must avoid exposing these values unnecessarily.

### `IntegratedTool`

`IntegratedTool` is the primary result model. It contains identity and presentation fields, classification metadata, connectivity information, and optional credentials.

| Field group | Fields |
| --- | --- |
| Identity | `id`, `name`, `description`, `icon` |
| Connections | `toolUrls` |
| Classification | `type`, `toolType`, `category`, `platformCategory` |
| Availability | `enabled` |
| Authentication | `credentials` |
| Architecture metadata | `layer`, `layerOrder`, `layerColor` |

Most fields other than `id` and `name` are nullable or optional, so consumers should use defensive rendering and should not assume that every tool has an icon, endpoint, category, credentials, or layer metadata.

The GraphQL selection also requests `metricsPath`, `healthCheckEndpoint`, `healthCheckInterval`, `connectionTimeout`, `readTimeout`, and `allowedEndpoints`. These fields are not represented in the current `IntegratedTool` TypeScript type. If consumers need those values, the local model should be extended deliberately rather than relying on untyped property access.

## GraphQL Operation

The hook posts the following logical operation to `/api/graphql`:

```graphql
query GetIntegratedTools($filter: ToolFilterInput, $search: String) {
  integratedTools(filter: $filter, search: $search) {
    tools {
      id
      name
      description
      icon
      toolUrls {
        url
        port
        type
      }
      type
      toolType
      category
      platformCategory
      enabled
      credentials {
        username
        password
        apiKey {
          key
          type
          keyName
        }
      }
      layer
      layerOrder
      layerColor
      metricsPath
      healthCheckEndpoint
      healthCheckInterval
      connectionTimeout
      readTimeout
      allowedEndpoints
    }
  }
}
```

The response is expected to have this shape:

```typescript
{
  data?: {
    integratedTools: {
      tools: IntegratedTool[];
    };
  };
  errors?: Array<{ message: string }>;
}
```

`GraphQlResponse<T>` is an internal interface. It permits a response to contain data, errors, or both, which matches the hook’s explicit GraphQL error check after the transport response has been accepted.

## Request Lifecycle

```mermaid
flowchart TD
    Start["Consumer calls fetchIntegratedTools"] --> Reset["Set loading true and clear error"]
    Reset --> Request["POST GraphQL query with filter and search"]
    Request --> Aborted{{"Abort signal already completed?"}}
    Aborted -->|"Yes"| Empty["Return empty array"]
    Aborted -->|"No"| Transport{{"HTTP response ok?"}}
    Transport -->|"No"| Failure["Create transport error"]
    Transport -->|"Yes"| GraphQLErrors{{"GraphQL errors present?"}}
    GraphQLErrors -->|"Yes"| Failure
    GraphQLErrors -->|"No"| Extract["Read integratedTools.tools"]
    Extract --> Store["Store tools and return result"]
    Failure --> Handle["Set error, show destructive toast, rethrow"]
    Empty --> Finish["Finish without clearing loading early"]
    Store --> FinishState["Set loading false in finally"]
    Handle --> FinishState
```

### Initial State

The hook initializes `isLoading` to `true`, rather than waiting for the first invocation. This supports a consumer that reads the hook during its initial mount and avoids presenting an initial empty result as a definitive “no tools” state.

### Before Each Request

Every invocation sets `isLoading` to `true` and clears the previous `error`. The previously stored `tools` array is not cleared before the new request begins, allowing consumers to retain the last successful result while a refresh is in progress.

### Successful Response

The hook first checks the `apiClient` result. It then checks the GraphQL envelope for an `errors` array. When neither check fails, it reads `graphql.data.integratedTools.tools`, falling back to an empty array if any expected data segment is absent. The result is stored in state and returned to the caller.

### Transport or GraphQL Failure

A non-OK `apiClient` response becomes an error using the client-provided error message or a status-based fallback. A GraphQL error uses the first GraphQL error message. The catch block then:

1. Converts non-`Error` throwables to a stable fallback message.
2. Stores the message in `error`.
3. Shows an `Error fetching tools` destructive toast.
4. Rethrows the caught value so callers can perform additional control flow.

### Abort Handling

An `AbortSignal` is passed directly to `apiClient.post`. If the signal is observed as aborted after the request resolves, the hook returns an empty array and skips the state update. The `finally` block also avoids setting `isLoading` to `false` when the signal is aborted, preventing a canceled request from overwriting loading state that may belong to a newer request.

Consumers should create and cancel controllers according to their own lifecycle. The hook does not create an `AbortController` and does not automatically cancel an earlier invocation when a later invocation begins.

## Component Interaction

```mermaid
sequenceDiagram
    participant View as Settings View
    participant Hook as useIntegratedTools
    participant Client as apiClient
    participant API as GraphQL API
    participant Toast as Toast System

    View->>Hook: Call hook
    Hook-->>View: tools, isLoading, error, fetchIntegratedTools
    View->>Hook: fetchIntegratedTools(filter, search, signal)
    Hook->>Client: POST query and variables
    Client->>API: Request integratedTools
    API-->>Client: HTTP and GraphQL response
    Client-->>Hook: Typed GraphQlResponse
    alt Successful response
        Hook->>Hook: Extract tools and update state
        Hook-->>View: Resolve IntegratedTool array
    else Transport or GraphQL failure
        Hook->>Hook: Set error and rethrow
        Hook->>Toast: Show destructive error toast
        Hook-->>View: Reject with original error
    end
```

## Usage Pattern

A consumer can fetch tools on mount and cancel the request when the view is no longer active:

```typescript
'use client';

import { useEffect } from 'react';
import { useIntegratedTools } from '@/app/(app)/settings/hooks/use-integrated-tools';

export function IntegratedToolsPanel() {
  const { tools, isLoading, error, fetchIntegratedTools } = useIntegratedTools();

  useEffect(() => {
    const controller = new AbortController();

    void fetchIntegratedTools(undefined, '', controller.signal).catch(() => {
      // The hook already stores the message and displays the toast.
      // The catch prevents an unhandled promise rejection in the effect.
    });

    return () => controller.abort();
  }, [fetchIntegratedTools]);

  if (isLoading) return <p>Loading integrated tools...</p>;
  if (error) return <p>{error}</p>;

  return <p>{tools.length} integrated tools available.</p>;
}
```

The example demonstrates the hook contract only. A production consumer should follow the application’s existing component and accessibility conventions when rendering loading, error, empty, credential, and tool-detail states.

## Operational Considerations

### Filtering and Search

The default filter requests enabled tools and leaves category unrestricted. Passing a custom filter replaces the entire default object; callers that want to preserve the enabled-only behavior must include `enabled: true` themselves. Search is passed as the GraphQL `search` variable without local normalization.

### Stale Requests

The hook does not identify requests by sequence number. If multiple non-aborted calls overlap, a slower earlier response can update state after a newer response. Consumers that issue successive searches or filter changes should use abort signals or otherwise coordinate requests when last-request-wins behavior is required.

### Error Presentation

The hook both exposes `error` and emits a toast. Consumers should avoid displaying duplicate error notifications unless that is intentional. The error state is cleared at the start of every new request, including a request that may later fail or be canceled.

### Credential Handling

The query requests usernames, passwords, and API keys. Treat the returned credential object as privileged configuration. Do not place it in browser logs, analytics payloads, URLs, or unprotected error messages. Rendering code should show only the minimum credential information required for the settings workflow.

### Schema and Type Drift

The GraphQL selection and `IntegratedTool` type currently differ because the query requests health, timeout, metrics, and allowed-endpoint fields that the TypeScript model omits. Changes to the server schema or consumer requirements should update both the selection set and the local type, with tests covering the response shape.

## Testing Guidance

Tests for this module should cover:

- The initial `tools`, `isLoading`, and `error` values.
- Default filter and search variables sent to `/api/graphql`.
- Custom filters, search text, and an `AbortSignal` being forwarded.
- Successful extraction of `data.integratedTools.tools`.
- Missing data resolving to an empty tool array.
- Non-OK transport responses using the client error or status fallback.
- GraphQL errors using the first error message.
- Error state, destructive toast invocation, and promise rejection.
- Aborted responses avoiding tool updates and loading-state cleanup.
- Preservation of the last successful tool list while a refresh is loading.

The most useful test seam is the imported `apiClient.post` call, together with the toast function returned by `useToast`. Tests should assert observable hook behavior rather than the implementation detail of the GraphQL string formatting.

## Extension Guidelines

When extending the Settings Integrated Tools Hooks module:

1. Add a field to the GraphQL selection and `IntegratedTool` together when consumers need new data.
2. Preserve the response envelope checks for both transport and GraphQL errors.
3. Keep cancellation behavior explicit when adding effects or request orchestration.
4. Avoid logging or exposing credential fields.
5. Preserve the stable return contract unless all consumers are updated together.
6. Add focused tests for new filters, fields, and failure modes.

The module is intentionally a small orchestration layer: server-side tool semantics remain in the GraphQL API, shared notification behavior remains in the frontend core package, and view-specific presentation remains with the consuming settings or architecture components.

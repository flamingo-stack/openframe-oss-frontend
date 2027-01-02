# Monitoring Policies Types

The Monitoring Policies Types module defines the request and parameter contracts used by the Monitoring Policies hook. It sits at the boundary between the web application's policy-management UI and the Fleet API: list parameters describe reads, write data describes create and update operations, and the shared `Policy` model describes the returned resource.

The contracts are declared in `use-policies.ts` and are used by `usePolicies`. The resource model itself is defined in the Monitoring Policies domain types file. Together, these types give policy screens a consistent shape for loading, creating, editing, and deleting monitoring policies.

## Module Scope

The module contains three hook-facing interfaces:

| Type | Purpose | Main Consumer |
| --- | --- | --- |
| `ListPoliciesParams` | Optional filters for policy-list requests | `usePolicies(params)` and `fleetApiClient.getPolicies` |
| `CreatePolicyData` | Payload for creating a policy and the base shape for updates | `createPolicy` and `updatePolicy` |
| `UpdatePolicyData` | Identifies a policy and carries its partial update payload | `updatePolicyApi` |

The hook also consumes the `Policy` interface from the Monitoring Policies domain model. `PolicyFilters` is part of the same domain type area, but it is not used by the shown `usePolicies` implementation.

## Architecture Overview

Monitoring Policies Types is a contract layer rather than a standalone runtime service. The hook adapts these TypeScript shapes to Fleet API calls, React Query manages request state and cache invalidation, and the UI receives stable policy data and mutation callbacks.

```mermaid
flowchart LR
    Ui["Monitoring Policy UI"] --> Hook["usePolicies Hook"]
    Hook --> Params["ListPoliciesParams"]
    Hook --> Create["CreatePolicyData"]
    Hook --> Update["UpdatePolicyData"]
    Hook --> Client["Fleet API Client"]
    Client --> Api["Fleet Policy API"]
    Api --> Model["Policy Resource"]
    Model --> Hook
    Hook --> Cache["React Query Cache"]
    Hook --> Feedback["Toast and API Error Feedback"]
```

### Responsibilities

- **Request contracts:** Describe optional list parameters and create or update fields.
- **Resource contract:** Represent a policy returned by the Fleet API, including ownership, platform, status, host counts, and timestamps.
- **Mutation identity:** Pair an update payload with the numeric policy identifier through `UpdatePolicyData`.
- **Boundary normalization:** Allow the API functions to return a `Policy` while converting unsuccessful responses into errors handled by the hook.
- **Cache coordination:** Support a single policy query-key family so create, update, and delete operations can invalidate all policy lists.

## Type Relationships

The create shape is intentionally reusable for updates. `UpdatePolicyData.data` is a `Partial<CreatePolicyData>`, so an update may change only the fields supplied by the caller while the `id` remains required to select the resource.

```mermaid
classDiagram
    class ListPoliciesParams {
        +number team_id
        +string query
    }
    class CreatePolicyData {
        +string name
        +string query
        +string description
        +string resolution
        +number team_id
        +string platform
        +boolean critical
        +boolean calendar_events_enabled
    }
    class UpdatePolicyData {
        +number id
        +Partial~CreatePolicyData~ data
    }
    class Policy {
        +number id
        +string name
        +string query
        +string category
        +boolean enabled
        +boolean critical
        +string description
        +number author_id
        +string author_name
        +string author_email
        +number team_id
        +string resolution
        +string platform
        +boolean calendar_events_enabled
        +string created_at
        +string updated_at
        +number passing_host_count
        +number failing_host_count
        +string host_count_updated_at
        +HostRef[] hosts_include_any
    }
    class HostRef {
        +number id
        +string hostname
    }
    UpdatePolicyData --> CreatePolicyData : partial data
    CreatePolicyData ..> Policy : creates
    UpdatePolicyData ..> Policy : updates
    Policy --> HostRef : includes
```

## Contract Reference

### `ListPoliciesParams`

`ListPoliciesParams` controls policy-list retrieval. Every field is optional, so the hook can request all policies or narrow the request by team and a text query.

| Field | Type | Meaning |
| --- | --- | --- |
| `team_id` | `number` | Restricts results to a team when supplied. |
| `query` | `string` | Supplies a server-side search or matching term. |

The type is passed unchanged to `fleetApiClient.getPolicies`. It does not include `PolicyFilters.status` or `PolicyFilters.source`; those belong to a separate filtering contract and are not serialized by this hook as shown.

### `CreatePolicyData`

`CreatePolicyData` describes the fields accepted when creating a policy. The required fields establish the policy's identity and monitoring behavior; the remaining fields provide optional scope and behavior settings.

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `name` | `string` | Yes | Human-readable policy name. |
| `query` | `string` | Yes | Monitoring query evaluated against hosts. |
| `description` | `string` | Yes | Explanation of the policy. |
| `resolution` | `string` | No | Recommended or associated resolution text. |
| `team_id` | `number` | No | Team association. |
| `platform` | `string` | No | Platform scope or platform identifier. |
| `critical` | `boolean` | No | Whether a failing result is critical. |
| `calendar_events_enabled` | `boolean` | No | Whether calendar events are enabled for the policy. |

The optionality here describes the client-side write contract. The returned `Policy` model is stricter for several fields, including `resolution`, `platform`, `critical`, and `calendar_events_enabled`, because the API resource is expected to contain their persisted values.

### `UpdatePolicyData`

`UpdatePolicyData` is the internal mutation argument passed to `updatePolicyApi`:

- `id` is the numeric policy identifier used in `fleetApiClient.updatePolicy`.
- `data` is a partial `CreatePolicyData`, allowing callers to submit only changed fields.

At the public hook boundary, `updatePolicy(id, data)` keeps those two pieces separate. The hook then combines them into the `UpdatePolicyData` object required by the mutation function.

### `Policy`

The `Policy` resource returned by list, create, and update operations includes both configuration and monitoring results:

- **Identity and ownership:** `id`, `name`, `author_id`, `author_name`, and `author_email`.
- **Definition:** `query`, `description`, `resolution`, `platform`, and optional `category`.
- **Execution settings:** `critical`, optional `enabled`, and `calendar_events_enabled`.
- **Organization scope:** optional `team_id`.
- **Audit timestamps:** `created_at`, `updated_at`, and optional `host_count_updated_at`.
- **Host results:** `passing_host_count`, `failing_host_count`, and optional `hosts_include_any` entries containing `id` and `hostname`.

The model therefore supports both configuration forms and list or detail displays that summarize policy health.

## Runtime Data Flow

The hook uses the contracts in two distinct flows: a query flow for reading policies and mutation flows for create, update, and delete operations.

```mermaid
sequenceDiagram
    participant View as Policy View
    participant Hook as usePolicies
    participant Query as React Query
    participant Client as Fleet API Client
    participant Fleet as Fleet API
    participant Toast as Toast Feedback

    View->>Hook: call usePolicies(params)
    Hook->>Query: useQuery(list key, fetch function)
    Query->>Client: getPolicies(params)
    Client->>Fleet: request policy list
    Fleet-->>Client: policy response
    Client-->>Query: Policy[] or error
    Query-->>Hook: data, loading, error, refetch
    Hook-->>View: policies and query state
    View->>Hook: createPolicy(data)
    Hook->>Client: createPolicy(data)
    Client->>Fleet: create policy request
    Fleet-->>Client: Policy
    Client-->>Hook: created Policy
    Hook->>Query: invalidate policies keys
    Hook->>Toast: show success or error
    Hook-->>View: invoke callback
```

### Read Path

1. `usePolicies` builds a list key with `policiesQueryKeys.list(params)`.
2. React Query invokes `fetchPolicies(params)` when the query is enabled.
3. `fetchPolicies` calls `fleetApiClient.getPolicies(params)`.
4. A successful response is unwrapped from `res.data.policies`; a missing list falls back to an empty array.
5. An unsuccessful response becomes an `Error` containing the API error or HTTP status.
6. The hook exposes `policies`, `queryState(policiesQuery)`, `refetch`, and the raw `policiesQuery` object.

### Write Path

Create and update operations return a `Policy` on success. Delete returns `void` because no policy resource is needed after removal.

1. The hook receives typed input from the caller.
2. The relevant API function delegates to the Fleet API client.
3. A failed response is converted to an `Error`.
4. A successful mutation invalidates `policiesQueryKeys.all`, refreshing every policy list variant.
5. The hook displays a success toast or routes the error through `handleApiError`.
6. Optional caller callbacks receive the resulting policy, error, or completion notification.

## Query-Key Design

The query-key hierarchy separates all policy data from list variants and detail keys:

```text
policies
policies / list
policies / list / params
policies / detail / id
```

`policiesQueryKeys.list(params)` includes the complete parameter object, which prevents differently filtered lists from sharing an incorrect cache entry. Mutation success invalidates the `policies` root key, covering every list and potential detail query under the policy namespace.

The detail key accepts `number | null` so consumers can construct a stable key before an identifier is available. The shown `usePolicies` hook does not fetch details, and the `null` detail key is not used to issue a request.

## Error and State Semantics

The hook distinguishes server failures from mutation state while presenting a compact UI-facing API:

- List failures are represented by the query state returned through `queryState`.
- Create, update, and delete failures are passed to `handleApiError` and optional `onError` callbacks.
- `isCreating`, `isUpdating`, and `isDeleting` expose mutation progress.
- `policies` always resolves to an array through the `EMPTY_POLICIES` fallback, avoiding `undefined` checks in list views.
- Success notifications identify the operation and, for creation, include the policy name.

## Integration Boundaries

The module depends on the following runtime collaborators:

| Collaborator | Role |
| --- | --- |
| `fleetApiClient` | Performs policy list, create, update, and delete requests. |
| `@tanstack/react-query` | Executes queries and mutations and manages cache invalidation. |
| `useToast` from OpenFrame Frontend Core | Displays operation feedback. |
| `handleApiError` | Converts API failures into user-facing error handling. |
| `queryState` | Normalizes React Query loading and error state for consumers. |
| `Policy` domain type | Defines the persisted resource returned by the Fleet API. |

The implementation source is available at [`use-policies.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/monitoring/hooks/use-policies.ts). The persisted `Policy` model is imported from the adjacent Monitoring Policies domain types module in the application source.

## Usage Pattern

A policy list view supplies optional list parameters and consumes the returned collection and state. A form supplies `CreatePolicyData` to creation and a partial create shape to update.

```typescript
const { policies, isLoading, createPolicy, updatePolicy, deletePolicy } = usePolicies({
  team_id: selectedTeamId,
  query: searchText,
});

createPolicy({
  name: form.name,
  query: form.query,
  description: form.description,
  critical: form.critical,
});

updatePolicy(policy.id, {
  description: nextDescription,
  calendar_events_enabled: true,
});

deletePolicy(policy.id);
```

The example demonstrates the intended contract boundaries: list filters are optional, creation requires the core definition fields, and updates submit only changed values.

## Design Considerations

- Keep `CreatePolicyData` aligned with the Fleet API's accepted write fields. Adding a field to the interface does not by itself make the API support it.
- Treat `Policy` as the server-owned representation. Fields such as identifiers, author information, timestamps, and host counts should not be required from create forms.
- Preserve the query-key hierarchy when adding policy queries so mutation invalidation continues to refresh related data.
- Use partial update data for edit forms, but validate required creation fields before calling `createPolicy`.
- If status or source filtering is added to `usePolicies`, extend `ListPoliciesParams` deliberately and ensure the query key includes the new parameters.

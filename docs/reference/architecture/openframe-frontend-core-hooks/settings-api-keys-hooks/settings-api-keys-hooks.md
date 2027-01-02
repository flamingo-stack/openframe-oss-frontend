# Settings Api Keys Hooks

The Settings Api Keys Hooks module provides the client-side lifecycle for a signed-in person's API keys. It defines the data contracts used by the settings UI, calls the API-key HTTP endpoints, maintains an in-memory list of key metadata, and normalizes important backend errors for presentation.

The module is implemented in [`use-api-keys.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/hooks/use-api-keys.ts).

## Purpose and Scope

The Settings Api Keys Hooks module centralizes API-key operations behind the `useApiKeys` React hook. Consumers do not need to coordinate request state or manually reconcile returned records after each operation. The hook exposes:

- The current API-key records in `items`.
- Initial and request-level loading state through `isLoading`.
- The latest list-loading error through `error`.
- Functions for loading, creating, editing, regenerating, enabling, disabling, and deleting keys.
- Returned records and newly issued full secrets from successful mutations.

The hook is a client component dependency and uses `apiClient` for transport. Access-refusal responses are passed to the access-notification path through `noteAccessRefused`.

## Architecture Overview

```mermaid
flowchart LR
    SettingsView["Settings UI"] --> UseApiKeys["useApiKeys hook"]
    UseApiKeys --> ApiClient["apiClient"]
    ApiClient --> ApiRoutes["API key HTTP routes"]
    ApiRoutes --> ApiClient
    ApiClient --> UseApiKeys
    UseApiKeys --> LocalState["items, isLoading, error"]
    UseApiKeys --> AccessHandling["Access refusal handling"]
```

The hook is the orchestration boundary:

1. A settings consumer invokes an operation exposed by `useApiKeys`.
2. The operation builds the endpoint-specific payload and calls `apiClient`.
3. A successful response is merged into or removed from local state.
4. An unsuccessful response becomes an `Error`; access refusals also notify the access layer.
5. The operation resolves with the backend result when the caller may need it, such as a newly generated secret.

## Public Data Contracts

### `ApiKeyCustomers`

`ApiKeyCustomers` describes customer scope for a key:

| Field | Type | Meaning |
| --- | --- | --- |
| `all` | `boolean` | When true, the key applies to every customer, including customers added later. |
| `organizationIds` | `string[] \| null \| undefined` | Raw organization identifiers when the key is limited to specific customers. |

The source comments describe these identifiers as raw organization IDs. The contract allows the list to be absent or null, so consumers should not assume it is always populated.

### `ApiKeyRecord`

`ApiKeyRecord` is the metadata representation held in the hook's `items` state.

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Stable key identifier used in route parameters and local reconciliation. |
| `name` | `string` | Display name of the key. |
| `description` | `string \| null \| undefined` | Optional description. |
| `enabled` | `boolean` | Current enabled flag. |
| `createdAt` | `string` | Creation timestamp returned by the API. |
| `updatedAt` | `string` | Last update timestamp returned by the API. |
| `lastUsed` | `string \| null \| undefined` | Most recent use timestamp, when available. |
| `expiresAt` | `string \| null \| undefined` | Expiration timestamp, when configured. |
| `totalRequests` | `number` | Total requests made with the key. |
| `successfulRequests` | `number` | Successful requests made with the key. |
| `failedRequests` | `number` | Failed requests made with the key. |
| `disabledReason` | `ApiKeyDisabledReason \| null \| undefined` | System-controlled disablement reason, when one exists. |
| `roleId` | `string \| null \| undefined` | Key-specific RBAC role. A null value means the key follows its owner's role. |
| `customers` | `ApiKeyCustomers \| null \| undefined` | Key-specific customer scope associated with `roleId`. |

`disabledReason` is distinct from `enabled`. In particular, an expired key can report `EXPIRED` while `enabled` is still true. A system-disabled key is not treated the same as one disabled directly by its owner.

### `ApiKeyDisabledReason`

The module recognizes three backend disablement reasons:

- `OWNER_ACCESS_REDUCED`: The owner's access was reduced.
- `OWNER_REMOVED`: The owner was removed.
- `EXPIRED`: The key expired.

The `KEY_DISABLED_BY_SYSTEM` constant provides the user-facing message for attempts to enable, extend, or regenerate a system-disabled key.

### `NewApiKey`

`NewApiKey` is the creation input:

- `name` is required.
- `description` is optional.
- `expiresAt` is optional and may explicitly be null.
- `roleId` is optional.
- `customers` is optional and is sent with a key-specific role.

The source contract models owner-following keys by omitting `roleId` and `customers`. A role without a customer scope represents every customer.

### `ApiKeyChange`

`ApiKeyChange` is the editable metadata input:

- `name` is required.
- `description` is a string. An empty string removes the existing description.
- `expiresAt` is optional. Omitting it means that the expiration does not change.

This contract is intentionally separate from `NewApiKey`, because update semantics distinguish an omitted expiration from an explicit expiration value.

### `CreatedApiKey`

Creation and regeneration return `CreatedApiKey`:

- `apiKey`: The resulting `ApiKeyRecord`.
- `fullKey`: The complete secret value.

The full secret is only available from the response that creates or regenerates the key. The hook stores the metadata record in `items`, but does not add `fullKey` to the list state.

## Hook State and Return Value

`useApiKeys` initializes with an empty list, `isLoading` set to true, and no error. This supports a first-render loading state before the consuming screen performs its initial fetch.

The returned object is:

```typescript
{
  items: ApiKeyRecord[]
  isLoading: boolean
  error: string | null
  fetchApiKeys: () => Promise<ApiKeyRecord[]>
  createApiKey: (input: NewApiKey) => Promise<CreatedApiKey>
  updateApiKey: (id: string, data: ApiKeyChange) => Promise<ApiKeyRecord>
  regenerateApiKey: (id: string, expiresAt?: string) => Promise<CreatedApiKey>
  setApiKeyEnabled: (id: string, enabled: boolean) => Promise<ApiKeyRecord>
  deleteApiKey: (id: string) => Promise<void>
}
```

The callback functions are memoized with `useCallback` and have no changing dependencies. Local state is updated using functional state setters so each mutation reconciles against the latest list.

## API Operations

### Fetch Keys

`fetchApiKeys` performs:

```text
GET api/api-keys
```

The response must be successful and contain an array. On success, the array replaces `items`, and the array is returned to the caller. The function clears the previous error before starting, sets `isLoading` to true, and always resets `isLoading` to false in `finally`.

If the response is unsuccessful or its data is not an array, the hook records an error message and rethrows the error. The caller can use the rejected promise for control flow while the `error` state remains available for rendering.

### Create a Key

`createApiKey` performs:

```text
POST api/api-keys
```

The payload is built as follows:

- `name` is always included.
- A non-empty `description` is included; an empty description becomes `undefined`.
- `expiresAt` is included as a timestamp or `null`.
- `roleId` and `customers` are included only when `roleId` is truthy.

On success, the returned `apiKey` is added to or replaces the matching local record, and the complete `CreatedApiKey` result is returned so the caller can present the one-time `fullKey`.

### Update Key Metadata

`updateApiKey` performs:

```text
PUT api/api-keys/{id}
```

The key identifier is passed through `encodeURIComponent` before it is placed in the route. The payload contains `name`, `description`, and `expiresAt` from `ApiKeyChange`. The returned record replaces the corresponding local record.

### Regenerate a Key

`regenerateApiKey` performs:

```text
POST api/api-keys/{id}/regenerate
```

When `expiresAt` is supplied, the request body is `{ expiresAt }`. When it is omitted, the request has no body and the new key keeps the old expiration according to the hook's contract.

Regeneration replaces the old record in `items` with the returned record and returns the new `fullKey`. The old secret is not retained by the hook.

### Enable or Disable a Key

`setApiKeyEnabled` performs:

```text
PUT api/api-keys/{id}
```

with a body containing `{ enabled }`. The returned record replaces the local record. The same function handles both transitions, allowing the caller to pass either `true` or `false`.

A system-disabled key cannot be re-enabled through this path. The backend response is translated to `KEY_DISABLED_BY_SYSTEM` when it is a 409 response with the `ILLEGAL_STATE` code.

### Delete a Key

`deleteApiKey` performs:

```text
DELETE api/api-keys/{id}
```

The identifier is encoded before being inserted into the route. A successful deletion removes the record from `items`. The function does not issue a follow-up list request, and deletion also removes the key's statistics permanently according to the source documentation.

## Local State Reconciliation

The private `withKey` helper centralizes record reconciliation. It accepts the current list, a returned record, and an optional identifier to replace:

- If the replacement identifier is present, that item is replaced.
- If it is absent, the returned record is appended.
- The default replacement identifier is the returned record's own `id`.

This behavior is used after creation, update, regeneration, and enabled-state changes. Regeneration passes the old key ID explicitly, because the new key may have a different ID. Delete uses a filter instead of `withKey`.

The result is an optimistic-in-place cache update based on the mutation response, not on a second list fetch. The hook's source comments also specify that a deleted key leaves the local list immediately, even if a later read would fail.

```mermaid
flowchart TD
    Mutation["Mutation request"] --> Response["Backend response"]
    Response --> Success{{"Successful response?"}}
    Success -->|"No"| ErrorPath["Normalize error and reject"]
    Success -->|"Yes"| ReturnedRecord["Read returned record"]
    ReturnedRecord --> Operation{{"Operation type?"}}
    Operation -->|"Create"| AppendOrReplace["Append or replace by new ID"]
    Operation -->|"Update or toggle"| Replace["Replace matching ID"]
    Operation -->|"Regenerate"| ReplaceOld["Replace old ID with new record"]
    Operation -->|"Delete"| Remove["Remove matching ID"]
    AppendOrReplace --> State["Update items"]
    Replace --> State
    ReplaceOld --> State
    Remove --> State
```

## Error Handling

### General Request Errors

The private `requestError` helper converts an API response into an `Error`:

1. It reads an optional `code` from `res.data`.
2. If the code is recognized as a grant refusal by `isGrantRefusal`, it calls `noteAccessRefused(null)`.
3. If the status is 409 and the code is `ILLEGAL_STATE`, it returns the fixed system-disabled message.
4. Otherwise, it uses the backend `error` text when available, or falls back to `Failed to {action} ({status})`.

Mutation functions reject when the response is not successful or has no data. This gives the UI a consistent error object while preserving backend messages for ordinary failures.

### Access Refusals

Access refusal handling is applied to mutation errors through `requestError`. It signals the access layer before the operation rejects. The hook does not silently convert an authorization failure into a successful local state change.

### Loading Errors

Only `fetchApiKeys` stores its error message in the hook's `error` state. Mutation errors are rejected to the caller but do not update that state. Consumers should therefore handle mutation failures at the action boundary, such as in a form or dialog, rather than relying solely on the list-level error field.

## Request and Data-Flow Sequence

```mermaid
sequenceDiagram
    participant View as Settings UI
    participant Hook as useApiKeys
    participant Client as apiClient
    participant Server as API key service

    View->>Hook: Invoke fetch or mutation
    Hook->>Client: Build request and call endpoint
    Client->>Server: Send HTTP request
    Server-->>Client: Return response
    Client-->>Hook: Return status, data, and error
    alt Successful mutation
        Hook->>Hook: Reconcile items with returned record
        Hook-->>View: Resolve with record or created secret
    else Failed request
        Hook->>Hook: Normalize request error
        Hook-->>View: Reject with Error
    end
```

## Security and Secret-Handling Considerations

- `fullKey` is returned only from create and regenerate operations. It is not part of `ApiKeyRecord` and is not persisted in the hook's list state.
- Key identifiers are URL-encoded before they are inserted into update, regenerate, enable, disable, and delete routes.
- The hook does not expose a raw secret through `items`; the settings UI should treat the mutation result as sensitive and display or copy it only through an intentional one-time flow.
- Role and customer scope are submitted only when a key-specific `roleId` is provided. Omitting that field preserves the owner-following behavior described by the contract.
- Backend denial remains authoritative. The hook updates local state only after a successful response.

## Typical Consumer Flow

A settings screen can use the hook in this order:

1. Mount the screen and call `fetchApiKeys`.
2. Render a loading state while `isLoading` is true.
3. Render `items` after the request succeeds, or display `error` after it fails.
4. On creation, pass `NewApiKey` to `createApiKey` and handle the returned `fullKey` immediately.
5. On edits or enablement changes, use the returned `ApiKeyRecord` to close or refresh the relevant UI affordance.
6. On regeneration, replace the displayed secret with the returned `fullKey` and treat the previous secret as invalid.
7. On deletion, remove any local detail view because the hook already removes the record from `items`.

## Design Constraints and Maintenance Notes

- Keep `ApiKeyRecord`, `NewApiKey`, and `ApiKeyChange` distinct. Their optional-field semantics are meaningful to the backend.
- Preserve the explicit old-ID replacement during regeneration. Replacing by the new ID would append the new record and leave the old record visible.
- Preserve the `Array.isArray` validation in `fetchApiKeys`; a successful response with an unexpected shape must not become the list state.
- Keep system-disabled handling separate from owner-disabled handling. The backend uses a conflict response and an `ILLEGAL_STATE` code to prevent unsupported transitions.
- Avoid adding a second fetch after every mutation unless the API contract changes. The current design intentionally makes the mutation response the source for local reconciliation.
- If backend response shapes change, update both the TypeScript contracts and the reconciliation/error paths together.

## Component Reference

The module's core exported contracts are:

| Component | Role |
| --- | --- |
| `ApiKeyCustomers` | Models all-customer or selected-customer scope. |
| `ApiKeyDisabledReason` | Enumerates system disablement causes. |
| `ApiKeyRecord` | Represents key metadata and usage statistics. |
| `NewApiKey` | Defines creation input and optional ownership scope. |
| `ApiKeyChange` | Defines editable key metadata. |
| `CreatedApiKey` | Carries a resulting record and one-time full secret. |
| `useApiKeys` | Exposes list state and API-key lifecycle operations. |
| `KEY_DISABLED_BY_SYSTEM` | Standardizes the system-disabled conflict message. |

The private `requestError` and `withKey` helpers support error normalization and state reconciliation but are not part of the hook's public return value.

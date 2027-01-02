# Remote Access Policy Api Service Types

The Remote Access Policy Api Service Types module implements the GraphQL-backed service used to read and update remote-access policy at tenant, organization, and device scope. It adapts Relay wire data into the application’s remote-access policy models, validates server-provided enum values, and exposes a concrete implementation of the remote-access policy service contract.

The implementation is defined in [`remote-access-policy-api-service.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/services/remote-access-policy-api-service.ts).

## Purpose and Responsibilities

The Remote Access Policy Api Service Types module is the boundary between device-management UI code and the remote GraphQL API. Its responsibilities are:

- Fetch tenant, organization, and device policy from the network.
- Submit policy changes through Relay mutations.
- Convert generated Relay fragment data into application read models.
- Validate `RemoteAccessMode` and `RemoteAccessPolicyScope` values at runtime.
- Preserve the distinction between an explicitly configured mode and an inherited effective mode.
- Convert GraphQL user errors into rejected promises with useful messages.
- Batch device-policy reads for table-oriented device views.
- Translate local machine identifiers into Relay global IDs for node queries.

It does not render UI, manage feature flags, or resolve policy precedence itself. The server returns the effective mode and scope; this module transports and validates those values.

## Position in the Device Access Architecture

The service is part of the device services layer and works with the remote-access domain types and the service interface. The domain types describe policies, while the interface defines the operations expected by callers. Relay supplies transport and generated response types.

```mermaid
flowchart LR
    Callers["Device UI and hooks"] --> Contract["IRemoteAccessPolicyService"]
    Contract --> Service["RemoteAccessPolicyApiService"]
    Service --> Relay["Relay environment and generated GraphQL types"]
    Relay --> Api["Remote access GraphQL API"]
    Service --> Models["Remote access policy read models"]
    Models --> Callers
```

The module consumes the following local abstractions:

- `IRemoteAccessPolicyService` — the service contract implemented by `RemoteAccessPolicyApiService`.
- `DeviceRemoteAccessPolicy` — the device-level read model.
- `OrganizationRemoteAccessPolicy` — the organization-level read model.
- `TenantRemoteAccessPolicy` — the tenant-level read model.
- `RemoteAccessMode` — the allowed policy mode values.
- `RemoteAccessPolicyScope` — the scope used to explain where a device’s effective policy originated.
- `REMOTE_ACCESS_MODES` and `REMOTE_ACCESS_POLICY_SCOPES` — runtime enum-value collections used for validation.

## Policy Scope Model

Remote-access policy is represented at three scopes. Tenant and organization policies expose a configured mode; organization policy also exposes the effective mode. Device policy exposes its optional local mode, effective mode, and effective scope.

```mermaid
flowchart TD
    Tenant["Tenant policy"] --> Organization["Organization policy"]
    Organization --> Device["Device policy"]
    Tenant --> Defaults["Inherited defaults"]
    Organization --> Defaults
    Device --> Effective["Effective mode and scope"]
    Defaults --> Effective
```

The service does not calculate this hierarchy. Instead, it trusts the API’s `effectiveMode` and `effectiveScope` fields after checking that they contain recognized values. A `null` organization or device mode means that the scope has no explicit override and inherits from a broader policy.

## GraphQL Operations

The module declares three inline fragments, four queries, and three mutations.

### Inline Fragments

| Fragment | GraphQL type | Fields | Read model |
| --- | --- | --- | --- |
| `remoteAccessPolicyApiService_tenant` | `TenantRemoteAccessPolicy` | `mode` | `TenantRemoteAccessPolicy` |
| `remoteAccessPolicyApiService_organization` | `OrganizationRemoteAccessPolicy` | `mode`, `effectiveMode` | `OrganizationRemoteAccessPolicy` |
| `remoteAccessPolicyApiService_device` | `DeviceRemoteAccess` | `mode`, `effectiveMode`, `effectiveScope` | `DeviceRemoteAccessPolicy` |

The fragments are marked `@inline`, allowing `readInlineData` to read the fragment payload from the Relay response without issuing another request.

### Queries

| Operation | Variables | Result | Behavior |
| --- | --- | --- | --- |
| `remoteAccessPolicyApiServiceTenantQuery` | None | `remoteAccessPolicy` | Reads the tenant policy. |
| `remoteAccessPolicyApiServiceOrganizationQuery` | `organizationId: String!` | `organizationRemoteAccessPolicy` | Reads one organization policy. |
| `remoteAccessPolicyApiServiceDeviceQuery` | `machineId: String!` | `device.remoteAccess` | Reads one device policy. |
| `remoteAccessPolicyApiServiceDevicesQuery` | `ids: [ID!]!` | `nodes` containing `Machine` records | Reads multiple device policies through Relay global IDs. |

All queries use `fetchPolicy: 'network-only'`, so policy reads do not rely solely on a potentially stale Relay cache.

### Mutations

| Operation | Variables | Returned data | Failure handling |
| --- | --- | --- | --- |
| `remoteAccessPolicyApiServiceSetTenantMutation` | `mode: RemoteAccessMode!` | Saved tenant policy and `userErrors` | Rejects when errors exist or no policy is returned. |
| `remoteAccessPolicyApiServiceSetOrganizationMutation` | `organizationId`, nullable `mode` | Saved organization policy and `userErrors` | Rejects when errors exist or no policy is returned. |
| `remoteAccessPolicyApiServiceSetDeviceMutation` | `machineId`, nullable `mode` | Saved device remote-access policy | GraphQL failures reject through the mutation promise. |

The nullable organization and device mutation modes support clearing an explicit override and returning control to inherited policy.

## Read-Model Conversion

Relay-generated types describe the shape of the GraphQL response, but callers use domain read models. The exported conversion functions perform this translation:

- `fromWireTenantPolicy` requires a valid tenant mode.
- `fromWireOrganizationPolicy` accepts a nullable configured mode and requires a valid effective mode.
- `fromWireDevicePolicy` accepts a nullable configured mode and requires both a valid effective mode and a valid effective scope.

The conversion path is deliberately strict:

```mermaid
flowchart TD
    Wire["Relay fragment data"] --> ModeCheck["Validate mode values"]
    ModeCheck --> ScopeCheck["Validate device effective scope"]
    ScopeCheck --> ReadModel["Application read model"]
    ModeCheck -->|"Invalid value"| Error["Throw malformed policy error"]
    ScopeCheck -->|"Invalid value"| Error
```

`requiredMode` validates against `REMOTE_ACCESS_MODES`. `optionalMode` preserves `null` and `undefined`, while validating every non-null value. Device scope validation uses `REMOTE_ACCESS_POLICY_SCOPES`. Invalid server data throws `Malformed remote access policy from the server` rather than allowing an unrecognized value to reach policy UI or decision logic.

## Service API

`RemoteAccessPolicyApiService` implements `IRemoteAccessPolicyService` and provides the following methods.

### Tenant Operations

#### `getTenantPolicy()`

Fetches the tenant policy from the network. If the response does not contain `remoteAccessPolicy`, it rejects with `Remote access policy unavailable`. Otherwise, it reads the inline fragment and returns a validated `TenantRemoteAccessPolicy`.

#### `updateTenantPolicy(policy)`

Sends the required tenant mode through `setTenantRemoteAccessMode`. A non-empty `userErrors` array or a missing saved policy causes rejection. The returned policy is converted through the same validation path as a read operation.

### Organization Operations

#### `getOrganizationPolicy(organizationId)`

Fetches the policy for one organization using its API identifier. A missing policy produces `Remote access policy unavailable`.

#### `setOrganizationMode(organizationId, mode)`

Sets or clears an organization override. Passing `null` clears the explicit organization mode. The method returns the server’s saved policy, including its recalculated effective mode.

Mutation refusals use the first server-provided error message when available, falling back to `Could not save the remote access permission`.

### Device Operations

#### `getDevicePolicy(deviceId)`

Fetches a device by `machineId` and reads its `remoteAccess` field. A missing device produces `Device not found`; malformed policy data still fails validation during conversion.

#### `getDevicePolicies(deviceIds)`

Fetches multiple device policies in one request. An empty input returns an empty `Map` without making a network request. Non-empty device identifiers are converted with `toGlobalId('Machine', deviceId)` before being passed to the Relay `nodes` query.

The result is a `Map<string, DeviceRemoteAccessPolicy>` keyed by the returned `machineId`. Nodes without a machine identifier or without remote-access data are skipped. This makes the method suitable for partially populated device pages and mixed node responses.

#### `setDeviceMode(deviceId, mode)`

Sets or clears a device-specific override. The mutation promise rejects when the server reports a GraphQL error, such as an unknown device or a disabled feature. A successful response is converted into a validated `DeviceRemoteAccessPolicy`.

## Request and Response Flow

A typical read or write follows the same boundary sequence.

```mermaid
sequenceDiagram
    participant Caller as Device caller
    participant Service as RemoteAccessPolicyApiService
    participant Relay as Relay client
    participant Api as GraphQL API
    Caller->>Service: Read or update policy
    Service->>Relay: Build query or mutation with variables
    Relay->>Api: Send network request
    Api-->>Relay: Wire response or GraphQL error
    Relay-->>Service: Generated response data
    Service->>Service: Validate mode and scope
    Service-->>Caller: Read model or rejected promise
```

For reads, the service explicitly requests network data. For writes, `commitMutationPromise` resolves the mutation payload; application-level refusals are represented by `userErrors`, while transport or GraphQL failures reject the promise directly.

## Error Semantics

The module exposes errors through rejected promises or synchronous exceptions during response conversion.

| Condition | Result |
| --- | --- |
| Tenant response lacks `remoteAccessPolicy` | `Remote access policy unavailable` |
| Organization response lacks its policy | `Remote access policy unavailable` |
| Device response lacks the device | `Device not found` |
| Server returns an invalid mode or scope | `Malformed remote access policy from the server` |
| Tenant or organization mutation returns `userErrors` | First server error message, or save fallback |
| Tenant or organization mutation returns no saved policy | First server error message, or save fallback |
| Device mutation returns GraphQL errors | Mutation promise rejection |
| Batch query receives missing or incomplete nodes | Missing entries are skipped |

The distinction between GraphQL errors and payload-level `userErrors` is important. Tenant and organization mutations explicitly inspect `userErrors`; device refusals are documented as GraphQL errors and are allowed to propagate through `commitMutationPromise`.

## Runtime Validation and Trust Boundaries

Generated TypeScript types provide compile-time guarantees for the expected response shape, but they do not guarantee that a runtime server response contains an allowed enum value. The module therefore validates at the API boundary:

1. Relay returns generated fragment data.
2. `requiredMode` or `optionalMode` checks mode values against the supported mode set.
3. Device conversion checks `effectiveScope` against the supported scope set.
4. Only validated values are returned as application models.

This prevents a backend rollout, schema mismatch, or unexpected payload from silently producing invalid policy behavior.

## Dependency Relationships

```mermaid
flowchart TD
    Types["Remote access domain types"] --> Service["RemoteAccessPolicyApiService"]
    Interface["IRemoteAccessPolicyService"] --> Service
    RelayEnvironment["getRelayEnvironment"] --> Service
    RelayCommit["commitMutationPromise"] --> Service
    RelayIds["toGlobalId"] --> Service
    WireHelpers["oneOf"] --> Service
    Generated["Relay generated query and fragment types"] --> Service
    Service --> TenantOps["Tenant operations"]
    Service --> OrganizationOps["Organization operations"]
    Service --> DeviceOps["Device operations"]
```

The implementation is intentionally thin: transport concerns remain in Relay helpers, identifier conversion remains in the Relay ID helper, and policy model definitions remain in the remote-access types module.

## Operational Considerations

- **Cache freshness:** Network-only queries are used because policy changes affect authorization and remote-session behavior and should not depend on stale cached data.
- **Schema compatibility:** Device policy is queried separately from broader device queries. This avoids making a query fail validation against an OSS schema that does not expose `Machine.remoteAccess`.
- **Feature availability:** Feature-off and refusal cases may surface as GraphQL errors for device mutations; callers should handle rejected promises.
- **Batch efficiency:** `getDevicePolicies` avoids one request per device and returns only policies present in the server response.
- **Policy inheritance:** A nullable local mode indicates no override. Consumers should use `effectiveMode` and `effectiveScope` when deciding the currently enforced policy.

## Extension Guidelines

When extending this module:

1. Add new fields to the relevant inline fragment and update the corresponding read model conversion.
2. Validate every server-controlled enum or scope value at runtime.
3. Preserve nullable mode semantics when adding override operations.
4. Use network-only reads when the value controls access or authorization behavior.
5. Keep GraphQL operations separate when a field is not available in every backend schema.
6. Preserve the existing error distinction between payload `userErrors` and GraphQL promise rejection.
7. Update the generated Relay artifacts through the project’s normal Relay compilation workflow rather than hand-editing generated files.

## Summary

The Remote Access Policy Api Service Types module provides a strict, Relay-based API adapter for remote-access policy. It supports tenant, organization, and device reads and writes, handles batched device lookups, validates policy values at runtime, and returns stable application read models. Its central design principle is to keep transport and schema details at the service boundary while exposing validated policy data and predictable failure behavior to device-management callers.

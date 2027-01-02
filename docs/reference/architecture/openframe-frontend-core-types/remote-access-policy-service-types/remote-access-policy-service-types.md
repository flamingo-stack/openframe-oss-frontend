# Remote Access Policy Service Types

The Remote Access Policy Service Types module defines the frontend-facing contract for reading and changing remote-access policy at tenant, organization, and device scope. It is an interface-only boundary: callers depend on stable asynchronous operations while the API-backed implementation remains replaceable.

The contract is declared in [`remote-access-policy-service.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/services/remote-access-policy-service.ts). The policy value types are imported from the device remote-access types module and are intentionally not redefined here.

## Purpose And Responsibilities

The Remote Access Policy Service Types module gives settings screens and remote-session connection flows a common service abstraction for:

- Reading the tenant-wide default policy.
- Updating the tenant-wide policy.
- Reading and changing an organization-level override.
- Reading an individual device policy, including its effective mode.
- Loading policies for multiple devices in one request for table-oriented views.
- Setting or clearing a device-level override.
- Representing inheritance through nullable organization and device mode updates.

The interface does not perform network requests, resolve policy precedence locally, validate policy values, or define persistence. Those responsibilities belong to the implementation and the server-side policy model.

## Architectural Position

The module sits between UI consumers and the API service implementation. UI code can use `IRemoteAccessPolicyService` without coupling itself to transport details or to the concrete `RemoteAccessPolicyApiService` implementation described by the source comment.

```mermaid
flowchart LR
    SettingsUI["Settings Screens"] --> PolicyContract["IRemoteAccessPolicyService"]
    DeviceUI["Device And Connect Flows"] --> PolicyContract
    PolicyContract --> ApiAdapter["RemoteAccessPolicyApiService"]
    ApiAdapter --> PolicyApi["Remote Access Policy API"]
    PolicyApi --> PolicyStore["Tenant, Organization, And Device Policy State"]
```

## Scope Model And Inheritance

Remote-access policy is modeled across three scopes:

1. **Tenant** — the broad default policy.
2. **Organization** — an optional organization-specific override.
3. **Device** — an optional device-specific override.

The source contract documents server-side effective-mode resolution in the order **device → organization → tenant**. In practical terms, a more specific override takes precedence over a broader default. The service returns the resolved effective mode as part of device policy reads; consumers should use that returned value rather than reconstructing precedence independently.

```mermaid
flowchart TD
    TenantPolicy["Tenant Policy"] --> OrganizationCheck{{"Organization Override Exists?"}}
    OrganizationCheck -->|"Yes"| OrganizationMode["Organization Mode"]
    OrganizationCheck -->|"No"| TenantMode["Tenant Mode"]
    OrganizationMode --> DeviceCheck{{"Device Override Exists?"}}
    TenantMode --> DeviceCheck
    DeviceCheck -->|"Yes"| DeviceMode["Device Mode"]
    DeviceCheck -->|"No"| EffectiveMode["Inherited Effective Mode"]
    DeviceMode --> EffectiveMode
```

A `null` mode in an organization or device update clears that scope's override. Clearing an override causes the scope to inherit again from the next broader policy. The interface documents this behavior explicitly for both write methods.

## Core Contract

`IRemoteAccessPolicyService` is an asynchronous service interface. Every operation returns a `Promise`, which keeps callers independent of whether the implementation uses HTTP, GraphQL, a test double, or another transport.

```typescript
export interface IRemoteAccessPolicyService {
  getTenantPolicy(): Promise<TenantRemoteAccessPolicy>;
  updateTenantPolicy(
    policy: TenantRemoteAccessPolicy,
  ): Promise<TenantRemoteAccessPolicy>;
  getOrganizationPolicy(
    organizationId: string,
  ): Promise<OrganizationRemoteAccessPolicy>;
  setOrganizationMode(
    organizationId: string,
    mode: RemoteAccessMode | null,
  ): Promise<OrganizationRemoteAccessPolicy>;
  getDevicePolicy(deviceId: string): Promise<DeviceRemoteAccessPolicy>;
  getDevicePolicies(
    deviceIds: ReadonlyArray<string>,
  ): Promise<Map<string, DeviceRemoteAccessPolicy>>;
  setDeviceMode(
    deviceId: string,
    mode: RemoteAccessMode | null,
  ): Promise<DeviceRemoteAccessPolicy>;
}
```

The policy records and mode type are imported from the remote-access domain types:

- `TenantRemoteAccessPolicy` represents the tenant-level policy value exchanged by the service.
- `OrganizationRemoteAccessPolicy` represents an organization's policy and the result of organization-level updates.
- `DeviceRemoteAccessPolicy` represents device-specific policy data, including the device override and effective mode according to the interface documentation.
- `RemoteAccessMode` constrains mode values accepted by organization and device override operations.

The exact fields of those records belong to the remote-access types module, not this service contract.

## Operation Reference

### Tenant Operations

| Operation | Input | Result | Intended Use |
| --- | --- | --- | --- |
| `getTenantPolicy` | None | `Promise<TenantRemoteAccessPolicy>` | Load the tenant default for settings or policy initialization. |
| `updateTenantPolicy` | `TenantRemoteAccessPolicy` | `Promise<TenantRemoteAccessPolicy>` | Persist the tenant policy and receive the server's updated representation. |

Tenant policy is the broadest policy scope. Changes can affect organizations and devices that do not have more specific overrides.

### Organization Operations

| Operation | Input | Result | Intended Use |
| --- | --- | --- | --- |
| `getOrganizationPolicy` | `organizationId: string` | `Promise<OrganizationRemoteAccessPolicy>` | Read one organization's policy state. |
| `setOrganizationMode` | `organizationId: string`, `mode: RemoteAccessMode \| null` | `Promise<OrganizationRemoteAccessPolicy>` | Set an organization override or clear it with `null`. |

The returned organization policy is authoritative after a write. Callers should use the response rather than assuming that the submitted mode is the complete persisted state.

### Device Operations

| Operation | Input | Result | Intended Use |
| --- | --- | --- | --- |
| `getDevicePolicy` | `deviceId: string` | `Promise<DeviceRemoteAccessPolicy>` | Read one device's override and effective mode. |
| `getDevicePolicies` | `ReadonlyArray<string>` | `Promise<Map<string, DeviceRemoteAccessPolicy>>` | Load policy rows for many devices in one request. |
| `setDeviceMode` | `deviceId: string`, `mode: RemoteAccessMode \| null` | `Promise<DeviceRemoteAccessPolicy>` | Set a device override or clear it with `null`. |

The batch method returns a map keyed by device ID. The contract explicitly allows the server to omit a device that it no longer knows, so consumers must not assume that every requested ID appears in the result.

## Data Flow

The normal read and update paths preserve the server as the source of truth for effective policy resolution.

```mermaid
sequenceDiagram
    participant View as Policy View
    participant Service as Policy Service
    participant API as Policy API
    participant Resolver as Server Resolver

    View->>Service: Read policy for scope
    Service->>API: Request policy
    API->>Resolver: Resolve override hierarchy
    Resolver-->>API: Policy and effective mode
    API-->>Service: Typed policy response
    Service-->>View: Policy result
    View->>Service: Set mode or clear override
    Service->>API: Submit scope update
    API->>Resolver: Persist and resolve policy
    Resolver-->>API: Updated policy
    API-->>Service: Updated typed response
    Service-->>View: Updated policy result
```

## Batch Device Reads

`getDevicePolicies` is designed for device tables and other views that need policy state for multiple rows. Its use of `ReadonlyArray<string>` communicates that the service must not mutate the caller's ID collection. Its `Map<string, DeviceRemoteAccessPolicy>` result provides direct lookup by device ID.

```typescript
const policies = await policyService.getDevicePolicies(deviceIds);

for (const deviceId of deviceIds) {
  const policy = policies.get(deviceId);

  if (!policy) {
    // The server no longer knows this device, or it omitted the row.
    continue;
  }

  renderDevicePolicy(deviceId, policy);
}
```

The missing-entry case is part of the contract, not necessarily a request failure. A caller should distinguish an omitted device from a returned policy whose effective mode happens to be inherited.

## Clearing Overrides

Organization and device writes use nullable modes to represent two different actions:

- A concrete `RemoteAccessMode` establishes or replaces an override.
- `null` removes the override and restores inheritance.

```typescript
const organizationPolicy = await policyService.setOrganizationMode(
  organizationId,
  null,
);

const devicePolicy = await policyService.setDeviceMode(deviceId, null);
```

Both methods return the resulting policy record. This allows the UI to refresh displayed state from the server response, including any effective-mode changes caused by inheritance.

## Consumer Guidance

### Prefer Returned Policy Records

After a mutation, use the returned `OrganizationRemoteAccessPolicy` or `DeviceRemoteAccessPolicy` to update local state. Do not update only the submitted mode, because the server may return additional policy state or a resolved effective mode.

### Treat Effective Mode As Server-Resolved

For device views and connection flows, rely on the effective mode returned by the device policy response. Avoid duplicating the device-to-organization-to-tenant precedence algorithm in components.

### Handle Missing Batch Entries

A batch result is sparse by contract. Use map lookup and handle `undefined` for requested IDs that are absent.

### Keep Scope Identifiers Explicit

The interface accepts plain string identifiers for organizations and devices. Callers should pass the identifier for the intended scope and avoid using a display name or an identifier from a different scope.

### Preserve Nullable Semantics

Do not convert `null` into an empty string, an arbitrary default mode, or an omitted update field without confirming the concrete API adapter's behavior. In this contract, `null` has the specific meaning of clearing an override.

## Error And Consistency Boundaries

The interface does not declare a domain-specific error type. Implementations may therefore reject promises for transport failures, authorization failures, validation errors, missing resources, or server-side conflicts according to the API layer's conventions.

Consumers should:

- Handle rejected promises around reads and writes.
- Avoid treating a successful request as proof that every requested batch ID was returned.
- Refresh or reconcile dependent device and organization views after a tenant policy change when those views rely on inherited defaults.
- Avoid assuming that a local optimistic value is the final effective policy.

## Testing Considerations

An implementation or mock conforming to `IRemoteAccessPolicyService` should cover:

- Tenant policy retrieval and replacement.
- Organization policy retrieval.
- Setting an organization mode.
- Clearing an organization override with `null`.
- Reading a device override and effective mode.
- Batch reads with all requested devices present.
- Batch reads with one or more device IDs omitted.
- Setting a device mode.
- Clearing a device override with `null`.
- Propagation of rejected promises from the underlying API.

A useful test double can record the scope and mode supplied to each mutation while returning complete typed policy records. Tests should also verify that callers consume the returned records rather than relying only on the input values.

## Dependency And Ownership Summary

```mermaid
classDiagram
    class IRemoteAccessPolicyService {
        +getTenantPolicy() Promise
        +updateTenantPolicy(policy) Promise
        +getOrganizationPolicy(organizationId) Promise
        +setOrganizationMode(organizationId, mode) Promise
        +getDevicePolicy(deviceId) Promise
        +getDevicePolicies(deviceIds) Promise
        +setDeviceMode(deviceId, mode) Promise
    }
    class TenantRemoteAccessPolicy
    class OrganizationRemoteAccessPolicy
    class DeviceRemoteAccessPolicy
    class RemoteAccessMode
    class RemoteAccessPolicyApiService

    IRemoteAccessPolicyService ..> TenantRemoteAccessPolicy : reads and updates
    IRemoteAccessPolicyService ..> OrganizationRemoteAccessPolicy : reads and updates
    IRemoteAccessPolicyService ..> DeviceRemoteAccessPolicy : reads and updates
    IRemoteAccessPolicyService ..> RemoteAccessMode : accepts overrides
    RemoteAccessPolicyApiService ..|> IRemoteAccessPolicyService : implements
```

The module's narrow responsibility is contract definition. Remote-access policy records and mode values come from the remote-access domain types, while transport and persistence are supplied by the concrete API service. This separation keeps policy consumers stable as the underlying API implementation evolves.

## Source Location

- [Remote Access Policy Service Types source](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/services/remote-access-policy-service.ts)

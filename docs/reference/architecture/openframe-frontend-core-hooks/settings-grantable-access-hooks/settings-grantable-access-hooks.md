# Settings Grantable Access Hooks

The Settings Grantable Access Hooks module provides the access-policy data used by settings forms that assign roles and customer scope to API keys, invitations, or people. It reads the signed-in person's grantable roles and customers through Relay GraphQL, normalizes organization identifiers for picker controls, and exposes loading and refresh state without suspending the consuming UI.

The module currently consists of the `useGrantableAccess` hook and the supporting `CustomerOption` and `GrantableAccess` contracts in `apps/web/src/app/(app)/settings/hooks/use-grantable-access.ts`.

## Purpose And Responsibilities

The Settings Grantable Access Hooks module has four responsibilities:

1. Query the server for roles and customers that the current person is allowed to grant.
2. Represent the result in a stable, form-oriented `GrantableAccess` value.
3. Convert global organization IDs into the raw IDs expected by customer pickers.
4. Expose loading and explicit refetch state while preserving the previous result when a refresh fails.

The hook deliberately reports a failed read differently from an empty permission set. Before the query has returned, `access` is `null`. If loading finishes without usable role and customer data, `access` remains `null`; it is not converted into an empty list that could be mistaken for “nothing may be granted.”

## Module Position

The module is part of the application-specific settings hooks within the frontend hook layer. It depends on the local non-suspending query adapter and Relay's generated query contract. The access data is intended to be consumed by settings forms and pickers rather than by presentation components directly.

```mermaid
flowchart LR
    SettingsForm["Settings Form"] --> GrantableHook["useGrantableAccess"]
    GrantableHook --> QueryAdapter["useNonSuspendingQuery"]
    QueryAdapter --> RelayQuery["Relay GraphQL Query"]
    RelayQuery --> GraphQLServer["GraphQL Server"]
    GrantableHook --> AccessModel["GrantableAccess"]
    AccessModel --> RolePicker["Role Picker"]
    AccessModel --> CustomerPicker["Customer Picker"]
```

## Core Components

### CustomerOption

`CustomerOption` is the picker-facing customer shape:

| Field | Type | Meaning |
| --- | --- | --- |
| `value` | `string` | Raw organization ID, extracted from the global GraphQL ID. |
| `label` | `string` | Customer name displayed by the picker. |

The `toCustomerOption` function creates this shape from a read-only object containing a global `id` and `name`. It calls `rawIdOfType('Organization', id)` so downstream controls receive the organization identifier rather than the Relay global ID.

### GrantableRole

`GrantableRole` is inferred from the generated `useGrantableAccessQuery` response. Each role returned by the query contains:

- `id`: Role identifier.
- `name`: Display or lookup name.
- `description`: Explanation of the role.
- `locked`: Whether the role has fixed customer scope.

The source comment documents that Owner and Admin roles are locked and always apply to every customer. The hook preserves this server-provided flag rather than interpreting or rewriting it.

### GrantableAccess

`GrantableAccess` is the normalized result exposed to consumers:

| Field | Type | Meaning |
| --- | --- | --- |
| `roles` | `readonly GrantableRole[]` | Roles the signed-in person may give. |
| `everyCustomer` | `boolean` | Indicates that all customers are grantable. |
| `customers` | `CustomerOption[]` | Explicitly grantable customers when `everyCustomer` is false. |

When `everyCustomer` is true, `customers` is intentionally empty. Consumers should use the boolean as the authoritative indication of unrestricted customer scope instead of assuming that an empty customer list means no access.

## GraphQL Contract

The module defines the `useGrantableAccessQuery` Relay operation:

```graphql
query useGrantableAccessQuery($list: Boolean!) {
  grantableRoles @include(if: $list) {
    id
    name
    description
    locked
  }
  grantableCustomers @include(if: $list) {
    all
    items {
      id
      name
    }
  }
}
```

The hook always supplies `{ list: true }`, so both branches are requested when the hook is enabled. The `@include` directive leaves the query contract configurable while allowing this hook to use the complete access list.

The `grantableCustomers` response has two complementary parts:

- `all`: The signed-in person can grant access to every customer.
- `items`: The explicit customer set, converted to picker options by `toCustomerOption`.

## Hook API

### `useGrantableAccess`

```typescript
useGrantableAccess(
  enabled: boolean,
  fetchPolicy: 'network-only' | 'store-or-network',
): {
  access: GrantableAccess | null;
  isLoading: boolean;
  isRefetching: boolean;
  refetch: () => Promise<unknown>;
}
```

#### Parameters

| Parameter | Type | Behavior |
| --- | --- | --- |
| `enabled` | `boolean` | Controls whether the underlying non-suspending query is active. |
| `fetchPolicy` | `'network-only' \| 'store-or-network'` | Selects whether data is read from the network or can use Relay's store. |

The source recommends `network-only` for forms that open and need a current permission snapshot. `store-or-network` is available when a cached value is acceptable.

#### Return Value

- `access`: A memoized `GrantableAccess` object once both GraphQL result branches are available, otherwise `null`.
- `isLoading`: Loading state returned by `useNonSuspendingQuery`.
- `isRefetching`: Local state that is true only during an explicit `refetch` call.
- `refetch`: Starts a refresh, suppresses a rejected refresh promise, and clears `isRefetching` in a `finally` handler.

## Data Transformation Flow

The query result is transformed only after both `grantableRoles` and `grantableCustomers` are present. This prevents consumers from receiving a partially assembled permission model.

```mermaid
flowchart TD
    QueryResult["Query Result"] --> RolesCheck{"Roles And Customers Available?"}
    RolesCheck -->|"No"| NullAccess["access = null"]
    RolesCheck -->|"Yes"| CustomerMapping["Map Customer Items"]
    CustomerMapping --> RawId["Extract Organization Raw ID"]
    RawId --> Option["Create CustomerOption"]
    Option --> AccessObject["Create GrantableAccess"]
    AccessObject --> MemoizedAccess["Memoized Access Value"]
```

The `useMemo` dependency list is `[grantableRoles, grantableCustomers]`. This gives the returned access object stable identity while those query branches remain referentially unchanged. The source specifically notes that role names used by downstream key-access logic are built on this identity.

## Request And Refresh Lifecycle

```mermaid
sequenceDiagram
    participant Form as Settings Form
    participant Hook as useGrantableAccess
    participant Query as useNonSuspendingQuery
    participant Server as GraphQL Server

    Form->>Hook: Enable hook with fetch policy
    Hook->>Query: Request grantable access with list true
    Query->>Server: Execute useGrantableAccessQuery
    Server-->>Query: Return roles and customer scope
    Query-->>Hook: Update data and loading state
    Hook-->>Form: Return access and isLoading
    Form->>Hook: Call refetch
    Hook-->>Form: Set isRefetching true
    Hook->>Query: Refetch current access
    Query->>Server: Execute query again
    Server-->>Query: Return refreshed data or error
    Query-->>Hook: Resolve or reject refetch
    Hook-->>Form: Preserve data and clear isRefetching
```

A failed explicit refresh does not erase the prior access value. The refresh promise is caught and converted to `undefined`, while the `finally` handler reliably returns `isRefetching` to `false`. If no successful read has occurred, the hook remains in the failed or unresolved `access: null` state.

## Access Semantics

The module models delegation boundaries rather than authorization decisions made in the browser. The server determines the roles and customer scope that can be granted; the hook formats that answer for consumers.

The important combinations are:

| `access` | `everyCustomer` | Interpretation |
| --- | --- | --- |
| `null` | Not applicable | The complete access answer is not available. Do not treat this as an empty permission set. |
| Non-null | `true` | Any customer can be selected. `customers` is empty by design. |
| Non-null | `false` | Only the customer options in `customers` may be selected. |

A role's `locked` property may indicate that its customer scope is fixed, such as the documented Owner and Admin behavior. Consumers should preserve that constraint when rendering or validating role and customer selections.

## Component Interaction Details

### Query Adapter

`useNonSuspendingQuery` owns the Relay execution and provides `data`, `isLoading`, and `refetch`. The Settings Grantable Access Hooks module does not suspend rendering and does not implement transport behavior itself.

### Identifier Normalization

`toCustomerOption` is the boundary between GraphQL identity and picker identity. GraphQL supplies a global organization ID, while the settings pickers consume a raw organization ID in `CustomerOption.value`. Keeping this conversion in one function prevents individual forms from duplicating ID parsing.

### Consumer Forms

A settings form can use the returned roles for role selection and then use `everyCustomer` or `customers` to constrain customer selection. The form should keep its own selected values and validation state; this hook supplies the current grantable boundary and refresh controls.

## State And Error Behavior

The hook has two distinct state dimensions:

1. Query state from `useNonSuspendingQuery`, represented by `isLoading` and the presence or absence of `access`.
2. Explicit refresh state from local `isRefetching`, which is useful for disabling a refresh control or showing a refresh indicator without replacing the initial loading state.

The refresh implementation follows this process:

```mermaid
flowchart TD
    RefreshCall["Consumer Calls refetch"] --> SetRefreshing["Set isRefetching true"]
    SetRefreshing --> RefetchQuery["Run Query Refetch"]
    RefetchQuery --> RefreshOutcome{"Refetch Succeeds?"}
    RefreshOutcome -->|"Yes"| KeepNewData["Use New Query Data"]
    RefreshOutcome -->|"No"| KeepPreviousData["Keep Previous Data Or Null"]
    KeepNewData --> ClearRefreshing["Set isRefetching false"]
    KeepPreviousData --> ClearRefreshing
```

This behavior avoids a transient refresh failure turning a previously usable form into an empty form.

## Usage Guidance

Use `useGrantableAccess` when a settings workflow needs to offer delegated access choices. A typical consumer should:

1. Set `enabled` according to whether the access form is active or mounted.
2. Prefer `network-only` when the form opens and authorization may have changed.
3. Treat `access: null` as unavailable data, not as an empty permission set.
4. Use `everyCustomer` before interpreting the `customers` array.
5. Display `isLoading` for the initial query and `isRefetching` for explicit refreshes.
6. Preserve role `locked` semantics when deciding whether customer selection can be edited.

## Source Reference

The implementation is in [use-grantable-access.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/hooks/use-grantable-access.ts).
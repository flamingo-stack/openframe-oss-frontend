# Types Permissions

The Types Permissions module defines the shared TypeScript contracts for configuring tool permissions in OpenFrame. It models individual permission policies, groups those policies into categories, and describes the callbacks and presentation options required by a policy-configuration panel.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` library and is consumed by the frontend application through the library artifact. Its source is [`permissions.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/permissions.ts).

## Module Responsibilities

Types Permissions has two closely related responsibilities:

- Define the finite set of approval outcomes available for a policy.
- Provide data and callback contracts for policy configuration UI components.

It contains no network calls, state management, persistence, or policy-evaluation algorithm. The host application owns the policy data and responds to user changes through the callbacks described by `PolicyConfigurationPanelProps`.

## Architecture Overview

The module sits at the boundary between policy data and presentation components. `PermissionPolicy` is the leaf-level data model, `PermissionCategory` groups policies for display and bulk operations, and `PolicyConfigurationPanelProps` defines the panel's controlled inputs and outputs.

```mermaid
flowchart TD
    PolicyData["Permission Policy Data"] --> Category["Permission Category"]
    Category --> PanelProps["Policy Configuration Panel Props"]
    PanelProps --> Panel["Policy Configuration Panel"]
    Panel --> SingleChange["Single Policy Change"]
    Panel --> CategoryChange["Category-Level Change"]
    SingleChange --> HostState["Host Application State"]
    CategoryChange --> HostState
    HostState --> PolicyData
```

## Core Types

### Approval Level

`ApprovalLevel` is a string-literal union with four possible values:

| Value | Meaning |
| --- | --- |
| `ALLOW` | Permit the policy without an approval prompt. |
| `ASK_USER` | Require confirmation from the end user. |
| `ASK_TECHNICIAN` | Require confirmation from a technician. |
| `DENY` | Reject the policy. |

Because the type is closed, consumers must handle only these defined outcomes when constructing policies or invoking permission-change callbacks. The module does not assign precedence among the values; any precedence or enforcement behavior belongs to the policy engine or host application.

### Permission Policy

`PermissionPolicy` represents one configurable rule:

| Field | Type | Purpose |
| --- | --- | --- |
| `id` | `string` | Stable identifier used by the panel when reporting a single-policy change. |
| `name` | `string` | Human-readable policy name. |
| `naturalKey` | `string` | Stable domain-level key for identifying the policy across data or configuration boundaries. |
| `commandPattern` | `string` | Pattern describing the command or operation covered by the policy. |
| `toolName` | `ToolType` | Tool associated with the policy. `ToolType` is imported from the library's tool type definitions. |
| `approvalLevel` | `ApprovalLevel` | Current approval outcome for the policy. |

The type combines display metadata (`name`), matching metadata (`commandPattern`), identity fields (`id` and `naturalKey`), tool classification (`toolName`), and the current authorization setting (`approvalLevel`).

### Permission Category

`PermissionCategory` groups related `PermissionPolicy` values for display and bulk editing:

| Field | Type | Purpose |
| --- | --- | --- |
| `id` | `string` | Category identifier passed back by category-level callbacks. |
| `name` | `string` | Category label shown to the user. |
| `icon` | `ReactNode` or omitted | Optional leading icon. The panel can use a shield fallback when no icon is provided. |
| `policies` | `PermissionPolicy[]` | Policies belonging to the category. |

The category deliberately contains data only. Expansion state and bulk-selection presentation state are owned by the policy-configuration panel rather than persisted in this type.

### Policy Configuration Panel Props

`PolicyConfigurationPanelProps` defines the controlled interface for a policy configuration panel:

| Field | Type | Purpose |
| --- | --- | --- |
| `categories` | `PermissionCategory[]` | Categories and policies rendered by the panel. |
| `editMode` | `boolean` | Indicates whether the panel should expose editable controls. |
| `onPolicyPermissionChange` | `(categoryId, policyId, level) => void` | Receives a single policy update. The `policyId` argument is the policy's `id`. |
| `onCategoryPermissionChange` | `(categoryId, level) => void` | Applies one approval level to every policy in a category. |
| `loading` | `boolean` or omitted | Indicates that policy data is still being read. |
| `skeletonCount` | `number` or omitted | Number of collapsed placeholder category rows to render when no categories are available during loading. |
| `className` | `string` or omitted | Optional styling hook for the host. |

The panel is therefore controlled by its host: the host supplies the current category tree and receives intent callbacks rather than the type defining how updates are persisted.

## Data Relationships

The type relationships are intentionally one-directional. A category owns an array of policies, while panel props own an array of categories. Approval levels are shared by both the policy model and the callbacks that update it.

```mermaid
classDiagram
    class PermissionPolicy {
        +string id
        +string name
        +string naturalKey
        +string commandPattern
        +ToolType toolName
        +ApprovalLevel approvalLevel
    }
    class PermissionCategory {
        +string id
        +string name
        +ReactNode icon
        +PermissionPolicy[] policies
    }
    class PolicyConfigurationPanelProps {
        +PermissionCategory[] categories
        +boolean editMode
        +onPolicyPermissionChange(categoryId, policyId, level)
        +onCategoryPermissionChange(categoryId, level)
        +boolean loading
        +number skeletonCount
        +string className
    }
    class ApprovalLevel {
        <<enumeration>>
        ALLOW
        ASK_USER
        ASK_TECHNICIAN
        DENY
    }
    PermissionCategory "1" o-- "many" PermissionPolicy
    PolicyConfigurationPanelProps "1" o-- "many" PermissionCategory
    PermissionPolicy --> ApprovalLevel
    PolicyConfigurationPanelProps --> ApprovalLevel
```

## Permission Update Flow

A policy change is represented as an event from the panel to its host. The host can validate the change, update its source of truth, and pass the resulting categories back to the panel. This keeps the panel presentation-oriented and prevents it from assuming how policies are stored.

```mermaid
sequenceDiagram
    participant Operator
    participant Panel as Policy Panel
    participant Host as Host Application
    participant Store as Policy State
    Operator->>Panel: Select approval level
    Panel->>Host: onPolicyPermissionChange(categoryId, policyId, level)
    Host->>Store: Validate and persist requested level
    Store-->>Host: Updated policy data
    Host-->>Panel: Render updated categories
    Panel-->>Operator: Show current approval level
```

For a category-level action, the same boundary is used, but the callback identifies only the category and target level. The host determines how to apply that level to every policy in the category.

```mermaid
flowchart LR
    CategoryAction["Category Approval Action"] --> CategoryCallback["onCategoryPermissionChange"]
    CategoryCallback --> ResolvePolicies["Resolve Policies in Category"]
    ResolvePolicies --> ApplyLevel["Apply One Approval Level"]
    ApplyLevel --> RefreshCategories["Return Updated Categories"]
    RefreshCategories --> PanelView["Refresh Panel View"]
```

## Loading And Editing Behavior

### Editing Behavior

`editMode` separates viewing from editing without changing the shape of the policy data. In view mode, a consuming component can render the same categories and approval levels while withholding controls that trigger the callbacks. In edit mode, the panel can expose single-policy and category-level changes.

The type does not specify whether edit mode is controlled by a role, route, feature flag, or other condition. That decision belongs to the host application.

### Loading Behavior

When `loading` is true, the panel can render a loading representation while policy data is being read:

- Categories are drawn collapsed.
- A category name is rendered from the supplied category when available; otherwise, a placeholder bar is used.
- The category configuration count is rendered as a placeholder bar.
- `skeletonCount` controls how many placeholder category rows are shown when `categories` is empty.
- If `skeletonCount` is omitted, the panel uses its internal default skeleton-category count.

This contract supports both loading with partial category data and loading before any category data has arrived.

## Controlled State Model

The module distinguishes persistent policy data from transient UI state:

| Concern | Owner |
| --- | --- |
| Policy identity and matching fields | `PermissionPolicy` data supplied by the host |
| Current approval level | Host-owned policy state |
| Category membership | `PermissionCategory.policies` |
| Expanded or collapsed category state | Policy configuration panel |
| Bulk-selection display state | Policy configuration panel |
| Persistence and validation | Host application or backend integration |
| Loading placeholder count | Panel, optionally configured through `skeletonCount` |

This separation allows the same policy data to be reused by different views without coupling domain objects to one panel's interaction state.

## Integration Guidance

When integrating these types:

1. Keep `id` stable for the lifetime of a policy so single-policy callbacks can be reconciled reliably.
2. Use `categoryId` together with `policyId` when applying a single-policy update. The callback intentionally provides both identifiers.
3. Treat `naturalKey` as domain identity rather than replacing `id` in panel callbacks; the props contract explicitly identifies `policyId` as the policy's `id`.
4. Preserve the `ApprovalLevel` values exactly when mapping API responses or form values.
5. Apply category-level changes to the category's current policy set in the host state, then re-render `categories` with the updated levels.
6. Keep expansion and bulk-selection state outside `PermissionCategory`; those concerns belong to the panel.
7. Provide `skeletonCount` only when the host needs a loading layout different from the panel's default.

## Dependency Boundary

The module has a small dependency surface:

- `ReactNode` supplies the type of an optional category icon.
- `ToolType` supplies the tool classification used by each permission policy.
- `PermissionPolicy`, `PermissionCategory`, and `PolicyConfigurationPanelProps` form the permissions-specific contract.

There are no documented dependencies on a router, API client, store, transport, or persistence layer in this source file.

```mermaid
flowchart TD
    ReactTypes["React Type Definitions"] --> PermissionsTypes["Types Permissions"]
    ToolTypes["Tool Type Definitions"] --> PermissionsTypes
    PermissionsTypes --> PolicyPanel["Policy Configuration UI"]
    PermissionsTypes --> HostIntegrations["Host State And Persistence"]
```

## Testing Considerations

Tests for consumers of this module should verify the contract at the interaction boundary:

- A single-policy interaction reports the correct category identifier, policy identifier, and approval level.
- A category-level interaction reports the correct category identifier and target approval level.
- All four `ApprovalLevel` values can be represented and round-tripped without conversion errors.
- Policies retain their `id`, `naturalKey`, `commandPattern`, and `toolName` while approval levels change.
- Loading views handle both populated categories and an empty category list.
- The optional icon and optional styling class can be omitted without invalid data being constructed.
- View mode does not accidentally expose editing actions when the host sets `editMode` to false.

## Limitations And Non-Responsibilities

Types Permissions does not define:

- How `commandPattern` values are parsed or matched.
- How approval levels are enforced at runtime.
- Which users may edit a policy.
- How policy changes are authorized, saved, retried, or rolled back.
- The default skeleton count's numeric value.
- The complete definition of `ToolType`.
- A concrete policy-configuration component implementation.

Those concerns remain outside this type module and must be documented by the consuming application or the corresponding library components.

## Summary

Types Permissions provides a compact, reusable contract for permission configuration. `PermissionPolicy` describes one tool policy, `PermissionCategory` organizes policies for presentation and bulk actions, and `PolicyConfigurationPanelProps` defines a controlled panel boundary. The result is a clear separation between permission data, transient UI state, and host-owned persistence behavior.

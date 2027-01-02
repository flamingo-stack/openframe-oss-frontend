# Permissions Types

The Permissions Types module defines the shared TypeScript contracts for policy-based approval decisions and the configuration panel that edits those decisions. It is published by the OpenFrame OSS Library as part of `@flamingo-stack/openframe-frontend-core` and consumed by this repository's web application.

The module is intentionally lightweight: it describes permission data and UI callbacks, while policy evaluation, persistence, expansion state, loading presentation, and rendering remain responsibilities of the host application or the policy configuration panel.

## Module At A Glance

| Concern | Definition | Responsibility |
| --- | --- | --- |
| Approval vocabulary | `ApprovalLevel` | Restricts a policy decision to `ALLOW`, `ASK_USER`, `ASK_TECHNICIAN`, or `DENY`. |
| Policy data | `PermissionPolicy` | Identifies a command rule, its tool, and its current approval level. |
| Category data | `PermissionCategory` | Groups related policies and optionally supplies a leading icon. |
| Panel contract | `PolicyConfigurationPanelProps` | Defines editable mode, category input, loading behavior, skeleton configuration, styling, and change callbacks. |

## Package And Source Boundary

The source file belongs to the OpenFrame OSS Library rather than this repository. The frontend receives the types through the pinned `@flamingo-stack/openframe-frontend-core` package dependency.

- **Upstream package:** `@flamingo-stack/openframe-frontend-core`
- **Repository:** [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib)
- **Source file:** [permissions.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/permissions.ts)
- **Pinned package reference:** `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`

## Architecture Overview

Permissions Types sits between policy data providers and a configuration-panel implementation. The types do not fetch data, enforce authorization, mutate a backend, or decide whether a command is safe. They provide the stable shape through which those layers communicate.

```mermaid
flowchart LR
    Provider["Policy Data Provider"] --> Category["PermissionCategory[]"]
    Category --> Panel["Policy Configuration Panel"]
    Panel --> Single["onPolicyPermissionChange"]
    Panel --> Bulk["onCategoryPermissionChange"]
    Single --> Host["Host State And Persistence"]
    Bulk --> Host
    Host --> Policy["PermissionPolicy"]
    Policy --> Tool["ToolType"]
```

### Layer Responsibilities

1. **Data provider:** Loads or assembles categories and policies.
2. **Permissions Types:** Describes policy identity, command matching, tool association, approval decisions, and panel callbacks.
3. **Panel implementation:** Renders categories and policies, owns presentation state such as expansion and bulk-selection display, and emits user intent through callbacks.
4. **Host state and persistence:** Applies callback results, optionally validates them, and writes the resulting policy configuration to the appropriate service or store.
5. **Tool model:** Supplies the `ToolType` value used by each policy to identify the governed tool.

## Approval Levels

`ApprovalLevel` is a string-literal union representing the complete set of decisions available to a permission policy.

| Level | Meaning | Typical UI Interpretation |
| --- | --- | --- |
| `ALLOW` | Permit the matching operation without an additional approval step. | Display an enabled or automatically approved state. |
| `ASK_USER` | Require approval from the end user. | Route the decision to the user-facing approval flow. |
| `ASK_TECHNICIAN` | Require approval from a technician. | Route the decision to a technician-facing approval flow. |
| `DENY` | Refuse the matching operation. | Display a blocked or unavailable state. |

The type is deliberately closed. Consumers should handle all four values explicitly rather than treating an unknown string as an implicit allow or deny.

## Permission Policy

`PermissionPolicy` describes one rule in a category.

| Field | Type | Description |
| --- | --- | --- |
| `id` | `string` | Stable identifier used by panel callbacks to address the policy. |
| `name` | `string` | Human-readable policy name for display. |
| `naturalKey` | `string` | Domain-level key that can identify the policy independently of its display name. |
| `commandPattern` | `string` | Pattern describing the command or operation matched by the policy. Interpretation is delegated to the policy engine. |
| `toolName` | `ToolType` | Tool governed by the policy, imported from the shared tool types. |
| `approvalLevel` | `ApprovalLevel` | Current decision for matching operations. |

A policy carries both `id` and `naturalKey` because presentation and persistence concerns may need different identity semantics. Callback consumers should use `id`, as required by the panel contract; they should not substitute `name`, `naturalKey`, or `commandPattern` for the callback identifier.

## Permission Category

`PermissionCategory` is the data contract for a grouped set of policies.

| Field | Type | Description |
| --- | --- | --- |
| `id` | `string` | Stable category identifier used by category-level callbacks. |
| `name` | `string` | Display name for the category. |
| `icon` | `ReactNode` or omitted | Optional leading icon. The panel may fall back to a shield when no icon is supplied. |
| `policies` | `PermissionPolicy[]` | Policies belonging to the category. |

The interface is pure data. Expansion state and bulk-selection display state are explicitly owned by the panel rather than stored in each category. This keeps server or host data separate from transient presentation state.

## Policy Configuration Panel Props

`PolicyConfigurationPanelProps` defines the integration boundary for a panel that displays and edits permission categories.

### Required Inputs

| Field | Type | Description |
| --- | --- | --- |
| `categories` | `PermissionCategory[]` | Categories and policies to render. |
| `editMode` | `boolean` | Indicates whether the panel should expose editing behavior. |
| `onPolicyPermissionChange` | `(categoryId: string, policyId: string, level: ApprovalLevel) => void` | Receives a single-policy approval change. The policy identifier must be the policy's `id`. |
| `onCategoryPermissionChange` | `(categoryId: string, level: ApprovalLevel) => void` | Receives a bulk change applying one approval level to every policy in a category. |

### Optional Inputs

| Field | Type | Default Or Behavior |
| --- | --- | --- |
| `loading` | `boolean` | When true, categories are drawn collapsed; names and configuration counts use loading placeholders when the host has not supplied the corresponding data. |
| `skeletonCount` | `number` | Number of collapsed category rows to draw when loading without categories. Defaults to the panel's `POLICY_CONFIGURATION_PANEL_SKELETON_CATEGORIES` value. |
| `className` | `string` | Additional styling hook for the panel container. |

The loading contract supports both partially known and completely unknown data. A host can pass real category names while policy details are still loading, or pass no categories and request a predictable number of skeleton rows.

## Interaction Flow

The panel emits intent; it does not prescribe how the host persists or distributes that intent.

```mermaid
sequenceDiagram
    participant Host as Host State
    participant Panel as Policy Panel
    participant User as Operator
    User->>Panel: Select approval level
    alt Single policy change
        Panel->>Host: onPolicyPermissionChange(categoryId, policyId, level)
        Host->>Host: Update one PermissionPolicy
    else Category change
        Panel->>Host: onCategoryPermissionChange(categoryId, level)
        Host->>Host: Update every policy in the category
    end
    Host-->>Panel: Render updated categories
```

### Single-Policy Change

1. The operator changes one policy's approval level.
2. The panel calls `onPolicyPermissionChange` with the category ID, policy ID, and selected `ApprovalLevel`.
3. The host resolves the policy by `policyId` within the category identified by `categoryId`.
4. The host updates local state, persists the change, or dispatches it to another state boundary.
5. Updated `categories` are passed back to the panel.

### Category-Level Change

1. The operator selects a category-wide approval level.
2. The panel calls `onCategoryPermissionChange` with the category ID and selected level.
3. The host applies that level to every policy in the matching category.
4. The host persists or otherwise distributes the bulk update.
5. Updated category data is rendered by the panel.

The callbacks return `void`; asynchronous persistence and error reporting therefore belong to the host integration. A host that performs asynchronous work should manage pending, success, and failure state outside these type definitions.

## Loading And Presentation Flow

```mermaid
flowchart TD
    Start["Panel Receives Props"] --> Loading{{"Loading?"}}
    Loading -->|"No"| RenderData["Render Categories And Policies"]
    Loading -->|"Yes"| HasCategories{{"Categories Available?"}}
    HasCategories -->|"Yes"| RenderPartial["Render Collapsed Categories With Available Data"]
    HasCategories -->|"No"| Skeleton["Render skeletonCount Collapsed Rows"]
    RenderData --> Edit{{"editMode?"}}
    RenderPartial --> ReadOnly["Keep Editing Presentation Suppressed Or Limited"]
    Skeleton --> ReadOnly
    Edit -->|"Yes"| Editable["Expose Policy And Category Changes"]
    Edit -->|"No"| ReadOnly
```

The type contract documents loading behavior but does not force a particular visual implementation. In particular, it does not define a loading library, an error state, a persistence status, or a policy evaluation result.

## Data And Event Relationships

```mermaid
classDiagram
    class PermissionCategory {
        +string id
        +string name
        +ReactNode icon
        +PermissionPolicy[] policies
    }
    class PermissionPolicy {
        +string id
        +string name
        +string naturalKey
        +string commandPattern
        +ToolType toolName
        +ApprovalLevel approvalLevel
    }
    class PolicyConfigurationPanelProps {
        +PermissionCategory[] categories
        +boolean editMode
        +onPolicyPermissionChange()
        +onCategoryPermissionChange()
        +boolean loading
        +number skeletonCount
        +string className
    }
    class ApprovalLevel {
        <<string union>>
        ALLOW
        ASK_USER
        ASK_TECHNICIAN
        DENY
    }
    PermissionCategory "1" o-- "many" PermissionPolicy : groups
    PermissionPolicy --> ApprovalLevel : uses
    PolicyConfigurationPanelProps "1" o-- "many" PermissionCategory : renders
    PolicyConfigurationPanelProps ..> ApprovalLevel : emits
```

## Integration Guidance

### Rendering A Read-Only View

Pass the current categories and set `editMode` to false. The host can omit the callbacks only at the type-system level if it wraps or adapts the panel; the declared props still require both callbacks, so normal integrations should provide safe no-op or read-only-aware handlers as required by the panel implementation.

### Rendering An Editable View

Pass stable category and policy identifiers. Update the input data after each callback so the panel remains controlled by the host's current policy state.

```typescript
const handlePolicyChange = (
  categoryId: string,
  policyId: string,
  level: ApprovalLevel,
) => {
  updatePolicy({ categoryId, policyId, approvalLevel: level });
};

const handleCategoryChange = (categoryId: string, level: ApprovalLevel) => {
  updatePoliciesInCategory({ categoryId, approvalLevel: level });
};
```

The example shows callback shape only. The update functions are application-specific and are not exported by Permissions Types.

### Handling Loading

Use `loading: true` while the policy source is being read. If no categories are available yet, set `skeletonCount` to the number of category rows that best represents the expected layout. Once data is available, pass the categories and set `loading` to false.

### Preserving Identity

- Use `PermissionCategory.id` for category-level updates.
- Use `PermissionPolicy.id` for policy-level updates.
- Treat `naturalKey` as domain data, not as a replacement callback identifier.
- Keep `commandPattern` opaque to presentation code unless the policy engine defines a display format.

## Validation And Safety Considerations

Permissions Types is a compile-time contract, not an authorization boundary. Runtime enforcement must occur in the service or execution layer that evaluates commands.

Consumers should:

- Validate that identifiers refer to entities in the active tenant or organization.
- Enforce authorization on both single-policy and bulk updates.
- Treat `DENY` and approval-required states according to the backend policy engine, not only the UI.
- Avoid defaulting unknown or malformed approval values to `ALLOW`.
- Confirm that bulk updates are scoped to the requested `categoryId`.
- Keep policy updates auditable when permission changes affect command execution.

## Testing Considerations

Tests around a panel using this module should cover:

- Rendering all four approval levels.
- Calling the single-policy callback with the category ID and the policy's `id`.
- Calling the category callback once with the selected category ID and level.
- Ensuring a category-level change does not accidentally target another category.
- Rendering collapsed loading rows when `loading` is true.
- Respecting a custom `skeletonCount` when categories are absent.
- Falling back to the shield icon when a category has no `icon`.
- Keeping presentation state out of the supplied `PermissionCategory` data.

## Boundaries And Non-Goals

The module does not define:

- A backend API or persistence format.
- Command-pattern syntax or matching semantics.
- The complete `ToolType` vocabulary.
- User, technician, tenant, or organization authorization rules.
- Panel expansion state or bulk-selection state.
- Error, retry, optimistic-update, or transaction behavior.
- Visual styling beyond the optional `className` hook.

These boundaries allow the same contracts to be used by different panel implementations and policy data sources without coupling the types to a particular transport or state-management library.

## Summary

Permissions Types provides the small, shared vocabulary needed to represent permission policies and connect them to a policy configuration panel. `PermissionPolicy` describes individual rules, `PermissionCategory` groups those rules, `ApprovalLevel` constrains decisions, and `PolicyConfigurationPanelProps` defines controlled editing and loading behavior. Runtime security and persistence remain outside the module and must be implemented by the consuming application and its backend.

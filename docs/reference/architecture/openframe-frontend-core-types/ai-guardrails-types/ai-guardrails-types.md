# Ai Guardrails Types

The Ai Guardrails Types module defines the shared TypeScript view models and request shapes used by the AI guardrails settings experience. It gives the UI a stable vocabulary for policy templates, normalized policy rules, custom approval overrides, and custom-policy creation.

The module is intentionally type-focused. It does not fetch data, normalize API responses, persist policies, or enforce guardrails at runtime. Those responsibilities belong to the surrounding guardrails policy and organization-guardrails hooks and components.

## Module Location

The definitions are implemented in [`guardrails.types.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/ai-settings/components/guardrails/guardrails.types.ts).

The module is part of the `openframe-frontend-core-types` area represented in the module tree by `ai-guardrails-types`. Its four exported interfaces are:

- `PolicyTemplateSummary`
- `PolicyRule`
- `PolicyTemplateDetail`
- `CustomPolicyRequest`

It also exports constants for identifying custom policies and the custom-policy creation option.

## Responsibilities

Ai Guardrails Types provides the contracts needed to:

1. Display a compact list of available policy templates.
2. Represent the complete rules associated with a selected policy.
3. Represent per-rule approval-level overrides for custom policies.
4. Identify a custom policy before it has a persisted backend identifier.
5. Carry a custom-policy update or creation request to the policy integration layer.
6. Normalize organization guardrail rules and tenant guardrail policy rules to the same `PolicyRule` shape.

The module does not define the `ApprovalLevel` union itself. That type is imported from `@flamingo-stack/openframe-frontend-core`, so approval semantics remain centralized in the shared frontend library.

## Architecture Overview

The module sits between guardrail data integrations and presentation logic. Policy hooks or API adapters supply data shaped by these contracts, while settings components consume the same shapes to render pickers, rule editors, and approval controls.

```mermaid
flowchart LR
    Backend["Guardrail Policy Data"] --> Integrations["Guardrail Hooks and Adapters"]
    Integrations --> Types["Ai Guardrails Types"]
    Types --> Picker["Policy Template Picker"]
    Types --> Editor["Rules and Overrides Editor"]
    Types --> Request["Custom Policy Request"]
    Request --> Integrations
    Core["Shared Frontend Core"] --> Types
```

### Boundary With Shared Types

`ApprovalLevel` is the only external type dependency visible in this module. Every approval value in `PolicyRule`, `PolicyTemplateDetail`, and `CustomPolicyRequest` uses that shared type rather than introducing a local duplicate.

```mermaid
flowchart TD
    SharedCore["openframe-frontend-core"] --> ApprovalLevel["ApprovalLevel"]
    ApprovalLevel --> PolicyRule["PolicyRule.approvalLevel"]
    ApprovalLevel --> Overrides["PolicyTemplateDetail.customOverrides"]
    ApprovalLevel --> RequestOverrides["CustomPolicyRequest.overrides"]
```

## Constants

### `CUSTOM_POLICY_TYPE`

```typescript
export const CUSTOM_POLICY_TYPE = 'CUSTOM' as const;
```

`CUSTOM_POLICY_TYPE` is the canonical literal used to identify a custom policy. The `as const` assertion preserves the literal type `'CUSTOM'` instead of widening it to `string`.

### `CUSTOM_CREATION_TEMPLATE_ID`

```typescript
export const CUSTOM_CREATION_TEMPLATE_ID = 'CUSTOM_CREATION' as const;
```

`CUSTOM_CREATION_TEMPLATE_ID` identifies the custom option while a new custom policy has not received a backend ID. It is a UI selection value, not a persisted policy identifier.

### `CUSTOM_POLICY_DESCRIPTION`

`CUSTOM_POLICY_DESCRIPTION` supplies the picker copy for the custom option. Custom policies do not carry a backend description in the model, so the settings UI can use this constant when presenting the option.

## Core Data Models

### `PolicyTemplateSummary`

`PolicyTemplateSummary` is the compact representation used when listing or selecting policies.

| Property | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Persisted policy or template identifier. |
| `displayName` | `string` | Human-readable name shown in the settings UI. |
| `description` | `string \| undefined` | Optional descriptive text. |
| `type` | `'TEMPLATE' \| 'CUSTOM' \| string` | Policy classification. The open string alternative allows additional backend values. |
| `isActive` | `boolean` | Whether the summarized policy is active. |
| `customOverridesCount` | `number` | Number of custom approval overrides associated with the policy. |

The summary deliberately excludes the full rule list and override map. This keeps list and picker state smaller than the detail representation.

### `PolicyRule`

`PolicyRule` is the normalized rule view model shared by tenant policy data and organization guardrail data. It describes both the target operation and the approval behavior applied to it.

| Property | Type | Meaning |
| --- | --- | --- |
| `tool` | `string` | Tool implementation or tool family associated with the rule. |
| `function` | `string` | Function exposed by the tool. |
| `policyGroup` | `string` | Higher-level policy grouping. |
| `category` | `string` | Functional category governed by the rule. |
| `operation` | `string` | Operation represented by the rule. |
| `commandPattern` | `string` | Pattern describing the command or invocation matched by the rule. |
| `approvalLevel` | `ApprovalLevel` | Required approval behavior from the shared frontend contract. |
| `naturalKey` | `string` | Stable key used to identify the rule when applying or displaying overrides. |

The `naturalKey` is especially important for custom policies: `CustomPolicyRequest.overrides` uses rule keys as its record keys rather than embedding complete `PolicyRule` objects in the request.

### `PolicyTemplateDetail`

`PolicyTemplateDetail` is the full model for an active or selected policy.

| Property | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Persisted policy identifier. |
| `displayName` | `string` | Human-readable policy name. |
| `type` | `'TEMPLATE' \| 'CUSTOM' \| string` | Policy classification. |
| `sourceTemplate` | `string \| undefined` | For custom policies, the template identifier from which overrides are based. |
| `rules` | `PolicyRule[]` | Complete normalized rule set. |
| `customOverrides` | `Record<string, ApprovalLevel>` | Approval-level overrides keyed by a rule’s natural key. |
| `active` | `boolean` | Whether this detailed policy is currently active. |

A detail object can therefore be rendered without separately joining rules and overrides: the rule list supplies the available operations, and `customOverrides` supplies deviations from the underlying template.

### `CustomPolicyRequest`

`CustomPolicyRequest` is the request payload for creating or applying a custom policy configuration.

| Property | Type | Meaning |
| --- | --- | --- |
| `templateId` | `string` | Base template identifier for the custom policy. |
| `overrides` | `Record<string, ApprovalLevel>` | Approval levels keyed by normalized rule key. |

The request contains only the base template and changed approval values. It does not duplicate the complete rule metadata, which keeps the write contract focused on customization.

## Relationships Between Models

The models form a summary-to-detail-to-request progression:

```mermaid
flowchart TD
    Summary["PolicyTemplateSummary"] --> Detail["PolicyTemplateDetail"]
    Detail --> Rules["PolicyRule[]"]
    Detail --> ExistingOverrides["customOverrides"]
    Rules --> NaturalKey["naturalKey"]
    NaturalKey --> RequestOverrides["CustomPolicyRequest.overrides"]
    Detail --> Source["sourceTemplate"]
    Source --> Request["CustomPolicyRequest"]
    RequestOverrides --> Request
```

The important invariant is that override keys and rule `naturalKey` values must refer to the same rule identity scheme. If an integration changes the natural-key format, it must update both the normalized rule data and the override map handling together.

## Data Flow

A typical settings flow uses the types as follows:

```mermaid
sequenceDiagram
    participant Hook as Guardrail Hook
    participant Model as Ai Guardrails Types
    participant Picker as Policy Picker
    participant Editor as Policy Editor
    participant Api as Policy API
    Hook->>Model: Produce PolicyTemplateSummary values
    Model->>Picker: Render available templates
    Picker->>Hook: Select policy identifier
    Hook->>Model: Produce PolicyTemplateDetail
    Model->>Editor: Render rules and current overrides
    Editor->>Model: Build CustomPolicyRequest
    Model->>Api: Submit templateId and overrides
    Api-->>Hook: Return updated policy data
```

The module itself is passive in this flow. It supplies compile-time contracts that help each boundary agree on field names and value types.

## Custom Policy Processing

Custom policy handling has two distinct identifiers:

1. `CUSTOM_CREATION_TEMPLATE_ID` is a temporary picker value used before persistence.
2. `CustomPolicyRequest.templateId` is the actual base template identifier sent to the integration layer.

The expected conceptual process is:

```mermaid
flowchart TD
    Start["Open Policy Picker"] --> Choose["Choose Custom"]
    Choose --> Temporary["Use CUSTOM_CREATION"]
    Temporary --> SelectBase["Select Base Template"]
    SelectBase --> LoadRules["Load PolicyRule values"]
    LoadRules --> Edit["Edit Approval Levels"]
    Edit --> KeyOverrides["Key overrides by naturalKey"]
    KeyOverrides --> Build["Build CustomPolicyRequest"]
    Build --> Persist["Persist Custom Policy"]
    Persist --> Stored["Receive Persisted Policy ID"]
```

The type definitions do not enforce that every override key exists in `rules`, nor do they validate approval transitions. Those checks, if required, must be implemented by the editor or API layer.

## Integration With Adjacent Guardrails Modules

The module tree identifies three closely related areas:

- The guardrails policy integration uses GraphQL policy summaries and details.
- The organization guardrails integration normalizes organization rules to `PolicyRule`.
- The guardrails editor consumes an editor-options contract to manage user edits.

Ai Guardrails Types is the shared model layer between those areas. The relationship can be summarized without duplicating their implementation details:

```mermaid
flowchart LR
    PolicyIntegration["Guardrail Policy Integration"] --> Summary["PolicyTemplateSummary"]
    PolicyIntegration --> Detail["PolicyTemplateDetail"]
    OrganizationIntegration["Organization Guardrails Integration"] --> Rule["PolicyRule"]
    Rule --> Editor["Guardrails Editor"]
    Detail --> Editor
    Editor --> CustomRequest["CustomPolicyRequest"]
```

The adjacent modules are not linked here because their documentation files were not provided or generated in this run. Refer to their source modules when tracing concrete query, mutation, or editor behavior.

## Type Design Notes

### Literal Types With Extensibility

The `type` fields accept known values such as `'TEMPLATE'` and `'CUSTOM'`, but also include `string`. This documents currently recognized classifications while allowing the backend to introduce additional values without making the view model structurally incompatible.

### Summary And Detail Are Deliberately Separate

`PolicyTemplateSummary` is optimized for selection lists. `PolicyTemplateDetail` carries rules and overrides needed for editing or inspection. Consumers should avoid assuming that a summary includes detail fields.

### Overrides Are Sparse

Both `PolicyTemplateDetail.customOverrides` and `CustomPolicyRequest.overrides` are records rather than arrays. This expresses that overrides are keyed by rule identity and that only customized approval levels need to be represented.

### Approval Semantics Are Shared

Using `ApprovalLevel` from the shared frontend package prevents the guardrails settings area from defining a competing set of approval values. Changes to that shared type may affect all three approval-bearing fields in this module.

## Usage Example

The following example illustrates how a consumer can construct a request after editing a detailed policy. It is illustrative only; the actual persistence function belongs to the surrounding integration layer.

```typescript
import type {
  CustomPolicyRequest,
  PolicyTemplateDetail,
} from './guardrails.types';

function createCustomPolicyRequest(
  policy: PolicyTemplateDetail,
): CustomPolicyRequest {
  return {
    templateId: policy.sourceTemplate ?? policy.id,
    overrides: policy.customOverrides,
  };
}
```

A consumer rendering rules should use each rule’s `naturalKey` when reading or writing an override:

```typescript
function approvalForRule(
  ruleNaturalKey: string,
  policy: PolicyTemplateDetail,
) {
  return policy.customOverrides[ruleNaturalKey];
}
```

## Validation And Error Boundaries

The interfaces describe shape, not runtime validity. Integration and UI code should consider the following checks:

- Confirm that `templateId` refers to a selectable base template before submitting a custom request.
- Confirm that override keys correspond to known `PolicyRule.naturalKey` values when the backend requires strict matching.
- Handle missing optional `description` and `sourceTemplate` values.
- Treat unknown `type` values as forward-compatible data rather than assuming only two classifications exist.
- Preserve the shared `ApprovalLevel` values when mapping GraphQL or form data into these models.
- Distinguish the temporary `CUSTOM_CREATION_TEMPLATE_ID` from a persisted policy `id`.

## Source Of Truth

For the authoritative definitions, comments, and imports, see [`guardrails.types.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/ai-settings/components/guardrails/guardrails.types.ts).

# Ai Guardrails Policies Types

The Ai Guardrails Policies Types module defines the GraphQL response contracts used by the tenant-scoped guardrails policy data layer. It contains the summary and detail shapes returned by the `guardrailPolicies` and `guardrailPolicy` queries in `use-guardrails-policies.ts`.

The module is deliberately small: it does not fetch data, manage React Query state, transform rules, or render UI. Instead, its two interfaces form the boundary between the GraphQL API response and the policy-template query functions that produce the application-facing `PolicyTemplateSummary` and `PolicyTemplateDetail` view models.

## Module Location

The types are declared in:

```text
apps/web/src/app/(app)/settings/ai-settings/components/guardrails/use-guardrails-policies.ts
```

The surrounding hook also owns the GraphQL documents, query keys, response mapping, prefetching, activation mutation, and custom-policy mutation. Keeping the response contracts next to that data layer makes the expected API payload explicit at the point where it is consumed.

## Responsibilities

Ai Guardrails Policies Types provides two internal GraphQL response contracts:

| Type | Query role | Main consumer | Output model |
| --- | --- | --- | --- |
| `GuardrailPolicySummaryGql` | Represents each item returned by `GuardrailPolicies` | `useGuardrailsTemplates` | `PolicyTemplateSummary` |
| `GuardrailPolicyDetailGql` | Represents the object returned by `GuardrailPolicy($id)` | `guardrailsTemplateQuery` | `PolicyTemplateDetail` |

The contracts cover:

- Stable policy identity through the raw `policyId`.
- Human-readable names and optional descriptions.
- Policy classification through the shared policy `type` values.
- Activation state through `isActive`.
- Rule definitions and custom approval overrides for detailed views.
- The relationship between a custom policy and its source template.
- The number of custom overrides for list views.

## Architecture Overview

The module sits between the GraphQL transport and the guardrails editor or picker. The response interfaces describe only the wire-facing shapes. The query layer then normalizes nullable values, converts rules, and builds lookup-friendly override maps.

```mermaid
flowchart LR
    GraphQLApi["AI Agent GraphQL API"] --> ResponseTypes["Guardrail Policy GraphQL Types"]
    ResponseTypes --> SummaryMapper["Summary Mapping"]
    ResponseTypes --> DetailMapper["Detail Mapping"]
    SummaryMapper --> TemplateList["Policy Template Picker"]
    DetailMapper --> TemplateEditor["Policy Template Editor"]
    DetailMapper --> RuleMapper["Policy Rule Conversion"]
    RuleMapper --> TemplateEditor
    TemplateEditor --> PolicyMutations["Activation and Custom Policy Mutations"]
    PolicyMutations --> GraphQLApi
```

## Type Contracts

### Guardrail Policy Summary GraphQL

`GuardrailPolicySummaryGql` describes one item from the `guardrailPolicies` list query:

```typescript
interface GuardrailPolicySummaryGql {
  policyId: string;
  displayName: string | null;
  description: string | null;
  type: PolicyTemplateSummary['type'];
  isActive: boolean;
  customOverridesCount: number;
}
```

#### Fields

| Field | Type | Meaning | Mapping behavior |
| --- | --- | --- | --- |
| `policyId` | `string` | Raw policy identifier supplied by the API | Becomes the view-model `id` and the React Query detail key input |
| `displayName` | `string \| null` | Optional label shown to users | Null is normalized to an empty string |
| `description` | `string \| null` | Optional explanation of the policy | Null is omitted from the summary view model as `undefined` |
| `type` | `PolicyTemplateSummary['type']` | Policy classification, including the custom-policy classification | Passed through to the summary model |
| `isActive` | `boolean` | Whether the tenant currently has this template activated | Used to calculate the active template identifier |
| `customOverridesCount` | `number` | Number of custom rule overrides associated with the policy | Passed through for list and status presentation |

The summary contract intentionally excludes rule bodies. The list screen can identify and sort templates without loading every rule. This keeps the initial query compact and allows the detail query to load rules only for the selected template.

### Guardrail Policy Detail GraphQL

`GuardrailPolicyDetailGql` describes one item from the `guardrailPolicy` query:

```typescript
interface GuardrailPolicyDetailGql {
  policyId: string;
  displayName: string | null;
  type: PolicyTemplateDetail['type'];
  isActive: boolean;
  sourceTemplate: string | null;
  rules: GuardrailRuleGql[];
  customOverrides: { naturalKey: string; approvalLevel: ApprovalLevel }[];
}
```

#### Fields

| Field | Type | Meaning | Mapping behavior |
| --- | --- | --- | --- |
| `policyId` | `string` | Raw identifier of the policy returned by GraphQL | Becomes the detail model `id` |
| `displayName` | `string \| null` | Optional policy label | Null is normalized to an empty string |
| `type` | `PolicyTemplateDetail['type']` | Policy classification | Passed through to the detail model |
| `isActive` | `boolean` | Whether this policy is active for the tenant | Becomes the detail model `active` field |
| `sourceTemplate` | `string \| null` | Raw identifier of the stock template from which a custom policy derives | Null is normalized to `undefined` |
| `rules` | `GuardrailRuleGql[]` | Rule definitions selected by `GUARDRAIL_RULE_FIELDS` | Each rule is converted with `toPolicyRule` |
| `customOverrides` | Array of `{ naturalKey, approvalLevel }` | Per-rule approval changes for the policy | Converted into a natural-keyed object map |

The detail contract does not include a description because the detail query does not request one. This is an intentional distinction from the summary response rather than a missing field in the type.

## Query Shape And Mapping

The two contracts correspond directly to the two read operations in the data layer.

```mermaid
flowchart TD
    ListQuery["GuardrailPolicies query"] --> SummaryPayload["GuardrailPolicySummaryGql[]"]
    SummaryPayload --> SummaryMap["Map to PolicyTemplateSummary[]"]
    SummaryMap --> SortTemplates["Place custom policy last"]
    SortTemplates --> ActiveSelection["Find active template"]
    DetailQuery["GuardrailPolicy query"] --> DetailPayload["GuardrailPolicyDetailGql"]
    DetailPayload --> RuleConversion["Convert GuardrailRuleGql items"]
    DetailPayload --> OverrideConversion["Convert override array to map"]
    RuleConversion --> DetailMap["Build PolicyTemplateDetail"]
    OverrideConversion --> DetailMap
```

### Summary Mapping

`useGuardrailsTemplates` posts the `GuardrailPolicies` document to `/chat/graphql` and extracts `guardrailPolicies`. Each response object is mapped as follows:

1. `policyId` becomes `id`.
2. A null `displayName` becomes `''`.
3. A null `description` is omitted as `undefined`.
4. `type`, `isActive`, and `customOverridesCount` are preserved.
5. Custom policies are sorted after stock templates.
6. The first active template supplies `activeTemplateId`.
7. The first custom template supplies `customTemplate`.

The type therefore supports both display concerns and selection state without requiring the list view to know the GraphQL field names.

### Detail Mapping

`guardrailsTemplateQuery` requests one policy by identifier and maps the response into a detail view model:

1. `policyId` becomes `id`.
2. A null `displayName` becomes `''`.
3. A null `sourceTemplate` becomes `undefined`.
4. Every item in `rules` passes through `toPolicyRule`.
5. The `customOverrides` array becomes an object keyed by `naturalKey`.
6. `isActive` is renamed to `active`.
7. A missing policy causes a `Policy template not found` error.

The conversion from an array to an object makes rule-level lookup efficient for an editor that already knows a rule's natural key.

## Relationship To Adjacent Contracts

The interfaces depend on contracts owned by the guardrails data layer and shared frontend package:

- `PolicyTemplateSummary` supplies the summary `type` union and receives the normalized summary object.
- `PolicyTemplateDetail` supplies the detail `type` union and receives the normalized detail object.
- `GuardrailRuleGql` describes the rule entries selected by the detail query.
- `ApprovalLevel` constrains the approval value attached to each custom override.
- `CustomPolicyRequest` is used by the save mutation and is separate from the read response contracts.
- `CUSTOM_POLICY_TYPE` identifies the custom policy when templates are sorted and selected.

The response types do not duplicate rule fields or approval-level definitions. They refer to the shared contracts so that the GraphQL data layer and the editor agree on the same domain vocabulary.

## Identity And Scope

The data layer uses `policyId` as the application-facing identity. This distinction matters because the comments in the source identify two possible identifiers:

- The raw `policyId` is used by the view model and compared with `OrganizationGuardrails.sourceTemplate`.
- A Relay-style `GuardrailPolicy.id` may exist at the API level, but it is not the identifier represented by these interfaces or used by the view model.

The current queries are tenant-scoped. The source notes that a future per-organization scope can extend the hooks and their query keys without changing the editor or panel components. The types are therefore a stable boundary for the current tenant-level policy responses while leaving room for a broader scope.

## Runtime Data Flow

```mermaid
sequenceDiagram
    participant Picker as Template Picker
    participant Query as React Query
    participant API as GraphQL API
    participant Types as Policy Types
    participant Editor as Policy Editor

    Picker->>Query: Request template summaries
    Query->>API: POST GuardrailPolicies
    API-->>Types: Summary response fields
    Types-->>Query: GuardrailPolicySummaryGql items
    Query-->>Picker: PolicyTemplateSummary list
    Picker->>Query: Select policy identifier
    Query->>API: POST GuardrailPolicy with id
    API-->>Types: Detail response fields
    Types-->>Query: GuardrailPolicyDetailGql object
    Query-->>Editor: PolicyTemplateDetail with mapped rules and overrides
```

## Caching And Query Keys

Although the types themselves are passive interfaces, their fields are consumed by a React Query layer with two cache levels:

| Cache key | Data represented | Relevant type |
| --- | --- | --- |
| `['guardrails-policies', 'templates']` | All available policy summaries | `GuardrailPolicySummaryGql` at the transport boundary |
| `['guardrails-policies', 'template', id]` | One policy and its rules | `GuardrailPolicyDetailGql` at the transport boundary |

The detail query uses `keepPreviousData` while switching templates. Consequently, the previous `PolicyTemplateDetail` remains visible until the new `GuardrailPolicyDetailGql` response has been mapped. Prefetching uses the same detail query shape so that a picker can warm the cache for all available template identifiers.

## Mutation Effects On These Contracts

Activation and custom-policy saves do not return policy objects. They return GraphQL user errors, after which the data layer invalidates both guardrail policy caches and organization guardrail caches.

```mermaid
flowchart TD
    Activate["Activate policy template"] --> InvalidatePolicies["Invalidate policy template queries"]
    SaveCustom["Save custom policy"] --> InvalidatePolicies
    InvalidatePolicies --> InvalidateOrganizations["Invalidate organization guardrail queries"]
    InvalidateOrganizations --> Refetch["Refetch summary and detail contracts"]
    Refetch --> UpdatedUI["Refresh active policy and effective guardrails"]
```

This invalidation behavior is important for consumers of the types: a successful mutation can change `isActive`, `customOverridesCount`, `sourceTemplate`, `rules`, or `customOverrides` on subsequent reads. The interfaces remain read contracts, while React Query controls when those contracts are refreshed.

## Error And Nullability Semantics

The contracts distinguish nullable API fields from required operational fields:

- `displayName`, `description`, and `sourceTemplate` may be null in GraphQL.
- `policyId`, `type`, `isActive`, `rules`, and `customOverrides` are required for the corresponding response shape.
- A null detail object is treated as a missing policy and becomes a query error.
- GraphQL user errors from mutations are handled by `throwOnErrors`, not represented in these two interfaces.
- The UI-facing models receive normalized strings and optional properties rather than GraphQL nulls.

This boundary keeps null handling in one place and prevents downstream components from repeatedly checking the same API-specific nullable fields.

## Usage Guidance

When extending the policy API, update the relevant contract and its mapping together:

1. Add a field to the GraphQL selection set.
2. Add the field to `GuardrailPolicySummaryGql` or `GuardrailPolicyDetailGql`.
3. Decide whether the field remains nullable at the view-model boundary.
4. Map or normalize it in `useGuardrailsTemplates` or `guardrailsTemplateQuery`.
5. Update the corresponding UI-facing type if the editor or picker needs it.
6. Consider cache invalidation if the field changes after activation or custom-policy saves.

Avoid using `GuardrailPolicyDetailGql` for list rendering when the summary contract is sufficient. Conversely, avoid assuming that a summary item contains rules or custom override values; those fields are available only from the detail contract.

## Design Summary

Ai Guardrails Policies Types provides a narrow, typed API boundary for policy-template reads:

- The summary contract supports fast template discovery and active-policy selection.
- The detail contract supports rule editing and natural-keyed override lookup.
- Shared type references prevent drift in policy classifications, rules, and approval levels.
- Nullable GraphQL fields are normalized by the query layer before they reach UI consumers.
- Raw `policyId` identity is preserved consistently across views and organization inheritance checks.
- The contracts remain independent of React Query, mutation behavior, and presentation components, making them straightforward to evolve with the GraphQL schema.

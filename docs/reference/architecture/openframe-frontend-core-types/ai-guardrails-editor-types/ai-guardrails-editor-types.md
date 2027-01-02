# Ai Guardrails Editor Types

The Ai Guardrails Editor Types module documents the type contract and state-management behavior behind the `useGuardrailsEditor` hook. The hook coordinates read-only policy data, an edit-session draft, template selection, per-rule and per-category approval changes, and persistence of either stock-template activation or custom-policy overrides.

The module contains one exported input contract, `UseGuardrailsEditorArgs`, and one inferred result contract, `GuardrailsEditor`. Its implementation is in [use-guardrails-editor.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/ai-settings/components/guardrails/use-guardrails-editor.ts).

## Purpose and Responsibilities

Ai Guardrails Editor Types provides the boundary between the guardrails settings UI and the policy hooks that communicate with the GraphQL API. It is responsible for:

- Accepting the host page's edit-mode state through `UseGuardrailsEditorArgs`.
- Representing an edit session as one of three draft variants: a selected stock template, an existing custom policy, or a new custom policy based on a stock template.
- Keeping server state in React Query while keeping only user changes in the local draft.
- Presenting policy rules as groups and categories suitable for editor controls.
- Removing draft entries that return to the server baseline, so custom saves contain only real overrides.
- Prefetching template details while editing so template switching is responsive.
- Preventing edits while a newly selected template's previous detail data is still displayed.
- Persisting changes through activation or custom-policy mutations and returning whether the host may leave edit mode.

This module does not define the backend GraphQL schema. The policy query and mutation hooks provide that integration; this module consumes their normalized template and rule data.

## Module Position

The module is an application-local type surface under the AI settings guardrails feature. It consumes shared approval-level types from `@flamingo-stack/openframe-frontend-core` and local guardrails policy hooks and rule-edit helpers.

```mermaid
flowchart LR
    HostPage["AI Settings Host Page"] -->|"isEditMode"| EditorHook["useGuardrailsEditor"]
    EditorHook -->|"template summaries and details"| PolicyQueries["Guardrails Policy Hooks"]
    PolicyQueries -->|"GraphQL requests"| ChatGraphql["/chat/graphql"]
    EditorHook --> RuleHelpers["Rule Edit Helpers"]
    RuleHelpers --> GroupBuilder["Policy Group Builder"]
    EditorHook -->|"editor result"| GuardrailsUi["Guardrails Editor UI"]
    EditorHook -->|"activate or save overrides"| PolicyMutations["Policy Mutations"]
```

## Public Type Contract

### `UseGuardrailsEditorArgs`

`UseGuardrailsEditorArgs` is the hook input:

```typescript
interface UseGuardrailsEditorArgs {
  isEditMode: boolean;
}
```

`isEditMode` is the edit-session driver. When it changes from `false` to `true`, the hook seeds a draft after a usable default template is available. When it changes from `true` to `false`, the hook discards the draft during render. Discarding synchronously avoids rendering the read-only view with abandoned edits for one frame.

### `GuardrailsDraft`

`GuardrailsDraft` is an internal discriminated union. Its `kind` field determines the meaning of the remaining fields:

| Kind | Meaning | Save behavior |
| --- | --- | --- |
| `template` | A stock template is selected for activation. | Activates the selected template if it is not already active. Rule controls remain unavailable. |
| `existing-custom` | The tenant's saved custom policy is selected. | Saves only changed overrides, merged with existing custom overrides. With no edits, activation may still occur if the custom policy was merely re-selected. |
| `new-custom` | A new custom policy is being drafted from a stock template. | Saves the selected base template ID and the draft's sparse override map. |

Every editable draft stores `edits: Map<string, ApprovalLevel>`. The map is keyed by each rule's `naturalKey`, which is the stable identity used for UI edits and API override payloads.

### Inferred `GuardrailsEditor` Result

The hook exports `GuardrailsEditor` as `ReturnType<typeof useGuardrailsEditor>`. The result has four groups of responsibilities:

| Result area | Members | Role |
| --- | --- | --- |
| Server state | `hasTemplates`, `activePresetLabel`, `policyGroups`, `isLoading`, `loadError`, `refetch` | Drives initial loading, errors, the active preset label, and grouped rules. |
| Detail state | `isDetailLoading`, `isTemplateSwitching` | Indicates whether detail data is loading or still represented by placeholder data. |
| Edit selection | `templateOptions`, `selectedTemplateId`, `canEditRules` | Drives template controls and prevents edits against a stale baseline. |
| Commands | `selectTemplate`, `createCustomPolicyFrom`, `setPolicyPermission`, `applyCategoryPermission`, `save` | Performs selection, editing, bulk editing, and persistence. |
| Mutation state | `isSaving` | Combines stock-template activation and custom-policy save pending states. |

The exact result shape is inferred by TypeScript rather than declared manually, so changes to the hook return object are automatically reflected in consumers.

## State Model

The hook has two state layers:

1. **Server state**, supplied by React Query through the policy hooks.
2. **Draft state**, held locally and containing only changes made in the current edit session.

The draft is intentionally not a snapshot of the full server response. Cancelling is implemented by dropping the draft, while React Query remains the source of truth for server data.

```mermaid
stateDiagram-v2
    [*] --> ReadOnly
    ReadOnly --> StockDraft: "enter edit mode with stock default"
    ReadOnly --> ExistingCustomDraft: "enter edit mode with custom default"
    StockDraft --> StockDraft: "select stock template"
    StockDraft --> ExistingCustomDraft: "select saved custom policy"
    StockDraft --> NewCustomDraft: "create custom from base template"
    ExistingCustomDraft --> ExistingCustomDraft: "edit rule or category"
    ExistingCustomDraft --> StockDraft: "select stock template"
    ExistingCustomDraft --> NewCustomDraft: "create custom from base template"
    NewCustomDraft --> NewCustomDraft: "edit rule or category"
    NewCustomDraft --> StockDraft: "select stock template"
    StockDraft --> ReadOnly: "cancel"
    ExistingCustomDraft --> ReadOnly: "cancel"
    NewCustomDraft --> ReadOnly: "cancel"
    StockDraft --> ReadOnly: "save activation"
    ExistingCustomDraft --> ReadOnly: "save custom policy or activation"
    NewCustomDraft --> ReadOnly: "save custom policy"
```

## Template Selection Semantics

The hook derives a default template ID in this order:

1. The server-reported active template.
2. The first loaded template.
3. `null` when no template is available.

A custom template is identified by its policy type. The selector exposes stock templates and the saved custom policy. If a custom policy has not yet been saved, `new-custom` adds a synthetic option identified by the local custom-creation ID. That synthetic option is display-only; selecting it again does not replace the draft.

The displayed detail template is calculated separately from the selected option:

- `template` displays the selected stock template.
- `existing-custom` displays the saved custom policy, whose rules are already merged by the policy-detail query.
- `new-custom` displays the stock template used as the custom policy's base.

This separation lets the editor show the correct rule baseline while preserving the distinction between activating a stock policy and saving custom overrides.

## Rule and Category Editing

Rule editing is sparse and baseline-aware. `buildBaseLevels` maps each displayed rule's `naturalKey` to its server approval level. `withPolicyEdit` compares the requested level with that baseline:

- If the level matches the baseline, the key is removed from the draft.
- If it differs, the key is stored or replaced in the draft.

Category editing applies the same rule to every policy in the selected category. `applyEditsToRules` overlays the sparse map on the displayed rules for rendering, without mutating server data.

```mermaid
flowchart TD
    ServerRules["Server Rules"] --> BaseLevels["Build Baseline Map"]
    ServerRules --> ApplyEdits["Apply Draft Edits"]
    DraftEdits["Sparse Draft Map"] --> ApplyEdits
    BaseLevels --> RuleChange["Rule or Category Change"]
    RuleChange --> Compare["Compare with Baseline"]
    Compare -->|"same approval level"| DropOverride["Remove Override"]
    Compare -->|"different approval level"| StoreOverride["Store Override"]
    DropOverride --> DraftEdits
    StoreOverride --> DraftEdits
    ApplyEdits --> GroupRules["Group by Policy Group and Category"]
    GroupRules --> EditorRows["Rendered Policy Rows"]
```

The `naturalKey` is therefore part of the effective type contract even though it is not exposed as a separate exported type in this module. Consumers should treat it as stable and should not substitute a display name or array index.

## Policy Grouping

The displayed rule list is transformed into a `Map<string, PermissionCategory[]>`:

- Missing policy groups are assigned to `General`.
- Missing categories are assigned to `Other`.
- Category IDs are derived from the policy group and category names.
- Each policy row carries its natural key, display name, command pattern, normalized tool name, and effective approval level.

The hook flattens the grouped categories only for category-level operations. The grouped map remains the primary result for rendering.

## Save Behavior

`save` resolves to `true` when the host may exit edit mode and `false` when a mutation is already in progress or a mutation fails.

```mermaid
flowchart TD
    SaveCall["save()"] --> SavingGuard{"Already saving?"}
    SavingGuard -->|"yes"| SaveFalse["Return false"]
    SavingGuard -->|"no"| DraftCheck{"Draft exists?"}
    DraftCheck -->|"no"| SaveTrue["Return true"]
    DraftCheck -->|"stock template"| ActivationCheck{"Different from active?"}
    ActivationCheck -->|"yes"| Activate["Activate template"]
    ActivationCheck -->|"no"| SaveTrue
    DraftCheck -->|"new custom"| SaveNew["Save base template and sparse overrides"]
    DraftCheck -->|"existing custom with edits"| SaveExisting["Merge existing and draft overrides"]
    DraftCheck -->|"existing custom without edits"| CustomActivationCheck{"Custom policy differs from active?"}
    CustomActivationCheck -->|"yes"| ActivateCustom["Activate custom policy"]
    CustomActivationCheck -->|"no"| SaveTrue
    Activate --> MutationResult{"Mutation succeeds?"}
    SaveNew --> MutationResult
    SaveExisting --> MutationResult
    ActivateCustom --> MutationResult
    MutationResult -->|"yes"| SaveTrue
    MutationResult -->|"no"| SaveFalse
```

The save paths are:

- **Stock template:** calls activation only when the selected template differs from the active template.
- **New custom policy:** sends the base template ID and `Object.fromEntries(draft.edits)`.
- **Existing custom policy with edits:** sends the source template ID and merges server custom overrides with the current draft, with current edits taking precedence.
- **Existing custom policy without edits:** activates the saved custom policy only when it is not already active.

A `useRef` guard blocks duplicate submissions before the asynchronous mutation pending flag changes. Mutation hooks own error toasts, while the boolean result tells the host whether navigation or edit-mode exit is safe.

## Query and Cache Interaction

The hook uses the following policy-query responsibilities:

- `useGuardrailsTemplates` loads summaries, identifies the active template, and identifies the tenant custom policy.
- `useGuardrailsTemplate` loads the detail for the currently displayed template and keeps previous data during a switch.
- `usePrefetchGuardrailsTemplates` prefetches all known template details while editing.
- `useActivateGuardrailsTemplate` activates a stock or custom policy and invalidates guardrail and organization-guardrail caches.
- `useSaveCustomGuardrailsPolicy` persists custom overrides and invalidates the same cache families.

`canEditRules` is false for stock-template drafts and while detail switching is represented by placeholder data. This prevents a user from applying an edit to the previous template's rules during a transition.

## Component Interaction Sequence

```mermaid
sequenceDiagram
    participant Host as "Settings Host"
    participant Editor as "useGuardrailsEditor"
    participant Query as "Policy Query Hooks"
    participant Api as "GraphQL API"
    participant Mutate as "Policy Mutation Hook"

    Host->>Editor: "Pass isEditMode"
    Editor->>Query: "Load template summaries"
    Query->>Api: "POST /chat/graphql"
    Api-->>Query: "Template summaries"
    Query-->>Editor: "Templates, active ID, custom policy"
    Editor->>Query: "Load displayed template detail"
    Query->>Api: "POST /chat/graphql"
    Api-->>Query: "Rules and overrides"
    Query-->>Editor: "Display template"
    Editor-->>Host: "Grouped rules and commands"
    Host->>Editor: "Change rule or category level"
    Editor-->>Host: "Updated effective rules"
    Host->>Editor: "Call save"
    Editor->>Mutate: "Activate or save custom policy"
    Mutate->>Api: "POST /chat/graphql mutation"
    Api-->>Mutate: "Mutation result"
    Mutate-->>Editor: "Success or failure"
    Editor-->>Host: "Resolve true or false"
```

## Consumer Guidance

Consumers should follow these invariants:

- Pass the page's actual edit-mode state rather than maintaining a second editor lifecycle flag.
- Render rule controls only when `canEditRules` is true.
- Use `selectedTemplateId` for the selector value and `templateOptions` for its options.
- Treat `policyGroups` as grouped display data; use the provided commands for mutations rather than modifying it directly.
- Await `save()` before leaving edit mode. A `false` result means the host should remain in the editor.
- Use `isSaving`, `isLoading`, `isDetailLoading`, and `isTemplateSwitching` to distinguish initial loading, detail loading, switching, and persistence states.
- Call `refetch` when the host needs an explicit refresh after an external policy change.

## Failure and Edge Cases

- **No templates:** `hasTemplates` is false, no draft is seeded, and `save()` resolves successfully because there is nothing editable.
- **No active template:** the first loaded template becomes the default; otherwise the default is `null`.
- **No saved custom policy:** a new-custom draft can still be represented by a synthetic selector row.
- **Missing group or category:** grouping falls back to `General` and `Other`.
- **Template switch in flight:** previous detail data may be retained as placeholder data, but rule editing is disabled.
- **Cancelled edit:** leaving edit mode drops the draft without writing to the server.
- **Duplicate submit:** the ref guard returns `false` for a second concurrent save call.
- **Mutation failure:** the mutation hook displays the error toast and `save()` returns `false`.

## Maintenance Notes

The editor's most important compatibility points are the draft discriminant, `naturalKey`, `ApprovalLevel`, and the sparse-override save format. Changes to any of these affect selector behavior, rule editing, or API payloads. When changing the hook, preserve the distinction between server state and draft state and keep template-switch protection in place.

The implementation intentionally contains render-time draft seeding and render-time draft disposal. These branches are documented in the source because replacing them casually with effects can introduce a visible empty-rule frame or a stale abandoned draft frame.

## Related Source Components

The implementation composes these local responsibilities:

- `buildBaseLevels` establishes the server baseline for sparse edits.
- `applyEditsToRules` computes effective display rules without mutating query data.
- `withPolicyEdit` updates one rule's override entry.
- `withCategoryEdits` updates all rules in a category.
- `buildPolicyGroups` converts flat policy rules into display groups and categories.
- The guardrails policy hooks provide template summaries, template details, prefetching, activation, and custom-policy persistence.

These relationships are described here without links to unverified generated module files, keeping the documentation links limited to the verified implementation source.

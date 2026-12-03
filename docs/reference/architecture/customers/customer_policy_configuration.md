# Customer Policy Configuration

## Overview

The Customer Policy Configuration module provides the customer-level policy controls used on the customer edit page. It lets an operator decide whether a customer inherits tenant-wide defaults or receives organization-specific settings for three areas:

- AI Assistant appearance and behavior
- AI Assistant guardrails
- Device remote-access guardrails

The module does not own the page-level save action. Instead, each interactive block exposes an imperative handle, and the parent customer form calls `validate()` and `commit()` through those handles when the operator selects **Save Customer**. This keeps the customer page's save workflow coordinated while allowing each policy area to manage its own queries, validation, mutations, loading states, and confirmation dialogs.

The implementation is composed of four core components in `apps/web/src/app/(app)/customers/components`:

| Component | Responsibility | Parent-facing API |
| --- | --- | --- |
| `CustomerAiConfiguration` | Edits the customer's AI Assistant appearance, provider, model, answer style, prompt, avatar, and quick actions | `validate()` and `commit()` |
| `useCustomerAiConfigurationForm` | Owns form state, schema validation, avatar staging, preview URLs, and avatar persistence | Returned form and avatar helpers |
| `CustomerGuardrailsSettings` | Selects an organization guardrails template or edits operation-level approval overrides | `commit()` |
| `CustomerDeviceGuardrailsSettings` | Selects whether the customer inherits the tenant remote-access mode or uses an organization override | `commit()` |

## Module Boundaries

Customer Policy Configuration is a child of the Customers area, alongside customer directory, workspace, and editing concerns. It focuses on policy overrides rather than customer identity fields, contact data, archival state, or customer navigation.

The implementation reuses the AI settings and device policy domains instead of defining separate policy models. The customer-facing controls therefore share the global settings screen's schemas, templates, field components, and policy vocabulary, while their mutations are scoped to an `organizationId`.

### Source Files

| File | Role |
| --- | --- |
| `apps/web/src/app/(app)/customers/components/customer-ai-configuration/customer-ai-configuration.tsx` | AI Assistant inheritance toggle, custom editor, previews, and imperative persistence API |
| `apps/web/src/app/(app)/customers/components/customer-ai-configuration/use-customer-ai-configuration-form.ts` | AI Assistant form defaults, synchronization, validation, and avatar upload lifecycle |
| `apps/web/src/app/(app)/customers/components/customer-guardrails-settings.tsx` | Customer-specific AI guardrails inheritance, preset selection, and custom rule editing |
| `apps/web/src/app/(app)/customers/components/customer-device-guardrails-settings.tsx` | Customer-specific remote-access inheritance and mode selection |

## Architecture Overview

The module is an orchestration layer over several existing application domains. It reads tenant defaults and organization overrides, presents an effective configuration, stages edits locally, and commits only the relevant changes when the customer page requests persistence.

```mermaid
flowchart TD
    Page["Customer Edit Page"] --> Ai["Customer AI Configuration"]
    Page --> Guard["Customer AI Guardrails"]
    Page --> Device["Customer Device Guardrails"]
    Ai --> AiForm["Customer AI Configuration Form"]
    Ai --> AiHooks["AI Settings Hooks"]
    Guard --> GuardHooks["Guardrails Hooks"]
    Device --> DeviceHooks["Remote Access Policy Hooks"]
    Ai --> CoreUi["OpenFrame Frontend Core UI"]
    Guard --> CoreUi
    Device --> CoreUi
    AiHooks --> TenantDefaults["Tenant Defaults"]
    GuardHooks --> TenantDefaults
    DeviceHooks --> TenantDefaults
    AiHooks --> OrgOverrides["Organization Overrides"]
    GuardHooks --> OrgOverrides
    DeviceHooks --> OrgOverrides
```

### Shared Design Principles

1. **Inheritance is explicit.** Each block displays a `useDefault` control. The effective view is the tenant value when inheritance is enabled and the organization value when it is disabled.
2. **The page owns the save boundary.** The blocks do not render their own save buttons. Their ref handles allow the parent to validate and commit several policy areas as one customer-edit operation.
3. **Reads and writes are organization-scoped.** The customer identifier is passed to the relevant hooks and mutations, preventing a customer edit from changing tenant-wide settings.
4. **Defaults and overrides are separate records.** AI appearance and AI logic are persisted through different backend concepts, while guardrails and remote access use their own policy mutations.
5. **Loading and failure states are first-class.** Each block uses loading scopes and explicit retryable error states rather than rendering an uninitialized form as a valid default.

## Customer AI Configuration

`CustomerAiConfiguration` is the largest block in the module. It combines two organization-level AI override domains:

- `ClientView`: assistant name, avatar, and accent color
- `OrganizationClientAiConfig`: provider, model, answer style, custom prompt, and quick-action behavior

The single inheritance toggle governs both records. A customer is considered customized when either an organization `ClientView` exists or the organization AI configuration does not inherit the default.

### Effective Configuration

The component loads three related views of the configuration:

| Value | Purpose |
| --- | --- |
| Organization `ClientView` | Customer-specific appearance override, when present |
| Organization AI configuration | Customer-specific AI logic and quick-action state |
| Tenant `ClientView` and tenant AI configuration | Values shown while the customer inherits defaults |

The form is initialized from the effective appearance and AI configuration. When the customer inherits defaults, quick-action rows remain empty in the form because the inherited list is displayed separately and is seeded only when the operator switches to custom mode.

The inherited quick-action list follows this precedence:

1. Tenant custom quick actions, when the tenant has customized its list
2. Product Hub default quick actions, when the tenant still uses the OpenFrame default set

This distinction prevents a customer's own quick-action list from being mistaken for the tenant's inherited list.

### AI Configuration State Flow

```mermaid
flowchart LR
    Start["Load Tenant And Organization Records"] --> Seed["Seed Inheritance Toggle"]
    Seed --> Inherit{{"Use Tenant Default?"}}
    Inherit -->|"Yes"| Preview["Show Tenant Preview And Read Only Actions"]
    Inherit -->|"No"| Custom["Show Custom Fields And Action Editor"]
    Custom --> Validate["Validate Form On Page Save"]
    Validate --> Persist["Persist View And AI Config"]
    Persist --> Avatar["Upload Or Remove Avatar"]
    Avatar --> Refresh["Invalidate Organization View Query"]
    Preview --> Reset["Reset Existing Overrides On Confirmed Default"]
    Reset --> Refresh
```

### Custom Fields

Custom mode exposes the following controls:

- Assistant name
- AI provider
- Provider model
- Assistant avatar
- Accent color
- Answer style
- Custom prompt through the shared AI answer-style fields
- Quick actions, including customer-specific custom actions or inherited tenant actions

The provider change handler clears `providerModel` so a model selected for the previous provider cannot be submitted accidentally.

### AI Commit Semantics

The imperative `commit()` method handles the two modes differently.

#### Inherited Mode

When `useDefault` is true, the component removes any remaining organization overrides:

- `resetView()` removes the customer `ClientView` override
- `resetAiConfig()` removes the customer AI configuration override

The reset is also performed immediately after confirmation when the operator switches back to defaults. The commit path repeats the checks so an override cannot remain if it exists when the page is saved.

#### Custom Mode

When custom mode is selected, the component:

1. Creates or updates the organization `ClientView` with assistant name and accent color.
2. Updates the organization AI configuration using `toAgentAiConfigInput`.
3. Uses the dedicated quick-action reset mutation when the operator changed an existing custom list back to default actions.
4. Uploads or removes the avatar last, after the configuration writes succeed.
5. Invalidates the organization `ClientView` detail query once the avatar operation completes.

The avatar is deliberately committed last. An avatar failure therefore does not discard successful text and AI configuration writes.

### AI Validation And Synchronization

The form uses `react-hook-form` with `customerAiAssistantSchema` through `zodResolver`. The `validate()` handle returns immediately when the block is inheriting defaults. In custom mode it calls `form.trigger()` and reports whether the fields are valid.

The form resynchronizes when the underlying view or organization configuration changes. Its synchronization key includes record identifiers, update timestamps, inheritance state, and configuration timestamps. This prevents stale form values after a query refresh while avoiding unnecessary resets.

Avatar files are staged locally until commit:

- A selected file gets an object URL for immediate preview.
- The pending file is retained in a ref rather than written immediately.
- Removing an existing avatar marks it for deletion.
- Preview object URLs are revoked when replaced, committed, synchronized, or unmounted.
- Upload and deletion use the customer `ClientView` image route: `/api/client-agent-settings/{clientViewId}/image`.

## Customer AI Guardrails

`CustomerGuardrailsSettings` manages customer-specific AI operation approval policies. It supports either a stock guardrails template or a custom policy made from a stock template plus sparse approval-level edits.

The organization policy is always materialized from a stock template. The tenant's own custom policy is not used as an organization custom-policy base. This keeps the customer policy source explicit and allows the persisted representation to contain a template identifier plus only the changed rules.

### Guardrails Data Model

The component works with these conceptual values:

| Value | Meaning |
| --- | --- |
| `inheritDefault` | The organization follows the tenant guardrails |
| `sourceTemplate` | The stock template used as the organization's base |
| `overrides` | Sparse approval-level changes keyed by `naturalKey` |
| `rules` | Effective rules returned for display, especially in inherited mode |
| `ApprovalLevel` | Shared approval vocabulary imported from OpenFrame Frontend Core |

A synthetic `ORG_CUSTOM` option represents the organization-level custom editor. It is a UI value only and is not sent as a server template identifier.

### Guardrails Editing Flow

```mermaid
flowchart TD
    Load["Load Organization Policy And Templates"] --> Seed["Seed Toggle And Selection"]
    Seed --> Mode{{"Use Default Guardrails?"}}
    Mode -->|"Yes"| Effective["Render Effective Tenant Rules"]
    Mode -->|"No"| Picker["Choose Stock Template Or Custom"]
    Picker --> Template["Render Base Template Rules"]
    Picker --> Custom["Edit Operation Approval Levels"]
    Custom --> Diff["Keep Sparse Edits Against Base Levels"]
    Template --> Dirty["Compare Selection With Saved Policy"]
    Diff --> Dirty
    Dirty --> Commit["Persist Template And Overrides"]
    Mode -->|"Return To Default"| Confirm["Confirm Policy Reset"]
    Confirm --> Reset["Reset Organization Guardrails"]
```

### Template And Custom Selection

After templates and organization data load, the component seeds the selection:

- An inherited organization starts with the active tenant preset, or the first stock template as a fallback.
- An organization with no overrides selects its saved source template.
- An organization with overrides enters custom mode and loads those overrides into a `Map` keyed by `naturalKey`.

Switching to a stock preset changes the selection to `{ kind: 'template' }`. Choosing **Custom** creates `{ kind: 'custom' }` using the current template as its base. Individual operations are updated with `withPolicyEdit`, and category-wide changes are applied with `withCategoryEdits`.

The editor derives base approval levels from the selected template. `applyEditsToRules` overlays the sparse organization edits before `buildPolicyGroups` creates the groups rendered by `GuardrailsPolicyGroups`.

### Guardrails Commit Semantics

The `commit()` handle is a no-op when:

- The customer is inheriting defaults.
- No selection has been seeded.
- The selection is unchanged from the saved organization policy.

Otherwise it sends one of two payload shapes:

- Stock preset: selected `templateId` with an empty `overrides` array.
- Custom policy: base template ID and an array of `{ naturalKey, approvalLevel }` entries.

Returning to defaults requires confirmation when an organization policy exists. On confirmation, `reset()` removes the organization policy immediately and the block switches back to inherited mode. Errors are surfaced through a destructive toast, while query failures show a retryable `LoadError`.

## Customer Device Guardrails

`CustomerDeviceGuardrailsSettings` controls the organization-level remote-access permission mode. Unlike AI guardrails, this block has a compact value model:

- Tenant policy supplies the default mode.
- Organization policy returns either an override mode or `null` when inheritance is active.
- The selection control offers the modes in `REMOTE_ACCESS_MODES` and displays labels and descriptions from `REMOTE_ACCESS_MODE_META`.

The default mode fallback is `APPROVAL_REQUIRED` when the tenant query has not supplied a mode yet. This fallback is used for rendering and does not itself write a policy.

### Device Guardrails State Flow

```mermaid
sequenceDiagram
    participant Page as Customer Edit Page
    participant Block as Device Guardrails Block
    participant Queries as Policy Queries
    participant Policy as Policy Service
    Page->>Block: Render with organizationId
    Block->>Queries: Load tenant and organization policies
    Queries-->>Block: Tenant mode and nullable organization mode
    Block-->>Page: Render inherited value or editable mode
    Page->>Block: Call commit on Save Customer
    Block->>Policy: Set organization mode or null
    Policy-->>Block: Persisted result
    Block-->>Page: Resolve commit promise
```

The block keeps user interaction in local `choice` state. Until the operator touches a control, `choice` is `null`, so a background refetch cannot overwrite an in-progress choice. Commit is also a no-op when the block is still loading, untouched, or unchanged from the saved organization mode.

Selecting the default checkbox sets the next mode to `null` on commit. Selecting a custom mode sends the chosen `RemoteAccessMode`. The block-level **Edit Default Guardrails** action navigates to the global AI settings screen using the existing `routes.settings.aiSettings` route builder.

## Loading, Errors, And User Feedback

Each block follows the same resilience pattern:

- `useLoadingScope()` participates in the page's loading coordination.
- `LoadingWhen` preserves the layout while data is pending and renders skeleton states through shared UI components.
- AI configuration reports configuration query failures with a retry action.
- AI guardrails treats either the organization policy or template query as fatal to the editor and retries both.
- Device guardrails retries both tenant and organization policy queries.
- Destructive reset failures show a toast and keep the confirmation flow available.
- Successful immediate resets show a success toast.

The AI block also avoids unsafe writes before its initial state is seeded. If organization queries are still loading or the configuration query has failed, `validate()` resolves successfully and `commit()` returns without writing. This prevents an uninitialized `useDefault: true` state from silently removing an existing customer override when the page saves unrelated fields.

## Parent Save Integration

The module expects the customer edit page to hold refs to the three blocks. A typical save sequence is conceptually:

```typescript
const isValid = await aiConfigurationRef.current?.validate();
if (!isValid) return;

await Promise.all([
  aiConfigurationRef.current?.commit(),
  guardrailsRef.current?.commit(),
  deviceGuardrailsRef.current?.commit(),
]);
```

The exact parent implementation is outside the provided module components. The important contract is that AI configuration is validated before its commit, while the guardrails blocks expose commit-only handles. Each handle resolves only after its own writes complete.

## Dependency Map

The module depends on the following application and library areas visible in the provided components:

| Dependency | Use |
| --- | --- |
| AI settings hooks and types | Client views, organization AI configuration, supported models, default quick actions, schemas, and normalized AI input |
| AI settings guardrails components | Template loading, policy grouping, preset display, custom editing, and rule-diff helpers |
| Device remote-access hooks and types | Tenant and organization remote-access policy queries, mutation, modes, and metadata |
| OpenFrame Frontend Core | Buttons, inputs, selectors, loading states, errors, toasts, icons, shared types, and policy UI primitives |
| React Hook Form and Zod | Form state and customer AI configuration validation |
| TanStack Query | Query invalidation after customer view and avatar changes |
| Next.js navigation | Routing to global AI settings and default policy editors |

The module consumes the published `@flamingo-stack/openframe-frontend-core` package supplied by the OpenFrame OSS Library. It also uses the repository's local settings and device hooks for customer-scoped behavior. No new public artifact is introduced by this module.

## Operational Invariants

Maintainers should preserve these invariants when changing the module:

- A customer default toggle must not be treated as authoritative until server state has loaded.
- AI appearance and AI logic overrides must be reset together when the customer returns to defaults.
- Quick-action defaulting requires the dedicated reset mutation when an existing custom list is being cleared.
- Avatar uploads must target the customer's saved `ClientView` identifier, never the tenant fallback view identifier.
- Guardrails custom policies must retain their stock base template and persist sparse overrides only.
- Tenant custom guardrails must not be used as the base for an organization policy.
- Device guardrails must distinguish an untouched control from an explicit choice to inherit.
- Query errors must not be rendered as an apparently valid inherited configuration.
- Preview object URLs must be released to avoid browser resource leaks.

## Extension Guidance

When adding another customer policy area, follow the established pattern:

1. Accept an `organizationId` rather than a tenant-wide identifier.
2. Read both the tenant default and organization override.
3. Seed the inheritance state only after the required queries have completed.
4. Keep edits local until the page-level save action invokes the imperative handle.
5. Make inherited mode a safe no-op unless an existing override must be reset.
6. Expose loading and retryable error states using the shared UI primitives.
7. Add confirmation before destructive transitions from custom mode to inherited mode.
8. Keep server payload construction close to the domain-specific hook or mapper.
9. Avoid links to undocumented routes or new endpoints unless the route is verified in the application code.

## Summary

Customer Policy Configuration gives operators a consistent inheritance-and-override experience across AI Assistant settings, AI guardrails, and remote-access guardrails. Its key architectural feature is the separation between local editing and page-level persistence: each block renders effective values, stages changes, validates where necessary, and exposes a small imperative commit contract. This allows the customer edit page to coordinate policy changes without duplicating the details of AI configuration records, guardrails templates, remote-access modes, or avatar storage.

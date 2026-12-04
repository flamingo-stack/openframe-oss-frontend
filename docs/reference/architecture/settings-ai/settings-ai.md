# Settings Ai

## Overview

The Settings Ai module is the tenant-level control plane for OpenFrame's AI assistants. It configures the logic used by the Mingo administrative assistant and the customer-facing AI assistant, presents supported provider models, manages quick actions, and defines guardrails for tool approvals.

The module is implemented as a client-side React and TypeScript feature under `apps/web/src/app/(app)/settings/ai-settings`. It uses React Hook Form for edit sessions, Zod for validation, TanStack Query for cached server state, and raw GraphQL requests through `/chat/graphql` for the AI-agent domain.

The module separates two kinds of configuration:

- **Agent AI configuration**: provider, model, answer style, custom prompt, and quick actions.
- **Client view configuration**: customer-assistant name, avatar, and accent color.

Mingo configuration is tenant-wide. Customer-assistant logic has tenant defaults and optional per-customer overrides. Customer-assistant appearance is represented by a separate tenant or per-customer `ClientView` record.

## Architecture Overview

```mermaid
flowchart TD
    Page["AI Settings Page"] --> Tabs["AI Settings Tabs"]
    Tabs --> Mingo["Mingo AI Chat"]
    Tabs --> Customer["Default Customer AI Configuration"]
    Tabs --> Guardrails["Default Customer AI Guardrails"]
    Tabs --> Device["Device Guardrails"]
    Mingo --> AdminForm["Mingo AI Chat Editor"]
    Customer --> CustomerForm["Customer AI Assistant Form"]
    Guardrails --> GuardrailsEditor["Guardrails Editor"]
    AdminForm --> AgentConfig["Tenant ADMIN AgentAiConfig"]
    CustomerForm --> ClientConfig["Tenant CLIENT AgentAiConfig"]
    CustomerForm --> ClientView["Tenant ClientView"]
    GuardrailsEditor --> PolicyTemplates["Guardrail Policy Templates"]
    AgentConfig --> GraphQL["AI Agent GraphQL API"]
    ClientConfig --> GraphQL
    ClientView --> GraphQL
    PolicyTemplates --> GraphQL
    GraphQL --> Cache["TanStack Query Cache"]
    Cache --> CustomerOverrides["Customer Effective Configuration"]
```

The tab set is produced by `useVisibleAiSettingsTabs`. It waits for the remote-access approval feature gate before returning tabs. When the gate is enabled, Device Guardrails is included; otherwise it is removed. Returning `null` while the flag is loading prevents the page from selecting a URL tab that may not exist in the final tab set.

## Module Responsibilities

### AI Settings Navigation

`AiSettingsTabsProps`, `AI_SETTINGS_TAB_IDS`, and `AI_SETTINGS_TABS` define the tab contract. Mingo uses the Mingo identity mark, while customer configuration, customer guardrails, and device guardrails use dedicated icons. `AiSettingsTabsProps` delegates content rendering to the active-tab callback and keeps tab navigation independent from each editor.

The shared page action model is provided by `useAiSettingsActions`. In read mode it exposes an **Edit Settings** action. In edit mode it exposes **Save Settings**, disables it while a save is running or validation has declared the form invalid, and exposes a loading state through the shared page-action type.

### Mingo AI Chat Configuration

`MingoAiChatEditorProps` describes the Mingo form. The editor combines:

- `AiProviderModelFields` for the provider and provider-specific model.
- `AiAnswerStyleFields` for Short, Standard, Detailed, or Custom behavior.
- `AiSettingsQuickActionsEditor` for tenant-managed quick actions.

The form uses `mingoAiChatSchema`. `toMingoAiChatSubmit` produces a partial update: provider and model are included when the record is new or either value changed, while unchanged model settings are omitted. This avoids unintentionally replacing backend values during a partial save.

`AiSettingsAdminCardProps` supports the read-only Mingo summary. It renders provider, model, and answer-style cells, and uses the loading scope to preserve the final card structure while data is unavailable. Provider model names are converted to display labels by `getProviderModelLabel`.

### Customer AI Configuration

The customer-facing form combines AI behavior and assistant appearance. `CustomerAiAssistantSubmit` contains two payloads:

- `ai`, an `AgentAiConfigInput` sent to the CLIENT configuration mutation.
- `view`, a `ClientViewInput` sent to the client-view mutation.

`customerAiAssistantSchema` validates the assistant name, hexadecimal accent color, AI logic fields, and the required custom prompt when the answer style is Custom.

`useCustomerAiAssistantForm` owns the form and stages avatar changes locally. The avatar is not part of the GraphQL configuration record. On save, the client view is created or updated first, then the returned view id is passed to `CommitAvatar`. This prevents an upload from targeting an empty id when a tenant has not yet created a default view. Preview object URLs are revoked when replaced, synchronized, or unmounted.

`ClientView` is deliberately separate from `AgentAiConfig`: AI logic can be inherited or overridden independently from assistant branding. When a new view is created, `withClientViewCreateFields` supplies the backend-compatible dark application theme. Existing views retain their stored value.

### Quick Actions

`AiSettingsQuickActions` is the read-only list used in view mode and the dimmed preview used in edit mode. It uses the shared core-library icon renderer, displays the action name and instructions, and supports table or grid layout. Loading rows are generated with real table cells so skeleton dimensions match loaded content.

`QuickActionsAgentConfig` identifies the assistant label and slug. `resolveQuickActionAccent` gives an explicit customer accent priority over the built-in Mingo or Fae accent. `QuickActionsBannerCopy` allows the customer view to say that actions are inherited from the tenant rather than literally curated by OpenFrame.

`AiSettingsQuickActionsEditor` owns the `quickActions` field array and `quickActionsIsDefault` flag:

1. With defaults enabled, it displays a read-only preview.
2. Turning defaults off seeds editable rows from the supplied default actions.
3. Rows can be added, removed, edited, and reordered.
4. Turning defaults back on requires confirmation because custom rows are discarded on save.
5. Each row stores a name, instructions, and optional icon key.

`QuickActionIconSelectProps` exposes the curated core-library icon registry through a searchable grid. A previously stored icon outside the current registry remains selectable as an extra option, preventing an existing value from disappearing during an edit.

```mermaid
flowchart LR
    DefaultState["Defaults Enabled"] --> Preview["Dimmed Default Preview"]
    Preview -->|"Disable defaults"| Seed["Seed Editable Rows"]
    Seed --> Edit["Edit, Reorder, or Delete"]
    Edit --> SaveCustom["Save Custom Actions"]
    Edit -->|"Enable defaults"| Confirm["Confirm Replacement"]
    Confirm --> DefaultState
```

### Guardrails

Guardrails define approval levels for AI tools and operations. The feature has a tenant-level policy catalog and a separate effective per-organization representation used by customer pages.

`PolicyTemplateSummary` describes picker rows. `PolicyTemplateDetail` contains normalized `PolicyRule` entries and custom overrides. A `PolicyRule` carries the tool, function, policy group, category, operation, command pattern, approval level, and stable natural key needed to edit one permission.

`GuardrailsTemplatePicker` displays stock and custom policies. Stock rows provide **Use for Custom Policy**, with a desktop button and a mobile actions menu. Loading uses four skeleton rows, matching the expected stock-template count.

`useGuardrailsEditor` maintains a draft separate from React Query server state. Its draft has three modes:

- **Template**: activate a stock policy on save.
- **Existing custom**: merge edits into the existing custom policy.
- **New custom**: base a new custom policy on a selected stock template.

The editor groups rules by policy category, applies individual or category-wide approval changes, removes edits that return to the server baseline, and prefetches all template details while editing. Previous template data remains visible during a switch, but rule editing is disabled until the new baseline arrives.

`GuardrailsTabProps` exposes the form boundary through `GUARDRAILS_FORM_ID`. Shared page actions can submit the tab's form without coupling the page layout to the guardrails implementation. Successful saves call `onSaved` so the parent can leave edit mode.

### GraphQL and Query Data Layer

The module uses a shared response contract in `chat-graphql.ts`:

- `GraphqlResponse` represents the raw GraphQL envelope.
- `MutationPayloadGql` represents mutation user errors.
- `throwOnErrors` rejects transport failures, GraphQL errors, and payload-level user errors.

The hooks use `/chat/graphql` because the AI-agent schema is outside the generated Relay schema. Query keys isolate tenant configurations, organization configurations, client views, supported models, and guardrail templates.

`useAdminAiConfig` and `useClientAiConfig` load tenant-wide agent settings. Their mutation counterparts update the corresponding agent and invalidate dependent caches. Updating the tenant CLIENT configuration invalidates organization configuration queries because inheriting organizations read the tenant values live. Updating ADMIN configuration also refreshes dialog-model queries when the provider or model changes.

`useSupportedModels` obtains provider/model options from the backend. It maps model names to display labels and provides a raw-name fallback when a model is no longer present in the supported-model catalog.

`useUpdateAiConfiguration` synchronizes the selected tenant provider and model with the chat backend. It deliberately does not own success feedback; the enclosing settings save owns the combined user experience, while this hook displays failures.

### Organization Inheritance

`useOrganizationClientAiConfig` returns the effective customer configuration. When `inheritDefault` is true, values come from the tenant CLIENT configuration. Organization mutations can create an override, reset the complete override, or reset only quick actions so the organization follows the tenant's current quick-action set again.

`useOrganizationGuardrails` follows the same effective-view pattern for policy rules. `OrganizationGuardrailsInput` materializes a customer policy from a tenant template and overrides. Resetting removes the organization materialization and returns it to the tenant default. Tenant policy activation and custom-policy saves invalidate organization guardrail queries so inheriting customers update without a full reload.

```mermaid
flowchart TD
    Tenant["Tenant Default"] --> Effective["Effective Customer Configuration"]
    OverrideCheck{{"Organization Override?"}}
    Tenant --> OverrideCheck
    OverrideCheck -->|"No"| Effective
    OverrideCheck -->|"Yes"| Organization["Organization Override"]
    Organization --> Effective
    Reset["Reset Override"] --> Tenant
```

## Data Model

### Agent AI Configuration

`AgentAiConfig` contains the tenant-wide AI logic for one `AgentType`:

- `ADMIN` identifies Mingo.
- `CLIENT` identifies the customer-facing assistant.
- `llmProvider` and `providerModel` select the model.
- `answerStyle` controls response length or enables custom behavior.
- `customPrompt` stores custom communication rules.
- `quickActionsIsDefault` controls whether actions come from the default catalog.
- `quickActions` stores tenant-managed action rows.

`AgentAiConfigInput` is partial so mutations can update only changed settings. An empty id from `getDefaultAgentAiConfig` signals that the first save creates the record.

### Client View

`ClientView` contains customer-assistant appearance:

- `organizationId` is `null` for the tenant default.
- `assistantName` is the visible name.
- `assistantAvatar` identifies the separately uploaded image.
- `accentColor` controls assistant accents.

`getDefaultClientView` supplies the initial fallback name and pink accent when no persisted record exists.

### Policy Types

`PolicyTemplateSummary` is optimized for the picker. `PolicyTemplateDetail` is optimized for rule editing. Custom policy overrides are keyed by `PolicyRule.naturalKey`, allowing the editor to submit only deviations from a base template. `toPolicyRule` normalizes nullable GraphQL descriptive fields to empty strings for the policy grouping and editing utilities.

## Save and Error Flow

```mermaid
sequenceDiagram
    participant User
    participant Form
    participant Hook
    participant API as "AI Agent GraphQL"
    participant Cache as "Query Cache"

    User->>Form: Edit and submit settings
    Form->>Form: Validate with Zod
    Form->>Hook: Build partial payload
    Hook->>API: POST /chat/graphql
    API-->>Hook: Data, GraphQL errors, or user errors
    Hook->>Hook: Validate response envelope
    Hook->>Cache: Update or invalidate dependent queries
    Cache-->>Form: Refetched effective state
    Form-->>User: Show saved state or validation error
```

Save behavior is intentionally split by responsibility:

- Forms validate and shape input.
- Mutation hooks perform transport, response checking, and cache invalidation.
- Parent settings actions coordinate edit mode and combined success feedback.
- Avatar upload is committed only after the client view mutation returns its persisted id.
- Guardrail hooks own policy mutation toasts; organization-level flows can own their own confirmation and feedback.

## Loading, Editing, and Consistency Rules

The module consistently preserves layout during loading. `useLoadingScope`, `LoadingWhen`, table skeleton rows, skeleton policy rows, and loading-aware cards keep labels, icons, and spacing stable while queries resolve.

Inactive tabs pass disabled query options so their query state is idle rather than falsely loading. Guardrail template switching uses `keepPreviousData` to avoid an empty intermediate rule list. Editing is blocked while old rules represent a newly selected template.

Draft state is discarded when edit mode ends. This makes cancel semantics equivalent to dropping local changes rather than restoring a server snapshot. A ref guard in `useGuardrailsEditor` prevents duplicate submissions while a mutation is pending.

## Extension Guidance

When adding an AI setting:

1. Add or update the view-model type in `types/ai-settings.ts`.
2. Add schema and conversion logic for form values.
3. Keep GraphQL transport in a hook and use a dedicated query-key family.
4. Normalize nullable API fields at the hook boundary.
5. Invalidate effective organization caches when a tenant default changes.
6. Preserve staged-avatar behavior if the new setting involves an image.
7. Use the shared action and form-id conventions so the page can submit tabs consistently.
8. Preserve loading scopes and do not render an incomplete tab set while feature flags are unresolved.

## External Runtime Dependencies

The module consumes the following runtime capabilities:

- The shared `@flamingo-stack/openframe-frontend-core` package for UI, icons, chat icon rendering, approval levels, and loading primitives.
- The application API client for authenticated GraphQL requests.
- The AI-agent `/chat/graphql` endpoint for AI configuration, model catalogs, client views, and guardrail policies.
- TanStack Query for caching, prefetching, mutation state, and invalidation.
- React Hook Form and Zod for form state and validation.

The repository publishes `openframe_console` version `0.1.0` and consumes `@flamingo-stack/openframe-frontend-core` from its pinned package-preview dependency. The Settings Ai module itself is a web application feature rather than a separately published package.

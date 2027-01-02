# Ai Settings Types

The Ai Settings Types module defines the TypeScript view-models and fallback factories used by the AI settings area. It models two related configuration collections:

- `AgentAiConfig` stores AI behavior for an agent type across a tenant.
- `ClientView` stores the customer-facing assistant's presentation, with a tenant default and optional organization override.

The module is intentionally limited to contracts and default construction. It does not perform persistence, validation, GraphQL requests, image uploads, or UI rendering.

## Source Location

The implementation is located at `apps/web/src/app/(app)/settings/ai-settings/types/ai-settings.ts`.

The file re-exports the generated `AIProvider` type and declares the remaining domain types locally. Its comments identify `ai-settings.graphqls` as the schema contract that the view-models must remain synchronized with.

## Architectural Role

The module sits between AI settings UI or hooks and the backend-facing data layer. Consumers can use the same shapes for query results, form state, mutation inputs, and unsaved defaults.

```mermaid
flowchart LR
    BackendSchema["AI Settings GraphQL Schema"] --> GeneratedEnum["Generated AIProvider Type"]
    GeneratedEnum --> AiTypes["Ai Settings Types"]
    AiTypes --> SettingsHooks["AI Settings Hooks"]
    AiTypes --> SettingsForms["AI Settings Forms"]
    SettingsHooks --> GraphqlApi["GraphQL Queries and Mutations"]
    SettingsForms --> SettingsHooks
    AiTypes --> ChatExperience["Assistant Configuration and Chat UI"]
```

The module tree places this file under the application `settings/ai-settings/types` area. Related AI settings contracts are represented by neighboring modules in the tree, including guardrail, supported-model, organization-configuration, and quick-action types. Those modules should be treated as separate contracts unless a consumer explicitly adapts one shape to another.

## Configuration Model

The module uses a two-collection model rather than one combined settings object.

```mermaid
flowchart TD
    Tenant["Tenant"] --> AgentCollection["Agent AI Configuration Collection"]
    Tenant --> ClientDefault["Client View Default"]
    Organization["Organization"] --> ClientOverride["Client View Organization Override"]
    AgentCollection --> ClientAgent["CLIENT Agent, customer-facing Fae"]
    AgentCollection --> AdminAgent["ADMIN Agent, technician-facing Mingo"]
    ClientDefault --> AssistantAppearance["Assistant Appearance"]
    ClientOverride --> AssistantAppearance
```

### Agent Configuration

`AgentAiConfig` represents AI logic for one assistant agent. The configuration is tenant-wide and has no organization-level override in this module.

- `agentType` distinguishes `CLIENT` from `ADMIN`.
- `llmProvider` selects the provider through the generated `AIProvider` type.
- `providerModel` identifies the provider-specific model.
- `answerStyle` controls the response style or records a custom style.
- `customPrompt` carries an optional prompt supplied by the tenant.
- `quickActionsIsDefault` indicates whether the quick actions came from OpenFrame defaults.
- `quickActions` contains the effective actions available to the agent.
- `createdAt` and `updatedAt` provide persistence metadata.

`AgentAiConfigInput` is the partial mutation-oriented counterpart. The target agent is selected by the mutation, so `agentType` is deliberately absent from the input. Every field is optional, allowing partial updates and preserving backend defaults when a field is omitted.

### Client View

`ClientView` represents the visual identity of the client assistant. Its `organizationId` determines scope:

- `null` means the tenant-wide default.
- A string identifies an organization-specific override.

The view contains an assistant name, an optional `AiImage` avatar, and an accent color. `ClientViewInput` exposes editable fields for saves. `applicationTheme` remains in the input only for the create path, as documented in the source; it is no longer a normal configurable field after the view exists.

## Type Reference

### ApplicationTheme

`ApplicationTheme` is a string union with three supported values:

- `DARK`
- `LIGHT`
- `SYSTEM`

The type is retained for the client-view creation input, although the source explicitly marks it as no longer generally configurable.

### AnswerStyle

`AnswerStyle` is a string union used by `AgentAiConfig.answerStyle`:

- `SHORT`
- `STANDARD`
- `DETAILED`
- `CUSTOM`

The persisted configuration permits `null`, allowing the backend to represent an unset style. The input type omits `null` and makes the property optional, so callers can leave the existing value untouched by omitting the field.

### AgentType

`AgentType` identifies the assistant whose behavior is being configured:

- `CLIENT` is the customer-facing assistant, described in the source comments as Fae.
- `ADMIN` is the technician-facing assistant, described in the source comments as Mingo.

### AiImage

`AiImage` describes an assistant image:

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` or omitted | Optional persisted image identifier. |
| `imageUrl` | `string` | URL used to display the image. |
| `hash` | `string` or omitted | Optional content or cache hash. |

The image URL is required even when the identifier and hash are not available. `ClientView.assistantAvatar` wraps this type in `AiImage | null` to distinguish an absent avatar from an avatar object.

### AiQuickAction

`AiQuickAction` is the resolved, display-ready quick-action shape:

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Stable action identifier. |
| `name` | `string` | Action title. |
| `instructions` | `string` | Instructions sent or applied when the action runs. |
| `description` | `string` or omitted | Optional one-line description, primarily for hub playbooks. |
| `iconName` | `string`, `null`, or omitted | Core icon-registry key. |
| `iconUrl` | `string`, `null`, or omitted | Optional uploaded or hub-provided image URL. |
| `iconProps` | `Record<string, unknown>`, `null`, or omitted | Optional hub-provided icon property overrides. |

The icon fields reflect two sources. Product Hub defaults may provide `iconName`, `iconUrl`, and `iconProps`; tenant-custom actions persist the selected `iconName`. The source comments state that the tenant editor does not write `iconUrl` or `iconProps`.

### AiQuickActionInput

`AiQuickActionInput` is the editable mutation shape. It requires `name` and `instructions`, while `id` is optional for create or update scenarios. Only `iconName` is accepted for icon editing. A `null` or blank icon name is intended to clear the icon, with trimming and null persistence handled by the backend.

### AgentAiConfig

`AgentAiConfig` is the persisted or resolved agent configuration. Its required identity and metadata fields make it suitable for query results, while nullable fields represent backend states that are valid after persistence.

```typescript
interface AgentAiConfig {
  id: string;
  agentType: AgentType;
  llmProvider: AIProvider;
  providerModel: string;
  answerStyle: AnswerStyle | null;
  customPrompt: string | null;
  quickActionsIsDefault: boolean;
  quickActions: AiQuickAction[];
  createdAt: string;
  updatedAt: string | null;
}
```

### AgentAiConfigInput

The input is intentionally partial:

```typescript
interface AgentAiConfigInput {
  llmProvider?: AIProvider;
  providerModel?: string;
  answerStyle?: AnswerStyle;
  customPrompt?: string;
  quickActionsIsDefault?: boolean;
  quickActions?: AiQuickActionInput[];
}
```

An omitted property means that the caller is not requesting a change to that property. The input does not include `id` or `agentType`; identity and target selection belong to the surrounding mutation flow.

### ClientView

`ClientView` is the persisted presentation model:

```typescript
interface ClientView {
  id: string;
  organizationId: string | null;
  assistantName: string;
  assistantAvatar: AiImage | null;
  accentColor: string;
  createdAt: string;
  updatedAt: string | null;
}
```

The model does not expose `applicationTheme`. This is deliberate: the source says the theme is no longer configurable and is only accepted during the create flow through `ClientViewInput`.

### ClientViewInput

`ClientViewInput` contains optional save fields:

```typescript
interface ClientViewInput {
  assistantName?: string;
  applicationTheme?: ApplicationTheme;
  accentColor?: string;
}
```

There is no avatar field in this input. Avatar management therefore belongs to a separate upload or image-management flow rather than this basic view update contract.

## Default Factories

The backend may return no record for a configuration that has not yet been created. The module handles this state with two factories.

```mermaid
flowchart TD
    Query["Settings Query"] --> HasRecord{{"Record exists?"}}
    HasRecord -->|"Yes"| Persisted["Use persisted AgentAiConfig or ClientView"]
    HasRecord -->|"No"| AgentOrView{{"Which collection?"}}
    AgentOrView -->|"Agent"| AgentDefault["getDefaultAgentAiConfig(agentType)"]
    AgentOrView -->|"Client view"| ViewDefault["getDefaultClientView(organizationId)"]
    AgentDefault --> Unsaved["Render editable unsaved state"]
    ViewDefault --> Unsaved
    Unsaved --> Save["First save creates the record"]
```

### getDefaultAgentAiConfig

`getDefaultAgentAiConfig(agentType)` returns an `AgentAiConfig` with these values:

- `id` is an empty string, signaling that the record is not persisted.
- `agentType` is copied from the function argument.
- `llmProvider` defaults to `ANTHROPIC`.
- `providerModel` is an empty string.
- `answerStyle` defaults to `STANDARD`.
- `customPrompt` is `null`.
- `quickActionsIsDefault` is `true`.
- `quickActions` is an empty array.
- `createdAt` is an empty string.
- `updatedAt` is `null`.

The empty identifier is the important lifecycle marker. Consumers should not treat the returned object as persisted merely because it satisfies the full interface.

### getDefaultClientView

`getDefaultClientView(organizationId = null)` returns a `ClientView` with these values:

- `id` is an empty string, signaling that the record is not persisted.
- `organizationId` is the supplied organization identifier or `null` for the tenant default.
- `assistantName` is `AI`.
- `assistantAvatar` is `null`.
- `accentColor` is `#F357BB`.
- `createdAt` is an empty string.
- `updatedAt` is `null`.

Passing an organization identifier preserves scope in the unsaved state, so a form can create an organization override without accidentally creating a tenant-wide default.

## Save And Resolution Flow

The types support a consistent read, edit, and save lifecycle.

```mermaid
sequenceDiagram
    participant Screen as Settings Screen
    participant Factory as Default Factory
    participant Hook as Settings Hook
    participant Api as GraphQL API
    Screen->>Hook: Request configuration
    Hook->>Api: Query agent config or client view
    Api-->>Hook: Record or null
    alt record exists
        Hook-->>Screen: Persisted view-model
    else record is absent
        Hook->>Factory: Build scoped default
        Factory-->>Hook: Unsaved view-model with empty id
        Hook-->>Screen: Default form state
    end
    Screen->>Hook: Submit partial input
    Hook->>Api: Create or update using input
    Api-->>Hook: Persisted record
    Hook-->>Screen: Updated view-model with id and timestamps
```

For agent settings, the mutation chooses `CLIENT` or `ADMIN`, while the input contains only editable values. For client views, the organization scope is represented by the `organizationId` associated with the view model or the surrounding request context.

## Quick-Action Resolution

`quickActionsIsDefault` and `quickActions` should be interpreted together:

```mermaid
flowchart TD
    Config["AgentAiConfig"] --> Source{{"quickActionsIsDefault?"}}
    Source -->|"true"| ProductHub["OpenFrame defaults resolved by Product Hub or backend"]
    Source -->|"false"| TenantActions["Tenant custom actions"]
    ProductHub --> Effective["Effective AiQuickAction list"]
    TenantActions --> Effective
    Effective --> ChatChip["Chat chip and settings list"]
```

The `AiQuickAction` output can contain richer display metadata than `AiQuickActionInput`. In particular, hub defaults can include an uploaded image URL or icon property overrides, while the editor input only controls the library glyph key.

## Nullability And Persistence Signals

The module uses nullability and empty values to convey distinct states:

| Value | Interpretation |
| --- | --- |
| Empty `id` | The object is a local fallback or unsaved create state. |
| `updatedAt: null` | No update timestamp is available. |
| `customPrompt: null` | No custom prompt is persisted. |
| `assistantAvatar: null` | The client assistant has no avatar. |
| `organizationId: null` | The client view is the tenant-wide default. |
| `iconName: null` | The quick action's library icon is cleared. |
| Omitted input property | The caller is not changing that field. |

Consumers should preserve these distinctions when mapping API results into forms and when deciding whether to create or update a record.

## Consumer Guidance

- Use `AgentAiConfig` and `ClientView` for resolved or persisted state.
- Use `AgentAiConfigInput` and `ClientViewInput` for partial saves.
- Build missing records through the exported default factories instead of duplicating fallback literals.
- Preserve the `agentType` argument when creating an agent fallback.
- Pass `null` to `getDefaultClientView` for a tenant default and an organization identifier for an override.
- Treat an empty `id` as unsaved state and let the surrounding hook choose the create operation.
- Keep `AIProvider` aligned with the generated schema enum rather than recreating provider values locally.
- Do not add `applicationTheme` to the persisted `ClientView` model without updating the schema contract and the create/update flow.
- Do not assume `AiQuickActionInput` can represent all display metadata in `AiQuickAction`; `iconUrl` and `iconProps` are output-only in this module's editor contract.

## Boundaries And Maintenance

This module is a contract boundary, not a service implementation. Changes should be coordinated with:

1. The AI settings GraphQL schema referenced in the source comments.
2. The generated `AIProvider` enum consumed by this file.
3. Hooks that query, mutate, or adapt the configuration objects.
4. Forms and components that depend on optional, nullable, or output-only fields.
5. Backend behavior for trimming and persisting cleared icon names.

When adding a field, decide whether it belongs to persisted output, partial input, or both. When changing fallback values, verify that the resulting unsaved form state remains distinguishable from a persisted record and that tenant and organization scopes remain explicit.

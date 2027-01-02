# Ai Customer Assistant Types

The Ai Customer Assistant Types module defines the form contract used by the client-facing AI assistant settings screen. It combines assistant appearance fields with AI behavior and quick-action fields, validates the combined form, derives editable defaults from backend records, and converts a successful form submission into the two backend payloads required by separate mutations.

The module is a small TypeScript boundary inside the web application rather than a runtime service. Its primary responsibilities are keeping the form model consistent with the AI settings types and preventing invalid or ambiguous configuration from reaching the backend.

Source: [customer-ai-assistant.types.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/ai-settings/types/customer-ai-assistant.types.ts)

## Module Responsibilities

Ai Customer Assistant Types owns four related concerns:

- **Form identity:** Exposes a stable form identifier through `CUSTOMER_AI_ASSISTANT_FORM_ID`.
- **Validation:** Defines `customerAiAssistantSchema`, including required assistant appearance fields and shared AI-logic validation.
- **Initialization:** Maps an existing `AgentAiConfig` and `ClientView` into `CustomerAiAssistantFormValues` with `getCustomerAiAssistantDefaults`.
- **Submission mapping:** Splits validated form values into an `AgentAiConfigInput` and a `ClientViewInput` through `toCustomerAiAssistantSubmit`.

The module deliberately models one user-facing form as two backend writes. AI behavior belongs to the agent configuration, while the assistant name and accent color belong to the client view.

## Architectural Position

The module sits between the settings form and the type definitions used by the AI settings hooks. It imports the shared AI-logic shape and conversion helpers from the neighboring AI-logic types module, and it uses `AgentAiConfig`, `AgentAiConfigInput`, `ClientView`, and `ClientViewInput` from the shared AI settings types.

```mermaid
flowchart LR
    ExistingConfig["Existing AgentAiConfig"] --> Defaults["getCustomerAiAssistantDefaults"]
    ExistingView["Existing ClientView"] --> Defaults
    Defaults --> FormState["CustomerAiAssistantFormValues"]
    FormState --> Schema["customerAiAssistantSchema"]
    Schema --> ValidForm["Validated Form Values"]
    ValidForm --> SubmitMapper["toCustomerAiAssistantSubmit"]
    SubmitMapper --> AiPayload["AgentAiConfigInput"]
    SubmitMapper --> ViewPayload["ClientViewInput"]
    LogicTypes["AI Logic Types"] --> Schema
    LogicTypes --> Defaults
    LogicTypes --> SubmitMapper
```

## Form Contract

### Form Identifier

`CUSTOMER_AI_ASSISTANT_FORM_ID` is the string identifier `ai-settings-customer-ai-assistant-form`. Consumers can use it to associate the settings UI and form-level behavior without duplicating the identifier.

### Form Values

`CustomerAiAssistantFormValues` is inferred from `customerAiAssistantSchema`. Its fields are composed from two groups:

| Group | Fields | Purpose |
| --- | --- | --- |
| Client appearance | `assistantName`, `accentColor` | Controls the name and visual accent shown to the client. |
| Shared AI logic | `llmProvider`, `providerModel`, `answerStyle`, `customPrompt`, `quickActionsIsDefault`, `quickActions` | Controls model selection, response style, custom instructions, and quick actions. |

The exact AI-logic field types remain centralized in the neighboring AI-logic types module. This module spreads `aiLogicShape` into the Zod object rather than re-declaring those fields, keeping the customer assistant form aligned with the rest of the AI settings surface.

## Validation Behavior

The schema is a Zod object with two local appearance rules and the shared AI-logic rules:

1. `assistantName` must contain at least one character. An empty value produces `Assistant name is required`.
2. `accentColor` must be a three- or six-digit hexadecimal color beginning with `#`. Values such as `#F357BB` are accepted.
3. The fields from `aiLogicShape` are validated using the shared AI-logic schema.
4. `requireCustomPrompt` is applied as an object refinement. A custom prompt is required only when `answerStyle` is `CUSTOM`; the prompt must contain non-whitespace content. The error is attached to `customPrompt` with the message `Custom prompt is required`.

```mermaid
flowchart TD
    Start["Form Values"] --> Appearance["Validate Name And Accent Color"]
    Appearance --> Logic["Validate Shared AI Logic"]
    Logic --> StyleCheck{{"Answer Style Is CUSTOM?"}}
    StyleCheck -->|"No"| Valid["Schema Result Is Valid"]
    StyleCheck -->|"Yes"| PromptCheck{{"Custom Prompt Has Content?"}}
    PromptCheck -->|"Yes"| Valid
    PromptCheck -->|"No"| Error["Error On customPrompt"]
    Appearance -->|"Invalid"| Error
    Logic -->|"Invalid"| Error
```

The refinement is intentionally conditional. Standard or other non-custom answer styles do not require a custom prompt, while selecting `CUSTOM` makes the prompt a required part of the configuration.

## Default Construction

`getCustomerAiAssistantDefaults(aiConfig, view)` creates the form state from two persisted records:

- `view.assistantName` becomes `assistantName`.
- `view.accentColor` becomes `accentColor`.
- `getAiLogicDefaults(aiConfig)` supplies all AI behavior fields.

The shared default helper also normalizes nullable persisted values. For example, a missing answer style falls back to `STANDARD`, a missing custom prompt becomes an empty string, and default quick actions produce an empty editable array because the product-managed actions remain read-only in the UI. When organization-specific quick actions are active, the helper maps their identifiers, names, instructions, and optional icon names into form rows.

```mermaid
flowchart LR
    AgentConfig["AgentAiConfig"] --> LogicDefaults["getAiLogicDefaults"]
    ViewRecord["ClientView"] --> AppearanceDefaults["Name And Accent Color"]
    LogicDefaults --> Merge["Merge Default Groups"]
    AppearanceDefaults --> Merge
    Merge --> FormDefaults["CustomerAiAssistantFormValues"]
```

This merge makes the form a convenient editing model without changing the persisted domain models. In particular, the form can represent the two records together while preserving the distinction between appearance and AI behavior.

## Submission Mapping

`toCustomerAiAssistantSubmit(values)` returns a `CustomerAiAssistantSubmit` object with exactly two payloads:

```typescript
interface CustomerAiAssistantSubmit {
  ai: AgentAiConfigInput;
  view: ClientViewInput;
}
```

The `ai` payload is produced by `toAgentAiConfigInput(values)`. It contains the model provider, model name, answer style, quick-action mode, and—only for the `CUSTOM` answer style—the custom prompt. If `quickActionsIsDefault` is true, the quick-action list is omitted so the backend remains the source of truth for Product Hub defaults. If custom actions are enabled, the editable action list is sent.

The `view` payload contains only the client-facing fields managed by this form:

- `assistantName`
- `accentColor`

```mermaid
sequenceDiagram
    participant User as Settings User
    participant Form as Customer Assistant Form
    participant Types as Ai Customer Assistant Types
    participant AiMutation as Agent Configuration Mutation
    participant ViewMutation as Client View Mutation

    User->>Form: Edit assistant settings
    Form->>Types: Validate with customerAiAssistantSchema
    Types-->>Form: Valid CustomerAiAssistantFormValues
    Form->>Types: Call toCustomerAiAssistantSubmit
    Types-->>Form: ai and view payloads
    Form->>AiMutation: Submit AgentAiConfigInput
    Form->>ViewMutation: Submit ClientViewInput
    AiMutation-->>Form: AI configuration result
    ViewMutation-->>Form: Client view result
```

The type module does not perform either mutation. It provides the validated and correctly partitioned data that the settings hooks or components use to perform them.

## Data Ownership And Boundaries

```mermaid
classDiagram
    class CustomerAiAssistantFormValues {
        assistantName
        accentColor
        llmProvider
        providerModel
        answerStyle
        customPrompt
        quickActionsIsDefault
        quickActions
    }
    class AgentAiConfig {
        id
        agentType
        llmProvider
        providerModel
        answerStyle
        customPrompt
        quickActionsIsDefault
        quickActions
        createdAt
        updatedAt
    }
    class ClientView {
        id
        organizationId
        assistantName
        assistantAvatar
        accentColor
        createdAt
        updatedAt
    }
    class AgentAiConfigInput {
        llmProvider
        providerModel
        answerStyle
        customPrompt
        quickActionsIsDefault
        quickActions
    }
    class ClientViewInput {
        assistantName
        applicationTheme
        accentColor
    }
    CustomerAiAssistantFormValues --> AgentAiConfigInput : maps AI fields
    CustomerAiAssistantFormValues --> ClientViewInput : maps appearance fields
    AgentAiConfig --> CustomerAiAssistantFormValues : supplies defaults
    ClientView --> CustomerAiAssistantFormValues : supplies defaults
```

The form model is intentionally broader than either input payload. It is a screen-level composition, while the input types describe independent backend write contracts. Fields present in the persisted records but not editable here—such as IDs, timestamps, avatar data, and agent type—are not copied into the submission.

## Quick-Action Semantics

Quick actions have two modes:

- **Default mode:** `quickActionsIsDefault` is true. The backend or Product Hub owns the action list, so `toAgentAiConfigInput` omits `quickActions`.
- **Custom mode:** `quickActionsIsDefault` is false. The form owns the editable action rows, and the mapped list is included in the AI payload.

Default mode is also reflected during initialization: `getAiLogicDefaults` returns an empty editable action array even if the backend record contains resolved default actions. This prevents the form from treating read-only product defaults as organization-owned edits.

## Runtime Process

```mermaid
flowchart TD
    Load["Load AgentAiConfig And ClientView"] --> Initialize["Build Form Defaults"]
    Initialize --> Render["Render Combined Settings Form"]
    Render --> Edit["User Edits Appearance Or AI Logic"]
    Edit --> Validate["Run Zod Validation"]
    Validate -->|"Invalid"| RenderErrors["Render Field Errors"]
    RenderErrors --> Edit
    Validate -->|"Valid"| Split["Split Into Two Payloads"]
    Split --> SaveAi["Save AI Configuration"]
    Split --> SaveView["Save Client View"]
    SaveAi --> Complete["Refresh Or Confirm Settings"]
    SaveView --> Complete
```

## Extension And Maintenance Guidance

When changing this module:

- Keep appearance fields in the client view branch of the submission mapper.
- Keep model, answer-style, prompt, and quick-action fields in the AI configuration branch.
- Reuse the shared AI-logic schema and conversion helpers instead of duplicating their rules.
- Preserve conditional custom-prompt validation so non-custom answer styles do not require unused text.
- Preserve omission of default quick actions; sending resolved defaults as custom actions would change ownership semantics.
- Update both the Zod schema and the submission mapping when adding a new form field.
- Treat `CustomerAiAssistantSubmit` as a coordination contract for two mutations, not as a single backend request.

## Related Module Context

The module is part of the AI settings type family. The neighboring AI settings types define the persisted and input contracts, while the AI-logic types define reusable form fields and conversion behavior. The customer assistant form type is the composition point specific to the client-facing assistant configuration. Other AI settings modules, such as guardrails, supported models, organization configuration, and quick actions, remain separate concerns and should be referenced through their own contracts rather than folded into this submission type.

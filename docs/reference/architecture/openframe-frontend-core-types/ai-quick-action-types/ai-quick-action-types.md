# Ai Quick Action Types

The Ai Quick Action Types module defines the shared form contract for configuring AI quick actions in the Customer AI and Mingo AI settings experiences. It combines a Zod runtime schema with a TypeScript interface so form input can be validated at runtime and consumed consistently by the quick-action editor.

The module is intentionally small: it owns the shape and validation rules for one quick action and the collection-level settings required by the editor. It does not persist data, call an API, render UI, or provide default quick-action content.

## Module Location

The implementation is located at `apps/web/src/app/(app)/settings/ai-settings/types/quick-action.types.ts`.

[View the Ai Quick Action Types source](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/ai-settings/types/quick-action.types.ts)

## Responsibilities

The Ai Quick Action Types module has four responsibilities:

1. Define the required and optional fields for a quick-action form row.
2. Enforce non-empty action names and instructions with Zod.
3. Infer `QuickActionFormValue` from the runtime schema so validation and static typing stay aligned.
4. Define `QuickActionsFormValues`, the collection-level contract expected by `AiSettingsQuickActionsEditor`.

It does not define the persisted `AiQuickAction` domain model. That broader settings model belongs to the Ai Settings Types module. This module instead describes the editable form representation used by the settings UI.

## Architecture Overview

The module sits at the boundary between form state, runtime validation, and the AI settings editor. The editor supplies or updates collection-level values, while the schema validates each editable action before the values are submitted or transformed into a broader AI configuration.

```mermaid
flowchart LR
    CustomerForm["Customer AI settings form"] --> FormContract["QuickActionsFormValues"]
    MingoForm["Mingo AI settings form"] --> FormContract
    FormContract --> Editor["AiSettingsQuickActionsEditor"]
    Editor --> ActionValue["QuickActionFormValue"]
    ActionValue --> Schema["quickActionSchema"]
    Schema --> Zod["Zod runtime validation"]
    Editor --> Config["AI configuration submission"]
```

## Core Types

### Quick Action Form Value

`QuickActionFormValue` is inferred from `quickActionSchema`:

```typescript
export type QuickActionFormValue = z.infer<typeof quickActionSchema>;
```

The inferred value has the following fields:

| Field | Type | Required | Validation or Meaning |
| --- | --- | --- | --- |
| `id` | `string` or `undefined` | No | Optional identifier for an existing action. New unsaved actions may omit it. |
| `name` | `string` | Yes | Must contain at least one character. An empty value produces `Action name is required`. |
| `instructions` | `string` | Yes | Must contain at least one character. An empty value produces `Action instructions are required`. |
| `iconName` | `string`, `null`, or `undefined` | No | Optional library glyph key. `null` explicitly represents an action without an icon. |

The schema uses `z.string().min(1)` for the required text fields. This rejects an empty string, while whitespace-only values remain technically valid because the current schema does not trim input before applying the minimum-length check.

### Quick Actions Form Values

`QuickActionsFormValues` is the collection-level interface consumed by the editor:

```typescript
export interface QuickActionsFormValues {
  quickActions: QuickActionFormValue[];
  quickActionsIsDefault: boolean;
}
```

Its fields are:

- `quickActions`: an array of validated or validation-ready quick-action form values.
- `quickActionsIsDefault`: a flag that mirrors `AgentAiConfig.quickActionsIsDefault`. When `true`, the editor hides the custom-action editor and retains hub defaults.

The interface deliberately models the editor state rather than an API response. It therefore allows optional identifiers and icon values appropriate for create, edit, and icon-clearing interactions.

## Runtime Validation

The exported `quickActionSchema` is the runtime source of truth for an individual action:

```typescript
export const quickActionSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(1, 'Action name is required'),
  instructions: z.string().min(1, 'Action instructions are required'),
  iconName: z.string().nullable().optional(),
});
```

Validation behavior is deterministic:

- Missing `name` or `instructions` fails because both properties are required by the object schema.
- An empty `name` fails with `Action name is required`.
- An empty `instructions` value fails with `Action instructions are required`.
- Missing `id` is valid.
- Missing `iconName`, `null`, and a string icon key are valid.
- Additional object properties are subject to Zod's normal object behavior and should not be treated as part of the documented form contract.

The schema can be used for a single row or composed by a form layer for the `quickActions` array. The collection interface itself does not add a second runtime validator for `quickActionsIsDefault` or the array.

## Data Flow

The typical lifecycle moves from editable form state through row validation and into the broader AI configuration flow.

```mermaid
flowchart TD
    Start["User opens AI settings"] --> Defaults["Load custom actions or hub defaults"]
    Defaults --> FormState["Build QuickActionsFormValues"]
    FormState --> Edit["Edit name, instructions, or icon"]
    Edit --> Validate["Validate with quickActionSchema"]
    Validate -->|"Valid"| Submit["Submit AI configuration"]
    Validate -->|"Invalid"| Errors["Show field validation errors"]
    Errors --> Edit
    Submit --> Persisted["Persist or apply AI configuration"]
```

The `quickActionsIsDefault` flag changes the path before editing: when it is `true`, the UI can retain hub defaults and hide the custom quick-action editor. When it is `false`, the `quickActions` array represents the editable custom actions.

## Component Interaction

The module is shared by two settings contexts, as indicated by its source comment: Customer AI and Mingo AI. Both contexts can use the same row schema and collection contract without duplicating validation rules.

```mermaid
sequenceDiagram
    participant Customer as Customer AI form
    participant Mingo as Mingo AI form
    participant Contract as QuickActionsFormValues
    participant Schema as quickActionSchema
    participant Editor as Quick action editor
    Customer->>Contract: Provide collection form values
    Mingo->>Contract: Provide collection form values
    Contract->>Editor: Expose actions and default-mode flag
    Editor->>Schema: Validate edited action
    Schema-->>Editor: Return parsed value or validation errors
    Editor-->>Customer: Report state to Customer AI form
    Editor-->>Mingo: Report state to Mingo AI form
```

The contract is shared, but this file does not establish which form owns persistence or which transport is used. Those responsibilities belong to the consuming settings hooks and services.

## Process Rules

### Creating an Action

1. Start with a value containing `name` and `instructions`.
2. Omit `id` until the action has an existing identifier, if the consuming API requires one.
3. Provide `iconName` only when the selected glyph should be retained.
4. Validate the row with `quickActionSchema`.
5. Add the valid row to `quickActions` and submit it through the owning AI settings flow.

### Editing an Action

1. Preserve the existing `id` when editing a persisted action.
2. Update the editable text or icon fields.
3. Re-run schema validation before submission.
4. Keep `quickActionsIsDefault` aligned with whether custom actions are active.

### Removing an Icon

`iconName` supports three states:

- `undefined`: no icon value was supplied by the form.
- `null`: the form explicitly represents an action without an icon.
- `string`: a library glyph key was selected.

Consumers should preserve this distinction when their update behavior differentiates between an omitted field and an explicit clear operation.

## Dependency Boundary

The only direct dependency in this file is Zod, imported as `z`. Zod supplies both the runtime object schema and the `z.infer` utility used to derive `QuickActionFormValue`.

```mermaid
flowchart LR
    ZodLibrary["Zod"] --> RuntimeSchema["quickActionSchema"]
    RuntimeSchema --> InferredType["QuickActionFormValue"]
    InferredType --> CollectionContract["QuickActionsFormValues"]
    CollectionContract --> SettingsEditor["AI settings editor"]
```

The module also references the conceptual `AgentAiConfig.quickActionsIsDefault` field in its documentation. That reference describes the alignment required by the form contract; it does not import the broader configuration type.

## Design Considerations

### Schema And Type Alignment

Deriving `QuickActionFormValue` with `z.infer` avoids maintaining a separate interface that could drift from validation behavior. Changes to the schema automatically change the inferred row type.

### Optional Identifier

The optional `id` supports both new and existing actions. A form can create a draft action before the backend assigns an identifier, then retain the identifier for later updates.

### Nullable Icon

The nullable optional `iconName` field supports both an absent value and an explicit no-icon value. This is useful for forms that need to clear an icon without confusing that operation with an untouched field.

### Default-Mode Flag

`quickActionsIsDefault` is kept outside each row because it controls the collection's editing mode, not an individual action. Keeping it at collection level prevents duplicated flags and makes the editor visibility decision explicit.

## Extension Guidance

When extending this module:

- Update `quickActionSchema` first when a new row field requires runtime validation.
- Prefer deriving the corresponding TypeScript type from the schema rather than duplicating its shape.
- Keep collection-level behavior on `QuickActionsFormValues` instead of adding it to every action.
- Preserve the distinction between omitted and nullable icon values unless all consumers explicitly normalize them.
- Add validation messages that describe the field and the correction required.
- Check the Customer AI and Mingo AI settings forms before changing the shared contract, because both are documented consumers of this shape.

## Summary

Ai Quick Action Types is the shared type and validation boundary for AI quick-action editing. `quickActionSchema` validates action rows, `QuickActionFormValue` exposes the inferred row type, and `QuickActionsFormValues` packages those rows with the default-mode flag used by the editor. The module contains no persistence or rendering logic, which keeps the contract reusable across the Customer AI and Mingo AI settings experiences.

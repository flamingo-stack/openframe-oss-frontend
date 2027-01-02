# Settings Webhooks Hooks

The Settings Webhooks Hooks module provides the client-side behavior for viewing, creating, and editing workspace webhooks. It combines permission gating with a validated React form, Relay mutations, server-error presentation, signing-secret handling, and list-store updates.

The module contains two focused implementation areas:

- **Webhook Form** — `apps/web/src/app/(app)/settings/webhooks/components/form/use-webhook-form.ts` owns form state, validation, create and update mutations, optimistic list integration through a Relay updater, and success or failure feedback.
- **Webhook Access** — `apps/web/src/app/(app)/settings/webhooks/hooks/use-webhooks-access.ts` determines whether a user may view Settings webhooks, manage them, and whether an action must be disabled because customer-wide access is required.

## Purpose and Scope

Settings Webhooks Hooks sits at the boundary between the Settings user interface and the webhook GraphQL API. It does not render the page itself. Instead, it supplies the state and callbacks that the page and its dialogs need:

- An initialized `react-hook-form` instance for webhook fields.
- Validation through the module's Zod schema and `zodResolver`.
- A single save callback that chooses create or update behavior.
- A saving flag that combines create and update mutation state.
- Access decisions for page visibility and write actions.
- Field-level and form-level handling of API user errors.
- A one-time signing secret handoff after successful webhook creation.

The module is intentionally client-side. Both implementation files opt into client execution because they use React hooks, browser-facing form state, authentication state, and Relay mutations.

## Architecture Overview

```mermaid
flowchart TD
    SettingsPage["Settings Webhooks Page"] --> AccessHook["useWebhooksAccess"]
    SettingsPage --> FormHook["useWebhookForm"]
    AccessHook --> PermissionGate["Permission Gates"]
    AccessHook --> CustomerRequirement["Every Customer Requirement"]
    AccessHook --> AuthStore["Authentication Store"]
    FormHook --> FormState["React Hook Form"]
    FormHook --> Validation["Webhook Form Schema"]
    FormHook --> GuardedSubmit["Guarded Submit"]
    FormHook --> Relay["Relay Mutations"]
    FormHook --> Toast["Toast Feedback"]
    Relay --> GraphQL["Webhook GraphQL API"]
    GraphQL --> ListData["Webhook Endpoint List"]
    GraphQL --> Secret["Issued Signing Secret"]
```

## Access Control

`useWebhooksAccess` returns a `WebhooksAccess` object with three decisions:

| Property | Meaning |
| --- | --- |
| `view` | `loading` while the session is unresolved, `allowed` when `SETTINGS_VIEW` succeeds, or `denied` otherwise. |
| `manage` | Whether create, edit, and signing-secret actions may be exposed. |
| `requires` | An `ActionRequirement` describing the additional requirement for users who are not allowed to act across every customer. |

The hook evaluates two permission gates:

1. `usePermissionOrAdminGate('SETTINGS_VIEW')` controls access to the page.
2. `usePermissionOrAdminGate('SETTINGS_MANAGE')` controls management capability.

Management is only enabled when all of the following are true:

- Settings view access is `allowed`.
- Settings manage access is `allowed`.
- The current user is not visiting as a super user in another workspace.

The hook also calls `useEveryCustomerRequirement('SETTINGS_MANAGE')`. Webhooks receive events for every customer, so a customer-limited person may be able to view the page but cannot safely manage a webhook. The returned requirement gives the UI a reason to disable management actions instead of presenting an action that the API will reject.

```mermaid
flowchart TD
    Session["Session State"] --> ViewGate["SETTINGS_VIEW Gate"]
    Session --> ManageGate["SETTINGS_MANAGE Gate"]
    Session --> SuperUser["Super User Check"]
    ViewGate --> ViewResult{{"View Allowed?"}}
    ViewResult -->|"No"| Denied["view = denied"]
    ViewResult -->|"Loading"| Loading["view = loading"]
    ViewResult -->|"Yes"| Visible["Webhook Page Visible"]
    ManageGate --> ManageResult{{"Manage Allowed?"}}
    SuperUser --> ManageResult
    ManageResult -->|"Yes and not visiting elsewhere"| Manage["manage = true"]
    ManageResult -->|"No"| ReadOnly["manage = false"]
    CustomerRequirement["Every Customer Requirement"] --> ReadOnly
```

## Webhook Form Lifecycle

`useWebhookForm` accepts an optional `webhook`, an `onClose` callback, and an optional `onCreated` callback. The presence of `webhook` selects edit mode; its absence selects add mode.

### Initialization

The form is created with these behaviors:

- `webhookFormSchema` is connected through `zodResolver`.
- `webhookFormValues(webhook)` supplies defaults for either a new or existing endpoint.
- Validation runs in `onTouched` mode. This avoids treating a partially typed address as permanently invalid while the user is still entering it.
- `useGuardedSubmit` wraps the final submit operation.
- `useToast` supplies destructive and success notifications.

The hook returns:

| Return value | Purpose |
| --- | --- |
| `form` | The `react-hook-form` instance used by the form controls. |
| `isSaving` | `true` while either the create or update Relay mutation is in flight. |
| `handleSave` | The guarded submit callback for the dialog or page. |

### Save Decision

`handleSave` delegates validation and submission to `useGuardedSubmit`. Once client validation succeeds, it chooses the mutation based on mode:

- **Add mode:** converts values with `toWebhookInput` and calls `create`.
- **Edit mode:** converts values with `toWebhookInput` and calls `update` with the existing webhook ID.

Invalid client-side values are passed to the guarded submit failure path. Server-side validation is handled separately after Relay receives the response.

```mermaid
flowchart TD
    Save["User Selects Save"] --> Guard["Guarded Submit"]
    Guard --> ClientValidation["Zod and React Hook Form Validation"]
    ClientValidation -->|"Invalid"| Scroll["Scroll to First Invalid Field"]
    ClientValidation -->|"Valid"| Existing{{"Existing Webhook?"}}
    Existing -->|"No"| Create["createWebhookEndpoint"]
    Existing -->|"Yes"| Update["updateWebhookEndpoint"]
    Create --> Errors["Inspect userErrors"]
    Update --> Errors
    Errors -->|"Field Error"| FieldError["Set Form Field Error"]
    Errors -->|"Unscoped Error"| ToastError["Show Error Toast"]
    Errors -->|"No Errors"| Success["Show Success or Secret Handoff"]
```

## Create Flow

The create mutation is `createWebhookEndpoint(input: WebhookEndpointInput!)`. It requests:

- The created `endpoint`, using the `webhookRow_endpoint` fragment.
- `signingSecret`, which is issued only during creation.
- Structured `userErrors` containing `code`, `message`, and an optional `field`.

The Relay updater performs two important tasks:

1. It extracts the returned secret with `takeAnsweredSecret`.
2. It appends the returned endpoint to the root `webhookEndpoints` linked-record list when that list is present.

This keeps the existing list synchronized without requiring a separate refetch. The implementation treats the list as a complete, non-connection list and appends the new endpoint where the API lists it.

After completion:

- If `userErrors` is non-empty, errors are assigned to fields where possible and the save is not considered successful.
- If no secret is returned, the form closes.
- If a secret is returned, the hook calls `onCreated` when supplied, otherwise it closes through `onClose`. The callback receives the webhook name and issued secret through an `IssuedSecret` value so the UI can display the secret once.
- A transport or Relay error produces a destructive toast using `webhookRequestErrorMessage`.

The signing secret is therefore treated as a creation-time result, not as a value that should be redisplayed during ordinary edits.

## Update Flow

The update mutation is `updateWebhookEndpoint(id: ID!, input: WebhookEndpointInput!)`. It requests the updated endpoint fragment and structured `userErrors`, but no signing secret.

After completion:

- Field and unscoped API errors follow the shared refusal path.
- A successful update shows a `Webhook Saved` success toast containing the submitted description.
- The form closes after the success toast is scheduled.
- A transport or Relay error produces a destructive toast using `webhookRequestErrorMessage`.

## Error Handling

The form distinguishes three error classes:

### Client Validation Errors

The Zod schema is responsible for input validation before a mutation is committed. The form uses touched-mode validation because address-like fields are incomplete while typed. The guarded submission flow also supports the invalid-submit path and the module's `scrollToFirstInvalidField` helper.

### API User Errors

The API can return multiple structured `WebhookUserError` values. The `refuse` helper processes each error independently:

- If the API names a known form field, `WEBHOOK_FORM_FIELDS` maps it to a form field and `form.setError` marks it as a server error.
- If no known field is named, the error is shown as a destructive toast.
- If at least one field error is placed, the UI scrolls to the first invalid field.

This preserves field-specific feedback while ensuring unscoped errors remain visible.

### Transport Errors

Network, Relay, or other request failures are converted with `webhookRequestErrorMessage` and shown with the mode-specific failure title:

- `Could not add the webhook` in add mode.
- `Could not save the webhook` in edit mode.

## Data and Dependency Boundaries

The module depends on the following local boundaries:

- Webhook form conversion, defaults, field mapping, and schema come from the Settings webhook utility modules imported by `use-webhook-form.ts`.
- `WebhookRow` supplies the edit-mode endpoint identity and row shape.
- `IssuedSecret` defines the one-time secret handoff shape.
- `takeAnsweredSecret` isolates extraction of the creation response's secret.
- `useGuardedSubmit` coordinates the final submit and invalid-submit paths.
- `scrollToFirstInvalidField` provides focused validation feedback.
- `useAuthStore` provides the current user's super-user status.
- `useEveryCustomerRequirement` describes customer-scope limitations.
- `usePermissionOrAdminGate` evaluates Settings permissions.

The module also consumes the published OpenFrame frontend core package for shared hooks and UI contracts. The repository graph records `@flamingo-stack/openframe-frontend-core` at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`. In this module, the visible shared contracts are `useToast` and `ActionRequirement`.

## Component Interaction Summary

```mermaid
sequenceDiagram
    participant User as "Settings User"
    participant Page as "Webhook Settings UI"
    participant Access as "useWebhooksAccess"
    participant Form as "useWebhookForm"
    participant Relay as "Relay Environment"
    participant API as "Webhook GraphQL API"

    User->>Page: Open webhook settings
    Page->>Access: Read view, manage, and requires
    Access-->>Page: Access decision
    User->>Page: Submit add or edit form
    Page->>Form: Invoke handleSave
    Form->>Form: Validate and convert values
    Form->>Relay: Commit create or update mutation
    Relay->>API: Send GraphQL request
    API-->>Relay: Endpoint, errors, and optional secret
    Relay-->>Form: Complete mutation
    Form-->>Page: Field errors, toast, close, or secret callback
    Page-->>User: Update the visible webhook state
```

## Operational Invariants

Maintainers should preserve these behaviors when changing the module:

1. A user with unresolved view permission must remain in the `loading` state rather than seeing either the page or a refusal.
2. Management must require both Settings view and Settings manage permission.
3. A super user visiting another workspace must not receive client-side management capability.
4. A customer-limited user may view webhook settings, but management actions must communicate the every-customer requirement.
5. A signing secret must only be handed off from a successful create response.
6. Update operations must not assume that a new signing secret is available.
7. Structured API field errors should be attached to the corresponding form field whenever a mapping exists.
8. Unscoped API errors and transport errors must remain visible through destructive feedback.
9. Successful creation should update the existing Relay list when the list is available, avoiding an unnecessary refetch.
10. The save control should use `isSaving` from both mutations to prevent conflicting create and update submissions.

## Maintenance Notes

When extending webhook fields, update the form schema, default-value conversion, input conversion, and field mapping together. When adding a server error field, ensure it is represented in `WEBHOOK_FORM_FIELDS`; otherwise the refusal path will correctly fall back to a toast rather than incorrectly assigning the error.

When changing access rules, keep the distinction between page visibility and management capability. Webhooks are customer-wide event sources, so customer scope and workspace context are part of the authorization model rather than merely UI concerns.

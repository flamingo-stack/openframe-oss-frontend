# Ai Customer Assistant Form Types

The Ai Customer Assistant Form Types module defines the form contract and submission boundary for the global customer-facing AI assistant settings screen. It combines customer-view presentation fields with shared AI-logic fields, validates them with Zod, initializes them from persisted records, and converts valid form values into the two backend payloads required by the save flow.

The module also owns the option contract for `useCustomerAiAssistantForm`. That hook coordinates React Hook Form state with a separately persisted assistant avatar. Text and AI settings are submitted through the caller's save mutations; avatar changes are staged locally and committed only after a saved `ClientView` identifier is available.

## Module Location and Scope

The module is implemented in `apps/web/src/app/(app)/settings/ai-settings/hooks/use-customer-ai-assistant-form.ts` and consumes the customer-assistant type and conversion definitions in `apps/web/src/app/(app)/settings/ai-settings/types/customer-ai-assistant.types.ts`.

Its public hook option contract is `UseCustomerAiAssistantFormOptions`:

| Field | Type | Purpose |
| --- | --- | --- |
| `aiConfig` | `AgentAiConfig` | Persisted AI provider, model, answer-style, prompt, and quick-action configuration. |
| `view` | `ClientView` | Persisted customer-facing name, avatar, and accent color. |
| `onSubmit` | `(payload: CustomerAiAssistantSubmit, commitAvatar: CommitAvatar) => void` | Receives validated settings and a deferred avatar commit function. |

The hook returns the following operational surface:

| Return value | Role |
| --- | --- |
| `form` | React Hook Form instance configured with the customer-assistant schema. |
| `avatarUrl` | Current persisted or local-preview avatar URL. |
| `handleAvatarChange(file)` | Stages a new file and displays an object-URL preview. |
| `handleAvatarRemove()` | Stages removal of a persisted avatar or clears a local selection. |
| `handleSubmit(event?)` | Runs validation, maps values to backend inputs, and invokes `onSubmit`. |

## Architecture Overview

The form is a composition boundary rather than a data-fetching service. The caller supplies the current AI configuration and client view, while the hook manages transient form and avatar state. The resulting settings payload contains separate `ai` and `view` objects because the backend persists those concerns independently.

```mermaid
flowchart TD
    Inputs["Persisted AgentAiConfig and ClientView"] --> Defaults["getCustomerAiAssistantDefaults"]
    Defaults --> Form["React Hook Form"]
    Form --> Schema["customerAiAssistantSchema"]
    Schema --> Mapping["toCustomerAiAssistantSubmit"]
    Mapping --> Submit["onSubmit with AI and view payloads"]
    ViewState["ClientView avatar"] --> AvatarState["Local avatar state and preview"]
    AvatarState --> Commit["Deferred commitAvatar"]
    Submit --> Save["Caller saves settings"]
    Save --> Commit
    Commit --> ImageApi["Authenticated image endpoint"]
```

## Form Contract

`CustomerAiAssistantFormValues` is inferred from `customerAiAssistantSchema`. The schema contains two customer-view fields and the shared AI-logic shape:

| Field | Validation or behavior |
| --- | --- |
| `assistantName` | Required non-empty string. |
| `accentColor` | Required three- or six-digit hexadecimal color, including the leading `#`. |
| `llmProvider` | One of `ANTHROPIC`, `OPENAI`, or `GOOGLE_GEMINI`. |
| `providerModel` | Required non-empty provider model name. |
| `answerStyle` | One of `SHORT`, `STANDARD`, `DETAILED`, or `CUSTOM`. |
| `customPrompt` | Optional in the field shape, but required when `answerStyle` is `CUSTOM`. |
| `quickActionsIsDefault` | Selects OpenFrame defaults versus organization-specific quick actions. |
| `quickActions` | Array of validated quick-action records. |

The conditional custom-prompt rule is applied at the object level. This ensures that changing the answer style to `CUSTOM` cannot produce a valid submission with only whitespace or no custom prompt.

The shared AI fields come from `aiLogicShape`, which is also used by the administrative AI settings form. This keeps provider, model, answer-style, prompt, and quick-action behavior consistent across the customer and administrator screens while allowing this module to add customer-view fields.

## Defaults and Normalization

`getCustomerAiAssistantDefaults(aiConfig, view)` merges two persisted records into one form model:

1. `assistantName` and `accentColor` come from `ClientView`.
2. Provider, model, answer style, custom prompt, default-action mode, and quick actions come from `AgentAiConfig` through `getAiLogicDefaults`.
3. A missing persisted answer style becomes `STANDARD`.
4. A missing custom prompt becomes an empty string.
5. When default quick actions are active, the form starts with an empty editable quick-action array. Hub-provided actions remain conceptually read-only and are not sent as organization-owned rows.
6. When custom quick actions are active, persisted actions are mapped into editable rows, including a nullable `iconName`.

This normalization allows the UI to work with complete form values even when the API returns nullable or mode-dependent fields.

## Submission Mapping

`toCustomerAiAssistantSubmit` produces the two-part `CustomerAiAssistantSubmit` contract:

```typescript
interface CustomerAiAssistantSubmit {
  ai: AgentAiConfigInput;
  view: ClientViewInput;
}
```

The `ai` object is created by `toAgentAiConfigInput`:

- It always includes the provider, model, answer style, and default-action mode.
- It includes `customPrompt` only for the `CUSTOM` answer style.
- It omits `quickActions` while default actions are active so the backend remains the owner of the Product Hub action list.
- It includes the edited quick-action array when organization-specific actions are active.

The `view` object contains only `assistantName` and `accentColor`. The avatar is intentionally excluded because it is persisted through a separate authenticated REST endpoint rather than the GraphQL configuration input.

## Avatar Lifecycle

Avatar state has a different lifecycle from form fields. The hook keeps three refs for transient work:

- `pendingFileRef` stores a newly selected file until the caller's settings save has completed.
- `pendingRemovalRef` records whether a persisted avatar should be deleted.
- `previewUrlRef` stores the browser object URL so it can be revoked promptly.

A new file is previewed immediately with `URL.createObjectURL`. Selecting another file revokes the previous preview first. Removing an avatar clears the preview and only schedules a backend deletion when `view.assistantAvatar` already exists; removing an unsaved local selection does not issue a delete request.

The commit function captures the selected file and removal flag when Save is pressed. It does not reread those refs after the settings save resolves. This protects a newer user selection from being lost while an earlier upload is in flight.

```mermaid
sequenceDiagram
    participant User
    participant Form as Form Hook
    participant Save as Settings Save
    participant API as Image API
    User->>Form: Choose avatar file
    Form->>Form: Store file and create preview
    User->>Form: Press Save
    Form->>Save: Submit AI and view payloads plus commit function
    Save-->>Form: Return saved ClientView identifier
    Form->>API: Upload or delete using saved identifier
    API-->>Form: Return image result
    Form->>Form: Clear matching staged state and refresh avatar URL
```

On upload success, the hook clears the staged file only if it is still the file that was uploaded. It then adds a timestamp-based cache-busting value to the resolved image URL, ensuring that a browser does not reuse an older response from the same image endpoint. Success and failure are surfaced through the shared toast mechanism; upload or deletion errors are allowed to reject the commit operation.

## Synchronization and Race Prevention

The hook uses two independent synchronization keys:

- The form key combines `aiConfig.id`, `aiConfig.updatedAt`, `view.id`, and `view.updatedAt`. A change resets React Hook Form defaults, including after a first save creates records or after a refetch returns updated records.
- The avatar key combines `view.id` and `view.updatedAt`. A change resets the avatar URL and staged avatar state because the persisted `ClientView` is now authoritative.

Keeping these keys separate is important. The AI configuration and client view may refetch while an avatar upload is waiting for the newly saved view identifier. Resetting avatar state on every AI-config update would discard the staged file and replace its preview with the old persisted image.

```mermaid
flowchart TD
    Change["Configuration or view changes"] --> FormKey["Compare form synchronization key"]
    FormKey -->|"Changed"| ResetForm["Reset form defaults"]
    FormKey -->|"Unchanged"| KeepForm["Keep current form edits"]
    Change --> ViewKey["Compare avatar synchronization key"]
    ViewKey -->|"Changed"| ResetAvatar["Clear preview and staged avatar"]
    ViewKey -->|"Unchanged"| KeepAvatar["Preserve staged avatar"]
```

The hook also revokes any outstanding object URL on unmount. This prevents browser-side object-URL resources from accumulating during repeated avatar selections.

## Save Process

The expected save sequence is:

1. Render the hook with the current `AgentAiConfig` and `ClientView`.
2. Edit customer-facing and AI-logic fields.
3. Optionally select or remove an avatar. The change remains local.
4. Invoke `handleSubmit`.
5. React Hook Form validates against the Zod schema.
6. Valid values are mapped to `CustomerAiAssistantSubmit`.
7. The hook passes the mapped payload and a captured `commitAvatar` function to `onSubmit`.
8. The caller saves the AI configuration and client view, potentially in parallel.
9. After the save produces a usable `ClientView` identifier, the caller invokes `commitAvatar(savedViewId)`.
10. The image endpoint uploads or deletes the avatar, and the hook updates local state and displays a success toast.

An invalid form stops at step five. An avatar operation failure does not silently become a successful settings save: the commit function propagates the error to its caller.

## Integration Boundaries

### React Hook Form and Zod

`useForm` is initialized with `CustomerAiAssistantFormValues`, `zodResolver(customerAiAssistantSchema)`, and normalized defaults. The hook delegates field registration, validation state, and event handling to React Hook Form rather than duplicating validation logic.

### Settings Type Models

`AgentAiConfig` represents AI behavior persisted for the CLIENT agent. `ClientView` represents customer-facing presentation data and owns the persisted avatar reference. Their corresponding input models are combined only at the submission boundary.

### Authenticated Image Operations

`uploadWithAuth` and `deleteWithAuth` are used for the endpoint `/api/client-agent-settings/{clientViewId}/image`. The identifier is supplied at commit time, not render time, because a tenant may not have a default `ClientView` before the first save.

### Toast Feedback

`useToast` provides user-visible success notifications for avatar upload and removal. The hook does not display a success notification for the text or AI settings save because that result belongs to the `onSubmit` owner.

## Maintenance Guidance

When changing this module:

- Keep avatar persistence separate from `CustomerAiAssistantSubmit` unless the backend contract changes as well.
- Preserve capture-at-submit behavior for pending avatar refs; reading mutable refs after an asynchronous save can lose newer selections.
- Update both the schema and the default-to-submit mapping when adding a form field.
- Preserve the distinction between OpenFrame default quick actions and organization-owned quick actions.
- Keep form synchronization independent from avatar synchronization so an AI-config refetch cannot erase a staged image.
- Revoke object URLs whenever a preview is replaced, removed, or the hook unmounts.
- Treat `view.id` as potentially empty until the first successful settings save.

## Source Reference

The hook implementation is available in the repository source: [use-customer-ai-assistant-form.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/ai-settings/hooks/use-customer-ai-assistant-form.ts).

The associated form schema and conversion functions are defined in [customer-ai-assistant.types.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/ai-settings/types/customer-ai-assistant.types.ts).
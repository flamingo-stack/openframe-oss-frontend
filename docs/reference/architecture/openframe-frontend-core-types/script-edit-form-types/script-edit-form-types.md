# Script Edit Form Types

## Overview

The Script Edit Form Types module provides the form orchestration hook for creating and editing scripts in the web application. Its core component, `useEditScriptForm`, combines React Hook Form state, Zod validation, Relay mutations, navigation, toast notifications, and invalid-field handling behind one form-facing API.

The hook supports two modes:

- **Create mode**: initializes visible argument and environment-variable rows, submits a new script, and navigates to the created script when the mutation returns an identifier.
- **Edit mode**: initializes the shared edit defaults, requires an existing script identifier, submits an update, and returns to the script details route after success.

The implementation is located at [`use-edit-script-form.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/(app)/scripts/script/hooks/use-edit-script-form.ts).

## Responsibilities

The module owns the form-level concerns that should remain consistent across the script editor:

1. **Mode-aware initialization** — selects create or edit defaults from `isEditMode`.
2. **Validation** — extends the shared script schema so script content is required and category is not a validation gate.
3. **Form lifecycle** — configures React Hook Form with the Zod resolver and `onChange` validation.
4. **Payload conversion** — delegates conversion from form data to the native script write input to `formToWriteInput`.
5. **Mutation selection** — commits either the create or update Relay mutation.
6. **User feedback** — reports success and failure through toast notifications.
7. **Navigation** — routes to the created or updated script after a successful mutation.
8. **Invalid-field recovery** — reports validation messages and scrolls to the first invalid field when saving fails locally.

## Architecture Overview

The hook is an orchestration boundary rather than a data model. Shared types define the form data and defaults, the shared mapper converts that data into an API payload, and Relay owns the network mutation lifecycle.

```mermaid
flowchart LR
    Editor["Script Editor"] --> Hook["useEditScriptForm"]
    Hook --> Form["React Hook Form"]
    Hook --> Schema["Extended Zod Schema"]
    Hook --> Mapper["formToWriteInput"]
    Mapper --> Payload["Script Write Input"]
    Payload --> Create["createScriptMutation"]
    Payload --> Update["updateScriptMutation"]
    Create --> Feedback["Toast and Navigation"]
    Update --> Feedback
    Form --> Invalid["Validation Error Handler"]
    Invalid --> Feedback
```

## Public Contract

### UseEditScriptFormOptions

`useEditScriptForm` accepts an options object with two fields:

| Field | Type | Meaning |
| --- | --- | --- |
| `scriptId` | `string \| null` | Identifier of the script being edited. It is required for an update and ignored for creation. |
| `isEditMode` | `boolean` | Selects edit behavior when true and create behavior when false. |

### Return Value

The hook returns three values:

| Value | Role |
| --- | --- |
| `form` | The React Hook Form instance for `EditScriptFormData`, including registration, values, errors, and field operations. |
| `isSubmitting` | `true` while either the create or update Relay mutation is in flight. |
| `handleSave` | A callback that validates the form and, when valid, starts the appropriate mutation. |

Consumers can therefore render fields using `form`, disable save controls with `isSubmitting`, and bind the save action to `handleSave` without implementing mutation branching themselves.

## Form Initialization

The form is created with `useForm<EditScriptFormData>` and uses `zodResolver(editScriptFormSchema)`.

### Edit Defaults

Edit mode uses `EDIT_SCRIPT_DEFAULT_VALUES`, imported from the shared edit-script types. This keeps the hook aligned with the canonical shape used by the script editor and by record-seeding logic.

### Create Defaults

Create mode starts from the shared defaults and adds one empty row for each repeatable input:

- Argument row: `arg-0`
- Environment-variable row: `env-0`

Both rows contain empty `key` and `value` fields. The rows are intentionally visible before the user adds content. Empty rows are removed later by the write-input mapping stage rather than being sent as meaningful script parameters.

```mermaid
flowchart TD
    Mode["isEditMode"] --> Decision{{"Edit mode?"}}
    Decision -->|"Yes"| EditDefaults["EDIT_SCRIPT_DEFAULT_VALUES"]
    Decision -->|"No"| CreateDefaults["Shared defaults plus empty argument and env-var rows"]
    EditDefaults --> FormState["React Hook Form state"]
    CreateDefaults --> FormState
```

## Validation Model

The hook derives `editScriptFormSchema` from the shared `editScriptSchema` rather than replacing the shared schema entirely.

### Script Content

`script_body` is explicitly extended with a minimum length of one character. The validation message is `Please add script content`. This ensures that an empty script produces a normal form error and can drive the editor's syntax-error or required-content state.

### Category Compatibility

The hook adds `category: z.string()` to the form schema. The category field is not used as a native API concept in this flow, so it is retained in the form shape for compatibility but is not treated as a required business validation gate.

### Validation Timing

The form uses `mode: 'onChange'`. This gives React Hook Form ownership of the validation lifecycle:

- a save attempt can trigger validation and display errors;
- changing an invalid field causes it to be re-evaluated immediately;
- a field that becomes valid clears its error without a separate manual `clearErrors` call.

The hook deliberately does not read `form.formState` during its own render. The page can hold the hook while a child component seeds the form from a loaded record, and avoiding a parent-level `formState` subscription prevents an unnecessary parent update during that render-sensitive write.

## Save Flow

`handleSave` invokes React Hook Form's `handleSubmit` with two callbacks:

- `onSubmit` for valid data;
- an inline error callback for invalid data.

The invalid-data path extracts available messages from the error objects, shows a `Cannot save yet` destructive toast, and calls `scrollToFirstInvalidField()` so the user is taken to the first problem area.

```mermaid
flowchart TD
    Save["User activates Save"] --> Validate["React Hook Form validation"]
    Validate --> Valid{{"Valid form?"}}
    Valid -->|"No"| Messages["Collect validation messages"]
    Messages --> ToastInvalid["Show Cannot save yet toast"]
    ToastInvalid --> Scroll["Scroll to first invalid field"]
    Valid -->|"Yes"| Convert["Run formToWriteInput"]
    Convert --> Branch{{"Edit mode with script ID?"}}
    Branch -->|"Yes"| Update["Commit update mutation"]
    Branch -->|"No"| Create["Commit create mutation"]
```

## Mutation Behavior

### Update Path

The update branch is selected only when both conditions are true:

- `isEditMode` is true;
- `scriptId` is truthy.

The mapped write input is combined with the identifier and passed as the mutation's `input` variable. On completion, the hook shows a success toast and calls `safeBackOrReplace` with the script details route. This preserves the expected back-navigation behavior while providing a replacement route when browser history cannot be used safely.

If Relay reports an error, the hook converts it with `getRelayErrorMessage`, using `Failed to update script` as the fallback, and shows a destructive error toast.

### Create Path

All other cases use the create mutation. The mapped input is passed directly as the mutation's `input` variable.

On completion, the hook shows a success toast and reads the new identifier from `response.createScript?.id`:

- when an identifier is returned, it replaces the current route with the new script's details route;
- when no identifier is returned, it replaces the route with the scripts list route.

Relay errors are converted with `getRelayErrorMessage`, using `Failed to create script` as the fallback, and displayed in a destructive error toast.

```mermaid
sequenceDiagram
    participant User as User
    participant Hook as Script Edit Form Types
    participant Relay as Relay Mutation
    participant Router as Next Router
    participant Toast as Toast System
    User->>Hook: Activate Save
    Hook->>Hook: Validate and map form data
    alt Update mode with script ID
        Hook->>Relay: Commit update
        Relay-->>Hook: Completion or error
        Hook->>Toast: Report update result
        Hook->>Router: Navigate to script details
    else Create mode or missing edit ID
        Hook->>Relay: Commit create
        Relay-->>Hook: Completion or error
        Hook->>Toast: Report create result
        Hook->>Router: Navigate to details or list
    end
```

## Dependency Responsibilities

| Dependency | Responsibility in This Module |
| --- | --- |
| `useToast` from the OpenFrame frontend core package | Presents success, validation, and mutation-error feedback. |
| `zodResolver` | Adapts the Zod schema to React Hook Form validation. |
| `useRouter` from Next.js | Replaces the route after successful creation and handles the create fallback route. |
| `useCallback` | Stabilizes submission and save callbacks for consumers. |
| `useForm` from React Hook Form | Owns field registration, values, validation, and submission handling. |
| `useMutation` from Relay | Commits typed create and update GraphQL mutations and exposes pending state. |
| `editScriptSchema` and `EditScriptFormData` | Supply the shared form contract and baseline validation. |
| `formToWriteInput` | Converts editor form data into the native script write payload and filters empty repeatable rows. |
| `safeBackOrReplace` | Returns to the updated script safely after an edit. |
| `routes` | Builds script details and list URLs. |
| `scrollToFirstInvalidField` | Restores focus context after a failed save attempt. |
| `getRelayErrorMessage` | Produces user-facing mutation error text. |

The hook consumes `@flamingo-stack/openframe-frontend-core` as part of the OpenFrame frontend core dependency and uses the repository's local script GraphQL operations and shared script utilities for the application-specific behavior.

## State and Concurrency

The returned `isSubmitting` flag is the logical OR of the Relay pending flags:

```text
isSubmitting = isCreating || isUpdating
```

This gives the editor one state value for disabling duplicate saves or showing a loading indicator. The hook does not maintain a second submission state, so Relay remains the source of truth for mutation progress.

The create and update mutations are instantiated independently. Mode selection occurs in the submit callback, which means rendering the hook prepares both typed mutation handles while the actual network operation is chosen only after validation succeeds.

## Error Handling Matrix

| Stage | Condition | User Feedback | Navigation |
| --- | --- | --- | --- |
| Local validation | Required data is missing or invalid | `Cannot save yet` toast with collected messages | Scrolls to the first invalid field |
| Update mutation | Relay update fails | Destructive toast with mapped error or `Failed to update script` | Remains on the editor |
| Create mutation | Relay create fails | Destructive toast with mapped error or `Failed to create script` | Remains on the editor |
| Update success | Update completes | Success toast: `Script updated successfully` | Safe back or replace to script details |
| Create success with ID | Create completes and returns an ID | Success toast: `Script created successfully` | Replace with script details |
| Create success without ID | Create completes without an ID | Success toast: `Script created successfully` | Replace with scripts list |

## Integration Guidance

A script editor using this hook should:

1. Pass the current `scriptId`, or `null` when creating a script.
2. Pass the actual edit-mode boolean rather than inferring it from a possibly incomplete record.
3. Register all fields against the returned `form` instance.
4. Bind the save control to `handleSave`.
5. Use `isSubmitting` to prevent duplicate submission and communicate progress.
6. Allow the form to expose the initial argument and environment-variable rows in create mode.
7. Keep payload-specific filtering in `formToWriteInput` rather than duplicating it in UI components.

The hook assumes that the surrounding editor is responsible for loading an existing script and seeding the form. Its own deliberate lack of a render-time `formState` subscription supports that separation of responsibilities.

## Process Invariants

The following behaviors are intentional and should be preserved when modifying the module:

- Empty script content cannot be submitted.
- Category does not block submission merely because it is absent as a native API concept.
- Create mode exposes one argument row and one environment-variable row immediately.
- Empty repeatable rows are filtered during payload conversion.
- An edit without a usable `scriptId` falls back to the create branch by design of the current conditional.
- Validation errors are reported before any Relay mutation is committed.
- Mutation errors do not navigate away from the editor.
- Successful mutations always show a success toast before navigation is requested.
- The page receives one combined pending flag for both mutation types.

## Maintenance Considerations

When changing the form contract, update the shared edit-script types and mapper along with this hook. When changing mutation fields or response shapes, update the generated Relay types and the corresponding GraphQL operation. When changing routes, preserve the distinction between the post-update details route and the post-create fallback to the scripts list.

Changes to validation should also be checked against the `handleSave` error path. The path assumes that Zod-derived errors expose user-facing `message` values; introducing validation errors without messages will correctly fall back to `Please fill in all required fields.` but will provide less specific feedback.

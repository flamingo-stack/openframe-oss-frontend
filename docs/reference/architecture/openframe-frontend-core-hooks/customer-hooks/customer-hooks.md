# Customer Hooks

## Overview

The Customer Hooks module coordinates customer administration flows in the OpenFrame web application. It provides the client-side contracts for creating and editing customers, loading and saving customer-specific Windows lock-screen messages, managing customer logos, and converting organization records into the customer shape used by customer-related UI.

The module is located under `apps/web/src/app/(app)/customers/hooks/` and is part of the application-specific hook layer. It combines React Hook Form, Zod validation, React Query, Relay, authenticated upload requests, router navigation, and shared customer-query invalidation.

The module is deliberately split by responsibility:

- `use-customer-form.ts` owns the complete create and edit save transaction.
- `use-customer-lock-screen-message.ts` reads and writes the optional Windows MDM lock-screen message.
- `use-customer-logo.ts` manages immediate logo changes in edit mode and deferred uploads in create mode.
- `use-customers.ts` defines customer-facing read models and maps organization nodes into those models.

## Architecture Overview

```mermaid
flowchart TD
    CustomerPage["Customer create or edit page"] --> FormHook["useCustomerForm"]
    CustomerPage --> LogoHook["useCustomerLogo"]
    CustomerPage --> LockHook["useCustomerLockScreenMessage"]
    CustomerPage --> ListModel["Customer and OrganizationNode models"]
    FormHook --> DetailsHook["useCustomerDetails"]
    FormHook --> MutationHooks["Create and update customer mutations"]
    FormHook --> FormMapping["Form schema and record mappers"]
    FormHook --> QueryInvalidation["Customer query invalidation"]
    LogoHook --> AuthUpload["Authenticated image upload API"]
    LogoHook --> QueryInvalidation
    LockHook --> WindowsGate["Windows MDM feature gate"]
    LockHook --> Relay["Relay query and mutation"]
    ListModel --> OrganizationReads["Organization and assignment reads"]
```

The hooks share the customer organization as their source of truth, but they use different transport mechanisms for distinct operations:

| Concern | Hook | Transport or state mechanism | Persistence timing |
| --- | --- | --- | --- |
| Customer fields | `useCustomerForm` | React Hook Form, Zod, customer mutations | On Save |
| AI configuration | `useCustomerForm` through an imperative panel handle | Panel validation and commit handles | During Save, after the customer record |
| General guardrails | `useCustomerForm` through an imperative panel handle | Panel validation and commit handles | During Save, after the customer record |
| Device guardrails | `useCustomerForm` through an imperative panel handle | Panel validation and commit handles | During Save, after customer-query invalidation |
| Customer logo | `useCustomerLogo` | Authenticated upload and delete requests | Immediately in edit mode, after customer creation in create mode |
| Windows lock-screen message | `useCustomerLockScreenMessage` | Relay query and mutation | Independently, when committed by the caller |
| Customer list representation | `use-customers.ts` | Organization read mapping | Read-time transformation |

## Customer Form Orchestration

### Responsibilities

`useCustomerForm` is the orchestration boundary for the customer editor. It returns the form instance, the loaded organization, edit-mode state, loading and missing-record state, validation visibility, a save callback, and refs for auxiliary configuration panels.

Its options are:

- `organizationId`: `null` for create mode or an organization identifier for edit mode.
- `flushPendingLogo`: a callback that uploads a logo selected before a new organization existed.
- `onInvalid`: an optional callback that lets the page activate the Details panel when validation fails elsewhere in the editor.

The hook uses `useCustomerDetails` to distinguish a paused or unavailable query from an actually missing customer. The `customerLoaded` flag is therefore important: an edit form must not treat a temporarily absent organization as an empty record and overwrite real data with blank values.

### Form Initialization and Seeding

The form is created with:

- `CUSTOMER_FORM_DEFAULT_VALUES` as its initial state.
- `customerFormSchema` through `zodResolver`.
- `onChange` validation mode, so errors can clear as soon as fields become valid.
- `shouldFocusError: false`, because the application owns scrolling within its overflow-controlled shell.

When the organization query produces a record, `recordToForm` converts it to form data and `useSeedForm` seeds the form. The seed is memoized by organization reference because the module explicitly disables compiler memoization and the seeding helper compares the seed by reference.

The hook also tracks `showErrors`. Inline errors remain hidden on a pristine form and become visible after the first invalid Save attempt.

### Save Pipeline

The save pipeline is intentionally ordered. It validates auxiliary panels before writing the main record, saves the customer, completes deferred logo work, commits optional configuration, invalidates customer reads, and finally commits device guardrails.

```mermaid
sequenceDiagram
    participant Page as "Customer page"
    participant Form as "useCustomerForm"
    participant Panel as "Auxiliary panels"
    participant API as "Customer mutation API"
    participant Logo as "Pending logo upload"
    participant Cache as "Customer query cache"
    participant Router as "Application router"

    Page->>Form: handleSave()
    Form->>Form: Validate form with React Hook Form and Zod
    Form->>Panel: Validate AI and device guardrails handles
    Panel-->>Form: Validation result
    Form->>API: Create or update organization
    API-->>Form: Saved organization identifier
    Form->>Logo: Flush pending logo when creating
    Logo-->>Form: Upload result or warning
    Form->>Panel: Commit AI and general guardrails
    Panel-->>Form: Commit result
    Form->>Cache: Invalidate customer queries
    Form->>Panel: Commit device guardrails
    Panel-->>Form: Commit result
    Form->>Router: Navigate to customer details or customer list
```

The detailed behavior is:

1. A synchronous `inFlightRef` prevents same-tick double submission. This is stronger than relying only on `formState.isSubmitting`, which changes after a render.
2. The AI configuration handle is validated first when mounted. Failure produces a destructive toast and prevents the customer write.
3. The device guardrails handle is validated before the customer write. Its lock-screen validation therefore blocks an invalid Save.
4. `formToWriteInput` maps form data to the write payload and preserves fields that are not directly represented by the form through `toPreservedFields`. New customers use `DEFAULT_PRESERVED_FIELDS`.
5. Edit mode calls `updateOrganization`. Create mode calls `createOrganization` and extracts the new identifier from either `organizationId` or `id`.
6. A pending logo is flushed after a successful create. Logo failure is a warning and does not invalidate the newly created customer.
7. AI and general guardrail commits occur after the customer record is saved. Their failures are non-fatal warnings because the primary customer operation succeeded.
8. Customer queries are invalidated using `invalidateCustomerQueries`.
9. Device guardrails are committed after invalidation. A device guardrail failure keeps the page open so that a typed lock-screen message is not lost and the user can press Save again.
10. A success toast is shown, followed by navigation to customer details in edit mode or the customer list in create mode.

All errors escaping the pipeline are converted into a destructive `Save failed` toast. The form-level invalid callback collects messages with `collectFormErrorMessages`, activates the relevant page section through `onInvalid`, and calls `scrollToFirstInvalidField`.

## Customer Lock-Screen Messages

### Feature Gating

`useCustomerLockScreenMessage` reads the Windows MDM gate through `useWindowsMdmGate`. The Relay read is enabled only when Windows MDM is on and the organization identifier is non-empty. The query uses `network-only` behavior because the edit form is seeded from the current message and the customer page can be opened immediately after a save.

The hook returns:

- `isOn`: whether the Windows MDM feature is enabled.
- `lockScreen`: the customer-specific message and its effective message, or `null` before a valid answer arrives.
- `isLoading`: true while an enabled read is pending and no valid answer is available.
- `hasFailed`: true when the enabled read finished without a matching answer.
- `retry`: a refetch callback that suppresses a rejected refetch promise.

The organization identifier is checked on the response before exposing it. This prevents a previous customer's answer from being displayed while the next customer's request is still resolving.

### Relay Operations

The query reads `organizationLockScreenMessage` with `organizationId`, `message`, and `effectiveMessage`. The mutation calls `setOrganizationLockScreenMessage` and accepts a nullable message. Passing `null` restores the default message.

`useSetCustomerLockScreenMessage` wraps the Relay mutation in a Promise so a parent Save chain can await the outcome. It rejects both GraphQL errors and transport errors, converting the latter with `getRelayErrorMessage`. Its updater manually links the mutation response under `organizationLockScreenMessage`, because the response has no Relay `id` field.

The caller owns user-facing toasts. This keeps the mutation hook transport-focused and allows the customer form to distinguish a primary customer-save failure from an auxiliary device-guardrail failure.

## Customer Logo Lifecycle

### Edit Mode

In edit mode, `useCustomerLogo` persists image changes immediately through authenticated requests to:

```text
/api/organizations/{organizationId}/image
```

An upload calls `uploadWithAuth`; removal calls `deleteWithAuth`. After either operation, the hook invalidates customer queries so organization lists and other views receive the new image metadata.

The hook maintains an `override` state. This state wins over the organization record until a refetch catches up, which prevents stale cached bytes from reappearing after an upload or deletion. Uploads also set `imageHash` to the current timestamp to bust caches when the image path remains stable.

### Create Mode

Before an organization exists, the selected file is stored as `pendingFile` and shown through an object URL. `flushPendingUpload` later uploads it using the newly created organization identifier. The object URL is revoked when replaced and when the hook unmounts, preventing leaked browser resources.

A pending upload failure produces a warning rather than failing customer creation. This matches the form hook's transaction policy: the organization record is primary, while the logo is an independent enhancement.

### Displayed Image Selection

The displayed image follows this priority order:

1. A pending local preview, when a file has been selected in create mode.
2. The session override, when an upload or delete has just occurred.
3. The stored organization image, including its cache-busting hash.

## Customer Read Models

`use-customers.ts` defines two related shapes:

- `OrganizationNode` mirrors the nullable organization fields returned by raw organization reads.
- `Customer` is the normalized shape expected by customer-oriented UI.

`mapOrganizationNode` performs the normalization:

- Missing text values become empty strings.
- Missing numeric values become zero.
- The first contact is treated as the primary contact.
- `lastActivity` prefers `lastActivityAt`, then `updatedAt`, then `createdAt`, and finally the current timestamp.
- Organization image metadata is flattened into `imageUrl` and `imageHash`.

```mermaid
flowchart LR
    OrganizationNode["Raw OrganizationNode"] --> Contact["Select first contact"]
    OrganizationNode --> Defaults["Apply nullable field defaults"]
    OrganizationNode --> Activity["Resolve last activity timestamp"]
    OrganizationNode --> Image["Flatten image metadata"]
    Contact --> Customer["Normalized Customer"]
    Defaults --> Customer
    Activity --> Customer
    Image --> Customer
```

The exported `customersQueryKeys.all` constant identifies the `organizations` React Query namespace. It covers organization option reads used by device filters and the devices page's check for whether any organization exists. Customer changes should invalidate this namespace alongside the Relay customer-list change marker handled by the shared invalidation utility.

## State and Error Semantics

### Primary Versus Auxiliary Operations

The module distinguishes operations that determine whether a customer was saved from operations that enhance an already-saved customer:

- Main customer create or update failures are destructive and keep the user in the form.
- AI configuration and general guardrail commit failures are warnings after the customer is saved.
- Device guardrail commit failures are warnings but also keep the page open to preserve typed input.
- Logo upload failures during create are warnings after customer creation.
- Logo upload and deletion failures in edit mode are destructive for that individual image operation, but do not roll back unrelated customer fields.

### Cache Consistency

The organization query observed by the form and logo hook is the shared record source. After mutations, `invalidateCustomerQueries` refreshes customer-related reads. The logo hook additionally keeps a local override to bridge the period between a successful image request and cache refresh. The lock-screen mutation uses a Relay updater because its response cannot be normalized by an `id` field.

### Navigation

Successful edits use `safeBackOrReplace` with the customer details route. This preserves expected browser-back behavior while providing a replacement fallback. Successful creates replace the current route with the customer list. Failed primary saves do not navigate.

## Component Responsibilities

| Source file | Responsibility | Important exported contracts |
| --- | --- | --- |
| `apps/web/src/app/(app)/customers/hooks/use-customer-form.ts` | Form setup, validation, save orchestration, navigation, auxiliary panel coordination | `UseCustomerFormOptions`, `useCustomerForm` return value |
| `apps/web/src/app/(app)/customers/hooks/use-customer-lock-screen-message.ts` | Windows MDM lock-screen read and write operations | `CustomerLockScreenMessage`, `useCustomerLockScreenMessage`, `useSetCustomerLockScreenMessage` |
| `apps/web/src/app/(app)/customers/hooks/use-customer-logo.ts` | Immediate edit-mode image persistence and create-mode deferred upload | `StoredCustomerLogo`, `UseCustomerLogoOptions`, `useCustomerLogo` |
| `apps/web/src/app/(app)/customers/hooks/use-customers.ts` | Organization-to-customer normalization and organization query-key definition | `Customer`, `OrganizationNode`, `mapOrganizationNode`, `customersQueryKeys` |

## Integration Guidance

When adding a customer field, update the form schema, default values, form mappers, and any preserved-field logic before changing the form hook. When adding an auxiliary panel, expose a stable validation and commit handle and decide whether its failure is fatal before inserting it into the Save pipeline.

When changing customer image behavior, preserve the distinction between create and edit mode, revoke object URLs, invalidate organization reads, and retain a local override until refreshed data reflects the operation. When changing lock-screen behavior, keep the Windows MDM gate and organization-identity check so unsupported deployments and stale Relay responses remain isolated.

The module consumes the published OpenFrame frontend core hooks package for shared toast behavior and uses the repository's application utilities for routes, authenticated requests, customer details, form seeding, mutations, mapping, and cache invalidation. It is part of the frontend application rather than a separately published customer-specific package.

## Source Scope

This documentation describes the four core source files supplied for the Customer Hooks module. Related helpers and mutation hooks are referenced by responsibility where they participate in the observed flows; their implementation details are intentionally not duplicated here.

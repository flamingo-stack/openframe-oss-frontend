# Customer Editing

The Customer Editing module provides the create, update, logo-management, archive, and restore workflows for customer organizations. It combines a validated customer form with organization API operations, immediate logo persistence, preserved organization fields, optional AI and guardrail sub-panel commits, query-cache invalidation, navigation, and user-facing feedback.

The module is implemented in the Customers area of the OpenFrame OSS Frontend. Its core behavior is concentrated in the customer form hook, create request types and mutation hook, logo hook, form mappers, and archive and restore confirmation dialogs.

## Responsibilities

- Represent the request and response shapes used when creating an organization.
- Seed a form from an existing organization while protecting against incomplete or paused query data.
- Validate and submit customer data in create and edit modes.
- Preserve organization fields that the visible customer form does not edit.
- Prevent duplicate submissions and guide users to invalid fields.
- Persist logos immediately for existing customers and defer uploads during customer creation.
- Commit optional AI configuration and guardrail settings after the customer record is saved.
- Invalidate affected customer queries so lists and details converge on the latest data.
- Gate archiving on the absence of active devices and provide restore confirmation.

## Module Architecture

The module has four cooperating layers:

1. **Request and mapping layer** — DTOs describe the organization write contract, while mapper functions convert between API records and form values.
2. **Form orchestration layer** — `useCustomerForm` owns validation, loading safeguards, submission serialization, related-panel commits, navigation, and notifications.
3. **Asset and lifecycle layer** — `useCustomerLogo` manages immediate logo operations, create-mode previews, and deferred upload flushing. The archive and restore modals provide lifecycle confirmations.
4. **API and cache boundary** — the create hook and the corresponding update flow call organization endpoints, after which customer queries are invalidated.

```mermaid
flowchart TD
    Page["Customer Create or Edit Page"] --> Form["useCustomerForm"]
    Page --> Logo["useCustomerLogo"]
    Page --> Archive["Archive Customer Modal"]
    Page --> Restore["Restore Customer Modal"]
    Form --> Schema["Customer Form Schema"]
    Form --> Mapper["Customer Form Mappers"]
    Form --> Create["useCreateCustomer"]
    Form --> Update["useUpdateCustomer"]
    Form --> Panels["AI and Guardrail Handles"]
    Form --> Cache["Customer Query Invalidation"]
    Logo --> ImageApi["Organization Image API"]
    Create --> OrgApi["Organization API"]
    Update --> OrgApi
    Archive --> DeviceGate["Active Device Check"]
```

## Core Components

### Create Customer Request Types

The create hook defines the write contract used by both the create and update paths:

- `ContactPersonDto` describes a contact name, title, phone number, and email address.
- `AddressDto` describes the street and optional locality fields.
- `ContactInformationDto` groups contacts, physical and mailing addresses, and the mailing-address equivalence flag.
- `CreateCustomerRequest` contains the editable customer fields plus preserved organization values such as category, employee count, revenue, and contract dates.
- `CreatedOrganization` accepts either `organizationId` or `id`, allowing the caller to handle both response shapes.

`useCreateCustomer` sends the request to `/api/organizations`. A non-OK response becomes an exception containing the API error or HTTP status, allowing the form orchestration layer to show a single save-failure notification.

### Customer Form Orchestration

`useCustomerForm` receives an optional `organizationId`, a callback for flushing a pending logo, and an optional invalid-submit callback. The presence of the identifier selects edit mode; its absence selects create mode.

The hook configures React Hook Form with the customer Zod schema and mode-specific defaults. Validation runs on change, but visible inline errors remain suppressed until the first failed save. Error focusing is disabled so the module can use `scrollToFirstInvalidField`, which is aware of the application shell and hidden panels.

The hook also exposes stable primitives and callbacks to the page. This is intentional: the page must not directly read the mutable form state or call `watch`, because the form hook owns those reads and the page is compiled by the React Compiler.

### Preserved Customer Fields

The visible customer form edits name, website, notes, addresses, and contacts. The write endpoint also expects fields that this form does not edit. `PreservedCustomerFields` carries those values through every write:

- Category, mapped from the organization industry.
- Number of employees.
- Monthly revenue.
- Contract start date.
- Contract end date.

`toPreservedFields` reads these values from the live organization record and converts timestamps to date-only strings. In create mode, `DEFAULT_PRESERVED_FIELDS` supplies null numeric values. This prevents an edit from accidentally clearing data owned by another customer-management surface.

### Form Mapping Rules

`recordToForm` adapts a customer detail record to the form model:

- Physical and mailing addresses become the form's address strings.
- The mailing-address checkbox is inferred because the API record does not expose the form flag directly.
- A missing mailing address, or one equal to the physical address, enables the same-as-physical state.
- Blank contacts are removed; if no contacts remain, one empty contact row is supplied.
- Notes are joined with newline separators.

`formToWriteInput` performs the reverse conversion:

- Name and website are trimmed.
- Blank optional website and notes values are omitted.
- The mailing address mirrors the physical address when the checkbox is enabled.
- Blank contact rows are excluded.
- Address strings are expanded into the complete address DTO shape, with unused fields represented as empty strings.
- Preserved organization fields are included in the request.

```mermaid
flowchart LR
    Record["Organization Detail Record"] --> ToForm["recordToForm"]
    ToForm --> FormState["Customer Form State"]
    FormState --> ToWrite["formToWriteInput"]
    Preserved["Live Preserved Fields"] --> ToWrite
    ToWrite --> Request["Create Customer Request"]
    Request --> OrganizationApi["Organization API"]
```

## Save Workflow

The save chain is deliberately ordered so the organization exists before dependent operations run.

```mermaid
sequenceDiagram
    participant User
    participant Form as Customer Form
    participant API as Organization API
    participant Logo as Logo Handler
    participant Panels as Related Panels
    participant Cache as Query Cache

    User->>Form: Select Save Customer
    Form->>Form: Validate form and related AI fields
    alt Invalid input
        Form-->>User: Show validation toast and scroll to first error
    else Valid input
        alt Edit mode
            Form->>API: Update organization
        else Create mode
            Form->>API: Create organization
            API-->>Form: Return organization identifier
            Form->>Logo: Flush pending logo
        end
        Form->>Panels: Commit AI configuration when mounted
        Form->>Panels: Commit customer guardrails
        Form->>Panels: Commit device guardrails
        Form->>Cache: Invalidate customer queries
        Form-->>User: Show success toast and navigate
    end
```

### Submission Protection

`useCustomerForm` uses two complementary protections:

- React Hook Form's `isSubmitting` is exposed for button state.
- An imperative `inFlightRef` is claimed synchronously before the asynchronous save begins. A second click in the same event turn is ignored, even before React has rendered a new submitting state.

The `runSave` callback catches the full operation. This is important because `handleSave` intentionally starts the submit promise without awaiting it; all API, upload, panel, and navigation errors therefore resolve into the module's notification behavior rather than becoming unhandled rejections.

### Related Panel Commit Semantics

The form validates the AI configuration before writing the organization. If that validation fails, no organization write occurs.

After the organization write succeeds, the AI configuration, customer guardrails, and device guardrails are committed independently. Each post-save commit is non-fatal: a failure produces a warning that the customer was saved but the particular configuration was not updated. This prevents a secondary settings failure from incorrectly reporting that the entire customer save failed.

### Navigation and Cache Invalidation

After a successful save, `invalidateCustomerQueries` refreshes customer data. Edit mode then returns to the customer details route using safe back-or-replace behavior. Create mode replaces the current route with the customer list route. Success and failure notifications identify whether the customer was created, updated, or only partially updated.

## Logo Lifecycle

Customer logos are intentionally outside the normal form save transaction.

### Edit Mode

When an organization identifier exists, selecting a file immediately uploads it to `/api/organizations/{organizationId}/image`. Removing an existing image immediately sends a delete request to the same endpoint. Both operations invalidate customer queries and show success or failure feedback.

The hook maintains an `override` state so the newly uploaded image appears immediately and a deleted image does not reappear while the organization query is refetching. It adds a timestamp-based image hash to defeat browser or image-layer caching when the storage path remains stable.

### Create Mode

Before the organization exists, the selected file is retained in memory and represented by a local object URL preview. The object URL is revoked when replaced and when the hook unmounts. After the organization create request returns an identifier, `flushPendingUpload` uploads the retained file.

A create-mode logo failure is a warning rather than a customer-save failure: the organization remains created even if its image upload fails.

```mermaid
stateDiagram-v2
    [*] --> NoLogo
    NoLogo --> PendingPreview: Select file in create mode
    PendingPreview --> PendingPreview: Replace file
    PendingPreview --> Uploaded: Customer created and upload succeeds
    PendingPreview --> CreatedWithoutLogo: Customer created and upload fails
    NoLogo --> Uploaded: Upload file in edit mode
    Uploaded --> Uploaded: Replace file
    Uploaded --> NoLogo: Delete file
    Uploaded --> [*]
    CreatedWithoutLogo --> [*]
```

## Archive and Restore

### Archive Customer Modal

`ArchiveCustomerModal` has two distinct presentations controlled by `canArchive`:

- When active devices remain, archiving is unavailable. The dialog explains that devices must first be deleted or archived and offers only a close action.
- When no blocking devices remain, the modal delegates to `ConfirmDialog` with destructive styling, an archive confirmation label, and a pending label.

The modal does not perform the archive operation itself. Its props receive the open state, pending state, confirmation callback, and device-derived eligibility from the owning page or mutation layer.

### Restore Customer Modal

`RestoreCustomerModal` is a thin confirmation wrapper around `ConfirmDialog`. It communicates that the customer will return to the active workspace and exposes pending-state text while the restore operation is running.

```mermaid
flowchart TD
    RequestArchive["Request Archive"] --> HasDevices{{"Active Devices?"}}
    HasDevices -->|"Yes"| Blocked["Show Archive Unavailable"]
    HasDevices -->|"No"| Confirm["Show Archive Confirmation"]
    Confirm --> ArchiveAction["Invoke onConfirm"]
    RequestRestore["Request Restore"] --> RestoreConfirm["Show Restore Confirmation"]
    RestoreConfirm --> RestoreAction["Invoke onConfirm"]
```

## Error Handling And User Feedback

The module distinguishes failure severity according to what has already been persisted:

| Operation | Failure behavior |
| --- | --- |
| Form validation | Shows a destructive validation toast, reveals errors, invokes `onInvalid`, and scrolls to the first invalid field. |
| Organization create or update | Shows a destructive save-failed toast; dependent operations do not continue. |
| AI validation | Shows a destructive configuration warning; the organization is not written. |
| AI, customer guardrail, or device guardrail commit after save | Shows a warning that the customer was saved but the specific configuration was not updated. |
| Existing-customer logo upload or delete | Shows a destructive asset-operation toast; the organization form is unaffected. |
| Create-mode logo upload | Shows a warning that the customer was created but the logo upload failed. |
| Archive or restore mutation | Pending state and confirmation behavior are delegated through modal props to the owning mutation flow. |

## Dependencies And Boundaries

The module depends on the following local boundaries:

- `apiClient` for typed organization creation requests.
- The customer detail and update hooks for edit-mode data and writes.
- React Hook Form and the customer Zod schema for form state and validation.
- React Query for cache invalidation.
- Next navigation and route helpers for post-save routing.
- Authenticated upload and delete helpers for logo operations.
- Toast and UI dialog primitives for feedback and confirmation presentation.

The module also consumes the shared OpenFrame frontend core hook and UI packages for toast and dialog primitives. Those shared components are treated as presentation and notification boundaries; customer-specific orchestration remains in this module.

## Source Files

- [Create customer hook](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/customers/hooks/use-create-customer.ts)
- [Customer form hook](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/customers/hooks/use-customer-form.ts)
- [Customer logo hook](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/customers/hooks/use-customer-logo.ts)
- [Customer form mappers](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/customers/utils/customer-form-mappers.ts)
- [Archive customer modal](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/customers/components/archive-customer-modal.tsx)
- [Restore customer modal](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/customers/components/restore-customer-modal.tsx)

## Maintenance Guidance

When changing this module, preserve the following invariants:

1. Never submit blank edit-mode data while the customer query is paused or not yet loaded; `customerLoaded` must continue to gate the form and Save behavior.
2. Keep preserved fields in the write payload unless the API contract changes and another surface owns those fields.
3. Keep create-mode logo upload after organization creation and treat its failure as non-fatal.
4. Keep related-panel commits after the organization write and report their failures separately.
5. Retain the synchronous in-flight guard to prevent duplicate organization writes.
6. Invalidate customer queries after mutations that change organization or logo data.
7. Keep archive eligibility separate from archive confirmation so active-device restrictions remain visible and actionable.

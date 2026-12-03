# Settings Core

## Purpose

The Settings Core module is the shared settings surface for tenant administration and user account management in the OpenFrame web application. It provides the tabbed settings shell and the controls that let authorized users:

- View and edit organization identity, including name, website, and logo.
- Manage users and invitations with server-side search, filtering, cursor pagination, and row actions.
- Create, edit, copy, and securely display API keys.
- Inspect, enable, disable, and delete single sign-on configurations.
- Resend email verification messages.
- Transfer organization ownership during account deletion or ownership changes.
- Load integrated tools for the Architecture tab.

The module is primarily a client-side React and Relay feature. It combines React state for transient modal and form interaction, TanStack Query for tenant information, Relay for user and invitation connections, and the shared OpenFrame frontend core UI primitives for tables, dialogs, tabs, loading states, and form controls.

## Module Boundaries

Settings Core owns the reusable settings components, settings-specific hooks, employee list data preparation, and settings navigation. It does not own the specialized settings areas for AI, billing and usage, email-to-ticket, or troubleshooting. Those areas are separate settings modules that can be mounted alongside this module through the wider application settings route.

The module also consumes shared application capabilities rather than reimplementing them:

- The `@flamingo-stack/openframe-frontend-core` library supplies tabs, modal primitives, alerts, buttons, inputs, autocomplete, loading boundaries, table controls, icons, toast support, and loading scopes.
- The application API client sends authenticated GraphQL requests and REST image requests.
- React Relay supplies fragments, generated query types, lazy queries, and server connection data.
- TanStack Query caches tenant information and coordinates organization updates.
- Application hooks provide cursor pagination, table-layout selection, retry keys, and list refresh epochs.

## Architecture Overview

```mermaid
flowchart TD
    SettingsRoute["Settings Route"] --> Navigation["Settings Tab Navigation"]
    Navigation --> TabContent["Settings Tab Content"]
    TabContent --> CompanyUsers["Company and Users"]
    TabContent --> Profile["Profile"]
    TabContent --> ApiKeys["API Keys"]
    TabContent --> Sso["SSO Configuration"]
    TabContent --> Architecture["Architecture"]
    CompanyUsers --> Account["Account Settings Card"]
    CompanyUsers --> Employees["Employee Lists"]
    CompanyUsers --> Ownership["New Owner Picker"]
    Account --> TenantQuery["Tenant Information Query"]
    TenantQuery --> Graphql["Main GraphQL API"]
    Account --> ImageApi["Tenant Image REST API"]
    Employees --> Relay["Relay GraphQL Connections"]
    Ownership --> Relay
    Architecture --> ToolsHook["Integrated Tools Hook"]
    ToolsHook --> Graphql
    ApiKeys --> ApiKeyDialogs["API Key Dialogs"]
    Sso --> SsoDialogs["SSO Detail and Confirmation Dialogs"]
```

## Settings Navigation

### Tab Registry

`SettingsTabNavigation` defines the canonical settings tabs in `SETTINGS_TABS`:

| Tab ID | Visible Label | Component | Availability |
| --- | --- | --- | --- |
| `architecture` | Architecture | `ArchitectureTab` | OSS tenant mode only |
| `company-and-users` | Company & Users | `CompanyAndUsersTab` | Available in the settings shell |
| `api-keys` | API Keys | `ApiKeysTab` | Available in the settings shell |
| `sso-configuration` | SSO Configuration | `SsoConfigurationTab` | Available in the settings shell |
| `profile` | Profile | `ProfileTab` | Available in the settings shell |

`getSettingsTabs` filters the Architecture tab with `isOssTenantMode`. The tab registry remains the source of truth for both navigation and content lookup, which prevents the navigation labels and rendered components from drifting apart.

### Content Resolution

`SettingsTabContent` calls the shared `getTabComponent` helper with the registry and active tab ID. A valid ID renders the selected component inside a minimum-height content region. An unknown ID produces an explicit `Tab Not Found` state instead of failing silently or rendering an empty page.

### Sub-Page Header

`SettingsSubPageHeader` provides a consistent back affordance for nested settings pages. The back link targets the settings root through the centralized `routes.settings.root()` route builder. The title is rendered with `TruncateText` so long page names do not break the header layout.

## Organization And Account Settings

### Account Settings Card

`AccountSettingsCard` is the composition boundary for the organization row and profile row. It:

1. Reads tenant data with `useTenantInfo`.
2. Uses `queryState` and specifically `hasData` to distinguish a loaded organization from a paused or data-less query.
3. Derives the organization logo URL with `getFullImageUrl` using the image URL and cache-busting hash.
4. Enables organization editing only after tenant data has loaded.
5. Opens `EditOrganizationModal` for organization changes.
6. Saves name and website through `useUpdateTenantInfo`.

The `hasData` check is important. A query can be not loading while still having no data, and treating that state as loaded would display a fabricated organization name and allow a destructive empty update.

### Organization Presentation

`MspOrganizationCard` delegates the visual identity row to `IdentityRow`. It displays:

- A square organization avatar when a logo exists.
- The organization name and optional website.
- A loading bar and placeholder avatar while tenant data is unavailable.
- An Edit Organization action that remains disabled until the parent confirms that tenant data exists.

### Organization Editing And Image Lifecycle

`EditOrganizationModal` maintains local draft values for organization name, website, and image metadata. Draft values are seeded only on the transition into the open state. This prevents a background tenant refresh from overwriting text that a user is currently editing.

The modal uses two REST operations for the logo:

- `uploadWithAuth(TENANT_IMAGE_ENDPOINT, file)` uploads a replacement image.
- `deleteWithAuth(TENANT_IMAGE_ENDPOINT)` removes the image.

The endpoint is `/api/tenants/image`. After either operation, the modal updates the TanStack Query tenant cache directly. Uploads receive a fresh timestamp hash so the organization card immediately reads the new image instead of a browser-cached copy. Image operations have a five-megabyte limit and report success or failure through toast notifications.

The organization metadata save is separate from image upload. `useUpdateTenantInfo` sends the `UpdateTenantInfoInput` mutation, rejects GraphQL-level and user-level errors, updates the tenant cache on success, and displays a success or error toast.

```mermaid
sequenceDiagram
    participant User
    participant Card as Account Settings Card
    participant Modal as Edit Organization Modal
    participant Query as Tenant Query Cache
    participant API as Main API
    participant Image as Tenant Image API

    User->>Card: Open organization editor
    Card->>Query: Read loaded tenant data
    Card->>Modal: Seed name, website, and image
    User->>Modal: Upload logo
    Modal->>Image: Authenticated image upload
    Image-->>Modal: Uploaded image URL
    Modal->>Query: Update image URL and cache hash
    User->>Modal: Save organization fields
    Modal->>API: Update tenant info mutation
    API-->>Modal: Updated tenant info or user errors
    Modal->>Query: Store updated tenant info
    Modal-->>User: Close on success or show error toast
```

## Employee And Invitation Management

### Shared Filter Model

`EmployeeSelections` is the URL-oriented filter state shared by the users and invitations tables:

- `roles` contains selected role values.
- `status` contains selected status values.

`NO_EMPLOYEE_SELECTIONS` and `NO_EMPLOYEE_FILTER_OPTIONS` provide stable empty states for tab switches and loading boundaries.

The filter helpers use Relay inline fragments to read server-provided facets. `toOptions` keeps selected values visible even when their current count is zero, allowing a user to untick a filter after a search has emptied its result set. The helpers produce separate option sets for users and invitations because their status enums differ.

`toUserFilter` and `toInvitationFilter` validate URL-derived values through the generated enum maps before sending them to the server. Unknown or hand-edited values are discarded, and an empty selection becomes `null` rather than an empty filter object.

### Users List

`UsersListTable` renders the tenant user connection. Its request includes:

- A validated `UserFilterInput`.
- An optional search string.
- Relay cursor variables for forward or backward pagination.
- A user connection containing rows, filtered count, and page information.
- A separate `userFilters` response containing role and status facets.

The rendering pipeline is deliberately layered:

1. `StaleCursorBoundary` detects a cursor rejected by the server and drops it back to the first page.
2. `LoadingSuspense` owns the loading boundary for the list.
3. `UsersListGate` waits for the application table-layout flag.
4. `UsersListReader` renders a placeholder table under a loading scope without starting a query.
5. `UsersListQuery` executes the Relay query once the layout and data boundary are ready.
6. `usePagedTable` connects page information, refetching, refresh behavior, and the table footer.
7. `UsersTable` receives rows, counts, filter options, selections, and the selected grid or card layout.

The query uses `store-and-network`, allowing cached rows to remain useful while fresh server data is requested. A retry key forces a new read after a recoverable error.

### Invitations List

`InvitationsListTable` follows the same boundary and layout pipeline as the users list, but queries the `invitations` connection and `invitationFilters`. It supports newest-first invitation results, search, role and status filters, and cursor navigation.

Invitation mutations are coordinated through a list refresh epoch. After an invitation is revoked, resent, or removed, the affected dialog marks the invitations list as changed. The query then reads the updated rows and facet counts while preserving the current visible result until the refresh completes.

### Invitation Actions And Refusals

`InvitationActionsCell` derives available actions from the invitation status:

- Pending invitations expose Revoke.
- Expired invitations expose Resend and Remove.

The cell remains structurally present during a loading scope but has no active menu items. This preserves table geometry while preventing actions against incomplete fragment data.

`InvitationDialog` maps the selected action to the corresponding confirmation modal. `InviteRefusal` and its helpers convert the server's indexed refusal fields into:

- A set of refused email indexes for row-level handling.
- A readable `Not sent` toast message that includes the email address when the refusal index is valid.

## API Key Management

### Creation And Editing

`CreateApiKeyModal` supports both create and edit modes. It manages name, description, optional expiration, and submission state locally.

Validation and submission behavior includes:

- A non-empty trimmed name is required.
- Datetime-local input is converted to an ISO timestamp before submission.
- Create mode expects a record and complete key, then invokes `onCreated`.
- Edit mode updates an existing record and invokes `onUpdated`.
- Success and failure are reported with toasts.
- Draft state is reset when the modal closes and seeded from the supplied record when edit mode opens.

The modal accepts injected `create` and `update` functions. This keeps the presentation component independent from the API-key data hook and makes the component suitable for both production wiring and isolated tests.

### One-Time Secret Display

`ApiKeyCreatedModal` displays the complete key only after creation. It copies the key through `useCopyToClipboard` and provides a Continue action to close the dialog.

The complete key is held in local state through the closing animation. When the parent clears its key immediately after initiating close, the modal still renders the secret until the transition is complete. Closing clears the local copy. The warning explicitly communicates that this is the only time the complete key is shown.

## SSO Configuration

### Configuration Details

`SsoConfigurationDetailsModal` presents the selected provider, display name, client ID, client secret, and allowed domains. It renders an ACTIVE or INACTIVE status tag and provides actions for:

- Enabling an inactive configuration directly.
- Requesting a disable confirmation.
- Requesting a delete confirmation.
- Closing without changing the configuration.

The client secret is masked by default and can be revealed locally. The reveal state resets whenever the modal opens, preventing a previously revealed secret from remaining visible for a different configuration.

### Disabling OpenFrame SSO

`DisableOpenframeSsoModal` is a destructive confirmation boundary for disabling the tenant's built-in OpenFrame login. It includes a best-effort active-user notice, a warning that a broken provider can prevent all future logins, and a clarification that existing sessions remain active until the next login.

The dialog uses `ContentErrorBoundary` around the active-user notice. If that supporting query fails, the main confirmation remains usable with `GENERIC_SSO_NOTICE` rather than making the configuration impossible to change.

## Email Verification

`EmailVerificationBanner` exposes a warning state when the current user's email is not verified. The component owns no request logic; it calls the supplied `onResend` handler so the containing page can decide how to send the message and report the result.

`EmailVerificationModal` provides the confirmation form for the same action. It shows the target email, changes the confirmation label while the request is pending, and delegates the send operation to `onSubmit`.

## Ownership Transfer

### Search And Selection

`NewOwnerSelect` owns the interaction state for the owner variant of account deletion:

- It debounces input by 300 milliseconds.
- It defers the debounced value so the field remains responsive while the server search catches up.
- It preserves the selected option even when a later search no longer returns it.
- It mounts the candidate request only while the modal is open.

`NewOwnerCandidates` queries active users other than the current user. It requests at most 20 candidates and excludes deleted users and pending invitations by applying an ACTIVE status filter and the current user's global ID exclusion.

If no other active user exists, the picker becomes an explanatory empty state. The user is told to invite another member or contact support to delete the workspace, avoiding a disabled confirmation with no apparent resolution.

`NewOwnerField` is the focused form control. It passes server-filtered options to the shared `Autocomplete`, disables client-side filtering, and forwards only genuine input changes to the parent search state.

### Loading And Failure States

Candidate loading is represented by the field's own loading form under `LoadingSuspense`. `ContentErrorBoundary` converts a failed candidate query into a disabled field with a retry instruction to close and reopen the dialog. This isolates member lookup failures from the rest of the ownership flow.

## Integrated Tools

`useIntegratedTools` loads the Architecture tab's tool inventory through the main GraphQL endpoint at `/api/graphql`. The query requests tool identity, descriptions, icons, URLs, credentials, category information, layer placement, health-check metadata, and connection settings.

The hook exposes:

- `tools`, initially empty but paired with an initial loading state.
- `isLoading`, true from the first render until the request settles.
- `error`, containing the latest failure message.
- `fetchIntegratedTools`, which accepts an optional filter and search string.

The default filter requests enabled tools without restricting category. HTTP failures, GraphQL errors, and unexpected exceptions all set the error state, show a destructive toast, and rethrow so the caller can apply its own error boundary or retry behavior.

## Data Flow And State Ownership

```mermaid
flowchart LR
    Controls["Settings Controls"] --> LocalState["Local React State"]
    LocalState --> Dialogs["Dialogs and Forms"]
    Dialogs --> Mutations["Mutations and REST Writes"]
    Mutations --> Caches["Relay and Query Caches"]
    Caches --> Lists["Tables and Cards"]
    Lists --> Controls
    UserFilters["URL Filter State"] --> FilterValidation["Enum Validation"]
    FilterValidation --> RelayQueries["Relay Queries"]
    RelayQueries --> Facets["Server Facets"]
    Facets --> UserFilters
    Retry["Retry Keys and Refresh Epochs"] --> RelayQueries
    Layout["Table Layout Flag"] --> Lists
```

The module separates state by lifetime and responsibility:

| State | Owner | Purpose |
| --- | --- | --- |
| Modal open state | Parent settings page or card | Controls dialog visibility |
| Form drafts | Individual modal or field | Prevents unrelated refreshes from changing user input |
| Tenant information | TanStack Query | Shares organization data between card and editor |
| User and invitation rows | Relay | Reads connection pages and fragments |
| URL search and selections | Settings page and pagination hooks | Makes list state navigable and restorable |
| Table layout | Shared application feature flag | Chooses grid or card presentation consistently |
| Integrated tools | `useIntegratedTools` | Provides Architecture data and request status |

## Loading, Error, And Consistency Guarantees

The module consistently favors an actionable intermediate state over an empty or misleading one:

- Organization controls are disabled until tenant data actually exists.
- Employee tables draw real cell structure over placeholder rows during loading.
- Table layout is resolved before the table is committed, avoiding a grid-to-card replacement flash.
- Stale cursors return to the first page instead of leaving a broken list URL.
- Selected zero-count facets remain available so users can remove them.
- API keys remain visible through their close animation but are cleared afterward.
- SSO supporting notices can fail without blocking the confirmation dialog.
- Ownership lookup failures produce a disabled, explained control.
- API and GraphQL errors become toasts and remain available to the caller through thrown errors or error state.

## Core Components And Source Files

The following source files define the Settings Core behavior documented here:

- [Settings tab navigation](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/components/tabs/navigation.tsx)
- [Settings tab content](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/components/settings-tab-content.tsx)
- [Settings sub-page header](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/components/settings-sub-page-header.tsx)
- [Account settings card](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/components/account-settings-card.tsx)
- [Organization card](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/components/msp-organization-card.tsx)
- [Organization editor](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/components/edit-organization-modal.tsx)
- [Tenant information hook](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/hooks/use-tenant-info.ts)
- [Users list](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/components/employees/users-list-table.tsx)
- [Invitations list](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/components/employees/invitations-list-table.tsx)
- [Employee filters](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/components/employees/employee-filters.ts)
- [Invitation actions](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/components/employees/invitation-actions-cell.tsx)
- [Invitation dialog](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/components/employees/invitation-dialog.tsx)
- [Invitation refusal helpers](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/components/employees/invite-refusals.ts)
- [API key creation modal](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/components/create-api-key-modal.tsx)
- [API key created modal](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/components/api-key-created-modal.tsx)
- [SSO details modal](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/components/sso-configuration-details-modal.tsx)
- [Disable SSO modal](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/components/disable-openframe-sso-modal.tsx)
- [Email verification banner](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/components/email-verification-banner.tsx)
- [Email verification modal](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/components/email-verification-modal.tsx)
- [New owner selection](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/components/new-owner/new-owner-select.tsx)
- [New owner candidates](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/components/new-owner/new-owner-candidates.tsx)
- [Integrated tools hook](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/hooks/use-integrated-tools.ts)

## Maintenance Guidance

When changing Settings Core, preserve the boundaries that keep the settings experience predictable:

1. Add a tab to `SETTINGS_TABS` and update mode filtering together so navigation and content remain synchronized.
2. Keep server filters validated against generated enum values before sending URL-derived selections.
3. Preserve loading-scope placeholder layouts when adding or changing Relay list queries.
4. Update both the server cache and the visible local state when changing organization images.
5. Treat complete API keys as one-time secrets and avoid persisting them beyond the creation flow.
6. Keep destructive SSO and ownership operations behind explicit confirmation or explanatory empty states.
7. Use the shared OpenFrame frontend core primitives rather than introducing settings-only versions of tabs, dialogs, tables, or loading behavior.

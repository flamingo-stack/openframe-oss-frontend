# Users

The Users module provides the directory-facing user experience for OpenFrame. It presents people, groups, and directory-backed devices; supports filtering and inspection; links a directory record to an OpenFrame device; and edits or suspends accounts when the provider and customer scope allow it.

The module is implemented in the web application under `apps/web/src/app/(app)/users`. Its data boundary is GraphQL and Relay, while shared presentation, table, loading, notification, and device primitives come from `@flamingo-stack/openframe-frontend-core`.

## Responsibilities

- Render user rows with provider, customer, role, status, sign-in, license, device, and group information.
- Convert URL selections into `DirectoryUserFilterInput` values and query server-provided facet counts.
- Render groups and mixed group-member records, including nested membership and device members.
- Load a single user record before editing so provider values are not overwritten by an incomplete read.
- Validate edits, send only changed and provider-supported fields, and map API errors back to form fields.
- Suspend or unsuspend an account and refresh the directory list after a successful or provider-synchronized write.
- Link a directory record to an eligible OpenFrame device through a searched, debounced modal.

## Architecture Overview

```mermaid
flowchart TD
    UsersPage["Users page"] --> UserList["Users list"]
    UsersPage --> Groups["Groups and members"]
    UsersPage --> UserDetail["User detail"]
    UserList --> Filters["Customer, status, and license filters"]
    UserList --> UserRows["User row presentation"]
    UserDetail --> Edit["Edit user"]
    UserDetail --> Suspend["Suspend or unsuspend"]
    UserDetail --> Link["Link device"]
    Filters --> DirectoryQuery["Directory GraphQL queries"]
    UserRows --> DirectoryQuery
    Edit --> DirectoryQuery
    Suspend --> DirectoryMutation["Directory mutations"]
    Link --> DeviceQuery["Device query"]
    Link --> DirectoryMutation
    DirectoryQuery --> Provider["Directory providers"]
    DirectoryMutation --> Provider
    DeviceQuery --> Fleet["OpenFrame device fleet"]
```

The list and detail areas are independent Relay data islands. Loading and error boundaries keep incomplete provider reads from appearing as editable values. Shared table components render skeleton rows by accepting records whose `id` is present while other fields are absent.

## Module Areas

### Users List

[Users List](users/users-list/users-list.md) defines the row model, responsive table cells, URL-backed selections, and server-backed filter facets. It treats customer, status, and license filters as independent funnels so selected values remain visible even when their current count is zero.

### User Detail

[User Detail](users/user-detail/user-detail.md) covers account suspension and directory-to-device linking. Suspension is reversible and reports provider synchronization or still-open sessions separately from transport failures. Device linking searches eligible fleet devices and refreshes the detail view after the mutation succeeds.

### User Editing

[User Editing](users/user-edit/user-edit.md) loads one account with live directory details, determines field capabilities from provider metadata, validates form values, and creates a minimal update input. Accounts without a customer claim cannot be edited because writes require an organization scope.

### Groups and Members

[Groups and Members](users/groups-and-members/groups-and-members.md) documents group rows, provider marks, member kinds, nested membership, and customer attribution for mixed user, group, and device lists.

### Presentation Utilities

[Presentation Utilities](users/presentation-utilities/presentation-utilities.md) documents device-origin labels, machine matching facts, machine summaries, and the three-source phone normalization used by the detail and edit flows.

## Key Data Flows

### Filtering

```mermaid
flowchart LR
    Selection["URL selections"] --> Normalize["Validate statuses and licenses"]
    Normalize --> Filter["DirectoryUserFilterInput"]
    Filter --> UsersQuery["directoryUsers"]
    Filter --> FacetsQuery["directoryUserFilters"]
    FacetsQuery --> Facets["Facet counts"]
    UsersQuery --> Rows["User rows"]
    Facets --> FilterControls["Filter controls"]
```

`toFilter` returns `null` for an unfiltered list. A license selection separates SKU identifiers from the `NO_LICENSE` sentinel, while status values are constrained to known `OrgUserStatus` values.

### Editing And Suspension

```mermaid
sequenceDiagram
    participant Browser
    participant Relay
    participant Directory
    Browser->>Relay: Load directoryUser
    Relay->>Directory: Read account and provider details
    Directory-->>Relay: Account, claims, fields, and values
    Relay-->>Browser: Seed edit record
    Browser->>Relay: Submit changed fields
    Relay->>Directory: Update directory user
    Directory-->>Relay: Updated person or user errors
    Relay-->>Browser: Toast and field status
    Browser->>Relay: Set suspended state
    Relay->>Directory: Apply reversible suspension
    Directory-->>Relay: Person, session state, and errors
    Relay-->>Browser: Refresh directory list
```

## Provider And Scope Rules

- A customer claim supplies the `organizationId` required by edit and suspension writes.
- `editableFields` and `readOnlyReasons` determine whether directory-backed fields are writable.
- Google Workspace, Microsoft 365, and OpenFrame records expose different field capabilities; location fields are hidden for Google Workspace and OpenFrame records.
- Phone editing presents one logical field but preserves whether the value came from a mobile phone, business phone list, or local OpenFrame field.
- A deprovisioned account is explained as deprovisioned rather than merely unclaimed.
- Linking accepts pending, active, inactive, maintenance, and managed devices, while deleted, archived, decommissioned, and pending-deletion devices are excluded.

## Shared Dependencies

The Users module consumes the shared OpenFrame frontend core package for table cells, loading scopes, provider marks, device status presentation, search input, modal controls, toasts, and date formatting. It also uses the repository's Relay directory fragments, device filters, route helpers, list-refresh signaling, and generated schema enums.

For repository-level dependency versions and delivery information, see the generated ecosystem facts for OpenFrame OSS Frontend.

## Maintenance Notes

When changing a public row shape or mutation contract, preserve the loading-row behavior and the distinction between transport errors, provider user errors, and synchronization-pending responses. When adding a filter, update both the selection-to-input conversion and the facet query so URL state, counts, and empty states remain consistent.

## Component Coverage

The documented implementation maps to the supplied core components: `MemberRow`, `GroupRow`, `LinkRecord`, `SuspendTarget`, `EditUserCustomer`, `EditUserRecord`, `EditUserRecordLoaderProps`, `UserFilterOptions`, `UserRow`, `UserSelections`, `DeviceOrigin`, and `UserPhone`. Their source files remain the authoritative definitions for generated GraphQL types, provider enums, and route details.


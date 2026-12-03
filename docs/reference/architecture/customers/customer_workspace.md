# Customer Workspace

The Customer Workspace module is the customer-detail experience within the Customers area of OpenFrame OSS Frontend. It loads one organization, converts the legacy GraphQL response into a stable customer view model, and presents customer-scoped operational data through a tabbed interface.

The workspace brings together customer identity and contact information, devices, users, groups, tickets, logs, worktime, AI configuration, guardrails, and assigned knowledge-base articles. Feature flags determine which tabs are visible, while each embedded feature keeps its own filters and URL query namespace.

## Responsibilities

The module is responsible for:

- Fetching a customer by its organization identifier.
- Rejecting incomplete GraphQL responses rather than presenting partial data as a valid customer.
- Mapping API organization data into the `CustomerDetails` view model used by detail and worktime views.
- Providing stable tab definitions and resolving the active tab from a route tab identifier.
- Rendering responsive customer information, contacts, and notes.
- Embedding customer-scoped devices, logs, worktime, and other operational views.
- Applying tenant-management, AI, and remote-access feature gates to optional tabs.
- Preserving independent search, filter, pagination, refresh, and view state for embedded tables.

## Architecture Overview

The workspace has four principal layers: data access, view-model mapping, tab orchestration, and tab content. Shared UI and feature modules supply the device, log, worktime, ticket, directory, policy, and knowledge-base experiences.

```mermaid
flowchart TD
    Route["Customer route and tab identifier"] --> Workspace["Customer workspace"]
    Workspace --> Query["useCustomerDetails"]
    Query --> GraphQL["Legacy GraphQL endpoint"]
    GraphQL --> Mapper["mapOrganization"]
    Mapper --> Model["CustomerDetails view model"]
    Model --> Details["Details tab"]
    Model --> Worktime["Worktime tab"]
    Workspace --> Tabs["Feature-aware tab registry"]
    Tabs --> Devices["Devices tab"]
    Tabs --> Directory["Users and Groups tabs"]
    Tabs --> Operations["Tickets and Logs tabs"]
    Tabs --> Policies["AI and device guardrails tabs"]
    Tabs --> Articles["Assigned Articles tab"]
```

## Data Flow

A customer identifier is known from the route before the full organization record is available. The parent can therefore pass the identifier immediately to tabs that only need an organization ID, while tabs requiring customer fields receive `null` until the detail query succeeds.

```mermaid
sequenceDiagram
    participant Browser
    participant Workspace as Customer Workspace
    participant Query as useCustomerDetails
    participant API as GraphQL API
    participant Mapper as mapOrganization
    participant Tab as Active Tab

    Browser->>Workspace: Open customer and tab
    Workspace->>Query: Request organization by ID
    Query->>API: POST /api/graphql with organizationId
    API-->>Query: Organization node or errors
    Query->>Mapper: Map valid organization node
    Mapper-->>Query: CustomerDetails
    Query-->>Workspace: Record, loading, or error state
    Workspace->>Tab: Pass organizationId and optional record
    Tab-->>Browser: Render scoped content and loading state
```

## Core Data Model

### `OrganizationNode`

`OrganizationNode` describes the subset of the legacy GraphQL organization response consumed by this module. It includes the organization identity, category, website, employee count, timestamps, revenue and contract dates, notes, status, image metadata, and nested contact information.

Nested address nodes contain street, locality, region, postal code, and country fields. Contact nodes contain name, title, email, and phone fields. All fields other than the organization identifiers are nullable because the legacy response may omit them.

### `CustomerDetails`

`CustomerDetails` is the normalized view model returned by `mapOrganization`:

| Field | Purpose |
| --- | --- |
| `id` | Global organization record identifier used by shared tables such as worktime. |
| `organizationId` | Customer-facing organization identifier used by customer-scoped APIs and routes. |
| `name` | Display name of the customer. |
| `industry` | Organization category mapped to the customer industry field. |
| `website` | Website text used in the Details tab. |
| `employees` | Employee count, or `null` when unavailable. |
| `updatedAt` | Last update timestamp, falling back to creation time and then the current time. |
| `physicalAddress` and `mailingAddress` | Comma-separated display strings assembled from address parts. |
| `contacts` | Complete contact list in API order. |
| `mrrUsd` | Monthly recurring revenue, or `null`. |
| `contractStart` and `contractEnd` | Contract boundaries, or `null`. |
| `notes` | Notes represented as a string array for the details view. |
| `isDefault` | Whether the organization is the default organization. |
| `imageUrl` and `imageHash` | Customer image data used by customer-scoped controls. |
| `status` | Organization status, defaulting to `ACTIVE`. |

The contact list is intentionally preserved in full. Customer editing replaces the API contact collection wholesale, so dropping an unrendered contact during a read-modify-write cycle could delete that contact on save.

## Loading, Error, and Empty States

`useCustomerDetails` uses TanStack Query and the shared API client. Its query key is separated into an all-record prefix and an organization-specific detail key:

- `['organization-detail']` identifies the detail query family.
- `['organization-detail', id]` identifies one customer.
- `skipToken` prevents a request when no identifier is available.
- `queryState` reports an idle or closed state when there is no identifier rather than leaving the UI in perpetual loading.

The fetcher treats both transport failures and GraphQL errors as failures. A response containing a partial organization together with a GraphQL error is not accepted. This protects the edit experience from seeding a form with blank values that could overwrite valid customer data.

The presentation uses several distinct states:

- Details and worktime receive `null` while the customer is loading and draw their own skeleton content.
- The details tab renders a typical contact skeleton and two note lines while loading.
- Empty contacts show `No contacts yet — add them from Edit Customer.`
- Empty notes show `No notes yet — add them from Edit Customer.`
- Devices wait for the table-layout feature gate before rendering a table or card layout.
- Tabs that only need the organization ID can begin their own reads before the full detail record arrives.

## Tab Registry and Visibility

`getCustomerTabs` builds the visible tab list in a fixed order. Devices is always first, followed by optional directory tabs, base operational tabs, optional AI and guardrail tabs, and assigned articles last.

### Always-visible Tabs

| Tab | Content |
| --- | --- |
| Devices | Devices belonging to the current organization. |
| Tickets | Customer-scoped tickets through the customer ticket feature. |
| Logs | Logs filtered to the current organization. |
| Worktime | Worktime entries for the customer, including employee, time, ticket, and notes. |
| Details | Website, addresses, contacts, and notes. |
| Assigned Articles | Knowledge-base articles assigned to the customer. |

### Feature-gated Tabs

| Tab | Visibility condition | Purpose |
| --- | --- | --- |
| Users | `showDirectory` | Customer directory users. |
| Groups | `showDirectory` | Customer directory groups. |
| Customer AI Configuration | `showCustomAiAssistant` | Per-customer AI configuration in SaaS environments. |
| Customer AI Guardrails | `showGuardrails` | Read-only customer AI guardrails. |
| Customer Device Guardrails | `showDeviceGuardrails` | Remote-access device guardrail policy. |

The registry also maintains an all-tabs superset. `getCustomerTab` and `getCustomerTabComponent` can resolve a tab by ID even when that tab is not currently visible. This supports route resolution and avoids duplicating component lookup logic.

The tab wrapper components are defined at module scope so their identities remain stable between renders. This prevents the active tab from being unmounted and remounted when the parent updates, and avoids transient tab resets caused by changing tab references during navigation.

```mermaid
flowchart LR
    Flags["Feature flags"] --> Builder["getCustomerTabs"]
    Builder --> Visible["Visible tab list"]
    Visible --> Navigation["Tab navigation"]
    RouteTab["Route tab ID"] --> Resolver["getCustomerTabComponent"]
    Resolver --> Active["Active tab component"]
    Visible --> Active
```

## Details Tab

The Details tab is composed of three visual sections:

1. An information panel with the website and physical and mailing addresses.
2. A contacts panel with four fields per contact: name, title, email, and phone.
3. A notes card that displays notes as preserved text with line breaks.

`buildCustomerInfoRows`, `buildCustomerContactRows`, and `buildNoContactsRow` centralize the row definitions used by both loaded and loading states. This keeps identifiers, labels, responsive classes, and panel structure synchronized.

### Responsive Row Behavior

The website occupies its own row. Physical and mailing addresses share a row at medium and larger breakpoints, then become separate rows on smaller screens. Each contact uses one four-column desktop row and two two-column mobile rows.

`StackedRowsPanel` keeps multi-column rows horizontal at larger widths. The mobile rows are placed after desktop rows so the panel's last-child border behavior produces the intended card boundary.

Website values are normalized for navigation: an existing `http`-prefixed value is used as-is; a non-empty value without a protocol receives `https://`. Empty websites do not receive a link.

```mermaid
flowchart TD
    Customer["CustomerDetails"] --> InfoRows["buildCustomerInfoRows"]
    Customer --> ContactRows["buildCustomerContactRows"]
    Customer --> Notes["Customer notes card"]
    InfoRows --> Website["Website row"]
    InfoRows --> Addresses["Responsive address rows"]
    ContactRows --> DesktopContacts["Four-column desktop rows"]
    ContactRows --> MobileContacts["Two-column mobile rows"]
    InfoRows --> Panel["StackedRowsPanel"]
    ContactRows --> Panel
```

## Devices Tab

`CustomerDevicesTab` embeds the shared `DevicesPanel` and locks its organization filter to the current `organizationId`. It hides the organization column and organization filter because the customer context already supplies both.

The tab uses `devices` as a query-parameter prefix. Search, status filters, view mode, cursor pagination, refresh state, and related device-table parameters therefore remain isolated from the parent customer page and from other tabs.

The table layout is selected through `useTableGridGate` and `tableLayoutFor`. While the gate is loading, `LoadingWhen` prevents the UI from rendering one layout and then switching to another. Tenant Management V2 controls whether a customer-specific Trash link is available; when the gate is closed, no Trash route is passed to the panel.

The Add Device action is scoped with the current organization ID. The shared panel receives customer-specific table settings and renders naturally within the embedded page rather than imposing an independent page height.

## Logs Tab

`CustomerLogsTab` delegates to the shared `LogsTable` in embedded mode and passes the current organization ID. The shared table owns its title, refresh action, search, and filtering behavior; the workspace only supplies the organization scope.

This delegation keeps log behavior consistent between the customer workspace and the main logs page while ensuring the Source filter is fixed to the selected organization.

## Worktime Tab

The Worktime tab embeds `WorkTimeTable` and passes the customer's global `id` as `organizationGlobalId`. It uses the `wt` parameter prefix for search, date range, employee filters, cursor, and related worktime state.

The Add Work Time action is disabled until the customer record is available. Once available, the modal receives a prefilled customer object containing:

- The organization ID.
- The customer display name.
- A full image URL generated from the customer image URL and hash.

The customer field is therefore both prefilled and scoped to the workspace. The table shows employee information and omits the redundant Customer column.

## Shared Tab Contracts

`CustomerTabProps` provides two inputs to tab components:

- `organizationId`, available from the route before customer loading completes.
- `organization`, a `CustomerDetails` record or `null` while the detail query is pending.

This contract intentionally supports two loading strategies. ID-only tabs can read immediately, while record-dependent tabs render a local loading state without inventing fallback customer data.

`CustomerTabHeader` supplies a consistent title row with optional right-side actions. Worktime uses it for the title and Add Work Time button; other tabs can use the same structure when they need tab-level actions.

## Query and State Isolation

The workspace contains several independently stateful embedded experiences. Their query parameter namespaces are deliberately separated:

| Experience | Prefix or scope | Isolated state |
| --- | --- | --- |
| Devices | `devices` | Search, statuses, view mode, cursor, refresh, and table controls. |
| Worktime | `wt` | Search, dates, employees, cursor, and worktime controls. |
| Logs | Shared logs behavior with organization scope | Log search and filters owned by `LogsTable`. |
| Customer detail | Organization detail query key | Loaded record and query state keyed by organization ID. |

Without these namespaces, changing a filter in one tab could unexpectedly narrow another tab after navigation or browser history restoration.

## Dependencies and Integration Boundaries

The module uses the following integration boundaries:

- `@flamingo-stack/openframe-frontend-core` supplies icons, loading primitives, panels, buttons, and shared UI types.
- The application API client sends the raw GraphQL request to `/api/graphql`.
- The customer query document supplies the organization-by-ID operation.
- Shared device, log, and worktime features provide the embedded operational tables.
- Customer ticket, directory, AI, guardrail, and assigned-article tabs provide specialized content not duplicated by the workspace shell.
- Route definitions provide the customer detail tab union and device routes.
- Feature gates determine tenant-management, table-grid, AI, and remote-access behavior.

The Customer Workspace should remain an orchestration layer. Domain-specific table behavior, query controls, and policy forms belong to their respective shared or feature modules.

## Maintenance Guidance

When changing this module:

1. Update `OrganizationNode` and `mapOrganization` together whenever a GraphQL field is added or renamed.
2. Preserve the complete contact list in the view model; contact omission can become destructive during customer editing.
3. Keep loading and loaded row shapes on the same builders so responsive layouts do not drift.
4. Add new tab IDs to the route tab union and the tab registry together. The `satisfies CustomerDetailTab` checks are intended to catch mismatches.
5. Keep module-level tab wrappers stable unless the tab navigation implementation changes its identity requirements.
6. Give every embedded table a distinct parameter prefix when it has URL-backed state.
7. Treat GraphQL errors accompanying partial data as load failures.
8. Apply feature gates at the tab-list boundary and avoid exposing gated tabs through the visible navigation.
9. Reuse shared table and panel components instead of recreating device, log, ticket, or worktime behavior in this module.

## Component Reference

| Component or type | Role |
| --- | --- |
| `CustomerInfoCells` | Input shape for website and address row construction. |
| `buildCustomerInfoRows` | Builds responsive website and address rows. |
| `CustomerContactCells` | Renderable values for one contact. |
| `buildCustomerContactRows` | Builds responsive rows for all contacts. |
| `buildNoContactsRow` | Builds the empty contacts panel row. |
| `CustomerDetailsTab` | Renders customer information, contacts, and notes. |
| `CustomerDevicesTab` | Embeds customer-filtered devices. |
| `CustomerLogsTab` | Embeds organization-filtered logs. |
| `CustomerWorktimeTab` | Embeds customer-scoped worktime and its add flow. |
| `CustomerTabHeader` | Provides a shared tab title and action layout. |
| `CustomerTabProps` | Common inputs for tab components. |
| `CustomerTabsVisibility` | Feature-gate decisions for optional tabs. |
| `getCustomerTabs` | Builds the visible tab list. |
| `getCustomerTab` | Resolves a tab item by ID. |
| `getCustomerTabComponent` | Resolves a tab component by ID. |
| `OrganizationDetailsResponse` | Shape of the raw GraphQL response envelope. |
| `useCustomerDetails` | Loads and exposes customer detail state. |
| `CustomerDetails` | Normalized customer view model. |
| `mapOrganization` | Pure API-record-to-view-model mapper. |

## Summary

Customer Workspace is the composition point for customer-centric operations. It establishes a safe and normalized customer data boundary, provides a stable feature-aware tab registry, and embeds specialized experiences without allowing their state to leak across tabs. Its most important invariants are complete contact preservation, strict handling of partial GraphQL failures, stable tab component identity, responsive row reuse, and independent query parameter namespaces.

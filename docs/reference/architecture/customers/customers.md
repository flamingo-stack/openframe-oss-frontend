# Customers

The Customers module provides the customer-directory experience for OpenFrame. It models customers as organizations, supports active and archived views, and gives operators a complete customer workspace for identity, contacts, devices, tickets, logs, worktime, knowledge-base assignments, and customer-scoped AI and device policies.

The module is implemented in the web application under `apps/web/src/app/(app)/customers`. It combines Relay for the paged customer list, React Query and the legacy GraphQL endpoint for customer detail reads, REST for create and update operations, and shared OpenFrame UI primitives for tables, tabs, dialogs, loading states, and forms.

## Responsibilities

- List active and archived customers with search, cursor pagination, date filtering, refresh, responsive table layouts, and device counts.
- Create and edit organization records while preserving fields that the customer form does not directly edit.
- Display customer details, contacts, addresses, notes, logos, and operational activity.
- Scope devices, logs, tickets, worktime, users, groups, and assigned knowledge-base articles to one customer.
- Archive and restore customers with explicit safeguards around active devices.
- Apply per-customer AI assistant appearance, model, answer-style, quick-action, and avatar overrides.
- Apply per-customer AI guardrails and remote-access device guardrails while allowing inheritance from tenant defaults.

## Architecture Overview

```mermaid
flowchart TD
    Route["Customers Route"] --> Tabs["Active or Archived Tabs"]
    Tabs --> List["Relay Customer List"]
    List --> RowModel["Customer Row Mapping"]
    RowModel --> CustomerTable["Responsive Customer Table"]
    CustomerTable --> DetailRoute["Customer Detail Route"]
    DetailRoute --> DetailData["Customer Detail Query"]
    DetailData --> DetailTabs["Customer Detail Tabs"]
    DetailTabs --> ScopedTools["Devices, Tickets, Logs, Worktime"]
    DetailTabs --> CustomerInfo["Details and Contacts"]
    DetailTabs --> Policies["AI and Device Guardrails"]
    EditRoute["Create or Edit Route"] --> CustomerForm["Customer Form Hook"]
    CustomerForm --> RestApi["Organization REST API"]
    CustomerForm --> PolicyCommits["Imperative Policy Commits"]
    PolicyCommits --> SettingsApis["AI and Guardrail APIs"]
    Logo["Customer Logo Hook"] --> ImageApi["Organization Image API"]
```

## Module Structure

The module is organized around four cooperating areas:

1. **Customer directory** — the active and archived list, table rows, filters, pagination, and tab navigation.
2. **Customer workspace** — the detail tabs and customer-scoped operational views.
3. **Customer editing** — form state, validation, create/update payload mapping, logo lifecycle, and archive/restore actions.
4. **Customer policy configuration** — inherited or customized AI assistant settings, AI guardrails, and remote-access permissions.

Detailed documentation is split into the following generated sub-modules:

- [Customer Directory](customer_directory.md) covers list queries, row transformation, responsive columns, search, pagination, refresh, and active/archive navigation.
- [Customer Workspace](customer_workspace.md) covers customer detail data, responsive details, scoped operational tabs, and tab visibility.
- [Customer Editing](customer_editing.md) covers create and update flows, validation, payload mapping, image handling, and archive/restore behavior.
- [Customer Policy Configuration](customer_policy_configuration.md) covers customer AI configuration, AI guardrails, remote-access guardrails, inheritance, and save orchestration.

## Data and API Boundaries

### Customer List

The directory query uses Relay's `organizations` connection with optional organization status filters, search text, sort order, and forward or backward cursor variables. Each row reads the organization identity, primary contact email, employee count, image, and activity timestamps. Device counts are loaded separately so the list can combine customer records with tenant-wide device statistics without expanding the organization list query.

### Customer Details

The detail hook posts `GET_ORGANIZATION_BY_ORGANIZATION_ID_QUERY` to `/api/graphql`, rejects both transport failures and GraphQL partial-data errors, then maps the response into a stable `CustomerDetails` view model. Addresses are flattened for display, contacts are normalized to complete DTOs, and activity timestamps fall back from last activity to updated or created time where needed.

### Customer Writes

Creation uses `POST /api/organizations`. Editing uses the update hook and preserves category, employee count, revenue, and contract dates from the current record because those fields are required by the write endpoint but are not all edited in the basic form. The customer logo is handled by `/api/organizations/{organizationId}/image`, independently from ordinary form submission in edit mode.

### Policy Writes

The page-level Save Customer action coordinates several independent writes. The customer record is saved first. AI configuration, AI guardrails, and device guardrails then commit through imperative handles exposed by their respective panels. Policy failures are reported as warnings after the customer itself has been saved, rather than incorrectly reporting the whole operation as a failed customer save.

## Customer Lifecycle

```mermaid
flowchart LR
    Start["Open Customers"] --> Choose["Choose Active or Archived"]
    Choose --> Search["Search or Filter"]
    Search --> Select["Open Customer"]
    Select --> View["View Customer Workspace"]
    View --> Edit["Edit Customer"]
    Edit --> Validate["Validate Form and Policies"]
    Validate --> Save["Save Organization"]
    Save --> Commit["Commit Optional Policies and Images"]
    Commit --> Refresh["Invalidate Customer Queries"]
    Refresh --> Return["Return to Customer View"]
    View --> Archive["Archive or Restore"]
    Archive --> Refresh
```

## Loading, Error, and Consistency Behavior

The module uses loading scopes and skeleton-compatible shared components so tables, detail panels, and policy editors retain their final layout while data is loading. A stale customer-list cursor drops back to the first page. Customer detail GraphQL errors are treated as load failures even when a partial organization is present, preventing a blank partial record from being saved over real data.

List and detail data use explicit invalidation. Customer creation, updates, archive/restore actions, and logo changes refresh the customer list and related organization queries. Image previews use object URLs during editing and revoke them when replaced or unmounted; persisted image URLs receive cache-busting hashes when necessary.

## Dependencies and Integration Points

- OpenFrame Frontend Core supplies the data table, tabs, dialogs, loading boundaries, fields, policy presentation primitives, icons, and shared hooks.
- Relay supplies the paged customer-directory query and inline row fragments.
- TanStack Query supplies customer detail reads, policy reads, cache invalidation, and mutation coordination.
- The shared Devices, Logs, Worktime, Tickets, Knowledge Base, and Assignments modules provide customer-scoped views embedded by the detail tabs.
- The route registry supplies customer list, detail, device, and settings destinations; the module does not construct external or undocumented routes.

## Maintenance Guidance

When changing a customer field, update the relevant read model, mapper, form schema, preserved-field logic, and write payload together. When adding a detail tab, update the tab union in the route registry and the tab resolver as well as the visibility-gated tab list. When changing an inherited policy, preserve the distinction between tenant defaults and customer overrides: an untouched inherited panel must not write, while switching back to defaults must remove the customer override deliberately.

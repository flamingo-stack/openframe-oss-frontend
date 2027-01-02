# Ticket Types Os Policy Device Picker

## Purpose

The Ticket Types Os Policy Device Picker module is the policy-form and OS & Updates presentation layer for selecting devices in an operating-system update policy. It combines a React form, server-side Relay queries, shared device-picker UI, policy-specific row reconciliation, and supporting OS update presentation primitives.

The module is primarily implemented under `apps/web/src/app/(app)/software/components/os-updates/`. The module tree also associates several shared Software, Tickets, Users, and authentication components with this ticket-type grouping. Those associated components are described here only where they establish the picker’s surrounding conventions or its reusable contracts.

## Scope and Responsibilities

The module is responsible for:

- Rendering the Device Selection section inside an OS update policy form.
- Maintaining local, unsaved device selections until the policy is saved.
- Reading Available Devices and Selected Devices from the GraphQL API.
- Debouncing search input and deferring filter variables so the current rows remain visible during refetches.
- Loading device facets independently from the device rows.
- Supporting per-tab infinite scrolling and bulk Add All or Remove All actions.
- Reconciling stored server results with devices added or removed during the current form session.
- Providing policy-form controls for select fields, incident ticket fields, and shared OS update presentation.
- Providing loading, retry, error-boundary, access-control, and modal patterns used by adjacent OS & Updates screens.

The picker deliberately separates persisted policy state from form state. The server lists what is stored, while the form’s selection object represents what will be submitted after the user finishes editing.

## Architecture Overview

```mermaid
flowchart TD
    Form["OS Policy Form"] --> Picker["OS Policy Device Picker"]
    Picker --> State["Policy Device Selection"]
    Picker --> Query["Relay Device Queries"]
    Query --> Available["Assignable Devices"]
    Query --> Assigned["Policy Assigned Devices"]
    Query --> Facets["Device Filter Facets"]
    Available --> Rows["Policy Picker Rows"]
    Assigned --> Rows
    State --> Rows
    Rows --> DevicePicker["Shared Device Picker"]
    DevicePicker --> State
    State --> Save["Policy Save"]
    Save --> API["OS Update Policy API"]
```

### Component Boundaries

| Area | Main components | Responsibility |
| --- | --- | --- |
| Form integration | `OsPolicyForm`, `OsPolicyDevicePicker` | Creates the picker boundary, passes the policy id and selection state, and disables controls while the form is busy. |
| Query and pagination | `OsPolicyPickerLists` | Reads both device connections, converts deferred UI state into GraphQL variables, and loads more rows for the active tab. |
| Facets | `OsPolicyPickerFacets` | Reads server-counted filter options for the active half without sending the user’s own narrowing into the facet query. |
| Row reconciliation | `policyPickerRows` | Merges stored server rows with session-local additions and removals without browser-side filtering of unseen rows. |
| Presentation helpers | `OsPolicySection`, `OsPolicySelect`, `OsPolicyTicketFields` | Supplies consistent policy-form sections, select controls, and ticket defaults. |
| OS update support | `incident-settings`, `os-update-presentation`, `os-update-stability` | Normalizes incident settings, labels update state, and presents stability scores and reasons. |
| Shared OS UI | notices, modals, tables, switch cards, device cells | Provides consistent loading, confirmation, access, and device presentation patterns across OS & Updates. |

## Device Selection Flow

```mermaid
sequenceDiagram
    participant User
    participant Form as "OS Policy Form"
    participant Picker as "Device Picker"
    participant Relay as "Relay Store"
    participant API as "GraphQL API"

    User->>Form: Open or edit policy
    Form->>Picker: Pass policy id and selection
    Picker->>Relay: Read available and assigned connections
    Relay->>API: Query device rows with search and filters
    API-->>Relay: Return rows, counts, and page information
    Relay-->>Picker: Render active tab
    User->>Picker: Search, filter, add, or remove devices
    Picker->>Picker: Update form-local selection
    User->>Picker: Switch tabs
    Picker->>Picker: Clear search and narrowing for the new tab
    User->>Form: Save policy
    Form->>API: Persist policy values and selected devices
```

## Device Picker State Model

`OsPolicyDevicePicker` owns three pieces of transient view state:

- `activeTab`: either the Available or Selected half of the picker.
- `search`: the live text in the search control.
- `narrowing`: the live device filter selections.

Search is passed through `useDebounce` with a 300 millisecond delay. The filter object is converted with `narrowingToFilter`, and both filter and search are passed through `useDeferredQuery`. The deferred values feed Relay; the live values continue to drive the controls. This prevents every keystroke or filter click from immediately replacing the rows with a loading state.

Changing tabs resets both search and narrowing. This is intentional: each half represents a different server list, and retaining the first tab’s narrowing in the second tab could hide devices that the user did not filter there.

The picker is wrapped in a `ContentErrorBoundary` keyed by the stored policy id, or by `new` for a new policy. A failed picker read can therefore be retried without taking down the entire policy form.

## Relay Data Model

`OsPolicyPickerLists` reads both halves in one operation:

- `osPolicyAssignableDevices` supplies devices the policy can take. The query requests devices from no policy and from other policies by setting `withDevicesOfOtherPolicies: true`.
- `osUpdatePolicy(id).assignedDevices` supplies devices currently assigned to the stored policy. The assigned branch is skipped for a new policy through the `stored` variable.

Both branches expose:

- `filteredCount`, used for counts and bulk actions.
- Device edges containing `id`, `machineId`, the policy-device fragment, and the shared device-selector fragment.
- Relay connection metadata used by `usePaginationFragment` and its refetchable pagination queries.

The initial page size comes from `DEVICE_PICKER_PAGE_SIZE`. The active half alone loads the next page, avoiding a second pagination request for the tab that is not currently visible.

### Query Variables

The query receives:

| Variable | Meaning |
| --- | --- |
| `policyId` | The policy id used by the assigned branch. It is an empty string for a new policy because the assigned branch is disabled in that case. |
| `forPolicyId` | The stored policy id used to exclude or account for policy ownership in the assignable branch. |
| `stored` | Whether the policy exists and the assigned branch should be included. |
| `filter` | The deferred device filter converted by `toRelayDeviceFilter`. |
| `search` | The debounced, deferred search, or `null` when empty. |
| `first` and `after` | The active connection’s page size and cursor. |

## Facet Loading

`OsPolicyPickerFacets` uses a separate lazy query for filter options. It reads assignable filters and, for a stored policy, assigned filters. The user’s current narrowing is deliberately not sent to this query. If it were, selecting one option could cause the filter control to offer only a self-filtered remainder rather than the complete set of options available for that half.

The facet read uses `store-and-network` and a retry key. If it fails, its own `ContentErrorBoundary` supplies `EMPTY_DEVICE_FILTERS` to the child. The device lists remain usable; only their filter options disappear. Fleet tag keys are supplied by `useDeviceFilters` and combined with the policy-specific facet response through `toDeviceFilters`.

## Local Selection and Row Reconciliation

The server answers describe persisted state, but Add and Remove actions are local until Save. `policyPickerRows` reconciles those two sources.

The selection contains:

- `machineIds`: the complete set currently selected in the form.
- `added`: devices added during the current edit session.
- `dropped`: devices removed during the current edit session.

The server continues to return an added device on the Available side because it is still stored as unassigned. It continues to return a dropped device on the Selected side because it remains stored on the policy. The mapper corrects that temporary mismatch:

- Dropped assigned rows are prepended to Available.
- Added available rows are prepended to Selected.
- The selected count is derived from the complete local selection when unfiltered.
- Under a search or filter, counts combine server counts with only the locally changed rows that the server answered under that narrowing.

This design avoids claiming that the browser has filtered rows it has never received. It also keeps a recently changed row visible on the side where it now belongs.

## Picker Actions

The shared `DevicePicker` receives a `server` contract with these actions:

- `onAdd` calls `selection.add` for an individual device.
- `onRemove` calls `selection.remove` for an individual device.
- `onAddAll` invokes `usePolicyPickerBulk` with the assignable server count and locally shown dropped rows.
- `onRemoveAll` invokes the same bulk abstraction with the assigned server count and locally shown added rows.
- `selectedIds` is provided on the Available side so selected devices can be represented while they remain in the server’s assignable result.
- `disabled` combines the form’s disabled state with the bulk operation’s busy state.

Bulk operations receive the deferred server filter and search. Therefore, Add All and Remove All apply to the server-defined matching set rather than only the rows currently loaded in the browser.

## Loading, Pagination, and Failure Handling

The module follows the loading standard used across the Software area:

1. `LoadingSuspense` owns the read boundary and announces the operation as `Loading devices`.
2. `useLoadingScope` causes `DevicePicker` to render a full skeleton page without starting a query.
3. `usePaginationFragment` controls the active half’s cursor and next-page state.
4. A next-page request shows skeleton rows while retaining existing rows.
5. `ContentErrorBoundary` isolates picker failures from the rest of the policy form.
6. Facet failures fall back to empty filter options rather than removing either device list.

The policy id is used as the picker boundary reset key. Opening a different stored policy or switching between a stored and new policy therefore resets the error state correctly.

## Policy Form Composition

`OsPolicyForm` composes the picker with the rest of the policy configuration:

- `OsPolicyBasicsFields` contains policy identity and basic settings.
- `OsPolicyWindowFields` defines when updates install and how restart behavior is handled.
- `OsPolicyIncidentFields` configures incidents and optional tickets.
- `OsPolicyScopeFields` defines customer and operating-system scope.
- `OsPolicyDevicePicker` edits explicit device membership.

The form does not use a native form element. Header buttons do not have an implicit submit type, so Back and Delete do not accidentally save the policy. The form’s `busy` state combines loading, access loading, save and leave transitions, and deletion transitions; that state is passed to all fields and to the device picker.

When saving would move devices from other policies, `useOsPolicyForm` reports the move through `asking`. The form opens `MoveDevicesModal` and waits for confirmation before calling the save operation. This preserves the user’s explicit confirmation boundary for policy ownership changes.

## Supporting Form Primitives

### Policy Sections

`OsPolicySection` is a small layout primitive. It renders an optional heading, its children, and an optional hint. Passing `title: null` supports the form’s unheaded group at the top of a policy form.

### Select Fields

`OsPolicySelect` binds one of the policy’s enumerated fields through React Hook Form’s `Controller`. It passes field validation to the design-system trigger so the error is both visible and associated with the control.

If the stored value is no longer present in the current offered options, `withStoredOption` inserts a labelled fallback at its locale-aware numeric position. This prevents a policy containing a value introduced by Mingo or a newer API from rendering an empty select.

### Ticket Defaults

`OsPolicyTicketFields` adapts `ticketStatusId` and `ticketAssigneeId` to `ProfileTicketFields`. It only writes a changed value back to the policy form. The shared `incidentSettingsInput` helper further constrains these values when they are submitted:

- Severity is included only when incident creation is enabled.
- Ticket creation is enabled only when incident creation and ticket creation are both enabled.
- Ticket status and assignee are sent only with ticket creation.
- Relay ids are converted to raw API ids with `rawIdOfType`.

## OS Update Presentation Contracts

Although the device picker is the central component, the associated OS & Updates files define the vocabulary used around policy and update screens.

### Incident Settings

`IncidentSettings` normalizes the inline Relay fragment for incident creation, severity, ticket creation, ticket status, and ticket assignee. `knownSeverity` guards against a server enum value unknown to this build. Unknown values become `null` rather than being passed through as an invalid local enum.

`DEFAULT_INCIDENT_SEVERITY` is Medium. The shared copy explains that two failed installs create a policy-failed incident when enabled, and that disabling incident creation yields an update-failed notification instead.

### Update Labels and Statuses

`os-update-presentation` maps API enums to product labels for:

- Update classification and Microsoft severity.
- Per-device installation status, including skipped updates.
- Reboot behavior and product type.
- Incident severity and days of the week.
- Install windows, durations, restart rules, KB articles, Windows versions, and editions.
- Device manageability reasons and failure notes.

Unknown enum-like values receive a safe fallback label, allowing the UI to remain informative when the server is newer than the frontend.

### Stability

`os-update-stability` presents stability scores on a 1-to-10 scale. Scores below `WORSE_THAN_SCORE`, which is 7, are marked as worse and may include reasons such as blue screens, unexpected shutdowns, application crashes, or rollback. A tenant with no median score reports either `Collecting` or an empty value depending on whether devices are still reporting.

## Shared OS & Updates UI Patterns

Several associated components provide the surrounding interaction patterns:

- `OsNotice` renders informational, success, and warning notices with optional RBAC-aware actions and dismissal.
- `ModalConfirmFooter` gives modals a consistent Cancel and confirmation action, keeping confirmation disabled while previews load or requirements are unmet.
- `ModalTable` renders short modal lists with a bounded scroll frame and skeleton rows.
- `TurnOnForAllModal` previews devices that will join policies before enabling fleet-wide auto-update.
- `AutoUpdateModals` composes the no-auto-update and Turn On for All modal pair.
- `AutoUpdateAllSetting` reads the global setting and existing-policy count, requiring Software Manage access across every customer.
- `DeviceNameCell` combines connectivity state, a legacy device-type icon, and a null-safe device name.
- `SwitchCard` presents a labelled setting with loading and access-requirement handling.
- `WarningValue` presents stability values, loading bars, empty values, and accessible warning tooltips.

These components keep policy behavior consistent with OS update lists and detail pages without putting policy-specific query logic into the device-picker boundary.

## Relationship to Shared Software Infrastructure

The picker follows conventions from the shared Software infrastructure represented in the module tree:

- `SoftwarePageShell` supplies section navigation, page padding, and a page-level error boundary.
- `SoftwareTabNavigation` exposes OS & Updates only when the OS patching gate is enabled, while keeping the active OS route stable.
- `SoftwareListFrame` demonstrates the broader pattern of separating live controls from deferred server variables, URL state, pagination, and loading rows.
- `SoftwareDetailView` keeps independent data islands visible while record and tab queries load in parallel.
- Shared table components use real columns and loading cells during reads instead of replacing the layout with a generic spinner.

The policy picker specializes those conventions for a two-half, form-local selection workflow rather than a URL-paged fleet list.

## Access and Disabled States

The policy form passes `disabled` while it is loading, checking access, saving, leaving, or deleting. The picker also disables itself while a bulk operation is active. Access requirements are applied by neighboring policy settings and modal actions, including `SOFTWARE_MANAGE` and every-customer requirements where the operation affects the entire tenant set.

A disabled state is not treated as an empty data state. The picker retains its structure and rows where possible, preventing the user from confusing a locked operation with a device query that returned no matches.

## Invariants and Maintenance Guidance

When changing this module, preserve these invariants:

1. **Keep stored and local state distinct.** Do not derive the form selection only from the currently visible page.
2. **Reset narrowing on tab changes.** Available and Selected are independent server lists.
3. **Keep server counts authoritative.** Browser rows are paged and cannot represent the full matching set.
4. **Reconcile both local additions and removals.** Otherwise a saved-but-not-yet-persisted change appears on the wrong half.
5. **Do not send the current narrowing to facet reads.** Facets must remain useful after the first selection.
6. **Keep facet failure isolated.** A missing filter response should not remove device rows.
7. **Use the existing loading and error boundaries.** Query components should not fetch from a loading scope.
8. **Keep bulk actions aligned with deferred variables.** Bulk operations must act on the same server-defined set the user sees.
9. **Preserve explicit confirmation for cross-policy moves.** Moving devices can change another policy’s membership.
10. **Use safe fallbacks for newer enum values.** Presentation should degrade to a readable value rather than crash.

## Operational Data Flow Summary

```mermaid
flowchart LR
    Controls["Search and Filters"] --> Debounce["Debounce and Defer"]
    Debounce --> RelayVars["Relay Variables"]
    RelayVars --> Connections["Available and Assigned Connections"]
    Connections --> ServerRows["Server Rows and Counts"]
    Selection["Form Selection"] --> Reconcile["Policy Picker Rows"]
    ServerRows --> Reconcile
    Reconcile --> Visible["Visible Picker Half"]
    Visible --> Edits["Add, Remove, Add All, Remove All"]
    Edits --> Selection
    Selection --> Confirm["Save or Confirm Device Moves"]
    Confirm --> Persist["Persist Policy"]
```

## Testing Considerations

The most important behavior to test is not the visual table itself but the boundary between server state and form state:

- A new policy has no assigned query and starts with an empty selected side.
- A stored policy shows its assigned devices and assignable devices in separate connections.
- Switching tabs clears search and filters.
- Adding an available device immediately shows it as selected without waiting for a save.
- Removing an assigned device immediately shows it as available.
- Search and filters do not cause locally changed rows to disappear when the server has returned them under the same narrowing.
- Add All and Remove All use server counts and deferred variables.
- Loading a next page preserves existing rows and displays skeleton rows for the request.
- A failed facet read leaves both lists visible with no filter options.
- A failed list read can be retried without losing the surrounding policy form.
- A stored select value absent from offered options remains visible and selectable.
- Incident input omits severity and ticket fields when their parent switches are disabled.
- A policy save that moves devices requires the move confirmation modal.

## Summary

Ticket Types Os Policy Device Picker is a stateful adapter between the OS policy form and the shared server-backed device picker. Its core design is the separation of persisted connections, deferred server queries, and local form selection. Around that core, the module supplies resilient facet loading, pagination, bulk operations, consistent loading and error boundaries, policy field primitives, and the presentation vocabulary required by the broader OS & Updates experience.

# Monitoring

The Monitoring module provides the web application experience for defining, assigning, testing, and reviewing endpoint monitoring workloads. It combines two Fleet-backed resources—Policies and Queries—with a separate built-in Insight Checks experience that supports global defaults and scoped exceptions.

The module is implemented under `apps/web/src/app/(app)/monitoring`. Its core responsibilities are:

- Presenting Policies and Queries through a shared tab navigation surface.
- Managing Policy and Query CRUD operations through Fleet API clients and TanStack Query.
- Testing osquery SQL against one or more Fleet hosts through a live campaign stream.
- Showing device-level policy compliance and query assignment data using names and metadata from the device registry.
- Managing built-in Insight Checks through Relay fragments, GraphQL mutations, and scope-aware threshold forms.
- Providing confirmation, loading, error, and success feedback for destructive and asynchronous operations.

## Module Structure

The module has four functional areas:

| Area | Responsibility | Primary data technology |
| --- | --- | --- |
| Navigation | Switches between Policies and Queries and synchronizes the selected tab with the URL when appropriate. | Next.js router and shared tab components |
| Policies | Lists, creates, updates, deletes, and tests Fleet policies; displays host compliance. | Fleet REST API and TanStack Query |
| Queries | Lists, creates, updates, deletes, and tests saved osquery queries. | Fleet REST API and TanStack Query |
| Insight Checks | Configures built-in checks, defaults, and customer, tag, or device exceptions. | Relay GraphQL and Relay store updates |

```mermaid
flowchart TD
    Monitoring["Monitoring"] --> Navigation["Policies and Queries Navigation"]
    Monitoring --> Policies["Policy Management"]
    Monitoring --> Queries["Query Management"]
    Monitoring --> Checks["Insight Checks"]
    Policies --> Fleet["Fleet API"]
    Queries --> Fleet
    Policies --> Campaign["Live Query Campaign"]
    Queries --> Campaign
    Checks --> Relay["Relay GraphQL Store"]
    Campaign --> Socket["SockJS Framed WebSocket"]
    Socket --> Fleet
    Policies --> Devices["Device Registry"]
    Queries --> Devices
```

## Navigation And Shell Integration

`MonitoringTabNavigation` defines the module's two visible tabs:

- **Policies**, rendered with the folder-shield icon.
- **Queries**, rendered with the bracket-curly icon.

The active tab defaults to Policies. Outside the Manhattan v2 navigation shell, a tab change replaces the current URL with the same pathname and a `tab` query parameter. When the module is rendered inside the Manhattan dock, the local tab bar is omitted because the shell supplies navigation for both destinations. Consumers can also provide `activeTab` and `onTabChange` to control navigation externally.

The navigation component imports the `Policies` and `Queries` views directly, so the tab definition is both the navigation model and the view registry.

## Policy Management

### Policy Data Model

The `Policy` type represents a Fleet policy and its monitoring summary:

- Identity and content: `id`, `name`, `query`, `description`, `platform`, and optional `category`.
- Ownership: author identity and optional team assignment.
- Execution behavior: enabled state, criticality, calendar event behavior, and resolution text.
- Fleet summary: passing host count, failing host count, update timestamp, and optional included hosts.
- Audit metadata: creation and update timestamps.

`PolicyFilters` provides status and source filter arrays for policy-oriented views.

### Policy Query And Mutation Lifecycle

`usePolicies` owns the TanStack Query cache and delegates transport to `fleetApiClient`:

1. `fetchPolicies` loads a filtered policy list.
2. `createPolicyApi` creates a policy and returns the created record.
3. `updatePolicyApi` partially updates an existing record.
4. `deletePolicyApi` deletes a policy by numeric identifier.
5. Any successful mutation invalidates the complete `policies` query-key family, allowing all parameterized lists to refresh.
6. Success and failure are surfaced through toast notifications and optional caller callbacks.

The hook returns stable empty arrays while data is unavailable, normalized loading and error state from `queryState`, a refetch function, mutation status flags, and the underlying query for advanced consumers.

```mermaid
sequenceDiagram
    participant View as "Policy View"
    participant Hook as "usePolicies"
    participant Cache as "TanStack Query Cache"
    participant Fleet as "Fleet API Client"

    View->>Hook: Request policy list
    Hook->>Cache: Read parameterized query key
    Cache->>Fleet: Fetch policies
    Fleet-->>Cache: Policy list
    Cache-->>View: Policies and query state
    View->>Hook: Create, update, or delete
    Hook->>Fleet: Send mutation
    Fleet-->>Hook: Return success or error
    Hook->>Cache: Invalidate policy query family
    Hook-->>View: Toast and callback
```

### Policy Device Rows

`PolicyDeviceRow` is the table-facing model created by joining Fleet hosts with the application device registry. Each row carries:

- Fleet identity and hostname.
- The canonical application device name, falling back to the Fleet host name.
- Device type, operating system, organization, and organization image metadata.
- A compliance status of `non-compliant`, `passing`, or `pending`.
- The machine identifier and Fleet host identifier.

This join keeps policy tables consistent with the names used throughout the rest of the application while retaining the Fleet identifier required for actions and live queries.

## Query Management

### Query Data Model

The `Query` type models a saved osquery query. It includes:

- Query identity, name, SQL, description, and author metadata.
- Scheduling fields such as interval and last execution time.
- Assignment and execution controls including observer permissions, team, platform, minimum osquery version, automation, logging, and result-discard behavior.
- Fleet metadata including saved state, pack association, creation and update timestamps, software context, and output size.

Query reporting is represented separately because report data is host-oriented:

- `HostQueryReport` represents a query report returned for one host. Its `report_id` is the query identifier, while frequency must be joined from the global `Query` record.
- `HostQueriesResponse` wraps paginated host reports and navigation metadata.
- `QueryReportResponse` contains query results across hosts and indicates whether output was clipped.
- `QueryReportResult` stores a host, fetch timestamp, and string-valued result columns.
- `QueryReportParams` controls result ordering.

### Query Query And Mutation Lifecycle

`useQueries` follows the same cache-oriented structure as `usePolicies`, with a separate `queries` query-key family:

1. Lists are fetched with optional team and text filters.
2. Create and update payloads accept query content plus optional scheduling and execution settings.
3. Fleet responses are unwrapped from their `{ query: ... }` envelope before they reach the view.
4. Successful create, update, and delete operations invalidate every query list.
5. Toasts provide consistent success and error feedback, while callbacks allow detail pages and dialogs to transition after a mutation.

The hook distinguishes list keys from detail keys even though the detail query is not used by the shown CRUD functions. A nullable detail identifier allows consumers to construct a key before an identifier is available without accidentally fetching it.

## Live Query Testing

### Test Query Experience

`TestQuerySection` is the reusable test surface placed beneath a query editor. It begins closed and can be opened only when the current editor contains a query. The panel provides:

- A searchable device selector.
- Only devices with a Fleet host identifier as selectable targets.
- Alphabetical device ordering by canonical device name.
- An ONLINE or OFFLINE tag based on current connectivity, not lifecycle status.
- Started, duration, and status statistics.
- Run, stop, and test-again actions.
- Live result, empty-result, and error rendering through shared test-result components.
- A verified link to the Osquery schema documentation at `https://osquery.io/schema`.

Canceling a test stops the active run, clears the selected host, resets test state, and closes the panel.

### Per-Device Quick Query

`QuickQueryPanel` provides the same live-query mechanism inside a policy device row. It copies the policy SQL into an editable, test-only draft. Changes in this editor never update the saved policy. The panel targets exactly one Fleet host and owns its test state for the lifetime of the expanded row.

The panel keeps timing and action controls stable while the action changes among Run Quick Query, Stop Test, and Test Again. Device naming uses the canonical registry name when available and Fleet's name as a fallback.

### Campaign Transport And State

`useLiveCampaign` coordinates campaign creation, authentication, streaming, aggregation, cancellation, and timeout behavior:

1. It obtains the Fleet API token through the app GraphQL endpoint and caches it indefinitely with TanStack Query.
2. It resolves an explicit host selection, or finds the dynamic All Hosts label when no hosts are supplied.
3. It creates a Fleet live-query campaign through `fleetApiClient.runLiveQuery`.
4. It opens a WebSocket derived from Fleet's SockJS URL.
5. After the SockJS open frame, it sends authentication and campaign-selection messages.
6. It parses open, data, heartbeat, and close frames and deduplicates repeated raw frames.
7. It aggregates totals, row results, empty responses, host errors, and response counts.
8. It finishes with an explicit reason: completed, canceled, timeout, or error.

The campaign has a five-minute timeout and a maximum of 250,000 result or error records. A server `finished` status is the only normal success path. A dropped connection, timeout, or user cancellation cannot be mistaken for success merely because some rows arrived.

```mermaid
flowchart TD
    Start["User Starts Test"] --> Validate["Validate SQL and Fleet Token"]
    Validate -->|"Invalid"| Failure["Show Error Toast"]
    Validate -->|"Valid"| Select["Select Hosts or All Hosts Label"]
    Select --> Create["Create Fleet Campaign"]
    Create --> Connect["Open SockJS WebSocket"]
    Connect --> Authenticate["Authenticate and Select Campaign"]
    Authenticate --> Stream["Receive Totals and Host Results"]
    Stream --> Aggregate["Aggregate Results, Errors, and Empty Hosts"]
    Aggregate --> Finished{{"Finished Status?"}}
    Finished -->|"No"| Timeout{{"Timeout or Connection Error?"}}
    Timeout -->|"No"| Stream
    Timeout -->|"Yes"| ErrorEnd["Finish With Error or Timeout"]
    Finished -->|"Yes"| Success["Finish As Completed"]
    Stream --> Cancel["User Cancels"]
    Cancel --> Canceled["Finish As Canceled"]
```

### Campaign Result Semantics

The live campaign exposes separate collections and counters so the UI can distinguish these cases:

- A host with rows contributes to `results` and `hostsResponded`.
- A successful host with no rows contributes to `emptyResults`.
- A host-level error contributes to `errors` and `hostsFailed`, including the host and osquery version when Fleet provides them.
- Totals describe Fleet's campaign population: total count, online hosts, offline hosts, and hosts missing in action.
- `connectionState` reports disconnected, connecting, or connected independently of campaign status.
- `startedAt` supports elapsed-time presentation, while `stopReason` feeds the shared status indicator.

## Insight Checks

Insight Checks are built-in monitoring checks with a global setting and optional more-specific exceptions. Their implementation is separate from the Fleet Policy and Query CRUD flows and uses Relay fragments and mutations.

### Scope Model

A check setting can be written at one of four scopes:

- `GLOBAL`: the default for every device without an exception; it has no scope identifier.
- `CUSTOMER`: an organization-specific exception.
- `TAG`: a device-tag exception.
- `DEVICE`: a single-device exception.

`CheckScope` captures this distinction, while `PickedScope` is the form representation used when selecting a customer, tag, or device. `scopeInput` omits `scopeId` for GLOBAL because the API rejects an identifier at that scope.

### Check And Override Transformation

The Relay fragments expose built-in check metadata, parameters, and overrides. The transformation utilities convert Relay data into view models:

- `Check` contains the display name, platform, severity, interval, enabled state, override count, and threshold parameters.
- `CheckParameter` records the current value, built-in default, bounds, units, firing condition, and whether the value is stored globally.
- `CheckOverride` records scope identity, optional enabled state, only the thresholds stored at that scope, device count, update time, and the last editor.
- `toCheckWithOverrides` returns the check and all transformed exceptions.
- `overrideScope` safely converts known exception types back to writable scopes and returns null for an unknown scope type.

A null enabled value or an omitted threshold means inheritance from a less-specific scope. This inheritance rule is central to both form behavior and mutation payload construction.

### Check Configuration Controls

The check components provide the following interactions:

- `CheckEnabledSwitch` renders an inert off switch while the check is still being read, then reports an explicit enabled state through `onToggle`.
- `CheckTableRow` carries row state and admin or owner actions in the row object itself, avoiding stale values caused by memoized column closures.
- `CheckOverridesReader` loads exceptions from Relay with a store-or-network policy and renders null while loading or when its error boundary catches a read failure.
- `PickerField` provides a single reusable customer, tag, or device selector. It preserves the selected option even when the current search result no longer contains it and supports server-side search.
- `EditDefaultModal` validates threshold values, saves only the global default changes, explains that exceptions retain their own values, and notes that measurements apply on the next run.
- `TurnOffCheckModal` explains that global disablement does not stop exceptions that explicitly keep a check enabled.
- Override rows expose edit and delete actions and optionally link to the customer or device represented by the exception.

### Check Mutation Semantics

`useCheckMutations` exposes save, reset, and delete-all-overrides operations:

- A non-empty `CheckSettingDraft` becomes an `updateInsightCheckSetting` mutation.
- An empty draft becomes a reset because the update API rejects an update with no stored fields.
- A GLOBAL mutation can update the Relay record directly.
- An override mutation is followed by a network-only refresh of both the selected check and the global check list so exception counts, rows, and inherited values remain accurate.
- Successful writes refresh the store and show a success toast, normally with the next-run note.
- Relay errors are converted to user-facing messages through the shared API error formatter.

```mermaid
flowchart LR
    BuiltIn["Built-In Check"] --> Global["GLOBAL Default"]
    Global --> Customer["CUSTOMER Exception"]
    Global --> Tag["TAG Exception"]
    Global --> Device["DEVICE Exception"]
    Customer --> Effective["Effective Device Setting"]
    Tag --> Effective
    Device --> Effective
    Global --> Effective
    Effective --> Measurement["Next Measurement Run"]
```

## Shared Error, Loading, And Feedback Patterns

The module uses shared application primitives rather than implementing local versions of common states:

- Loading boundaries prevent incomplete Relay reads from rendering interactive forms.
- Content error boundaries allow exception-dependent dialogs to render safely when the read fails.
- TanStack Query exposes query state and mutation pending flags for Fleet resources.
- Relay mutation handlers refresh affected records and keep list and detail views synchronized.
- Toasts distinguish successful writes, validation failures, transport failures, campaign errors, cancellation, and timeout.
- Confirm dialogs protect policy and query deletion and check disablement operations.

## Dependency And Integration Boundaries

Monitoring depends on the following application boundaries:

- `fleetApiClient` for Policies, Queries, live campaign creation, Fleet labels, and host-oriented data.
- `apiClient` for the GraphQL lookup that retrieves the Fleet API token.
- The device registry and device utility functions for canonical names, Fleet host identifiers, and connectivity.
- Relay generated types and GraphQL fragments for Insight Checks.
- Shared OpenFrame frontend components for tabs, forms, editors, selectors, test results, timing statistics, icons, and toasts.
- TanStack Query for asynchronous Fleet data and token caching.
- Next.js navigation for URL-synchronized tab state.

The repository consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library at the pinned package URL recorded in the repository ecosystem facts. Monitoring uses that library for UI primitives, query-result types, device helpers, and shared test-run presentation.

## Operational Invariants

Maintainers should preserve these invariants when changing the module:

1. Fleet host identifiers, not application device identifiers, are sent to live-query campaigns.
2. Device display names should prefer the canonical device registry name and use Fleet's display name only as a fallback.
3. A live campaign is successful only after the server reports `finished`.
4. Closing or canceling a live-query panel must clean up the WebSocket and timeout.
5. Global check writes must not include a scope identifier.
6. An empty check draft must be translated into a reset mutation.
7. Override writes must refresh both the selected check and the global check list.
8. Exceptions inherit unset values; forms must not silently convert inheritance into an explicit value.
9. Query and policy mutations must invalidate their complete cache families so filtered lists cannot remain stale.
10. Destructive actions must retain confirmation dialogs and explicit pending or error feedback.

## Summary

Monitoring is a composition layer over Fleet, Relay, the device registry, and shared OpenFrame UI infrastructure. Policies and Queries provide durable Fleet configuration and host reporting, while live campaigns provide immediate SQL validation. Insight Checks add inherited, scope-aware monitoring settings with Relay-backed consistency. Together, these flows give operators a single module for configuring monitoring, testing behavior, and understanding device-level outcomes without mixing the distinct transport and consistency models used by each feature.

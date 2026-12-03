# Settings Troubleshooting

## Overview

The Settings Troubleshooting module provides the filter and control surface for investigating device logs. It combines customer and device scoping, log time-range selection, free-text search, severity filtering, and optional automatic refresh into a single toolbar-oriented experience.

The module is intentionally thin: it owns the presentation and interaction state needed by the troubleshooting controls, while device retrieval, device-log filtering, feature-flag evaluation, and shared UI behavior remain in existing application and shared-library components.

The module currently contains two core components:

- `DeviceFilterProps`, implemented by `DeviceFilter` in `apps/web/src/app/(app)/settings/troubleshooting/components/device-filter.tsx`.
- `TroubleshootingToolbarProps`, implemented by `TroubleshootingToolbar` in `apps/web/src/app/(app)/settings/troubleshooting/components/troubleshooting-toolbar.tsx`.

## Architecture Overview

```mermaid
flowchart TD
    Page["Troubleshooting Page"] --> Toolbar["Troubleshooting Toolbar"]
    Toolbar --> Customer["Organization Filter"]
    Toolbar --> Device["Device Filter"]
    Toolbar --> Range["Device Log Range Select"]
    Toolbar --> Auto["Auto-Update Checkbox"]
    Toolbar --> Search["Log Search Input"]
    Toolbar --> Levels["Device Log Level Chips"]
    Customer --> Scope["Customer Scope"]
    Scope --> Device
    Device --> Query["React Query Device Page Query"]
    Query --> API["Device Page API"]
    Device --> Options["Device Options and Status Display"]
    Search --> LogFilters["Device Log Filters"]
    Range --> LogFilters
    Levels --> LogFilters
    LogFilters --> LogList["Troubleshooting Log List"]
    Auto --> Refresh["Parent Refresh Behavior"]
```

`TroubleshootingToolbar` is the composition boundary. It receives the current customer, device, log-filter, and auto-update state from its parent and emits user changes through callbacks. `DeviceFilter` is the data-backed control inside that boundary: it translates search text and customer scope into a server-side device query and presents the result as autocomplete options.

## Component Responsibilities

### Troubleshooting Toolbar

`TroubleshootingToolbar` lays out the troubleshooting controls in three visual rows:

1. A responsive picker row containing the customer picker when enabled, the device picker, the log-range selector, and the Auto-Update checkbox.
2. A log search input.
3. Device log level chips.

The component does not fetch data or own the filter state. Its `TroubleshootingToolbarProps` contract requires the parent to provide the current values and handlers for each state transition.

#### Customer Feature Flag Behavior

The `customerFilter` prop is a `FeatureFlagGate` with three meaningful states:

- `on`: renders the customer picker and allows customer scope to constrain the device picker.
- `off`: removes the customer picker and gives the layout an additional large-screen column for the remaining controls.
- `loading`: renders the customer-picker slot through `LoadingWhen`, preserving the row geometry while feature-flag evaluation completes.

The device picker receives `organizationIds` only when the customer filter is `on` and at least one customer is selected. An empty customer selection therefore means that devices can be searched across the tenant rather than being restricted to a customer subset.

#### Log Controls

The toolbar delegates log-specific behavior to the `DeviceLogFilters` object supplied by the parent:

- `filters.range` and `filters.changeRange` control the predefined time range.
- `filters.customRange` and `filters.changeCustomRange` control a custom range.
- `filters.pickerBounds` constrains the range picker.
- `filters.search` and `filters.setSearch` control text search.
- `filters.searchError` exposes search validation feedback.
- `filters.selectedLevels` and `filters.toggleLevel` control severity selection.

This keeps the toolbar independent of the query and URL synchronization strategy used by the surrounding troubleshooting page.

#### Auto-Update

The Auto-Update control is a controlled `CheckboxBlock` with the stable identifier `troubleshooting-auto-update`. The toolbar reports changes through `onAutoUpdateChange`; the parent decides how that setting affects refresh scheduling and log retrieval. Refresh itself is deliberately outside the toolbar, as indicated by the component's design comments.

### Device Filter

`DeviceFilter` is a controlled, multi-select autocomplete for device machine IDs. Its public contract is represented by `DeviceFilterProps`:

- `value` contains selected machine IDs, including IDs restored from a URL or shared link.
- `onChange` reports the next selected machine IDs.
- `organizationIds` optionally limits the search to selected customers.
- `disabled` disables interaction.
- `className` allows layout customization.

The control displays `Show All Devices` when no device is selected and caps selections with `TROUBLESHOOTING_PICK_LIMIT`.

## Device Search Data Flow

```mermaid
sequenceDiagram
    participant User
    participant Filter as "Device Filter"
    participant Debounce as "Debounced Search"
    participant Cache as "React Query Cache"
    participant API as "Device Page API"
    participant Picker as "Autocomplete"

    User->>Filter: Enter device search text
    Filter->>Debounce: Wait 300 milliseconds
    Debounce->>Cache: Resolve page key with scope and search
    Cache->>API: Fetch up to 50 matching devices
    API-->>Cache: Return device page
    Cache-->>Filter: Preserve previous data while loading
    Filter->>Picker: Map and sort device options
    Picker-->>User: Show live devices first
    User->>Filter: Select or remove machine IDs
    Filter-->>User: Emit selected IDs through onChange
```

### Query Construction

The filter builds one memoized `filter` object containing:

- `DEFAULT_DEVICES_LIST_STATUSES`, so the picker uses the same default device status scope as the device list.
- `organizationIds`, when a customer scope is supplied.

The same object is used both in the `deviceQueryKeys.page` cache key and in `fetchDevicesPage`. This keeps cache identity aligned with the request parameters. Search text is debounced by 300 milliseconds, and each request asks for `OPTIONS_LIMIT` entries, currently 50.

`keepPreviousData` allows the open picker to retain its existing rows while a new search resolves. Client-side filtering is disabled because matching is performed by the server through `fetchDevicesPage`.

### Option Preparation

Returned devices are processed in two stages:

1. `sortDevicesLiveFirst` puts live devices before other returned devices.
2. `toDeviceOption` converts each device into an autocomplete option and uses `useDeviceStatusDisplay` to provide status presentation.

The resulting options are merged with a local `picked` map. When a selected device is no longer present in the current server response, its previously displayed option is retained. If a selected machine ID came from a restored URL and has never appeared in a search result, the autocomplete can fall back to displaying the machine ID until a richer option is available.

## State Ownership And Boundaries

```mermaid
flowchart LR
    Parent["Troubleshooting Page State"] -->|"customers and devices"| Toolbar["Troubleshooting Toolbar"]
    Toolbar -->|"customer and device callbacks"| Parent
    Parent -->|"Device Log Filters"| Toolbar
    Toolbar -->|"range, search, and level callbacks"| Parent
    Parent -->|"auto-update value"| Toolbar
    Toolbar -->|"auto-update callback"| Parent
    Toolbar -->|"customer scope"| Device["Device Filter"]
    Device -->|"machine ID selection"| Toolbar
    Device -->|"server-side search"| Fleet["Device Query and Fleet API"]
```

The separation of responsibilities is important for predictable troubleshooting behavior:

- The parent owns durable filter state, including URL-compatible values.
- The toolbar owns composition and responsive layout, not query state.
- The device filter owns transient search text, debounce timing, query execution, and selected-option retention.
- Shared device-log controls own the semantics of range and severity changes.
- The feature-flag gate controls whether customer scoping is available.

## Responsive Layout

The first toolbar row uses a one-column layout by default and changes to two columns at the `content-md` breakpoint. At larger sizes, it uses three columns when customer filtering is disabled and four columns otherwise. This prevents the customer picker from leaving an unused layout slot when the feature is unavailable.

The range selector uses flexible minimum widths so it remains usable alongside the other controls. The search input is placed below the picker row, and the level chips occupy the final row to keep the primary scoping controls visually grouped.

## Loading And Error Behavior

The customer picker uses `LoadingWhen` while the customer feature flag is loading. This avoids layout reflow and communicates that the customer-scope decision is not yet available.

The device picker exposes its React Query state directly:

- `query.isLoading` enables the autocomplete loading state.
- `query.isError` produces the user-facing error `Couldn't load devices`.
- Previous options remain visible during a replacement query because the query uses `keepPreviousData`.

Search validation errors come from `filters.searchError` and are passed to the shared `Input`. Device-query errors and log-search validation errors therefore remain distinguishable to users.

## Selection Semantics

Customer and device selections are both controlled arrays. An empty customer array means all customers, while an empty device array means all devices in the tenant. When customer filtering is active, a non-empty customer array narrows the device search to those organizations.

The device picker records newly selected options in a `ReadonlyMap` keyed by machine ID. This cache is not the source of truth for selection; `value` remains authoritative. The map only preserves labels for selected IDs that are temporarily absent from the current search result.

Selection changes are handled in two steps:

1. Newly added IDs are matched against the currently visible options and saved in the local picked-option map.
2. The complete next ID array is emitted through `onChange`.

This supports multi-select behavior without losing selected chips when the user changes the search query.

## Dependency Map

The module relies on existing application and shared-library contracts rather than duplicating them:

| Dependency | Role |
| --- | --- |
| `OrganizationFilter` | Customer selection and customer-scope presentation. |
| `fetchDevicesPage` | Server-side device search and pagination. |
| `deviceQueryKeys` | React Query cache-key construction for device pages. |
| `DEFAULT_DEVICES_LIST_STATUSES` | Default device status scope. |
| `useDeviceStatusDisplay` | Human-readable device status presentation. |
| `sortDevicesLiveFirst` | Ordering live devices before other devices. |
| `toDeviceOption` | Mapping device records to autocomplete options. |
| `DeviceLogRangeSelect` | Predefined and custom log time ranges. |
| `DeviceLogLevelChips` | Log severity selection. |
| `DeviceLogFilters` | Parent-owned log-filter state contract. |
| `FeatureFlagGate` | Customer-filter feature availability and loading state. |
| `TROUBLESHOOTING_PICK_LIMIT` | Shared selection limit for troubleshooting pickers. |
| `Autocomplete`, `Input`, `CheckboxBlock`, and `LoadingWhen` | Shared interaction, loading, and validation UI. |
| React Query | Cached, asynchronous device-page retrieval. |

## Operational Troubleshooting Guidance

When a device is not available in the picker, first verify the customer scope. A selected customer limits the device query; clear the customer selection to search the full tenant fleet. Then check the search term and the device's status, because the query uses the default device-list status scope.

When a selected device label changes or temporarily becomes an ID, the picker may be waiting for a search response that contains the device. The selected machine ID remains authoritative, and the local picked-option cache is designed to preserve the last known label where possible.

When the list appears stale while searching, the picker is intentionally retaining previous query data during the replacement request. Wait for the loading state to settle before interpreting the displayed rows as the final result.

When customer filtering appears or disappears, check feature-flag resolution. The `loading` state intentionally renders a placeholder, while `on` and `off` change both available controls and large-screen column layout.

When Auto-Update does not refresh logs, inspect the parent page's refresh scheduling rather than this toolbar. The toolbar only emits the checkbox state; refresh orchestration is outside this module.

## Extension Considerations

Changes to device filtering should preserve alignment between the query key and request filter. If a new scope parameter is added to the request but not to `deviceQueryKeys.page`, cached results can be incorrectly reused across scopes.

Changes to option mapping should preserve selected-option retention. Removing the local picked-option merge can cause selected devices to lose their labels whenever a subsequent search does not include them.

Changes to customer gating should preserve the distinction between `undefined` organization scope and an empty selection. In the current design, `undefined` means search the full fleet; a non-empty array means restrict results to selected customers.

Changes to layout should retain the loading placeholder behavior so feature-flag resolution does not move the toolbar controls while the page is becoming interactive.

# Features Feature Table

The Features Feature Table module is the shared table-layout and test-fixture layer for feature-oriented data views in OpenFrame. It is supplied by the `@flamingo-stack/openframe-frontend-core` package and consumed by this repository's web application.

The module standardizes three concerns:

- Translating feature-table layout options into the underlying `DataTable` props.
- Rendering the common two-line text pattern used by card rows and grid cells.
- Providing deterministic loaded, loading, and empty fixtures for representative feature tables and selectors.

The implementation is defined in the OpenFrame OSS Library:

- [`feature-table-grid-cells.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/feature-table-grid-cells.tsx)
- [`feature-table-layout.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/feature-table-layout.ts)
- [`feature-tables.fixtures.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/feature-tables.fixtures.tsx)

## Purpose And Scope

A feature table is a feature-specific view built on the shared `DataTable` primitive. The Features Feature Table module does not own the domain queries, server pagination, filtering APIs, or row-specific business rules. Instead, it defines the presentation contract that lets those feature tables behave consistently in card and grid modes.

The module supports the following representative table families through its fixtures:

- Policies
- Scripts
- Script schedules
- Script executions
- Knowledge-base items
- Logs
- Multi-customer tenants
- Single-customer tenants
- Devices

The fixture file imports the concrete table implementations from their feature areas. This makes the fixtures an integration boundary for markup tests: each table is rendered with realistic rows and with stable loading and empty states.

## Architecture Overview

The module has two runtime helpers and one test-oriented fixture registry. The runtime helpers are deliberately small. Feature-specific column definitions and table components remain responsible for deciding how each domain row is displayed.

```mermaid
flowchart LR
    Host["Feature Table Host"] --> Layout["FeatureTableLayoutProps"]
    Layout --> Mapping["dataTableLayoutProps"]
    Mapping --> DataTable["Shared DataTable"]
    Host --> Cell["GridTextWithDetailCell"]
    Cell --> DataTable
    Fixtures["Feature Table Fixtures"] --> Policies["Policies Table"]
    Fixtures --> Scripts["Scripts Tables"]
    Fixtures --> Knowledge["Knowledge Base Table"]
    Fixtures --> Logs["Logs Table"]
    Fixtures --> Tenants["Tenant Tables"]
    Fixtures --> Devices["Device Selector"]
    Policies --> DataTable
    Scripts --> DataTable
    Knowledge --> DataTable
    Logs --> DataTable
    Tenants --> DataTable
    Devices --> DataTable
```

### Package Boundary

The source components belong to the OpenFrame OSS Library rather than this repository. The frontend consumes them through the pinned preview package dependency recorded by the repository ecosystem metadata:

- Package: `@flamingo-stack/openframe-frontend-core`
- Consumed version: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`

This boundary is important when changing a helper or fixture. The implementation and its source-level tests must be updated in the library, while this repository exercises the published package in its application context.

## Runtime Components

### Feature Table Layout Props

`FeatureTableLayoutProps` describes the layout-specific options accepted by a feature table:

- `layout` selects the `DataTable` layout and defaults to `cards`.
- `tableMaxHeight` supplies the grid table's maximum height.
- `tableSettings` supplies the grid table's column-settings and saved-column-layout configuration.

The contract intentionally keeps layout concerns separate from table columns. A column becomes grid-ready through its own definition, such as a size, a grid-cell renderer, or an action-column configuration.

### Data Table Layout Props

`dataTableLayoutProps` maps the feature-level options to the smaller `DataTable` prop set:

| Feature-table layout | Returned `DataTable` props | Behavior |
| --- | --- | --- |
| `cards` or omitted | `layout: "cards"` | Does not forward grid-only height or settings. |
| `grid` | `layout`, `maxHeight`, and `settings` | Enables the grid layout and forwards the optional height and settings. |

This prevents grid-specific configuration from changing the card presentation. In particular, `tableMaxHeight` and `tableSettings` are not passed through when the table remains in its default card layout.

### Slot Content Detection

`hasSlotContent` determines whether a host-provided slot contains something worth rendering. It treats `null`, `undefined`, `false`, and the empty string as empty. Other React nodes, including numeric values and elements, count as content.

This is used to avoid mounting an empty metadata row. In grid mode, a table can place a card header's right-hand slot above the table through `DataTable.Meta`; suppressing an empty slot prevents unnecessary vertical space.

### Grid Text With Detail Cell

`GridTextWithDetailCellProps` contains:

- `text`, the primary subject such as a name or timestamp.
- `detail`, an optional secondary value such as an identifier or description.

`GridTextWithDetailCell` delegates to `DataTable.Cell`, passing `text` as the primary value and `detail` as the secondary value when it is present. This preserves the two-line visual language used by card rows when the same table is rendered as a grid.

The module also exports `GRID_ACTION_BUTTON_CLASS`, a shared size class for the bare action button inside a grid action cell. The surrounding cell supplies the larger frame, while the button remains compact and transparent.

## Layout And Rendering Flow

The following flow describes how a host table chooses its presentation without changing its domain data or column definitions.

```mermaid
flowchart TD
    Start["Host Chooses Layout"] --> Resolve["Resolve Feature Table Layout"]
    Resolve --> Cards{{"Cards Layout?"}}
    Cards -->|"yes"| CardProps["Return Layout Only"]
    Cards -->|"no"| GridProps["Return Layout, Height, And Settings"]
    CardProps --> Render["Render Shared DataTable"]
    GridProps --> Render
    Render --> Columns["Apply Feature Column Definitions"]
    Columns --> Cell["Use Grid Text Cell Where Needed"]
    Cell --> Output["Consistent Feature Table"]
```

## Fixture Registry

The fixture registry is designed for deterministic component and markup tests. It avoids time-zone and clock-dependent behavior by using a fixed timestamp where a tenant table requires a current time and by supplying already formatted display values elsewhere.

### Common Fixture States

Most fixture groups provide these states:

- `loaded` supplies representative rows and normal table options.
- `loading` supplies no rows, enables the loading flag, and generally requests two skeleton rows.
- `empty` supplies no rows and exercises the table's empty-state behavior.

Some table families expose only the states that are meaningful for their props. The registry should therefore be treated as a collection of table-specific contracts rather than as a requirement that every table have identical state keys.

### Policies Table

`POLICIES_TABLE` covers criticality, severity, pass/fail status, platform badges, descriptions, links, sticky headers, and a right-side count slot. Its empty state uses the explicit message `No policies found.`.

The loaded rows include a failing disk-encryption policy for Windows and macOS and a passing firewall policy without platform entries. This exercises both populated and absent optional fields.

### Scripts Table

`SCRIPTS_TABLE` covers script names, descriptions, shell types, supported platforms, author information, links, sticky headers, and a right-side count slot. One row has an author and one has no author, allowing tests to verify both presentations.

### Script Schedules Table

`SCRIPT_SCHEDULES_TABLE` covers schedule names, descriptions, supported platforms, start times, trigger modes, repeat labels, device counts, links, and sticky headers. The fixtures include both a recurring time-based schedule and an online-device trigger with no scheduled start or repeat value.

### Script Executions Table

`SCRIPT_EXECUTIONS_TABLE` covers execution identifiers, timestamps, statuses, machines, organizations, initiators, execution sources, script names, results, and links. Its loaded state also provides `renderSubRow`, demonstrating how a result can be expanded beneath a row when one exists.

The sample data includes both a successful manual execution and a failed AI-assistant execution without a result, covering the conditional sub-row path.

### Knowledge-Base Table

`KNOWLEDGE_BASE_TABLE` covers folders and articles in one collection. It supplies an item-to-link function, a total count, a sticky-header offset, and a footer slot. The rows intentionally include a folder and a draft article with a summary and tag.

### Logs Table

`LOGS_TABLE` covers filter state, filter-change callbacks, severity and tool-type facets, organization facets, log links, cursor continuation, page size, and search-empty behavior. Its empty fixture represents a search that returns no results while retaining the table header. The comment in the source distinguishes this from the no-search onboarding presentation.

### Tenant Tables

`TENANTS_TABLE` exercises the multi-customer variant. It includes provider, domain, customer lists, user counts, license summaries, access state, cursor continuation, sticky-header offset, and a fixed current time.

`SINGLE_CUSTOMER_TENANTS_TABLE` exercises the single-customer variant. It replaces the customer list with one customer object and omits the multi-customer license summary fields. Both variants include a connected or write-enabled tenant and a disconnected tenant, plus a search-empty state.

### Device Selector

`DEVICE_SELECTOR` covers managed devices with online and offline connectivity, loading skeletons, total-count presentation, and the selection-mode radio option. The fixtures explicitly disable the selection-mode radio so tests focus on the selector's table content and state transitions.

## Test Composition

`FeatureTableCase` is the normalized test case shape. Each case has:

- `name`, a readable table-and-state label.
- `element`, the React element to render.

`FEATURE_TABLE_CASES` is built by iterating over each fixture group's entries and creating one case per state. The resulting collection lets card-layout tests and grid-layout tests render the same table inputs, reducing the chance that the two visual modes drift because they use different data.

The fixture module also defines `IdleIntersectionObserver`. The logs and tenant tables can use an infinite-scroll footer or sentinel, but the jsdom environment does not provide a browser `IntersectionObserver`. The idle implementation observes and disconnects without reporting entries, keeping tests deterministic and preventing accidental load-more calls.

## State And Interaction Model

```mermaid
stateDiagram-v2
    [*] --> Loading
    Loading --> Loaded: data available
    Loading --> Empty: no matching data
    Loaded --> Loading: refresh or query change
    Loaded --> Loaded: load more or filter update
    Empty --> Loading: query or filter update
    Empty --> Loaded: matching data available
```

The fixtures do not implement fetching. They provide the props that a feature table would receive from its host, including no-op callbacks for filter changes and load-more actions. Real data retrieval, pagination, and mutation behavior remain outside the Features Feature Table module.

## Integration Guidance

### Choosing A Layout

Use the default card layout when the feature table is intended to preserve the card-oriented presentation. Use `layout: "grid"` only when the column definitions support the grid contract described by the shared `DataTable` component.

When grid mode is selected:

1. Pass `tableMaxHeight` if the page should reserve its remaining height for a scrolling table.
2. Pass `tableSettings` when users need column visibility or saved column-layout controls.
3. Ensure columns define appropriate widths and grid-cell renderers.
4. Use `GridTextWithDetailCell` for a consistent primary-and-secondary text cell.

### Preserving Optional Values

Use the module's existing helpers rather than duplicating layout checks or slot checks in each feature table. In particular, do not forward grid-only height and settings to card tables, and do not render an empty metadata slot merely because a slot prop exists.

### Extending Fixtures

When adding a feature table fixture:

1. Keep rows deterministic and avoid dependence on the system clock.
2. Include at least one optional value and one absent optional value when the table supports them.
3. Provide loaded, loading, and empty states when the table exposes those states.
4. Add the state entries to `FEATURE_TABLE_CASES` so both layout test families cover the new table.
5. Use no-op callbacks for interactions that are not under test.

## Failure Modes And Boundaries

- **Grid settings appear in cards:** The host likely forwarded `tableMaxHeight` or `tableSettings` directly instead of using `dataTableLayoutProps`.
- **An empty header row changes table height:** The host rendered a slot without checking `hasSlotContent`.
- **Card and grid text differ:** The grid column likely bypassed `GridTextWithDetailCell` or supplied a different secondary-value rule.
- **Infinite-scroll tests become flaky:** The test environment may be using a real observer or a fixture that reports an intersection. Use `IdleIntersectionObserver` for deterministic non-loading cases.
- **Time-dependent snapshots change:** A fixture is probably formatting `new Date()` at render time instead of using the fixed `NOW` value or a preformatted display string.
- **A fixture does not match a table's props:** Keep the fixture typed with the corresponding `satisfies Record<string, ...Props>` constraint so TypeScript reports the mismatch at the fixture boundary.

## Source Components

The implementation and source comments are maintained in the OpenFrame OSS Library. This repository consumes the library artifact rather than defining a local copy of these components.

| Component area | Source file | Primary responsibility |
| --- | --- | --- |
| Grid cells | [`feature-table-grid-cells.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/feature-table-grid-cells.tsx) | Shared two-line grid cell and action-button sizing class. |
| Layout | [`feature-table-layout.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/feature-table-layout.ts) | Layout prop typing, prop mapping, and slot-content detection. |
| Fixtures | [`feature-tables.fixtures.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/feature-tables.fixtures.tsx) | Deterministic table data, state fixtures, and shared test cases. |

## Summary

The Features Feature Table module is a thin consistency layer over `DataTable`. Its runtime helpers keep card and grid behavior predictable, while its fixture registry gives the feature-specific tables a shared, deterministic test vocabulary. Domain modules own the data and row semantics; this module owns the presentation bridge and repeatable state coverage.

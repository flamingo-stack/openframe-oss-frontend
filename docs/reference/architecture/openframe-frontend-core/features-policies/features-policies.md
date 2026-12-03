# Features Policies

The Features Policies module is the policy-compliance presentation layer supplied by the `@flamingo-stack/openframe-frontend-core` artifact and consumed by this repository's web application. It turns fleet policy host counts into stable status values, summary metrics, and a responsive policies table.

The module is implemented in the OpenFrame OSS Library rather than directly in this repository. The source files documented here are pinned through the frontend-core dependency at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

## Purpose and Scope

Features Policies addresses three related concerns:

- **Status derivation:** classify a policy as compliant, failing, pending, or partial from passing, failing, and targeted-host counts.
- **Summary presentation:** expose totals, resolved compliance percentages, failure counts, and the most recent host-count update.
- **Table presentation:** render normalized policy rows consistently across fleet-wide monitoring and per-device policy views, including loading, sorting, pagination, infinite loading, responsive layouts, row actions, platform badges, and navigation.

The module does not fetch policies or define a policy-management form. Callers provide policy data and map their domain models into `PolicyTableRow` values.

## Architecture Overview

```mermaid
flowchart LR
    HostData["Fleet or device policy data"] --> Summary["computePolicySummary"]
    HostData --> Status["getPolicyStatus and getPolicyTableStatus"]
    Caller["Application caller"] --> RowModel["PolicyTableRow view model"]
    Status --> RowModel
    Summary --> Cards["PolicySummaryCards"]
    RowModel --> Table["PoliciesTable"]
    Table --> DataTable["Shared DataTable infrastructure"]
    Cards --> DashboardCard["DashboardInfoCard"]
```

### Runtime Boundary

The application owns data acquisition, authorization, routing, and domain-specific mapping. The library owns the reusable policy view models and visual behavior. This separation lets the fleet-wide page and a device policy tab share the same table without sharing their underlying policy types.

```mermaid
flowchart TD
    App["OpenFrame web application"] --> Adapter["Caller adapter"]
    Adapter --> Counts["PolicyHostCounts"]
    Adapter --> Rows["PolicyTableRow"]
    Counts --> Derivation["Policy status derivation"]
    Derivation --> Summary["PolicySummaryStats"]
    Derivation --> StatusCell["PolicyTableStatus"]
    Summary --> SummaryCards["PolicySummaryCards"]
    Rows --> PoliciesTable["PoliciesTable"]
```

## Core Components

| Component | Responsibility |
| --- | --- |
| `PolicyHostCounts` | Structural input containing passing and failing host counts, an optional update timestamp, and optional targeted hosts. |
| `PolicySummaryStats` | Output model for total, failing, and compliant policy counts and percentages plus the latest update time. |
| `getPolicyStatus` | Converts host counts into `compliant`, `failing`, `pending`, or `partial`. |
| `getPolicyTableStatus` | Converts the derived status into a table tag variant and an optional device-count note. |
| `computePolicySummary` | Aggregates a list of policies, excluding unresolved statuses from compliance percentages. |
| `PolicyTableRow` | Normalized row contract consumed by `PoliciesTable`. |
| `PolicyTableStatus` | Status tag contract with an optional warning or error note. |
| `PoliciesTable` | Shared responsive table and grid renderer for policy rows. |
| `PolicySummaryCards` | Four-card summary surface for fleet-wide policy statistics. |

## Policy Status Model

A policy's response state is inferred from three values:

- `passing_host_count`: targeted hosts that currently pass.
- `failing_host_count`: targeted hosts that currently fail.
- `hosts_include_any.length`: targeted host count, when the target list is available.

The number of unresolved hosts is calculated as:

```text
missing hosts = targeted hosts - passing hosts - failing hosts
```

The result is classified in this order:

1. **Pending:** at least one host is missing and no host has responded.
2. **Partial:** at least one host is missing and at least one host has responded.
3. **Failing:** all targeted hosts have responded and at least one fails.
4. **Compliant:** no hosts are missing and no host fails.

This ordering is important. A policy with a failing response and additional unanswered hosts is `partial`, not `failing`, because its fleet result is not yet complete.

```mermaid
flowchart TD
    Start["Policy host counts"] --> Missing["Calculate missing hosts"]
    Missing --> HasMissing{"Missing hosts?"}
    HasMissing -->|"Yes"| Responded{"Any responded hosts?"}
    Responded -->|"No"| Pending["Pending"]
    Responded -->|"Yes"| Partial["Partial"]
    HasMissing -->|"No"| HasFailures{"Failing host count greater than zero?"}
    HasFailures -->|"Yes"| Failing["Failing"]
    HasFailures -->|"No"| Compliant["Compliant"]
```

### Status Presentation

`POLICY_STATUS_CONFIG` maps statuses to user-facing labels and badge variants:

| Status | Label | Variant | Interpretation |
| --- | --- | --- | --- |
| `compliant` | Compliant | `success` | All targeted hosts have responded and pass. |
| `failing` | Failing | `error` | All targeted hosts have responded and at least one fails. |
| `pending` | Pending | `warning` | No targeted host has responded yet. |
| `partial` | Partial | `warning` | Some hosts have responded, while others remain unresolved. |

`getPolicyTableStatus` adds context to the table cell:

- A partial policy receives a warning note such as `1 device left` or `3 devices left`.
- A failing policy receives an error note such as `1 device` or `3 devices`.
- Compliant and pending policies do not receive a secondary note.

## Summary Computation

`computePolicySummary` returns an empty summary for an empty input list. For non-empty input, `totalPolicies` includes every policy, including pending and partial policies. Compliance counts and percentages include only policies with definitive `compliant` or `failing` statuses.

This distinction prevents incomplete fleet observations from being presented as either compliant or failing:

```text
resolved policies = compliant policies + failing policies
compliance rate = compliant policies / resolved policies
failure rate = failing policies / resolved policies
```

Percentages are rounded to whole numbers. If no policy has a definitive status, both percentages are `0` rather than an undefined value. The latest timestamp is the lexicographically greatest `host_count_updated_at` value, assuming the timestamps use a comparable normalized format.

```mermaid
flowchart LR
    Policies["PolicyHostCounts list"] --> Iterate["Classify each policy"]
    Iterate --> Total["Count every policy"]
    Iterate --> Resolved["Count only compliant and failing"]
    Iterate --> Latest["Track latest update timestamp"]
    Resolved --> Percentages["Calculate rounded percentages"]
    Total --> Stats["PolicySummaryStats"]
    Percentages --> Stats
    Latest --> Stats
```

## Summary Cards

`PolicySummaryCards` renders four `DashboardInfoCard` surfaces:

1. **Total Policies:** the full input total.
2. **Compliance Rate:** compliant policies over compliant plus failing policies, with a progress percentage.
3. **Failed Policies:** the definitive failing count, with an error progress percentage.
4. **Updated:** a relative timestamp derived from `lastUpdatedAt`.

The `hasData` prop controls whether values are trustworthy. When data is not loaded, cards show an em dash instead of displaying zeroes that could be mistaken for an all-clear result. During loading, four fixed-size skeletons preserve the card layout and prevent visual shifts.

The `now` prop makes relative-time rendering deterministic for tests, previews, or controlled rendering. If omitted, the component uses the current time.

The Updated card explicitly communicates that summary statistics are refreshed hourly and that a policy's device view is the place to inspect real-time status. This makes the summary's freshness boundary visible to users.

## Normalized Table Row Contract

Callers adapt their policy models to `PolicyTableRow` before rendering the table. The contract contains:

- `id`: stable row identity used by the table.
- `name` and optional `description`: primary policy text.
- `critical`: boolean severity value used for severity sorting.
- `severityLabel`: display text such as `Critical`, `Low`, or `Non-critical`.
- `status`: a `PolicyTableStatus` object.
- `platforms`: optional operating-system identifiers.
- `actions`: optional ellipsis-menu items.
- `href`: optional target for opening the policy or making the row a link.

The normalized model is deliberately presentation-oriented. It keeps policy-specific mapping outside the shared renderer and avoids coupling the table to a particular Fleet or application policy type.

## Policies Table

`PoliciesTable` is the shared renderer for fleet-wide and per-device policy lists. It provides a consistent column set:

- **Name:** policy name and optional description.
- **Severity:** critical or non-critical display text.
- **Platform:** optional OS badge group, enabled with `showPlatform`.
- **Status:** status tag and optional note.
- **Actions:** optional row menu.
- **Open:** an optional open-in-new-tab action.

### Layout Modes

The table supports both card-style and grid-style layouts through `FeatureTableLayoutProps`. Grid metadata supplies compact cells for narrow layouts, while the full table uses the same normalized rows and column definitions. The platform column is hidden at narrower content widths, and severity and status are also responsive columns.

An empty platform list means the policy applies to all supported operating systems. In that case the component renders Windows, macOS, and Linux badges rather than showing an ambiguous plain-text value.

### Loading Behavior

Loading is coordinated through either the explicit `isLoading` prop or the surrounding loading scope. While loading:

- placeholder rows use the real table cells;
- the header and action columns remain reserved;
- severity cells show text skeletons;
- open actions are present but inert;
- column widths remain stable to prevent layout jitter.

The table hides its header when there is neither loading content nor real rows. Empty states can be supplied as a rich `emptyState`, which takes precedence over `emptyMessage`.

### Sorting

When `sortable` is enabled, client-side sorting is available for Severity and Status. Severity sorts by the boolean-derived critical value, while Status sorts by its displayed label. The header cycles through ascending, descending, and unsorted states. Sorting state is local to the table instance.

### Navigation and Actions

Rows may be made navigable with `rowAsLink`, which maps the row's `href` to the row container. The separate open button uses a new-tab helper because nesting an anchor inside a linked row would be invalid. Action controls mark themselves as outside row-click handling so menu and button interactions do not accidentally activate the row link.

### Pagination and Incremental Loading

The table supports two loading models:

- **Paged data:** `metaRow`, `totalCount`, and the table metadata row display a range and pager controls.
- **Infinite data:** `hasMore`, `onLoadMore`, and `isLoadingMore` render an incremental footer.

A paged table does not render the infinite footer. While the first page is loading, the total count is withheld so a placeholder range cannot imply an incorrect total.

## Data and Interaction Flow

```mermaid
sequenceDiagram
    participant Caller as "Application caller"
    participant Deriver as "Status derivation"
    participant Cards as "PolicySummaryCards"
    participant Table as "PoliciesTable"
    participant User as "Technician"

    Caller->>Deriver: Provide host counts and row mappings
    Deriver->>Cards: Return PolicySummaryStats
    Deriver->>Table: Return PolicyTableRow values
    Cards-->>User: Show fleet summary
    Table-->>User: Show policy rows and statuses
    User->>Table: Sort, page, open, or select an action
    Table-->>Caller: Invoke supplied navigation or loading callback
```

## Dependency Relationships

The module relies on shared library primitives for presentation and interaction:

- `DataTable` and its hooks provide column rendering, sorting, metadata rows, empty states, and infinite loading.
- `DashboardInfoCard` renders summary counters and progress indicators.
- `Tag` renders policy status badges.
- `OSTypeBadgeGroup` renders platform coverage.
- `MoreActionsMenu` renders caller-supplied row actions.
- `useLoadingScope` and skeleton components coordinate loading states.
- Date utilities format the relative Updated value.
- Navigation utilities open policy targets in a new tab.

These dependencies are library components from `@flamingo-stack/openframe-frontend-core`; the Features Policies module composes them rather than reimplementing their behavior.

## Source Files

The implementation source is maintained in the OpenFrame OSS Library at the pinned revision used for this documentation:

- [compute-policy-summary.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/policies/compute-policy-summary.ts) — status derivation and summary aggregation.
- [policy-table-row.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/policies/policy-table-row.ts) — normalized row and status contracts.
- [policies-table.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/policies/policies-table.tsx) — shared table renderer.
- [policy-summary-cards.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/policies/policy-summary-cards.tsx) — summary-card renderer.

## Maintenance Guidance

When changing this module:

1. Preserve the distinction between unresolved policies and definitive compliance results.
2. Keep domain-specific policy mapping in callers and maintain the normalized `PolicyTableRow` boundary.
3. Update status notes and badge variants together so textual and visual status remain aligned.
4. Preserve loading column reservations to avoid shifts between skeleton and loaded states.
5. Treat summary timestamps as hourly aggregate freshness, not as a substitute for per-device real-time data.
6. Update the source revision and links in this document when the consumed frontend-core artifact changes.

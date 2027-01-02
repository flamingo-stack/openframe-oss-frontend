# Monitoring Policies Main Types

The Monitoring Policies Main Types module defines the frontend contracts used to represent monitoring policies and their list-filter state. It is a small, type-only boundary between monitoring screens, data-fetching hooks, API adapters, and policy-oriented UI components.

The module contains two TypeScript interfaces:

- `Policy`, the normalized representation of a monitoring policy and its host evaluation summary.
- `PolicyFilters`, the optional filter payload used when policies are narrowed by status or source.

The implementation is maintained in [`policies.types.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/monitoring/types/policies.types.ts).

## Purpose And Scope

Monitoring Policies Main Types gives the monitoring area a shared vocabulary for policy data. It does not fetch data, validate values at runtime, evaluate queries, or render controls. Those responsibilities belong to the monitoring hooks, services, and components that consume these contracts.

The module supports two related concerns:

1. **Policy presentation and management**: identifying a policy, displaying its definition and ownership, showing configuration flags, and presenting timestamps.
2. **Policy result summarization**: showing how many hosts pass or fail and when that host summary was last refreshed.

```mermaid
flowchart TD
    PolicyTypes["Monitoring Policies Main Types"] --> PolicyModel["Policy Contract"]
    PolicyTypes --> PolicyFilterModel["Policy Filters Contract"]
    PolicyModel --> PolicyViews["Monitoring Policy Views"]
    PolicyModel --> PolicyHooks["Policy Data Hooks"]
    PolicyFilterModel --> PolicyHooks
    PolicyHooks --> MonitoringApi["Monitoring API Boundary"]
    MonitoringApi --> PolicyHooks
```

## Module Location And Ownership

| Item | Value |
| --- | --- |
| Module display name | Monitoring Policies Main Types |
| Source file | `apps/web/src/app/(app)/monitoring/types/policies.types.ts` |
| Language | TypeScript |
| Exported contracts | `Policy`, `PolicyFilters` |
| Runtime implementation | None; interfaces are erased during compilation |
| Domain | Monitoring policies |

The source file is located under the application monitoring domain rather than in a generic shared type package. This placement signals that the contracts describe the web application's monitoring policy workflows and may evolve with those workflows.

## Architecture Overview

The module sits at the type boundary of a policy lifecycle. A policy arrives from a monitoring data source, is represented using `Policy`, and is then consumed by hooks and views. Optional list criteria are represented separately by `PolicyFilters`, which keeps query controls independent from the policy record itself.

```mermaid
flowchart LR
    Source["Monitoring Data Source"] --> Record["Policy Record"]
    Record --> PolicyContract["Policy"]
    FilterControls["Status And Source Controls"] --> FilterContract["Policy Filters"]
    PolicyContract --> HookLayer["Monitoring Hooks"]
    FilterContract --> HookLayer
    HookLayer --> PolicyPage["Policy List Or Detail UI"]
    HookLayer --> HostSummary["Passing And Failing Host Summary"]
```

### Contract Separation

`Policy` and `PolicyFilters` intentionally model different shapes:

- `Policy` describes one policy and its current aggregate host state.
- `PolicyFilters` describes a selection of list criteria and contains no policy identity or result fields.

Keeping these shapes separate prevents filter state from being confused with persisted policy data and allows list controls to remain optional and independently extensible.

## Policy Interface

`Policy` is the primary domain contract. It combines identity, policy definition, ownership, execution configuration, timestamps, and aggregate host results.

### Identity And Definition Fields

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `id` | `number` | Yes | Numeric identifier for the policy. |
| `name` | `string` | Yes | Human-readable policy name. |
| `query` | `string` | Yes | Query or check expression associated with the policy. |
| `category` | `string` | No | Optional policy category. |
| `description` | `string` | Yes | Human-readable explanation of the policy. |
| `resolution` | `string` | Yes | Guidance or remediation text associated with a policy failure. |
| `platform` | `string` | Yes | Platform associated with the policy. |

The interface does not constrain `query`, `resolution`, `platform`, or `category` to a local string-literal union. Consumers should therefore treat these values as server-provided domain data rather than assuming a fixed set of values in the type layer.

### Activation And Evaluation Configuration

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `enabled` | `boolean` | No | Indicates whether the policy is enabled when supplied by the data source. |
| `critical` | `boolean` | Yes | Indicates whether the policy is classified as critical. |
| `calendar_events_enabled` | `boolean` | Yes | Indicates whether calendar-event behavior is enabled for the policy. |

`enabled` is optional while `critical` and `calendar_events_enabled` are required. This distinction means consumers must handle an absent `enabled` value, while they can rely on the other two flags being present on a complete `Policy` value.

### Ownership Fields

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `author_id` | `number` | Yes | Numeric identifier of the policy author. |
| `author_name` | `string` | Yes | Display name of the policy author. |
| `author_email` | `string` | Yes | Email address of the policy author. |
| `team_id` | `number` | No | Optional team identifier associated with the policy. |

The contract carries both author identity and display-oriented author details. A consumer can render attribution without needing to resolve the author separately, while `author_id` remains available for identity-based operations.

### Temporal Fields

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `created_at` | `string` | Yes | Creation timestamp supplied by the data source. |
| `updated_at` | `string` | Yes | Most recent policy update timestamp supplied by the data source. |
| `host_count_updated_at` | `string` | No | Optional timestamp for the latest host-count refresh. |

All timestamps are represented as strings. This module does not prescribe a date format or convert values into JavaScript `Date` instances; formatting and validation remain responsibilities of the consuming layer.

### Host Evaluation Summary

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `passing_host_count` | `number` | Yes | Number of hosts currently passing the policy. |
| `failing_host_count` | `number` | Yes | Number of hosts currently failing the policy. |
| `hosts_include_any` | `Array<{ id: number; hostname: string }>` | No | Optional list of explicitly included hosts, represented by numeric ID and hostname. |

The passing and failing counts provide an aggregate result suitable for summary cards, list rows, and policy detail views. `host_count_updated_at` allows a consumer to communicate freshness when the counts are not recalculated at the same time as the policy record.

`hosts_include_any` is an optional collection of compact host references. It contains no complete host model, status, or evaluation result; consumers that need those details must obtain them from the appropriate device or monitoring data source.

## Policy Filters Interface

`PolicyFilters` represents optional list-filter criteria:

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `status` | `string[]` | No | Optional set of selected policy statuses. |
| `source` | `string[]` | No | Optional set of selected policy sources. |

Both properties are optional arrays of strings. An omitted property and an empty array are therefore distinct at the type level: omission can represent an unspecified criterion, while an empty array can represent an explicitly empty selection. The interpretation of that distinction is defined by the consuming hook or API adapter, not by this module.

```mermaid
flowchart TD
    FilterState["Policy Filters"] --> StatusState["Optional Status Values"]
    FilterState --> SourceState["Optional Source Values"]
    StatusState --> QueryParams["List Query Parameters"]
    SourceState --> QueryParams
    QueryParams --> PolicyRequest["Policy List Request"]
    PolicyRequest --> PolicyResult["Policy Records"]
```

## Data Flow

A typical policy-list flow uses the contracts as follows:

1. A view or filter control builds a `PolicyFilters` value.
2. A monitoring hook interprets the selected status and source values.
3. The hook sends the resulting criteria to the monitoring data boundary.
4. The response is represented as one or more `Policy` values.
5. The UI presents definition, ownership, configuration, timestamps, and host-count information.
6. Optional host references are used only when the response includes `hosts_include_any`.

```mermaid
sequenceDiagram
    participant View as Policy View
    participant Hook as Monitoring Hook
    participant API as Monitoring Data Source
    participant Summary as Policy Summary
    View->>Hook: Provide Policy Filters
    Hook->>API: Request policies with optional criteria
    API-->>Hook: Return Policy records
    Hook-->>View: Expose policy data
    View->>Summary: Render counts and freshness
```

## Component Interaction Responsibilities

| Consumer Concern | Relevant Contract | Expected Responsibility |
| --- | --- | --- |
| Policy list rows | `Policy` | Display name, category, enabled state, criticality, and aggregate results. |
| Policy detail views | `Policy` | Display query, description, resolution, platform, ownership, and timestamps. |
| Filter controls | `PolicyFilters` | Store selected status and source values. |
| Request construction | `PolicyFilters` | Translate optional arrays into the data-source query format. |
| Host inclusion display | `Policy.hosts_include_any` | Render compact host references when supplied. |
| Freshness messaging | `Policy.host_count_updated_at` | Indicate when host-count data was last refreshed. |

This module does not prescribe which components or hooks perform these tasks. It supplies the shared shapes those layers can use to communicate consistently.

## Type Invariants And Consumer Considerations

The interfaces express structural requirements but do not enforce business rules at runtime. Consumers should account for the following:

- `id`, `author_id`, and `team_id` are numeric identifiers; they should not be treated as display labels without formatting.
- `critical` and `calendar_events_enabled` are required booleans.
- `enabled`, `category`, `team_id`, `host_count_updated_at`, and `hosts_include_any` may be absent.
- `passing_host_count` and `failing_host_count` are required numbers, but the interface does not assert that they are non-negative or that their sum equals a total host count.
- Timestamp strings require a shared parsing or formatting convention in the consuming layer.
- `status` and `source` values are intentionally open strings; adding a new server value does not require changing this interface, but UI mappings may still need updates.
- `hosts_include_any` contains only `id` and `hostname`, so it should not be widened implicitly into a complete device object.

## Process Flow For Policy Presentation

```mermaid
flowchart TD
    Start["Receive Policy Data"] --> Required["Read Required Policy Fields"]
    Required --> Optional["Check Optional Fields"]
    Optional --> Definition["Present Definition And Ownership"]
    Definition --> Counts["Present Passing And Failing Counts"]
    Counts --> Freshness{{"Host Count Timestamp Available?"}}
    Freshness -->|"Yes"| ShowFreshness["Present Count Freshness"]
    Freshness -->|"No"| SkipFreshness["Use Default Freshness Behavior"]
    ShowFreshness --> Hosts{{"Included Hosts Available?"}}
    SkipFreshness --> Hosts
    Hosts -->|"Yes"| ShowHosts["Present Host References"]
    Hosts -->|"No"| Finish["Complete Policy Presentation"]
    ShowHosts --> Finish
```

## Extension Guidance

When extending `Policy`, preserve the distinction between persisted policy attributes and derived evaluation data. New fields should be added according to their source and lifecycle:

- Add policy configuration fields alongside `query`, `platform`, and the existing feature flags.
- Add ownership fields alongside the author and team fields.
- Add aggregate evaluation fields alongside the passing and failing counts.
- Mark a field optional when the data source can omit it or when it is unavailable during partial loading.

When extending `PolicyFilters`, add only criteria that describe how policy collections are selected. Do not place policy record fields such as `name`, `query`, or `description` in the filter interface unless the consuming API explicitly supports them as collection criteria.

If a field gains a stable, bounded vocabulary, a future change may introduce a shared string-literal union or enum. Such a change should be coordinated with the monitoring hooks and UI mappings that consume the field.

## Summary

Monitoring Policies Main Types is the canonical TypeScript contract for monitoring policy records and their collection filters in the web application. `Policy` combines policy metadata with ownership, configuration flags, timestamps, and host evaluation counts. `PolicyFilters` keeps optional status and source criteria separate from the record model. Together, the interfaces provide a stable shape for monitoring hooks, policy views, list controls, and host-result summaries without embedding data-fetching or rendering behavior.

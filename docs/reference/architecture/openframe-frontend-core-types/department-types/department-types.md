# Department Types

The Department Types module defines the shared TypeScript vocabulary for organizational departments in OpenFrame. It provides the canonical department record, the compact embedded form used when a department is attached to another record, the administrative summary form used for profile counts, and the supported population names for department-count queries.

The definitions are published by the OpenFrame frontend core library and consumed at runtime by applications in this repository. The source of truth for these contracts is [`department.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/department.ts).

## Purpose and Scope

Department Types establishes a consistent boundary between department data and frontend consumers:

- `Department` models a complete department row.
- `DepartmentRef` models the smaller department object returned through a PostgREST relationship embed.
- `DepartmentSummary` models an administrative department row with an associated profile count.
- `DepartmentCountPopulation` constrains the population selector accepted by department-count functionality.

The module is deliberately type-focused. It does not fetch data, validate records at runtime, populate departments, or render department controls.

## Architectural Context

Departments are persisted vocabulary rather than free-form values. According to the source contract, the `departments` table is populated from Google Workspace by the hub's Google sync. A newly observed department name can create a row, while `profiles.department_id` stores the foreign-key relationship from a profile to its department.

The design avoids a frontend enum or free-text department field. Consumers read the persisted row or an embedded `DepartmentRef`, and department pickers use active rows ordered by `display_order`.

```mermaid
flowchart LR
    GoogleSync["Google Workspace Sync"] --> DepartmentTable["Departments Table"]
    DepartmentTable --> FullRecord["Department Record"]
    DepartmentTable --> EmbeddedRecord["DepartmentRef Embed"]
    DepartmentTable --> SummaryRecord["DepartmentSummary Query"]
    Profiles["Profiles"] -->|"department_id foreign key"| DepartmentTable
    FullRecord --> Consumers["Frontend Consumers"]
    EmbeddedRecord --> Consumers
    SummaryRecord --> Consumers
```

The hub owner for department data behavior is identified by the source as `lib/data/department-utils.ts`. That module is outside the provided component set; this module documents the contracts it exchanges with callers rather than its implementation.

## Type Relationships

The three object types share the department identity fields `id`, `name`, and `slug`, but serve different read scenarios:

- `Department` is the complete persisted representation.
- `DepartmentRef` is a reduced relationship representation. It can additionally carry presentation metadata when supplied by the embed.
- `DepartmentSummary` is a count-oriented representation. It replaces the complete record's operational fields with `count`.

```mermaid
classDiagram
    class Department {
        +string id
        +string name
        +string slug
        +string description
        +string parent_department_id
        +number display_order
        +boolean is_active
        +string color
    }
    class DepartmentRef {
        +string id
        +string name
        +string slug
        +number display_order
        +string color
    }
    class DepartmentSummary {
        +string id
        +string name
        +string slug
        +string color
        +number count
    }
    Department <|-- DepartmentRef : selected fields
    Department --> DepartmentSummary : summarized for counts
```

In the diagram, fields shown without an explicit nullable marker represent the corresponding TypeScript property. `description`, `parent_department_id`, and `color` have optional or nullable behavior as described in the field reference below.

## Core Types

### Department

`Department` is the canonical complete department shape:

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Stable department identifier. |
| `name` | `string` | Department display name and vocabulary value. |
| `slug` | `string` | Slug form suitable for stable lookup or URL-oriented presentation. The source contract does not define its normalization algorithm. |
| `description` | `string \| null \| undefined` | Optional descriptive text. |
| `parent_department_id` | `string \| null \| undefined` | Optional reference to a parent department, allowing hierarchical organization. |
| `display_order` | `number` | Ordering value used when departments are presented, including picker ordering. |
| `is_active` | `boolean` | Indicates whether the department is active and therefore eligible for active-department lists. |
| `color` | `string \| null` | Badge color represented by a `BADGE_PALETTE` key. The source states that the value is selected at row creation by `pickBadgePaletteColor`. |

The optional properties are distinct from `color`: `description` and `parent_department_id` may be absent as well as null, while `color` is declared as a present property whose value may be null.

### DepartmentRef

`DepartmentRef` is defined as a `Pick` of `Department` containing:

- `id`
- `name`
- `slug`

It adds two optional fields:

- `display_order?: number`
- `color?: string | null`

This shape represents the result of the embedded `department:departments(…)` PostgREST relationship. Consumers should therefore treat `display_order` and `color` as potentially absent, even though the full `Department` record defines `display_order` as required.

### DepartmentSummary

`DepartmentSummary` represents a row returned by the administrative department-count endpoint described in the source comment as `GET /api/admin/departments?counts=…`.

It contains:

- the shared identity fields `id`, `name`, and `slug`;
- optional badge color metadata, `color?: string | null`;
- `count: number`, the number of profiles carrying the department.

The summary does not include hierarchy, description, active state, or display order. Callers that need those properties should use a complete department record rather than treating a summary as interchangeable with `Department`.

### DepartmentCountPopulation

`DepartmentCountPopulation` is the union:

```typescript
type DepartmentCountPopulation = 'directory' | 'scored';
```

These are the supported population values for department-count operations. The source contract requires this union to remain synchronized with the runtime allowlist named `DEPARTMENT_COUNT_POPULATIONS` in `lib/data/department-constants.ts`.

The union is intentionally narrow. Callers should not pass arbitrary population strings without first extending both the type and the runtime allowlist.

## Data Flow

The following flow separates persistence, relationship reads, and administrative counting:

```mermaid
flowchart TD
    Sync["Google Workspace Sync"] --> Persist["Create or Update Department Row"]
    Persist --> ActiveFilter["Filter Active Rows"]
    ActiveFilter --> Picker["Department Picker Ordered by display_order"]
    Persist --> ProfileLink["Profile department_id Relationship"]
    ProfileLink --> Embed["PostgREST department Embed"]
    Embed --> Ref["DepartmentRef"]
    Persist --> CountQuery["Department Count Query"]
    CountQuery --> Population{{"directory or scored"}}
    Population --> Summary["DepartmentSummary"]
```

A consumer should choose the representation based on the operation:

1. Use `Department` when the full persisted row is required.
2. Use `DepartmentRef` when a related record already embeds department identity.
3. Use `DepartmentSummary` when displaying department-level profile counts.
4. Use `DepartmentCountPopulation` when selecting a supported count population.

## Lifecycle and Invariants

### Creation and Synchronization

The source documentation describes Google Workspace as the upstream organizational vocabulary. The hub's Google sync can auto-create a department row when it first encounters a new department name. This means frontend code should not assume that all department names are compiled into the application.

### Active Selection

Department pickers list active rows and order them by `display_order`. A picker should not infer activity from the presence of a `DepartmentRef`; the embedded shape intentionally does not contain `is_active`.

### Profile Association

Profiles associate to departments through `profiles.department_id`. The source explicitly states that there is no free-text department column. Code that needs to change a profile's department should use the identifier relationship rather than storing a copied name.

### Presentation Color

`color` is a badge-palette key, not an arbitrary CSS declaration according to the source comment. Presentation code should pass the key through the established badge-palette system instead of interpreting it as raw styling data.

### Count Population Alignment

The compile-time `DepartmentCountPopulation` union and the runtime `DEPARTMENT_COUNT_POPULATIONS` allowlist must stay aligned. Adding a value to only one of them creates a mismatch between callers and runtime behavior.

## Component Interaction

```mermaid
sequenceDiagram
    participant Sync as Google Workspace Sync
    participant Data as Department Data Layer
    participant Api as Department API
    participant Ui as Frontend UI
    Sync->>Data: Observe department name
    Data->>Data: Create or update persisted row
    Ui->>Api: Request active departments or counts
    Api-->>Ui: Department or DepartmentSummary data
    Ui->>Data: Read embedded department relationship when available
    Data-->>Ui: DepartmentRef identity and presentation fields
```

This sequence describes the contract-level interaction represented by the supplied source. It does not prescribe a particular transport client or UI framework.

## Usage Guidance

### Choosing a Shape

Prefer the narrowest shape that expresses the data a component needs. This keeps relationship payloads small and prevents a summary response from being mistaken for a complete record.

```typescript
function departmentLabel(department: Department | DepartmentRef): string {
  return department.name;
}

function summaryLabel(summary: DepartmentSummary): string {
  return `${summary.name} (${summary.count})`;
}
```

### Handling Nullable and Optional Values

A caller should distinguish missing values from explicit null values where that distinction matters:

```typescript
function departmentDescription(department: Department): string {
  return department.description ?? 'No description available';
}

function departmentColor(department: DepartmentRef): string | undefined {
  return department.color ?? undefined;
}
```

### Restricting Count Requests

Use `DepartmentCountPopulation` for count-query inputs so unsupported population names are rejected during type checking:

```typescript
type DepartmentCountRequest = {
  population: DepartmentCountPopulation;
};

const request: DepartmentCountRequest = {
  population: 'directory',
};
```

These examples demonstrate the published type contracts only. They do not define a data-fetching API or replace the runtime validation performed by the owning data layer.

## Dependencies and Integration Boundaries

The module has no child modules in the supplied module tree. It is part of the `openframe-frontend-core-types` area and is published through the `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository's web application.

Its principal integration boundaries are:

- the hub Google sync, which supplies department vocabulary;
- the departments persistence layer, which owns row creation and retrieval;
- profile records, which reference departments through `department_id`;
- PostgREST relationship embeds, which expose `DepartmentRef`;
- administrative count queries, which expose `DepartmentSummary`;
- badge-palette presentation utilities, which interpret `color` keys.

The source file is maintained in the OpenFrame OSS Library, not in this repository. Changes to these contracts should therefore be coordinated with the published frontend-core artifact and all consumers that import it.

## Maintenance Checklist

When changing Department Types:

1. Preserve `id`, `name`, and `slug` compatibility across all three object shapes unless a migration is intentional.
2. Keep optional and nullable annotations aligned with the actual API payloads.
3. Update both `DepartmentCountPopulation` and `DEPARTMENT_COUNT_POPULATIONS` when adding or removing a count population.
4. Confirm that active-department pickers continue to filter by `is_active` and sort by `display_order`.
5. Confirm that color values remain compatible with the `BADGE_PALETTE` key space.
6. Coordinate changes in the upstream OpenFrame OSS Library before updating the dependency consumed by this repository.

## Summary

Department Types is the shared contract layer for persisted and embedded department data. `Department` is the full record, `DepartmentRef` is the compact relationship form, `DepartmentSummary` is the count-oriented administrative form, and `DepartmentCountPopulation` defines the supported count populations. Together, these types keep department identity, display ordering, active-state behavior, profile association, and count-query inputs consistent across OpenFrame frontend consumers.

# Types Department

The Types Department module defines the shared department vocabulary used by OpenFrame frontend applications. It provides the canonical department record, the smaller embedded reference returned with related records, and the count-oriented summary returned by the administrative department endpoint.

The module is part of the `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository's web application. Its source of truth is the [`department.ts` source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/department.ts) in the OpenFrame OSS Library.

## Purpose And Scope

The Types Department module establishes a database-shaped contract rather than a frontend-only enum or free-text convention:

- `Department` models the complete department row.
- `DepartmentRef` models the compact department object embedded in related records.
- `DepartmentSummary` models an administrative row augmented with a profile count.
- `DepartmentCountPopulation` restricts supported count populations to `directory` and `scored`.

The definitions are intentionally structural. They describe data exchanged by the application and its APIs, while department creation, synchronization, ordering, and counting remain responsibilities of the owning data layer.

## Architectural Context

Departments are persisted in a `departments` table. The source comments identify Google Workspace synchronization as the mechanism that populates that table: when the hub sees a new department name in the organization chart, it creates a row. Profiles reference departments through `profiles.department_id`, so consumers resolve department information from the row or from an embedded `DepartmentRef` instead of maintaining a duplicate enum or free-text field.

The module is therefore a contract boundary between synchronization and persistence, API responses, and frontend presentation.

```mermaid
flowchart LR
    GoogleWorkspace["Google Workspace Org Chart"] -->|"Hub Google Sync"| DepartmentTable["Departments Table"]
    DepartmentTable -->|"profiles.department_id"| Profiles["Profiles"]
    DepartmentTable -->|"Complete Row"| Department["Department Type"]
    Profiles -->|"PostgREST Embed"| DepartmentRef["DepartmentRef Type"]
    DepartmentTable -->|"Admin Counts Endpoint"| DepartmentSummary["DepartmentSummary Type"]
    Department["Department Type"] --> Frontend["Frontend Consumers"]
    DepartmentRef["DepartmentRef Type"] --> Frontend["Frontend Consumers"]
    DepartmentSummary["DepartmentSummary Type"] --> Frontend["Frontend Consumers"]
```

## Module Components

### Department

`Department` represents the full persisted department record:

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Stable department identifier. |
| `name` | `string` | Human-readable department name. |
| `slug` | `string` | URL-safe or lookup-friendly department identifier. |
| `description` | `string \| null` | Optional department description. |
| `parent_department_id` | `string \| null` | Optional identifier of the parent department. |
| `display_order` | `number` | Ordering used when presenting departments. |
| `is_active` | `boolean` | Whether the department is active and eligible for normal selection. |
| `color` | `string \| null` | Department badge color, represented by a `BADGE_PALETTE` key when assigned. |

The optional syntax on `description` and `parent_department_id` permits the property to be absent as well as explicitly null. `color` is required as a property but may be null, which distinguishes an unset color from an absent field.

### DepartmentRef

`DepartmentRef` is a compact embedded shape derived from `Department`. It always includes:

- `id`
- `name`
- `slug`

It may also include `display_order` and `color`. This shape corresponds to a PostgREST embed such as `department:departments(…)`, where a related record is included inside another response without carrying the full department row.

Use `DepartmentRef` when a consumer needs identity and display metadata for an already-resolved department, but does not need lifecycle fields such as `is_active`, hierarchy fields such as `parent_department_id`, or the optional description.

### DepartmentSummary

`DepartmentSummary` represents a department row returned by the administrative endpoint described in the source comments as `GET /api/admin/departments?counts=…`. It contains the department identity and display fields needed by an administrative list, plus:

- `color`, which remains optional and nullable for response flexibility.
- `count`, a required number representing how many profiles belong to the department for the requested population.

A summary is not a replacement for `Department`: it is a read-model shape for department lists that need aggregate information.

### DepartmentCountPopulation

`DepartmentCountPopulation` is the supported population selector for department counts:

- `directory` — the directory-oriented population.
- `scored` — the scored population.

The source notes that this union must remain aligned with the runtime allowlist named `DEPARTMENT_COUNT_POPULATIONS` in `lib/data/department-constants.ts`. The type documents the public value contract; the runtime allowlist determines what the endpoint actually accepts.

## Data Relationships

The type relationships can be summarized as follows:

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
    class DepartmentCountPopulation {
        <<union>>
        directory
        scored
    }
    Department <|-- DepartmentRef
    Department <|-- DepartmentSummary
    DepartmentSummary --> DepartmentCountPopulation : count requested for
```

`DepartmentRef` and `DepartmentSummary` are projections of the canonical `Department` shape. The projections intentionally omit different fields for different transport and presentation needs.

## Department Lifecycle And Selection Rules

The source contract establishes several important invariants for consumers:

1. The department vocabulary comes from the `departments` table, populated from Google Workspace synchronization.
2. A profile stores a foreign-key relationship through `profiles.department_id` rather than a free-text department value.
3. There is no application-wide department enum to update when a department changes.
4. Department pickers list active rows ordered by `display_order`.
5. Department badge colors are represented as palette keys and may be assigned when a row is created.
6. Administrative counts are parameterized by a supported population value.

These rules mean that UI code should treat the type definitions as response contracts and obtain current department options from the data layer. It should not hard-code department names, infer activity from the presence of a name, or treat `DepartmentRef` as equivalent to a complete `Department`.

## Read And Presentation Flow

A typical department read path uses the smallest shape that satisfies the caller:

```mermaid
sequenceDiagram
    participant Sync as Google Sync
    participant Store as Departments Store
    participant API as Frontend API
    participant View as Frontend View
    Sync->>Store: Discover department name
    Store->>Store: Create or update canonical row
    View->>API: Request department-backed record
    API-->>View: Record with embedded DepartmentRef
    View->>View: Render name, slug, order, and color
    View->>API: Request administrative counts
    API-->>View: DepartmentSummary rows
```

The embedded path is appropriate for ordinary record displays. The summary path is appropriate for administrative lists and dashboards that need counts. Neither path changes the canonical department ownership in the data layer.

## Consumer Guidance

### Choosing A Type

- Use `Department` for complete records, persistence-facing code, or logic that needs activity and hierarchy information.
- Use `DepartmentRef` for embedded related-record data and compact display props.
- Use `DepartmentSummary` for administrative rows that display profile totals.
- Use `DepartmentCountPopulation` for count-query inputs instead of accepting arbitrary strings.

### Handling Optional And Nullable Fields

Consumers should account for both absent and null values where the declaration permits them. In particular:

- A missing or null `description` should result in an empty or omitted description state.
- A missing or null `parent_department_id` indicates that no parent is available in the response.
- A null `color` means that no badge palette key is assigned.
- `DepartmentRef` may omit `display_order` and `color` even though the full `Department` type includes those properties.

### Ordering And Activity

Department selection UIs should use active records and respect `display_order`. The type alone does not enforce either rule, so filtering and ordering must be implemented by the query or owning data module.

### Counts

A count displayed beside a department is meaningful only in the context of its selected population. Callers should preserve the selected `DepartmentCountPopulation` when fetching, caching, or labeling `DepartmentSummary` data.

## Dependency And Ownership Boundaries

The Types Department module has no runtime functions and does not perform synchronization, persistence, API calls, or rendering. Its principal dependency is the shared type artifact that exports it. The source comments identify `lib/data/department-utils.ts` as the hub owner module for department behavior; this module supplies the types that such behavior and its consumers share.

```mermaid
flowchart TD
    Owner["Department Data Utilities"] --> Contract["Types Department Contract"]
    Contract --> Full["Department"]
    Contract --> Ref["DepartmentRef"]
    Contract --> Summary["DepartmentSummary"]
    CountInput["DepartmentCountPopulation"] --> Owner
    Owner --> Data["Department Data And Counts"]
    Data --> APIConsumers["API And UI Consumers"]
```

Keeping behavior in the owner module and shapes in the shared type module prevents consumers from inventing alternate department representations.

## Testing Considerations

When testing consumers of this module, cover the distinctions encoded by the contracts:

- A complete department with hierarchy, activity, ordering, and color.
- A department with null optional values.
- An embedded reference with only the required projection fields.
- An embedded reference that omits optional projection fields.
- A summary with a zero count and a nonzero count.
- Both supported count populations, `directory` and `scored`.
- Picker data that excludes inactive departments and preserves display order.

Because the module contains only TypeScript declarations, behavioral tests belong with the data utilities, API handlers, or UI components that consume these shapes.

## Source Reference

- [`openframe-frontend-core/src/types/department.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/department.ts) — canonical definitions and ownership notes.

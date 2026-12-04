# Types Team

The Types Team module defines the shared TypeScript contract for representing team members, department-oriented team sections, complete team payloads, and the options used to retrieve them. It is provided by the `@flamingo-stack/openframe-frontend-core` package and consumed by the OpenFrame frontend application as a boundary between team data retrieval and team-oriented presentation.

Source implementation: [`src/types/team.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/team.ts)

## Purpose And Scope

The Types Team module is a data-contract layer rather than a runtime service. It provides four interfaces:

- `TeamMember` describes an individual employee and their directory, employment, profile, and organizational attributes.
- `TeamSection` describes a grouped presentation section, normally organized by department.
- `TeamData` describes the complete team response, including an optional founder and ordered sections.
- `GetTeamOptions` describes retrieval filters for inactive employees and a specific department.

The module does not fetch data, validate responses at runtime, sort members, or render UI. Those responsibilities belong to the consuming application or to other library modules that use these contracts.

## Architectural Position

The module sits between upstream team data sources and downstream team directory, profile, or navigation views. The package is published by the OpenFrame OSS Library and consumed by this repository's frontend application.

```mermaid
flowchart LR
    Source["Team Data Source"] --> Contract["Types Team Contracts"]
    Contract --> Retrieval["Team Retrieval Logic"]
    Retrieval --> Grouping["Department Grouping"]
    Grouping --> Presentation["Team Presentation"]
    Library["OpenFrame OSS Library"] --> Contract
    Contract --> App["OpenFrame Frontend Application"]
```

The module's contract boundary is intentionally small: retrieval code can accept `GetTeamOptions` and produce `TeamData`, while presentation code can consume the normalized `TeamSection` and `TeamMember` shapes without depending on the original data source.

## Module Components

### `TeamMember`

`TeamMember` is the canonical person record used by the team model. It combines required identity and employment fields with optional profile, organizational, and contact information.

#### Identity And Contact Fields

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Primary identifier for the team member record. |
| `employee_id` | `string` | Employee or directory identifier. |
| `first_name` | `string` | Given name. |
| `last_name` | `string` | Family name. |
| `full_name` | `string` | Optional preformatted display name. |
| `email` | `string` | Optional general email address. |
| `work_email` | `string` | Optional work email address. |
| `phone` | `string` | Optional phone number. |

`first_name`, `last_name`, `id`, and `employee_id` are always present. Consumers should not assume that `full_name`, email fields, or phone data are available.

#### Organizational Fields

| Field | Type | Meaning |
| --- | --- | --- |
| `role` | `string` | Optional role description. |
| `title` | `string` | Optional job title. |
| `department` | `string` | Optional department display name. |
| `department_id` | `string | null` | Optional foreign-key reference to a department. |
| `team` | `string` | Optional team name within a department. |
| `manager_id` | `string` | Optional identifier of the member's manager. |
| `is_manager` | `boolean` | Whether the member is marked as a manager. |

The `department` value is presentation-oriented. The `department_id` value is the relational reference and may be absent or explicitly `null`.

#### Profile And Location Fields

| Field | Type | Meaning |
| --- | --- | --- |
| `profile_image_url` | `string` | Optional profile image location. |
| `profile_image_hash` | `string` | Optional image version or cache hash. |
| `bio` | `string` | Optional biography. |
| `location` | `string` | Optional human-readable location. |
| `location_country` | `string` | Optional country associated with the location. |
| `timezone` | `string` | Optional timezone identifier. |
| `social_links` | `Record<string, string>` | Optional map of social-platform names to links. |
| `skills` | `string[]` | Optional list of skills. |
| `interests` | `string[]` | Optional list of interests. |

The contract leaves social-link keys open-ended so consumers can support platform-specific entries without changing the shared interface.

#### Employment And Audit Fields

| Field | Type | Meaning |
| --- | --- | --- |
| `start_date` | `string` | Optional employment start date. |
| `end_date` | `string` | Optional employment end date. |
| `employment_status` | `string` | Required current or historical employment status. |
| `employment_type` | `string` | Optional employment classification. |
| `is_public` | `boolean` | Whether the profile may be publicly displayed. |
| `created_at` | `string` | Record creation timestamp. |
| `updated_at` | `string` | Record update timestamp. |

The interface does not prescribe timestamp or date serialization. Consumers should preserve the source convention and format values at the presentation boundary.

### `TeamSection`

`TeamSection` is the grouped presentation model for team members. It carries both the stable grouping identity and the department metadata needed to render a section.

| Field | Type | Meaning |
| --- | --- | --- |
| `key` | `string` | Unique bucket key used as the React key and section identity. |
| `title` | `string` | Display title for the section. |
| `department` | `string` | Department display name. |
| `department_id` | `string | null` | Department reference, when resolvable. |
| `display_order` | `number` | Ordering value derived from department display order. |
| `description` | `string` | Section description. |
| `members` | `TeamMember[]` | Members assigned to the section. |

#### Section Identity And Fallback Behavior

`key` is the guaranteed unique section identifier. Consumers must not use `department_id` as the sole section key: multiple profiles can share the fallback `Other` section when a department is missing or when a referenced department cannot be resolved.

This distinction is important for React rendering and reconciliation. Use `section.key` for list keys and preserve it when transforming sections for display.

#### Section Ordering

Sections are ordered using `display_order`, which represents `departments.display_order`. Ordering is data-driven; consumers should not introduce name-based sentinel rules or infer ordering from section titles.

### `TeamData`

`TeamData` is the aggregate response shape:

| Field | Type | Meaning |
| --- | --- | --- |
| `founder` | `TeamMember | null` | The founder record when one is available; otherwise `null`. |
| `sections` | `TeamSection[]` | Department-oriented sections containing team members. |

The explicit nullable founder field distinguishes “no founder is available” from an omitted property. A consumer should render the sections independently of whether `founder` is present.

### `GetTeamOptions`

`GetTeamOptions` contains optional retrieval filters:

| Field | Type | Meaning |
| --- | --- | --- |
| `includeInactive` | `boolean` | Requests inclusion of inactive team members when supported by the retrieval layer. |
| `departmentId` | `string` | Restricts retrieval to a department identifier when provided. |

An empty options object is valid. The interface defines intent and shape only; the behavior of the retrieval operation, including default inactive-member handling, is implemented by the caller.

## Data Flow

The expected flow starts with retrieval options, continues through a team query or adapter, and ends with grouped team presentation data.

```mermaid
flowchart TD
    Options["GetTeamOptions"] --> Query["Team Retrieval"]
    Query --> Members["TeamMember Records"]
    Members --> Resolve["Resolve Departments"]
    Resolve --> Sections["TeamSection Groups"]
    Members --> Founder["Founder Selection"]
    Founder --> Aggregate["TeamData"]
    Sections --> Aggregate
    Aggregate --> View["Team Directory or Profile View"]
```

The types support two related representations in this flow:

1. Individual records are represented by `TeamMember`.
2. The aggregate response combines a nullable founder with grouped `TeamSection` records in `TeamData`.

## Grouping And Presentation Flow

Department grouping should preserve the distinction between display labels and relational identifiers.

```mermaid
flowchart TD
    Member["TeamMember"] --> DepartmentId["Read department_id"]
    DepartmentId --> Known{{"Department Resolved?"}}
    Known -->|"Yes"| Named["Use Department Metadata"]
    Known -->|"No"| Other["Use Other Bucket"]
    Named --> Key["Assign Unique Section key"]
    Other --> Key
    Key --> Order["Apply display_order"]
    Order --> Section["TeamSection"]
```

A grouping implementation should use a stable bucket key, retain `department_id` as nullable metadata, and place unresolved or department-less profiles in the shared fallback bucket. It should not create a unique section key from `department_id` when that value can be absent or unresolved.

## Component Interaction

The four interfaces form a directed contract relationship rather than a class hierarchy.

```mermaid
classDiagram
    class GetTeamOptions {
        +boolean includeInactive
        +string departmentId
    }
    class TeamMember {
        +string id
        +string employee_id
        +string first_name
        +string last_name
        +string employment_status
        +boolean is_public
        +boolean is_manager
        +string created_at
        +string updated_at
    }
    class TeamSection {
        +string key
        +string title
        +string department
        +string department_id
        +number display_order
        +string description
        +TeamMember[] members
    }
    class TeamData {
        +TeamMember founder
        +TeamSection[] sections
    }
    TeamSection "1" o-- "many" TeamMember : groups
    TeamData "1" o-- "0..1" TeamMember : founder
    TeamData "1" o-- "many" TeamSection : contains
    GetTeamOptions ..> TeamData : retrieves
```

## Privacy And Visibility Considerations

The contract contains personal and employment-related data, including contact details, location, profile imagery, employment dates, social links, skills, and interests. Consumers should apply the following rules at the presentation and retrieval boundaries:

- Honor `is_public` before exposing a member in a public-facing view.
- Treat optional contact and profile fields as unavailable unless present.
- Avoid exposing inactive members unless `includeInactive` is intentionally requested and the view is authorized to show them.
- Preserve `department_id` as an internal relationship value where a display-only section is sufficient.
- Avoid logging complete `TeamMember` objects because they can contain contact and employment data.

These interfaces do not implement authorization or redaction. Those controls must be enforced by the data source and consuming application.

## Usage Guidance

### Building A Team Query

Pass only supported filters through `GetTeamOptions` and keep retrieval concerns separate from grouping concerns.

```typescript
const options: GetTeamOptions = {
  includeInactive: false,
  departmentId: selectedDepartmentId,
};
```

If no filter is required, use an empty object rather than inventing additional option properties.

### Rendering Sections

Use `key` as the stable section identity and `display_order` for ordering.

```typescript
const orderedSections = [...teamData.sections].sort(
  (left, right) => left.display_order - right.display_order,
);

for (const section of orderedSections) {
  renderSection(section.key, section.title, section.members);
}
```

The example assumes a rendering abstraction named `renderSection`; the Types Team module does not provide that function.

### Handling Optional Values

Use explicit fallbacks for optional fields rather than relying on non-null assertions.

```typescript
const displayName = member.full_name ?? `${member.first_name} ${member.last_name}`;
const contactEmail = member.work_email ?? member.email ?? "";
const departmentName = member.department ?? "Other";
```

## Invariants And Non-Goals

### Invariants Encoded By The Types

- Every team member has stable identifiers, names, employment status, visibility, manager status, and audit timestamps.
- A section always has a unique bucket key, display metadata, an ordering value, and a member list.
- A complete team payload always includes `founder` and `sections` properties.
- A missing founder is represented by `null`.
- Department identifiers may be nullable even when a display department value exists.

### Non-Goals

The module does not define:

- API routes or HTTP methods.
- Runtime schema validation or parsing.
- Database queries or department lookup behavior.
- Authentication, authorization, or privacy enforcement.
- UI components, styling, navigation, or route configuration.
- Date parsing, timestamp normalization, or localization.

## Dependency And Ownership Notes

The Types Team module is implemented in the `openframe-oss-lib` repository and distributed through the `@flamingo-stack/openframe-frontend-core` artifact. In this application, it should be treated as an upstream shared-library contract. Changes to field names, nullability, or grouping semantics can affect every consumer that retrieves, transforms, or renders team data.

When changing the contract, review at least these compatibility areas:

1. Retrieval adapters that construct `TeamData`.
2. Department grouping logic that creates `TeamSection` records.
3. Directory and profile views that read optional member fields.
4. Public-facing views that depend on `is_public`.
5. Tests and fixtures that assume founder or section ordering behavior.

## Summary

Types Team provides the shared vocabulary for team data across the OpenFrame frontend. `TeamMember` models people, `TeamSection` models department-oriented presentation buckets, `TeamData` models the aggregate response, and `GetTeamOptions` models supported retrieval filters. The most important implementation details are the nullable founder, the distinction between `key` and `department_id`, data-driven `display_order`, and the optional nature of most profile and contact fields.
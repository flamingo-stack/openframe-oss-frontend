# Team Types

The Team Types module defines the shared TypeScript contracts for representing an organization’s people directory and its department-oriented presentation model. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and consumed by the OpenFrame frontend application.

The module is intentionally data-focused: it describes team members, grouped team sections, the complete team payload, and the options used to request that payload. It does not implement fetching, sorting, grouping, validation, or rendering.

## Source And Ownership

The contracts documented here come from the `team.ts` source file in the OpenFrame OSS Library:

[View `team.ts` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/team.ts)

The frontend repository consumes this code through the pinned `@flamingo-stack/openframe-frontend-core` package snapshot recorded for the application. The source file defines four exported interfaces:

- `TeamMember`
- `TeamSection`
- `TeamData`
- `GetTeamOptions`

## Module Architecture

Team Types has a layered shape. `TeamMember` is the entity contract, `TeamSection` is the grouped presentation contract, and `TeamData` is the aggregate returned to a page or feature. `GetTeamOptions` is independent of the response model and describes filtering inputs.

```mermaid
flowchart TD
    Options["GetTeamOptions"] --> Request["Team request"]
    Request --> Aggregate["TeamData"]
    Aggregate --> Founder["Founder: TeamMember or null"]
    Aggregate --> Sections["TeamSection array"]
    Sections --> Members["TeamMember array"]
```

## Core Contracts

### TeamMember

`TeamMember` represents an employee or other person displayed in the team directory. It combines identity, contact, organization, employment, profile, visibility, and audit information.

#### Identity And Contact Fields

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Unique identifier for the team-member record. |
| `employee_id` | `string` | Employee identifier associated with the person. |
| `first_name` | `string` | Required given name. |
| `last_name` | `string` | Required family name. |
| `full_name` | `string` | Optional pre-composed display name. |
| `email` | `string` | Optional email address. |
| `work_email` | `string` | Optional work-specific email address. |
| `phone` | `string` | Optional phone number. |

`first_name`, `last_name`, `id`, and `employee_id` are required by the contract. Consumers should not assume that a complete display name or contact channel is available because `full_name`, email fields, and `phone` are optional.

#### Organizational Fields

| Field | Type | Meaning |
| --- | --- | --- |
| `role` | `string` | Optional role label. |
| `title` | `string` | Optional job title. |
| `department` | `string` | Optional presentational department name. |
| `department_id` | `string \| null` | Optional foreign-key reference to a department. |
| `team` | `string` | Optional team label. |
| `manager_id` | `string` | Optional identifier of the person’s manager. |
| `is_manager` | `boolean` | Whether the person is marked as a manager. |

The `department` and `department_id` fields have different purposes. `department` is a display-oriented value, while `department_id` identifies the related department record. They may be absent independently, so code should not treat either field as a guaranteed replacement for the other.

#### Profile And Directory Fields

| Field | Type | Meaning |
| --- | --- | --- |
| `profile_image_url` | `string` | Optional profile image URL. |
| `profile_image_hash` | `string` | Optional image-version or cache hash. |
| `bio` | `string` | Optional biography or profile summary. |
| `location` | `string` | Optional human-readable location. |
| `location_country` | `string` | Optional country associated with the location. |
| `timezone` | `string` | Optional timezone identifier. |
| `social_links` | `Record<string, string>` | Optional map of social-network names or keys to URLs or handles. |
| `skills` | `string[]` | Optional list of skills. |
| `interests` | `string[]` | Optional list of interests. |
| `is_public` | `boolean` | Whether the profile is public in the relevant directory context. |

Optional arrays should be handled as potentially absent rather than always present and empty. A renderer can use an empty collection as a local fallback, but that normalization is outside this module.

#### Employment And Lifecycle Fields

| Field | Type | Meaning |
| --- | --- | --- |
| `start_date` | `string` | Optional employment start date. |
| `end_date` | `string` | Optional employment end date. |
| `employment_status` | `string` | Required employment-status value. |
| `employment_type` | `string` | Optional employment-type value. |
| `created_at` | `string` | Required record creation timestamp. |
| `updated_at` | `string` | Required record update timestamp. |

The interfaces preserve dates and timestamps as strings. They do not prescribe a date format, timezone, parser, or display convention. Consumers should apply the conventions of the data source before formatting these values.

### TeamSection

`TeamSection` is a department-oriented bucket containing members for presentation. It contains both the grouping identity and the ordered contents of the bucket.

| Field | Type | Meaning |
| --- | --- | --- |
| `key` | `string` | Unique bucket key intended for React rendering and section identity. |
| `title` | `string` | Section title. |
| `department` | `string` | Department display name. |
| `department_id` | `string \| null` | Department foreign-key reference, when resolved. |
| `display_order` | `number` | Ordering value derived from the department display order. |
| `description` | `string` | Section description. |
| `members` | `TeamMember[]` | Members assigned to the section. |

The `key` field is the guaranteed unique identity for a section. The source contract explicitly warns that `department_id` is not guaranteed to be unique across sections: unresolved department references can be grouped into the same fallback area as profiles with no department. Consumers should therefore use `key` for React keys, map keys, and section identity rather than constructing an identity from `department_id`.

`display_order` is a numeric ordering field. The contract documents it as the equivalent of `departments.display_order`; ordering logic should use this number instead of relying on department-name sentinel values or alphabetic ordering.

### TeamData

`TeamData` is the aggregate response model for a team view.

| Field | Type | Meaning |
| --- | --- | --- |
| `founder` | `TeamMember \| null` | The founder represented by the response, when one exists. |
| `sections` | `TeamSection[]` | Department-oriented sections containing team members. |

The nullable `founder` field distinguishes “no founder is available” from a founder object. It should be checked before accessing member properties. `sections` is always represented as an array by the contract, including when no sections are available.

### GetTeamOptions

`GetTeamOptions` describes optional request filters.

| Field | Type | Meaning |
| --- | --- | --- |
| `includeInactive` | `boolean` | Whether inactive members should be included. |
| `departmentId` | `string` | Restrict the request to a department identifier. |

Both options are optional. The interface does not define default values, precedence between filters, pagination, search, or transport behavior. Those semantics belong to the caller or the service that consumes this contract.

## Data Relationships

A `TeamData` value has one optional founder and zero or more sections. Every section has zero or more `TeamMember` values. The same `TeamMember` shape is used for the founder and section members, which keeps profile rendering consistent while allowing the founder to be surfaced separately.

```mermaid
classDiagram
    class TeamData {
        +TeamMember founder
        +TeamSection[] sections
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
    class GetTeamOptions {
        +boolean includeInactive
        +string departmentId
    }
    TeamData "1" --> "0..1" TeamMember : founder
    TeamData "1" --> "0..*" TeamSection : groups
    TeamSection "1" --> "0..*" TeamMember : contains
```

## Grouping And Rendering Flow

The types support a flow in which request options influence the selected records, records are mapped into sections, and the resulting aggregate is rendered. Only the shapes are defined here; the operational steps are shown to clarify how consumers are expected to compose the contracts.

```mermaid
sequenceDiagram
    participant View as Team view
    participant Service as Team data service
    participant Mapper as Team grouping mapper
    View->>Service: Request with optional GetTeamOptions
    Service-->>Mapper: Team-member records
    Mapper->>Mapper: Resolve department labels and display order
    Mapper->>Mapper: Build unique section keys
    Mapper-->>View: TeamData with founder and sections
    View->>View: Render founder and ordered sections
```

The grouping mapper must preserve the distinction between a display name and a foreign-key identifier. It must also ensure that fallback groups do not collide by using the section `key` contract rather than using `department_id` as the only identity.

## Consumption Guidelines

### Treat Optional Fields As Optional

Most profile and contact properties are optional. A consumer should provide fallbacks for missing names, images, contact methods, department labels, and profile metadata instead of dereferencing them as required values.

### Use Stable Section Keys

Use `TeamSection.key` for React keys and other section-level identity. Do not derive a section key from `department_id`, `department`, or `title` because the contract guarantees uniqueness only for `key`.

### Preserve Founder Nullability

A missing founder is represented by `null`, not by an empty object. Branch on `founder` before rendering founder-specific fields.

### Keep Filtering Separate From Rendering

`GetTeamOptions` is a request-options contract. It does not define how filtering is implemented. A data layer should apply `includeInactive` and `departmentId`, while presentation code should consume the resulting `TeamData` without reimplementing transport or persistence behavior.

### Do Not Infer Date Semantics

The date and timestamp fields are strings. Parsing and formatting should be centralized in the relevant data or formatting layer so that views do not make inconsistent assumptions about timezones or formats.

## Runtime Boundaries And Non-Responsibilities

Team Types does not provide:

- A network client or endpoint.
- A database query or persistence adapter.
- Default values for request options.
- Runtime validation or schema parsing.
- Section sorting or member sorting implementations.
- Permissions enforcement beyond the `is_public` data field.
- UI components, hooks, or state management.

Those responsibilities may be implemented by application services and presentation modules that import these interfaces. This separation allows the same contracts to be used by data-fetching code, grouping utilities, and UI components without coupling the type package to a particular framework implementation.

## Dependency And Integration Context

The Team Types module belongs to the frontend type surface of `@flamingo-stack/openframe-frontend-core`. In this application, it is part of the broader shared frontend contract layer alongside other domain types. The module itself has no declared dependency on the NATS client, frontend hooks, UI components, or utility modules in the supplied source.

```mermaid
flowchart LR
    App["OpenFrame frontend application"] --> Core["openframe-frontend-core"]
    Core --> Team["Team Types"]
    Team --> Member["TeamMember"]
    Team --> Section["TeamSection"]
    Team --> Data["TeamData"]
    Team --> Options["GetTeamOptions"]
```

## Summary

Team Types provides a small, reusable contract for team-directory data:

1. `TeamMember` models an employee profile and employment record.
2. `TeamSection` groups members for department-oriented presentation and provides a stable section key.
3. `TeamData` combines an optional founder with the grouped sections.
4. `GetTeamOptions` carries optional inactive-member and department filters.

The most important integration rules are to use `key` as the section identity, preserve `founder` nullability, treat profile fields as optional, and leave fetching, grouping, validation, and formatting to the layers that consume these contracts.

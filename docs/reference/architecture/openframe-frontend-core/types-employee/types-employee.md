# Types Employee

The Types Employee module is the shared TypeScript contract for employee and people-directory data in OpenFrame. It defines the canonical employee projection used by directory endpoints, people pickers, person embeds, employee profile views, and design-document references.

The module is provided by the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend. Its implementation is maintained in the [employee type definitions](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/employee.ts).

## Module Scope

Types Employee is a data-contract module rather than a runtime service. It contributes four exported interfaces:

- `EmployeeDirectoryRow` is the flexible, list-oriented projection used by people selectors and embedded person references.
- `Employee` is the complete employee representation used for employee details and directory responses.
- `EmployeeResponse` wraps a collection of complete employees with an operation status.
- `EmployeeProfileData` is the profile-oriented subset used when a view needs identity, organization, and role information without every employee field.

All four interfaces describe data; they do not perform fetching, validation, normalization, rendering, or persistence.

## Architectural Position

The module sits at the shared type boundary between data-producing endpoints and UI or feature consumers. The employee directory projection is intentionally broad enough to support multiple consumers while allowing list and detail payloads to omit fields that are not needed.

```mermaid
flowchart LR
    Api["Employee Directory Endpoints"] --> Row["EmployeeDirectoryRow"]
    Api --> Response["EmployeeResponse"]
    Row --> Picker["People Picker"]
    Row --> Embed["Person Embed"]
    Row --> DesignDoc["Design Document References"]
    Response --> Directory["Employee Directory View"]
    Employee["Employee"] --> Profile["Employee Profile View"]
    Employee --> ProfileData["EmployeeProfileData"]
    Department["DepartmentRef"] --> Row
    Department --> Employee
    Department --> ProfileData
```

`DepartmentRef` is imported from the sibling department type definition and is used for embedded department data. The employee contracts preserve both the foreign-key identifier and the embedded department reference so consumers can use either relationship form.

## Exported Contracts

### EmployeeDirectoryRow

`EmployeeDirectoryRow` is the canonical shared projection for people-oriented UI and embedded references. It requires only the stable identity fields and makes additional columns optional because directory and list endpoints may project fewer columns than detail endpoints.

```typescript
export interface EmployeeDirectoryRow {
  id: string;
  full_name: string | null;
  email?: string | null;
  avatar_url?: string | null;
  job_title?: string | null;
  department_id?: string | null;
  department?: DepartmentRef | null;
}
```

#### Required Fields

- `id` is the employee identifier and is always present.
- `full_name` is the display name. It is required in the payload shape but may be `null`, so consumers must handle an absent name.

#### Optional Directory Fields

- `email` may be omitted or explicitly set to `null`.
- `avatar_url` may be omitted or explicitly set to `null`.
- `job_title` may be omitted or explicitly set to `null`.
- `department_id` may be omitted or explicitly set to `null`.
- `department` may be omitted or explicitly set to `null`; when present, it contains a `DepartmentRef`.

The distinction between an omitted property and a property whose value is `null` is part of the contract. Consumers reading partial list payloads should not assume optional properties were selected by the endpoint.

### Employee

`Employee` is the complete employee entity shape. Unlike `EmployeeDirectoryRow`, its primary identity, organizational, presentation, and profile fields are required, with only `location_country` optional.

```typescript
export interface Employee {
  id: string;
  full_name: string;
  department_id: string | null;
  department: DepartmentRef | null;
  avatar_url: string;
  role: string;
  job_title: string;
  about: string;
  location_country?: string;
}
```

The contract carries two representations of the department relationship:

- `department_id` stores the foreign-key value and may be `null`.
- `department` stores the embedded `DepartmentRef` and may also be `null`.

`avatar_url`, `role`, `job_title`, and `about` are required strings in the complete entity shape. An empty string is therefore distinct from a missing property at the type level.

### EmployeeResponse

`EmployeeResponse` is the collection response envelope for employee directory operations.

```typescript
export interface EmployeeResponse {
  success: boolean;
  data: Employee[];
}
```

The response contains:

- `success`, a boolean status indicator supplied by the endpoint.
- `data`, an array of complete `Employee` records. The array may be empty while still representing a successful response.

This interface does not define error payloads, pagination metadata, cursors, or transport-specific fields. Those concerns belong to the endpoint or client contract that carries the response.

### EmployeeProfileData

`EmployeeProfileData` is a focused profile shape for views that need employee identity and organizational context without the descriptive `about` field or optional location.

```typescript
export interface EmployeeProfileData {
  full_name: string;
  department_id: string | null;
  department: DepartmentRef | null;
  avatar_url: string;
  role: string;
  job_title: string;
}
```

It contains the fields needed to render a profile identity, department, avatar, role, and job title. It does not include the employee `id`, `about`, or `location_country`, so it should not be treated as a replacement for `Employee` when identity or biography data is required.

## Data Relationships

The contracts model employee data at three levels of detail:

```mermaid
flowchart TD
    Directory["EmployeeDirectoryRow"] --> Identity["Identity: id and full_name"]
    Directory --> Optional["Optional list columns"]
    Optional --> Contact["email and avatar_url"]
    Optional --> Organization["department_id and department"]
    Complete["Employee"] --> IdentityFields["Complete identity and profile fields"]
    Complete --> OrganizationFields["Required department relationship"]
    Profile["EmployeeProfileData"] --> ProfileFields["Profile identity and role fields"]
    OrganizationFields --> DepartmentRef["DepartmentRef"]
    ProfileFields --> DepartmentRef
```

The shapes are related conceptually but are not declared as TypeScript extensions. This keeps each wire-facing contract explicit and allows the directory projection to represent partial endpoint selection independently from the complete employee entity.

## Request And Rendering Flow

A typical employee data flow uses the shared contracts at each boundary:

```mermaid
sequenceDiagram
    participant Endpoint as Employee Directory Endpoint
    participant Client as Frontend Data Client
    participant Selector as People Picker or Directory View
    participant Embed as Person Embed
    Endpoint-->>Client: EmployeeDirectoryRow or EmployeeResponse data
    Client->>Selector: Provide employee projection
    Selector->>Embed: Pass identity and optional presentation fields
    Embed-->>Selector: Render person reference
    Client->>Selector: Provide EmployeeProfileData for profile surface
```

The module does not prescribe how the client obtains the data. It only ensures that producers and consumers agree on field names, nullability, and the distinction between partial and complete projections.

## Consumer Guidance

### Selecting A Contract

Use `EmployeeDirectoryRow` when:

- Rendering a people picker or directory list.
- Embedding an employee as a DRI, section owner, or comment author.
- Consuming a list endpoint that may omit detail columns.
- Passing employee identity through a component that does not need biography or role data.

Use `Employee` when:

- Processing a complete employee directory response.
- Rendering a detail or full employee view.
- Reading `about`, `role`, `job_title`, or the complete avatar and department fields.

Use `EmployeeProfileData` when:

- A profile surface needs identity, avatar, department, role, and job title.
- The consuming API deliberately excludes the employee identifier and biography.

Use `EmployeeResponse` when:

- Typing the collection envelope returned by an employee directory endpoint.
- Preserving the endpoint's success indicator alongside the employee array.

### Handling Nullability And Optionality

Consumers should account for all of the following cases:

1. A directory row can have a `full_name` value of `null` even though the property itself is required.
2. Optional directory properties may be absent because the endpoint selected a narrower projection.
3. Department data can be unavailable even when a department identifier is present, because the embedded row is nullable.
4. Complete employee records require most presentation fields, but `department_id` and `department` can still be `null`.
5. `location_country` is optional on `Employee` and is not part of `EmployeeProfileData`.

A UI should provide a stable fallback for missing names, avatars, job titles, email addresses, and department data rather than dereferencing these values unconditionally.

## Component Interaction Summary

The following table summarizes the intended boundary for each exported contract.

| Contract | Granularity | Primary Consumers | Important Characteristics |
| --- | --- | --- | --- |
| `EmployeeDirectoryRow` | Partial directory projection | People pickers, person embeds, design-document references | Requires `id` and nullable `full_name`; most other fields are optional |
| `Employee` | Complete employee entity | Directory and profile views | Requires identity, profile, role, job title, avatar, and department fields except optional country |
| `EmployeeResponse` | Collection envelope | Data clients and directory pages | Combines `success` with an array of `Employee` values |
| `EmployeeProfileData` | Profile subset | Profile-oriented surfaces | Omits employee identifier, biography, and country |

## Design Decisions

### One Canonical Directory Projection

`EmployeeDirectoryRow` is documented as the common shape for people pickers and person embeds. Consumers should narrow it with TypeScript utility types such as `Pick<>` when they need fewer fields instead of creating competing employee interfaces.

### Separate Partial And Complete Shapes

The module distinguishes list payloads from detail payloads. This avoids pretending that every endpoint returns every field and makes the runtime behavior of partial projections visible to TypeScript consumers.

### Preserve Both Foreign-Key And Embedded Forms

The employee types retain `department_id` and `department`. This supports clients that need the identifier for navigation or mutation as well as clients that need display-ready department information.

### Keep Transport Envelopes Explicit

`EmployeeResponse` models the collection envelope separately from `Employee`. This prevents endpoint status metadata from being confused with entity data and leaves room for transport-specific wrappers outside this module.

## Maintenance Considerations

When changing these contracts:

- Preserve the distinction between required, optional, and nullable fields.
- Check all people-picker, directory, profile, person-embed, and design-document consumers before renaming fields.
- Prefer adding a field to the canonical projection over introducing a duplicate employee shape.
- Consider whether a new field belongs in the partial directory projection, the complete entity, the profile subset, or more than one contract.
- Keep `DepartmentRef` relationship semantics aligned with the department type definition.
- Update endpoint adapters and fixtures when changing response envelope semantics.

## Summary

Types Employee defines the shared employee vocabulary used across OpenFrame's people-oriented interfaces. `EmployeeDirectoryRow` handles narrow and embedded projections, `Employee` represents a complete employee, `EmployeeProfileData` supports focused profile surfaces, and `EmployeeResponse` describes the collection envelope. Together, these contracts standardize employee identity, presentation data, role information, and department relationships without coupling consumers to a particular transport or UI implementation.

# Employee Types

The Employee Types module defines the shared TypeScript contracts for representing employees throughout OpenFrame. It provides a common directory projection for people pickers and embedded person references, a richer employee record for detail-oriented views, an array response envelope, and a compact profile projection.

The implementation is supplied by the OpenFrame OSS Library and consumed by this repository's web application through the `@flamingo-stack/openframe-frontend-core` artifact. The source file is [employee.ts in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/employee.ts).

## Purpose And Scope

Employee Types standardizes the shape of employee data crossing directory, selection, embedding, and profile boundaries. Its central design is to define one reusable directory-level projection and let narrower consumers select the fields they need instead of declaring incompatible local shapes.

The module covers:

- `EmployeeDirectoryRow`, the flexible shared projection for directory endpoints, people pickers, person embeds, and design-document references.
- `Employee`, the complete employee detail shape.
- `EmployeeResponse`, the success-and-data envelope for collections of employees.
- `EmployeeProfileData`, the compact profile projection used when a view does not need every employee field.
- `DepartmentRef`, imported from the department types module and used for embedded department data.

The module defines data contracts only. It does not fetch employees, validate responses at runtime, render selector controls, or implement department behavior.

## Architectural Position

Employee Types sits in the shared frontend type layer rather than in a feature-specific component. That placement allows multiple consumers to agree on employee identity and department relationships while allowing endpoint projections to remain smaller than the complete detail record.

```mermaid
flowchart LR
    Directory["Employee Directory Endpoints"] --> Row["EmployeeDirectoryRow"]
    Picker["Employee Selector"] --> Row
    Embed["Person Embed"] --> Row
    DesignDoc["Design-Document Data Layer"] --> Row
    Profile["Employee Profile View"] --> ProfileData["EmployeeProfileData"]
    Detail["Employee Detail View"] --> Employee["Employee"]
    Response["Collection API"] --> Envelope["EmployeeResponse"]
    Row --> Department["DepartmentRef"]
    Employee --> Department
    ProfileData --> Department
```

### Runtime Ownership

The type definitions originate in the OpenFrame OSS Library. This repository's web application receives them through the pinned frontend-core package rather than defining a second employee model locally. At runtime, the actual values are produced by directory or employee APIs and then consumed by UI and data-access code.

```mermaid
flowchart TD
    Library["OpenFrame OSS Library"] --> Artifact["Frontend Core Artifact"]
    Artifact --> WebApp["OpenFrame Web Application"]
    WebApp --> Api["Employee API Payload"]
    Api --> Contracts["Employee Type Contracts"]
    Contracts --> PeopleUI["People Pickers And Embeds"]
    Contracts --> ProfileUI["Profile And Detail Views"]
```

## Core Contracts

### Employee Directory Row

`EmployeeDirectoryRow` is the canonical person projection for list and embedded use cases:

```typescript
interface EmployeeDirectoryRow {
  id: string;
  full_name: string | null;
  email?: string | null;
  avatar_url?: string | null;
  job_title?: string | null;
  department_id?: string | null;
  department?: DepartmentRef | null;
}
```

The first two fields form the required identity portion of the projection:

- `id` is the employee identifier and is always present.
- `full_name` is always present as a property, but may be `null` when no display name is available.

The remaining fields are optional properties because list and detail endpoints can project different column sets:

- `email` may be omitted or explicitly set to `null`.
- `avatar_url` may be omitted or explicitly set to `null`.
- `job_title` may be omitted or explicitly set to `null`.
- `department_id` may be omitted or explicitly set to `null`.
- `department` may be omitted or explicitly set to `null`; when present, it contains a `DepartmentRef`.

This distinction matters to consumers. An omitted property means the payload did not project that field, while a present `null` value means the payload projected the field but no value was available.

### Employee

`Employee` represents the complete employee record expected by detail-oriented consumers:

```typescript
interface Employee {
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

Compared with `EmployeeDirectoryRow`, this shape requires the primary detail fields and uses a non-null `full_name`. Department identity and the embedded department remain nullable because an employee can exist without a department assignment or embedded department row.

`location_country` is the only optional property on the detail model. Consumers should not assume it is available when rendering location information.

### Employee Response

`EmployeeResponse` wraps a collection response:

```typescript
interface EmployeeResponse {
  success: boolean;
  data: Employee[];
}
```

The envelope separates transport or operation status from the returned employee collection:

- `success` indicates whether the operation succeeded according to the response contract.
- `data` is always modeled as an array of complete `Employee` records, including when the successful result is empty.

The type does not model an error payload, pagination metadata, cursor information, or partial-result state. Those concerns must be supplied by the API layer or another contract if they are introduced.

### Employee Profile Data

`EmployeeProfileData` is a reduced employee projection:

```typescript
interface EmployeeProfileData {
  full_name: string;
  department_id: string | null;
  department: DepartmentRef | null;
  avatar_url: string;
  role: string;
  job_title: string;
}
```

It contains the identity, department, avatar, role, and job title needed for a profile presentation. It intentionally excludes the employee identifier, biography, and country field. Consumers should use this contract when the profile surface does not require those values, rather than treating the absence of those fields as an incomplete `Employee` object.

## Field Semantics

| Field | Directory Row | Employee | Profile Data | Meaning |
|---|---|---|---|---|
| `id` | Required | Required | Not included | Stable employee identifier |
| `full_name` | Required, nullable | Required, non-null | Required, non-null | Display name |
| `email` | Optional, nullable | Not included | Not included | Employee email address |
| `avatar_url` | Optional, nullable | Required | Required | Avatar or profile image URL |
| `job_title` | Optional, nullable | Required | Required | Human-readable job title |
| `department_id` | Optional, nullable | Required, nullable | Required, nullable | Foreign key to the department record |
| `department` | Optional, nullable | Required, nullable | Required, nullable | Embedded `DepartmentRef` |
| `role` | Not included | Required | Required | Application or organizational role |
| `about` | Not included | Required | Not included | Employee biography or description |
| `location_country` | Not included | Optional | Not included | Country associated with the employee's location |

The department fields are deliberately modeled as both an identifier and an optional embedded reference. The identifier supports relationship operations and lightweight records; the embedded `DepartmentRef` supports display without requiring a second lookup when the API includes it.

## Data Flow

A typical employee collection flow begins with an API response and ends with a list or detail consumer. The response envelope is interpreted first, then each employee record is passed to the relevant UI or data-access boundary.

```mermaid
sequenceDiagram
    participant Api as Employee API
    participant Client as Web Client
    participant List as Directory Consumer
    participant Detail as Detail Consumer
    Api-->>Client: EmployeeResponse
    Client->>Client: Check success and read data
    Client->>List: Project EmployeeDirectoryRow
    Client->>Detail: Retain Employee fields
    List-->>Client: Render name, avatar, and optional department
    Detail-->>Client: Render profile and employee details
```

For embedded person references, the consumer can use the directory projection without depending on the complete employee detail record:

```mermaid
flowchart TD
    Source["Directory Or Embedded Payload"] --> Identity["Read id And full_name"]
    Identity --> Optional["Read Optional Email Avatar And Job Title"]
    Optional --> Relation["Read department_id Or Embedded department"]
    Relation --> Render["Render Picker Embed Or Reference"]
```

## Component Relationships

### Relationship To Department Types

The module imports `DepartmentRef` from `./department`. Employee data therefore carries a normalized reference to the department contract rather than duplicating department fields in every employee interface.

The relationship has two representations:

1. `department_id`, which identifies the related department.
2. `department`, which contains the embedded department reference when the payload includes it.

Both are nullable on complete and profile records and optional-plus-nullable on directory rows. This supports payloads that omit relationship columns, include an unassigned relationship, or provide the related row.

### Relationship To Consumers

The source comments identify the intended consumers of `EmployeeDirectoryRow`:

- Employee-directory endpoints return the projection.
- `EmployeeSelector` renders it for people selection.
- Person embeds consume it as a compact display model.
- The design-document data-access layer embeds it for a directly responsible individual, section owner, or comment author.

`Employee` and `EmployeeProfileData` support richer profile-oriented surfaces, while `EmployeeResponse` provides the collection boundary used by employee-fetching code.

## Usage Guidance

### Choosing A Contract

Use the narrowest contract that matches the payload and consumer:

- Use `EmployeeDirectoryRow` for people pickers, directory rows, embedded person references, and payloads with variable field projection.
- Use `Employee` for complete employee detail data.
- Use `EmployeeProfileData` for profile headers or cards that need role and department information but not the full employee record.
- Use `EmployeeResponse` at a collection API boundary that returns complete employees.

### Handling Nullable And Optional Fields

Consumers should distinguish property presence from value presence. A safe directory renderer should tolerate both omitted and null optional values:

```typescript
function employeeLabel(employee: EmployeeDirectoryRow): string {
  return employee.full_name ?? employee.email ?? employee.id;
}

function departmentLabel(employee: EmployeeDirectoryRow): string | undefined {
  if (!employee.department) {
    return undefined;
  }

  return employee.department.name;
}
```

The exact display fields available on `DepartmentRef` are defined by the department contract, not by this module. Consumers should use the exported department type rather than recreating a local department shape.

### Avoiding Shape Duplication

Do not create a second interface for a narrower directory row. The source contract explicitly establishes `EmployeeDirectoryRow` as the shared wire payload and expects narrower readers to select from it. This keeps people-picker, person-embed, and design-document representations compatible as fields evolve.

## Invariants And Assumptions

- Employee identifiers are strings.
- Directory rows always expose `id` and the `full_name` property, although the name can be null.
- Complete employees and profile data require a non-null `full_name`.
- Department relationships are represented by a foreign-key-like identifier plus an optional embedded `DepartmentRef`.
- `EmployeeResponse.data` is an array of `Employee` records, not directory rows or profile projections.
- The contracts are compile-time TypeScript definitions; they do not perform runtime validation.
- The types do not define API routes, query parameters, pagination, authorization, or error details.

## Extension Considerations

When adding a field, first determine which projection owns it:

1. Add it to `EmployeeDirectoryRow` when it is part of the shared person wire payload.
2. Add it to `Employee` when it is part of a complete employee record.
3. Add it to `EmployeeProfileData` only when profile consumers require it.
4. Preserve optionality when older or narrower endpoint projections may omit the field.
5. Preserve nullability when the backend can return an explicit empty value.

Changes to shared fields can affect directory endpoints, selectors, person embeds, design-document references, profile views, and response mappers. Update those consumers together and keep the complete and reduced projections intentional rather than making every field universally required.

## Source Reference

- [Employee Type Definitions](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/employee.ts) — canonical source for `EmployeeDirectoryRow`, `Employee`, `EmployeeResponse`, and `EmployeeProfileData`.

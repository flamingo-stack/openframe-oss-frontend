# Access Code Cohorts Types

The Access Code Cohorts Types module defines the TypeScript contracts used to manage invitation codes, launch cohorts, waitlist membership, and code redemption. It is a data-contract module rather than a runtime service: the interfaces describe the shapes exchanged by frontend hooks, API clients, forms, and cohort-related views.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/access-code-cohorts.ts). The application consumes that artifact through its frontend core types package.

## Purpose And Scope

Access Code Cohorts Types standardizes three related concerns:

- **Cohort administration**: creating, updating, and reading a launch cohort.
- **Invitation-code lifecycle**: associating a code with a cohort and waitlist entry, tracking expiration, and recording use.
- **Enrollment flow**: validating a submitted email and code, consuming a valid code, and representing the resulting membership status.

The contracts intentionally separate write inputs from persisted records and separate validation from consumption. This lets callers model each API step without reusing a response shape as a mutation payload.

## Architecture Overview

The module sits at the boundary between application features and the shared frontend-core type library. It does not perform persistence, validation, date handling, or code generation itself.

```mermaid
flowchart LR
    FrontendApp["OpenFrame Frontend"] --> SharedTypes["Frontend Core Types"]
    SharedTypes --> CohortTypes["Access Code Cohorts Types"]
    CohortTypes --> CohortApi["Cohort And Access Code API"]
    CohortTypes --> CohortUi["Cohort Administration UI"]
    CohortTypes --> EnrollmentUi["Enrollment And Validation UI"]
    CohortApi --> Storage["Cohort, Code, And Membership Data"]
```

The source file is part of the external OpenFrame OSS Library, while the consuming application uses the exported interfaces as compile-time contracts. The repository ecosystem records the frontend core package as an npm dependency pinned to `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

## Domain Model

The model has four principal entities:

1. An **access-code cohort** describes a named launch group and its optional capacity.
2. An **access code** connects a waitlist entry to a cohort and records whether the code was used or expired.
3. A **cohort membership** records the enrollment state for that waitlist entry and access code.
4. **Validation and consumption responses** communicate the outcome of public enrollment operations.

```mermaid
classDiagram
    class AccessCodeCohort {
        +string id
        +string name
        +string description
        +string launch_date
        +number capacity
        +string created_at
        +string updated_at
    }
    class AccessCode {
        +string id
        +string cohort_id
        +string waitlist_entry_id
        +string code
        +string used_at
        +string expires_at
        +string created_at
    }
    class CohortMembership {
        +string id
        +string cohort_id
        +string waitlist_entry_id
        +string access_code_id
        +MembershipStatus status
        +string created_at
    }
    class AccessCodeValidation {
        +string email
        +string code
    }
    class AccessCodeValidationResponse {
        +boolean valid
        +string message
        +string cohort_name
    }
    class AccessCodeConsumptionResponse {
        +boolean success
        +boolean consumed
        +string message
        +string cohort_name
    }
    AccessCodeCohort "1" --> "many" AccessCode : contains
    AccessCode "1" --> "many" CohortMembership : supports
    AccessCodeValidation --> AccessCodeValidationResponse : produces
    AccessCodeValidationResponse --> AccessCodeConsumptionResponse : precedes
```

The diagram describes logical relationships. The interfaces do not embed nested objects or enforce referential integrity; identifiers such as `cohort_id`, `waitlist_entry_id`, and `access_code_id` carry those relationships across API boundaries.

## Type Catalog

### AccessCodeCohort

`AccessCodeCohort` is the persisted representation of a cohort. It contains:

- `id`: the cohort identifier.
- `name`: the human-readable cohort name.
- `description`: optional explanatory text.
- `launch_date`: a date or date-time represented as a string.
- `capacity`: an optional enrollment limit.
- `created_at` and `updated_at`: required creation and modification timestamps represented as strings.

The type is suitable for detail views, list results, and update forms after an existing cohort has been loaded.

### CreateAccessCodeCohort

`CreateAccessCodeCohort` is the creation payload. It requires `name` and `launch_date`; `description` and `capacity` are optional. It deliberately excludes server-managed identifiers and timestamps.

A caller should send this shape when creating a new cohort rather than passing an `AccessCodeCohort` record with fabricated values for `id`, `created_at`, or `updated_at`.

### UpdateAccessCodeCohort

`UpdateAccessCodeCohort` is a partial update payload. All fields are optional, allowing callers to change only the cohort properties that need modification. It also excludes persisted identifiers and timestamps.

Because `capacity` is optional, callers should distinguish an omitted field from an explicit business decision to remove or change a capacity value. The interface expresses transport optionality; server-side semantics determine whether an omitted or undefined value means “leave unchanged.”

### AccessCode

`AccessCode` represents an issued invitation code. It contains:

- `id`: the code record identifier.
- `cohort_id`: the cohort to which the code belongs.
- `waitlist_entry_id`: the waitlist entry associated with the invitation.
- `code`: the redeemable code value.
- `used_at`: an optional nullable timestamp. An absent or null value indicates that no use timestamp is recorded.
- `expires_at`: an optional expiration timestamp.
- `created_at`: the code creation timestamp.

The contract permits both an omitted `used_at` and an explicit `null`, so presentation and API adapters should normalize those states according to the backend response convention.

### CohortMembership

`CohortMembership` records the relationship between a cohort, a waitlist entry, and an access code. Its `status` is a closed union with three allowed values:

- `pending`: membership exists but enrollment is not yet complete.
- `invited`: the waitlist entry has been invited through an access code.
- `registered`: the enrollment has completed.

The union provides compile-time protection against arbitrary status strings and gives UI code a finite set of states to render.

### AccessCodeValidation

`AccessCodeValidation` is the input for checking a submitted invitation. It requires both:

- `email`: the email associated with the prospective or existing waitlist entry.
- `code`: the access code supplied by the user.

The type contains no cohort identifier because the code and email are the lookup credentials for the validation operation.

### AccessCodeValidationResponse

`AccessCodeValidationResponse` reports whether the submitted credentials are valid. `valid` is required, while `message` and `cohort_name` are optional display or diagnostic fields.

A valid response does not itself assert that a membership was created or that the code was consumed. It is a validation result and should be treated as a separate step from enrollment mutation.

### AccessCodeConsumptionResponse

`AccessCodeConsumptionResponse` reports the outcome of attempting to consume a code:

- `success`: whether the operation completed successfully from the API perspective.
- `consumed`: whether the code was actually consumed.
- `message`: an optional explanation for failure, rejection, or other user-facing state.
- `cohort_name`: an optional name for confirmation or display.

The distinction between `success` and `consumed` allows callers to represent an operation that returned normally but did not consume a code, such as an already-used, invalid, or otherwise ineligible invitation.

### CohortWithStats

`CohortWithStats` extends `AccessCodeCohort` with aggregate counts:

- `member_count`: number of members associated with the cohort.
- `codes_generated`: number of codes generated for the cohort.
- `codes_used`: number of codes recorded as used.

Because the type inherits the complete cohort record, it can be used in administrative dashboards that need both cohort metadata and summary metrics without defining a second copy of the base fields.

## Data Flow

The interfaces support a two-stage enrollment flow. Validation checks the submitted credentials first; consumption then attempts the state-changing operation. A successful consumption can be reflected by a membership moving toward `registered`, while the access code receives a `used_at` timestamp.

```mermaid
sequenceDiagram
    participant User as User
    participant Client as Frontend Client
    participant Service as Cohort API
    participant Data as Cohort Data Store
    User->>Client: Submit email and code
    Client->>Service: AccessCodeValidation
    Service->>Data: Check code, email, expiry, and membership
    Data-->>Service: Validation result
    Service-->>Client: AccessCodeValidationResponse
    alt valid invitation
        Client->>Service: Consume submitted code
        Service->>Data: Record consumption and membership state
        Data-->>Service: Consumption result
        Service-->>Client: AccessCodeConsumptionResponse
    else invalid invitation
        Client-->>User: Show validation message
    end
```

The type layer does not prescribe whether the API uses REST, GraphQL, NATS, or another transport. It only defines the TypeScript shapes that adapters and UI code can share.

## Cohort Administration Flow

Administrative screens use the create and update inputs for writes and the persisted or statistical types for reads.

```mermaid
flowchart TD
    Admin["Administrator"] --> Form["Cohort Form"]
    Form --> Decision{{"Create or Update?"}}
    Decision -->|"Create"| CreatePayload["CreateAccessCodeCohort"]
    Decision -->|"Update"| UpdatePayload["UpdateAccessCodeCohort"]
    CreatePayload --> CohortService["Cohort API Adapter"]
    UpdatePayload --> CohortService
    CohortService --> CohortRecord["AccessCodeCohort"]
    CohortRecord --> Stats["CohortWithStats"]
    Stats --> Dashboard["Cohort Dashboard"]
```

The partial nature of `UpdateAccessCodeCohort` is important for forms that autosave individual fields or submit only changed values. A complete record should remain a read model, not become the default update payload.

## Invariants And Interpretation

The interfaces encode several useful invariants, while leaving policy to the service layer:

- Every persisted cohort, access code, and membership has a string identifier.
- Every access code belongs to a cohort and a waitlist entry through identifiers.
- Every membership references a cohort, waitlist entry, and access code.
- Membership status is limited to `pending`, `invited`, or `registered`.
- Validation always includes both an email and a code.
- A code may have no `used_at` value, may have a null `used_at`, or may have a recorded timestamp according to the response source.
- Cohort capacity, code expiration, duplicate redemption, and membership transitions are not validated by these interfaces.
- Date and timestamp strings have no format-level enforcement in TypeScript. Callers should follow the API's documented date format and avoid assuming that every string is safe to parse as a local date.

## Integration Guidance

### For API Adapters

Use the input interfaces for request bodies and the response interfaces for decoded API results. Keep transport-specific envelopes outside this module unless the envelope is itself part of the shared domain contract.

When mapping responses, preserve the distinction between:

- validation and consumption;
- operation success and actual consumption;
- omitted and nullable `used_at` values; and
- cohort records and cohort records augmented with statistics.

### For Forms And UI

Use `CreateAccessCodeCohort` for new-cohort forms and `UpdateAccessCodeCohort` for edit forms. Use the literal membership status union to drive exhaustive rendering and to avoid silently accepting unsupported backend states.

For enrollment screens, display `message` when present, but use `valid`, `success`, and `consumed` as the authoritative booleans. The optional `cohort_name` can provide confirmation without requiring the client to perform another cohort lookup.

### For Tests

Test fixtures should cover:

- a cohort with and without optional description and capacity;
- a code with an omitted, null, and populated `used_at` value;
- expired and already-used code scenarios at the service boundary;
- all three membership statuses;
- validation failures with and without a message; and
- consumption responses where `success` and `consumed` differ.

These cases exercise the optional fields and the semantic distinctions represented by the contracts.

## Dependency And Ownership Boundaries

Access Code Cohorts Types belongs to the shared frontend-core types layer, not to the application-specific access-code client. Runtime behavior such as issuing codes, validating emails, checking expiry, updating memberships, and calculating statistics belongs to the consuming API or utility modules.

The source of truth for the nine interfaces is the [access-code-cohorts type definition](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/access-code-cohorts.ts). Changes to field names, optionality, status literals, or response semantics should be coordinated with the package version consumed by the frontend application.

## Summary

Access Code Cohorts Types provides a compact shared vocabulary for cohort launches and invitation-based enrollment. Its separation of persisted records, mutation inputs, validation results, consumption results, and aggregate statistics keeps API integration explicit and gives frontend features strongly typed boundaries without embedding runtime policy in the type definitions.

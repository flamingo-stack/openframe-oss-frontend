# Types Access Code Cohorts

The Types Access Code Cohorts module defines the shared TypeScript data contract for invitation-based cohort access. It models cohorts, generated access codes, waitlist membership, validation requests, and code-consumption results.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` package and is consumed at runtime by the OpenFrame frontend application. The definitions are type-only contracts: they do not perform validation, persistence, code generation, or network requests themselves.

**Source:** [access-code-cohorts.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/access-code-cohorts.ts)

## Purpose And Scope

Types Access Code Cohorts provides a common vocabulary for a cohort access lifecycle:

1. An operator creates or updates an access-code cohort.
2. Access codes associate waitlist entries with that cohort.
3. A user submits an email address and code for validation.
4. A valid code can be consumed.
5. The resulting membership progresses through `pending`, `invited`, or `registered` states.
6. Cohort statistics summarize capacity and code usage.

The module intentionally leaves implementation decisions to its callers. In particular, it does not define an API client, endpoint paths, date parsing rules, authorization behavior, or persistence strategy.

## Module Architecture

The module is a flat set of interfaces organized around three concerns: cohort administration, access-code and membership records, and validation or consumption exchange payloads.

```mermaid
flowchart TD
    CohortAdmin["Cohort Administration"] --> Cohort["AccessCodeCohort"]
    CohortAdmin --> Create["CreateAccessCodeCohort"]
    CohortAdmin --> Update["UpdateAccessCodeCohort"]
    Cohort --> Stats["CohortWithStats"]
    Cohort --> Code["AccessCode"]
    Code --> Membership["CohortMembership"]
    Validation["AccessCodeValidation"] --> ValidationResult["AccessCodeValidationResponse"]
    Code --> ValidationResult
    ValidationResult --> Consumption["AccessCodeConsumptionResponse"]
```

### Package Boundary

The source file belongs to the OpenFrame frontend core library rather than the application repository. The application receives these definitions through the pinned frontend-core dependency. Changes to field names, optionality, or literal status values therefore affect every consumer that imports the package.

Because the module contains interfaces only, it has no runtime initialization and no side effects. A consumer must supply the runtime behavior that creates, fetches, validates, or consumes the represented data.

## Core Data Model

### AccessCodeCohort

`AccessCodeCohort` is the persisted representation of a cohort.

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Stable cohort identifier. |
| `name` | `string` | Human-readable cohort name. |
| `description` | `string` or absent | Optional explanatory text. |
| `launch_date` | `string` | Cohort launch date or timestamp in the format selected by the service contract. |
| `capacity` | `number` or absent | Optional maximum capacity. The interface does not define whether this is a hard limit or a display target. |
| `created_at` | `string` | Creation date or timestamp. |
| `updated_at` | `string` | Last update date or timestamp. |

The type uses snake-case field names for compatibility with the underlying data contract. Consumers should preserve those names when serializing or mapping responses.

### CreateAccessCodeCohort

`CreateAccessCodeCohort` is the input shape for creating a cohort. It requires `name` and `launch_date`; `description` and `capacity` are optional. It does not include server-managed identity or audit fields.

### UpdateAccessCodeCohort

`UpdateAccessCodeCohort` is a partial update shape. Every field is optional, allowing callers to update one or more cohort attributes without resending the complete persisted record. The interface does not specify whether an omitted field is preserved, cleared, or rejected by a backend; that behavior belongs to the consuming service.

### AccessCode

`AccessCode` represents a code issued for a waitlist entry within a cohort.

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Stable access-code record identifier. |
| `cohort_id` | `string` | Identifier of the associated cohort. |
| `waitlist_entry_id` | `string` | Identifier of the associated waitlist entry. |
| `code` | `string` | Code presented for access. |
| `used_at` | `string`, `null`, or absent | Time at which the code was used, when usage has occurred. |
| `expires_at` | `string` or absent | Optional expiration date or timestamp. |
| `created_at` | `string` | Code creation date or timestamp. |

The distinction between an absent `used_at` value and an explicit `null` is part of the declared contract. Callers should avoid collapsing both states unless the API contract explicitly permits it.

### CohortMembership

`CohortMembership` links a cohort, waitlist entry, and access-code record. Its `status` is a closed set:

- `pending`: membership exists but has not reached the invitation state.
- `invited`: an invitation or access opportunity has been issued.
- `registered`: the member has completed registration.

These labels describe the available values only. The interface does not enforce transition order, and it does not define whether transitions are reversible.

## Validation And Consumption Contracts

### AccessCodeValidation

`AccessCodeValidation` is the request shape for checking a code. It contains:

- `email`, identifying the person or waitlist record being checked.
- `code`, identifying the access code being presented.

The interface does not include a cohort identifier, so a consumer must use the email and code pair as defined by the service that accepts the request.

### AccessCodeValidationResponse

`AccessCodeValidationResponse` reports whether a submitted code is valid.

| Field | Type | Meaning |
| --- | --- | --- |
| `valid` | `boolean` | Whether the submitted access data passed validation. |
| `message` | `string` or absent | Optional explanatory or user-facing message. |
| `cohort_name` | `string` or absent | Optional name of the cohort associated with the result. |

A missing `message` or `cohort_name` is valid according to the type. Consumers should provide suitable fallback presentation when those fields are absent.

### AccessCodeConsumptionResponse

`AccessCodeConsumptionResponse` reports the result of attempting to consume a code.

| Field | Type | Meaning |
| --- | --- | --- |
| `success` | `boolean` | Whether the consumption operation completed successfully. |
| `consumed` | `boolean` | Whether the code was consumed as a result of the operation. |
| `message` | `string` or absent | Optional explanatory or user-facing message. |
| `cohort_name` | `string` or absent | Optional name of the associated cohort. |

`success` and `consumed` are separate flags. A caller should inspect both rather than treating either one as a complete replacement for the other. For example, an operation can complete with a response that indicates the code was not consumed; the interface leaves the precise reason to `message` or the service contract.

## End-To-End Conceptual Flow

The interfaces support a two-stage access flow: validation first, followed by consumption. The type definitions do not require a particular UI or transport implementation.

```mermaid
sequenceDiagram
    participant Visitor as "Visitor"
    participant Client as "Frontend Client"
    participant Service as "Access Service"
    participant Records as "Cohort Records"
    Visitor->>Client: Submit email and code
    Client->>Service: AccessCodeValidation
    Service->>Records: Check cohort and code association
    Records-->>Service: Validation result
    Service-->>Client: AccessCodeValidationResponse
    Client-->>Visitor: Show validity and cohort information
    Visitor->>Client: Continue with access
    Client->>Service: Consume validated code
    Service->>Records: Mark code and membership state
    Records-->>Service: Consumption result
    Service-->>Client: AccessCodeConsumptionResponse
    Client-->>Visitor: Show success or explanation
```

## Cohort And Code Relationships

The declared identifiers establish the following relationships:

- One cohort can be referenced by many `AccessCode` records through `cohort_id`.
- Each `AccessCode` references one waitlist entry through `waitlist_entry_id`.
- A `CohortMembership` connects the same cohort and waitlist entry to an `access_code_id`.
- `CohortWithStats` extends the complete cohort record with aggregate counters.

```mermaid
erDiagram
    ACCESS_CODE_COHORT ||--o{ ACCESS_CODE : "cohort_id"
    ACCESS_CODE_COHORT ||--o{ COHORT_MEMBERSHIP : "cohort_id"
    ACCESS_CODE ||--o{ COHORT_MEMBERSHIP : "access_code_id"
    WAITLIST_ENTRY ||--o{ ACCESS_CODE : "waitlist_entry_id"
    WAITLIST_ENTRY ||--o{ COHORT_MEMBERSHIP : "waitlist_entry_id"
```

`WAITLIST_ENTRY` is shown as a conceptual external record because the module carries its identifier but does not define a waitlist-entry interface in this file.

## Statistics And Capacity

`CohortWithStats` extends `AccessCodeCohort` with three required counters:

| Field | Type | Meaning |
| --- | --- | --- |
| `member_count` | `number` | Number of members reported for the cohort. |
| `codes_generated` | `number` | Number of codes reported as generated. |
| `codes_used` | `number` | Number of codes reported as used. |

The type does not define the aggregation window, pagination behavior, or consistency guarantees for these counters. A caller displaying capacity information should treat `capacity`, `member_count`, and code counts as values supplied by the service rather than deriving new business rules from the interfaces alone.

## Lifecycle States

The membership status values provide a compact view of progression from an uncompleted invitation through registration. They are independent of the optional `used_at` value on `AccessCode`; code usage and membership status are related operational concepts but are represented by different fields and types.

```mermaid
stateDiagram-v2
    [*] --> pending
    pending --> invited
    invited --> registered
    pending --> registered
```

The diagram illustrates possible domain stages, not an enforced state machine. No transition function is implemented by this module.

## Consumer Guidance

### Serialization And Mapping

When mapping API responses into these interfaces:

- Preserve snake-case property names such as `launch_date` and `created_at`.
- Preserve explicit `null` for `used_at` when the source distinguishes it from an absent value.
- Keep `status` restricted to `pending`, `invited`, or `registered` at the type boundary.
- Treat optional response text and cohort names as genuinely optional.
- Keep date values as strings unless the consuming application has an explicit, consistent conversion policy.

### Validation Boundaries

The interfaces describe shapes, not runtime validation. Applications should validate untrusted data before treating it as one of these types, especially when data comes from network responses, browser storage, or URL parameters. Runtime checks should verify required identifiers, boolean fields, numeric counters, and the membership status union.

### Error And Empty States

The response types do not include a structured error object. Consumers should use their transport or service-layer error mechanism for failures and use the optional `message` field for operation-specific explanations returned in an otherwise valid response.

### Compatibility Considerations

This module is a shared library contract. When changing it:

1. Check all imports of the affected interface across the frontend application and other package consumers.
2. Consider whether adding a required field is a breaking change.
3. Preserve existing status literal values unless all consumers can migrate together.
4. Document any change in date representation or nullability.
5. Regenerate and test the pinned frontend-core package before relying on the change in an application build.

## Summary

Types Access Code Cohorts is the canonical type layer for cohort-based access-code workflows. It separates persisted cohort and code records from create and update inputs, models membership status explicitly, and provides small response contracts for validation and consumption. Its design is deliberately transport-neutral, allowing application-specific clients and UI flows to share the same stable data vocabulary without embedding runtime behavior in the core library.

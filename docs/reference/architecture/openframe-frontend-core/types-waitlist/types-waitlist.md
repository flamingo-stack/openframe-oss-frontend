# Types Waitlist

The Types Waitlist module defines the TypeScript contracts used to represent waitlist signups, submit new signup data, and interpret signup responses. It is supplied by the `@flamingo-stack/openframe-frontend-core` package and is consumed by this repository's web application.

The module is intentionally data-oriented: it contains interfaces rather than persistence, validation, network, or presentation logic. Its contracts cover the original contact information, acquisition tracking, platform association, HubSpot synchronization metadata, and optional access-code cohort enrichment.

## Module Scope

The Types Waitlist module exports three interfaces from `openframe-frontend-core/src/types/waitlist.ts`:

| Interface | Purpose | Typical Direction |
| --- | --- | --- |
| `CreateWaitlistEntry` | Describes the payload submitted by a signup form. | Application to API |
| `WaitlistEntry` | Describes a persisted or retrieved waitlist row, including server-enriched data. | API to application |
| `WaitlistResponse` | Wraps the success state, returned entry, and optional error message. | API to application |

The source file is maintained in the [OpenFrame OSS Library waitlist types](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/waitlist.ts).

## Architecture Overview

The frontend imports the contracts from the published frontend-core artifact. A signup surface produces a `CreateWaitlistEntry`, while an API boundary returns a `WaitlistResponse` containing a `WaitlistEntry` when the operation succeeds.

```mermaid
flowchart LR
    Form["Waitlist Signup Form"] -->|"CreateWaitlistEntry"| Boundary["Application API Boundary"]
    Boundary -->|"WaitlistResponse"| Consumer["Frontend Consumer"]
    Boundary -->|"WaitlistEntry"| Storage["Persisted Waitlist Data"]
    Storage --> Enrichment["Server Enrichment"]
    Enrichment --> Consumer
    Core["openframe-frontend-core Artifact"] --> Form
    Core --> Boundary
    Core --> Consumer
```

The diagram describes type ownership and data movement only. The module does not define the API route, database implementation, HubSpot client, or cohort-assignment workflow.

## Type Relationships

`WaitlistEntry` and `CreateWaitlistEntry` share the contact and signup fields. `WaitlistEntry` adds identity, timestamps, tracking information, integration metadata, and relationship data that are not part of the basic creation payload.

```mermaid
classDiagram
    class ContactFields {
        <<shared contract>>
        person fields
    }
    class CreateWaitlistEntry {
        email
        platform_id
        optional signup context
        optional attribution fields
        optional rdt_cid
    }
    class WaitlistEntry {
        id
        email
        platform_id
        timestamps
        optional integration data
        optional platform relation
        optional cohort data
    }
    class WaitlistResponse {
        success
        optional data
        optional error
    }
    ContactFields <|-- CreateWaitlistEntry
    ContactFields <|-- WaitlistEntry
    WaitlistResponse o-- WaitlistEntry
```

`ContactFields` is the shared person-field contract imported from the library's contact-field utilities. The waitlist module relies on that contract so person attributes use the same names as other records that represent a contact.

## Core Interfaces

### Create Waitlist Entry

`CreateWaitlistEntry` is the input contract for a new signup. It extends `ContactFields`, requires `email` and `platform_id`, and permits optional context supplied by the signup experience.

#### Required Fields

| Field | Type | Meaning |
| --- | --- | --- |
| `email` | `string` | Email address for the prospective user. |
| `platform_id` | `string` | Identifier for the platform associated with the signup. |

#### Optional Identity And Signup Context

| Field | Type | Meaning |
| --- | --- | --- |
| `user_id` | `string \| null` | Existing user identifier, when the signup can be associated with an account. |
| `referral_source` | `string` | Human-readable or application-defined referral source. |
| `help_category` | `string` | Category describing the signup request or help needed. |
| `message` | `string` | Free-form message supplied by the person signing up. |
| `rdt_cid` | `string` | Optional advertising or campaign click identifier. |

The inherited `ContactFields` members are part of the payload contract even though they are declared in another library module. Consumers should use the shared field names rather than defining a parallel contact shape.

#### Tracking Fields

The creation payload can carry request and campaign attribution data:

- `ip_address`
- `user_agent`
- `referrer_url`
- `utm_source`
- `utm_medium`
- `utm_campaign`
- `utm_content`
- `utm_term`

These fields are optional because they depend on browser context, consent, campaign links, and server-side request handling. Their presence in the interface does not imply that every caller should collect or expose them directly.

### Waitlist Entry

`WaitlistEntry` represents a waitlist row after creation or retrieval. It includes all creation-oriented fields plus server-owned identity and enrichment fields.

#### Record Identity And Timestamps

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Waitlist record identifier. |
| `created_at` | `string` | Record creation timestamp. |
| `updated_at` | `string` | Most recent record update timestamp. |
| `user_id` | `string \| null \| undefined` | Optional relationship to an existing user. |

The timestamp fields are strings because the interface leaves date parsing and display formatting to the consuming application.

#### Platform Relationship

`platforms` is an optional joined object containing:

- `id: string`
- `name: string`
- `display_name: string`

The relation is optional because a response may contain only the platform identifier, may omit joins for performance, or may be assembled from a source that does not include relationship data.

#### HubSpot Synchronization Metadata

The following optional fields describe CRM synchronization and server-side enrichment:

| Field | Type | Meaning |
| --- | --- | --- |
| `hubspot_contact_id` | `string \| null` | HubSpot contact identifier, when available. |
| `hubspot_company_id` | `string \| null` | HubSpot company identifier, when available. |
| `hubspot_sync_status` | `'success' \| 'error' \| 'missing' \| null` | Latest modeled synchronization state. |
| `hubspot_contact_url` | `string \| null` | Link to the associated HubSpot contact, when available. |
| `hubspot_name` | `string \| null` | Name enriched from HubSpot. |
| `hubspot_company` | `string \| null` | Company name enriched from HubSpot. |
| `hubspot_company_logo_url` | `string \| null` | Company logo URL enriched from HubSpot. |

The union on `hubspot_sync_status` is deliberately closed. Consumers should handle the three declared states and the absence or `null` case rather than assuming arbitrary status strings.

#### Cohort Membership Relationship

`cohort_memberships` is an optional array of membership records. The source contract documents a business rule that the array is limited to one membership even though the relation is represented as an array.

Each membership can contain:

- `id: string`
- `status: string`
- `created_at: string`
- An optional `access_code_cohorts` object with `id`, `name`, `launch_date`, and `status`
- An optional `access_codes` object with `code` and nullable `used_at`

The nested objects are optional because relationship joins may be partial. Consumers should check each nested relation before reading its fields.

#### Enriched Cohort Summary

`cohort` is an optional nullable summary derived server-side from cohort membership data. When present, it includes:

- `cohort_id`
- `cohort_name`
- `cohort_status`
- `cohort_launch_date`
- `access_code`
- `access_code_used: boolean`
- `membership_status`
- `membership_created_at`

The distinction between `cohort_memberships` and `cohort` is important: the former preserves joined membership-shaped data, while the latter provides a flattened representation for consumers that need a concise cohort view.

### Waitlist Response

`WaitlistResponse` is a lightweight operation envelope:

| Field | Type | Meaning |
| --- | --- | --- |
| `success` | `boolean` | Indicates whether the operation succeeded. |
| `data` | `WaitlistEntry \| undefined` | Returned waitlist entry when available. |
| `error` | `string \| undefined` | Error description when available. |

The type permits `data` and `error` to be absent independently of the boolean flag. Application code should therefore branch on `success` and defensively check the field it intends to display or consume.

## Signup Data Flow

A typical consumer constructs the input shape, sends it through its own API integration, and interprets the response envelope. The waitlist module supplies the compile-time contracts; it does not perform the request.

```mermaid
sequenceDiagram
    participant Visitor as "Visitor"
    participant Form as "Signup Form"
    participant API as "Application API"
    participant CRM as "CRM Enrichment"
    Visitor->>Form: Enter contact and signup details
    Form->>API: Submit CreateWaitlistEntry
    API-->>Form: Return WaitlistResponse
    API->>CRM: Synchronize contact when configured
    CRM-->>API: Provide optional enrichment metadata
    API-->>Form: Expose enriched WaitlistEntry when available
```

The CRM step is represented as a conceptual integration boundary because the type contract models HubSpot metadata but does not implement synchronization.

## Optionality And Nullability

The interfaces use both optional properties and nullable values, and the distinction is meaningful:

- An optional property may be omitted because a producer did not provide it or a query did not select it.
- A nullable property may be present with `null` to explicitly represent “no value,” especially for relationships and synchronization identifiers.
- Nested joined objects are optional, so consumers should not assume relationship data is loaded.
- `WaitlistResponse.data` and `WaitlistResponse.error` are optional and should be checked before use.

A robust consumer treats retrieved records as partially enriched rather than assuming that every response contains platform, HubSpot, or cohort joins.

## Integration Boundaries

The Types Waitlist module sits between several concerns without owning them:

| Boundary | Contract Contribution | Responsibility Outside This Module |
| --- | --- | --- |
| Contact capture | `ContactFields` and signup fields | Form controls, validation, and consent handling |
| Application API | `CreateWaitlistEntry` and `WaitlistResponse` | Route selection, serialization, authentication, and error transport |
| Persistence | `WaitlistEntry` identity and timestamps | Database schema and row mapping |
| Platform catalog | `platform_id` and `platforms` | Platform lookup and join behavior |
| HubSpot | HubSpot metadata fields | Synchronization, retries, and CRM API access |
| Access-code cohorts | Membership and flattened cohort fields | Assignment rules and access-code lifecycle |

No API routes or configuration keys are defined by the supplied source file, so this documentation does not prescribe a route or runtime configuration.

## Consumer Guidance

- Import the interfaces from the published frontend-core package rather than duplicating the shapes locally.
- Use `CreateWaitlistEntry` for input payloads and `WaitlistEntry` for retrieved records; do not use the persisted record type as a substitute for the creation contract.
- Preserve the optional and nullable distinctions when mapping API responses.
- Treat `platforms`, `cohort_memberships`, and `cohort` as enrichment that may not be present.
- Handle every declared `hubspot_sync_status` value, including `null` and omission.
- Keep timestamps as strings at the boundary unless the consuming feature explicitly requires date parsing.
- Avoid exposing tracking fields to users unless the surrounding product requirements and privacy controls allow it.

## Package And Version Context

This repository consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library through the pinned package-preview reference recorded in the repository ecosystem metadata. The waitlist definitions are therefore library-owned contracts assembled into this application's runtime dependency graph.

The module does not publish a separate waitlist package, define a database model, or expose an independent delivery artifact.
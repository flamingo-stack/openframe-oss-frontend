# Waitlist Types

The Waitlist Types module defines the TypeScript contracts used to collect, transport, enrich, and return waitlist signups. It is supplied by the OpenFrame Frontend Core library and consumed by this repository's web application through the pinned `@flamingo-stack/openframe-frontend-core` package.

The module is a type-only boundary: it declares the shape of a signup request, a persisted and enriched waitlist row, and the success or failure envelope returned by an API operation. It does not perform validation, persistence, HubSpot synchronization, cohort assignment, or platform lookup itself.

## Source And Ownership

The definitions are implemented in [`waitlist.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/waitlist.ts) in the OpenFrame OSS Library. In this repository, the module is consumed from the `@flamingo-stack/openframe-frontend-core` artifact at the pinned package reference recorded in the repository ecosystem metadata.

```mermaid
flowchart LR
    WebApp["OpenFrame web application"] -->|"imports types"| FrontendCore["OpenFrame Frontend Core"]
    FrontendCore --> WaitlistTypes["Waitlist Types"]
    WaitlistTypes --> Signup["CreateWaitlistEntry"]
    WaitlistTypes --> Entry["WaitlistEntry"]
    WaitlistTypes --> Response["WaitlistResponse"]
    Backend["Waitlist API"] -->|"returns data"| Response
```

## Module Responsibilities

The Waitlist Types module provides three contracts:

- **`CreateWaitlistEntry`** describes the input submitted by a waitlist signup form, including contact, attribution, tracking, and platform fields.
- **`WaitlistEntry`** describes a persisted waitlist row plus optional server-enriched relationship and integration data.
- **`WaitlistResponse`** standardizes the top-level success flag and optional result or error message.

The three contracts deliberately separate write input from read output. A caller can submit attribution and tracking data without needing database identifiers, timestamps, joined platform data, HubSpot metadata, or cohort information.

## Type Relationships

```mermaid
classDiagram
    class ContactFields {
        <<shared contract>>
        person contact fields
    }
    class CreateWaitlistEntry {
        email: string
        user_id: string | null
        platform_id: string
        referral_source: string
        help_category: string
        message: string
        tracking fields
        rdt_cid: string
    }
    class WaitlistEntry {
        id: string
        email: string
        platform_id: string
        timestamps
        integration metadata
        platform relationship
        cohort relationship
    }
    class WaitlistResponse {
        success: boolean
        data: WaitlistEntry
        error: string
    }
    ContactFields <|-- CreateWaitlistEntry
    ContactFields <|-- WaitlistEntry
    WaitlistResponse --> WaitlistEntry
```

`CreateWaitlistEntry` and `WaitlistEntry` both extend the shared `ContactFields` contract. The source file documents that this contract supplies the common person-field names used by tables that hold contact information. The exact members of `ContactFields` are maintained in the library's contact-fields utility and are intentionally not duplicated here.

## `CreateWaitlistEntry`

`CreateWaitlistEntry` is the client-to-service contract for a new signup. It contains the following groups of fields.

| Field | Type | Required | Purpose |
|---|---|---:|---|
| `email` | `string` | Yes | Email address for the signup. |
| `user_id` | `string \| null` | No | Optional association with an existing authenticated user. |
| `platform_id` | `string` | Yes | Platform associated with the signup. |
| `referral_source` | `string` | No | Human-readable referral or acquisition source. |
| `help_category` | `string` | No | Category describing the help or product interest. |
| `message` | `string` | No | Free-form context supplied by the person signing up. |
| `ip_address` | `string` | No | Request-origin tracking value. |
| `user_agent` | `string` | No | Client user-agent tracking value. |
| `referrer_url` | `string` | No | Referring page or URL. |
| `utm_source` | `string` | No | Campaign source attribution. |
| `utm_medium` | `string` | No | Campaign medium attribution. |
| `utm_campaign` | `string` | No | Campaign name attribution. |
| `utm_content` | `string` | No | Campaign content attribution. |
| `utm_term` | `string` | No | Campaign term attribution. |
| `rdt_cid` | `string` | No | Optional Reddit conversion identifier. |

The optional fields are not nullable unless their type explicitly includes `null`. This distinction lets consumers represent either an omitted field or an explicitly absent `user_id`.

## `WaitlistEntry`

`WaitlistEntry` represents the broader read model. It includes the signup data and adds persistence, integration, and relationship information.

### Identity And Persistence

| Field | Type | Description |
|---|---|---|
| `id` | `string` | Identifier of the waitlist row. |
| `email` | `string` | Signup email address. |
| `user_id` | `string \| null` | Optional linked user identifier. |
| `platform_id` | `string` | Identifier of the associated platform. |
| `created_at` | `string` | Creation timestamp represented as a string. |
| `updated_at` | `string` | Last-update timestamp represented as a string. |

The source contract does not constrain timestamp serialization beyond `string`; parsing and display conventions belong to the consuming application or service.

### Signup And Attribution Data

`WaitlistEntry` preserves the optional signup context from the create contract: `referral_source`, `help_category`, and `message`. It also carries the tracking fields `ip_address`, `user_agent`, `referrer_url`, `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, and `utm_term`.

### HubSpot Integration Metadata

The following optional fields describe synchronization with HubSpot:

- `hubspot_contact_id` and `hubspot_company_id` identify the remote records when available.
- `hubspot_sync_status` is one of `success`, `error`, `missing`, or `null`.
- `hubspot_contact_url` can link to the remote contact record.

These fields may be undefined before enrichment and nullable when the service explicitly represents the absence of a remote value.

### HubSpot Enriched Data

The server may populate `hubspot_name`, `hubspot_company`, and `hubspot_company_logo_url` from HubSpot data. These values are optional and nullable because enrichment may not have happened, may not have found a value, or may have failed.

### Platform Relationship

The optional `platforms` object is a joined representation of the platform identified by `platform_id`:

| Field | Type | Description |
|---|---|---|
| `platforms.id` | `string` | Platform identifier. |
| `platforms.name` | `string` | Internal or canonical platform name. |
| `platforms.display_name` | `string` | User-facing platform name. |

The relationship is optional because a response may contain only the foreign key or may be assembled without the join.

### Cohort Membership Relationship

`cohort_memberships` is an optional array containing membership details. Although the type is an array, the source comment states that business rules limit the result to one membership. Consumers should therefore treat it as a collection at the type boundary while not assuming that multiple memberships are normally returned.

Each membership can contain:

- `id`, `status`, and `created_at` for the membership itself.
- An optional `access_code_cohorts` object with `id`, `name`, `launch_date`, and `status`.
- An optional `access_codes` object with `code` and nullable `used_at`.

The flattened `cohort` object is a server-enriched alternative containing `cohort_id`, `cohort_name`, `cohort_status`, `cohort_launch_date`, `access_code`, `access_code_used`, `membership_status`, and `membership_created_at`. It is explicitly nullable and optional, so callers should guard it before rendering cohort details.

## `WaitlistResponse`

`WaitlistResponse` is a lightweight operation envelope:

| Field | Type | Meaning |
|---|---|---|
| `success` | `boolean` | Indicates whether the operation succeeded. |
| `data` | `WaitlistEntry` | Optional successful result. |
| `error` | `string` | Optional error description. |

The type does not enforce a discriminated union. Therefore, consumers should use `success` as the primary branch condition and defensively handle missing `data` or `error` values rather than assuming that the optional fields are always present in one particular combination.

## Signup Data Flow

```mermaid
flowchart TD
    Form["Waitlist signup form"] --> Input["CreateWaitlistEntry"]
    Input --> Service["Signup service or API client"]
    Service --> Store["Persist waitlist row"]
    Store --> Enrich["Server enrichment"]
    Enrich --> Platform["Platform relationship"]
    Enrich --> HubSpot["HubSpot metadata and fields"]
    Enrich --> Cohort["Cohort membership data"]
    Platform --> Entry["WaitlistEntry"]
    HubSpot --> Entry
    Cohort --> Entry
    Entry --> Envelope["WaitlistResponse"]
    Service -->|"failure"| Error["error string"]
    Error --> Envelope
```

The module models the boundaries in this flow but does not implement any arrow in it. In particular, the presence of HubSpot or cohort fields documents the shape of enriched responses; it does not imply that this frontend performs those integrations.

## Nullability And Optionality

The contracts use both optional properties and nullable values:

- An optional property such as `hubspot_contact_id?` may be absent from an object.
- A nullable property such as `hubspot_contact_id?: string | null` may be present with the value `null`.
- `cohort` can be absent or explicitly `null`.
- `cohort_memberships` can be absent; when present, it is an array.
- `used_at` is always part of an available `access_codes` object but can be `null` when the code has not been used.

This is significant for API adapters, serializers, and UI components. Optional chaining and explicit empty-state handling are appropriate when reading enrichment and relationship data.

## Consumer Guidance

When creating a signup:

1. Build only the fields required by the form and available attribution context.
2. Supply `platform_id` and `email` because they are required by the contract.
3. Preserve `null` for an explicitly absent `user_id` when that distinction matters to the API.
4. Treat tracking values as optional input and avoid manufacturing values that were not observed.

When rendering or processing a returned entry:

1. Use `id`, `created_at`, and `updated_at` as persisted-row metadata.
2. Check `hubspot_sync_status` before presenting integration results.
3. Guard `platforms`, `cohort_memberships`, and `cohort` because relationship data is not guaranteed to be included.
4. Prefer the flattened `cohort` object when the response contract supplies it, while retaining support for the nested membership representation.
5. Branch on `success` before using `data`, and expose `error` only when it is available.

## Scope And Non-Responsibilities

The Waitlist Types module does not define:

- Email, URL, or campaign-value validation rules.
- Authentication or authorization behavior.
- Database schemas or migration logic.
- API endpoints, HTTP methods, or retry behavior.
- HubSpot API calls or synchronization state transitions.
- Access-code generation or cohort assignment rules.
- Timestamp parsing, timezone conversion, or display formatting.

Those concerns belong to the services and application layers that consume these contracts. Keeping them outside the type definitions allows the same shapes to be shared by forms, API clients, server adapters, and administrative views without coupling the module to a particular runtime.

## Summary

Waitlist Types is the shared contract layer for waitlist signup and read operations. `CreateWaitlistEntry` captures the write-side payload, `WaitlistEntry` captures the persisted and optionally enriched read-side model, and `WaitlistResponse` wraps operation results. The design supports a staged lifecycle: minimal signup input first, followed by optional platform, HubSpot, and cohort enrichment on returned entries.

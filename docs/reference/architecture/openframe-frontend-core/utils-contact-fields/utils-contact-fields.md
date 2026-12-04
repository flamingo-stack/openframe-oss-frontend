# Utils Contact Fields

The Utils Contact Fields module is a pure TypeScript contract and transformation utility supplied by the `@flamingo-stack/openframe-frontend-core` library. It gives OpenFrame applications one vocabulary for contact and company data, consistent labels for user interfaces, shared email-verification metadata, and the only supported conversion boundary between OpenFrame contact fields and HubSpot contact properties.

The module is consumed at runtime by the frontend application through the library artifact. Its source is maintained in the [OpenFrame OSS Library contact-fields implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/contact-fields.ts).

## Purpose and Scope

Utils Contact Fields standardizes three related concerns:

- **Field contracts:** Typed lists define the contact and company fields used across forms, tables, enrichment, and persistence.
- **Presentation metadata:** Label maps and email-status labels keep user-facing wording consistent.
- **Integration translation:** `contactToHubspot` and `hubspotToContact` isolate HubSpot naming from the rest of the application.

The module contains no React code, server imports, network calls, or persistence. It is therefore suitable for browser dashboards, server writers, scripts, and shared row types. The supplied implementation also exposes its own library export subpath, `./utils/contact-fields`.

## Architectural Position

OpenFrame OSS Frontend consumes the module from the OpenFrame OSS Library rather than defining a local copy. The utility sits below product features and data-access code: callers supply typed field objects, and the module returns field lists, labels, or normalized integration payloads.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend"] -->|"npm dependency"| Core["OpenFrame Frontend Core"]
    Core --> Fields["Utils Contact Fields"]
    Fields --> Contract["Contact and Company Contracts"]
    Fields --> Labels["Labels and Email Status"]
    Fields --> Mapping["HubSpot Mapping"]
    Mapping --> HubSpot["HubSpot Contact Properties"]
    Contract --> Consumers["Forms, Tables, Enrichment, and Scripts"]
```

The module is part of the frontend-core artifact consumed at the pinned prerelease URL recorded for this repository:

```text
@flamingo-stack/openframe-frontend-core@0.0.977
```

## Core Data Contracts

### Contact Fields

`CONTACT_FIELDS` is the canonical ordered list of person fields. The contact identity field, `email`, is intentionally excluded because it is treated as the identity column by enriched tables.

| Field | Meaning | User-facing label |
| --- | --- | --- |
| `full_name` | Person's complete name | Full name |
| `job_title` | Person's role or title | Job title |
| `company` | Associated company | Company |
| `company_size` | Company size value | Company size |
| `website` | Website associated with the contact | Website |
| `linkedin_url` | LinkedIn profile URL | LinkedIn |
| `phone` | Primary phone number | Phone |
| `country` | Contact country | Country |
| `mobile` | Mobile phone number | Mobile phone |
| `personal_email` | Personal email address | Personal email |
| `city` | Contact city | City |
| `zip` | Postal or ZIP code | ZIP code |

`ContactFields` is a partial record over this list. Each field may be absent or contain a string or `null`, which allows callers to represent incomplete enrichment and explicitly empty values without weakening the field vocabulary.

### Company Fields

`COMPANY_FIELDS` defines the canonical company record shape:

| Field | Meaning | User-facing label |
| --- | --- | --- |
| `name` | Company name | Name |
| `website` | Company website | Website |
| `company_size` | Company size value | Company size |
| `naics_code` | North American Industry Classification System code | NAICS code |
| `city` | Company city | City |
| `state` | Company state or region | State |
| `country` | Company country | Country |
| `shared_inbox` | Shared company inbox address | Shared inbox |
| `shared_inbox_source` | Page or source where the inbox was shown | Where the shared inbox is shown |

`CompanyFields` is the corresponding partial record type. `COMPANY_EDITABLE_FIELDS` is derived from `COMPANY_FIELDS` and excludes `shared_inbox_source`, because that value describes provenance rather than an editable or researched company attribute.

### Field Provenance and Email Verification

The shared contract also names metadata columns used by enriched tables:

- `FIELD_SOURCES_COLUMN` is `field_sources`, recording who or what set each contact field.
- `EMAIL_CHECK_COLUMNS` contains `email_status`, `email_method`, `email_free`, and `email_checked_at`.
- `EMAIL_STATUSES` defines the allowed verification outcomes: `verified`, `catch_all`, `unknown`, `invalid`, `disposable`, and `not_found`.
- `EMAIL_METHODS` defines how an address was obtained: `published` or `pattern`.
- `EMAIL_STATUS_LABELS` converts statuses into explanations suitable for people, such as “Verified”, “Domain accepts any address”, or “No address found”.

The field and email metadata are intended to remain aligned with the database checks and the contact-enrichment pipeline. Consumers should use these constants instead of recreating field names or status strings.

## Public Components

| Component | Role |
| --- | --- |
| `CONTACT_FIELDS` | Ordered canonical contact-field names |
| `CONTACT_FIELD_LABELS` | Display labels indexed by contact field |
| `COMPANY_FIELDS` | Ordered canonical company-field names |
| `COMPANY_EDITABLE_FIELDS` | Company fields that may be edited or researched |
| `COMPANY_FIELD_LABELS` | Display labels indexed by company field |
| `FIELD_SOURCES_COLUMN` | Shared provenance-column name |
| `EMAIL_CHECK_COLUMNS` | Shared email-verification column names |
| `EMAIL_STATUSES` | Allowed email-verification status values |
| `EMAIL_METHODS` | Allowed email-discovery method values |
| `EMAIL_STATUS_LABELS` | Display labels indexed by email status |
| `HUBSPOT_CONTACT_PROPERTY_OF` | Mapping from OpenFrame field names to HubSpot property names |
| `splitName` | Converts a full name to HubSpot-style first and last names |
| `contactToHubspot` | Converts OpenFrame contact fields into HubSpot properties |
| `hubspotToContact` | Converts HubSpot properties into OpenFrame contact fields |

## Name Normalization

### `splitName`

`splitName(full)` produces an object containing optional `firstname` and `lastname` properties. Its normalization rules are deliberately conservative:

1. A missing or empty input produces an object with neither property.
2. Text after the first comma is discarded. This removes credentials and suffixes such as `CPA`.
3. Parenthesized or quoted nicknames are removed.
4. The first remaining word becomes `firstname`.
5. Remaining words become `lastname`, except standalone middle initials such as `W` or `W.`. The final remaining word is retained as the last name.

For example, `Douglas W. Morrill` becomes `Douglas` and `Morrill`, while `Jane Doe, CPA` becomes `Jane` and `Doe`.

```typescript
const result = splitName('Lawrence (Pat) Pulliam')
// { firstname: 'Lawrence', lastname: 'Pulliam' }
```

The function does not attempt locale-specific name parsing. It implements the contract required by HubSpot's two-name model, where middle names are not represented separately.

## HubSpot Integration

### Property Mapping

`HUBSPOT_CONTACT_PROPERTY_OF` maps every contact field that has a direct HubSpot property, plus `email`:

| OpenFrame field | HubSpot property |
| --- | --- |
| `email` | `email` |
| `job_title` | `jobtitle` |
| `linkedin_url` | `hs_linkedin_url` |
| `company` | `company` |
| `company_size` | `company_size` |
| `website` | `website` |
| `phone` | `phone` |
| `country` | `country` |
| `mobile` | `mobilephone` |
| `personal_email` | `personal_email` |
| `city` | `city` |
| `zip` | `zip` |

`full_name` is intentionally absent from this map. It is represented by HubSpot's separate `firstname` and `lastname` properties after `splitName` has normalized the value.

### `contactToHubspot`

`contactToHubspot(fields)` creates a `Record<string, string>` suitable for a HubSpot contact-property payload.

The conversion flow is:

```mermaid
flowchart TD
    Start["OpenFrame ContactFields"] --> Name["Split full_name"]
    Name --> First["Write firstname when present"]
    Name --> Last["Write lastname when present"]
    Start --> Entries["Iterate mapped fields"]
    Entries --> Values["Ignore email identity and empty values"]
    Values --> Properties["Write HubSpot property names"]
    First --> Payload["HubSpot property record"]
    Last --> Payload
    Properties --> Payload
```

Important behavior:

- `full_name` is split into `firstname` and `lastname`.
- The `email` entry in the mapping is skipped by this function because the input type does not include email as a contact field.
- Only truthy field values are emitted, so absent, empty, and null-like values do not produce properties.
- OpenFrame names are translated to HubSpot names in this function and nowhere else in the module.

### `hubspotToContact`

`hubspotToContact(properties)` performs the reverse conversion. It accepts a general property record because HubSpot responses are not assumed to be fully typed at the boundary.

The function trims non-empty string values, combines `firstname` and `lastname` into `full_name`, ignores the mapped `email` property, and returns only fields with usable string values. Non-string values and blank strings are omitted.

```mermaid
sequenceDiagram
    participant Caller as "Caller"
    participant Adapter as "hubspotToContact"
    participant Record as "HubSpot Properties"
    Caller->>Adapter: "Pass property record"
    Adapter->>Record: "Read firstname and lastname"
    Adapter->>Adapter: "Trim non-empty mapped values"
    Adapter-->>Caller: "Return ContactFields"
```

This boundary prevents HubSpot-specific names such as `jobtitle`, `mobilephone`, and `hs_linkedin_url` from leaking into application-level forms, tables, and enrichment records.

## End-to-End Data Flow

```mermaid
flowchart LR
    Input["Form or Enrichment Input"] --> Contact["ContactFields"]
    Contact --> Labels["Field Labels for UI"]
    Contact --> Source["Field Sources and Email Metadata"]
    Contact --> Export["contactToHubspot"]
    Export --> HubSpot["HubSpot Contact Update"]
    HubSpot --> Import["hubspotToContact"]
    Import --> Contact
    Contact --> Tables["Shared Contact Tables"]
```

The module is a pure transformation layer in this flow. It does not decide when to enrich a contact, perform email verification, submit a network request, or persist a company. Those responsibilities remain with the callers and the services that consume this contract.

## Usage Guidance

Use the module when:

- rendering contact or company fields in a form, table, modal, or detail view;
- constructing enriched-table projections;
- displaying email-verification results;
- creating or interpreting HubSpot contact payloads;
- deriving editable company fields; or
- sharing field types between browser, server, and script code.

Prefer the exported constants and functions over local string literals. In particular, do not duplicate HubSpot property mappings or independently parse full names, because doing so can create near-duplicate fields and inconsistent handling of middle initials, credentials, or blank values.

When adding a field, update the canonical list, its type-derived usage, its label map, the integration mapping where applicable, and the corresponding schema checks together. A field that is added only to a label map or only to a HubSpot payload is not part of the complete contract.

## Error and Edge-Case Behavior

The module does not throw for ordinary incomplete contact data:

- `splitName` tolerates `null`, `undefined`, empty strings, extra whitespace, commas, quoted text, and parenthesized text.
- `contactToHubspot` omits values that are absent or falsy rather than emitting blank properties.
- `hubspotToContact` ignores non-string and whitespace-only values.
- Neither conversion function validates email syntax, phone formatting, URL validity, or HubSpot API responses.

Validation and transport errors must therefore be handled by the calling form, API client, or integration service.

## Testing Considerations

Tests for callers should cover the contract boundaries rather than implementation details inside unrelated features:

- Verify that all expected contact and company fields are rendered with the exported labels.
- Verify that `COMPANY_EDITABLE_FIELDS` excludes `shared_inbox_source`.
- Verify full-name parsing for a simple name, middle initials, credentials, suffix-like comma text, nicknames, and missing input.
- Verify that empty and non-string HubSpot values are omitted on import.
- Verify round-trip behavior for mapped fields, recognizing that `full_name` is normalized into first and last names and that email is intentionally not part of `ContactFields`.
- Verify that email status values use the shared labels and that unknown statuses are not silently invented.

## Ownership and Dependency Notes

This repository consumes Utils Contact Fields from the `openframe-oss-lib` repository through the `@flamingo-stack/openframe-frontend-core` package. Changes to the contract should be coordinated with every producer and consumer of enriched contact and company records, including schema checks, server writers, scripts, row types, and HubSpot integration code.

The implementation source is versioned in the external library, so this document describes the library component as used by OpenFrame OSS Frontend rather than claiming that the source file is local to this repository.

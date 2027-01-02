# Contact Fields

The Contact Fields module is a pure TypeScript contract and conversion utility from the OpenFrame frontend core library. It standardizes person and company field names across forms, tables, enrichment workflows, server writers, and scripts, then provides the boundary conversion required when exchanging contact data with HubSpot.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` dependency consumed by OpenFrame OSS Frontend. The source of truth is [`contact-fields.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/contact-fields.ts) in the OpenFrame OSS Library.

## Purpose And Scope

Contact Fields establishes one vocabulary for two related records:

- **Contacts** use the names in `CONTACT_FIELDS`. The `email` value is an identity column and is intentionally handled separately from that list.
- **Companies** use the names in `COMPANY_FIELDS`.
- **Labels** provide consistent human-readable text for forms, tables, and modals.
- **Email metadata** describes verification status and discovery method.
- **HubSpot adapters** translate between the hub's field names and HubSpot property names at one explicit integration boundary.

The module has no React, server, or database imports. This keeps the contract usable by browser dashboards, server-side writers, scripts, and library row types without coupling those consumers to a runtime framework.

## Architecture Overview

```mermaid
flowchart LR
    Consumer["Dashboard, server writer, or script"] --> Contract["Contact Fields Contract"]
    Contract --> ContactSchema["Contact Field Names and Labels"]
    Contract --> CompanySchema["Company Field Names and Labels"]
    Contract --> EmailSchema["Email Verification Metadata"]
    Contract --> HubspotAdapter["HubSpot Conversion Boundary"]
    HubspotAdapter --> Hubspot["HubSpot Contact Properties"]
    Contract --> Enrichment["Contact Enrichment and Shared Data Tables"]
```

The module is a shared vocabulary rather than a persistence layer. It declares names and transformations; callers remain responsible for fetching, storing, validating, and submitting values.

## Module Responsibilities

### Standardize Contact Fields

`CONTACT_FIELDS` is the canonical ordered list of person fields:

| Field | Display Label | Purpose |
| --- | --- | --- |
| `full_name` | Full name | The person's complete name in the hub format |
| `job_title` | Job title | The person's role |
| `company` | Company | The associated company name |
| `company_size` | Company size | A size classification or value |
| `website` | Website | A company or person website |
| `linkedin_url` | LinkedIn | A LinkedIn profile URL |
| `phone` | Phone | A primary phone number |
| `country` | Country | The person's country |
| `mobile` | Mobile phone | A mobile phone number |
| `personal_email` | Personal email | A non-work email address |
| `city` | City | The person's city |
| `zip` | ZIP code | The person's postal code |

The corresponding `ContactField` type is the union of these string literals. `ContactFields` is a partial record, so a contact may contain any subset of fields and each present value may be a string or `null`.

The contract deliberately does not include `email` in `CONTACT_FIELDS`. The source describes email as every table's identity column, while the remaining fields represent enrichable contact attributes.

### Standardize Company Fields

`COMPANY_FIELDS` defines the company-side vocabulary:

| Field | Display Label | Editable Or Researched | Notes |
| --- | --- | --- | --- |
| `name` | Name | Yes | Company name |
| `website` | Website | Yes | Company website |
| `company_size` | Company size | Yes | Company size value |
| `naics_code` | NAICS code | Yes | Industry classification |
| `city` | City | Yes | Company city |
| `state` | State | Yes | Company state or region |
| `country` | Country | Yes | Company country |
| `shared_inbox` | Shared inbox | Yes | Shared company email address |
| `shared_inbox_source` | Where the shared inbox is shown | No | Provenance page or source for the inbox |

`CompanyField` is the union of the company field names, and `CompanyFields` is a partial record whose values are strings or `null`.

`COMPANY_EDITABLE_FIELDS` is derived from `COMPANY_FIELDS` by excluding `shared_inbox_source`. This makes the provenance field visible and representable without treating it as a user-editable or enrichment-researched value.

### Provide Stable Display Labels

`CONTACT_FIELD_LABELS` and `COMPANY_FIELD_LABELS` map machine-readable field names to the labels shown to people. Keeping labels beside the field contracts prevents separate forms and tables from inventing slightly different wording for the same field.

## Email Verification Contract

The module exports the shared email metadata vocabulary used by enriched tables:

- `EMAIL_CHECK_COLUMNS` lists `email_status`, `email_method`, `email_free`, and `email_checked_at`.
- `EMAIL_STATUSES` defines `verified`, `catch_all`, `unknown`, `invalid`, `disposable`, and `not_found`.
- `EmailStatus` is the union of those status values.
- `EMAIL_METHODS` defines `published` and `pattern`.
- `EmailMethod` is the union of those method values.
- `EMAIL_STATUS_LABELS` converts each status to user-facing text.

The labels communicate delivery confidence without requiring a caller to interpret the raw status:

| Status | Label | Meaning In The UI |
| --- | --- | --- |
| `verified` | Verified | The address was verified |
| `catch_all` | Domain accepts any address | The domain accepts arbitrary addresses |
| `unknown` | Server did not answer | Verification could not obtain a response |
| `invalid` | Does not exist | The address does not exist |
| `disposable` | Disposable | The address uses a disposable mailbox |
| `not_found` | No address found | No address was discovered |

The source also distinguishes how an address was obtained: `published` means a page published it, while `pattern` means it was generated from a domain pattern and then verified. The module declares these values but does not itself perform verification.

## HubSpot Integration Boundary

### Property Mapping

`HUBSPOT_CONTACT_PROPERTY_OF` is the single mapping from hub field names to HubSpot property names. It includes the identity property `email` and all contact fields except `full_name`:

| Hub Field | HubSpot Property |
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

`full_name` is not a direct HubSpot property. HubSpot stores it as `firstname` and `lastname`, which are produced by `splitName`.

### Converting Hub Fields To HubSpot

`contactToHubspot(fields)` returns a `Record<string, string>` suitable for a HubSpot property payload.

```typescript
const properties = contactToHubspot({
  full_name: 'Douglas W. Morrill',
  job_title: 'Technician',
  linkedin_url: 'https://www.linkedin.com/in/example',
  phone: '+1 555 0100',
});

// Result shape:
// {
//   firstname: 'Douglas',
//   lastname: 'Morrill',
//   jobtitle: 'Technician',
//   hs_linkedin_url: 'https://www.linkedin.com/in/example',
//   phone: '+1 555 0100'
// }
```

The conversion follows these rules:

1. The full name is split into `firstname` and `lastname`.
2. Empty or absent name parts are omitted.
3. The mapped contact fields are emitted under their HubSpot property names when their values are truthy.
4. `full_name` is not emitted as a separate property.
5. Although the mapping contains `email` for completeness of the integration contract, `ContactFields` does not contain email and `contactToHubspot` deliberately does not read an email value from its input.

The function does not validate URLs, phone numbers, email status, or HubSpot-specific value formats. Those concerns belong to the caller or the integration service.

### Converting HubSpot Properties To Hub Fields

`hubspotToContact(properties)` accepts an arbitrary property record and returns a `ContactFields` object.

```typescript
const fields = hubspotToContact({
  firstname: 'Jane',
  lastname: 'Doe',
  jobtitle: 'Operations Manager',
  hs_linkedin_url: 'https://www.linkedin.com/in/example',
  phone: '555-0100',
});

// Result:
// {
//   full_name: 'Jane Doe',
//   job_title: 'Operations Manager',
//   linkedin_url: 'https://www.linkedin.com/in/example',
//   phone: '555-0100'
// }
```

For each mapped property, the adapter keeps only non-empty strings after trimming whitespace. Non-string values, empty strings, and whitespace-only strings are ignored. `firstname` and `lastname` are joined into `full_name` when at least one name part remains. The `email` mapping is skipped during this conversion, preserving the rule that email is an identity column outside `ContactFields`.

## Name Normalization

`splitName(full)` converts a display full name into the first and last name representation expected by HubSpot.

```mermaid
flowchart TD
    Input["Full name input"] --> Comma["Discard text after first comma"]
    Comma --> Decorations["Remove parenthetical and quoted text"]
    Decorations --> Tokens["Trim and split into words"]
    Tokens --> First["Use first word as firstname"]
    Tokens --> Rest["Inspect remaining words"]
    Rest --> Middle["Drop middle initials except a final token"]
    Middle --> Last["Join remaining words as lastname"]
    First --> Output["Return optional firstname and lastname"]
    Last --> Output
```

The implementation has several intentional normalization behaviors:

- `Jane Doe, CPA` becomes `Jane Doe`; text after the comma is treated as a credential or suffix.
- Parenthetical text, such as `Lawrence (Pat) Pulliam`, is removed.
- Straight-quoted and curly-quoted segments are removed.
- The first remaining word becomes `firstname`.
- Remaining words become the last-name candidate.
- A one-letter middle initial, with or without a period, is dropped when it is not the final remaining token. For example, `Douglas W. Morrill` produces `Douglas` and `Morrill`.
- Missing or empty input produces an object with no name properties.

This is a focused HubSpot compatibility transformation, not a complete culturally aware personal-name parser. Callers should preserve the original `full_name` in the hub record when the display form matters.

## Data And Control Flow

```mermaid
sequenceDiagram
    participant Caller as Application Caller
    participant Contract as Contact Fields Module
    participant HubSpot as HubSpot API
    Caller->>Contract: Provide canonical contact fields
    Contract->>Contract: Split full_name
    Contract->>Contract: Map field names to properties
    Contract-->>Caller: Return HubSpot property record
    Caller->>HubSpot: Submit properties
    HubSpot-->>Caller: Return contact properties
    Caller->>Contract: Provide HubSpot property record
    Contract->>Contract: Trim string values
    Contract->>Contract: Rebuild full_name
    Contract->>Contract: Map properties to canonical fields
    Contract-->>Caller: Return ContactFields
```

## Usage Guidance

### Use The Canonical Names At Storage Boundaries

Use `CONTACT_FIELDS` and `COMPANY_FIELDS` when defining forms, generated queries, enrichment projections, or table columns. Do not create a second local list with alternate spellings such as `title`, `linkedIn`, or `postal_code` unless an external system requires it. External names should be translated at that system's boundary.

### Use Labels For Human-Facing Text

Use the label maps for field headings and form labels. The field name is a stable programmatic identifier; the label is the presentation string and may evolve independently.

### Keep Provenance Separate From Editable Values

Treat `shared_inbox_source` as provenance. `COMPANY_EDITABLE_FIELDS` intentionally excludes it, so an editor can render company data without allowing the source citation to be overwritten as if it were the inbox itself.

### Treat Partial Records As Normal

Both contact and company records are partial. Consumers should handle missing and `null` values rather than assuming that enrichment produces a complete record. The HubSpot adapters also omit empty values instead of sending blank properties.

### Keep External Property Names Out Of Core Code

HubSpot names such as `firstname`, `lastname`, `jobtitle`, and `hs_linkedin_url` should remain in the mapping and adapter functions. This prevents HubSpot-specific naming from leaking into contact tables, enrichment code, or general-purpose UI components.

## Dependency And Ownership Context

```mermaid
flowchart LR
    Frontend["OpenFrame OSS Frontend"] --> Package["OpenFrame Frontend Core Package"]
    Package --> Module["Contact Fields Module"]
    Module --> Consumers["Dashboards, writers, scripts, and row types"]
    Module --> Integration["HubSpot Integration"]
```

The module is part of the `@flamingo-stack/openframe-frontend-core` artifact, version `0.0.1124` through the pinned package preview dependency recorded for OpenFrame OSS Frontend. The implementation itself is maintained in the OpenFrame OSS Library, so changes to field names or mappings should be reviewed as cross-application contract changes rather than as isolated UI changes.

## Change Considerations

Changing a value in `CONTACT_FIELDS`, `COMPANY_FIELDS`, or the email status lists can affect database schema checks, enrichment readers and writers, forms, labels, generated types, and external synchronization. Before changing the contract:

1. Identify every consumer of the affected field or label.
2. Update the corresponding storage and enrichment schema contract.
3. Update HubSpot mapping only when the external property is confirmed.
4. Add or update conversion tests for names, empty values, and mapped properties.
5. Verify that display labels remain consistent across forms, tables, and modals.
6. Treat removal or renaming as a migration, not a local refactor.

The module intentionally centralizes the integration boundary, so callers should not add ad hoc HubSpot conversions elsewhere.

## Exported API Summary

| Export | Role |
| --- | --- |
| `CONTACT_FIELDS` | Canonical contact field names |
| `ContactField` | Union of contact field names |
| `ContactFields` | Partial contact field record type |
| `CONTACT_FIELD_LABELS` | Contact field display labels |
| `FIELD_SOURCES_COLUMN` | Shared provenance column name |
| `EMAIL_CHECK_COLUMNS` | Email verification column names |
| `EMAIL_STATUSES` | Supported email verification statuses |
| `EmailStatus` | Email status union type |
| `EMAIL_METHODS` | Supported email discovery methods |
| `EmailMethod` | Email method union type |
| `EMAIL_STATUS_LABELS` | Email status display labels |
| `COMPANY_FIELDS` | Canonical company field names |
| `CompanyField` | Union of company field names |
| `CompanyFields` | Partial company field record type |
| `COMPANY_EDITABLE_FIELDS` | Company fields editable or researched by enrichment |
| `CompanyEditableField` | Editable company field union type |
| `COMPANY_FIELD_LABELS` | Company field display labels |
| `HUBSPOT_CONTACT_PROPERTY_OF` | Canonical-to-HubSpot property mapping |
| `splitName` | Converts a full name to first and last name parts |
| `contactToHubspot` | Converts canonical contact fields to HubSpot properties |
| `hubspotToContact` | Converts HubSpot properties to canonical contact fields |
| `FIELD_SOURCES_COLUMN` | Name of the field provenance column |

## Summary

Contact Fields provides the shared schema vocabulary for contact and company data and keeps HubSpot-specific naming in two small, explicit adapter functions. Its canonical arrays and label maps support consistent application behavior, while its partial record types reflect the incomplete nature of enrichment data. The email metadata contract and name normalization rules complete the boundary needed for reliable contact enrichment and synchronization without introducing framework or server coupling.

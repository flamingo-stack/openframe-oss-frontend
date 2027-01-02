# Contact Schema

The Contact Schema module defines the shared validation contract for contact-style forms in the OpenFrame frontend core library. It centralizes allowed dropdown values, contact-field validation, LinkedIn URL validation, the generic public contact-form schema, and the response shape returned by the contact endpoint.

The module is published as part of the `@flamingo-stack/openframe-frontend-core` package and is consumed by applications such as the OpenFrame frontend. Its source of truth is [`contact-schema.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/schemas/contact-schema.ts).

## Purpose and Scope

Contact Schema serves four related purposes:

- Provides one allowed-value set for company-size and referral-source controls.
- Supplies default help-category values for embedders that do not provide platform-specific options.
- Enforces consistent validation for identity, contact, interest, message, attribution, and LinkedIn fields.
- Describes the success and error envelope returned by the public contact API.

The module is a schema and contract layer. It does not submit requests, render form controls, persist contact records, or perform API calls.

## Architecture Overview

The module is organized around a reusable base schema and a public-form schema that extends it. Shared validators and option constants sit below both form consumers, while the API response interface describes the result returned after a validated submission.

```mermaid
flowchart TD
    OptionSets["Option sets"] --> BaseSchema["ContactBaseSchema"]
    LinkedInValidator["LinkedInUrlSchema"] --> BaseSchema
    BaseSchema --> PublicSchema["ContactSchema"]
    PublicSchema --> FormData["ContactFormData"]
    PublicSchema --> ContactEndpoint["Public contact endpoint"]
    ContactEndpoint --> ApiResponse["ContactApiResponse"]
    OptionSets --> FormControls["Form controls"]
    DefaultHelp["defaultHelpCategoryOptions"] --> FormControls
```

## Exported Components

### Option Constants

#### `companySizeOptions`

A readonly tuple containing the accepted company-size values:

- `1-10`
- `11-50`
- `51-200`
- `201-500`
- `501-1000`
- `1001+`

The tuple is used by `ContactSchema` to validate `companySize`. Because it is exported, a form consumer can use the same values to build a custom select control without maintaining a second list.

#### `referralSourceOptions`

A readonly tuple containing the accepted referral sources:

- `Google`
- `LinkedIn`
- `Twitter/X`
- `Reddit`
- `Friend / Colleague`
- `Other`

`ContactSchema` accepts an omitted referral source, but when a value is supplied it must match one of these entries exactly.

#### `defaultHelpCategoryOptions`

A readonly tuple used as the fallback list of help categories when an embedding application does not provide its own options. The defaults are:

- `Open-Source Alternatives`
- `Vendor Cost Reduction`
- `MSP Best Practices`
- `Partnerships`
- `Press`
- `Other`

The list is a UI fallback, while `ContactBaseSchema.helpCategory` independently validates the submitted value as a non-empty string with a maximum length. The schema does not restrict submitted help categories to this fallback tuple, allowing an embedder to provide platform-specific categories.

### `LinkedInUrlSchema`

`LinkedInUrlSchema` is the reusable LinkedIn URL validator. It has three stages:

1. It requires a syntactically valid URL.
2. It parses the URL and normalizes its hostname to lowercase.
3. It accepts only `linkedin.com` or a hostname ending in `.linkedin.com`.

The field is optional and also accepts an empty string. This accommodates forms that represent an unfilled optional control as `''` rather than omitting the property.

Hostname validation is deliberately boundary-aware. It accepts hosts such as `linkedin.com` and `www.linkedin.com`, while rejecting deceptive values such as a URL on `evil.com` whose path merely contains `linkedin.com`.

```mermaid
flowchart TD
    Input["LinkedIn field input"] --> UrlCheck{{"Valid URL?"}}
    UrlCheck -->|"No"| Reject["Reject with URL validation message"]
    UrlCheck -->|"Yes"| HostParse["Parse and lowercase hostname"]
    HostParse --> HostCheck{{"Host is linkedin.com or a subdomain?"}}
    HostCheck -->|"No"| RejectProfile["Reject with profile URL message"]
    HostCheck -->|"Yes"| Accept["Accept LinkedIn URL"]
    Input --> EmptyCheck{{"Empty string or omitted?"}}
    EmptyCheck -->|"Yes"| OptionalAccept["Accept as optional value"]
```

### `ContactBaseSchema`

`ContactBaseSchema` contains fields shared by contact-style forms. It is designed to be extended by specialized forms rather than used only by the generic public contact form.

| Field | Type | Rules | Error behavior |
| --- | --- | --- | --- |
| `name` | string | Minimum 2 characters, maximum 255 characters | Reports a required-name or length-specific message |
| `email` | string | Required, valid email format, maximum 255 characters | Reports a required, format, or length-specific message |
| `linkedin_url` | optional string | Must satisfy `LinkedInUrlSchema`; an empty string is allowed | Reports a valid LinkedIn URL or profile URL message |
| `helpCategory` | string | Required, non-empty, maximum 255 characters | Reports `Pick what your message is about.` when missing or empty |
| `message` | string | Minimum 10 characters, maximum 5,000 characters | Reports a minimum-content or maximum-length message |
| `rdt_cid` | optional string | No additional format or length constraint | Accepts an omitted or supplied string |

The base schema also establishes a safety boundary for form extensions. Zod object parsing strips fields that are not declared by the schema. Therefore, a field added to a form must also be added to the relevant schema or it will not be present in parsed output.

### `ContactSchema`

`ContactSchema` extends `ContactBaseSchema` with the fields used by the generic public contact form:

| Field | Type | Rules |
| --- | --- | --- |
| `companySize` | optional string | If present, must be one of `companySizeOptions` |
| `referralSource` | optional string | If present, must be one of `referralSourceOptions` |

Both fields use conditional refinement. An omitted value or empty string is allowed by the refinement, while a non-empty value must match the corresponding exported tuple exactly.

### `ContactFormData`

`ContactFormData` is a TypeScript type inferred from `ContactSchema` with `z.infer`. It keeps compile-time form data aligned with runtime validation, reducing the risk that a form submits fields or value shapes different from those accepted by the schema.

The type is derived rather than separately maintained. Changes to `ContactSchema` therefore flow into the form data type automatically.

### `ContactApiResponse`

`ContactApiResponse` describes the response envelope for the public contact endpoint:

```typescript
interface ContactApiResponse {
  success: boolean;
  error?: string;
}
```

`success` is always present. `error` is optional, allowing successful responses to omit an error message and failed responses to provide one. This interface describes the response shape only; it does not validate a response at runtime.

## Validation Flow

A typical generic contact-form submission follows this sequence:

```mermaid
sequenceDiagram
    participant User as "Form user"
    participant Form as "Contact form"
    participant Schema as "ContactSchema"
    participant Endpoint as "Public contact endpoint"
    participant Result as "ContactApiResponse"
    User->>Form: "Enter contact details"
    Form->>Schema: "Parse submitted values"
    alt Validation fails
        Schema-->>Form: "Validation issues"
        Form-->>User: "Display field messages"
    else Validation succeeds
        Schema-->>Form: "ContactFormData"
        Form->>Endpoint: "Submit parsed payload"
        Endpoint-->>Form: "Return response envelope"
        Form-->>User: "Display success or error state"
    end
```

The schema is responsible for the validation boundary. Form components remain responsible for collecting values and presenting messages, while the endpoint remains responsible for processing the accepted payload.

## Component Relationships

The relationships among the exported components are intentionally directional:

```mermaid
flowchart LR
    CompanyOptions["companySizeOptions"] --> CompanyRule["companySize refinement"]
    ReferralOptions["referralSourceOptions"] --> ReferralRule["referralSource refinement"]
    LinkedIn["LinkedInUrlSchema"] --> LinkedInField["linkedin_url"]
    CompanyRule --> ContactSchemaNode["ContactSchema"]
    ReferralRule --> ContactSchemaNode
    LinkedInField --> BaseNode["ContactBaseSchema"]
    BaseNode --> ContactSchemaNode
    ContactSchemaNode --> DataType["ContactFormData"]
    HelpDefaults["defaultHelpCategoryOptions"] --> CustomForm["Contact form UI fallback"]
    ContactSchemaNode --> ApiPayload["Validated API payload"]
    ApiPayload --> Response["ContactApiResponse"]
```

`defaultHelpCategoryOptions` is intentionally adjacent to, rather than embedded in, the validation rule for `helpCategory`. This separates presentation defaults from the broader contract that permits custom help-category values.

## Error Messages and User Experience

The schema provides user-facing messages for the principal validation failures:

- Missing or short names produce `Enter your name.`
- Overlong names produce `This name is too long.`
- Missing emails produce `Enter your email.`
- Invalid emails produce `Enter a full email address.`
- Overlong emails produce `This email is too long.`
- Missing or empty interests produce `Pick what your message is about.`
- Overlong interests produce `This interest is too long.`
- Short messages produce `Write a few words so we know how to help.`
- Messages over 5,000 characters produce `Keep your message under 5,000 characters.`
- Invalid LinkedIn URL syntax produces `Please enter a valid LinkedIn URL`.
- A URL outside the LinkedIn host boundary produces `Please enter a valid LinkedIn profile URL`.
- Invalid company sizes produce `Please select a valid company size`.
- Invalid referral sources produce `Please select a valid referral source`.

Consumers should surface these messages through their form presentation layer rather than duplicating equivalent checks in individual controls.

## Extension and Integration Guidance

### Extending the Base Contract

A contact-style form with additional fields should extend `ContactBaseSchema` and declare every additional field explicitly. This preserves the shared rules while preventing undeclared form values from disappearing during parsing.

Examples of suitable extensions include a data-room request, a case-study pitch, or an organization-specific contact form. Each extension should define its own fields and constraints while reusing the common identity, contact, interest, message, and attribution rules.

### Reusing Dropdown Values

Use the exported option tuples for both controls and validation. Do not recreate the lists in a component, because duplicated lists can drift from the accepted schema values.

### Reusing LinkedIn Validation

Use `LinkedInUrlSchema` wherever a LinkedIn URL is accepted, including public forms, administrative updates, and integrations. Keeping one validator avoids inconsistent host checks across boundaries.

### Handling Optional Values

Treat `linkedin_url`, `companySize`, `referralSource`, and `rdt_cid` as optional at the schema boundary. User-interface code may omit optional values or submit an empty string for some controls, but non-empty enumerated values must still match the module's allowed sets.

## Data and Security Considerations

- LinkedIn validation checks the parsed hostname rather than searching the entire URL for a substring.
- Form data is constrained by explicit string lengths for the principal free-text fields.
- Unknown object fields are stripped by the default Zod object behavior, so schema declarations define the accepted output boundary.
- `rdt_cid` is accepted as an optional string without additional validation in this module; consumers that require stronger attribution constraints should add them in an appropriate extension or downstream boundary.
- `ContactApiResponse` is a TypeScript-only interface and does not protect runtime response handling. Runtime response validation, if required, belongs at the API client boundary.

## Operational Boundaries

Contact Schema does not define:

- The HTTP route or request method used to submit contact data.
- Persistence, deduplication, rate limiting, or spam detection.
- The rendering behavior of `ContactForm` consumers.
- Localization or translation of validation messages.
- Runtime validation of `ContactApiResponse` values.

Those behaviors must be implemented by the consuming form, API client, or server-side endpoint.

## Source Reference

- [Contact Schema source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/schemas/contact-schema.ts)

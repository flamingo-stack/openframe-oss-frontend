# Schemas Contact Schema

The Schemas Contact Schema module defines the shared validation contract for contact-style forms in OpenFrame frontend applications. It centralizes dropdown values, LinkedIn URL validation, common contact fields, the public contact submission schema, and the response shape returned by the contact API.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by this repository. The source file is [`contact-schema.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/schemas/contact-schema.ts).

## Module Responsibilities

The Schemas Contact Schema module has four primary responsibilities:

- Define allowed values for company size, referral source, and default help categories.
- Validate LinkedIn URLs using hostname parsing rather than substring matching.
- Provide a reusable base schema for contact-style forms.
- Extend the base schema for the public contact form and describe its API response.

The module is a validation and type-definition layer. It does not submit requests, render controls, persist data, or call external services.

## Architecture Overview

The module is organized as a small schema composition pipeline. Constants provide shared option sets, the LinkedIn validator protects a reusable field boundary, and the two object schemas compose those rules into form contracts.

```mermaid
flowchart TD
    Options["Option Constants"] --> Contact["Contact Schema"]
    LinkedIn["LinkedIn URL Schema"] --> Base["Contact Base Schema"]
    Base --> Contact
    Contact --> FormType["Contact Form Data Type"]
    Contact --> Api["Contact API Response Contract"]
    Base --> OtherForms["Other Contact Style Forms"]
```

### Package Ownership

The source belongs to the OpenFrame OSS Library repository and is delivered through the `@flamingo-stack/openframe-frontend-core` artifact. The OpenFrame OSS Frontend application consumes that artifact at the pinned package URL recorded in the repository ecosystem metadata.

This ownership boundary is important when changing validation behavior: application forms consume the contract, but the schema implementation and its reusable primitives are maintained in the library.

## Exported Constants

### Company Size Options

`companySizeOptions` is a readonly tuple containing the accepted company-size values:

- `1-10`
- `11-50`
- `51-200`
- `201-500`
- `501-1000`
- `1001+`

The tuple is used by `ContactSchema` and can also be used by consumers that render a custom select control. Because the value is declared with `as const`, TypeScript can derive a literal union from the entries rather than widening them to arbitrary strings.

### Referral Source Options

`referralSourceOptions` defines the accepted acquisition or referral values:

- `Google`
- `LinkedIn`
- `Twitter/X`
- `Reddit`
- `Friend / Colleague`
- `Other`

`ContactSchema` uses this list to reject values that are not part of the supported referral vocabulary.

### Default Help Category Options

`defaultHelpCategoryOptions` provides fallback categories for an embedder that does not supply platform-specific help categories to its contact form. The defaults are:

- `Open-Source Alternatives`
- `Vendor Cost Reduction`
- `MSP Best Practices`
- `Partnerships`
- `Press`
- `Other`

The constant supplies presentation choices; `ContactBaseSchema` separately enforces that a submitted `helpCategory` is a non-empty string with a maximum length of 255 characters.

## LinkedIn URL Validation

`LinkedInUrlSchema` is the reusable validation rule for the optional `linkedin_url` field. It accepts either:

- A valid URL whose hostname is exactly `linkedin.com`.
- A valid URL whose hostname ends with `.linkedin.com`.
- An empty string.
- An omitted value.

The validator first applies Zod URL validation, then parses the URL with the platform URL parser and compares the normalized hostname. This prevents an unsafe substring check from accepting a URL such as `https://evil.com/linkedin.com/x`.

The schema emits a general URL message for malformed URLs and a profile-URL message when the URL is valid syntax but belongs to a different host.

```mermaid
flowchart TD
    Input["LinkedIn URL Input"] --> Syntax{"Valid URL Syntax?"}
    Syntax -->|"No"| RejectSyntax["Reject With URL Error"]
    Syntax -->|"Yes"| Host["Parse Hostname"]
    Host --> Allowed{"linkedin.com Host?"}
    Allowed -->|"Yes"| Accept["Accept"]
    Allowed -->|"No"| RejectHost["Reject With Profile URL Error"]
    Input --> Empty{"Empty Or Missing?"}
    Empty -->|"Yes"| Accept
```

The hostname rule deliberately permits LinkedIn subdomains while rejecting unrelated domains. The comparison is case-insensitive because the hostname is normalized to lowercase before evaluation.

## Contact Base Schema

`ContactBaseSchema` contains fields shared by contact-style forms. It is intended to be extended by specialized schemas rather than used only by the generic contact form.

| Field | Type | Validation | Purpose |
| --- | --- | --- | --- |
| `name` | string | 2 to 255 characters | Identifies the person submitting the form. |
| `email` | string | Valid email address, maximum 255 characters | Provides a response or routing address. |
| `linkedin_url` | optional string | LinkedIn URL, empty string, or omitted | Captures an optional professional profile. |
| `helpCategory` | string | Required, 1 to 255 characters | Describes the submitter's request category. |
| `message` | string | Required, 10 to 5,000 characters | Contains the submitter's request details. |
| `rdt_cid` | optional string | No additional format constraint | Carries optional attribution data. |

The schema uses Zod's object behavior. Values not represented by the schema are not retained when a parsed result is produced. This makes the base contract intentionally strict about the fields it returns, while allowing specialized forms to extend it explicitly.

### Field-Level Error Behavior

The schema defines user-facing validation messages for the most important constraints:

- Names shorter than two characters produce `Name must be at least 2 characters`.
- Names longer than 255 characters produce `Name is too long`.
- Invalid email syntax produces `Please enter a valid email address`.
- Missing help categories produce `Please select what we can help you with`.
- Help categories longer than 255 characters produce `Help category is too long`.
- Messages shorter than 10 characters produce `Message must be at least 10 characters`.
- Messages longer than 5,000 characters produce `Message is too long (5,000 character limit)`.

The email field also has a maximum length of 255 characters, using the schema library's standard length error when that limit is exceeded.

## Public Contact Schema

`ContactSchema` extends `ContactBaseSchema` with the fields used by the generic public contact form:

| Field | Type | Validation |
| --- | --- | --- |
| `companySize` | optional string | Must be one of `companySizeOptions` when supplied. |
| `referralSource` | optional string | Must be one of `referralSourceOptions` when supplied. |

The refinements are conditional. An omitted value or empty value passes the optional field rule, while a non-empty value must match an allowed option exactly. This preserves optionality without allowing arbitrary values.

```mermaid
flowchart LR
    Payload["Contact Form Payload"] --> BaseFields["Base Contact Fields"]
    Payload --> DropdownFields["Optional Dropdown Fields"]
    BaseFields --> BaseSchema["Contact Base Schema"]
    DropdownFields --> Company["Company Size Check"]
    DropdownFields --> Referral["Referral Source Check"]
    BaseSchema --> Combined["Contact Schema"]
    Company --> Combined
    Referral --> Combined
    Combined --> Result["Validated Contact Form Data"]
```

## Types And API Contract

### Contact Form Data

`ContactFormData` is inferred from `ContactSchema` with `z.infer`. It keeps the runtime validator and the TypeScript type synchronized: changes to the schema automatically change the inferred form-data type.

The inferred type includes the base fields plus optional `companySize` and `referralSource`. Consumers should prefer this inferred type over duplicating a hand-written interface.

### Contact API Response

`ContactApiResponse` describes the response envelope for the public contact endpoint:

| Property | Type | Required | Meaning |
| --- | --- | --- | --- |
| `success` | boolean | Yes | Indicates whether the contact operation succeeded. |
| `error` | string | No | Contains an error description when the operation fails. |

The module does not define the request transport or endpoint implementation. It only provides the response shape associated with the public contact submission flow.

## Validation Flow

A typical consumer gathers form values, validates them with `ContactSchema`, and submits only the parsed data. Invalid input should remain in the form layer so field-level errors can be displayed without issuing a request.

```mermaid
sequenceDiagram
    participant User as "Form User"
    participant Form as "Contact Form"
    participant Schema as "Contact Schema"
    participant Api as "Contact API"
    User->>Form: Enter contact details
    Form->>Schema: Parse form values
    alt Validation fails
        Schema-->>Form: Return field errors
        Form-->>User: Display validation feedback
    else Validation succeeds
        Schema-->>Form: Return Contact Form Data
        Form->>Api: Submit validated payload
        Api-->>Form: Return Contact API Response
        Form-->>User: Show success or error state
    end
```

## Reuse And Extension Guidelines

### Reuse The Base Schema

A contact-style form should extend `ContactBaseSchema` when it shares the common identity, contact, category, and message fields. This keeps the LinkedIn rule and common length limits consistent across forms.

Examples of suitable extensions include a form that adds organization metadata, a partnership-specific field, or a request-specific identifier. New fields should be added through an explicit schema extension rather than appended after parsing.

### Reuse The LinkedIn Validator

Every schema that accepts `linkedin_url` should reference `LinkedInUrlSchema`. Do not implement a second URL check with substring matching or a different host allowlist. A single validator prevents public forms, administrative updates, and downstream integrations from drifting apart.

### Reuse Option Constants

Custom select controls should render values from the exported option tuples. Do not duplicate the strings in component code, because a duplicated list can accept a value that the schema rejects or present a value that the schema no longer accepts.

### Keep Display Options Separate From Validation

`defaultHelpCategoryOptions` is a fallback display list. Platform-specific consumers may provide a different list, but submitted categories still need to satisfy the base schema's non-empty and length constraints. If a consumer needs a closed set of help categories, it should add an explicit refinement in its specialized schema.

## Security And Data Integrity Considerations

- Validate LinkedIn URLs by parsed hostname, not by substring search.
- Treat `ContactFormData` as the result of successful validation, not as a type assertion for untrusted input.
- Keep optional fields optional at the schema boundary; do not turn absent values into arbitrary defaults unless the consuming workflow requires it.
- Preserve the 5,000-character message limit to reduce oversized submissions.
- Avoid passing unknown form fields downstream when the parsed object intentionally strips them.
- Keep option constants and validation refinements synchronized when adding or removing dropdown values.

## Maintenance Checklist

When modifying this module:

1. Update the relevant readonly option tuple.
2. Check all schemas that extend `ContactBaseSchema`.
3. Reuse `LinkedInUrlSchema` for every LinkedIn field.
4. Review user-facing error messages for compatibility with form presentation.
5. Confirm that `ContactFormData` still matches the expected payload.
6. Test both accepted and rejected dropdown values.
7. Test malicious-looking LinkedIn URLs whose path contains `linkedin.com` but whose hostname does not.
8. Verify that optional empty values continue to behave as intended.

## Summary

The Schemas Contact Schema module is the validation boundary for contact data across OpenFrame frontend experiences. Its composable design separates shared contact fields from public-form-specific dropdowns, while its centralized LinkedIn validator and exported option sets prevent validation drift. Runtime behavior is implemented with Zod, and TypeScript consumers receive a synchronized `ContactFormData` type through schema inference.

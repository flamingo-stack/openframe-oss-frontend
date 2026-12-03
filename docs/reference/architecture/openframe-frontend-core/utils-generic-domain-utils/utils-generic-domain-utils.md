# Utils Generic Domain Utils

The Utils Generic Domain Utils module provides a small, deterministic set of helpers for identifying generic or personal email and website domains. It is supplied by the `@flamingo-stack/openframe-frontend-core` library and is used by OpenFrame applications to distinguish public mailbox providers from organization-specific domains.

The module has no network, storage, or framework dependencies. Its behavior is based on normalization rules and the fixed `GENERIC_EMAIL_DOMAINS` allowlist.

## Source And Ownership

The implementation is maintained in the OpenFrame OSS Library rather than this application repository:

- [generic-domain-utils.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/generic-domain-utils.ts)
- Consumed artifact: `@flamingo-stack/openframe-frontend-core`
- Consumed version: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`

## Purpose And Scope

The Utils Generic Domain Utils module answers two related questions:

1. Does an email address belong to a known generic mailbox provider?
2. Does an email or website domain normalize to a known generic provider domain?

It supports common providers such as Gmail, Yahoo, Microsoft-hosted mail, Apple mail, Proton Mail, regional providers, and several ISP-hosted mail domains. The allowlist is intentionally finite. A domain that is not listed is treated as non-generic, not as invalid.

The module does not:

- Validate complete email syntax.
- Resolve DNS or inspect website content.
- Determine whether a domain is actually owned by a company.
- Infer generic domains from arbitrary provider names.
- Apply business-specific qualification rules beyond the allowlist.

## Architecture Overview

The module is a pure utility layer. The constant supplies the classification vocabulary, normalization prepares domain-shaped input, and the public predicates compose those two operations.

```mermaid
flowchart TD
    Allowlist["GENERIC_EMAIL_DOMAINS"] --> GenericDomain["isGenericDomain"]
    Normalize["normalizeDomain"] --> GenericDomain
    EmailDomain["extractDomainFromEmail"] --> EmailCheck["hasGenericEmailDomain"]
    EmailCheck --> GenericDomain
    Normalize --> WebsiteCheck["isGenericWebsiteDomain"]
    WebsiteCheck --> GenericDomain
```

## Module Components

### Generic Email Domains

`GENERIC_EMAIL_DOMAINS` is a readonly tuple of recognized generic domains. The tuple also defines the `GenericEmailDomain` union type, allowing TypeScript code to preserve the exact set of supported values when working with the allowlist.

The entries are grouped in the source into these categories:

- Major providers: `gmail.com`, `yahoo.com`, `hotmail.com`, `outlook.com`, `live.com`, and `msn.com`.
- Apple providers: `icloud.com`, `me.com`, and `mac.com`.
- Other providers: `aol.com`, `protonmail.com`, `mail.com`, `yandex.com`, `zoho.com`, `gmx.com`, and `fastmail.com`.
- ISP-based providers: `comcast.net`, `verizon.net`, `att.net`, `sbcglobal.net`, `bellsouth.net`, and `cox.net`.
- International providers: `qq.com`, `163.com`, `126.com`, `web.de`, and `t-online.de`.

The list is a classification policy, not a general-purpose domain registry. Updating classification behavior requires changing this constant in the upstream library.

### Domain Extraction

`extractDomainFromEmail(email)` returns the portion after the first `@` character, converted to lowercase. It returns `null` when the input is empty or does not contain `@`.

The helper is deliberately lightweight. It does not verify that the local part, domain part, or full address conforms to an email standard. For example, an input can pass extraction even when it is not a deliverable address.

### Domain Normalization

`normalizeDomain(domain)` converts a domain-shaped string into a comparison value:

1. Convert the value to lowercase.
2. Remove one leading `http://` or `https://` prefix.
3. Remove one leading `www.` prefix.
4. Keep only the text before the first `/`.
5. Trim surrounding whitespace.
6. Return an empty string for an empty or otherwise absent value.

This allows a website URL such as `https://www.Gmail.com/profile` to be compared as `gmail.com`. The function does not remove ports, query strings that appear without a preceding slash, fragments, subdomains other than `www.`, or trailing dots.

### Generic Domain Predicate

`isGenericDomain(domain)` normalizes the input and checks for exact membership in `GENERIC_EMAIL_DOMAINS`. Matching is case-insensitive because normalization lowercases the input.

The comparison is exact after normalization. For example, `mail.gmail.com` is not classified as `gmail.com`, and `gmail.com.example.org` is not classified as a generic provider.

### Generic Email Predicate

`hasGenericEmailDomain(email)` composes email extraction and generic-domain classification:

1. Extract the email domain.
2. Return `false` if extraction returns `null`.
3. Return the result of `isGenericDomain` for the extracted domain.

This is the primary helper for lead, contact, signup, or account forms that need to identify common personal mailbox providers.

### Generic Website Predicate

`isGenericWebsiteDomain(website)` normalizes a website value and applies the same exact allowlist test used by `isGenericDomain`.

Despite the name, this helper does not fetch or parse a website. It only compares the host-like value supplied by the caller with the recognized generic domain list.

## Function Reference

| Component | Input | Output | Behavior |
| --- | --- | --- | --- |
| `GENERIC_EMAIL_DOMAINS` | None | Readonly domain tuple | Source of recognized generic providers. |
| `extractDomainFromEmail` | `string` | `string \| null` | Extracts and lowercases the portion after the first `@`; returns `null` when no `@` is present. |
| `normalizeDomain` | `string` | `string` | Lowercases, removes one HTTP(S) prefix and one `www.` prefix, removes the first path segment onward, and trims. |
| `isGenericDomain` | `string` | `boolean` | Performs an exact allowlist lookup after normalization. |
| `hasGenericEmailDomain` | `string` | `boolean` | Extracts an email domain and checks whether it is generic. |
| `isGenericWebsiteDomain` | `string` | `boolean` | Normalizes a website value and checks whether its domain is generic. |

## Data Flow

Email and website inputs enter through different adapters but converge on the same normalized domain comparison. No mutable state is introduced during the flow.

```mermaid
flowchart LR
    Email["Email input"] --> Extract["Extract domain"]
    Extract --> NormalizeEmail["Normalize domain"]
    Website["Website input"] --> NormalizeWebsite["Normalize domain"]
    NormalizeEmail --> Compare["Exact allowlist lookup"]
    NormalizeWebsite --> Compare
    Compare --> Result["Generic or non-generic"]
```

## Processing Examples

The following examples describe the observable behavior of the public functions:

| Input | Function | Result | Reason |
| --- | --- | --- | --- |
| `person@gmail.com` | `hasGenericEmailDomain` | `true` | The extracted domain is `gmail.com`. |
| `PERSON@YAHOO.COM` | `hasGenericEmailDomain` | `true` | Domain extraction lowercases the domain. |
| `person@company.example` | `hasGenericEmailDomain` | `false` | The domain is not in the allowlist. |
| `not-an-email` | `hasGenericEmailDomain` | `false` | No `@` character is present. |
| `https://www.gmail.com/profile` | `isGenericWebsiteDomain` | `true` | Normalization produces `gmail.com`. |
| `mail.gmail.com` | `isGenericDomain` | `false` | Matching is exact; nested subdomains are not expanded. |
| `GMAIL.COM` | `isGenericDomain` | `true` | Normalization is case-insensitive. |

A typical application-level decision can be represented as follows:

```mermaid
flowchart TD
    Start["Receive contact value"] --> Kind{"Email or website?"}
    Kind -->|"Email"| EmailCheck["hasGenericEmailDomain"]
    Kind -->|"Website"| WebsiteCheck["isGenericWebsiteDomain"]
    EmailCheck --> Generic{"Generic domain?"}
    WebsiteCheck --> Generic
    Generic -->|"Yes"| GenericPath["Apply generic-domain business rule"]
    Generic -->|"No"| OrganizationPath["Continue with organization-domain path"]
```

The module itself does not define either business path. Callers decide what a `true` or `false` result means for qualification, display, validation, or analytics.

## Edge Cases And Contract Details

### Empty And Missing-Looking Values

`extractDomainFromEmail` returns `null` for an empty string or a string without `@`. The boolean helpers convert that absence into `false` rather than throwing.

`normalizeDomain` returns an empty string for an empty input. Since the empty string is not in the allowlist, `isGenericDomain` and `isGenericWebsiteDomain` return `false` for it.

### Case And Prefix Handling

Domain comparisons are case-insensitive. The normalizer removes only leading protocol and `www.` prefixes. It does not perform broad URL canonicalization, so callers should provide a domain or URL shape supported by the documented normalization steps.

### Exact Matching

The classification uses exact array membership. Unknown providers, company domains, subdomains, and newly introduced providers are non-generic until explicitly added to the allowlist.

### Email Parsing Limitations

The extraction helper is not an RFC-complete parser. It splits on `@` and uses the segment immediately after the first separator. Callers that require strict email validation should validate the address separately before invoking this module.

## Integration Guidance

Use the narrowest helper that matches the input shape:

- Use `hasGenericEmailDomain` for an email field.
- Use `isGenericWebsiteDomain` for a website field or URL-like value.
- Use `isGenericDomain` when the caller already has a domain and wants the normalization behavior included.
- Use `normalizeDomain` when a normalized comparison value is needed for another purpose, while remembering that normalization is not full URL parsing.
- Use `extractDomainFromEmail` when the extracted domain is needed independently of classification.

Keep downstream business rules outside the utility. This preserves the module's deterministic classification contract and avoids coupling the shared library to a particular form or workflow.

## Testing Considerations

Tests for this module should cover each transformation boundary and the allowlist policy:

1. Every representative provider category in `GENERIC_EMAIL_DOMAINS`.
2. Mixed-case email and website inputs.
3. HTTP and HTTPS prefixes.
4. A leading `www.` prefix.
5. A URL path after the domain.
6. Missing or empty email values.
7. Non-generic organization domains.
8. Nested subdomains that must not match exact entries.
9. Unknown or newly introduced providers.
10. Email-shaped strings that demonstrate the intentionally lightweight extraction behavior.

Because the functions are pure, these tests require no browser, network, storage, timers, or mocked application services.

## Architectural Boundaries

The Utils Generic Domain Utils module sits at the shared-library boundary of the frontend system:

```mermaid
flowchart TD
    Forms["Application forms"] --> Shared["OpenFrame frontend core"]
    Contact["Contact and qualification flows"] --> Shared
    Shared --> DomainUtils["Utils Generic Domain Utils"]
    DomainUtils --> Allowlist["Static provider allowlist"]
    DomainUtils --> Decision["Boolean classification result"]
    Decision --> Forms
    Decision --> Contact
```

The application supplies values and consumes classification results. The upstream library owns the implementation and provider list, so changes to recognized domains should be reviewed as shared behavior changes.

## Maintenance Notes

When adding or removing a provider:

1. Update `GENERIC_EMAIL_DOMAINS` in the upstream source file.
2. Preserve lowercase canonical domain values.
3. Add or update tests for email and website classification.
4. Review any caller that interprets generic domains as a qualification or validation signal.
5. Confirm the consuming application receives the updated `@flamingo-stack/openframe-frontend-core` artifact.

The module has no runtime configuration. Provider-list changes are code changes and are not controlled by environment variables.

# Validation Utils

Validation Utils is a small, dependency-free TypeScript utility module for validating and normalizing email domains. It supports the SSO domain allowlist workflow used to restrict automatic user provisioning to approved email domains.

The implementation is published by the OpenFrame OSS Library and consumed at runtime by this repository's web application through the `@flamingo-stack/openframe-frontend-core` artifact. The source file is [validation-utils.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/validation-utils.ts).

## Purpose and Scope

The module addresses four related concerns:

- **Format validation:** Determine whether a string resembles an email domain rather than a URL, email address, or incomplete host name.
- **User-facing validation:** Return actionable error messages and a normalized domain for form workflows.
- **List validation:** Validate multiple domains, normalize them, and reject duplicates.
- **Input cleanup:** Remove common presentation mistakes without claiming that the resulting value is valid.

The module does not perform DNS lookups, verify that a domain exists, check MX records, or prove ownership of a domain. Its result is syntactic and suitable for client-side form validation and allowlist preparation.

## Module Architecture

Validation Utils is organized as a layered set of pure functions. The detailed validator delegates domain-shape checking to the boolean validator, while list validation delegates each item to the detailed validator. The cleanup helper is intentionally independent and more permissive.

```mermaid
flowchart TD
    Caller["SSO settings or domain allowlist form"] --> List["validateEmailDomainList()"]
    Caller --> Detailed["validateEmailDomain()"]
    Caller --> Shape["isValidEmailDomain()"]
    Caller --> Clean["cleanEmailDomain()"]
    List --> Detailed
    Detailed --> Shape
    Detailed --> Result["Validation result"]
    List --> ListResult["Cleaned domain list or first error"]
    Clean --> CleanResult["Best-effort cleaned string"]
```

### Runtime Dependency Boundary

The application imports these utilities from the OpenFrame OSS Library rather than implementing a local copy. The library artifact is pinned by this repository through the package URL recorded in the repository ecosystem metadata.

```mermaid
flowchart LR
    Frontend["OpenFrame OSS Frontend"] -->|"npm dependency"| Library["OpenFrame OSS Library"]
    Library --> Utils["Validation Utils"]
    Utils --> Consumer["SSO domain allowlist workflow"]
```

## Public API

### `isValidEmailDomain`

```typescript
isValidEmailDomain(domain: string): boolean
```

Returns `true` when the trimmed value matches the module's email-domain format expression. It returns `false` for missing values, non-string runtime values, blank strings, protocol-prefixed values, full email addresses, single-label names, and domains with a non-alphabetic or too-short final TLD.

The expression requires:

- At least one dot-separated suffix before the final TLD.
- A first label containing one to 63 letters, digits, or hyphens.
- No leading or trailing hyphen on the first label.
- A final TLD containing at least two alphabetic characters.
- Optional additional dot-separated labels using letters, digits, or hyphens.

The function trims only for validation. It does not return the trimmed or lowercased value.

### `validateEmailDomain`

```typescript
interface EmailDomainValidationResult {
  valid: boolean;
  error?: string;
  cleanedDomain?: string;
}

validateEmailDomain(domain: string): EmailDomainValidationResult
```

Performs user-oriented validation and returns a flat result object. Before checking the domain expression, it trims whitespace and removes one leading `@`. It then rejects common input mistakes with specific messages:

| Condition | Error |
| --- | --- |
| Missing, non-string, or empty after cleanup | `Email domain is required` |
| Contains `://` | `Enter email domain only (e.g., openframe.ai), not a URL` |
| Contains `@` | `Enter domain only, not a full email address` |
| Contains a space | `Domain cannot contain spaces` |
| Contains `/` | `Enter domain only, without paths` |
| Fails the domain format check | `Invalid domain format (e.g., openframe.ai)` |

On success, `cleanedDomain` is the trimmed, leading-`@`-removed value converted to lowercase. The function does not remove a `www.` prefix, protocol, or path before validation; those inputs are rejected rather than silently changed.

### `validateEmailDomainList`

```typescript
validateEmailDomainList(domains: string[]): {
  valid: boolean;
  error?: string;
  cleanedDomains?: string[];
}
```

Validates a list in input order and stops at the first failure. For every item it:

1. Calls `validateEmailDomain`.
2. Preserves the normalized lowercase domain.
3. Rejects a missing normalized value defensively, even when a result claims to be valid.
4. Rejects duplicates using the normalized value, making duplicate detection case-insensitive.
5. Returns all cleaned domains only when every item succeeds.

A non-array runtime value returns `Domains must be an array`. An empty array is accepted and returns `valid: true` with an empty `cleanedDomains` array.

Item failures are prefixed with the original input, for example `Invalid domain "example": Invalid domain format (e.g., openframe.ai)`. Duplicate failures use `Duplicate domain: <normalized-domain>`.

### `cleanEmailDomain`

```typescript
cleanEmailDomain(domain: string): string
```

Performs best-effort cleanup and does not validate the result. It returns an empty string for missing or non-string runtime values. Otherwise it:

1. Trims whitespace and lowercases the value.
2. Removes one leading `@`.
3. Removes an `http://` or `https://` prefix.
4. Keeps only the text before the first slash, removing a trailing slash or path.
5. Removes a leading `www.` prefix.

Because this helper does not validate, callers must pass its output to `validateEmailDomain` when correctness is required. For example, cleanup can turn a URL-like input into a candidate domain, but it does not establish that the candidate has a valid domain format.

## Validation Flows

### Single-Domain Form Flow

```mermaid
flowchart TD
    Input["User enters domain"] --> Trim["Trim whitespace"]
    Trim --> At["Remove one leading @"]
    At --> Empty{{"Value empty?"}}
    Empty -->|"Yes"| Required["Return required error"]
    Empty -->|"No"| Protocol{{"Contains URL protocol?"}}
    Protocol -->|"Yes"| UrlError["Return URL guidance"]
    Protocol -->|"No"| Email{{"Contains @?"}}
    Email -->|"Yes"| EmailError["Return full-email guidance"]
    Email -->|"No"| Characters["Check spaces and paths"]
    Characters --> Format["isValidEmailDomain()"]
    Format --> Valid{{"Format valid?"}}
    Valid -->|"No"| FormatError["Return format error"]
    Valid -->|"Yes"| Success["Return lowercase cleanedDomain"]
```

The ordering is intentional. Common mistakes receive targeted messages before the generic regular-expression failure, which makes the helper appropriate for inline form feedback.

### Domain-List Flow

```mermaid
flowchart TD
    Domains["Input domain array"] --> ArrayCheck{{"Is an array?"}}
    ArrayCheck -->|"No"| ArrayError["Return array error"]
    ArrayCheck -->|"Yes"| Next["Read next domain"]
    Next --> Single["validateEmailDomain()"]
    Single --> ItemValid{{"Valid and normalized?"}}
    ItemValid -->|"No"| FirstError["Return first item error"]
    ItemValid -->|"Yes"| Duplicate{{"Already seen?"}}
    Duplicate -->|"Yes"| DuplicateError["Return duplicate error"]
    Duplicate -->|"No"| Store["Add normalized domain"]
    Store --> More{{"More domains?"}}
    More -->|"Yes"| Next
    More -->|"No"| Success["Return cleanedDomains"]
```

## Data and Error Contracts

The functions use plain strings and plain objects, with no exceptions for ordinary invalid input. This makes them easy to call from form state, schema adapters, or submit handlers.

```mermaid
classDiagram
    class EmailDomainValidationResult {
        +boolean valid
        +string error
        +string cleanedDomain
    }
    class EmailDomainListValidationResult {
        +boolean valid
        +string error
        +string[] cleanedDomains
    }
    validateEmailDomain --> EmailDomainValidationResult : returns
    validateEmailDomainList --> EmailDomainListValidationResult : returns
```

`error` and `cleanedDomain` are optional because the interface is not a discriminated union. Consumers should check both `valid` and the presence of the value they intend to use. The list validator explicitly performs this defensive check before adding a normalized domain to its output.

## Behavioral Examples

### Accepted Inputs

```typescript
isValidEmailDomain('example.com') // true
isValidEmailDomain('sub.domain.org') // true
validateEmailDomain('@OpenFrame.AI')
// { valid: true, cleanedDomain: 'openframe.ai' }
validateEmailDomainList(['example.com', 'sub.example.org'])
// { valid: true, cleanedDomains: ['example.com', 'sub.example.org'] }
```

### Rejected Inputs

```typescript
validateEmailDomain('https://example.com')
// { valid: false, error: 'Enter email domain only (e.g., openframe.ai), not a URL' }
validateEmailDomain('person@example.com')
// { valid: false, error: 'Enter domain only, not a full email address' }
validateEmailDomainList(['Example.com', 'example.COM'])
// { valid: false, error: 'Duplicate domain: example.com' }
```

### Cleanup Versus Validation

```typescript
cleanEmailDomain(' https://WWW.Example.com/path ')
// 'example.com'
validateEmailDomain(' https://WWW.Example.com/path ')
// invalid: URL and path input is rejected
```

This difference is the primary contract distinction in the module: `cleanEmailDomain` prepares a candidate, while `validateEmailDomain` decides whether input is acceptable.

## Integration Guidance

Use `validateEmailDomain` when displaying field-level feedback or before saving one domain. Use `validateEmailDomainList` when submitting an allowlist so normalization and duplicate detection are consistent across the entire list. Use `cleanEmailDomain` only when a UI needs a best-effort candidate before validation or when presenting normalized text.

A typical integration sequence is:

```mermaid
sequenceDiagram
    participant Form as "SSO settings form"
    participant Utils as "Validation Utils"
    participant Store as "Allowlist state"
    Form->>Utils: validateEmailDomainList(domains)
    Utils->>Utils: Normalize and validate each item
    Utils-->>Form: Result with error or cleanedDomains
    alt invalid input
        Form-->>Form: Show first actionable error
    else valid input
        Form->>Store: Save cleanedDomains
    end
```

Recommended caller behavior:

- Treat `valid: false` as a user-correctable input error, not as a network or service failure.
- Persist `cleanedDomain` or `cleanedDomains`, not the original casing or leading `@`.
- Do not treat syntactic validity as domain ownership or deliverability verification.
- Keep duplicate checking at the normalized value, as the module does.
- If an application needs URL cleanup, call `cleanEmailDomain` explicitly and then validate the returned value rather than assuming cleanup is validation.

## Complexity and Operational Characteristics

All functions are synchronous and side-effect free. Single-domain operations use constant additional space. List validation performs one pass over the input and uses a `Set` for normalized domains, giving expected `O(n)` time and `O(n)` additional space for a list of `n` domains.

The module has no browser, network, storage, or framework dependency. It can therefore be used in client-side validation, server-compatible shared code, and unit tests, provided callers respect the published TypeScript contracts.

## Maintenance Notes

- Keep the user-facing error wording aligned with the form that consumes it; callers may display these strings directly.
- Changes to the regular expression alter the accepted SSO allowlist syntax and should be accompanied by boundary tests for labels, TLDs, hyphens, whitespace, protocols, paths, and casing.
- Preserve the distinction between normalization and validation. Broadening cleanup without changing validation is safe only when callers still validate before persistence.
- Preserve first-error behavior in list validation unless consumers are deliberately changed to handle aggregate errors.
- The implementation currently validates syntax only. DNS, MX, ownership, and policy checks belong to a separate integration layer.

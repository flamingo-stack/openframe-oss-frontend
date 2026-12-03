# Utils Validation Utils

The Utils Validation Utils module provides small, deterministic helpers for validating and normalizing email domains. It is part of the OpenFrame Frontend Core library and supports the SSO domain allowlist workflow, where an application restricts automatic user provisioning to approved organization domains.

The module has four exported runtime functions and one exported result interface. Its implementation is intentionally dependency-free: input is checked locally, normalized when appropriate, and returned as either a boolean or a structured validation result.

## Module Scope

| Item | Details |
| --- | --- |
| Owning library | OpenFrame Frontend Core |
| Source file | `src/utils/validation-utils.ts` |
| Consuming artifact | `@flamingo-stack/openframe-frontend-core` |
| Consuming application | OpenFrame OSS Frontend applications |
| Primary use case | SSO email-domain allowlists and auto-provisioning restrictions |
| External dependencies | None |

The source implementation is maintained in the [OpenFrame OSS Library validation utilities](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/validation-utils.ts).

## Responsibilities

The Utils Validation Utils module separates three related concerns:

1. **Format checking** — `isValidEmailDomain` answers whether a string has an accepted domain shape.
2. **User-facing validation** — `validateEmailDomain` identifies common input mistakes and returns a useful error message.
3. **Collection validation** — `validateEmailDomainList` validates every entry, normalizes it, and rejects duplicates.
4. **Input cleanup** — `cleanEmailDomain` removes common presentation errors without claiming that the result is valid.

Normalization and validation are deliberately not interchangeable. `cleanEmailDomain` is useful for preparing a value for display or a subsequent validation step; callers must use `validateEmailDomain` or `isValidEmailDomain` when they need a correctness guarantee.

## Architecture Overview

The module is a pure utility layer. UI forms or SSO configuration code provide raw input, the validation functions apply checks, and the resulting normalized domains can be persisted or used by an allowlist evaluator.

```mermaid
flowchart LR
    App["OpenFrame Frontend Application"] --> Form["SSO Configuration Form"]
    Form --> Single["validateEmailDomain"]
    Form --> Many["validateEmailDomainList"]
    Single --> Format["isValidEmailDomain"]
    Many --> Single
    App --> Clean["cleanEmailDomain"]
    Single --> Result["Validation Result"]
    Many --> ListResult["Normalized Domain List"]
    Result --> Store["Allowlist Configuration"]
    ListResult --> Store
```

The implementation is supplied by the shared library rather than reimplemented in each application. This keeps domain syntax, error wording, cleanup behavior, and duplicate detection consistent across consumers.

## Exported API

### `isValidEmailDomain`

```typescript
function isValidEmailDomain(domain: string): boolean
```

`isValidEmailDomain` performs a boolean format check:

- Rejects empty values and values that are not strings at runtime.
- Trims surrounding whitespace before checking.
- Requires at least one dot and a final alphabetic top-level-domain segment of at least two characters.
- Allows alphanumeric characters and hyphens in domain labels, with a maximum label length of 63 characters.
- Rejects URL protocols, leading `@` characters, single-label domains, and malformed top-level domains because they do not match the format expression.

Examples from the documented contract include `example.com`, `sub.domain.org`, and `my-company.co.uk` as valid shapes. Values such as `http://example.com`, `@example.com`, `example`, and `.com` are invalid.

The function does not lowercase or return the normalized value. It is therefore best suited to predicates, guards, or situations where the caller already owns error presentation.

### `EmailDomainValidationResult`

```typescript
interface EmailDomainValidationResult {
  valid: boolean;
  error?: string;
  cleanedDomain?: string;
}
```

This flat result interface supports both failure and success responses:

- `valid` is always present.
- `error` is present for invalid input.
- `cleanedDomain` is present on successful single-domain validation and contains the lowercase normalized domain.

Because the interface is not a discriminated union, callers should check that `cleanedDomain` exists before using it. The list validator explicitly performs this defensive check.

### `validateEmailDomain`

```typescript
function validateEmailDomain(domain: string): EmailDomainValidationResult
```

`validateEmailDomain` is the primary entry point for form validation. It first trims the input and removes one leading `@`, allowing a user who enters `@example.com` to recover without an error. It then applies targeted checks before delegating format validation to `isValidEmailDomain`.

Validation order and messages are significant because the first matching failure is returned:

| Condition | Result |
| --- | --- |
| Missing, empty, or non-string input | `Email domain is required` |
| Protocol marker such as `https://` | `Enter email domain only (e.g., openframe.ai), not a URL` |
| An additional `@` remains | `Enter domain only, not a full email address` |
| Any space remains | `Domain cannot contain spaces` |
| A slash remains | `Enter domain only, without paths` |
| Format expression fails | `Invalid domain format (e.g., openframe.ai)` |
| All checks pass | Lowercase `cleanedDomain` and `valid: true` |

The function does not remove paths, protocols, or `www.` prefixes. Those transformations belong to `cleanEmailDomain`; using them implicitly here could hide user errors that the form should explain.

### `validateEmailDomainList`

```typescript
function validateEmailDomainList(domains: string[]): {
  valid: boolean;
  error?: string;
  cleanedDomains?: string[];
}
```

`validateEmailDomainList` validates a collection in input order and stops at the first failure. Its process is:

1. Confirm that the runtime value is an array.
2. Validate each entry with `validateEmailDomain`.
3. Require the successful result to contain a normalized `cleanedDomain`.
4. Track normalized values in a `Set`.
5. Reject a value when its normalized form has already appeared.
6. Return all normalized domains when the entire collection succeeds.

A duplicate is detected case-insensitively because single-domain validation lowercases successful values. For example, `Example.com` and `example.com` produce the same normalized key. An empty array is accepted and returns `valid: true` with an empty `cleanedDomains` array; whether an empty allowlist is meaningful is a policy decision for the caller.

Errors preserve the offending input in context, for example `Invalid domain "example": Invalid domain format (e.g., openframe.ai)` or `Duplicate domain: example.com`.

### `cleanEmailDomain`

```typescript
function cleanEmailDomain(domain: string): string
```

`cleanEmailDomain` performs best-effort cleanup and returns an empty string for missing or non-string input. It:

1. Trims surrounding whitespace.
2. Lowercases the value.
3. Removes one leading `@`.
4. Removes an `http://` or `https://` prefix.
5. Keeps only the portion before the first slash.
6. Removes a leading `www.` prefix.

It does not call `isValidEmailDomain` and can therefore return a non-empty string that is still invalid. For example, cleanup may turn a URL-like or malformed value into a simpler candidate, but only explicit validation establishes that it is suitable for an allowlist.

## Validation Flow

```mermaid
flowchart TD
    Start["Raw Domain Input"] --> Required{"Value Present?"}
    Required -->|"No"| RequiredError["Required Error"]
    Required -->|"Yes"| Trim["Trim and Remove Leading @"]
    Trim --> Protocol{"Contains Protocol?"}
    Protocol -->|"Yes"| ProtocolError["URL Error"]
    Protocol -->|"No"| EmailChar{"Contains @?"}
    EmailChar -->|"Yes"| EmailError["Email Address Error"]
    EmailChar -->|"No"| Space{"Contains Space?"}
    Space -->|"Yes"| SpaceError["Whitespace Error"]
    Space -->|"No"| Slash{"Contains Slash?"}
    Slash -->|"Yes"| SlashError["Path Error"]
    Slash -->|"No"| Shape["Check Domain Shape"]
    Shape -->|"Invalid"| ShapeError["Format Error"]
    Shape -->|"Valid"| Success["Lowercase and Return Domain"]
```

The list validator composes this single-value flow rather than duplicating its checks. That composition ensures that a list and an individual field produce the same normalization and error behavior.

## Domain Format Rules

The format predicate is based on this expression:

```typescript
/^(?!-)[A-Za-z0-9-]{1,63}(?<!-)(\.[A-Za-z0-9-]{1,63})*\.[A-Za-z]{2,}$/
```

Operationally, the expression requires:

- A first label containing one to 63 letters, digits, or hyphens.
- The first label not to begin or end with a hyphen.
- Zero or more additional dot-separated labels using the same character set.
- A final dot-separated label containing at least two letters.
- At least one dot in the complete domain.

The expression is a pragmatic application-level check, not a complete implementation of every possible DNS or internationalized-domain rule. Callers should treat it as the module's supported SSO allowlist format rather than as a universal domain-name parser.

## Component Interaction

```mermaid
sequenceDiagram
    participant User as "Administrator"
    participant Form as "SSO Domain Form"
    participant Validator as "Utils Validation Utils"
    participant Config as "Allowlist Configuration"
    User->>Form: Enter domain values
    Form->>Validator: validateEmailDomain or validateEmailDomainList
    Validator->>Validator: Normalize and check format
    Validator-->>Form: Success or first actionable error
    Form->>Config: Persist cleaned domains when valid
    Config-->>Form: Use domains for provisioning policy
```

The module does not perform persistence, network requests, authentication, or provisioning itself. It only prepares and verifies the domain values that a higher-level SSO configuration flow may store and consume.

## Usage Guidance

### Use `validateEmailDomain` for Form Fields

Use the structured validator when a user needs actionable feedback and the caller wants the normalized value after success.

```typescript
const result = validateEmailDomain(inputValue);

if (!result.valid) {
  showFieldError(result.error ?? 'Invalid email domain');
} else if (result.cleanedDomain) {
  saveDomain(result.cleanedDomain);
}
```

### Use `validateEmailDomainList` for Bulk Configuration

Use the list validator when a form represents multiple SSO domains. Persist `cleanedDomains`, not the original entries, after a successful result.

```typescript
const result = validateEmailDomainList(domainInputs);

if (!result.valid) {
  showFormError(result.error ?? 'Invalid domain list');
} else {
  saveAllowedDomains(result.cleanedDomains ?? []);
}
```

### Use `cleanEmailDomain` Only as a Non-Validating Normalizer

Use cleanup when the caller explicitly wants best-effort normalization before another operation. Do not treat a non-empty return value as proof that the domain is acceptable.

```typescript
const candidate = cleanEmailDomain(userInput);
const validation = validateEmailDomain(candidate);
```

## Error Handling And Invariants

- Invalid single-domain input never returns `cleanedDomain`.
- Successful single-domain validation returns a lowercase `cleanedDomain`.
- List validation never inserts `undefined` into `cleanedDomains`; it treats a missing normalized value as a failure.
- List validation preserves order for unique entries.
- Duplicate detection operates on normalized lowercase values.
- The first invalid list entry terminates validation, so later entries are not reported in the same call.
- Cleanup is intentionally permissive and must not be used as a substitute for validation.
- All functions are synchronous and side-effect free.

## Testing Considerations

Tests for this module should cover both the documented happy paths and the ordering of specific error messages:

- Empty strings, whitespace-only values, and non-string runtime values.
- Domains with surrounding whitespace.
- A leading `@` accepted by `validateEmailDomain` and removed from its result.
- URLs, full email addresses, spaces, paths, and malformed domain shapes.
- Subdomains, hyphenated labels, multi-part suffixes, and short or non-alphabetic TLDs.
- Uppercase input normalized to lowercase.
- Lists with valid unique values, empty arrays, invalid entries, and case-insensitive duplicates.
- Cleanup of protocols, paths, `www.`, leading `@`, and whitespace.
- The distinction between a cleaned candidate and a validated domain.

## Runtime And Dependency Boundaries

The Utils Validation Utils module is assembled into the published OpenFrame Frontend Core artifact. In this repository, the frontend consumes that shared artifact rather than owning a second implementation of these functions. The module has no NATS, GraphQL, browser-storage, or server API boundary; its only contract is the TypeScript function and result shapes described above.

This boundary makes the module safe to call from browser forms, server-rendered application code, and tests, provided the caller supplies a string or handles the runtime guard behavior consistently.

## Maintenance Notes

Changes to the regular expression, normalization order, or error wording can affect SSO configuration behavior and user-facing forms. When changing the module:

1. Preserve the distinction between cleanup and validation.
2. Update tests for both individual and list validation.
3. Check duplicate behavior after normalization.
4. Keep error messages aligned with the input mistake they describe.
5. Review consumers of the shared library before changing the exported result shape.

The implementation source and its versioned history are available in the linked OpenFrame OSS Library file above.

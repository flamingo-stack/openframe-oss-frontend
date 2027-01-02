# Generic Domain Utils

The Generic Domain Utils module provides small, deterministic helpers for identifying personal or broadly shared email and website domains. It is delivered by the `@flamingo-stack/openframe-frontend-core` package and is used by OpenFrame frontend applications through the shared utilities package.

The module does not perform network requests, DNS lookups, or domain ownership verification. Instead, it normalizes a supplied domain and compares it with a maintained allowlist of known generic providers.

## Module Position

Generic Domain Utils belongs to the shared utility layer of OpenFrame Frontend Core. It is independent of UI, storage, routing, and service code. Consumers can use it when a workflow needs to distinguish a likely personal contact address from a domain that may represent an organization.

```mermaid
flowchart LR
    App["OpenFrame Frontend Application"] --> Utils["OpenFrame Frontend Core Utilities"]
    Utils --> Domain["Generic Domain Utils"]
    Domain --> Registry["GENERIC_EMAIL_DOMAINS"]
    Domain --> Result["Boolean or Normalized Domain Result"]
```

## Responsibilities

The module has four responsibilities:

- Maintain the `GENERIC_EMAIL_DOMAINS` registry and its corresponding `GenericEmailDomain` type.
- Extract a domain portion from an email address.
- Normalize domains supplied as bare domains, URLs, or values containing a path.
- Classify email and website domains using the same generic-provider registry.

The implementation deliberately uses a finite list rather than attempting to infer whether an arbitrary domain is personal or commercial.

## Public API

### `GENERIC_EMAIL_DOMAINS`

`GENERIC_EMAIL_DOMAINS` is a readonly tuple containing recognized generic providers. The entries cover several groups:

| Group | Examples |
| --- | --- |
| Major providers | `gmail.com`, `yahoo.com`, `hotmail.com`, `outlook.com` |
| Apple services | `icloud.com`, `me.com`, `mac.com` |
| Other providers | `aol.com`, `protonmail.com`, `mail.com`, `zoho.com` |
| ISP-based addresses | `comcast.net`, `verizon.net`, `att.net`, `cox.net` |
| International providers | `qq.com`, `163.com`, `web.de`, `t-online.de` |

The tuple is also the source of the `GenericEmailDomain` union type. This keeps calls to `GENERIC_EMAIL_DOMAINS.includes` type-safe while ensuring that the runtime registry and its TypeScript type are defined together.

### `extractDomainFromEmail`

```typescript
extractDomainFromEmail(email: string): string | null
```

Extracts the substring after the first `@`-delimited portion and lowercases it.

Behavior:

- Returns `null` when the input is empty or does not contain `@`.
- Returns the portion after the first `@` when one exists.
- Lowercases the extracted value.
- Does not validate the complete email syntax.
- Does not trim whitespace or remove a URL path from the extracted value.

For example, a conventional address such as `Person@Gmail.com` produces `gmail.com`. An address with additional `@` characters is handled by the string split behavior and may produce a value containing another `@`; callers that require strict email validation should validate separately.

### `normalizeDomain`

```typescript
normalizeDomain(domain: string): string
```

Converts a domain-like value into the form used for registry comparison.

Normalization occurs in this order:

1. Convert the value to lowercase.
2. Remove a leading `http://` or `https://`.
3. Remove a leading `www.`.
4. Keep only the portion before the first `/`.
5. Trim surrounding whitespace.
6. Return an empty string for a falsy input.

The function is intentionally lightweight. It does not remove a trailing dot, strip ports, parse protocol-relative URLs, validate DNS names, or canonicalize subdomains.

Examples:

```typescript
normalizeDomain('HTTPS://WWW.Gmail.com/profile') // 'gmail.com'
normalizeDomain('  Yahoo.com  ')                  // 'yahoo.com'
normalizeDomain('https://mail.example.test/path') // 'mail.example.test'
```

### `isGenericDomain`

```typescript
isGenericDomain(domain: string): boolean
```

Normalizes the supplied value and checks for exact membership in `GENERIC_EMAIL_DOMAINS`.

This is an exact comparison. A subdomain such as `mail.gmail.com` is not treated as `gmail.com`, and a domain with a port or trailing dot is not specially canonicalized. The function is suitable for both email-domain and website-domain checks when the caller supplies a domain-like string.

### `hasGenericEmailDomain`

```typescript
hasGenericEmailDomain(email: string): boolean
```

Combines email extraction and generic-domain classification:

1. Call `extractDomainFromEmail`.
2. If extraction returns `null`, return `false`.
3. Pass the extracted domain to `isGenericDomain`.
4. Return the resulting classification.

Malformed or incomplete inputs therefore fail closed with `false`, rather than throwing an exception.

### `isGenericWebsiteDomain`

```typescript
isGenericWebsiteDomain(website: string): boolean
```

Normalizes a website-like value and applies the same exact registry check used by `isGenericDomain`. It supports values such as a bare domain or an HTTP(S) URL whose first path segment is irrelevant to classification.

The name describes the intended call site, but the classification remains provider-list based. It does not determine whether a website is active, owned by a company, or technically associated with an email provider.

## Processing Flow

```mermaid
flowchart TD
    Input["Caller Supplies Email, Domain, or Website"] --> Kind{{"Input Kind?"}}
    Kind -->|"Email"| Extract["extractDomainFromEmail"]
    Kind -->|"Domain or Website"| Normalize["normalizeDomain"]
    Extract --> Valid{{"Domain Extracted?"}}
    Valid -->|"No"| False["Return false"]
    Valid -->|"Yes"| Normalize
    Normalize --> Compare["Compare Normalized Domain With Registry"]
    Compare --> Match{{"Exact Registry Match?"}}
    Match -->|"Yes"| True["Return true"]
    Match -->|"No"| False
```

## Component Relationships

The public functions form a narrow dependency chain rather than a layered object model.

```mermaid
flowchart TD
    Registry["GENERIC_EMAIL_DOMAINS"] --> IsDomain["isGenericDomain"]
    Normalize["normalizeDomain"] --> IsDomain
    Extract["extractDomainFromEmail"] --> HasEmail["hasGenericEmailDomain"]
    IsDomain --> HasEmail
    Normalize --> Website["isGenericWebsiteDomain"]
    IsDomain --> Website
```

- `normalizeDomain` is the shared canonicalization step for domain comparisons.
- `isGenericDomain` is the central registry lookup.
- `hasGenericEmailDomain` composes extraction with the central lookup.
- `isGenericWebsiteDomain` composes normalization with the central lookup.
- `GENERIC_EMAIL_DOMAINS` is the only classification data source in the module.

## Data And Classification Model

The module has no mutable state and no external data source at runtime.

```mermaid
flowchart LR
    RawValue["Raw Input"] --> Canonicalizer["Lowercase, Remove Scheme, Remove www, Truncate Path, Trim"]
    Canonicalizer --> CanonicalDomain["Canonical Domain String"]
    CanonicalDomain --> Allowlist["Readonly Generic Domain Tuple"]
    Allowlist --> Decision["Exact Membership Decision"]
```

The result should be interpreted as “the normalized value is one of the configured generic providers,” not as proof that an individual address is personal. A person may use a custom organizational domain, and an organization may use a generic provider.

## Typical Usage

The module can be used to select a product flow, request additional organization information, or label a contact for review. A caller should treat the boolean as a heuristic and should not use it as an authorization or identity decision.

```typescript
import {
  hasGenericEmailDomain,
  isGenericWebsiteDomain,
} from '@flamingo-stack/openframe-frontend-core/utils/generic-domain-utils'

const personalEmail = hasGenericEmailDomain('person@gmail.com')
const personalWebsite = isGenericWebsiteDomain('https://www.yahoo.com/about')

if (personalEmail || personalWebsite) {
  // Apply the product's generic-provider handling.
}
```

The exact package export path should follow the consuming application's configured package exports. The source implementation is available in the [Generic Domain Utils source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/generic-domain-utils.ts).

## Edge Cases And Limitations

- Empty strings and values without `@` return `null` from `extractDomainFromEmail` and `false` from `hasGenericEmailDomain`.
- Email extraction lowercases the result but does not trim it or perform full RFC-style validation.
- URL normalization handles only HTTP and HTTPS schemes at the beginning of the input.
- `www.` is removed only when it appears at the beginning of the normalized value.
- Only the first slash-delimited segment is retained; query strings without a preceding slash are not removed.
- Exact matching means subdomains, ports, trailing dots, and other alternate spellings do not automatically match a registered provider.
- The registry is finite and must be updated when product requirements recognize another generic provider.
- Website classification reuses an email-provider registry; it is not a general corporate-domain classifier.

## Extension Guidance

When adding a provider:

1. Add its canonical lowercase domain to `GENERIC_EMAIL_DOMAINS`.
2. Place it in the comment group that best describes the provider.
3. Confirm that the value is compatible with the `GenericEmailDomain` union inferred from the tuple.
4. Test email and website inputs separately, including scheme, `www.`, path, and mixed-case variants.
5. Check whether the product should treat the provider as generic in every workflow before changing shared behavior.

Avoid adding fuzzy matching or automatic public-suffix logic inside these helpers unless the classification contract is deliberately expanded. Such changes would affect every consumer of the shared utility.

## Runtime Characteristics

- **Execution model:** synchronous and deterministic.
- **I/O:** none.
- **Network access:** none.
- **State:** immutable module-level registry plus local function values.
- **Primary cost:** linear membership lookup over the small readonly tuple.
- **Error behavior:** invalid or incomplete inputs generally produce `null` or `false`; the functions do not throw for the documented string inputs.

## Testing Considerations

Tests for this module should cover:

- Every representative provider group in `GENERIC_EMAIL_DOMAINS`.
- Mixed-case email and website inputs.
- HTTP and HTTPS URLs with `www.` prefixes and paths.
- Empty strings and values without an `@` character.
- Non-generic custom domains.
- Near matches such as subdomains, ports, and trailing-dot forms.
- The distinction between email extraction and domain normalization, since they intentionally apply different transformations.

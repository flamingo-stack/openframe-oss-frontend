# Utils Compliance Standards

The Utils Compliance Standards module defines the canonical vocabulary used to identify compliance frameworks across OpenFrame. It is a server-safe TypeScript utility supplied by `@flamingo-stack/openframe-frontend-core` and consumed by the application at the package version recorded for this repository.

The module separates stable framework identity from presentation. Each standard has a stable key, issuing body, display mark, accepted aliases, and an optional official logo identifier. The resolver accepts provider identifiers and human-entered framework names, then returns the matching canonical record.

The implementation is maintained in the [OpenFrame OSS Library source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/compliance-standards.ts).

## Module Purpose

Compliance data arrives from systems with different naming conventions. A provider may send `soc2`, an editor may enter `SOC 2 Type II`, and a standards reference may use `ISO/IEC 27001:2022`. The module resolves these forms without requiring callers to duplicate matching logic.

The module is responsible for:

- Defining the supported vocabulary in `COMPLIANCE_STANDARDS`.
- Preserving stable identity through `key`.
- Providing badge text through `body` and `mark`.
- Associating a standard with an official icon-set mark through `logo`, when one exists.
- Accepting alternate spellings through `aliases`.
- Resolving one or more candidate names with `complianceStandardForName`.
- Returning `null` for missing, empty, or unsupported names.

It does not render React components, fetch compliance data, validate an organization’s certification, or assert that a company holds a framework. It identifies only what standard a name refers to.

## Architecture Overview

The module is a data-first boundary between external compliance vocabulary and UI or application consumers.

```mermaid
flowchart LR
    External["Provider or editor input"] --> Resolver["complianceStandardForName"]
    Resolver --> Folder["Name folding"]
    Folder --> Matcher["Longest alias match"]
    Matcher --> Catalog["COMPLIANCE_STANDARDS"]
    Catalog --> Result["ComplianceStandard or null"]
    Result --> Consumer["Badge, trust center, or application logic"]
```

The catalog and resolver live in one library file. Consumers should use the exported catalog and resolver rather than recreating aliases or matching rules in application code.

## Core Components

### `ComplianceStandard`

`ComplianceStandard` is the canonical record shape:

| Property | Type | Meaning |
|---|---|---|
| `key` | `string` | Stable internal identifier, such as `soc2` or `iso27001`. |
| `body` | `string` | Issuing body printed as the small badge label, such as `AICPA` or `ISO`. |
| `mark` | `string` | Large display mark, such as `SOC 2`, `27001`, or `HIPAA`. |
| `aliases` | `readonly string[]` | Folded spellings that an input may start with. |
| `logo` | `ComplianceLogoKey \| undefined` | Official icon-set mark, when an icon is available. |

The interface is presentation-aware enough for a compliance badge but remains independent of React and rendering state.

### `COMPLIANCE_STANDARDS`

`COMPLIANCE_STANDARDS` is a readonly catalog. Its entries cover audit reports, international standards, regulations, security frameworks, and industry programs.

| Key | Body | Mark | Aliases | Logo |
|---|---|---|---|---|
| `soc1` | AICPA | SOC 1 | `soc1`, `ssae18` | — |
| `soc2` | AICPA | SOC 2 | `soc2` | `aicpa-soc2` |
| `soc3` | AICPA | SOC 3 | `soc3` | — |
| `iso27001` | ISO | 27001 | `iso27001`, `isoiec27001` | `iso-iec` |
| `iso27017` | ISO | 27017 | `iso27017`, `isoiec27017` | `iso-iec` |
| `iso27018` | ISO | 27018 | `iso27018`, `isoiec27018` | `iso-iec` |
| `iso27701` | ISO | 27701 | `iso27701`, `isoiec27701` | `iso-iec` |
| `iso42001` | ISO | 42001 | `iso42001`, `isoiec42001` | `iso-iec` |
| `iso9001` | ISO | 9001 | `iso9001` | `iso` |
| `gdpr` | EU | GDPR | `gdpr` | `eu` |
| `euaiact` | EU | AI ACT | `euaiact`, `aiact` | `eu` |
| `nis2` | EU | NIS2 | `nis2` | `eu` |
| `dora` | EU | DORA | `dora` | `eu` |
| `hipaa` | HHS | HIPAA | `hipaa` | `hhs` |
| `pcidss` | PCI | DSS | `pcidss`, `pci` | — |
| `nistcsf` | NIST | CSF | `nistcsf`, `nistcybersecurityframework` | `nist` |
| `nist80053` | NIST | 800-53 | `nist80053`, `nistsp80053` | `nist` |
| `nist800171` | NIST | 800-171 | `nist800171`, `nistsp800171` | `nist` |
| `fedramp` | US GOV | FedRAMP | `fedramp` | — |
| `cmmc` | DoD | CMMC | `cmmc` | `cmmc` |
| `ccpa` | CA | CCPA | `ccpa`, `cpra` | — |
| `hitrust` | HITRUST | CSF | `hitrust` | — |
| `csastar` | CSA | STAR | `csastar`, `star` | — |
| `cyberessentials` | NCSC | CE | `cyberessentials` | — |
| `tisax` | ENX | TISAX | `tisax` | — |

The absence of `logo` is meaningful: callers can fall back to the drawn `ComplianceBadge` instead of attempting to load an unavailable official mark.

### `ComplianceLogoKey`

The logo key is a constrained union of official marks shipped by the icon set: `aicpa-soc2`, `iso`, `iso-iec`, `nist`, `cmmc`, `eu`, and `hhs`. It is an identifier for an asset, not a URL and not a claim that the current organization has earned the associated standard.

### `complianceStandardForName`

`complianceStandardForName` has the following conceptual signature:

```typescript
complianceStandardForName(
  ...names: ReadonlyArray<string | null | undefined>
): ComplianceStandard | null
```

It examines names from left to right and returns the first candidate that resolves. Each candidate is folded by lowercasing and removing every character that is not an ASCII letter or digit. The folded value is then compared with every alias.

## Resolution Algorithm

The resolver uses two internal operations: `foldStandardName` and `standardForFolded`.

```mermaid
flowchart TD
    Start["Candidate names"] --> Next["Read names in order"]
    Next --> Fold["Lowercase and remove non alphanumeric characters"]
    Fold --> Empty{"Folded name empty?"}
    Empty -->|"Yes"| Next
    Empty -->|"No"| Prefix["Find aliases that are prefixes"]
    Prefix --> Longest["Keep the longest matching alias"]
    Longest --> Found{"Standard found?"}
    Found -->|"Yes"| Return["Return canonical record"]
    Found -->|"No"| Next
    Next --> Exhausted{"Names exhausted?"}
    Exhausted -->|"Yes"| Null["Return null"]
```

### Name Folding

Folding is deliberately simple and deterministic:

- `SOC 2 Type II` becomes `soc2typeii`.
- `ISO/IEC 27001:2022` becomes `isoiec270012022`.
- Case, spaces, slashes, punctuation, and separators do not affect matching.
- Only ASCII letters and digits remain.

Because matching is prefix-based, descriptive suffixes are supported. For example, `SOC 2 Type II` starts with `soc2`, so it resolves to `soc2`.

### Longest Alias Wins

When aliases overlap, the resolver selects the longest matching alias. This prevents a broad alias from capturing a more specific framework. The rule is especially important for ISO and NIST entries, where multiple names share a prefix.

For example, an input beginning with `isoiec27001` resolves to `iso27001`, not a shorter or less specific ISO entry. The same mechanism ensures that aliases such as `nistcybersecurityframework` remain distinct from other NIST names.

### Multiple Candidate Names

Callers may pass several possible fields, such as a provider identifier followed by a display name. The function returns the first resolvable candidate. `null` and `undefined` are treated as empty candidates and skipped.

## Data Flow

```mermaid
sequenceDiagram
    participant Source as External source
    participant App as Application consumer
    participant Resolver as Compliance resolver
    participant Catalog as Compliance catalog
    Source->>App: Provide standard id or display name
    App->>Resolver: Pass one or more candidate names
    Resolver->>Resolver: Fold candidate
    Resolver->>Catalog: Compare folded value with aliases
    Catalog-->>Resolver: Return longest matching standard
    Resolver-->>App: Return record or null
    App->>App: Render badge or choose fallback
```

The resolver has no I/O boundary. All work is local and synchronous, so it can be used in browser code, server code, tests, and serialization paths without a runtime provider.

## Usage Guidance

Use the resolver when input originates outside the catalog or when the same field may contain several naming forms. Use the catalog directly when a caller needs to enumerate supported standards or build a selector.

```typescript
import {
  COMPLIANCE_STANDARDS,
  complianceStandardForName,
} from '@flamingo-stack/openframe-frontend-core'

const standard = complianceStandardForName('SOC 2 Type II', null)

if (standard) {
  console.log(standard.key, standard.body, standard.mark)
}

const availableKeys = COMPLIANCE_STANDARDS.map((entry) => entry.key)
```

Recommended consumer behavior:

1. Pass the most authoritative identifier first.
2. Pass a display name as a fallback when available.
3. Check for `null` before reading the returned record.
4. Use `key` for persistence and comparisons.
5. Use `body`, `mark`, and `logo` for presentation.
6. Treat an absent logo as a normal fallback case.

## Edge Cases And Limitations

- Empty strings resolve to `null`.
- `null` and `undefined` candidates are safe and resolve to no match.
- Unsupported names resolve to `null`; the function does not throw.
- Matching is prefix-based, so an input beginning with a known alias can resolve even when it contains a suffix.
- Matching is not fuzzy. Misspellings that do not fold to a known alias remain unresolved.
- Aliases are ASCII-oriented because folding removes non-ASCII characters.
- The catalog does not encode certification status, dates, scope, evidence, or organization-specific applicability.
- A logo entry identifies an available asset; it does not represent legal ownership or certification.

## Extension Guidelines

Add a catalog entry when a new standard must be recognized consistently across the application. Keep the following invariants:

- Choose a stable, lowercase key that will not need to change for presentation reasons.
- Use the issuing body in `body` and the short visible mark in `mark`.
- Add folded aliases without punctuation, spaces, or separators.
- Include aliases for provider identifiers and common display-name prefixes.
- Use the longest meaningful alias when overlapping names are possible.
- Add `logo` only when the corresponding official mark is actually present in the icon set.
- Preserve the readonly catalog shape and server-safe implementation.

When changing aliases, test both the intended match and nearby standards with shared prefixes. When changing a key or display mark, inspect consumers that persist keys or render compliance badges before merging.

## Testing Considerations

Tests for this module should cover:

- Direct aliases such as `soc2` and `gdpr`.
- Punctuation and case folding, such as `ISO/IEC 27001:2022`.
- Descriptive suffixes, such as `SOC 2 Type II`.
- Longest-alias behavior for overlapping ISO and NIST names.
- Multiple candidates where the first is absent and the second resolves.
- Multiple candidates where an earlier candidate resolves and later candidates must not be selected.
- Empty, `null`, `undefined`, and unknown values.
- Catalog entries with and without `logo`.

## Operational Summary

```mermaid
flowchart LR
    Input["Uncontrolled framework name"] --> Normalize["Fold spelling"]
    Normalize --> Identify["Resolve canonical key"]
    Identify --> Present["Use body, mark, and logo"]
    Identify --> Unknown["Fallback for null"]
```

Utils Compliance Standards is intentionally narrow: it centralizes vocabulary and deterministic identity resolution, while consuming modules remain responsible for data retrieval, authorization, certification claims, and visual rendering.

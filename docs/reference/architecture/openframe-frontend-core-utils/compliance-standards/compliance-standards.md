# Compliance Standards

The Compliance Standards module provides the canonical vocabulary for compliance frameworks used by OpenFrame frontend applications. It maps framework names and external system identifiers to a stable key, issuing body, display mark, and optional official logo key.

The module is a server-safe TypeScript utility from the OpenFrame frontend core library. It contains no React or browser-specific behavior, so it can be shared by data transformation, rendering, and server-side code.

**Source:** [compliance-standards.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/compliance-standards.ts) in the OpenFrame OSS Library.

## Purpose And Scope

Compliance data may arrive from different providers with different spellings. For example, one provider can identify a framework as `soc2`, while a Trust Center editor may enter `SOC 2 Type II`. Compliance Standards normalizes these values without requiring every consumer to maintain its own lookup table.

The module supports four related concerns:

- A single ordered registry of supported standards.
- Stable identifiers for application logic.
- Human-readable issuing-body and mark values for badges and other presentation surfaces.
- Optional logo identifiers for standards with an official mark in the shared icon set.

It does not validate whether an organization actually holds a certification, determine a framework's legal applicability, or retrieve compliance evidence. It only identifies a known standard from supplied names.

## Architecture Overview

Compliance Standards is a small, dependency-free vocabulary layer. Consumers provide one or more possible names, the resolver folds each name, and the registry returns the first recognized standard. Presentation code can then use the returned metadata to render a badge or select a logo.

```mermaid
flowchart LR
    SourceData["Provider Or Editor Name"] --> Resolver["complianceStandardForName"]
    Resolver --> Folding["Lowercase And Remove Non-Alphanumeric Characters"]
    Folding --> Matching["Longest Alias Prefix Match"]
    Matching --> Registry["COMPLIANCE_STANDARDS"]
    Registry --> Metadata["ComplianceStandard Metadata"]
    Metadata --> Badge["Badge Or Logo Presentation"]
```

## Core Components

### Compliance Standard

`ComplianceStandard` is the metadata contract for one supported framework.

| Property | Type | Meaning |
| --- | --- | --- |
| `key` | `string` | Stable application identifier, such as `soc2` or `iso27001`. |
| `body` | `string` | Issuing body printed on the badge ring, such as `AICPA`, `ISO`, or `EU`. |
| `mark` | `string` | Large display mark, such as `SOC 2`, `27001`, or `HIPAA`. |
| `aliases` | `readonly string[]` | Folded prefixes accepted by the resolver. |
| `logo` | `ComplianceLogoKey` or absent | Official logo key when a corresponding icon is shipped. |

The interface intentionally keeps `key`, `body`, and `mark` as strings. This permits the registry to represent standards with different naming conventions while keeping the consumer contract uniform.

### Compliance Logo Key

The `ComplianceLogoKey` union identifies the official marks available from the shared `icons-v2/compliance-logos` icon set:

- `aicpa-soc2`
- `iso`
- `iso-iec`
- `nist`
- `cmmc`
- `eu`
- `hhs`

A standard without `logo` should use the application's drawn `ComplianceBadge` rather than assuming an icon exists.

### COMPLIANCE_STANDARDS

`COMPLIANCE_STANDARDS` is a readonly ordered registry. It is the source of truth for supported standards and their aliases.

The order is significant when aliases overlap. The resolver evaluates every alias and retains the match with the greatest alias length. The registry is therefore safe for related identifiers such as `iso27001` and `iso27017`, because the complete alias is considered rather than a shorter generic prefix.

### complianceStandardForName

`complianceStandardForName(...names)` accepts any number of nullable or undefined names and returns either a `ComplianceStandard` or `null`.

Its input precedence is positional:

1. Process each supplied name from left to right.
2. Fold the current name by lowercasing it and removing every character other than ASCII letters and digits.
3. Find aliases that are prefixes of the folded value.
4. Select the longest matching alias for that name.
5. Return immediately when a name produces a match.
6. Return `null` when no supplied name matches.

This allows callers to provide a preferred display name followed by a provider-specific identifier without writing fallback logic themselves.

## Supported Standards

The following entries are currently registered.

| Key | Issuing Body | Mark | Aliases | Logo |
| --- | --- | --- | --- | --- |
| `soc1` | AICPA | SOC 1 | `soc1`, `ssae18` | Drawn badge |
| `soc2` | AICPA | SOC 2 | `soc2` | `aicpa-soc2` |
| `soc3` | AICPA | SOC 3 | `soc3` | Drawn badge |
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
| `pcidss` | PCI | DSS | `pcidss`, `pci` | Drawn badge |
| `nistcsf` | NIST | CSF | `nistcsf`, `nistcybersecurityframework` | `nist` |
| `nist80053` | NIST | 800-53 | `nist80053`, `nistsp80053` | `nist` |
| `nist800171` | NIST | 800-171 | `nist800171`, `nistsp800171` | `nist` |
| `fedramp` | US GOV | FedRAMP | `fedramp` | Drawn badge |
| `cmmc` | DoD | CMMC | `cmmc` | `cmmc` |
| `ccpa` | CA | CCPA | `ccpa`, `cpra` | Drawn badge |
| `hitrust` | HITRUST | CSF | `hitrust` | Drawn badge |
| `csastar` | CSA | STAR | `csastar`, `star` | Drawn badge |
| `cyberessentials` | NCSC | CE | `cyberessentials` | Drawn badge |
| `tisax` | ENX | TISAX | `tisax` | Drawn badge |

## Name Normalization And Matching

### Folding Rules

The private folding step applies two transformations:

- Convert the input to lowercase.
- Remove all characters that are not ASCII letters or digits.

Consequently, punctuation, spaces, slashes, and colons do not affect matching. Examples include:

| Input | Folded Value | Result |
| --- | --- | --- |
| `SOC 2 Type II` | `soc2typeii` | `soc2` |
| `ISO/IEC 27001:2022` | `isoiec270012022` | `iso27001` |
| `NIST Cybersecurity Framework` | `nistcybersecurityframework` | `nistcsf` |
| `PCI-DSS` | `pcidss` | `pcidss` |

The resolver uses prefix matching, not exact matching. Therefore, a recognized standard can include a type, edition, year, or other suffix after its alias.

### Longest Alias Wins

For each folded name, `standardForFolded` checks all aliases and keeps the match with the greatest length. This prevents a broad alias from winning when a more specific alias also matches.

```mermaid
flowchart TD
    Input["ISO/IEC 27017"] --> Fold["isoiec27017"]
    Fold --> Candidates["Compare All Registered Aliases"]
    Candidates --> Specific["isoiec27017 Matches"]
    Candidates --> Other["Shorter Or Non-Matching Aliases"]
    Specific --> Result["Return iso27017"]
    Other --> Result
```

### Multiple Names And Fallbacks

The resolver accepts `string | null | undefined` values. Empty, null, and undefined values are folded to an empty string and skipped. A later name is considered only if earlier names do not resolve.

```typescript
const standard = complianceStandardForName(
  providerDisplayName,
  providerStandardId,
  fallbackName,
);

if (standard) {
  console.log(standard.key, standard.body, standard.mark);
}
```

The function returns the same registry object rather than constructing a new metadata object. Consumers can safely use its fields for rendering, logging, or downstream mapping.

## Runtime Data Flow

```mermaid
sequenceDiagram
    participant Consumer as Consumer
    participant Resolver as Resolver
    participant Registry as Registry
    Consumer->>Resolver: Supply one or more names
    Resolver->>Resolver: Fold current name
    Resolver->>Registry: Compare folded value with aliases
    Registry-->>Resolver: Return longest matching standard
    Resolver-->>Consumer: Return metadata or null
    Consumer->>Consumer: Render mark or select logo
```

## Typical Integration Pattern

A consumer generally follows this sequence:

1. Collect the display name and any provider-specific identifier.
2. Pass the values to `complianceStandardForName` in preferred order.
3. Treat `null` as an unknown or unsupported standard.
4. Use `body` and `mark` for text presentation.
5. Use `logo` only when present, otherwise render the standard drawn badge.
6. Use `key` for stable comparisons, storage, or analytics labels.

```typescript
const standard = complianceStandardForName(
  framework.name,
  framework.standard,
);

const badgeData = standard
  ? {
      key: standard.key,
      issuer: standard.body,
      label: standard.mark,
      logo: standard.logo ?? null,
    }
  : null;
```

The module does not define the `framework` object or the badge component. Those consumers remain responsible for their own data shape and rendering behavior.

## Component Interaction

```mermaid
classDiagram
    class ComplianceStandard {
        +string key
        +string body
        +string mark
        +readonly string[] aliases
        +ComplianceLogoKey logo
    }
    class COMPLIANCE_STANDARDS {
        +readonly ComplianceStandard[] registry
    }
    class complianceStandardForName {
        +ComplianceStandard or null resolve(names)
    }
    complianceStandardForName ..> COMPLIANCE_STANDARDS : searches
    COMPLIANCE_STANDARDS o-- ComplianceStandard : contains
```

## Edge Cases And Guarantees

- **Unknown values:** Any value without a matching alias returns `null`.
- **Missing values:** Null and undefined names are accepted and do not throw.
- **Formatting differences:** Spaces, punctuation, slash separators, and colons are ignored during folding.
- **Suffixes:** Names such as `SOC 2 Type II` match because the alias only needs to be a prefix.
- **Alias collisions:** The longest matching alias wins within a folded name.
- **Name precedence:** The first supplied name that resolves wins, even if a later name would resolve to a different standard.
- **Logo availability:** `logo` is optional. Its absence means the consumer must use a fallback presentation, not that the standard is unsupported.
- **Immutability:** The registry and alias collections are declared readonly at the TypeScript type level.

## Maintenance Guidance

When adding or changing a standard:

1. Choose a stable lowercase `key` that is not reused.
2. Set `body` to the issuing body shown in the badge treatment.
3. Set `mark` to the large display text.
4. Add folded aliases that cover known provider IDs and human-entered spellings.
5. Keep aliases specific enough to avoid unintended prefix matches.
6. Add a `logo` only when the referenced official mark exists in the shared icon set.
7. Consider alias length and registry behavior when introducing related standards.
8. Verify unknown values still return `null` and that fallback name ordering remains intentional.

The registry is presentation-adjacent but not a certification database. Changes should preserve the distinction between recognizing a framework name and asserting compliance status.

## Summary

Compliance Standards centralizes framework naming and badge metadata for OpenFrame frontend applications. `COMPLIANCE_STANDARDS` defines the supported vocabulary, `ComplianceStandard` describes each entry, and `complianceStandardForName` provides tolerant, deterministic resolution across provider IDs and human-readable names. The result gives consumers stable identity and presentation metadata while leaving evidence, certification status, and UI rendering to the surrounding application.

# Ui Compliance Badge

The Ui Compliance Badge module provides a small, theme-aware React presentation layer for compliance frameworks. It resolves one or more framework names to a canonical compliance standard, renders an official framework mark when the icon set provides one, and otherwise renders a neutral text badge inside a circular ring.

The module is implemented by the OpenFrame Frontend Core artifact and consumed by this application's frontend at runtime. Its source is [`compliance-badge.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/compliance-badge.tsx).

## Purpose and Scope

Ui Compliance Badge separates compliance-standard recognition from visual presentation:

- `ComplianceLogo` is the integration component. It accepts several possible names, resolves the first recognized name, and chooses the best available visual representation.
- `ComplianceBadge` is the fallback renderer. It draws a plain, theme-aware circular badge for standards without a shipped official mark.
- `COMPLIANCE_LOGOS` maps the logo identifiers in the standard catalog to generated icon components.
- `COMPLIANCE_LOGO_SIZE_CLASS` exposes the shared large tile size used by both official and drawn marks, including loading skeletons elsewhere in the design system.

The component does not verify that an organization has achieved a framework, fetch compliance data, or link to certification evidence. It only presents a standard that the caller has already selected.

## Architecture Overview

The module is a thin adapter between application-provided names, the shared compliance catalog, and generated logo assets.

```mermaid
flowchart LR
    Caller["Application Caller"] --> Logo["ComplianceLogo"]
    Logo --> Resolver["complianceStandardForName"]
    Resolver --> Catalog["COMPLIANCE_STANDARDS"]
    Logo --> Decision{"Official Mark Available?"}
    Decision -->|"Yes"| Icons["Generated Compliance Icons"]
    Decision -->|"No"| Badge["ComplianceBadge"]
    Icons --> Surface["40px Theme-Aware Surface"]
    Badge --> Surface
    Decision -->|"No Standard"| Fallback["Caller Fallback"]
```

The source file belongs to `@flamingo-stack/openframe-frontend-core`, which this repository consumes at the pinned package-preview version recorded in the repository ecosystem metadata. The logo component therefore runs as library code inside the application's React tree rather than as a standalone service.

## Component Relationships

### ComplianceLogo

`ComplianceLogo` accepts the following props:

| Prop | Type | Default | Behavior |
| --- | --- | --- | --- |
| `names` | `ReadonlyArray<string \| null \| undefined>` | Required | Candidate framework identifiers, ordered from best to least preferred. |
| `fallback` | `ReactNode` | `null` | Rendered when none of the candidate names resolves to a known standard. |
| `className` | `string` | Undefined | Added to the rendered logo surface or drawn badge. |

The intended input order is the most authoritative source first, followed by display-oriented alternatives. For example, a provider-specific identifier can precede a human-readable framework name. The resolver examines candidates in order and returns the first recognized standard.

When a standard has a `logo` value, `ComplianceLogo` renders the corresponding generated icon inside a `span`. When no official logo is available, it delegates to `ComplianceBadge`.

### ComplianceBadge

`ComplianceBadge` accepts a canonical `ComplianceStandard` and an optional `className`:

| Prop | Type | Behavior |
| --- | --- | --- |
| `standard` | `ComplianceStandard` | Supplies the issuing body and visible mark. |
| `className` | `string` | Extends the shared badge class list. |

It renders a 40-by-40 SVG with a circular card-colored background, a secondary-colored outline, and the standard mark centered inside. The accessible name combines the issuing body and mark, such as `PCI DSS` or `US GOV FedRAMP`.

### Shared Size Contract

`COMPLIANCE_LOGO_SIZE_CLASS` is assigned `TILE_SIZE.lg`. Both the generated-logo branch and the drawn-badge branch use this class, so callers can size and align either representation consistently. The official icon receives `size-full`, ensuring the caller's size class controls the visible mark as well as its containing frame.

## Standard Resolution

The resolver dependency defines a `ComplianceStandard` as:

| Field | Meaning |
| --- | --- |
| `key` | Stable internal identifier, such as `soc2` or `hipaa`. |
| `body` | Issuing body or authority shown in accessible text. |
| `mark` | Large visible framework mark. |
| `aliases` | Folded spellings that can identify the standard. |
| `logo` | Optional generated-logo key. Its absence selects the drawn badge. |

`complianceStandardForName` folds each non-null candidate and returns the first matching catalog entry. Empty, null, undefined, and unknown candidates do not throw; if every candidate is unknown, the function returns `null` and `ComplianceLogo` renders `fallback`.

The catalog currently covers standards including SOC 1, SOC 2, SOC 3, ISO 27001-family frameworks, GDPR, the EU AI Act, NIS2, DORA, HIPAA, PCI DSS, NIST frameworks, FedRAMP, CMMC, CCPA, HITRUST, CSA STAR, Cyber Essentials, and TISAX. This list is maintained by the shared `utils/compliance-standards` module rather than duplicated in the badge component.

```mermaid
flowchart TD
    Start["Candidate Names"] --> Iterate["Inspect Names in Order"]
    Iterate --> Normalize["Fold Candidate Name"]
    Normalize --> Match{"Catalog Match?"}
    Match -->|"No"| More{"More Candidates?"}
    More -->|"Yes"| Iterate
    More -->|"No"| Unknown["Render Fallback"]
    Match -->|"Yes"| Standard["Canonical Compliance Standard"]
    Standard --> LogoCheck{"Standard Has Official Logo?"}
    LogoCheck -->|"Yes"| Official["Render Official Icon"]
    LogoCheck -->|"No"| Drawn["Render ComplianceBadge"]
```

## Rendering Flow

The rendering path is deterministic and has no asynchronous work:

1. The caller supplies candidate names.
2. `ComplianceLogo` passes those names to `complianceStandardForName`.
3. An unresolved set renders the caller-provided fallback, or nothing when the fallback remains `null`.
4. A resolved standard with a logo key selects an icon from `COMPLIANCE_LOGOS`.
5. A resolved standard without a logo key renders `ComplianceBadge`.
6. The selected output receives the shared large tile size and any caller class name.

```mermaid
sequenceDiagram
    participant Caller as Application Caller
    participant Logo as ComplianceLogo
    participant Resolver as Standard Resolver
    participant Catalog as Standards Catalog
    participant View as Rendered Surface
    Caller->>Logo: Provide candidate names
    Logo->>Resolver: Resolve names in order
    Resolver->>Catalog: Compare folded aliases
    Catalog-->>Resolver: Standard or no match
    alt Standard is unknown
        Resolver-->>Logo: null
        Logo-->>View: Render fallback
    else Official mark exists
        Resolver-->>Logo: Standard with logo key
        Logo-->>View: Render generated official icon
    else No official mark exists
        Resolver-->>Logo: Standard without logo key
        Logo-->>View: Render circular text badge
    end
```

## Visual and Accessibility Behavior

### Theme Adaptation

The drawn badge uses design-system CSS variables rather than fixed colors:

- `var(--color-bg-card)` fills the ring interior.
- `var(--color-text-secondary)` draws the ring outline.
- `var(--color-text-primary)` renders the mark.
- `var(--font-family-heading)` controls the mark typography.

This allows the fallback badge to remain legible across supported themes without maintaining separate light and dark variants.

### Mark Fitting

The private `markFontSize` helper scales the text based on mark length:

- Four characters or fewer use `10` pixels.
- Five characters use `8.5` pixels.
- Longer marks use `7` pixels.

This keeps marks such as `HIPAA` and `800-171` inside the 40-pixel ring. The helper changes typography only; it does not alter the outer badge dimensions.

### Accessible Naming

The drawn SVG uses `role="img"` and an `aria-label` containing the issuing body and mark. The official-logo wrapper uses the same accessible naming and marks the nested generated SVG as hidden from assistive technology. This prevents duplicate announcements while preserving a meaningful name for the complete logo.

The issuing body is intentionally kept in the accessible name rather than rendered as a second visible line. At the badge's compact size, a second line would be difficult to read and could make the mark resemble an issuer seal. The drawn mark represents the framework name, not an imitation certification seal.

## Data and Dependency Boundaries

Ui Compliance Badge has no network calls, local state, side effects, or persistence. Its runtime inputs and outputs are summarized below.

| Boundary | Responsibility |
| --- | --- |
| Caller | Supplies candidate names, optional fallback, and optional styling. |
| Compliance standards utility | Normalizes names and returns a canonical standard. |
| Generated compliance icons | Supplies official marks for standards with registered logo keys. |
| Design-system sizing and class utilities | Provide the shared tile size and class composition. |
| Rendered UI | Displays an icon, drawn badge, or fallback node. |

```mermaid
flowchart LR
    Inputs["Names and Props"] --> Logic["Pure Resolution and Selection"]
    Catalog["Compliance Catalog"] --> Logic
    Assets["Generated Logo Assets"] --> Logic
    Tokens["ODS Color and Font Tokens"] --> Logic
    Logic --> Output["React Node"]
```

The component imports `TILE_SIZE` for sizing and `cn` for class composition. It imports `ComplianceStandard`, `ComplianceLogoKey`, `COMPLIANCE_STANDARDS`, and `complianceStandardForName` from the shared compliance-standards utility. The icon imports are generated compliance-logo components, including AICPA SOC 2, ISO, ISO/IEC, NIST, CMMC, EU, and HHS marks.

## Usage Guidance

Use `ComplianceLogo` when the input may contain provider-specific identifiers, aliases, or display names:

```tsx
<ComplianceLogo
  names={[providerStandardId, displayName]}
  fallback={<span>Unknown framework</span>}
  className="size-10"
/>
```

Use `ComplianceBadge` when the application already has a canonical `ComplianceStandard` and must intentionally render the neutral drawn representation:

```tsx
<ComplianceBadge standard={standard} className="size-10" />
```

Recommended integration practices:

- Put the most stable or authoritative identifier first in `names`.
- Include a human-readable name as a later candidate when upstream systems use opaque identifiers.
- Supply a meaningful fallback when an unknown framework should remain visible in a list or detail view.
- Treat a rendered badge as descriptive UI, not evidence that a customer or service is certified.
- Avoid replacing the shared size contract with unrelated dimensions unless the surrounding layout requires it.

## Failure and Edge Cases

| Situation | Result |
| --- | --- |
| `names` contains null or undefined values | Those candidates are ignored safely. |
| `names` contains only unknown values | `fallback` is returned; the default is no rendered node. |
| A known standard has no `logo` key | The circular `ComplianceBadge` is used. |
| A known standard has an official logo | The generated icon is used and the nested icon is hidden from assistive technology. |
| A long mark is used by the drawn badge | Font size is reduced to keep the mark within the ring. |
| Caller supplies `className` | It is merged with the shared size and shrink classes. |

## Testing and Maintenance Considerations

Because the module is synchronous and presentational, tests should focus on observable selection and accessibility behavior:

1. A recognized alias resolves to the expected standard.
2. Multiple names prefer the first recognized candidate.
3. Unknown names render the supplied fallback.
4. Standards with official logo keys render the official-logo branch.
5. Standards without official logo keys render the circular text branch.
6. Both branches expose the expected accessible name and do not double-announce nested SVG content.
7. Long marks use the compact font-size rules while preserving the shared logo dimensions.
8. Theme token usage remains intact for the drawn branch.

When adding a framework, update the shared compliance-standard catalog and generated logo mapping together where applicable. Do not duplicate alias matching inside `ComplianceLogo`; keeping resolution in the utility ensures all consumers use the same canonical standards and fallback behavior.

## Source References

- [Ui Compliance Badge source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/compliance-badge.tsx)
- [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib)

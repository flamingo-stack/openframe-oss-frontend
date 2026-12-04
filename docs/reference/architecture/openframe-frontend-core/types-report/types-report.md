# Types Report

The Types Report module defines the TypeScript contracts used to create, store, and present margin-analysis reports. It is delivered by the `@flamingo-stack/openframe-frontend-core` package and is consumed at runtime by applications in OpenFrame OSS Frontend.

The module is intentionally data-oriented: it does not calculate margins, fetch vendors, generate AI recommendations, or render report cards. Instead, it provides the shared shapes that keep those operations consistent across the margin-analysis wizard, data-access utilities, report APIs, and presentation layers.

## Module Scope

The Types Report module contains five primary exported interfaces and two supporting type aliases:

| Export | Role |
| --- | --- |
| `MarginReportCostStructure` | Summarizes current cost, alternative cost, and savings. |
| `MarginReportReplacementEntry` | Describes one current-vendor to alternative-vendor replacement. |
| `MarginReportRecommendation` | Represents one strategic or OpenFrame recommendation card. |
| `MarginReport` | Represents the generated report returned to the application. |
| `CreateMarginReportPayload` | Describes the input sent when report generation is triggered. |
| `MarginReportVendor` | A vendor shape suitable for embedded report rows, excluding audit columns. |
| `StackSlugMap` | Maps category slugs to subcategory slugs and selected vendor slugs. |

The canonical implementation is [`src/types/report.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/report.ts) in the OpenFrame OSS Library.

## Architectural Position

Types Report sits at the boundary between stack configuration, report generation, and report presentation. The frontend supplies an MSP profile, optional user context, a selected stack, and alternative-vendor mappings. A report-producing service can then return normalized cost data, vendor replacements, and recommendation cards using the same contracts.

```mermaid
flowchart LR
    Wizard["Margin Analysis Wizard"] -->|"CreateMarginReportPayload"| Generator["Report Generation Service"]
    Generator -->|"MarginReport"| ReportState["Report State or DAL"]
    ReportState --> Cost["Cost Structure"]
    ReportState --> Replacements["Vendor Replacements"]
    ReportState --> Recommendations["Recommendation Cards"]
    Cost --> Presentation["Report Presentation"]
    Replacements --> Presentation
    Recommendations --> Presentation
    StackTypes["Stack, MSP, User, and Vendor Types"] --> Wizard
    StackTypes --> Generator
```

## Dependency Model

The module imports domain types from neighboring type modules in the same library:

- `MSP`, `StackVendorSelection`, and `UserStack` come from the stack type definitions.
- `UserProfile` comes from the user type definitions.
- `Vendor` supplies the base vendor shape used to derive `MarginReportVendor`.

The module therefore reuses existing domain contracts instead of defining report-specific copies of an MSP, stack, user, or vendor. The frontend package consumes these definitions through the pinned `@flamingo-stack/openframe-frontend-core` preview artifact.

```mermaid
flowchart TD
    Report["Types Report"] --> Stack["Stack Types"]
    Report --> User["User Types"]
    Report --> Vendor["Vendor Types"]
    Stack --> MSP["MSP"]
    Stack --> Selection["StackVendorSelection"]
    Stack --> UserStack["UserStack"]
    User --> UserProfile["UserProfile"]
    Vendor --> VendorBase["Vendor"]
    VendorBase --> ReportVendor["MarginReportVendor"]
```

## Core Data Structures

### Margin Report Cost Structure

`MarginReportCostStructure` is the smallest reusable value object in the module. It contains three numeric totals:

- `total_current`: the cost associated with the current vendor selections.
- `total_alternative`: the cost associated with the proposed alternative selections.
- `total_savings`: the calculated difference represented as savings.

The type does not prescribe currency, precision, billing interval, or formatting. Those concerns remain with the calculation and presentation layers.

```typescript
interface MarginReportCostStructure {
  total_current: number;
  total_alternative: number;
  total_savings: number;
}
```

### Margin Report Vendor

`MarginReportVendor` is a derived type:

```typescript
type MarginReportVendor = Omit<Vendor, 'created_by' | 'updated_by'>;
```

It models the lightweight vendor record embedded in a report replacement. The two audit fields are deliberately excluded because the report-facing vendor lookup does not include them. Other vendor properties remain available, including the vendor identifier, title, slug, descriptive fields, timestamps, and optional vendor relations.

This derivation keeps the embedded report shape aligned with the vendor domain model. If the base `Vendor` contract changes, the report vendor shape changes with it rather than silently diverging.

### Margin Report Replacement Entry

`MarginReportReplacementEntry` describes one proposed substitution:

```typescript
interface MarginReportReplacementEntry {
  current_vendor: MarginReportVendor | null;
  alternative_vendor: MarginReportVendor | null;
  cost_structure: MarginReportCostStructure;
}
```

Both vendor fields are nullable because a stack slot may have no current vendor, no proposed alternative, or both. The cost structure remains present so consumers can represent the financial effect of an incomplete or one-sided replacement row without using a second response shape.

### Margin Report Recommendation

`MarginReportRecommendation` is the shared card model for generated advice:

```typescript
interface MarginReportRecommendation {
  title: string;
  body: string;
  metric_label?: string | null;
  metric_value?: string | null;
  icon?: string | null;
}
```

The required `title` and `body` fields provide the primary recommendation content. The optional metric fields support a highlighted value such as a savings percentage or estimated impact. `icon` is an optional glyph name used by OpenFrame recommendation cards.

Optional fields explicitly allow `null` in addition to being absent. Consumers should treat both states as “no supplementary presentation data” and should not assume that every recommendation has a metric or icon.

### Stack Slug Map

`StackSlugMap` captures the vendor selections used to build a report request:

```typescript
type StackSlugMap = Record<string, Record<string, string | null>>;
```

The nesting is:

```text
category slug → subcategory slug → vendor slug or null
```

A `null` vendor slug represents an empty slot left by the wizard. The map uses strings rather than numeric identifiers because the report trigger operates on the stable category, subcategory, and vendor slug vocabulary used by stack-building flows.

### Margin Report

`MarginReport` is the generated report envelope:

```typescript
interface MarginReport {
  id: string;
  cost_structure: MarginReportCostStructure;
  strategic_recommendations: MarginReportRecommendation[];
  openframe_recommendations: MarginReportRecommendation[];
  replacements: MarginReportReplacementEntry[];
  msp_profile?: MSP;
  share_token?: string;
  is_public?: boolean;
  created_at: string;
}
```

Its fields fall into four groups:

1. **Identity and lifecycle**: `id` and `created_at` identify the generated report.
2. **Financial summary**: `cost_structure` provides the aggregate totals.
3. **Advice and substitutions**: `strategic_recommendations`, `openframe_recommendations`, and `replacements` provide the report content.
4. **Sharing context**: `msp_profile`, `share_token`, and `is_public` support optional association with an MSP and optional public sharing.

The two recommendation arrays are separate by design. Strategic recommendations and OpenFrame recommendations can be displayed independently while retaining the same card contract.

## Report Creation Payload

`CreateMarginReportPayload` describes the request assembled by the margin-analysis wizard:

```typescript
interface CreateMarginReportPayload {
  mspProfile: MSP;
  user?: UserProfile;
  stack: UserStack;
  currentStack: StackSlugMap;
  manualAltMap: StackSlugMap;
  aiAltMap: StackSlugMap;
  stackVendorsToSlugs: StackVendorSelection[];
}
```

### Input Responsibilities

- `mspProfile` identifies the MSP context and is required for report generation.
- `user` optionally provides the requesting user’s profile context.
- `stack` supplies the selected user stack and its vendor selections.
- `currentStack` records the current category and subcategory vendor mapping.
- `manualAltMap` records alternatives selected explicitly by the user.
- `aiAltMap` records alternatives proposed or selected through AI-assisted flows.
- `stackVendorsToSlugs` provides the vendor-selection records associated with the stack.

The payload preserves manual and AI alternatives separately. This distinction allows downstream logic to explain where an alternative came from, apply different validation rules, or display different labels without changing the report response model.

## Data Flow

```mermaid
sequenceDiagram
    participant User as "User"
    participant Wizard as "Margin Analysis Wizard"
    participant API as "Report Generation Service"
    participant Report as "Margin Report"
    participant UI as "Report UI"
    User->>Wizard: Select MSP, stack, and alternatives
    Wizard->>Wizard: Build current, manual, and AI slug maps
    Wizard->>API: Submit CreateMarginReportPayload
    API->>API: Resolve vendors and calculate cost structures
    API->>API: Generate strategic and OpenFrame recommendations
    API-->>Wizard: Return MarginReport
    Wizard->>Report: Store report envelope
    Report->>UI: Render costs, replacements, and cards
```

## Replacement Processing

A replacement row combines two independent vendor lookups with one financial summary. This allows the UI to render useful states such as:

- a current vendor with no alternative yet;
- an alternative proposal for an empty current slot;
- a complete current-to-alternative substitution; or
- a row whose vendor details are unavailable while its calculated totals remain present.

```mermaid
flowchart TD
    Slot["Stack Slot"] --> Current["Current Vendor Lookup"]
    Slot --> Alternative["Alternative Vendor Lookup"]
    Current --> CurrentVendor["Current Vendor or Null"]
    Alternative --> AlternativeVendor["Alternative Vendor or Null"]
    CurrentVendor --> Entry["MarginReportReplacementEntry"]
    AlternativeVendor --> Entry
    Entry --> Structure["MarginReportCostStructure"]
```

## Optionality And Nullability

The module uses optional properties and nullable values to distinguish response states:

| Field pattern | Meaning |
| --- | --- |
| `field?: T` | The producer may omit the field entirely. |
| `field: T \| null` | The field is part of the shape but may have no value. |
| `field?: T \| null` | The field may be omitted or explicitly returned as `null`. |
| `Vendor \| null` | A relationship or lookup may not produce a vendor. |

Consumers should avoid treating optional sharing metadata as required. A report can be fully valid without an MSP profile, share token, or public flag. Likewise, recommendation metrics and icons are presentation enhancements rather than required business data.

## Integration Guidance

### Creating A Request

Build the payload from the existing stack domain objects and preserve the source of each alternative mapping:

```typescript
const payload: CreateMarginReportPayload = {
  mspProfile,
  user,
  stack,
  currentStack,
  manualAltMap,
  aiAltMap,
  stackVendorsToSlugs: stack.vendor_selections,
};
```

The example assumes that `mspProfile`, `stack`, and the maps have already been validated by the calling workflow. The Types Report module provides compile-time structure; it does not perform runtime validation.

### Rendering A Report

A report consumer should render the aggregate cost summary first, then iterate through replacement entries and recommendation arrays. It should handle nullable vendors and absent optional metadata explicitly rather than dereferencing them unconditionally.

```typescript
function savingsFor(report: MarginReport): number {
  return report.cost_structure.total_savings;
}

function recommendationCount(report: MarginReport): number {
  return (
    report.strategic_recommendations.length +
    report.openframe_recommendations.length
  );
}
```

### Preserving Vendor Compatibility

Use `MarginReportVendor` for embedded report vendor data. Do not add audit fields to report rows merely because they exist on the full `Vendor` type; the report contract intentionally models the lightweight vendor selection returned for this use case.

## Validation And Maintenance Considerations

- Keep `total_current`, `total_alternative`, and `total_savings` numeric at the type boundary. Formatting values as currency or percentages belongs in the UI.
- Preserve the distinction between strategic and OpenFrame recommendation arrays.
- Keep vendor relationships nullable when the underlying stack slot is incomplete.
- Treat `StackSlugMap` keys as slugs, not display labels.
- Update consumers when changing the derived `MarginReportVendor` relationship to `Vendor`.
- Add new recommendation presentation fields as optional unless every producer can guarantee them.
- Keep request-only fields in `CreateMarginReportPayload` separate from response-only fields in `MarginReport`.

## Module Boundaries

Types Report does not own:

- stack selection or alternative-vendor recommendation algorithms;
- vendor retrieval or normalization;
- cost calculation or currency conversion;
- AI prompt construction;
- API transport, persistence, or authorization;
- recommendation-card rendering; or
- public share-route behavior.

Those responsibilities use the contracts defined here but should remain in their respective application, service, or presentation modules.

## Summary

Types Report is the shared contract for margin-analysis workflows. It connects stack and vendor inputs to a stable report response containing aggregate costs, vendor replacements, and two categories of recommendation cards. Its use of imported domain types, derived vendor data, explicit nullability, and separate manual and AI alternative maps keeps report generation and presentation decoupled while preserving enough context for future workflow and UI changes.

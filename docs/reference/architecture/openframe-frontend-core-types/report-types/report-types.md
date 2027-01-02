# Report Types

The Report Types module defines the TypeScript contracts used to create, represent, and render margin-analysis reports in OpenFrame. It is provided by the `@flamingo-stack/openframe-frontend-core` library and consumed by the web application. The module is type-oriented: it describes report data, vendor replacement rows, recommendation cards, cost summaries, and the wizard payload used to request report generation.

The module does not itself calculate margins, call an API, persist a report, or render a user interface. Those responsibilities belong to the margin-analysis wizard, data-access utilities, and presentation components that consume these contracts.

## Module Location And Ownership

The implementation is in the OpenFrame OSS Library rather than this application repository:

- Library file: [`openframe-frontend-core/src/types/report.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/report.ts)
- Consumed artifact: `@flamingo-stack/openframe-frontend-core`
- Primary application role: shared contracts for the margin-analysis wizard and report data-access layer

The module imports related domain types from the library's stack, user, and vendor type modules. The supplied module tree identifies those domains as `stack-types`, `user-types`, and `vendor-types` within `openframe-frontend-core-types`.

## Responsibilities

Report Types provides five directly declared interfaces and two supporting type aliases:

- `MarginReportCostStructure` describes current cost, alternative cost, and savings totals.
- `MarginReportReplacementEntry` connects an existing vendor to an alternative vendor and its cost comparison.
- `MarginReportRecommendation` describes a strategic or OpenFrame recommendation card.
- `MarginReport` is the persisted or returned report aggregate.
- `CreateMarginReportPayload` is the input contract for triggering report generation.
- `MarginReportVendor` narrows the shared `Vendor` type for report rows.
- `StackSlugMap` represents category and subcategory selections as vendor slugs.

## Architecture Overview

The module sits between stack-selection input, report generation, and report presentation. It imports domain objects for the wizard payload and exposes a stable report-shaped model for downstream consumers.

```mermaid
flowchart LR
    StackDomain["Stack Types"] --> Payload["Create Margin Report Payload"]
    UserDomain["User Types"] --> Payload
    VendorDomain["Vendor Types"] --> VendorRow["Margin Report Vendor"]
    Payload --> Generator["Margin Report Generation"]
    VendorRow --> Replacement["Replacement Entry"]
    Generator --> Report["Margin Report"]
    Replacement --> Report
    Cost["Cost Structure"] --> Replacement
    Recommendation["Recommendation"] --> Report
    Report --> Wizard["Margin Analysis Wizard"]
    Report --> DataAccess["Report Data Access"]
    Report --> Presentation["Report Presentation"]
```

## Type Inventory

### Margin Report Vendor

`MarginReportVendor` is an `Omit`-based view of the shared `Vendor` type:

```typescript
type MarginReportVendor = Omit<Vendor, 'created_by' | 'updated_by'>;
```

It preserves the vendor fields needed by a report while excluding the two audit columns omitted by the lightweight vendor lookup used for report replacement rows. This keeps replacement entries aligned with the shape returned by `getVendorsBySlugs(slugs, true)` without duplicating the complete vendor definition.

Because the type is derived from `Vendor`, changes to the shared vendor contract can affect report consumers. The report module therefore acts as a projection of the vendor domain, not an independent vendor model.

### Stack Slug Map

`StackSlugMap` models the vendor choices assembled by the margin-analysis trigger:

```typescript
type StackSlugMap = Record<string, Record<string, string | null>>;
```

The two levels are:

1. Category slug.
2. Subcategory slug mapped to a vendor slug or `null`.

A `null` value explicitly represents an empty wizard slot. This distinction matters because an omitted key and an explicitly empty selection can have different meanings to report-generation logic.

Example shape:

```typescript
const currentStack: StackSlugMap = {
  endpoint_management: {
    monitoring: 'current-monitoring-vendor',
    patching: null,
  },
};
```

The type intentionally uses string keys rather than a fixed category or subcategory union. That allows the catalog to evolve without changing this contract, while placing validation of known slugs in the stack-selection or catalog layer.

### Margin Report Cost Structure

`MarginReportCostStructure` is the common financial summary used by both a replacement row and the complete report:

```typescript
interface MarginReportCostStructure {
  total_current: number;
  total_alternative: number;
  total_savings: number;
}
```

The fields represent:

| Field | Meaning |
| --- | --- |
| `total_current` | Cost associated with the current vendor selection. |
| `total_alternative` | Cost associated with the proposed alternative selection. |
| `total_savings` | Savings represented by the comparison. |

The contract does not specify currency, precision, period, or whether savings must equal the difference between the two totals. Those rules must be established by the calculation and presentation layers that produce and display the values.

### Margin Report Replacement Entry

`MarginReportReplacementEntry` describes one current-to-alternative vendor comparison:

```typescript
interface MarginReportReplacementEntry {
  current_vendor: MarginReportVendor | null;
  alternative_vendor: MarginReportVendor | null;
  cost_structure: MarginReportCostStructure;
}
```

Both vendor references are nullable. This supports incomplete or one-sided comparisons, such as an unfilled current slot, an alternative that could not be resolved, or a recommendation to replace a vendor without a resolved replacement record. Consumers should handle both values independently rather than assuming that one is present whenever the other is present.

The entry owns its own cost structure, so a report can present granular replacement economics alongside the aggregate report totals.

### Margin Report Recommendation

`MarginReportRecommendation` represents one AI-generated recommendation card:

```typescript
interface MarginReportRecommendation {
  title: string;
  body: string;
  metric_label?: string | null;
  metric_value?: string | null;
  icon?: string | null;
}
```

The required `title` and `body` fields provide the core recommendation content. The optional fields support richer cards:

- `metric_label` names an accompanying metric.
- `metric_value` supplies the formatted metric value.
- `icon` identifies a glyph for OpenFrame recommendation cards.

Optional fields may be absent or explicitly `null`. Renderers should normalize both states and avoid displaying empty metric or icon chrome when the corresponding value is unavailable.

### Margin Report

`MarginReport` is the aggregate report contract:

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

| Group | Fields | Purpose |
| --- | --- | --- |
| Identity and lifecycle | `id`, `created_at` | Identify the report and record its creation timestamp. |
| Financial summary | `cost_structure` | Provide aggregate current, alternative, and savings totals. |
| Generated content | `strategic_recommendations`, `openframe_recommendations`, `replacements` | Supply recommendations and vendor-level comparisons. |
| Sharing and context | `msp_profile`, `share_token`, `is_public` | Optionally associate the report with an MSP and expose sharing state. |

`strategic_recommendations` and `openframe_recommendations` are separate arrays so consumers can present recommendations in different sections or with different visual treatments. Both arrays use the same recommendation contract.

The report requires its identity, aggregate cost structure, recommendation arrays, replacement array, and creation timestamp. MSP context and sharing metadata are optional, which allows the same type to represent reports with or without public-sharing configuration.

`created_at` is represented as a string. The module does not constrain the timestamp format; API and formatting utilities must agree on the serialized representation.

### Create Margin Report Payload

`CreateMarginReportPayload` is the input assembled when the wizard triggers report generation:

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

The payload combines domain context and three selection maps:

- `mspProfile` identifies the MSP context and is required.
- `user` optionally supplies the user profile associated with the request.
- `stack` provides the user's broader stack model.
- `currentStack` contains the current category, subcategory, and vendor selections.
- `manualAltMap` contains manually selected alternatives.
- `aiAltMap` contains alternatives proposed or assembled by AI processing.
- `stackVendorsToSlugs` carries the stack vendor selections in the shared stack-domain representation.

The source declares that additional dynamic AI prompt fields may be added. Consumers should therefore avoid assuming that this interface is a complete serialization of every generation input unless the calling API explicitly limits the payload to these fields.

## Data Flow

The following flow shows how the contracts are used without implying that this type-only module performs any runtime work.

```mermaid
flowchart TD
    Select["User Selects Current Stack"] --> Current["Build Current Stack Slug Map"]
    Select --> Manual["Build Manual Alternative Map"]
    AI["AI Alternative Selection"] --> AiMap["Build AI Alternative Map"]
    Stack["Load User Stack"] --> Payload["Assemble Create Margin Report Payload"]
    Current --> Payload
    Manual --> Payload
    AiMap --> Payload
    Payload --> Generate["Report Generation Service"]
    Generate --> Costs["Calculate Aggregate Costs"]
    Generate --> Replacements["Resolve Vendor Replacement Entries"]
    Generate --> Recommendations["Create Recommendation Cards"]
    Costs --> Report["Assemble Margin Report"]
    Replacements --> Report
    Recommendations --> Report
    Report --> Render["Render Report Sections"]
```

The important boundary is the payload-to-generation transition. `CreateMarginReportPayload` describes what the generator receives, while `MarginReport` describes the result consumed by the application. The module does not define the transport protocol or the service implementation between those two shapes.

## Component Interaction

A report renderer typically consumes the aggregate report and delegates to specialized views for each collection. The type relationships are:

```mermaid
flowchart TD
    Report["Margin Report"] --> Summary["Aggregate Cost Summary"]
    Report --> Strategic["Strategic Recommendations"]
    Report --> OpenFrame["OpenFrame Recommendations"]
    Report --> Entries["Replacement Entries"]
    Strategic --> CardA["Recommendation Card"]
    OpenFrame --> CardB["Recommendation Card"]
    Entries --> Entry["Replacement Entry"]
    Entry --> Current["Current Vendor or Null"]
    Entry --> Alternative["Alternative Vendor or Null"]
    Entry --> EntryCost["Entry Cost Structure"]
    Summary --> Totals["Current, Alternative, and Savings Totals"]
```

This structure supports independent rendering and loading strategies. For example, a consumer can display aggregate totals before iterating over recommendation cards, and it can render a replacement row even when one vendor reference is unavailable.

## Generation Process

The contracts support the following conceptual process:

1. Collect the MSP profile, optional user profile, and selected user stack.
2. Encode current selections in `currentStack`.
3. Encode manually chosen alternatives in `manualAltMap`.
4. Encode AI-proposed alternatives in `aiAltMap`.
5. Preserve the shared vendor-selection representation in `stackVendorsToSlugs`.
6. Submit the assembled `CreateMarginReportPayload` to the report-generation boundary.
7. Resolve current and alternative vendor rows for each replacement.
8. Calculate per-entry and aggregate `MarginReportCostStructure` values.
9. Produce strategic and OpenFrame recommendation arrays.
10. Return or persist a `MarginReport` with identity and creation metadata.
11. Render or share the resulting report according to its optional sharing fields.

Steps 7 through 10 describe the data represented by the types, not algorithms implemented in this file.

## Nullability And Optionality Rules

The module uses nullability and optional properties to express different states:

- `string | null` in `StackSlugMap` means a known category and subcategory slot exists but has no selected vendor.
- Nullable vendors in `MarginReportReplacementEntry` mean either side of a comparison may be unresolved or intentionally absent.
- Optional recommendation metadata means a card can contain only title and body.
- Optional `msp_profile`, `share_token`, and `is_public` mean report context or sharing metadata may not be loaded or configured.
- Optional `user` means report generation can be associated with an MSP and stack without requiring a user profile.

Consumers should not convert all of these cases into the same display state. An empty selection, an unresolved vendor, and omitted sharing metadata carry different meanings.

## Integration Guidance

### For Payload Producers

- Construct all three slug maps with the category and subcategory hierarchy intact.
- Preserve explicit empty slots as `null` instead of silently dropping them.
- Pass the shared `UserStack`, `MSP`, and `StackVendorSelection` shapes rather than recreating them locally.
- Treat `manualAltMap` and `aiAltMap` as separate sources so downstream logic can distinguish user choices from AI suggestions.

### For Report Consumers

- Render the aggregate cost structure and each replacement entry using the same field semantics.
- Handle missing current and alternative vendors independently.
- Treat recommendation metrics as optional and nullable.
- Do not assume that `is_public` is present merely because a `share_token` exists.
- Parse or format `created_at` according to the API contract used by the consuming application.

### For Type Maintainers

- Prefer importing `Vendor`, `MSP`, `UserStack`, `StackVendorSelection`, and `UserProfile` from their domain modules instead of duplicating fields.
- Update the source library's report type file when the shared contract changes; this application consumes the published library artifact.
- Keep report-specific projections narrow. In particular, preserve the audit-column omission in `MarginReportVendor` unless the vendor lookup contract changes.
- Add explicit types for new generated sections rather than using untyped dynamic objects.

## Boundaries And Non-Goals

Report Types intentionally does not define:

- Report-generation algorithms or AI prompt construction.
- Cost calculation formulas, currency handling, or billing periods.
- API routes, request methods, authentication, or persistence behavior.
- UI layout, recommendation-card styling, or empty-state copy.
- Validation of category, subcategory, or vendor slug values.
- A fixed timestamp format for `created_at`.

These concerns belong to the application services, domain utilities, API contracts, or presentation components that use the module.

## Summary

Report Types provides the shared vocabulary for margin analysis. `CreateMarginReportPayload` captures the wizard's context and current, manual, and AI-assisted selections. `MarginReport` captures the resulting financial summary, recommendations, replacement comparisons, and optional sharing context. The supporting types keep vendor projections, hierarchical slug maps, recommendation cards, and cost structures consistent across report generation and presentation while leaving runtime behavior to the consuming layers.

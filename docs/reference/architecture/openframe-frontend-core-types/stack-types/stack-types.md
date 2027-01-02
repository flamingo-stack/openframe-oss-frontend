# Stack Types

The Stack Types module defines the TypeScript contracts for building, editing, sharing, and analyzing managed service provider technology stacks. It is distributed by the OpenFrame OSS Library as part of `@flamingo-stack/openframe-frontend-core` and consumed by the web application in this repository.

The module uses category, subcategory, and vendor **slugs** as its primary cross-layer identifiers. Optional numeric identifiers are retained for server-side cost-calculation helpers when those identifiers are already available.

The source of truth for these contracts is [`stack.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/stack.ts) in the OpenFrame OSS Library.

## Purpose and Scope

Stack Types provides contracts for five related concerns:

- **Stack ownership:** users, MSP profiles, stack metadata, and visibility.
- **Vendor composition:** category placement, current and alternative vendors, selection provenance, notes, and ordering.
- **Stack lifecycle APIs:** create, update, vendor-selection, MSP, and sharing requests.
- **Financial analysis:** current and alternative costs, savings, cost per seat, margin improvement, and ROI.
- **Presentation state:** selector, subcategory section, builder, margin-analysis, and nested vendor-selection props.

It is a contract module rather than a service. It does not perform persistence, pricing, calculations, validation, or rendering itself; those responsibilities belong to the application and the APIs that exchange these shapes.

## Architectural Position

The module sits between domain data supplied by the OpenFrame OSS Library and application features that build stack workflows. Vendor and category types are imported from neighboring type modules in that library, while the application supplies callbacks and state to the component prop contracts.

```mermaid
flowchart LR
    LibraryTypes["Vendor and Category Types"] --> StackTypes["Stack Types"]
    StackTypes --> StackApi["Stack API Requests and Responses"]
    StackTypes --> Builder["Stack Builder UI"]
    StackTypes --> Selectors["Category and Subcategory Selectors"]
    StackTypes --> Analysis["Cost and Margin Analysis"]
    StackApi --> Builder
    Builder --> Selectors
    Selectors --> Analysis
```

## Core Domain Model

A `UserStack` is the aggregate root. It may reference an `MSP`, contains `StackVendorSelection` records, and can be made public or shared through a `StackShare`. Each selection identifies a category, subcategory, and vendor by slug.

```mermaid
classDiagram
    class UserStack {
        +string id
        +string user_id
        +string name
        +string description
        +boolean is_public
        +string share_token
        +MSP msp
        +StackVendorSelection[] vendor_selections
    }
    class MSP {
        +string id
        +string name
        +number seat_count
        +number technician_count
        +number annual_revenue
        +string[] specialties
    }
    class StackVendorSelection {
        +string category_slug
        +string subcategory_slug
        +string vendor_slug
        +StackVendorType vendor_type
        +SelectionSource selection_source
        +number priority
        +Vendor vendor
    }
    class StackVendor {
        +StackVendorType vendor_type
        +SelectionSource selection_source
        +StackPosition stack_position
        +VendorPricing pricing_for_seats
    }
    class StackShare {
        +string stack_id
        +string shared_by_user_id
        +string shared_with_user_id
        +string share_token
        +Permission permissions
        +string expires_at
    }
    UserStack "0..1" --> "0..1" MSP : describes
    UserStack "1" --> "0..*" StackVendorSelection : contains
    UserStack "1" --> "0..*" StackShare : exposes
    StackVendorSelection "0..1" --> "0..1" Vendor : populates
```

`StackPosition` and `Permission` in the diagram are conceptual names for the inline object and string-literal union used by the source. They are not separately exported interfaces.

## Selection Semantics

Two unions establish the meaning of a selection:

- `SelectionSource` is one of `ai`, `manual`, `placeholder`, or `unknown`.
- `StackVendorType` is either `current` or `alternative`.

A current vendor represents the vendor an MSP uses today. An alternative vendor represents a potential replacement or open-source option. The same category and subcategory can therefore carry separate commercial/current and alternative selections.

`StackVendor` extends the imported `Vendor` shape while removing its original `selection_source` field and adding stack-specific metadata. It can carry a stack position and pricing calculated for a particular seat count.

`StackVendorSelection` is the persisted or API-facing selection record. It stores slugs, optional server-side numeric IDs, optional populated vendor data, notes, priority, and timestamps.

## Stack Ownership and Metadata

### MSP

`MSP` identifies the managed service provider associated with a stack. Required fields are the identifier, name, seat count, and creation and update timestamps. Optional fields support operational and case-study information:

- `technician_count` and `annual_revenue` may be absent or explicitly `null`.
- `company_size` supports `small`, `midmarket`, `enterprise`, and `enterprise_1000+`.
- Website, industry, description, location, founding year, specialties, and certifications are nullable or optional.

### UserStack

`UserStack` contains the stack identity and ownership information, including `user_id`, name, description, timestamps, and vendor selections. `is_public` and `share_token` support public sharing. The optional `msp` field embeds the associated MSP when the response provides it.

### StackShare

`StackShare` records a sharing relationship. `shared_with_user_id` is optional for public shares. Permissions are constrained to `view`, `comment`, or `edit`, and `expires_at` can define an expiration time.

### StackTemplate

`StackTemplate` is a reusable stack blueprint. Its vendor selections intentionally omit record identity, stack identity, and timestamps, allowing the selections to be applied to a newly created stack. `category`, `is_public`, and `usage_count` describe template grouping and adoption.

## Vendor Selection Contracts

### Persisted Selection Shape

`StackVendorSelection` is the detailed selection record used throughout the module:

| Field group | Fields | Role |
| --- | --- | --- |
| Location | `category_slug`, `subcategory_slug`, `vendor_slug` | Identifies the selected vendor position. |
| Classification | `vendor_type`, `selection_source` | Distinguishes current or alternative and records how it was chosen. |
| Server helpers | `category_id`, `subcategory_id`, `vendor_id` | Optional numeric identifiers for server-side operations. |
| Presentation | `vendor`, `notes`, `priority` | Supplies populated data, explanation, and ordering. |
| Lifecycle | `id`, `stack_id`, `created_at`, `updated_at` | Identifies and timestamps the record. |

### Request Shapes

`AddVendorToStackRequest` contains the required slugs and vendor type plus optional provenance, notes, and priority. `UpdateStackVendorRequest` makes all editable vendor-selection fields optional, allowing partial updates. `StackVendorSelectionRequest` is the selector-oriented request and additionally permits optional numeric IDs.

The intended selection lifecycle is represented by the following data flow:

```mermaid
sequenceDiagram
    participant User as User
    participant Selector as Vendor Selector
    participant Builder as Stack Builder
    participant API as Stack API
    participant Analysis as Cost Analysis
    User->>Selector: Choose current or alternative vendor
    Selector->>Builder: Emit StackVendorSelectionRequest
    Builder->>API: Add or update selection
    API-->>Builder: Return StackVendorSelection
    Builder->>Analysis: Recalculate using stack selections
    Analysis-->>Builder: Return cost and margin analysis
```

## Cost and Margin Analysis

`StackCostCalculation` summarizes the financial effect of replacing current vendors with alternatives. It reports:

- `total_current_cost` and `total_alternative_cost`.
- Absolute and percentage savings.
- `cost_per_seat`.
- `monthly_savings` and `annual_savings`.
- `margin_increase_percentage`.
- Category-level details in `category_breakdowns`.

`CategoryCostBreakdown` groups costs and savings by category and contains `SubcategoryCostBreakdown` records. A subcategory can expose a `commercial_vendor` and an `opensource_vendor`, along with their costs, savings, and a `has_selection` indicator. The type names these values but does not define the calculation algorithm or currency.

`MarginAnalysis` is a complementary business view. It compares current and improved margin percentages and reports margin increase, additional monthly and annual profit, and an ROI timeframe in months.

```mermaid
flowchart TD
    Selections["Stack Vendor Selections"] --> Pricing["Pricing for Seat Count"]
    Options["Cost Calculation Options"] --> Pricing
    Pricing --> Subcategory["Subcategory Cost Breakdowns"]
    Subcategory --> Category["Category Cost Breakdowns"]
    Category --> Calculation["Stack Cost Calculation"]
    Calculation --> Margin["Margin Analysis"]
    Calculation --> Report["Stack Detail Response"]
    Margin --> Report
```

### CostCalculationOptions

`CostCalculationOptions` supplies the calculation context:

- `seat_count` is required.
- `include_implementation_costs` and `include_training_costs` are optional switches.
- `msp_markup_percentage` optionally changes the markup assumption.

These options describe inputs accepted by a calculator; the module does not specify defaults or how implementation, training, or markup values are computed.

## API Request and Response Contracts

### Stack Lifecycle

- `CreateStackRequest` requires `name` and optionally accepts `description`, `msp_id`, and `is_public`.
- `UpdateStackRequest` has the same fields, all optional, for partial updates.
- `CreateMSPRequest` requires an MSP name and seat count and optionally accepts icon, technician count, and annual revenue.
- `UpdateMSPRequest` is a partial form of `CreateMSPRequest`.
- `ShareStackRequest` controls public visibility and can include an expiration timestamp.

### Response Shapes

`StackListResponse` contains a page of `UserStack` records, a `total_count`, and a `has_more` flag. `StackDetailResponse` combines a single `UserStack` with its `StackCostCalculation` and `MarginAnalysis`, making it the complete detail view contract.

## Component Prop Contracts

The module does not implement React components, but it defines the data and callback boundaries used by stack UI components.

### CategoryVendorSelectorProps

This contract supplies a `RealCategory`, stack ID, current selections, and seat count. Callbacks allow the component to:

- Select a vendor with `StackVendorSelectionRequest`.
- Remove a vendor by category slug, subcategory slug, and vendor type.
- Toggle category visibility by category slug and hidden state.

### SubcategoryVendorSectionProps

This contract narrows the UI to one category and subcategory. It provides optional commercial and open-source selections, selection and removal callbacks, and an `onCompare` callback that receives the two candidate `StackVendor` values when available.

### MarginIncreaseComponentProps

This contract passes both analysis objects to a margin display and supports an optional loading state.

### StackBuilderProps

`StackBuilderProps` is the top-level composition boundary. It accepts optional existing stack and MSP data, the available `RealCategory[]`, an editing flag, and callbacks for saving stack data, sharing, and updating the MSP. The save and MSP callbacks accept create or update request unions so the same builder can support both new and existing records.

## State Representation

`VendorSelectionState` is a nested dictionary keyed by category slug and then subcategory slug. Each leaf can contain one `commercial` and one `opensource` `StackVendorSelection`.

```text
VendorSelectionState
  category_slug
    subcategory_slug
      commercial: StackVendorSelection
      opensource: StackVendorSelection
```

This structure is optimized for selector rendering and lookup. It complements, rather than replaces, the flat `vendor_selections` array stored on `UserStack`.

## Filtering and Ordering

`StackVendorFilterOptions` describes vendor discovery filters:

- Category and subcategory slugs.
- Vendor type.
- Pricing model.
- Minimum and maximum price.
- Sort field: `openmsp_score`, `github_stars`, `pricing`, or `name`.
- Sort order: `asc` or `desc`.

The type does not define whether filtering occurs locally or remotely, nor does it define the meaning or units of price values.

## Process Flows

### Creating a Stack

```mermaid
flowchart TD
    Start["Start Stack Creation"] --> MSPCheck{{"MSP Provided?"}}
    MSPCheck -->|"Yes"| Categories["Load Real Categories"]
    MSPCheck -->|"No"| CreateMSP["Create or Update MSP"]
    CreateMSP --> Categories
    Categories --> Build["Build Vendor Selections"]
    Build --> Save["Submit CreateStackRequest"]
    Save --> Detail["Receive StackDetailResponse"]
    Detail --> Finish["Display Cost and Margin Results"]
```

### Editing and Sharing

```mermaid
flowchart TD
    Existing["Existing User Stack"] --> Edit["Edit Stack Metadata or Selections"]
    Edit --> Update["Submit Update Request"]
    Update --> Recalculate["Refresh Cost and Margin Analysis"]
    Recalculate --> ShareDecision{{"Share Stack?"}}
    ShareDecision -->|"No"| Complete["Finish"]
    ShareDecision -->|"Yes"| Share["Submit ShareStackRequest"]
    Share --> Complete
```

## Invariants and Integration Notes

The source types imply the following integration rules:

1. **Use slugs for normal stack identity.** Category, subcategory, and vendor slugs are required in the primary selection and stack request contracts.
2. **Treat numeric IDs as optional helpers.** Numeric IDs may be present for server-side calculation paths, but consumers should not require them when using the slug-based contracts.
3. **Keep current and alternative selections distinct.** A vendor type is part of selection identity and is also reflected in cost breakdowns.
4. **Preserve selection provenance.** `selection_source` distinguishes AI-generated, manually selected, placeholder, and unknown values.
5. **Handle nullable MSP fields.** Technician count, annual revenue, and case-study fields may be null or absent.
6. **Use partial update contracts for edits.** Update request types intentionally make mutable fields optional.
7. **Do not infer calculation policy from the types.** The contracts expose results and options, but pricing, currency, defaults, and formulas are implemented elsewhere.
8. **Keep flat and indexed selection state synchronized.** `UserStack.vendor_selections` is the transport-oriented list, while `VendorSelectionState` is the UI-oriented nested index.

## Dependency Summary

The source imports `RealCategory` from the library's category types and `Vendor` and `VendorPricing` from its vendor types. `StackCategory` and selector props use `RealCategory`, while `StackVendor` and cost-breakdown types use vendor-domain contracts. This keeps stack-specific metadata additive rather than duplicating the base category and vendor models.

```mermaid
flowchart LR
    Category["RealCategory"] --> StackCategory["StackCategory"]
    Category --> SelectorProps["Selector Props"]
    Vendor["Vendor"] --> StackVendor["StackVendor"]
    VendorPricing["VendorPricing"] --> StackVendor
    StackVendor --> Breakdown["Subcategory Cost Breakdown"]
    StackCategory --> Stack["UserStack Workflows"]
    Breakdown --> Analysis["Cost and Margin Analysis"]
```

## Public Contract Inventory

The module exports these principal contract groups:

| Group | Contracts |
| --- | --- |
| Selection primitives | `SelectionSource`, `StackVendorType`, `StackVendor`, `StackVendorSelection`, `VendorSelectionState` |
| Ownership and stack records | `MSP`, `UserStack`, `StackShare`, `StackTemplate` |
| Stack requests | `CreateStackRequest`, `UpdateStackRequest`, `AddVendorToStackRequest`, `UpdateStackVendorRequest`, `CreateMSPRequest`, `UpdateMSPRequest`, `ShareStackRequest`, `StackVendorSelectionRequest` |
| Taxonomy records | `StackCategory`, `StackSubcategory` |
| Statistics and analysis | `StackStats`, `StackCostCalculation`, `CategoryCostBreakdown`, `SubcategoryCostBreakdown`, `MarginAnalysis` |
| Responses | `StackListResponse`, `StackDetailResponse` |
| UI props | `CategoryVendorSelectorProps`, `SubcategoryVendorSectionProps`, `MarginIncreaseComponentProps`, `StackBuilderProps` |
| Options and filters | `CostCalculationOptions`, `StackVendorFilterOptions` |

Together, these contracts provide a shared vocabulary for stack composition, vendor comparison, cost modeling, margin analysis, and stack collaboration across the OpenFrame frontend.
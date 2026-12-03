# Types Stack

The Types Stack module defines the shared domain model for building, comparing, calculating, sharing, and presenting managed service provider technology stacks. It is supplied by the `@flamingo-stack/openframe-frontend-core` package and consumed by the web application in OpenFrame OSS Frontend.

The module is type-only infrastructure: it does not perform persistence, pricing, or UI rendering itself. Instead, it provides the contracts that keep stack APIs, selection state, cost analysis, sharing workflows, and stack-builder components consistent across the application.

**Source:** [OpenFrame Frontend Core `src/types/stack.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/stack.ts)

## Module Scope

Types Stack covers five closely related concerns:

- **Stack identity and ownership:** `UserStack`, `MSP`, and stack metadata.
- **Vendor selection:** current and alternative vendors, selection provenance, ordering, and category placement.
- **API contracts:** create, update, selection, sharing, listing, and detail request and response shapes.
- **Financial analysis:** cost breakdowns, savings, margin improvement, and return-on-investment data.
- **Presentation contracts:** props for category selectors, subcategory sections, margin summaries, and the stack builder.

The model uses category, subcategory, and vendor slugs as its primary cross-layer identifiers. Optional numeric identifiers remain available for server-side cost-calculation helpers.

## Architecture Overview

```mermaid
flowchart TD
    Domain["Stack Domain Types"] --> Identity["Stack Identity"]
    Domain --> Selection["Vendor Selection"]
    Domain --> Api["API Contracts"]
    Domain --> Analysis["Cost And Margin Analysis"]
    Domain --> Presentation["Builder And Selector Props"]
    Identity --> Selection
    Selection --> Analysis
    Selection --> Api
    Analysis --> Api
    Analysis --> Presentation
    Selection --> Presentation
```

The central relationship is a `UserStack` containing `StackVendorSelection` records. The same selections are reused by API responses, UI state, and cost-analysis breakdowns. This avoids separate representations for editing, persistence, and reporting.

## External Type Dependencies

Types Stack imports three concepts from adjacent shared models:

| Dependency | Role in Types Stack |
| --- | --- |
| `RealCategory` from `src/types/categories` | Supplies category and subcategory fields for `StackCategory`, selector props, and subcategory presentation. |
| `Vendor` from `src/types/vendor` | Supplies the base vendor model used by populated selections and stack-specific vendor views. |
| `VendorPricing` from `src/types/vendor` | Supplies seat-sensitive pricing attached to `StackVendor`. |

`StackVendor` removes the base vendor selection-source field and replaces it with the stack-specific `SelectionSource` union. This keeps stack semantics explicit while preserving the rest of the shared vendor model.

## Core Domain Model

### MSP

`MSP` identifies the managed service provider whose technology stack is being modeled.

It contains:

- Required identity and operating scale: `id`, `name`, `seat_count`, `created_at`, and `updated_at`.
- Optional operational scale: `technician_count` and `annual_revenue`.
- Optional case-study metadata: `website`, `industry`, `description`, `location`, `company_size`, `founded_year`, `specialties`, and `certifications`.
- Optional `icon_url` for display.

`company_size` is restricted to `small`, `midmarket`, `enterprise`, or `enterprise_1000+`, with `null` allowed when the value is unknown.

### UserStack

`UserStack` is the aggregate root for a saved stack. It contains:

- Ownership through `user_id`.
- Human-readable `name` and optional `description`.
- Optional public sharing state through `is_public` and `share_token`.
- Optional associated `msp` data.
- The stack's `vendor_selections`.
- Creation and modification timestamps.

A stack can therefore be represented in a lightweight list response or expanded with its MSP and populated vendor records for detail and editing views.

### StackVendor

`StackVendor` extends the shared `Vendor` type with stack-specific information:

- `vendor_type` distinguishes the current product from an alternative or replacement.
- `selection_source` records whether the choice came from AI, a user, a placeholder, or an unknown source.
- `stack_position` identifies the category and subcategory placement.
- `pricing_for_seats` holds pricing calculated for the relevant seat count.

### StackVendorSelection

`StackVendorSelection` is the persisted association between one stack and one vendor in one subcategory. Its required slug fields are:

- `stack_id`
- `category_slug`
- `subcategory_slug`
- `vendor_slug`
- `vendor_type`

Optional fields support UI and server workflows:

- `selection_source` preserves provenance.
- `category_id`, `subcategory_id`, and `vendor_id` support server-side calculations when numeric IDs are already available.
- `vendor` carries populated vendor data.
- `notes` stores operator context.
- `priority` controls ordering within a subcategory.
- Timestamps support synchronization and auditing.

The model supports at most one conceptual `commercial` or current selection and one `opensource` or alternative selection per subcategory in the selector state. The type itself does not enforce uniqueness; the service or UI layer must do so.

### Selection Unions

The module defines two key unions:

| Type | Values | Meaning |
| --- | --- | --- |
| `SelectionSource` | `ai`, `manual`, `placeholder`, `unknown` | How a vendor was selected. |
| `StackVendorType` | `current`, `alternative` | Whether a vendor represents the existing tool or a possible replacement. |

These unions are deliberately small and stable so they can safely cross API and UI boundaries.

## Selection State And Category Structure

`StackCategory` extends `RealCategory` with all vendor selections assigned to that category. `StackSubcategory` provides a narrower subcategory representation with an ID, name, slug, optional description, and its selections.

`VendorSelectionState` is the editing-oriented normalized state shape:

```typescript
 type VendorSelectionState = {
   [categorySlug: string]: {
     [subcategorySlug: string]: {
       commercial?: StackVendorSelection
       opensource?: StackVendorSelection
     }
   }
 }
```

This shape gives the UI constant-time lookup by category and subcategory while keeping the two comparison sides explicit. It can be derived from the flat `UserStack.vendor_selections` array and converted back into selection requests when the user saves changes.

```mermaid
flowchart LR
    Stack["UserStack"] --> Flat["Flat Vendor Selections"]
    Flat --> Normalize["Normalize By Category And Subcategory"]
    Normalize --> State["Vendor Selection State"]
    State --> Select["Category And Subcategory Selectors"]
    Select --> Request["Selection Request"]
    Request --> Flat
```

## API Request Contracts

### Stack Lifecycle

`CreateStackRequest` requires a `name` and accepts an optional `description`, `msp_id`, and `is_public` flag. `UpdateStackRequest` contains the same fields, all optional, allowing partial updates.

`CreateMSPRequest` requires `name` and `seat_count`. It optionally accepts `icon_url`, `technician_count`, and `annual_revenue`. `UpdateMSPRequest` is a partial version of that request, so an MSP can be updated incrementally.

### Vendor Selection

`AddVendorToStackRequest` creates a vendor association using category, subcategory, and vendor slugs. It requires `vendor_type` and optionally accepts selection provenance, notes, and priority.

`UpdateStackVendorRequest` makes every vendor association field optional. It can change the vendor, switch between current and alternative roles, update provenance, or revise presentation metadata.

`StackVendorSelectionRequest` is the UI-to-service selection contract. It mirrors the slug-based identity fields and permits optional numeric IDs for internal server helpers. Selector callbacks use this type so UI components do not need to construct persistence-specific records directly.

### Sharing

`ShareStackRequest` controls public visibility with a required `is_public` flag and an optional expiration timestamp. `StackShare` represents a created share and records:

- The source stack and sharing user.
- An optional recipient user, where omission represents a public share.
- A share token.
- `view`, `comment`, or `edit` permissions.
- Optional expiration and creation timestamps.

## API Response Contracts

`StackListResponse` supports paginated or incrementally loaded stack lists:

- `stacks` contains `UserStack` records.
- `total_count` reports the total result count.
- `has_more` indicates whether more results are available.

`StackDetailResponse` is the expanded analysis view. It combines one `UserStack` with a `StackCostCalculation` and a `MarginAnalysis`.

```mermaid
sequenceDiagram
    participant Builder as Stack Builder
    participant Api as Stack API
    participant Calculator as Cost Calculator
    participant Report as Detail Response
    Builder->>Api: Create or update stack
    Api-->>Builder: UserStack
    Builder->>Calculator: Calculate costs for selections
    Calculator-->>Report: StackCostCalculation
    Report->>Report: Calculate margin improvement
    Report-->>Builder: Stack detail response
```

## Cost And Margin Analysis

### StackCostCalculation

`StackCostCalculation` summarizes the financial effect of replacing current vendors with alternatives. It exposes:

- `total_current_cost`: total cost for current commercial or open-source vendors.
- `total_alternative_cost`: total cost after migration.
- `total_savings` and `savings_percentage`.
- `cost_per_seat`.
- `margin_increase_percentage`.
- `monthly_savings` and `annual_savings`.
- `category_breakdowns` for drill-down reporting.

The interface does not define the currency or billing period for raw total costs. The consuming API and presentation layer must apply the product's established currency and period conventions consistently.

### CategoryCostBreakdown

Each category breakdown identifies the category by slug and display name and compares current and alternative costs. It includes category savings and nested `subcategory_breakdowns`.

### SubcategoryCostBreakdown

A subcategory breakdown can include a `commercial_vendor` and an `opensource_vendor`, each represented as a `StackVendor`. It also reports:

- Commercial and open-source costs.
- Savings for the subcategory.
- `has_selection`, which indicates whether the comparison has enough selection data to be meaningful.

The optional vendor properties allow incomplete stack selections to be displayed without inventing a missing vendor.

### MarginAnalysis

`MarginAnalysis` translates cost savings into MSP business outcomes:

- Current and improved margin percentages.
- Absolute margin increase.
- Monthly and annual additional profit.
- Estimated ROI timeframe in months.

The module keeps cost analysis and margin analysis separate because cost comparison can be useful even when an MSP-specific revenue or markup model is not available.

### CostCalculationOptions

`CostCalculationOptions` controls calculation context. `seat_count` is required. Optional flags include implementation costs, training costs, and MSP markup percentage. These options allow the same selection set to produce different planning scenarios without changing the stored stack.

## Templates And Statistics

`StackStats` provides summary metrics for dashboards and list cards:

- Total vendors.
- Commercial and open-source vendor counts.
- Number of covered categories.
- Optional estimated monthly cost.

`StackTemplate` stores a reusable selection pattern. Its vendor selections omit generated identity and timestamp fields, while the template retains creator, visibility, usage, and lifecycle metadata. This makes a template suitable for cloning into a new `UserStack`.

## Component Contracts

### CategoryVendorSelectorProps

This contract supports a category-level selector. It receives the category, stack ID, current selections, and seat count. Callbacks allow the component to:

- Select a vendor.
- Remove a vendor by category, subcategory, and vendor type.
- Hide or reveal a category.

### SubcategoryVendorSectionProps

This contract supports side-by-side comparison within a subcategory. It receives the category and subcategory, seat count, optional commercial and open-source selections, and callbacks for selection, removal, and comparison.

The `onCompare` callback accepts optional `StackVendor` values because either side can be absent while a user is building a stack.

### MarginIncreaseComponentProps

This presentation contract combines the cost and margin results and permits an optional loading state. It keeps calculation output and loading behavior explicit at the UI boundary.

### StackBuilderProps

`StackBuilderProps` coordinates the full editing experience. It can receive an existing `stack` and `msp` for editing, or use the same component for creation. It also receives the available categories and exposes callbacks for saving stack data, sharing the stack, and updating MSP data.

The save callback accepts either `CreateStackRequest` or `UpdateStackRequest`, allowing one builder to serve both create and edit flows while preserving the distinction in the consuming handler.

## End-To-End Data Flow

```mermaid
flowchart TD
    Input["MSP And Seat Count"] --> Builder["Stack Builder"]
    Builder --> Categories["Category Vendor Selector"]
    Categories --> Subcategories["Subcategory Vendor Sections"]
    Subcategories --> Selections["Stack Vendor Selections"]
    Selections --> Save["Create Or Update Request"]
    Save --> Stack["User Stack"]
    Stack --> Options["Cost Calculation Options"]
    Options --> Costs["Stack Cost Calculation"]
    Costs --> Margin["Margin Analysis"]
    Stack --> Share["Share Stack Request"]
    Costs --> Detail["Stack Detail Response"]
    Margin --> Detail
    Share --> Detail
```

A typical flow is:

1. The builder receives categories and optional existing stack data.
2. The user selects current and alternative vendors by slug.
3. The UI maintains normalized `VendorSelectionState` and emits `StackVendorSelectionRequest` values.
4. The application persists the stack and its selections through lifecycle requests.
5. The cost service evaluates the selections using seat count and optional scenario flags.
6. Category and subcategory breakdowns are assembled into `StackCostCalculation`.
7. Margin data is derived and returned with the stack in `StackDetailResponse`.
8. Sharing controls publish the stack directly or create an expiring collaboration record.

## Invariants And Integration Guidance

- Use slugs consistently for category, subcategory, and vendor identity at API and UI boundaries.
- Treat numeric IDs as optional implementation helpers, not as replacements for slug fields.
- Preserve `selection_source` when changing or enriching a selection so AI-generated and manually chosen vendors remain distinguishable.
- Interpret `current` and `alternative` as comparison roles, not as guarantees about vendor licensing. The cost service determines the actual pricing outcome.
- Do not assume a populated `vendor` object is present on every selection.
- Handle missing commercial or open-source selections in comparison and breakdown views.
- Use `seat_count` as the basis for seat-sensitive pricing and expose the calculation options used for reproducibility.
- Keep public sharing state separate from collaboration permission records. `UserStack.is_public` describes visibility, while `StackShare.permissions` describes access level.
- Treat timestamps as serialized strings at this boundary and leave timezone parsing to the consuming layer.
- Keep request types separate from persisted entities. Requests intentionally omit generated IDs and timestamps where appropriate.

## Dependency And Delivery Context

OpenFrame OSS Frontend consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library. The pinned package reference recorded for this repository is `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

The source file for Types Stack belongs to that library rather than to the application repository. Changes to these contracts should therefore be coordinated with the library release consumed by the application, followed by validation of all stack API handlers, selectors, cost-analysis views, and sharing flows.

## Maintenance Checklist

When extending Types Stack:

1. Add new persisted fields to the relevant entity and request types separately.
2. Prefer a union when a field has a finite set of supported values.
3. Add optional fields when partial API responses are a supported behavior.
4. Preserve slug identity fields even when adding numeric server helpers.
5. Update both aggregate and breakdown contracts when changing cost semantics.
6. Recheck selector callback types whenever selection roles or provenance values change.
7. Keep the external source file and the consuming package version aligned.
8. Test creation, editing, incomplete selections, cost calculation, public sharing, and expiring collaboration scenarios.

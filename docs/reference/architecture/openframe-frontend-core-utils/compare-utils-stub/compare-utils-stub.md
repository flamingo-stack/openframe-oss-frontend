# Compare Utils Stub

The Compare Utils Stub module provides a small, typed interface for representing vendor pricing comparisons and a placeholder summarizer for producing a structured pricing summary. It belongs to the OpenFrame frontend core utility library and is consumed at runtime by applications in the OpenFrame OSS Frontend repository through the pinned `@flamingo-stack/openframe-frontend-core` dependency.

The current implementation is intentionally deterministic: `getStructuredPricingSummary` accepts a vendor value but does not inspect it. Instead, it returns one fixed monthly subscription range and a commercial classification. This makes the module suitable as a compatibility seam or temporary implementation while comparison-specific pricing behavior is being developed.

## Module Context

The module is implemented in the OpenFrame OSS Library rather than in the application repository:

- **Library:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** [`compare-utils-stub.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/compare-utils-stub.ts)
- **Consumed by:** OpenFrame OSS Frontend applications
- **Role:** Typed pricing data contract and fixed-output comparison summary

The OpenFrame OSS Frontend pins the library artifact to `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124` according to the repository ecosystem metadata.

## Responsibilities

The module has three responsibilities:

1. Define `ComparisonPricing`, the record shape for an individual pricing range or pricing option.
2. Define `StructuredPricingSummary`, the aggregate shape expected by comparison presentation code.
3. Expose `getStructuredPricingSummary`, a summary-producing function that currently returns a fixed placeholder value.

It does not perform network requests, access a database, parse vendor records, calculate ranges, infer currencies, or classify vendors dynamically.

## Architecture Overview

The module is a leaf utility: callers provide an opaque vendor value, the function returns a typed summary, and presentation code can consume that summary without knowing whether the underlying implementation is real or stubbed.

```mermaid
flowchart LR
    Caller["Frontend Caller"] -->|"vendor: unknown"| Summary["getStructuredPricingSummary"]
    Summary -->|"fixed value"| Result["StructuredPricingSummary"]
    Result --> Ranges["ComparisonPricing[]"]
    Result --> Model["primaryModel"]
    Result --> FreeTier["hasFreeTier"]
    Result --> Classification["classification"]
```

## Component Relationships

### Comparison Pricing

`ComparisonPricing` is an optional-field interface representing a pricing row. It can describe either a bounded range or a more detailed commercial pricing option.

| Field | Type | Meaning |
|---|---|---|
| `id` | `number` | Optional identifier for the pricing record. |
| `vendor_id` | `number` | Optional identifier of the associated vendor. |
| `min` | `number` | Optional lower bound of a price range. |
| `max` | `number` | Optional upper bound of a price range. |
| `currency` | `string` | Optional currency code or display currency. |
| `model` | `string \| null` | Pricing model, such as a subscription model. |
| `price` | `number \| null` | A specific price when a range is not used. |
| `unit` | `string \| null` | The pricing unit, such as a user. |
| `tier` | `string \| null` | Optional commercial tier. |
| `billing_cycle` | `string \| null` | Optional billing cadence. |
| `setup_cost` | `number \| null` | Optional one-time setup charge. |
| `notes` | `string \| null` | Optional explanatory text. |

All properties are optional, allowing the type to represent partial records and different pricing data sources. Several nullable properties explicitly distinguish an absent value from a value that may be supplied later.

### Structured Pricing Summary

`StructuredPricingSummary` is the aggregate contract returned by the module:

| Field | Type | Current Stub Value | Meaning |
|---|---|---|---|
| `ranges` | `ComparisonPricing[]` | One range | Pricing records available for comparison. |
| `primaryModel` | `string` | `subscription` | Main pricing model associated with the vendor. |
| `hasFreeTier` | `boolean` | `false` | Whether the vendor offers a free tier. |
| `classification` | `string` | `commercial` | Broad pricing or vendor classification. |

The summary deliberately uses broad strings for `primaryModel` and `classification`. Consumers should therefore treat these as values from an evolving contract rather than as compile-time enumerations.

## Data Flow

The function's input is opaque and its output is constant. The input is accepted to preserve an API shape that can later support vendor-aware behavior without requiring every caller to change.

```mermaid
flowchart TD
    Input["Vendor Value"] --> Opaque["Parameter Treated as Opaque"]
    Opaque --> Fixed["Construct Fixed Summary"]
    Fixed --> Range["Range: 0 to 100 USD"]
    Fixed --> Subscription["Model: Subscription"]
    Fixed --> Unit["Unit: User"]
    Fixed --> Flags["Free Tier: False"]
    Fixed --> Type["Classification: Commercial"]
    Range --> Output["Structured Pricing Summary"]
    Subscription --> Output
    Unit --> Output
    Flags --> Output
    Type --> Output
```

## Processing Flow

`getStructuredPricingSummary` has no branching, mutation, asynchronous work, or error path in its current form.

```mermaid
sequenceDiagram
    participant Caller as Frontend Caller
    participant Utility as Compare Utils Stub
    Caller->>Utility: Call with vendor value
    Utility->>Utility: Ignore vendor value
    Utility-->>Caller: Return fixed StructuredPricingSummary
```

The returned `ranges` array contains one `ComparisonPricing` object with these values:

| Property | Value |
|---|---|
| `min` | `0` |
| `max` | `100` |
| `currency` | `USD` |
| `model` | `per month` |
| `unit` | `user` |

The top-level summary contains `subscription`, `false`, and `commercial` for `primaryModel`, `hasFreeTier`, and `classification`, respectively.

## Public API

### `ComparisonPricing`

A TypeScript interface for a single pricing entry. It is flexible enough to represent a bounded range, a single price, or a richer tiered pricing record.

### `StructuredPricingSummary`

A TypeScript interface for the normalized summary expected by comparison consumers. It combines detailed pricing rows with high-level presentation metadata.

### `getStructuredPricingSummary`

```typescript
getStructuredPricingSummary(_vendor: unknown): StructuredPricingSummary
```

The function accepts any value, including `null`, objects, primitives, or an omitted value at runtime. TypeScript callers must provide one argument because the parameter is declared without an optional marker. The leading underscore communicates that the current implementation intentionally does not use the parameter.

The function is synchronous and side-effect free. Every invocation returns an object with the same logical contents and does not mutate the supplied value.

## Usage Example

```typescript
import { getStructuredPricingSummary } from '@flamingo-stack/openframe-frontend-core/src/utils/compare-utils-stub'

const summary = getStructuredPricingSummary(vendor)

console.log(summary.primaryModel)
console.log(summary.ranges[0]?.currency)
```

The import path shown above illustrates the library utility location. The exact package export path should follow the consuming application's configured package exports.

## Behavioral Characteristics

### Deterministic Output

The function always returns the same summary shape and values. It does not vary by vendor, environment, locale, or configuration.

### Opaque Input

The `_vendor` parameter is typed as `unknown`, which prevents the utility from depending on a vendor schema. The implementation currently ignores the value entirely.

### No Runtime Validation

The function does not validate the input or the returned pricing values. The interfaces provide compile-time guidance only; they do not enforce runtime constraints such as `min <= max`, valid currency codes, or non-negative prices.

### No External Dependencies

The component file contains only TypeScript declarations and a pure function. It does not import other utilities, access browser APIs, or make requests to the backend.

## Integration Boundaries

The module sits between vendor or comparison data providers and UI or business logic that needs a normalized summary.

```mermaid
flowchart LR
    Provider["Vendor Data Provider"] --> Adapter["Comparison Integration"]
    Adapter --> Stub["Compare Utils Stub"]
    Stub --> Contract["Structured Pricing Summary"]
    Contract --> Presentation["Comparison Presentation"]
    Contract --> Future["Future Pricing Logic"]
```

In the current implementation, the provider and adapter inputs do not influence the result. When real comparison behavior is introduced, the stable summary contract can remain in place while the implementation begins reading vendor data.

## Extension Considerations

When replacing the stub with data-aware behavior, preserve the public interfaces unless a coordinated contract change is intended. In particular:

- Keep `ranges` as an array so callers can support multiple pricing options.
- Define whether `min`, `max`, and `price` are inclusive and how missing values are interpreted.
- Normalize currency and billing-cycle conventions before returning a summary.
- Decide whether `primaryModel` and `classification` should become string unions or remain open strings.
- Compute `hasFreeTier` from explicit free-tier data rather than from a zero-valued range alone.
- Treat malformed or incomplete vendor data consistently, either by returning partial summaries or by introducing an explicit error contract.
- Add tests for vendor-specific output, multiple tiers, currencies, null values, and missing pricing records.

## Testing Guidance

The current behavior can be tested with simple deterministic assertions:

```typescript
const summary = getStructuredPricingSummary({ id: 42 })

expect(summary.primaryModel).toBe('subscription')
expect(summary.hasFreeTier).toBe(false)
expect(summary.classification).toBe('commercial')
expect(summary.ranges).toEqual([
  { min: 0, max: 100, currency: 'USD', model: 'per month', unit: 'user' },
])
```

A useful regression test should also verify that different input values produce the same stub output while the stub remains intentionally opaque. Once vendor-aware behavior is implemented, those tests should be replaced or expanded to assert the relevant pricing rules.

## Limitations

- The module does not compare vendors.
- It does not read the supplied vendor row.
- It does not derive pricing from `vendor_id` or any other field.
- It reports no free tier regardless of input.
- It reports a single USD monthly range regardless of input.
- It does not guarantee that the placeholder values represent a real vendor or production pricing plan.

Consumers should treat the returned data as placeholder content and avoid using it for billing, procurement, cost estimation, or other decisions that require authoritative pricing.

## Summary

Compare Utils Stub is a deliberately minimal compatibility module. Its interfaces establish the shape of pricing records and aggregate summaries, while `getStructuredPricingSummary` supplies a fixed, synchronous result suitable for wiring and presentation development. The implementation is not a pricing engine; it is a stable seam that can later be replaced by vendor-aware comparison logic without changing the basic consumer-facing model.

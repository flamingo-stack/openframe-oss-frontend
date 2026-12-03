# Utils Compare Utils Stub

The Utils Compare Utils Stub module provides a small, deterministic comparison-pricing contract for OpenFrame frontend applications. It defines the pricing shapes used by comparison views and exposes a placeholder summarizer that returns a fixed commercial subscription summary without inspecting its input.

The implementation belongs to the shared `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository's web application. The source file is [compare-utils-stub.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/compare-utils-stub.ts).

## Purpose And Scope

The Utils Compare Utils Stub module has two responsibilities:

- Define `ComparisonPricing`, the optional-field representation of one pricing range or plan entry.
- Define `StructuredPricingSummary` and provide `getStructuredPricingSummary`, a placeholder implementation that gives consumers a stable summary shape.

Despite the function name, the current implementation is not a pricing-analysis engine. Its parameter is intentionally opaque, and all returned values are fixed. Consumers can therefore integrate against the result contract before a data-backed comparison implementation is available.

## Module Position In The System

The module is packaged in OpenFrame OSS Library's frontend-core artifact and executed in applications that consume that artifact. The frontend application supplies a vendor value to the utility, but the stub does not read that value or access a network, store, or vendor record.

```mermaid
flowchart LR
    App["OpenFrame Web Application"] -->|"calls utility"| Utility["Utils Compare Utils Stub"]
    Utility -->|"returns fixed summary"| Summary["Structured Pricing Summary"]
    Library["OpenFrame Frontend Core Artifact"] -->|"packages"| Utility
    Source["compare-utils-stub.ts"] -->|"defines"| Library
```

The repository ecosystem identifies `@flamingo-stack/openframe-frontend-core` as an upstream npm dependency at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`. The utility's implementation is maintained in the OpenFrame OSS Library repository rather than in this frontend application's source tree.

## Architecture Overview

The module is intentionally flat:

1. `ComparisonPricing` describes individual pricing entries.
2. `StructuredPricingSummary` aggregates entries and adds summary metadata.
3. `getStructuredPricingSummary` creates one `StructuredPricingSummary` value.

```mermaid
flowchart TD
    Input["Opaque Vendor Input"] --> Function["getStructuredPricingSummary"]
    Pricing["ComparisonPricing Shape"] --> Function
    Function --> Ranges["ranges: One Fixed Pricing Entry"]
    Function --> Model["primaryModel: subscription"]
    Function --> FreeTier["hasFreeTier: false"]
    Function --> Classification["classification: commercial"]
    Ranges --> Output["StructuredPricingSummary"]
    Model --> Output
    FreeTier --> Output
    Classification --> Output
```

The `ComparisonPricing` interface is used as the element type of `StructuredPricingSummary.ranges`. It is also suitable for future implementations that need to return multiple plans, price bands, or billing variants.

## Data Model

### Comparison Pricing

`ComparisonPricing` represents a pricing range or plan record. Every property is optional, which permits partially populated data and makes the type usable for heterogeneous comparison sources.

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `number` | Optional identifier for the pricing entry. |
| `vendor_id` | `number` | Optional identifier of the associated vendor. |
| `min` | `number` | Lower bound of a pricing range. |
| `max` | `number` | Upper bound of a pricing range. |
| `currency` | `string` | Currency code or display currency. |
| `model` | `string \| null` | Pricing model or plan description. |
| `price` | `number \| null` | Exact price when the entry is not represented as a range. |
| `unit` | `string \| null` | Unit to which the price applies, such as a user. |
| `tier` | `string \| null` | Optional tier or plan level. |
| `billing_cycle` | `string \| null` | Optional billing interval. |
| `setup_cost` | `number \| null` | Optional one-time setup charge. |
| `notes` | `string \| null` | Optional explanatory or display notes. |

The distinction between optional and nullable fields is significant. Numeric and string fields such as `id`, `vendor_id`, `min`, `max`, and `currency` may be absent. Several descriptive and cost fields may be present with an explicit `null` value.

### Structured Pricing Summary

`StructuredPricingSummary` is the aggregate result returned by the utility.

| Field | Type | Stub Value | Meaning |
| --- | --- | --- | --- |
| `ranges` | `ComparisonPricing[]` | One entry from `0` to `100` USD | Pricing entries or ranges to display. |
| `primaryModel` | `string` | `subscription` | Primary commercial model label. |
| `hasFreeTier` | `boolean` | `false` | Whether a free tier is available. |
| `classification` | `string` | `commercial` | High-level pricing classification. |

The interface does not constrain `primaryModel` or `classification` to string unions. Consumers should treat these as display or integration values rather than compile-time exhaustive enums.

## Function Behavior

### `getStructuredPricingSummary`

Signature:

```typescript
function getStructuredPricingSummary(_vendor: unknown): StructuredPricingSummary
```

The function accepts any value, including `undefined`, because its parameter is typed as `unknown`. The leading underscore communicates that the parameter is intentionally unused.

For every input, the function returns the same logical summary:

```typescript
{
  ranges: [
    {
      min: 0,
      max: 100,
      currency: 'USD',
      model: 'per month',
      unit: 'user'
    }
  ],
  primaryModel: 'subscription',
  hasFreeTier: false,
  classification: 'commercial'
}
```

The returned range does not include an `id`, `vendor_id`, exact `price`, `tier`, `billing_cycle`, `setup_cost`, or `notes`. Those fields remain available in the contract but are not populated by the stub.

## Processing Flow

```mermaid
sequenceDiagram
    participant Consumer as "Frontend Consumer"
    participant Stub as "Utils Compare Utils Stub"
    Consumer->>Stub: "Pass vendor value"
    Stub->>Stub: "Ignore opaque input"
    Stub-->>Consumer: "Return fixed StructuredPricingSummary"
    Consumer->>Consumer: "Render or transform summary"
```

There are no conditional branches, asynchronous operations, exceptions, persistence operations, or external requests in the current implementation. The function is synchronous and deterministic.

## Runtime Characteristics

| Characteristic | Behavior |
| --- | --- |
| Input dependence | None; the vendor argument is ignored. |
| Determinism | Identical summary for every invocation. |
| Side effects | None. |
| I/O | None. |
| Asynchrony | None. |
| Error handling | No errors are generated by the implementation. |
| Output allocation | A new summary object and nested range array are created on each call. |

Because a new object is returned on each invocation, callers should not rely on reference identity between results. They may safely mutate their own result only if their surrounding application permits mutation, but treating the result as read-only is preferable for shared UI state.

## Integration Guidance

Use the utility when a consumer needs the established summary shape but does not yet have a data-backed comparison source. A typical integration sequence is:

1. Obtain a vendor or product value from the surrounding application.
2. Pass that value to `getStructuredPricingSummary`.
3. Read `ranges` for price-band presentation.
4. Read `primaryModel`, `hasFreeTier`, and `classification` for summary labels or feature flags.
5. Keep presentation logic separate from the utility so the eventual real implementation can replace the stub without changing the consumer contract.

The function accepts `unknown`, so callers do not need to normalize the vendor value solely to satisfy this utility. However, the stub does not validate, normalize, or preserve that value in its output.

## Example Consumer Pattern

```typescript
import { getStructuredPricingSummary } from '@flamingo-stack/openframe-frontend-core'

const summary = getStructuredPricingSummary(vendor)

const firstRange = summary.ranges[0]
const label = `${summary.primaryModel}: ${firstRange.currency} ${firstRange.min}-${firstRange.max}`
```

This example demonstrates the public contract only. The exact package export path should follow the consuming application's configured frontend-core entry point.

## Limitations And Replacement Considerations

The implementation is explicitly a stub, so maintainers should account for the following limitations:

- Vendor-specific pricing is not represented.
- The input cannot influence ranges, model, free-tier status, or classification.
- The fixed range is a display placeholder, not a pricing claim about any vendor.
- Currency and unit values are hard-coded to `USD` and `user`.
- No validation exists for malformed or incomplete vendor data.
- No support exists for multiple tiers, exact prices, billing cycles, setup costs, or notes in the returned value.

A data-backed replacement can preserve compatibility by continuing to return `StructuredPricingSummary` and populating `ComparisonPricing` entries from the vendor input. Before changing the contract, maintainers should identify all consumers of the shared artifact and confirm whether they depend on the current fixed values or only on the result shape.

## Testing And Verification

The most important behavioral assertions for this module are:

- Calling the function with different values produces equivalent summaries.
- Calling the function with `undefined` is valid.
- The result contains exactly one initial pricing range with the documented placeholder values.
- `primaryModel` is `subscription`.
- `hasFreeTier` is `false`.
- `classification` is `commercial`.
- The function does not mutate the supplied input.
- Separate calls return independent result objects.

If the stub is replaced, tests should be expanded to cover vendor-specific mapping, empty pricing data, nullable fields, multiple ranges, currency handling, and classification rules.

## Ownership And Source

The module is sourced from OpenFrame OSS Library and consumed through the frontend-core package by this repository's web application. Refer to the verified source file for implementation changes:

- [compare-utils-stub.ts in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/compare-utils-stub.ts)

No child modules are defined for Utils Compare Utils Stub, so this document does not introduce links to unverified local documentation files.

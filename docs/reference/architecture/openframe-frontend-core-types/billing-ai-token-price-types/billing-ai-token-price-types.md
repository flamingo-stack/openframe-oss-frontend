# Billing Ai Token Price Types

The Billing Ai Token Price Types module defines the pricing contract and arithmetic used by billing and usage interfaces when they estimate the cost of AI token packages. It reads product pricing from Relay inline fragments, resolves the most specific available rate, converts a catalog unit price into a per-token price, and estimates how many tokens a positive USD amount can purchase.

The module is intentionally conservative: incomplete, invalid, or ambiguous pricing data produces `null` instead of a fabricated estimate. This prevents the UI from displaying a materially incorrect token price when the catalog or tenant-specific subscription record is incomplete.

## Module Location

The implementation is in `apps/web/src/app/(app)/settings/billing-usage/components/shared/ai-token-price.ts` and exposes two public functions together with two internal structural interfaces:

| Symbol | Role |
| --- | --- |
| `RateOption` | Describes a package or metered rate option used during rate selection. |
| `RateProduct` | Describes the subset of a product needed to resolve a rate. |
| `aiTokenPrice` | Converts the selected product rate into dollars per token. |
| `tokensForUsd` | Estimates the whole-token quantity purchasable for a USD amount. |

The module also declares two Relay `@inline` fragments. These fragments are implementation details, but they define the exact catalog and subscription fields required by `aiTokenPrice`.

## Responsibilities

The module has four closely related responsibilities:

1. Read pricing fields from a catalog product and, optionally, the tenant's subscription product.
2. Select a rate according to billing specificity and tenant overrides.
3. Normalize a price quoted for a token block into a price for one token.
4. Calculate a conservative whole-token estimate for a displayed USD amount.

It does not perform checkout, create invoices, quote a final purchase, or communicate with a billing API. The estimate is presentation data; the invoice or backend purchase calculation remains authoritative.

## Architecture Overview

```mermaid
flowchart LR
    CatalogRef["Catalog Product Reference"] --> CatalogFragment["aiTokenPrice_product Fragment"]
    SubscriptionRef["Subscription Product Reference"] --> SubscriptionFragment["aiTokenPrice_subscriptionProduct Fragment"]
    CatalogFragment --> CatalogProduct["Catalog Pricing Shape"]
    SubscriptionFragment --> SubscriptionProduct["Tenant Pricing Shape"]
    CatalogProduct --> Resolver["aiTokenPrice"]
    SubscriptionProduct --> Resolver
    Resolver --> TokenPrice["Dollars Per Token"]
    TokenPrice --> Estimate["tokensForUsd"]
    Estimate --> Display["Whole-Token Estimate"]
```

The catalog supplies the unit size and fallback pricing. The subscription product can supply a negotiated tenant-specific rate. `aiTokenPrice` combines those inputs, and `tokensForUsd` consumes only the resulting scalar price.

## Pricing Data Model

### Catalog Product Fragment

`aiTokenPrice_product` is an inline fragment on `Product`. It requests:

- `unitSize`, the number of tokens represented by the quoted pricing unit.
- `payAsYouGoOption.id` and `payAsYouGoOption.price`, when a metered price exists.
- `packageOptions.id`, `billingPeriod`, and `price` for package pricing.
- `packageOptions.priceTiers[].unitPrice` for tiered package pricing.

The catalog fragment is the only source of `unitSize`. The conversion to a per-token price cannot succeed without it.

### Subscription Product Fragment

`aiTokenPrice_subscriptionProduct` is an inline fragment on `SubscriptionProductDetail`. It requests the tenant's own:

- Pay-as-you-go price.
- Package options and their billing periods.
- Package prices.

A subscription-level price represents the rate the tenant is actually billed. When a usable subscription rate exists, it takes precedence over the catalog rate.

### Structural Interfaces

`RateOption` models one possible rate:

- `billingPeriod` is optional and nullable because upstream GraphQL data may omit it.
- `price` is optional and nullable.
- `priceTiers` is optional and nullable and contains unit prices for catalog tiers.

`RateProduct` contains the pricing fields consumed by the resolver:

- An optional pay-as-you-go option.
- A list of package options.

The runtime catalog object additionally contains `unitSize`, which is read from the inline fragment result when `aiTokenPrice` performs the unit conversion. The subscription object is used only for rate selection and does not need a unit size.

## Rate Resolution

The private `unitPriceOf` helper resolves the rate stated by one product. Its order is significant:

1. Return the pay-as-you-go price when it is present.
2. Otherwise find the first package whose billing period is `BillingPeriod.UNLIMITED`.
3. Use that unlimited package's direct `price` when present.
4. Otherwise use the first tier's `unitPrice`.
5. Return `null` when no usable rate is stated.

The `UNLIMITED` package represents an advance-purchased token bank: it is bought once and remains available until its tokens are spent. The direct package price is preferred to the first tier because it is the more specific value for that package.

```mermaid
flowchart TD
    Start["Product Pricing"] --> Payg{"Pay-As-You-Go Price?"}
    Payg -->|"Yes"| Selected["Use Pay-As-You-Go Price"]
    Payg -->|"No"| Bank["Find UNLIMITED Package"]
    Bank --> BankPrice{"Package Price?"}
    BankPrice -->|"Yes"| SelectedPackage["Use Package Price"]
    BankPrice -->|"No"| Tier["Read First Tier"]
    Tier --> TierPrice{"Tier Unit Price?"}
    TierPrice -->|"Yes"| SelectedTier["Use Tier Unit Price"]
    TierPrice -->|"No"| Unknown["Return null"]
```

### Subscription Override Precedence

`aiTokenPrice` first resolves the subscription product when one is supplied. If that resolution returns a non-null rate, it is used. Otherwise the resolver falls back to the catalog product.

This gives the effective precedence:

```text
subscription rate > catalog rate
```

Within either product, the precedence is:

```text
pay-as-you-go price > unlimited package price > first unlimited tier price
```

A subscription product with no usable rate does not block catalog fallback. This allows partially populated subscription records to remain compatible with the catalog.

## `aiTokenPrice`

### Signature

```typescript
export function aiTokenPrice(
  catalogRef: aiTokenPrice_product$key | null | undefined,
  subscriptionRef: aiTokenPrice_subscriptionProduct$key | null | undefined = null,
): number | null
```

### Processing Flow

The function performs the following steps:

1. Return `null` immediately when `catalogRef` is absent.
2. Read the catalog inline fragment with `readInlineData`.
3. Read the subscription inline fragment when `subscriptionRef` is present.
4. Resolve a subscription rate and fall back to a catalog rate if necessary.
5. Return `null` when no rate is available.
6. Convert `catalog.unitSize` with `Number`, because GraphQL `Long` values can arrive as strings or numbers.
7. Reject non-finite, zero, or negative unit sizes.
8. Return `unitPrice / unitSize`.

```mermaid
sequenceDiagram
    participant Caller
    participant Resolver as aiTokenPrice
    participant Relay as Relay Inline Data
    participant Rate as unitPriceOf

    Caller->>Resolver: Provide catalog and optional subscription references
    Resolver->>Relay: Read catalog product fragment
    Relay-->>Resolver: Catalog pricing and unit size
    alt Subscription reference exists
        Resolver->>Relay: Read subscription product fragment
        Relay-->>Resolver: Tenant pricing
        Resolver->>Rate: Resolve tenant rate
        Rate-->>Resolver: Rate or null
    end
    Resolver->>Rate: Resolve catalog fallback when needed
    Rate-->>Resolver: Rate or null
    Resolver->>Resolver: Validate unit size
    Resolver-->>Caller: Dollars per token or null
```

### Unit Conversion

Catalog prices are quoted per unit rather than per individual token. For example, a price of `$10.00` per `1,000,000` tokens becomes:

```text
10.00 / 1,000,000 = 0.00001 dollars per token
```

The function deliberately does not assume a missing `unitSize` is `1`. Such a fallback would silently interpret a block price as a single-token price and could inflate a displayed estimate by a million-fold. Missing or invalid unit sizes therefore produce `null`.

### Nullability and Validation

`aiTokenPrice` returns `null` when any required pricing half is unknown:

- The catalog reference is missing.
- Neither subscription nor catalog pricing yields a rate.
- The catalog unit size is missing, non-numeric, infinite, zero, or negative.

The function does not independently reject a negative or non-finite `unitPrice`; rate validity is represented by the upstream product data and the presence checks in `unitPriceOf`. Callers should treat the returned value as unknown whenever it is `null` and should avoid presenting a derived figure in that case.

## `tokensForUsd`

### Signature

```typescript
export function tokensForUsd(amountUsd: number, tokenPrice: number | null): number | null
```

### Behavior

`tokensForUsd` estimates how many whole tokens a USD amount can buy at a previously resolved per-token price:

```text
floor(amountUsd / tokenPrice)
```

It returns `null` when:

- `tokenPrice` is `null`.
- `tokenPrice` is zero or negative.
- `amountUsd` is not finite.
- `amountUsd` is zero or negative.

The result is floored so the estimate never claims a fractional token quantity. The calculation uses the entry rate and is intended for tiles or previews such as `$20 → 2M tokens`; it is not a replacement for the backend's exact purchase quote.

```mermaid
flowchart TD
    Amount["USD Amount"] --> AmountValid{"Finite and Positive?"}
    Price["Per-Token Price"] --> PriceValid{"Non-null and Positive?"}
    AmountValid -->|"No"| EstimateUnknown["Return null"]
    PriceValid -->|"No"| EstimateUnknown
    AmountValid -->|"Yes"| Divide["Divide USD Amount by Token Price"]
    PriceValid -->|"Yes"| Divide
    Divide --> Floor["Floor to Whole Tokens"]
    Floor --> Estimate["Return Token Estimate"]
```

## End-to-End Data Flow

```mermaid
flowchart TD
    Product["Billing Product"] --> Unit["Read Unit Size"]
    Product --> CatalogRate["Resolve Catalog Rate"]
    Subscription["Tenant Subscription Product"] --> TenantRate["Resolve Tenant Rate"]
    TenantRate --> Choose["Prefer Tenant Rate"]
    CatalogRate --> Choose
    Choose --> ValidRate{"Rate Available?"}
    Unit --> ValidUnit{"Unit Size Valid?"}
    ValidRate -->|"No"| Unknown["Unknown Price"]
    ValidUnit -->|"No"| Unknown
    ValidRate -->|"Yes"| Divide["Rate / Unit Size"]
    ValidUnit -->|"Yes"| Divide
    Divide --> PerToken["Price Per Token"]
    PerToken --> Usd["USD Display Amount"]
    Usd --> Quantity["tokensForUsd"]
    Quantity --> Preview["Whole-Token Preview"]
```

## Integration Guidance

### Supplying Relay References

Callers should pass the generated Relay fragment references returned by a query or fragment container. The function expects fragment keys, not arbitrary objects. Relay inline data is read inside the module so callers do not need to duplicate the fragment field selection.

A caller may omit the subscription reference when no tenant-specific product is available. The default value is `null`, and the catalog rate is then used.

### Rendering Unknown Prices

Treat `null` as an explicit unknown state:

- Do not render `$0` as a substitute.
- Do not assume one token per pricing unit.
- Do not display a token quantity derived from an unknown rate.
- Allow the UI to show a loading, unavailable, or otherwise neutral state.

### Display Estimates Versus Charges

The module is suitable for explanatory pricing UI, such as a top-up tile or balance preview. It does not establish the amount charged. Product tiers, promotions, rounding, taxes, payment-provider rules, and backend purchase calculations may change the final invoice.

## Dependency Boundaries

The implementation has a small dependency surface:

| Dependency | Use |
| --- | --- |
| `react-relay` | Defines the inline fragments and reads their data. |
| Generated Relay types | Type the catalog and subscription fragment references. |
| `BillingPeriod` | Identifies the `UNLIMITED` package option. |
| Billing UI callers | Provide references and render the resulting estimate. |

The module does not depend on a state store, network client, formatting library, payment provider, or component library. This keeps the pricing arithmetic deterministic and easy to test independently.

## Edge Cases

| Input condition | Result | Reason |
| --- | --- | --- |
| Missing catalog reference | `aiTokenPrice` returns `null` | A unit size and catalog context are required. |
| Missing subscription reference | Catalog pricing is considered | Tenant override is optional. |
| Subscription has no usable rate | Catalog pricing is considered | A partial override must not hide a valid catalog rate. |
| Pay-as-you-go price exists | It wins within the product | It is the more specific rate. |
| No pay-as-you-go price, unlimited package price exists | Package price is used | It is the direct token-bank price. |
| Only an unlimited package tier exists | First tier unit price is used | It is the remaining catalog rate. |
| No usable rate | `null` | The price is unknown. |
| Unit size is missing or invalid | `null` | A block price cannot safely become a token price. |
| USD amount is non-positive or non-finite | `tokensForUsd` returns `null` | There is no valid purchase estimate. |
| Token price is non-positive or null | `tokensForUsd` returns `null` | Division would be meaningless or unsafe. |
| Valid amount and price | Floored token count | The estimate contains whole tokens only. |

## Testing Considerations

Tests for this module should cover both field precedence and defensive validation:

- Catalog pay-as-you-go pricing.
- Unlimited package direct pricing.
- Unlimited package tier pricing.
- Subscription pricing overriding catalog pricing.
- Subscription fallback to catalog pricing.
- Missing catalog and subscription references.
- Missing, zero, negative, string, and non-finite unit sizes.
- Positive and invalid USD amounts.
- Positive, zero, negative, and null per-token prices.
- Flooring behavior for non-integral token quantities.
- Large unit sizes represented as strings from GraphQL `Long` fields.

The most important regression test verifies that a two-million-token unit is divided by its unit size before `tokensForUsd` is called. A missing-unit-size fallback must remain prohibited because it can produce dramatically inflated estimates.

## Operational Summary

Billing Ai Token Price Types is a pure pricing boundary between Relay product data and billing-usage presentation. It gives tenant-specific subscription rates priority, falls back safely to catalog pricing, converts block rates using the catalog unit size, and returns explicit unknown values whenever a reliable estimate cannot be produced. Final billing remains the responsibility of the purchase and invoicing path rather than this display-oriented module.

# Billing Device Plan Selection Types

The Billing Device Plan Selection Types module defines the state and catalog contracts used by the device-plan picker in billing settings. Its implementation is the `useDevicePlanSelection` client hook, which adapts Relay product data and the current subscription into a stable selection, validates annual device quantities, calculates annual pricing, and produces the update payload consumed by checkout and subscription-update flows.

The implementation is located in [`use-device-plan-selection.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/billing-usage/components/plan/use-device-plan-selection.ts).

## Purpose And Scope

The module sits between billing product data and the plan-selection user interface. It is responsible for:

- Reading only the product fields required by the device-plan picker through Relay fragments.
- Identifying monthly pay-as-you-go and yearly package options.
- Establishing the opening plan from the current subscription, catalog availability, and fleet size.
- Preserving explicit user choices when product data arrives or changes.
- Representing monthly and annual choices in the shared product-selection shape.
- Validating annual quantities against minimum and unit-size constraints.
- Calculating the annual prepaid total and the catalog discount percentage.
- Building stable `ProductUpdates` data for subscription changes and checkout.

It does not perform the billing mutation itself. Instead, it returns the data and callbacks that a surrounding billing card or submit flow can use.

## Architectural Position

The module is a client-side adapter in the billing settings plan flow. Relay supplies product and subscription fragments, the hook normalizes them into a device-specific catalog, and shared plan-selection helpers translate the result into billing operations.

```mermaid
flowchart LR
    RelayProduct["Relay Product Fragment"] --> DeviceHook["useDevicePlanSelection"]
    RelaySubscription["Relay Subscription Product Fragment"] --> DeviceHook
    FleetSize["Managed Fleet Size"] --> DeviceHook
    DeviceHook --> Catalog["Device Plan Catalog"]
    DeviceHook --> Selection["Product Selection State"]
    DeviceHook --> Updates["Product Updates"]
    Updates --> SubscriptionFlow["Subscription Update Flow"]
    Updates --> CheckoutFlow["Checkout Flow"]
    DeviceHook --> PlanCard["Billing Plan Card"]
```

The hook imports shared plan-selection concepts from the neighboring `plan-selection` implementation, including `DevicePlanMode`, `ProductSelectionState`, `ProductUpdates`, `diffPackageUpdates`, and `buildCheckoutProduct`. It also uses the shared `activePackage` helper to determine whether the current subscription has a committed package.

## Core Contracts

### `UseDevicePlanSelectionArgs`

The hook accepts three inputs:

| Field | Type | Meaning |
| --- | --- | --- |
| `productRef` | Relay product fragment key or `null` | The product catalog. It may be `null` while the catalog is loading. |
| `subscriptionProductRef` | Relay subscription-product fragment key or `null` | The current subscription product used to establish the opening state and calculate diffs. |
| `fleetSize` | `number`, `null`, or `undefined` | The number of managed devices. When supplied, it contributes to the initial annual quantity. |

A missing product reference is treated as a loading state. The hook does not produce submit-ready updates until product data is available.

### `DevicePlanCatalog`

`DevicePlanCatalog` is the normalized catalog exposed to the UI:

| Field | Description |
| --- | --- |
| `paygOption` | The catalog pay-as-you-go option, or `null` when unavailable. |
| `annualOption` | The yearly package option, or `null` when unavailable. |
| `paygUnitPrice` | The monthly pay-as-you-go price per device, or `null`. |
| `annualUnitPrice` | The annual-commitment price per device per month, or `null`. |
| `discountPercent` | The rounded whole-percent reduction of the annual unit rate compared with the monthly rate. |
| `minDevices` | The minimum monthly device count, derived from the product floor and the first pay-as-you-go tier. |
| `minAnnualDevices` | The minimum annual device count, derived from the product floor and the first annual tier. |

The implementation uses a product rule of **10 managed devices** as the baseline minimum. Catalog tier starts can raise that minimum for the relevant billing period, but the monthly and annual floors are intentionally calculated independently.

### `DevicePlanState`

`DevicePlanState` is the resolved state used by the picker:

- `mode` is either the pay-as-you-go mode or annual mode.
- `quantity` is the device count carried by the annual selection.

The quantity is retained when the user switches modes. It is meaningful to annual billing, while pay-as-you-go uses the monthly option without a custom quantity.

### `DevicePlanChoice`

`DevicePlanChoice` stores only explicit user overrides:

- `mode` begins as `null` and becomes explicit after the user changes the mode.
- `quantity` begins as `null` and becomes explicit after the user edits the quantity.

This distinction prevents late-arriving Relay data from overwriting a choice the user already made. Until an override exists, the hook derives the value from the opening state.

### Shared Selection And Update Contracts

The hook produces two related shared shapes:

`ProductSelectionState` contains the billing representation selected for the product:

- Pay-as-you-go uses `payAsYouGoEnabled: true`.
- Pay-as-you-go uses a monthly billing period and the pay-as-you-go option identifier.
- Annual billing disables pay-as-you-go, uses a yearly billing period, the custom option identifier, and the selected quantity.

`ProductUpdates` contains the operation-ready result:

- `mode` identifies how devices will be paid for.
- `packageUpdates` is the add or cancel diff for an active paid subscription.
- `checkout` is the desired product state for checkout scenarios.
- `valid` indicates whether the current selection can be submitted.

## Relay Data Requirements

The product fragment requests:

- `unitSize`, which controls quantity granularity.
- `packageOptions.id` and `packageOptions.billingPeriod`.
- The first annual package option's price tiers.
- `payAsYouGoOption.id` and its price and price tiers.
- The spread required by the shared plan-selection helpers.

The subscription fragment delegates to the active-package fragment. This gives the hook the subscription information needed to identify an existing committed package without duplicating subscription-field selection.

```mermaid
flowchart TD
    Product["Product"] --> UnitSize["unitSize"]
    Product --> Packages["packageOptions"]
    Packages --> Annual["Yearly Package"]
    Annual --> AnnualTiers["Annual Price Tiers"]
    Product --> Payg["payAsYouGoOption"]
    Payg --> PaygTiers["Monthly Price Tiers"]
    Subscription["Subscription Product Detail"] --> ActivePackage["activePackage Helper"]
    UnitSize --> CatalogBuilder["Catalog Normalization"]
    AnnualTiers --> CatalogBuilder
    PaygTiers --> CatalogBuilder
    ActivePackage --> OpeningState["Opening State"]
    CatalogBuilder --> OpeningState
```

## Catalog Normalization

`buildDevicePlanCatalog` converts a nullable Relay product into a complete `DevicePlanCatalog` shape.

### Option Selection

- The pay-as-you-go option is read directly from `payAsYouGoOption`.
- The annual option is the first package whose billing period is `YEARLY`.
- If either option is absent, its normalized field is `null`.

### Unit Prices

The hook treats device pricing as period-based rather than quantity-tiered:

- The monthly rate comes from `payAsYouGoOption.price`.
- The annual rate comes from the first annual tier's `unitPrice`.
- Quantity changes the fleet total, not the per-device rate.

The annual total therefore follows this formula:

```text
annualTotal = quantity × annualUnitPrice × 12
```

The discount is calculated only when both rates exist and the monthly rate is greater than zero:

```text
discountPercent = round((1 - annualUnitPrice / paygUnitPrice) × 100)
```

The result is clamped at zero, so a yearly rate that is not cheaper does not produce a negative discount. Missing or unusable rates produce a discount of zero.

### Minimum Quantities

The hook calculates two independent floors:

```text
minDevices = max(10, firstPaygTier.from or 1)
minAnnualDevices = max(10, firstAnnualTier.from or 1)
```

GraphQL `Long` tier values are converted to numbers before comparison. Keeping the floors separate prevents an annual catalog start from changing the minimum for monthly metered billing.

## Initial State Resolution

The opening state is computed from the normalized catalog, current subscription, and normalized fleet size.

1. While the catalog is unavailable, the hook opens on pay-as-you-go with the baseline quantity of 10.
2. If the subscription has an active committed package and an annual option exists, the hook opens in annual mode.
3. Otherwise, if a pay-as-you-go option exists, the hook opens in pay-as-you-go mode.
4. If pay-as-you-go is unavailable, the hook falls back to annual mode.
5. The opening quantity is the greatest of:
   - the committed package quantity, when present;
   - the annual catalog minimum;
   - the supplied fleet size.

The fleet size is rounded up to the product's `unitSize` before it participates in this calculation. A missing fleet size contributes zero, so the annual minimum or committed quantity remains the effective floor.

```mermaid
flowchart TD
    Start["Resolve Opening State"] --> CatalogReady{{"Catalog Available?"}}
    CatalogReady -->|"No"| LoadingState["PAYG, Quantity 10"]
    CatalogReady -->|"Yes"| Committed{{"Committed Package And Annual Option?"}}
    Committed -->|"Yes"| AnnualState["ANNUAL"]
    Committed -->|"No"| PaygAvailable{{"PAYG Option Available?"}}
    PaygAvailable -->|"Yes"| PaygState["PAYG"]
    PaygAvailable -->|"No"| AnnualFallback["ANNUAL Fallback"]
    AnnualState --> Quantity["Max Of Committed Quantity, Annual Floor, Fleet Size"]
    PaygState --> Quantity
    AnnualFallback --> Quantity
```

## Selection Resolution And User Intent

The hook maintains one local `DevicePlanChoice` state object. The resolved mode uses the explicit mode only when that mode is still offered by the catalog. Otherwise, it falls back to the opening mode. The resolved quantity uses the explicit quantity when present, otherwise the opening quantity.

This gives the hook two useful properties:

- A catalog update cannot erase a deliberate user choice merely because the choice is represented separately from opening data.
- A choice for an option that disappears from the catalog cannot remain selected when that option is no longer available.

## Quantity Handling And Validation

The hook derives `unitSize` from the product and defaults it to 1 when the product value is missing or converts to zero. Fleet sizes and committed quantities are rounded up using:

```text
wholeUnits(devices) = ceil(devices / unitSize) × unitSize
```

For annual mode, the hook exposes two independent diagnostics:

- `quantityTooSmall` is true when the quantity is below `minAnnualDevices`.
- `quantityNotDivisible` is true when the quantity is not divisible by `unitSize`.

The final validity rule is:

```text
valid = mode is PAYG
     or (quantity > 0 and quantity is not too small and quantity is divisible by unitSize)
```

Pay-as-you-go is always valid from this hook's perspective because it has no custom annual quantity to validate.

### Committing Typed Quantities

`setQuantity` records a typed value without immediately rewriting the input. This permits a user to clear or replace the field while editing. `commitQuantity`, intended for blur or another commit event, snaps the value to:

- at least `minAnnualDevices`; and
- the next valid multiple of `unitSize`.

A `null` quantity is left unchanged by `commitQuantity`.

## Product Selection Mapping

The resolved device mode is mapped to the shared product-selection shape as follows:

```mermaid
flowchart LR
    Mode["Resolved Device Plan Mode"] --> PaygCheck{{"PAYG?"}}
    PaygCheck -->|"Yes"| PaygSelection["Monthly, PAYG Enabled, PAYG Option ID"]
    PaygCheck -->|"No"| AnnualSelection["Yearly, PAYG Disabled, Custom Option ID, Quantity"]
    PaygSelection --> Shared["Product Selection State"]
    AnnualSelection --> Shared
    Shared --> Diff["diffPackageUpdates"]
    Shared --> Checkout["buildCheckoutProduct"]
```

For pay-as-you-go, `customQuantity` is `null`; the catalog option represents the billing choice. For annual billing, the custom quantity is the resolved device count and the custom option identifier is selected.

## Update Construction

`updates` is memoized and remains `null` until a product is available. Once product data exists, it contains:

- the resolved mode;
- the package diff returned by `diffPackageUpdates` when the selection is valid, or an empty list when invalid;
- the checkout product returned by `buildCheckoutProduct`; and
- the validity flag.

This allows the parent to render validation feedback without submitting an invalid package diff. It also gives checkout and active-subscription paths a common selection-derived representation while preserving their different operation payloads.

```mermaid
sequenceDiagram
    participant Card as Billing Plan Card
    participant Hook as Device Plan Selection Hook
    participant Relay as Relay Store
    participant Helpers as Plan Selection Helpers
    Card->>Hook: Provide product, subscription, and fleet size
    Hook->>Relay: Read product and subscription fragments
    Relay-->>Hook: Product catalog and active package data
    Hook->>Hook: Normalize catalog and opening state
    Hook->>Helpers: Build selection, diff, and checkout data
    Helpers-->>Hook: Product updates
    Hook-->>Card: Catalog, state, validation, and callbacks
    Card->>Hook: Change mode or quantity
    Hook->>Hook: Recompute selection and validity
    Hook-->>Card: Stable updates for rendering or submission
```

## Returned API

The hook returns the following values:

| Return value | Role |
| --- | --- |
| `catalog` | Normalized options, prices, discount, and minimum quantities. |
| `mode` | Resolved current billing mode. |
| `quantity` | Resolved annual device quantity. |
| `unitSize` | Quantity granularity used by fleet normalization and validation. |
| `annualTotal` | Annual prepaid total, or `null` when the annual rate is unavailable. |
| `quantityTooSmall` | Annual quantity is below the annual minimum. |
| `quantityNotDivisible` | Annual quantity is not aligned to the product unit size. |
| `updates` | Memoized operation-ready selection data, or `null` while no product exists. |
| `setMode` | Records an explicit mode choice. |
| `setQuantity` | Records an explicit quantity choice. |
| `commitQuantity` | Clamps and rounds an edited quantity to a purchasable value. |

## Representative State Transitions

| Situation | Mode | Quantity | Validity |
| --- | --- | --- | --- |
| Catalog is loading | PAYG | 10 | No product updates yet |
| Existing committed annual package | ANNUAL | Greatest of committed quantity, annual floor, and fleet size | Valid when aligned to the unit size |
| No committed package with PAYG available | PAYG | Opening quantity | Valid |
| User selects annual and types a value below the annual floor | ANNUAL | Typed value | Invalid, `quantityTooSmall` is true |
| User types a non-divisible annual value | ANNUAL | Typed value | Invalid, `quantityNotDivisible` is true |
| User blurs an invalid annual field | ANNUAL | Rounded and clamped value | Valid if the resulting value satisfies both constraints |
| User selects a catalog option that later disappears | Opening mode is restored | Explicit quantity remains when present | Recomputed against the available mode |

## Design Considerations

### Period-Based Device Pricing

The implementation deliberately reads one rate per billing period. It uses the first annual price tier as the annual rate and does not select a different rate based on quantity. This keeps the displayed discount consistent for small and large fleets under the current product contract.

If device pricing becomes genuinely quantity-tiered, both the catalog normalization and discount calculation must change together. Otherwise, the first tier would continue to be used for every quantity.

### Independent Monthly And Annual Floors

The monthly and annual minimums are not shared. A yearly catalog may start at a higher tier without making a smaller fleet ineligible for monthly pay-as-you-go billing. The annual stepper and monthly messaging should therefore use `minAnnualDevices` and `minDevices` respectively.

### Stable Derived Objects

`selection` and `updates` are memoized. This is important because a parent can report the selection through an effect; creating a new object on every render could cause unnecessary effect execution or loops.

### Loading Behavior

The catalog can be absent while Relay data is loading. Consumers should use `updates === null` as the signal that there is nothing to submit yet, while still using the returned opening state to render a loading frame or placeholder plan state.

## Maintenance Guidance

When changing this module:

1. Preserve the distinction between opening values and explicit user choices.
2. Update both annual pricing and discount logic if the catalog's tier semantics change.
3. Keep minimum-device rules period-specific unless the backend introduces a single authoritative floor.
4. Validate annual quantity after applying both the minimum and unit-size rules.
5. Keep the shared `ProductSelectionState` mapping aligned with the consumers of `diffPackageUpdates` and `buildCheckoutProduct`.
6. Treat a missing product as a loading state rather than as an empty, submit-ready catalog.
7. Revisit the fixed baseline of 10 devices if the backend begins exposing a per-plan minimum.

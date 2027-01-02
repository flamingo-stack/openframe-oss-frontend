# Billing Plan Selection Types

The Billing Plan Selection Types module defines the shared selection model and transformation logic used by the billing plan picker. It converts a user's catalog-backed choice into either an `updateSubscription` package diff or a `createCheckoutSession` product target.

The module is located at `apps/web/src/app/(app)/settings/billing-usage/components/plan/plan-selection.ts`. Although the module is grouped with billing types, it also contains the pure decision functions that interpret a product selection and produce backend mutation inputs.

## Purpose And Scope

The module provides four closely related responsibilities:

- Define the selection state used by the plan picker.
- Define the normalized update result, including payment mode, package changes, checkout data, and validity.
- Resolve catalog product data through a Relay inline fragment.
- Translate selections into backend-compatible package updates and checkout products.

It deliberately keeps the two billing workflows separate:

- `diffPackageUpdates` produces an `ADD` or `CANCEL` diff for an existing paid subscription.
- `buildCheckoutProduct` produces the desired product state for checkout when there is no active paid subscription.

## Module Architecture

```mermaid
flowchart TD
    CatalogRef["Relay Product Catalog Reference"] --> Reader["Inline Catalog Reader"]
    ActiveRef["Active Subscription Product Reference"] --> ActiveReader["Active Package Reader"]
    Selection["Product Selection State"] --> Diff["Package Update Diff"]
    Selection --> Checkout["Checkout Product Target"]
    Reader --> Diff
    Reader --> Checkout
    ActiveReader --> Diff
    Diff --> UpdateInput["Package Update Input"]
    Checkout --> CheckoutInput["Product Checkout Input"]
```

The catalog reference is the source of product identity, billing options, and quantity granularity. The optional active subscription reference supplies the currently committed package and quantity only to the update-diff path.

## Core Data Types

### Product Selection State

`ProductSelectionState` is the input model for a single product's plan picker state:

```typescript
interface ProductSelectionState {
  payAsYouGoEnabled: boolean;
  billingPeriod: BillingPeriod;
  selectedPackageId: string | null;
  customQuantity: number | null;
}
```

| Field | Meaning |
| --- | --- |
| `payAsYouGoEnabled` | Whether the picker exposes or enables pay-as-you-go behavior. The transformation functions use the explicit `PAYG_OPTION_ID` selection to choose the PAYG path. |
| `billingPeriod` | The requested billing period used to select a matching catalog package option. |
| `selectedPackageId` | A package selection, the `CUSTOM_OPTION_ID` marker, the `PAYG_OPTION_ID` marker, or `null`. |
| `customQuantity` | The entered device or product count when the custom quantity option is selected. |

The selected package identifier is interpreted in three ways:

1. `PAYG_OPTION_ID` means that the product should be pay-as-you-go.
2. `CUSTOM_OPTION_ID` means that `customQuantity` must be validated against the catalog unit size.
3. Any other non-null value is parsed as a numeric quantity for a committed package selection.

### Product Updates

`ProductUpdates` is the aggregate result expected by the surrounding plan-selection flow:

```typescript
interface ProductUpdates {
  mode: DevicePlanMode;
  packageUpdates: PackageUpdateInput[];
  checkout: ProductCheckoutInput;
  valid: boolean;
}
```

- `mode` is either `PAYG` or `ANNUAL`. The mode also determines how the AI free-token grant follows the selected device payment arrangement.
- `packageUpdates` contains the active-subscription `ADD` or `CANCEL` operations.
- `checkout` contains the desired product state for trial, expired-trial, or canceled checkout states.
- `valid` is false when a custom quantity is absent, non-positive, or not a multiple of the catalog unit size.

This file defines the result contract, while the actual aggregation of these fields is performed by the surrounding billing plan flow.

### Selection Constants

The module exports two sentinel identifiers:

```typescript
const CUSTOM_OPTION_ID = '__custom__';
const PAYG_OPTION_ID = '__payg__';
```

They are UI-level markers, not catalog product option IDs. A PAYG marker selects the pay-as-you-go branch directly. A custom marker causes the entered quantity to be validated and then attached to a resolved committed option.

### Device Plan Mode

`DevicePlanMode` is the public payment-mode union:

```typescript
type DevicePlanMode = 'PAYG' | 'ANNUAL';
```

The implementation comments describe `PAYG` as monthly billing for the managed population and `ANNUAL` as a prepaid twelve-month device count at the yearly rate. The functions in this module use the selection model rather than the mode directly to construct mutation inputs.

## Catalog Data Contract

The module reads a deliberately small Relay fragment from `Product`:

```typescript
fragment planSelection_product on Product @inline {
  name
  unitSize
  packageOptions {
    id
    billingPeriod
  }
  payAsYouGoOption {
    id
  }
}
```

The `@inline` fragment is important because the readers are plain functions called by the picker hook rather than React components. `readCatalogProduct` uses `readInlineData` to obtain the fragment data synchronously.

The fragment supplies the following values:

- `name`: the product identity required by mutation inputs.
- `unitSize`: the quantity granularity for custom quantities.
- `packageOptions`: committed package option IDs and their billing periods.
- `payAsYouGoOption`: a fallback option when no committed package options are available.

The product name is narrowed once by `inputProductName`. Relay may expose a future enum value in a read result, but the mutation input enum does not accept that future member. The narrowing is localized because the value originated from the catalog product addressed by the input.

## Option And Quantity Resolution

### Committed Option Resolution

`committedOptionId` chooses the option attached to a committed quantity using this precedence:

1. The first package option whose `billingPeriod` matches the selection.
2. The first package option when no period-specific match exists.
3. The product's pay-as-you-go option when there are no package options.
4. `null` when the product exposes neither kind of option.

Catalog option IDs are Relay global IDs. `toCatalogOptionId` decodes an ID such as `ProductOption:<uuid>` and returns the raw UUID expected by `PackageUpdateInput.packageOptionId`. If decoding fails or the decoded value contains no colon, the original input is retained.

### Custom Quantity Validation

`validCustomQuantity` enforces the catalog's granularity contract:

- The quantity must be present.
- The quantity must be greater than zero.
- The quantity must be a whole multiple of `unitSize`.
- A missing or unusable `unitSize` defaults to `1`.

The function returns the original quantity when valid and `null` otherwise. No unit conversion occurs. The backend quantity, catalog pricing tier boundaries, and custom amount all represent the same real product count.

### Selected Quantity Resolution

`selectedQuantity` resolves a quantity independently of the payment path:

- For `CUSTOM_OPTION_ID`, it returns the validated custom quantity.
- For another selected package ID, it parses the identifier as an integer.
- For no selection or an invalid value, it returns `null`.

This keeps quantity interpretation shared by both subscription updates and checkout construction.

## Subscription Update Behavior

### `diffPackageUpdates`

Signature:

```typescript
function diffPackageUpdates(
  productRef: planSelection_product$key,
  currentSelection: ProductSelectionState,
  subscriptionProductRef: activePackage_subscriptionProduct$key | null,
): PackageUpdateInput[]
```

The function compares the desired selection with the active package and returns only the required mutation inputs.

```mermaid
flowchart TD
    Start["Read Product And Active Package"] --> Payg{{"PAYG Selected?"}}
    Payg -->|"Yes"| ActiveCommit{{"Active Commitment Exists?"}}
    ActiveCommit -->|"Yes"| Cancel["Return CANCEL For Active Commitment"]
    ActiveCommit -->|"No"| Empty["Return No Updates"]
    Payg -->|"No"| Resolve["Resolve Option And Quantity"]
    Resolve --> Same{{"Active Option And Quantity Match?"}}
    Same -->|"Yes"| Empty
    Same -->|"No"| Valid{{"Option And Quantity Valid?"}}
    Valid -->|"Yes"| Add["Return ADD For Desired Commitment"]
    Valid -->|"No"| Empty
```

The function follows these backend semantics:

- Selecting PAYG cancels an active committed package, if one exists.
- PAYG is not sent as a `PackageUpdateInput`; it is maintained by the backend's pay-as-you-go reconciliation invariant.
- Selecting a committed package returns one `ADD` operation when the desired option and quantity are valid.
- A package swap within the same product is also one `ADD`. The backend ends the previous active package at the new phase start, so the client does not emit a separate `CANCEL`.
- If the active package ID and quantity already match the desired state, the result is empty.
- Invalid or incomplete committed selections produce no update rather than an incomplete mutation input.

The active package is read through the shared `activePackage` reader. When `subscriptionProductRef` is null, there is no active commitment to compare or cancel.

## Checkout Behavior

### `buildCheckoutProduct`

Signature:

```typescript
function buildCheckoutProduct(
  productRef: planSelection_product$key,
  currentSelection: ProductSelectionState,
): ProductCheckoutInput
```

This function does not calculate an ADD or CANCEL diff. It describes the desired product state for checkout when the account is in a trial, expired-trial, or canceled state.

```mermaid
sequenceDiagram
    participant Picker as Plan Picker
    participant Types as Billing Plan Selection Types
    participant Catalog as Relay Catalog
    participant Checkout as Checkout Flow
    Picker->>Types: Provide selection and product reference
    Types->>Catalog: Read product name, options, and unit size
    alt PAYG selected
        Types->>Checkout: Return product with payAsYouGoEnabled true
    else Committed package selected
        Types->>Types: Resolve period option and quantity
        Types->>Checkout: Return product name, option ID, and quantity
    end
```

For PAYG, the result is:

```typescript
{
  productName,
  payAsYouGoEnabled: true,
}
```

For a committed selection, the result contains the product name, the resolved package option ID, and the selected quantity. It intentionally omits `payAsYouGoEnabled`. The backend decides whether metered usage continues beyond the committed allowance, and the implementation notes that sending PAYG on a product sold in advance is rejected rather than ignored.

Unlike the update-diff function, checkout construction does not inspect an active subscription. It only needs the catalog product and the desired selection.

## End-To-End Data Flow

```mermaid
flowchart LR
    UserChoice["User Plan Choice"] --> State["Product Selection State"]
    Product["Relay Product"] --> Catalog["Catalog Product"]
    State --> Quantity["Selected Quantity"]
    Catalog --> Quantity
    State --> Mode["PAYG Or Annual Mode"]
    Catalog --> Option["Committed Option ID"]
    Quantity --> Update["Subscription Diff"]
    Option --> Update
    Active["Active Package"] --> Update
    State --> CheckoutTarget["Checkout Product Target"]
    Catalog --> CheckoutTarget
    Update --> SubscriptionMutation["updateSubscription"]
    CheckoutTarget --> CheckoutMutation["createCheckoutSession"]
```

The same product catalog and selection state feed both output paths, but only subscription updates consume active subscription data. This separation prevents checkout code from accidentally treating a target state as an incremental diff.

## Invariants And Edge Cases

- A PAYG selection never emits an ADD for a PAYG option through `diffPackageUpdates`.
- A committed selection never adds `payAsYouGoEnabled` to checkout output.
- A custom quantity must be a positive multiple of the catalog `unitSize`.
- A package option is selected by billing period when possible, but the first available package option is used as a fallback.
- A product with no committed package options can still resolve its PAYG option as an option ID fallback.
- A product with no package options and no PAYG option produces no committed package update and a checkout target with a null package option ID.
- Relay global option IDs are normalized before they are passed to backend package-update inputs.
- An unchanged active option and quantity produce an empty update list, avoiding unnecessary subscription mutations.
- An invalid selection is represented through `null` quantities or an empty update list. The surrounding flow should use `ProductUpdates.valid` to prevent submission of invalid custom amounts.

## Integration Guidance

Consumers should provide a Relay key that satisfies the `planSelection_product` fragment and should not reconstruct product names or option IDs from UI labels. The catalog is the authoritative source for those values.

When an active subscription exists, pass its subscription-product Relay key to `diffPackageUpdates`. For checkout-only states, pass `null` to the diff function or use `buildCheckoutProduct` directly, depending on the surrounding flow.

Keep validation and mutation routing aligned with this module:

1. Store the user's choice in `ProductSelectionState`.
2. Calculate validity from the custom quantity rules.
3. Use `diffPackageUpdates` for an active paid subscription.
4. Use `buildCheckoutProduct` for a checkout target state.
5. Submit only the generated backend input appropriate to that lifecycle state.

## Relationship To Billing Plan Components

Billing Plan Selection Types is a contract boundary inside the billing-usage plan area. It is consumed by the plan picker and neighboring checkout and subscription-update flows. The module does not render UI, call Relay mutations, or fetch catalog data itself. Instead, it centralizes the rules that keep UI selections, catalog identifiers, subscription diffs, and checkout targets consistent.

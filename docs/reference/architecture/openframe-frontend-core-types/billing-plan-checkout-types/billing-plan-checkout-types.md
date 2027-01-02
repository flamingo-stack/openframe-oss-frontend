# Billing Plan Checkout Types

The Billing Plan Checkout Types module defines the state contract and orchestration logic for selecting a device plan, choosing optional or required AI credit, and preparing a complete subscription checkout payload. Its implementation is the `usePlanCheckout` hook in `apps/web/src/app/(app)/settings/billing-usage/components/plan/use-plan-checkout.ts`.

The module does not render the checkout form or create a Stripe session. Instead, it supplies a stable view-model to both checkout surfaces: the subscription lock screen and the billing page's activation modal. Both surfaces can use the same device selection, AI credit selection, totals, country prompt state, and target product list.

## Purpose and Responsibilities

Billing Plan Checkout Types coordinates several independently loaded or user-controlled values into one checkout-ready result:

- Billing catalog products and subscription usage from a Relay fragment.
- Device-plan selection and validation from `useDevicePlanSelection`.
- AI token pricing and top-up selection from `aiTokenPrice` and `useAiTopUp`.
- Free-token allowances from `freeTokensForPlan`.
- Current and next billing totals from `checkoutSummary`.
- Billing-country initialization and validation prompts.
- The complete target product list expected by checkout-session creation.

The central design principle is that checkout describes the complete target subscription, not a delta from the current subscription. Consequently, the hook includes the selected device product and every other catalog product in `checkoutProducts`.

## Module Boundary

```mermaid
flowchart LR
    RelayQuery["Relay Query Data"] --> CheckoutHook["usePlanCheckout Hook"]
    DeviceCatalog["Device Product Catalog"] --> DeviceSelection["useDevicePlanSelection"]
    SubscriptionState["Subscription And Usage"] --> CheckoutHook
    AICatalog["AI Product Catalog"] --> TokenPricing["aiTokenPrice"]
    TokenPricing --> RequiredTopUp["Required AI Top Up"]
    TokenPricing --> OptionalTopUp["Optional AI Top Up"]
    DeviceSelection --> CheckoutHook
    RequiredTopUp --> CheckoutHook
    OptionalTopUp --> CheckoutHook
    CheckoutHook --> CheckoutForm["Checkout Form View Model"]
    CheckoutForm --> SessionCreator["Checkout Session Creation"]
```

The hook is an adapter between GraphQL data and the form's domain model. UI code should consume `PlanCheckout` rather than reimplementing product lookup, activation rules, fleet-size calculation, or top-up selection.

## Core Types

### PlanCredit

`PlanCredit` describes the AI credit currently selected in the form:

| Field | Type | Meaning |
| --- | --- | --- |
| `topUp` | `AiTopUp` | The active top-up controller, either required or optional. |
| `optional` | `boolean` | Whether the checkout can proceed without purchasing AI credit. |
| `usd` | `number` | The amount currently represented by the field, including custom values below the minimum. Zero means no credit. |
| `tokens` | `number \| null` | The number of tokens represented by the selected amount, or `null` when pricing or amount data is unavailable. |

The `usd` field intentionally follows custom input even when the value is invalid. This keeps the displayed total synchronized with the field while validation remains responsible for preventing checkout below the minimum.

### PlanCheckout

`PlanCheckout` is the complete hook result:

| Field | Type | Purpose |
| --- | --- | --- |
| `loading` | `boolean` | Indicates that the billing catalog has not arrived. |
| `plan` | `DevicePlanSelection` | Device catalog, selected mode, quantity, and update metadata. |
| `fleetSize` | `number \| null` | Active plus inactive devices counted by billing. |
| `summary` | `CheckoutSummary \| null` | Current and next billing totals. |
| `firstBillingDate` | `Date` | The first monthly invoice date, captured once when the hook initializes. |
| `showAi` | `boolean` | Whether the AI product is available. It remains true while catalog data is loading. |
| `freeTokens` | `number` | Free monthly AI tokens for the selected annual or monthly plan. |
| `credit` | `PlanCredit` | The selected AI credit and its token equivalent. |
| `purchasedBalance` | `{ tokens: number; usd: number } \| null` | Remaining prepaid tokens when activation purchase is waived and a positive balance exists. |
| `autoTopUp` | `boolean` | Whether recurring top-up should be enabled after activation. |
| `setAutoTopUp` | `(enabled: boolean) => void` | Updates the auto-top-up switch. |
| `canAutoTopUp` | `boolean` | True when the current selection contains a repeatable credit amount. |
| `billingCountry` | `IsoCountryCode \| null` | Country sent to checkout as the starting billing country. |
| `setBillingCountry` | `(country: IsoCountryCode) => void` | Updates the buyer's country. |
| `billingCountryPrompt` | `number` | Number of times the form requested a missing country. |
| `promptBillingCountry` | `() => void` | Increments the prompt counter so the form can focus or highlight the country field. |
| `checkoutProducts` | `ProductCheckoutInput[]` | The complete product target for the checkout session. |
| `hasInvalidQuantity` | `boolean` | Indicates that the selected device quantity cannot be billed. |
| `tokenAmountUsd` | `number \| null` | The AI amount to send to checkout, or `null` when no charge is selected. |

## Relay Input Contract

The hook reads a `Query` fragment named `usePlanCheckout_query`. The fragment requests three groups of data:

1. `billingPlan.id` and `billingPlan.products` provide the sellable catalog. Each product includes the fragments needed for AI pricing and device-plan selection.
2. `subscription.activationTokenPurchaseRequired` determines whether a monthly activation credit is mandatory.
3. `subscription.products` and `subscription.usage` provide the current device product and billing usage, including prepaid token balance.

The implementation intentionally calculates fleet size from `subscription.usage` rather than a separate device query:

```text
fleetSize = activeDevices + inactiveDevices
```

This keeps billing counts available even when a locked workspace cannot query its device list. If no usage period is available, `fleetSize` is `null`, allowing the device-selection layer to represent that state explicitly.

## Product Resolution

Catalog products are resolved by the `OpenframeProduct` enum:

- `MANAGED_DEVICES` becomes the device product passed to `useDevicePlanSelection`.
- `AI_ASSISTANCE` becomes the AI product passed to `aiTokenPrice`.
- All remaining products are preserved as additional checkout products.

The AI product is treated as a prepaid token product. It is therefore always emitted with `payAsYouGoEnabled: false` rather than leaving the field absent. Other products are emitted with only their product name and retain their own backend defaults.

```mermaid
flowchart TD
    Catalog["Billing Catalog"] --> FindDevices["Find Managed Devices Product"]
    Catalog --> FindAI["Find AI Assistance Product"]
    Catalog --> FindOther["Find Remaining Products"]
    FindDevices --> DevicePlan["Device Plan Selection"]
    FindAI --> AIChoice["AI Credit Choice"]
    FindOther --> OtherInputs["Other Product Inputs"]
    AIChoice --> AIInput["AI Product With Meter Disabled"]
    DevicePlan --> ProductList["Complete Checkout Product List"]
    AIInput --> ProductList
    OtherInputs --> ProductList
```

## Checkout State Lifecycle

### Loading State

When the Relay fragment has no billing catalog, `loading` is true and `summary` is `null`. The hook still creates the device-selection and top-up controllers with empty or null product references so each form slot can render its own pending state.

`showAi` also remains true while loading. This preserves the established loading layout for the AI portion of the form and changes it only after the catalog definitively shows that AI is not for sale.

### Device Plan State

`useDevicePlanSelection` receives:

- The catalog's managed-device product.
- The currently subscribed managed-device product, if present.
- The calculated fleet size.

The returned selection determines the billing mode, selected quantity, catalog rates, and checkout update. The checkout summary uses this selection to calculate the device portion of the total.

The hook considers a prepaid annual plan when `plan.mode` is `ANNUAL`. A device quantity is invalid only when a plan update exists and its `valid` flag is false. If there is no update yet, `hasInvalidQuantity` is false because there is no proposed quantity to reject.

### AI Credit State

Two independent top-up controllers are created:

- Required credit: presets of 10, 20, and 50 USD, with 10 USD initially selected.
- Optional credit: presets of 10 and 20 USD, with `NO_TOP_UP` initially selected and no-credit selection allowed.

The hook keeps both controllers alive so a user's required-plan choice is not lost when they inspect an optional annual plan, and vice versa. The active controller is selected using `creditOptional`:

```text
creditOptional = prepaidYear OR NOT activationTokenPurchaseRequired
```

A missing backend flag defaults to required behavior. This is conservative: until the server explicitly waives activation credit, a monthly checkout must continue to request it.

The credit amount is normalized as follows:

```text
typedUsd = custom selection ? Number(customUsd) : selected amount or 0
creditUsd = AI product is available ? typedUsd : 0
```

This prevents an unavailable AI product from contributing an amount to the checkout. `tokenAmountUsd` uses the selected preset amount and becomes `null` when no amount is selected, while `credit.usd` continues to represent the typed field value.

### Purchased Balance

The existing prepaid balance is exposed only when all of the following are true:

- The backend does not require an activation token purchase.
- The remaining token count is greater than zero.
- The value can be converted to a number from the GraphQL `Long` representation.

GraphQL `Long` values may arrive as strings or numbers, so the hook normalizes `purchasedTokensRemaining` with `Number(...)`. A waived purchase with no remaining tokens returns `null` rather than a zero-valued balance object.

### Billing Country State

The initial country is `browserCountry`. This is only a starting point: the buyer can change it, and Stripe may request or update address information later. If browser detection provides no country, the value starts as `null`.

The form should call `promptBillingCountry` when the checkout button is pressed without a country. Each call increments `billingCountryPrompt`, allowing a consuming component to focus the field and present a validation message. The hook does not perform focus management itself.

### Billing Date State

`firstBillingDate` is initialized as one month after the hook's first render and stored with `useState`. It is not recalculated on every render. This ensures that the date presented in the form remains stable while the user edits the checkout.

## Data Flow

```mermaid
sequenceDiagram
    participant Form as Checkout Form
    participant Hook as usePlanCheckout
    participant Relay as Relay Fragment
    participant Device as Device Plan Selection
    participant Credit as AI Top Up Controller
    participant Summary as Checkout Summary

    Form->>Hook: Request checkout view model
    Hook->>Relay: Read catalog and subscription data
    Relay-->>Hook: Return products and usage
    Hook->>Device: Resolve device product and fleet size
    Device-->>Hook: Return mode quantity and update
    Hook->>Credit: Select required or optional controller
    Credit-->>Hook: Return amount and token conversion
    Hook->>Summary: Calculate current and next totals
    Summary-->>Hook: Return checkout summary
    Hook-->>Form: Return PlanCheckout
    Form->>Hook: Change plan credit country or auto top up
    Hook-->>Form: Return updated checkout state
```

## Checkout Product Construction

`checkoutProducts` is empty until `plan.updates` exists. Once an update is available, the list is assembled in this order:

1. The selected managed-device checkout input.
2. Every non-device catalog product.
3. The AI product, if present, with `payAsYouGoEnabled: false`.
4. Any other product as a bare `{ productName }` input.

This ordering makes the selected device plan explicit while preserving the catalog's complete product set. Omitting non-device products would describe a partial target subscription and could unintentionally disable AI assistance during activation.

## Summary And Validation Semantics

The summary is created only after the catalog is available. It receives:

- The selected billing mode.
- The calculated fleet size.
- The selected device quantity.
- The catalog minimum device quantity.
- Monthly and annual device rates.
- The normalized AI credit amount.

The hook exposes validation-related information but does not submit the checkout or display errors. Consumers should prevent submission when `hasInvalidQuantity` is true, when a required custom credit is below the configured minimum, or when `billingCountry` is missing.

The required custom-credit error is generated as:

```text
Enter <fallback minimum currency> or more to continue.
```

The fallback minimum comes from `FALLBACK_MIN_TOP_UP_USD`. Preset and custom-credit validation itself belongs to `useAiTopUp`.

## Auto Top Up

Auto top-up is local form state initialized to false. It can be enabled only when the active top-up selection is not `NO_TOP_UP`:

```text
canAutoTopUp = topUp.selection != NO_TOP_UP
```

The switch does not change the current credit amount. It records whether the backend should repeat that credit after the subscription starts, with the repeat threshold determined by checkout processing. A consumer should therefore render the switch separately from the credit amount and disable or hide it when `canAutoTopUp` is false.

## Consumer Guidance

A checkout form consuming `PlanCheckout` should follow this sequence:

1. Render pending states while `loading` is true or while individual plan fields are pending.
2. Render device choices from `plan`, including its catalog and validity state.
3. Render AI controls only when `showAi` is true.
4. Use `credit.optional` to decide whether no AI credit is a valid choice.
5. Use `credit.usd` for the live displayed total and `tokenAmountUsd` for the checkout input.
6. Show `purchasedBalance` only when it is non-null.
7. Collect or confirm `billingCountry` before starting checkout.
8. Reject invalid quantities before submitting.
9. Submit `checkoutProducts` as the complete target product list rather than constructing a diff in the UI.

## Edge Cases And Invariants

- A missing catalog produces `loading: true`, `summary: null`, and an empty checkout product list until a plan update exists.
- A missing `activationTokenPurchaseRequired` value is treated as required.
- An annual plan never requires an activation credit, even if the monthly backend flag says one is required.
- AI credit is forced to zero when the catalog does not include the AI product.
- AI is always emitted as prepaid with pay-as-you-go disabled.
- A custom amount may appear in `credit.usd` while still being invalid for submission.
- Purchased balance is omitted when the token bank is empty.
- Fleet size includes both active and inactive devices.
- The first billing date does not move as the form rerenders.
- Country prompting is represented by a counter so consumers can react on every failed submission attempt.

## Source And Maintenance Notes

The implementation is maintained in `apps/web/src/app/(app)/settings/billing-usage/components/plan/use-plan-checkout.ts`. Changes to the checkout contract should be evaluated alongside the device-plan selection, AI top-up, checkout summary, and checkout-session input code that consume or supply these values.

When adding a product to the billing catalog, verify whether it belongs in `checkoutProducts` and whether it needs an explicit checkout option. When changing activation rules, preserve the conservative default for missing backend flags and update both required and optional top-up behavior. When changing usage fields, keep the fleet-size and purchased-balance calculations aligned with billing semantics rather than device-list availability.

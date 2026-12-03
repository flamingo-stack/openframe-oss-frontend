# Settings Billing Usage

The Settings Billing Usage module is the web application's subscription, plan, invoice, AI-token, and usage-management surface. It combines Relay-backed billing data with local form state and mutations for three closely related workflows:

- viewing the current subscription, scheduled plan changes, invoices, and usage;
- purchasing AI tokens and configuring automatic AI-balance top-ups;
- selecting a device plan and completing or updating a subscription;
- cancelling, renewing, or undoing a pending downgrade; and
- exercising development-only billing test-clock and synthetic-usage controls.

The module is implemented under `apps/web/src/app/(app)/settings/billing-usage`. Its UI uses shared components from `@flamingo-stack/openframe-frontend-core`, while billing state and mutations are obtained from the application's Relay GraphQL schema, the `/chat/graphql` endpoint for ticket totals, and Fleet REST endpoints for monitoring counts.

## Architecture Overview

The module is organized around four feature areas and a small set of shared readers:

```mermaid
flowchart TD
    Page["Billing and Usage Page"] --> Billing["Billing and Subscription"]
    Page --> AiBalance["AI Balance and Token Usage"]
    Page --> Plan["Plan Selection and Checkout"]
    Page --> Cancel["Cancellation Flow"]
    Page --> TestClock["Development Test Clock"]
    Billing --> Shared["Shared Relay Readers and Billing Helpers"]
    AiBalance --> Shared
    Plan --> Shared
    Cancel --> Shared
    Shared --> Relay["Relay GraphQL Store"]
    Shared --> Stripe["Stripe Checkout, Portal, and Invoices"]
    Cancel --> ChatGraph["AI-agent GraphQL"]
    Cancel --> Fleet["Fleet REST API"]
```

### Responsibilities By Area

| Area | Primary responsibility | Representative components |
| --- | --- | --- |
| AI Balance | Display token pricing and balances, purchase tokens, and configure automatic top-ups | `AutoTopUpStatus`, `ManageAiBalanceForm`, `useAiTopUp`, `usePurchaseTokens`, `useUpdateAutoTopUp` |
| Billing | Render plan and invoice information and choose contextual header actions | `BillingPageFrame`, `PlanSections`, `InvoicesFilterModal`, `useBillingPageActions` |
| Plan | Model device-plan selection, calculate totals, collect billing country, and start checkout | `usePlanCheckout`, `useDevicePlanSelection`, `SubscriptionSubmitButton` |
| Cancellation | Explain cancellation impact, offer retention alternatives, cancel the subscription, and show its effective date | `CancelSubscriptionFlow`, `CancelOfferModal`, `useCancellationImpact` |
| Shared | Keep active-package, schedule, balance, allocation, pricing, and Stripe-window semantics consistent | `activePackage`, `planSchedule`, `aiBalanceState`, `deviceAllocation`, `aiTokenPrice`, `stripe-window` |
| Test Clock | Advance or reset development Stripe clocks and seed synthetic billing usage | `useTestClock`, `useBillingProvisioningStatus`, `useSeedTestUsage` |

## Runtime Data Flow

Relay fragments provide the subscription and catalog records to presentation components. Mutations either update the Relay store directly or invalidate it when the server response is too small to describe the changed subscription state.

```mermaid
sequenceDiagram
    participant User
    participant UI as "Billing UI"
    participant Relay
    participant API as "Billing GraphQL"
    participant Stripe

    User->>UI: Open Billing and Usage
    UI->>Relay: Read subscription, catalog, usage, and invoices
    Relay->>API: Fetch missing records
    API-->>Relay: Return billing data
    Relay-->>UI: Render cards, plan sections, and actions
    User->>UI: Save plan or balance change
    UI->>API: Commit Relay mutation
    API-->>UI: Return mutation result or errors
    UI->>Relay: Link payload or invalidate store
    UI->>Stripe: Open checkout, portal, or hosted invoice when required
```

## AI Balance and Usage

The AI-balance area treats tokens as prepaid value. The catalog supplies a price per token block, and `aiTokenPrice` converts the catalog unit price into a price per token. `tokensForUsd` then estimates how many tokens a dollar amount represents for the selection UI. The estimate is explicitly not the invoice amount: the backend determines the final quantity at purchase time.

### Balance State

`aiBalanceState` is the shared reader for free and purchased tokens. It reads the subscription's free-token grant, free-token consumption, purchased-token remainder, and purchased-token value. It produces the balance tone and one alert state:

- `trial-exhausted` when a trial has consumed its free grant;
- `low` when a paid workspace is approaching exhaustion; and
- `empty` when the paid balance is exhausted.

Trial workspaces do not receive a paid-balance warning from this reader because activation, rather than purchasing more tokens, is the appropriate action.

### One-Time Top-Ups

`useAiTopUp` owns the selection state shared by the billing-page modal and plan checkout. It supports preset amounts, a custom whole-dollar amount, and an optional `Don't top up` choice. It keeps typed text separate from the parsed amount so editing does not cause the field to fight the user.

The standard presets are 20, 50, and 100 dollars. Prepaid annual checkout uses a smaller set, 20 and 50 dollars, and starts with `Don't top up` available. A top-up is complete only when a selection resolves to an amount at or above the configured minimum.

`usePurchaseTokens` sends `purchaseTokens` through Relay. The mutation creates an invoice and returns a hosted payment URL. The hook opens a deferred browser tab during the user gesture, navigates that tab once the URL arrives, and credits are expected only after the invoice is paid.

### Automatic Top-Ups

`AutoTopUpStatus` normalizes the `AutoTopUpSettings` fragment for all AI-balance surfaces. It preserves saved threshold, amount, and spend-limit values even when auto top-up is disabled, allowing the form to restore them when re-enabled. It also translates backend disabled and paused reasons into UI states.

The arrangement has three dollar settings:

- `thresholdUsd`: the balance below which a refill is attempted;
- `amountUsd`: the amount charged for each refill; and
- `spendLimitUsd`: the maximum charged during the last 30 days, or no limit when empty.

`validateAutoTopUpSettings` enforces whole dollars, backend-provided minimums, a threshold lower than the refill amount, and a spend limit at least as large as one refill. Empty spend-limit text maps to `null`, which removes the limit in the update input.

`spendLimitUsage` produces the progress-bar percentage and clamps reached limits to 100 percent. `SpendLimitBar` renders the normal or error-toned progress state. `AutoTopUpNotice` explains whether the system switched refills off because of payment failure, abandoned authentication, or a missing payment method, or whether refills are temporarily paused by the spend limit.

`ManageAiBalanceForm` chooses one of three intents from the checkbox and saved state:

1. enable and save the threshold, amount, and limit;
2. disable the standing arrangement while preserving its settings; or
3. buy a one-time top-up when the arrangement was already disabled and remains unchecked.

`useUpdateAutoTopUp` relinks the mutation payload to the Relay `autoTopUpSettings` root record, so the billing card and modal update without a separate page read. If no payment method exists, the response carries `paymentMethodSetupUrl`; the form stays open and directs the user to add a card.

### Model Rates

`ModelTokenRatesPopover` lazily reads `aiModelRates` only after the rates popover opens. Its loading and error boundaries are local to the popover, preventing a failed or blocked rates query from blanking the billing page or paywall. The shared `ModelTokenRates` component renders model, provider, input-rate, and output-rate data.

## Billing and Subscription Management

### Page Frame and Header Actions

`BillingPageFrame` supplies the stable title, safe back navigation to Settings, and action slots. In the read-only desktop build, `READ_ONLY_BILLING_ACTIONS` exposes a single action that opens billing in the browser.

`useBillingPageActions` derives actions from subscription status and feature flags:

- pending cancellation exposes `Renew Subscription`;
- an active subscription with a scheduled downgrade exposes `Undo Downgrade`;
- past-due, suspended, or cancelled states expose `Pay Overage` when an invoice URL exists;
- trials expose `Activate Subscription`;
- an available AI balance exposes `Manage AI Balance`; and
- the menu may expose `Change Plan`, `Customer Portal`, and `Cancel Subscription`.

The hook intentionally keeps plan changes in the menu so the primary action can communicate the subscription's most urgent state.

### Plan Sections

`PlanSections` reads the subscription schedule and renders the current plan. When a pending package or a commitment lapse is scheduled, it renders `UpdatedPlanSection` beside the current plan. Trials do not render a plan section because they have no billable plan yet.

`UpdatedPlanSection` uses the same vocabulary as the current plan: billing cycle, device rate, free AI tokens, and start date. A pending package reads its own billing period and scheduled price when available. A pay-as-you-go fallback has a monthly cycle and obtains its metered device rate from the catalog.

### Invoices

`InvoicesFilterModal` is the narrow-screen equivalent of invoice-table header controls. It maps TanStack sorting and column-filter state to the shared `FilterModal` representation and maps the result back. Status filters are committed on Apply, while sorting changes immediately. Empty filter selections are discarded so the table can distinguish an unfiltered empty table from a filtered no-results state.

### Subscription State Mutations

`useResumeSubscription` clears a pending cancellation. Because the mutation returns only a Boolean, it invalidates the Relay store after success so billing pages and subscription guards refetch the new active state.

`useCancelPendingDowngrade` removes a scheduled package or a scheduled lapse to pay-as-you-go. It invokes a caller callback after both success and failure because the page must refetch even when another tab has already changed the subscription.

`useUpdateSubscription` applies package changes in place. It deliberately returns only the subscription status and errors, then lets callers refetch the complete plan and invoice data. This avoids replacing a richer cached invoice list with a partial mutation selection.

## Plan Selection and Checkout

The plan workflow is shared by the paywall and the Activate Subscription modal. `usePlanCheckout` owns the complete form model, while the surrounding surface decides how to frame totals and the submit action.

```mermaid
flowchart LR
    Catalog["Billing Catalog"] --> DeviceSelection["Device Plan Selection"]
    Subscription["Current Subscription"] --> DeviceSelection
    DeviceSelection --> Updates["Product Updates"]
    Catalog --> AiChoice["AI Top-Up Choice"]
    Usage["Subscription Usage"] --> AiChoice
    AiChoice --> CheckoutDetails["Checkout Details"]
    DeviceSelection --> CheckoutProducts["Checkout Products"]
    CheckoutDetails --> Submit["Subscription Submit Button"]
    CheckoutProducts --> Submit
    Submit -->|"No active paid subscription"| Checkout["Stripe Checkout Session"]
    Submit -->|"Active subscription"| Update["Update Subscription"]
```

### Device Plan Model

`useDevicePlanSelection` supports two modes:

- `PAYG`: monthly metered billing with no prepaid total; and
- `ANNUAL`: a yearly committed quantity with a prepaid total.

The catalog supplies pay-as-you-go and annual rates, package options, price-tier entry values, and quantity granularity. The module enforces a minimum of 10 managed devices unless a larger catalog floor applies. Annual quantity must also be a positive multiple of the product's `unitSize`.

`plan-selection` converts a selection into either a package-update diff or a checkout target. Switching between committed package tiers is one `ADD`, because the backend ends the active package when the new package begins. Switching to pay-as-you-go uses `CANCEL` for the committed package; pay-as-you-go itself is maintained by the backend invariant and is not sent as a package update.

`activePackage` is the canonical reader for the active subscription package. It returns the package option identifier used by cancellation and update mutations and the committed quantity used to seed the picker.

### Checkout Totals and Country

`PlanTotalSummary` distinguishes prepaid annual charges from metered monthly charges. Annual checkout displays the annual device amount plus any AI top-up as due today. Pay-as-you-go displays only the immediate AI top-up and the future first device billing date.

`BillingCountrySelect` provides searchable ISO country selection, including common aliases such as `UK`, `USA`, and `America`. `BillingCountryCard` explains that country determines tax handling and whether a VAT ID is required. The field is required only when the `billing-country-step` feature flag is enabled.

`SubscriptionSubmitButton` chooses between `createCheckoutSession` and `updateSubscription`:

- checkout creates the full target plan, optional AI top-up, auto-top-up switch, and billing country, then redirects to Stripe;
- update applies package differences in place and may create an invoice for an upgrade; and
- invalid custom quantities and invalid AI amounts are reported on submit rather than hidden behind a permanently disabled button.

`stripe-window` opens Stripe checkout, customer portal, and hosted invoices in separate tabs. Deferred tabs are opened before asynchronous mutations complete so popup blockers do not reject the eventual Stripe URL.

### Quantity Editing

`QuantityStepper` intentionally keeps the text input uncontrolled while React owns the numeric value. This preserves clearing, caret position, and partial edits. Non-digit input is rejected before it reaches the DOM where possible, and the owner clamps the quantity to the minimum and step on blur or Enter.

## Cancellation Workflow

`CancelSubscriptionFlow` owns a three-step state machine:

```mermaid
stateDiagram-v2
    [*] --> Reason
    Reason --> Offer: "Reason selected"
    Offer --> Reason: "Keep subscription"
    Offer --> Cancelled: "Confirm cancellation"
    Offer --> PlanChange: "Compare plans"
    Cancelled --> [*]: "Close"
    PlanChange --> [*]: "Continue in plan picker"
```

The first step collects a cancellation reason and optional comment. `CancelOfferModal` maps the reason to a retention offer:

- expensive or underused subscriptions are offered a smaller plan;
- missing features point to the roadmap; and
- technical issues or other reasons point to support.

The destinations are resolved through the application's route registry and open in a new tab so the cancellation decision remains intact.

`useCancelSubscription` sends the optional reason and description, invalidates the Relay store because the mutation returns only a Boolean, and lets the page refetch the pending-cancellation state. The final modal displays the effective cancellation date and whether the subscription includes a package.

`useCancellationImpact` loads best-effort loss counts from transports not covered by the main billing schema. It queries total tickets from `/chat/graphql` and policy and saved-query counts from Fleet. Each source is settled independently; a failed ancillary source contributes zero rather than preventing the cancellation flow from explaining the available impact.

## Shared Billing Readers

### Subscription Schedule

`planSchedule` identifies the active and pending device packages, pending cancellation, pay-as-you-go rate, current plan end date, next plan start date, and whether the plan carries the AI product. It treats a commitment that ends without a pending package as a scheduled reversion to pay-as-you-go. A pending cancellation is kept separate so the page does not display the same date as both a plan transition and a cancellation.

### Device Allocation

`deviceAllocation` reads backend-provided device usage, allocation, committed overage, and current overage. It distinguishes pay-as-you-go from committed plans and identifies whether pay-as-you-go overage billing is active. The page warns only when a committed plan has actual overage, not merely when usage approaches its allowance.

### AI Pricing

`aiTokenPrice` prefers the subscription's negotiated rate, then the catalog rate. It divides the price of the catalog unit by `unitSize`; it does not assume a unit size of one when the catalog is incomplete. Returning `null` for an unknown rate prevents the UI from displaying a misleading token price.

## Development Test-Clock Controls

The test-clock area is development and staging functionality guarded by the `test-clock` feature flag.

- `useAdvanceTestClock` moves the Stripe test clock by days and/or hours, invalidates the Relay store, and reports partial GraphQL errors instead of treating them as success.
- `useResetTestClock` deletes and recreates the test billing customer through the backend operation, invalidates the store, and reports reset failures.
- `useBillingProvisioningStatus` polls every three seconds while provisioning is pending, keeps polling errors quiet for a bounded number of attempts, and stops when the backend reports readiness.
- `useSeedTestUsage` creates synthetic billing usage for a selected metric, invalidates cached aggregates, and returns the resulting billing date and value.

Polling uses `fetchQuery` rather than a suspense query so the billing panel remains visible while provisioning status changes.

## Error, Loading, and Cache Behavior

The module uses local loading and error boundaries deliberately:

- the AI-balance modal keeps a failed read inside the modal rather than taking down the page;
- the model-rates popover loads and fails independently from the page or paywall;
- plan cards draw their own loading states while catalog data arrives;
- mutation hooks show contextual toast messages and preserve the page when a form can recover; and
- mutations that return insufficient subscription state invalidate or refetch the Relay store instead of pretending the cached state is complete.

The most important cache rule is that a mutation response must not replace a richer cached record with a smaller selection. Subscription cancellation, renewal, test-clock operations, and usage seeding therefore invalidate the store. Auto-top-up updates are different: the mutation returns the complete inline settings fragment and explicitly relinks it to the `autoTopUpSettings` root field.

## External Boundaries

The module consumes the following runtime boundaries:

| Boundary | Usage |
| --- | --- |
| Main Relay GraphQL schema | Subscription, billing-plan, product, usage, invoice, AI-rate, and auto-top-up reads and mutations |
| `/chat/graphql` | Total ticket count used by cancellation-impact messaging |
| Fleet REST API | Monitoring-policy and saved-query counts used by cancellation-impact messaging |
| Stripe | Checkout sessions, customer portal sessions, hosted invoices, payment-method setup, and subscription lifecycle |
| `@flamingo-stack/openframe-frontend-core` | Shared layout, form, progress, modal, loading, error, icon, token-rate, and toast components |

The frontend application consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library at the pinned package URL recorded by the repository ecosystem metadata. The frontend application itself publishes the `openframe_console` Cargo artifact at version `0.1.0`; this billing module is part of the web application and does not define that artifact's billing behavior.

## Maintenance Guidance

When changing this module:

1. Preserve the shared readers for active packages, plan schedules, AI pricing, balance tone, and device allocation; adding a second interpretation at a call site can make adjacent cards disagree.
2. Keep whole-dollar and minimum validation aligned with backend inputs, and send `null` explicitly when an omitted setting means removal.
3. Treat invoice, checkout, customer-portal, and hosted-invoice navigation as external-tab flows so the current selection or billing page remains available.
4. Invalidate or refetch subscription-derived state when a mutation returns only a Boolean or a deliberately narrow payload.
5. Keep development test-clock operations behind their feature flag and outside production-only schema assumptions.
6. Preserve local loading and error boundaries around popovers and modals; ancillary billing reads should not make the entire workspace unusable.

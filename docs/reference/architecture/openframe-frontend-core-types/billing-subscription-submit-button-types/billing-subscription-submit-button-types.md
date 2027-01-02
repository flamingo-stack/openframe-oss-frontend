# Billing Subscription Submit Button Types

## Overview

The Billing Subscription Submit Button Types module defines the checkout-specific `CheckoutDetails` contract used by the billing subscription submit button. The contract carries the optional AI credit top-up, automatic top-up preference, billing country, and callbacks needed to validate or react to a checkout press.

The same submit button supports two subscription paths:

- **Checkout path:** Creates a Stripe Checkout session for a buyer without an active paid subscription.
- **Update path:** Applies package changes to an existing paid subscription without redirecting to a payment page.

This module is a type-focused boundary inside the billing plan flow. Its primary exported type is implemented in `subscription-submit-button.tsx` and is consumed by the button's checkout branch.

**Source:** [Subscription Submit Button](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/billing-usage/components/plan/subscription-submit-button.tsx)

## Module Role

`CheckoutDetails` describes data that is specific to creating a new subscription checkout. It deliberately separates checkout-only information from the common button inputs, such as the selected products and button label.

The type supports four responsibilities:

1. Carry the initial AI top-up amount and whether automatic replenishment should be enabled.
2. Allow the top-up control to validate its own value before checkout starts.
3. Carry the buyer's country when the billing-country step is enabled.
4. Let the parent form respond to a missing country or to every button press.

The type does not create a checkout session, perform mutations, or determine whether the organization needs checkout. Those behaviors remain in the submit button and its checkout and subscription-update hooks.

## Architecture Overview

```mermaid
flowchart LR
    PlanSelection["Plan Selection"] --> SubmitButton["Subscription Submit Button"]
    CheckoutDetails["Checkout Details"] --> SubmitButton
    FeatureFlags["Billing Feature Flags"] --> SubmitButton
    SubmitButton -->|"New subscription"| CheckoutHook["Create Checkout Session"]
    SubmitButton -->|"Existing subscription"| UpdateHook["Update Subscription"]
    CheckoutHook --> Stripe["Stripe Checkout"]
    UpdateHook --> BillingMutation["Subscription Update Mutation"]
    SubmitButton --> Toast["Billing Validation Toast"]
```

The module sits between plan-selection state and the action layer. Plan selection supplies the desired products and, for a checkout, the `CheckoutDetails` value. The submit button combines those inputs with feature-flag state and delegates the resulting action to the appropriate hook.

## Exported Contract

### Checkout Details

`CheckoutDetails` is an exported TypeScript interface with optional fields because the same button can operate with or without an AI top-up and with or without the billing-country feature enabled.

```typescript
interface CheckoutDetails {
  tokenAmountUsd?: number | null;
  autoTopUpEnabled?: boolean;
  validateTopUp?: () => string | null;
  billingCountry?: IsoCountryCode | null;
  onCountryMissing?: () => void;
  onPress?: () => void;
}
```

### `tokenAmountUsd`

- Represents the first AI top-up charged during checkout.
- Uses whole dollars and corresponds to the checkout input's token amount.
- Defaults to `null` when no amount is supplied.
- Is sent only when the value is greater than zero. Non-positive or absent values become `undefined` before the checkout mutation is called.
- Applies to the checkout flow only. Existing subscribers top up from the billing page instead of attaching the top-up to a subscription update.

### `autoTopUpEnabled`

- Controls whether the AI top-up repeats after the subscription starts.
- Defaults to `false`.
- Is sent only when a positive `tokenAmountUsd` exists.
- This pairing prevents an automatic top-up switch from being submitted without an amount to charge. The backend rejects that invalid combination.

### `validateTopUp`

- Is an optional callback owned by the AI top-up input.
- Returns an error string when the amount is invalid or `null` when validation succeeds.
- Runs after the country check and before the checkout mutation.
- When it returns an error, the button shows a destructive toast titled `Check the AI credit` and does not create a checkout session.

### `billingCountry`

- Represents the buyer's country using the local `IsoCountryCode` type.
- Is read only when the `billing-country-step` feature flag is on.
- Is required by the button while that flag is on.
- Is omitted from the mutation when the feature flag is off.
- A `null` value is treated as missing while the country step is active.

### `onCountryMissing`

This callback runs when checkout is pressed while the country step is active but no country has been selected. The button remains clickable rather than disabled, allowing the parent form to show a field-level message and focus the country control.

### `onPress`

This callback runs for every checkout button press, before checkout-specific validation. It is not called by the update branch. Consumers can use it for press tracking or form-level interaction state without changing the action result.

## Checkout And Update Paths

The submit button selects its behavior with `needsCheckout`.

| Condition | Action | Redirect behavior | Primary disabled conditions |
| --- | --- | --- | --- |
| `needsCheckout` is `true` | Calls the checkout-session hook | Redirects to Stripe after session creation | Pending action, no selected products, activation disabled, or country flag still loading |
| `needsCheckout` is `false` | Calls the subscription-update hook | Does not redirect; an upgrade may create an invoice later | Pending action or no package updates |

The checkout path has no current-plan diff to compare. The update path requires at least one package update because an empty update would have no subscription change to apply.

## Checkout Data Flow

```mermaid
flowchart TD
    Press["Buyer presses checkout"] --> PressCallback["Run onPress"]
    PressCallback --> CustomCheck{{"Custom amount valid?"}}
    CustomCheck -->|"No"| AmountToast["Show invalid amount toast"]
    CustomCheck -->|"Yes"| CountryLoading{{"Country flag loading?"}}
    CountryLoading -->|"Yes"| Wait["Wait for flag state"]
    CountryLoading -->|"No"| CountrySelected{{"Country required and missing?"}}
    CountrySelected -->|"Yes"| FocusCountry["Run onCountryMissing"]
    CountrySelected -->|"No"| TopUpCheck["Run validateTopUp"]
    TopUpCheck --> TopUpValid{{"Top-up valid?"}}
    TopUpValid -->|"No"| TopUpToast["Show AI credit toast"]
    TopUpValid -->|"Yes"| Normalize["Normalize amount and optional fields"]
    Normalize --> CreateSession["Create checkout session"]
    CreateSession --> StripeRedirect["Redirect to Stripe"]
```

The order of checks is intentional:

1. The press callback observes the interaction first.
2. Invalid custom package quantities are rejected before any checkout-specific field is submitted.
3. A loading country flag state pauses the action without guessing whether country data is required.
4. A missing required country invokes the form callback rather than producing a generic toast.
5. The AI top-up validates only after the country requirement is satisfied.
6. The mutation receives normalized values, including an omitted top-up switch when there is no positive amount.

## Normalization Rules

Before calling the checkout hook, the button transforms the optional input as follows:

| Input | Checkout payload behavior |
| --- | --- |
| Positive `tokenAmountUsd` | Sends the amount in `tokenAmountUsd` |
| `null`, `undefined`, or a non-positive amount | Omits `tokenAmountUsd` |
| `autoTopUpEnabled` with a positive amount | Sends the boolean value |
| `autoTopUpEnabled` without a positive amount | Omits `autoTopUpEnabled` |
| Country step off | Omits `billingCountry` |
| Country step on with a selected country | Sends the selected country |
| Country step on with no country | Does not call the checkout mutation |

This normalization keeps the checkout request compatible with backend validation and ensures that the automatic top-up switch cannot be detached from a chargeable top-up amount.

## Validation And Disabled State

The module distinguishes between conditions that should disable a button and conditions that should produce an explanation after a press.

### Disabled Conditions

The checkout button is disabled when:

- Either mutation is pending.
- No checkout products have been selected.
- The `billing-activation` feature flag is off.
- The `billing-country-step` flag is still loading.

The update button is disabled when:

- Either mutation is pending.
- There are no package updates.

### Press-Time Validation

Invalid amounts do not disable the button. When `hasInvalidCustom` is true, the button remains pressable and shows an `Invalid amount` destructive toast. This gives the form an opportunity to report the problem near the relevant field while also providing feedback if that field is outside the current viewport.

Checkout-only validation also occurs at press time:

- Missing country calls `onCountryMissing`.
- A top-up validation error produces the `Check the AI credit` toast.
- A country flag loading state returns without starting a mutation.

The update path returns without a mutation when `packageUpdates` is empty, even though the button is also rendered disabled for that state.

## Component Interaction

```mermaid
sequenceDiagram
    participant Buyer
    participant Button as Submit Button
    participant Flags as Feature Flags
    participant TopUp as Top Up Validator
    participant Checkout as Checkout Hook
    participant Stripe as Stripe Checkout
    Buyer->>Button: Press action
    Button->>Flags: Read billing activation and country step
    Button->>Button: Check pending, products, and custom amount
    Button->>TopUp: Validate top-up
    TopUp-->>Button: Error or success
    Button->>Checkout: Submit normalized checkout input
    Checkout->>Stripe: Create session and redirect
```

For an existing paid subscription, the final interaction changes: the button calls the update hook with `packageUpdates` and passes `onUpdated` as the mutation success callback. The update branch does not use `CheckoutDetails`.

## Usage Pattern

A checkout consumer supplies `checkout` when the selected subscription requires a new checkout session:

```tsx
<SubscriptionSubmitButton
  needsCheckout={true}
  packageUpdates={[]}
  checkoutProducts={products}
  hasInvalidCustom={hasInvalidCustom}
  checkout={{
    tokenAmountUsd: topUp.amountUsd,
    autoTopUpEnabled: topUp.autoTopUpEnabled,
    validateTopUp: topUp.validate,
    billingCountry,
    onCountryMissing: focusBillingCountry,
    onPress: trackCheckoutPress,
  }}
  label="Continue to checkout"
/>
```

The component applies defaults when `checkout` is omitted. In particular, the top-up amount becomes `null`, the automatic top-up switch becomes `false`, and the country becomes `null`.

## Ownership And Boundaries

The module's type boundary keeps responsibilities separate:

- **Plan selection:** Chooses products, package quantities, and whether checkout is needed.
- **AI top-up control:** Owns top-up-specific validation and supplies `validateTopUp`.
- **Country form control:** Owns country selection and focus behavior through `billingCountry` and `onCountryMissing`.
- **Feature-flag hooks:** Determine whether billing activation and country collection are available.
- **Submit button:** Orders validation, normalizes checkout data, and chooses checkout versus update.
- **Checkout and update hooks:** Perform the respective backend or Stripe-facing operation.
- **Toast hook:** Reports invalid custom amounts and top-up errors.

Keeping these concerns outside `CheckoutDetails` means the interface remains a transport contract rather than a second state store or a payment implementation.

## Failure Scenarios

| Scenario | Result |
| --- | --- |
| Custom package quantity is invalid | Destructive invalid-amount toast; no mutation |
| Country flag is loading | Button handler returns; no mutation |
| Required country is missing | `onCountryMissing` runs; no mutation |
| Top-up validator returns an error | Destructive AI-credit toast; no mutation |
| Checkout catalog has no products | Button is disabled |
| Billing activation is disabled | Checkout button is disabled |
| Update selection has no changes | Update button is disabled and handler has an empty-list guard |
| Checkout or update is pending | Button shows loading state and is disabled |

## Maintenance Guidance

When changing this module:

1. Keep checkout-only fields in `CheckoutDetails`; do not add update-flow state to the interface.
2. Preserve the distinction between omitted values and explicit values, especially for `tokenAmountUsd`, `autoTopUpEnabled`, and `billingCountry`.
3. Update the validation order if a new prerequisite is introduced, so the user receives field-specific feedback where possible.
4. Keep invalid user input pressable unless there is a strong reason to prevent the form from explaining the error.
5. Verify both feature-flag states when changing country behavior: the country must be required when the step is on and omitted when it is off.
6. Preserve pending-state handling across both hooks so repeated presses cannot submit duplicate actions.

## Summary

Billing Subscription Submit Button Types provides the checkout-specific data contract for a dual-purpose billing action. `CheckoutDetails` carries optional AI top-up and country data plus validation and interaction callbacks, while the surrounding submit button coordinates feature flags, validation, normalization, loading state, and mutation selection. The result is a single billing action that can safely start a new Stripe checkout or update an existing subscription without conflating their payloads or user feedback.
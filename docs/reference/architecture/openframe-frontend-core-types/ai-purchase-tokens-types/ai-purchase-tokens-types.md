# Ai Purchase Tokens Types

The Ai Purchase Tokens Types module defines the caller-facing options contract for the AI token purchase flow. It is implemented alongside the `usePurchaseTokens` hook in the billing and usage area and gives callers a typed way to react after an invoice has been successfully created and opened.

The module is intentionally small: its core component is the `PurchaseTokensOptions` interface. The interface does not model billing balances, invoices, payment status, or token amounts. Those concerns remain with the mutation, the payment provider, and subsequent balance reads.

## Module Purpose

`PurchaseTokensOptions` provides an optional success callback for consumers of `usePurchaseTokens`. A caller can pass the callback when it needs to close or reset UI after the invoice has been returned and navigated to, such as a purchase modal.

The contract separates two responsibilities:

- **Purchase execution:** handled by `usePurchaseTokens`, Relay, and the `purchaseTokens` GraphQL mutation.
- **Consumer UI response:** handled by the optional `onSuccess` callback.

The callback is only associated with a successful invoice-opening path. It is not an error callback and does not indicate that the invoice has been paid or that tokens have already been credited.

## Location and Ownership

The module belongs to the web application’s billing and usage settings area:

- **Source file:** `apps/web/src/app/(app)/settings/billing-usage/components/ai-balance/use-purchase-tokens.ts`
- **Core type:** `PurchaseTokensOptions`
- **Primary consumer:** `usePurchaseTokens`
- **Transport:** Relay GraphQL mutation `usePurchaseTokensMutation`
- **Mutation operation:** `purchaseTokens(amountUsd: Float!)`

[View the source implementation](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/billing-usage/components/ai-balance/use-purchase-tokens.ts)

## Type Contract

```typescript
interface PurchaseTokensOptions {
  /** The invoice exists and its page is open. Callers in a modal close on this. */
  onSuccess?: () => void;
}
```

### `onSuccess`

`onSuccess` is an optional zero-argument callback. The hook invokes it after all of the following have occurred:

1. The purchase mutation completes without a Relay error.
2. The response contains a non-empty `paymentUrl`.
3. The deferred browser tab navigates to the payment URL.

The callback is appropriate for local UI cleanup, for example closing a purchase dialog or clearing a selected amount. It should not be used as confirmation of payment. The implementation documents that tokens are credited only after the invoice is paid, and the balance changes when the payment is processed.

## Architecture Overview

The type sits at the boundary between billing UI state and the purchase hook. It carries no runtime behavior and has no dependency on Relay or Stripe itself; those dependencies are used by the hook that consumes the type.

```mermaid
flowchart LR
    Caller["Billing UI Caller"] -->|"amountUsd and options"| PurchaseHook["usePurchaseTokens Hook"]
    PurchaseHook -->|"PurchaseTokensOptions.onSuccess"| Caller
    PurchaseHook -->|"Relay mutation"| BillingApi["Billing GraphQL API"]
    BillingApi -->|"paymentUrl"| PurchaseHook
    PurchaseHook -->|"Navigate invoice tab"| PaymentProvider["Payment Provider Invoice"]
    PaymentProvider -->|"Paid invoice"| TokenBalance["AI Token Balance"]
```

## Runtime Responsibilities

Although `PurchaseTokensOptions` is a type-only contract, understanding the hook’s runtime behavior is necessary for using it correctly.

### Caller

The caller supplies a whole-dollar amount and may supply an options object:

```typescript
mutate(amountUsd, {
  onSuccess: () => {
    closePurchaseDialog();
  },
});
```

The caller should keep `onSuccess` focused on local presentation state. It should not assume that the token balance is immediately updated.

### Deferred Invoice Tab

The hook opens a deferred tab before the mutation resolves. This preserves the original user gesture and reduces the chance that a browser popup blocker will prevent the invoice from opening. When the API returns a valid URL, the tab navigates to that URL.

### Relay Mutation

The hook sends the requested amount through the `purchaseTokens` mutation. The response asks only for `paymentUrl`, because the immediate result is an invoice destination rather than a completed token credit.

### Payment and Balance Update

Payment completion occurs outside the hook. Tokens are credited after the invoice is paid, and the page obtains the updated balance on a later fetch. `onSuccess` therefore means “the invoice page was opened,” not “the purchase was paid.”

## Purchase Data Flow

```mermaid
sequenceDiagram
    participant User as User
    participant UI as Billing UI
    participant Hook as Purchase Hook
    participant API as Billing GraphQL API
    participant Tab as Invoice Tab
    participant Pay as Payment Provider
    participant Balance as Token Balance

    User->>UI: Select amount and confirm
    UI->>Hook: mutate(amountUsd, options)
    Hook->>Tab: Open deferred tab
    Hook->>API: purchaseTokens(amountUsd)
    API-->>Hook: paymentUrl
    Hook->>Tab: Navigate to invoice
    Hook-->>UI: Invoke onSuccess
    User->>Pay: Pay invoice
    Pay-->>Balance: Credit tokens after payment
    UI->>Balance: Read balance on a later fetch
```

## Success and Failure Paths

The type exposes only a success callback, while the hook handles failures internally with toast notifications and deferred-tab cancellation.

```mermaid
flowchart TD
    Start["Caller invokes mutate"] --> OpenTab["Open deferred invoice tab"]
    OpenTab --> Mutation["Commit purchaseTokens mutation"]
    Mutation --> Result{{"Mutation completed?"}}
    Result -->|"No"| CancelError["Cancel tab and show error toast"]
    Result -->|"Yes"| UrlCheck{{"paymentUrl returned?"}}
    UrlCheck -->|"No"| CancelMissing["Cancel tab and show missing invoice toast"]
    UrlCheck -->|"Yes"| Navigate["Navigate tab to invoice"]
    Navigate --> Success["Invoke onSuccess"]
    Success --> Payment["Customer pays invoice"]
    Payment --> Credit["Backend credits AI tokens"]
```

### Successful Invoice Creation

On success, the hook:

1. Reads `response.purchaseTokens?.paymentUrl`.
2. Shows an `Invoice Opened` success toast.
3. Navigates the deferred tab to the invoice URL.
4. Invokes `options?.onSuccess?.()`.

The callback is optional, so consumers that do not need UI cleanup can omit the options object.

### Missing Invoice URL

A completed mutation without a usable `paymentUrl` is treated as a failed top-up. The hook cancels the deferred tab and shows a destructive `Top-up Failed` toast. `onSuccess` is not called.

### Relay or Backend Error

When Relay reports an error, the hook cancels the deferred tab and displays the message returned by `getRelayErrorMessage`, with `Failed to buy AI tokens` as the fallback. `onSuccess` is not called.

## State and Timing Model

The hook returns an `isPending` flag, but that flag is not part of `PurchaseTokensOptions`. Consumers should use the hook’s returned state to disable repeated submissions or show progress while the mutation is in flight.

| Event | Deferred tab | `onSuccess` | Token balance |
| --- | --- | --- | --- |
| Mutation starts | Open with preparation message | Not called | Unchanged |
| Mutation errors | Cancelled | Not called | Unchanged |
| No invoice URL | Cancelled | Not called | Unchanged |
| Invoice URL returned | Navigated to invoice | Called | Usually unchanged |
| Invoice is paid | Payment provider handles payment | Already called | Credited after payment processing |
| Later balance fetch | No hook action | No hook action | Updated value is read |

## Integration Guidance

### Closing a Purchase Modal

The documented use case is closing a modal after the invoice has opened:

```typescript
const { mutate, isPending } = usePurchaseTokens();

function handlePurchase(amountUsd: number) {
  mutate(amountUsd, {
    onSuccess: () => {
      setPurchaseDialogOpen(false);
    },
  });
}
```

The callback should not close the modal before the mutation succeeds. Closing it only after `onSuccess` ensures that the user has an invoice destination available in the new tab.

### Resetting Local Form State

A form can reset its selected amount or temporary validation state in `onSuccess`. Do not reset state in a way that implies payment completion unless the UI separately observes the eventual balance update.

### Avoiding Payment Assumptions

Do not use `onSuccess` to:

- Mark an invoice as paid.
- Add tokens directly to local balance state.
- Treat the purchase as settled without a payment confirmation.
- Replace a later balance or billing-status fetch.

## Relationship to Nearby Billing Types

The broader billing and usage area contains separate contracts for AI balance, token pricing, automatic top-up updates, and billing actions. `PurchaseTokensOptions` is narrower than those models: it describes only a post-invoice-opening callback for the purchase hook.

The module tree identifies the following adjacent concerns:

- **AI balance:** top-up choices and AI balance state.
- **AI token pricing:** rate and product information used to present prices.
- **Automatic top-up updates:** options for changing automatic refill behavior.
- **Billing actions:** subscription and billing-page operations.

Those concerns should remain separate from `PurchaseTokensOptions` so that the purchase callback does not become a container for payment state, product pricing, or subscription state.

## Design Invariants

The following invariants are important when changing this contract or its hook:

1. `onSuccess` remains optional so callers can use the mutation without UI lifecycle handling.
2. The callback remains zero-argument because the hook does not promise payment or balance data at invoice-opening time.
3. The callback runs only after a valid payment URL is available and the invoice tab has been navigated.
4. Error and missing-URL paths never invoke `onSuccess`.
5. Token crediting remains payment-driven and is not performed by the client hook.
6. The amount passed to the hook remains a whole-dollar purchase value; validation and backend minimums are enforced outside this type.

## Testing Considerations

Tests for consumers or future changes to the hook should verify:

- A caller can omit the options argument.
- A caller can provide `onSuccess` with no parameters.
- `onSuccess` runs after a valid `paymentUrl` is returned.
- `onSuccess` does not run when the mutation errors.
- `onSuccess` does not run when the response omits `paymentUrl`.
- The deferred tab is cancelled on both failure paths.
- The callback is not treated as confirmation that tokens were credited.
- Pending UI uses `isPending` rather than trying to infer request state from `PurchaseTokensOptions`.

## Summary

Ai Purchase Tokens Types is a focused type boundary for the AI token purchase flow. Its `PurchaseTokensOptions` interface gives billing UI callers one optional lifecycle hook, `onSuccess`, which runs after a valid invoice has been opened. The contract deliberately stops short of representing payment completion or token balance changes, preserving a clear separation between invoice navigation, payment processing, and subsequent balance retrieval.

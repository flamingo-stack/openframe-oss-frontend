# Billing Page Actions Types

The Billing Page Actions Types module defines the typed contract and decision logic for the billing page header. It converts the current subscription state, feature flags, permissions, and available callbacks into two presentation-ready collections: header action buttons and grouped menu actions.

The module is implemented by `useBillingPageActions` in [`use-billing-page-actions.tsx`](<https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/(app)/settings/billing-usage/components/billing/use-billing-page-actions.tsx>). It does not render controls itself and does not own modal state. Instead, it supplies labels, variants, loading state, disabled state, permission requirements, and click handlers to the billing page header.

## Purpose and Scope

Billing Page Actions Types centralizes the rules for what a workspace can do from the billing page header. It handles four broad concerns:

- Producing the primary and secondary header buttons.
- Producing optional menu entries for plan changes, the customer portal, and cancellation.
- Mapping subscription states to the state-specific action, such as renewing or paying an overdue invoice.
- Applying the billing-management permission gate and mutation loading states consistently.

The module is intentionally presentation-oriented. Subscription mutations, modals, navigation, and refetch behavior are supplied by the caller or by specialized billing hooks. This keeps the action policy in one place while allowing the page to retain ownership of URL state and modal state.

## Architecture Overview

```mermaid
flowchart TD
    Page["Billing Page"] --> Hook["useBillingPageActions"]
    Subscription["Subscription Fragment"] --> Hook
    Flags["Feature Flags"] --> Hook
    Permission["BILLING_MANAGE Requirement"] --> Hook
    BillingHooks["Billing Mutation Hooks"] --> Hook
    Hook --> Header["Billing Header"]
    Hook --> Buttons["Page Action Buttons"]
    Hook --> Menu["Actions Menu Groups"]
    Buttons --> User["User Billing Action"]
    Menu --> User
```

The hook consumes a Relay fragment reference rather than a plain subscription object. Relay resolves the fragment before the decision logic evaluates status, invoices, and scheduled plan information.

## Public Contracts

### Billing Page Actions

`BillingPageActions` is the return value of the hook:

| Property | Type | Description |
| --- | --- | --- |
| `actions` | `PageActionButton[]` | Header buttons ordered from the quieter secondary action to the rightmost accent action. |
| `menuActions` | `ActionsMenuGroup[]` | Grouped menu entries for plan, portal, and cancellation operations. |

The implementation constructs the button list so that the state-specific action, when present, is last. The rightmost button is therefore the accent action.

### Billing Page Actions Args

`BillingPageActionsArgs` is the hook input contract:

| Property | Type | Description |
| --- | --- | --- |
| `subscription` | `useBillingPageActions_subscription$key \| null` | Relay fragment reference. A `null` value means there is no subscription record and no action is returned. |
| `readOnly` | `boolean` | Selects the desktop or non-mutating presentation. Read-only mode returns the predefined read-only actions and no menu. |
| `onChangePlan` | `() => void` | Opens the plan-change flow or acts as the fallback when no hosted invoice URL is available. |
| `onActivate` | `() => void` | Opens the activation flow for a trial subscription. |
| `onManageAiBalance` | `(() => void) \| null` | Opens the AI balance flow when the page determines that an AI balance can be managed. |
| `onCancel` | `() => void` | Opens the cancellation flow. |
| `onRenewed` | `() => void` | Runs after a successful subscription renewal so the page can refresh derived state. |
| `onUndoDowngradeSettled` | `() => void` | Runs after an undo-downgrade attempt, whether it succeeds or fails, so stale subscription data is not retained. |

The argument interface is local to the module, while `BillingPageActions` is the exported result contract.

## Subscription Data Contract

The Relay fragment `useBillingPageActions_subscription` reads the minimum subscription data needed for header decisions:

| Field | Use |
| --- | --- |
| `status` | Resolved into a `SubscriptionStatus` value and used to select the state-specific action. |
| `pendingInvoices.id` | Identifies an outstanding invoice record. |
| `pendingInvoices.createdAt` | Orders pending invoices so the newest invoice is considered first. |
| `pendingInvoices.hostedInvoiceUrl` | Supplies the Stripe-hosted payment destination for `Pay Overage`. |
| `...planSchedule_subscription` | Supplies schedule information used to detect a pending downgrade through `currentPlanEndsOn`. |

The fragment is read with `useFragment`. If Relay has no data for the supplied reference, the hook returns empty action collections rather than attempting to infer a billing state.

## Action Decision Model

The hook evaluates conditions in a deliberate order:

1. Read-only mode takes precedence over all subscription logic.
2. A missing subscription reference or fragment result produces no actions.
3. Menu entries are derived from plan availability, feature flags, and subscription status.
4. The accent status action is selected by state priority.
5. The optional AI balance action is added as the outline action when supplied.

```mermaid
flowchart TD
    Start["Evaluate Billing Page"] --> ReadOnly{{"Read Only?"}}
    ReadOnly -->|"Yes"| ReadOnlyResult["Return Read Only Actions"]
    ReadOnly -->|"No"| HasData{{"Subscription Data?"}}
    HasData -->|"No"| EmptyResult["Return Empty Actions"]
    HasData -->|"Yes"| Resolve["Resolve Subscription Status"]
    Resolve --> Menu["Build Menu Actions"]
    Menu --> Status["Select Status Action"]
    Status --> Balance["Add AI Balance Action When Available"]
    Balance --> Result["Return Header and Menu Actions"]
```

## Header Action Rules

### Read-Only Mode

When `readOnly` is `true`, the hook returns `READ_ONLY_BILLING_ACTIONS` and an empty `menuActions` array. No subscription data, mutation hook, or feature flag can add a mutating action to this result.

### Missing Subscription

When the fragment result is `null`, the hook returns:

```typescript
{ actions: [], menuActions: [] }
```

This represents a page with no subscription record to act on.

### Renew Subscription

A subscription with `PENDING_CANCELLATION` receives the accent action `Renew Subscription`.

- The click handler invokes `useResumeSubscription`.
- The mutation is passed `onRenewed` as its success callback.
- The button is loading and disabled while the mutation is pending.
- The operation clears scheduled cancellation in place; it does not begin checkout.

This branch has priority over the scheduled-downgrade and overdue branches.

### Undo Downgrade

An active subscription receives `Undo Downgrade` when `planSchedule(data).currentPlanEndsOn` is not `null`.

- The click handler invokes `useCancelPendingDowngrade`.
- The mutation receives `onUndoDowngradeSettled` as its settled callback.
- The button is loading and disabled while the mutation is pending.
- The current plan remains in place and the staged plan is removed.

A staged package by itself is not sufficient. The module relies on the schedule helper's current-plan end date, which distinguishes a real scheduled downgrade from a checkout package waiting on payment.

### Pay Overage

The statuses `PAST_DUE`, `SUSPENDED`, and `CANCELED` are treated as overdue for the header action. They receive the accent action `Pay Overage`.

The click behavior is:

1. Sort `pendingInvoices` by `createdAt` descending.
2. Select the newest invoice with a non-empty `hostedInvoiceUrl`.
3. Open that URL in an external tab when one exists.
4. Fall back to `onChangePlan` when no hosted invoice URL is available.

The fallback allows the user to continue through the plan flow when invoices are absent or Stripe has not finalized a hosted payment link.

### Activate Subscription

A `TRIAL` subscription receives the accent action `Activate Subscription`, which calls `onActivate`.

The same `needsCheckout` classification also includes `TRIAL_EXPIRED` and `CANCELED`. Those states suppress the plan-change menu entry because they do not have a live paid subscription to update. However, only the explicit `TRIAL` branch creates the `Activate Subscription` header action in this hook. The page's activation flow is responsible for starting checkout for the full plan offer.

### No Status Action

Active subscriptions without a scheduled downgrade, and statuses not covered by the action branches, do not receive a status action. They may still receive the optional AI balance action and applicable menu entries.

## Action State Matrix

| Subscription condition | Accent action | Secondary action | Plan menu item |
| --- | --- | --- | --- |
| Read-only build | Predefined read-only action set | Defined by read-only configuration | No |
| No subscription data | None | None | No |
| Pending cancellation | Renew Subscription | Manage AI Balance when provided | No |
| Active with scheduled end | Undo Downgrade | Manage AI Balance when provided | No change-plan item when the schedule is present |
| Past due, suspended, or canceled | Pay Overage | Manage AI Balance when provided | No for canceled, yes for past due or suspended when otherwise offered |
| Trial | Activate Subscription | Not normally supplied for a trial | No |
| Active without scheduled end | None | Manage AI Balance when provided | Yes |
| Other live state | None | Manage AI Balance when provided | Yes when not pending cancellation or checkout-only |

The table describes the hook's independent predicates. In particular, `CANCELED` is both overdue and checkout-only: it gets `Pay Overage`, while `planOffered` is false because checkout is required.

## Menu Action Rules

All menu entries are placed in one `ActionsMenuGroup` with the shared `requires` permission requirement from `usePermissionRequirement('BILLING_MANAGE')`.

### Change Plan

`Change Plan` is included when `planOffered` is true. The plan is offered only when the subscription is not pending cancellation and does not require checkout. Its handler is `onChangePlan`.

The menu entry is omitted for:

- Pending cancellation, because renewal must restore a meaningful live subscription first.
- Trial, trial-expired, and canceled states, because activation or checkout is the appropriate flow.

### Customer Portal

`Customer Portal` is included only when the `customer-portal` feature flag is enabled. Its click handler calls `billingPortal.mutate()`, which mints a portal session on demand and navigates to it.

The entry is disabled while `billingPortal.isPending` is true. This prevents repeated session creation while the current request is in flight.

### Cancel Subscription

`Cancel Subscription` is included only when both conditions hold:

- The resolved status is `ACTIVE`.
- The `cancel-subscription` feature flag is enabled.

Its handler is `onCancel`. Pending cancellation, overdue states, trials, and canceled subscriptions do not receive this menu entry.

## Permissions and Loading Behavior

The hook obtains one permission requirement with `usePermissionRequirement('BILLING_MANAGE')` and attaches it to the menu group and every mutating page action. The UI layer can therefore render unavailable controls as disabled with the appropriate reason instead of hiding the billing capability inconsistently.

Loading behavior is local to the mutation that owns each action:

| Action | Loading source | Disabled while pending |
| --- | --- | --- |
| Renew Subscription | `useResumeSubscription().isPending` | Yes |
| Undo Downgrade | `useCancelPendingDowngrade().isPending` | Yes |
| Customer Portal | `useBillingPortalSession().isPending` | Yes |
| Pay Overage | No local mutation | No hook-level loading state |
| Activate Subscription | Caller-owned flow | Not set by this hook |
| Manage AI Balance | Caller-owned flow | Not set by this hook |
| Change Plan | Caller-owned flow | Not set by this hook |
| Cancel Subscription | Caller-owned flow | Not set by this hook |

## Data and Interaction Flow

```mermaid
sequenceDiagram
    participant Page as Billing Page
    participant Hook as Billing Actions Hook
    participant Relay as Relay Subscription Data
    participant User as User
    participant Billing as Billing Mutation
    participant Stripe as Stripe Hosted Destination

    Page->>Hook: Provide fragment reference and callbacks
    Hook->>Relay: Read status, invoices, and plan schedule
    Relay-->>Hook: Return fragment data
    Hook-->>Page: Return actions and menu actions
    User->>Page: Select a billing action
    Page->>Billing: Invoke callback or billing mutation
    Billing-->>Page: Return success or failure
    Page->>Hook: Refetch or re-evaluate state
    User->>Page: Select Pay Overage
    Page->>Stripe: Open newest hosted invoice URL when available
```

For renewals, the specialized hook invalidates relevant Relay state and then calls `onRenewed`. For undoing a downgrade, the specialized hook calls `onUndoDowngradeSettled` on both success and failure. The page can therefore refetch regardless of whether the server accepted the operation.

## Dependency Responsibilities

The module coordinates several local and shared dependencies without duplicating their implementation:

| Dependency | Responsibility in this module |
| --- | --- |
| `SubscriptionStatus` and `resolveSubscriptionStatus` | Normalize the subscription status used by decision branches. |
| `useFeatureFlag` | Gate customer portal and cancellation menu entries. |
| `usePermissionRequirement` | Attach the `BILLING_MANAGE` requirement to billing actions. |
| `planSchedule` | Detect a scheduled end on the current plan. |
| `openExternalTab` | Open a hosted invoice URL outside the billing page. |
| `useBillingPortalSession` | Mint and open a customer portal session. |
| `useCancelPendingDowngrade` | Remove a scheduled downgrade and report settlement. |
| `useResumeSubscription` | Remove a scheduled cancellation and report success. |
| `billing-page-frame` constants | Provide the read-only action set and the Manage AI Balance label. |
| Shared UI action types | Define `PageActionButton` and `ActionsMenuGroup`. |

The related billing types modules in the surrounding tree describe specialized options and results for cancellation, renewal, plan selection, checkout, and AI balance operations. This module does not redefine those contracts; it composes their user-facing entry points into the billing header policy.

## Invariants and Edge Cases

- Read-only mode is an early return and cannot expose billing mutations through this hook.
- A missing subscription produces empty collections rather than a speculative action.
- `PENDING_CANCELLATION` takes precedence over every other status action.
- A scheduled downgrade is recognized only for an active subscription with a non-null current-plan end date.
- The newest pending invoice is selected by timestamp, but only invoices with a hosted URL are eligible.
- A pending invoice list can be `null`, empty, or contain entries without URLs; all cases safely fall back to `onChangePlan`.
- Customer portal and cancellation are independently feature-flagged.
- The permission requirement is attached even when a control is otherwise disabled by a mutation request.
- Renewal and undo-downgrade callbacks exist to refresh state because their mutation payloads do not fully describe the resulting subscription packages or status.

## Maintenance Guidance

When changing this module, preserve the distinction between actions that mutate an existing live subscription and actions that start checkout. In particular, past-due and suspended subscriptions still exist and should not be treated as checkout-only states, while trial, trial-expired, and canceled states suppress the change-plan offer.

When adding a new action:

1. Identify whether it belongs in the accent status slot or the quieter secondary slot.
2. Define its subscription-state predicate before adding UI construction.
3. Attach `BILLING_MANAGE` when it changes billing or opens a payment destination.
4. Add pending-state handling when the action starts a local mutation.
5. Ensure the owning page can refetch when the mutation response does not contain the complete new billing state.
6. Update the state matrix and edge-case documentation alongside the implementation.

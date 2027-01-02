# Billing Cancel Subscription Flow Types

## Overview

The Billing Cancel Subscription Flow Types module defines the contract and orchestration boundary for the subscription-cancellation experience in the billing settings area. Its implementation is the client-side `CancelSubscriptionFlow` component in `apps/web/src/app/(app)/settings/billing-usage/components/cancel/cancel-subscription-flow.tsx`.

The component coordinates a three-step dialog flow:

1. Collect a cancellation reason and optional comment.
2. Present a retention offer or allow the user to continue cancelling.
3. Confirm the cancellation and show when subscription access is expected to end.

The module owns transient flow state, forwards the selected cancellation data to the cancellation hook, and notifies its parent when the cancellation succeeds.

## Module Role

This module is a stateful composition component rather than a standalone billing API. It connects presentation dialogs and billing operations without placing the entire cancellation workflow in any one modal.

```mermaid
flowchart LR
    ParentPage["Billing Settings Page"] --> Flow["Cancel Subscription Flow"]
    Flow --> ReasonModal["Cancellation Reason Modal"]
    Flow --> OfferModal["Cancellation Offer Modal"]
    Flow --> CancelledModal["Subscription Cancelled Modal"]
    Flow --> CancelHook["Cancel Subscription Hook"]
    Flow --> Relay["Relay Subscription Fragment"]
    CancelHook --> BillingMutation["Billing Cancellation Mutation"]
    BillingMutation --> ParentPage
```

The component receives a Relay fragment reference and callbacks from its parent. It does not directly fetch the subscription or decide how the billing page refetches its data.

## Public Component Contract

The component accepts `CancelSubscriptionFlowProps`:

| Prop | Type | Responsibility |
| --- | --- | --- |
| `subscription` | `cancelSubscriptionFlow_subscription$key` | Relay fragment reference for the subscription currently being cancelled. |
| `onClose` | `() => void` | Closes the flow from any step, including after cancellation succeeds. |
| `onChangePlan` | `() => void` | Hands the user from the retention offer to the plan-change experience. |
| `onCancelled` | `() => void` | Tells the parent that cancellation succeeded so it can refetch or update pending-cancellation state. |

The component is intended to be mounted only while the flow is open. Consequently, each new mount initializes the flow at the reason step and clears any previously selected reason or comment.

## Relay Data Contract

The component declares and consumes the `cancelSubscriptionFlow_subscription` fragment:

```graphql
fragment cancelSubscriptionFlow_subscription on SubscriptionDetail {
  cancellationEffectiveAt
  ...subscriptionPackage_subscription
}
```

The fragment supplies two kinds of data:

- `cancellationEffectiveAt`: the date shown by the final dialog. The component passes `null` when the value is not present yet.
- `subscriptionPackage_subscription`: the fields required by `hasSubscriptionPackage`, which determines whether the final dialog should include package-specific messaging.

The fragment is read with `useFragment`. This keeps the component aligned with Relay's fragment-reference model and avoids accepting an untyped, independently fetched subscription object.

## State Model

The flow uses one discriminated step state and two values captured from the first dialog:

```typescript
type Step = 'reason' | 'offer' | 'cancelled';

const [step, setStep] = useState<Step>('reason');
const [reason, setReason] = useState<CancelReason | null>(null);
const [comment, setComment] = useState('');
```

| State | Initial value | Used by | Meaning |
| --- | --- | --- | --- |
| `step` | `'reason'` | All three dialogs | Selects which dialog is open. |
| `reason` | `null` | Offer dialog and cancellation mutation | Stores the user's selected cancellation reason. |
| `comment` | `''` | Cancellation mutation | Stores the optional explanatory text. |
| `cancelSubscription.isPending` | Hook-controlled | Offer dialog | Prevents or represents repeated submission while the mutation is running. |

There is a single owner for the step and captured cancellation details. This prevents the reason and comment from being lost between the reason dialog and the offer dialog.

## State Transitions

```mermaid
stateDiagram-v2
    [*] --> Reason
    Reason --> Offer: "Reason confirmed"
    Reason --> [*]: "Close"
    Offer --> Cancelled: "Cancellation succeeds"
    Offer --> [*]: "Close"
    Offer --> [*]: "Change plan"
    Cancelled --> [*]: "Close"
```

The transition from `Reason` to `Offer` is local and immediate. The transition from `Offer` to `Cancelled` occurs only in the mutation success callback. A failed or pending mutation does not advance the flow to the final dialog.

## Component Interaction

Each dialog is rendered continuously, but its `isOpen` property is derived from `step`. This keeps the parent component as the workflow coordinator while each modal remains responsible for its own presentation and local interaction details.

```mermaid
sequenceDiagram
    participant User
    participant Flow as Cancel Flow
    participant Reason as Reason Modal
    participant Offer as Offer Modal
    participant Hook as Cancel Hook
    participant Page as Billing Page
    participant Final as Cancelled Modal

    User->>Reason: Choose reason and optional comment
    Reason-->>Flow: Confirm selected values
    Flow->>Flow: Save reason and comment
    Flow->>Offer: Open retention offer
    User->>Offer: Continue cancellation
    Offer->>Hook: mutate reason and description
    Hook-->>Flow: Success callback
    Flow->>Flow: Set step to cancelled
    Flow->>Page: Invoke onCancelled
    Page-->>Flow: Refetched subscription state
    Flow->>Final: Show effective end date and package messaging
```

### Cancellation Reason Modal

`CancelSubscriptionModal` is open when `step === 'reason'`. Its confirmation callback receives a `CancelReason` and comment. The flow stores both values before moving to the offer step.

The close callback is passed directly to `onClose`, so abandoning the first step is handled by the parent.

### Cancellation Offer Modal

`CancelOfferModal` is open when `step === 'offer'`. It receives:

- The captured `reason`.
- The mutation's `isPending` status.
- `onChangePlan` as its retention CTA.
- A confirmation handler that calls `cancelSubscription.mutate`.

The mutation payload normalizes empty values:

- `reason ?? undefined` omits the reason when none was selected.
- `comment || undefined` omits an empty comment.

This means the API-facing mutation does not receive `null` or an empty string for optional cancellation fields.

### Subscription Cancelled Modal

`SubscriptionCancelledModal` is open when `step === 'cancelled'`. It receives:

- `endDate={data.cancellationEffectiveAt ?? null}`.
- `withPackage={hasSubscriptionPackage(data)}`.
- The shared `onClose` callback.

The effective date can remain unavailable until the parent refetch completes. The component therefore explicitly supports a `null` end date while the page reconciles its subscription state.

## Cancellation Process

```mermaid
flowchart TD
    Start["Flow Mounted"] --> Reason["Open Reason Dialog"]
    Reason --> Decision{{"Reason Submitted?"}}
    Decision -->|"No"| CloseReason["Invoke onClose"]
    Decision -->|"Yes"| Capture["Store Reason and Comment"]
    Capture --> Offer["Open Retention Offer"]
    Offer --> OfferChoice{{"User Choice"}}
    OfferChoice -->|"Change Plan"| Plan["Invoke onChangePlan"]
    OfferChoice -->|"Close"| CloseOffer["Invoke onClose"]
    OfferChoice -->|"Continue Cancellation"| Pending["Submit Cancellation Mutation"]
    Pending --> MutationResult{{"Mutation Succeeds?"}}
    MutationResult -->|"No"| Offer
    MutationResult -->|"Yes"| Notify["Set Cancelled Step and Invoke onCancelled"]
    Notify --> Complete["Show Cancellation Details"]
    Complete --> End["Invoke onClose When Finished"]
```

The flow deliberately separates mutation success from parent-page reconciliation:

1. The mutation success callback changes the local step to `cancelled`.
2. The same callback invokes `onCancelled`.
3. The parent can refetch the subscription and expose `cancellationEffectiveAt`.
4. The final dialog renders the available date, or `null` until the refetch supplies it.

## Dependency Responsibilities

| Dependency | Role in the module |
| --- | --- |
| React `useState` | Stores the current step, reason, and comment. |
| Relay `graphql` | Declares the subscription fragment. |
| Relay `useFragment` | Reads fragment data from the supplied fragment reference. |
| `hasSubscriptionPackage` | Derives package presence for final-dialog messaging. |
| `CancelOfferModal` | Presents the retention offer and cancellation confirmation action. |
| `CancelSubscriptionModal` | Collects the user's reason and optional comment. |
| `SubscriptionCancelledModal` | Presents the post-cancellation state and effective end date. |
| `useCancelSubscription` | Provides mutation execution and pending status. |

The module does not own navigation, subscription refetching, or the plan-change implementation. Those responsibilities remain with the parent page and callbacks.

## Data and Callback Ownership

```mermaid
flowchart LR
    UserInput["User Reason and Comment"] --> FlowState["Flow Local State"]
    FlowState --> Offer["Offer Modal"]
    FlowState --> Mutation["Cancellation Mutation"]
    Mutation --> Success["Mutation Success"]
    Success --> LocalStep["Local Cancelled Step"]
    Success --> ParentCallback["onCancelled Callback"]
    ParentCallback --> Refetch["Parent Refetch"]
    Refetch --> FragmentData["cancellationEffectiveAt"]
    FragmentData --> FinalModal["Final Dialog"]
```

This ownership arrangement has two important consequences:

- Dialogs do not need to coordinate directly with one another.
- The final dialog can display a transitional state while the parent refreshes subscription data.

## Lifecycle and Reset Behavior

The component's state is initialized during mounting. Because the page mounts the component only while the flow is open, unmounting and remounting naturally resets:

- The step to `reason`.
- The selected reason to `null`.
- The comment to an empty string.

Closing the flow does not itself perform a cancellation. It delegates to `onClose`, allowing the parent to remove the flow from the page. Selecting the plan-change CTA similarly delegates to `onChangePlan` and does not invoke the cancellation mutation.

## Error and Pending Behavior

The component exposes the hook's `isPending` state to `CancelOfferModal`. The modal can use that value to represent an in-flight submission and prevent duplicate confirmation actions.

No explicit error callback is defined in `CancelSubscriptionFlowProps`. Error presentation and retry behavior therefore remain within `useCancelSubscription` or `CancelOfferModal`, depending on the implementation of those dependencies. The flow advances to the cancelled step only through the supplied mutation success callback.

## Design Invariants

- Only one logical step is open at a time.
- A cancellation reason and comment are captured before the offer is shown.
- The cancellation mutation is not called when the user closes the flow or chooses to change plans.
- The final step is reached only after mutation success.
- The parent is notified immediately after local success state is set.
- Optional empty cancellation fields are omitted from the mutation payload.
- The final effective date is allowed to be unavailable while subscription data is refetched.
- Package-specific final messaging is derived from the Relay fragment rather than from subscription status.

## Maintenance Notes

When changing this module, preserve the separation between local workflow state and parent-owned subscription state. Changes to the fragment should be coordinated with `hasSubscriptionPackage` and `SubscriptionCancelledModal`, while changes to mutation input should be coordinated with `useCancelSubscription` and `CancelOfferModal`.

The source implementation is available at [cancel-subscription-flow.tsx](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/billing-usage/components/cancel/cancel-subscription-flow.tsx).

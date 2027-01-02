# Billing Cancel Pending Downgrade Types

The Billing Cancel Pending Downgrade Types module defines the option contract used by the billing hook that reverses a scheduled subscription downgrade. It is a small TypeScript boundary around a Relay mutation: callers can supply a settlement callback, while the hook manages mutation state, user feedback, error logging, and refresh coordination.

The module is located in the web application's billing and usage settings area. Although its indexed component is an option interface, the surrounding file also owns the `useCancelPendingDowngrade` hook and its `cancelPendingDowngrade` GraphQL mutation.

## Responsibilities

The module has four responsibilities:

- Describe the optional callback accepted by the cancellation operation.
- Submit a mutation with no input variables.
- Translate GraphQL and transport outcomes into success or failure toast messages.
- Notify the caller after either outcome so the billing page can refetch its subscription state.

It does not select packages, calculate pricing, or implement subscription rules. Those behaviors remain on the backend and in the billing flows that invoke this hook.

## Architecture Overview

```mermaid
flowchart TD
    BillingPage["Billing Settings UI"] --> Hook["useCancelPendingDowngrade"]
    Hook --> Options["CancelPendingDowngradeOptions"]
    Hook --> Relay["React Relay useMutation"]
    Relay --> Mutation["cancelPendingDowngrade GraphQL mutation"]
    Mutation --> Backend["Billing Backend"]
    Hook --> Toast["useToast feedback"]
    Hook --> Settled["onSettled callback"]
    Settled --> Refresh["Subscription state refetch"]
```

`CancelPendingDowngradeOptions` is the caller-facing contract. The hook is the runtime adapter between the billing UI, Relay, toast presentation, and the backend mutation.

## Core Type

### `CancelPendingDowngradeOptions`

The interface has one optional member:

| Member | Type | Optional | Purpose |
| --- | --- | --- | --- |
| `onSettled` | `() => void` | Yes | Runs after a successful response, a response containing errors, or a transport-level mutation failure. |

The callback has no parameters. Callers should use it to invalidate or refetch the displayed subscription data rather than attempting to reconstruct the subscription locally.

The callback is deliberately invoked for failure as well as success. A failure can mean that the scheduled downgrade was already changed elsewhere, such as in another browser tab, so the page may otherwise continue displaying an obsolete undo action.

## Mutation Contract

The hook declares the following Relay mutation:

```graphql
mutation useCancelPendingDowngradeMutation {
  cancelPendingDowngrade {
    subscription {
      id
      status
    }
    errors {
      message
    }
  }
}
```

The mutation accepts no variables. Its response contains:

- `subscription.id`, identifying the resulting subscription record when available.
- `subscription.status`, exposing the resulting subscription status when available.
- `errors[].message`, containing application-level errors returned in an otherwise handled GraphQL response.

The generated Relay operation type is imported from the application's generated GraphQL types. The hook therefore remains type-safe without duplicating the generated response shape in this module.

## Runtime Components

### `useCancelPendingDowngrade`

The hook creates three pieces of behavior:

1. It obtains `toast` from `useToast`.
2. It creates a Relay mutation commit function and exposes its in-flight state as `isPending`.
3. It returns a `mutate` function that commits the operation and processes every completion path.

The returned shape is:

```typescript
type UseCancelPendingDowngradeResult = {
  mutate: (options?: CancelPendingDowngradeOptions) => void;
  isPending: boolean;
};
```

The result type above describes the implementation's public return shape. It is shown for documentation purposes; the source file currently relies on TypeScript inference rather than exporting a separate result interface.

### `mutate`

`mutate` accepts an optional `CancelPendingDowngradeOptions` object and commits the mutation with an empty variables object:

```typescript
commit({
  variables: {},
  onCompleted: handleCompletion,
  onError: handleTransportError,
});
```

The operation does not return a promise. Consumers observe completion through `onSettled` and observe progress through `isPending`.

### `isPending`

`isPending` is mapped directly from Relay's `isInFlight` value. It is `true` while Relay is submitting or processing the mutation and `false` after the operation leaves the in-flight state. Billing UI code can use it to disable a duplicate action or show a loading state.

## Completion And Error Handling

The hook distinguishes response-level errors from transport-level failures.

### Response-Level Completion

Relay invokes `onCompleted` with both the response and any GraphQL errors. The hook then combines two possible application error sources:

- GraphQL errors supplied through the `errors` callback argument.
- Domain errors in `response.cancelPendingDowngrade.errors`.

If either collection is non-empty, the hook logs the combined errors and displays the `Undo Failed` destructive toast. Otherwise, it displays the `Downgrade Undone` success toast.

In both cases, the optional `onSettled` callback runs afterward.

### Transport-Level Failure

If Relay invokes `onError`, the hook logs the transport error, displays the same `Undo Failed` destructive toast, and invokes `onSettled`.

This keeps the user-visible failure behavior consistent regardless of whether the failure is returned inside the GraphQL payload or raised by the request layer.

## User Feedback Contract

The module defines two immutable toast configurations.

| Outcome | Title | Variant | Meaning |
| --- | --- | --- | --- |
| Success | `Downgrade Undone` | `success` | The current plan stays in place and renews as before. |
| Failure | `Undo Failed` | `destructive` | The downgrade may already have been undone or may already be in effect; the page should show the current plan after refresh. |

The failure description intentionally does not display the backend error text. The source comments explain that the backend message can contain a tenant identifier. The stable UI message avoids exposing that backend-specific text while directing the user to the refreshed subscription state.

## End-To-End Flow

```mermaid
sequenceDiagram
    participant Page as Billing Settings UI
    participant Hook as useCancelPendingDowngrade
    participant Relay as React Relay
    participant Backend as Billing Backend
    participant Toast as Toast System

    Page->>Hook: mutate({ onSettled })
    Hook->>Relay: commit variables {}
    Relay->>Backend: cancelPendingDowngrade
    Backend-->>Relay: subscription and errors
    Relay-->>Hook: onCompleted(response, errors)
    alt response contains errors
        Hook->>Toast: show Undo Failed
        Hook->>Page: onSettled()
    else response succeeds
        Hook->>Toast: show Downgrade Undone
        Hook->>Page: onSettled()
    end
    opt transport failure
        Relay-->>Hook: onError(error)
        Hook->>Toast: show Undo Failed
        Hook->>Page: onSettled()
    end
```

The callback is the synchronization boundary. The caller is expected to use it to refetch or otherwise reconcile the page with the backend, including when the mutation reports an error.

## State And Idempotency Considerations

The hook does not maintain subscription state itself. It relies on the mutation response for outcome classification and delegates authoritative state reconciliation to the caller's settlement callback.

This is important for concurrent changes. A pending downgrade can be changed by another page or session between rendering and action submission. In that case, a failed undo should not leave the page offering an action based on stale data. Calling `onSettled` for both response errors and transport errors gives the caller one consistent place to refresh.

The hook also does not expose the returned subscription object directly. The response fields are used by Relay's generated operation typing and error handling, while the visible billing page is expected to obtain its current subscription through its normal query or refetch path.

## Dependency Boundaries

```mermaid
flowchart LR
    Caller["Billing Action Caller"] --> Contract["CancelPendingDowngradeOptions"]
    Caller --> Hook["useCancelPendingDowngrade"]
    Hook --> ReactRelay["React Relay"]
    Hook --> CoreHooks["OpenFrame Frontend Core hooks"]
    ReactRelay --> GraphQL["cancelPendingDowngrade field"]
    GraphQL --> Subscription["Subscription lifecycle"]
    CoreHooks --> Toasts["Toast presentation"]
```

- **Billing action caller:** supplies the optional settlement callback and consumes `mutate` and `isPending`.
- **React Relay:** owns mutation dispatch, generated operation typing, completion callbacks, and in-flight state.
- **OpenFrame Frontend Core hooks:** supplies `useToast`, which presents operation feedback.
- **Billing backend:** owns the actual downgrade cancellation, staged package removal, commitment end-date behavior, and payment-provider schedule release described by the source comments.

The frontend module does not directly call a payment provider and does not implement backend cancellation semantics.

## Usage Pattern

A caller can use the hook as follows:

```typescript
const { mutate, isPending } = useCancelPendingDowngrade();

const undoDowngrade = () => {
  mutate({
    onSettled: () => {
      refetchSubscription();
    },
  });
};
```

The refresh function in this example represents the caller's existing subscription-data reconciliation mechanism. The module does not prescribe a particular query library operation beyond invoking the callback after the mutation attempt.

## Operational Checklist

When integrating or changing this module:

- Keep the mutation variable object empty unless the backend contract changes.
- Treat both GraphQL response errors and transport errors as failed cancellation attempts.
- Preserve the settlement callback on every completion path.
- Use `isPending` to prevent duplicate user actions where appropriate.
- Avoid presenting raw backend error messages when they may contain tenant-specific identifiers.
- Refetch authoritative subscription data after settlement rather than deriving the current plan from the toast outcome.

## Source Location

The implementation is in [`use-cancel-pending-downgrade.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/billing-usage/components/billing/use-cancel-pending-downgrade.ts).

The module consumes the published OpenFrame frontend core package for its toast hook. The repository ecosystem records that dependency as `@flamingo-stack/openframe-frontend-core` at the pinned preview version used by this application.

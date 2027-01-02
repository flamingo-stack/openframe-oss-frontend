# Billing Cancel Subscription Types

The Billing Cancel Subscription Types module documents the type contract exposed by the billing cancellation hook. It is centered on `CancelSubscriptionOptions`, an optional input object used by `useCancelSubscription` to collect cancellation context and a success callback before invoking the Relay mutation.

The implementation lives in `apps/web/src/app/(app)/settings/billing-usage/components/cancel/use-cancel-subscription.ts` and is a client-side React hook. The module does not define a billing entity model or cancellation state machine; it defines the caller-facing options for starting the cancellation operation and describes the observable pending state returned by the hook.

## Module Scope

The module contains one core component:

| Component | Kind | Responsibility |
| --- | --- | --- |
| `CancelSubscriptionOptions` | TypeScript interface | Describes optional cancellation reason, description, and post-success callback values accepted by the hook mutation function. |

The hook returns an operation API rather than a separate exported result type:

| Member | Shape | Meaning |
| --- | --- | --- |
| `mutate` | `(options?: CancelSubscriptionOptions) => void` | Starts the cancellation mutation. Omitting the argument submits a null mutation input. |
| `isPending` | `boolean` | Mirrors Relay's in-flight mutation status. It is `true` while the request is being committed. |

## Architecture Overview

The module sits between billing UI callers and the Relay GraphQL environment. The hook translates the small local options interface into the generated GraphQL mutation variables and coordinates success, error, notification, and cache behavior.

```mermaid
flowchart LR
    Caller["Billing UI caller"] --> Hook["useCancelSubscription"]
    Options["CancelSubscriptionOptions"] --> Hook
    Hook --> Relay["Relay useMutation"]
    Relay --> GraphQL["cancelSubscription mutation"]
    GraphQL --> Backend["Billing backend"]
    Hook --> Toast["Toast notification"]
    Hook --> Store["Relay store invalidation"]
```

The implementation belongs to the frontend application, while the shared hook and toast infrastructure comes from the `@flamingo-stack/openframe-frontend-core` dependency. The GraphQL mutation is declared locally and typed through the generated `useCancelSubscriptionMutation` artifact.

## Type Contract

`CancelSubscriptionOptions` has three optional properties:

| Property | Type | Behavior |
| --- | --- | --- |
| `reason` | `string \| undefined` | A structured or human-readable cancellation reason. |
| `description` | `string \| undefined` | Additional cancellation detail. |
| `onSuccess` | `(() => void) \| undefined` | A callback invoked after the mutation completes successfully and after the Relay store is invalidated. |

Because every property is optional, callers can start a cancellation without metadata. The hook preserves the distinction between no cancellation metadata and supplied metadata when constructing the mutation input:

- If neither `reason` nor `description` is truthy, the GraphQL `input` variable is `null`.
- If either value is truthy, the hook sends an object containing both fields.
- An omitted field in that object is normalized to `null`, so the server receives a stable two-field input shape.

The callback is not part of the GraphQL payload. It is local control flow for the initiating UI and is called only from Relay's completion handler.

## Mutation Flow

```mermaid
sequenceDiagram
    participant UI as Billing UI
    participant Hook as Cancellation hook
    participant Relay as Relay environment
    participant API as Billing API
    participant Store as Relay store
    participant Toast as Toast service
    UI->>Hook: mutate(options?)
    Hook->>Hook: Normalize reason and description
    Hook->>Relay: Commit cancelSubscription(input)
    Relay->>API: Send GraphQL mutation
    API-->>Relay: Return bare Boolean
    Relay-->>Hook: onCompleted
    Hook->>Store: Invalidate the Relay store
    Hook-->>UI: Invoke onSuccess when supplied
    Relay-->>Hook: onError on failure
    Hook->>Toast: Show destructive failure toast
```

## Input Normalization

The hook uses the presence of either cancellation field to decide whether to create the mutation input. Conceptually, the normalization is:

```typescript
const input = reason || description
  ? { reason: reason ?? null, description: description ?? null }
  : null;
```

This means empty strings are treated as absent for the top-level decision. If one field contains a non-empty string and the other is an empty or omitted value, the request still contains both keys, with the empty or omitted side represented as `null` when nullish.

The GraphQL operation accepts an optional `CancelSubscriptionInput` variable:

```graphql
mutation useCancelSubscriptionMutation($input: CancelSubscriptionInput) {
  cancelSubscription(input: $input)
}
```

The mutation's returned value is a bare Boolean. The hook therefore does not rely on a normalized subscription record or a mutation payload containing the new subscription status.

## Success Semantics

On successful completion, the hook performs these actions in order:

1. Invalidates the entire Relay store through `store.invalidateStore()`.
2. Calls `onSuccess` if the caller supplied one.

Store invalidation is required because the Boolean mutation result does not give Relay enough information to reconcile the subscription's new `PENDING_CANCELLATION` state automatically. Invalidating the store ensures subscription-derived reads, including the billing view and subscription-lock behavior, refetch from the server rather than serving stale data on their next read.

The hook does not itself navigate, close a dialog, update local billing state, or display a success toast. Those behaviors belong to the caller's `onSuccess` handling or to surrounding UI components.

## Failure Semantics

When Relay reports an error, the hook does not call `onSuccess`. Instead, it displays a destructive toast with:

- **Title:** `Cancel Failed`
- **Description:** The result of `getRelayErrorMessage`, using `Failed to cancel subscription` as the fallback message.
- **Variant:** `destructive`

The error is handled inside the hook's Relay `onError` callback. Callers observe failure through the toast rather than through a rejected Promise because `mutate` returns `void`.

## Pending State

The hook exposes Relay's `isInFlight` value as `isPending`. Consumers can use this value to disable repeated cancellation actions, show progress, or prevent conflicting UI operations while the mutation is active.

```typescript
const { mutate, isPending } = useCancelSubscription();

mutate({
  reason: 'Cost reduction',
  description: 'The organization no longer needs the service',
  onSuccess: () => {
    // Close or update the surrounding cancellation UI.
  },
});
```

The example shows the public shape of the options object; the hook implementation remains responsible for translating it to GraphQL variables and coordinating Relay state.

## Dependency Relationships

```mermaid
flowchart TD
    Options["CancelSubscriptionOptions"] --> Hook["useCancelSubscription"]
    Hook --> React["React useCallback"]
    Hook --> RelayMutation["Relay useMutation"]
    Hook --> RelayEnvironment["Relay useRelayEnvironment"]
    Hook --> RelayUpdate["Relay commitLocalUpdate"]
    Hook --> ToastHook["OpenFrame core useToast"]
    Hook --> ErrorHelper["getRelayErrorMessage"]
    RelayMutation --> GeneratedType["Generated mutation artifact type"]
```

The relationships are implementation dependencies rather than inheritance relationships:

- **React** supplies `useCallback` for a stable mutation function.
- **Relay** supplies mutation commitment, environment access, local store updates, and in-flight status.
- **OpenFrame frontend core** supplies the toast hook used for user-visible failure feedback.
- **The local API error helper** converts Relay errors into a displayable message with a fallback.
- **The generated GraphQL type** constrains the mutation commit variables and response shape.

## State And Data Flow

```mermaid
flowchart TD
    Start["Caller invokes mutate"] --> Read["Read optional reason and description"]
    Read --> HasInput{{"Any cancellation text?"}}
    HasInput -->|"No"| NullInput["Set input to null"]
    HasInput -->|"Yes"| ObjectInput["Create input with nullable fields"]
    NullInput --> Commit["Commit Relay mutation"]
    ObjectInput --> Commit
    Commit --> Outcome{{"Mutation outcome"}}
    Outcome -->|"Success"| Invalidate["Invalidate Relay store"]
    Invalidate --> Callback["Invoke onSuccess when supplied"]
    Outcome -->|"Failure"| FailureToast["Show destructive error toast"]
```

## Integration Guidance

Use this module when a billing surface needs to request subscription cancellation. Callers should:

1. Obtain `mutate` and `isPending` from `useCancelSubscription`.
2. Pass only the cancellation metadata available from the current UI.
3. Use `isPending` to avoid duplicate submissions.
4. Use `onSuccess` for local UI effects such as closing a cancellation flow or refreshing a view-specific presentation.
5. Treat the operation as asynchronous even though `mutate` returns `void`; completion is communicated through `onSuccess`, while failures are surfaced by the hook's toast.

The hook should remain the owner of Relay store invalidation. A caller should not attempt to patch subscription records manually after cancellation because the mutation intentionally returns only a Boolean and the hook already establishes server-backed refetch behavior.

## Boundary Conditions

- Calling `mutate()` submits `input: null`.
- Calling `mutate({ reason: '', description: '' })` also submits `input: null` because both values are falsy.
- Calling `mutate({ reason: 'Requested', description: undefined })` submits an object with `reason` set to the supplied string and `description` set to `null`.
- `onSuccess` runs only on Relay completion, not immediately when the mutation is requested.
- A failed mutation produces a destructive toast and does not invoke `onSuccess`.
- The module does not expose the server's Boolean result to callers.
- The module does not define cancellation policy, authorization, billing dates, refund behavior, or backend state transitions.

## Source Reference

The implementation is available in the repository at [use-cancel-subscription.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/billing-usage/components/cancel/use-cancel-subscription.ts).

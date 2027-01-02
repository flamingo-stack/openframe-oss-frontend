# Billing Resume Subscription Types

The Billing Resume Subscription Types module documents the type contract for the resume-subscription billing action. Its single exported type, `ResumeSubscriptionOptions`, defines the optional callback accepted by the `useResumeSubscription` hook.

The implementation clears a scheduled subscription cancellation through a Relay GraphQL mutation. On success it invalidates the Relay store, displays a success toast, and invokes the caller callback. On failure it reports either GraphQL errors, a false mutation result, or a transport error through a destructive toast.

## Module Location

The type is declared alongside the billing hook at [`apps/web/src/app/(app)/settings/billing-usage/components/billing/use-resume-subscription.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/(app)/settings/billing-usage/components/billing/use-resume-subscription.ts).

The module is part of the billing and usage settings area. It is a type-focused leaf of the frontend type collection rather than a standalone runtime service.

## Purpose And Responsibilities

The module has one direct responsibility:

- Describe optional post-success behavior for the resume-subscription operation.

The surrounding hook owns the runtime behavior:

- Defines the `resumeSubscription` GraphQL mutation with no variables.
- Tracks the mutation's in-flight state.
- Converts the operation into a `mutate` callback.
- Shows success and failure feedback with `useToast`.
- Invalidates the Relay store after a successful response because the Boolean payload does not directly update subscription records.
- Calls `onSuccess` only after the server reports a successful resume operation and the local store has been invalidated.

This separation keeps the caller-facing contract small while allowing the hook to coordinate Relay, notification, and refetch behavior.

## Public Type Contract

### Resume Subscription Options

`ResumeSubscriptionOptions` is an internal TypeScript interface used by the hook's `mutate` function.

| Property | Type | Required | Meaning |
| --- | --- | --- | --- |
| `onSuccess` | `() => void` | No | Callback invoked after a successful resume and Relay store invalidation. |

The options object itself is optional. Calling `mutate()` is therefore valid, as is calling `mutate({ onSuccess })` when a caller needs to refresh local UI state or continue a workflow.

The interface does not expose mutation variables because the GraphQL operation accepts an empty variables object. It also does not expose failure callbacks; failures are handled uniformly by the hook through toast notifications.

## Architecture Overview

The module sits between billing UI callers and the GraphQL-backed subscription state. React supplies lifecycle and callback primitives, Relay executes the mutation and owns the normalized client store, and the shared frontend core supplies toast notifications.

```mermaid
flowchart LR
    Caller["Billing UI Caller"] --> Hook["useResumeSubscription Hook"]
    Hook --> Contract["ResumeSubscriptionOptions"]
    Hook --> Relay["Relay Mutation"]
    Relay --> GraphQL["resumeSubscription GraphQL Field"]
    Hook --> Toast["useToast Notifications"]
    Hook --> Store["Relay Store Invalidation"]
    Store --> Caller
```

### Dependency Roles

| Dependency | Role In This Module |
| --- | --- |
| React `useCallback` | Stabilizes the mutation callback and its dependency-driven behavior. |
| Relay `graphql` | Declares the `useResumeSubscriptionMutation` operation. |
| Relay `useMutation` | Commits the mutation and exposes the in-flight state. |
| Relay `useRelayEnvironment` | Provides the environment used for local store invalidation. |
| Relay `commitLocalUpdate` | Invalidates all Relay data after the server-side subscription state changes. |
| `useToast` from `@flamingo-stack/openframe-frontend-core/hooks` | Presents success and failure feedback. |
| `getRelayErrorMessage` | Produces a user-facing message for transport-level Relay failures. |
| Generated mutation type | Type-checks the Relay mutation response and commit configuration. |

## Runtime Components

### `useResumeSubscription`

The hook is the runtime entry point associated with this type module. It returns:

| Return Value | Meaning |
| --- | --- |
| `mutate` | Starts the resume-subscription operation. It accepts an optional `ResumeSubscriptionOptions` object. |
| `isPending` | Mirrors Relay's `isInFlight` state and indicates that the mutation is currently running. |

The hook captures the Relay environment, toast function, and mutation commit function in a memoized callback. The callback depends on `commit`, `toast`, and `environment`, so it is recreated when any of those dependencies changes.

### Generated Relay Mutation Type

The generated `UseResumeSubscriptionMutationType` supplies the static type for the mutation declared in the source. The operation sends an empty variables object and expects a Boolean-like `resumeSubscription` field in the response. The implementation treats either GraphQL errors or a false response value as failure.

### `ResumeSubscriptionOptions`

This interface is the caller contract. Its callback is deliberately success-only: the hook itself owns error presentation and does not delegate error interpretation to each caller.

## Request And Response Flow

```mermaid
sequenceDiagram
    participant Caller as Billing UI Caller
    participant Hook as Resume Subscription Hook
    participant Relay as Relay Environment
    participant Server as Billing GraphQL API
    participant Store as Relay Store
    participant Toast as Toast System

    Caller->>Hook: mutate(optional options)
    Hook->>Relay: Commit resumeSubscription with empty variables
    Relay->>Server: Execute mutation
    Server-->>Relay: Boolean result and possible errors
    alt GraphQL errors or false result
        Relay-->>Hook: Failure response
        Hook->>Toast: Show Renew Failed
    else True result
        Relay-->>Hook: Successful response
        Hook->>Store: Invalidate store
        Hook->>Toast: Show Subscription Renewed
        Hook-->>Caller: Invoke onSuccess if provided
    end
    alt Transport or commit error
        Relay-->>Hook: Error callback
        Hook->>Toast: Show Renew Failed with formatted message
    end
```

## Success Processing

A successful operation requires both conditions below:

1. The mutation completes without GraphQL errors.
2. `response.resumeSubscription` is truthy.

After those conditions are met, the hook performs the following steps in order:

1. Invalidates the Relay store with `store.invalidateStore()`.
2. Shows a success toast titled `Subscription Renewed`.
3. Explains that the subscription will continue and that the scheduled cancellation was removed.
4. Invokes `onSuccess`, if supplied.

The invalidation is important because the mutation returns only a Boolean. Relay cannot infer and normalize the changed subscription status from that payload. Invalidating the store ensures subscription-derived queries do not continue displaying the previous pending-cancellation state on their next read.

## Failure Processing

The hook handles failures through two paths.

### Completed Mutation With Failure Semantics

If the completion callback receives GraphQL errors, or if the Boolean response is false, the hook:

- Shows a destructive toast titled `Renew Failed`.
- Joins GraphQL error messages with `. ` when available.
- Falls back to `Failed to renew subscription` when no GraphQL message is available.
- Returns without invalidating the store or calling `onSuccess`.

### Commit Or Transport Error

If Relay calls the commit error handler, the hook:

- Shows a destructive toast titled `Renew Failed`.
- Uses `getRelayErrorMessage` to format the underlying error.
- Uses `Failed to renew subscription` as the fallback message.

A failed operation therefore cannot accidentally trigger the success callback or present stale success state as current.

## State And Cache Semantics

The subscription state transition represented by the hook is:

```mermaid
stateDiagram-v2
    [*] --> PendingCancellation
    PendingCancellation --> Resuming: mutate()
    Resuming --> Active: true response
    Resuming --> PendingCancellation: GraphQL failure or false response
    Resuming --> PendingCancellation: transport error
    Active --> [*]
```

The server-side transition is from a pending cancellation to an active, renewing subscription. The Relay cache does not receive a subscription object in the mutation payload, so the client state is reconciled by invalidating the complete store. The next subscription-dependent read is expected to refetch rather than rely on the previous cached cancellation state.

## Caller Integration Contract

A caller should treat `mutate` as an asynchronous command even though the function itself does not return a Promise. UI code can use `isPending` to disable duplicate actions or show progress. An optional `onSuccess` callback can coordinate caller-owned work that should happen only after the mutation has succeeded.

Conceptually, the interaction is:

```typescript
const { mutate, isPending } = useResumeSubscription();

mutate({
  onSuccess: () => {
    // Continue caller-owned success handling.
  },
});
```

The example describes the public shape of the hook without assuming a particular billing page implementation. Error handling remains inside the hook.

## Operational Constraints

The source comment documents an important business constraint: resuming is valid only while the subscription is still within its paid period and has a scheduled cancellation. A fully canceled subscription must use checkout instead. The type module does not encode that eligibility rule; the server mutation and the surrounding billing UI enforce or communicate it.

Because the mutation accepts no input, the active account or subscription context is resolved by the authenticated GraphQL environment rather than passed through `ResumeSubscriptionOptions`.

## Testing Considerations

Tests for code using this module should verify the observable contract rather than implementation details:

- `mutate()` commits the mutation with an empty variables object.
- `isPending` reflects Relay's in-flight state.
- A true response invalidates the Relay store, shows the success toast, and invokes `onSuccess`.
- A false response shows a destructive failure toast and does not invoke `onSuccess`.
- GraphQL error messages are surfaced in the completion failure toast.
- Transport errors use the formatted message from `getRelayErrorMessage`.
- Store invalidation and the success callback are not performed on failure.
- The optional options object and optional `onSuccess` callback can both be omitted safely.

## Maintenance Guidance

When changing `ResumeSubscriptionOptions`, preserve the distinction between caller configuration and mutation variables. The current GraphQL operation has no inputs, so adding fields to the options interface should represent client-side coordination only unless the mutation definition is changed at the same time.

When changing the mutation response, reassess the cache strategy. A payload that returns a normalized subscription record could allow targeted Relay updates, while the current Boolean-only payload requires store invalidation. Any change to toast behavior should preserve separate handling for completed-but-unsuccessful responses and transport-level errors.

## Summary

Billing Resume Subscription Types provides the small caller-facing contract for resuming a scheduled-cancellation subscription. Its `ResumeSubscriptionOptions` interface carries an optional success callback, while `useResumeSubscription` coordinates the Relay mutation, cache invalidation, user feedback, and pending state. The design keeps billing UI callers simple and centralizes subscription-resume semantics in one hook.

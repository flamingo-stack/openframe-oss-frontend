# Billing Test Clock Types

The Billing Test Clock Types module defines the input contract used to advance a Stripe test clock in the billing and usage settings experience. It is implemented in `use-test-clock.ts` and is intentionally small: the exported `TestClockAdvance` interface describes the optional time increments accepted by `useAdvanceTestClock`.

The surrounding hook also owns the Relay mutations, user-facing error handling, and cache invalidation required to make billing changes visible after the test clock moves or resets. The feature is intended for development and staging environments and is gated by the `test-clock` feature flag.

## Module Scope

The module combines a public TypeScript input type with two client-side mutation hooks:

- `TestClockAdvance` describes an advance request using optional `days` and `hours` values.
- `useAdvanceTestClock` submits an advance mutation and returns a mutation function plus an in-flight state.
- `useResetTestClock` submits a reset mutation and returns a mutation function plus an in-flight state.

The type is not a representation of the clock itself. The server remains authoritative for the resulting frozen timestamp, subscription period changes, invoice changes, and any other billing side effects.

## Architecture Overview

```mermaid
flowchart TD
    Panel["Billing Test Clock Panel"] --> AdvanceHook["useAdvanceTestClock"]
    Panel --> ResetHook["useResetTestClock"]
    AdvanceHook --> AdvanceMutation["advanceTestClock mutation"]
    ResetHook --> ResetMutation["resetTestClock mutation"]
    AdvanceHook --> ErrorToast["Toast error handling"]
    ResetHook --> ErrorToast
    AdvanceMutation --> BillingBackend["Billing backend and Stripe test clock"]
    ResetMutation --> BillingBackend
    BillingBackend --> RelayStore["Relay store"]
    AdvanceHook --> Invalidate["Invalidate Relay store"]
    ResetHook --> Invalidate
    Invalidate --> RelayStore
    RelayStore --> Panel
```

The panel supplies an advance request to the type-safe hook. Relay sends the request to the GraphQL API, while the hook invalidates the local Relay store after a successful operation. This is necessary because the mutation payload contains only the new frozen time for an advance and does not contain every billing field changed by the backend.

## Core Type

### `TestClockAdvance`

`TestClockAdvance` is an exported interface with two optional numeric properties:

| Property | Type | Meaning |
| --- | --- | --- |
| `days` | `number` | Number of whole days to add to the test clock. |
| `hours` | `number` | Number of hours to add to the test clock. |

Both properties are optional so the caller can advance by days, hours, or a combination of both. The backend rejects a request in which neither value is supplied and rejects negative values. The hook preserves that server validation by converting omitted values to `null` in the GraphQL variables rather than silently converting them to zero.

```typescript
export interface TestClockAdvance {
  days?: number;
  hours?: number;
}
```

The interface does not encode the backend's positivity or non-empty constraints. Those constraints are deliberately enforced by the backend so that the same rules apply regardless of the caller.

## Hook API

### `useAdvanceTestClock`

`useAdvanceTestClock` creates a Relay mutation for `advanceTestClock(days: $days, hours: $hours)`. It returns:

| Member | Shape | Description |
| --- | --- | --- |
| `mutate` | `(input: TestClockAdvance, onSuccess?: (frozenTime: string \| null) => void) => void` | Starts an asynchronous clock advance. |
| `isPending` | `boolean` | Indicates whether the Relay mutation is in flight. |

The mutation requests `frozenTime` from the nullable `advanceTestClock` payload. On success, the callback receives that timestamp, or `null` if the payload does not contain a timestamp.

Example usage:

```typescript
const { mutate, isPending } = useAdvanceTestClock();

mutate(
  { days: 1, hours: 2 },
  frozenTime => {
    // Refresh or display the returned server timestamp.
    console.log(frozenTime);
  },
);
```

The hook passes empty fields as `null`:

```typescript
variables: {
  days: days ?? null,
  hours: hours ?? null,
}
```

This distinction matters because `null` means that the caller did not provide a value, while `0` is an explicit numeric value. It allows the backend's “neither value supplied” validation to remain meaningful.

### `useResetTestClock`

`useResetTestClock` creates a Relay mutation for `resetTestClock` and returns:

| Member | Shape | Description |
| --- | --- | --- |
| `mutate` | `(onSuccess?: () => void) => void` | Starts an asynchronous clock reset. |
| `isPending` | `boolean` | Indicates whether the reset mutation is in flight. |

The reset mutation has no variables. Its success callback is invoked only after the hook has confirmed that the completed response contains no GraphQL errors.

## Advance Request Flow

```mermaid
sequenceDiagram
    participant Panel as Billing Test Clock Panel
    participant Hook as useAdvanceTestClock
    participant Relay as Relay Mutation
    participant API as Billing API
    participant Stripe as Stripe Test Clock
    participant Store as Relay Store

    Panel->>Hook: mutate with days and or hours
    Hook->>Relay: Send values, missing fields as null
    Relay->>API: advanceTestClock
    API->>Stripe: Advance clock and run billing jobs
    Stripe-->>API: New frozen timestamp
    API-->>Relay: Payload or GraphQL errors
    alt GraphQL errors returned
        Relay-->>Hook: Completed response with errors
        Hook-->>Panel: Show destructive Advance Failed toast
    else Mutation succeeds
        Relay-->>Hook: frozenTime
        Hook->>Store: Invalidate store
        Hook-->>Panel: Invoke success callback
        Store-->>Panel: Refetch affected billing data
    end
```

The server-side advance can update subscription status, billing period dates, invoices, and related usage state. Those fields are not part of the mutation payload, so invalidating the Relay store is part of the success path rather than an optional UI refresh.

## Reset Request Flow

```mermaid
flowchart LR
    ResetStart["User requests reset"] --> ResetMutation["resetTestClock"]
    ResetMutation --> ResetResult{{"Mutation completed without errors?"}}
    ResetResult -->|"No"| ResetError["Show Reset Failed toast"]
    ResetResult -->|"Yes"| ResetInvalidate["Invalidate Relay store"]
    ResetInvalidate --> ResetCallback["Invoke optional success callback"]
    ResetCallback --> Refresh["Read current billing state"]
```

Resetting deletes the Stripe customer associated with the test scenario. Consequently, the displayed subscription state and billing data can change substantially after reset. The hook invalidates the store only after a confirmed successful response.

## Error Handling

The hooks distinguish between two failure paths:

1. **GraphQL completion errors**: Relay can call `onCompleted` with a valid response shape and an `errors` array. This is particularly important for `advanceTestClock`, whose payload is nullable. The hook checks `errors` before reading the payload, displays every error message in a destructive toast, and does not invalidate the store or call the success callback.
2. **Transport or Relay errors**: Relay calls `onError`. The hook converts the error with `getRelayErrorMessage` and displays a fallback message when no more specific message is available.

Advance failures use the title `Advance Failed`. Reset failures use the title `Reset Failed`. Both use the destructive toast variant.

```mermaid
flowchart TD
    Mutation["Relay mutation"] --> Completion["onCompleted(response, errors)"]
    Completion --> HasErrors{{"errors contains entries?"}}
    HasErrors -->|"Yes"| GraphqlToast["Show GraphQL messages"]
    HasErrors -->|"No"| Success["Invalidate store and invoke callback"]
    Mutation --> Transport["onError(error)"]
    Transport --> Format["getRelayErrorMessage"]
    Format --> TransportToast["Show fallback or formatted error"]
```

A nullable payload must never be treated as success merely because the Relay request completed. The explicit error-array check prevents the interface from reporting that the clock disappeared or advanced when the backend actually returned a partial-error response.

## Cache Invalidation Strategy

Both hooks call `commitLocalUpdate` with `store.invalidateStore()` after a successful mutation. The invalidation is broad by design:

- Advancing the clock re-runs tenant billing jobs.
- Resetting the clock removes the Stripe customer used by the test scenario.
- Subscription status, period dates, invoices, usage, and related billing records may all change.
- The mutation payload does not carry all of those fields.

Invalidation causes Relay-backed consumers to re-read their data rather than relying on stale records. No invalidation occurs on either error path, and success callbacks run only after invalidation has been scheduled.

## Dependency Relationships

```mermaid
flowchart TD
    Type["TestClockAdvance"] --> AdvanceHook["useAdvanceTestClock"]
    AdvanceHook --> React["React useCallback"]
    AdvanceHook --> Relay["React Relay useMutation"]
    AdvanceHook --> Environment["Relay environment"]
    AdvanceHook --> Toast["useToast"]
    AdvanceHook --> ErrorHelper["getRelayErrorMessage"]
    ResetHook["useResetTestClock"] --> React
    ResetHook --> Relay
    ResetHook --> Environment
    ResetHook --> Toast
    ResetHook --> ErrorHelper
    Relay --> GraphQL["advanceTestClock and resetTestClock"]
```

The module depends on the shared frontend core hook package for toast presentation, React for callback memoization, React Relay for mutation execution and store access, generated Relay types for response safety, and the application error helper for transport-error messages.

## State And Concurrency

`isPending` is the Relay `isInFlight` value returned by each `useMutation` call. Consumers should use it to disable duplicate actions or show progress while the corresponding operation is active.

The advance and reset hooks maintain independent mutation state. A panel that exposes both actions should decide whether one action should disable the other while either request is pending; this policy is outside the type module. The hooks themselves do not serialize requests or cancel an already-submitted mutation.

The success callbacks are optional and are invoked only on successful completion. Callers should use them for local presentation, such as showing the returned frozen timestamp, but should not treat them as a replacement for Relay-backed data refresh.

## Validation And Boundary Behavior

The type and hook establish the following boundary behavior:

- `days` may be omitted.
- `hours` may be omitted.
- At least one of the two values must be provided by the caller for the backend to accept the request.
- Negative values are rejected by the backend.
- Omitted values are sent as `null`.
- Explicit zero values remain zero because nullish coalescing does not replace zero.
- The backend determines the resulting timestamp and billing side effects.
- The client displays backend validation messages verbatim in the advance failure toast.

Hours are supported because Stripe may cut a subscription cycle at the subscription anchor's time of day. A whole-day increment may not place the test clock on the desired side of that boundary, while an hour increment can provide the necessary precision.

## Testing Guidance

Tests for this module should cover both the type contract and the mutation lifecycle:

- Advance by days only.
- Advance by hours only.
- Advance by both days and hours.
- Verify omitted fields are sent as `null`.
- Verify an explicit zero is preserved.
- Verify a GraphQL error in `onCompleted` displays a destructive toast and does not call the success callback.
- Verify a transport error uses `getRelayErrorMessage` and does not invalidate the store.
- Verify successful advance returns `frozenTime`, invalidates the Relay store, and calls the callback.
- Verify successful reset invalidates the Relay store and calls its callback.
- Verify reset completion errors do not clear the displayed clock or invoke success behavior.
- Verify `isPending` follows the Relay mutation's in-flight state.

Because the backend owns validation and billing side effects, client tests should assert the variables and callback behavior rather than attempting to reproduce Stripe's clock calculations.

## Operational Considerations

The test-clock feature is restricted to development and staging usage through the `test-clock` feature flag. Production-facing billing flows should not depend on these hooks. Reset is destructive to the test billing customer, so a consuming panel should provide an explicit user confirmation before invoking `useResetTestClock`.

The module has no published artifact of its own. It is application code under `apps/web/src/app/(app)/settings/billing-usage/components/test-clock/use-test-clock.ts`, and its exported type is primarily a compile-time contract between the billing test-clock UI and the mutation hook.

## Summary

Billing Test Clock Types provides the smallest shared contract in the billing test-clock flow while its companion hooks coordinate the complete client lifecycle. `TestClockAdvance` captures optional day and hour increments, Relay submits those values to the billing API, and successful operations invalidate the Relay store so server-side billing changes become visible. Explicit handling of GraphQL completion errors, transport errors, pending state, and destructive reset behavior keeps the test billing UI consistent with the backend's authoritative state.

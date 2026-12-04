# Subscription Lock Signal

The Subscription Lock Signal module provides a small client-side state boundary for subscription enforcement. It detects a specific GraphQL error classification, records that the current trial has expired, and exposes a reset operation for consumers that need to clear the signal.

The module is implemented in `apps/web/src/lib/subscription-lock-signal.ts` and exports one Zustand store plus two detection helpers. It does not perform network requests, redirect users, render UI, or persist state between sessions.

## Purpose and Responsibilities

The Subscription Lock Signal module has three responsibilities:

1. **Represent lock state** with the `trialExpiredFromErrors` boolean.
2. **Recognize trial-expiration errors** by inspecting GraphQL error extensions.
3. **Publish a state transition** when an error has the `SUBSCRIPTION_TRIAL_EXPIRED` classification.

The module intentionally separates error interpretation from presentation. Components or application services can call the detection helper after receiving GraphQL errors, then observe the Zustand store and decide how to respond.

## Module Location

| Item | Value |
| --- | --- |
| Source file | `apps/web/src/lib/subscription-lock-signal.ts` |
| Primary state identity | `SubscriptionLockSignalState` |
| State library | Zustand |
| Runtime boundary | Client-side module, declared with `'use client'` |
| Persistence | None; state is held in the in-memory store |
| External I/O | None |

Source: [Subscription Lock Signal implementation](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/subscription-lock-signal.ts)

## Architecture Overview

The module is a focused adapter between GraphQL error payloads and application state. GraphQL clients or request handlers provide error arrays to the detection function. The function delegates classification matching to a pure predicate and, when a match is found, updates the Zustand store.

```mermaid
flowchart LR
    GraphQLClient["GraphQL Client or Request Handler"] -->|"GraphQL errors"| Detector["detectTrialExpiredFromGraphqlErrors"]
    Detector --> Matcher["hasTrialExpiredClassification"]
    Matcher -->|"classification matches"| Store["Zustand Subscription Lock Store"]
    Store --> Consumers["UI or Application Consumers"]
    Consumers -->|"clear signal"| Reset["reset"]
    Reset --> Store
```

### Architectural Boundaries

- **Input boundary:** `GraphqlErrorLike[] | undefined | null`.
- **Classification boundary:** `hasTrialExpiredClassification` checks only `err.extensions.classification`.
- **State boundary:** `useSubscriptionLockSignal` owns the boolean and its transitions.
- **Presentation boundary:** Consumers decide what a subscription lock means for navigation, messaging, or feature access.

No behavior in this module determines which request produced an error, whether an error is actionable for a particular user, or how a lock should be displayed.

## Core State Contract

The `SubscriptionLockSignalState` interface defines the complete public store contract.

| Member | Type | Behavior |
| --- | --- | --- |
| `trialExpiredFromErrors` | `boolean` | `false` initially; becomes `true` after a matching classification is detected |
| `markTrialExpired` | `() => void` | Sets `trialExpiredFromErrors` to `true` |
| `reset` | `() => void` | Sets `trialExpiredFromErrors` back to `false` |

The store is created with Zustand's `create` function. Consumers can use the exported `useSubscriptionLockSignal` hook in React components, or use its Zustand API such as `getState()` from non-component code. The detection helper uses `getState()` so it can update the store without requiring a React render context.

## Error Shape and Classification

The module accepts a deliberately narrow GraphQL error shape:

```typescript
interface GraphqlErrorLike {
  extensions?: {
    classification?: string;
  } | null;
}
```

Only one classification is meaningful to this module:

```text
SUBSCRIPTION_TRIAL_EXPIRED
```

An error is considered a match when its `extensions.classification` value equals that exact string. Missing errors, an empty array, missing extensions, null extensions, and other classification values do not activate the signal.

## Detection Flow

The detection path consists of a pure check followed by an optional state update.

```mermaid
flowchart TD
    Start["Receive GraphQL Errors"] --> HasErrors{{"Errors present?"}}
    HasErrors -->|"no"| NoMatch["Return false and keep state unchanged"]
    HasErrors -->|"yes"| Inspect["Inspect each error extension classification"]
    Inspect --> Match{{"Classification is SUBSCRIPTION_TRIAL_EXPIRED?"}}
    Match -->|"no"| NoMatch
    Match -->|"yes"| Mark["Call markTrialExpired"]
    Mark --> Locked["trialExpiredFromErrors becomes true"]
```

### `hasTrialExpiredClassification`

`hasTrialExpiredClassification` returns a boolean and does not mutate state. Its behavior is:

1. Return `false` if the input is `undefined`, `null`, or empty.
2. Iterate over the supplied errors with `some`.
3. Safely read `extensions.classification` through optional chaining.
4. Return `true` for the first exact match.
5. Return `false` when no error matches.

Because the predicate is side-effect free, it can be used for validation, conditional branching, or tests without changing the global signal.

### `detectTrialExpiredFromGraphqlErrors`

`detectTrialExpiredFromGraphqlErrors` is the side-effecting entry point. It calls `hasTrialExpiredClassification` and invokes `useSubscriptionLockSignal.getState().markTrialExpired()` only when the predicate returns `true`.

A non-matching call does not reset an already active signal. This means the signal behaves as a latched in-memory indication until a consumer explicitly invokes `reset`.

## State Transition Model

```mermaid
stateDiagram-v2
    [*] --> Clear
    Clear --> Expired: matching GraphQL classification
    Expired --> Expired: matching classification again
    Clear --> Clear: missing or non-matching errors
    Expired --> Clear: reset()
```

The transition model has two states:

- **Clear:** `trialExpiredFromErrors` is `false`.
- **Expired:** `trialExpiredFromErrors` is `true`.

Repeated matching errors are idempotent from the consumer's perspective: they leave the state set to `true`. Only `reset` returns the store to the clear state.

## Component Interaction

```mermaid
sequenceDiagram
    participant Request as GraphQL Request Handler
    participant Detector as Detection Helper
    participant Predicate as Classification Predicate
    participant Store as Zustand Store
    participant Consumer as State Consumer
    Request->>Detector: Pass GraphQL error array
    Detector->>Predicate: Check classifications
    Predicate-->>Detector: Return match result
    alt matching classification
        Detector->>Store: markTrialExpired()
        Store-->>Consumer: Publish trialExpiredFromErrors = true
    else no matching classification
        Detector-->>Request: Leave store unchanged
    end
```

The diagram shows an important implementation detail: the predicate does not update the store. The detection helper owns the mutation, which keeps classification logic and state transition logic separate.

## Usage Pattern

A request boundary should pass its GraphQL errors to the detection helper after receiving them:

```typescript
import {
  detectTrialExpiredFromGraphqlErrors,
  useSubscriptionLockSignal,
} from '@/lib/subscription-lock-signal';

function handleGraphqlErrors(errors: unknown[]): void {
  detectTrialExpiredFromGraphqlErrors(errors);
}

function SubscriptionAwareView() {
  const trialExpired = useSubscriptionLockSignal(
    state => state.trialExpiredFromErrors,
  );

  if (trialExpired) {
    return null;
  }

  return null;
}
```

The example illustrates the API shape only. The module does not prescribe a particular locked view, route, message, or recovery action. A real consumer should provide the appropriate product behavior for the surrounding feature.

## Reset Semantics

`reset` is explicit and unconditional:

```typescript
useSubscriptionLockSignal.getState().reset();
```

Use it when the application has established that the lock signal should no longer apply, such as after a successful subscription or trial renewal flow. The module itself does not infer recovery from later requests and does not automatically clear the state when a non-matching error array is processed.

## Failure and Edge-Case Behavior

| Input or event | Predicate result | Store effect |
| --- | --- | --- |
| `undefined` | `false` | None |
| `null` | `false` | None |
| `[]` | `false` | None |
| Error without `extensions` | `false` | None |
| Error with null `extensions` | `false` | None |
| Other classification | `false` | None |
| At least one exact matching classification | `true` | Set the signal to `true` |
| Matching classification after the signal is already active | `true` | Remains `true` |
| Explicit `reset()` | Not applicable | Set the signal to `false` |

The optional chaining in the matcher makes malformed or partial GraphQL error objects safe to inspect. The function does not throw merely because the errors list contains an item without extensions.

## Data Flow and Ownership

```mermaid
flowchart TD
    Payload["GraphQL Response Error Payload"] --> Shape["GraphqlErrorLike Input"]
    Shape --> Predicate["Pure Classification Check"]
    Predicate --> Decision{{"Any matching error?"}}
    Decision -->|"no"| Unchanged["Existing store value remains unchanged"]
    Decision -->|"yes"| Action["markTrialExpired action"]
    Action --> State["In-memory Zustand state"]
    State --> Observer["Consumer observes boolean"]
    Observer --> Recovery["Consumer chooses recovery behavior"]
    Recovery --> Reset["reset action when appropriate"]
    Reset --> State
```

Ownership is intentionally divided as follows:

- The GraphQL request layer owns acquisition of errors.
- The Subscription Lock Signal module owns classification and transient state.
- The consuming feature owns user experience and recovery policy.

## Integration Considerations

### Client-Side Execution

The module begins with `'use client'`, so it is intended for the client-side application graph. Consumers should not assume that the signal is available as server-persisted subscription state.

### In-Memory Lifetime

The store is not persisted. A full page reload, process restart, or new client runtime creates a fresh store with `trialExpiredFromErrors` set to `false`.

### Exact Matching

Classification matching is case-sensitive and exact. Similar values, nested error fields, messages, or HTTP status codes do not activate the signal unless they are transformed into the expected `extensions.classification` value before detection.

### Multiple Errors

The matcher uses `some`, so one matching error is sufficient even when other errors are present. Once marked, later non-matching calls do not clear the signal.

## Testing Guidance

Tests for this module should cover both the pure predicate and the store transition:

- `undefined`, `null`, and empty inputs return `false`.
- Missing or null extensions are ignored safely.
- Non-matching classifications return `false`.
- One matching classification returns `true`.
- Detection marks the store only for a matching classification.
- Detection leaves the store unchanged for non-matching inputs.
- Repeated matching detections remain idempotent.
- `reset` clears a previously marked signal.

Tests should reset the store between cases to prevent the module's in-memory state from leaking across test boundaries.

## Operational Summary

The Subscription Lock Signal module is a deliberately small state adapter:

1. Receive GraphQL errors from an existing request boundary.
2. Check for `SUBSCRIPTION_TRIAL_EXPIRED`.
3. Mark the transient Zustand signal when found.
4. Let consumers react to the boolean.
5. Clear it only through an explicit `reset` action.

It provides no subscription billing integration, persistence, navigation, UI, or retry behavior. Those concerns remain outside this module and should be documented with the consuming feature that implements them.

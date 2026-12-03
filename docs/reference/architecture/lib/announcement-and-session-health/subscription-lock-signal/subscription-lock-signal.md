# Subscription Lock Signal

The Subscription Lock Signal converts a specific GraphQL error classification into a client-side Zustand signal. It detects `SUBSCRIPTION_TRIAL_EXPIRED`, latches the signal, and leaves presentation and recovery to consuming features.

Source: [`apps/web/src/lib/subscription-lock-signal.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/subscription-lock-signal.ts)

## State Contract

`SubscriptionLockSignalState` contains:

| Member | Behavior |
| --- | --- |
| `trialExpiredFromErrors` | Starts `false` and becomes `true` after a match. |
| `markTrialExpired()` | Sets the boolean to `true`. |
| `reset()` | Sets the boolean back to `false`. |

The store is in memory only and is declared for client execution. It performs no network requests, navigation, persistence, or rendering.

## Detection Flow

```mermaid
flowchart LR
    GraphQL["GraphQL Error List"] --> Match["hasTrialExpiredClassification"]
    Match -->|"Exact Match"| Detect["detectTrialExpiredFromGraphqlErrors"]
    Detect --> Store["Zustand Signal"]
    Store --> Consumer["Subscription-Aware Consumer"]
    Consumer --> Reset["Explicit reset"]
    Reset --> Store
```

The accepted input shape is an array, `null`, or `undefined`; each error may have optional or null `extensions`, with an optional string `classification`. The pure matcher returns `false` for missing, empty, malformed, or unrelated errors and `true` when any item has the exact classification `SUBSCRIPTION_TRIAL_EXPIRED`.

## APIs

### `hasTrialExpiredClassification`

A side-effect-free predicate. It uses optional chaining and `some`, so one matching error is sufficient and incomplete error objects are safe to inspect.

### `detectTrialExpiredFromGraphqlErrors`

The side-effecting boundary. It calls the predicate and invokes `markTrialExpired` only on a match. Non-matching calls do not clear an already active signal.

### `reset`

Reset is explicit. Consumers should call it after an established recovery such as a successful renewal flow. The module does not infer recovery from later GraphQL responses.

## State Machine

```mermaid
stateDiagram-v2
    [*] --> Clear
    Clear --> Expired: matching classification
    Expired --> Expired: matching classification
    Clear --> Clear: missing or unrelated errors
    Expired --> Clear: reset
```

The signal is therefore a latched indication for the current client runtime. A page reload creates a fresh store with a clear value.

## Ownership And Integration

The GraphQL request layer owns error acquisition. This module owns exact classification and transient state. The consumer owns locked UI, routing, messaging, and recovery policy. Keep those concerns separate so the detector remains reusable across request boundaries.

Tests should cover `undefined`, `null`, empty arrays, missing or null extensions, unrelated classifications, one matching error among unrelated errors, repeated matches, non-mutating predicate calls, and explicit reset behavior.

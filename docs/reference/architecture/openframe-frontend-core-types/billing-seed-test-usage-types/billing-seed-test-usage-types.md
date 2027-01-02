# Billing Seed Test Usage Types

The Billing Seed Test Usage Types module documents the `SeedTestUsageResult` contract used by the test-clock billing workflow. The contract is defined alongside the `useSeedTestUsage` client hook, which sends synthetic billing usage through Relay, reports failures with a toast, invalidates the Relay store after a successful mutation, and optionally returns the seeded date and value to its caller.

This module is a focused type boundary rather than an independent runtime service. Its behavior is implemented by the `useSeedTestUsage` hook in `apps/web/src/app/(app)/settings/billing-usage/components/test-clock/use-seed-test-usage.ts`.

## Purpose and Scope

The Billing Seed Test Usage Types module supports development and staging billing flows that need deterministic synthetic usage. It provides the result shape returned after the `seedTestUsage` GraphQL mutation completes successfully:

- `billingDate`: The billing date associated with the seeded usage.
- `dayValue`: The resulting usage value for that date.

The mutation accepts a billing metric and integer value, but those input parameters are not part of `SeedTestUsageResult`. They are supplied to `mutate` by the caller and are sent to the server as Relay variables.

The feature is intentionally restricted to environments whose schema exposes the mutation. The source comments identify the flow as development/staging-only and indicate that callers are kept behind the same `test-clock` feature flag as the surrounding panel.

## Module Location and Ownership

The module belongs to the billing-usage test-clock area of the web application:

```text
apps/web/src/app/(app)/settings/billing-usage/
└── components/test-clock/
    └── use-seed-test-usage.ts
```

The file contains both the public result interface and the hook that produces it. The interface is therefore the stable, narrow output contract for consumers of the mutation helper.

## Contract Definition

`SeedTestUsageResult` contains only the fields needed by a successful caller:

| Field | Type | Meaning |
| --- | --- | --- |
| `billingDate` | `string` | Server-returned billing date for the seeded usage record. |
| `dayValue` | `number` | Server-returned usage amount for the billing date. |

The result is delivered through the optional success callback passed to `mutate`. No result is delivered when the mutation reports GraphQL errors or transport-level errors.

```typescript
export interface SeedTestUsageResult {
  billingDate: string;
  dayValue: number;
}
```

## Architecture Overview

The type is part of a small client-side pipeline. The billing test-clock UI supplies a metric and value to the hook, Relay executes the mutation, and the hook converts the response into the module's result contract.

```mermaid
flowchart LR
    BillingPanel["Billing Test Clock Panel"] --> Hook["useSeedTestUsage Hook"]
    Hook --> Relay["Relay Mutation"]
    Relay --> GraphQL["seedTestUsage GraphQL Field"]
    GraphQL --> Result["SeedTestUsageResult"]
    Result --> Callback["Caller Success Callback"]
    Relay --> Store["Relay Store"]
    Store --> UsageCards["Billing Usage Cards"]
```

The hook also depends on shared application infrastructure:

- React `useCallback` stabilizes the mutation function.
- Relay `useMutation` executes the generated mutation operation.
- Relay `useRelayEnvironment` provides the environment used to invalidate cached data.
- `commitLocalUpdate` invalidates the Relay store after success.
- The shared `useToast` hook presents user-facing failure feedback.
- `getRelayErrorMessage` converts transport or Relay errors into a displayable fallback message.
- `BillingMetricType` supplies the GraphQL enum type for the mutation input.

## Mutation Boundary

The Relay mutation is declared locally in the hook:

```graphql
mutation useSeedTestUsageMutation($metricType: BillingMetricType!, $value: Int!) {
  seedTestUsage(metricType: $metricType, value: $value) {
    metricType
    billingDate
    dayValue
  }
}
```

Only `billingDate` and `dayValue` are projected into `SeedTestUsageResult`. The mutation also requests `metricType`, but the current result interface does not expose it. This keeps the callback payload focused on the values needed to update or report the seeded daily usage.

## Data Flow

```mermaid
sequenceDiagram
    participant Panel as Billing Test Clock Panel
    participant Hook as useSeedTestUsage
    participant Relay as Relay Mutation
    participant Server as Billing API
    participant Store as Relay Store
    participant Caller as Success Callback

    Panel->>Hook: mutate(metricType, value, onSuccess)
    Hook->>Relay: commit variables
    Relay->>Server: seedTestUsage(metricType, value)
    Server-->>Relay: metricType, billingDate, dayValue
    Relay-->>Hook: onCompleted(response, errors)
    Hook->>Store: invalidateStore()
    Hook-->>Caller: SeedTestUsageResult
    Store-->>Panel: Usage data is re-requested
```

The store invalidation is significant because seeding changes tenant usage aggregates on the server. The hook does not attempt to update individual usage records locally; instead, it marks the Relay store stale so the usage cards can request current aggregate data.

## Hook Interaction Model

The `useSeedTestUsage` hook returns two values:

| Return value | Shape | Responsibility |
| --- | --- | --- |
| `mutate` | `(metricType, value, onSuccess?) => void` | Starts the seed mutation and handles completion. |
| `isPending` | `boolean` | Mirrors Relay's `isInFlight` state for loading or disabled UI states. |

The mutation function accepts:

| Parameter | Type | Description |
| --- | --- | --- |
| `metricType` | `BillingMetricType` | Billing metric whose usage should be seeded. |
| `value` | `number` | Synthetic usage value sent as the GraphQL `Int` variable. |
| `onSuccess` | `(result: SeedTestUsageResult) => void` | Optional callback invoked only after a complete successful payload. |

```mermaid
flowchart TD
    Start["Caller invokes mutate"] --> Commit["Relay commit starts"]
    Commit --> Pending["isPending becomes true"]
    Pending --> Completion{{"Mutation completion"}}
    Completion -->|"GraphQL errors"| PartialFailure["Show Seeding Failed toast"]
    Completion -->|"Transport error"| TransportFailure["Show Seeding Failed toast"]
    Completion -->|"No errors"| Invalidate["Invalidate Relay store"]
    Invalidate --> Build["Build SeedTestUsageResult"]
    Build --> Success["Invoke optional success callback"]
    PartialFailure --> Finish["Return without success callback"]
    TransportFailure --> Finish
    Success --> Finish
```

## Success Semantics

A mutation is considered successful only when the Relay completion callback contains no errors. The implementation explicitly checks the `errors` collection before using the response:

1. Relay invokes `onCompleted` with the response and any GraphQL errors.
2. If one or more errors are present, the hook shows a destructive `Seeding Failed` toast and returns.
3. If no errors are present, the hook invalidates the Relay store.
4. The hook maps `response.seedTestUsage.billingDate` and `response.seedTestUsage.dayValue` into `SeedTestUsageResult`.
5. The optional caller callback receives the mapped result.

This distinction matters for partial-error payloads. A response may reach `onCompleted` even when GraphQL reports errors; those responses must not be treated as successful seeding operations.

## Error Handling

The hook has two failure paths:

### GraphQL or Partial-Response Errors

When `onCompleted` receives a non-empty error list, the hook:

- Displays a destructive toast titled `Seeding Failed`.
- Joins all GraphQL error messages with `; `.
- Skips Relay store invalidation.
- Skips the success callback.

### Transport or Relay Errors

When Relay invokes `onError`, the hook:

- Displays a destructive toast titled `Seeding Failed`.
- Uses `getRelayErrorMessage` to derive the description.
- Falls back to `Failed to seed test usage` when no more specific message is available.
- Does not invalidate the store or call the success callback.

## Cache Invalidation Strategy

The server-side seed changes tenant usage aggregates. After a complete success, the hook calls `commitLocalUpdate` with the active Relay environment and invokes `store.invalidateStore()`.

```mermaid
flowchart LR
    Mutation["Successful Seed Mutation"] --> ServerState["Tenant Usage Aggregates Change"]
    Mutation --> Invalidate["Relay Store Invalidated"]
    Invalidate --> Refetch["Usage Queries Re-request Data"]
    ServerState --> Refetch
    Refetch --> Cards["Billing Usage Cards Show Current Values"]
```

This strategy avoids duplicating aggregate calculation logic in the client. Consumers should expect the visible usage data to refresh from server-backed queries rather than relying solely on the callback result.

## Environment and Feature-Flag Constraints

The mutation is not available in the production schema according to the source documentation. Consequently:

- The test-clock UI must remain behind the test-clock feature flag.
- Consumers must not expose this flow in production environments where the field is absent.
- The generated Relay mutation type must remain aligned with the schema used by the target environment.
- Adding new production callers would require an explicit schema and rollout decision, not only a type change.

The type itself does not enforce the environment restriction. Enforcement belongs to the feature-flagged UI and deployment/schema configuration.

## Component Responsibilities

```mermaid
classDiagram
    class BillingPanel {
        +invoke mutate(metricType, value)
        +render isPending state
        +refresh usage presentation
    }
    class UseSeedTestUsage {
        +mutate(metricType, value, onSuccess)
        +isPending boolean
        +handle GraphQL errors
        +handle transport errors
        +invalidate Relay store
    }
    class SeedTestUsageResult {
        +billingDate string
        +dayValue number
    }
    class RelayEnvironment {
        +commit mutation
        +invalidate store
    }
    class ToastService {
        +show failure feedback
    }

    BillingPanel --> UseSeedTestUsage : consumes
    UseSeedTestUsage --> RelayEnvironment : uses
    UseSeedTestUsage --> ToastService : reports errors
    UseSeedTestUsage --> SeedTestUsageResult : emits on success
```

## Dependency Relationships

The module depends on the following boundaries:

| Dependency | Role in the module |
| --- | --- |
| Relay GraphQL runtime | Commits `useSeedTestUsageMutation` and exposes completion state. |
| Generated Relay mutation type | Provides compile-time typing for the mutation response and variables. |
| `BillingMetricType` | Defines the allowed metric input at the TypeScript boundary. |
| Shared toast hook | Displays mutation failures to the user. |
| Relay environment | Identifies the store to invalidate after server state changes. |
| Relay error formatter | Produces a safe message for transport-level failures. |

No direct dependency on a billing calculation algorithm appears in this module. Billing aggregation remains server-owned and is observed again after cache invalidation.

## Usage Guidance

A consumer should treat `mutate` as an asynchronous command even though it does not return a promise. The consumer should use `isPending` to prevent duplicate submissions or show progress, and should use the optional callback only for post-success UI behavior.

```typescript
const { mutate, isPending } = useSeedTestUsage();

const seedUsage = () => {
  mutate('someMetric' as BillingMetricType, 25, result => {
    console.log(result.billingDate, result.dayValue);
  });
};
```

The example illustrates the callback shape only. A real consumer should pass an actual `BillingMetricType` value and should not use a type assertion to bypass enum validation.

Recommended consumer behavior:

1. Render or disable the seed control using `isPending`.
2. Pass the selected billing metric and integer-compatible value.
3. Use `onSuccess` for local acknowledgement, logging, or test-clock progression.
4. Allow Relay-driven data refresh to update usage cards after invalidation.
5. Avoid treating callback absence as failure; the hook can be used without a success callback.

## Testing Considerations

Tests for this module should cover the observable contract rather than implementation details:

- A successful mutation invalidates the Relay store.
- A successful mutation calls `onSuccess` with `billingDate` and `dayValue`.
- A GraphQL error displays `Seeding Failed` and does not call `onSuccess`.
- Multiple GraphQL errors are joined in the toast description.
- A transport error uses the formatted Relay error message and does not call `onSuccess`.
- `isPending` reflects the Relay in-flight state.
- The mutation variables contain the caller-provided metric and value.
- The production-schema constraint is respected by keeping the feature behind the test-clock flag.

## Operational Summary

The Billing Seed Test Usage Types module is the typed output boundary for synthetic billing usage in the test-clock workflow. Its central guarantee is conditional success delivery: callers receive a `SeedTestUsageResult` only after Relay reports a complete success, and the Relay store is invalidated before that result is exposed. Failures are surfaced through the shared toast mechanism, while refreshed usage aggregates remain authoritative from the server.

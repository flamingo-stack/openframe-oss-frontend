# Billing Provisioning Status Types

The Billing Provisioning Status Types module defines the status contract returned by the billing provisioning poller used by the development test-clock panel. Its central type, `ProvisioningStatus`, keeps the provisioning state as a raw string and carries the server-provided status message.

The type is declared alongside `useBillingProvisioningStatus`, which retrieves the status through Relay, retries transient failures, and exposes the result to the panel. This module therefore documents a small but important boundary between the GraphQL response, the billing provisioning state enum, and the user interface that waits for billing data to become trustworthy after a tenant reset.

## Purpose And Scope

The module supports one workflow:

1. A development test-clock operation resets or reprovisions a tenant.
2. The billing schedulers rebuild the tenant's billing customer and related data.
3. The test-clock panel polls the billing provisioning endpoint without entering Suspense.
4. The panel reads `ProvisioningStatus` until the state is no longer pending, normally `READY`.
5. Transient request failures are retried quietly; repeated failures are surfaced through a separate `failed` flag.

The module does not create billing records, advance a test clock, or interpret payment state. It only describes the status value produced by the provisioning-status hook and the state/message pair displayed by its consumer.

## Module Location And Ownership

The implementation is located at:

`apps/web/src/app/(app)/settings/billing-usage/components/test-clock/use-billing-provisioning-status.ts`

The source belongs to the OpenFrame OSS Frontend application and is part of the billing and usage settings area. The implementation is available in the repository at [Billing Provisioning Status implementation](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/billing-usage/components/test-clock/use-billing-provisioning-status.ts).

## Core Type

### Provisioning Status

`ProvisioningStatus` is an internal TypeScript interface with two required fields:

| Field | Type | Meaning |
| --- | --- | --- |
| `state` | `string` | The raw value returned by the billing provisioning API. Consumers compare it with `BillingProvisioningState` values. |
| `message` | `string` | The server-provided explanation or progress message associated with the current state. |

The state intentionally remains a string rather than being narrowed directly to `BillingProvisioningState`. Relay-generated enum types may include a `%future added value` member when the server adds an enum value. Keeping the interface field raw prevents the hook from discarding that forward-compatible value or requiring an unsafe cast.

Conceptually, the contract is:

```typescript
interface ProvisioningStatus {
  state: string;
  message: string;
}
```

The hook stores the contract as `ProvisioningStatus | null`. `null` means that no successful status response has been received during the current polling run.

## Relationship To The Polling Hook

The type is produced by `useBillingProvisioningStatus`, whose public result is:

```typescript
type BillingProvisioningStatusResult = {
  status: ProvisioningStatus | null;
  failed: boolean;
  restart: () => void;
};
```

The named result type above is a documentation model of the inferred return shape; the source currently relies on TypeScript inference rather than exporting a separate result alias.

The three returned values have distinct responsibilities:

- `status` contains the latest successful `state` and `message`, or `null` before the first successful response.
- `failed` becomes `true` after five consecutive request errors without a successful recovery. It describes polling exhaustion, not a billing provisioning state.
- `restart` clears the exhausted-error condition and starts a new polling run after an operation has reprovisioned the tenant.

```mermaid
classDiagram
    class ProvisioningStatus {
        +string state
        +string message
    }
    class BillingProvisioningStatusResult {
        +ProvisioningStatus status
        +boolean failed
        +restart() void
    }
    class BillingProvisioningState {
        <<generated enum>>
        PENDING
        READY
    }
    BillingProvisioningStatusResult --> ProvisioningStatus : exposes
    ProvisioningStatus ..> BillingProvisioningState : compared against
```

## Data Sources And Dependencies

The implementation combines four boundaries:

| Boundary | Role |
| --- | --- |
| Relay `graphql` | Defines the `useBillingProvisioningStatusQuery` operation. |
| Generated Relay query type | Types the result passed to `fetchQuery`. |
| `BillingProvisioningState` | Supplies recognized enum values used for polling decisions. |
| Relay environment | Executes network-only requests against the billing API. |

The GraphQL selection is deliberately small:

```graphql
query useBillingProvisioningStatusQuery {
  billingProvisioningStatus {
    state
    message
  }
}
```

The type contract mirrors the two selected fields and does not add client-derived fields to the server response. Polling metadata, retry counters, cancellation state, and the restart key remain implementation details of the hook.

```mermaid
flowchart LR
    Panel["Development Test-Clock Panel"] --> Hook["useBillingProvisioningStatus"]
    Hook --> Relay["Relay fetchQuery"]
    Relay --> Query["billingProvisioningStatus query"]
    Query --> Billing["Billing Provisioning API"]
    Billing --> Response["state and message"]
    Response --> Status["ProvisioningStatus"]
    Status --> Panel
    Enum["BillingProvisioningState"] --> Hook
```

## Provisioning State Semantics

The source makes two state-dependent decisions:

- `BillingProvisioningState.PENDING` means polling should continue after the current successful response.
- `BillingProvisioningState.READY` is the terminal success condition described by the hook's contract and documentation.

The implementation does not enumerate every possible server state. Any state other than `PENDING` stops the polling schedule for that run. This is significant for forward compatibility: an added server state is preserved as a string and is not silently converted into an existing state.

A consumer should therefore treat `state` as an enum-compatible value, but should retain a safe fallback for unknown values. The `message` field should be displayed or logged alongside an unrecognized state when diagnosing provisioning behavior.

## Polling And Lifecycle Flow

Polling starts immediately when the hook is enabled. The default is enabled, while passing `enabled: false` prevents the initial request and all subsequent scheduling. The hook uses `fetchQuery` with `network-only`, so each poll requests current server data and does not blank the surrounding panel through Suspense.

The interval between scheduled polls is 3,000 milliseconds. A new timer is scheduled only after a successful response whose state is `PENDING`, or after a request error that has not reached the five-error limit.

```mermaid
flowchart TD
    Start["Hook effect starts"] --> Enabled{"Enabled?"}
    Enabled -->|"No"| Idle["No request and no timer"]
    Enabled -->|"Yes"| Request["Run network-only query"]
    Request --> Result{"Request succeeds?"}
    Result -->|"No"| ErrorCount["Increment consecutive error count"]
    ErrorCount --> RetryLimit{"Fewer than five errors?"}
    RetryLimit -->|"Yes"| WaitError["Wait 3 seconds"]
    WaitError --> Request
    RetryLimit -->|"No"| Failed["Set failed to true"]
    Result -->|"Yes"| Save["Store state and message"]
    Save --> Pending{"State is PENDING?"}
    Pending -->|"Yes"| WaitPending["Wait 3 seconds"]
    WaitPending --> Request
    Pending -->|"No"| Complete["Stop polling"]
```

## Error Handling And Cancellation

The status contract and the error flag are intentionally separate:

- A successful response updates `status` and resets the consecutive-error counter to zero.
- A failed request leaves the last successful `status` visible, allowing the panel to avoid flickering or emitting a notification for every transient scheduler failure.
- After five consecutive failures, the hook sets `failed` to `true` and stops scheduling retries.
- Calling `restart` clears `failed` and changes an internal restart key, causing the effect to dispose of the old run and begin a fresh one.
- Cleanup marks the run as cancelled, clears an outstanding timer, and unsubscribes from an in-flight Relay subscription.

The cancellation guard prevents late responses from updating React state after cleanup. Unsubscribing is still required because the guard alone does not dispose of the network request.

```mermaid
sequenceDiagram
    participant Panel as Test-Clock Panel
    participant Hook as Provisioning Hook
    participant Relay as Relay Network
    participant API as Billing API
    Panel->>Hook: Enable polling
    Hook->>Relay: fetchQuery with network-only policy
    Relay->>API: Request provisioning status
    API-->>Relay: state and message
    Relay-->>Hook: Successful response
    Hook-->>Panel: ProvisioningStatus
    alt state is PENDING
        Hook->>Hook: Schedule next poll after 3 seconds
    else state is terminal or unknown
        Hook-->>Panel: Stop polling with latest status
    end
```

## Restart Behavior

The `restart` callback is intended for operations that tear down and rebuild the tenant's billing customer, such as a test-clock reset. It performs two actions:

1. Sets `failed` back to `false`.
2. Increments the internal `restartKey`, which is included in the polling effect dependencies.

Changing the key triggers effect cleanup and starts a new run. The existing `status` value is not explicitly cleared by `restart`; until the next successful response, a consumer may continue to see the last known status. This preserves useful continuity while the reprovisioning operation is underway.

## Integration Guidance

When consuming this contract:

- Render an initial loading or unknown state when `status` is `null`.
- Use `status.message` as contextual progress information rather than inferring a message from the state alone.
- Compare `status.state` with generated `BillingProvisioningState` members where behavior depends on a known state.
- Provide a fallback for future enum values because the field is intentionally a raw string.
- Treat `failed` as a transport or polling condition, not as proof that billing provisioning itself entered a failure state.
- Call `restart` after a reset or reprovisioning action that makes the previous status stale.
- Avoid starting the hook inside a loading scope until the panel is ready to read billing data; pass `enabled: false` while disabled.

## Design Rationale

### Raw State Preservation

The raw string preserves Relay's forward-compatible enum behavior. The client can receive a newly introduced server state without casting it away or failing type checking at this boundary.

### Network-Only Polling

Provisioning changes asynchronously while schedulers rebuild billing data. A network-only policy ensures that the panel observes current server state instead of repeatedly reading a stale cache entry.

### Polling Outside Suspense

`fetchQuery` is used instead of a Suspense-based query hook so each three-second poll updates the status without replacing or blanking the test-clock panel.

### Quiet Retries

The panel is development-only and transient scheduler failures are expected. Retaining the last known status and retrying without a toast avoids noisy UI behavior while still exposing a deterministic `failed` signal after repeated errors.

## Operational Constraints

- The polling interval is fixed at 3 seconds by `POLL_INTERVAL_MS`.
- The retry ceiling is fixed at five consecutive errors by `MAX_CONSECUTIVE_ERRORS`.
- Polling is tenant-scoped through the active Relay environment and the `billingProvisioningStatus` query.
- The query opts out of the subscription gate with `skipSubscriptionGate: true`, allowing the development panel to observe provisioning even when the normal subscription gate would remain closed for a past-due tenant.
- The hook does not mutate billing state; it observes provisioning state only.

## Source Summary

The Billing Provisioning Status Types module is a narrow contract at the edge of a larger asynchronous workflow. Its value is not in complex type composition, but in preserving the exact status/message pair needed by the test-clock panel while keeping transport retries, cancellation, and reprovisioning restarts explicit in the surrounding hook.

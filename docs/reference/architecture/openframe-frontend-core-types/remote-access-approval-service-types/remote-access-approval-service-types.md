# Remote Access Approval Service Types

The Remote Access Approval Service Types module defines the frontend contract for creating, retrieving, and revoking remote-access approval requests. It is a small boundary module: it does not perform GraphQL operations, subscribe to notifications, or make approval decisions. Instead, it gives the concrete API service and consuming device-session workflows a stable, typed interface for the request lifecycle.

The contract is implemented by the Remote Access Approval API Service and operates on the remote-access request models owned by the device remote-access types. The service is designed for an approval flow in which a technician creates a request, the end user or server resolves it, and the technician client observes the resulting state through notification delivery with retrieval as a fallback.

## Module Responsibilities

The module has two responsibilities:

- Define `IRemoteAccessApprovalService`, the backend-facing service surface.
- Define `isSettledRequestStatus`, the shared terminal-state predicate for approval-request lifecycle handling.

It deliberately leaves transport and presentation concerns to other modules. The implementation performs GraphQL calls, while consumers decide how to display pending, delivered, approved, denied, or terminal states.

## Architecture Overview

```mermaid
flowchart LR
    Consumer["Remote Access Workflow"] -->|"create, get, revoke"| Contract["IRemoteAccessApprovalService"]
    Contract --> Implementation["Remote Access Approval API Service"]
    Implementation -->|"GraphQL mutations and query"| Backend["Remote Access Approval Backend"]
    Backend -->|"request status"| Implementation
    Backend -->|"technician notification"| Notification["NATS Notification Subject"]
    Notification --> Consumer
    Consumer -->|"polling fallback"| Contract
```

The interface is the seam between workflow code and the backend adapter. This separation keeps consumers independent from the GraphQL client and allows the transport implementation to normalize server responses into the frontend `RemoteAccessRequest` shape.

## Service Contract

`IRemoteAccessApprovalService` exposes three asynchronous operations:

| Operation | Input | Result | Purpose |
| --- | --- | --- | --- |
| `create` | `CreateRemoteAccessRequestInput` | `Promise<RemoteAccessRequest>` | Open or reuse the device's current approval request. |
| `get` | Request ID | `Promise<RemoteAccessRequest>` | Retrieve the latest server state, normally as a network-only fallback. |
| `revoke` | Request ID | `Promise<void>` | Cancel an open request from the technician side. |

All operations return promises because the contract represents server-backed state rather than local state transitions.

### Create Operation

`create` accepts a device ID, session kind, optional reason, and optional ticket ID. The server guarantees at most one open request per device. If a request is already open, a second create operation returns the existing request instead of creating a duplicate.

The concrete API implementation currently submits a desktop session kind to the backend and converts optional `reason` and `ticketId` values to nullable mutation fields. The interface remains expressed in terms of `CreateRemoteAccessRequestInput`, so callers provide the domain input rather than GraphQL-specific payload details.

The returned `RemoteAccessRequest` contains the server-resolved lifecycle state, timestamps, policy mode, and audit metadata. Consumers should use the returned request rather than assuming that a newly created request is always pending: policy modes such as deny-access, notify-only, and silent-access may cause the server to return an already resolved state.

### Get Operation

`get` retrieves a request by its plain request ID. It is intended for synchronization and recovery, especially when a pushed technician notification is missed. The API implementation uses a network-only query and reports a not-found error when the backend has no matching request.

The request ID is also the identifier used to correlate a notification with the request shown in the technician workflow. It should be treated as an opaque string by consumers.

### Revoke Operation

`revoke` cancels an open request from the technician side. The documented lifecycle result is `REVOKED`, and the consuming prompt should close after a successful revocation.

The concrete API adapter treats the backend's already-settled revocation response as non-blocking. Other user errors are surfaced as an exception. This keeps the contract idempotent from a workflow perspective when a request has already reached a terminal state.

## Request Lifecycle

A request begins in an open state and can be delivered to the client machine before it is resolved. Resolution can happen through end-user approval or denial, automatic policy behavior, timeout, expiration, or technician revocation.

```mermaid
stateDiagram-v2
    [*] --> PENDING
    PENDING --> DELIVERED: client acknowledges prompt
    PENDING --> APPROVED: policy or decision
    PENDING --> DENIED: policy or decision
    PENDING --> TIMED_OUT: request expires while open
    PENDING --> REVOKED: technician cancels
    DELIVERED --> APPROVED: end user approves
    DELIVERED --> DENIED: end user denies
    DELIVERED --> TIMED_OUT: approval window closes
    DELIVERED --> REVOKED: technician cancels
    APPROVED --> [*]
    DENIED --> [*]
    TIMED_OUT --> [*]
    REVOKED --> [*]
    CANCELLED --> [*]
    EXPIRED --> [*]
```

`CANCELLED` and `EXPIRED` are accepted terminal states even though the technician API does not normally emit them. They represent compatibility with aliases that may arrive from an older or alternate messaging path.

## Settled-State Predicate

`isSettledRequestStatus` centralizes the definition of a terminal request. It returns `true` for:

- `APPROVED`
- `DENIED`
- `TIMED_OUT`
- `REVOKED`
- `CANCELLED`
- `EXPIRED`

It returns `false` for the active states `PENDING` and `DELIVERED`.

```typescript
const SETTLED: ReadonlySet<RemoteAccessRequestStatus> = new Set([
  'APPROVED',
  'DENIED',
  'TIMED_OUT',
  'REVOKED',
  'CANCELLED',
  'EXPIRED',
]);

export function isSettledRequestStatus(
  status: RemoteAccessRequestStatus,
): boolean {
  return SETTLED.has(status);
}
```

Consumers can use this predicate to stop polling, stop waiting for approval notifications, close an approval prompt, and finalize lifecycle UI. The predicate should be preferred over duplicating status comparisons so that compatibility states remain handled consistently.

## Notification And Polling Interaction

Approval decisions are not returned by a method on this interface. According to the service contract, the decision arrives on the technician's NATS notification subject, which the remote-access approval workflow subscribes to. The `get` operation provides recovery when a notification is delayed or missed.

```mermaid
sequenceDiagram
    participant Technician as Technician Workflow
    participant Service as Approval Service
    participant Backend as Approval Backend
    participant NATS as NATS Notification Subject

    Technician->>Service: create(input)
    Service->>Backend: create remote access request
    Backend-->>Service: request with current status
    Service-->>Technician: RemoteAccessRequest
    Backend-->>NATS: decision or lifecycle notification
    NATS-->>Technician: request status update
    alt notification is missed
        Technician->>Service: get(requestId)
        Service->>Backend: network-only request lookup
        Backend-->>Service: latest request state
        Service-->>Technician: RemoteAccessRequest
    end
    Technician->>Technician: isSettledRequestStatus(status)
```

This design distinguishes command operations from event delivery:

- `create` and `revoke` initiate backend actions.
- NATS delivers asynchronous lifecycle updates.
- `get` reconciles local workflow state with the backend.
- `isSettledRequestStatus` determines when synchronization can stop.

## Data And Error Boundaries

The interface uses domain types from the device remote-access type module:

- `CreateRemoteAccessRequestInput` describes request creation data.
- `RemoteAccessRequest` describes the normalized server response.
- `RemoteAccessRequestStatus` constrains lifecycle state values.

The API implementation is responsible for translating GraphQL payloads into these domain types and for converting backend user errors into thrown errors. Consumers therefore do not need to know the mutation names, query definitions, Relay environment, or GraphQL response envelope.

Typical failures include:

- A create mutation returning user errors or no request.
- A `get` lookup for an unknown request ID.
- A revoke operation failing for a reason other than an already-settled request.
- A missed notification requiring a subsequent `get` reconciliation.

## Consumer Guidance

When integrating the contract into a remote-session workflow:

1. Build a `CreateRemoteAccessRequestInput` from the selected device and session context.
2. Call `create` and render the returned status rather than assuming `PENDING`.
3. Subscribe to the technician notification channel for subsequent lifecycle events.
4. Use `get` when notification delivery is unavailable, delayed, or suspected to be stale.
5. Call `isSettledRequestStatus` after every update.
6. Stop polling and close approval UI when the predicate returns `true`.
7. Use `revoke` only for an active request and handle an already-settled response as an idempotent outcome.

The contract does not itself authorize a remote session. It represents the approval request boundary; session establishment, session watching, recording, and action reporting belong to the surrounding remote-access services.

## Relationship To The Device Remote-Access Domain

The service contract is part of the device services layer, while the request and status types belong to the device remote-access domain. The surrounding remote-access modules provide the broader policy, session, and API abstractions:

- The remote-access policy service determines policy-related behavior.
- The remote-access API service provides the transport implementation for approval operations.
- Remote-session services handle an established remote session after approval.
- Remote-session event and action-reporting services handle session activity and audit reporting.

These relationships are intentionally described without duplicating their contracts. The Remote Access Approval Service Types module remains focused on the approval command surface and terminal-state semantics.

## Design Invariants

The following invariants are important for maintainers:

- There is at most one open approval request per device according to the backend contract.
- Request status is server-owned; callers must not manufacture lifecycle transitions locally.
- Approval decisions arrive asynchronously through notifications rather than through a dedicated decision method.
- `get` is a reconciliation mechanism, not merely a cache read.
- Terminal statuses include compatibility aliases so status handling remains tolerant of messages from different eras.
- Revocation should be treated as safe to repeat when the request has already settled.
- The interface is transport-neutral even though its current implementation uses GraphQL.

## Testing Considerations

Tests for consumers of this module should cover both command and event paths:

- Creating a request and rendering the server-returned initial status.
- Reusing an existing open request when the backend returns it from `create`.
- Applying a delivered, approved, or denied notification.
- Falling back to `get` after a missed notification.
- Stopping polling for every status recognized by `isSettledRequestStatus`.
- Keeping polling active for `PENDING` and `DELIVERED`.
- Closing the prompt after successful revocation.
- Treating an already-settled revoke response as non-blocking.
- Surfacing not-found and blocking backend errors to the workflow layer.

Because the interface is small, a fake implementation can be used in workflow tests. The fake should preserve the same promise-based methods and status semantics rather than exposing GraphQL details.

## Summary

The Remote Access Approval Service Types module is the typed service boundary for remote-access approval requests. It coordinates three backend operations—create, retrieve, and revoke—while keeping asynchronous decision delivery and terminal-state recognition explicit. Its narrow contract allows the device workflows to synchronize approval state through NATS notifications and network fallback without coupling those workflows to the GraphQL adapter.
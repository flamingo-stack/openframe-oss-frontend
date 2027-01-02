# Remote Access Approval Api Service Types

The Remote Access Approval Api Service Types module implements the technician-side remote-access approval client. It translates the application’s remote-access model into the GraphQL contract exposed by the tenant API, executes create, read, and revoke operations through Relay, validates untrusted wire values, and returns normalized application objects.

The module is an imperative service rather than a React component. Its exported singleton is intended to be used by the approval workflow and related hooks that need to create or refresh a request. Decision notifications are parsed and merged by pure functions in the same module, while subscription to the notification subject remains outside this service.

## Module Location

The implementation is located at [`apps/web/src/app/(app)/devices/services/remote-access-approval-api-service.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/services/remote-access-approval-api-service.ts).

The service implements the `IRemoteAccessApprovalService` contract. The application-facing request and event models come from the remote-access types module, while the Relay operation types come from generated GraphQL files.

## Responsibilities

- Create one approval request for an OpenFrame device.
- Reattach to the technician’s existing live request when the server reports one instead of creating a second prompt.
- Read the latest request state with a network-only GraphQL query.
- Revoke an open request and treat an already settled request as an idempotent outcome.
- Convert GraphQL request data into the application’s `RemoteAccessRequest` model.
- Reject malformed statuses, modes, decision sources, identifiers, and timestamps instead of passing unknown values into the UI.
- Parse flat `REMOTE_ACCESS_DECISION` notification payloads.
- Merge an accepted decision event into the current request without mutating the original object.
- Convert recognized GraphQL user errors into `RemoteAccessCreateError` instances.

It does not open a remote session, subscribe to NATS or another notification transport, render an approval prompt, or decide policy. Those concerns belong to the surrounding remote-access workflow.

## Architecture Overview

The service sits between device-facing application code and the tenant GraphQL API. Relay owns transport and generated operation types; this module owns the boundary mapping and domain error behavior.

```mermaid
flowchart LR
    DeviceWorkflow["Device Approval Workflow"] --> Service["RemoteAccessApprovalApiService"]
    Service --> Contract["IRemoteAccessApprovalService"]
    Service --> Mapper["Wire Validation And Mapping"]
    Service --> Relay["Relay Environment"]
    Relay --> GraphQL["Tenant GraphQL API"]
    Notifications["Technician Notification Subject"] --> Parser["Decision Event Parser"]
    Parser --> Merge["Immutable Decision Merge"]
    Merge --> DeviceWorkflow
    Contract --> DomainTypes["Remote Access Domain Types"]
    Mapper --> DomainTypes
```

### Boundary Responsibilities

| Boundary | Responsibility |
| --- | --- |
| Device approval workflow | Supplies device and ticket context, schedules refreshes, and presents state to users. |
| `RemoteAccessApprovalApiService` | Executes operations and exposes the domain service contract. |
| Wire validation helpers | Validate enum-like values and normalize nullable or timestamp fields. |
| Relay | Executes GraphQL operations against the app’s authenticated tenant environment. |
| Tenant GraphQL API | Creates, resolves, and revokes remote-access requests. |
| Notification consumer | Delivers decision events to the workflow; it is not started by this service. |

## GraphQL Operations

The module defines one inline fragment, one query, and two mutations. The fragment is deliberately read by a service with `readInlineData`, rather than by a component.

### Request Fragment

The `remoteAccessApprovalApiService_request` fragment reads the complete request model needed by the service:

- `requestId` and `deviceId` identify the request and machine.
- `technicianId` identifies the requesting technician when supplied.
- `status`, `mode`, and `decisionSource` describe the approval outcome.
- `reason`, `ticketId`, and `ticketNumber` provide workflow context.
- `recordingEnabled` describes the session recording configuration.
- `createdAt`, `deliveredAt`, `expiresAt`, and `resolvedAt` provide server timestamps.

### Create Mutation

The `createRemoteAccessRequest` mutation accepts a `CreateRemoteAccessRequestInput`. The service maps the application session kind to the wire value `DESKTOP`, converts absent optional strings to `null`, and sends the device and optional ticket identifiers.

A successful response may represent either a newly created request or the technician’s existing live request. Both are returned as the same normalized `RemoteAccessRequest`. A response with user errors or no request becomes a `RemoteAccessCreateError`.

### Request Query

The `remoteAccessRequest` query accepts a request ID and reads the same inline fragment. It uses Relay’s `network-only` fetch policy so a poll or refresh observes the server’s current state rather than a potentially stale Relay cache entry.

If the API returns no request, the service throws `Remote access request not found`.

### Revoke Mutation

The `revokeRemoteAccessRequest` mutation accepts only the request ID. User errors are inspected after the mutation completes. The special `REMOTE_ACCESS_REQUEST_SETTLED` code is ignored because revoking an already resolved request has no further work to perform. Other errors are blocking and are surfaced to the caller.

## Service Contract

The service implements the following three operations:

| Method | Input | Result | Failure behavior |
| --- | --- | --- | --- |
| `create` | `CreateRemoteAccessRequestInput` | `Promise<RemoteAccessRequest>` | Throws `RemoteAccessCreateError` for domain user errors or a missing request. |
| `get` | Request ID | `Promise<RemoteAccessRequest>` | Throws when the API returns no request or when the response is malformed. |
| `revoke` | Request ID | `Promise<void>` | Ignores the settled-request code; throws for other API errors. |

The exported `remoteAccessApprovalApiService` is a single `RemoteAccessApprovalApiService` instance. This keeps the service easy to inject or call imperatively without introducing React state or lifecycle concerns.

## Request Mapping

`fromWireRemoteAccessRequest` is the main wire-to-domain adapter. It enforces the required request ID and status, then produces the application representation.

```mermaid
flowchart TD
    WireRequest["GraphQL Request Fragment"] --> Required["Validate requestId And status"]
    Required --> EnumValues["Validate mode And decisionSource"]
    EnumValues --> Timestamps["Normalize timestamps And nulls"]
    Timestamps --> SessionKind["Set application sessionKind to desktop"]
    SessionKind --> DomainRequest["RemoteAccessRequest"]
    Required -->|"Invalid"| Malformed["Throw malformed request error"]
```

### Normalization Rules

- The wire session kind is `DESKTOP`; the application model always receives the lower-case `desktop` session kind.
- `status` must be one of `PENDING`, `DELIVERED`, `APPROVED`, `DENIED`, `TIMED_OUT`, `REVOKED`, `CANCELLED`, or `EXPIRED`.
- `mode` is validated against `APPROVAL_REQUIRED`, `NOTIFY_ONLY`, `SILENT_ACCESS`, and `DENY_ACCESS`.
- A non-null `decisionSource` is validated against `USER`, `POLICY`, `FALLBACK`, `TECHNICIAN`, and `TIMEOUT`; a null source remains null.
- Optional reason, ticket identifiers, and technician information are retained when present.
- `recordingEnabled` is true only when the wire value is exactly `true`.
- Timestamps are normalized through shared timestamp helpers. Missing required timestamp values receive a current ISO timestamp fallback; nullable delivery and resolution timestamps remain nullable.
- Invalid required fields cause an exception instead of producing a partially trusted domain object.

The timestamp fallback is a defensive read-model behavior. Server timestamps remain authoritative for normal responses, and consumers should use them for expiry and countdown calculations.

## Decision Event Processing

The notification path is intentionally separate from the GraphQL request path. `parseRemoteAccessDecisionEvent` accepts an unknown payload and returns either a validated `RemoteAccessDecisionEvent` or `null`.

```mermaid
flowchart TD
    Payload["Unknown Notification Payload"] --> ObjectCheck{"Object With Expected Type?"}
    ObjectCheck -->|"No"| Ignore["Return null"]
    ObjectCheck -->|"Yes"| TypeCheck{"type is REMOTE_ACCESS_DECISION?"}
    TypeCheck -->|"No"| Ignore
    TypeCheck -->|"Yes"| FieldCheck["Validate requestId, status, mode, source, and timestamps"]
    FieldCheck -->|"Invalid required fields"| Ignore
    FieldCheck -->|"Valid"| Event["RemoteAccessDecisionEvent"]
    Event --> Apply["applyRemoteAccessDecisionEvent"]
    Current["Current RemoteAccessRequest"] --> Apply
    Apply --> Updated["New Request Read Model"]
```

Accepted event statuses are `DELIVERED`, `APPROVED`, `DENIED`, `TIMED_OUT`, and `REVOKED`. The parser ignores unrelated messages, malformed payloads, missing request IDs, and unknown event statuses.

`applyRemoteAccessDecisionEvent` returns a new object with:

- the event status;
- the event decision source;
- the event mode when present, otherwise the request’s existing mode;
- the event delivery timestamp when present, otherwise the existing timestamp; and
- the event resolution timestamp when present, otherwise the existing timestamp.

This merge is immutable and does not overwrite unrelated request fields such as the device, reason, ticket, technician, or recording configuration.

## Create, Refresh, and Revoke Flows

### Create Flow

```mermaid
sequenceDiagram
    participant Workflow as Device Approval Workflow
    participant Service as Approval API Service
    participant Relay as Relay Environment
    participant API as Tenant GraphQL API
    Workflow->>Service: create(input)
    Service->>Relay: commit createRemoteAccessRequest
    Relay->>API: GraphQL mutation with DESKTOP input
    API-->>Relay: request and userErrors
    Relay-->>Service: mutation payload
    alt request created or reattached
        Service->>Service: read inline request and normalize fields
        Service-->>Workflow: RemoteAccessRequest
    else domain refusal or missing request
        Service->>Service: map first user error
        Service-->>Workflow: RemoteAccessCreateError
    end
```

The server enforces the one-live-request-per-device rule. A page reload or repeated create call can therefore return the technician’s own live request instead of prompting the end user a second time.

### Refresh Flow

```mermaid
sequenceDiagram
    participant Poller as Approval Poller
    participant Service as Approval API Service
    participant Relay as Relay Environment
    participant API as Tenant GraphQL API
    Poller->>Service: get(requestId)
    Service->>Relay: fetch request, network-only
    Relay->>API: remoteAccessRequest(requestId)
    API-->>Relay: request or null
    Relay-->>Service: query result
    alt request exists
        Service->>Service: read inline request and validate
        Service-->>Poller: Current RemoteAccessRequest
    else request missing
        Service-->>Poller: Error: request not found
    end
```

The service does not implement the polling loop. A caller controls the interval and decides when to stop polling, usually after a terminal status or a notification event.

### Revoke Flow

```mermaid
flowchart TD
    Start["Caller requests revoke"] --> Mutation["Commit revokeRemoteAccessRequest"]
    Mutation --> Errors["Inspect userErrors"]
    Errors --> Settled{"Only REMOTE_ACCESS_REQUEST_SETTLED?"}
    Settled -->|"Yes"| Success["Resolve successfully"]
    Settled -->|"No"| Blocking{"Any blocking error?"}
    Blocking -->|"No"| Success
    Blocking -->|"Yes"| Throw["Throw first blocking message"]
```

## Error Semantics

Creation errors are domain-level errors returned by the API. Recognized codes are:

| Code | Meaning |
| --- | --- |
| `DEVICE_HAS_LIVE_REQUEST` | Another live request already exists for the device. |
| `DEVICE_HAS_ACTIVE_SESSION` | The device already has an active remote session. |
| `DEVICE_UNREACHABLE` | The request cannot be delivered to the device. |
| `REMOTE_ACCESS_DISABLED` | Remote access is disabled for the relevant scope. |
| `UNKNOWN` | The API returned an unrecognized code or no usable first error. |

Only the first user error is used to construct `RemoteAccessCreateError`; its message is preserved when available, with `Remote access request failed` as the fallback.

For reads, absence is distinct from malformed data: a missing object produces `Remote access request not found`, while a present object with a missing request ID or invalid status produces `Malformed remote access request from the server`.

For revocation, `REMOTE_ACCESS_REQUEST_SETTLED` is intentionally non-blocking. This gives callers idempotent cleanup semantics when a decision or timeout wins the race with a technician cancellation.

## Dependencies and Integration Points

The service depends on the following local contracts and infrastructure:

- **Relay**: `fetchQuery`, `graphql`, the configured Relay environment, and `commitMutationPromise` provide authenticated GraphQL execution.
- **Generated Relay types**: generated request, query, create-mutation, and revoke-mutation types constrain operation payloads.
- **Remote-access domain types**: request inputs, request states, policy modes, decision sources, decision events, and the create error class define the application-facing contract.
- **Wire helpers**: `oneOf`, `text`, `timestamp`, `nullableTimestamp`, and `RawWire` validate and normalize external values.
- **Approval service interface**: `IRemoteAccessApprovalService` defines the imperative create, get, and revoke surface.
- **Notification consumer**: the surrounding approval hook or workflow supplies notification payloads to the parser and applies parsed events.

The service does not directly depend on a device component, a React hook, or a transport subscription. This separation permits request operations and event mapping to be tested without rendering UI.

## Operational Considerations

### Authentication and Environment

All GraphQL operations use the application’s configured Relay environment and therefore share the authenticated `/api/graphql` tenant gateway used by other application queries. The service does not create a second client or issue raw network requests.

### Server-Authoritative Time

Request timestamps are server values. Consumers should calculate expiry from `createdAt` and `expiresAt`, not from a device clock. The mapper’s fallback timestamps protect the read model from an incomplete payload but should not be interpreted as evidence that the request actually began or expired at the local time.

### Event and Query Ordering

A decision event and a network refresh can arrive in either order. The event merge is suitable for applying a validated notification to the current object; a subsequent `get` should replace the object with the complete server read model. Consumers should also correlate events by `requestId` so an event for another request cannot update the active prompt.

### Terminal States

The API can report terminal request states including `APPROVED`, `DENIED`, `TIMED_OUT`, `REVOKED`, `CANCELLED`, and `EXPIRED`. Event payloads cover the subset emitted as decisions. The service preserves all recognized query states even when the event stream does not carry every state.

## Testing Guidance

Tests for this module should focus on the boundary behavior rather than Relay internals:

1. Map every accepted request status, mode, and decision source.
2. Reject missing request IDs and unknown required statuses.
3. Verify null and invalid optional decision values are handled as documented.
4. Verify timestamp normalization and nullable delivery or resolution fields.
5. Parse valid decision events and ignore unrelated or malformed payloads.
6. Confirm event merging preserves request fields and does not mutate the original object.
7. Verify create maps optional empty strings to GraphQL `null` and maps the session kind to `DESKTOP`.
8. Verify recognized and unknown create error codes.
9. Verify a missing query result throws the not-found error.
10. Verify settled revocation errors resolve while other revocation errors reject.

## Summary

Remote Access Approval Api Service Types is the typed integration boundary for technician-initiated remote-access approval. It combines a small Relay GraphQL surface with strict wire validation, normalized read models, immutable decision-event handling, and explicit idempotent revocation behavior. The surrounding workflow remains responsible for polling, notification subscription, user-interface state, and the eventual remote-session lifecycle.

# Remote Access Types

The Remote Access Types module defines the shared TypeScript contracts for controlled remote desktop access in OpenFrame. It models approval requests, policy resolution, technician notifications, remote-session lifecycle state, live viewers, and the error conditions returned when a session cannot be requested.

The module is a type and presentation-contract layer. It does not open a MeshCentral connection, publish NATS messages, persist policy, or call an API. Those responsibilities belong to the device services and UI flows that consume these shapes. The source is `apps/web/src/app/(app)/devices/types/remote-access.ts`.

## Purpose and Scope

Remote Access Types provides a common vocabulary for the following boundaries:

- **Approval API:** request creation, request status, policy resolution, and create failures.
- **Notification transport:** transient decision and session lifecycle events delivered to the technician.
- **Remote desktop relay:** the request and protocol prefix used to associate a MeshCentral relay with an approved request.
- **Policy UI:** selectable access modes, customer-default behavior, display labels, descriptions, and effective policy scopes.
- **Session UI:** active and ended state, termination reasons, recording state, chat dialog provisioning, and live viewers.

The approval flow applies to remote desktop sessions only. Remote shell and file manager access remain outside this approval contract and retain their legacy behavior.

## Architectural Position

The module sits between device-facing UI, remote-access services, and backend or transport contracts. The services create and consume these values, while components use the policy metadata and lifecycle records to render controls and status.

```mermaid
flowchart LR
    DeviceUi["Device and Remote Desktop UI"] -->|"creates and renders"| RemoteTypes["Remote Access Types"]
    ApprovalService["Approval API Service"] -->|"request and policy models"| RemoteTypes
    SessionService["Remote Session Services"] -->|"session models"| RemoteTypes
    NotificationTransport["Technician Notification Transport"] -->|"decision and lifecycle events"| RemoteTypes
    MeshRelay["MeshCentral Desktop Relay"] -->|"request and protocol identity"| RemoteTypes
    RemoteTypes -->|"typed contracts"| Backend["Backend Approval and Session APIs"]
```

## Contract Families

The source file groups its contracts into four related families:

| Family | Main contracts | Responsibility |
| --- | --- | --- |
| Request and approval | `RemoteAccessRequest`, `CreateRemoteAccessRequestInput`, `RemoteAccessDecisionEvent` | Describe a request from creation through settlement. |
| Relay identity | `buildRemoteAccessRelayIdPrefix` | Builds the request and protocol prefix used to gate a desktop relay. |
| Policy | `RemoteAccessMode`, policy interfaces, choices, and metadata | Represents access rules and their effective scope. |
| Session lifecycle | `RemoteSession`, `RemoteSessionEvent`, `RemoteSessionEnd`, viewer types | Represents the session after approval and until termination. |

## Approval Request Lifecycle

A remote access request begins when a technician asks to open a desktop session. The server resolves the applicable policy and may either keep the request pending for end-user approval or settle it immediately for an automatic mode.

```mermaid
stateDiagram-v2
    [*] --> PENDING
    PENDING --> DELIVERED: device acknowledges prompt
    PENDING --> APPROVED: automatic policy or user approval
    PENDING --> DENIED: user or policy denial
    PENDING --> TIMED_OUT: approval window ends
    PENDING --> REVOKED: technician cancels
    DELIVERED --> APPROVED: user approves
    DELIVERED --> DENIED: user denies
    DELIVERED --> TIMED_OUT: approval window ends
    DELIVERED --> REVOKED: technician cancels
    APPROVED --> [*]
    DENIED --> [*]
    TIMED_OUT --> [*]
    REVOKED --> [*]
```

`CANCELLED` and `EXPIRED` are accepted terminal statuses for compatibility with older JetStream-era aliases. The technician API does not emit them, but consumers should treat them as terminal if they arrive on the wire.

### Request Model

`RemoteAccessRequest` is the read model returned by approval operations. Its key fields are:

- `requestId`: a plain 26-character ULID and the first token of the MeshCentral relay identity.
- `deviceId`: the OpenFrame machine identifier used by device pages and backend resolution.
- `sessionKind`: currently only `'desktop'`.
- `status`: the request lifecycle status.
- `reason`: optional user-facing context explaining why access is being requested.
- `ticketId` and `ticketNumber`: optional ticket context. The create input accepts `ticketId`; the backend resolves the display number.
- `mode`: the policy mode resolved when the request was created.
- `decisionSource`: the actor or mechanism that settled the request.
- `technicianId`: the technician associated with the request.
- `recordingEnabled`: whether tenant recording configuration applies to the session.
- `createdAt`, `expiresAt`, `deliveredAt`, and `resolvedAt`: server-clock ISO timestamps.

The timestamps are server-generated because device clocks may be skewed. Countdown and expiry displays should use these values rather than local device time.

### Create Input

`CreateRemoteAccessRequestInput` intentionally contains only the information needed to start a request:

```typescript
interface CreateRemoteAccessRequestInput {
  deviceId: string;
  sessionKind: 'desktop';
  reason?: string;
  ticketId?: string;
}
```

The input does not accept a policy mode. Policy is resolved by the backend from tenant, organization, and device configuration.

### Decision Source

`RemoteAccessDecisionSource` identifies who or what settled a request:

- `USER`: the end user made the decision.
- `POLICY`: the configured access policy settled the request.
- `FALLBACK`: a configured backend fallback settled it.
- `TECHNICIAN`: the technician revoked or otherwise settled the request.
- `TIMEOUT`: the approval window elapsed.

`decisionSource` is nullable while a request remains open.

## Create Failure Semantics

`RemoteAccessCreateError` extends `Error` and carries a structured `code` plus an optional HTTP `status`. Consumers can distinguish retryable and user-actionable failures without parsing an error message.

| Error code | Meaning | Recommended client behavior |
| --- | --- | --- |
| `DEVICE_HAS_LIVE_REQUEST` | Another technician already has an open request for the device. | Do not create another request; refresh the device or request status. |
| `DEVICE_HAS_ACTIVE_SESSION` | Another technician already has an active session. | Do not create another session; show the device as busy. |
| `DEVICE_UNREACHABLE` | The request could not be published to the device, normally a 503. | The request is deleted and retrying is safe after connectivity recovers. |
| `REMOTE_ACCESS_DISABLED` | The backend feature switch is disabled, normally a 404. | Hide or disable the approval flow for this environment. |
| `UNKNOWN` | Any unclassified failure. | Surface a generic failure and retain diagnostic context. |

Only one technician can have a live request or active remote session for a device at a time. The conflict response deliberately does not expose another request or session identifier.

## Technician Decision Events

`RemoteAccessDecisionEvent` is a flat, transient event sent to `user.<technicianUserId>.notification`. It has no notification identifier, so the normal notifications drawer ignores it. The remote-access flow consumes it directly.

The event is emitted for attended requests when:

1. The device acknowledges the prompt, producing `DELIVERED`.
2. The user or another mechanism settles the request, producing a terminal decision.

Instant modes settle inside the create response and do not require the same attended-request event sequence. A status GET poll every two seconds remains the fallback when an event is missed.

```mermaid
sequenceDiagram
    participant Technician as Technician UI
    participant Api as Approval API Service
    participant Device as User Device
    participant Notify as Technician Notification
    Technician->>Api: Create desktop access request
    Api->>Device: Publish approval prompt
    Device-->>Notify: REMOTE_ACCESS_DECISION DELIVERED
    Device->>Device: User approves or denies
    Device-->>Notify: REMOTE_ACCESS_DECISION terminal status
    Notify-->>Technician: Update request state
    Api-->>Technician: Status GET fallback every 2 seconds
```

## Relay Identity

`buildRemoteAccessRelayIdPrefix(requestId, protocol)` returns `${requestId}.${protocol}`. The complete MeshCentral relay identifier is documented by the source as:

```text
<requestId>.<p>.<nonce>
```

The gateway compares the first token with the approval grant. The protocol number identifies the Mesh protocol, with `2` representing desktop access. The nonce ensures that every tunnel remains unique, including reconnects or re-pairing after a stalled connection.

The function only builds the stable prefix. It does not generate the nonce or validate the request identifier.

## Access Policy Model

### Modes

`REMOTE_ACCESS_MODES` defines the complete set of access modes:

| Mode | Display label | Behavior |
| --- | --- | --- |
| `APPROVAL_REQUIRED` | Approval Required | The user approves each session before it starts. |
| `NOTIFY_ONLY` | Notify Only | No approval prompt. The user sees the session block, can chat, and can end the session. |
| `SILENT_ACCESS` | Silent Access | No prompt, indicator, or chat. The user cannot end the session. |
| `DENY_ACCESS` | Deny Access | Remote Control is blocked. Remote shell and file manager are unaffected. |

`REMOTE_ACCESS_MODE_META` is the presentation metadata source for labels and descriptions. UI code should use it instead of duplicating mode copy.

The mode applies to remote desktop access as a whole. There is no separate mode per session kind because the current product decision does not split policy between desktop, shell, and file manager.

### Policy Precedence

Policy is resolved from the most specific configured scope. A device override takes precedence over an organization override, which takes precedence over the tenant default. `DEFAULTS` indicates that no saved value exists at any scope.

```mermaid
flowchart TD
    DeviceOverride["Device Override"] -->|"if present"| EffectiveMode["Effective Remote Access Mode"]
    DeviceOverride -->|"otherwise"| OrganizationOverride["Organization Override"]
    OrganizationOverride -->|"if present"| EffectiveMode
    OrganizationOverride -->|"otherwise"| TenantDefault["Tenant Default"]
    TenantDefault -->|"if present"| EffectiveMode
    TenantDefault -->|"otherwise"| BuiltInDefaults["Built-In Defaults"]
    BuiltInDefaults --> EffectiveMode
```

The policy interfaces expose both configuration and resolution:

- `TenantRemoteAccessPolicy` contains the tenant-wide `mode`.
- `OrganizationRemoteAccessPolicy.mode` is nullable when the organization inherits the tenant setting; `effectiveMode` is always populated.
- `DeviceRemoteAccessPolicy.mode` is nullable when the device inherits; `effectiveMode` is always populated and `effectiveScope` explains the winning scope.

Approval timeout, delivery timeout, and no-client or no-answer fallback behavior are fixed backend constants. They are not tenant policy fields and are not surfaced by these types.

### Device Choices

`CUSTOMER_DEFAULT` represents the device-level choice to follow its customer. `REMOTE_ACCESS_CHOICES` places that choice first, followed by the four explicit modes.

`remoteAccessChoiceLabel` and `remoteAccessChoiceDescription` centralize select-option copy:

- An explicit mode uses its metadata label and description.
- `CUSTOMER_DEFAULT` is labeled `Customer Default` until the customer mode is known.
- When the customer mode is known, its label becomes `Customer Default (<mode label>)`.
- The customer-default description is `Follows the customer's setting`.

## Remote Session Lifecycle

Once a request reaches `APPROVED`, the backend creates a `RemoteSession`. This is a separate record from the request and becomes the technician's handle for ending the session.

```mermaid
flowchart TD
    RequestApproved["Request Approved"] --> SessionCreated["Remote Session Created"]
    SessionCreated --> Active["ACTIVE Session"]
    Active --> Ended["ENDED Session"]
    Active -->|"technician leaves"| AdminEnd["admin"]
    Active -->|"user ends access"| ClientEnd["client"]
    Active -->|"session cap passes"| TimeoutEnd["timeout"]
    Active -->|"desktop connection lost"| ConnectionEnd["connection_lost"]
    Active -->|"desktop never connects"| NeverConnected["never_connected"]
    Active -->|"relay violates approval"| PolicyEnd["policy"]
    AdminEnd --> Ended
    ClientEnd --> Ended
    TimeoutEnd --> Ended
    ConnectionEnd --> Ended
    NeverConnected --> Ended
    PolicyEnd --> Ended
```

### Session Record

`RemoteSession` includes:

- `sessionId`: a plain 26-character ULID.
- `requestId` and optional `deviceId` or `technicianId`: identifiers connecting the session to its origin.
- `sessionKind` and optional `mode`: the approved access context.
- `status`: `ACTIVE` or `ENDED`.
- `startedAt` and nullable `endedAt`: lifecycle timestamps.
- `endReason`: the normalized reason for termination.
- `reason`, `ticketId`, and `ticketNumber`: optional context inherited from the request.
- `recordingEnabled`: whether recording was requested by policy.
- `recordingSuppressed`: currently `storage_full` when recording could not run because tenant storage was exhausted.
- `dialogId`: the session chat dialog identifier, or `null` until the backend provisions it.
- `viewers`: the users currently watching the session.

A connection loss does not provide a rejoin path. The technician must open a new session. `never_connected` represents a desktop that failed to connect within the reconnect grace period.

### End State and Viewer Models

`RemoteSessionEnd` is a compact end-state projection containing `endReason` and `endedAt`. Both fields are nullable because a page may receive an incomplete or still-active projection.

`RemoteSessionViewerEntry` represents one user watching a live session. There is one entry per user even if that user has multiple tabs. The profile `name` and `avatarUrl` may be null.

### Session Events

`RemoteSessionEvent` is another flat, transient event on `user.<technicianUserId>.notification`. Its event type is either `REMOTE_SESSION_STARTED` or `REMOTE_SESSION_ENDED`.

The event carries the session identifier and chat dialog identifier. Start events may include `requestId`, `startedAt`, and `recordingEnabled`. End events include the normalized `endReason` and may include `endedAt`.

```mermaid
sequenceDiagram
    participant Api as Session API
    participant Notify as Technician Notification
    participant Ui as Remote Desktop UI
    Api-->>Notify: REMOTE_SESSION_STARTED
    Notify-->>Ui: Open active session state
    Ui->>Api: End session or observe termination
    Api-->>Notify: REMOTE_SESSION_ENDED
    Notify-->>Ui: Render end reason and timestamp
```

## Data Invariants and Consumer Guidance

- Treat `requestId` and `sessionId` as opaque identifiers. The relay prefix is the only supported string construction involving a request identifier.
- Use `status` and `endReason` together. A session with `status: 'ENDED'` may have a nullable reason when the source did not provide one.
- Do not assume `dialogId` exists when a session starts; it may remain null until provisioning completes.
- Do not infer policy scope from a nullable `mode` alone. Use `effectiveMode` and, for device policy, `effectiveScope`.
- Do not use a remote-session event as a durable notification. Events are transient and the approval service provides a status GET fallback.
- Normalize only at the boundary where needed. Session end reasons are lower-case on the NATS wire, while GraphQL may provide upper-case enum values that the consumer folds into this type.
- Preserve optional timestamps as null when the backend explicitly sends null; absence and null both represent an unavailable value in different response shapes.
- Keep remote desktop approval semantics separate from remote shell and file manager semantics.

## Module Summary

Remote Access Types is the contract center for remote desktop admission and session tracking. Its request types describe approval state, its policy types describe how access is resolved, its event types connect transient backend notifications to technician UI, and its session types carry the active or ended remote-session state. Keeping these definitions centralized ensures that API services, device views, policy controls, and notification handlers agree on the same lifecycle and access semantics.

# Remote Session Api Service Types

The Remote Session Api Service Types module defines the technician-side API boundary for remote desktop sessions. It combines Relay GraphQL operations, wire-format validation, lifecycle-event parsing, session-state folding, and unload-safe termination into one service.

The module is implemented in `apps/web/src/app/(app)/devices/services/remote-session-api-service.ts` in the [OpenFrame OSS Frontend repository](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/services/remote-session-api-service.ts).

## Purpose and Scope

The Remote Session Api Service Types module is responsible for:

- Finding the current technician's active session for a device.
- Fetching a session by its session identifier.
- Converting GraphQL session data into the application's `RemoteSession` read model.
- Parsing `REMOTE_SESSION_STARTED` and `REMOTE_SESSION_ENDED` notification payloads.
- Folding lifecycle events into an existing or initially unknown session.
- Ending the technician's session through a GraphQL mutation.
- Re-sending the end mutation with a keepalive request when the document is unloading.

The module does not own the complete remote-session lifecycle. Session start and end notifications arrive through the technician notification subject, while admission to a live screen is handled by the remote-session watch service. This service provides the GraphQL lookup and end operations used alongside those flows.

## Architectural Position

The service sits between application features and two transport mechanisms:

1. Relay GraphQL for session lookup and termination.
2. Notification-subject payloads for lifecycle updates.

It normalizes both sources into the shared remote-access domain types. Viewer data is normalized through the watch service's `currentViewers` helper so lookup results and watch-related state use the same representation.

```mermaid
flowchart LR
    App["Remote Session Features"] --> Service["Remote Session Api Service"]
    Service --> Relay["Relay GraphQL Environment"]
    Service --> Events["Notification Subject Payloads"]
    Relay --> GraphQL["Remote Session API"]
    Events --> Parser["Lifecycle Event Parser"]
    GraphQL --> Mapper["Wire Session Mapper"]
    Parser --> Fold["Lifecycle Event Folder"]
    Mapper --> Model["RemoteSession Read Model"]
    Fold --> Model
    Watch["Remote Session Watch Service"] --> Viewers["Current Viewer Normalization"]
    Viewers --> Model
```

## Core Components

### Remote Session Api Service

`RemoteSessionApiService` is the public service class. A module-level `remoteSessionApiService` instance is exported for application use.

| Method | Input | Result | Behavior |
| --- | --- | --- | --- |
| `active` | `deviceId: string` | `Promise<RemoteSession \| null>` | Performs a network-only lookup for the caller's active session on a device. |
| `get` | `sessionId: string` | `Promise<RemoteSession>` | Performs a network-only lookup and throws when the session is absent. |
| `end` | `sessionId: string` | `Promise<void>` | Ends the technician's session and ignores the idempotent already-ended error. |
| `endOnUnload` | `sessionId: string` | `void` | Sends the end mutation through a keepalive request without waiting for a response. |

### Wire Session Mapper

`fromWireRemoteSession` converts the Relay fragment shape into the shared `RemoteSession` model. It is deliberately strict about the two fields needed to identify a usable session:

- `sessionId` must be present.
- `status` must be either `ACTIVE` or `ENDED`.

A missing identifier or unknown status causes the mapper to throw `Malformed remote session from the server`. Other values are normalized conservatively rather than trusted blindly.

### Lifecycle Event Parser

`parseRemoteSessionEvent` accepts an unknown notification payload and returns either a normalized `RemoteSessionEvent` or `null`. It rejects:

- Null and non-object payloads.
- Event types other than `REMOTE_SESSION_STARTED` and `REMOTE_SESSION_ENDED`.
- Events without a textual `sessionId`.

This makes the parser safe to apply to a shared notification stream that may contain unrelated event types.

### Lifecycle Event Folder

`applyRemoteSessionEvent` merges a lifecycle event into an optional session. It supports the race in which a notification arrives before the session query completes:

- A `STARTED` event with no known session creates an active desktop session.
- A `STARTED` event preserves existing session data and fills in `dialogId` only when it is not already known.
- An `ENDED` event settles the known session.
- An `ENDED` event with no known session creates the minimum record needed to represent an ended session.

## Relay Operations

The service declares one inline fragment, two queries, and one mutation.

### Inline Session Fragment

The `remoteSessionApiService_session` fragment reads the complete session shape needed by every operation:

- Identity: `sessionId`, `requestId`, `deviceId`, and `technicianId`.
- Session state: `mode`, `status`, `startedAt`, `endedAt`, and `endReason`.
- Context: `reason`, `ticketId`, `ticketNumber`, and `dialogId`.
- Recording: `recordingEnabled` and `recordingSuppressed`.
- Viewers: viewer identity, display name, avatar URL, and `leftAt`.

The fragment uses Relay's `@inline` directive because the reader is a service rather than a rendered component. `readSession` consumes the inline fragment with `readInlineData`.

### Active Session Query

`remoteSessionApiServiceActiveQuery` calls `activeRemoteSession(deviceId: String!)`. The service uses `fetchQuery` with `fetchPolicy: 'network-only'`, ensuring that an active-session check reflects the server rather than a potentially stale Relay cache.

The method returns `null` when the response has no active session. The API contract also treats another technician's active session as unavailable to this caller, which is represented by the same `null` result.

### Session Lookup Query

`remoteSessionApiServiceSessionQuery` calls `remoteSession(sessionId: String!)`, also with a network-only policy. A missing response is converted into the application error `Remote session not found`; present data is passed through the same mapper used by `active`.

### End Mutation

`remoteSessionApiServiceEndMutation` calls `endRemoteSession(sessionId: String!)` and requests the resulting session plus structured `userErrors`.

The service treats `REMOTE_SESSION_ENDED` as an idempotent outcome. That error means the requested end state has already been reached, so `end` resolves successfully. Any other user error is blocking and becomes an exception using the server message, with `Could not end the remote session` as a fallback.

## Data Normalization

The mapper bridges differences between GraphQL wire values, notification values, and application values.

| Wire field or condition | Application representation |
| --- | --- |
| `status` equal to `ACTIVE` or `ENDED` | `RemoteSessionStatus` with the same value |
| Unknown status | Throws a malformed-session error |
| GraphQL `mode` in `REMOTE_ACCESS_MODES` | `RemoteAccessMode` |
| Unknown mode | `undefined` through the `oneOf` conversion |
| `startedAt` timestamp | ISO timestamp, or the current time if conversion fails |
| Absent `endedAt` | `null` |
| Upper-case or lower-case end reason | Lower-case `RemoteSessionEndReason`, when recognized |
| `recordingSuppressed === 'STORAGE_FULL'` | `'storage_full'` |
| Any other recording suppression value | `null` |
| Missing optional context fields | `undefined` or `null` according to the read-model contract |
| Viewer list | Current viewers from the watch-service normalization helper |

The end-reason allowlist is `admin`, `client`, `timeout`, `connection_lost`, `never_connected`, and `policy`. Unknown reasons are omitted rather than exposed as unsupported domain values.

The mapper also sets `sessionKind` to `desktop` for every session represented by this service. This is an intentional domain guarantee of the service, not a value inferred from the GraphQL response.

## Lifecycle Data Flow

```mermaid
flowchart TD
    Start["Notification Payload"] --> Parse["parseRemoteSessionEvent"]
    Parse --> Valid{{"Recognized Event With Session ID?"}}
    Valid -->|"No"| Ignore["Return null"]
    Valid -->|"Yes"| Event["RemoteSessionEvent"]
    Event --> Existing["Known RemoteSession Or Null"]
    Existing --> Fold["applyRemoteSessionEvent"]
    Fold --> Started{{"Event Is STARTED?"}}
    Started -->|"Yes"| Active["Create Or Preserve ACTIVE Session"]
    Started -->|"No"| Ended["Set Status To ENDED"]
    Active --> ReadModel["RemoteSession Read Model"]
    Ended --> ReadModel
```

### Started Event Behavior

When the event is `REMOTE_SESSION_STARTED` and no session is known, the folder creates a minimal object with:

- The event's `sessionId` and optional `requestId`.
- `sessionKind: 'desktop'`.
- `status: 'ACTIVE'`.
- The event timestamp, or the current time when it is absent.
- Recording and dialog information from the event.
- An empty viewer list.

When a session already exists, the folder preserves the existing record and only uses the event's `dialogId` if the existing record does not have one.

### Ended Event Behavior

An end event changes the folded record to `ENDED`, copies the normalized `endReason`, and uses the event's `endedAt` when available. If the event lacks an end timestamp, the resulting `endedAt` is `null`.

If the start event or lookup was missed, the folder still produces an ended session from the event. This prevents a late lifecycle event from leaving the UI in an apparently active state.

## Request and Error Flow

```mermaid
sequenceDiagram
    participant Feature as Remote Session Feature
    participant Service as Remote Session Api Service
    participant Relay as Relay Environment
    participant Api as Remote Session API
    Feature->>Service: active(deviceId)
    Service->>Relay: fetchQuery network-only
    Relay->>Api: activeRemoteSession(deviceId)
    Api-->>Relay: Wire Session or null
    Relay-->>Service: Query Result
    Service->>Service: readInlineData and fromWireRemoteSession
    Service-->>Feature: RemoteSession or null
    Feature->>Service: end(sessionId)
    Service->>Relay: commitMutationPromise
    Relay->>Api: endRemoteSession(sessionId)
    Api-->>Relay: Session and userErrors
    Relay-->>Service: Mutation Payload
    Service-->>Feature: Resolve or throw blocking error
```

## Unload-Safe Termination

`endOnUnload` uses `getRequest(endMutation).params` together with `sendGraphqlKeepalive`. It intentionally does not return a promise because the document is being discarded and there is no reliable opportunity to consume a response.

This method is a best-effort transport path for the same mutation used by `end`. It does not perform response validation or surface user errors. Callers should use `end` during normal interaction when they need confirmation or error handling, and reserve `endOnUnload` for teardown and navigation-away behavior.

## Integration Boundaries

### Relay

The service obtains its environment from `getRelayEnvironment`, uses `fetchQuery` for network reads, and uses `commitMutationPromise` for the end mutation. Generated Relay operation types provide compile-time typing for query and mutation results.

### Remote Access Domain Types

The normalized output is based on the shared remote-access types, especially `RemoteSession`, `RemoteSessionEvent`, `RemoteAccessMode`, `RemoteSessionEndReason`, and `RemoteSessionStatus`. The service is therefore a transport adapter rather than a second domain model.

### Remote Session Watch Service

The watch service owns admission or renewal for viewing a remote screen and exposes viewer normalization used by this service. A successful lookup from this module can describe current viewers, while watch admission itself is a separate operation.

### Notification Consumer

The module exports the parser and folder functions so a notification consumer can validate lifecycle messages and update local session state without coupling that consumer to Relay query details.

## Operational Invariants

- All session reads are network-only.
- A session must have a non-empty identifier and a recognized status to enter the read model.
- Only two lifecycle event types are accepted.
- Lifecycle events without a session identifier are ignored.
- Ending an already-ended session is successful and idempotent.
- Unknown end reasons are represented as `null`.
- Unknown recording-suppression values never appear as `storage_full`.
- A missing `STARTED` event does not prevent an `ENDED` event from settling state.
- The service represents remote sessions as desktop sessions.

## Testing and Maintenance Considerations

Changes to this module should preserve the separation between transport parsing and state folding. In particular, tests should cover:

- Valid and malformed wire sessions.
- Unknown status, mode, end reason, and recording-suppression values.
- Active-session absence and missing session lookup responses.
- Blocking versus idempotent end-mutation errors.
- Started and ended events with optional fields omitted.
- An ended event arriving before a session lookup or started event.
- Existing dialog identifiers not being overwritten by a later started event.
- Keepalive termination being issued without waiting for a result.

The primary source of truth for operation names and field selection is the service implementation linked above; generated Relay artifacts should be regenerated when the GraphQL fragment or operation definitions change.

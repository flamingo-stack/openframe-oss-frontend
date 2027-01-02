# Remote Session Watch Api Service Types

The Remote Session Watch Api Service Types module defines the client-side contract for admitting a technician to a running remote session in view-only mode. It combines a Relay GraphQL mutation with normalized viewer data and explicit error types so callers can establish or renew a watch connection safely.

The implementation is in [`remote-session-watch-api-service.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/devices/services/remote-session-watch-api-service.ts).

## Purpose and Scope

The Remote Session Watch Api Service Types module is responsible for:

- Requesting or renewing permission to watch a running remote session.
- Returning the request identifier and device node required by the watch socket.
- Normalizing the session's current viewers into one entry per active user.
- Translating notification-subject payloads into viewer updates or a session-ended event.
- Mapping server error codes into errors that callers can handle intentionally.

It does not open the watch socket, render the remote screen, manage viewer notifications, or control the remote session. It supplies the admission and event-parsing contract used by those higher-level consumers.

## Architectural Position

The module sits between the web device experience and the OpenFrame SaaS GraphQL API. Relay performs the mutation transport, while local wire helpers defensively parse loosely typed notification payloads.

```mermaid
flowchart LR
    Caller["Remote session viewer"] --> Service["RemoteSessionWatchApiService"]
    Service --> Relay["Relay mutation client"]
    Relay --> GraphQL["OpenFrame SaaS GraphQL API"]
    GraphQL --> Relay
    Relay --> Service
    Service --> Grant["WatchGrant"]
    Notifications["Caller notification subject"] --> Parser["parseWatchEvent"]
    Parser --> Normalizer["currentViewers"]
    Normalizer --> ViewerState["Normalized viewer state"]
```

### Responsibilities by Boundary

| Boundary | Responsibility |
| --- | --- |
| `RemoteSessionWatchApiService` | Sends the watch mutation, validates the response, and maps failures. |
| Relay `commitMutationPromise` | Executes the generated GraphQL mutation and resolves its payload. |
| `watchRemoteSession` | Admits the caller and returns the socket dial information and current viewers. |
| `currentViewers` | Filters, deduplicates, and projects raw viewer records. |
| `parseWatchEvent` | Rejects unrelated or incomplete notifications and converts relevant events into typed changes. |
| Watch socket consumer | Uses the returned `requestId` and `nodeId` to establish the actual viewing connection. |

## Core Types and Constants

### `WatchGrant`

`WatchGrant` is the successful admission result:

| Field | Type | Meaning |
| --- | --- | --- |
| `requestId` | `string` | Request or relay identifier used by the watch connection. |
| `nodeId` | `string` | Device node to which the watch socket should dial. |
| `viewers` | `WatchViewer[]` | Current active viewers after normalization. |

`WatchViewer` is an alias of `RemoteSessionViewerEntry`, imported from the remote-access type definitions. The service exposes viewer identity, display name, and avatar URL, while entries that have already left are removed from the active list.

### `WatchEvent`

`WatchEvent` is the normalized result of parsing a notification payload:

```typescript
type WatchEvent =
  | { kind: 'viewers'; viewers: WatchViewer[] }
  | { kind: 'ended' };
```

A `viewers` event replaces the current viewer list with a normalized snapshot. An `ended` event tells the consumer that the watched session is no longer available. Unrelated sessions, unsupported event types, malformed payloads, and viewer events without a complete viewer list return `null`.

### Error Types

| Error | Trigger | Recommended caller behavior |
| --- | --- | --- |
| `WatchEndedError` | The server reports `REMOTE_SESSION_ENDED`, or the successful payload has status `ENDED`. | Stop renewal and close the watch UI or socket. |
| `WatchDisabledError` | The server reports `REMOTE_ACCESS_DISABLED` or `REMOTE_SESSION_WATCH_DISABLED`. | Treat watching as unavailable and surface the feature or tenant state. The original server `code` is retained. |
| `SessionNotFoundError` | The server reports `REMOTE_SESSION_NOT_FOUND`. | Treat the session identifier as invalid or no longer available. |
| `Error` | An unknown user error or a malformed success payload. | Log or surface an unexpected integration failure; do not dial with incomplete connection data. |

The `WatchDisabledError` constructor preserves both the server code and message. If the server message is empty, it uses `Watching remote sessions is not available`.

### Event Type Constants

`WATCH_EVENT_TYPES` defines the notification values consumed by `parseWatchEvent`:

- `REMOTE_SESSION_VIEWER_JOINED`
- `REMOTE_SESSION_VIEWER_LEFT`
- `REMOTE_SESSION_ENDED`

The object is declared `as const`, so consumers receive literal string types rather than a general string type.

## GraphQL Contract

The module declares the Relay mutation `remoteSessionWatchApiServiceWatchMutation`:

```graphql
mutation remoteSessionWatchApiServiceWatchMutation($sessionId: String!) {
  watchRemoteSession(sessionId: $sessionId) {
    requestId
    nodeId
    session {
      status
      viewers {
        userId
        name
        avatarUrl
        leftAt
      }
    }
    userErrors {
      code
      message
    }
  }
}
```

The mutation accepts a required `sessionId`. The response contains:

- `requestId` and `nodeId` for the socket dial.
- Optional session status and viewer records.
- A list of user errors, from which the service handles the first refusal.

The service deliberately checks both a user-error code and the returned session status. This covers servers that report an ended session as a refusal and servers that return an ended session in an otherwise successful payload.

## Admission and Renewal Flow

The same `watch` method is used for initial admission and renewal. The surrounding watch implementation is expected to call it immediately before dialing and periodically while viewing, as described by the service documentation.

```mermaid
sequenceDiagram
    participant Consumer as Watch consumer
    participant Service as RemoteSessionWatchApiService
    participant Relay as Relay mutation client
    participant API as OpenFrame SaaS GraphQL API
    Consumer->>Service: watch(sessionId)
    Service->>Relay: commit watchRemoteSession mutation
    Relay->>API: sessionId
    API-->>Relay: requestId, nodeId, session, userErrors
    Relay-->>Service: mutation payload
    alt User error is session ended
        Service-->>Consumer: throw WatchEndedError
    else User error is not found
        Service-->>Consumer: throw SessionNotFoundError
    else User error disables watching
        Service-->>Consumer: throw WatchDisabledError
    else Payload is valid
        Service-->>Consumer: return WatchGrant
    end
```

### Success Conditions

A call succeeds only when:

1. The mutation resolves without an error that rejects the promise.
2. The first user error is absent.
3. The session status is not `ENDED`.
4. Both `requestId` and `nodeId` are present and truthy.

The returned viewer list is always normalized through `currentViewers`, including when the API omits the session or viewer list. A missing viewer list therefore becomes an empty array, while missing socket identifiers are treated as a malformed server response.

## Viewer Normalization

`currentViewers` accepts `readonly unknown[]` because notification and API wire data are not trusted to already match the application type. It applies the following rules in order:

1. Ignore null, primitive, and otherwise non-object entries.
2. Read `userId`, `name`, and `avatarUrl` through the wire text helper.
3. Ignore entries without a non-empty `userId`.
4. Ignore entries with a `leftAt` value, because those users are no longer active.
5. Keep only the first entry for each `userId`.
6. Convert absent or non-text display fields to `null` through the text helper.

The result is a stable active-viewer list with no duplicate users. The function does not sort entries, infer identity, or preserve `leftAt` in the output.

```mermaid
flowchart TD
    Input["Raw viewer list"] --> Entry["Inspect next entry"]
    Entry --> ObjectCheck{"Object with userId?"}
    ObjectCheck -->|"No"| Skip["Skip entry"]
    ObjectCheck -->|"Yes"| LeftCheck{"Already left?"}
    LeftCheck -->|"Yes"| Skip
    LeftCheck -->|"No"| DuplicateCheck{"User already seen?"}
    DuplicateCheck -->|"Yes"| Skip
    DuplicateCheck -->|"No"| Add["Add normalized viewer"]
    Add --> More{"More entries?"}
    Skip --> More
    More -->|"Yes"| Entry
    More -->|"No"| Output["Active unique viewers"]
```

## Notification Event Parsing

`parseWatchEvent(payload, sessionId)` converts a notification-subject payload into a change for one watched session.

The parser first requires an object payload and an exact `sessionId` match. It then handles the event type:

- `REMOTE_SESSION_ENDED` produces `{ kind: 'ended' }` without requiring a viewer list.
- `REMOTE_SESSION_VIEWER_JOINED` and `REMOTE_SESSION_VIEWER_LEFT` require an array-valued `viewers` field and produce a normalized `{ kind: 'viewers', viewers }` event.
- Any other type returns `null`.

This design prevents a shared notification subject from changing the state of the wrong session and avoids applying partial viewer events that cannot replace the current snapshot safely.

```mermaid
flowchart TD
    Payload["Notification payload"] --> Shape{"Object payload?"}
    Shape -->|"No"| Ignore["Return null"]
    Shape -->|"Yes"| SessionMatch{"sessionId matches?"}
    SessionMatch -->|"No"| Ignore
    SessionMatch -->|"Yes"| EventType{"Recognized event type?"}
    EventType -->|"Ended"| Ended["Return ended event"]
    EventType -->|"Joined or left"| ViewersArray{"viewers is an array?"}
    EventType -->|"Other"| Ignore
    ViewersArray -->|"No"| Ignore
    ViewersArray -->|"Yes"| Normalize["Normalize with currentViewers"]
    Normalize --> ViewerEvent["Return viewers event"]
```

## Operational Lifecycle

A typical consumer lifecycle is:

1. Call `watch(sessionId)` before opening the viewing socket.
2. Use `requestId` and `nodeId` from the `WatchGrant` to construct the socket dial requested by the remote-session transport.
3. Initialize local viewer state from `WatchGrant.viewers`.
4. Subscribe to the caller's notification subject and pass payloads for the same session to `parseWatchEvent`.
5. Replace viewer state when a `viewers` event is returned.
6. Stop viewing when an `ended` event or `WatchEndedError` is received.
7. Renew admission by calling `watch(sessionId)` again before subsequent dials and during the active watch period.
8. Handle `WatchDisabledError` and `SessionNotFoundError` as terminal for the current watch attempt.

```mermaid
stateDiagram-v2
    [*] --> Unadmitted
    Unadmitted --> Watching: watch succeeds
    Unadmitted --> Ended: WatchEndedError
    Unadmitted --> Disabled: WatchDisabledError
    Unadmitted --> Missing: SessionNotFoundError
    Watching --> Watching: renew succeeds
    Watching --> Watching: viewer event updates state
    Watching --> Ended: ended event or WatchEndedError
    Watching --> Disabled: WatchDisabledError
    Watching --> Missing: SessionNotFoundError
    Watching --> Unadmitted: unexpected or malformed failure
    Ended --> [*]
    Disabled --> [*]
    Missing --> [*]
```

## Failure Handling and Invariants

The module enforces several useful invariants for downstream code:

- No `WatchGrant` is returned without both socket-routing identifiers.
- A session reported as ended cannot be treated as watchable.
- A disabled feature is distinguishable from an ended or missing session.
- Viewer state contains only active users with non-empty identifiers.
- Duplicate viewer records do not leak into application state.
- Notifications for other sessions are ignored.
- Notifications without a complete viewer snapshot are ignored.
- Unknown server error codes remain errors rather than being silently classified as a known state.

Callers should avoid retrying indefinitely on `WatchEndedError`, `SessionNotFoundError`, or `WatchDisabledError`. Renewal retries are appropriate only for transient transport failures whose semantics are not represented by these domain errors.

## Dependencies and Integration Points

The source file directly integrates with the following verified code contracts:

| Dependency | Role |
| --- | --- |
| `react-relay` | Provides the `graphql` tagged mutation definition. |
| `@/lib/relay/commit-mutation` | Provides `commitMutationPromise`, which executes the Relay mutation. |
| `../types/remote-access` | Provides `RemoteSessionViewerEntry`, the viewer shape aliased as `WatchViewer`. |
| `./remote-access-wire` | Provides `RawWire` and `text` for defensive wire-field access. |
| `./session-recordings-service` | Provides `SessionNotFoundError`, reused for an unknown session identifier. |
| `@/__generated__/remoteSessionWatchApiServiceWatchMutation.graphql` | Provides the generated TypeScript mutation result type. |

The module is part of the remote-session service family represented in the supplied module tree. Its output is complementary to remote access session types: those types describe the session domain, while this module describes the short-lived admission and notification interpretation needed to watch an active session.

## Testing Considerations

Tests for this module should cover both the transport-facing service and the pure parsing helpers.

### Service Cases

- Successful mutation returns the expected `requestId`, `nodeId`, and normalized viewers.
- Missing `session` or `viewers` returns an empty viewer list when identifiers are valid.
- `REMOTE_SESSION_ENDED` throws `WatchEndedError`.
- `REMOTE_SESSION_NOT_FOUND` throws `SessionNotFoundError`.
- Both disabled codes throw `WatchDisabledError` and preserve the code.
- Unknown user errors preserve the server message when present.
- An ended session status throws even without a user error.
- Missing `requestId` or `nodeId` throws the malformed-answer error.

### Pure Function Cases

- `currentViewers` ignores invalid entries, missing identifiers, left users, and duplicate identifiers.
- Missing `name` and `avatarUrl` become `null`.
- `parseWatchEvent` ignores malformed payloads, mismatched session identifiers, unknown event types, and viewer events without an array.
- Joined and left events both return the normalized current viewer snapshot.
- Ended events return an ended event without requiring `viewers`.

## Summary

Remote Session Watch Api Service Types provides the narrow boundary required to view an active remote session safely. `RemoteSessionWatchApiService.watch` admits or renews a viewer through GraphQL, `WatchGrant` carries the socket dial information, and the normalization and parsing helpers keep viewer state consistent even when API or notification wire data is incomplete. Explicit domain errors let the surrounding remote-session experience distinguish normal lifecycle completion, unavailable features, missing sessions, and unexpected integration failures.

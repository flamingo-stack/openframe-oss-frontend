# Session Health

The Session Health module is the client-side circuit breaker for tenant-gateway authentication. It remembers whether the current session is healthy, temporarily paused because authentication could not be re-established, or permanently gone because the tenant gateway reported that the workspace was deleted.

By centralizing this state, the application can stop background pollers from repeatedly sending requests that are known to fail while still allowing user-driven requests to attempt recovery when appropriate. It also prevents a deleted tenant from being polled indefinitely.

Source: [apps/web/src/lib/session-health.ts](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/session-health.ts)

## Purpose and Scope

The module answers one focused question: **what does the tenant-gateway response history currently say about this session?** It does not authenticate requests, refresh tokens, or interpret every HTTP response. Instead, the authentication and request layers report selected gateway outcomes to this module.

The module is responsible for:

- Holding session health in a Zustand store.
- Distinguishing a temporary authentication interruption from a rejected credential and a deleted tenant.
- Remembering the token epoch at which a pause was recorded.
- Clearing a transient pause when connectivity or credentials recover.
- Treating an HTML `410 Gone` gateway response as a deleted tenant.
- Resetting state when a bearer-authenticated user signs out and later signs in.
- Providing a local `SessionGoneError` for requests that must not be retried after tenant deletion.

The module is not responsible for:

- Refreshing access tokens.
- Deciding whether a non-gateway `401` is a session failure.
- Treating a hub lookup `410` as tenant deletion.
- Treating a tenant-service JSON `410` as tenant deletion.
- Automatically retrying requests.

## State Model

The store has three externally visible health states:

| State | Meaning | Recovery behavior |
| --- | --- | --- |
| `healthy` | Nothing is known to be wrong with the session. | Requests and background polling may proceed normally. |
| `paused` | Authentication could not currently be re-established. | Background polling should stop, while user-driven requests may still be sent. The pause reason determines how it ends. |
| `gone` | The tenant gateway returned the deleted-tenant response. | Terminal until `resetSessionHealth()` is called, normally during sign-out or tenant change. |

A paused state carries one of two reasons:

- `transient`: token refresh failed, for example because the connection dropped or the authentication server returned a server error. The token may still be usable. A later token rotation or a tenant-gateway `2xx` response clears this pause.
- `rejected`: a `401` remained after a successful refresh. This indicates that the gateway rejected the newly issued credential. A token rotation does not clear this pause; only an explicit successful re-validation probe should do so.

The `pausedAtEpoch` value records the token epoch when the pause was created. It allows the module to distinguish a credential rotation that occurred after a transient failure from the credential state that existed when the pause began.

## Architecture Overview

```mermaid
flowchart LR
    Gateway["Tenant Gateway"] -->|"HTTP response"| RequestLayer["Request and Authentication Layer"]
    RequestLayer -->|"noteGatewayResponse"| Health["Session Health Store"]
    TokenStore["Token Store"] -->|"epoch and token changes"| Health
    Health -->|"health queries"| Pollers["Background Pollers"]
    Health -->|"health queries"| UI["Application UI"]
    Health -->|"local terminal error"| RequestLayer
```

The request layer is the source of gateway observations. The token store supplies token mode, token presence, token epochs, and token-change notifications. Consumers such as pollers and UI shells read the health store through selectors or helper functions.

## Core Data Structures

### Session Health State

The Zustand state is defined by `SessionHealthState`:

```typescript
interface SessionHealthState {
  health: 'healthy' | 'paused' | 'gone';
  pauseReason: 'transient' | 'rejected' | null;
  pausedAtEpoch: number;
}
```

The initial state is:

```typescript
const INITIAL_STATE = {
  health: 'healthy',
  pauseReason: null,
  pausedAtEpoch: 0,
};
```

`pauseReason` is meaningful only while `health` is `paused`. The `pausedAtEpoch` value remains available in the state object but is used specifically when checking whether a transient pause predates a token rotation.

### Deleted Tenant Error

`SessionGoneError` is an `Error` subclass with the stable name `SessionGoneError` and the message `This workspace has been deleted.` It represents a request that was answered locally because the tenant is already known to be gone. Such a request must not be retried.

### Protocol Constants

The module exports the following protocol values:

| Export | Value | Use |
| --- | --- | --- |
| `SESSION_GONE_STATUS` | `410` | Identifies HTTP Gone. |
| `SESSION_GONE_MESSAGE` | `This workspace has been deleted.` | User-facing error text for local failures. |
| `SessionHealth` | `healthy`, `paused`, or `gone` | Health-state type. |
| `PauseReason` | `transient` or `rejected` | Pause-cause type. |

## State Transitions

```mermaid
flowchart TD
    Healthy["Healthy"] -->|"markSessionPaused(transient)"| Transient["Paused: transient"]
    Healthy -->|"markSessionPaused(rejected)"| Rejected["Paused: rejected"]
    Transient -->|"gateway 2xx"| Healthy
    Transient -->|"token epoch changes"| Healthy
    Rejected -->|"successful re-validation probe"| Healthy
    Healthy -->|"HTML gateway 410"| Gone["Gone"]
    Transient -->|"HTML gateway 410"| Gone
    Rejected -->|"HTML gateway 410"| Gone
    Gone -->|"resetSessionHealth"| Healthy
```

The transition rules intentionally make `gone` dominant over `paused`. Once the tenant is known to be deleted, a later authentication event cannot make the current tenant valid again. The state must be reset as part of the session lifecycle before another tenant or sign-in is used.

## Public API

### `useSessionHealthStore`

The Zustand store is created with the name `session-health-store` for developer tooling. Its state can be consumed directly by React code that needs subscriptions, or through the helper functions below when a synchronous read or state transition is sufficient.

### `getSessionHealth()`

Returns the current `SessionHealth` value. It is a synchronous read and does not subscribe the caller to changes.

### `isSessionGone()`

Returns `true` only when the store is in the `gone` state. It is intended for fast guards before attempting work that cannot succeed after tenant deletion.

### `isPausedFor(reason)`

Returns `true` when the store is paused for the supplied `PauseReason`. A healthy or gone session returns `false`, even if a stale reason value were present.

### `markSessionPaused(reason)`

Records a pause and captures the current token epoch in `pausedAtEpoch`.

The function is deliberately monotonic within a session:

- It does nothing if the session is already `gone`.
- A `transient` pause does not replace an existing `rejected` pause.
- A `rejected` pause upgrades a `transient` pause.
- The resulting Zustand action is named `markPaused`.

This ordering protects the rejected-token case from being weakened by a later transient authentication failure.

### `markSessionHealthy()`

Changes `paused` to `healthy` and clears `pauseReason`. It does nothing for an already healthy or gone session. A gone tenant therefore cannot be revived accidentally by a successful response or token event.

The resulting Zustand action is named `markHealthy`.

### `noteGatewayResponse(response)`

Records what a tenant-gateway response says about the session and returns a boolean indicating whether it identified a deleted tenant.

The function accepts only the response properties it needs:

```typescript
type GatewayResponse = Pick<Response, 'ok' | 'status' | 'headers'>;
```

Its behavior is:

1. If the response is an HTML `410`, mark the session as `gone` and return `true`.
2. Otherwise, if the response is successful and the session is paused for `transient`, mark it healthy.
3. Ignore all other responses and return `false`.

A `401` is intentionally not judged here. The caller is expected to resolve authentication through the refresh flow first and then decide whether the failure represents a transient pause or a rejected credential.

### `clearPauseIfTokenRotated()`

Clears only a `transient` pause when the current token epoch differs from `pausedAtEpoch`. It does not clear a `rejected` pause. This distinction prevents a rejected token from causing a cycle in which each restarted poll rotates credentials, receives another `401`, and restarts again.

### `resetSessionHealth()`

Restores the complete `INITIAL_STATE` and emits the Zustand action `reset`. This is the only normal exit from `gone`.

The operation is intended for session boundaries such as sign-out or tenant changes, not for ordinary request recovery.

## Gateway Response Classification

The module uses both status and content type for the deleted-tenant decision:

```mermaid
flowchart TD
    Response["Tenant-gateway response"] --> Status{"Status is 410?"}
    Status -->|"No"| Success{"Response is ok?"}
    Status -->|"Yes"| Content{"Content type includes text/html?"}
    Content -->|"Yes"| Deleted["Mark session gone"]
    Content -->|"No"| Caller["Leave classification to caller"]
    Success -->|"Yes and transient pause"| Recover["Mark session healthy"]
    Success -->|"Otherwise"| Ignore["No health transition"]
```

This content-type check protects other parts of the product that can legitimately return `410`. In particular:

- An HTML `410` from the tenant gateway means that the workspace has been deleted.
- A JSON `410` from a tenant service, such as a missing recording, belongs to the calling feature and does not change session health.
- A `410` from a hub lookup means that the tenant is not configured and does not change session health.
- A `401` from the authentication host says nothing by itself about the tenant session.

## Sign-Out and Sign-In Lifecycle

Bearer authentication can sign out without a full page reload. To prevent the old session state from leaking into the next session, the module subscribes to token-store changes.

```mermaid
sequenceDiagram
    participant Shell as Application Shell
    participant Tokens as Token Store
    participant Health as Session Health Store
    participant Gateway as Tenant Gateway
    Shell->>Tokens: Clear bearer tokens
    Tokens->>Health: Token change notification
    Health->>Health: Set signedOut marker
    Shell->>Tokens: Install tokens for next sign-in
    Tokens->>Health: Token change notification
    Health->>Health: resetSessionHealth
    Shell->>Gateway: Begin requests for new session
```

The subscription follows these rules:

1. In bearer mode, clearing all tokens sets an internal `signedOut` marker.
2. When tokens later return while that marker is set, the module resets session health and clears the marker.
3. If the event is not a sign-in boundary, the module checks whether a transient pause can be cleared by token rotation.
4. A first token hydration on cold start is not treated as a sign-in boundary because no prior bearer sign-out was observed.
5. Cookie-mode sign-in normally returns through the authentication host and reloads the application, so this in-memory reset path is primarily needed for bearer mode.

The marker is intentionally internal. It distinguishes a real sign-out followed by sign-in from native token hydration during startup.

## Operational Flow

```mermaid
flowchart LR
    Poller["Background Poller"] --> Guard["Read session health"]
    Guard -->|"Healthy"| Request["Send gateway request"]
    Guard -->|"Paused"| Stop["Stop background request"]
    Guard -->|"Gone"| Local["Fail locally with SessionGoneError"]
    Request --> Response["Receive gateway response"]
    Response --> Observe["noteGatewayResponse"]
    Observe --> Store["Update session health"]
    User["User-driven request"] --> Request
```

A paused session is not equivalent to a signed-out session. Background work should respect the pause to avoid noisy, repeated failures, but user-driven work remains allowed to provide an opportunity for recovery. A gone session is different: the gateway cannot make the deleted tenant valid again, so requests can fail locally without network traffic.

## Invariants and Design Rationale

### `gone` Is Terminal Within a Session

`markSessionGone()` checks for the existing gone state before writing. No healthy response, token rotation, or pause operation can override it. Only `resetSessionHealth()` clears it.

### Rejected Pauses Require Explicit Re-Validation

A successful token rotation does not prove that the gateway accepts the new token. Therefore, `clearPauseIfTokenRotated()` handles transient pauses only. A rejected pause must be cleared by a successful validation probe that has actually demonstrated gateway acceptance.

### Gateway Context Is Required

The module must receive observations from tenant-gateway responses rather than arbitrary HTTP responses. This prevents unrelated authentication and resource errors from changing the session-wide health state.

### Response Body Shape Matters for `410`

Status code alone is insufficient because tenant services can use `410` for resource-specific conditions. The gateway's deleted-tenant response is identified as HTML, while JSON `410` responses remain the responsibility of their callers.

### State Changes Are Idempotent Where Possible

Healthy and gone states do not transition unnecessarily, repeated pause calls cannot downgrade a stronger rejected pause, and repeated resets converge on the same initial state. These properties make the module safe to call from multiple request and token-management paths.

## Integration Guidance

When integrating a request path with Session Health:

1. Confirm that the response came from the tenant gateway.
2. Pass the minimal response shape to `noteGatewayResponse()`.
3. Treat a `true` return as a terminal deleted-tenant result and avoid retrying.
4. Let the token-refresh flow classify authentication failures before calling `markSessionPaused()`.
5. Use `markSessionPaused('rejected')` only after a refresh has succeeded but the gateway still returns `401`.
6. Use `markSessionPaused('transient')` for refresh failures that may recover without proving the token invalid.
7. Allow only a successful re-validation probe to clear a rejected pause.
8. Call `resetSessionHealth()` at the session boundary when bearer state is cleared and a new session begins.

## Testing Considerations

Tests for this module should cover the transition matrix rather than only individual helpers:

| Scenario | Expected result |
| --- | --- |
| Initial store creation | `healthy`, no pause reason, epoch `0`. |
| Transient pause | State becomes `paused` with reason `transient` and the current epoch. |
| Rejected pause after transient pause | State becomes `paused` with reason `rejected`. |
| Transient pause after rejected pause | State remains rejected. |
| Any pause after `gone` | State remains gone. |
| HTML `410` gateway response | Returns `true` and marks the session gone. |
| JSON `410` response | Returns `false` and does not mark the session gone. |
| Gateway `2xx` during transient pause | Returns `false` and restores health. |
| Gateway `2xx` during rejected pause | Does not clear the pause through `noteGatewayResponse()`. |
| Token rotation during transient pause | Restores health. |
| Token rotation during rejected pause | Leaves the pause unchanged. |
| Reset after gone | Restores the complete initial state. |
| Bearer token clear followed by token return | Resets the previous session state. |
| Initial token hydration without prior clear | Does not reset or classify the event as sign-in. |
| Local gone error | Uses name `SessionGoneError` and the deleted-workspace message. |

## Summary

Session Health is a small, stateful coordination layer between tenant-gateway responses, token lifecycle events, background polling, and application UI. Its most important safety properties are the separation of transient and rejected pauses, the terminal treatment of deleted tenants, and the requirement that only gateway-specific evidence can alter session health. Together these rules reduce needless polling, avoid retry loops, and keep a deleted workspace from contaminating a later sign-in session.

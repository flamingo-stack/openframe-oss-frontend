# Session Health

The Session Health module is a client-side circuit breaker for tenant-gateway authentication. It remembers whether the current session is healthy, temporarily paused, or gone because the tenant was deleted.

Source: [`apps/web/src/lib/session-health.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/session-health.ts)

## State Model

| State | Meaning |
| --- | --- |
| `healthy` | No session-level gateway refusal is known. |
| `paused` | Authentication could not be re-established; background polling should stop while user-driven requests may continue. |
| `gone` | The tenant gateway returned an HTML `410 Gone`; terminal until session reset. |

A paused state has `transient` or `rejected` as its reason. Transient means refresh failed and a later token epoch or gateway `2xx` may recover it. Rejected means a `401` survived a successful refresh; only successful re-validation clears it. `pausedAtEpoch` records the token epoch at which the pause began.

```mermaid
stateDiagram-v2
    [*] --> Healthy
    Healthy --> Paused: authentication failure
    Paused --> Healthy: transient recovery
    Healthy --> Gone: HTML gateway 410
    Paused --> Gone: HTML gateway 410
    Gone --> Healthy: resetSessionHealth
```

## Public Contract

- `useSessionHealthStore` is the Zustand store, named `session-health-store` in devtools.
- `getSessionHealth()` returns the current state synchronously.
- `isSessionGone()` and `isPausedFor(reason)` provide focused guards.
- `markSessionPaused(reason)` records a pause and epoch. A rejected pause upgrades a transient pause, while a transient pause never weakens a rejected one.
- `markSessionHealthy()` clears only `paused`; it never revives `gone`.
- `resetSessionHealth()` restores the initial healthy state and is the only normal exit from `gone`.
- `SessionGoneError` represents a request that must fail locally and never retry.

## Gateway Classification

`noteGatewayResponse` accepts only `ok`, `status`, and `headers`. An HTML response with status `410` marks the session gone and returns `true`. A successful response clears a transient pause. Other responses, including `401`, are left to the authentication caller.

The content-type check is essential: a JSON `410` from a tenant service or a `410` from a hub lookup is not evidence that the tenant was deleted.

```mermaid
flowchart TD
    Response["Tenant Gateway Response"] --> GoneStatus{"HTML 410?"}
    GoneStatus -->|"Yes"| Gone["Mark Gone"]
    GoneStatus -->|"No"| Success{"Successful and Transient Pause?"}
    Success -->|"Yes"| Healthy["Mark Healthy"]
    Success -->|"No"| Ignore["Leave State Unchanged"]
```

## Token Lifecycle

`clearPauseIfTokenRotated` compares the current token epoch with `pausedAtEpoch` and clears transient pauses only. It deliberately does not clear rejected pauses, because rotation alone does not prove gateway acceptance.

The module subscribes to token changes. In bearer mode, clearing tokens marks a sign-out; when tokens return, the previous health state is reset for the new sign-in. Initial native token hydration is not mistaken for sign-in. Cookie-mode sign-in normally reloads through the auth host.

## Request Behavior

```mermaid
flowchart LR
    Poller["Background Poller"] --> Check["Read Health"]
    Check -->|"Healthy"| Request["Send Gateway Request"]
    Check -->|"Paused"| Stop["Stop Background Polling"]
    Check -->|"Gone"| Local["Throw SessionGoneError"]
    User["User Request"] --> Request
    Request --> Observe["noteGatewayResponse"]
    Observe --> Store["Update Store"]
```

Only tenant-gateway observations should be reported. Do not classify auth-host errors, hub lookups, or resource-specific JSON `410` responses here.

## Invariants And Tests

`gone` dominates every later transition until reset. Rejected pauses cannot be downgraded. A transient pause recovers only through a later token epoch or successful gateway response. Tests should cover all state transitions, HTML versus JSON `410`, token rotation for both pause reasons, sign-out/sign-in reset, and local non-retry behavior.

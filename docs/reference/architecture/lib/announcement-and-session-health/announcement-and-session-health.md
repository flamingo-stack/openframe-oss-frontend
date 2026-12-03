# Announcement And Session Health

The Announcement And Session Health module contains three small, client-side state and persistence utilities that protect the application shell from avoidable visual shifts and repeated requests. It coordinates announcement seeding before first paint, remembers whether the tenant session is usable, and exposes a signal when GraphQL responses indicate that a trial has expired.

The module is implemented in three library files:

- [Announcement Cache](announcement-cache/announcement-cache.md) stores the most recent hub announcement answer and emits a pre-paint seed script.
- [Session Health](session-health/session-health.md) models healthy, paused, and deleted-tenant sessions and prevents unsafe background retries.
- [Subscription Lock Signal](subscription-lock-signal/subscription-lock-signal.md) converts the trial-expired GraphQL classification into a reactive Zustand signal.

## Architecture Overview

The three parts have separate responsibilities but share a common goal: turn infrastructure or server responses into stable local state that the rest of the application can consume synchronously.

```mermaid
flowchart LR
    Hub["Announcement Hub Answer"] --> Cache["Announcement Cache"]
    Cache --> Seed["Pre-Paint HTML Seed"]
    Seed --> Bar["Announcement Bar Layout"]
    Gateway["Tenant Gateway Response"] --> Health["Session Health Store"]
    Tokens["Token Store Events"] --> Health
    Health --> Requests["Request and Polling Behavior"]
    GraphQL["GraphQL Errors"] --> Lock["Subscription Lock Signal"]
    Lock --> UI["Subscription Lock UI"]
```

## Responsibilities

### Announcement Seeding

The announcement path persists the latest answer from the hub in browser storage. A fresh positive answer can reserve announcement-bar space before the React application mounts, preventing a layout jump. A fresh `null` answer is also meaningful: it prevents an old announcement from being treated as active after the hub has answered that no announcement exists.

The cache is versioned with `v: 1`, scoped by the announcement surface, and limited by a seven-day time-to-live. Reads and writes tolerate malformed JSON, blocked storage, private browsing behavior, and other storage failures by treating them as a cache miss.

### Session Health

The session path provides a single state machine for tenant-gateway reachability:

- `healthy` means no refusal is currently known.
- `paused` means authentication could not be re-established. The pause is either `transient` or `rejected`.
- `gone` means the tenant gateway returned an HTML `410 Gone` response indicating that the workspace was deleted. This state is terminal until session reset.

Only tenant-gateway responses contribute to this state. A hub lookup returning `410`, or a tenant service returning a JSON `410` for a resource, is intentionally not interpreted as a deleted tenant.

### Subscription Lock Detection

The subscription path scans GraphQL error extensions for the `SUBSCRIPTION_TRIAL_EXPIRED` classification. When present, it sets a Zustand boolean that can drive a subscription-lock experience without requiring every GraphQL caller to duplicate classification logic.

## State Relationships

```mermaid
flowchart TD
    Start["Initial State"] --> Healthy["Healthy"]
    Healthy -->|"Refresh failure or rejected authentication"| Paused["Paused"]
    Paused -->|"Gateway 2xx or transient token rotation"| Healthy
    Healthy -->|"HTML 410 from tenant gateway"| Gone["Gone"]
    Paused -->|"HTML 410 from tenant gateway"| Gone
    Gone -->|"Sign-out or tenant change"| Start
    Errors["GraphQL Error List"] --> Expired["Trial Expired Signal"]
    Expired --> Reset["Signal Reset"]
```

## Key Invariants

- Announcement data is used for first-paint seeding only while its timestamp is non-negative and less than `ANNOUNCEMENT_STORE_TTL_MS`.
- Announcement eligibility must agree with the bar's surface, excluded-path, and dismissal rules. The seed script checks both a pathname and its trailing-slash-normalized form.
- A transient session pause can be cleared by a successful gateway response or a token epoch change. A rejected pause requires successful re-validation and is not cleared merely by token rotation.
- A `gone` session cannot be overridden by a healthy response. It is cleared only by `resetSessionHealth`.
- Session health is reset across bearer-mode sign-out and the subsequent sign-in, avoiding stale state in a reused shell.
- GraphQL error inspection is classification-based and does nothing for missing, empty, or unrelated error lists.

## Runtime Data Flow

```mermaid
sequenceDiagram
    participant Shell as "Root Shell"
    participant Storage as "Browser Storage"
    participant Gateway as "Tenant Gateway"
    participant Tokens as "Token Store"
    participant GraphQL as "GraphQL Client"
    participant State as "Local Stores"

    Shell->>Storage: Read fresh announcement answer
    Storage-->>Shell: Announcement or cache miss
    Shell->>Shell: Evaluate surface, path, and dismissal
    Shell->>Shell: Reserve bar space before paint
    Gateway-->>State: Return status and content type
    State->>State: Update session health
    Tokens-->>State: Publish epoch or sign-out change
    GraphQL-->>State: Publish error classifications
    State-->>Shell: Render stable session or subscription UI
```

## Integration Guidance

Use the announcement helpers when a layout must reserve space before client hydration. Treat the returned `undefined` value as an unusable cache entry rather than as proof that the hub has no announcement. The pre-paint script is deliberately defensive and must remain safe to execute in the document head.

Use session-health helpers at tenant-gateway boundaries. Do not feed hub or resource-specific responses into `noteGatewayResponse`. Callers should continue handling ordinary `401` responses through the authentication flow; the module records only the session-level conclusions described by its state machine.

Use the subscription-lock detector at GraphQL error boundaries. It is safe to call repeatedly because the signal is idempotent until explicitly reset.

## Sub-Module Documentation

- [Announcement Cache](announcement-cache/announcement-cache.md)
- [Session Health](session-health/session-health.md)
- [Subscription Lock Signal](subscription-lock-signal/subscription-lock-signal.md)

## Operational Considerations

Browser storage is an optimization, not a source of truth. If it is unavailable, the announcement bar may appear after the server answer arrives, but the application continues to function. Likewise, session health is local knowledge for request coordination; sign-out or tenant changes must reset it so a new session does not inherit the previous tenant's state.

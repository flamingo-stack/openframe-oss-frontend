# Api Client

The Api Client module provides the web application's centralized HTTP request boundary. It builds tenant-relative or absolute URLs, applies the configured authentication mode, coordinates bootstrap gates, refreshes credentials after an eligible `401`, enforces request timeouts, parses JSON responses, and converts transport or session failures into a consistent `ApiResponse` value.

It is implemented in [`apps/web/src/lib/api-client.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/api-client.ts). The module exports the `ApiClient` class, a singleton `apiClient`, the `ApiRequestOptions` type, the `ApiResponse` type, and the `REQUEST_TIMEOUT_MS` and `AUTH_UNAVAILABLE_MESSAGE` constants.

## Purpose and Scope

Api Client is the shared request adapter for ordinary application API traffic. It is designed for short-lived request and response operations rather than streaming or large transfer workflows. Uploads and attachment downloads use raw `fetch`, while MeshCentral operations use WebSockets with their own timeout behavior.

The module has five primary responsibilities:

- Resolve relative API paths against the tenant gateway and apply the active GraphQL route.
- Support both cookie-based authentication and bearer-token authentication.
- Prevent application requests from racing session and subscription bootstrap.
- Recover from one eligible authentication failure through the shared token-refresh manager.
- Return settled, structured results for HTTP, timeout, cancellation, offline, and network failures.

## Position in the Application

Api Client sits below feature-level data access and above browser networking. Consumers can use the singleton for common methods or instantiate `ApiClient` when an isolated client is required. The client delegates policy decisions to shared runtime modules rather than owning independent queues or token state.

```mermaid
flowchart TD
    Features["Feature Data Access"] --> Client["Api Client"]
    Client --> Gates["Session and Subscription Gates"]
    Client --> Auth["Token Store and Refresh Manager"]
    Client --> Routing["Runtime Configuration and GraphQL Router"]
    Client --> Health["Session and Version Health"]
    Client --> Browser["Browser Fetch"]
    Browser --> Gateway["Tenant Gateway"]
    Browser --> External["External API"]
```

The module belongs to the `lib/api-client-core` area and is the generic client alongside specialized authentication and Fleet clients. Those specialized clients may share authentication and runtime infrastructure, but this document covers only the generic `ApiClient` implementation.

## Public API

### `ApiClient`

`ApiClient` exposes the following asynchronous methods. Each returns a `Promise<ApiResponse<T>>` and normally resolves rather than throwing for HTTP and network failures.

| Method | Purpose | Request body |
| --- | --- | --- |
| `request(path, options, isRetry)` | Full request pipeline and policy entry point | Controlled by `options` |
| `get(path, options)` | Send a `GET` request | None |
| `post(path, body, options)` | Send a `POST` request | JSON-serialized `body` |
| `put(path, body, options)` | Send a `PUT` request | JSON-serialized `body` |
| `patch(path, body, options)` | Send a `PATCH` request | JSON-serialized `body` |
| `delete(path, options)` | Send a `DELETE` request | None |
| `external(url, options)` | Send a request to an absolute or non-base URL | Controlled by `options` |
| `me()` | Bootstrap the current-user session | None |

The singleton `apiClient` is the normal application entry point. The `me()` method calls `/api/me` with `skipSessionGate: true`, because that request establishes the session answer on which the normal gate depends.

### `ApiRequestOptions`

`ApiRequestOptions` extends `RequestInit` while replacing the standard `HeadersInit` shape with a string-to-string record.

| Option | Default | Meaning |
| --- | --- | --- |
| `headers` | `{}` | Caller-provided headers merged after the module defaults and client identity headers. |
| `skipAuth` | `false` | Do not add the stored bearer token. Cookies are still included because credentials remain `include`. |
| `skipSessionGate` | `false` | Do not wait for the session-ready and subscription gates. Intended for bootstrap calls that establish those answers. |
| `timeoutMs` | `30_000` | Request ceiling in milliseconds. `0` disables the client-owned timeout. |
| Other `RequestInit` fields | Browser default | Method, body, caller signal, cache behavior, mode, and other fetch controls. |

`skipSessionGate` is deliberately narrower than a general-purpose bypass. Using it for ordinary application traffic can allow requests to run before the user or subscription state is known, and can create bootstrap deadlocks when the request itself depends on a gate answer.

### `ApiResponse<T>`

Every settled request returns an object with this shape:

| Field | Type | Meaning |
| --- | --- | --- |
| `data` | `T \| undefined` | Parsed JSON payload when the response declares a JSON content type and parsing succeeds. |
| `error` | `string \| undefined` | Extracted server error, timeout message, cancellation message, offline state, or network error. |
| `status` | `number` | HTTP status for a received response; `0` for client-side failures. |
| `ok` | `boolean` | Mirrors successful HTTP status handling, or is `false` for client-side failures and local short-circuit responses. |

For unsuccessful JSON responses, the client prefers `message`, then `error`, and finally `Request failed with status <code>`. Non-JSON response bodies are not returned as `data`.

## URL Construction and Routing

`buildUrl` handles three cases:

1. An `http://` or `https://` path is treated as an absolute URL and passed through.
2. A relative path is normalized with a leading slash and passed through `graphqlPath`.
3. If a tenant host is configured, the normalized path is prefixed with that host; otherwise, the normalized path remains browser-relative.

The URL is built once to determine gateway policy and again immediately before `fetch`. This second construction is intentional: the GraphQL router flag can change while a request waits at the bootstrap gates, so the final path must reflect the current routing decision.

```mermaid
flowchart TD
    Input["Request Path"] --> Absolute{{"Absolute URL?"}}
    Absolute -->|"Yes"| Pass["Use URL Unchanged"]
    Absolute -->|"No"| Normalize["Add Leading Slash"]
    Normalize --> GraphQL["Apply GraphQL Route"]
    GraphQL --> Tenant{{"Tenant Host Configured?"}}
    Tenant -->|"Yes"| Prefix["Prefix Tenant Host"]
    Tenant -->|"No"| Relative["Keep Relative URL"]
    Pass --> GatewayCheck["Classify Gateway or External"]
    Prefix --> GatewayCheck
    Relative --> GatewayCheck
```

A URL is considered gateway traffic when it is relative, or when its absolute origin matches the configured tenant host origin. Gateway classification controls session and upgrade health handling; it does not prevent external requests from using the same request method.

The `/tools/` proxy path is treated specially after a retried `401`. A tool proxy's `401` represents the proxied tool's response and must not mark the application session as rejected.

## Authentication and Request Headers

The client always supplies the following baseline behavior:

- `Accept: application/json`.
- `Content-Type: application/json`.
- Headers returned by `clientIdentityHeaders()`.
- Caller headers, which are merged last and therefore can override defaults.
- `credentials: include`, allowing cookie-based authentication on every request.

When bearer authentication is active, `getAuthHeaders` reads the current access token synchronously and adds `Authorization: Bearer <token>` when a token exists. `skipAuth` suppresses this bearer-header step, but it does not disable cookies because credentials are configured independently.

The token epoch is captured immediately before the request is sent. If the request later receives a `401`, the epoch lets `refreshTokens` distinguish a stale credential from a request that was sent after another part of the application already rotated the token.

## Bootstrap Gates

A normal, first-attempt request waits for two shared latches in order:

1. The session-ready latch, which represents completion of current-session bootstrap.
2. The subscription gate, which represents the answer needed to decide whether the workspace may proceed.

The `/api/me` request and the feature-flags query are the bootstrap exceptions. They must be able to establish the answers that open the latches. Retries do not wait again because the original attempt already made the gate decision and the latches are expected to be open.

```mermaid
sequenceDiagram
    participant Feature as Feature Caller
    participant Client as Api Client
    participant Session as Session Ready
    participant Subscription as Subscription Gate
    participant Gateway as Tenant Gateway

    Feature->>Client: request(path)
    Client->>Session: waitForSessionReady()
    Session-->>Client: Session answer
    Client->>Subscription: waitForSubscriptionGate()
    Subscription-->>Client: Subscription answer
    Client->>Gateway: fetch(path)
    Gateway-->>Client: HTTP response
    Client-->>Feature: ApiResponse
```

If a gateway reports an update requirement or a deleted tenant while a request is waiting, the client checks those conditions again after both gates and returns a local response without sending the now-invalid request.

## Request Lifecycle

The complete request pipeline is:

```mermaid
flowchart TD
    Start["Call request()"] --> Build["Build and classify URL"]
    Build --> LocalState["Check upgrade and session health"]
    LocalState --> Gate{{"Gate bypassed or retry?"}}
    Gate -->|"No"| WaitSession["Wait for session"]
    WaitSession --> WaitSubscription["Wait for subscription"]
    WaitSubscription --> Recheck["Recheck local terminal state"]
    Gate -->|"Yes"| Headers["Build headers and capture token epoch"]
    Recheck --> Headers
    Headers --> Timer["Install timeout and caller-signal bridge"]
    Timer --> Fetch["Send fetch with cookies"]
    Fetch --> Status["Inspect upgrade, gateway, and HTTP status"]
    Status --> AuthFailure{{"Eligible 401?"}}
    AuthFailure -->|"Yes"| Refresh["Join shared token refresh"]
    Refresh --> Outcome{{"Refresh outcome"}}
    Outcome -->|"Refreshed"| Retry["Retry once"]
    Outcome -->|"Transient"| Paused["Return auth unavailable or offline"]
    Outcome -->|"Failed"| Logout["Force logout and return 401"]
    AuthFailure -->|"No"| Parse["Parse JSON and derive error"]
    Retry --> Fetch
    Paused --> Finish["Resolve ApiResponse"]
    Logout --> Finish
    Parse --> Finish
    Finish --> Cleanup["Clear timeout"]
```

### Local Terminal Responses

The client short-circuits requests after the application has learned that continuing cannot succeed:

- A recorded upgrade requirement returns status `426` and `UPDATE_REQUIRED_MESSAGE`.
- A gateway response indicating a deleted or unavailable tenant returns status `410` and `SESSION_GONE_MESSAGE`.

These local responses prevent React Query retry policies or caller loops from repeatedly sending requests that cannot succeed until the application is updated or the tenant state changes.

### Response Handling

After `fetch` returns, the client processes upgrade and gateway health before the `401` branch. This ordering ensures that a stale bundle response cannot be mistaken for an authentication failure.

If the response has a JSON content type, the body is parsed. A JSON parse failure is logged and leaves `data` undefined; it does not convert an otherwise received response into a thrown exception. HTTP failures are represented by `ok: false` and an error message in the resolved response.

## Authentication Failure Recovery

Only a `401` that meets all of the following conditions enters refresh handling:

- Authentication was not skipped.
- The request is not already a retry.
- The current browser path is not an `/auth` page.

The shared `refreshTokens` manager provides single-flight behavior. Concurrent `401` responses join the same refresh operation instead of maintaining an Api Client-owned queue.

| Refresh result | Client behavior |
| --- | --- |
| `refreshed` | Retry the original request once with the refreshed credentials. |
| `transient` | Mark the session paused and return status `0` with `Authentication temporarily unavailable` while online, or `Offline` while offline. |
| Any other failure | Invoke unified force logout and return status `401` with a login-required message. |

A `401` received on an auth page returns a plain unauthorized response and does not start refresh or logout, preventing an authentication-page loop. A `401` from a retried gateway request marks the session as rejected, except for `/tools/` proxy URLs.

## Timeout, Cancellation, and Network Failures

The default request ceiling is `REQUEST_TIMEOUT_MS`, set to `30_000` milliseconds. The client uses an `AbortController` rather than `AbortSignal.timeout()` so it can distinguish its own timeout from a caller-driven cancellation and still bridge a caller-provided `AbortSignal`.

- A client timeout returns `{ status: 0, ok: false }` with `Request timed out after <timeout>ms`.
- A caller cancellation returns `{ status: 0, ok: false }` with `Request aborted`.
- Other exceptions return `{ status: 0, ok: false }` with the exception message or `Network error`.
- Aborted requests never trigger token refresh or logout.
- The timer is cleared in `finally`, including after errors and cancellation.

The timeout prevents a server-accepted but never-answered connection from leaving downstream loading states unresolved indefinitely. Long-running transfer paths are intentionally outside this ceiling because they do not use this client.

## Convenience Methods and Body Serialization

The method helpers delegate to `request` and set the corresponding HTTP method. `post`, `put`, and `patch` serialize a truthy body with `JSON.stringify`; a missing or falsy body produces no request body. Callers that need to preserve a falsy JSON value should use `request` directly with an explicitly serialized body.

The `external` method is a semantic convenience for absolute or non-base URLs. It uses the same request pipeline, which means callers should explicitly choose `skipAuth` when sending to an external service that must not receive the bearer header. Cookie behavior remains governed by the browser and the client’s `credentials: include` setting.

## Operational Invariants

Maintainers should preserve these invariants when changing the module:

- Do not add a second refresh queue inside Api Client; token refresh is shared across the application’s data and integration layers.
- Do not refresh or logout for an aborted request.
- Keep upgrade detection ahead of authentication recovery.
- Keep gateway-only session health handling out of external-origin responses.
- Preserve the distinction between a transient authentication-service outage and an invalid session.
- Keep `/api/me` and feature-flags bootstrap calls able to bypass the gates that they establish.
- Keep the retry bounded to one attempt.
- Preserve the second URL build immediately before `fetch` so routing changes made while waiting on gates are honored.
- Ensure any new long-running transfer path does not accidentally inherit the ordinary request timeout without an explicit design decision.

## Failure Matrix

| Situation | Returned status | `ok` | Session side effect |
| --- | ---: | --- | --- |
| Successful HTTP response | HTTP status | `true` for successful status | None |
| Ordinary HTTP error | HTTP status | `false` | None unless it is an eligible `401` |
| Required application upgrade | `426` | `false` | Upgrade state is recorded |
| Deleted or unavailable gateway session | `410` | `false` | Session-gone state is recorded |
| Transient refresh failure | `0` | `false` | Session paused |
| Refresh failure requiring logout | `401` | `false` | Unified force logout |
| Client timeout | `0` | `false` | None |
| Caller cancellation | `0` | `false` | None |
| Network or other exception | `0` | `false` | None |

## Usage Pattern

A typical caller uses the singleton and checks `ok` before consuming `data`:

```typescript
const response = await apiClient.get<Device[]>('/api/devices');

if (!response.ok) {
  throw new Error(response.error ?? 'Device request failed');
}

const devices = response.data ?? [];
```

For a request that must use an explicit timeout or caller cancellation, pass the corresponding options:

```typescript
const response = await apiClient.post<TicketResponse>(
  '/api/tickets',
  { title: 'Printer offline' },
  {
    timeoutMs: 10_000,
    signal: abortController.signal,
  },
);
```

Use `skipSessionGate` only for a request that establishes bootstrap state, such as the current-user request exposed by `me()`. Use `skipAuth` when the endpoint must not receive the stored bearer token, and use `external` for a URL outside the tenant API origin.

## Testing and Troubleshooting Guidance

When diagnosing a request:

1. Confirm whether the path is relative, tenant-hosted, or external.
2. Check whether the request is waiting on session or subscription bootstrap.
3. Distinguish status `0` from an HTTP response; status `0` indicates timeout, cancellation, offline handling, or another client-side failure.
4. For `401` responses, determine whether the request was the first attempt, whether it was on an auth page, and which refresh outcome was returned.
5. For repeated local `426` or `410` results, inspect version-check and session-health state rather than retrying the endpoint.
6. For a retried tool-proxy `401`, inspect the proxied tool response rather than treating it as evidence that the application session is invalid.

The client intentionally returns errors in the same shape expected by higher-level query and toast infrastructure. A caller should therefore avoid wrapping every unsuccessful response in a second transport abstraction unless it needs domain-specific error mapping.

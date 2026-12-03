# Api Client Core

The Api Client Core module is the web application's HTTP boundary. It centralizes tenant API requests, authentication-aware retries, bootstrap gating, response normalization, timeout handling, and Fleet-specific operations. The module is implemented in three source files:

- [`api-client.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/api-client.ts) provides the shared tenant API client.
- [`auth-api-client.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/auth-api-client.ts) provides authentication, onboarding, SSO, password-reset, and session-cookie operations.
- [`fleet-api-client.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/fleet-api-client.ts) builds Fleet MDM operations on top of the shared client.

The module publishes singleton clients for normal application use and also exports the client classes and response types for testing or specialized composition.

## Responsibilities

Api Client Core has five primary responsibilities:

1. Route requests to the tenant gateway, shared authentication host, external URLs, or Fleet tool proxy.
2. Apply cookie-based or bearer-token authentication without requiring feature code to understand the active deployment mode.
3. Coordinate session readiness, subscription readiness, token refresh, forced logout, tenant deletion, and required-version behavior.
4. Convert fetch responses and network failures into stable `{ data, error, status, ok }` results.
5. Expose typed operations for authentication flows and Fleet policies, queries, hosts, teams, labels, packs, and assignments.

## Architecture Overview

```mermaid
flowchart LR
    Feature["Feature or page"] --> Shared["ApiClient"]
    Feature --> Auth["AuthApiClient"]
    Feature --> Fleet["FleetApiClient"]
    Fleet --> Shared
    Shared --> Runtime["Runtime configuration"]
    Shared --> Gates["Session and subscription gates"]
    Shared --> Tokens["Token store and refresh manager"]
    Shared --> Gateway["Tenant gateway"]
    Auth --> AuthHost["Shared authentication host"]
    Fleet --> FleetProxy["Fleet tool proxy"]
```

The shared client is the transport foundation. AuthApiClient intentionally uses its own request helpers because authentication endpoints have different hosts, cookie semantics, redirect behavior, and pre-authentication flows. FleetApiClient delegates transport concerns to ApiClient while adding Fleet URL construction and domain operations.

## Request Lifecycle

A normal tenant request follows this sequence:

```mermaid
sequenceDiagram
    participant Caller as "Feature caller"
    participant Client as "ApiClient"
    participant Gates as "Bootstrap gates"
    participant Tokens as "Token refresh manager"
    participant Gateway as "Tenant gateway"

    Caller->>Client: Request path and options
    Client->>Client: Resolve URL and deployment mode
    Client->>Gates: Wait for session and subscription readiness
    Gates-->>Client: Gates open
    Client->>Gateway: Fetch with cookies and optional bearer token
    Gateway-->>Client: Response
    alt Response is 401
        Client->>Tokens: Refresh once or join single-flight refresh
        Tokens-->>Client: Refreshed, transient, or rejected
        Client->>Gateway: Retry at most once when refreshed
        Gateway-->>Client: Retried response
    else Response is normal
        Client->>Client: Parse JSON and normalize status
    end
    Client-->>Caller: ApiResponse
```

The request is also subject to a 30-second default timeout. A caller-provided abort signal is chained into the client's controller. Caller cancellation remains distinct from a client timeout in the returned error message, although both settle with status `0`.

## Component Groups

### Shared Tenant Transport

[Api Client](api_client.md) documents `ApiClient`, `ApiRequestOptions`, `ApiResponse`, the singleton `apiClient`, URL and header construction, bootstrap gates, timeout behavior, gateway health handling, and refresh outcomes.

### Authentication and Onboarding

[Auth Api Client](auth_api_client.md) documents `AuthApiClient`, `AuthApiResponse`, SSO state types, desktop download hand-off, public versus session-authenticated requests, redirect URLs, and logout behavior.

### Fleet Operations

[Fleet Api Client](fleet_api_client.md) documents `FleetApiClient`, Fleet response models, Fleet proxy URL construction, and the policy, query, host, team, label, count, and pack APIs.

## Authentication Model

The module supports two complementary authentication mechanisms:

- Cookie-based authentication uses `credentials: 'include'` for tenant and auth-host requests. This is the default browser-oriented path.
- Bearer authentication reads the current access token from the token store and adds an `Authorization` header. This is used by development-ticket web flows and native shells.

The shared client captures the token epoch before sending a request. If a 401 arrives after another operation has already rotated credentials, the client retries using the existing refresh result rather than starting a second rotation. A failed refresh is classified as either transient or rejected:

- A transient auth-service, network, WAF, or timeout problem returns an authentication-unavailable response and preserves the session.
- A rejected refresh forces logout and returns an authentication-failed response.

Requests made from authentication pages do not refresh or force logout, preventing loops while a user is signing in.

## Bootstrap and Session Safety

Application data waits for both the session-ready latch and the subscription gate. The `/api/me` bootstrap request and the feature-flags request are allowed to bypass the gates because they establish the answers that open them. The client checks again after waiting, so a request parked on a gate does not proceed after the gateway has reported a required upgrade or deleted tenant.

Gateway-wide terminal conditions are memoized locally:

- HTTP 426 becomes a local update-required response, preventing retries against an outdated bundle.
- HTTP 410 becomes a local session-gone response for gateway requests, preventing repeated calls for a deleted tenant.
- A 401 from a Fleet tool proxy is not treated as evidence that the tenant session is invalid; it belongs to the proxied tool.

## Response Contract

All three client surfaces normalize outcomes into a response containing:

- `ok`: whether the HTTP response succeeded.
- `status`: the HTTP status, or `0` for network, timeout, abort, and transient refresh failures.
- `data`: parsed JSON when the response declares JSON and parsing succeeds.
- `error`: a caller-displayable or diagnostic message when the operation fails.

A malformed JSON body does not cause a second request. The client retains the HTTP status and returns an undefined data value. Authentication-specific helpers add more useful field-level, reCAPTCHA, or session-flow messages where the endpoint contract permits it.

## URL and Host Routing

The shared client accepts relative paths and absolute URLs. Relative paths use the tenant host when configured, otherwise they remain relative to the current origin. GraphQL routing is resolved when the request is actually sent, allowing a runtime route change while a request is waiting on bootstrap gates.

AuthApiClient builds URLs from the shared host and deliberately separates:

- public, session-less calls with omitted credentials;
- session-cookie calls for pending SSO state and download hand-off;
- authenticated calls that attach bearer tokens and can refresh once;
- top-level navigation URLs whose redirects must commit authentication cookies.

FleetApiClient constructs `/tools/fleetmdm-server` HTTP URLs and `/ws/tools/fleetmdm-server` WebSocket bases from the tenant host. It still delegates HTTP execution to ApiClient, so Fleet calls inherit the common timeout, auth, gateway, and response behavior.

## Operational Guidance

Use `apiClient` for tenant application APIs and use its convenience methods when the request is a conventional GET, POST, PUT, PATCH, or DELETE. Use `skipAuth` only for endpoints whose contract is explicitly unauthenticated, and use `skipSessionGate` only for bootstrap calls that establish gate state. Long-running uploads and attachment downloads intentionally bypass this client; MeshCentral streaming uses WebSockets and its own operation timeouts.

Use `authApiClient` for auth-server endpoints rather than composing raw fetch calls. In particular, use its URL-returning methods for SSO and continuation flows and perform a top-level navigation when the returned endpoint sets cookies through redirects.

Use `fleetApiClient` for Fleet policies, queries, hosts, labels, teams, packs, and assignments. Preserve explicit zero-valued pagination parameters where the Fleet API accepts page zero, and use `excludeSoftware` for host detail views that do not need the heavy installed-software payload.

## Source Map

| Area | Primary source | Main exports |
| --- | --- | --- |
| Shared tenant transport | [`apps/web/src/lib/api-client.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/api-client.ts) | `ApiClient`, `ApiRequestOptions`, `ApiResponse`, `apiClient` |
| Authentication and onboarding | [`apps/web/src/lib/auth-api-client.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/auth-api-client.ts) | `AuthApiClient`, `AuthApiResponse`, `authApiClient` |
| Fleet operations | [`apps/web/src/lib/fleet-api-client.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/fleet-api-client.ts) | `FleetApiClient`, `PolicyHost`, `FleetLabel`, `fleetApiClient` |

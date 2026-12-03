# Auth Api Client

The Auth Api Client is the web application's dedicated boundary for authentication, registration, tenant discovery, SSO continuation, password recovery, logout, and desktop hand-off requests. It centralizes URL construction, cookie and bearer-token handling, response normalization, token-refresh retries, reCAPTCHA headers, and attribution data so authentication screens do not implement these concerns independently.

The implementation is in [`apps/web/src/lib/auth-api-client.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/auth-api-client.ts).

## Purpose and Scope

The Auth Api Client exposes the singleton `authApiClient` and the shared `AuthApiResponse` contract. It serves two request classes:

- **Authenticated requests** use cookies by default and add a bearer token when the application is in bearer mode. A `401` can trigger coordinated token refresh and one retry.
- **Public requests** omit credentials. They are used for pre-authentication operations such as account discovery, registration, password reset, download-link requests, and public GraphQL error lookup.

It also builds navigation URLs for flows where a top-level browser navigation is required. These flows must not be converted into `fetch` calls because the redirect chain commits authentication cookies in the browser.

## Architecture Overview

```mermaid
flowchart LR
    Screen["Authentication Screen"] --> Client["Auth Api Client"]
    Client --> Url["Runtime Auth URL"]
    Client --> Public["Public Request Path"]
    Client --> Session["Session Cookie Path"]
    Client --> Bearer["Bearer Request Path"]
    Bearer --> Token["Token Store"]
    Bearer --> Refresh["Token Refresh Manager"]
    Client --> Captcha["reCAPTCHA Header Provider"]
    Client --> Attribution["Registration Attribution"]
    Client --> Gateway["Auth Gateway and SAS"]
    Client --> Native["Native Auth Plugin"]
    Gateway --> Response["Auth Api Response"]
```

The client sits between UI features and the authentication gateway. Runtime configuration selects either relative URLs or a shared host. The token store and refresh manager are consulted only for authenticated API requests; public calls remain sessionless.

## Core Types

### Auth Api Response

`AuthApiResponse<T>` normalizes every asynchronous API result into:

| Field | Meaning |
| --- | --- |
| `data` | Parsed JSON response when the server returns JSON. It may be absent for empty or malformed bodies. |
| `error` | A client or HTTP failure description. Successful responses leave it undefined. |
| `status` | HTTP status, or `0` when the request could not be completed. |
| `ok` | Mirrors the response success state. |

The generic parameter allows callers to provide the expected response shape. `AuthApiResponseAlias` is an equivalent exported type alias for compatibility with consumers that use the alias name.

### SSO Identity Types

`PendingSsoIdentity` represents the provider-asserted identity held during an incomplete SSO flow. It contains the email address, optional first and last names, and provider name.

`PendingSsoJoin` extends that identity with the destination tenant name and server-granted role names. The roles are authoritative server values such as `ADMIN`; an empty list represents a regular member.

### Desktop Download Handoff

`DesktopDownloadHandoff` contains `downloadId`, which is either the identifier associated with the browser's installer visit or `null` when the gateway cannot find a usable `of_src` cookie.

### Auth Error Message

`AuthErrorMessage` contains the safe, server-resolved error `code` and `message` displayed by the authentication error page. The client queries this data through raw GraphQL because the authentication server schema is separate from the tenant GraphQL schema.

## Request Classes and Credential Behavior

### Authenticated Request Path

The internal `request` helper:

1. Builds a relative or shared-host URL.
2. Adds JSON `Accept` and `Content-Type` headers.
3. Adds the current bearer token when bearer mode is active and the caller has not supplied an `Authorization` header.
4. Captures the token epoch before sending the request.
5. Sends cookies with `credentials: include`.
6. Parses JSON only when the response content type declares JSON.
7. Handles `401` through `handleUnauthorized`.

The token epoch prevents a delayed request from rotating credentials a second time after another request has already refreshed them.

```mermaid
sequenceDiagram
    participant Screen as "Auth Screen"
    participant Client as "Auth Api Client"
    participant Store as "Token Store"
    participant Gateway as "Auth Gateway"
    participant Refresh as "Token Refresh Manager"

    Screen->>Client: "Call authenticated operation"
    Client->>Store: "Read bearer token and epoch"
    Client->>Gateway: "Request with cookies and optional bearer"
    alt response is successful
        Gateway-->>Client: "JSON or empty success"
        Client-->>Screen: "Auth Api Response ok"
    else response is 401
        Client->>Refresh: "Refresh observed epoch"
        alt refresh succeeds
            Refresh-->>Client: "New credential"
            Client->>Gateway: "Retry with updated bearer"
            Gateway-->>Client: "Retry response"
            Client-->>Screen: "Auth Api Response"
        else refresh is transient
            Refresh-->>Client: "Transient outcome"
            Client-->>Screen: "Temporary authentication failure"
        else refresh fails
            Client->>Client: "Force logout"
            Client-->>Screen: "Authentication failure"
        end
    end
```

On authentication pages, a `401` does not refresh or force logout. At that point the user is expected not to have a session, and suppressing refresh avoids wiping credentials after a native login completes.

### Public Request Path

The internal `requestPublic` helper sends `credentials: omit`, preserves the caller's headers, parses JSON when available, and maps network failures to status `0`. It is appropriate for operations that must work before a user has authenticated.

### Session-Cookie Path

`sessionGet` sends an authenticated browser session cookie without a bearer token and without `401` retry. It is used for SSO pages whose identity is parked in the authorization service's session. An expired session is treated as a flow-level response, commonly a `409`, rather than as a refreshable credential failure.

## URL Resolution and Runtime Modes

`buildAuthUrl` uses the configured shared host when `runtimeEnv.sharedHostUrl()` is present. Otherwise it returns a normalized relative path. The module also calculates `SAAS_DOMAIN_SUFFIX` from the shared host or the current browser hostname, with `localhost` as the server-side fallback.

Shared SaaS mode affects redirect construction:

- `loginUrl` removes caller-provided `redirectTo` when the shared authentication host owns the landing destination.
- Native app shells retain the callback because they must receive the login result at an explicitly named callback.
- `continueUrl` similarly omits a redirect in shared mode.
- Top-level navigation URLs are returned to callers rather than navigated by the client itself, except for invitation SSO, which assigns `window.location.href` immediately.

```mermaid
flowchart TD
    Start["Build authentication URL"] --> Shared{"Shared host configured?"}
    Shared -->|"Yes"| Host["Use shared host and normalized path"]
    Shared -->|"No"| Relative["Use relative path"]
    Host --> Redirect{"Shared SaaS mode?"}
    Relative --> Redirect
    Redirect -->|"Yes"| Shell{"Native app shell?"}
    Redirect -->|"No"| Keep["Keep redirect when supplied"]
    Shell -->|"Yes"| Keep
    Shell -->|"No"| Drop["Let auth host own landing"]
```

## API Surface

### Development and Session Endpoints

- `devExchange(ticket)` performs a `GET` to `/oauth/dev-exchange` and accepts JSON. Native flows use the returned development exchange ticket to complete authentication without placing tokens in the WebView response.
- `logout(tenantId?)` constructs the logout URL and performs a browser navigation. An optional tenant identifier is encoded into the query string.
- `logoutAsync(tenantId?)` uses the native authentication plugin when available. In browser bearer mode it sends the refresh token in the `Refresh-Token` header so the gateway can revoke the server-side session. It uses a manual redirect and reports whether the request completed.

### OAuth and Login URL Builders

- `oauth(path, body?, init?)` targets `/oauth/*`, serializes a supplied body as JSON, and otherwise preserves the caller's method and body.
- `ssoLoginUrl(provider, options?)` creates a provider login URL for a flow where no tenant is known yet. A raw `redirectTo` is encoded by the method, and mobile flows receive `authMobile=true`.
- `loginUrl(tenantId, redirectTo, provider?, options?)` creates a tenant-aware login URL. The caller supplies `redirectTo` already encoded. Built-in OpenFrame providers do not receive a provider query parameter; other providers do.
- `continueUrl(tenantId, redirectTo)` creates the post-registration continuation URL. It preserves the existing authorization session and is intended for top-level navigation.
- `completeSsoRegistrationUrl(payload)` creates the browser SSO completion URL for a user without an account. Registration attribution is appended when available.
- `completeSsoJoinUrl()` returns the terms-confirmation URL with `agreeTerms=true`. The caller must navigate to it at the top level.
- `ssoJoinReturnUrl(redirectTo, reason)` returns a validated BFF return URL for mobile flows that leave the join page without creating a user. The server, rather than page-side navigation, validates the redirect allow-list.

### Tenant and Registration Operations

- `discoverTenants(email)` finds tenants associated with an email address.
- `checkDomainAvailability(subdomain, organizationName)` checks the full domain formed from the subdomain and `SAAS_DOMAIN_SUFFIX`.
- `checkEmailAvailability(email)` checks whether an email can be registered.
- `registerOrganization(payload)` creates an organization and includes normalized attribution when supplied. It adds reCAPTCHA headers for the `signup` action. On success it clears the local signup-started marker.
- `getRegistrationProviders()` returns providers available for registration.
- `getInviteProviders(invitationId)` returns providers available for an invitation.
- `acceptInvitation(payload)` accepts a password-based invitation and defaults `switchTenant` to `false`.
- `acceptInvitationSso(payload)` builds an invitation SSO URL, optionally includes tenant switching and a return URL, then navigates immediately.
- `resendVerificationEmail(email)` requests another verification email.

### Password Recovery

- `requestPasswordReset(payload)` requests a reset email and adds reCAPTCHA headers for the `password_reset` action.
- `confirmPasswordReset(payload)` submits the reset token and replacement password.

### SSO Continuation and Join Operations

- `pendingSsoIdentity()` reads the provider identity from the SAS session using a session cookie.
- `pendingSsoJoin()` reads the identity, tenant, and roles that the final join step will use.
- `pendingSsoIdentityByTicket(ticket)` reads pending native signup identity through a ticket, because the browser session is not available inside the app WebView.
- `completeSsoRegistrationByTicket(payload)` completes native SSO signup and returns a development ticket for the existing exchange path. It includes registration attribution when available.
- `desktopDownloadHandoff(signal?)` reads the installer download identifier recorded for the browser visit and supports cancellation through `AbortSignal`.

### Authentication Error Lookup

`authErrorMessage(reference)` submits a raw GraphQL query to `/sas/graphql`. It returns the server's safe `AuthErrorMessage` when present, or a normalized error when the query fails or produces no message. Unknown, expired, or unsafe references are expected to resolve to the server's generic `UNEXPECTED` response.

### Download Link Request

`requestDownloadLink(payload)` posts an email and honeypot field to the download-link endpoint. It includes the current attribution touchpoint and a `download_link` reCAPTCHA header when available. The endpoint may intentionally return success without revealing whether an address is eligible, so callers should treat any successful response as “sent.”

## Error Handling

### Response Normalization

Both generic request helpers use the HTTP status as the source of truth. A response that claims JSON but contains an invalid body is returned without `data`; it is not converted into a JSON parsing exception. Network and fetch exceptions use status `0`.

### User-Facing Authentication Messages

`getAuthFailureMessage(response, fallback)` selects a useful message in this order:

1. Distinct non-empty field error messages, normalized with terminal punctuation.
2. A non-empty top-level server message.
3. A connectivity message for status `0`.
4. A firewall-oriented message for a bodyless `5xx` response.
5. The caller's fallback.

`getRecaptchaCheckedFailureMessage` adds a special message for a bodyless `403`, explaining that reCAPTCHA or a blocker may have prevented the request. Other `403` responses use the normal failure-message logic.

```mermaid
flowchart TD
    Response["Auth Api Response"] --> Fields{"Field messages present?"}
    Fields -->|"Yes"| FieldText["Deduplicate and join field messages"]
    Fields -->|"No"| Body{"Top-level message present?"}
    Body -->|"Yes"| BodyText["Use server message"]
    Body -->|"No"| Status{"Status is 0?"}
    Status -->|"Yes"| Network["Use connectivity message"]
    Status -->|"No"| Server{"Bodyless 5xx?"}
    Server -->|"Yes"| Firewall["Use request-blocked guidance"]
    Server -->|"No"| Fallback["Use caller fallback"]
```

## Security and Correctness Invariants

- Credentials are included only where the flow requires them. Public requests explicitly omit credentials.
- Bearer headers are added only when bearer mode is active, and caller-provided authorization headers are preserved.
- Retry headers are copied before replacing a stale bearer token; the original request header object is not mutated.
- Refresh failures classified as transient do not force logout, preserving a working session during temporary infrastructure or firewall problems.
- Authentication-page `401` responses do not trigger refresh or logout.
- SSO completion and continuation methods return navigation URLs because redirect responses must commit cookies in a top-level browser context.
- SSO join return URLs go through the server-side allow-list rather than directly navigating to a caller-provided destination.
- Email, tenant, invitation, provider, ticket, and reference query values are URL-encoded.
- Registration and download flows pass attribution only after collection or normalization, and omit empty attribution values.
- reCAPTCHA failures are non-fatal at header-generation time; the server remains responsible for accepting or rejecting the request.
- The SSO error page renders the server-resolved message rather than arbitrary reference text.

## Typical Request Flows

### Password Registration

```mermaid
sequenceDiagram
    participant Form as "Registration Form"
    participant Client as "Auth Api Client"
    participant Captcha as "reCAPTCHA Provider"
    participant Gateway as "Auth Gateway"

    Form->>Client: "registerOrganization(payload)"
    Client->>Captcha: "Request signup token"
    Captcha-->>Client: "Optional reCAPTCHA header"
    Client->>Gateway: "POST registration with JSON and attribution"
    Gateway-->>Client: "Auth Api Response"
    alt registration succeeds
        Client->>Client: "Clear signup-started marker"
        Client-->>Form: "Success"
    else registration fails
        Client-->>Form: "Response for field-aware message"
    end
```

### SSO Login With an Unknown Tenant

1. The UI calls `ssoLoginUrl` with the provider and an optional raw return URL.
2. The browser performs a top-level navigation to the authorization service.
3. The provider callback either signs in an existing user or routes an unknown identity to the SSO continuation page.
4. The continuation page reads `pendingSsoIdentity` or `pendingSsoJoin` from the SAS session.
5. The user confirms the organization and terms.
6. The browser navigates to the URL returned by `completeSsoRegistrationUrl` or `completeSsoJoinUrl`.
7. The redirect chain sets authentication cookies before returning to the application.

### Native SSO Signup

```mermaid
flowchart TD
    NativeStart["Native shell starts SSO"] --> Provider["Provider callback parks identity in SAS session"]
    Provider --> Ticket["Native flow receives ticket"]
    Ticket --> Pending["Read pending identity by ticket"]
    Pending --> Complete["Complete registration by ticket"]
    Complete --> DevTicket["Receive development ticket"]
    DevTicket --> Exchange["Exchange through devExchange"]
    Exchange --> Tokens["Native shell stores fresh credentials"]
```

This ticket boundary prevents SAS session cookies and access tokens from needing to cross into the app WebView. The same development exchange path is reused for the completed native flow.

## Maintenance Guidance

When extending the Auth Api Client:

- Choose `requestPublic`, `sessionGet`, or `request` based on the credential contract, not merely on whether an endpoint is named “auth.”
- Preserve the order of header merging and request initialization. The current order prevents a stale bearer token or raw body from replacing the normalized request values.
- Encode query parameters at the method boundary and document whether a redirect URL is raw or already encoded.
- Return navigation URLs for redirect chains that establish cookies; do not replace those methods with background fetches.
- Keep response parsing tolerant of empty, non-JSON, and malformed bodies because status codes remain meaningful without a parsed payload.
- Add user-facing failure behavior through the existing message helpers when the endpoint is protected by reCAPTCHA or the edge firewall.
- Preserve attribution omission and normalization rules so blank marketing values are not sent to authentication services.

## Related Responsibilities

The Auth Api Client coordinates with the application's token store, token refresh manager, runtime configuration, reCAPTCHA integration, native authentication bridge, attribution collector, force-logout behavior, and app-mode detection. Those modules own their respective state or platform concerns; this client owns the authentication endpoint contract and the translation between those concerns and browser requests.

# Auth

The Auth module is the client-side authentication boundary for the OpenFrame web application and its native shells. It coordinates identity discovery, password and SSO registration, tenant selection, session verification, token-aware navigation, logout, and the persisted user state used by the rest of the application.

The module is implemented under `apps/web/src/app/(auth)/auth`. It is a client-only feature: authentication requests are issued through shared API clients, while React Query and Zustand provide request state and session state in the browser or native WebView.

## Responsibilities

- Present responsive login, registration, SSO, invitation, and password-related authentication surfaces.
- Discover the tenant associated with an email address before selecting SSO methods.
- Support platform-managed OpenFrame login and tenant-owned Google, Microsoft, and Apple providers.
- Create organizations with shared-auth subdomain validation and availability checks.
- Finish SSO signup using a verified identity held in memory or a short-lived server-side ticket.
- Verify the current session through `/me`, distinguish signed-out responses from transient failures, and refresh the local user store.
- Persist the minimum session identity needed for shell startup while keeping token management in the token store.
- Revoke sessions, unregister native push tokens, clear cached state, and route the user back to login when signing out.

## Module Structure

| Area | Main responsibility |
| --- | --- |
| Components | Login discovery, organization creation, SSO signup completion, and responsive auth shells. |
| Hooks | Session verification, login and registration actions, provider loading, tenant discovery, domain availability, and SSO signup takeover. |
| Layout | The shared desktop and responsive two-column auth presentation. |
| Stores | The persisted authenticated user state and the cross-tree logout confirmation state. |

## Architecture Overview

```mermaid
flowchart LR
    Browser["Web Browser or Native Shell"] --> Layout["Auth Layout"]
    Layout --> Forms["Login and Organization Forms"]
    Forms --> Actions["useAuth Actions"]
    Actions --> AuthClient["Auth API Client"]
    AuthClient --> Gateway["Authentication Gateway"]
    Gateway --> Session["Session and Tenant Services"]
    Session --> Query["React Query Session Cache"]
    Query --> SessionHook["useAuthSession"]
    SessionHook --> Store["Persisted Auth Store"]
    Store --> Guard["Route Guard and App Shell"]
    Forms --> ProviderHooks["Provider and Domain Hooks"]
    ProviderHooks --> AuthClient
```

The Auth module does not own the gateway implementation or token cryptography. Those concerns are delegated to the shared `authApiClient`, token-store utilities, native-login bridge, and the backend authentication services. Auth owns orchestration and presentation: it decides when to ask, which result is current, what the user may submit, and where a successful or failed flow goes next.

## Authentication Flow

### Login Discovery

`LoginSection` is an email-first login adapter around the shared `LoginForm` component. It debounces valid email input for 400 milliseconds, performs tenant discovery, and associates each answer with the lookup that requested it. This prevents an older response from changing the provider buttons for a newer email address.

The discovery response is converted by `toLoginDiscoveryResult` into a presentation-oriented result:

- `found` indicates whether the email belongs to an existing account.
- `tenant` identifies the tenant and, when available, its gateway domain.
- `openframe` indicates whether the tenant enables built-in OpenFrame login.
- `customProviders` is restricted to the supported generic buttons: Google, Microsoft, and Apple.

While discovery is pending, SSO buttons are disabled. Once a tenant is found, tenant-owned providers replace the generic provider block when applicable. If no tenant is found, the login form reports that an account must be created by an organization administrator. A failed discovery releases the buttons so a temporary discovery outage does not make sign-in unavailable.

```mermaid
flowchart TD
    Start["User enters email"] --> Validate["Validate email format"]
    Validate -->|"invalid"| Error["Show validation error"]
    Validate -->|"valid"| Debounce["Wait for typing pause or Enter"]
    Debounce --> Discover["Discover tenant"]
    Discover --> Result{""Discovery result?""}
    Result -->|"tenant found"| Tenant["Show tenant login methods"]
    Result -->|"no account"| Invite["Show invitation guidance"]
    Result -->|"request failed"| Retry["Show retryable error"]
    Tenant --> SignIn["Start selected SSO flow"]
    Retry --> SignIn
```

### Password and Organization Registration

`useAuth.registerOrganization` submits the organization, owner identity, password, tenant domain, optional development PR number, and registration attribution to the auth API. A successful response marks the pending signup analytics state before navigation.

The post-registration path depends on the runtime:

- In a browser, the server-created session continues through the auth client continuation URL and lands at the application landing path.
- In an app shell, the shell performs a native OpenFrame login because the WebView cookie jar is not the native shell session. A canceled native sign-in returns to the login form with a success notice explaining that the organization already exists.
- If the response does not include a tenant identifier, the user is sent to login rather than being asked to register again.

Registration errors are translated into user-facing messages. In particular, `TENANT_REGISTRATION_BLOCKED` is presented as a temporary service or capacity problem rather than as a domain collision.

### SSO Login and Signup Takeover

`useAuth.loginWithSso` starts a provider flow either through the native bridge or a browser URL. When a tenant was discovered from the current email, the tenant identifier and tenant domain are passed to the flow. When no tenant is known, the authorization server resolves the tenant from the asserted identity.

A verified identity without an existing account is not treated as an ordinary login failure. Native login can throw either `AppleRegistrationRequiredError` or `SsoRegistrationRequiredError`. `useSsoSignupTakeover` captures those errors and holds the pending credential or signup ticket in memory. It never places either value in a route, persistent storage, or log.

- Apple credentials are single-use. A failed registration distinguishes a correctable request failure from a spent credential and prevents an unusable retry.
- Ticket-based signup reads the pending identity from the server using the ticket and returns to sign-in if the ticket has expired.
- Login-only mobile builds do not expose organization registration. They route to the no-account notice instead of retaining the pending identity.

## Organization Domain Management

`useOrganizationDomain` is the single owner of tenant-domain input behavior for password signup, browser SSO continuation, and native Apple signup.

In shared-auth mode it:

1. Sanitizes input to the accepted subdomain format.
2. Shows format errors without sending malformed values to the server.
3. Uses debounced availability state for responsive feedback.
4. Displays alternative subdomains when the requested name is taken.
5. Re-checks availability at submit time to close the race between the last debounced result and the submit action.
6. Expands an available subdomain into the full domain using `SAAS_DOMAIN_SUFFIX`.
7. Separates a taken name from a `TENANT_REGISTRATION_BLOCKED` capacity response.

In non-shared authentication mode the value is passed through without appending the SaaS suffix. The submit-time check still acts as the final gate for shared mode.

```mermaid
flowchart TD
    Name["Organization name and subdomain"] --> Sanitize["Sanitize shared-auth subdomain"]
    Sanitize --> Live["Debounced availability check"]
    Live --> Available{""Available?""}
    Available -->|"yes"| Ready["Enable organization submit"]
    Available -->|"no"| Suggestions["Show taken state and suggestions"]
    Ready --> Confirm["Submit-time availability check"]
    Suggestions --> Sanitize
    Confirm --> Capacity{""Capacity available?""}
    Capacity -->|"no"| Blocked["Show registration unavailable"]
    Capacity -->|"yes"| Create["Create organization"]
```

## Session Verification

`useAuthSession` is the single source of truth for whether the current client session has been answered. It queries `authSessionQueryKey`, which is `['auth', 'session']`, and synchronizes successful `/me` responses into `useAuthStore`.

The query handles several runtime-specific cases before calling `/me`:

- Shared SaaS mode resolves as unauthenticated because the shared host is not the tenant session.
- A host-less native shell resolves as signed out and allows tenant discovery rather than asking the asset origin for an API response.
- A native shell waits for token-store and biometric initialization, then avoids a guaranteed request when no bearer tokens exist.
- A pending development-ticket exchange does not issue a premature `/me` request.

Response handling is deliberately conservative:

- Authenticated `/me` data is returned and copied into the auth store.
- HTTP 401 and 403 resolve to `null`, which is a definitive signed-out answer.
- Refresh unavailability becomes `AuthUnavailableError`; it is not retried immediately because the refresh manager has already attempted recovery.
- Other transient or network errors remain errors, preserving prior query data and allowing retry.

A failed session query is re-asked with exponential backoff from five seconds to one minute. A resolved signed-out query is not polled. `isReady` remains false while a request is pending or while an error has no usable prior data; this prevents an offline native user with valid persisted credentials from being incorrectly redirected to login.

```mermaid
stateDiagram-v2
    [*] --> Pending
    Pending --> Authenticated: "me returns authenticated"
    Pending --> SignedOut: "401 or 403"
    Pending --> Error: "transient failure"
    Error --> Pending: "retry or backed-off recheck"
    Authenticated --> Pending: "scheduled session check"
    SignedOut --> [*]
    Authenticated --> [*]
```

After authentication, the hook:

- Calls `login` with the normalized user identity.
- Stores the tenant or organization identifier.
- Starts a non-blocking full-profile fetch.
- Logs out the store only after a definitive signed-out response, never for a transient error.
- Exposes `recheck` and `invalidateAuthSession` for login handlers and shell transitions.

`signOutToLogin` is the hard native-shell path. It performs mode-independent local cleanup, seeds the session query with `null`, and replaces the route with the auth root so stale cached session data cannot hold the shell in a loading state.

## Provider Loading

`useRegistrationProviders` loads the providers offered for new registration through React Query. The result is cached indefinitely for the page lifetime, and retries are disabled because the registration form can validly render without provider buttons when the request fails.

`useInviteProviders` performs invitation-specific provider loading. It maps provider identifiers into enabled provider records, exposes an invited email when returned, and reports loading and error states for the invitation acceptance surface.

These two hooks intentionally differ in cache behavior: registration providers are page-level configuration, while invitation providers depend on an invitation identifier and are fetched whenever that identifier changes.

## Presentation Components

### `AuthLayout`

The layout presents a 50/50 desktop split: the auth content is vertically centered on the left and `AuthBenefitsSection` occupies the right. On smaller screens the content stacks vertically and remains scrollable.

### `StandaloneAuthShell`

Standalone pages such as invitation acceptance and password reset use `AuthShell` by default and add a `BackToLoginLink` footer where appropriate. Login-only mobile shells use `CompactAuthShell` with no marketing benefits, avoiding a signup pitch in a build that does not permit in-app organization registration.

### `SsoOrganizationSetup`

This shared form is used by browser SSO continuation and native SSO signup. It renders the verified provider identity as read-only, collects organization name and domain, requires terms acceptance, and performs the final domain check immediately before invoking its caller's submit handler. The form keeps the identity-loading layout stable and surfaces submission failures through a destructive toast.

### `NativeSsoSignupSection`

This component adapts pending native credentials or tickets to `SsoOrganizationSetup`. Apple identities are available immediately; ticket identities are fetched through `pendingSsoIdentityByTicket`. It prevents duplicate registration submissions, handles expired tickets, and shows a terminal retry message when an Apple authorization code has been consumed.

### `DomainSuggestions`

This small presentation component renders server-provided alternative subdomains inside the organization form. Selecting a suggestion delegates back to the domain hook, preserving one source of truth for sanitization and availability state.

## Auth Store

`useAuthStore` is a persisted Zustand store wrapped with Immer and DevTools. It holds:

- The normalized `User` record.
- `isAuthenticated` and loading/profile-loading flags.
- A tenant identifier used by tenant-aware actions.
- User-facing error state.

The `login` action merges fresh fields into the existing user when the identifier matches, otherwise replacing the user. This allows `/me` data and the later full-profile response to converge without discarding fields already known to the client. `fetchFullProfile` is guarded against duplicate requests and updates image data only when its URL or hash changes.

Only `user`, `isAuthenticated`, and `tenantId` are persisted under `AUTH_STORAGE_KEY`. Access and refresh tokens remain owned by the token-store layer. On logout, the store clears the user and tenant and resets onboarding progress so a later user in the same tab or native shell cannot inherit stale onboarding state.

## Logout Coordination

`useLogoutConfirmStore` owns the open state of the single logout confirmation dialog mounted by the application shell. Settings and navigation live in separate component subtrees, so either can call `open` while the dialog remains mounted in one shared location.

The `useAuth.logout` action performs cleanup in this order:

1. Unregister the native push token when running in a mobile shell.
2. Attempt server-side native session revocation while refresh tokens are still available.
3. Clear the Zustand auth state and React Query session cache.
4. Clear bearer tokens when bearer authentication is active.
5. Clear local discovery email, tenant information, and discovery flags.
6. Return to the route guard in an app shell or replace the browser location with the login route.

Remote revocation is best effort; local sign-out always proceeds.

## Security and State Invariants

- Verified SSO credentials and signup tickets are memory-only.
- Read-only identity fields are informational; the server remains the authority for the asserted email.
- A provider button is disabled while the email's tenant discovery is unresolved, preventing a click from using the wrong tenant credentials.
- Submit-time domain validation is mandatory because a debounced result can be stale.
- A 401 or 403 means signed out, while network, gateway, and refresh-service failures do not.
- Transient session failures never clear a previously authenticated store.
- Native bearer state and browser cookie state are treated as different session mechanisms.
- Logout clears application state even when remote revocation or push-token removal fails.

## Component Reference

The following implementation files define the Auth module's behavior:

- `components/domain-suggestions.tsx` — alternative tenant-domain buttons.
- `components/login-form-section.tsx` — email discovery and tenant-specific login methods.
- `components/native-sso-signup-section.tsx` — native SSO organization completion.
- `components/sso-organization-setup.tsx` — shared SSO organization form.
- `components/standalone-auth-shell.tsx` — responsive standalone auth shell selection.
- `hooks/use-auth-session.ts` — `/me` verification and session readiness.
- `hooks/use-auth.ts` — discovery, registration, SSO login, and logout actions.
- `hooks/use-invite-providers.ts` — invitation provider lookup.
- `hooks/use-organization-domain.ts` — domain sanitation, availability, and confirmation.
- `hooks/use-registration-providers.ts` — registration provider query.
- `hooks/use-sso-signup-takeover.ts` — memory-only SSO signup state.
- `layouts/index.tsx` — shared responsive auth layout.
- `stores/auth-store.ts` — persisted user and tenant state.
- `stores/logout-confirm-store.ts` — global logout confirmation state.

## Operational Notes

When changing this module, preserve the separation between auth actions and auth verification: `useAuth` starts flows, while `useAuthSession` answers whether a session exists. Changes to provider selection should also update tenant discovery mapping, because the displayed provider list and the provider target must remain identical. Changes to registration must use `useOrganizationDomain` so password, web SSO, and native SSO paths retain the same validation and capacity behavior.

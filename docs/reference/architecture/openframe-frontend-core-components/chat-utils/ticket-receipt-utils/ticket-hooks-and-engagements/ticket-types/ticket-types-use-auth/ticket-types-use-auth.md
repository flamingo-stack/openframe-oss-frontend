# Ticket Types Use Auth

## Overview

The Ticket Types Use Auth module is the authentication and access-support slice of the OpenFrame web application. Its primary runtime entry point is `useAuth` in `apps/web/src/app/(auth)/auth/hooks/use-auth.ts`. The module coordinates browser and native sign-in, organization discovery and registration, SSO provider discovery, organization-domain validation, logout, and the transition from authentication into the tenant application.

The module also owns authentication state and several cross-cutting surfaces that remain available while a user is signing in or signing out. These include the persisted Zustand auth store, the logout-confirmation store, the shared authentication layout, SSO signup takeover state, biometric unlock, subscription-lock exits, and shell navigation behavior.

The module consumes the published OpenFrame frontend core package for UI primitives and hooks, React Query for server-state coordination, Zustand for client state, Next.js navigation for route transitions, Relay or GraphQL for selected application data, and native-shell adapters for mobile and desktop authentication.

## Responsibilities

The module has five related responsibilities:

1. **Authenticate users** through password, OpenFrame, SSO, Apple, and native-shell flows.
2. **Resolve tenant context** from an email address, a selected SSO tenant, or a newly registered organization.
3. **Persist and clear session state** consistently across browser, bearer-token, and native-shell modes.
4. **Protect transition boundaries** so stale discovery responses, stale query caches, canceled native sheets, and failed redirects do not leave the application in an inconsistent state.
5. **Provide authentication-adjacent UI** such as the responsive auth layout, SSO provider controls, logout confirmation, biometric unlock, and access-lock actions.

## Architecture Overview

```mermaid
flowchart LR
    User["User"] --> AuthScreens["Authentication Screens"]
    AuthScreens --> AuthLayout["Auth Layout"]
    AuthScreens --> AuthHooks["Authentication Hooks"]
    AuthHooks --> AuthApi["Auth API Client"]
    AuthHooks --> NativeShell["Native Shell Adapters"]
    AuthHooks --> QueryCache["React Query Auth Cache"]
    AuthHooks --> AuthStore["Persisted Auth Store"]
    AuthApi --> AuthService["Authentication Service"]
    NativeShell --> AuthService
    AuthStore --> RouteGuard["Session and Route Guards"]
    QueryCache --> RouteGuard
    RouteGuard --> Landing["Tenant Application"]
```

The browser and native-shell paths share the same conceptual lifecycle, but they do not share the same session transport. Browser login uses redirects and tenant-host cookies. App-shell login uses native credentials and token storage, then returns to the landing route. This distinction explains why `useAuth` refetches the auth session before a browser-side route replacement and why native logout revokes server state before clearing local tokens.

## Authentication Lifecycle

### Tenant Discovery

`discoverTenants` accepts an email address and calls `authApiClient.discoverTenants`. The latest requested email is stored in a ref so an older request cannot overwrite the tenant selected by a newer request. When an existing account and tenant are found, the hook stores the tenant identifier, marks discovery as complete, and retains the discovered domain. When no account is found, it clears the previous tenant result instead of allowing an earlier lookup to remain visible.

Discovery failures are converted into a destructive toast only when the failed request still corresponds to the current email. A response for an abandoned email is returned to its caller but cannot mutate the current tenant state or display an obsolete error.

### Password Registration

`registerOrganization` submits the organization name, tenant domain, identity fields, password, optional pull-request number, and registration attribution. It interprets structured authentication error codes, including the tenant-registration-blocked case, and uses the reCAPTCHA-aware error message helper before showing feedback.

After the server confirms registration, the hook marks the pending signup before choosing a continuation path:

- In an app shell, it runs native login for the newly created tenant.
- If the native sign-in surface is deliberately canceled, it tells the user that the organization exists and routes to login rather than presenting registration as if it were still available.
- In a browser, it navigates through the server's tenant continuation URL with an encoded landing URL.
- If the response does not contain a tenant identifier, it still reports that the organization was created and directs the user to sign in.

The landing URL carries the PostHog handoff and is encoded for the authentication host's `redirectTo` parameter. This preserves session continuity across the authentication-host and tenant-host boundary.

### SSO Login

`loginWithSso` accepts a provider and an optional `SsoLoginTenant`. A tenant supplied by the current screen is written to the auth store; the hook intentionally does not reuse a stale tenant from an earlier discovery flow.

In an app shell, the hook delegates to native login. Without a known tenant, the authorization server resolves the tenant from the identity provider assertion. In a browser, an identity-first flow uses the shared SSO URL, while a tenant-specific flow uses the tenant login URL and encoded landing URL.

Two errors are intentionally rethrown rather than toasted:

- `AppleRegistrationRequiredError`
- `SsoRegistrationRequiredError`

They represent verified identities that do not yet have an account. `useSsoSignupTakeover` captures these errors in memory and presents the organization-registration takeover. The credential or server-side pending identity is never placed in a URL, persistent storage, or log.

### Logout

`logout` determines the effective tenant from the in-memory tenant, the current user, or the last discovered tenant. It then performs server-side cleanup before local cleanup:

1. Native mobile push registration is removed on a best-effort basis.
2. App-shell refresh-token revocation runs while the refresh token is still available.
3. The Zustand auth store is cleared.
4. The auth session query is removed from React Query.
5. Bearer tokens are cleared when bearer mode is active.
6. Local email, tenant discovery, and loading state are reset.
7. Browser users are redirected through the tenant or shared-host logout route.

Native shells do not perform a browser redirect after logout. Their route guard renders the sign-in surface instead.

## Registration And Provider Hooks

### Organization Domain Validation

`useOrganizationDomain` provides the shared domain behavior for password signup, web SSO continuation, and native Apple signup. In shared-auth mode it sanitizes subdomains, validates them against the registration pattern, and performs a debounced availability check through `useDomainAvailability`.

The submit-time `confirmAvailability` call is authoritative. It repeats the check immediately before submission so a stale debounced result cannot consume a single-use Apple authorization code or submit a newly claimed domain. It distinguishes:

- malformed domains, which are blocked locally;
- already-taken domains, which may include server suggestions;
- cluster-capacity registration blocks, which do not become a misleading “choose another name” prompt;
- transport or malformed-response failures, which are treated as an unknown verdict and surfaced as an error.

### Registration Providers

`useRegistrationProviders` reads the backend's registration provider list with React Query. Its query has an infinite stale and garbage-collection lifetime for the page, does not retry, and maps provider names to the `{ provider, enabled }` view model expected by the sign-up UI. The cache prevents provider buttons from appearing late every time the user switches between Login and Sign Up.

### Invitation Providers

`useInviteProviders` is invitation-scoped. It clears its state when no invitation identifier exists, fetches providers and the invited email when one does exist, and exposes independent `loading` and `error` values. Successful provider names are normalized to enabled provider records. Failed responses preserve a clear, user-facing error without allowing a previous invitation's provider list to remain visible.

## SSO Signup Takeover

`useSsoSignupTakeover` is the bridge between a successful identity-provider assertion and organization creation. Its `pending` value is memory-only and identifies either an Apple credential or a pending SSO signup ticket.

The hook supports both Login and Sign Up tabs so a user who begins on Login receives the same takeover surface as a user who begins on Sign Up. A login-only mobile build routes no-account results to the no-account notice instead of retaining the identity for in-app registration. On successful registration, the shell navigates to the normal landing path. Exiting the takeover discards the pending identity and returns to the ordinary sign-in form.

## State And Persistence

### Auth Store

`useAuthStore` is a Zustand store composed with Immer, persistence, and Redux DevTools. It tracks:

- the current `User`;
- authentication and loading flags;
- profile-loading state;
- the last error;
- the active tenant identifier.

`login` merges fields when the same user is already present, which lets a later `/me` or profile response enrich the session without replacing the object unnecessarily. `fetchFullProfile` dynamically loads the profile reader, prevents duplicate profile requests, and updates image data only when its URL or hash changes.

The persisted projection is intentionally narrow: user, authenticated status, and tenant identifier. Transient loading and error state are not persisted. `logout` also resets onboarding state so a second user in the same tab cannot inherit the previous user's onboarding progress.

### Logout Confirmation Store

`useLogoutConfirmStore` provides a small global Zustand store with `open`, `close`, and `setOpen`. It allows Settings and navigation account menus to open the same confirmation dialog even though they live in separate component subtrees. The dialog is mounted once at the application-shell level.

## Authentication UI And Access Boundaries

### Auth Layout

`AuthLayout` provides the shared responsive presentation for authentication pages: a vertically centered authentication column and a benefits column that becomes a stacked layout below the large-screen breakpoint. It keeps page-specific forms focused on identity and registration behavior rather than repeating shell geometry.

### Biometric Unlock

`BiometricUnlockGate` is shown only when the native token store reports a locked session. It does not treat a biometric failure as sign-out. Retry calls `retryTokenHydration` and allows the caller to re-drive authentication when the token store unlocks. “Log in another way” abandons the locked session and hands control back to the ordinary sign-in flow. Focus moves to the heading when the gate replaces the application tree so assistive technologies receive the new context.

### Subscription And Inactive Workspace Exits

The subscription-lock components preserve safe exits when the main application is unavailable. Depending on platform and permissions, users may re-check access, log out, contact support, or delete their account. Native-safe inactive screens intentionally omit plans, prices, and external purchase links. The logout confirmation remains available above the lock-screen branch so it works even when the normal shell is not mounted.

### Access Gates

`EditFormGate` combines an area-level permission gate with an every-customer gate. A person may be able to view a settings page while being unable to change a setting shared by every customer. The component therefore renders the read-only destination rather than hiding the entire page. `EveryCustomerScreen` supplies the corresponding locked explanation and a route back to the non-edit view.

## Approval And Session-Adjacent Integration

The aggregate ticket-types grouping also contains approval surfaces that depend on the authenticated tenant and user:

- `useApprovalSources` combines unread approval notifications, pending Mingo approvals, and Tech Required tickets.
- `composeApprovalInbox` deduplicates those sources by approval request identifier and preserves policy-review metadata.
- `useApprovalDecider` settles the server request, updates ticket and Mingo caches, and records the decision for the current tab.
- `usePendingApprovalCount` drives the sidebar badge from server counts.

These components are not authentication mechanisms, but they rely on the same tenant session, subscription gate, React Query cache, and authenticated API clients. Logout must therefore clear the session state that makes these reads valid.

## Navigation And Shell Coordination

The Mingo and Manhattan shell components in this aggregate provide the authenticated application's post-login frame. `ManhattanCentre` chooses page, chat, split, and full-screen work-area modes. `ManhattanComposerSlot` moves one composer DOM host between the page dock and chat column without remounting the React tree, preserving drafts, uploads, and focus.

The shell uses session-aware stores for:

- active chat and chat-page portal nodes;
- mobile menu state;
- compact navigation drawers;
- Mingo sheet history and return destinations;
- pending approval counts;
- account-popover logout actions.

These stores are deliberately separate from the auth store. Authentication state answers “who is signed in,” while shell stores answer “what authenticated surface is currently open.” Logout clears the former and route guards or shell teardown clear or replace the latter as needed.

## Key Invariants

- A newer tenant-discovery request cannot be overwritten by an older response.
- A registration-confirmed account is marked as pending signup before any continuation branch runs.
- Native user cancellation is not shown as a destructive login failure.
- Native refresh-token revocation and push-token deletion happen before local credential clearing.
- The auth session cache is refetched before browser navigation after native login.
- SSO credentials and pending signup tickets remain memory-only.
- Domain availability is checked again at submission time.
- Loading and error states do not leave stale tenant, provider, or auth-session data visible.
- Persisted auth state contains identity context, not transient request state.
- Logout resets onboarding state to prevent cross-user state leakage in a reused tab.

## Dependency And Delivery Context

OpenFrame OSS Frontend is an application that publishes the `openframe_console` Cargo artifact at version `0.1.0`. For this module's runtime, the repository consumes:

- `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library at the pinned package URL recorded by the repository ecosystem metadata;
- `openframe_common` version `v0.0.77` from the OpenFrame OSS Library;
- `async_nats` version `0.53.1` from the NATS Rust Client.

The authentication code directly uses frontend-core hooks, UI components, navigation primitives, and chat or feature types. It also uses local application adapters for auth API calls, native login, token storage, platform detection, routes, runtime configuration, and analytics handoff. The release and test workflows deliver the application container to `ghcr.io/flamingo-stack/openframe-oss-frontend/openframe-oss-frontend`.

## Troubleshooting Guide

### A Stale Tenant Appears After Typing A New Email

Inspect the discovery request ordering and `latestDiscovery`. The current email must be the value stored in the ref, and only its response may update `tenantInfo`, `hasDiscoveredTenants`, and the auth-store tenant identifier.

### The Landing Page Briefly Shows “Sign In Required”

Check that native login refetches `authSessionQueryKey` before `router.replace`. Invalidating without awaiting the refetch can leave the landing page with a stale signed-out query result.

### Logout Cannot Revoke A Native Session

Check that `logoutAsync` and native push-token deletion run before `clearTokens`. Clearing bearer or refresh tokens first removes the credentials needed by those server calls.

### SSO Signup Loses The Verified Identity

Check that the identity is held by `useSsoSignupTakeover` in component memory only. Do not serialize it into a route, local storage, query string, or log. In login-only mobile mode, route directly to the no-account screen instead.

### A Registration Form Accepts A Newly Taken Domain

Use `confirmAvailability` at submit time rather than trusting the debounced status. The final check is intentionally separate from the live status so the registration path has an authoritative answer.

## Source Map

The core authentication sources documented here are:

- `apps/web/src/app/(auth)/auth/hooks/use-auth.ts`
- `apps/web/src/app/(auth)/auth/hooks/use-invite-providers.ts`
- `apps/web/src/app/(auth)/auth/hooks/use-organization-domain.ts`
- `apps/web/src/app/(auth)/auth/hooks/use-registration-providers.ts`
- `apps/web/src/app/(auth)/auth/hooks/use-sso-signup-takeover.ts`
- `apps/web/src/app/(auth)/auth/layouts/index.tsx`
- `apps/web/src/app/(auth)/auth/stores/auth-store.ts`
- `apps/web/src/app/(auth)/auth/stores/logout-confirm-store.ts`

The wider aggregate also includes access, approval, billing-lock, shell, navigation, and shared UI components. Their behavior is described above where it affects authenticated session boundaries or the Ticket Types Use Auth runtime context.

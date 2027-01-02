
# Security

This document describes the security model for the OpenFrame OSS Frontend repository (`flamingo-stack/openframe-oss-frontend`): how authentication and authorization are handled at the frontend boundary, how secrets and encrypted data are managed in the desktop and mobile shells, how input is validated, which vulnerability classes the codebase guards against, and how the team runs security review and testing. It complements the [Development Overview](../README.md), [Architecture Overview](../architecture/README.md), and [Testing Guide](../testing/README.md).

> This document describes application-level security practices inside the repository. For the organization's vulnerability-disclosure process, supported versions, and how to report a security issue, see the repository's `SECURITY.md` and email `security@flamingo.run`. Do not open a public GitHub issue or discussion for a security report.

## Repository Role In The Security Picture

OpenFrame OSS Frontend is the **app** layer: the Next.js web application (`apps/web`), the Tauri desktop shell (`apps/desktop`), and the Capacitor mobile shell (`apps/mobile`). It does not implement its own authorization engine or persistence layer. Instead, it:

- Consumes `@flamingo-stack/openframe-frontend-core` (npm, pinned via `pkg.pr.new`) for shared chat, auth-stub, hooks, and UI primitives.
- Consumes `openframe_common` (cargo, `v0.0.77`) for Rust-side authentication tokens, encrypted persistence, and WebSocket connection setup in the desktop shell.
- Consumes `async_nats` (cargo, `0.53.1`) for NATS messaging from the Rust desktop runtime.

Per the ecosystem graph, coverage is **partial** and no downstream consumers are recorded for this repository — it is a leaf application, not a library other repositories build on. Security obligations therefore center on how this repository *consumes* its dependencies and how it protects the browser, desktop, and mobile runtimes it ships to end users, rather than on a published API contract.

```mermaid
flowchart LR
    Frontend["OpenFrame OSS Frontend"] -->|"npm"| Core["openframe-frontend-core"]
    Frontend -->|"cargo"| Common["openframe_common"]
    Frontend -->|"cargo"| Nats["async_nats"]
    Web["apps/web"] --> Frontend
    Desktop["apps/desktop Tauri shell"] --> Frontend
    Mobile["apps/mobile Capacitor shell"] --> Frontend
```

## Authentication And Authorization Patterns

### Host-Overridable Auth Boundary

The shared component library does not own authentication. Instead it exposes an **Auth Stub** boundary (`AuthStubUser`, `AuthContextType`, `setRealAuthHook`, `useAuth`, `AuthProvider`) that reusable UI components call through. The host application (this repository) registers its real authentication hook with `setRealAuthHook` during startup; until it does, or whenever the registered hook throws or returns no user, library components fall back to a deterministic mock identity.

Key implications for this repository:

- Treat `useAuth()` results from the shared library as **not proof of authentication** by themselves — the mock fallback exists precisely so UI-kit previews render without a real session. Components performing privileged actions must rely on host-side authorization checks, never solely on the presence of a `user` object.
- Registration via `setRealAuthHook` is global to the JavaScript module instance and should happen once during application setup, not per-render.
- The error-swallowing fallback is intentional (it prevents an auth integration failure from crashing shared UI) but can mask misconfiguration; verify the real hook is wired correctly in each runtime (web, embedded contexts) rather than relying on silent fallback during development.

### Authentication Check Interval And DevTicket Flow

`apps/web/.env.example` documents the web app's authentication-related configuration surface:

- `NEXT_PUBLIC_ENABLE_DEV_TICKET_OBSERVER` enables automatic devTicket detection and exchange for SSO authentication.
- `NEXT_PUBLIC_AUTH_CHECK_INTERVAL` controls how often authentication status is polled (default `60000` ms).
- `NEXT_PUBLIC_APP_MODE` (`oss-tenant` | `saas-tenant` | `saas-shared`) changes which authentication and tenancy assumptions the build makes.

Treat these as security-relevant configuration, not just feature flags: disabling the devTicket observer or lengthening the auth-check interval changes how quickly a revoked session is detected in the browser.

### Native-Shell Token Custody (Desktop And Mobile)

The desktop (`apps/desktop/src-tauri`) and mobile (`apps/mobile/android`) shells implement their own authentication boundary because browser `fetch` in those shells cannot reliably attach bearer headers across the shell/webview divide, and because session continuity must survive OS sleep, app backgrounding, and webview reloads.

- `apps/desktop/src-tauri/src/tokens.rs` implements shell-owned token lifecycle: custody (`tokens.json`), scheduled freshness checks, refresh against the gateway, and a "tenant-gone" terminal state. It enforces **a single refresher** — because refresh tokens rotate, a webview-driven refresh racing a shell-driven refresh would invalidate each other's tokens. The module documents, in its own constants, carefully tuned timing margins (`REFRESH_MARGIN_SECS`, `WAKE_SETTLE_SECS`, `REFRESH_GRACE_SECS`, `LOST_ROTATION_RETRY_AFTER_SECS`) to avoid losing a session to a token rotation whose response was lost during laptop sleep. Do not shorten these margins without re-reading the reasoning recorded alongside each constant — they exist because of an observed production session loss.
- `apps/mobile/android/app/src/main/java/ai/openframe/mobile/NativeAuthPlugin.java` performs OAuth login through a Chrome Custom Tab (never a WebView, because third-party identity providers refuse embedded WebViews), exchanges a dev-ticket for tokens over native HTTP by reading `Access-Token` / `Refresh-Token` response headers, and proxies `getTokens` / `setTokens` / `clearTokens` / `refreshTokens` to `TokenLifecycle`.
- `apps/mobile/android/app/src/main/java/ai/openframe/mobile/SecureTokenStore.java` stores tokens in the Android Keystore, in two modes:
  - **Ungated** (biometric login off, the default): tokens are AES-256-GCM encrypted with a non-exportable, hardware-backed Keystore key. Reads and writes are silent.
  - **Gated** (biometric login on): a hybrid envelope — a fresh random AES-256-GCM content key encrypts the token blob, and that content key is wrapped with a biometric-gated RSA-2048/OAEP key whose private half requires `setUserAuthenticationRequired(true)` with `AUTH_BIOMETRIC_STRONG`. Only the **read** path prompts; writes (e.g., after a silent refresh) remain prompt-free because wrapping uses the public key.
  - The exchange endpoint (`EXCHANGE_PATH = /oauth/dev-exchange`) is validated as HTTPS with a pinned path before any request is made, specifically so the bridge that hands token headers to page script cannot be used as an arbitrary-URL fetch primitive.

When touching native-shell authentication code, preserve these invariants:

1. The shell, not the webview, owns refresh scheduling and rotation.
2. Only one refresh may be in flight at a time (single-flight, enforced with a lock).
3. The access token is the only value exposed to the webview (`PageTokens`); the refresh token never crosses the shell/webview boundary.
4. URL validation on any token-related native HTTP call must check both scheme and exact path before dispatching the request.

### Role And Permission Editing

The Settings Roles Hooks module (`apps/web/src/app/(app)/settings/roles/hooks/`) shows the pattern this repository follows for authorization-sensitive editing UI:

- A role draft captures the server-side `version` it started from; saves send that version so the backend can reject a concurrent edit (`VERSION_CONFLICT`).
- Drafts are cleared automatically when the authenticated user ID changes, preventing one user's in-progress edits from leaking to a different identity in the same browser session.
- The `grantableRoles` GraphQL field is only requested when the current user has Manage permission on Users and roles (`canManage`), because requesting a field the backend would refuse can fail the entire response — queries must be shaped around what the caller is authorized to see.

### Route And Service-Layer Authorization Rules

This repository enforces two active organization-wide review rules for API route code (see `get_code_rules`):

- **ROUTE-001** — a route handler under `app/api/**/route.ts` must declare its contract (inline validation of what comes in) and delegate to exactly one function in a service or data layer. Authorization branching, combining multiple service calls, or scheduling deferred work inside the route handler itself is flagged.
- **AUDIT-001** — the decision of whether a caller may read or change a record, and the corresponding audit log line, belongs inside the service or data function being called (which takes the caller as an argument), never inside the route. A route that loads a record just to pre-check visibility, or that filters a response's contents itself, is a violation.

Both rules exist so that authorization and audit logic is enforced once, centrally, and applies uniformly regardless of which entry point (page, route, agent tool, job) triggers it. When adding or modifying an `app/api/**/route.ts` file, check these rules before writing the handler body.

## Data Encryption And Secure Storage

| Surface | Mechanism | Notes |
| --- | --- | --- |
| Android token storage | AES-256-GCM via Android Keystore, optional RSA-2048/OAEP biometric gate | `SecureTokenStore.java`; non-exportable, hardware-backed where available; excluded from backup/device transfer. |
| Desktop token custody | In-process custody plus scheduled refresh, single-flight locking | `apps/desktop/src-tauri/src/tokens.rs`; the refresh token never reaches the webview. |
| Browser-facing tokens | Access token only (`PageTokens`) | The native shells deliberately withhold the refresh token from the webview layer to limit the blast radius of a compromised page script. |
| Shared Rust persistence | `openframe_common` (pinned `v0.0.77`) | Provides encrypted persistence and authentication-token helpers consumed by the desktop runtime; this repository does not reimplement token encryption in Rust outside of `tokens.rs`. |
| Authenticated assets (images, tracks) | Fetch-then-blob-URL pattern | See "Authenticated Assets" below. |

### Authenticated Assets Instead Of Direct URLs

Native browser subresource requests (an `<img src="">`, a `<track>`, a font) cannot generally attach an `Authorization` header. The shared `useAuthedAsset` / `useAuthedImage` hooks solve this by:

1. Resolving the input URL through the host's asset resolver.
2. Classifying the URL as `native` (cookie-authenticated or public — loaded directly) or `bearer` (requires an authenticated fetch).
3. For `bearer` URLs, fetching with `embedAuthedFetch`, validating the response is not an HTML fallback page (which would indicate an unauthenticated or missing-asset response disguised as success), and converting a valid response to a `Blob` with `URL.createObjectURL`.
4. Revoking blob URLs on session end via `clearAuthedAssetCache` / `clearAuthedImageCache`, and on delayed release after all consumers unmount.

A related hook, `useAuthenticatedImage`, performs the same blob-URL pattern directly against tenant API image endpoints with `credentials: 'include'` and, only when `enableDevMode` is explicitly set, an optional bearer token read from `localStorage`. **Development-mode bearer tokens in `localStorage` should never be enabled in production builds** — `enableDevMode` exists for local development against environments that cannot rely on cookies.

When rendering any asset that requires authentication, use these hooks rather than assigning an authenticated URL directly to an `src` attribute: a direct assignment can silently return a `401` to the browser with no application-level error handling, or can leak the URL structure in the DOM without actually loading a credentialed response.

### Secrets At Rest In This Repository

This repository itself does not store runtime secrets in source control. Secret-like values are:

- **Environment variables** read at build or runtime (see the Environment Variables section below) — never committed with real values; `apps/web/.env.example` documents names and defaults only.
- **Native Keystore / Keychain entries** managed entirely by the mobile and desktop shells, never written to application logs.
- **reCAPTCHA and tenant host values**, which are public-facing configuration, not credentials (see below).

## Input Validation And Sanitization

### Schema-First Validation With Zod

The frontend uses `zod` (declared in `apps/web/package.json`) together with `react-hook-form` and `@hookform/resolvers` for form validation. The Software Os Updates Policy Hooks module is a representative example:

- `osPolicySchema` validates every field of an operating-system update policy: trimmed name length bounds, enumerated restart-deadline and countdown values, whole-number release delays bounded `0`–`365`, and window-time cross-field rules (a window cannot have identical start and end hours).
- A stricter `limitedOsPolicySchema` adds an additional invariant for customer-restricted users: at least one organization must be selected, because an empty list means "all customers" in the general schema but is rejected by the backend for a limited user. The schema choice itself is driven by the user's access level (`useCustomerLimit`), so authorization state participates in which validation rules apply.
- `toPolicyInput` performs the API-boundary conversion and normalization (trimming, converting sentinel values like `none` to `null`, stripping UI-only fields) — a good model for keeping form-shaped state and wire-shaped state distinct, rather than sending raw form values to the backend.

Apply this schema-first pattern for any new form or mutation input: define a Zod schema for validation, keep a focused converter function for the API input shape, and surface validation failures through the established toast mechanism rather than ad hoc error strings.

### Route And Service Contracts

Per ROUTE-001 (above), an `app/api/**/route.ts` handler should declare its input contract inline (with Zod) and pass only validated, parsed input into its single service call. Input shaping, defaulting, or cleanup that a contract schema could perform should live in the schema, not in handler logic — this keeps validation consistent and testable independent of the HTTP layer.

### GraphQL Response Validation

`fetchOrganizations` (in the Dashboard Overview Types module) throws an explicit `Invalid organizations overview response structure` error if the expected `organizations` field is absent from a GraphQL response, rather than silently returning an empty or misleading result. The Mingo GraphQL transport (`postMingoGraphql`) similarly distinguishes:

1. A non-success HTTP response → `MingoGraphqlError`.
2. A response with GraphQL errors and unresolved top-level data → rejected.
3. A response with usable data and only partial resolver errors → accepted.

This prevents a flaky or unauthorized optional resolver from making an otherwise valid record look deleted or absent. When consuming a new GraphQL field, follow the same pattern: validate the response shape explicitly and fail loudly rather than coercing `undefined` into a false "not found" state.

### URL And Path Validation Before Native Requests

`NativeAuthPlugin.exchangeTicket` (Android) parses the target URL and refuses the request unless the scheme is `https` and the path, after collapsing repeated slashes, exactly matches `/oauth/dev-exchange`. This guard exists because the method hands response headers directly to page script — it is a deliberate narrowing from "fetch any URL" to "fetch exactly this one endpoint." Any new native bridge method that forwards a host-supplied or remote URL into a privileged native request must apply the same scheme-and-path allowlist before dispatching.

## Common Security Vulnerabilities And Mitigations

| Vulnerability Class | Where It Matters Here | Mitigation In This Repository |
| --- | --- | --- |
| Credential exfiltration via subresource URLs | Images, tracks, fonts loaded from authenticated endpoints | `useAuthedAsset`/`useAuthedImage` fetch-and-blob pattern keeps bearer tokens out of the DOM; native shells withhold the refresh token from the webview entirely. |
| Session fixation / stale identity bleed-through | Shared client caches and drafts across user switches | `RoleDraftStore` clears drafts on authenticated-user-ID change; `clearAuthedAssetCache` / `clearAuthedImageCache` revoke cached blobs at logout. |
| Token rotation race conditions | Desktop/mobile shell refresh vs. webview refresh | Single-flight refresh lock in `tokens.rs`; the shell is the sole refresher when `refreshTokens` is exposed to the frontend. |
| Arbitrary URL fetch via native bridge | `exchangeTicket` and similar native methods that take a URL argument | Scheme (`https`) and exact-path allowlisting before any request is issued. |
| Authorization logic duplicated or bypassed at different entry points | API routes, pages, agent tools | ROUTE-001 and AUDIT-001 push authorization and audit logic into a single service/data function that every caller shares. |
| Concurrent-edit data loss or silent overwrite | Role editing, OS update policy editing | Version capture and `VERSION_CONFLICT` handling in `useRoleDraft`/`useSaveRole`; duplicate-name detection via `ROLE_NAME_TAKEN`. |
| Mock/placeholder identity mistaken for a real session | Shared UI components rendered without a registered host auth hook | `useAuth`'s mock fallback is documented as non-authoritative; privileged UI must gate on host-side authorization, not merely `user` presence. |
| HTML error pages masquerading as valid asset responses | Authenticated asset fetches in native-shell contexts | The authenticated-asset fetch validator explicitly rejects successful `text/html` responses as invalid assets. |
| Biometric key invalidation after enrollment change | Android gated token storage | RSA keypair is created with `setInvalidatedByBiometricEnrollment(true)`; callers catch `KeyPermanentlyInvalidatedException` and surface `BIOMETRIC_INVALIDATED` rather than silently failing open. |
| Dependency supply-chain drift | `@flamingo-stack/openframe-frontend-core` installed from a `pkg.pr.new` preview URL | `renovate.json` defines a custom regex manager that tracks this dependency against the `flamingo-stack/openframe-oss-lib` repository's real tags, keeping the preview pin auditable and updatable like a normal dependency. |

### Third-Party And Upstream Vulnerabilities

Per the organization's `SECURITY.md`, vulnerabilities in upstream projects this platform includes (for example Fleet, MeshCentral, and osquery) that are **not** caused by how OpenFrame uses them should be reported to the upstream project, with a note to Flamingo AI if OpenFrame users are affected. Vulnerabilities in this repository's own code, including how it integrates those upstream projects, are in scope for `security@flamingo.run`.

## Security Testing And Code Review Guidelines

### Automated Dependency And Vulnerability Scanning

`renovate.json` configures the repository's automated dependency management with security-relevant settings:

- `osvVulnerabilityAlerts: true` and `vulnerabilityAlerts.enabled: true` — OSV and Renovate vulnerability alerts are active for this repository.
- `minimumReleaseAge: "7 days"` for ordinary npm dependencies, and `"3 days"` for GitHub Actions — new releases must "settle" before being offered, reducing exposure to compromised just-published packages.
- Docker base images in CI are `pinDigests: true`, pinned by digest rather than floating tag, and a Node major-version bump is treated as a deliberate decision (`enabled: false` for that rule) rather than an automatic update.
- The `@flamingo-stack/openframe-frontend-core` dependency has a dedicated custom regex manager that maps its `pkg.pr.new` preview version back to real tags in `flamingo-stack/openframe-oss-lib`, so its updates go through the same review and alerting pipeline as a normal npm package rather than being invisible to dependency scanning.

### Active Code Review Rules

Beyond dependency scanning, this repository enforces organization-wide code-review rules relevant to security through its automated reviewer, including ROUTE-001 and AUDIT-001 described above. Before writing or modifying an API route, service function, or data-access function, check the active rule set for the files you are touching — the reviewer applies these automatically, and designing authorization and auditing into the service layer from the start avoids review churn.

### What To Test For Security-Sensitive Changes

When changing authentication, token handling, or authorization-adjacent code, include test coverage (see the [Testing Guide](../testing/README.md) for the broader testing approach) for:

- **Auth fallback behavior**: confirm a component behaves correctly both when `setRealAuthHook` is registered and when it is not, and when the registered hook throws.
- **Token refresh edge cases**: a rejected access token, a concurrent refresh attempt, and recovery after the device resumes from sleep (for native-shell token logic).
- **Biometric invalidation**: confirm `KeyPermanentlyInvalidatedException` surfaces as `BIOMETRIC_INVALIDATED` rather than a generic failure, and that the frontend's reaction (forced logout, clearing tokens) is exercised.
- **Draft/session isolation**: confirm a role or policy draft is cleared when the authenticated user changes, and that a version conflict is surfaced rather than silently overwritten.
- **GraphQL error discrimination**: confirm partial-data-with-resolver-errors is accepted while unresolved-top-level-data-with-errors is rejected, for any new GraphQL read added to the chat or dashboard layers.
- **Validation boundaries**: for any new Zod schema, test both the accepted range and the rejected values at each boundary (for example release-delay `0` and `365` accepted, `366` and `-1` rejected).

### Manual Review Checklist For Pull Requests

- Does a new or modified `app/api/**/route.ts` delegate its entire body to one service/data function (ROUTE-001), with authorization and audit logic inside that function (AUDIT-001)?
- Does any new native-bridge method that accepts a URL validate both scheme and exact path before issuing the request?
- Does any new authenticated image, font, or media reference go through `useAuthedAsset`/`useAuthedImage` rather than a bare `src` assignment?
- Are new environment variables added to `apps/web/.env.example` with an accurate comment, and is any default value safe for OSS/local use (see the next section)?
- Does any code reading `localStorage` for a token guard that access behind an explicit, narrowly scoped development flag (matching the `enableDevMode` pattern), rather than using it unconditionally?

## Environment Variables And Secrets Management

### Web Application Configuration

`apps/web/.env.example` is the canonical reference for the web application's environment variables. It documents:

| Variable | Purpose | Security Note |
| --- | --- | --- |
| `NEXT_PUBLIC_ENABLE_DEV_TICKET_OBSERVER` | Enables automatic devTicket detection/exchange for SSO | Defaults to `false`; only enable where the SSO devTicket flow is actually in use. |
| `NEXT_PUBLIC_AUTH_CHECK_INTERVAL` | Polling interval (ms) for authentication status | Default `60000`; shortening it increases responsiveness to a revoked session at the cost of more requests. |
| `NEXT_PUBLIC_APP_MODE` | `oss-tenant` \| `saas-tenant` \| `saas-shared` | Changes tenancy and auth assumptions; must match the deployment target. |
| `NEXT_PUBLIC_GTM_CONTAINER_ID` | Google Tag Manager container | Analytics, not a secret, but still an identifier that should match the intended environment. |
| `NEXT_PUBLIC_RECAPTCHA_SITE_KEY` | reCAPTCHA Enterprise **public** site key used by the edge firewall to score password signup/reset | This is a public key by design. Leaving it unset is fine for OSS and local development (no token is sent); a SaaS edge that enforces the check will refuse requests without it. |
| `NEXT_PUBLIC_BREW_CASK` | Homebrew cask name used by the Add Device Brew command | Unset defaults to the production cask (`openframe-client`); environment-specific casks (`@stage`, `@dev`) should only be set in non-production builds. |
| `NEXT_PUBLIC_SUPABASE_HOST` | Hub Supabase project host whose images load directly instead of through the image proxy | Read at build time; only override for a hub on a different Supabase project. |
| `NEXT_PUBLIC_FEATURE_SCRIPT_SCHEDULE` | Feature flag for script scheduling | Not a secret; gates a feature surface. |
| `NEXT_PUBLIC_PR_NUMBER_ENABLED` | Shows a PR-number field on the signup form for testing | Must stay disabled on stage and production; enable only on development environments. |

All of these are `NEXT_PUBLIC_*` variables, meaning they are bundled into client-side JavaScript and are **not a mechanism for storing secrets**. Do not add an actual credential, API key, or bearer token to a `NEXT_PUBLIC_*` variable — anything prefixed this way should be treated as public configuration, on the same trust level as text visible in page source.

> Refer to your environment configuration for the actual values used in a given deployment; this document intentionally does not list example credentials.

### Where Real Secrets Live

This repository's frontend code does not read or reference a private API key, database credential, or signing secret directly in `apps/web`. Secrets that the running system needs (gateway credentials, signing keys, backend database access) belong to the backend services this frontend talks to, not to this repository. Within this repository, the closest equivalent to a "secret" is:

- The **refresh token** held by the native shells (`tokens.rs`, `SecureTokenStore.java`), which is deliberately never exposed to the webview layer.
- The optional **development bearer token** read from `localStorage` behind `enableDevMode` in `useAuthenticatedImage`, which exists only for local/dev convenience and must not be relied on in any production configuration.

### CI And Release Secrets

The repository's CI workflows (`.github/workflows/release.yml`, `.github/workflows/test.yml`) build and publish the `ghcr.io/flamingo-stack/openframe-oss-frontend/openframe-oss-frontend` container image. Any credentials those workflows use (registry push credentials, signing keys) are managed as GitHub Actions secrets outside of this repository's tracked files and are out of scope for source-level documentation; do not add workflow credentials to tracked files or `.env.example`.

### Reporting A Security Issue

If you discover a vulnerability in this repository's code — including in how it handles authentication, tokens, or environment configuration — email `security@flamingo.run` rather than opening a public GitHub issue, pull request, or Slack post. See the repository's `SECURITY.md` for the full coordinated-disclosure policy, scope, and expected response times.

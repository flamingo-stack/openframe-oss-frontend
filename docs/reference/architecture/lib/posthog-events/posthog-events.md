# Posthog Events

The Posthog Events module provides the frontend's analytics boundary for signup-funnel tracking, sign-in-required interactions, and cross-origin session continuity. It deliberately keeps analytics best-effort: missing SDKs, unavailable browser storage, malformed URLs, or analytics failures must not interrupt authentication or navigation.

The module contains two focused areas:

- `posthog-events.ts` defines funnel event names, GTM `dataLayer` producers, sign-in-required click capture, signup completion gating, and cross-domain Posthog handoff.
- `desktop-tenant-urls.ts` defines the desktop-only `before_send` transformation that makes tenant activity identifiable in Posthog while preserving the distinction between web and desktop clients.

## Module Scope

Posthog Events does not initialize Posthog, configure GTM, or own authentication. The web application loads analytics through Google Tag Manager, while the desktop application runs the bundled Posthog client. This module supplies the event payloads and boundary adapters used by those hosts.

The source files are:

- [`posthog-events.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/posthog/posthog-events.ts)
- [`desktop-tenant-urls.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/posthog/desktop-tenant-urls.ts)

## Architecture Overview

```mermaid
flowchart LR
    User["User Interaction"] --> Auth["Authentication Flow"]
    Auth --> Funnel["Funnel Producers"]
    Funnel --> DataLayer["GTM dataLayer"]
    DataLayer --> GTM["Google Tag Manager"]
    GTM --> Analytics["Posthog, GA, Ads, HubSpot"]
    Auth --> Direct["Direct Sign-In Click Capture"]
    Direct --> WebPosthog["GTM-loaded Posthog"]
    Auth --> Handoff["Cross-Domain Handoff"]
    Handoff --> Tenant["Tenant Dashboard"]
    Desktop["Desktop Posthog SDK"] --> Origin["Tenant-Origin before_send"]
    Origin --> WebPosthog
```

### Runtime Responsibilities

| Runtime | Analytics path | Main purpose |
| --- | --- | --- |
| Web | GTM `dataLayer` for funnel events | Lets GTM route signup events to Posthog, Google Analytics, advertising systems, and HubSpot. |
| Web | Direct `window.posthog.capture` for sign-in-required clicks | Records the click immediately and uses `sendBeacon` so the event can survive cross-origin navigation. |
| Web | Hash-based URL handoff | Carries Posthog `distinct_id` and `session_id` from the shared auth host to the tenant host without placing them in query parameters. |
| Desktop | Bundled Posthog SDK with `moveToTenantOrigin` as `before_send` | Rewrites desktop-local URLs and hosts to the web tenant origin while retaining `app_platform: desktop` as the platform signal. |

## Event Flows

### Signup Funnel

Signup funnel events are pushed as objects with an `event` property. GTM must provide triggers for `signup_started`, `signup_completed`, and `identify` before those events reach downstream analytics destinations.

```mermaid
sequenceDiagram
    participant User
    participant Auth as "Auth Flow"
    participant Module as "Posthog Events"
    participant Layer as "GTM dataLayer"
    participant GTM
    participant Destinations as "Analytics Destinations"

    User->>Auth: Open or interact with signup
    Auth->>Module: pushSignupStarted()
    Module->>Layer: Push signup_started
    Layer->>GTM: Evaluate matching trigger
    GTM->>Destinations: Route signup_started
    Auth->>Module: markPendingSignup()
    Auth->>Module: pushSignupCompleted(userId, email)
    Module->>Layer: Push signup_completed
    Layer->>GTM: Evaluate matching trigger
    GTM->>Destinations: Route signup_completed
    Auth->>Module: pushIdentify(userId, email)
    Module->>Layer: Push identify
    Layer->>GTM: Evaluate matching trigger
    GTM->>Destinations: Route identify
```

#### Signup Event Contracts

- `pushSignupStarted()` emits only `event: signup_started`.
- `pushSignupCompleted(userId, email?)` emits `event: signup_completed` and the OpenFrame `user_id`; `email` is included only when supplied.
- `pushIdentify({ userId?, email? })` emits `event: identify` and includes whichever identity fields are available.
- `userId` is the OpenFrame user identifier resolved from `/me`. It aligns Posthog and CRM identity after registration.
- The auth host does not require a `userId` because the account may not exist there yet; email can identify the anonymous session before the tenant account is available.

### Pending Signup Gating

Registration completion is not always observable at one synchronous point. Email registration can proceed through registration, login, and dashboard resolution, while SSO can leave the page for an OAuth provider. The module therefore stores a session-scoped marker when the server confirms registration.

```mermaid
flowchart TD
    Confirm["Server Confirms Registration"] --> Mark["markPendingSignup()"]
    Mark --> Storage["sessionStorage marker"]
    Storage --> Session["First Identified Session"]
    Session --> Consume["consumePendingSignup()"]
    Consume -->|"true once"| Complete["pushSignupCompleted()"]
    Consume -->|"false"| Login["Treat as Ordinary Login"]
```

`markPendingSignup()` is best-effort. If storage is unavailable, no marker is written and the completion event is intentionally skipped rather than risking an authentication failure. `consumePendingSignup()` removes the marker before returning success, so a single signup cannot produce repeated completion events in the same session.

### Sign-In-Required Clicks

`captureSignInRequiredClick()` records a click on the sign-in-required overlay directly through the GTM-loaded `window.posthog` instance. It does not use the `dataLayer`, because the click normally starts a cross-origin navigation and does not require a GTM trigger.

The event name is `sign_in_required_click`. Its payload is represented by `SignInRequiredClick`:

| Property | Type | Meaning |
| --- | --- | --- |
| `app_mode` | `string` | Application mode in which the overlay was shown. |
| `shell` | `string` | Hosting shell or runtime identifier. |
| `target_url` | `string \| null` | Destination of the attempted sign-in navigation, or null when no auth host is configured. |
| `fallback` | `boolean` | Whether the overlay displayed an error because there was no destination. |

The function returns without capturing when running in a native app shell, when `window` is unavailable, or when Posthog has not loaded. It requests `{ transport: 'sendBeacon' }` so the browser can transmit the event while the current page is being unloaded.

### Cross-Domain Session Handoff

`appendPosthogHandoff(url)` reads the live Posthog `distinct_id` and `session_id` from the GTM-loaded client. When at least one value exists, it replaces the destination URL's hash with URL-encoded handoff parameters:

- `distinct_id` continues the anonymous or identified Posthog identity.
- `session_id` continues the same session recording.

The values are placed in the fragment rather than the query string so they are not sent to the server or normally included in request logs. The function is a no-op when Posthog is unavailable and returns the original URL if URL parsing or SDK access fails.

```mermaid
sequenceDiagram
    participant Auth as "Shared Auth Host"
    participant Posthog
    participant Handoff as "Posthog Events"
    participant Tenant as "Tenant Dashboard"

    Auth->>Posthog: Read distinct_id and session_id
    Auth->>Handoff: appendPosthogHandoff(destination)
    Handoff->>Handoff: Add identifiers to URL hash
    Handoff->>Tenant: Navigate to handoff URL
    Tenant->>Posthog: Restore or continue analytics session
```

## Desktop Tenant-Origin Handling

Desktop applications run from a fixed Tauri origin, such as `tauri://localhost` or `http://tauri.localhost` on Windows. If Posthog receives those URLs unchanged, events from every tenant appear to originate from the same local host and cannot be filtered by tenant.

`moveToTenantOrigin(capture)` is intended for Posthog's `before_send` hook. It mutates the capture object in place and returns the same object. For each of `properties`, `$set`, and `$set_once`, it:

1. Computes the trusted web origin.
2. Rewrites URLs that begin with the current desktop bundle origin and have a valid path, query, or fragment boundary.
3. Rewrites bare host values only when their property key ends in `host` or `referring_domain` and the value equals the desktop bundle host.
4. Leaves unrelated strings and URLs unchanged.
5. Silently preserves the event if origin resolution or rewriting fails.

The trusted origin is selected as follows:

- While a user is signed in, use `runtimeEnv.tenantHostUrl()` when available.
- Before sign-in, or when the user is not yet available after reload, use `runtimeEnv.sharedHostUrl()`.

This avoids trusting a stale tenant host after sign-out. The desktop identity remains distinguishable through the separate `app_platform: desktop` event property; the URL rewrite is only for tenant attribution.

```mermaid
flowchart TD
    Capture["Posthog Capture"] --> SignedIn{{"Signed In?"}}
    SignedIn -->|"Yes"| TenantOrigin["Tenant Host URL"]
    SignedIn -->|"No"| SharedOrigin["Shared Host URL"]
    TenantOrigin --> Rewrite["Rewrite Desktop-Origin URLs"]
    SharedOrigin --> Rewrite
    Rewrite --> Preserve["Preserve Event and Return"]
    Capture --> Failure["Origin or URL Error"]
    Failure --> Preserve
```

### URL Rewrite Safety

The transformation checks the remainder after the desktop origin. This prevents a host such as `http://tauri.localhost.example` from being treated as the desktop origin merely because it starts with the same characters. Bare host replacement is additionally restricted by both the property key and exact host equality.

The transformation covers the three Posthog property containers that can carry page metadata:

- `properties`
- `$set`
- `$set_once`

Only string values are inspected. Other values are preserved unchanged.

## Failure And Privacy Characteristics

The module treats analytics as optional telemetry rather than a dependency of the product flow:

- Browser-only operations guard against server-side rendering with `typeof window === 'undefined'`.
- `dataLayer` initialization and pushes are wrapped in `try`/`catch`.
- Session storage access is wrapped in `try`/`catch`.
- Direct Posthog access checks that `capture`, `get_distinct_id`, and `get_session_id` are callable before invoking them.
- Native shells are excluded from the web-only sign-in-required event.
- URL construction and desktop origin rewriting fail closed by returning the original URL or capture.
- Cross-domain identifiers use a URL fragment instead of query parameters.

These safeguards mean analytics can be incomplete when a browser blocks storage, GTM has not loaded, a Posthog SDK is absent, or a URL is invalid. That tradeoff is intentional: signup, sign-in, and navigation must continue.

## Integration Checklist

When changing this module, verify the following integration points:

1. GTM contains triggers for `signup_started`, `signup_completed`, and `identify`.
2. Signup paths call `markPendingSignup()` after server-confirmed registration, including email and Google or Microsoft SSO paths.
3. The authenticated-session resolution calls `consumePendingSignup()` before emitting completion for the newly identified user.
4. Cross-origin authentication navigation applies `appendPosthogHandoff()` to the destination URL.
5. Desktop Posthog initialization registers `moveToTenantOrigin` as the `before_send` transformation.
6. Desktop events continue to include `app_platform: desktop` after origin rewriting.
7. Analytics failures do not escape into authentication, signup, or navigation code.

## Component Reference

| Component | Responsibility |
| --- | --- |
| `PostHogCapture` | Describes the Posthog capture fields that may contain page URLs or host metadata. |
| `SignInRequiredClick` | Types the diagnostic payload for sign-in-required overlay clicks. |
| `FUNNEL_EVENTS` | Canonical names for signup-start, signup-completion, and identify dataLayer events. |
| `pushSignupStarted()` | Emits the beginning of the signup funnel. |
| `pushSignupCompleted()` | Emits registration completion with the OpenFrame user identity. |
| `pushIdentify()` | Connects an anonymous session to available identity fields. |
| `markPendingSignup()` | Records that registration was confirmed and completion should be emitted later. |
| `consumePendingSignup()` | Reads and clears the one-shot registration marker. |
| `captureSignInRequiredClick()` | Captures the web overlay click directly through Posthog with beacon transport. |
| `appendPosthogHandoff()` | Carries Posthog identity and session values across auth and tenant origins. |
| `moveToTenantOrigin()` | Rewrites desktop-local page metadata to the appropriate web origin. |

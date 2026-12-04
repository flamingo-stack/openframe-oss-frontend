# Registration Attribution

The Registration Attribution module collects marketing, referral, and installation signals that accompany an OpenFrame registration. It preserves information that may disappear during navigation or a cross-domain handoff, converts it into the backend `Touchpoint` DTO shape, and provides equivalent payloads for password and single-sign-on registration flows.

The implementation is located in [`apps/web/src/lib/registration-attribution.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/registration-attribution.ts). It is used by the authentication flow and by an app-wide capture component. The module is intentionally best effort: unavailable cookies, blocked storage, malformed values, and unavailable analytics integrations do not prevent registration.

## Responsibilities

Registration Attribution has five responsibilities:

- Capture URL-based visits and advertising click identifiers before navigation removes them.
- Preserve cross-domain HubSpot and marketing-site Meta handoff values.
- Preserve desktop download and partner-referral context across the signup journey.
- Build a normalized, optional `Touchpoint` payload at submission time.
- Serialize the same payload into bare Spring-style query parameters for SSO continuation URLs.

## Architecture Overview

The module sits between browser state and the authentication API. Capture occurs during page loads, while collection occurs immediately before a request is made. The distinction is important: a registration may happen on a page that no longer contains the original campaign query parameters.

```mermaid
flowchart LR
    Browser["Browser page load"] --> Capture["captureAttributionFromUrl"]
    Capture --> Visits["Visit Attribution"]
    Capture --> Storage["Origin localStorage"]
    Capture --> Referral["Referral Cookie"]
    Pixels["Ad and analytics cookies"] --> Collect["Registration collectors"]
    Storage --> Collect
    Visits --> Collect
    Referral --> Collect
    Collect --> Normalize["normalizeAttribution"]
    Normalize --> Password["Password registration body"]
    Normalize --> Query["SSO continuation query"]
    Normalize --> Download["Download-link request"]
    Collect --> DataLayer["GTM dataLayer event"]
```

## Capture And Collection Lifecycle

### Capture Phase

`captureAttributionFromUrl()` is safe to run repeatedly and is called by the app-wide `RegistrationAttributionCapture` component. Each call:

1. Records the current arrival through `captureVisit({ visitUrls: !isAppShell() })`.
2. Reads a valid HubSpot handoff from `__hstc` and `__hsfp` URL parameters and stores its visitor token.
3. Chooses the current Meta click context from the marketing-site `fbc`, stored `fbc`, and visit attribution.
4. Captures a `?ref=` partner code through the referral-cookie mechanism.

The capture function also handles a user who submits before the normal capture effect has run: collection captures the current page once more before reading stored attribution.

### Collection Phase

`collectRegistrationAttribution()` is the registration-specific collector. It reads live cookies and stored visit data, creates a fresh event identifier, publishes that identifier to the GTM data layer, and adds `startedIn` when the signup began on the web rather than inside an app shell.

`collectTouchpoint()` produces the same attribution signals without `eventId`. This is intended for the “Send me download link” flow, where there is no registration conversion event to pair with a pixel event.

### Normalization Phase

`normalizeAttribution()` recursively removes blank strings, non-finite numbers, unsupported values, and empty objects. The result follows an “omit, never send empty” contract. It returns `undefined` when no usable value remains.

```mermaid
flowchart TD
    Start["Registration submission"] --> Read["Read cookies, storage, URL, and visits"]
    Read --> Event["Generate eventId for registration"]
    Event --> Started["Add startedIn when applicable"]
    Started --> Clean["Recursively remove blank values"]
    Clean --> Any{{"Any attribution remains?"}}
    Any -->|"yes"| Body["Return Touchpoint"]
    Any -->|"no"| Empty["Return undefined"]
```

## Data Model

### Touchpoint

`Touchpoint` is the top-level payload. Every property is optional so callers can send only signals that were actually observed.

| Field | Source | Purpose |
| --- | --- | --- |
| `fbc` | `_fbc` cookie, stored handoff, URL handoff, or visit data | Meta click context; the complete value is retained. |
| `fbp` | `_fbp` cookie | Meta browser identifier. |
| `hutk` | Stored marketing-site handoff, URL handoff, or `hubspotutk` cookie | HubSpot visitor token. |
| `rdtUuid` | `_rdt_uuid` cookie | Reddit browser identifier. |
| `eventId` | Generated at registration collection time | Shared identifier for browser/server conversion deduplication. |
| `ref` | `of_ref` cookie or sanitized `ref` URL parameter | Partner referral code. |
| `downloadId` | Valid UUID received from the desktop shell | Installer/download attribution. |
| `heardFrom` | Desktop app signup answer | User-provided acquisition source. |
| `heardFromOther` | Desktop app signup answer | Free-text explanation for `other`. |
| `startedIn` | Signup handoff storage | Application in which the browser signup began. |
| `firstVisit` | Visit Attribution storage | First captured arrival and its campaign context. |
| `lastVisit` | Visit Attribution storage | Most recent captured arrival. |
| `latestClicks` | Visit Attribution storage | Most recent click identifier for each supported ad platform. |

### TouchpointVisit

`TouchpointVisit` translates the visit module's snake-case fields into backend DTO names. It may contain UTM fields, `fbclid`, `gclid`, `gbraid`, `wbraid`, `rdtCid`, `liFatId`, `referrer`, `landingUrl`, and `landedAt`.

`referrer` and `landingUrl` are reduced to the origin and pathname by the visit-attribution layer. App shells do not record a normal referrer or landing page because their page is a bundle URL rather than a web arrival.

### TouchpointClicks

`TouchpointClicks` groups the latest click per supported platform:

- `meta.fbclid`
- `google.gclid`
- `reddit.rdtCid`
- `linkedin.liFatId`

Each click also carries `clickedAt` as epoch milliseconds. The module maps platform-specific visit fields into these backend names rather than exposing the internal `ClickPlatform` representation.

### StoredAttributionEntry

Local-storage values are stored as `{ v, t }`, where `v` is the captured string and `t` is its capture time in epoch milliseconds. HubSpot handoff tokens, marketing-site `fbc`, and desktop download identifiers use this format and a 90-day validity window. Expired, malformed, or corrupted entries are removed when read.

Visit and click retention is owned by the Visit Attribution module. Partner referrals use a cookie because the referral begins on one subdomain and is redeemed on another; origin-scoped localStorage cannot cross that boundary.

## Attribution Sources And Precedence

### Meta

The collector reads `_fbc`, `_fbp`, and the marketing-site `fbc` handoff. `pickFbc` selects the value representing the latest click among the available sources. The full `_fbc` value is sent; it is never truncated.

### HubSpot

A valid cross-domain handoff requires a well-formed `__hstc` value alongside `__hsfp`. The second dot-separated `__hstc` segment must be a 32-character hexadecimal HubSpot token. The marketing-site token is preferred over a local `hubspotutk` cookie because the marketing site owns the visitor identity that led to signup.

### Visit And Click Attribution

Visit Attribution captures URL parameters on every page load and retains first visit, last visit, and per-platform latest-click state. Supported URL signals include UTM parameters, Meta, Google, Reddit, and LinkedIn click identifiers. The current page is captured at collection time as a safeguard for direct signup arrivals.

### Partner Referral

`captureReferralFromUrl()` validates and writes the referral cookie, while `readReferralCode()` reads it for submission. The URL value is a fallback for a direct signup-page submission that occurs before the capture effect writes the cookie. The referral policy is last-touch and uses the same 90-day window described by the referral-cookie mechanism.

### Desktop Download

`storeDownloadId()` accepts only a lowercase-normalized UUID. Invalid values are ignored. `hasStoredDownloadId()` reports whether a non-expired value is available, and collection reads the value as `downloadId`. The latest valid handoff wins.

### Signup Origin

The `startedIn` value is read only for web registrations. App-shell requests already identify their originating application, so `collectRegistrationAttribution()` deliberately omits this field when `isAppShell()` is true.

## Registration And SSO Integration

The authentication hook calls `collectRegistrationAttribution()` while preparing registration data. Password registration can include the normalized object directly. SSO continuation uses `appendAttributionQueryParams()` to flatten the same object into `URLSearchParams`.

Nested properties use dot notation, for example `firstVisit.utmSource` and `latestClicks.meta.clickedAt`. Keys are intentionally unprefixed because the receiving Spring `@ModelAttribute Touchpoint` binds the DTO fields directly. Adding a wrapper prefix would leave the parameters unbound and silently lose attribution.

```mermaid
sequenceDiagram
    participant Page as Signup Page
    participant Capture as Capture Component
    participant Store as Browser State
    participant Auth as Authentication Hook
    participant Attr as Registration Attribution
    participant API as Registration API

    Page->>Capture: Mount on page load
    Capture->>Attr: captureAttributionFromUrl()
    Attr->>Store: Save visits and handoff values
    Page->>Auth: Submit signup
    Auth->>Attr: collectRegistrationAttribution()
    Attr->>Store: Read cookies and retained values
    Attr-->>Auth: Normalized Touchpoint
    Auth->>API: Send body or flattened SSO parameters
```

## Event Deduplication

A registration collection creates one event identifier using `crypto.randomUUID()` when available. If that API is unavailable, the module falls back to a timestamp and random suffix. The identifier is pushed to `window.dataLayer` as an `openframe_registration` event with `metaEventId`.

The Meta pixel can read `metaEventId` and use it as its `eventID`. The same identifier in the registration payload allows the server-side conversion and browser-side pixel event to be treated as one conversion. Failure to initialize the data layer is ignored because analytics must not block signup.

## Error And Runtime Behavior

- Server-side calls return `undefined` without reading browser state.
- Cookie decoding failures are contained by the cookie reader.
- Invalid URL parsing, malformed JSON, blocked storage, and storage quota errors are ignored.
- Expired local-storage entries are deleted and do not participate in attribution.
- Blank strings and empty nested objects are removed before transport.
- Analytics and referral capture failures do not fail the registration request.
- Attribution is observational; it must not be treated as authorization, identity proof, or a required API input.

## Extension Guidance

When adding a field, update all relevant layers together:

1. Add the optional property to `Touchpoint`, `TouchpointVisit`, or `TouchpointClicks`.
2. Add source capture and validation rules.
3. Update precedence and expiry behavior in the module comments and implementation.
4. Update `VISIT_FIELD_TO_DTO` when translating a Visit Attribution field.
5. Ensure `normalizeAttribution()` still removes empty values.
6. Confirm password and SSO flows use the same normalized field set.
7. Confirm the backend `Touchpoint` DTO accepts the exact names and nested paths.

Do not introduce a required attribution field or make storage and analytics failures fatal to authentication.

## Operational Summary

Registration Attribution is a browser-side bridge between campaign discovery and account creation. Its durable state is deliberately split by lifetime and scope: cookies for pixel identifiers, localStorage for same-origin handoffs and visits, a shared referral cookie for cross-subdomain referrals, and live URL reads for race-free direct arrivals. At submission, these sources converge into one normalized DTO, with an optional event identifier for conversion deduplication.

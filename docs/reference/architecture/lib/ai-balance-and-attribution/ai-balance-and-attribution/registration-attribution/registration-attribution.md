# Registration Attribution

The Registration Attribution sub-module assembles browser and desktop-signup signals into the backend-facing `Touchpoint` contract.

## Core Components

- `Touchpoint` contains cookies, referral data, download context, signup origin, visits, and latest clicks.
- `TouchpointVisit` maps visit fields into backend names such as `utmSource` and `landingUrl`.
- `TouchpointClicks` groups the latest Meta, Google, Reddit, and LinkedIn identifiers.
- `StoredAttributionEntry` stores a value and capture timestamp for localStorage-backed handoffs.

## Collection Pipeline

```mermaid
flowchart TD
    Page["Page Load"] --> Capture["Capture URL And Visit Signals"]
    Capture --> Store["Cookies And Local Storage"]
    Store --> Collect["Collect At Registration"]
    Collect --> Normalize["Remove Blank And Invalid Values"]
    Normalize --> Body["Password Request Body"]
    Normalize --> Sso["Flattened SSO Query Parameters"]
```

`captureAttributionFromUrl` records visits, HubSpot handoffs, Meta `fbc`, and partner referrals. `collectRegistrationAttribution` reads live cookies and retained values, creates an event identifier, and includes `startedIn` only for web registrations. `collectTouchpoint` omits the event identifier for download-link requests.

## Transport Rules

`normalizeAttribution` recursively enforces an omit-empty contract. `appendAttributionQueryParams` emits bare keys and dot-separated nested keys, for example `firstVisit.utmSource` and `latestClicks.meta.clickedAt`, so the backend model binder can populate `Touchpoint` directly.

The event identifier is also published to the GTM data layer as `metaEventId`, allowing browser and server conversion events to be deduplicated. Storage, cookie, JSON, and analytics failures are non-fatal. The source implementation is `apps/web/src/lib/registration-attribution.ts`.

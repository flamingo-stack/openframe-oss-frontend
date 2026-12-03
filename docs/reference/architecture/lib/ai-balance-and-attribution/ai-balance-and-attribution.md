# Ai Balance And Attribution

The Ai Balance And Attribution module contains two related browser-side concerns:

- It derives one consistent visual tone for AI token balance surfaces.
- It captures, persists, normalizes, and serializes marketing attribution for registration and download-link flows.

The module is located under `apps/web/src/lib`. Its implementation is intentionally framework-light: the balance logic is pure TypeScript, while attribution uses browser URL, cookie, localStorage, and data-layer boundaries. The module does not make network requests itself. Registration and API layers consume the resulting value objects.

## Purpose And Responsibilities

The module provides:

1. A shared balance-state contract for the paid-token card, explanatory balance block, and app-wide balance bar.
2. Auto Top-Up threshold resolution with a safe fixed fallback.
3. Registration attribution DTOs whose field names match the backend contract.
4. Visit and click attribution storage with first-touch, last-touch, latest-click, expiry, and handoff semantics.
5. Validation and omission of blank or invalid values before they cross an API boundary.
6. Query-string serialization for SSO continuation, including nested Spring-style property paths.
7. Meta event deduplication support through a generated event identifier published to the GTM data layer.

## Module Structure

The implementation is divided into three focused areas. Detailed documentation for every generated child is linked below:

- [Ai Balance Tone](ai-balance-and-attribution/ai-balance-tone/ai-balance-tone.md) defines token thresholds, exhaustion, and display tone.
- [Registration Attribution](ai-balance-and-attribution/registration-attribution/registration-attribution.md) assembles browser signals into the backend-facing `Touchpoint` shape.
- [Visit Attribution](ai-balance-and-attribution/visit-attribution/visit-attribution.md) records visits and advertising clicks and handles cross-site handoffs.

## Architecture Overview

```mermaid
flowchart TD
    BalanceInput["Free Grant And Purchased Balance"] --> BalanceTone["Ai Balance Tone"]
    TopUp["Auto Top-Up Settings"] --> Threshold["Low Token Threshold"]
    Threshold --> BalanceTone
    BalanceTone --> BalanceSurfaces["Shared Balance Surfaces"]

    URL["Landing URL And Query Parameters"] --> VisitCapture["Visit Attribution Capture"]
    Referrer["Document Referrer"] --> VisitCapture
    Handoff["Cross-Site Handoff Parameters"] --> VisitCapture
    Cookies["Marketing Cookies"] --> Registration["Registration Attribution"]
    VisitCapture --> Registration
    LocalStorage["Attribution Local Storage"] --> VisitCapture
    Registration --> PasswordFlow["Registration Request Body"]
    Registration --> SsoFlow["SSO Continue Query Parameters"]
    Registration --> DataLayer["GTM Data Layer Event"]
```

## Balance-State Model

The balance path answers a single UI question: should the application show a normal, warning, or error state?

1. The free grant is checked first.
2. While free tokens remain, the tone is `default`, regardless of purchased balance.
3. Once the grant is exhausted, no purchased tokens produces `error`.
4. Otherwise, purchased tokens at or below the effective low-token threshold produce `warning`.
5. An explicitly unknown threshold (`null`) suppresses the warning rather than producing a transient false warning.

This ordering prevents a workspace with an untouched free grant and zero purchased tokens from appearing depleted.

## Attribution Lifecycle

```mermaid
sequenceDiagram
    participant Visitor
    participant Browser
    participant Storage
    participant Registration
    participant Backend

    Visitor->>Browser: Open a sourced or referred page
    Browser->>Storage: Capture visit and latest click signals
    Browser->>Storage: Merge valid cross-site handoff data
    Visitor->>Registration: Submit password or SSO signup
    Registration->>Browser: Read cookies, URL signals, and stored attribution
    Registration->>Browser: Normalize blank and invalid values
    Registration->>Backend: Send Touchpoint data
    Browser->>Backend: Registration request carries event id
```

Attribution is best-effort analytics data. Storage failures, unavailable GTM, malformed legacy entries, and unsupported browser APIs are swallowed so they cannot block signup.

## Storage And Retention

Attribution entries use the `of_attr_` localStorage namespace and are timestamped. Visits, clicks, HubSpot handoffs, and desktop download identifiers are considered usable for 90 days. Expiration is enforced when an entry is read because localStorage has no native expiration. Invalid JSON, invalid shapes, and expired values are removed when encountered.

Safari Intelligent Tracking Prevention can shorten script-writable storage retention. The implementation accepts that limitation and continues without failing the user flow.

## Data Contracts

The most important public shapes are:

- `AiBalanceInput`, `AiBalanceTone`, and `AutoTopUpThreshold` for balance presentation.
- `Touchpoint`, `TouchpointVisit`, and `TouchpointClicks` for registration attribution.
- `Visit`, `Click`, and `VisitAttribution` for persisted visit history and click state.

The registration DTO uses camelCase names such as `firstVisit`, `landingUrl`, and `latestClicks`, while URL handoffs use the explicitly documented parameter names such as `first_visit.landing_url` and `latest_clicks.meta.fbclid`. Keeping these mappings centralized prevents silent backend binding failures.

## Integration Boundaries

### Browser Boundary

The attribution implementation checks for a browser before accessing `window`, `document`, cookies, localStorage, or the data layer. Server rendering therefore returns empty or undefined attribution rather than throwing.

### App-Shell Boundary

Desktop app shells do not have a meaningful external referrer or browser landing page. Shell capture can retain source query parameters but omits referrer and landing-page fields. The shell's own request identifies the originating app, so browser-only `startedIn` data is not sent from a shell.

### Backend Boundary

`normalizeAttribution` enforces an omit-empty contract recursively. `appendAttributionQueryParams` emits bare top-level keys and dot-separated nested keys so a Spring `@ModelAttribute Touchpoint` can bind them. Empty strings, non-finite numbers, malformed identifiers, and empty nested objects are excluded.

## Operational Invariants

- All balance surfaces must use the same tone calculation.
- A warning must never appear before the free grant is exhausted.
- A known zero or negative purchased balance after exhaustion is an error.
- The latest valid attribution wins for last-touch signals, while first-touch data remains older when appropriate.
- A repeated page URL is captured only once during a page load.
- A handoff is merged by timestamp and is not treated as a new arrival when it uses structured handoff parameters.
- Attribution loss must never prevent registration.
- Generated event identifiers are shared with GTM so browser and server Meta events can be deduplicated.

## Maintenance Guidance

When changing the attribution format, update both the capture and collection paths and preserve the backend DTO names. The visit-attribution implementation is intentionally shared byte-for-byte with the corresponding marketing frontend; changes should be coordinated in both copies. When changing a threshold or tone rule, verify all three balance surfaces together so they cannot display conflicting states.

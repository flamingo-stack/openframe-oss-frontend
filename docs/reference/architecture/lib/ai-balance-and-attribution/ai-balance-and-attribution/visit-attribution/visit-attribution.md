# Visit Attribution

The Visit Attribution sub-module preserves first-touch, latest-touch, and per-platform click context across page loads and OpenFrame-owned site handoffs.

## Core Components

- `Visit` stores one complete arrival snapshot and its epoch timestamp.
- `Click` stores a platform click identifier and the earliest known time for that identifier.
- `VisitAttribution` aggregates optional `firstVisit`, optional `lastVisit`, and `latestClicks`.
- `StoredEntry` defines the timestamped localStorage envelope.

## Capture Model

```mermaid
flowchart TD
    Address["Current Address"] --> Handoff{"Structured Handoff?"}
    Handoff -->|"Yes"| Merge["Merge By Time And Visit Type"]
    Handoff -->|"No"| Arrival["Inspect Query And Referrer"]
    Arrival --> Record["Record Visit And Clicks"]
    Merge --> Storage["of_attr_ Local Storage"]
    Record --> Storage
```

`captureVisit` is idempotent for each URL during a page load. A sourced arrival contains UTM or click parameters, and the first page load may also contribute an external referrer and sanitized landing URL. Direct visits are retained only when no better sourced visit exists. `firstVisit` keeps the older qualifying record, while `lastVisit` keeps the newer one.

## Clicks And Handoffs

The supported click platforms are Meta (`fbclid`), Google (`gclid`), Reddit (`rdt_cid`), and LinkedIn (`li_fat_id`). A newer identifier replaces an older identifier for the same platform; repeated observations of the same identifier preserve its earliest timestamp. Structured handoffs use `first_visit.*`, `last_visit.*`, and `latest_clicks.*` parameters and are merged rather than treated as new arrivals.

Visits and clicks expire after 90 days. URLs are sanitized and capped at 2,048 characters, timestamps cannot be future-dated, and sign-in or OpenFrame-owned referrers are excluded from external attribution. Legacy per-field storage is migrated lazily. Browser storage failures are ignored so analytics cannot block signup. The source implementation is `apps/web/src/lib/visit-attribution.ts`.

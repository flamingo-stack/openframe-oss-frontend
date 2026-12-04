# Visit Attribution

The Visit Attribution module preserves marketing and referral context across page loads, authentication flows, and links between OpenFrame-owned sites. It records the first meaningful visit, the latest meaningful visit, and the latest click identifier for each supported advertising platform in browser `localStorage`.

The module is implemented in [`apps/web/src/lib/visit-attribution.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/visit-attribution.ts). It is designed to run in a browser, but its read API is safe to call during server-side rendering because browser-only work is skipped when `window` is unavailable.

## Responsibilities

Visit Attribution has five primary responsibilities:

- Capture source parameters, external referrers, and sanitized landing URLs.
- Keep first-touch and latest-touch visit records without mixing data from separate arrivals.
- Track the latest click identifier for Meta, Google, Reddit, and LinkedIn.
- Transfer attribution between OpenFrame-owned origins through query-string handoffs.
- Expire, validate, and migrate browser-stored attribution data without making analytics failures affect application behavior.

It is an analytics support module rather than an access-control or billing component. Storage failures, malformed values, and unavailable browser APIs are intentionally treated as non-fatal conditions.

## Architecture Overview

The module sits at the boundary between a page URL, the browser document, local storage, and downstream signup or download flows that read the resulting attribution object.

```mermaid
flowchart LR
    PageLoad["Page Load"] --> Capture["captureVisit()"]
    Capture --> Handoff["Handoff Query"]
    Capture --> Arrival["Source Or Referrer Arrival"]
    Capture --> Direct["Direct Visit"]
    Handoff --> Merge["Merge By Time And Visit Type"]
    Arrival --> Record["Record Visit And Clicks"]
    Direct --> Record
    Merge --> Storage["Browser Local Storage"]
    Record --> Storage
    Storage --> Read["readVisitAttribution()"]
    Read --> Consumer["Signup Or Download Consumer"]
```

The module depends on two platform utilities from the shared OpenFrame frontend library:

- `hostOf` extracts a hostname from a referrer.
- `getPlatformByHostname` and `toRegistrableBaseDomain` identify OpenFrame-owned domains and platforms.
- `sanitizeLandingUrl` reduces URL values to safe landing-page representations before they are stored or transmitted.

These utilities are imported from the pinned `@flamingo-stack/openframe-frontend-core` package. The package version consumed by this repository is recorded in the repository ecosystem metadata.

## Data Model

### Visit

A `Visit` contains a complete arrival snapshot:

| Field | Type | Description |
| --- | --- | --- |
| `fields` | `VisitFields` | Source parameters, referrer, and landing URL captured together. |
| `landedAt` | number | Epoch milliseconds for the arrival. |

`VisitFields` may contain the following source parameters:

- `utm_source`
- `utm_medium`
- `utm_campaign`
- `utm_content`
- `utm_term`
- `fbclid`
- `gclid`
- `gbraid`
- `wbraid`
- `rdt_cid`
- `li_fat_id`
- `referrer`
- `landing_url`

The URL fields are sanitized and limited to 2,048 characters. Source values are trimmed, and empty strings are omitted.

### Click

A `Click` contains an advertising platform identifier and the time it was first observed:

| Field | Type | Description |
| --- | --- | --- |
| `id` | string | Platform-specific click identifier. |
| `clickedAt` | number | Epoch milliseconds associated with the click. |

The supported platform mapping is:

| Platform | Query parameter |
| --- | --- |
| Meta | `fbclid` |
| Google | `gclid` |
| Reddit | `rdt_cid` |
| LinkedIn | `li_fat_id` |

`gbraid` and `wbraid` remain visit fields, but they do not have separate entries in `latestClicks`.

### Visit Attribution

`VisitAttribution` is the public aggregate returned by `readVisitAttribution()`:

```typescript
interface VisitAttribution {
  firstVisit?: Visit;
  lastVisit?: Visit;
  latestClicks: Partial<Record<ClickPlatform, Click>>;
}
```

`firstVisit` and `lastVisit` are optional because no qualifying visit may have been captured, storage may be unavailable, or all stored records may have expired. `latestClicks` is always present and defaults to an empty object.

## Capture Lifecycle

`captureVisit({ visitUrls })` is the main entry point. It is safe to call repeatedly for the same browser address during one page load. The module keeps a process-local set of already captured URLs and ignores duplicates.

```mermaid
flowchart TD
    Start["captureVisit()"] --> Browser{{"Browser Available?"}}
    Browser -->|"No"| Stop["Return"]
    Browser -->|"Yes"| Address["Read Current Address"]
    Address --> Duplicate{{"Address Already Captured?"}}
    Duplicate -->|"Yes"| Stop
    Duplicate -->|"No"| Handoff{{"Handoff Parameters Present?"}}
    Handoff -->|"Yes"| Merge["Merge Handoff"]
    Handoff -->|"No"| Inspect["Inspect Source And Referrer"]
    Inspect --> Arrival{{"Qualifying Arrival?"}}
    Arrival -->|"No"| Stop
    Arrival -->|"Yes"| Save["Record Visit And Clicks"]
    Merge --> Stop
    Save --> Stop
```

### Page Load Semantics

The first captured address in a page load may use `document.referrer`. Later client-side navigations do not reuse that referrer. They count as arrivals only when their own URL contains source parameters or handoff information.

Call `startPageLoad()` when a test needs to reset this page-load boundary. In a real browser, navigation naturally creates a new module instance and therefore a new capture set.

### Direct Visits

A direct visit has no UTM value, click identifier, or external referrer. Direct visits are kept only when no better attribution exists:

- A direct visit can initialize `firstVisit` and `lastVisit` when neither exists.
- A later sourced arrival replaces a direct `firstVisit`.
- A later sourced arrival replaces a direct `lastVisit`.
- A direct visit does not overwrite an existing sourced visit.

This prevents a later untagged navigation from erasing useful campaign attribution.

### Sourced Arrivals

An arrival is sourced when its URL contains at least one supported source parameter, or when the first page load has an external referrer. A sourced arrival stores all fields observed on that page together with the capture time.

The module does not combine fields from separate arrivals. For example, a campaign from one page and a referrer from another page remain separate visits rather than becoming one synthetic record.

A reload of the same arrival preserves the original `lastVisit` time when all visit fields match. A new arrival with different fields updates `lastVisit`.

## First And Latest Visits

The visit-selection rules are intentionally asymmetric:

| Record | Replacement rule |
| --- | --- |
| `firstVisit` | Keeps the oldest qualifying visit, except that a sourced arrival outranks a direct visit. |
| `lastVisit` | Keeps the newest qualifying visit, except that a sourced arrival outranks a direct visit. |

The same ranking logic is also used when merging visits received through a handoff. A sourced visit is considered better than a direct visit; otherwise, age determines whether the older or newer record wins.

```mermaid
flowchart LR
    Candidate["Candidate Visit"] --> Kind["Direct Or Sourced"]
    Stored["Stored Visit"] --> Kind
    Kind --> Rank["Sourced Visits Outrank Direct Visits"]
    Rank --> FirstRule["First Visit Keeps Older Winner"]
    Rank --> LastRule["Last Visit Keeps Newer Winner"]
    FirstRule --> First["firstVisit"]
    LastRule --> Last["lastVisit"]
```

## Click Attribution

When a visit contains a supported platform click identifier, `recordArrival` stores it under a platform-specific key. `keepClick` applies these rules:

- A newer identifier for the same platform replaces the stored identifier.
- The same identifier keeps its earliest observed timestamp.
- A later observation of an existing identifier cannot make it appear newer.
- Click entries expire independently from visits.

This produces one latest click per platform while preserving the earliest time known for that identifier.

### Meta `_fbc` Handling

`parseFbc` validates Meta's `_fbc` format before it is used:

```text
fb.<subdomain index>.<click time>.<fbclid>
```

The parser requires a value of at most 512 characters and accepts only the expected numeric and identifier characters. Invalid or oversized values return `undefined`.

`pickFbc` selects the `_fbc` value naming the latest known Meta click. It considers:

- `fbclid` in `firstVisit`.
- `fbclid` in `lastVisit`.
- The stored Meta click.
- Valid `_fbc` values supplied to the function.

For a click identifier observed in several places, the earliest known click time is used. Among `_fbc` values naming the selected click, the earliest valid value is returned. If no supplied `_fbc` names a known click, the function returns `undefined` so the backend can construct one from the stored Meta click.

## Cross-Origin Handoffs

OpenFrame-owned sites can transfer attribution by adding structured query parameters to links. `toVisitHandoffParams` serializes the current aggregate into these groups:

- `first_visit.*`
- `last_visit.*`
- `latest_clicks.<platform>.*`

A handoff includes each visit's fields and `landed_at`, plus each click's identifier and `clicked_at`.

```mermaid
sequenceDiagram
    participant Origin as Marketing Origin
    participant HandoffLink as Handoff Link
    participant Signup as Signup Origin
    participant Store as Browser Storage
    Origin->>Origin: Read current attribution
    Origin->>HandoffLink: Add first_visit, last_visit, and latest_clicks parameters
    HandoffLink->>Signup: Navigate with attribution query
    Signup->>Signup: Detect handoff parameters
    Signup->>Store: Merge visits by ranking and clicks by time
    Signup->>Store: Ignore flat arrival parameters in the structured handoff
```

### Handoff Detection

`isVisitHandoffParam` recognizes parameters beginning with one of the three handoff prefixes. `readHandoffQuery` then validates each timestamp and field:

- Timestamps must be decimal digits, must not be in the future, and must be within the 90-day window.
- Visit URLs are sanitized and capped at 2,048 characters.
- Referrers belonging to an OpenFrame-owned site or recognized sign-in provider are omitted from the received visit.
- Invalid visit groups are ignored rather than partially fabricated.

A structured handoff is merged, not treated as a new arrival. Its flat query parameters are intentionally ignored because the sending origin already captured the real landing page and referrer.

### Legacy Flat Handoffs

Older links may contain only flat `referrer` and `landing_url` parameters. When no structured handoff is present, these values are treated as arrival context. This preserves compatibility with older sites while allowing newer sites to transfer complete first-touch, latest-touch, and click records.

## Storage And Expiry

All entries use the `of_attr_` prefix. The principal keys are:

| Logical entry | Storage key |
| --- | --- |
| First visit | `of_attr_first_visit` |
| Last visit | `of_attr_last_visit` |
| Meta click | `of_attr_click_meta` |
| Google click | `of_attr_click_google` |
| Reddit click | `of_attr_click_reddit` |
| LinkedIn click | `of_attr_click_linkedin` |

Each entry is stored as an object containing a value and timestamp:

```json
{
  "v": "stored value",
  "t": 1700000000000
}
```

Expiry is enforced when an entry is read. A record is live when its timestamp is finite and no more than 90 days old. Expired, malformed, or non-object entries are removed. Because browser `localStorage` has no native expiry mechanism, no cleanup occurs until the relevant key is read.

The implementation catches storage read, write, and removal errors. A blocked, full, or unavailable `localStorage` instance disables attribution persistence but does not interrupt the user flow.

Safari Intelligent Tracking Prevention may reduce script-writable storage retention to approximately seven days. The module accepts this browser limitation.

## Legacy Migration

`migrateLegacyEntries` upgrades the previous one-entry-per-parameter format. Legacy keys were stored under names such as `of_attr_utm_source` and `of_attr_gclid`.

Migration performs the following steps:

1. Read each legacy field using the normal expiry and validation rules.
2. Remove the legacy entry.
3. Combine valid fields into one visit.
4. Use the earliest legacy timestamp as the visit timestamp.
5. Initialize both first and last visits only when those records do not already exist.
6. Convert platform click fields into platform click records using their individual timestamps.

Migration runs before reads and captures, making the format transition lazy and local to the browser that still contains old entries.

## Public API

### `captureVisit`

```typescript
captureVisit({ visitUrls: boolean }): void
```

Captures the current address once per page-load URL. Set `visitUrls` to `true` for web pages where referrer and landing-page attribution should be recorded. Set it to `false` for non-web application shells or bundle URLs; source parameters may still be recorded, but URL fields and direct visits are not.

### `readVisitAttribution`

```typescript
readVisitAttribution(): VisitAttribution
```

Returns the currently live first visit, last visit, and per-platform latest clicks. On the server, it returns an empty attribution object.

### `toVisitHandoffParams`

```typescript
toVisitHandoffParams(attribution: VisitAttribution): [string, string][]
```

Serializes attribution into query-parameter pairs suitable for appending to a link. It does not construct a URL or encode the final query string; the caller should use standard URL and `URLSearchParams` APIs.

### `isVisitHandoffParam`

```typescript
isVisitHandoffParam(name: string): boolean
```

Reports whether a query-parameter name belongs to the structured handoff namespace.

### `parseFbc`

```typescript
parseFbc(value: string | undefined): Click | undefined
```

Validates and parses a Meta `_fbc` value into a click identifier and timestamp.

### `pickFbc`

```typescript
pickFbc(values: readonly (string | undefined)[], attribution: VisitAttribution): string | undefined
```

Chooses the valid `_fbc` value associated with the latest known Meta click, using the earliest known timestamp for that click.

### `startPageLoad`

```typescript
startPageLoad(): void
```

Clears the in-memory captured-address set. It is primarily useful for tests and page-load simulation.

## Security And Data-Quality Boundaries

The module applies several boundaries before data is persisted or handed off:

- Landing pages and referrers are reduced through `sanitizeLandingUrl`, so raw query tokens are not retained in URL fields.
- Only HTTP(S)-style sanitized page URLs are accepted by the shared utility.
- URLs longer than 2,048 characters are dropped rather than truncated.
- Sign-in provider referrers are excluded so authentication redirects are not misclassified as marketing sources.
- OpenFrame-owned referrers are excluded from external-referral attribution.
- Handoff timestamps cannot be future-dated and cannot exceed the retention window.
- Invalid storage JSON and malformed timestamps are discarded.
- Attribution values are analytics data; failure to persist them never blocks navigation or signup.

## Operational Flow Example

A typical multi-site journey behaves as follows:

1. A visitor opens a marketing page containing `utm_source` and `fbclid`.
2. The marketing page records a sourced `firstVisit`, `lastVisit`, and Meta click.
3. The visitor follows a link to the signup origin carrying structured handoff parameters.
4. The signup origin recognizes the handoff and merges the records by timestamp and visit quality.
5. Internal navigation does not create a new arrival unless the destination URL contains source information.
6. A later campaign click updates `lastVisit` and the relevant platform click while preserving the original first sourced visit when it still outranks the candidate.
7. After 90 days, reads remove and omit expired records.

## Testing Considerations

Tests should cover both the public behavior and browser boundary conditions:

- Server-side calls return an empty attribution object without accessing browser globals.
- Repeated capture of one URL records it only once.
- The first page load can use the document referrer; later client-side URLs cannot reuse it.
- Direct visits do not replace sourced visits.
- A reload of identical fields does not advance `lastVisit`.
- Different arrivals remain separate and update `lastVisit` correctly.
- Structured handoffs merge rather than create a new arrival.
- Invalid, future, expired, oversized, and malformed handoff values are ignored.
- Same-platform click identifiers preserve the earliest time for an unchanged identifier.
- Legacy entries migrate and are removed.
- Storage exceptions do not escape the public API.
- Meta `_fbc` parsing rejects malformed and oversized values and selects the correct known click.

## Source And Maintenance Notes

This file is intentionally documented as a cross-origin contract. The corresponding attribution implementation is also maintained in the marketing frontend, where it uses the same local-storage keys and handoff parameter names. Changes to field names, retention rules, serialization, or ranking behavior must remain compatible across both origins.

When modifying this module, verify the following contracts together:

- The `VISIT_SOURCE_PARAMS` and `VISIT_FIELDS` lists.
- The `CLICK_PLATFORMS` mapping.
- The structured handoff prefixes and timestamp field names.
- The storage prefix and logical keys.
- The URL sanitization and length limits.
- The 90-day expiry window.
- The consumer expectations for `fbc`, first visit, last visit, and latest clicks.

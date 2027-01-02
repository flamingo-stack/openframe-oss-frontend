# Trust Center Types

The Trust Center Types module is the server-safe contract for the OpenFrame Trust Center. It defines the public payload exchanged between the hub's Trust Center projection and the frontend Trust Center page, together with the shared vocabulary for compliance frameworks, controls, documents, subprocessors, AI practices, monitoring, navigation, and URLs.

The module is supplied by the OpenFrame OSS Library package `@flamingo-stack/openframe-frontend-core` and is consumed by this repository's web application. Its source is [`trust-center.ts` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/trust-center.ts).

## Purpose And Scope

The module has three responsibilities:

- Define the public-safe Trust Center data model.
- Centralize display vocabulary and deterministic rules used by the page, chat card, SEO output, and PDF generation.
- Provide URL and controls-search helpers so every surface constructs links and filters data consistently.

The module deliberately does not contain React, DOM, persistence, or API-fetching code. Publication policy remains hub-side. The wire contract exposes only passing controls, publishable percentages, and public-safe metadata; it does not model totals, failing controls, owners, people, or remediation text.

## Architecture Overview

```mermaid
flowchart TD
    Vanta["Vanta Trust Center Data"] --> Projection["Hub Trust Center Projection"]
    Projection --> Contract["Trust Center Types Contract"]
    Contract --> Page["Trust Center Page"]
    Contract --> Chat["Chat Card And Mapper"]
    Contract --> Pdf["PDF Generation"]
    Contract --> Embed["Embedded Trust Center"]
    Contract --> Controls["Controls Endpoint Response"]
```

The dependency is published by OpenFrame OSS Library and pinned by this application through the frontend-core package. Runtime data is projected by the hub, while this module supplies the types and pure functions used to interpret that data.

## Public Data Model

### Trust Center Public Payload

`TrustCenterPublic` is the aggregate response used by the main Trust Center page. It contains:

| Field | Meaning |
| --- | --- |
| `frameworks` | Frameworks listed by the company's Vanta Trust Center, including monitoring state and optional completion percentage. |
| `controlDomains` | Published control domains and their passing controls. |
| `policies` | Names of approved policies only. |
| `documents` | Public or request-only Trust Center resources. |
| `subprocessors` | Subprocessors, purposes, descriptions, locations, URLs, and optional site icons. |
| `aiPractices` | AI-related FAQs from the Trust Center's AI category. |
| `faqs` | General FAQ entries represented by the shared `Faq` type. |
| `checkedAt` | ISO timestamp for the most recent passing test run, or the pull time fallback. |
| `syncedAt` | ISO timestamp for the start of the last successful Vanta pull. |
| `monitoredWindowMs` | Client-side freshness window used to determine whether monitoring is current. |
| `connected` | Whether Vanta is connected and has a usable configuration. |
| `dataSource` | Name and logo of the source shown by the data-attribution UI. |
| `documentRequestCategory` | Serving-platform help category used when requesting a restricted document. |

The payload separates connection state from freshness. A connected source can still have paused monitoring when its last sync is older than the allowed window.

### Frameworks And Monitoring

`TrustCenterFramework` identifies a framework with an `id`, display `label`, optional Vanta `standard`, optional `description`, a `monitoring` state, and an optional `percent` completion value. The percentage is meaningful only for monitored frameworks and represents Vanta's completion measure, not certification.

`TRUST_FRAMEWORK_MONITORING` is the canonical display vocabulary:

| State | Label | Color | Icon |
| --- | --- | --- | --- |
| `monitored` | Monitored | `cyan` | `shield-check` |
| `not_monitored` | Planned | `pinkSoft` | `file-shield` |

`trustFrameworkMonitoringEntry` resolves a state to its display entry and falls back to the Planned entry for an unknown runtime value. `trustFrameworkBadge` returns either a percentage such as `16% complete` or the state label `Planned`. `trustFrameworksSummary` joins framework badges into the compact summary format used by chat and retrieval mapping, for example `SOC 2: 16% complete · ISO 27001: Planned`.

```mermaid
flowchart LR
    Framework["Trust Center Framework"] --> State{"Monitoring State"}
    State -->|"monitored and percent exists"| Complete["Percent Complete Badge"]
    State -->|"not monitored or no percent"| Planned["Planned Badge"]
    Complete --> Summary["Framework Summary"]
    Planned --> Summary
```

### Controls

A `TrustCenterControl` contains an `id`, `name`, and optional nullable `description`. Controls are grouped by `TrustCenterControlDomain`, which has a human-readable `domain` label and a `controls` array.

Only passing controls are intended to cross the public boundary. The page's controls experience is server-driven: the client requests a domain and query, then renders the returned `TrustCenterControlsPage` without applying its own filtering.

`TrustCenterControlCategory` represents a category and the number of controls matching the current query. `TrustCenterControlsPage` contains:

- `domain`: the selected or default domain, or `null` when no domains exist.
- `query`: the normalized query used to produce the response.
- `categories`: available categories and match counts.
- `controls`: controls for the selected domain matching the query.
- `total`: all published controls across categories, used for match-count copy.

### Documents And Subprocessors

`TrustCenterDocument` models either a public resource or a request-only resource. Public documents open through `externalUrl` when present, or through the hub's document route when the item is a file. Request-only documents return no direct URL and must use the platform's request flow.

`TrustCenterSubprocessor` captures the Vanta fields displayed to visitors: `name`, `purpose`, `description`, `location`, `url`, and an optional `logoUrl`. The hub resolves the logo from the held URL because Vanta's API does not provide one.

### AI Practices And Data Attribution

`TrustCenterAiPractice` represents an FAQ from the Trust Center's AI category. Its `label` is the question and `value` is the stored answer. The optional `commitment` flag marks the first category statement as the headline data-use commitment.

`TrustCenterDataSource` supplies the source name and optional logo used by the page's attribution line. This keeps attribution data explicit rather than allowing the page to infer a source name.

## Navigation And Shared Constants

`TRUST_CENTER_SECTIONS` defines the canonical reading order and anchor IDs:

1. Compliance
2. Controls
3. Documents
4. Subprocessors
5. AI & data use
6. Contact
7. FAQ

`visibleTrustCenterSections` removes sections with no content while always retaining Contact. The same rule is intended for both the page and PDF so their published sections cannot diverge.

The module also centralizes these integration constants:

| Constant | Value | Use |
| --- | --- | --- |
| `TRUST_CENTER_TITLE` | `Trust Center` | Shared product title. |
| `TRUST_CENTER_TAGLINE` | `Security, privacy and AI governance.` | Shared tagline. |
| `TRUST_CENTER_API_PATH` | `/api/trust-center` | Main API route. |
| `TRUST_CENTER_CACHE_SECONDS` | `300` | API/CDN and visible-page freshness period. |
| `TRUST_CENTER_DOCUMENT_CACHE_SECONDS` | `3600` | Cache period for document files. |
| `TRUST_CENTER_CARD_ID` | `main` | Chat card identifier. |
| `TRUST_CENTER_DOCUMENT_TYPE` | `trust_center` | Chat document type. |
| `TRUST_CENTER_PAGE_PATH` | `/trust-center` | Default public page route. |
| `TRUST_CENTER_DOMAIN_PARAM` | `domain` | Controls endpoint category parameter. |
| `TRUST_CENTER_SEARCH_PARAM` | `q` | Controls endpoint search parameter. |
| `TRUST_CENTER_SEARCH_MAX_CHARS` | `100` | Maximum query length read by the endpoint. |
| `TRUST_CENTER_SEARCH_DEBOUNCE_MS` | `250` | Delay after typing before a search request. |

## Monitoring Freshness

`isTrustCenterMonitored` is the client-side freshness rule. It returns `false` when the source is disconnected, has no sync timestamp, or has an invalid timestamp. Otherwise, it compares the current time with `syncedAt` and returns true when the elapsed time is less than or equal to `monitoredWindowMs`.

`trustCenterMonitoringStatus` converts the same rule into the shared status vocabulary:

| Condition | Status | Label |
| --- | --- | --- |
| Not connected | `missing` | Live control monitoring is not enabled yet |
| Connected and fresh | `success` | Controls continuously monitored |
| Connected but stale | `pending` | Monitoring paused |

Both functions require the caller to provide the current clock value. This avoids making server-rendered output depend on a changing clock and lets the page and generated PDF use the same wording at their respective render times.

```mermaid
flowchart TD
    Start["Monitoring Status Requested"] --> Connected{"Connected?"}
    Connected -->|"No"| Missing["missing: Not Enabled"]
    Connected -->|"Yes"| Synced{"Valid syncedAt?"}
    Synced -->|"No"| Paused["pending: Monitoring Paused"]
    Synced -->|"Yes"| Fresh{"Within monitoredWindowMs?"}
    Fresh -->|"Yes"| Active["success: Continuously Monitored"]
    Fresh -->|"No"| Paused
```

## URL Construction

The URL helpers preserve query parameters already present on the supplied `endpoint`. This is important for embed proxies, where authentication or routing information can be carried as an endpoint query string.

### Document And PDF URLs

`trustCenterDocumentUrl(endpoint, document)` follows this decision tree:

1. Return `null` when `document.access` is `request`.
2. Return `externalUrl` for a public document that supplies one.
3. Otherwise append `documents/{encoded-id}` beside the endpoint.

`trustCenterPdfUrl(endpoint)` appends `pdf` beside the endpoint. Both helpers preserve the endpoint's existing query string.

```mermaid
flowchart TD
    Document["Document"] --> Access{"Public Access?"}
    Access -->|"No"| Request["Return null and Use Request Flow"]
    Access -->|"Yes"| External{"Has externalUrl?"}
    External -->|"Yes"| ExternalLink["Return External URL"]
    External -->|"No"| HubFile["Return Endpoint/documents/Encoded ID"]
```

### Controls URL

`trustCenterControlsUrl(endpoint, params)` creates the controls endpoint beside the page endpoint. It preserves existing query parameters, then adds a non-empty `domain` and normalized non-empty `q`. This supports both category changes and searches without requiring separate URL-building logic in the page.

The private `besideTrustCenterEndpoint` helper splits the endpoint at its first query marker, appends a path segment, and restores the existing query string.

## Controls Search Pipeline

The controls search contract is intentionally server-oriented:

1. The user enters a query.
2. The client trims whitespace and caps the value at 100 characters with `normalizeTrustControlQuery`.
3. The client waits 250 milliseconds after the last keystroke.
4. `trustCenterControlsUrl` encodes the domain and query into the controls endpoint URL.
5. The server applies the matcher and returns categories, counts, selected controls, and the total.
6. The client renders the response and can use the returned `query` to identify stale responses.

`trustControlQueryMatcher` escapes the normalized query before creating a case-insensitive Unicode-aware regular expression. It returns `null` for an empty query. Matching is performed against original text rather than manually lowercased text so match offsets remain aligned for characters whose lowercase representation changes length.

`filterTrustControlDomains` is the pure filtering implementation used by the server-side convention. It keeps controls whose name or nullable description matches, clones the domain objects, and removes domains that become empty. With no query it returns a shallow copy of all domains.

```mermaid
sequenceDiagram
    participant User as User
    participant Page as Trust Center Page
    participant Route as Controls Route
    participant Matcher as Query Matcher
    User->>Page: Enter control search
    Page->>Page: Normalize and debounce query
    Page->>Route: Request domain and q
    Route->>Matcher: Escape and match original text
    Matcher-->>Route: Matching controls and categories
    Route-->>Page: TrustCenterControlsPage
    Page-->>User: Render matching controls
```

## Integration Flow

```mermaid
flowchart LR
    Main["GET /api/trust-center"] --> Payload["TrustCenterPublic"]
    Payload --> Sections["Visible Sections"]
    Payload --> Monitoring["Monitoring Status"]
    Payload --> Frameworks["Framework Badges And Summary"]
    Payload --> Resources["Document And PDF URLs"]
    Sections --> Render["Page Or PDF Render"]
    Monitoring --> Render
    Frameworks --> Render
    Resources --> Render
    Search["Controls Search"] --> ControlsUrl["trustCenterControlsUrl"]
    ControlsUrl --> ControlsApi["GET /api/trust-center/controls"]
    ControlsApi --> ControlsPage["TrustCenterControlsPage"]
    ControlsPage --> Render
```

## Invariants And Security Boundaries

- The type layer describes public-safe data; it does not expose Vanta secrets or internal remediation information.
- Framework monitoring is not certification. A monitored framework carries Vanta completion data, while `not_monitored` is displayed as Planned.
- A fresh sync is not inferred from CDN age. The client evaluates `syncedAt` against `monitoredWindowMs`.
- Request-only documents never receive a direct URL from `trustCenterDocumentUrl`.
- Control filtering is bounded, escaped, Unicode-aware, and based on names and descriptions only.
- Empty content sections are hidden consistently, except Contact, which is always visible.
- URL helpers preserve endpoint query parameters so embedded and proxied Trust Centers retain their routing context.

## Usage Guidance

Use the exported interfaces when consuming Trust Center API data, and use the exported helpers instead of reimplementing display or routing rules. In particular:

- Use `trustFrameworkBadge` and `trustFrameworksSummary` for framework status copy.
- Use `isTrustCenterMonitored` or `trustCenterMonitoringStatus` for monitoring claims.
- Use `visibleTrustCenterSections` before rendering navigation or PDF sections.
- Use `trustCenterDocumentUrl` for documents and `trustCenterPdfUrl` for downloads.
- Use `normalizeTrustControlQuery` before comparing or submitting search values.
- Use `trustCenterControlsUrl` for every controls request, including tab changes and searches.

The module is a contract rather than a data-fetching service. Changes to field meaning, publication behavior, labels, route segments, or cache timing should be reviewed against every consumer that renders the Trust Center, chat card, embedded page, or PDF.
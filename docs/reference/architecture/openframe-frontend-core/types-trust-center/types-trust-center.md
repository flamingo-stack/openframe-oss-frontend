# Types Trust Center

The Types Trust Center module defines the server-safe contract and shared vocabulary for the Trust Center experience. It is published by the OpenFrame OSS Library and consumed by the frontend application through `@flamingo-stack/openframe-frontend-core`.

The module does not render React components or access the DOM. Instead, it standardizes the payload returned by the hub's Trust Center API, the page and PDF presentation rules, public document links, framework status language, and server-side control search behavior.

Source implementation: [`trust-center.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/trust-center.ts)

## Responsibilities

Types Trust Center provides four related responsibilities:

1. **Model published Trust Center data** through interfaces such as `TrustCenterPublic`, `TrustCenterFramework`, and `TrustCenterDocument`.
2. **Centralize display vocabulary** for sections, framework monitoring states, page titles, cache durations, and route identifiers.
3. **Keep page and PDF behavior consistent** through shared functions for monitoring status, visible sections, framework summaries, and URL construction.
4. **Define control-search semantics** including query normalization, case-insensitive matching, category filtering, and endpoint URL construction.

The module intentionally describes only public-safe data. The wire contract excludes totals for control compliance, failing counts, owners, people, and remediation text. Only passing controls are expected to be published by the hub projection.

## System Context

The Trust Center data originates in Vanta, is reduced to a public-safe projection by the hub, and is then rendered by frontend surfaces such as the Trust Center page, PDF generation, and chat cards.

```mermaid
flowchart LR
    Vanta["Vanta Trust Center"] --> Hub["Hub API projection"]
    Hub --> Public["TrustCenterPublic payload"]
    Public --> Page["Trust Center page"]
    Public --> Pdf["PDF representation"]
    Public --> Chat["Trust Center chat card"]
    Public --> Controls["Controls endpoint"]
    Controls --> ControlView["Controls search view"]
```

The frontend consumes the contract from the OpenFrame OSS Library artifact. The hub remains responsible for publication policy and source-specific decisions; Types Trust Center supplies the common shape and interpretation rules.

## Public Data Model

### Trust Center Public

`TrustCenterPublic` is the aggregate payload used by the main Trust Center surfaces.

| Field | Type | Purpose |
| --- | --- | --- |
| `frameworks` | `TrustCenterFramework[]` | Frameworks listed by the company's Vanta Trust Center. |
| `controlDomains` | `TrustCenterControlDomain[]` | Published controls grouped by human-readable domain. |
| `policies` | `string[]` | Names of approved policies only. |
| `documents` | `TrustCenterDocument[]` | Public resources and request-only resources. |
| `subprocessors` | `TrustCenterSubprocessor[]` | Vendors and processing locations listed by Vanta. |
| `aiPractices` | `TrustCenterAiPractice[]` | AI and data-use statements represented as FAQ-like entries. |
| `faqs` | `Faq[]` | General Trust Center frequently asked questions. |
| `checkedAt` | `string \| null` | ISO instant of the most recent passing test run, or the pull time fallback. |
| `syncedAt` | `string \| null` | ISO instant at which the last successful Vanta pull started. |
| `monitoredWindowMs` | `number` | Client-side freshness window for the monitoring claim. |
| `connected` | `boolean` | Indicates whether Vanta is connected and has configuration available. |
| `dataSource` | `TrustCenterDataSource` | Name and optional logo for the monitoring source. |
| `documentRequestCategory` | `string` | Serving-platform help category used for document access requests. |

The client must treat timestamps as ISO instants and must not infer monitoring from a CDN response's arrival time. Monitoring is derived from `syncedAt`, `connected`, and the configured freshness window.

### Frameworks

`TrustCenterFramework` describes a framework and its monitoring state:

- `id` identifies the framework.
- `label` is the human-facing name.
- `standard` may contain a Vanta standard identifier such as `soc2` and may be `null`.
- `description` contains the Vanta description when available.
- `monitoring` is either `monitored` or `not_monitored`.
- `percent` is optional and is meaningful only when `monitoring` is `monitored`.

The contract distinguishes monitoring from certification. A monitored framework reports Vanta's completion percentage; it does not claim that the company holds a certification.

### Controls

Controls are represented in two levels:

- `TrustCenterControlDomain` groups controls under a `domain` label.
- `TrustCenterControl` contains an `id`, `name`, and optional `description`.

The public payload contains the published control domains. The controls endpoint adds category counts, the selected domain, the normalized query, and a total count through `TrustCenterControlsPage`.

### Documents

`TrustCenterDocument` supports two access modes:

- `public`: opens either the document's `externalUrl` or a hub-hosted file route.
- `request`: has no directly returned URL and must use the document-request flow.

A document with a non-null `externalUrl` is an external resource held by Vanta, such as a privacy policy. A file without an external URL is served through the hub's document route.

### Subprocessors and Data Sources

`TrustCenterSubprocessor` captures the provider's name, purpose, description, processing location, source URL, and optional logo URL. `TrustCenterDataSource` uses the same name-and-logo pattern for the system that supplies monitoring data.

The data model keeps logo resolution separate from the displayed provider identity. A missing logo is valid and is represented by `null`.

### AI Practices

`TrustCenterAiPractice` represents one FAQ entry in the AI category. The `commitment` flag identifies the first statement of the category when it is the headline data-use commitment and should receive commitment styling.

## Shared Vocabulary and Constants

### Framework Monitoring Vocabulary

`TRUST_FRAMEWORK_MONITORING` is the single source of truth for framework status presentation:

| State | Label | Color token | Icon |
| --- | --- | --- | --- |
| `monitored` | `Monitored` | `cyan` | `shield-check` |
| `not_monitored` | `Planned` | `pinkSoft` | `file-shield` |

`trustFrameworkMonitoringEntry` resolves a state to its display metadata and falls back to the planned entry if an unexpected value reaches the function. `trustFrameworkBadge` returns a completion label such as `16% complete` for monitored frameworks with a numeric percentage; otherwise it returns the state label, normally `Planned`.

`trustFrameworksSummary` joins framework badges into the compact summary format used by chat and retrieval surfaces:

```text
SOC 2 Type II: 16% complete · ISO 27001: Planned
```

### Page Sections

`TRUST_CENTER_SECTIONS` defines both reading order and anchor labels:

1. Compliance
2. Controls
3. Documents
4. Subprocessors
5. AI & data use
6. Contact
7. FAQ

The shared title and tagline are `Trust Center` and `Security, privacy and AI governance.`. The page, card, and API paths are centralized as `/trust-center`, `/api/trust-center`, and `record://trust_center/main` with document type `trust_center`.

The standard data cache duration is 300 seconds. Document files use a longer 3,600-second CDN freshness period.

## Monitoring Semantics

### Freshness Rule

`isTrustCenterMonitored` returns `true` only when all of the following are true:

1. `connected` is `true`.
2. `syncedAt` is present and parses to a finite timestamp.
3. The current time is no later than `syncedAt + monitoredWindowMs`.

The function accepts `nowMs` explicitly so callers can evaluate the rule against their own clock. The page evaluates it after mount rather than embedding a time-dependent result in server-rendered output.

### Status Presentation

`trustCenterMonitoringStatus` maps the same data to a status and stable label:

| Condition | Status | Label |
| --- | --- | --- |
| Vanta is not connected | `missing` | `Live control monitoring is not enabled yet` |
| Connected and within the freshness window | `success` | `Controls continuously monitored` |
| Connected but outside the freshness window | `pending` | `Monitoring paused` |

The page and generated PDF use this function so that both surfaces make the same monitoring claim with the same wording.

```mermaid
flowchart TD
    Start["Evaluate Trust Center monitoring"] --> Connected{"Connected?"}
    Connected -->|"No"| Missing["missing: monitoring is not enabled yet"]
    Connected -->|"Yes"| Synced{"Valid syncedAt and fresh?"}
    Synced -->|"Yes"| Success["success: controls continuously monitored"]
    Synced -->|"No"| Paused["pending: monitoring paused"]
```

## Section Visibility

`visibleTrustCenterSections` prevents empty sections from appearing while preserving the canonical order.

- Compliance appears when frameworks exist.
- Controls appears when control domains exist.
- Documents appears when documents exist.
- Subprocessors appears when subprocessors exist.
- AI and data use appears when AI practices exist.
- FAQ appears when FAQs exist.
- Contact always appears.

This rule is shared by the page and PDF generation, preventing one representation from exposing a section that the other hides.

## URL Construction

The URL helpers accept an `endpoint`, rather than assuming a fixed host. This supports embedded deployments and proxy endpoints that already contain a query string.

### Document URLs

`trustCenterDocumentUrl` applies the following decision tree:

1. Return `null` for request-only documents.
2. Return `externalUrl` for public documents with an external link.
3. Otherwise append `documents/{encoded-id}` beside the endpoint path.

The helper preserves the endpoint's existing query string after the appended segment.

### PDF URL

`trustCenterPdfUrl` appends `pdf` beside the endpoint path and preserves any existing query string.

### Controls URL

`trustCenterControlsUrl` appends `controls` and optionally sets the `domain` and `q` search parameters. Existing endpoint query parameters are retained. Empty or whitespace-only queries are omitted.

```mermaid
flowchart LR
    Endpoint["Trust Center endpoint"] --> Document["document URL helper"]
    Endpoint --> Pdf["PDF URL helper"]
    Endpoint --> Controls["controls URL helper"]
    Document --> PublicLink["External URL or hub document route"]
    Pdf --> PdfRoute["endpoint/pdf"]
    Controls --> ControlsRoute["endpoint/controls?domain=...&q=..."]
```

## Server-Side Control Search

Although the module contains the matching functions, the intended architecture is server-side filtering. The page sends each tab switch and search to the controls endpoint and renders the response rather than filtering its own copy of the public payload.

### Query Normalization

`normalizeTrustControlQuery` trims the incoming value and caps it at 100 characters. `null`, `undefined`, and an empty value normalize to an empty string.

`TRUST_CENTER_SEARCH_DEBOUNCE_MS` is 250 milliseconds, defining how long the page waits after the final keystroke before requesting results.

### Matching

`trustControlQueryMatcher` returns either:

- `null` for an empty normalized query, or
- an escaped, case-insensitive Unicode-aware regular expression for the query.

The query is escaped before it becomes a regular expression. Matching is performed against the original control text rather than a separately lowercased copy, which preserves offsets for highlighting and avoids length changes introduced by Unicode case conversion.

`filterTrustControlDomains` checks both each control's name and description, preserves matching controls within their original domains, and removes domains that have no matching controls. With an empty query, it returns a shallow copy of all domains.

### Controls Response

`TrustCenterControlsPage` contains:

- `domain`: the selected category, or `null` when none exists.
- `query`: the normalized query used for the response.
- `categories`: each available domain and its matching count.
- `controls`: matching controls for the selected domain.
- `total`: every published control across all categories.

The normalized `query` allows the client to identify a late response belonging to an older request.

```mermaid
sequenceDiagram
    participant User as User
    participant Page as Trust Center page
    participant API as Controls endpoint
    participant Data as Published controls
    User->>Page: Enter search text
    Page->>Page: Trim, cap, and debounce query
    Page->>API: GET controls with domain and q
    API->>Data: Match names and descriptions
    Data-->>API: Filtered domains and controls
    API-->>Page: TrustCenterControlsPage
    Page-->>User: Render categories and selected controls
```

## Component Relationships

The module is primarily a contract layer, so its relationships are functional rather than class-based.

```mermaid
classDiagram
    class TrustCenterPublic {
        frameworks
        controlDomains
        policies
        documents
        subprocessors
        aiPractices
        faqs
        checkedAt
        syncedAt
        monitoredWindowMs
        connected
        dataSource
        documentRequestCategory
    }
    class TrustCenterFramework {
        id
        label
        standard
        description
        monitoring
        percent
    }
    class TrustCenterControlDomain {
        domain
        controls
    }
    class TrustCenterControl {
        id
        name
        description
    }
    class TrustCenterDocument {
        id
        title
        description
        access
        externalUrl
    }
    class TrustCenterControlsPage {
        domain
        query
        categories
        controls
        total
    }
    TrustCenterPublic --> TrustCenterFramework
    TrustCenterPublic --> TrustCenterControlDomain
    TrustCenterControlDomain --> TrustCenterControl
    TrustCenterPublic --> TrustCenterDocument
    TrustCenterControlsPage --> TrustCenterControl
```

## Operational Data Flow

The normal page flow is:

1. The hub retrieves and projects Vanta data into a public-safe payload.
2. The frontend receives `TrustCenterPublic` from the Trust Center endpoint.
3. The page computes its monitoring message after mount.
4. The page derives visible sections from content availability.
5. The page builds document, PDF, and controls URLs from the endpoint supplied by its host.
6. Controls searches are sent to the server after normalization and debounce.
7. The page renders the returned controls page without applying a second client-side filter.

This separation keeps sensitive publication decisions in the hub and keeps presentation semantics identical across page, PDF, and chat surfaces.

## Integration Guidance

### For API and Hub Developers

- Use the exported interfaces as the wire contract.
- Publish only controls approved by the hub's publication policy.
- Leave optional or unavailable values as `null` rather than inventing placeholders.
- Supply `syncedAt`, `monitoredWindowMs`, and `connected` together so the client can make an honest freshness claim.
- Use the serving platform's own `documentRequestCategory` for request flows.

### For Page and PDF Developers

- Use `visibleTrustCenterSections` instead of independently checking arrays.
- Use `trustCenterMonitoringStatus` for monitoring labels.
- Use `trustFrameworkBadge` and `trustFrameworksSummary` for framework copy.
- Use the URL helpers instead of concatenating route strings manually.
- Treat request-only documents as non-linkable until the access request flow completes.

### For Controls Search Developers

- Apply `normalizeTrustControlQuery` before matching or constructing a URL.
- Preserve the returned normalized query in the response.
- Use escaped matching through `trustControlQueryMatcher`.
- Keep filtering on the server endpoint; the page should render the server response.
- Preserve existing endpoint query parameters when constructing proxy-aware URLs.

## Invariants and Edge Cases

- A monitored framework without a numeric `percent` displays `Monitored`, not a fabricated percentage.
- A not-monitored framework displays `Planned`, regardless of a stray percentage value.
- An unconnected Trust Center is never considered monitored.
- An invalid `syncedAt` timestamp produces a paused state when the source is connected.
- Contact is always visible, even when every other section is empty.
- Public documents may still have no direct URL when they are file-backed; the hub route is then derived from the document ID.
- Request-only documents always return `null` from `trustCenterDocumentUrl`.
- Query regular-expression metacharacters are treated as literal search text.
- Empty search results remove empty categories rather than returning blank category rows.
- A late controls response can be rejected or ignored by comparing its normalized `query` with the current request state.

## Dependency and Ownership Boundaries

Types Trust Center imports the shared `escapeRegExp` utility and the `Faq` type from the OpenFrame OSS Library. It has no React, browser, or DOM dependency and can therefore be reused by hub data-access code, route handlers, chat mappers, page code, and PDF generation.

The library owns the type and vocabulary contract. The hub owns Vanta integration, publication policy, source logo lookup, and request handling. Consumers own rendering and interaction while following the shared functions and constants documented here.

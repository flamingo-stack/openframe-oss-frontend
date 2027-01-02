# Security Story Types

The Security Story Types module defines the shared, server-safe contract for security advisory content. It is published by the OpenFrame OSS Library as part of `@flamingo-stack/openframe-frontend-core` and consumed by the OpenFrame frontend. The contract is intentionally presentation-neutral: hosts provide site-specific routing and presentation through props, while the story data itself remains consistent across story lists, detail pages, RSS, MCP, embedded pages, and backoffice workflows.

The source of truth is [`security-story.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/security-story.ts) in the OpenFrame OSS Library.

## Purpose And Scope

The module models two related content families:

- **Security stories**: human-readable advisories that explain a threat, affected software, business impact, evidence, remediation steps, and optional Mingo automation.
- **CVE records**: vulnerability intelligence assembled from public CVE records, NVD analysis, EPSS scoring, exploited-flaw lists, and published stories that cite the CVE.

It also centralizes controlled vocabularies and limits used by clients:

- `SECURITY_STORY_URGENCIES`: `act_today`, `this_week`, and `watch`.
- `SECURITY_STORY_KINDS`: `weakness`, `ransomware`, `supplier_breach`, `malicious_update`, and `scam`.
- `SECURITY_STORY_POST_ROLES`: `announcement`, `independent_check`, `how_to_check`, and `news`.
- `SECURITY_STORIES_PAGE_SIZE`: `12`.
- `SECURITY_STORY_CVE_STORIES_LIMIT`: `8`.
- `SECURITY_STORY_DOCUMENT_TYPE`: `security_advisory`.

These constants prevent clients from duplicating business vocabulary or disagreeing about pagination and document classification.

## Architectural Role

The module is a contract layer rather than a data-fetching or rendering layer. The OpenFrame OSS Library owns the shared definitions; the frontend’s security-story components render them into cards, grids, detail pages, evidence sections, impact tiles, CVE pages, and remediation flows.

```mermaid
flowchart LR
    SourceData["Backoffice And External Security Sources"] --> Assembly["Story And CVE Assembly"]
    Assembly --> Contract["Security Story Types"]
    Contract --> Lists["List And Card Surfaces"]
    Contract --> Detail["Story Detail Surfaces"]
    Contract --> Cve["CVE Detail Surfaces"]
    Contract --> Automation["Mingo Fix Experience"]
    Contract --> Syndication["RSS MCP And Embedded Pages"]
```

The contract supports both summary and full-detail representations. A summary is sufficient for a list or card; a full `SecurityStory` extends that summary with the narrative, impact, evidence, remediation, and editorial history required by a detail page.

## Security Story Model

### Story Summary

`SecurityStorySummary` is the list-facing shape. It contains identity and navigation fields (`id`, `slug`, `url`, `title`), editorial labels (`shortTitle`, `subtitle`, `urgency`, and `kind`), and compact remediation information (`fixLine` and `disruptionLevel`).

It also exposes the information needed for a card or grid without loading the full article:

- `highlights` and `forYou` provide reader-oriented messaging.
- `firstReportedAt`, `publishedAt`, and `checkedAt` expose lifecycle dates.
- `softwareNames`, `softwareLogo`, and `cveIds` support software and vulnerability context.
- `voices`, `sources`, `sourceCount`, `postCount`, and `linkCount` summarize provenance.
- `noLongerUpdated` and `withdrawn` identify stories that should no longer be treated as active.
- `checkers` optionally identifies the people who checked the published content.

The optional fields are compatibility points for older stories or hosts that do not provide a particular capability. Consumers should distinguish an omitted field from an explicitly empty collection where the contract allows both.

### Full Story

`SecurityStory` extends `SecurityStorySummary` with the complete advisory narrative:

- `whoAffected` and `notAffected` define the audience boundaries.
- `whatHappened` explains the incident or weakness.
- `howToFind` tells a reader how to determine exposure.
- `steps` provides actionable remediation guidance.
- `providerMessage` is a ready-to-send message for an IT provider; `{link}` is the story URL placeholder.
- `impact` describes possible money, time, data, legal, and revenue-band consequences.
- `script` optionally describes the Mingo playbook.
- `fixDisruption` communicates the operational disruption expected during remediation.
- `software` contains directory relationships for affected products.
- `evidence` and `officialEvidence` preserve supporting sources.
- `stats`, `itDetails`, and `changes` support metadata and history views.
- `tags`, `correctionNote`, `correctedAt`, and `checkedBy` support classification and editorial transparency.

```mermaid
flowchart TD
    Summary["Security Story Summary"] --> Identity["Identity And Editorial State"]
    Summary --> Audience["Audience And Threat Context"]
    Summary --> Provenance["Compact Provenance"]
    Summary --> Full["Security Story"]
    Full --> Narrative["Narrative And Discovery"]
    Full --> Impact["Impact And Disruption"]
    Full --> Remediation["Steps And Mingo Script"]
    Full --> Evidence["Evidence And Editorial History"]
```

## Impact And Remediation Types

### Business Impact

`SecurityStoryImpact` models the “what it could cost a company like yours” section. The `money`, `time`, and `law` fields use `SecurityStoryFigure`, which combines a display `value`, a `label`, and an optional `study`. `data` is a simpler value-label pair. `note` provides a supplementary sourced figure.

`revenueBands` allows a reader to choose a company revenue band. Each `SecurityStoryRevenueBand` supplies a key, a display label, and the corresponding sourced figure. An empty array means no study provides revenue-specific estimates.

A figure’s `study` is required for externally sourced figures and may be `null` only when the value is taken from the story itself. This keeps the source relationship explicit in the data model.

### Steps And Disruption

`SecurityStoryStep` pairs an action with `who`, preserving both the task and its owner or responsible role. `fixDisruption` uses the shared `FixDisruption` type from the fix-disruption domain to describe the operational impact of applying the fix. The summary’s `disruptionLevel` is the compact badge value derived from that information.

### Mingo Script And Examples

`SecurityStoryScript` describes the AI-assisted remediation flow:

- `command` is the host-built command a person sends, such as `/opensec <slug>`.
- `prompt` and `asksFor` explain the playbook’s intent and requested permissions or information.
- `steps` uses the shared demo-conversation step type.
- `example` optionally provides a short example.

`SecurityStoryFixExample` contains a fictional demonstration, including the company context, people involved, approval state, elapsed minutes, result, and complete conversation. Its documentation explicitly prevents examples from naming real companies, people, or computers.

## Evidence And Editorial Provenance

`SecurityStoryEvidence` is an ordered source record. Its `position` is one-based and is the reference target used by `SecurityStoryHighlight.refs`. Evidence can be a `post`, `official` entry, or generic `link`, and can carry title, author, publisher, avatar, role, publication date, and extracted text.

The `isSummary` flag indicates that the source could only be summarized because its page did not provide the complete content. `officialEvidence` separately identifies the primary official source shown by a detail page.

`SecurityStoryEditor` represents an editor or fact checker. It supports an avatar, author-page link, optional slug, editor status, and job title. `SecurityStoryChange` records a dated editorial note. Together, these types let a host explain who reviewed a story and how its content changed.

```mermaid
flowchart LR
    Evidence["Ordered Evidence"] --> Highlights["Highlight References"]
    Evidence --> Sources["Source And Voice Summaries"]
    Evidence --> Official["Official Evidence"]
    Editors["Editors And Fact Checkers"] --> Review["Editorial Attribution"]
    Changes["Dated Changes"] --> Review
    Review --> StoryPage["Transparent Story Page"]
```

## CVE Intelligence Model

The CVE portion of the module is designed for a page that combines several authorities without flattening them into one ambiguous score.

### Exploited-Flaw Listings

`SecurityStoryCveListing` represents an entry from an exploited-flaw list such as CISA or VulnCheck. It retains the list owner, flaw name, vendor and product, technical summary, added and removed dates, source URL, due date, ransomware indicator, and current `listed` or `removed` status.

Removed entries are retained rather than deleted. This preserves the history of what a list contained and when the frontend observed its removal.

### Public CVE Record

`SecurityStoryCveRecord` models the public record published by the CVE Program and republished by NVD:

- publication state and timestamps,
- assigning CNA and technical description,
- all available CVSS scores,
- optional SSVC decision points,
- CWE weaknesses,
- affected products and version ranges,
- references, with vendor advisories marked explicitly.

`SecurityStoryCveAffected` represents both version ranges and individual affected versions. A range distinguishes an excluded `before` version from an included `through` version.

`SecurityStoryCvss` preserves score version, numeric score, severity, vector, source, and whether the score was supplied by the CVE assigner. This prevents an assigner score from being confused with an NVD score.

`SecurityStoryCveSsvc` captures exploitation, automatable behavior, and technical impact as reported by CISA’s SSVC data.

### NVD And EPSS Enrichment

`SecurityStoryCveNvd` contains NVD’s analysis status, modification date, NVD-owned CVSS scores, and NVD-owned weaknesses. `SecurityStoryCveEpss` contains FIRST’s probability score, percentile, and scoring date.

The model keeps these sources separate because they answer different questions: CVSS describes severity, SSVC describes decision factors, NVD describes analysis, and EPSS estimates near-term exploitation likelihood.

### CVE Page Content

`SecurityStoryCveWords` contains the finished copy for search metadata and the CVE page: title, description, heading, lead, software, assigner, fix guidance, affected products, fixed versions, non-affected guidance, advisories, and editorial check date.

`SecurityStoryCve` combines that copy with:

- exploited-flaw listings,
- a bounded page of published story summaries,
- the total number of citing stories,
- recap membership,
- the public CVE record,
- EPSS data,
- NVD data.

A missing record, EPSS result, or NVD entry is represented by `null`, distinguishing “not available” from an empty collection.

```mermaid
flowchart TD
    CvePage["CVE Page"] --> Words["Editorial CVE Words"]
    CvePage --> Listings["Exploited-Flaw Listings"]
    CvePage --> Record["Public CVE Record"]
    CvePage --> Nvd["NVD Analysis"]
    CvePage --> Epss["EPSS Score"]
    CvePage --> Stories["Published Story Summaries"]
    Record --> Scores["CVSS And SSVC"]
    Record --> Affected["Affected Products And Versions"]
    Stories --> Recap["Recap Membership"]
```

## List Responses And Pagination

`SecurityStoryListResponse` wraps list results in `data` and `count`. Optional fields support host-specific list behavior:

- `urgencyCounts` powers filter pills for published stories by urgency.
- `tags` echoes the tags used by the query when the host supports tag filtering.
- `searchedFor` records a normalized search term when the requested spelling did not match any story.

The default list page size is twelve stories. The CVE page displays at most eight related story summaries per page, while `storyCount` communicates the complete number of citing stories.

## Typical Data Flow

```mermaid
sequenceDiagram
    participant Host as Host Application
    participant Service as Story Service
    participant Contract as Security Story Contract
    participant Surface as Frontend Surface
    Host->>Service: Request story list or detail
    Service->>Contract: Assemble summary or full story
    Contract-->>Service: Typed story payload
    Service-->>Host: Return serialized payload
    Host->>Surface: Provide data and host-specific props
    Surface-->>Host: Render cards, detail, evidence, or remediation
```

The contract does not prescribe how a host authenticates, fetches, caches, routes, or renders data. Those concerns belong to the consuming application. The module’s responsibility is to make the payload shape stable across those integrations.

## Consumer Guidance

When implementing a consumer:

1. Use the exported constants for urgency, kind, post role, document type, and pagination rather than duplicating string literals.
2. Treat `null` as meaningful. It generally means the source or editor has no value, not that the consumer should infer one.
3. Preserve evidence positions because highlights refer to them by one-based index.
4. Keep source-specific CVSS, NVD, SSVC, and EPSS values separate in the UI.
5. Honor `withdrawn` and `noLongerUpdated` when labeling or filtering active stories.
6. Render optional fields defensively because older stories and hosts may omit them.
7. Use the host’s routing and props for links and presentation; the shared types do not assume a site name or URL structure beyond the absolute URLs supplied in the payload.
8. Treat fix examples as fictional demonstrations and do not present their people, companies, or computers as real incident subjects.

## Component Relationship Summary

The frontend component tree named in the module context maps naturally onto the contract:

- Story cards and grids primarily consume `SecurityStorySummary`.
- Headers, bodies, facts, impact tiles, software sections, and evidence strips consume the corresponding fields of `SecurityStory`.
- Fix pages and action controls consume `SecurityStoryScript`, `SecurityStoryStep`, `SecurityStoryFixExample`, and disruption data.
- CVE pages consume `SecurityStoryCve`, `SecurityStoryCveWords`, and the record-enrichment types.
- Search, filters, and pagination consume `SecurityStoryListResponse` and the exported constants.

This separation lets visual components evolve without changing the shared representation used by APIs, syndication, embedded pages, and other hosts.
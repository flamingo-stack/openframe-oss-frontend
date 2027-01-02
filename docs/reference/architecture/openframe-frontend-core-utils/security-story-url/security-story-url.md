# Security Story Url

The Security Story Url module centralizes URL construction, parsing, and eligibility checks for security-story pages. It gives the web application one consistent vocabulary for urgency filters, story detail pages, remediation pages, CVE records, and external vulnerability references.

The module is published by the OpenFrame OSS Library and consumed by this application's web layer through the `@flamingo-stack/openframe-frontend-core` artifact. Its implementation is available in the [Security Story Url source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/security-story-url.ts).

## Purpose and Scope

Security Story Url is a small, policy-focused utility module rather than a UI component. It defines the canonical URL contract for the security-story experience:

- Converts internal urgency values to URL-friendly values and parses both forms.
- Builds links to filtered story lists.
- Builds story remediation links while preserving the intended destination.
- Determines whether a story can expose a remediation action.
- Normalizes and validates CVE identifiers before using them in paths.
- Builds internal CVE page and API paths.
- Builds links to NVD, cve.org, and MITRE CWE records.

The module does not fetch stories, render pages, execute remediation scripts, or decide whether a user is authorized to view a resource. Those responsibilities remain with the consuming application and the security-story data model.

## Architecture Overview

The module sits between security-story data and navigation consumers. Its inputs are typed story values, urgency query values, identifiers, and host-provided paths. Its outputs are either URL strings or explicit `null` values when a destination should not be offered.

```mermaid
flowchart LR
    StoryTypes["Security Story Types"] --> UrlRules["Security Story Url"]
    CopyRules["Security Story Copy"] --> UrlRules
    UrlRules --> ListViews["Story List Views"]
    UrlRules --> DetailViews["Story Detail Views"]
    UrlRules --> CveViews["CVE Pages and API"]
    UrlRules --> ExternalRefs["NVD, CVE, and CWE References"]
```

The implementation imports the `SecurityStory` and `SecurityStoryUrgency` types, the supported urgency collection, and the steps-section anchor identifier. This keeps URL behavior aligned with the shared security-story contract instead of duplicating domain literals in the application.

## URL Contract

The module defines these canonical URL segments and parameters:

| Concern | Contract |
| --- | --- |
| Story list | `/stories` |
| Urgency query parameter | `urgency` |
| Urgency values | `act-today`, `this-week`, `keep-an-eye-on` |
| Fix page segment | `fix` |
| CVE page base path | `/cves` |
| CVE API suffix | `/cves/<encoded CVE id>` |
| Story remediation anchor | The shared security-story steps section identifier |

The base paths are deliberately represented as constants so consuming applications can compose host-specific links without reimplementing path rules.

## Urgency URLs

`SECURITY_STORY_URGENCY_URL_VALUES` maps the domain values `act_today`, `this_week`, and `watch` to their public URL spellings. The mapping is typed as a record keyed by `SecurityStoryUrgency`, so adding or removing a supported urgency requires the URL contract to be updated as well.

`securityStoryUrgencyFromUrl(value)` accepts either a URL spelling or an internal urgency value. It returns the matching `SecurityStoryUrgency` or `null` for an empty, unknown, or unsupported value. This makes query parsing tolerant of callers that already hold the domain representation while keeping invalid input out of application state.

`securityStoryUrgencyHref(basePath, urgency)` creates a filtered list link using the `urgency` query parameter. It does not encode or replace the supplied base path; callers are expected to provide the path appropriate to their host and routing configuration.

```mermaid
flowchart TD
    Input["URL or Domain Urgency"] --> Parse["securityStoryUrgencyFromUrl"]
    Parse --> Match{"Supported Value?"}
    Match -->|"Yes"| Domain["Security Story Urgency"]
    Match -->|"No"| Empty["null"]
    Domain --> Build["securityStoryUrgencyHref"]
    Build --> Filtered["Base Path with urgency Query"]
```

## Story and Remediation Links

`SECURITY_STORY_BASE_PATH` identifies the story collection, while `SECURITY_STORY_FIX_SEGMENT` identifies a dedicated remediation page.

`securityStoryFixPageHref(storyHref)` removes the existing query string and fragment, then appends `/fix`. This ensures that a link to a dedicated remediation page is based on the story identity rather than on transient list state or an anchor on the source page.

`hasSecurityStoryFixPage(story)` returns `true` only when all of the following are true:

1. The story is not withdrawn.
2. The story has a script.
3. The script contains at least one step.

`securityStoryAgentFixHref(story, storyHref, options)` chooses the best remediation destination:

- Returns `null` for a withdrawn story.
- Returns the dedicated `/fix` page when `fixPage` is enabled and the story has executable steps.
- Otherwise returns the story URL with the shared steps-section anchor when inline steps exist.
- Returns `null` when the story has no inline steps and no eligible dedicated page.

The function intentionally distinguishes `story.script.steps` from `story.steps`. The script determines whether a dedicated fix page can exist, while the story's rendered steps determine whether the current story page can provide an inline destination.

```mermaid
flowchart TD
    Start["Story and Story URL"] --> Withdrawn{"Withdrawn?"}
    Withdrawn -->|"Yes"| NoLink["Return null"]
    Withdrawn -->|"No"| Dedicated{"Dedicated Fix Page Requested?"}
    Dedicated -->|"Yes"| ScriptCheck{"Script Has Steps?"}
    ScriptCheck -->|"Yes"| FixPage["Return Story URL plus /fix"]
    ScriptCheck -->|"No"| Inline{"Story Has Inline Steps?"}
    Dedicated -->|"No"| Inline
    Inline -->|"Yes"| Anchor["Return Story URL plus Steps Anchor"]
    Inline -->|"No"| NoLink
```

## CVE Identifier and URL Handling

`normalizeCveId(value)` trims whitespace, converts the value to uppercase, and accepts only identifiers matching the pattern `CVE-<four digit year>-<four or more digits>`. Invalid, missing, or empty values return `null`.

The normalizer is intentionally stricter than the URL builders. `securityStoryCvePath`, `securityStoryCveApiPath`, `nvdCveUrl`, and `cveRecordUrl` accept a string and URL-encode it, allowing the caller to decide whether validation has already occurred. A safe consumer flow is therefore:

1. Normalize the external or user-provided identifier.
2. Stop when normalization returns `null`.
3. Pass the normalized identifier to the relevant path or URL builder.

`securityStoryCvePath(cveId, basePath)` builds an internal CVE page path and defaults to `/cves`. `securityStoryCveApiPath(endpoint, cveId)` builds the corresponding API path beneath the supplied endpoint. Both encode the identifier as a path segment.

```mermaid
sequenceDiagram
    participant Consumer as Consumer
    participant UrlModule as Security Story Url
    participant CvePage as CVE Page or API
    Consumer->>UrlModule: Normalize external CVE value
    UrlModule-->>Consumer: Canonical CVE id or null
    Consumer->>UrlModule: Build CVE path with canonical id
    UrlModule-->>Consumer: Encoded path
    Consumer->>CvePage: Navigate or request path
```

## External Vulnerability References

The module provides three external-reference builders:

- `nvdCveUrl(cveId)` targets the United States National Vulnerability Database detail page.
- `cveRecordUrl(cveId)` targets the CVE Program record at cve.org.
- `cweUrl(cweId)` targets a MITRE CWE definition page when the value matches `CWE-<digits>`.

`cweUrl` has a safe fallback: malformed or unsupported CWE values resolve to the MITRE CWE index rather than producing a malformed definition URL. CVE builders do not perform CVE validation themselves, so callers should normalize identifiers before creating external links.

## Component and Function Reference

### Constants

| Constant | Role |
| --- | --- |
| `SECURITY_STORY_URGENCY_URL_VALUES` | Maps domain urgency values to URL spellings. |
| `SECURITY_STORY_URGENCY_PARAM` | Names the list query parameter, `urgency`. |
| `SECURITY_STORY_BASE_PATH` | Defines the default story list path, `/stories`. |
| `SECURITY_STORY_FIX_SEGMENT` | Defines the dedicated remediation segment, `fix`. |
| `SECURITY_STORY_CVE_BASE_PATH` | Defines the default CVE page path, `/cves`. |

### Functions

| Function | Input | Output | Behavior |
| --- | --- | --- | --- |
| `securityStoryUrgencyFromUrl` | Nullable string | Urgency or `null` | Parses URL or domain urgency values. |
| `securityStoryUrgencyHref` | Base path and urgency | String | Adds the canonical urgency query parameter. |
| `securityStoryFixPageHref` | Story URL | String | Replaces query and fragment with a `/fix` destination. |
| `hasSecurityStoryFixPage` | Partial story | Boolean | Checks withdrawal state and script steps. |
| `securityStoryAgentFixHref` | Partial story, story URL, options | String or `null` | Selects a dedicated fix page or inline steps anchor. |
| `normalizeCveId` | Nullable string | Canonical CVE id or `null` | Validates and canonicalizes a CVE identifier. |
| `securityStoryCvePath` | CVE id and optional base path | String | Builds an encoded internal CVE page path. |
| `securityStoryCveApiPath` | Endpoint and CVE id | String | Builds an encoded CVE API path. |
| `nvdCveUrl` | CVE id | String | Builds the NVD detail URL. |
| `cveRecordUrl` | CVE id | String | Builds the cve.org record URL. |
| `cweUrl` | CWE id | String | Builds a MITRE definition URL or index fallback. |

## Data and Navigation Flow

The normal application flow combines typed story data with host routing rules. The URL module does not own browser navigation; it supplies destinations to the component, router, feed, or link layer that does.

```mermaid
flowchart LR
    StoryData["Security Story Data"] --> Eligibility["Fix Eligibility"]
    StoryData --> DetailLink["Story Detail Link"]
    Query["Urgency Query"] --> UrgencyParse["Urgency Parser"]
    UrgencyParse --> FilterState["Filter State"]
    FilterState --> ListLink["Filtered List Link"]
    Eligibility --> FixDestination["Fix Page or Steps Anchor"]
    DetailLink --> Navigation["Application Navigation"]
    ListLink --> Navigation
    FixDestination --> Navigation
    CveInput["CVE or CWE Identifier"] --> ExternalLinks["Encoded External or Internal Reference"]
    ExternalLinks --> Navigation
```

## Invariants and Edge Cases

- Empty urgency values and unknown urgency spellings produce `null` rather than a default filter.
- Urgency parsing accepts internal values as well as URL values, which supports round trips between application state and query strings.
- A withdrawn story never receives a remediation link.
- A story with a script but no script steps does not qualify for a dedicated fix page.
- A dedicated fix-page link removes both query parameters and hash fragments from the source story URL.
- An inline remediation link removes an existing fragment before adding the canonical steps anchor, preventing duplicate or conflicting anchors.
- CVE paths and external CVE links URL-encode their identifiers.
- CWE links use a numeric definition path only for the exact `CWE-<digits>` shape, ignoring letter case around the prefix.
- Invalid CWE values fall back to the MITRE CWE index.
- The URL builders do not fetch, validate authorization, or confirm that a remote route exists.

## Usage Guidance

Consumers should keep domain values and URL values separate. Store `SecurityStoryUrgency` in application state, use `securityStoryUrgencyHref` when generating links, and use `securityStoryUrgencyFromUrl` when reading query parameters.

For remediation actions, call `securityStoryAgentFixHref` instead of concatenating `/fix` or a hash manually. Pass `fixPage: true` only when the host or route configuration supports dedicated remediation pages. For CVE destinations, call `normalizeCveId` before constructing internal or external links.

Because the module is part of the shared OpenFrame OSS Library, changes to route segments, query names, or identifier rules affect every consumer of that artifact. Update the shared types, copy constants, and route consumers together when changing the contract.

## Source and Ownership

The implementation belongs to the OpenFrame OSS Library rather than this frontend repository. This repository runs the library artifact in its web application. For implementation details, consult the [versioned Security Story Url source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/security-story-url.ts).
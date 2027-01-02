# Social Platforms

The Social Platforms module provides framework-independent helpers for working with social and communication platform metadata in OpenFrame. It normalizes external platform spellings, classifies URLs using database-defined platform rows, builds share URLs, and selects the best matching profile link.

The implementation is a JSX-free utility from the OpenFrame OSS Library and is consumed by the frontend through `@flamingo-stack/openframe-frontend-core`. Its source is [`social-platforms.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/social-platforms.ts).

## Purpose And Design

The module deliberately does not define the complete platform vocabulary. Platform records are owned by the `channel_platforms` table, which supplies names and presentation or URL metadata such as `display_name`, `base_url`, `url_pattern`, `share_url_pattern`, `category`, and `sort_order`.

The module owns only the behavior that cannot be represented safely in that table:

- Normalization of aliases supplied by external data.
- Recognition of alternate hosts such as `x.com`, `youtu.be`, and `discord.gg`.
- Pure URL classification against platform rows supplied by the caller.
- Construction of encoded share-form URLs.
- A type-safe representation of either navigational links or action links.
- Alias-aware lookup of a platform link.

This separation prevents a compile-time platform union from becoming stale when administrators add or modify a database row.

## Architecture Overview

```mermaid
flowchart LR
    PlatformRows["channel_platforms rows"] --> HostClassifier["URL host classifier"]
    PlatformRows --> ShareData["Share network data"]
    ExternalNames["External platform spellings"] --> Normalizer["Platform normalizer"]
    AlternateHosts["Known alternate hosts"] --> HostClassifier
    PageData["Page URL and title"] --> ShareBuilder["Share URL builder"]
    ShareData --> ShareBuilder
    ProfileLinks["Profile and icon links"] --> LinkPicker["Alias-aware link picker"]
    Normalizer --> LinkPicker
    HostClassifier --> ClassifiedPlatform["Canonical platform name"]
    ShareBuilder --> ShareHref["Encoded share-form URL"]
    LinkPicker --> SelectedLink["Selected social link"]
```

### Ownership Boundaries

| Concern | Owner | Role Of This Module |
| --- | --- | --- |
| Platform vocabulary | `channel_platforms` | Accepts rows as strings without duplicating the vocabulary. |
| Display names and primary URLs | `channel_platforms` | Consumes `baseUrl` and `urlPattern` values. |
| Share URL templates | `channel_platforms` | Consumes a template containing `{url}` and `{title}`. |
| Icon component mapping | Social icon presentation code | Keeps icon rendering outside this JSX-free utility. |
| External aliases | Social Platforms | Maps spellings such as `x`, `fb`, and `ig`. |
| Alternate hosts | Social Platforms | Adds host knowledge that table URL patterns cannot express. |

## Core Data Types

### Social Platform Definition

`SocialPlatformDefinition` is a narrow read model for a `channel_platforms` row:

- `name`: canonical, normally lowercase platform key.
- `baseUrl`: optional base URL used to identify the platform.
- `urlPattern`: optional URL pattern used in preference to `baseUrl` when identifying the platform.

The type intentionally excludes OAuth and media configuration fields. Those fields have separate consumers and are outside this module's responsibility.

### Social Icon Link

`SocialIconLink` represents one rendered social link. It is a discriminated union with exactly one interaction mode:

- An `href` link navigates to an external or explicitly permitted internal destination.
- An `onClick` link performs an action such as opening a share popup or copying a value.

A link cannot accidentally contain neither action nor destination, and cannot contain both. The optional `visibility` field distinguishes `external` links from `internal` links. Internal links are intended to be rendered only by surfaces that opt in and must be gated server-side.

### Share Network And Page Share

`ShareNetwork` describes one platform that supports page sharing:

- `platform`: canonical `channel_platforms.name`.
- `name`: display name used in button text.
- `urlPattern`: share-form template containing `{url}` and `{title}` placeholders.

`PageShare` groups the ordered networks for a page and may include a `feed` link. The feed is always a link rather than an action and represents the host's feed for the page's content.

## Platform Normalization

`normalizeSocialPlatform` performs three operations:

1. Returns `null` for `null`, `undefined`, empty, or whitespace-only input.
2. Trims and lowercases all other input.
3. Resolves known aliases and passes unknown names through unchanged.

The pass-through behavior is important. The utility is not authoritative about which platforms exist, so an unrecognized string must remain available for database-defined platforms added later.

### Alias Map

| Incoming spelling | Canonical name |
| --- | --- |
| `x` | `twitter` |
| `mail` | `email` |
| `web` | `website` |
| `url` | `website` |
| `yt` | `youtube` |
| `ig` | `instagram` |
| `fb` | `facebook` |
| `generic` | `website` |

The map is exposed as `SOCIAL_PLATFORM_ALIASES`, allowing consumers that need to inspect or reuse the accepted spellings to use the same source of truth.

```mermaid
flowchart TD
    Input["Platform input"] --> Present{{"Value present?"}}
    Present -->|"No"| Empty["Return null"]
    Present -->|"Yes"| Clean["Trim and lowercase"]
    Clean --> Blank{{"Blank after cleanup?"}}
    Blank -->|"Yes"| Empty
    Blank -->|"No"| Alias{{"Known alias?"}}
    Alias -->|"Yes"| Canonical["Return mapped canonical name"]
    Alias -->|"No"| PassThrough["Return cleaned name unchanged"]
```

## Host Matching And URL Classification

### Host Matching

`hostMatches` compares a candidate hostname with a domain using boundary-aware matching:

- It is case-insensitive.
- A leading `www.` is ignored on both values.
- An exact match succeeds.
- A subdomain match succeeds, such as `www.github.com` against `github.com`.
- A suffix collision does not succeed, so `notgithub.com` does not match `github.com`.

This avoids classifying unrelated domains merely because their text ends with the same characters.

### Platform Hosts

`socialPlatformHosts` derives the primary host from `urlPattern`, falling back to `baseUrl` when the pattern does not contain a valid URL. It then appends any alternate hosts registered for the platform.

The alternate-host table currently includes:

| Platform | Alternate host |
| --- | --- |
| `twitter` | `x.com` |
| `youtube` | `youtu.be` |
| `discord` | `discord.gg` |
| `telegram` | `telegram.org` |
| `facebook` | `fb.com` |

A platform contributes alternate hosts only when the caller supplies a row with the matching `name`. This keeps alternate-host knowledge additive rather than turning the module into a second platform registry.

### URL Classification

`classifySocialHost` accepts a URL and the caller's loaded platform rows. It returns:

- The matching database-defined platform name when a primary or alternate host matches.
- `website` when the value parses as a URL but matches no supplied platform row.
- `null` when the value is not a valid URL.

The function is pure because the platform rows are explicit input. It can therefore be used by server-side data access, frontend rendering, and scripts without hidden database access or React dependencies.

```mermaid
flowchart TD
    Url["Candidate URL"] --> Parse["Parse hostname"]
    Parse --> Valid{{"Valid URL?"}}
    Valid -->|"No"| NullResult["Return null"]
    Valid -->|"Yes"| Rows["Inspect supplied platform rows"]
    Rows --> Hosts["Compare primary and alternate hosts"]
    Hosts --> Match{{"Host matches?"}}
    Match -->|"Yes"| PlatformResult["Return platform.name"]
    Match -->|"No"| WebsiteResult["Return website"]
```

## Share URL Construction

`shareFormUrl` fills a `ShareNetwork.urlPattern` for one page. It replaces every `{url}` and `{title}` placeholder with the corresponding page value after applying `encodeURIComponent`.

The replacement is performed in one pass and preserves the distinction between fields. A title containing the literal text `{url}` remains title content when it is inserted as the title value; it is not recursively interpreted as another template placeholder.

### Share URL Flow

```mermaid
sequenceDiagram
    participant Page as Page metadata
    participant Network as Share network
    participant Builder as Share URL builder
    participant Browser as Browser
    Page->>Builder: Provide URL and title
    Network->>Builder: Provide share URL pattern
    Builder->>Builder: Encode URL and title
    Builder-->>Browser: Return completed share-form URL
    Browser->>Network: Open share destination
```

A caller should treat the result as a URL for the platform's share form and decide separately whether it opens a popup, a new tab, or another approved surface.

## Alias-Aware Link Selection

`pickSocialLink` finds a link in any array of objects with a `platform` field. It normalizes both the requested platform and each link's platform before comparing them.

Behavior includes:

- Returns `undefined` when the requested platform is blank or normalization produces `null`.
- Returns `undefined` when the input list is absent.
- Matches case-insensitively.
- Treats aliases as equivalent, so a request for `twitter` can match a link labeled `x`.
- Returns the first matching link, preserving caller order.

The generic type parameter preserves the complete shape of the selected object, so callers do not lose metadata attached to profile rows or rendered link models.

```mermaid
flowchart LR
    Requested["Requested platform"] --> NormalizeRequest["Normalize request"]
    Links["Candidate links"] --> NormalizeLinks["Normalize each link.platform"]
    NormalizeRequest --> Compare["Compare canonical names"]
    NormalizeLinks --> Compare
    Compare --> First["Return first match"]
    Compare --> Missing["Return undefined when no match"]
```

## Typical Runtime Flows

### Rendering A Social Profile Link

1. Load a profile or channel row that contains a platform spelling and a destination.
2. Use `normalizeSocialPlatform` when a canonical key is needed.
3. Resolve the platform's icon using the presentation layer's icon registry, not this module.
4. Create a `SocialIconLink` with either `href` or `onClick`.
5. Apply the `visibility` policy before rendering internal destinations.

### Classifying User- or CMS-Provided URLs

1. Load the current `channel_platforms` rows.
2. Pass the candidate URL and rows to `classifySocialHost`.
3. Use the returned platform name to select display metadata or category behavior.
4. Treat `website` as the catch-all for valid but unrecognized hosts.
5. Treat `null` as invalid input rather than as a website URL.

### Building A Page Share Bar

1. Load ordered share networks from the host's platform configuration.
2. Construct a `PageShare` object with those networks and an optional feed link.
3. Call `shareFormUrl` for each network with the page URL and title.
4. Render the resulting action through the consuming UI component.
5. Keep the feed as a normal `href` link, consistent with the `PageShare` contract.

## Dependency And Integration Model

The frontend consumes this module from the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core`. In the current repository ecosystem metadata, that dependency is pinned to the package preview URL ending in `@0.0.1124`.

The module is intentionally a leaf utility:

- It uses standard URL parsing and encoding.
- It contains no JSX or React dependency.
- It does not load platform rows itself.
- It does not perform network requests.
- It does not own icon components.
- It can be imported by server-only data-access code and hub scripts without pulling in a UI runtime.

```mermaid
flowchart TD
    App["OpenFrame frontend"] --> CorePackage["openframe-frontend-core package"]
    CorePackage --> SocialModule["Social Platforms"]
    SocialModule --> PlatformRows["Caller-provided channel_platforms rows"]
    SocialModule --> PureResults["Names, hosts, links, and share URLs"]
    PureResults --> UI["Rendering and interaction surfaces"]
```

## Error And Edge-Case Behavior

| Input condition | Result |
| --- | --- |
| Missing platform name | `normalizeSocialPlatform` returns `null`. |
| Whitespace-only platform name | `normalizeSocialPlatform` returns `null`. |
| Unknown platform name | Normalized lowercase name passes through. |
| Missing hostname | `hostMatches` returns `false`. |
| Invalid base or pattern URL | That value contributes no primary host. |
| Invalid candidate URL | `classifySocialHost` returns `null`. |
| Valid URL with no matching row | `classifySocialHost` returns `website`. |
| Missing link collection | `pickSocialLink` returns `undefined`. |
| Missing requested platform | `pickSocialLink` returns `undefined`. |
| Share template with URL or title | Values are percent-encoded before substitution. |

## Maintenance Guidance

When adding a platform, prefer adding or editing its `channel_platforms` row. Do not add it to a TypeScript union or create a second complete platform list in this module.

When external services introduce another spelling, add an alias only if the spelling is a stable external representation and maps to a database-defined canonical name. When a service introduces another hostname, add it to `SOCIAL_PLATFORM_ALT_HOSTS` only when the primary database URL pattern cannot express it. If alternate-host requirements grow substantially, move that data into an `alt_hosts` database column rather than continuing to expand the hardcoded map.

Keep URL classification and normalization pure. Database loading, authorization, icon rendering, popup policy, and internal-link gating belong to the caller or to the appropriate application layer.

## Summary

Social Platforms is the shared boundary between flexible, database-defined platform configuration and the normalized values required by application code. Its small API handles the difficult cases—aliases, alternate domains, safe host matching, encoded share templates, and mutually exclusive link actions—without duplicating platform ownership or coupling utility code to React.

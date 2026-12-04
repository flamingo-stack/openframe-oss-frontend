# Utils Social Platforms

The Utils Social Platforms module provides framework-agnostic helpers for handling social-platform identifiers and links. It normalizes aliases, identifies platforms from URL hostnames, selects links from heterogeneous collections, and defines the shared link contract used by presentation code.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this repository's web application. Its source is [social-platforms.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/social-platforms.ts).

## Purpose and Design Boundaries

Utils Social Platforms intentionally does **not** define the complete platform catalog. The catalog is stored in the `channel_platforms` table and can be changed by administrators. Each caller supplies the platform rows it has loaded, allowing newly added rows to work without changing a TypeScript union or hardcoded tuple.

The module owns two kinds of cross-cutting behavior:

- **External spelling normalization**: aliases such as `x`, `fb`, `yt`, and `generic` are mapped to canonical database names.
- **URL and link mechanics**: host matching, platform classification, platform-specific link selection, and the React-free rendered-link type.

The module also maintains the small amount of host knowledge that cannot be expressed by a platform row's primary URL pattern, such as `x.com`, `youtu.be`, and `discord.gg`.

## Architecture Overview

```mermaid
flowchart LR
    Rows["Loaded channel_platforms rows"] --> Hosts["socialPlatformHosts"]
    Aliases["External platform spellings"] --> Normalize["normalizeSocialPlatform"]
    Url["Candidate URL"] --> Classify["classifySocialHost"]
    Hosts --> Classify
    Classify --> Result["Canonical platform name or website"]
    Links["Profile or rendered links"] --> Pick["pickSocialLink"]
    Normalize --> Pick
    Pick --> Selected["Selected link or undefined"]
    Type["SocialIconLink"] --> Render["Social icon and link surfaces"]
```

### Runtime Ownership

| Concern | Owner | Role of Utils Social Platforms |
| --- | --- | --- |
| Platform catalog, labels, URL patterns, and ordering | `channel_platforms` data | Accepts rows as input; does not duplicate the catalog |
| Platform aliases | `SOCIAL_PLATFORM_ALIASES` | Maps external spellings to canonical names |
| Primary platform host | `baseUrl` or `urlPattern` on a row | Extracts the host dynamically |
| Alternate hostnames | `SOCIAL_PLATFORM_ALT_HOSTS` | Adds rename, share, or invite domains |
| Icon components | Social icon presentation code | Supplies the platform name used to resolve icons |
| Rendered link behavior | `SocialIconLink` | Enforces exactly one navigation or interaction action |

## Core Types and Constants

### SocialPlatformDefinition

`SocialPlatformDefinition` is the narrow read model expected by the helpers. It contains only fields needed for URL classification and link construction:

- `name`: the canonical, lowercase `channel_platforms.name` value.
- `baseUrl`: an optional base URL.
- `urlPattern`: an optional URL pattern, possibly containing a username placeholder.

The type deliberately excludes OAuth and media configuration fields. Those concerns have separate consumers and are outside this module's responsibility.

### SocialIconLink

`SocialIconLink` describes a rendered social link without importing React. It requires:

- `platform`: the platform identifier.
- `label`: an optional display label.
- `visibility`: optional `external` or `internal` behavior metadata.
- Exactly one action:
  - `href` for an anchor, normally opened in a new tab.
  - `onClick` for a share popup or copy-to-clipboard interaction.

The discriminated union makes a no-op link impossible to represent. Internal links are intended to be rendered only by surfaces that explicitly opt in and must be gated server-side.

### SOCIAL_PLATFORM_ALIASES

`SOCIAL_PLATFORM_ALIASES` is a `Record<string, string>` containing accepted external spellings:

| Input spelling | Canonical name |
| --- | --- |
| `x` | `twitter` |
| `mail` | `email` |
| `web`, `url`, `generic` | `website` |
| `yt` | `youtube` |
| `ig` | `instagram` |
| `fb` | `facebook` |

This map is an alias map, not a platform vocabulary. Values are expected to correspond to names in `channel_platforms`; unknown names are preserved rather than rejected.

### SOCIAL_PLATFORM_ALT_HOSTS

`SOCIAL_PLATFORM_ALT_HOSTS` contains additive alternate domains keyed by canonical platform name:

| Platform | Alternate host |
| --- | --- |
| `twitter` | `x.com` |
| `youtube` | `youtu.be` |
| `discord` | `discord.gg` |
| `telegram` | `telegram.org` |
| `facebook` | `fb.com` |

Primary hosts still come from the supplied platform row. If a platform row does not exist, its alternate-host entry does not participate in classification.

## Normalization Flow

`normalizeSocialPlatform` performs three operations in order:

1. Return `null` for a missing value.
2. Convert the value to lowercase and trim surrounding whitespace.
3. Return `null` for an empty result; otherwise resolve an alias or return the normalized input unchanged.

The pass-through behavior is important. Because the database owns the platform vocabulary, an application can carry a newly added platform name without this utility knowing about it.

```mermaid
flowchart TD
    Input["Platform input"] --> Present{"Value present?"}
    Present -->|"No"| Null["Return null"]
    Present -->|"Yes"| Clean["Lowercase and trim"]
    Clean --> Empty{"Blank after cleanup?"}
    Empty -->|"Yes"| Null
    Empty -->|"No"| Alias{"Known alias?"}
    Alias -->|"Yes"| Canonical["Return canonical database name"]
    Alias -->|"No"| PassThrough["Return cleaned input"]
```

## Host Matching and Classification

### hostMatches

`hostMatches(hostname, domain)` compares normalized hostnames using two valid forms:

- An exact match, such as `github.com` and `github.com`.
- A subdomain match, such as `www.github.com` or `docs.github.com` against `github.com`.

Both values are lowercased and a leading `www.` is removed. The suffix check includes a dot boundary, so `notgithub.com` does not match `github.com`.

### Host Extraction

The private `hostOf` helper parses a URL-like value using the built-in `URL` constructor. Values without a scheme are treated as HTTPS URLs. Invalid or absent values produce `null` rather than throwing.

For each platform, `socialPlatformHosts` selects the host from `urlPattern` first and falls back to `baseUrl`. It then appends any alternate hosts for that platform. This gives URL patterns precedence while preserving support for platform-specific aliases and share domains.

### classifySocialHost

`classifySocialHost(url, platforms)` is a pure classifier over caller-provided rows:

- Returns the matching `platform.name` when the URL host matches a primary or alternate host.
- Returns `website` when the URL parses but matches no supplied platform row.
- Returns `null` when the value cannot be parsed as a URL.

The `website` fallback corresponds to the table's catch-all row rather than a locally declared platform union.

```mermaid
flowchart TD
    Url["URL or URL-like value"] --> Parse["Extract hostname"]
    Parse --> Valid{"Hostname parsed?"}
    Valid -->|"No"| Invalid["Return null"]
    Valid -->|"Yes"| Iterate["Inspect supplied platform rows"]
    Iterate --> Domains["Build primary and alternate hosts"]
    Domains --> Match{"Host matches?"}
    Match -->|"Yes"| Name["Return platform name"]
    Match -->|"No"| More{"More rows?"}
    More -->|"Yes"| Iterate
    More -->|"No"| Website["Return website"]
```

## Link Selection

`pickSocialLink` finds the first link whose `platform` field normalizes to the requested platform. It is generic over any object shape containing `platform: string`, so it works with both mapped profile rows and `SocialIconLink` values.

Selection is:

- Case-insensitive.
- Whitespace-tolerant.
- Alias-aware on both the requested platform and each link.
- Safe for `null` or `undefined` link collections.

It returns `undefined` when the requested platform is blank, the collection is absent, or no link matches. It preserves the original object rather than constructing a new link, so additional caller-owned fields remain available.

```mermaid
sequenceDiagram
    participant Caller
    participant Picker as pickSocialLink
    participant Normalizer as normalizeSocialPlatform
    Caller->>Picker: links and requested platform
    Picker->>Normalizer: normalize requested platform
    Normalizer-->>Picker: canonical target or null
    Picker->>Normalizer: normalize each link platform
    Normalizer-->>Picker: canonical link platform
    Picker-->>Caller: first matching link or undefined
```

## Typical Integration Pattern

A caller that loads platform rows from the database can classify URLs without embedding a second platform list:

```typescript
const platform = classifySocialHost(profileUrl, channelPlatforms);
const matchingLink = pickSocialLink(profileLinks, platform ?? 'website');
```

A presentation layer can then use `SocialIconLink` to distinguish ordinary navigation from an interaction:

```typescript
const externalLink: SocialIconLink = {
  platform: 'twitter',
  label: 'Twitter',
  href: 'https://twitter.com/example',
  visibility: 'external',
};

const shareLink: SocialIconLink = {
  platform: 'linkedin',
  label: 'Share on LinkedIn',
  onClick: () => openShareDialog(),
};
```

The examples show the contract shape; the actual platform catalog, labels, and icon resolution remain data- and presentation-layer responsibilities.

## Dependencies and Consumers

Utils Social Platforms is a leaf utility in the shared `openframe-frontend-core` library. It is JSX-free so server-only data-access layers and scripts can import its types and classifiers without pulling in React.

Its direct inputs are:

- Platform rows loaded by the caller from `channel_platforms`.
- URL-like values supplied by profile, contact, or content data.
- Link collections with a `platform` field.

Its outputs are plain strings, arrays, objects, or `SocialIconLink` values. It does not perform network requests, access browser storage, render UI, or mutate the platform catalog.

```mermaid
flowchart LR
    Catalog["channel_platforms data"] --> App["OpenFrame application"]
    App --> Core["openframe-frontend-core"]
    Core --> Utils["Utils Social Platforms"]
    Utils --> Classifier["Platform classification"]
    Utils --> Selector["Link selection"]
    Utils --> Contract["SocialIconLink contract"]
    Classifier --> App
    Selector --> App
    Contract --> App
```

## Error Handling and Edge Cases

- Missing platform inputs normalize to `null`.
- Unknown non-empty platform names are passed through, not rejected.
- Invalid URL values classify as `null`.
- Parseable URLs that match no loaded row classify as `website`.
- Host matching is case-insensitive and supports subdomains.
- The dot-boundary suffix check prevents false positives such as `notgithub.com` matching `github.com`.
- A platform's alternate hosts are useful only when the corresponding platform row is present in the supplied collection.
- `pickSocialLink` returns the original first match and does not merge or rewrite link data.
- `SocialIconLink` prevents links that have neither `href` nor `onClick`, and prevents values that define both actions.

## Maintenance Guidance

When adding a platform:

1. Add the platform row to `channel_platforms`; do not add it to a TypeScript union in this module.
2. Ensure the row has an appropriate `base_url` or `url_pattern` for primary-host classification.
3. Add an entry to `SOCIAL_PLATFORM_ALT_HOSTS` only when an alternate hostname cannot be represented by the row's URL pattern.
4. Add an alias only for an externally used spelling, and map it to the database name.
5. Keep icon-component registration in the social icon presentation module, where `icon_name` is resolved.

When changing URL behavior, test exact hosts, subdomains, leading `www.`, invalid URLs, alternate hosts, and similarly named domains. When changing link behavior, test aliases on both sides of `pickSocialLink` and verify the `SocialIconLink` action union remains exclusive.

## Summary

Utils Social Platforms centralizes the mechanics of social-link interoperability while leaving platform ownership with the database. Its separation between catalog data, alias normalization, host classification, and rendered-link contracts prevents vocabulary drift and keeps the shared utility usable from both browser and server-oriented code.
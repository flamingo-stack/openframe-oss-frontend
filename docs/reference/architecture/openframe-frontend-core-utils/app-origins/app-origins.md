# App Origins

The App Origins module provides the origin policy used by OpenFrame frontend utilities when resolving application URLs and deciding whether untrusted media may be loaded. It is supplied by the `@flamingo-stack/openframe-frontend-core` library and runs in this repository's web application.

The module distinguishes three related concepts:

- The current page origin, including native-shell schemes such as `capacitor://` and `tauri://`.
- Additional origins explicitly sanctioned by the host's embed authentication adapter.
- The host's public storage origin, which can serve publicly readable files but must never receive an authentication bearer token.

This distinction prevents untrusted Markdown from turning application URL helpers into arbitrary third-party fetchers or credential destinations.

## Source and Scope

The implementation is maintained in the OpenFrame OSS Library:

- [App Origins source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/app-origins.ts)
- Consumed through `@flamingo-stack/openframe-frontend-core` version `0.0.1124` from the configured package preview artifact.

The module contains the `AppOrigins` contract, the server and browser origin snapshot logic, URL resolution helpers, and media-safety checks.

## Architecture Overview

The module is a small policy boundary between browser or server URL handling, the registered embed authentication adapter, and consumers that render or fetch media.

```mermaid
flowchart TD
    Runtime["Browser or Server Runtime"] --> Read["readAppOrigins"]
    Adapter["Registered Embed Auth Adapter"] --> Read
    Read --> Snapshot["AppOrigins Snapshot"]
    Snapshot --> Resolve["resolveAppOriginUrl"]
    Snapshot --> Media["isAppMediaUrl"]
    Snapshot --> Notice["blockedMediaUrl"]
    Resolve --> Absolute["absoluteHttpUrl"]
    Media --> FetchPolicy["Media Loading Policy"]
    Notice --> UserNotice["Blocked Media Notice"]
```

### Runtime Responsibilities

| Layer | Responsibility |
| --- | --- |
| Runtime | Supplies `window.location.href` in the browser, or no page URL during server rendering. |
| Embed authentication adapter | Supplies the host-sanctioned `allowedOrigins` list and notifies subscribers when it changes. |
| App Origins | Creates a stable origin snapshot and applies URL and media policy. |
| Consumers | Use the policy before rendering untrusted media or sending authenticated requests. |

The module does not perform network requests. It classifies and resolves URLs so another component can make a safe loading decision.

## Origin Model

`AppOrigins` is the central policy value:

```typescript
interface AppOrigins {
  readonly pageUrl: string | null;
  readonly allowedOrigins: readonly string[];
  readonly storageOrigin?: string;
}
```

- `pageUrl` is the page root URL, such as `https://host/` or `capacitor://localhost/`. It is `null` during server rendering.
- `allowedOrigins` contains origins sanctioned by the registered host adapter. These origins may be used for application URL resolution and authenticated embed requests.
- `storageOrigin` identifies the host's public storage origin. Public files under the storage path may be used as media, but the origin remains separate from `allowedOrigins` so authenticated fetch code does not send a bearer token there.

The server constant is:

```typescript
const SERVER_APP_ORIGINS = {
  pageUrl: null,
  allowedOrigins: [],
};
```

The actual constant is frozen, including its empty origin list. It represents the first server answer and the initial hydrating-client answer: only relative URLs can resolve to the application placeholder during server-side classification.

## Origin Snapshot Lifecycle

`readAppOrigins` returns the current `AppOrigins` value. In a browser it derives the page root from `window.location.href`, then reads `allowedOrigins` from the registered embed authentication adapter. It intentionally uses the origin-level page root rather than the complete URL, so query-string changes do not cause every rendered Markdown body to be reparsed.

On the server, or if the browser location cannot be parsed, it returns `SERVER_APP_ORIGINS`.

The browser snapshot is replaced only when one of these values changes:

1. The page root changes.
2. The number of allowed origins changes.
3. An allowed origin at an existing index changes.

Otherwise, callers receive the same object identity. This makes the snapshot suitable for external-store consumers that need stable values between updates.

```mermaid
flowchart TD
    Start["readAppOrigins"] --> Browser{{"Browser Runtime?"}}
    Browser -->|"No"| Server["Return SERVER_APP_ORIGINS"]
    Browser -->|"Yes"| Location["Parse window.location.href into page root"]
    Location --> Valid{{"Location Valid?"}}
    Valid -->|"No"| Server
    Valid -->|"Yes"| Adapter["Read adapter allowedOrigins"]
    Adapter --> Changed{{"Page or allowed origins changed?"}}
    Changed -->|"No"| Existing["Return existing snapshot"]
    Changed -->|"Yes"| Replace["Create new snapshot"]
```

`subscribeAppOrigins` is an alias for the embed adapter registry's subscription function. Consumers can subscribe to host registration, replacement, or clearing of the adapter, because any of those events can change `allowedOrigins`.

## URL Resolution

### `resolveAppOriginUrl`

`resolveAppOriginUrl(url, origins)` resolves a URL against the supplied page root and returns a `URL` only when the result belongs to an accepted application origin.

Resolution rules are applied in this order:

1. Parse the page root. On the server, use the internal `http://app.invalid/` base so relative URLs can still be classified.
2. Resolve the input URL against that page root.
3. Accept URLs on the page's own scheme and host.
4. Reject non-HTTP and non-HTTPS URLs that are not on the page origin. This prevents arbitrary schemes from entering the sanctioned-origin path.
5. Accept HTTP or HTTPS URLs only when their serialized `origin` is present in `allowedOrigins`.
6. Return `null` for malformed URLs or URLs outside the accepted set.

The page-origin comparison does not rely on `URL.origin`. That is important for schemes such as `capacitor://`, where browsers may report `URL.origin` as `"null"`. Instead, `isPageOriginUrl` and the internal comparison match the page's `protocol` and `host`.

```mermaid
flowchart TD
    Input["Input URL"] --> Parse["Resolve against page root"]
    Parse --> Valid{{"Parse Successful?"}}
    Valid -->|"No"| Reject["Return null"]
    Valid -->|"Yes"| Page{{"Same page protocol and host?"}}
    Page -->|"Yes"| Accept["Return resolved URL"]
    Page -->|"No"| Scheme{{"HTTP or HTTPS?"}}
    Scheme -->|"No"| Reject
    Scheme -->|"Yes"| Allowed{{"Origin in allowedOrigins?"}}
    Allowed -->|"Yes"| Accept
    Allowed -->|"No"| Reject
```

### `isPageOriginUrl`

`isPageOriginUrl(target, origins)` checks whether an already parsed `URL` is on the page's own origin. It uses protocol and host equality, preserving correct behavior for native-shell page schemes.

### `absoluteHttpUrl`

`absoluteHttpUrl(url, origins)` resolves an input against the page root and returns the resulting absolute URL only when its protocol is `http:` or `https:`. It does not require the final URL to be on an allowed application origin. Its purpose is presentation, particularly naming the host involved in a blocked-media notice.

It returns `null` for malformed inputs and for non-HTTP schemes.

## Media Safety Policy

### `isAppMediaUrl`

`isAppMediaUrl(url, origins)` determines whether untrusted Markdown may load a URL as media.

A URL is allowed when either of the following is true:

- It resolves to the page origin or a host-sanctioned origin, and it is not an application URL fetcher.
- It is a file under the host's public storage path on `storageOrigin`.

The public storage rule applies only to this exact path prefix:

```text
/storage/v1/object/public/
```

The storage URL is resolved and its origin is compared before the path is checked. This prevents path traversal such as `..` from escaping the public storage folder. Storage URLs are intentionally not treated as `allowedOrigins`; they may be readable media, but they are not destinations for authenticated requests.

Third-party URLs outside the sanctioned origins are rejected, even if they look like ordinary images. This prevents an author's URL from causing the browser or an application fetcher to contact an arbitrary host.

## URL Fetcher Protection

Some paths appear to belong to the application but fetch a URL supplied through a query parameter. Allowing those paths as media would still make the application contact an attacker-controlled destination. The module therefore excludes these route families:

- `api/image-proxy`
- `api/og-scraper` and `api/blog/og-scraper`
- `api/og-placeholder`
- `api/video-poster`
- `_next/image`

The route matcher works at segment boundaries and tolerates a prefix such as a tenant or content proxy path. Before matching, the pathname is percent-decoded and repeated slashes or backslashes are normalized to one slash. If decoding fails, the path is treated as a fetcher, which is the safer result for a media URL.

Generated image routes receive an additional check. A path matching `images/<name>.png` is considered a fetcher when it contains either a `src` or `domain` query parameter. A plain image with neither parameter is not automatically rejected because it may be a static picture rather than a generated image lookup.

```mermaid
flowchart TD
    MediaInput["Candidate Media URL"] --> ResolveMedia["resolveAppOriginUrl"]
    ResolveMedia --> AppTarget{{"Accepted App Origin?"}}
    AppTarget -->|"Yes"| Fetcher{{"URL Fetcher Path?"}}
    Fetcher -->|"No"| AllowApp["Allow Application Media"]
    Fetcher -->|"Yes"| Deny["Reject Media"]
    AppTarget -->|"No"| Storage{{"Public File on storageOrigin?"}}
    Storage -->|"Yes"| AllowStorage["Allow Public Storage Media"]
    Storage -->|"No"| Deny
```

## Blocked-Media Diagnostics

`blockedMediaUrl(url, origins)` produces the absolute HTTP URL to name in a blocked-media notice. It is designed to explain the destination that an application fetcher would ultimately contact rather than merely displaying the application's proxy URL.

The function follows up to three nested fetcher hops. For each hop it:

1. Resolves the current URL through the application-origin policy.
2. Checks whether the resolved target is an application URL fetcher.
3. Reads the next destination from `url`, then `src`, or finally `domain` converted to `https://<domain>`.
4. Trims the nested value and continues.

After the hop limit or when no nested destination remains, it calls `absoluteHttpUrl`. This makes diagnostics useful for routes such as a content proxy in front of an image proxy while bounding work on malformed or deeply nested input.

```mermaid
flowchart TD
    NoticeInput["Blocked URL"] --> Hop["Resolve current URL"]
    Hop --> Fetcher{{"Application Fetcher?"}}
    Fetcher -->|"No"| Name["absoluteHttpUrl(current)"]
    Fetcher -->|"Yes"| Nested["Read url, src, or domain"]
    Nested --> Limit{{"At most three hops?"}}
    Limit -->|"Yes"| Hop
    Limit -->|"No"| Name
    Name --> Result["URL for the notice or null"]
```

## Component Interaction

The typical rendering path is policy-first: a consumer obtains an origin snapshot, resolves or classifies a candidate URL, and only then decides whether to render media or use an authenticated transport.

```mermaid
sequenceDiagram
    participant Consumer as Media Consumer
    participant Origins as App Origins
    participant Adapter as Embed Auth Adapter
    participant Browser as Browser or Server
    Consumer->>Origins: readAppOrigins()
    Origins->>Browser: Read page root when in browser
    Origins->>Adapter: Read allowed origins
    Adapter-->>Origins: allowedOrigins
    Origins-->>Consumer: AppOrigins snapshot
    Consumer->>Origins: isAppMediaUrl(url, snapshot)
    Origins->>Origins: Resolve URL and inspect fetcher path
    Origins-->>Consumer: true or false
    Consumer->>Origins: blockedMediaUrl(url, snapshot)
    Origins-->>Consumer: Absolute diagnostic URL or null
```

## API Reference

| Export | Role | Key behavior |
| --- | --- | --- |
| `AppOrigins` | Policy contract | Holds page, sanctioned, and public-storage origins. |
| `SERVER_APP_ORIGINS` | Server policy | Uses `null` page URL and no sanctioned origins. |
| `readAppOrigins` | Snapshot reader | Returns stable browser snapshots and the server policy during SSR. |
| `subscribeAppOrigins` | Change subscription | Forwards embed adapter registry changes. |
| `isPageOriginUrl` | Page-origin predicate | Matches protocol and host, including native-shell schemes. |
| `resolveAppOriginUrl` | Safe resolver | Accepts page-origin URLs and explicitly sanctioned HTTP(S) origins. |
| `isAppMediaUrl` | Media policy | Rejects third-party media and application URL fetchers, while allowing approved public storage files. |
| `blockedMediaUrl` | Diagnostic formatter | Follows up to three fetcher hops and names the ultimate HTTP(S) target. |
| `absoluteHttpUrl` | Absolute formatter | Resolves and returns only HTTP(S) URLs. |

## Security and Correctness Considerations

- Do not add a host to `allowedOrigins` merely because it serves public media. Public storage is deliberately represented by `storageOrigin` and is excluded from authenticated-origin policy.
- Keep URL fetcher routes in the centralized matcher. A route that fetches a query-string URL can be dangerous even when the route itself is served from the application origin.
- Preserve the page protocol and host comparison rather than replacing it with `URL.origin`; native schemes can have a serialized origin of `"null"`.
- Pass a captured `AppOrigins` snapshot when classification must remain consistent across a render or hydration boundary.
- Treat a malformed percent-encoded pathname as a fetcher. Failing closed is preferable to allowing an ambiguous route.
- The module is a classifier, not a fetch implementation. Consumers remain responsible for applying the result before creating image, media, or authenticated fetch requests.

## Operational Flow Summary

```mermaid
flowchart LR
    Candidate["Candidate URL"] --> Snapshot["Origin Snapshot"]
    Snapshot --> Resolve["Resolve Accepted Origin"]
    Resolve --> Route["Inspect Route"]
    Route --> Decision{{"Safe Media Destination?"}}
    Decision -->|"Yes"| Render["Render or Load Media"]
    Decision -->|"No"| Explain["Name Blocked Destination"]
```

In short, App Origins establishes a single, reusable origin policy for browser, native-shell, and server-rendered contexts. It combines host authorization with route-aware media filtering, allowing trusted application content and explicitly public storage while preventing untrusted content from turning application routes into open fetchers.

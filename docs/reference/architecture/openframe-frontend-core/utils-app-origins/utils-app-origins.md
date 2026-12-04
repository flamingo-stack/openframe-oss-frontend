# Utils App Origins

The Utils App Origins module centralizes the trust boundary for application-owned URLs and media. It identifies the current page origin, incorporates origins sanctioned by the host authentication adapter, resolves relative and absolute URLs, and rejects unsafe protocols or application paths that proxy third-party content.

The module is supplied by the OpenFrame frontend core artifact and is implemented in [`app-origins.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/app-origins.ts). The consuming frontend uses these utilities when rendering content that may contain untrusted URLs.

## Purpose and Scope

The Utils App Origins module answers two related questions:

1. **Does this URL belong to an application origin that the host trusts?**
2. **Can this URL be loaded directly as media without causing a third-party fetch through an application proxy?**

It supports browser pages served over HTTP or HTTPS as well as native-shell schemes such as `capacitor://` and `tauri://`. It also provides server-safe behavior for rendering and hydration, where no browser page exists yet.

The module does not perform network requests, fetch media, or validate arbitrary remote hosts independently. Instead, it produces normalized decisions and URLs for callers such as markdown renderers, authenticated asset loaders, and media-blocking notices.

## Architecture Overview

```mermaid
flowchart TD
    Caller["Content or Media Caller"] --> Origins["readAppOrigins"]
    Origins --> Page["Current Page Root"]
    Origins --> Adapter["Registered Embed Auth Adapter"]
    Adapter --> Allowed["Sanctioned Allowed Origins"]
    Caller --> Resolve["resolveAppOriginUrl"]
    Resolve --> Decision{"Same Page or Allowed Origin?"}
    Decision -->|"Yes"| Media["isAppMediaUrl"]
    Decision -->|"No"| Block["Reject or Return Null"]
    Media --> Fetcher{"Application URL Fetcher?"}
    Fetcher -->|"No"| Safe["Direct App Media Allowed"]
    Fetcher -->|"Yes"| Block
    Block --> Notice["blockedMediaUrl"]
```

At runtime, the trust set consists of the page root plus the origins exposed through the registered embed authentication adapter. The page root is always considered application-owned. Additional origins are accepted only when the adapter explicitly lists them.

## Core Data Model

### `AppOrigins`

`AppOrigins` is the immutable shape used by the module to represent the current trust context:

- `pageUrl`: the page root URL, or `null` during server rendering.
- `allowedOrigins`: an ordered list of additional origin strings sanctioned by the host.

The page URL is normalized to the root path, such as `https://host/` or `capacitor://localhost/`. Query strings and page paths do not affect the snapshot. This prevents every query-string change from causing consumers such as markdown renderers to reprocess their content.

### Server Snapshot

`SERVER_APP_ORIGINS` is the server-side answer:

- `pageUrl` is `null` because there is no browser page.
- `allowedOrigins` is empty.

For URL resolution, the module uses the internal base `http://app.invalid/` when `pageUrl` is `null`. This makes relative URLs resolvable on the server while ensuring that only relative URLs can resolve to the synthetic page origin. No real external origin is implicitly trusted.

## Origin Snapshot Lifecycle

`readAppOrigins` returns the current origin snapshot. On the server it returns `SERVER_APP_ORIGINS`. In a browser it performs these steps:

1. Resolve `/` against `window.location.href` to obtain the page root.
2. Read `allowedOrigins` from the registered embed authentication adapter.
3. Compare the page root and allowed-origin sequence with the cached snapshot.
4. Reuse the existing object when nothing changed.
5. Create a new snapshot when the page root or allowed origins change.

The stable-object behavior is important for consumers that use external-store semantics. A caller can safely treat an unchanged object identity as an unchanged trust decision.

`subscribeAppOrigins` is an alias for the adapter registry subscription. Hosts should notify this subscription when an authentication adapter is registered, replaced, or cleared, because those events can change the allowed-origin set.

```mermaid
sequenceDiagram
    participant Consumer as Content Consumer
    participant Origins as Utils App Origins
    participant Adapter as Embed Auth Adapter Registry
    participant Window as Browser Window
    Consumer->>Origins: readAppOrigins()
    Origins->>Window: Resolve page root from href
    Origins->>Adapter: Read allowedOrigins
    Adapter-->>Origins: Sanctioned origin list
    Origins-->>Consumer: Stable AppOrigins snapshot
    Adapter-->>Origins: Adapter change notification
    Origins-->>Consumer: Subscription callback
```

## URL Resolution Rules

### `resolveAppOriginUrl`

`resolveAppOriginUrl(url, origins)` parses a URL against the supplied page root, or the current snapshot when `origins` is omitted. It returns a `URL` only when all of the following are true:

- The input can be parsed as a URL.
- The resolved target is on the page origin, or its origin appears in `allowedOrigins`.
- A non-page target uses `http:` or `https:`.

Invalid input, unsupported protocols, and unsanctioned origins return `null`.

Relative URLs resolve against the page root. This means a relative path is considered application-owned, while an absolute third-party URL is not accepted unless its exact HTTP origin was sanctioned by the host.

### Native-Shell Origin Comparison

The module intentionally compares `protocol` and `host` rather than `URL.origin`. Browsers report `URL.origin` as `"null"` for schemes such as `capacitor://`, so an origin-string comparison would incorrectly reject URLs belonging to the native page. The helper `isOnPage` provides the scheme-and-host comparison used by `isPageOriginUrl` and `resolveAppOriginUrl`.

### `isPageOriginUrl`

`isPageOriginUrl(target, origins)` reports whether a parsed `URL` belongs to the page root. It uses the same protocol-and-host comparison as URL resolution and therefore works for both conventional web origins and native-shell schemes.

This function checks only the page origin. It does not consider the adapter's additional `allowedOrigins` entries.

## Media Safety Rules

### `isAppMediaUrl`

`isAppMediaUrl(url, origins)` is the primary direct-media safety predicate. It returns `true` only when:

1. `resolveAppOriginUrl` accepts the URL.
2. The URL path is not recognized as an application URL fetcher.

This distinction matters because a URL can be application-origin-looking while still causing the application server to fetch a remote URL on behalf of the content author. Direct media is allowed only when the request remains within the application trust boundary.

### URL Fetcher Detection

The module recognizes these path families as URL fetchers, at any segment boundary and without case sensitivity:

- `api/image-proxy`
- `api/og-scraper`
- `api/blog/og-scraper`
- `api/og-placeholder`
- `api/video-poster`
- `_next/image`

Before matching, the path is percent-decoded and repeated slashes or backslashes are treated as one slash. If decoding fails, the path is treated as a fetcher. Failing closed prevents malformed paths from bypassing the media restriction.

The matcher also handles prefixed paths. For example, a tenant or content proxy that places one of the fetcher paths below an additional segment is still recognized.

```mermaid
flowchart LR
    Input["Candidate Media URL"] --> Resolve["Resolve Against App Origins"]
    Resolve --> Valid{"Accepted Origin?"}
    Valid -->|"No"| Deny["Deny Direct Media"]
    Valid -->|"Yes"| Decode["Decode and Normalize Path"]
    Decode --> Fetcher{"Known URL Fetcher?"}
    Fetcher -->|"Yes"| Deny
    Fetcher -->|"No"| Allow["Allow Direct App Media"]
```

### `blockedMediaUrl`

`blockedMediaUrl(url, origins)` creates the URL named in a blocked-media notice. It follows up to three nested fetcher hops:

1. Resolve the current value against the application origins.
2. If it is an application URL fetcher, read its `url` or `src` query parameter.
3. Trim the nested value and continue.
4. Stop after three hops, when resolution fails, when the path is not a fetcher, or when no nested parameter exists.
5. Convert the final value with `absoluteHttpUrl`.

This causes a notice to identify the actual remote site that a proxy request would reach rather than only naming the application's proxy endpoint. The hop limit bounds work on malformed or recursive inputs.

## Absolute URL Presentation

### `absoluteHttpUrl`

`absoluteHttpUrl(url, origins)` resolves and trims a URL against the page root and returns an absolute `http:` or `https:` URL. It returns `null` for invalid values and non-HTTP protocols.

This function is intended for human-facing notices and diagnostics. It is not an authorization check by itself: callers that need a trust decision should use `resolveAppOriginUrl` or `isAppMediaUrl` first.

## Component Reference

| Component | Responsibility | Result |
|---|---|---|
| `AppOrigins` | Describes the page root and host-sanctioned origins | Read-only origin snapshot |
| `readAppOrigins` | Reads and caches browser or server origin state | `AppOrigins` |
| `subscribeAppOrigins` | Exposes changes from the embed adapter registry | Unsubscribe function |
| `isPageOriginUrl` | Tests whether a parsed URL belongs to the page origin | Boolean |
| `resolveAppOriginUrl` | Resolves a URL and enforces origin and protocol rules | `URL` or `null` |
| `isAppMediaUrl` | Allows direct media only for trusted, non-fetcher paths | Boolean |
| `blockedMediaUrl` | Unwraps nested proxy URLs for a blocking notice | Absolute URL or `null` |
| `absoluteHttpUrl` | Produces an absolute HTTP or HTTPS presentation URL | String or `null` |

## Data Flow Through the Module

```mermaid
flowchart TD
    Start["Input String and Optional Snapshot"] --> Read["Use Supplied Origins or Read Current Origins"]
    Read --> Parse["Resolve URL Against Page Root"]
    Parse --> Parsed{"URL Parses?"}
    Parsed -->|"No"| Null["Return Null or False"]
    Parsed -->|"Yes"| Origin{"Page or Allowed Origin?"}
    Origin -->|"No"| Null
    Origin -->|"Yes"| Protocol{"HTTP, HTTPS, or Page Scheme?"}
    Protocol -->|"No"| Null
    Protocol -->|"Yes"| Path["Inspect Normalized Path"]
    Path --> Result["Return URL, Boolean, or Notice Target"]
```

Passing an explicit `AppOrigins` snapshot is recommended when a render must remain consistent across a server answer and client hydration. Omitting the argument reads the current snapshot at call time, which is convenient for interactive browser code but can observe a later adapter change.

## Integration Guidance

### For Untrusted Markdown

Use `isAppMediaUrl` before allowing an image, video, or other media source from untrusted markdown. Do not treat a URL as safe merely because it has the application's hostname. The fetcher-path exclusion is part of the security decision.

When media is rejected, use `blockedMediaUrl` to generate the host name or final target for a user-facing notice. If the result is `null`, the input could not be represented as an absolute HTTP or HTTPS URL and should be described generically.

### For Authenticated Asset Fetching

Authenticated fetch helpers should use the same origin snapshot and send credentials only to the page origin or adapter-sanctioned origins. The module's comments establish this trust boundary, but the module itself does not attach bearer tokens or issue requests.

### For Host Applications

A native or embedded host should register an authentication adapter with an accurate `allowedOrigins` list. The list should contain only origins that the host intentionally sanctions. After changing the adapter, consumers should receive the registry notification exposed through `subscribeAppOrigins`.

### For Server Rendering and Hydration

Use the server snapshot for the initial render and pass the corresponding snapshot explicitly when deterministic output is required. On the browser, the page root is derived from `window.location.href`, and malformed location values fail closed to `SERVER_APP_ORIGINS`.

## Security Properties

- **Default deny for external origins:** only the page origin and explicitly sanctioned origins are accepted.
- **Protocol restriction:** non-page external targets must use HTTP or HTTPS.
- **Native-shell compatibility:** page membership does not depend on `URL.origin`.
- **Proxy protection:** known application fetchers are excluded from direct media loading.
- **Malformed-input safety:** URL parse and percent-decoding failures are rejected.
- **Bounded unwrapping:** blocked-media explanation follows at most three nested fetcher hops.
- **Stable snapshots:** unchanged trust state preserves object identity and avoids unnecessary reprocessing.

## Testing Considerations

Tests should cover at least these cases:

- Server rendering with relative, absolute, invalid, and unsupported-protocol URLs.
- Browser pages with HTTP, HTTPS, `capacitor://`, and `tauri://` schemes.
- Same-page URLs with different paths, queries, and fragments.
- Allowed-origin URLs and near-miss origins with different ports, hosts, or schemes.
- Percent-encoded fetcher paths, repeated slashes, backslashes, and malformed escapes.
- Fetcher URLs containing `url` and `src` parameters, including nested fetchers.
- More than three nested fetcher hops.
- Adapter registration, replacement, and clearing, including snapshot identity changes.
- A malformed `window.location.href` that must fall back to `SERVER_APP_ORIGINS`.

## Operational Summary

The Utils App Origins module is a small policy boundary with broad impact. It converts runtime page and host configuration into a reusable origin snapshot, resolves application-owned URLs consistently across web and native environments, and prevents untrusted content from turning application URL fetchers into third-party media relays. Callers should preserve its fail-closed behavior and use the explicit predicate functions rather than recreating origin or path checks locally.

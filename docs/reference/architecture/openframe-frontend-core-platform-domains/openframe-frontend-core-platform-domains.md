# Openframe Frontend Core Platform Domains

The Openframe Frontend Core Platform Domains module is the single source of truth for platform URLs, host aliases, environment-aware origins, reverse platform lookup, preview detection, and cookie-domain selection. It is consumed from the OpenFrame Frontend Core artifact used by this repository's web applications.

The implementation is maintained in the OpenFrame OSS Library source file [`platform-domains.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/platform-domains.ts).

## Role in the Frontend Platform

The module centralizes decisions that otherwise tend to diverge between browser code, Edge middleware, server-only modules, and build configuration:

- Which URL is canonical for a platform.
- Which deployment override should be used at runtime.
- How a hostname maps back to a platform key.
- Which domains can receive cross-subdomain cookies.
- Whether a URL is local, production, preview, same-origin, or external.
- How redirects and request origins are constructed safely.

It is deliberately dependency-light and Edge-safe. The source does not use React, Node built-ins, `server-only`, or a client directive, so the same primitives can be imported by middleware, client providers, and server-only cookie code.

## Architecture Overview

`PLATFORM_DOMAINS` is the load-bearing registry. Most other behavior derives from it rather than maintaining a second map of platform names to hosts.

```mermaid
flowchart TD
    Registry["PLATFORM_DOMAINS registry"] --> Overrides["Environment URL overrides"]
    Registry --> Canonical["Canonical production and site URLs"]
    Registry --> Reverse["Hostname to platform resolver"]
    Canonical --> Origins["Deployment and request origins"]
    Canonical --> Cookies["Cookie base-domain derivation"]
    Reverse --> PlatformUrl["platformOfUrl"]
    Origins --> Redirects["Safe redirect resolution"]
    Cookies --> CookieMatch["Cookie-domain matching"]
```

### Registry Model

Each `PlatformDomainEntry` contains:

| Field | Purpose |
| --- | --- |
| `key` | A `PlatformName` value, plus the forward-only `openframe-dashboard` key. |
| `defaultUrl` | The canonical production URL and fallback source of truth. |
| `siteUrl` | Optional page/site URL when pages live somewhere different from the product URL. |
| `envVar` | The `NEXT_PUBLIC_*_URL` variable used for a deployment override. |
| `aliasHostnames` | Legacy or secondary hosts that reverse-map to the entry. |
| `pseudo` | Marks a forward-only entry that is excluded from reverse lookup and cookie-domain derivation. |

The registry currently covers the Flamingo hubs, OpenMSP, OpenSec, Flamingo, TMCG, MLG, OpenFrame, and the `universal` platform. The `openframe` entry uses `https://openframe.ai` as its product URL and `https://hub.openframe.ai` as its site URL. `openframe-dashboard` is pseudo-platform data for forward URL construction only.

### Ordering Invariant

Registry order is observable. Reverse lookup is first-wins, so `flamingo` must precede `universal`: both use the Flamingo production host, while `flamingo` also owns the legacy `flamingo.cx` aliases. The module performs a non-fatal load-time check for this ordering and for the required OpenFrame and Flamingo aliases.

## URL Resolution

### Production URLs

`getPlatformProductionUrl(platform)` resolves a platform URL as follows:

1. Read the entry's environment override.
2. Fall back to the entry's `defaultUrl`.
3. If the key is unknown, fall back to Flamingo's configured URL and then `https://www.flamingo.run`.
4. Normalize the result with `ensureScheme`.

Overrides may be stored as bare hosts such as `hub.openframe.ai`. They are converted to parseable URLs such as `https://hub.openframe.ai`. Full URLs are preserved, and protocol-relative values are normalized without producing an empty host.

### Canonical Stored URLs

`getPlatformCanonicalUrl(platform)` intentionally ignores deployment overrides. It returns the registry's `siteUrl`, when present, or its `defaultUrl`, with trailing slashes removed. This is appropriate for durable links stored in records or sent to another service: a preview deployment must not cause a preview host to be persisted as the platform's identity.

For OpenFrame, this distinction is important:

- The production resolver returns the configured product URL for the `openframe` key.
- The canonical page URL is `https://hub.openframe.ai`, because the entry defines `siteUrl`.

### Environment-Specific Platform URLs

The source also exposes `getPlatformUrl(platform, options)` for links that need the current execution environment:

- In non-production execution, the current URL is `NEXT_PUBLIC_DEV_URL`, or `http://localhost:3000`.
- In a production build, the registry production URL is used, including for previews; a preview does not become the platform's canonical URL.
- With `environment: 'production'`, the registry production URL is selected regardless of the current build environment.

The returned URL has no trailing slash.

### Deployment Origin

`getDeploymentUrl({ platform, configuredUrl })` answers where the running application itself can be reached. Its precedence is:

1. The browser page origin when running in a browser.
2. An explicit `configuredUrl`, useful for self-hosted OpenFrame.
3. The immutable `VERCEL_URL` for a Vercel preview.
4. The platform production URL in a production deployment.
5. `NEXT_PUBLIC_DEV_URL`, or the configured `PORT` on localhost during development.

This resolver is distinct from the canonical platform URL. A deployment origin is used for self-calls, rendered assets, and callbacks; a platform URL is used to identify another platform.

## Hostname and Platform Resolution

The module provides small, shared host primitives so callers do not need to duplicate URL parsing logic:

- `hostOf(value)` returns a lower-case hostname without a port, or `null` for an invalid value.
- `expandWwwApex(host)` produces the `www` and apex forms for a two-label host.
- `aliasHostsOf(key)` returns the explicitly registered aliases for one entry.
- `platformOfUrl(url)` parses an absolute URL and resolves its host to a platform.
- `getPlatformByHostname(hostname)` performs the registry-ordered reverse lookup.

Pseudo entries are ignored by reverse lookup. Local URLs also resolve to `null`, because every local platform shares the same host and the hostname cannot identify a platform. Third-party hosts, malformed values, and non-absolute URLs likewise return `null`.

```mermaid
flowchart LR
    Input["Absolute URL"] --> Local{{"Local host?"}}
    Local -->|"Yes"| None["Return null"]
    Local -->|"No"| Parse["Parse and lowercase hostname"]
    Parse --> Entries["Inspect registry in order"]
    Entries --> Alias["Resolved host, default host, site host, aliases"]
    Alias --> Pseudo{{"Pseudo entry?"}}
    Pseudo -->|"Yes"| Next["Continue lookup"]
    Pseudo -->|"No"| Match{{"Host matches?"}}
    Match -->|"Yes"| Result["Return platform key"]
    Match -->|"No"| Next
    Next --> Entries
    Entries -->|"No entries"| None
```

The host set for an entry includes the resolved production host, the default host, the optional site host, their `www` or apex variants where applicable, and explicit aliases. Including both resolved and default hosts keeps stored and environment-overridden addresses recognizable. In particular, OpenFrame aliases such as `openframe.ai`, `www.openframe.ai`, and `hub.openframe.ai` map to `openframe`.

## Request Origins and Redirect Safety

### Request Origin

`getRequestOrigin(headers, options)` derives the origin from the request's `host` header. This prevents a client-controlled `x-forwarded-host` value from deciding where a flow returns. The protocol comes from the first `x-forwarded-proto` value, or defaults to `http` for local hosts and `https` for other hosts. When no `host` header exists, the function falls back to `getDeploymentUrl`.

### Local URL Detection

`isLocalUrl(url)` recognizes whole hostnames for `localhost`, loopback addresses, `0.0.0.0`, and IPv6 loopback. It does not classify lookalike public hosts such as `localhost.example.com` or `127.evil.example` as local. Invalid URL strings return `false`.

### Redirect Target Resolution

`resolveRedirectTarget(origin, target)` uses the standard URL resolver for absolute HTTP(S) URLs and relative paths. A relative target must resolve to the same origin as `origin`; otherwise the function throws. This rejects protocol-relative and backslash-based cross-origin targets and gives shared redirect helpers an open-redirect safety boundary.

```mermaid
sequenceDiagram
    participant Request as Request
    participant Origin as Origin Resolver
    participant Redirect as Redirect Resolver
    participant Destination as Destination
    Request->>Origin: Read host and forwarded protocol
    Origin-->>Redirect: Trusted request origin
    Redirect->>Redirect: Resolve relative or absolute target
    alt Same-origin path
        Redirect-->>Destination: Return URL
    else Cross-origin relative target
        Redirect-->>Request: Throw safety error
    end
```

## Preview and Production Detection

The module intentionally separates environment-form and host-form preview checks:

- `isPreviewEnv()` checks `VERCEL_ENV === 'preview'`.
- `isProductionEnv(env)` checks `VERCEL_ENV === 'production'` and accepts an injected environment object for deterministic use and testing.
- `isPreviewHost(hostname)` checks the dot-bounded `*.vercel.app` suffix, preventing `foo.vercel.app.evil.com` from being treated as a preview.

Keeping these predicates distinct matters because a server environment and a browser hostname may provide different evidence about the deployment.

## Cookie Domains and Cross-Subdomain SSO

The cookie helpers preserve the cross-subdomain authentication model while avoiding invalid domain cookies in local and preview environments.

### Base-Domain Derivation

`getPlatformBaseDomains()` derives registrable domains from the resolved production host of every non-pseudo registry entry. It returns both dotted and bare forms, such as `.openframe.ai` and `openframe.ai`. Because every production URL has a default fallback, the set remains usable when overrides are absent.

`getAllPlatformBaseDomains()` is the sole intentionally non-pure export. It reads browser state and environment variables to preserve the existing cookie behavior:

1. Localhost and loopback hosts return no domain values, producing host-only cookies.
2. Vercel previews return `.vercel.app` and `vercel.app` according to the existing compatibility behavior.
3. Production pages return the registry-derived platform base domains.

The rest of the module is pure with respect to browser state and can be used in Edge and server contexts.

### Cookie Host Guard and Matching

`isNonCookieableHost(hostname)` identifies localhost, loopback and private `10.*` or `192.168.*` addresses, and Vercel preview hosts. These hosts must receive host-only cookies rather than a `Domain` attribute. In particular, browsers may silently reject a `Domain=.vercel.app` cookie because `vercel.app` is a public suffix.

`matchCookieDomain(hostname, baseDomains)` returns the matching dotted cookie domain when the hostname is the base itself or a subdomain of it. Inputs may be dotted or bare; the result is always dotted. If no supplied base contains the hostname, it returns `undefined`.

```mermaid
flowchart TD
    Page["Current page hostname"] --> Local{{"Local or private host?"}}
    Local -->|"Yes"| HostOnly["Use host-only cookie"]
    Local -->|"No"| Preview{{"Vercel preview?"}}
    Preview -->|"Yes"| PreviewCookie["Use preview compatibility set"]
    Preview -->|"No"| Domains["Derive registry base domains"]
    Domains --> Match["Match hostname to registrable base"]
    Match --> Cookie["Use dotted Domain attribute"]
```

## Function Reference

| Function or type | Responsibility |
| --- | --- |
| `PlatformDomainEntry` | Describes one platform registry row. |
| `PLATFORM_DOMAINS` | Declares platform URLs, overrides, aliases, and pseudo entries. |
| `byKey` | Retrieves a registry entry by string key. |
| `ensureScheme` | Converts bare or protocol-relative hosts into parseable URLs. |
| `getPlatformProductionUrl` | Resolves an override-backed production URL. |
| `getPlatformCanonicalUrl` | Resolves an environment-independent stored page URL. |
| `getPlatformUrl` | Resolves the current or production platform URL. |
| `getDeploymentUrl` | Resolves the running application's origin. |
| `hostOf` | Parses and normalizes a hostname. |
| `expandWwwApex` | Expands a two-label hostname to apex and `www` forms. |
| `aliasHostsOf` | Reads registered aliases for one platform. |
| `getPlatformByHostname` | Performs first-wins hostname-to-platform lookup. |
| `platformOfUrl` | Maps a non-local absolute URL to a platform. |
| `isLocalUrl` | Detects local-machine URLs. |
| `getRequestOrigin` | Builds an origin from trusted request headers. |
| `resolveRedirectTarget` | Resolves redirects while rejecting unsafe relative targets. |
| `isPreviewEnv` | Detects Vercel preview from environment state. |
| `isProductionEnv` | Detects Vercel production from environment state. |
| `isPreviewHost` | Detects a `*.vercel.app` hostname. |
| `getPlatformBaseDomains` | Derives production registrable domains. |
| `getAllPlatformBaseDomains` | Selects cookie domains for the current browser page. |
| `isNonCookieableHost` | Identifies hosts that must use host-only cookies. |
| `matchCookieDomain` | Matches a host to a supplied cookie base-domain set. |

## Integration Guidance

Use the module's resolvers rather than reconstructing platform URLs or host maps at call sites:

- Use `getPlatformProductionUrl` for environment-aware production destinations.
- Use `getPlatformCanonicalUrl` for durable links and stored record addresses.
- Use `getDeploymentUrl` for callbacks and resources served by the current deployment.
- Use `platformOfUrl` when deriving a target platform from a stored absolute address.
- Use `resolveRedirectTarget` for redirects that accept user-controlled or persisted targets.
- Use `getAllPlatformBaseDomains` and `matchCookieDomain` for cookie-domain decisions.
- Preserve registry order, especially the `flamingo` before `universal` invariant.

The module is consumed from `@flamingo-stack/openframe-frontend-core` version `0.0.1124` by this repository. Its domain registry is therefore part of the runtime contract between the shared frontend library and OpenFrame applications.

## Operational Invariants

The following invariants are intentional and should be preserved when changing the module:

1. Every `PlatformName` must have a registry row; the compile-time exhaustiveness guard enforces this.
2. `defaultUrl` must provide a usable host even when an environment override is missing.
3. Environment overrides are accessed with literal `process.env` keys so frontend build tooling can inline them.
4. Pseudo entries are forward-only and must not enter reverse lookup or cookie-domain sets.
5. `flamingo` must remain before `universal` in the registry.
6. OpenFrame's product URL and site URL remain distinct when durable page links require the hub host.
7. Local and preview deployments must not receive production-style cross-subdomain cookie domains.
8. Relative redirects must never resolve to another origin.
9. Host comparisons should use normalized, lower-case hostnames and should not include ports.

## Change Checklist

When adding or changing a platform:

1. Add or update its `PlatformDomainEntry`.
2. Add the corresponding literal environment access to `ENV_OVERRIDES` when an override is supported.
3. Confirm the `PlatformName` compile-time guard remains satisfied.
4. Check whether aliases, a separate `siteUrl`, or a pseudo entry are required.
5. Verify first-wins ordering for shared hosts.
6. Recheck reverse lookup, preview behavior, and cookie-domain derivation.
7. Update consumers only through the shared resolvers; do not introduce parallel host maps.

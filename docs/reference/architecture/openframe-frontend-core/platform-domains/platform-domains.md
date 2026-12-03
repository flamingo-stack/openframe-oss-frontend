# Platform Domains

The Platform Domains module is the shared URL, hostname, deployment, preview, redirect, and cookie-domain authority used by OpenFrame frontend applications. It is implemented in the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this repository's web application.

The module keeps platform identity in one registry, then derives production URLs, canonical page URLs, reverse hostname resolution, preview detection, and cross-subdomain cookie domains from that registry. Its core design goal is consistency across browser code, server code, and Edge middleware.

Source implementation: [platform-domains.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/platform-domains.ts)

## Responsibilities

Platform Domains provides the following responsibilities:

- Defines the `PLATFORM_DOMAINS` single source of truth.
- Associates each platform with a canonical production URL and an environment-variable override.
- Resolves a platform's production, canonical, current-environment, or deployment URL.
- Normalizes scheme-less host configuration into parseable URLs.
- Maps absolute URLs and hostnames back to known platforms.
- Distinguishes local, production, and Vercel preview environments.
- Computes cookie base domains for cross-subdomain single sign-on.
- Rejects unsafe cross-origin relative redirect targets.
- Supplies shared hostname and cookie-domain primitives so client and server implementations do not drift.

## Architectural Position

Platform Domains is a dependency-light foundation module. It does not render UI, access React, or depend on Node-only built-ins. Most exports are pure and can run in browser, server, and Edge contexts. The one intentionally environment-aware cookie aggregation function reads browser and environment state to preserve existing cookie behavior.

```mermaid
flowchart TD
    Registry["PLATFORM_DOMAINS registry"] --> URLs["URL derivation"]
    Registry --> Hosts["Hostname resolution"]
    Registry --> Cookies["Cookie base domains"]
    Environment["Browser and deployment environment"] --> URLs
    Environment --> Cookies
    Request["Incoming request"] --> RequestOrigin["Request origin"]
    RequestOrigin --> Redirects["Safe redirect resolution"]
    URLs --> Links["Canonical links and callbacks"]
    Hosts --> Navigation["Platform-aware navigation"]
    Cookies --> SSO["Cross-subdomain session behavior"]
```

## Platform Registry

`PLATFORM_DOMAINS` is an ordered, read-only list of `PlatformDomainEntry` values. Each entry contains:

| Field | Purpose |
| --- | --- |
| `key` | A `PlatformName` value or the forward-only `openframe-dashboard` key. |
| `defaultUrl` | The load-bearing production URL used when no override is configured. |
| `siteUrl` | Optional page origin when pages live somewhere different from the product URL. |
| `envVar` | The corresponding `NEXT_PUBLIC_*_URL` override name. |
| `aliasHostnames` | Legacy or secondary hostnames that reverse-map to the entry. |
| `pseudo` | Marks an entry that can be resolved forward but must not appear in reverse mappings or cookie domains. |

The registry currently includes marketing, company, product, revenue, people, coding, and security hubs; OpenMSP; Flamingo; TMCG; MLG; OpenFrame; the forward-only OpenFrame dashboard entry; and Universal.

### Ordering Invariant

Registry order is semantically significant because reverse hostname resolution is first-wins. The `flamingo` entry must precede `universal`: both use the Flamingo production host, so Flamingo owns the shared reverse mapping. The module performs a non-fatal load-time check for this ordering and for the `flamingo.cx` and `hub.openframe.ai` aliases.

The compile-time guards also enforce registry completeness:

- `satisfies readonly PlatformDomainEntry[]` catches invalid or misspelled keys.
- The `_MissingKey` check causes the build to fail when a `PlatformName` member has no registry row.
- `EnvVarKey` and `ENV_OVERRIDES` are checked bidirectionally so registry environment-variable names cannot become stale or incomplete.

## URL Resolution Model

The module deliberately separates four URL concepts:

1. **Production URL**: the configured production address for a platform.
2. **Canonical URL**: the production address where that platform's pages are stored and served.
3. **Platform URL**: the environment-specific URL used to build a platform link.
4. **Deployment URL**: the address of the application instance currently executing code.

```mermaid
flowchart LR
    Input["Platform key"] --> Override["Environment override"]
    Input --> Default["Registry default URL"]
    Override --> Production["getPlatformProductionUrl"]
    Default --> Production
    Production --> Canonical["getPlatformCanonicalUrl"]
    Production --> Current["getPlatformUrl"]
    Browser["Browser origin"] --> Deployment["getDeploymentUrl"]
    Config["Configured application URL"] --> Deployment
    Preview["Vercel preview URL"] --> Deployment
    Current --> Links["Platform links"]
    Canonical --> Stored["Stored and cross-service links"]
    Deployment --> Runtime["Callbacks and self-fetches"]
```

### Environment Overrides

`envOverrideFor` finds the environment-variable name from the registry and reads the matching literal entry in `ENV_OVERRIDES`. Overrides may be stored as bare hosts such as `hub.openframe.ai`; `ensureScheme` converts them to HTTPS URLs before downstream parsing.

`getPlatformProductionUrl` uses this precedence:

1. The platform's environment override.
2. The platform's registry `defaultUrl`.
3. Flamingo's override for an unknown key.
4. Flamingo's default URL as the final fallback.

The function always returns a URL with a scheme and never returns `undefined`.

`getPlatformCanonicalUrl` is intentionally environment-free. It uses `siteUrl`, when present, otherwise `defaultUrl`, and removes trailing slashes. This ensures that links persisted to a database or sent to another service identify the production location rather than a preview or local address.

`getPlatformUrl` chooses a current-environment URL unless `environment: 'production'` is requested. Outside a production build it uses `NEXT_PUBLIC_DEV_URL` or `http://localhost:3000`; production builds use the platform's production URL. It removes trailing slashes.

`getDeploymentUrl` answers a different question: where the running application can be reached. Its precedence is browser origin, an explicit configured URL, an immutable Vercel preview URL, the production platform URL, and finally the development URL or local port.

## Hostname Resolution

The reverse mapping is derived rather than maintained as a second hand-written map.

- `hostOf` parses a URL and returns a lowercased hostname without a port.
- `expandWwwApex` adds the `www` or apex counterpart for two-label hosts.
- `aliasHostsOf` reads an entry's explicitly declared aliases.
- `hostsForEntry` combines the resolved production host, default host, optional site host, and aliases.
- `getPlatformByHostname` scans entries in registry order, skips pseudo entries, and returns the first matching platform.
- `platformOfUrl` applies the hostname resolver to an absolute URL, returning `null` for local URLs, third-party URLs, malformed values, and non-absolute values.

This design means a stored OpenFrame address continues to resolve through `openframe.ai`, `www.openframe.ai`, or `hub.openframe.ai`, while the forward-only `openframe-dashboard` entry cannot claim a host during reverse resolution.

```mermaid
flowchart TD
    Address["Absolute URL or hostname"] --> Parse["hostOf"]
    Parse --> Expand["expandWwwApex"]
    Expand --> RegistryScan["Scan registry in order"]
    Aliases["Alias hostnames"] --> RegistryScan
    RegistryScan --> Pseudo["Skip pseudo entries"]
    Pseudo --> Match{{"Known host?"}}
    Match -->|"yes"| Platform["PlatformDomainKey"]
    Match -->|"no"| ThirdParty["null"]
```

## Local And Preview Detection

Local addresses are treated specially because a local host does not identify a platform. `isLocalUrl` recognizes URL hostnames consisting of `localhost`, loopback IPv4 addresses, `0.0.0.0`, or IPv6 loopback notation. Matching is whole-host rather than suffix-based, so public names such as `localhost.example.com` are not considered local.

Preview detection has two separate forms:

- `isPreviewEnv` checks `VERCEL_ENV === 'preview'`.
- `isPreviewHost` checks for the dot-bounded `*.vercel.app` suffix.
- `isProductionEnv` checks specifically for `VERCEL_ENV === 'production'`.

Keeping environment-form and host-form predicates separate allows callers to choose the signal appropriate to their execution context.

## Request Origins And Redirect Safety

`getRequestOrigin` derives an origin from the request's `host` header and an optional `x-forwarded-proto`. It intentionally does not allow a client-controlled `x-forwarded-host` to select the return destination. For local hosts, HTTP is the default; for other hosts, HTTPS is the default. If no `host` header exists, it falls back to `getDeploymentUrl`.

`resolveRedirectTarget` resolves a target against an origin and permits either:

- An explicit absolute `http` or `https` URL, or
- A relative target that remains on the origin.

A relative target that resolves to another origin, including protocol-relative or backslash-based host escapes, throws an error. Callers can therefore use this helper as the common basis for same-origin redirects without creating an open redirect.

```mermaid
flowchart TD
    Target["Redirect target"] --> Resolve["new URL(target, origin)"]
    Resolve --> Absolute{{"Explicit HTTP(S) URL?"}}
    Absolute -->|"yes"| Allow["Return URL"]
    Absolute -->|"no"| SameOrigin{{"Resolved origin matches?"}}
    SameOrigin -->|"yes"| Allow
    SameOrigin -->|"no"| Reject["Throw same-origin error"]
```

## Cookie Domain Derivation

Cookie handling is derived from the same production URL registry as navigation.

`getPlatformBaseDomains` ignores pseudo entries, parses each resolved production URL, converts its host to a registrable base domain, and returns both dotted and bare forms. This preserves base domains such as `.flamingo.so`, `.flamingo.run`, `.openmsp.ai`, `.tmcg.miami`, and `.openframe.ai` whenever their configured production hosts are present.

`getAllPlatformBaseDomains` is the sole intentionally non-pure export. In a browser it preserves three established branches:

1. Localhost and loopback pages return no cookie domains, producing host-only cookies.
2. Vercel previews return `.vercel.app` and `vercel.app` for compatibility with existing behavior.
3. Production pages return the registry-derived platform base domains.

The server-side path returns an empty list because it cannot safely inspect a browser page hostname at module evaluation time. Callers should use the browser-aware function only where its execution context is appropriate.

`isNonCookieableHost` identifies local, private-network, and Vercel preview hosts that must not receive a `Domain=` attribute. This avoids browsers silently discarding cookies for the public-suffix `vercel.app` domain.

`matchCookieDomain` accepts dotted or bare base domains and returns the matching dotted cookie domain only when the hostname is the base itself or a subdomain of it. It does not match arbitrary suffixes that merely contain the base text.

```mermaid
flowchart TD
    Page["Page hostname"] --> Local{{"Local or private host?"}}
    Local -->|"yes"| HostOnly["Host-only cookie"]
    Local -->|"no"| Preview{{"Vercel preview?"}}
    Preview -->|"yes"| PreviewCookie["Preview cookie handling"]
    Preview -->|"no"| Bases["Registry base domains"]
    Bases --> Match["matchCookieDomain"]
    Match --> Domain["Dotted production Domain"]
```

## API Reference

| Export | Role |
| --- | --- |
| `PlatformDomainEntry` | Registry-entry contract. |
| `PLATFORM_DOMAINS` | Ordered platform registry. |
| `byKey` | Finds an entry by string key. |
| `ensureScheme` | Normalizes bare or protocol-relative host input. |
| `getPlatformProductionUrl` | Resolves an override-backed production URL. |
| `getPlatformCanonicalUrl` | Resolves an environment-independent page URL. |
| `getPlatformUrl` | Resolves a platform URL for the current or production environment. |
| `getDeploymentUrl` | Resolves the running application's reachable origin. |
| `isLocalUrl` | Detects local-machine URLs. |
| `getRequestOrigin` | Builds an origin from request headers or deployment configuration. |
| `resolveRedirectTarget` | Resolves safe redirects and rejects cross-origin relative targets. |
| `hostOf` | Parses and normalizes a hostname. |
| `expandWwwApex` | Produces the `www` and apex host pair where applicable. |
| `aliasHostsOf` | Reads explicit aliases for a registry key. |
| `getPlatformByHostname` | Reverse-resolves a hostname to a platform key. |
| `platformOfUrl` | Reverse-resolves an absolute URL, excluding local and unknown hosts. |
| `isPreviewEnv` | Detects a Vercel preview from environment variables. |
| `isProductionEnv` | Detects a Vercel production deployment. |
| `isPreviewHost` | Detects a `*.vercel.app` hostname. |
| `getPlatformBaseDomains` | Derives all production cookie base domains. |
| `getAllPlatformBaseDomains` | Selects local, preview, or production cookie domains in the browser. |
| `isNonCookieableHost` | Identifies hosts that must use host-only cookies. |
| `matchCookieDomain` | Matches a hostname to a registrable cookie domain. |

## Usage Guidance

Use the module according to the address being resolved:

- Use `getPlatformCanonicalUrl` for persisted links and addresses shared with another service.
- Use `getPlatformUrl` when constructing a link to a known platform and the caller needs current-versus-production behavior.
- Use `getDeploymentUrl` for callbacks, rendered assets, self-calls, and other requests that must reach the running application.
- Use `platformOfUrl` when navigation starts with a stored absolute URL and must identify its platform.
- Use `resolveRedirectTarget` for return paths and redirect parameters.
- Use `matchCookieDomain` rather than duplicating hostname suffix loops in cookie code.
- Treat registry order as behavior, not formatting; do not reorder entries without reviewing reverse-resolution effects.
- Keep aliases for compatibility hosts, but do not mistake aliases for canonical production URLs.
- Preserve pseudo entries as forward-only records; they must not become reverse-mapped platforms or cookie domains.

## Failure Modes And Safeguards

The module is designed to fail closed or fall back safely in several important cases:

- Unknown platform keys fall back to Flamingo's production URL for forward URL functions.
- Missing environment overrides fall back to registry defaults, so host and cookie derivation remain populated.
- Malformed URLs return `null` from parsing helpers rather than throwing.
- Local URLs do not infer a platform from a shared development host.
- Unsafe relative redirects throw instead of redirecting to another origin.
- Vercel preview hosts avoid a `Domain=.vercel.app` cookie, preventing silent browser cookie rejection.
- Compile-time registry checks catch missing platform rows and environment-variable drift.
- The load-time ordering check logs a warning without crashing the application, while tests remain the authoritative place to enforce reverse-map behavior.

## Testing Considerations

Tests for Platform Domains should cover both the registry's derivation rules and its security boundaries:

- Override and default URL precedence, including scheme-less overrides.
- Canonical URLs that use `siteUrl` instead of `defaultUrl`.
- Trailing-slash removal.
- Flamingo-versus-Universal first-wins resolution.
- OpenFrame aliases and the exclusion of `openframe-dashboard` from reverse lookup.
- Apex and `www` host expansion.
- Localhost, loopback, private-network, and deceptive suffix hostnames.
- Vercel preview detection from both environment and hostname.
- Cookie matching for the base host, subdomains, and non-matching suffixes.
- Relative redirects, protocol-relative redirects, backslash escape forms, and explicit absolute URLs.

## Integration Boundary

Platform Domains is supplied by the upstream OpenFrame frontend core library rather than defined in this repository. The consuming application should treat the exported registry and helpers as shared infrastructure: changing a default URL, alias, environment variable, pseudo flag, or registry order can affect navigation, cookies, authentication callbacks, previews, and stored links across applications.

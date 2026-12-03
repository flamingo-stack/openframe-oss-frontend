# New Tab Rel

The New Tab Rel module centralizes the security and attribution policy for links opened in a new browser tab. It produces the `rel` value for anchors and the equivalent feature string for `window.open`, while preserving referrer information for OpenFrame-owned destinations and suppressing it for third-party destinations.

The module is part of the `@flamingo-stack/openframe-frontend-core` library consumed by this repository's web application. Its source is [`new-tab-rel.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/new-tab-rel.ts).

## Purpose and Scope

New Tab Rel defines one policy for two browser integration points:

- Anchor elements using `target="_blank"` and a `rel` attribute.
- Imperative navigation using `window.open` and its comma-separated features argument.

The policy always includes `noopener` to prevent the opened page from controlling the opener window. It adds `noreferrer` for destinations that are not recognized as belonging to the current site or an OpenFrame platform. This keeps internal attribution data available while preventing referrer leakage to unrelated sites.

The module does not open tabs, validate application routes, or classify platform hosts itself. It delegates host classification and local URL detection to the `platform-domains` utility.

## Architecture Overview

The module has a small functional boundary: input URL context is classified, a two-value policy is selected, and the same policy is formatted for the caller's browser API.

```mermaid
flowchart LR
    Caller["Anchor or window.open caller"] --> Rel["newTabRel"]
    Rel --> Relative["isOwnSiteHref classification"]
    Relative --> Local["Local URL detection"]
    Relative --> Platform["Platform hostname detection"]
    Rel --> Policy["noopener or noopener noreferrer"]
    Policy --> Features["newTabFeatures"]
    Features --> Browser["Browser navigation"]
```

### Source Ownership

The implementation runs in the frontend applications through the shared OpenFrame frontend library. The repository ecosystem identifies that library as the npm dependency `@flamingo-stack/openframe-frontend-core`, pinned to the package preview version used by this frontend. The module itself is implemented in the library source file linked above rather than in this repository's application code.

## Core Components

### `isRelativeHref`

`isRelativeHref(href: string): boolean` determines whether an href lacks a scheme and host.

It returns `true` for values such as `/help-center/x` and `x`. It returns `false` for absolute URLs such as `https://example.com` and protocol-relative URLs such as `//example.com`.

The implementation uses a case-insensitive regular expression that recognizes both ordinary scheme-prefixed URLs and protocol-relative URLs. Despite its name, this function is a syntactic check only; it does not resolve a path against the current origin and does not determine whether a destination is an OpenFrame platform.

### `newTabRel`

`newTabRel(href: string | null | undefined, targetPlatform?: string | null): NewTabRel` returns one of two literal policy values:

- `noopener` when `targetPlatform` is present, or when the href is an own-site destination.
- `noopener noreferrer` otherwise.

The `NewTabRel` type restricts the result to those two supported values. This makes the output suitable for an anchor `rel` attribute and prevents callers from accidentally omitting `noopener`.

A supplied `targetPlatform` is treated as an explicit indication that the destination belongs to a platform owned by the application. When that signal is absent, the href is examined by the internal own-site classifier.

### `newTabFeatures`

`newTabFeatures(href: string | null | undefined, targetPlatform?: string | null): string` applies the same decision as `newTabRel`, then converts the space-separated relation into the comma-separated syntax accepted by `window.open`.

The possible outputs are:

- `noopener`
- `noopener,noreferrer`

Keeping this function as a formatter around `newTabRel` ensures anchors and imperative navigation cannot silently diverge in their security or attribution behavior.

## Destination Classification

The internal `isOwnSiteHref` function provides the decision input for `newTabRel`. Its classification order is:

1. A missing or empty href is not treated as an own-site destination.
2. A single-slash path beginning with `/`, but not `//`, is treated as a path on the current site.
3. Other values are parsed with the platform URL parser.
4. Parsed URLs are accepted when `isLocalUrl` recognizes them as local or when `getPlatformByHostname` recognizes the hostname as an OpenFrame platform host.
5. Invalid URLs and unsupported schemes are rejected by the parser or classification checks.

Bare anchors such as `#section`, `mailto:` URLs, and protocol-relative URLs are explicitly not classified as own-site destinations by the documented policy. Unless a caller supplies `targetPlatform`, these values therefore receive `noopener noreferrer`.

```mermaid
flowchart TD
    Start["Href and optional target platform"] --> Explicit{"Target platform supplied?"}
    Explicit -->|"Yes"| Keep["Return noopener"]
    Explicit -->|"No"| Present{"Href present?"}
    Present -->|"No"| ThirdParty["Return noopener noreferrer"]
    Present -->|"Yes"| Path{"Single-slash path?"}
    Path -->|"Yes"| Keep
    Path -->|"No"| Parse["Parse URL"]
    Parse -->|"Invalid or unsupported"| ThirdParty
    Parse -->|"Valid"| Known{"Local URL or known platform host?"}
    Known -->|"Yes"| Keep
    Known -->|"No"| ThirdParty
```

## Security and Attribution Policy

### Opener Protection

Every result includes `noopener`. This prevents tab-nabbing: a newly opened page cannot use the opener reference to navigate or manipulate the original application window.

### Referrer Preservation

Recognized internal and platform-owned destinations receive only `noopener`. The browser may therefore retain the referrer, allowing internal analytics and cross-domain attribution systems to associate a visit with its originating application context.

### Referrer Suppression

Unrecognized destinations receive `noopener noreferrer`. The additional `noreferrer` directive prevents the browser from sending the originating page as the HTTP `Referer` value to a third-party destination.

The policy intentionally treats an explicit `targetPlatform` as sufficient ownership context. Callers should provide that argument only when they have already established that the destination belongs to the named platform.

## Data Flow

```mermaid
sequenceDiagram
    participant Caller
    participant Policy as New Tab Rel
    participant Domains as Platform Domains
    participant Browser
    Caller->>Policy: href and optional targetPlatform
    Policy->>Policy: Check explicit platform signal
    Policy->>Domains: Classify local URL or hostname when needed
    Domains-->>Policy: Known or unknown destination
    Policy-->>Caller: rel policy or window.open features
    Caller->>Browser: Open destination in a new tab
    Browser->>Browser: Enforce noopener and optional noreferrer
```

## Behavior Matrix

| Input condition | `newTabRel` result | `newTabFeatures` result |
| --- | --- | --- |
| A non-empty `targetPlatform` is supplied | `noopener` | `noopener` |
| Href is a single-slash path such as `/help-center/x` | `noopener` | `noopener` |
| Href is a recognized local URL | `noopener` | `noopener` |
| Href uses a recognized platform hostname | `noopener` | `noopener` |
| Href is a third-party absolute URL | `noopener noreferrer` | `noopener,noreferrer` |
| Href is missing, invalid, or unsupported and no platform is supplied | `noopener noreferrer` | `noopener,noreferrer` |
| Href is protocol-relative or a bare anchor and no platform is supplied | `noopener noreferrer` | `noopener,noreferrer` |

## Usage Patterns

Use `newTabRel` when rendering an anchor that opens in a new tab:

```typescript
const rel = newTabRel(href, targetPlatform)

return {
  href,
  target: '_blank',
  rel,
}
```

Use `newTabFeatures` when opening a destination imperatively:

```typescript
const features = newTabFeatures(href, targetPlatform)
window.open(href ?? '', '_blank', features)
```

The examples show the intended pairing of `target="_blank"` with `noopener`. Callers should preserve the module's output rather than manually constructing a relation string, because manually maintained policies can drift between declarative and imperative navigation.

## Integration With Related Navigation Utilities

The module is a low-level policy primitive. Higher-level navigation code can use it alongside utilities that resolve destinations, compute new-tab behavior, or build anchor properties. The module itself does not decide whether a link should open in a new tab; it only defines the security and referrer policy after that decision has been made.

In particular, a caller may first resolve a route or external URL, then pass the final href and any trusted platform context to `newTabRel` or `newTabFeatures`. This keeps destination resolution separate from browser security policy.

## Error Handling and Edge Cases

- `null` and `undefined` href values are accepted by `newTabRel` and `newTabFeatures`; without a platform signal they receive the third-party-safe policy.
- Empty strings are treated as absent destinations.
- URL parsing failures do not throw from the own-site classifier; they fall back to `noopener noreferrer`.
- Protocol-relative URLs are not treated as own-site links, even when their eventual hostname might be recognized.
- A path beginning with `/` is considered local only when it is not the protocol-relative form beginning with `//`.
- `newTabFeatures` changes only the separator format. It does not implement an independent classification algorithm.

## Testing and Maintenance Guidance

When changing this module, preserve the following invariants:

1. Every new-tab policy includes `noopener`.
2. `noreferrer` is present for unknown or third-party destinations.
3. Anchor and `window.open` callers make the same ownership decision.
4. Explicit platform context remains an intentional, trusted override.
5. Malformed input fails closed toward referrer suppression rather than throwing.

A focused test suite should cover relative paths, local absolute URLs, known platform hosts, third-party hosts, protocol-relative URLs, bare anchors, unsupported schemes, missing href values, and explicit platform overrides. It should also verify that `newTabFeatures` is exactly the `newTabRel` result with spaces replaced by commas.

## Operational Summary

New Tab Rel is deliberately small, but it sits at the boundary between application navigation, browser security, and analytics attribution. Use it as the single source of truth whenever the application opens a link in a new tab. The shared implementation ensures that internal cross-domain journeys retain useful attribution while all destinations remain protected from tab-nabbing and unrelated external sites do not receive a referrer.
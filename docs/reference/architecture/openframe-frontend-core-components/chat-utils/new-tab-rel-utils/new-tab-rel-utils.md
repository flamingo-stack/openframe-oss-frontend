# New Tab Rel Utils

## Purpose

The New Tab Rel Utils module centralizes the security and attribution policy for links opened in a new browser tab. It produces one consistent relationship value for anchor elements and one equivalent feature string for `window.open`.

The module is implemented in the OpenFrame Frontend Core library at [`new-tab-rel.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/new-tab-rel.ts). OpenFrame OSS Frontend consumes that library through the pinned `@flamingo-stack/openframe-frontend-core` package.

## Architectural Role

New Tab Rel Utils is a small, dependency-aware boundary between navigation decisions and browser APIs. It does not open tabs, render links, or own routing state. Instead, callers provide a destination and, optionally, the destination platform. The module decides whether the destination should preserve the HTTP `Referer` header while always protecting the newly opened tab from reverse tabnabbing.

```mermaid
flowchart LR
    Caller["Link or window.open caller"] --> Decision["New Tab Rel Utils"]
    Decision --> Platform["Platform hostname resolution"]
    Decision --> Local["Local URL detection"]
    Decision --> Relationship["noopener or noopener noreferrer"]
    Relationship --> Anchor["Anchor rel attribute"]
    Relationship --> Window["window.open features"]
```

## Core Components

### `isRelativeHref`

`isRelativeHref(href: string): boolean` identifies whether a string is relative rather than protocol-relative or scheme-qualified.

It returns `true` for paths such as `/help-center/x` and `x`. It returns `false` for absolute URLs such as `https://example.com`, protocol-relative URLs such as `//example.com`, and other scheme-qualified values matching the module's scheme-and-host pattern.

This helper only classifies the href syntax. It does not determine whether a destination belongs to the current site or to an OpenFrame platform, and it does not choose a `rel` value.

### `newTabRel`

`newTabRel(href: string | null | undefined, targetPlatform?: string | null): NewTabRel` is the policy function. Its return type is the restricted union:

- `noopener` for destinations considered first-party or platform-owned.
- `noopener noreferrer` for destinations treated as third-party.

The function returns `noopener` when either of these conditions is true:

1. The caller supplies a non-empty `targetPlatform`.
2. The href is an own-site href, meaning it is a site-relative path, a local URL, or an absolute URL whose hostname resolves to a known platform.

Otherwise, it returns `noopener noreferrer`.

The distinction is intentional. `noopener` protects the opener from tab-nabbing while retaining the referrer needed for cross-domain attribution. `noreferrer` adds privacy protection for external destinations, where retaining the referrer is not part of the module's first-party attribution policy.

### `newTabFeatures`

`newTabFeatures(href: string | null | undefined, targetPlatform?: string | null): string` adapts the result of `newTabRel` to the comma-separated syntax expected by `window.open`.

For example, the relationship value `noopener noreferrer` becomes `noopener,noreferrer`. This keeps the decision rule in one place: callers using an anchor and callers using imperative window creation receive the same policy result.

### `NewTabRel`

`NewTabRel` is the public type union for the supported relationship values:

```typescript
type NewTabRel = 'noopener' | 'noopener noreferrer';
```

Constraining the output to these values prevents callers from silently drifting to a different new-tab policy.

## Own-Site Resolution

The internal own-site check accepts only destinations that can be established as first-party or platform-owned:

1. Empty, null, or undefined values are rejected.
2. A single-slash path such as `/tickets/123` is accepted.
3. A protocol-relative value beginning with `//` is not treated as an own-site path.
4. Other values are parsed with the platform URL parser.
5. Parsed URLs are accepted when `isLocalUrl` recognizes the URL or `getPlatformByHostname` recognizes its hostname.
6. Invalid URLs and unsupported schemes are rejected by the parser failure path.

This deliberately differs from `isRelativeHref`. A value can be syntactically relative without being classified as an own-site URL by the policy helper. In particular, bare anchors such as `#section` and non-HTTP schemes such as `mailto:` are not promoted to first-party destinations by the own-site check.

```mermaid
flowchart TD
    Start["Receive href and optional target platform"] --> Explicit{"Target platform supplied?"}
    Explicit -->|"yes"| Keep["Return noopener"]
    Explicit -->|"no"| Empty{"Href is empty?"}
    Empty -->|"yes"| External["Return noopener noreferrer"]
    Empty -->|"no"| Path{"Single-slash site path?"}
    Path -->|"yes"| Keep
    Path -->|"no"| Parse["Parse URL"]
    Parse --> Valid{"Local URL or known platform host?"}
    Valid -->|"yes"| Keep
    Valid -->|"no"| External
    Parse -->|"invalid"| External
```

## Behavior Matrix

| Input condition | `newTabRel` result | Rationale |
| --- | --- | --- |
| A non-empty `targetPlatform` is supplied | `noopener` | The caller explicitly identifies a destination platform. |
| A single-slash path such as `/help-center/x` is supplied | `noopener` | The destination is on the current site. |
| A local URL is supplied | `noopener` | Local development or local platform routing is considered first-party. |
| An absolute URL uses a known platform hostname | `noopener` | Cross-domain platform attribution should retain the referrer. |
| An external absolute URL is supplied | `noopener noreferrer` | The destination is third-party. |
| A protocol-relative URL is supplied | `noopener noreferrer` unless explicitly classified by `targetPlatform` | Protocol-relative hosts are not assumed to be first-party. |
| A bare anchor or unsupported scheme is supplied | `noopener noreferrer` unless explicitly classified by `targetPlatform` | The value is not independently established as an own-site URL. |
| The href is absent | `noopener noreferrer` unless explicitly classified by `targetPlatform` | An absent destination cannot establish ownership. |

## Integration Flow

The module supports two browser integration styles without duplicating policy logic.

```mermaid
sequenceDiagram
    participant Caller as "Navigation caller"
    participant Policy as "New Tab Rel Utils"
    participant Domains as "Platform domain helpers"
    participant Browser as "Browser API"

    Caller->>Policy: Provide href and optional targetPlatform
    Policy->>Domains: Check local URL or known hostname
    Domains-->>Policy: Ownership result
    Policy-->>Caller: Return relationship policy
    alt Anchor navigation
        Caller->>Browser: Set rel to policy value
    else Imperative navigation
        Caller->>Browser: Pass comma-separated features
    end
```

## Security Properties

- `noopener` is always present. A newly opened page cannot use `window.opener` to navigate or manipulate the originating tab through the normal reverse-tabnabbing mechanism.
- `noreferrer` is added only for destinations that are not established as first-party or platform-owned, avoiding accidental loss of referrer-based attribution for recognized OpenFrame platform traffic.
- The `window.open` form is derived from the anchor form, so the two APIs cannot diverge through separate policy implementations.
- Invalid URL input fails closed into the external-destination policy rather than being treated as first-party.

## Dependency Boundaries

New Tab Rel Utils imports two domain helpers from the same OpenFrame Frontend Core library:

- `isLocalUrl` determines whether a parsed URL belongs to a local environment.
- `getPlatformByHostname` resolves a hostname against the known platform registry.

The module does not depend on React, browser state, routing hooks, or application-specific components. This makes it suitable for shared navigation utilities and straightforward unit testing with strings and optional platform identifiers.

## Usage Guidance

Use `newTabRel` when assigning the `rel` attribute of a link that opens in a new tab. Use `newTabFeatures` when passing the equivalent policy to `window.open`. When the caller knows the destination's platform from application state, pass `targetPlatform`; otherwise, allow URL and hostname classification to decide.

Do not construct a separate `noopener` or `noreferrer` policy at the call site. Doing so can cause anchor and imperative navigation to disagree, or can discard referrer information for recognized first-party platform destinations.

## Related Indexed Component

The module tree also indexes `DATA_TABLE_HEADER_LABEL_CLASS` from the OpenFrame Frontend Core data-table header component. That constant supplies shared data-table label styling and is not behaviorally coupled to New Tab Rel Utils. Its source is available in [`data-table-header.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/data-table/data-table-header.tsx).

## Maintenance Considerations

When changing this module, preserve the following invariants:

1. Keep the relationship union limited to values supported by both anchor navigation and `window.open`.
2. Keep `newTabFeatures` derived from `newTabRel` so both integration paths share one decision.
3. Treat unknown or malformed hosts conservatively.
4. Update the platform-domain dependency when the set of first-party platform hosts changes.
5. Add tests for relative paths, local URLs, known platform hosts, external hosts, protocol-relative URLs, unsupported schemes, missing hrefs, and explicit `targetPlatform` values.

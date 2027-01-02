# Url Safety

The Url Safety module provides the URL-safety primitive used by OpenFrame's frontend core when a candidate path is about to be rendered as a link. Its central operation, `isSameOriginPath`, resolves a candidate URL against a fixed opaque origin and accepts it only when the resolved origin remains the same.

The module is supplied by the OpenFrame OSS Library's `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by this repository's web application. The implementation is dependency-free and can be shared by server-safe protocol code and client-side rendering utilities.

## Module Scope

Url Safety is deliberately narrow:

- It identifies control, zero-width, and line-separator characters that should not appear in a rendered URL.
- It determines whether a candidate resolves to the current origin rather than relying on string-prefix checks.
- It provides a pure predicate suitable for render-time URL guards.
- It does not decide whether a link is semantically useful, reachable, authenticated, or allowed by a remote service.

The supplied core component is `isSameOriginPath(candidate: string): boolean`. The source also defines the shared `UNSAFE_URL_CHARS` regular expression used by URL-related decoding and rendering layers, although the current module tree identifies `isSameOriginPath` as the module's exported core component.

## Ownership And Source

The implementation belongs to the OpenFrame OSS Library rather than this application repository:

- **Artifact:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** [`url-safety.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/url-safety.ts)
- **Application role:** shared runtime utility used by the web application

Keeping the predicate in the library prevents the wire decoder and client-side card or link utilities from maintaining separate URL-safety implementations.

## Architecture Overview

Url Safety sits between untrusted or externally supplied link data and rendered links. The wire decoder carries link values without attempting to determine their final meaning. The render-time guard evaluates the candidate in the context where the link will actually be used.

```mermaid
flowchart LR
    WireData["Wire link data"] --> Decoder["Chat protocol decoder"]
    Decoder --> Candidate["Candidate URL"]
    Candidate --> Safety["isSameOriginPath"]
    Safety -->|"same origin"| Render["Render through safeHref"]
    Safety -->|"different origin or invalid"| Reject["Reject or omit link"]
    UnsafeChars["UNSAFE_URL_CHARS"] --> Decoder
    UnsafeChars --> Safety
```

The diagram represents the boundary described by the source comments. The decoder transports links; the rendering path makes the contextual safety decision.

## Core Contract

### `isSameOriginPath`

`isSameOriginPath` accepts one string and returns a boolean:

```typescript
export function isSameOriginPath(candidate: string): boolean
```

Its contract is:

1. Resolve `candidate` using the URL parser.
2. Use an opaque HTTPS origin as the base for relative candidates.
3. Compare the parsed result's origin with that same base origin.
4. Return `true` only when the origins match.
5. Return `false` when parsing throws.

The function does not inspect only the beginning of the string. This distinction is important because browser URL parsing treats a backslash as a slash in the authority position. A prefix test can therefore misclassify a path that appears to begin locally but resolves to a third-party host.

### `UNSAFE_URL_CHARS`

The module defines a shared regular expression for characters that should not be present in a URL that is about to be rendered:

```typescript
export const UNSAFE_URL_CHARS = /[\u0000-\u001f\u007f\u200b-\u200d\u2028\u2029\ufeff]/
```

It covers:

- ASCII control characters from `U+0000` through `U+001F`.
- The delete character, `U+007F`.
- Zero-width characters from `U+200B` through `U+200D`.
- Line and paragraph separators, `U+2028` and `U+2029`.
- The byte-order mark, `U+FEFF`.

These characters can conceal or smuggle an unexpected scheme or authority through a payload and a reader's visual inspection. The regular expression is intentionally shared so that decoder and render-time checks do not drift apart.

## Resolution-Based Origin Check

The origin decision uses the platform URL parser with this opaque base:

```typescript
const SAME_ORIGIN_PROBE = 'https://_sameorigin_.invalid'
```

The probe is not an application destination. It is only a stable reference origin used to answer whether a candidate is relative to that origin. Conceptually, the operation is:

```typescript
new URL(candidate, SAME_ORIGIN_PROBE).origin === SAME_ORIGIN_PROBE
```

This approach has several useful properties:

- Relative paths resolve against the probe and can be compared consistently.
- Absolute URLs expose their own origin for comparison.
- Protocol-relative URLs resolve to another authority and therefore fail.
- Malformed candidates are handled by the parser's exception path.
- Backslash and other parser-specific authority behavior is evaluated by the same URL parser that interprets the eventual `href`.

The function catches parsing failures and converts them into `false`, making the predicate safe to call at a render boundary without requiring callers to handle URL-construction exceptions.

## Data Flow

```mermaid
flowchart TD
    Input["Candidate string"] --> Parse["Resolve with URL parser"]
    Parse --> Parsed["Parsed URL"]
    Parse -->|"throws"| Invalid["Return false"]
    Parsed --> Compare["Compare parsed origin with probe origin"]
    Compare -->|"equal"| Safe["Return true"]
    Compare -->|"different"| Unsafe["Return false"]
```

The output is intentionally binary. Url Safety does not return a normalized URL, a reason code, or a rewritten destination. Consumers decide how to handle a `false` result, such as omitting the link or rendering non-interactive content.

## Component Interaction

```mermaid
sequenceDiagram
    participant Decoder as Wire decoder
    participant Data as Link data
    participant Guard as Render-time guard
    participant Parser as URL parser
    participant View as Link renderer
    Decoder->>Data: Carry candidate without resolving it
    Data->>Guard: Provide candidate when rendering
    Guard->>Parser: Resolve candidate against probe origin
    Parser-->>Guard: Parsed origin or parse error
    alt Same origin
        Guard-->>View: Permit safeHref rendering
    else External or invalid
        Guard-->>View: Reject or omit href
    end
```

The wire decoder intentionally does not judge links. Link resolution depends on the page and embedding context, which are available at render time. Applying the final gate there avoids dropping links merely because an earlier layer cannot resolve them correctly.

## Accepted And Rejected Categories

The following categories describe the predicate's behavior at a conceptual level:

| Candidate category | Resolution result | Predicate result |
|---|---|---|
| Relative path such as `/settings` | Resolves to the probe origin | `true` |
| Relative path with query or fragment | Resolves to the probe origin | `true` |
| Absolute URL on another host | Resolves to a different origin | `false` |
| Protocol-relative URL | Resolves to an authority outside the probe origin | `false` |
| Malformed URL input | URL construction throws | `false` |
| Path exploiting authority parsing differences | Evaluated by the URL parser | `false` when it resolves elsewhere |

The exact treatment of any candidate remains the platform URL parser's responsibility. Callers should not reproduce this table with custom string operations.

## Security Rationale

### Why Prefix Checks Are Insufficient

A check such as `candidate.startsWith('/')` or a more elaborate test for exactly one leading slash reasons about the text rather than the URL's parsed destination. That is unsafe when characters such as backslashes can affect authority parsing.

Url Safety instead asks the parser for the resulting origin. This keeps the security decision aligned with how the browser interprets the URL used as an `href`.

### Why Parsing Errors Fail Closed

A URL that cannot be parsed cannot be established as same-origin. Returning `false` ensures malformed or unexpected input does not cross the render boundary by accident.

### Why the Decoder Does Not Filter Links

The decoder is a transport layer. It does not know the page origin or the embedding context in which a link will be rendered. Filtering there could remove valid links before the client can apply the correct policy. The final render-time guard is therefore the authoritative gate for href safety.

### Why Unsafe Characters Are Shared

Control, zero-width, and line-separator characters can make a URL difficult to inspect and can create disagreement between a human reader and downstream parsing. Sharing one predicate across the wire and render paths ensures both layers recognize the same character hazards.

## Integration Guidance

Use `isSameOriginPath` immediately before converting untrusted or externally supplied link data into a rendered href. A typical integration shape is:

```typescript
const href = isSameOriginPath(candidate) ? candidate : undefined
```

The surrounding renderer should then apply its normal behavior for an absent or rejected href. Url Safety does not provide that rendering behavior and should not be treated as a navigation policy, an authentication check, or a remote-resource allowlist.

Recommended practices:

- Keep the check at the render-time boundary.
- Pass the original candidate to the predicate rather than attempting a separate prefix test.
- Treat `false` as a safe rejection outcome.
- Do not replace the parser-based check with handcrafted slash or scheme logic.
- Keep character filtering shared with the wire decoder and other URL-producing code.
- Add tests for relative paths, external authorities, protocol-relative values, malformed input, backslash-based authority confusion, and unsafe characters when changing this module.

## Operational Boundaries

Url Safety does not cover the following concerns:

- Whether a destination exists or responds successfully.
- Whether a user is authorized to access the destination.
- Whether a same-origin path is safe for a particular product workflow.
- Whether a URL contains a permitted query parameter.
- Whether a remote image or download should be proxied.
- Whether navigation should open in the current tab or a new tab.

Those decisions belong to the consuming feature or to a more specific URL policy. This module supplies the common origin and character-safety primitive only.

## Testing Considerations

Tests should verify both ordinary behavior and parser edge cases. The most important invariant is that the expected result follows URL resolution, not the candidate's visual prefix.

Useful test groups include:

1. **Same-origin paths:** root-relative paths, nested paths, query strings, and fragments.
2. **External destinations:** absolute external schemes and protocol-relative authorities.
3. **Parser failures:** malformed values that cause URL construction to throw.
4. **Authority confusion:** candidates containing backslashes near the authority boundary.
5. **Invisible characters:** control, zero-width, line-separator, and byte-order-mark input passed through the shared character predicate.
6. **Regression behavior:** ensure the wire decoder transports links and that the render-time guard remains the only final href gate.

## Summary

Url Safety centralizes a small but security-sensitive decision: whether a candidate URL resolves to the intended origin. `isSameOriginPath` delegates resolution to the platform URL parser, compares against an opaque probe origin, and fails closed on parser errors. The shared `UNSAFE_URL_CHARS` definition complements that origin check by rejecting characters that can hide or smuggle URL content. Together, these primitives provide a consistent boundary for safely rendering links supplied through OpenFrame's chat and card flows.

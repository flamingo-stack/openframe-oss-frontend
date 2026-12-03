# Utils Url Safety

The Utils Url Safety module provides a small, dependency-free URL boundary for OpenFrame frontend rendering. Its indexed core component, `isSameOriginPath`, determines whether a candidate URL resolves to the current origin before it is used as a rendered link.

The module is implemented in the OpenFrame frontend core library and is consumed at runtime by the frontend application. Its source is available in [url-safety.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/url-safety.ts).

## Purpose And Scope

Utils Url Safety addresses a narrow but important security decision: whether a URL-like value remains on the application origin when interpreted by the browser's URL parser.

It is designed for the render-time `safeHref` boundary, described by the source comments as the single gate through which chat links pass. The wire decoder intentionally does not make this decision because it cannot know the page origin or embedding context. Link safety is therefore evaluated when the client is about to render or otherwise use the link.

The module does not fetch URLs, validate that a resource exists, sanitize arbitrary HTML, or establish that a destination is trusted beyond its origin. It only answers whether URL resolution stays on the current origin.

## Architecture Overview

Utils Url Safety sits between URL-bearing application data and link rendering. It has no application, framework, network, or parsing-library dependencies.

```mermaid
flowchart LR
    WireData["Wire Data"] --> ClientDecision["Client Link Decision"]
    ClientDecision --> SameOrigin["isSameOriginPath"]
    SameOrigin --> SafeHref["Render-Time safeHref Gate"]
    SafeHref --> Browser["Browser Link"]
    SameOrigin --> Rejected["Rejected or Omitted Link"]
```

The module is part of the published `@flamingo-stack/openframe-frontend-core` artifact. In this repository, the artifact is consumed from the OpenFrame OSS Library package. The implementation itself remains portable because it depends only on the platform `URL` constructor.

## Core Component

### `isSameOriginPath`

`isSameOriginPath` accepts a candidate string and returns a boolean:

```typescript
function isSameOriginPath(candidate: string): boolean
```

Its decision procedure is:

1. Resolve `candidate` against an opaque HTTPS probe origin.
2. Read the resulting URL's origin.
3. Return `true` only when that origin is exactly the probe origin.
4. Return `false` if parsing throws or the resolved origin differs.

The probe origin is `https://_sameorigin_.invalid`. It is not a destination and is never returned to the caller. It exists only to make relative-path resolution observable through the standard URL parser.

## Resolution-Based Safety Model

The function deliberately resolves the candidate rather than checking its textual prefix. Prefix checks such as “starts with one slash” are insufficient because URL parsing can interpret backslashes as slashes in the authority position. A candidate can therefore look like a path while resolving to a third-party host.

Using the same parser that interprets the eventual `href` keeps the safety decision aligned with browser URL resolution:

```mermaid
flowchart TD
    Candidate["Candidate String"] --> Parse["Resolve With URL Parser"]
    Parse --> Parsed["Resolved URL"]
    Parsed --> OriginCheck{"Same Origin?"}
    OriginCheck -->|"Yes"| Allow["Return true"]
    OriginCheck -->|"No"| Deny["Return false"]
    Parse -->|"Throws"| Deny
```

This approach protects against parser-sensitive inputs more reliably than a collection of string-prefix rules. It also gives malformed values a safe default: parsing failure is treated as unsafe.

## Input And Output Behavior

| Input category | Resolution result | Return value | Interpretation |
|---|---|---:|---|
| Same-origin absolute URL | Probe origin is replaced by the candidate's same-origin origin | `true` | Safe for the same-origin check |
| Relative path | Resolves against the probe origin | `true` | Remains path-local |
| Query-only or fragment-only reference | Resolves against the probe origin | `true` | Remains on the probe origin |
| Protocol-relative external URL | Resolves to its external host | `false` | Cross-origin destination |
| External absolute URL | Resolves to its external origin | `false` | Cross-origin destination |
| Parser-sensitive path, including authority-affecting backslashes | Resolved by the URL parser | Usually `false` when it becomes external | Avoids trusting visual prefixes |
| Malformed URL input | URL construction throws | `false` | Fail closed |

The function compares origins, not complete URLs. A same-origin URL may therefore include a different path, query string, or fragment and still pass the origin check.

## Supporting Character Predicate

The source also defines `UNSAFE_URL_CHARS`, a regular expression covering control characters, the delete character, zero-width characters, Unicode line separators, and the byte-order mark:

```typescript
const UNSAFE_URL_CHARS = /[\u0000-\u001f\u007f\u200b-\u200d\u2028\u2029\ufeff]/
```

The source documentation describes this predicate as shared by the wire decoder and render-time guard. These characters have no legitimate role in a URL that is about to be rendered and can obscure or smuggle URL content past visual inspection.

The indexed core component for this module is `isSameOriginPath`; consumers should treat the render-time origin decision as the primary contract documented here. Character-level filtering and origin resolution address related but distinct concerns and should not be conflated.

## Data Flow

The wire decoder carries link values without deciding whether they are safe. The client makes that decision in the context where the link will be rendered. This separation avoids rejecting links merely because a server-side decoder lacks the embedding page's origin information.

```mermaid
sequenceDiagram
    participant Wire as Wire Decoder
    participant Client as Client Link Logic
    participant Guard as isSameOriginPath
    participant View as Link Renderer
    Wire->>Client: Carry candidate URL
    Client->>Guard: Evaluate candidate
    Guard->>Guard: Resolve against probe origin
    Guard-->>Client: Return boolean
    alt Candidate stays on origin
        Client->>View: Provide safe href
    else Candidate is external or invalid
        Client->>View: Omit or reject href
    end
```

## Security Properties

### Fail-Closed Parsing

Any exception from `new URL` produces `false`. Callers do not need to catch URL parsing errors to preserve the safety boundary.

### Origin Equality

The check uses the parsed URL's `.origin` value. This includes the scheme, host, and effective port, which prevents a different origin from passing because it happens to share a textual path prefix.

### Parser Alignment

The decision is based on standard URL resolution, not an approximation of URL syntax. This is particularly important for ambiguous path forms and authority parsing.

### No Side Effects

The function is pure: it does not access the current browser location, issue requests, mutate state, or modify the candidate. The opaque probe makes its result deterministic across server and client execution contexts.

### Dependency Isolation

The module has no imports. This allows both server-safe chat-protocol code and client-side card or rendering utilities to use the same primitive without introducing a browser framework dependency.

## Integration Guidance

Use `isSameOriginPath` immediately before a candidate is converted into a rendered link or passed to the shared `safeHref` boundary.

```typescript
import { isSameOriginPath } from '@flamingo-stack/openframe-frontend-core'

const href = isSameOriginPath(candidateUrl) ? candidateUrl : undefined
```

Recommended integration behavior:

- Treat `false` as “do not render or activate this URL.”
- Keep wire decoding and render-time URL policy separate.
- Do not replace the predicate with a `startsWith` check.
- Do not assume that a relative-looking string is same-origin without resolving it.
- Preserve the candidate only after the safety decision; the function does not normalize or rewrite it.
- Apply any additional product policy separately, such as allowed schemes, trusted hosts, or link relationship attributes.

The exact fallback behavior—omitting the link, rendering non-clickable text, or showing a warning—belongs to the consuming component and is not defined by this utility.

## Process Flow For A Safe Link

```mermaid
flowchart TD
    Start["Receive URL Candidate"] --> Resolve["Resolve Against Opaque Origin"]
    Resolve --> Valid{"URL Parses?"}
    Valid -->|"No"| Invalid["Reject Candidate"]
    Valid -->|"Yes"| Compare["Compare Parsed Origin"]
    Compare --> Same{"Origin Matches?"}
    Same -->|"No"| External["Reject Cross-Origin Candidate"]
    Same -->|"Yes"| Render["Allow Render-Time Href"]
```

## Testing Considerations

Tests for Utils Url Safety should focus on the URL parser boundary rather than implementation details. A useful test matrix includes:

- A root-relative path.
- A nested relative path.
- Query-only and fragment-only references.
- A same-origin absolute URL.
- An external HTTP or HTTPS URL.
- A protocol-relative external URL.
- A candidate containing backslashes in a position that can affect authority parsing.
- Invalid URL syntax that causes parsing to throw.
- Control, zero-width, and line-separator characters when the shared character predicate is exercised.

Each unsafe or malformed case should fail closed. Tests should also verify that the function does not mutate its input and returns a boolean for every candidate.

## Operational Boundaries

Utils Url Safety is not a complete content-security policy. Passing the same-origin check does not prove that:

- The path exists.
- The destination is authorized for the current user.
- The content is safe to display.
- The URL uses a desired scheme for a particular feature.
- A downloaded resource is safe.

Those decisions belong to the relevant router, authorization layer, content renderer, or browser security policy. Utils Url Safety supplies the narrow origin-resolution primitive that prevents a render-time link from silently leaving the application origin.

## Summary

Utils Url Safety centralizes a small security-critical decision around `isSameOriginPath`. It resolves candidates with the standard URL parser, compares the resulting origin to an opaque same-origin probe, and fails closed on parser errors or cross-origin results. By keeping the primitive pure and dependency-free, OpenFrame can share one consistent render-time URL gate across server-safe protocol code and client-side link consumers.

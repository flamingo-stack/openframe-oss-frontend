# Url Fix

The Url Fix module is a small URL-normalization utility from the OpenFrame Frontend Core library. It addresses path construction issues that can produce duplicate slashes while preserving the `https://` or `http://` protocol separator. It also applies the normalization selectively to Supabase-compatible public storage paths, including storage paths served through custom domains.

The module is consumed at runtime by the repository's web application through the `@flamingo-stack/openframe-frontend-core` artifact. Its implementation is maintained in the [OpenFrame OSS Library source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/url-fix.ts).

## Purpose and Scope

Url Fix provides three related operations:

- `fixUrlDoubleSlashes` normalizes repeated slashes in a URL without damaging the protocol prefix.
- `joinUrlPath` joins path segments while trimming boundary slashes that would otherwise create duplicate separators.
- `fixSupabaseStorageUrl` detects the canonical public Supabase storage path and applies safe URL normalization to it.

The module does not perform network requests, validate URL schemes, resolve hosts, encode path segments, or verify that a resource exists. It is a deterministic string-processing layer intended to run before a URL is rendered, stored, or passed to another request layer.

## Architecture Overview

Url Fix is implemented as a dependency-free utility module. The two general-purpose functions provide the normalization primitives, while the storage-specific function acts as a guarded adapter for Supabase-compatible asset URLs.

```mermaid
flowchart TD
    Caller["Web application or shared frontend code"] --> Storage["fixSupabaseStorageUrl"]
    Caller --> Join["joinUrlPath"]
    Caller --> General["fixUrlDoubleSlashes"]
    Storage -->|"recognized storage path"| General
    Storage -->|"unrecognized URL"| Original["Original URL"]
    Join --> Joined["Joined path"]
    General --> Fixed["Normalized URL"]
```

### Library Boundary

The functions belong to the OpenFrame Frontend Core library rather than to the application repository itself. The application supplies URL strings and receives normalized strings synchronously. No shared state, browser API, configuration value, or external service is required.

```mermaid
flowchart LR
    App["OpenFrame web application"] -->|"imports utilities"| Package["@flamingo-stack/openframe-frontend-core"]
    Package --> Module["Url Fix module"]
    Module --> Result["URL or path string"]
```

## Core Components

### `fixUrlDoubleSlashes`

`fixUrlDoubleSlashes(url: string): string` collapses consecutive slash characters to one slash while preserving the protocol delimiter of an absolute HTTP URL.

Processing behavior:

1. An empty string is returned unchanged.
2. If the value begins with `http://` or `https://`, the protocol prefix is separated from the remainder.
3. Repeated slashes are collapsed only in the remainder.
4. The preserved protocol and normalized remainder are concatenated.
5. Relative URLs are normalized across the whole string.

This separation is essential: blindly replacing `//` would turn `https://` into `https:/`, producing an invalid absolute URL.

```mermaid
flowchart TD
    Start["Input URL"] --> Empty{{"Empty value?"}}
    Empty -->|"Yes"| ReturnOriginal["Return input"]
    Empty -->|"No"| Protocol{{"Starts with HTTP protocol?"}}
    Protocol -->|"Yes"| Split["Separate protocol from remainder"]
    Split --> NormalizeRest["Collapse repeated slashes in remainder"]
    NormalizeRest --> Recombine["Recombine protocol and remainder"]
    Protocol -->|"No"| NormalizeAll["Collapse repeated slashes in full value"]
    Recombine --> Output["Normalized URL"]
    NormalizeAll --> Output
    ReturnOriginal --> Output
```

Examples of the transformation model:

| Input shape | Result shape | Reason |
|---|---|---|
| `https://host//assets///logo.png` | `https://host/assets/logo.png` | Protocol slashes are preserved; path slashes are collapsed. |
| `https://host/path` | `https://host/path` | Already normalized. |
| `/assets///logo.png` | `/assets/logo.png` | Relative paths are normalized directly. |
| `""` | `""` | Empty input is returned unchanged. |

The function treats slash characters syntactically. It does not distinguish between slashes in a query value, fragment, or encoded data; callers should provide a URL shape for which slash collapsing is appropriate.

### `joinUrlPath`

`joinUrlPath(...segments: string[]): string` joins path segments using one separator between retained segments.

For each segment, the implementation:

- removes one leading slash from every segment except the first;
- removes one trailing slash from every segment except the last;
- filters out empty segments; and
- joins the remaining values with `/`.

This function is intended for assembling path-like values from independently constructed pieces. It does not prepend a protocol or host and does not URL-encode segment contents.

```mermaid
flowchart TD
    Inputs["Path segments"] --> Boundaries["Trim joining boundaries"]
    Boundaries --> EmptySegments["Discard empty segments"]
    EmptySegments --> Join["Join with one slash"]
    Join --> Path["Combined path"]
```

For example, segments representing `storage`, `/v1/`, and `/object/public/` are treated as path pieces rather than as complete URLs. The function preserves the first segment's leading slash and the final segment's trailing slash according to the implementation's boundary rules.

### `fixSupabaseStorageUrl`

`fixSupabaseStorageUrl(url: string): string` is the module's targeted storage helper.

Its behavior is intentionally path-based rather than host-based:

1. Empty input is returned unchanged.
2. The function checks for `/storage/v1/object/public/` anywhere in the input.
3. If that canonical public-storage segment is present, the URL is passed to `fixUrlDoubleSlashes`.
4. If the segment is absent, the original string is returned untouched.

The path-based check supports both Supabase-hosted URLs and custom domains that expose the same storage route. This avoids relying on a `supabase.co` hostname when a deployment serves assets from a branded or application-specific host.

```mermaid
flowchart TD
    StorageInput["Candidate storage URL"] --> StorageEmpty{{"Empty value?"}}
    StorageEmpty -->|"Yes"| StorageOriginal["Return input"]
    StorageEmpty -->|"No"| Segment{{"Contains public storage segment?"}}
    Segment -->|"No"| Untouched["Return original URL"]
    Segment -->|"Yes"| Normalize["Call fixUrlDoubleSlashes"]
    Normalize --> StorageOutput["Fixed storage URL"]
    StorageOriginal --> StorageOutput
    Untouched --> StorageOutput
```

The guarded behavior prevents unrelated URLs from being changed accidentally. A URL that does not contain the known storage path is treated as outside this helper's responsibility.

## End-to-End Data Flow

A typical storage-asset flow begins with independently assembled URL pieces, produces a candidate URL, and then applies the storage-specific normalization before the value is consumed by the UI or a request mechanism.

```mermaid
sequenceDiagram
    participant Caller as Web application
    participant Joiner as joinUrlPath
    participant Storage as fixSupabaseStorageUrl
    participant Normalizer as fixUrlDoubleSlashes
    Caller->>Joiner: Provide path segments
    Joiner-->>Caller: Return joined path
    Caller->>Storage: Provide candidate storage URL
    Storage->>Storage: Check public storage path segment
    Storage->>Normalizer: Normalize recognized storage URL
    Normalizer-->>Storage: Return URL with collapsed path slashes
    Storage-->>Caller: Return fixed or untouched URL
```

## URL Invariants and Edge Cases

### Protocol Preservation

`fixUrlDoubleSlashes` recognizes only HTTP and HTTPS prefixes in the form `protocol://`. Those two slashes are preserved while repeated slashes after the protocol are collapsed.

Other schemes are not specially separated. For example, a non-HTTP scheme is handled by the relative-URL branch and may have its slashes collapsed. Consumers that need scheme-specific behavior should normalize only supported input shapes or add a separate policy at the call site.

### Empty Inputs

Both `fixUrlDoubleSlashes` and `fixSupabaseStorageUrl` return an empty string immediately. This preserves the distinction between an absent URL value and a generated path.

`joinUrlPath` does not use a separate early return. Empty segments are filtered before joining, so an invocation containing only empty segments produces an empty string.

### Leading and Trailing Slashes

`joinUrlPath` removes only the boundary slash needed to join adjacent segments. It does not apply a general repeated-slash pass to the interior of a segment. Consequently, callers should avoid embedding accidental repeated slashes inside an individual segment when they need a fully canonical path.

### Query Strings and Fragments

The implementation operates on strings and does not parse URL components. `fixUrlDoubleSlashes` can therefore affect repeated slashes wherever they occur after an HTTP protocol prefix. Callers should use it for URL formats where this normalization is known to be safe, especially path-oriented asset URLs.

### Custom Storage Domains

`fixSupabaseStorageUrl` identifies the storage route by `/storage/v1/object/public/`, not by hostname. This supports deployments where a custom domain serves the storage endpoint and prevents malformed asset paths from being left unchanged merely because the host is not a Supabase domain.

## Component Interaction Rules

The module's responsibilities are deliberately layered:

| Component | Responsibility | Does not do |
|---|---|---|
| `joinUrlPath` | Join path segments at their boundaries. | Resolve a host, add a protocol, or encode values. |
| `fixUrlDoubleSlashes` | Collapse repeated slashes while preserving HTTP protocol delimiters. | Validate URL semantics or make network calls. |
| `fixSupabaseStorageUrl` | Apply general normalization only to recognized public storage paths. | Normalize arbitrary URLs or require a Supabase hostname. |

The preferred composition is to use `joinUrlPath` while constructing path pieces, then use `fixSupabaseStorageUrl` when the resulting URL is a Supabase-compatible public storage URL. `fixUrlDoubleSlashes` is the lower-level primitive for callers that already know general slash normalization is appropriate.

## Integration Considerations

- Import the functions from the OpenFrame Frontend Core package rather than duplicating their logic in application code.
- Use `joinUrlPath` for path-segment composition instead of manually concatenating slash-delimited strings.
- Use `fixSupabaseStorageUrl` for public storage asset URLs, including those served from custom domains.
- Do not treat these utilities as URL validators or sanitizers; perform origin, scheme, and security checks separately where required.
- Do not assume that normalization makes a resource available. A normalized URL can still point to a missing, unauthorized, or otherwise invalid resource.
- Preserve the returned value as a string. None of the functions throw for ordinary string inputs shown by the implementation.

## Testing Guidance

Tests for Url Fix should cover both transformation and preservation behavior:

1. Empty strings remain empty.
2. HTTP and HTTPS protocol separators remain `://`.
3. Repeated path slashes collapse for absolute URLs.
4. Repeated slashes collapse for relative URLs.
5. Path segments join without boundary duplicates.
6. Empty path segments are ignored by `joinUrlPath`.
7. URLs containing `/storage/v1/object/public/` are normalized.
8. Storage URLs on custom domains are normalized.
9. URLs without the recognized storage segment are returned unchanged.
10. Query and fragment handling is tested according to the caller's intended URL contract, because the utility does not parse URL components.

## Operational Context

Url Fix has no runtime configuration, persistent state, asynchronous operation, or external dependency beyond the library artifact that exports it. Its primary operational value is preventing malformed asset paths such as repeated-slash storage paths from being emitted to browsers, crawlers, or downstream request code.

The module is part of the published `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend. Changes to the library implementation should therefore be evaluated for compatibility with every application surface that imports these utilities, especially code that handles public storage assets and custom-domain URLs.

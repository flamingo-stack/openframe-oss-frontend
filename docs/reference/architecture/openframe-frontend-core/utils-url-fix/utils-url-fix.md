# Utils Url Fix

The Utils Url Fix module provides small, deterministic helpers for constructing and normalizing URL paths. It is implemented in the OpenFrame Frontend Core library and consumed by this frontend through the `@flamingo-stack/openframe-frontend-core` package. The module addresses three related concerns:

- Collapsing repeated slashes without damaging the `http://` or `https://` protocol separator.
- Joining path segments while avoiding accidental separators at segment boundaries.
- Applying slash normalization specifically to Supabase-compatible public storage paths, including those served from custom domains.

## Module Location and Ownership

The implementation is maintained in the OpenFrame OSS Library rather than directly in this repository:

- **Source file:** [`url-fix.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/url-fix.ts)
- **Published artifact:** `@flamingo-stack/openframe-frontend-core`
- **Pinned frontend dependency:** `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`
- **Runtime role:** shared, dependency-free URL transformation utilities used by applications built on OpenFrame Frontend Core.

The module has no child modules in the supplied module tree and exports three functions from one TypeScript file.

## Architecture Overview

Utils Url Fix is a leaf utility module. Callers provide strings, the functions perform local string transformations, and the result is returned synchronously. No network request, browser API, storage access, or mutable module state is involved.

```mermaid
flowchart LR
    App["Frontend application"] --> Core["OpenFrame Frontend Core"]
    Core --> UrlFix["Utils Url Fix"]
    UrlFix --> DoubleSlash["fixUrlDoubleSlashes"]
    UrlFix --> JoinPath["joinUrlPath"]
    UrlFix --> Supabase["fixSupabaseStorageUrl"]
```

## Component Responsibilities

| Component | Responsibility | Behavior |
| --- | --- | --- |
| `fixUrlDoubleSlashes` | Normalize repeated slash characters | Preserves the slash pair after an `http` or `https` protocol and collapses repeated slashes in the remaining URL. Relative URLs are normalized across the complete string. |
| `joinUrlPath` | Join path segments | Removes a leading slash from non-first segments, removes a trailing slash from non-last segments, discards empty segments, and joins the remaining segments with one slash. |
| `fixSupabaseStorageUrl` | Normalize known public storage paths | Only applies slash normalization when the URL contains `/storage/v1/object/public/`; otherwise returns the original URL unchanged. |

## URL Normalization Flow

The public storage helper deliberately detects a path structure instead of relying on a hostname. This allows the same normalization to work for both Supabase-hosted URLs and custom domains that proxy or serve the same storage route.

```mermaid
flowchart TD
    Start["Input URL"] --> Empty{{"URL is empty?"}}
    Empty -->|"Yes"| ReturnEmpty["Return input unchanged"]
    Empty -->|"No"| Storage["Contains /storage/v1/object/public/?"]
    Storage -->|"No"| ReturnOriginal["Return original URL"]
    Storage -->|"Yes"| Protocol["Detect http or https protocol"]
    Protocol --> Preserve["Preserve protocol separator"]
    Preserve --> Collapse["Collapse repeated slashes in remaining text"]
    Collapse --> ReturnFixed["Return normalized URL"]
```

## `fixUrlDoubleSlashes`

### Signature

```typescript
function fixUrlDoubleSlashes(url: string): string
```

### Processing Rules

1. If `url` is an empty string, return it immediately.
2. Test whether the string begins with `http://` or `https://`.
3. For an absolute HTTP URL, separate the protocol prefix from the remainder.
4. Replace every run of one or more slash characters in the remainder with one slash.
5. Reattach the original protocol prefix.
6. For a relative URL, replace every run of one or more slash characters in the entire string with one slash.

The protocol is split before normalization so `https://` remains valid. The function does not parse the URL into a `URL` object and does not validate hosts, schemes, query parameters, fragments, or percent encoding.

### Examples

```typescript
fixUrlDoubleSlashes('https://example.test//assets///logo.png')
// 'https://example.test/assets/logo.png'

fixUrlDoubleSlashes('/assets///logo.png')
// '/assets/logo.png'

fixUrlDoubleSlashes('')
// ''
```

### Important Boundary

The function is intentionally a slash normalizer, not a general URL canonicalizer. It recognizes only HTTP and HTTPS prefixes. Other schemes are treated as ordinary strings and may have repeated slashes collapsed throughout the string.

## `joinUrlPath`

### Signature

```typescript
function joinUrlPath(...segments: string[]): string
```

### Processing Rules

For each segment, the function applies boundary cleanup based on its position:

- A leading slash is removed from every segment except the first.
- A trailing slash is removed from every segment except the last.
- Empty segments are removed after boundary cleanup.
- Remaining segments are joined with `/`.

This keeps the first segment's leading slash and the last segment's trailing slash, when present, because the implementation only strips those characters from interior boundaries.

### Examples

```typescript
joinUrlPath('/storage/v1', '/object/public/', '/logos/', 'logo.png')
// '/storage/v1/object/public/logos/logo.png'

joinUrlPath('api/', '/customers/', '/42')
// 'api/customers/42'

joinUrlPath('', 'assets', '', 'logo.png')
// 'assets/logo.png'
```

### Joining Versus Normalizing

`joinUrlPath` prevents duplicate separators created at segment boundaries. It does not collapse repeated slashes that already exist inside a segment. Use `fixUrlDoubleSlashes` when the complete URL string must be normalized after construction.

For example, an interior run remains part of its segment:

```typescript
joinUrlPath('assets//raw', 'logo.png')
// 'assets//raw/logo.png'
```

## `fixSupabaseStorageUrl`

### Signature

```typescript
function fixSupabaseStorageUrl(url: string): string
```

### Processing Rules

1. Return an empty input unchanged.
2. Search for the canonical public storage path segment:

   ```text
   /storage/v1/object/public/
   ```

3. If the segment is present, delegate to `fixUrlDoubleSlashes`.
4. If the segment is absent, return the original string without modification.

The path-based check is significant. The helper does not require `supabase.co` in the hostname, so it also handles URLs such as a custom application domain serving a Supabase-compatible storage path.

### Examples

```typescript
fixSupabaseStorageUrl(
  'https://app.openmsp.ai/storage/v1/object/public/logos///Ansible.png',
)
// 'https://app.openmsp.ai/storage/v1/object/public/logos/Ansible.png'

fixSupabaseStorageUrl('https://cdn.example.test/assets///logo.png')
// 'https://cdn.example.test/assets///logo.png'
```

The second example is unchanged because it does not contain the recognized public storage path. This conservative behavior avoids modifying unrelated URLs.

## Component Interaction

`fixSupabaseStorageUrl` is the only function in the module that delegates to another exported function. `joinUrlPath` is independent and is intended for URL construction before any full-string normalization is needed.

```mermaid
sequenceDiagram
    participant Caller as "URL caller"
    participant Storage as "fixSupabaseStorageUrl"
    participant Normalizer as "fixUrlDoubleSlashes"
    participant Joiner as "joinUrlPath"
    Caller->>Storage: "Pass storage URL"
    Storage->>Storage: "Check canonical storage path"
    alt "Known storage path"
        Storage->>Normalizer: "Normalize URL slashes"
        Normalizer-->>Storage: "Fixed URL"
        Storage-->>Caller: "Return fixed URL"
    else "Other URL"
        Storage-->>Caller: "Return original URL"
    end
    Caller->>Joiner: "Pass path segments"
    Joiner-->>Caller: "Return joined path"
```

## Data and Error Characteristics

The utilities share a simple input and output contract:

- **Input type:** `string`.
- **Output type:** `string`.
- **Mutation:** none; strings are immutable and no external state is changed.
- **Asynchronous work:** none.
- **Explicit errors:** none are thrown by the supplied implementation.
- **Empty input:** returned unchanged by `fixUrlDoubleSlashes` and `fixSupabaseStorageUrl`; `joinUrlPath` produces an empty string when all supplied segments are empty or omitted.
- **Validation:** URL syntax and host validity are not checked.

## Recommended Usage Pattern

Use the narrowest helper that matches the operation:

1. Use `joinUrlPath` when assembling a path from separately managed segments.
2. Use `fixUrlDoubleSlashes` when normalizing a complete HTTP, HTTPS, or relative URL string.
3. Use `fixSupabaseStorageUrl` when handling public storage asset URLs and preserving unrelated URLs is important.
4. If both construction and complete normalization are required, join first and normalize the resulting URL afterward.

```typescript
const path = joinUrlPath(
  '/storage/v1/object/public',
  'logos',
  'Ansible.png',
)

const assetUrl = fixUrlDoubleSlashes(`https://app.openmsp.ai/${path}`)
```

## Operational Context

The module is part of the shared frontend library consumed by the OpenFrame OSS Frontend application. Its storage-specific behavior is particularly relevant to asset URLs because repeated path separators can identify a different resource to crawlers or origin servers. Keeping the transformation local and deterministic makes it safe to use at URL construction boundaries without adding network or rendering dependencies.

## Maintenance Considerations

When changing this module, preserve these invariants:

- Never collapse the two separator slashes in `http://` or `https://`.
- Keep `fixSupabaseStorageUrl` path-based rather than hostname-based unless the supported storage contract changes.
- Keep unrelated URLs untouched in the Supabase-specific helper.
- Preserve the positional boundary behavior of `joinUrlPath`, especially its treatment of the first and last segments.
- Add coverage for absolute URLs, relative paths, empty segments, repeated interior slashes, custom storage domains, and non-storage URLs when modifying the implementation.

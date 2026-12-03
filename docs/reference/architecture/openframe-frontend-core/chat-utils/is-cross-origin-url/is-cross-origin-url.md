# Is Cross Origin Url

The Is Cross Origin Url module provides a small, pure URL classification utility for chat navigation. Its `isCrossOriginUrl` function determines whether a URL contains an explicit host and should therefore be treated as cross-origin by navigation logic.

The module is implemented in the shared OpenFrame Frontend Core library and is consumed at runtime by applications such as `apps/web` in OpenFrame OSS Frontend. The implementation is SSR-deterministic: it does not inspect browser globals and returns the same result during server rendering and client hydration.

## Module Location

- **Library:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** `openframe-frontend-core/src/components/chat/utils/is-cross-origin-url.ts`
- **Export:** `isCrossOriginUrl`
- **Source:** [Is Cross Origin Url implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/is-cross-origin-url.ts)

## Purpose And Scope

The Is Cross Origin Url module answers one focused question: does a URL have an explicit host, rather than being a relative or same-document reference?

This convention supports navigation decisions in chat interfaces:

- Relative paths represent navigation within the current application origin.
- Fragment and query references remain on the current document and origin.
- Absolute URLs and protocol-relative URLs are treated as external destinations.
- The result can be computed identically in server-side rendering and in the browser.

The function does not perform a network request, compare two arbitrary origins, resolve redirects, validate URL schemes, or parse URL components. It is a syntactic classification based on the beginning of the input string.

## Architecture Overview

The module sits below chat navigation helpers. A higher-level navigation decision can use platform-specific rules first and then use this utility as a fallback when deciding whether an anchor should open in a new tab.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend application"] --> Core["OpenFrame Frontend Core"]
    Core --> ChatNav["Chat navigation decisions"]
    ChatNav --> OriginCheck["isCrossOriginUrl"]
    OriginCheck --> Decision["Same-origin or cross-origin classification"]
    Decision --> Anchor["Anchor target behavior"]
```

## Core Component

### `isCrossOriginUrl`

```typescript
export function isCrossOriginUrl(url: string | null | undefined): boolean
```

The function accepts a nullable URL string and returns a boolean:

| Input category | Result | Reason |
| --- | ---: | --- |
| `null` or `undefined` | `false` | No URL is available to classify. |
| Empty string | `false` | The function treats an empty value as absent. |
| Fragment reference beginning with `#` | `false` | It stays within the current document. |
| Query reference beginning with `?` | `false` | It resolves against the current page. |
| Root-relative path beginning with `/`, but not `//` | `false` | It is a same-origin application path. |
| Protocol-relative URL beginning with `//` | `true` | It explicitly supplies a host. |
| Absolute URL such as `https://example.com/path` | `true` | It explicitly supplies a host. |
| Any other non-empty value | `true` | The implementation treats it as an external or absolute-style URL. |

## Classification Rules

The implementation applies its checks in order:

1. **Missing input:** A falsy value returns `false`.
2. **Same-document reference:** Values beginning with `#` or `?` return `false`.
3. **Relative path:** A value beginning with `/` returns `false` unless it begins with `//`.
4. **Explicit-host fallback:** Every remaining non-empty value returns `true`.

```mermaid
flowchart TD
    Start["Receive URL value"] --> Present{"Value present?"}
    Present -->|"No"| Same["Return false"]
    Present -->|"Yes"| Document{"Starts with # or ?"}
    Document -->|"Yes"| Same
    Document -->|"No"| Relative{"Starts with / but not //"}
    Relative -->|"Yes"| Same
    Relative -->|"No"| Cross["Return true"]
```

## Data Flow

The utility receives only a string-like URL value and produces a boolean classification. It has no side effects and does not retain state.

```mermaid
sequenceDiagram
    participant Caller as Navigation caller
    participant Utility as Is Cross Origin Url
    participant Consumer as Anchor decision
    Caller->>Utility: Provide URL or nullish value
    Utility->>Utility: Check empty, document, and relative prefixes
    Utility-->>Caller: Return boolean classification
    Caller->>Consumer: Apply navigation policy
```

## Navigation Interaction

The utility is intended to support chat navigation decisions and the extracted `decideNewTab` helper. Higher-level logic may have more specific rules, such as platform-aware navigation, before reaching this origin fallback.

```mermaid
flowchart TD
    Request["Chat link or navigation request"] --> Platform{"Platform-specific rule applies?"}
    Platform -->|"Yes"| PlatformDecision["Use platform navigation policy"]
    Platform -->|"No"| UrlCheck["Call isCrossOriginUrl"]
    UrlCheck --> SameOrigin["Keep same-origin navigation behavior"]
    UrlCheck --> External["Use external-link or new-tab behavior"]
```

The utility itself does not decide the final anchor target. It supplies the origin classification that another navigation helper can combine with target-platform and link-target rules.

## SSR And Hydration Behavior

The implementation deliberately avoids `window`, `location`, or other browser-only state. A browser-dependent implementation could return different values during server-side rendering and hydration because the browser origin is unavailable on the server. That difference can produce React hydration mismatches.

Instead, the module uses a stable convention:

- Same-application navigation is represented by relative paths.
- A URL with an explicit host is treated as external.
- The same input produces the same output in server and browser environments.

This behavior is particularly important for links that do not have a more specific target-platform rule, including externally hosted support links.

## Examples

### Same-Origin Inputs

```typescript
isCrossOriginUrl(null);        // false
isCrossOriginUrl(undefined);   // false
isCrossOriginUrl('');           // false
isCrossOriginUrl('#support');   // false
isCrossOriginUrl('?tab=help'); // false
isCrossOriginUrl('/support');  // false
isCrossOriginUrl('/docs?a=1'); // false
```

### Cross-Origin Inputs

```typescript
isCrossOriginUrl('//support.example.com');       // true
isCrossOriginUrl('https://support.example.com'); // true
isCrossOriginUrl('http://example.com/help');     // true
```

### Important Prefix Distinction

A single leading slash indicates a root-relative path, while two leading slashes introduce a protocol-relative URL:

```typescript
isCrossOriginUrl('/assets/logo.svg');    // false
isCrossOriginUrl('//cdn.example.com/a');  // true
```

## Behavioral Boundaries

The function name describes an origin decision, but the implementation does not fully parse or validate URLs. Callers should account for the following boundaries:

- The function does not verify that an absolute URL uses `http` or `https`.
- The function does not compare an absolute URL with the current browser origin.
- The function treats any non-empty value that is not a recognized same-document or root-relative prefix as cross-origin.
- The function does not normalize whitespace, decode characters, or resolve dot segments.
- The function does not follow redirects or determine the final origin after navigation.

These boundaries are intentional. The utility provides a deterministic policy signal for navigation code rather than a complete URL parser or security validator.

## Testing Considerations

Tests for this module should focus on the prefix contract and the SSR-safe behavior:

1. Verify nullish and empty inputs return `false`.
2. Verify fragment and query references return `false`.
3. Verify root-relative paths return `false`.
4. Verify protocol-relative URLs return `true`.
5. Verify absolute HTTP and HTTPS URLs return `true`.
6. Verify the function has no dependency on browser globals.
7. Verify the distinction between `/path` and `//host/path`.

Because the function is pure, table-driven tests are appropriate and do not require a DOM, browser environment, network access, or application state.

## Operational Characteristics

| Characteristic | Behavior |
| --- | --- |
| Purity | No side effects or mutable state. |
| Complexity | Constant time, based on a small number of prefix checks. |
| Memory | Constant additional memory. |
| Runtime dependencies | None. |
| Rendering compatibility | Safe for SSR and client hydration. |
| Return type | Boolean. |

## Maintenance Guidance

When changing this module, preserve the distinction between navigation policy and URL security validation. If the application needs complete URL parsing, allowed-scheme enforcement, or trusted-origin comparison, that behavior should be implemented in a dedicated layer rather than silently expanding this small classifier.

Changes should also preserve deterministic output across server and browser runtimes. Any use of browser globals would reintroduce the hydration-risk that this module was designed to avoid.

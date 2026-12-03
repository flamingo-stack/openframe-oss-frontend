# Utils Walkthrough Deep Link

The Utils Walkthrough Deep Link module provides the shared URL-writing helper for opening the floating walkthrough video widget in theater mode when a page loads. It centralizes the query parameter name and appends the canonical query parameter to either an absolute or relative URL.

The module is intentionally small, but it defines a cross-boundary contract: the walkthrough widget reads the parameter, while host applications and redirecting services write or preserve it.

## Purpose and Scope

The Utils Walkthrough Deep Link module has two responsibilities:

- Define the canonical `walkthrough` query parameter name.
- Add the canonical `walkthrough=1` value to a URL without replacing its existing query string.

The module does not parse the parameter, decide whether the widget should open, render the video, manage dismissal state, or perform navigation. Those behaviors belong to the consumers that read or carry the generated URL.

## Module Boundary

The module is implemented in the shared OpenFrame Frontend Core library and consumed at runtime by applications in this repository. The source file is [`walkthrough-deep-link.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/walkthrough-deep-link.ts).

The repository consumes the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library at the pinned package URL recorded in the repository ecosystem metadata. The module itself does not publish an additional artifact or service.

## Architecture Overview

`withWalkthroughOpenParam` sits between URL-producing hosts and the floating walkthrough widget. Hosts use the helper when they mint invitation links or carry the parameter through an authentication-wall redirect. The widget uses the corresponding parameter name when it checks the incoming location.

```mermaid
flowchart LR
    Host["URL-Minting Host"] -->|"withWalkthroughOpenParam"| Link["Deep-Link URL"]
    Redirect["Auth-Wall Proxy"] -->|"Carries walkthrough parameter"| Link
    Link --> Widget["Floating Walkthrough Video"]
    Widget --> Theater["Theater Full-Screen, Paused"]
```

### Components

| Component | Role |
| --- | --- |
| `WALKTHROUGH_OPEN_QUERY_PARAM` | Canonical query parameter name, `walkthrough`. |
| `withWalkthroughOpenParam` | Appends `walkthrough=1` to an absolute or relative URL. |
| Floating walkthrough widget | Reads the parameter on page load and opens its theater view paused. |
| URL-minting hosts | Create invitation or other deep-link URLs using the helper. |
| Authentication-wall proxy | Preserves the parameter while a URL passes through an authentication redirect. |

## Query Parameter Contract

The canonical query parameter is:

```text
walkthrough
```

The canonical URL value written by the helper is:

```text
walkthrough=1
```

The read-side contract is presence-based: the widget treats any value associated with the `walkthrough` parameter as sufficient when deciding whether the deep link is present. The value `1` is therefore a canonical writing convention, not a requirement imposed by the helper's implementation.

## API Reference

### `WALKTHROUGH_OPEN_QUERY_PARAM`

A public constant containing the string `walkthrough`. Consumers that need to read or preserve the parameter can use the shared constant rather than duplicating the query parameter name.

### `withWalkthroughOpenParam`

```typescript
function withWalkthroughOpenParam(url: string): string
```

The function accepts a URL string and returns a new string with the canonical deep-link parameter appended.

#### Behavior

- If the URL already contains `?`, the helper appends `&walkthrough=1`.
- If the URL does not contain `?`, the helper appends `?walkthrough=1`.
- Existing URL text is preserved.
- The helper accepts both absolute and relative URLs.
- The helper does not parse, normalize, encode, validate, or deduplicate query parameters.

#### Examples

```typescript
withWalkthroughOpenParam('/devices')
// '/devices?walkthrough=1'

withWalkthroughOpenParam('https://example.test/onboarding')
// 'https://example.test/onboarding?walkthrough=1'

withWalkthroughOpenParam('/tickets?status=open')
// '/tickets?status=open&walkthrough=1'
```

The examples use a placeholder host only to demonstrate the absolute-URL shape. The helper's behavior is the same for application-specific hosts.

## URL Transformation Flow

The implementation uses a single delimiter check. It does not construct a `URL` object, so it works for relative paths as well as absolute URLs.

```mermaid
flowchart TD
    Start["Receive URL string"] --> HasQuery{"URL contains question mark?"}
    HasQuery -->|"No"| AddQuestion["Append ?walkthrough=1"]
    HasQuery -->|"Yes"| AddAmpersand["Append &walkthrough=1"]
    AddQuestion --> ReturnUrl["Return transformed URL"]
    AddAmpersand --> ReturnUrl
```

Conceptually, the operation is:

```text
result = url + (url contains "?" ? "&" : "?") + "walkthrough=1"
```

## Runtime Interaction

The deep link is consumed by the floating walkthrough widget, whose default deep-link parameter is this module's canonical parameter. When the resulting page loads, the widget opens its theater full-screen state in a paused condition.

The helper does not open the widget directly. It only transports intent through the URL. This separation allows the same contract to work across email links, application routes, and authentication redirects.

```mermaid
sequenceDiagram
    participant Host as URL-Minting Host
    participant BrowserUrl as Browser URL
    participant Proxy as Auth-Wall Proxy
    participant Widget as Floating Walkthrough Video
    Host->>Host: Call withWalkthroughOpenParam(url)
    Host->>BrowserUrl: Navigate to URL with walkthrough=1
    BrowserUrl->>Proxy: Optional authentication redirect
    Proxy->>BrowserUrl: Preserve walkthrough parameter
    BrowserUrl->>Widget: Page loads with walkthrough parameter
    Widget->>Widget: Detect parameter presence
    Widget->>Widget: Open theater view paused
```

The authentication redirect is optional. If no authentication wall is involved, the browser can proceed directly from the host-generated URL to the page and widget.

## Dependency Relationships

The module has no application, network, storage, or framework dependencies. Its only local dependency relationship is conceptual: it shares the walkthrough widget's naming layer with dismissal-related storage utilities, while the widget itself consumes the parameter contract.

```mermaid
flowchart TD
    Core["OpenFrame Frontend Core"] --> Utility["Utils Walkthrough Deep Link"]
    Utility --> Constant["walkthrough Parameter"]
    Utility --> Helper["withWalkthroughOpenParam"]
    Constant --> Consumer["Floating Walkthrough Video Reader"]
    Helper --> Host["URL-Minting Hosts"]
    Helper --> Redirect["Redirect-Carrying Hosts"]
```

The utility is pure and synchronous. It has no observable side effects and does not access browser globals, storage, or remote services.

## Data Flow

The only data flowing through the helper is the URL string and the resulting URL string.

```mermaid
flowchart LR
    Input["Absolute or Relative URL"] --> Delimiter["Select ? or &"]
    Delimiter --> Param["Append walkthrough=1"]
    Param --> Output["Deep-Link URL"]
    Output --> Page["Target Page"]
    Page --> Read["Widget Reads Parameter Presence"]
```

No URL state is discarded by the helper. Existing path, fragment, query text, and other characters are retained as part of the original string. Because the implementation is string-based, callers are responsible for supplying a URL in the intended form and for avoiding duplicate application when that matters to their flow.

## Process Flows

### Creating A Deep Link

1. A host identifies the destination page for the walkthrough experience.
2. The host passes the destination URL to `withWalkthroughOpenParam`.
3. The helper chooses `?` or `&` based on whether the input contains a question mark.
4. The helper appends the canonical `walkthrough=1` parameter.
5. The host distributes or navigates to the returned URL.

### Loading A Deep Link

1. The browser loads the target page.
2. The floating walkthrough widget checks its configured deep-link parameter.
3. Presence of the parameter signals the widget to open.
4. The widget opens theater full-screen mode in a paused state.

### Preserving A Deep Link Through Authentication

1. A user follows a deep-link URL.
2. An authentication-wall proxy may temporarily redirect the user.
3. The proxy carries the `walkthrough` parameter to the eventual destination.
4. The destination page loads with the deep-link intent intact.
5. The widget handles the parameter as it would for a direct visit.

## Correctness Characteristics

The implementation has predictable delimiter behavior:

| Input Shape | Appended Text | Result Shape |
| --- | --- | --- |
| Path without a query string | `?walkthrough=1` | `/path?walkthrough=1` |
| URL with an existing query string | `&walkthrough=1` | `/path?key=value&walkthrough=1` |
| Absolute URL without a query string | `?walkthrough=1` | `https://host/path?walkthrough=1` |

The helper is deliberately minimal. It should be understood as a URL-string appender rather than a general-purpose query-string builder.

## Operational Considerations

### Duplicate Parameters

The helper always appends the parameter. It does not check whether `walkthrough` is already present. Callers that may process a URL more than once should decide whether to guard against duplicate parameters before invoking the helper.

### Fragments

The implementation does not specially handle URL fragments. Callers should consider the ordering of query parameters and fragments when passing URLs that already contain a fragment, because the helper appends text to the original string rather than reparsing and rebuilding the URL.

### Encoding

The helper writes a fixed, already-safe parameter name and value. It does not encode the input URL or any caller-provided query values.

### Read-Side Semantics

The widget's documented read behavior is presence-based. Consumers should not assume that only the literal value `1` is meaningful when reading the parameter, even though `1` is the canonical value generated by this helper.

## Testing Guidance

Tests for this module should focus on the observable string transformation and the shared contract:

- A relative URL without a query string receives `?walkthrough=1`.
- An absolute URL without a query string receives `?walkthrough=1`.
- A URL with an existing query string receives `&walkthrough=1`.
- The original URL content remains unchanged before the appended parameter.
- The exported parameter constant remains `walkthrough`.
- Repeated calls append rather than silently replace an existing parameter.

Integration coverage should additionally verify that a URL generated by the helper is recognized by the floating walkthrough widget and that an authentication-wall redirect preserves the parameter.

## Maintenance Notes

Keep the query parameter name and its canonical writing value centralized in this module. Avoid introducing independent string literals in invitation-link builders, redirect proxies, or widget configuration. Changing the parameter name is a cross-boundary change because it affects both URL producers and the widget's reader.

When changing the helper, preserve support for both absolute and relative URLs unless all callers are migrated together. Also retain the distinction between the canonical write value and the documented presence-based read behavior.

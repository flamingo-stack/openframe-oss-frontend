# Walkthrough Deep Link

The Walkthrough Deep Link module centralizes the URL query parameter used to open the floating walkthrough widget in its theater-style, full-screen presentation when a page loads. It provides one canonical URL-minting helper and one shared parameter name so the widget, invitation links, redirecting hosts, and authentication proxies agree on the same deep-link contract.

The implementation is intentionally small and has no runtime dependency on routing, browser APIs, storage, or network services. It belongs to the shared `@flamingo-stack/openframe-frontend-core` library and is consumed by applications in this repository through that library.

## Source And Ownership

The implementation is defined in the OpenFrame OSS Library rather than directly in the frontend application:

- [walkthrough-deep-link.ts source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/walkthrough-deep-link.ts)
- Exported helper: `withWalkthroughOpenParam`
- Exported contract constant: `WALKTHROUGH_OPEN_QUERY_PARAM`
- Consuming artifact: `@flamingo-stack/openframe-frontend-core`

The module tree identifies this module as a utility under `openframe-frontend-core-utils`. The adjacent walkthrough dismissal behavior is separate: dismissal state determines whether a walkthrough is shown again, while this module only describes an explicit request to open the walkthrough from a URL.

## Purpose And Responsibilities

The Walkthrough Deep Link module has three responsibilities:

1. Define the shared query parameter name, `walkthrough`.
2. Define the canonical value written by URL minters, `1`.
3. Append the parameter to an existing absolute or relative URL.

The module does not:

- Parse or validate incoming URLs.
- Decide whether a value is truthy when reading a URL.
- Open the widget itself.
- Persist walkthrough dismissal state.
- Perform navigation or redirects.
- Encode, normalize, or otherwise rewrite the input URL.

This narrow boundary keeps URL generation consistent without coupling the utility to a particular router or host application.

## Public Contract

### Query Parameter

The shared parameter is:

```text
walkthrough
```

The canonical URL produced by the helper uses the presence-style value `1`:

```text
?walkthrough=1
```

The source comment specifies an important asymmetry: on the read side, the widget treats the parameter as presence-based, so any value counts. The helper nevertheless always writes `1` to provide a stable canonical form for links created by the application.

### Helper Signature

```typescript
export function withWalkthroughOpenParam(url: string): string
```

The function accepts a URL string and returns that URL with the walkthrough query parameter appended. It supports both relative and absolute URL strings because it performs string composition rather than constructing a platform-specific URL object.

## Architecture Overview

The module sits between URL producers and the walkthrough widget. URL producers can be application code, invitation-email builders, or redirect proxies. The widget owns interpretation of the parameter and the resulting theater-open behavior.

```mermaid
flowchart LR
    UrlProducer["URL Producer"] -->|"calls helper"| DeepLink["Walkthrough Deep Link"]
    DeepLink -->|"appends walkthrough=1"| Link["Deep-Link URL"]
    Link -->|"page load or redirect"| Host["Host Application"]
    Host -->|"reads walkthrough presence"| Widget["Floating Walkthrough Widget"]
    Widget -->|"opens paused theater view"| Theater["Walkthrough Theater"]
```

The utility is not the owner of the widget lifecycle. It only creates the signal that the widget consumes after the host application has loaded the target page.

## Component Relationships

The module exposes one constant and one function. The function depends on the constant, which prevents URL producers from duplicating the parameter spelling.

```mermaid
classDiagram
    class WalkthroughDeepLink {
        +string WALKTHROUGH_OPEN_QUERY_PARAM
        +withWalkthroughOpenParam(url: string) string
    }
    class UrlProducer {
        +createInvitationUrl() string
        +carryParamAcrossRedirect() string
    }
    class FloatingWalkthroughVideo {
        +readDeepLinkParam() boolean
        +openTheaterPaused() void
    }
    UrlProducer --> WalkthroughDeepLink : uses
    WalkthroughDeepLink --> FloatingWalkthroughVideo : defines shared parameter
```

The widget is described by the source comment as the default consumer of the parameter. Host code can also carry the parameter through redirects without needing to know the widget's internal implementation.

## URL Construction Flow

The helper chooses the query separator solely by checking whether the input contains a question mark:

- If the input contains no `?`, it appends `?walkthrough=1`.
- If the input contains `?`, it appends `&walkthrough=1`.

```mermaid
flowchart TD
    Start["Input URL"] --> HasQuestion{{"URL contains question mark?"}}
    HasQuestion -->|"No"| AddQuestion["Append ?walkthrough=1"]
    HasQuestion -->|"Yes"| AddAmpersand["Append &walkthrough=1"]
    AddQuestion --> Result["Return resulting URL"]
    AddAmpersand --> Result
```

The implementation is equivalent to the following logic:

```typescript
const separator = url.includes('?') ? '&' : '?'
return `${url}${separator}walkthrough=1`
```

The actual source uses the exported constant for the parameter name, so the contract remains centralized even though the separator is calculated inline.

## Request Lifecycle

A typical deep-link request passes through URL minting, optional redirect handling, host loading, and widget initialization.

```mermaid
sequenceDiagram
    participant Producer as URL Producer
    participant Helper as Deep-Link Helper
    participant Redirect as Redirect Host
    participant App as Host Application
    participant Widget as Walkthrough Widget
    Producer->>Helper: Provide absolute or relative URL
    Helper-->>Producer: Return URL with walkthrough=1
    Producer->>Redirect: Send or navigate to deep-link URL
    Redirect-->>App: Preserve walkthrough query parameter
    App->>Widget: Initialize with URL query available
    Widget->>Widget: Detect walkthrough parameter presence
    Widget-->>App: Open theater view in paused state
```

The redirect step is optional. When no redirect or authentication wall is involved, the producer can navigate directly to the returned URL.

## Behavior By Input Shape

The helper preserves the input text and appends the parameter. Examples below describe the exact string-construction behavior:

| Input | Output |
| --- | --- |
| `/setup` | `/setup?walkthrough=1` |
| `/setup?step=welcome` | `/setup?step=welcome&walkthrough=1` |
| `https://example.test/start` | `https://example.test/start?walkthrough=1` |
| `https://example.test/start?source=email` | `https://example.test/start?source=email&walkthrough=1` |

These examples are about the helper's string behavior. The helper does not verify that the resulting URL is routable or that the supplied URL uses an allowed origin.

## Read-Side Semantics

The canonical value is `1`, but consumers should treat the parameter as a presence signal according to the source contract. A URL such as `?walkthrough=1` is the form minted by this helper, while an incoming URL containing another value can still indicate that the widget should open if the widget's read logic considers the parameter present.

This separation is useful for compatibility:

- URL producers have one predictable value to generate.
- Consumers can accept links produced by older or external hosts that use another non-empty value.
- The utility does not need to know how the widget parses query parameters.

## Integration Guidance

### Minting A Deep Link

Use `withWalkthroughOpenParam` whenever application code creates a URL intended to open the walkthrough on arrival. This avoids duplicating the parameter name or separator logic.

```typescript
import {
  withWalkthroughOpenParam,
} from '@flamingo-stack/openframe-frontend-core'

const invitationUrl = withWalkthroughOpenParam('/invite/start')
```

For an existing URL with query parameters, pass the complete URL to the helper rather than manually concatenating another parameter.

### Carrying The Parameter Through Redirects

A redirecting host, such as an authentication-wall proxy, can preserve the query parameter as part of its normal redirect URL handling. The helper can be used at the point where the final destination is minted, but it does not itself perform redirect preservation.

When implementing a redirect flow, verify that the destination retains `walkthrough=1` before the host application loads. The widget can only act on the parameter if it reaches the page URL.

### Widget Integration

The floating walkthrough widget is the runtime behavior owner. It defaults its deep-link parameter to the shared `walkthrough` name described by this module. The widget should remain responsible for:

- Reading the current page URL.
- Deciding whether the parameter is present.
- Opening the theater presentation.
- Starting in the paused state specified by the walkthrough experience.

Keeping those concerns out of the URL helper makes the helper safe to use in server-side URL creation, email generation, and non-browser redirect code.

## Edge Cases And Limitations

The implementation is deliberately a lightweight string appender. Callers should account for the following behavior:

- **Existing query strings:** An existing `?` causes the helper to use `&`.
- **Existing walkthrough parameters:** The helper does not detect or replace an existing `walkthrough` parameter. Calling it twice appends the parameter twice.
- **Fragments:** The helper does not specially handle a URL fragment. If a URL already contains `#section`, the parameter is appended after the fragment because the function only checks for `?`. Callers that need query parameters before a fragment should normalize the URL before calling the helper.
- **Encoding:** The input is not encoded or decoded. The helper assumes the caller supplies a correctly formed URL string.
- **Validation:** No origin, protocol, route, or value validation is performed.
- **Immutability:** The input string is not modified; the function returns a new string.
- **Environment:** No browser globals are required, so URL generation can run in browser or non-browser code.

These limitations are part of the current contract rather than hidden behavior. A caller requiring URL parsing, deduplication, fragment preservation, or safety checks should perform those operations separately.

## Security And Safety Considerations

The helper does not introduce a destination or redirect policy. It returns the supplied URL with one additional query component. Therefore, callers remain responsible for validating untrusted destinations before using the result in navigation, email, or redirect responses.

The query parameter itself does not carry a secret or authorization token. It is only a presentation request to open the walkthrough widget. Authentication and access control must be handled by the host application and its normal redirect or session mechanisms.

## Testing Considerations

Tests for this module should focus on the stable string contract:

1. A URL without a query string receives `?walkthrough=1`.
2. A URL with a query string receives `&walkthrough=1`.
3. Absolute and relative URLs are both preserved apart from the appended parameter.
4. The exported parameter constant remains `walkthrough`.
5. The helper does not mutate the input value.

Additional tests may document current edge behavior, especially repeated parameters and URLs containing fragments. If the implementation changes to use a URL parser or to deduplicate parameters, those tests should be updated together with the public contract documentation.

## Operational Summary

The Walkthrough Deep Link module is a shared naming and URL-minting layer:

- `WALKTHROUGH_OPEN_QUERY_PARAM` is the single source of truth for the query key.
- `withWalkthroughOpenParam` emits the canonical `walkthrough=1` form.
- URL producers use the helper to create links.
- Redirect hosts must preserve the parameter when carrying the link forward.
- The floating walkthrough widget reads the parameter and opens its paused theater view.
- Walkthrough dismissal persistence remains a separate concern.

Because the module has one small pure helper and no side effects, changes to its output should be treated as a cross-application URL contract change and reviewed with all deep-link producers and consumers in mind.

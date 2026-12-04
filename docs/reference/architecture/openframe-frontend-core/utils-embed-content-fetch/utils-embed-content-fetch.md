# Utils Embed Content Fetch

The Utils Embed Content Fetch module provides the authenticated-fetch boundary for self-fetching content surfaces in the OpenFrame frontend core library. It exports one fetch-compatible function, `contentFetch`, that preserves ordinary browser fetch behavior for public or server-authenticated hosts and delegates to the shared embedded-authentication pipeline when an `EmbedAuthAdapter` has been registered.

The module is intentionally small: authentication registration and request mechanics remain owned by the neighboring embedded-authentication utilities, while content surfaces use one stable fetch function without configuring a second content-specific client.

## Purpose and Scope

`contentFetch` is used by self-fetching content surfaces identified by the source implementation:

- Roadmap lists, votes, and per-task refreshes.
- Delivery content.
- Product releases.
- Onboarding-guide catalog and detail views.
- Legal documents.
- Roadmap and delivery sections injected into release details.

The function does not define endpoints, response schemas, caching, or content-specific business rules. Its responsibility is to select the correct transport path for each request based on whether the host has opted into embedded authentication.

## Module Role in the Frontend Core Library

OpenFrame OSS Frontend consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library. This module runs inside that library and is called by content surfaces that need to fetch their own data.

The transport decision is centralized around the same registered authentication adapter used by embedded chat. This prevents content surfaces from introducing a second authentication registration or diverging from chat authentication behavior.

```mermaid
flowchart LR
    Surface["Self-Fetching Content Surface"] --> ContentFetch["contentFetch"]
    ContentFetch --> AuthCheck["hasEmbedAuthAdapter"]
    AuthCheck -->|"No adapter"| BrowserFetch["Browser fetch"]
    AuthCheck -->|"Adapter registered"| AuthenticatedFetch["embedAuthedFetch"]
    AuthenticatedFetch --> AuthRegistry["Registered EmbedAuthAdapter"]
    BrowserFetch --> ContentService["Content Endpoint"]
    AuthenticatedFetch --> ContentService
```

## Exported API

### `contentFetch`

`contentFetch` is exported with the same type as the platform `fetch` function:

```typescript
export const contentFetch: typeof fetch
```

It accepts the normal fetch input shape and optional request initialization data:

```typescript
contentFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>
```

The implementation uses the following behavior:

| Condition | Transport | Result |
| --- | --- | --- |
| No embedded authentication adapter is registered | Native `fetch(input, init)` | The input and initialization values are passed through unchanged. |
| An embedded authentication adapter is registered | `embedAuthedFetch(url, init)` | The input is normalized to a URL string and sent through the shared authenticated-fetch path. |

The function returns the `Promise<Response>` produced by the selected transport. It does not parse the response or transform errors.

## Request Selection Flow

The adapter check occurs before input normalization. This is important because the unauthenticated branch deliberately passes the original input to native `fetch`, preserving the broader fetch input contract.

```mermaid
flowchart TD
    Start["contentFetch called"] --> AdapterCheck["Check for registered EmbedAuthAdapter"]
    AdapterCheck -->|"No"| Plain["Call fetch with original input and init"]
    AdapterCheck -->|"Yes"| Normalize["Normalize input to URL string"]
    Normalize --> StringInput{{"Input is a string?"}}
    StringInput -->|"Yes"| UseString["Use input"]
    StringInput -->|"No"| UrlInput{{"Input is a URL?"}}
    UrlInput -->|"Yes"| UseHref["Use input.href"]
    UrlInput -->|"No"| UseRequestUrl["Use input.url"]
    UseString --> AuthFetch["Call embedAuthedFetch"]
    UseHref --> AuthFetch
    UseRequestUrl --> AuthFetch
    Plain --> Response["Return fetch promise"]
    AuthFetch --> Response
```

## Input Normalization

When authentication is enabled, `contentFetch` converts the broader fetch input shape into the string URL expected by `embedAuthedFetch`:

1. A string input is used directly.
2. A `URL` instance is converted with its `href` property.
3. Other fetch inputs, such as a `Request`, are converted with their `url` property.

This normalization is defensive. The source comments note that content surfaces normally pass strings, but the adapter-enabled branch still handles `URL` and `Request` inputs rather than assuming every caller uses a string.

```typescript
const url =
  typeof input === 'string'
    ? input
    : input instanceof URL
      ? input.href
      : input.url
```

The `init` object is passed to the selected transport without content-specific modification by `contentFetch` itself.

## Authentication Integration

### Shared Adapter Decision

`hasEmbedAuthAdapter()` reports whether the shared embedded-authentication registry currently contains an adapter. The registry is written through the embedded-authentication adapter utilities, and the content module only reads the resulting state.

This produces two supported host configurations:

- **Embedded-authenticated host:** The host registers an adapter, so content requests use `embedAuthedFetch`. The same bearer or cookie and refresh behavior used by embedded chat can therefore apply to content requests.
- **Public or server-authenticated host:** No adapter is registered, so content requests use the native browser `fetch`. This supports public hubs and hosts whose proxy adds authentication server-side.

No content-specific adapter or second registration point is required.

### Authenticated Transport Responsibilities

The detailed request mechanics belong to `embedAuthedFetch`, not to `contentFetch`. The dependency implementation documents that authenticated requests:

- Enforce a same-origin guard before creating the request promise.
- Normalize request headers before attempting the request.
- Re-derive per-request headers for an initial request and a refresh retry so rotated credentials can be used.
- Preserve a JSON content type when no headers are supplied, which supports JSON POST callers.
- Support caller-provided `Headers`, tuple-array, and record-style header inputs.

For the authoritative implementation, see [`embed-authed-fetch.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/embed-authed-fetch.ts).

```mermaid
sequenceDiagram
    participant Surface as Content Surface
    participant Content as contentFetch
    participant Registry as Auth Adapter Registry
    participant Auth as embedAuthedFetch
    participant Endpoint as Content Endpoint

    Surface->>Content: Request content
    Content->>Registry: Check adapter registration
    alt No adapter
        Content->>Endpoint: Native fetch(input, init)
        Endpoint-->>Content: Response
    else Adapter registered
        Content->>Auth: Fetch normalized URL and init
        Auth->>Endpoint: Authenticated request
        Endpoint-->>Auth: Response or auth failure
        Auth-->>Content: Authenticated response
    end
    Content-->>Surface: Promise<Response>
```

## Data Flow and Response Boundaries

`contentFetch` is a transport boundary rather than a data-model boundary. The request and response flow is:

1. A content surface supplies a fetch input and optional `RequestInit`.
2. `contentFetch` checks the shared adapter state.
3. The request is sent through native `fetch` or `embedAuthedFetch`.
4. The returned response promise is passed back to the caller.
5. The caller remains responsible for checking status, parsing JSON or other content, and mapping the payload into its own model.

```mermaid
flowchart TD
    Caller["Content Surface Caller"] --> Input["Fetch Input and RequestInit"]
    Input --> Decision["Authentication Routing"]
    Decision --> Native["Native Fetch Path"]
    Decision --> Embedded["Embedded Auth Fetch Path"]
    Native --> RawResponse["Promise<Response>"]
    Embedded --> RawResponse
    RawResponse --> Parse["Caller Parses and Interprets Response"]
    Parse --> View["Content Surface View State"]
```

Because the module returns the transport promise directly, it does not add a loading state, retry policy, response cache, schema validator, or fallback payload. Those concerns must remain in the calling content surface or in the selected fetch implementation.

## Behavioral Guarantees

### Public-Mode Pass-Through

When no adapter is registered, the implementation returns `fetch(input, init)` directly. The original input object is not coerced, and the initialization object is not rewritten by this module.

This makes the no-adapter path suitable for public content and for embedding arrangements where a proxy injects authentication outside the browser.

### Embedded-Mode Reuse

When an adapter is registered, content requests reuse the shared authenticated transport. Hosts configure embedded authentication once, and self-fetching content inherits that choice instead of requiring a content-specific setup step.

### Fetch-Compatible Return Type

The export is typed as `typeof fetch`, allowing it to be passed to APIs or content code that expects a fetch-compatible function. Its response remains a standard `Response` promise.

### Defensive URL Handling

The authenticated path accepts string, `URL`, and request-like input values by deriving a URL string before delegation. This avoids relying on the current callers always passing strings.

## Usage Pattern

A content surface can use the module as its fetch implementation without knowing which host authentication mode is active:

```typescript
const response = await contentFetch('/api/content', {
  method: 'GET',
})

if (!response.ok) {
  throw new Error(`Content request failed: ${response.status}`)
}

const payload = await response.json()
```

For a JSON write, the same function can be used with a request body. Header defaults and authenticated credential handling are supplied by the delegated transport when an adapter is registered.

```typescript
const response = await contentFetch('/api/roadmap/vote', {
  method: 'POST',
  body: JSON.stringify({ taskId }),
})
```

The examples show caller responsibilities only. The exact routes and payloads belong to the consuming content surface and are not defined by this utility.

## Error and Security Considerations

- **Cross-origin requests in authenticated mode:** The delegated authenticated transport applies a same-origin guard before creating a request promise. Callers should use same-origin content URLs when an embedded adapter is active.
- **Authentication failures:** Refresh and retry behavior is owned by `embedAuthedFetch`. `contentFetch` does not catch, translate, or suppress those errors.
- **HTTP failures:** A non-success HTTP response is still returned as a `Response`; callers must inspect `response.ok` or `response.status`.
- **Parsing failures:** JSON and other response parsing errors occur in the caller because this utility does not parse bodies.
- **Credential isolation:** The utility does not manually add bearer or cookie values. Credential application remains centralized in the registered adapter and authenticated-fetch implementation.
- **Public mode:** When no adapter exists, the native fetch path is intentionally unchanged. A host that needs server-side authentication must provide it through its proxy or endpoint arrangement.

## Operational Scenarios

| Host scenario | Adapter state | Expected behavior |
| --- | --- | --- |
| Public content hub | Not registered | Requests use native `fetch` with the original input. |
| Embedded OpenFrame application with shared auth | Registered | Requests use `embedAuthedFetch` and the shared embedded-authentication behavior. |
| Example embed with proxy-side auth injection | Not registered in the browser | Requests use native `fetch`; the proxy is responsible for authentication. |
| Adapter registered after a surface is initialized | Checked at call time | Subsequent calls observe the current registration state. |

The last row follows from the implementation calling `hasEmbedAuthAdapter()` inside `contentFetch` for each invocation rather than capturing the result once at module initialization.

## Testing Guidance

Tests for this module should focus on the routing contract rather than duplicating the authenticated transport implementation:

1. Mock or spy on native `fetch` and verify that it receives the original input and `init` when no adapter is registered.
2. Enable the adapter state and verify that string inputs are delegated as strings.
3. Verify that `URL` inputs use `href` in the authenticated branch.
4. Verify that request-like inputs use their `url` property in the authenticated branch.
5. Verify that the same `init` object is passed to the delegated transport.
6. Keep same-origin, header, refresh, and retry tests with `embedAuthedFetch`, where those behaviors are implemented.

## Maintenance Notes

`contentFetch` should remain a thin routing layer. Changes to authentication headers, credential refresh, same-origin enforcement, or proxy behavior belong in the shared embedded-authentication utilities. Changes to content endpoints, response parsing, or content-specific retries belong in the consuming surfaces.

When adding a new self-fetching content surface, use `contentFetch` if it should follow the host's shared embedded-authentication mode. Do not add a second content authentication registration unless the platform authentication architecture explicitly changes.

## Source Reference

The exported implementation is defined in the OpenFrame OSS Library:

- [`embed-content-fetch.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/embed-content-fetch.ts)
- [`embed-authed-fetch.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/embed-authed-fetch.ts)

The consuming application receives this functionality through the pinned `@flamingo-stack/openframe-frontend-core` dependency documented in the repository ecosystem metadata.

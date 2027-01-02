# Embed Content Fetch

The Embed Content Fetch module provides the shared `contentFetch` function used by self-fetching content surfaces in the OpenFrame frontend core library. It preserves normal browser `fetch` behavior for public or server-authenticated hosts and automatically adopts the host's registered embedded-authentication flow when an `EmbedAuthAdapter` is available.

The implementation belongs to the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/embed-content-fetch.ts), which is consumed by this repository through `@flamingo-stack/openframe-frontend-core`.

## Purpose

Embedded OpenFrame surfaces can run in more than one authentication environment:

- A public hub can issue ordinary unauthenticated requests.
- An embedding example can use a proxy that adds authentication on the server side.
- An authenticated host can register one shared adapter, commonly for embedded chat, and expect content requests to use the same bearer, cookie, and refresh behavior.

`contentFetch` makes those environments transparent to content features. Callers use one fetch-compatible function rather than selecting a content-specific authenticated client.

## Scope And Consumers

The library documentation identifies `contentFetch` as the fetch implementation for self-fetching content surfaces, including:

- Roadmap lists, votes, per-task refreshes, and injected roadmap sections.
- Delivery lists and injected delivery sections.
- Product releases and release-detail sections.
- Onboarding catalogs and detail pages.
- Legal documents.
- Record search and related self-fetching hooks.
- Contact submission, meeting booking, form rescue, and generic self-fetching behavior.

The code graph records callers in the OpenFrame OSS Library, including `useSelfFetch`, roadmap components and hooks, delivery lists, legal-document hooks, release-detail pages, record search, and meeting-scheduler and form hooks. The graph snapshot has partial organization coverage, so the absence of additional consumers does not prove that no other application uses the exported function.

## Architecture Overview

`contentFetch` is an adapter-selection boundary. It does not implement token storage, token refresh, proxy credentials, or same-origin policy itself. Instead, it checks the shared embedded-authentication registry and delegates authenticated work to `embedAuthedFetch` when the registry contains an adapter.

```mermaid
flowchart LR
    Caller["Self Fetching Content Surface"] --> ContentFetch["contentFetch"]
    ContentFetch --> AuthCheck["hasEmbedAuthAdapter"]
    AuthCheck -->|"No adapter"| BrowserFetch["Browser fetch"]
    AuthCheck -->|"Adapter registered"| AuthenticatedFetch["embedAuthedFetch"]
    AuthenticatedFetch --> Registry["Registered EmbedAuthAdapter"]
    AuthenticatedFetch --> Refresh["Bearer or Cookie Refresh Flow"]
    BrowserFetch --> PublicEndpoint["Content Endpoint"]
    Refresh --> PublicEndpoint
```

The module is intentionally small because authentication policy is centralized in the neighboring `embed-authed-fetch` and `embed-auth-adapter-registry` utilities from the same library.

## Core API

### `contentFetch`

`contentFetch` is exported with the same type as the platform `fetch` function:

```typescript
export const contentFetch: typeof fetch = (input, init) => {
  if (!hasEmbedAuthAdapter()) return fetch(input, init)

  const url = typeof input === 'string'
    ? input
    : input instanceof URL
      ? input.href
      : input.url

  return embedAuthedFetch(url, init)
}
```

#### Inputs

The function accepts the normal `fetch` input shape:

- A string URL.
- A `URL` instance.
- A `Request` instance.
- An optional `RequestInit` value containing method, headers, body, credentials, signal, and other fetch options.

The implementation passes `init` unchanged to the selected path. When authenticated delegation is required, it extracts a URL string because `embedAuthedFetch` accepts a string URL.

#### Output

The return value is the `Promise<Response>` produced by either the browser's `fetch` implementation or `embedAuthedFetch`. The response parsing, status handling, and content-specific interpretation remain the responsibility of the caller.

## Request Routing Behavior

The routing decision is made synchronously before the request is issued.

```mermaid
flowchart TD
    Start["Receive fetch input and init"] --> HasAdapter{{"Is an EmbedAuthAdapter registered?"}}
    HasAdapter -->|"No"| Plain["Call fetch with original input and init"]
    HasAdapter -->|"Yes"| Normalize["Convert string, URL, or Request to URL string"]
    Normalize --> Delegate["Call embedAuthedFetch with URL and init"]
    Plain --> Response["Return Promise<Response>"]
    Delegate --> Response
```

### No Adapter Registered

When `hasEmbedAuthAdapter()` returns `false`, the function executes:

```typescript
fetch(input, init)
```

This path deliberately preserves the original input object and request options. It is byte-for-byte equivalent to the caller invoking the platform fetch directly, which supports public content hubs and hosts whose reverse proxy supplies authentication outside the browser.

### Adapter Registered

When an adapter is present, `contentFetch` converts the input to a string URL and calls:

```typescript
embedAuthedFetch(url, init)
```

The delegated utility is responsible for the authenticated request lifecycle. Based on the shared utility contract, that includes same-origin protection, applying the current authentication material, and retrying after a refreshable unauthorized response. Because the delegated function rebuilds request headers for each attempt, a refreshed bearer can be used on a retry.

## Input Normalization

The normalization logic is deliberately defensive:

| Input | URL passed to `embedAuthedFetch` |
| --- | --- |
| String | The string itself |
| `URL` instance | `input.href` |
| `Request` instance | `input.url` |

Only the URL is extracted for the authenticated path. The supplied `RequestInit` object is still passed to `embedAuthedFetch`, so method, body, headers, abort signal, and other caller options remain available to the authenticated implementation.

This also means callers should use the `init` argument for options that must be applied consistently by the authenticated path. A `Request` object's other properties are not independently copied by `contentFetch` after its URL is extracted.

## Authentication Relationship

The module reuses the single embedded-authentication registration used by the rest of the frontend core library. Hosts do not configure a second content-specific adapter.

```mermaid
sequenceDiagram
    participant Host as "Embedding Host"
    participant Registry as "Auth Adapter Registry"
    participant Content as "contentFetch"
    participant AuthFetch as "embedAuthedFetch"
    participant Endpoint as "Content Endpoint"

    Host->>Registry: Register shared EmbedAuthAdapter
    Content->>Registry: Check adapter availability
    Registry-->>Content: Adapter present
    Content->>AuthFetch: Forward URL and RequestInit
    AuthFetch->>Endpoint: Send authenticated request
    Endpoint-->>AuthFetch: Return response
    AuthFetch-->>Content: Return Promise<Response>
```

The registry is global-runtime state. Its `readRegisteredAdapter` helper returns the registered adapter or `null`, and its subscription helper allows consumers that need reactive behavior to observe registration changes. `contentFetch` itself only needs the boolean availability check exposed by `hasEmbedAuthAdapter`.

## Security Properties

### Same Authentication Knob

Using the existing adapter prevents content surfaces and embedded chat from drifting into separate authentication implementations. A host registers credentials and refresh behavior once, and content requests inherit that policy.

### Same-Origin Enforcement On Authenticated Requests

The authenticated delegate performs a synchronous same-origin assertion before creating its request promise. This prevents bearer material from being sent to a cross-origin URL through the authenticated path.

The unauthenticated path intentionally remains ordinary `fetch`. Hosts that need authentication or origin restrictions for public requests must enforce those policies at the endpoint, proxy, or caller boundary.

### Fresh Credentials After Refresh

The authenticated utility applies request headers for every attempt rather than only once. If a refresh rotates a bearer, the retry can use the updated credential.

### No Credential Logic In This Module

`contentFetch` does not read tokens, manipulate cookies, persist proxy credentials, or interpret `401` responses. Keeping those concerns outside this adapter-selection function reduces the chance that individual content surfaces implement inconsistent security behavior.

## Request Lifecycle

```mermaid
flowchart TD
    Request["Content request"] --> Select["Select plain or authenticated path"]
    Select -->|"Plain"| Fetch["Platform fetch"]
    Select -->|"Authenticated"| Guard["Assert same origin"]
    Guard --> Headers["Build request headers and auth material"]
    Headers --> Send["Send request"]
    Send --> Status{{"Refreshable unauthorized response?"}}
    Status -->|"No"| Return["Return response"]
    Status -->|"Yes"| Refresh["Refresh embedded credentials"]
    Refresh --> Headers
```

The first and last stages in this diagram are the responsibility of `contentFetch`; the authenticated stages are implemented by the shared `embedAuthedFetch` utility.

## Integration Guidance

### For Public Content Hosts

Use `contentFetch` exactly as the content feature's fetch function. Do not register an embedded-auth adapter when public requests should remain unchanged.

### For Authenticated Embedded Hosts

Register the host's `EmbedAuthAdapter` through the shared embedded-authentication integration, typically alongside embedded chat setup. Once registered, use `contentFetch` for content GET and POST requests. No content-specific registration is required.

### For Proxy-Authenticated Hosts

If a proxy injects authentication server-side, leave the adapter unregistered so the request follows the plain-fetch path. The proxy remains responsible for authentication and any associated policy.

### For Callers

Prefer `contentFetch` over direct `fetch` for self-fetching content surfaces that must work in both public and authenticated embedding contexts. Supply request-specific options through `RequestInit`, and let the selected implementation handle authentication details.

## Failure And Edge Cases

- **No adapter:** The request follows the browser's normal `fetch` behavior, including its normal network and CORS failures.
- **Adapter present with a cross-origin URL:** The authenticated delegate rejects the request through its same-origin guard before sending credentials.
- **`URL` input:** The URL is converted to its `href` string for authenticated delegation.
- **`Request` input:** The request URL is extracted, while the provided `init` value is passed to the authenticated delegate.
- **Request failure:** `contentFetch` does not catch, transform, or log errors. Rejection behavior comes from the selected fetch implementation.
- **Response errors:** `contentFetch` does not convert HTTP error statuses into exceptions. Callers or `embedAuthedFetch` handle status-specific behavior as appropriate.

## Testing Considerations

A focused test suite for this module should verify the adapter boundary rather than duplicate the authentication implementation:

1. With no registered adapter, `fetch` receives the original string, `URL`, or `Request` input and the same `RequestInit` value.
2. With an adapter registered, `embedAuthedFetch` receives the expected URL string and the same initialization options.
3. A `URL` input uses `href`.
4. A `Request` input uses `url`.
5. The function does not add authentication headers on the plain-fetch path.
6. Authentication refresh, retry, same-origin rejection, and credential rotation remain covered by the `embedAuthedFetch` tests.

The available code-graph snapshot identifies no test files directly referencing `contentFetch`; this is not evidence that no tests exist because the graph coverage is partial and the implementation is supplied by the OpenFrame OSS Library.

## Maintenance Notes

- Keep `contentFetch` as a routing adapter, not a second authentication implementation.
- Preserve the no-adapter path as a direct `fetch(input, init)` call so public and proxy-authenticated deployments do not change behavior.
- If the authenticated utility changes its accepted input contract, update the URL normalization here and retain support for string, `URL`, and `Request` inputs.
- Keep the shared adapter registration as the single host integration point.
- When changing this module, review the callers in the OpenFrame OSS Library, especially self-fetching content hooks and content components, because they depend on the fetch-compatible type and response behavior.

## Source Reference

- [Embed Content Fetch source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/embed-content-fetch.ts)
- [OpenFrame OSS Frontend repository](https://github.com/flamingo-stack/openframe-oss-frontend)

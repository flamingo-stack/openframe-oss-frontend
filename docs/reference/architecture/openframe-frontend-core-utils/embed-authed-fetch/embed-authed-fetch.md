# Embed Authed Fetch

The Embed Authed Fetch module is the shared authenticated `fetch` boundary for embedded OpenFrame surfaces. It adds the appropriate proxy or host-owned authentication headers, preserves cookie behavior, prevents accidental credential leaks to untrusted origins, and optionally repairs an expired host token by refreshing and retrying one request.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` library and is consumed at runtime by applications in this repository. Its implementation is available in [`embed-authed-fetch.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/embed-authed-fetch.ts).

## Purpose and Scope

Embed Authed Fetch provides a drop-in replacement for browser `fetch()` where an embedded surface may need an act-as identity or a host-specific access token. Typical callers include:

- Chat requests under `/api/chat/*`.
- Search requests under `/api/search`.
- Attachment upload URL requests under `/api/storage/generate-upload-url`.
- Embedded ticket and chat surfaces that share the attachment boundary.
- Native-shell surfaces whose gateway is necessarily cross-origin from the local page origin.

Routes that do not require embedded bearer-act-as authentication, such as a profile endpoint using the normal cookie session, should continue to use ordinary `fetch()`.

The module does not decide whether a user should log in, log out, or be redirected. Those decisions remain with the host application's authentication layer.

## Architecture Overview

The module combines three authentication sources and several safety boundaries:

```mermaid
flowchart TD
    Caller["Embedded Surface"] --> Guard["Same-Origin And Scheme Guard"]
    Guard --> Normalize["Normalize Request Headers"]
    Normalize --> Proxy["Apply Proxy Authentication"]
    Proxy --> Adapter["Apply Host Auth Adapter"]
    Adapter --> Request["Browser Fetch"]
    Request --> ResponseHook["Run Response Hook"]
    ResponseHook --> Status{{"401 On First Attempt?"}}
    Status -->|"No"| Result["Return Response"]
    Status -->|"Yes"| Refresh["Deduplicated Host Refresh"]
    Refresh -->|"Success"| Retry["Recompute Headers And Retry Once"]
    Refresh -->|"Failure"| Result
    Retry --> Result

    Registry["Global Adapter Registry"] --> Adapter
    ProxyStore["Session Storage Proxy Credentials"] --> Proxy
    Origins["Page And Allowlisted Origins"] --> Guard
```

The default path is proxy authentication. A registered `EmbedAuthAdapter` changes the final authentication layer and can also control credentials, refresh behavior, asset routing, and lifecycle notifications.

## Main Responsibilities

### Authentication Header Composition

Each request is built in layers:

1. Caller headers are normalized from `Headers`, tuple arrays, or a header record.
2. If the caller supplied no headers, the wrapper starts with `Content-Type: application/json`. Passing an explicit empty header object opts out of that default.
3. `applyProxyAuth` reads the current embedded proxy credentials and adds the bearer and act-as headers when present.
4. The registered adapter's `getHeaders()` result is applied last. Adapter values therefore override both caller and proxy values.
5. Values returned as `undefined` by an adapter are filtered before the request is sent.

The proxy layer uses the server-compatible headers `Authorization` and `X-Chat-Act-As`. The `X-Chat-*` naming is a wire contract and does not limit the utility to chat.

### Credential Mode Selection

Without an adapter, requests use `credentials: 'same-origin'` unless the caller explicitly supplied another mode. This preserves same-origin session cookies for the default proxy flow.

An adapter may provide its own `credentials` mode. A host that sends cookies to a different origin normally uses `credentials: 'include'`, but the gateway must also permit CORS and the cookies must satisfy the required `SameSite` policy.

### Cross-Origin Defense

In a browser, the wrapper resolves every URL against `window.location.href` and permits only:

- `http:` or `https:` destinations, and
- The current page origin, or
- An exact origin in the adapter's `allowedOrigins` list.

This covers relative, absolute, protocol-relative, and whitespace-prefixed URLs without relying on a regular-expression shortcut. It also blocks schemes such as `javascript:`, `data:`, and `blob:` from the fetch boundary.

Production builds reject unallowlisted cross-origin requests. Non-production builds log a warning and allow them as a development escape hatch. Native shells can explicitly list their gateway origin through `allowedOrigins`; this is the narrow exception for pages served from pseudo-origins such as `capacitor://localhost` or `tauri://localhost`.

On the server, the guard is skipped because browser session storage is unavailable and there is no client-side bearer to leak.

## The Host Authentication Adapter

The adapter is module-level state stored through the shared embed-auth adapter registry. A host normally registers one adapter when its embedded provider mounts and clears it when the provider unmounts.

```typescript
import { setEmbedAuthAdapter } from '@flamingo-stack/openframe-frontend-core/utils/embed-authed-fetch';

setEmbedAuthAdapter({
  getHeaders: () => ({
    Authorization: accessToken ? `Bearer ${accessToken}` : undefined,
  }),
  credentials: 'include',
  refresh: refreshAccessToken,
});
```

The example illustrates the contract; the host must supply its own token source and refresh implementation.

### Adapter Fields

| Field | Role |
| --- | --- |
| `getHeaders` | Returns request headers for the current token state. It runs for every attempt, including a retry. |
| `credentials` | Overrides the caller's credential mode. The default adapter behavior is the caller's mode or `'same-origin'`. |
| `refresh` | Handles one 401 self-heal cycle and returns whether a retry should occur. |
| `beforeRequest` | Runs before every network attempt. Throwing or rejecting prevents the request from reaching the network. |
| `onResponse` | Runs for every response before 401 handling. Throwing or rejecting prevents refresh and retry. |
| `allowedOrigins` | Exact HTTP or HTTPS origins permitted by the browser cross-origin guard. |
| `resolveAssetUrl` | Converts host data paths into absolute asset URLs while leaving already-resolved, `data:`, and `blob:` URLs unchanged. |
| `hasCredential` | Side-effect-free indication that header credentials are currently available, used by asset loading classification. |
| `subscribe` | Notifies consumers when the adapter's credential changes. |

Calling `setEmbedAuthAdapter` with a non-null adapter replaces the existing registration. In development, replacing another non-null adapter emits a warning because multiple embedded providers are not a supported arrangement. Calling it with `null` clears the registration.

## Request Processing

The public `embedAuthedFetch(url, init)` function performs a synchronous origin check before it creates its promise. This is intentional: a malformed, non-HTTP, or unapproved cross-origin URL fails immediately, before any asynchronous work can send credentials.

After the guard, the request path is asynchronous:

```mermaid
sequenceDiagram
    participant Surface as "Embedded Surface"
    participant Fetcher as "Embed Authed Fetch"
    participant Store as "Proxy Credential Store"
    participant Adapter as "Host Adapter"
    participant Network as "Gateway"
    Surface->>Fetcher: "embedAuthedFetch(url, init)"
    Fetcher->>Fetcher: "Assert origin and normalize headers"
    Fetcher->>Adapter: "beforeRequest()"
    Fetcher->>Store: "Read current proxy credentials"
    Store-->>Fetcher: "Bearer and act-as values"
    Fetcher->>Adapter: "getHeaders()"
    Adapter-->>Fetcher: "Host headers"
    Fetcher->>Network: "Send merged request"
    Network-->>Fetcher: "Response"
    Fetcher->>Adapter: "onResponse(response)"
    alt "401 and refresh is available"
        Fetcher->>Adapter: "refresh() once per refresh cycle"
        Adapter-->>Fetcher: "true"
        Fetcher->>Adapter: "beforeRequest() again"
        Fetcher->>Adapter: "getHeaders() again"
        Fetcher->>Network: "Retry same request once"
        Network-->>Fetcher: "Retry response"
    else "Other response or refresh failure"
        Fetcher-->>Surface: "Return original response"
    end
```

### Header Precedence

The effective precedence is:

```text
adapter headers > proxy-auth headers > caller headers
```

The caller's normalized headers are copied for every attempt, so a refresh cannot mutate the caller's `RequestInit`. Proxy credentials and adapter headers are recomputed on each attempt, allowing a newly rotated credential to reach the retry.

### Refresh and Retry

A registered adapter with `refresh` receives a 401 only on the first attempt. If refresh resolves to `true`, the wrapper sends the same URL and request initialization one more time. It runs `beforeRequest`, reloads proxy credentials, calls `getHeaders`, and applies the current credential values again.

A 401 on the retry is returned as-is. The wrapper does not refresh repeatedly, redirect, or log the user out. The response is marked internally so `answeredAfterRefresh(response)` can tell sibling logic that it came from the post-refresh attempt.

All concurrent 401 responses share a single promise stored on `globalThis`. This is deliberately global rather than module-local so duplicated library bundles still deduplicate refresh work. The shared slot is cleared after the refresh settles, including rejection and synchronous-throw cases. A failed refresh is treated as `false` and the original 401 is surfaced.

### Host Hooks

`beforeRequest` runs before both the initial request and a retry. It is suitable for host-wide request blocks, such as refusing all traffic after the gateway reports that the client build must be upgraded.

`onResponse` runs for every response, including the response from a retry, and runs before the 401 refresh decision. A hook can inspect a clone of the response body and throw to stop the normal flow. This lets a host handle application-wide statuses without allowing them to be interpreted as authentication failures.

## Asset Authentication

Browser-native asset mechanisms such as an image element, a track element, and CSS background images cannot attach custom authorization headers. The module therefore exposes two helpers for asset-aware consumers:

- `resolveAssetUrl(url)` delegates to the registered adapter when the host stores a backend path that must be mapped to a gateway URL.
- `assetLoadMode(url)` classifies the resolved URL as `native`, `bearer`, or `awaiting-credential`.

The classification is summarized below:

```mermaid
flowchart TD
    Start["Resolved Asset URL"] --> Browser["Running In Browser?"]
    Browser -->|"No"| Native["native"]
    Browser -->|"Yes"| AdapterCheck{{"Adapter Registered?"}}
    AdapterCheck -->|"No"| Native
    AdapterCheck -->|"Yes"| Protocol{ "HTTP Or HTTPS?" }
    Protocol -->|"No"| Native
    Protocol -->|"Yes"| CredentialModel{ "Header Credential Available?" }
    CredentialModel -->|"No Adapter Credential"| Native
    CredentialModel -->|"Credential Present"| Bearer["bearer"]
    CredentialModel -->|"Credential Missing"| PageOrigin{ "Page Origin?" }
    PageOrigin -->|"Yes"| Native
    PageOrigin -->|"No"| Waiting["awaiting-credential"]
```

`native` is appropriate for public or cookie-authenticated page assets, non-HTTP URLs, and assets outside the bearer token's reach. `bearer` means the caller must fetch the asset through Embed Authed Fetch and draw the resulting blob. `awaiting-credential` means a sanctioned gateway asset is known to require a header credential that has not arrived yet; the caller should wait for `subscribeEmbedCredentialSource` rather than trigger a guaranteed unauthorized native load.

## Credential Change Notifications

`subscribeEmbedCredentialChange(listener)` reads the adapter at subscription time and delegates to its `subscribe` callback. If no adapter or subscription callback exists, it returns a no-op unsubscribe function.

`subscribeEmbedCredentialSource(listener)` is more resilient for surfaces that mount before the host provider. It listens for both credential changes from the current adapter and registry changes caused by an adapter being registered, replaced, or cleared. When the adapter changes, it rebinds the credential listener and invokes the surface listener.

The subscription is intentionally lifecycle-oriented: consumers should call the returned unsubscribe function when they unmount.

## Retry Classification

`isRetryableStatus(status)` identifies statuses that generally mean the request may be attempted later rather than that the caller's identity is invalid:

- Any 5xx status.
- 408 Request Timeout.
- 429 Too Many Requests.

This helper does not perform a retry. It provides a shared classification for surrounding reconnect, backoff, or error presentation logic. A 401 is intentionally not included because authentication recovery is handled separately through the adapter's refresh contract.

## Public Component Reference

| Component | Responsibility |
| --- | --- |
| `embedAuthedFetch` | Validates, authenticates, sends, and optionally refreshes and retries a request. |
| `setEmbedAuthAdapter` | Registers or clears the host-owned adapter. |
| `hasEmbedAuthAdapter` | Reports whether a host opted into embedded authentication. |
| `answeredAfterRefresh` | Identifies a response returned by the one-time post-refresh retry. |
| `isRetryableStatus` | Classifies transient server, timeout, and rate-limit statuses. |
| `assetLoadMode` | Determines whether an asset requires native loading, bearer loading, or credential waiting. |
| `resolveAssetUrl` | Applies the host's optional asset URL mapping. |
| `subscribeEmbedCredentialChange` | Subscribes to the currently registered adapter's credential notifications. |
| `subscribeEmbedCredentialSource` | Tracks adapter registration changes as well as credential notifications. |
| `EmbedAuthAdapter` | Defines host authentication, lifecycle, origin, asset, and refresh capabilities. |

## Integration Guidance

### Use The Wrapper For Embedded Protected Calls

Use `embedAuthedFetch` for embedded chat, search, and attachment-related API calls where proxy or host credentials are required. Keep ordinary `fetch` for endpoints whose authentication contract is already satisfied by the page's normal cookie session and does not need act-as headers.

### Register Before Protected Surfaces Mount

Register the adapter before surfaces that need credential subscriptions mount. A subscription created before registration can use `subscribeEmbedCredentialSource` to follow later registration, but a direct `subscribeEmbedCredentialChange` call binds only to the adapter present at subscription time.

### Keep Adapter Functions Fresh And Lightweight

`getHeaders` is called per request and per retry, so it should read the current token rather than capture a stale value. `hasCredential` must be side-effect-free because asset classification may call it repeatedly. `refresh` should be idempotent and should not perform logout or navigation. The wrapper already deduplicates concurrent refreshes.

### Treat Allowlisted Origins As Sensitive

`allowedOrigins` is an explicit credential-send permission. Use exact `URL.origin` values and list only the gateway origins that the host already trusts. Do not use it as a general cross-origin proxy mechanism.

### Preserve Asset Loading Semantics

Pass asset URLs through `resolveAssetUrl` before calling `assetLoadMode`. If the result is `bearer`, retrieve the asset with authenticated fetch and render the returned blob. If the result is `awaiting-credential`, subscribe to credential changes and classify again after a credential becomes available.

## Failure And Security Behavior

| Situation | Behavior |
| --- | --- |
| Malformed URL | Synchronous rejection with a descriptive error. |
| Non-HTTP(S) URL in the browser | Synchronous rejection. |
| Unallowlisted cross-origin URL in production | Synchronous rejection before credentials are applied. |
| Unallowlisted cross-origin URL in development | Warning, then request is allowed as a development-only escape hatch. |
| `beforeRequest` throws | Returned promise rejects and no network request is sent for that attempt. |
| `onResponse` throws | Returned promise rejects; refresh and retry do not run. |
| No proxy credentials | Request proceeds without proxy headers. |
| Adapter header value is `undefined` | Header is omitted. |
| First-attempt 401 with refresh | One deduplicated refresh, followed by one retry when refresh returns `true`. |
| Retry 401 | Returned unchanged; no second refresh cycle is started by this request. |
| Refresh throws or rejects | Treated as unsuccessful; the original 401 is returned. |
| 5xx, 408, or 429 | Returned unchanged; callers may use `isRetryableStatus` for their own retry policy. |

## Runtime Relationships

Embed Authed Fetch is a utility in the shared frontend core rather than a UI component. Its direct runtime relationships are:

```mermaid
flowchart LR
    Surface["Chat Or Ticket Surface"] --> Fetcher["Embed Authed Fetch"]
    Fetcher --> Registry["Embed Auth Adapter Registry"]
    Fetcher --> ProxyStorage["Embed Proxy Auth Storage"]
    Fetcher --> AppOrigins["App Origins"]
    Fetcher --> Browser["Browser Fetch API"]
    Registry --> HostAuth["Host Authentication Layer"]
    ProxyStorage --> ProxyIdentity["Bearer And Act-As Identity"]
    AppOrigins --> OriginPolicy["Page And Allowlisted Origin Policy"]
    Browser --> Gateway["OpenFrame Gateway Or Same-Origin API"]
```

The design keeps authentication policy in the host while centralizing request construction and origin defense in one utility. This prevents individual embedded surfaces from independently implementing header precedence, refresh loops, or cross-origin checks.

## Source And Ownership

The implementation is part of the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core`, consumed by this frontend application. For code-level changes, consult the pinned source implementation in [`embed-authed-fetch.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/embed-authed-fetch.ts) and preserve the adapter registry, proxy-auth storage, and app-origin contracts it relies on.

# Utils Embed Authed Fetch

## Overview

The Utils Embed Authed Fetch module is the shared client-side request boundary for embedded OpenFrame surfaces that need host-controlled authentication. It is implemented by the `@flamingo-stack/openframe-frontend-core` artifact and consumed by this repository's web application.

The module provides a drop-in replacement for browser `fetch()` that can:

- Apply proxy impersonation headers from the embed proxy-auth storage path.
- Apply a host-registered authentication adapter after proxy headers are merged.
- Carry same-origin or explicitly sanctioned cross-origin credentials.
- Refresh an expired host credential once after a `401` response and retry the request.
- Deduplicate concurrent refresh operations across module copies.
- Classify asset URLs as native, bearer-authenticated, or waiting for credentials.
- Prevent malformed, non-HTTP(S), and unauthorized cross-origin requests from sending credentials.

The upstream implementation is in [`embed-authed-fetch.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/embed-authed-fetch.ts).

## Role in the System

This module sits between embedded UI surfaces and browser networking. It is intentionally a plain utility rather than a React hook, which allows chat, ticket, attachment, and future embedded surfaces to share one authentication policy without each surface implementing its own fetch wrapper.

The module works with the adjacent embed authentication concerns as follows:

- The embed proxy-auth storage path supplies the default bearer and act-as headers.
- The embed auth adapter registry provides module-level registration that can be shared across duplicated bundles.
- Application-origin utilities resolve relative and absolute asset URLs and identify the page origin.
- Host runtimes register an `EmbedAuthAdapter` when their authentication model differs from the default proxy flow.

```mermaid
flowchart LR
    Surface["Embedded Surface"] --> Wrapper["Utils Embed Authed Fetch"]
    Wrapper --> Proxy["Embed Proxy Auth Storage"]
    Wrapper --> Adapter["Registered Host Auth Adapter"]
    Wrapper --> Guard["Origin And Scheme Guard"]
    Guard --> Network["Browser Fetch"]
    Adapter --> Refresh["Credential Refresh"]
    Adapter --> Assets["Asset URL Resolution"]
```

## Public API

### `EmbedAuthAdapter`

`EmbedAuthAdapter` is the host integration contract. All fields are optional, so a host can opt into only the behaviors it needs.

| Field | Purpose |
| --- | --- |
| `getHeaders` | Returns current request headers, commonly an `Authorization` bearer token. It is called for every attempt so a refreshed token is used immediately. `undefined` values are removed before the request is sent. |
| `credentials` | Overrides the request credential mode. The default is the caller's value or `same-origin`. Cross-origin cookie authentication generally requires `include`, CORS support, and suitable `SameSite` cookie configuration. |
| `refresh` | Handles one `401` self-healing cycle. A truthy result causes one retry with newly calculated headers. |
| `beforeRequest` | Runs before the initial request and before a refresh retry. Throwing or rejecting prevents the network request. |
| `onResponse` | Runs for every response before refresh handling. Throwing or rejecting prevents refresh and causes the request promise to reject. |
| `allowedOrigins` | Lists exact HTTP(S) origins that may be used for sanctioned native-shell requests. |
| `resolveAssetUrl` | Converts host data URLs into absolute, loadable asset URLs. Data and blob URLs must remain unchanged. |
| `hasCredential` | Side-effect-free indication that header credentials are currently available. It enables accurate asset-load classification without calling a side-effectful header provider merely to classify an asset. |
| `subscribe` | Notifies the host when its credential changes, such as after a background token rotation. |

Adapters are module-level state. Register one with `setEmbedAuthAdapter(adapter)` and clear it with `setEmbedAuthAdapter(null)`, typically when the host provider unmounts. Registering two non-null adapters replaces the previous adapter and emits a development warning.

### `embedAuthedFetch`

```typescript
embedAuthedFetch(url: string, init?: RequestInit): Promise<Response>
```

The function accepts a URL and standard `RequestInit` options. It normalizes `Headers`, tuple arrays, and record-style headers before each attempt. When `init.headers` is omitted, it starts with `Content-Type: application/json`; callers can pass an empty header record when they explicitly do not want that default.

Header precedence is deliberate:

1. Caller headers form the base.
2. Proxy authentication is applied, allowing live proxy values to override stale caller authentication values.
3. Adapter headers are applied last, allowing the host's explicit authentication model to win.

The wrapper defaults to `same-origin` credentials. An adapter can override this behavior for a host whose cookies or gateway are on another origin.

### `setEmbedAuthAdapter` And `hasEmbedAuthAdapter`

`setEmbedAuthAdapter` installs or removes the host adapter. `hasEmbedAuthAdapter` reports whether one is currently registered, allowing sibling utilities such as embedded content fetch logic to choose the authenticated path only when the host has explicitly opted in.

### Credential Subscription Helpers

`subscribeEmbedCredentialChange(listener)` subscribes to changes reported by the currently registered adapter. If no adapter or subscription exists, it returns a no-op unsubscribe function.

`subscribeEmbedCredentialSource(listener)` is the lifecycle-aware variant. It also observes adapter registration, replacement, and removal. This is useful for surfaces that mount before the host registers its adapter: the listener is rebound to the active adapter and invoked when the credential source changes.

### Retry And Response Helpers

`isRetryableStatus(status)` returns `true` for server failures, request timeouts, and rate limits: status codes at or above `500`, `408`, and `429`. This helper describes statuses that may be retried by a caller's broader loading policy; it is separate from the adapter's credential-specific `401` refresh behavior.

`answeredAfterRefresh(response)` identifies a response returned by the one-time post-refresh retry. A `401` on that response represents rejection of the newly refreshed credential and should not trigger another refresh cycle.

## Request Processing Flow

```mermaid
flowchart TD
    Start["Call embedAuthedFetch"] --> SyncGuard["Run Synchronous Origin Guard"]
    SyncGuard --> Normalize["Normalize Caller Headers"]
    Normalize --> Before["Run beforeRequest"]
    Before --> ProxyMerge["Merge Current Proxy Auth"]
    ProxyMerge --> AdapterMerge["Merge Current Adapter Headers"]
    AdapterMerge --> Send["Send Browser Request"]
    Send --> ResponseHook["Run onResponse"]
    ResponseHook --> Status{{"Response Is 401?"}}
    Status -->|"No"| Return["Return Response"]
    Status -->|"Yes"| FirstAttempt{{"Initial Attempt?"}}
    FirstAttempt -->|"No"| Mark["Mark Response As Answered After Refresh"]
    Mark --> Return
    FirstAttempt -->|"Yes"| RefreshAvailable{{"Adapter Provides Refresh?"}}
    RefreshAvailable -->|"No"| Return
    RefreshAvailable -->|"Yes"| Deduplicate["Join Or Start Shared Refresh"]
    Deduplicate --> Refreshed{{"Refresh Succeeded?"}}
    Refreshed -->|"No"| Return
    Refreshed -->|"Yes"| Before
```

Each request attempt recomputes proxy and adapter headers. Therefore, a retry does not reuse the expired bearer from the first attempt. The original URL, request options, and normalized base headers are retained so the retry represents the same request apart from refreshed authentication state.

## Authentication And Refresh Behavior

The default path supports the embed proxy-auth model: proxy credentials are read at request time, merged into the request, and sent with `same-origin` credentials so same-origin cookies remain available.

A host adapter is appropriate when the host owns another authentication model, such as a JWT in browser storage, an OAuth token, or native-shell credentials. Its `getHeaders` function should read the current token on every invocation rather than capturing a stale value at registration time.

When a response is `401` and the adapter provides `refresh`, the wrapper:

1. Starts or joins the single shared refresh promise.
2. Treats synchronous throws and rejected refresh promises as refresh failure.
3. Retries only when refresh resolves to `true`.
4. Re-runs `beforeRequest`, proxy authentication, and adapter header calculation.
5. Marks the retry response so callers can recognize that it came after refresh.

The in-flight refresh promise is stored on `globalThis`, rather than only in the module instance. This preserves refresh deduplication when bundling causes more than one copy of the utility to run. The slot is cleared after settlement, allowing a later genuine expiration to start a new refresh cycle.

A `401` returned by the retry is surfaced unchanged. The wrapper never loops through refresh repeatedly, and logout or redirect decisions remain the responsibility of the host authentication layer.

## Origin And Scheme Protection

The same-origin guard runs synchronously before a promise is created. It resolves every input against the current page URL, including relative, absolute, protocol-relative, and whitespace-prefixed forms. This avoids bypasses caused by treating only visibly relative strings as safe.

The guard permits:

- HTTP(S) URLs whose origin equals the page origin.
- HTTP(S) URLs listed exactly in the adapter's `allowedOrigins`.
- Cross-origin URLs in non-production development builds, with a warning for local development.
- Server-side calls, where browser storage is unavailable and there is no client bearer to leak.

It rejects malformed URLs, non-HTTP(S) schemes such as `javascript:`, `data:`, and `blob:`, and unapproved cross-origin destinations in production. The `allowedOrigins` exception exists primarily for native shells whose page is served from a local pseudo-origin while their trusted gateway is necessarily cross-origin.

## Asset Loading Modes

Browser-native asset requests cannot attach custom authorization headers. `assetLoadMode(url)` tells an asset consumer whether it can assign the URL directly or must fetch the asset through authenticated JavaScript first.

| Mode | Meaning |
| --- | --- |
| `native` | The URL can be assigned directly to an image, track, CSS background, or similar browser-managed loader. This includes cookie-authenticated page-origin assets, public assets outside the bearer scope, non-HTTP(S) URLs, and hosts without an adapter. |
| `bearer` | The asset must be fetched through `embedAuthedFetch`, converted to a blob, and then rendered because the host has a usable header credential. |
| `awaiting-credential` | The URL is on a sanctioned gateway origin, the host declares header authentication, and no credential is available yet. The consumer should wait for `subscribeEmbedCredentialSource` rather than issue a guaranteed unauthorized native load. |

`resolveAssetUrl(url)` delegates URL translation to the adapter when one is registered. This supports hosts where a stored backend path must be mapped to a gateway endpoint. Resolvers should be idempotent, preserve `data:` and `blob:` URLs, return absolute URLs, and leave host-owned static assets unchanged.

```mermaid
flowchart LR
    Asset["Asset URL"] --> Resolve["resolveAssetUrl"]
    Resolve --> Mode["assetLoadMode"]
    Mode --> Native["Native Browser Load"]
    Mode --> Bearer["Authenticated Fetch Then Blob"]
    Mode --> Waiting["Wait For Credential Change"]
    Waiting --> Subscribe["subscribeEmbedCredentialSource"]
    Subscribe --> Mode
```

## Integration Guidance

Use `embedAuthedFetch` for client-side embedded routes that require bearer-act-as identity, including chat, documentation chat, and chat-attachment upload-url flows. Keep ordinary `fetch` for routes that only need their normal cookie-auth behavior and do not require embedded identity.

A host integration should:

1. Register its adapter before authenticated surfaces mount.
2. Return current headers from `getHeaders` on every call.
3. Keep `refresh` idempotent and limited to credential recovery.
4. Use `beforeRequest` for host-wide request blocking, not per-surface status handling.
5. Use `onResponse` for application-wide responses that must bypass auth retry, such as an upgrade-required response.
6. List only exact, trusted HTTP(S) origins in `allowedOrigins`.
7. Subscribe long-lived asset or stream surfaces with `subscribeEmbedCredentialSource` when credentials can rotate asynchronously.
8. Clear the adapter when the owning provider unmounts.

The module does not decide whether a user should be logged out, redirected, shown an upgrade screen, or retried after a transient server failure. Those decisions belong to the host runtime and the surface-specific loading policy.

## Operational Boundaries

- The wrapper is client-oriented and is declared with the client directive. Server-side origin validation is skipped because browser session storage is unavailable there.
- The utility does not itself retry `408`, `429`, or `5xx` responses; `isRetryableStatus` only classifies them for higher-level callers.
- Adapter registration is intentionally singleton-like. Multiple simultaneous host providers are treated as a programming error, with the newest registration taking precedence.
- `onResponse` runs before `401` refresh handling, so a host can claim a response and prevent refresh or retry.
- Adapter credentials override caller credentials, while caller request options remain the basis for the retry.
- Asset classification must happen after `resolveAssetUrl`; otherwise a host may classify the wrong origin.

# Recaptcha

The Recaptcha module provides the browser-side integration with Google reCAPTCHA Enterprise for protected authentication and download-link requests. It obtains a short-lived, single-use action token and exposes it as the `X-Recaptcha-Token` request header.

The module is deliberately best-effort. When reCAPTCHA is unavailable, disabled, blocked, or running in an unsupported shell, the request proceeds without a token. The edge firewall, rather than the application backend, reads the header and decides whether a protected request meets the required score.

## Scope And Responsibilities

The implementation is contained in `apps/web/src/lib/recaptcha.ts` and is responsible for:

- Determining whether the current runtime can use reCAPTCHA.
- Reading the runtime-configured site key.
- Loading the Google Enterprise script once and sharing the load promise.
- Retrying a failed or stalled script load on a later submission.
- Preloading reCAPTCHA on authentication pages.
- Executing a named action for each protected request.
- Returning a fresh token header or an empty header object.
- Ensuring token acquisition cannot hold a form submission indefinitely.

It does not verify tokens, calculate scores, call an application API, or provide a server-side fallback.

## Architecture Overview

```mermaid
flowchart LR
    Form["Protected Form"] --> Enabled["isRecaptchaEnabled()"]
    Form --> Preload["preloadRecaptcha()"]
    Form --> Headers["recaptchaHeaders(action)"]
    Runtime["runtimeEnv.recaptchaSiteKey()"] --> SiteKey["Site Key Resolution"]
    Shell["App Shell Detection"] --> SiteKey
    SiteKey --> Enabled
    SiteKey --> Preload
    SiteKey --> Headers
    Headers --> Loader["Shared Script Loader"]
    Loader --> Google["Google reCAPTCHA Enterprise"]
    Google --> Token["Single-Use Action Token"]
    Token --> Header["X-Recaptcha-Token Header"]
    Header --> Edge["Edge Firewall"]
    Headers --> Empty["Empty Headers on Failure"]
    Empty --> Edge
```

The browser decides only whether to attempt token acquisition and whether to attach the resulting token. The edge firewall owns enforcement for the protected POST requests.

## Runtime Eligibility

The private `siteKey()` helper is the single eligibility gate used by all public functions. It returns no key when any of the following applies:

1. The code is executing without a browser `window`, such as during server-side rendering.
2. The runtime is an application shell, as reported by `isAppShell()`.
3. The runtime configuration does not provide a reCAPTCHA site key.

Consequently, `isRecaptchaEnabled()` reports `true` only when a browser web runtime has a configured key. A self-hosted open-source deployment or local development environment that has no key sends no reCAPTCHA request.

```mermaid
flowchart TD
    Start["Recaptcha Operation"] --> Browser{{"Browser Window Available?"}}
    Browser -->|"No"| Disabled["Disabled"]
    Browser -->|"Yes"| Shell{{"Application Shell?"}}
    Shell -->|"Yes"| Disabled
    Shell -->|"No"| Key{{"Runtime Site Key Present?"}}
    Key -->|"No"| Disabled
    Key -->|"Yes"| Enabled["Web reCAPTCHA Enabled"]
```

The application-shell exclusion is intentional: the shell content security policy does not allow the Google script, and the configured web site key is not valid for shell origins.

## Core Types And Constants

### `RecaptchaEnterprise`

`RecaptchaEnterprise` describes the subset of the Google Enterprise API used by this module:

- `ready(callback)` waits until the Enterprise client can execute.
- `execute(siteKey, { action })` returns a promise for a token.

The module does not expose this type publicly; it uses the interface to type the dynamically loaded browser object.

### `WindowWithRecaptcha`

`WindowWithRecaptcha` models the optional global shape installed by the Google script:

- `grecaptcha` may be absent before loading completes.
- `grecaptcha.enterprise` may be absent if the loaded script is not the expected Enterprise client.

This optional shape allows the loader to reject cleanly instead of dereferencing an unavailable global.

### `RECAPTCHA_TOKEN_HEADER`

The exported constant contains the exact header name used by callers:

```text
X-Recaptcha-Token
```

### `TOKEN_TIMEOUT_MS`

The module uses a ten-second timeout for both script readiness and per-request token acquisition. This bounds the latency introduced by a blocked, offline, or stalled Google request.

## Script Loading And Caching

`loadScript(key)` creates the Google Enterprise script element only on the first load attempt. The resulting promise is stored in the module-level `scriptLoad` variable, allowing preload and submission-time acquisition to share one in-flight operation.

The loading sequence is:

1. Create a script element.
2. Set its source to the Google Enterprise URL with the site key URL-encoded in the `render` query parameter.
3. Mark the script asynchronous.
4. Append it to the document head.
5. On load, read `window.grecaptcha.enterprise`.
6. Wait for `enterprise.ready(...)`.
7. Resolve with the Enterprise client.

A load fails when the script errors, the ten-second loader timer expires, or the expected Enterprise object is missing. Failed loads remove the script element and clear `scriptLoad` if it still refers to that failed attempt. This permits the next protected submission to retry instead of permanently reusing a rejected promise.

```mermaid
stateDiagram-v2
    [*] --> NotLoaded
    NotLoaded --> Loading: loadScript(key)
    Loading --> Ready: script loaded and enterprise ready
    Loading --> Failed: error, missing client, or timeout
    Failed --> NotLoaded: remove script and clear cached promise
    Ready --> Ready: reuse cached promise
    Ready --> Executing: recaptchaHeaders(action)
    Executing --> Ready: token returned
```

The cache is module-local. It is not persisted in storage and does not contain tokens.

## Public API

### `isRecaptchaEnabled(): boolean`

Reports whether this runtime has a usable site key. It does not load the Google script and does not guarantee that the script can be reached or that a later token request will succeed.

Use this function for attribution or UI logic that needs to know whether the build is configured to attempt reCAPTCHA. It should not be used as a security decision, because enforcement occurs at the edge.

### `preloadRecaptcha(): void`

Starts loading the Enterprise script when a site key is available. The function is intended for authentication pages, before the user submits a protected form. Preloading gives the script time to observe the visitor and avoids making the first submission wait for a cold script load.

Failures are intentionally swallowed. Preloading is an optimization, not a prerequisite for submission.

### `recaptchaHeaders(action): Promise<Record<string, string>>`

Requests a fresh token for one of three supported actions:

| Action | Intended Request |
| --- | --- |
| `signup` | Password signup |
| `password_reset` | Password reset |
| `download_link` | Download-link request |

When successful, the result has one property:

```text
X-Recaptcha-Token: <fresh token>
```

When no site key exists, token acquisition fails, or the token is empty, the result is `{}`. The function logs token-acquisition failures with `console.warn`, but it does not reject to the caller.

## Token Acquisition Flow

Each call to `recaptchaHeaders()` resolves the current site key and then races token acquisition against a ten-second timeout. Token acquisition loads or reuses the Enterprise client and calls `execute()` with the supplied action.

A new call is required for every protected request because reCAPTCHA action tokens are single-use and expire after approximately two minutes. The module does not cache, reuse, or persist tokens.

```mermaid
sequenceDiagram
    participant Form as Protected Form
    participant Module as Recaptcha Module
    participant Loader as Shared Script Loader
    participant Google as Google Enterprise
    participant Edge as Edge Firewall
    Form->>Module: recaptchaHeaders(action)
    Module->>Module: Resolve browser, shell, and site key
    alt No site key
        Module-->>Form: Empty headers
    else Site key available
        Module->>Loader: Load or reuse Enterprise client
        Loader->>Google: Load script and wait for ready
        Google-->>Loader: Enterprise client
        Module->>Google: execute(site key, action)
        Google-->>Module: Fresh token
        Module-->>Form: X-Recaptcha-Token header
    end
    Form->>Edge: Protected POST with returned headers
    Edge->>Edge: Read token and apply score policy
```

If Google is unreachable or token acquisition exceeds the timeout, the module returns empty headers and the form can still issue its request. The edge firewall then applies its normal policy to a request without a token.

## Request Enforcement Boundary

The module's documentation comment establishes an important trust boundary:

- The browser attaches the token as `X-Recaptcha-Token`.
- The edge firewall reads that header directly.
- Protected POST requests without a token scoring at least `0.5` are refused by the firewall.
- The application backend does not receive responsibility for verifying the token.

This means callers must pass the returned headers through to the protected request. Calling `recaptchaHeaders()` and then discarding its result disables the browser-side signal for that request. Conversely, callers must not treat the presence of a header as proof that a request will be accepted; the score and enforcement decision remain outside the module.

## Failure And Recovery Behavior

| Condition | Module Behavior | Later Attempt |
| --- | --- | --- |
| Server-side rendering | No site key, no script access, empty headers | A browser invocation can use the module normally |
| Application shell | Disabled because the shell cannot load the Google script | Remains disabled in that shell |
| Missing runtime site key | `isRecaptchaEnabled()` is `false`; no script is loaded | Enabled only when runtime configuration changes |
| Script load error | Warn, remove failed script, clear cached promise, return empty headers | Next submit may retry |
| Script load timeout | Reject after ten seconds, clear failed cache, return empty headers | Next submit may retry |
| Missing `grecaptcha.enterprise` | Reject as an invalid script result, clear failed cache | Next submit may retry |
| Token timeout or execution error | Warn and return empty headers | The caller may submit without a token |
| Empty token | Return empty headers without adding the header | The caller may submit without a token |

The cleanup in the `finally` block clears the per-call timeout regardless of success or failure. The loader also clears its own timer when the script becomes ready or fails through an event callback.

## Integration Guidance

A protected-form caller should:

1. Optionally call `preloadRecaptcha()` when the authentication page mounts.
2. Select the action matching the request being submitted.
3. Await `recaptchaHeaders(action)` immediately before building the request.
4. Merge the returned object into the request headers.
5. Allow the request to proceed even when the returned object is empty.

A conceptual integration looks like this:

```typescript
const headers = await recaptchaHeaders('password_reset');

await fetch(requestUrl, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    ...headers,
  },
  body: JSON.stringify(payload),
});
```

`requestUrl` represents the protected endpoint selected by the caller. This module does not define application routes.

## Security And Privacy Considerations

- Site-key availability is controlled by runtime configuration and browser context.
- The Google script URL is constructed with `encodeURIComponent(key)`.
- Tokens are short-lived, single-use values and are never stored by the module.
- The module does not expose the site key through a separate API beyond the Google script request.
- Token failures are logged as warnings, but token values are not included in the warning.
- The fallback to empty headers prevents a third-party script outage from freezing forms, while leaving acceptance or rejection to the edge firewall.
- The module cannot provide meaningful protection unless callers forward its returned headers to the protected request and the edge firewall is configured to enforce them.

## Testing And Troubleshooting

When diagnosing behavior, check the following in order:

1. Confirm execution is in a browser web runtime rather than an application shell.
2. Confirm `runtimeEnv.recaptchaSiteKey()` returns a site key for the current deployment.
3. Confirm the browser permits the Google Enterprise script under its content security policy.
4. Inspect the network request for the Google script and the ten-second timeout window.
5. Check for the `X-Recaptcha-Token` header on the protected POST request.
6. Check browser warnings for `reCAPTCHA token unavailable`.
7. If the header is absent, remember that the request still proceeds and the edge firewall determines the outcome.
8. If a script attempt failed, submit again to exercise the loader's retry path.

There is no backend verification path in this module to inspect. Any score threshold, rejection response, or firewall rule belongs to the edge deployment rather than this frontend utility.

## Design Summary

Recaptcha is a small, defensive boundary adapter between protected web forms and the edge firewall. Its key design choices are:

- Web-only activation through runtime and shell checks.
- One shared script-load promise to avoid duplicate script elements.
- Explicit recovery after failed or stalled loads.
- A bounded ten-second wait for both loading and execution.
- Fresh per-request action tokens.
- A non-blocking empty-header fallback.
- No token persistence and no backend verification.

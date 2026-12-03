# Deployment And Version Check

The Deployment And Version Check module provides two related runtime capabilities for the web application and its mobile shells:

- **Deployment detection** classifies the current host as cloud, self-hosted, or development.
- **Mobile version enforcement** fetches a remote version policy, identifies optional updates, blocks unsupported mobile bundles, and routes users to a platform-appropriate store or an already-downloaded native update.

The module is implemented in two files:

- `apps/web/src/lib/deployment-detector.ts`
- `apps/web/src/lib/version-check.ts`

The deployment detector is synchronous and hostname-based. The version-check subsystem is asynchronous, stateful, and intentionally limited to mobile shells. Web deployments are shipped with the backend and desktop deployments use a separate updater, so this module does not turn a web or desktop request into a mobile update flow.

## Architecture Overview

```mermaid
flowchart TD
    Host["Browser hostname"] --> Detector["Deployment detector"]
    Detector --> Classification["Cloud, self-hosted, or development"]

    Mobile["Mobile shell"] --> Refresh["Refresh version policy"]
    Refresh --> SharedHost["Shared host version-policy endpoint"]
    SharedHost --> Policy["Parsed version policy"]
    Policy --> ShellCheck["Compare shell version"]
    Policy --> BundleCheck["Compare client bundle version"]
    Gateway["Tenant gateway response"] --> StatusCheck["Check HTTP 426"]
    StatusCheck --> Required["Required update state"]
    BundleCheck --> Required
    ShellCheck --> Available["Available update nudge"]
    Required --> Actions["Restart pending bundle or open store"]
    Available --> Snooze["Dismiss for 24 hours"]
```

## Responsibilities

### Deployment Classification

`detectDeployment()` reads `window.location.hostname` when running in a browser. In a non-browser context it uses `localhost`, which makes server-side or test execution classify as development by default.

The classifier evaluates hostname patterns in this order:

1. Cloud patterns: `openframe.ai`, `auth.openframe.ai`, and `app.openframe`.
2. Development patterns: `localhost`, `127.0.0.1`, `0.0.0.0`, and `.local`.
3. All remaining custom domains: self-hosted.

The returned `DeploymentInfo` object includes the selected `type`, boolean convenience flags, and the hostname used for the decision. Because cloud matching is evaluated first, a hostname that happens to match both sets is classified as cloud.

The convenience functions `isCloud()`, `isSelfHosted()`, `isDevelopment()`, and `getDeploymentType()` perform a fresh detection on every call. They do not cache the result, allowing tests or long-lived browser contexts to observe hostname changes.

### Mobile Version Policy

`version-check.ts` separates two signals:

- **Available update:** a dismissible notification when the native shell version is below the platform's `latestVersion`.
- **Required update:** a blocking state when the client bundle is below `minBundleVersion`, or when the tenant gateway returns HTTP `426 Upgrade Required`.

These comparisons use different version identities deliberately. The shell version represents the store listing and controls the optional nudge. The bundle version represents API compatibility and controls whether the running application can continue.

## Deployment Detection API

### `DeploymentInfo`

`DeploymentInfo` has the following shape:

| Field | Meaning |
| --- | --- |
| `type` | One of `cloud`, `self-hosted`, or `development`. |
| `isCloud` | Whether a cloud hostname pattern matched. |
| `isSelfHosted` | Whether the final classification is self-hosted. |
| `isDevelopment` | Whether a development hostname pattern matched. |
| `hostname` | The hostname used during detection. |

The boolean fields are derived from the classification, except `isCloud` and `isDevelopment`, which reflect the corresponding pattern checks. In normal operation the selected type and flags agree; cloud matching has precedence if patterns overlap.

### Hostname Matching

Matching uses substring checks rather than exact host equality. This supports the configured cloud host variants but also means that a custom hostname containing a configured pattern is treated as a match. Changes to deployment domains should therefore be accompanied by changes to the pattern lists and tests.

### Runtime Behavior

The detector has no network, storage, or native-shell dependencies. It is safe to call during initial rendering, in browser-only code, and in tests that provide or omit `window`. It is a classification helper rather than an authorization boundary: deployment type must not be used as a substitute for server-side access control.

## Version Policy Data Model

### `PlatformPolicy`

A platform policy optionally contains:

- `latestVersion`: the newest shell version advertised for the platform.
- `storeUrl`: the platform-specific location for obtaining an update.

The supported platform keys are `ios` and `android`, selected by `mobilePlatform()`.

### `VersionPolicy`

A version policy contains:

- `minBundleVersion`: the minimum compatible bundle version.
- `ios`: the optional iOS policy.
- `android`: the optional Android policy.

The parser is defensive. Non-object payloads produce no policy, and fields with the wrong type are ignored rather than trusted. This makes malformed or partially populated policy responses non-blocking.

### `AppUpdateState`

The Zustand store, named `app-update-store`, contains:

| Field | Meaning |
| --- | --- |
| `policy` | The most recently accepted parsed policy, or `null`. |
| `required` | A sticky required-update marker with an optional store URL, or `null`. |
| `available` | The shell version offered by the optional-update nudge, or `null`. |

The required state is set once for the lifetime of the document. A later HTTP 426 can fill in a store URL that an earlier 426 did not provide, but it does not clear the block. The store is created with Zustand devtools under the name `app-update-store`.

## Policy Refresh Flow

`refreshVersionPolicy()` is the entry point for fetching policy data. It is intended to run on cold start and whenever the mobile application resumes from the foreground.

```mermaid
flowchart TD
    Start["Refresh requested"] --> MobileCheck{"Mobile shell?"}
    MobileCheck -->|"No"| Return["Resolve immediately"]
    MobileCheck -->|"Yes"| HostCheck{"Shared host configured?"}
    HostCheck -->|"No"| Return
    HostCheck -->|"Yes"| InFlight["Reuse or create in-flight request"]
    InFlight --> Request["GET shared host /sas/mobile/version-policy"]
    Request --> Result{"Successful response?"}
    Result -->|"No"| Silent["Warn and keep existing state"]
    Result -->|"Yes"| Parse["Parse policy fields"]
    Parse --> Apply["Compare shell and bundle versions"]
    Apply --> Done["Set available and required state"]
    Silent --> Done
```

Important request properties:

- The function exits immediately outside a mobile shell.
- The shared host URL is normalized by removing trailing slashes.
- The request is a plain `GET` with `credentials: 'omit'` and no custom client header. This keeps the shared-host request CORS-simple and avoids a preflight.
- An `AbortController` cancels the request after 10 seconds.
- Concurrent callers share the module-level `inFlight` promise.
- Non-OK responses and fetch or parsing failures do not block the app. Failures are logged with the `[Version Check] policy unavailable:` prefix.
- A successful policy response is applied only after it has been parsed and the native shell version has been read.

The endpoint is intentionally `/sas/mobile/version-policy`, not a path under `/mobile`. The shared host owns the `/sas` namespace, while `/mobile` is routed to the application's install page.

## Update Decision Logic

### Optional Update Nudge

`applyPolicy()` selects the current platform policy and compares its `latestVersion` with `nativeShellVersion()`:

1. If there is no current mobile platform, no latest version, or no shell version, no nudge is shown.
2. If the shell is below `latestVersion`, the update is potentially available.
3. If that exact version has been snoozed, `available` remains `null`.
4. Otherwise, `available` becomes the latest version string.

`dismissUpdateNudge()` clears `available` and writes a local-storage record under `openframe:update-nudge-snooze`. The record stores the dismissed version and an expiry 24 hours in the future. Snoozing is keyed by version, so a newer release immediately becomes eligible for display. Storage failures are tolerated; the nudge may return on the next resume.

### Required Update

The app becomes blocked when either condition is true:

- `clientBundleVersion()` is below `policy.minBundleVersion`.
- A mobile request receives HTTP status `426`.

`markUpdateRequired()` is mobile-only. It preserves the first required-update state and safely validates any server-provided store URL before storing it. The state is not cleared by a later successful policy refresh.

`isUpdateRequired()` is a synchronous read of the Zustand store and is suitable for guards or blocking-screen selection.

### HTTP 426 Handling

`noteUpgradeRequired(response)` handles the gateway signal:

- It returns `false` for non-426 responses or non-mobile contexts.
- For a mobile 426, it reads a clone of the response so the caller retains ownership of the original body.
- If the JSON body contains a string `storeUrl`, that URL is passed to the required-update state.
- Missing or invalid JSON does not prevent the block; the policy or platform default can supply the store destination.
- The function returns `true` after recording the mobile upgrade requirement.

A 426 is never retried by this module because retrying the same refused bundle cannot succeed.

## Store Routing and Pending Bundles

`resolveStoreUrl()` chooses the update destination in this order:

1. A valid URL from the 426 response.
2. A valid URL from the current platform policy.
3. The built-in Google Play URL for Android or App Store URL for iOS.

`safeStoreUrl()` permits only `https:`, `itms-apps:`, and `market:` schemes. This prevents server-supplied `javascript:` or other unsafe schemes from reaching `location.assign()`.

`openStore()` performs a top-level navigation with `window.location.assign()`. Native shells intercept the platform store schemes and hand them to the operating system; `window.open()` is intentionally not used because the WebView may drop it.

`pendingBundleLiftsBlock(pendingVersion, minBundleVersion)` determines whether an update already downloaded by the native shell can remove the block. It returns true only when:

- The pending bundle is newer than the currently running client bundle.
- The pending bundle is not below the known minimum.

If the minimum is unknown, a newer pending bundle is allowed to proceed. The gateway makes the final decision after restart; if it still refuses the bundle, the application returns to the required-update screen.

```mermaid
flowchart TD
    Blocked["Required update state"] --> Pending["Native pending bundle"]
    Pending --> Newer{"Pending bundle newer?"}
    Newer -->|"No"| Store["Offer store action"]
    Newer -->|"Yes"| Minimum{"At or above minimum?"}
    Minimum -->|"No"| Store
    Minimum -->|"Yes"| Restart["Offer restart into pending bundle"]
    Restart --> Gateway["Gateway validates restarted bundle"]
    Gateway -->|"Accepted"| Continue["Continue application"]
    Gateway -->|"426"| Store
```

## Integration and Lifecycle

A typical mobile lifecycle integrates the module as follows:

1. On application startup, invoke `refreshVersionPolicy()` without waiting for authentication.
2. Invoke it again when the native shell resumes from the background.
3. Route gateway responses through `noteUpgradeRequired()` before normal error handling consumes the response.
4. Read `useAppUpdateStore` to render the optional nudge or blocking screen.
5. Use `pendingBundleLiftsBlock()` to decide whether the blocking screen should offer a restart action.
6. Use `openStore()` only after the user selects the store action.
7. Call `dismissUpdateNudge()` only when the user explicitly dismisses the optional prompt.

The policy check is session-independent and runs before login. A policy outage therefore results in no prompt rather than a false block. The gateway's 426 response supplies a second enforcement path for signed-in users whose policy request did not succeed.

## Failure Handling and Security Properties

- **Unknown deployment host:** custom domains default to self-hosted.
- **Non-browser detection:** the hostname defaults to `localhost`, avoiding access to an unavailable `window` object.
- **Policy timeout:** requests are aborted after 10 seconds and leave the current state unchanged.
- **Policy outage:** no policy means no prompt and does not block the app.
- **Malformed policy:** invalid fields are discarded individually.
- **Malformed 426 body:** the required state is still recorded and fallback store resolution remains available.
- **Unsafe store URL:** rejected by scheme validation.
- **Repeated 426 responses:** not retried and do not repeatedly mutate the required state unless a previously missing URL can be supplied.
- **Concurrent refreshes:** coalesced through the shared `inFlight` promise.
- **Storage unavailable:** snooze persistence is skipped without breaking update checks.

The module's client-side checks improve user experience and compatibility, but the gateway remains the authoritative enforcement point for bundle compatibility.

## Testing Considerations

Tests should cover both pure decisions and browser or native boundaries:

- Cloud, development, self-hosted, overlapping, and server-side hostname cases.
- The exact deployment flags returned with each classification.
- Optional updates when the shell is older, current, or unknown.
- Version-specific 24-hour snoozing and reappearance for a newer release.
- Required updates from policy minimums and from HTTP 426 responses.
- First-426 URL preservation and later URL enrichment.
- Invalid store schemes and fallback URL selection.
- Pending bundles below, equal to, and above the current and minimum versions.
- Non-mobile no-op behavior for policy refresh and 426 handling.
- Request timeout, non-OK responses, malformed JSON, and concurrent refresh calls.
- Preservation of the original response body after `noteUpgradeRequired()` clones it.

## Source Components

| Component | Source file | Responsibility |
| --- | --- | --- |
| `DeploymentInfo` | `apps/web/src/lib/deployment-detector.ts` | Describes the detected deployment type and hostname. |
| `AppUpdateState` | `apps/web/src/lib/version-check.ts` | Defines the Zustand update state. |
| `PlatformPolicy` | `apps/web/src/lib/version-check.ts` | Describes per-platform latest version and store destination. |
| `VersionPolicy` | `apps/web/src/lib/version-check.ts` | Describes the minimum bundle and platform policies. |

The module also coordinates with the existing application version, native-shell, platform, runtime-configuration, mobile-store-link, and Zustand utilities imported by `version-check.ts`. Those utilities provide version identities, platform detection, host configuration, native shell state, store defaults, and state management; this module owns the policy interpretation and update-state transitions.

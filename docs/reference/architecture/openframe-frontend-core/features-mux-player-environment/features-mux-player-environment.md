# Features Mux Player Environment

The Features Mux Player Environment module prepares browser-wide conditions before a Mux player is mounted. It is a small environment adapter rather than a player component: importing it performs one-time page setup, while `muxViewerId` provides a stable viewer identifier without relying on the Mux analytics cookie.

The module is implemented in the shared OpenFrame Frontend Core library and is consumed at runtime by this repository's web application. The source file is [mux-player-environment.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/mux-player-environment.ts).

## Responsibilities

The module has four related responsibilities:

- Preserve a stable viewer identity in origin-scoped browser storage.
- Remove an already-issued, host-only `muxData` cookie while the Cloud Armor workaround is required.
- Prevent the player dependency's Cast sender loader from injecting an unwanted script.
- Suppress one known, transient Media Chrome warning caused by portal movement while allowing all other warnings through.

Each preparation is independent. A failure in one preparation is caught so it cannot prevent the remaining preparations or break player mounting.

## Architecture Overview

The module sits between the web page and the player runtime. It does not render UI, make network requests, initialize Google Cast, or control playback.

```mermaid
flowchart TD
    App["Web Application"] -->|"imports environment module"| Environment["Features Mux Player Environment"]
    Environment -->|"once per page"| Preparation["Browser Preparations"]
    Preparation --> Cookie["Remove legacy muxData cookie"]
    Preparation --> Cast["Mark chrome.cast unavailable"]
    Preparation --> Warning["Filter one Media Chrome warning"]
    Environment -->|"muxViewerId()"| Storage["Origin localStorage"]
    Storage -->|"metadata.viewer_user_id"| Player["Mux Player"]
    Preparation --> Player
```

## Core API

### muxViewerId

`muxViewerId(): string | undefined` returns the browser's stable Mux viewer identifier.

Its behavior is:

1. Read the `mux:viewer_id` key from `localStorage`.
2. Return the existing value when one is present.
3. Otherwise generate an identifier with the shared `randomId` utility, persist it, and return it.
4. Return `undefined` when storage access is unavailable or throws.

The caller passes the returned value to the player as `metadata.viewer_user_id`. If the result is `undefined`, the player can still operate, but Mux metrics fall back to per-view identity rather than a stable viewer identity.

The function does not expose or recreate Mux session fields. Session grouping, including the rolling session behavior derived by the player runtime, remains owned by Mux.

### Import-Time Preparation

The module invokes `prepareMuxPlayerEnvironment` as soon as it is evaluated. Consumers therefore do not need to call an initialization function explicitly. The intended loading order is to import this module before the player itself is mounted.

The preparation is guarded by the page-level `__MUX_PLAYER_ENVIRONMENT_READY__` marker. This protects against repeated initialization when a bundler evaluates multiple copies of the module or when multiple player instances are mounted on the same page.

## Preparation Sequence

```mermaid
flowchart TD
    Start["Module evaluated"] --> Browser["Is a browser window available?"]
    Browser -->|"No"| Stop["Return without side effects"]
    Browser -->|"Yes"| Ready["Is page marker already set?"]
    Ready -->|"Yes"| Stop
    Ready -->|"No"| Mark["Set page marker"]
    Mark --> Cookie["Remove legacy viewer cookie"]
    Cookie --> Cast["Keep Cast SDK loader out"]
    Cast --> Warn["Drop known style-sheet warning"]
    Warn --> Done["Environment ready"]
```

The sequence is best understood as a set of independent attempts rather than a transactional operation. Every preparation runs inside its own `try` block. If browser policy, a test environment, or another script prevents one operation, the remaining operations are still attempted.

## Viewer Identity And Cookie Handling

Mux normally stores a stable viewer identifier and a rolling session identifier in the `muxData` cookie. Because that cookie is sent with every request to the origin, its punctuation triggered restricted-SQL-character counters in the Cloud Armor configuration. The module addresses that issue without disabling viewer identity altogether.

The replacement strategy is:

- Delete the legacy `muxData` cookie with the host-only path configuration used by Mux.
- Store a generated stable identifier in `localStorage` under `mux:viewer_id`.
- Pass that identifier to Mux through `metadata.viewer_user_id`.
- Leave session construction to the Mux player runtime.

```mermaid
flowchart LR
    Browser["Browser origin"] -->|"reads and writes"| Local["localStorage: mux:viewer_id"]
    Browser -->|"expires"| Legacy["muxData cookie"]
    Local -->|"viewer identity metadata"| Mux["Mux analytics"]
    Mux -->|"derives internally"| Session["Mux session grouping"]
```

This preserves stable viewer-level reporting across page loads for browsers that permit local storage. It does not claim to reproduce the cookie's session fields: `session_id` and `session_start` are intentionally not supplied by this module.

### Storage Failure Behavior

Storage access is wrapped in `try` and `catch`. Private browsing restrictions, disabled storage, security policies, or storage quota failures result in `undefined`, not an exception escaping to the player. This means analytics identity may be less stable, but playback remains available.

## Cast SDK Suppression

The module protects the page from an unwanted Cast sender script path used by the `castable-video` integration beneath Media Chrome and the Mux player. When the page does not already expose `chrome.cast`, it creates a minimal truthy sentinel with `isAvailable: false`.

This sentinel exists only to make the downstream loader take its early-exit path. The module does not:

- Load a Cast SDK.
- Start a Cast session.
- Advertise Cast as available.
- Replace host-owned Cast initialization.

A host that intentionally supports casting remains responsible for initializing Cast itself. If `chrome.cast` already exists, the module leaves it unchanged.

## Warning Filtering

Players rendered inside a portal can move between DOM trees before the browser associates a shadow style element with its stylesheet. Media Chrome may emit a warning beginning with `Media Chrome: No style sheet found on style tag of` even though the stylesheet becomes available on the next paint.

The module wraps `console.warn` and drops only messages whose first argument is a string beginning with that exact warning prefix. All other warning calls are forwarded to the original bound `console.warn` implementation.

This is deliberately narrow:

- It filters one known transient warning.
- It does not silence all Media Chrome warnings.
- It does not modify errors or other console methods.
- It does not depend on reaching the player element after mounting.

## Idempotence And Failure Isolation

`prepareMuxPlayerEnvironment` first checks that it is running in a browser. This makes module evaluation safe during server-side rendering or other non-DOM execution.

In a browser, it uses `window.__MUX_PLAYER_ENVIRONMENT_READY__` as a page-level guard. The marker is set before the preparation list is traversed, so re-entrant evaluation does not repeat the operations.

The preparation list contains three functions:

| Preparation | Effect | If it fails |
| --- | --- | --- |
| Legacy cookie removal | Expires the host-only `muxData` cookie | The cookie can remain, but player mounting continues |
| Cast SDK guard | Makes `chrome.cast` truthy with `isAvailable: false` when absent | The downstream loader may attempt its normal behavior |
| Warning filter | Removes the one known transient stylesheet warning | The warning remains visible |

The guard is intentionally page-scoped rather than module-instance-scoped. This matters when separate application bundles contain copies of the module: all copies observe the same marker.

## Data And Control Flow

```mermaid
sequenceDiagram
    participant App as Web Application
    participant Env as Environment Module
    participant Store as Browser Storage
    participant Player as Mux Player
    participant Mux as Mux Analytics
    App->>Env: Evaluate module before player mount
    Env->>Env: Check browser and page-ready marker
    Env->>Env: Attempt cookie, Cast, and warning preparations
    App->>Env: Request muxViewerId()
    Env->>Store: Read mux:viewer_id
    alt Existing identifier
        Store-->>Env: Stable viewer identifier
    else Missing identifier
        Env->>Store: Generate and persist identifier
        Store-->>Env: New stable viewer identifier
    end
    Env-->>App: Identifier or undefined
    App->>Player: Mount with viewer metadata when available
    Player->>Mux: Send playback and viewer telemetry
    Mux->>Mux: Derive session grouping internally
```

## Runtime Contract

The module's observable contract is intentionally small:

- It is safe to evaluate outside a browser.
- It performs setup automatically when evaluated in a browser.
- Setup is attempted at most once per page marker.
- Setup failures do not escape into player mounting.
- `muxViewerId` is synchronous.
- A successful stored value is stable for the browser origin until storage is cleared.
- No network request is made by the module itself.
- No UI is rendered and no player lifecycle is controlled directly.

## Operational Considerations

### Content Security Policy

The Cast guard exists to avoid an unwanted plain-HTTP Cast script path that would conflict with a reasonable Content Security Policy. It is not a substitute for reviewing the application's approved media and script sources.

### Browser Privacy Settings

Local storage is an optimization for stable viewer identity, not a playback prerequisite. When browser privacy settings block storage, callers should tolerate `undefined` and allow the player to continue with per-view analytics identity.

### Cookie Retirement

The legacy cookie-removal workaround is documented as temporary. It should remain until the associated Cloud Armor census confirms that the restricted-cookie events have reached zero. Removing the function prematurely can allow already-issued cookies to continue being sent for their remaining lifetime.

### Console Behavior

Because the warning filter replaces `console.warn` for the page, it should be initialized only once. The page marker prevents repeated wrapping during normal module evaluation. Code that replaces `console.warn` later will own the subsequent behavior and is outside this module's control.

## Testing And Maintenance Guidance

Tests and maintenance changes should preserve the following scenarios:

- Server-side evaluation does not access `window`, `document`, or `localStorage`.
- A pre-existing `mux:viewer_id` is returned without replacement.
- A missing identifier is generated and persisted.
- Storage exceptions return `undefined`.
- A pre-existing `chrome.cast` value is not overwritten.
- An absent Cast object receives the unavailable sentinel.
- The known stylesheet warning is suppressed.
- Unrelated warnings still reach the original console method.
- Repeated module preparation does not repeat side effects.
- A failure in one preparation does not prevent later preparations.

When changing the workaround, verify both the player behavior and the browser security telemetry. The module deliberately separates analytics identity, Cast-loader behavior, and warning handling so each concern can be retired or adjusted independently.

## Summary

Features Mux Player Environment is a browser bootstrap boundary for Mux-backed playback. It preserves viewer-level analytics without the problematic `muxData` cookie, prevents an unwanted Cast script path, and removes a narrowly identified portal-related warning. Its import-time setup is browser-safe, page-idempotent, and failure-isolated, while `muxViewerId` provides the only public runtime value needed by player consumers.

# Dismissal Storage

The Dismissal Storage module provides the walkthrough-video dismissal API used by OpenFrame frontend applications. It gives each platform a stable cookie-name convention, stores the dismissed walkthrough identifier, checks whether a specific walkthrough is dismissed, and clears the stored value for tests or story scenarios.

The module is part of the `@flamingo-stack/openframe-frontend-core` library consumed by OpenFrame OSS Frontend. Its implementation is intentionally small: platform-specific naming lives here, while browser storage behavior and identifier matching are delegated to the shared Dismiss Cookie utilities.

## Source And Ownership

- **Library:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** [`dismissal-storage.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/dismissal-storage.ts)
- **Primary consumer:** OpenFrame OSS Frontend applications
- **Storage scope:** Browser-side cookie storage, with a fallback store when cookies cannot be used

## Responsibilities

The module has four responsibilities:

1. Define the walkthrough cookie-name stem with `WALKTHROUGH_VIDEO_DISMISS_KEY`.
2. Build a platform-scoped cookie name with `walkthroughDismissCookieName`.
3. Determine whether a particular walkthrough identifier matches the stored value with `isWalkthroughDismissed`.
4. Persist or remove a walkthrough identifier with `dismissWalkthrough` and `clearWalkthroughDismissal`.

It does not render a walkthrough, decide when a walkthrough should appear, or manage a collection of walkthrough records. Callers provide the platform key and walkthrough identifier.

## Architecture Overview

Dismissal Storage is a thin domain adapter over the shared Dismiss Cookie layer. The adapter supplies the walkthrough-specific cookie naming convention and forwards storage operations to shared primitives.

```mermaid
flowchart TD
    Caller["Walkthrough UI or application caller"] --> Naming["walkthroughDismissCookieName"]
    Caller --> Check["isWalkthroughDismissed"]
    Caller --> Save["dismissWalkthrough"]
    Caller --> Clear["clearWalkthroughDismissal"]
    Naming --> Key["Platform-scoped cookie key"]
    Check --> Shared["Shared Dismiss Cookie utilities"]
    Save --> Shared
    Clear --> Shared
    Shared --> Browser["Browser cookie storage"]
    Shared --> Fallback["Fallback storage when cookies are unavailable"]
```

## Public API

### `WALKTHROUGH_VIDEO_DISMISS_KEY`

```typescript
const WALKTHROUGH_VIDEO_DISMISS_KEY = 'walkthrough-video-dismissed'
```

This constant is the cookie-name stem for walkthrough dismissals. It is combined with a platform string by `walkthroughDismissCookieName` rather than being used directly by application code.

### `walkthroughDismissCookieName`

```typescript
function walkthroughDismissCookieName(platform: string): string
```

Returns the platform-scoped cookie name:

```text
<platform>-walkthrough-video-dismissed
```

For example, a platform value of `openframe` produces `openframe-walkthrough-video-dismissed`.

The function is the single owner of the cookie-name encoding. Callers should not reconstruct this name inline. Centralizing the separator and ordering prevents different consumers from writing incompatible cookie names and leaves room for a future server-side reader to use the same convention.

### `isWalkthroughDismissed`

```typescript
function isWalkthroughDismissed(
  key: string,
  id: string | undefined,
): boolean
```

Reads the dismissal value associated with `key` and returns `true` only when the stored value exactly equals `id`.

The result is `false` when:

- `id` is `undefined`.
- No value exists for `key`.
- The stored value belongs to another walkthrough.
- Browser storage is unavailable and the fallback store has no matching value.
- The function is called in a server-side environment, where the underlying reader returns no browser value.

Because the function reads browser storage, callers should invoke it from an effect or another client-side lifecycle boundary rather than during render.

### `dismissWalkthrough`

```typescript
function dismissWalkthrough(key: string, id: string): void
```

Persists `id` under `key`. The value represents the one walkthrough currently dismissed for that platform key. Calling the function again with another identifier replaces the previous stored value.

The function does not validate that the identifier belongs to a known video. Identifier validation and walkthrough selection remain application responsibilities.

### `clearWalkthroughDismissal`

```typescript
function clearWalkthroughDismissal(key: string): void
```

Removes the stored dismissal for `key`. It is intended for reset flows, tests, and story helpers. Clearing is scoped to the supplied key and does not affect other platform keys.

## Cookie-Key Semantics

The key format is deliberately platform-first:

```text
<platform>-walkthrough-video-dismissed
```

This format replaces an older style that placed the platform after a colon. The current format avoids relying on browser leniency for characters that are not valid cookie-token characters. Renaming a key does not migrate the old cookie, so an existing user may see the walkthrough once more after the one-time naming change.

The module treats the `key` argument as an already-computed storage key. A typical caller first creates it with `walkthroughDismissCookieName` and passes the same result to all three operations:

```typescript
const key = walkthroughDismissCookieName(platform)

if (!isWalkthroughDismissed(key, walkthroughId)) {
  // Render or offer the walkthrough.
}

dismissWalkthrough(key, walkthroughId)
clearWalkthroughDismissal(key)
```

## Data Flow

The stored value is only the walkthrough identifier. There is no serialized object, timestamp, or list of dismissed videos in this module.

```mermaid
flowchart LR
    Platform["Platform identifier"] --> Name["Build cookie key"]
    Name --> StorageKey["<platform>-walkthrough-video-dismissed"]
    Walkthrough["Walkthrough identifier"] --> Write["dismissWalkthrough"]
    StorageKey --> Write
    Write --> Store["Cookie or fallback store"]
    Store --> Read["readDismissCookie"]
    Read --> Match["Exact identifier comparison"]
    Walkthrough --> Match
    Match --> Result["Dismissed or not dismissed"]
```

## Operation Flows

### Checking A Walkthrough

```mermaid
sequenceDiagram
    participant UI as "Walkthrough UI"
    participant DS as "Dismissal Storage"
    participant DC as "Dismiss Cookie"
    participant Browser as "Browser Storage"
    UI->>DS: "isWalkthroughDismissed(key, id)"
    DS->>DC: "readDismissCookie(key)"
    DC->>Browser: "Read cookie or fallback value"
    Browser-->>DC: "Stored identifier or no value"
    DC-->>DS: "Stored identifier"
    DS->>DC: "Compare stored value with id"
    DC-->>DS: "Boolean match"
    DS-->>UI: "true or false"
```

### Recording A Dismissal

```mermaid
flowchart TD
    Start["User dismisses walkthrough"] --> Input["Receive key and walkthrough id"]
    Input --> Write["Call dismissWalkthrough"]
    Write --> Capability{{"Cookies available?"}}
    Capability -->|"Yes"| Cookie["Write encoded value to cookie"]
    Capability -->|"No"| Fallback["Write value to fallback store"]
    Cookie --> Complete["Dismissal persisted"]
    Fallback --> Complete
```

### Clearing A Dismissal

```mermaid
flowchart TD
    Start["Reset or test requests a clear"] --> Clear["Call clearWalkthroughDismissal"]
    Clear --> Fallback["Clear fallback value"]
    Fallback --> Cookie["Expire cookie"]
    Cookie --> EndState["No dismissal stored for the key"]
```

## Relationship To Shared Dismiss Cookie Utilities

Dismissal Storage delegates the storage mechanics to the shared Dismiss Cookie module:

- `readDismissCookie` reads from `document.cookie` when available and uses a fallback store when cookies are disabled or inaccessible.
- `writeDismissCookie` URL-encodes the walkthrough identifier and writes it with a root path and `SameSite=Lax`; the fallback store is used when cookies are unavailable.
- `clearDismissCookie` clears the fallback value and expires the browser cookie.
- `isDismissedCookieValue` performs the exact-match check and rejects an absent identifier.

This separation keeps cookie behavior consistent with other dismissal features, including announcement dismissal, while keeping walkthrough-specific naming and vocabulary in Dismissal Storage.

## Runtime And Rendering Considerations

### Client-Only Reads And Writes

The underlying shared reader and writers guard access to `document`. On the server, reads return no stored value and writes do nothing. Applications should therefore treat the initial server-rendered state as not dismissed and reconcile it from the client after hydration.

In React-style components, use an effect or a client-only state initialization path for `isWalkthroughDismissed`. Avoid using the result as an unconditional render-time read when server and client output must match.

### Exact Identifier Matching

Dismissal is identifier-specific rather than permanent for the platform. If a new walkthrough identifier is supplied, an old stored identifier does not suppress it. This allows a new video or walkthrough revision to be shown without requiring a separate expiration policy.

### Replacement Behavior

A key stores one identifier. A later call to `dismissWalkthrough` overwrites the earlier value for that key. If an application needs independent dismissal state for multiple videos, it must provide distinct keys or use a different storage model.

### Storage Fallback

When cookies cannot be used, the shared implementation uses its fallback storage path. Dismissal Storage does not expose or configure that fallback directly; callers continue to use the same API and should not depend on the underlying storage mechanism.

## Recommended Integration Pattern

1. Obtain the platform identifier from the application configuration.
2. Build the key once with `walkthroughDismissCookieName`.
3. Check the target walkthrough identifier from a client-side lifecycle boundary.
4. Show the walkthrough only when the exact identifier is not dismissed.
5. Call `dismissWalkthrough` after the user dismisses the walkthrough.
6. Use `clearWalkthroughDismissal` only for an explicit reset, test, or story scenario.

```typescript
const dismissalKey = walkthroughDismissCookieName(platform)

function shouldShowWalkthrough(id: string): boolean {
  return !isWalkthroughDismissed(dismissalKey, id)
}

function onDismiss(id: string): void {
  dismissWalkthrough(dismissalKey, id)
}

function resetWalkthroughs(): void {
  clearWalkthroughDismissal(dismissalKey)
}
```

## Testing Guidance

Tests and stories can isolate state by using a dedicated key and clearing it in setup or teardown. Useful cases include:

- No stored value returns `false`.
- An `undefined` walkthrough identifier returns `false`.
- A matching stored identifier returns `true`.
- A different stored identifier returns `false`.
- Writing a new identifier replaces the previous value.
- Clearing a key removes its dismissal.
- Cookie-unavailable behavior uses the shared fallback path.
- Server-side calls do not access `document`.
- Platform keys remain independent from one another.

The module itself does not define a test framework or persistence abstraction. Tests should verify the public behavior through the Dismissal Storage API and mock the shared Dismiss Cookie layer only when isolating delegation behavior.

## Design Constraints And Maintenance Notes

- Keep `walkthroughDismissCookieName` as the sole source of cookie-key formatting.
- Do not reintroduce the legacy colon-based key format in new callers.
- Preserve exact identifier matching unless the product intentionally changes from one-current-video semantics to a collection of dismissed videos.
- Keep storage access behind the shared Dismiss Cookie utilities so cookie attributes, fallback behavior, and server guards remain consistent.
- Treat a cookie-key rename as a compatibility change: existing cookies will be orphaned unless an explicit migration is added.

## Summary

Dismissal Storage is a focused adapter that gives walkthrough videos platform-scoped, identifier-specific dismissal state. Its public surface consists of a cookie-name constant, a key builder, a read-and-match helper, a write helper, and a clear helper. All persistence details are centralized in the shared Dismiss Cookie utilities, allowing application code to manage walkthrough visibility without coupling itself to cookie parsing or fallback storage behavior.

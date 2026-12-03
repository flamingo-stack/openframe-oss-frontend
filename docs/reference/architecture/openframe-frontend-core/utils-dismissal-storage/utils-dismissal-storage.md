# Utils Dismissal Storage

The Utils Dismissal Storage module provides the persistence boundary for dismissing walkthrough videos on a per-platform and per-video basis. It is a deliberately small adapter in the `@flamingo-stack/openframe-frontend-core` library: it owns walkthrough-specific cookie-key naming and delegates cookie value handling to the shared dismissal-cookie primitives.

The module is consumed by the OpenFrame frontend application through the pinned `@flamingo-stack/openframe-frontend-core` artifact. Its implementation is maintained in the [source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/dismissal-storage.ts).

## Purpose And Scope

Utils Dismissal Storage solves three related problems:

- Defines the canonical cookie-name stem for walkthrough-video dismissals.
- Produces a platform-specific cookie name from a platform identifier.
- Exposes read, write, and clear operations for a dismissed walkthrough video ID.

The module does not render a walkthrough, decide whether a walkthrough is eligible, or manage walkthrough content. It only records and checks dismissal state.

## Architecture Overview

Utils Dismissal Storage is a thin domain-specific layer over the shared `utils/dismiss-cookie.ts` implementation. The shared layer owns cookie storage and ID-matching behavior; this module supplies walkthrough-specific naming and API vocabulary.

```mermaid
flowchart TD
    Surface["Walkthrough Surface"] --> Storage["Utils Dismissal Storage"]
    Storage --> Naming["Platform Cookie Naming"]
    Storage --> Shared["Shared Dismissal-Cookie Primitives"]
    Shared --> Browser["Browser Cookie Storage"]
```

### Library Ownership

The implementation belongs to the `openframe-oss-lib` repository and is assembled into the `@flamingo-stack/openframe-frontend-core` artifact. The OpenFrame OSS Frontend application consumes that artifact rather than reimplementing the cookie behavior locally.

This separation keeps the application-facing API specific to walkthrough videos while keeping storage semantics centralized with other dismissible surfaces, such as announcement bars.

## Public Components

The module exports one naming constant, one cookie-name builder, and three operations.

| Component | Role | Storage Effect |
| --- | --- | --- |
| `WALKTHROUGH_VIDEO_DISMISS_KEY` | Canonical cookie-name stem | None |
| `walkthroughDismissCookieName(platform)` | Builds the platform-specific cookie name | None |
| `isWalkthroughDismissed(key, id)` | Checks whether a specific walkthrough ID is dismissed | Reads a cookie |
| `dismissWalkthrough(key, id)` | Persists a walkthrough ID dismissal | Writes a cookie |
| `clearWalkthroughDismissal(key)` | Removes the dismissal associated with a key | Clears a cookie |

### `WALKTHROUGH_VIDEO_DISMISS_KEY`

The constant value is `walkthrough-video-dismissed`. It is intended to be used through `walkthroughDismissCookieName` rather than copied into application code.

Centralizing the stem prevents callers from creating incompatible cookie names and gives future readers one authoritative definition of the naming convention.

### `walkthroughDismissCookieName`

```typescript
function walkthroughDismissCookieName(platform: string): string
```

The function returns a cookie name in the form:

```text
<platform>-walkthrough-video-dismissed
```

For example, a platform value of `openframe` produces `openframe-walkthrough-video-dismissed`.

The function is the single location where the platform-specific encoding is defined. Callers should pass its result to the read, write, and clear functions instead of reconstructing the name inline.

The naming format intentionally uses a hyphenated cookie name. The implementation comments note that the former colon-separated form was not a valid RFC 6265 token on strict cookie implementations and that changing the name is a deliberate one-time migration trade-off: existing cookies using the old name become orphaned and may require one additional dismissal.

### `isWalkthroughDismissed`

```typescript
function isWalkthroughDismissed(key: string, id: string | undefined): boolean
```

The function reads the cookie identified by `key` and delegates matching to `isDismissedCookieValue`. Matching is ID-based, so a walkthrough is considered dismissed only when the stored cookie value matches the supplied walkthrough ID according to the shared primitive's semantics.

The `id` parameter is optional. This allows callers to pass an ID that may not yet be available while data is loading. The shared matcher determines the resulting boolean for an absent ID.

Because the operation reads browser storage, the source explicitly documents it as client-side behavior. Call it from an effect or another client-only phase, not during render. This avoids relying on browser storage during server-side rendering and prevents render-time storage access.

### `dismissWalkthrough`

```typescript
function dismissWalkthrough(key: string, id: string): void
```

The function persists the supplied walkthrough ID through `writeDismissCookie`. It has no return value. The caller is responsible for deciding when the user has dismissed the walkthrough and for supplying a stable, non-empty walkthrough ID.

The storage key should normally come from `walkthroughDismissCookieName`, ensuring that the write uses the same naming scheme as subsequent reads.

### `clearWalkthroughDismissal`

```typescript
function clearWalkthroughDismissal(key: string): void
```

The function delegates to `clearDismissCookie` and removes the dismissal associated with the supplied key. The implementation comment identifies this as a test and story helper, but it can also be useful when a controlled UI needs to reset local dismissal state.

Clearing is key-scoped. The function accepts no walkthrough ID, so it clears the platform key's stored dismissal rather than selectively removing one ID through this API.

## Data Flow

A normal walkthrough dismissal lifecycle consists of key construction, a client-side read, and an optional write when the user dismisses the walkthrough.

```mermaid
sequenceDiagram
    participant Surface as Walkthrough Surface
    participant Module as Utils Dismissal Storage
    participant Cookie as Shared Cookie Primitives
    participant Browser as Browser Cookie Storage
    Surface->>Module: Build key from platform
    Module-->>Surface: Platform cookie name
    Surface->>Module: Check walkthrough ID
    Module->>Cookie: Read and match key and ID
    Cookie->>Browser: Read cookie
    Browser-->>Cookie: Stored dismissal value
    Cookie-->>Module: Match result
    Module-->>Surface: Dismissed or not dismissed
    Surface->>Module: Persist dismissal after user action
    Module->>Cookie: Write key and walkthrough ID
    Cookie->>Browser: Store dismissal value
```

### Read Path

1. The consuming surface derives a key with `walkthroughDismissCookieName`.
2. The surface calls `isWalkthroughDismissed` with that key and the current walkthrough ID.
3. Utils Dismissal Storage reads the cookie through `readDismissCookie`.
4. The shared matcher, `isDismissedCookieValue`, compares the stored value with the requested ID.
5. The boolean result tells the surface whether to suppress the walkthrough.

### Write Path

1. The user dismisses a walkthrough.
2. The surface calls `dismissWalkthrough` with the same platform key and the walkthrough ID.
3. The module delegates persistence to `writeDismissCookie`.
4. A later read can identify the same walkthrough by ID.

### Reset Path

1. A test, story, or controlled reset obtains the platform key.
2. It calls `clearWalkthroughDismissal`.
3. The module delegates removal to `clearDismissCookie`.
4. The next check no longer observes the previous dismissal, subject to the shared primitive's storage behavior.

## Key And Identity Semantics

The module separates two identities:

- **Storage identity:** the platform-specific cookie name, produced from the platform string.
- **Walkthrough identity:** the video ID stored in and compared against the cookie value.

This means a platform can retain a dismissal for one walkthrough ID without treating every walkthrough as dismissed. Conversely, changing the platform changes the cookie key and therefore isolates dismissal state between platforms.

```mermaid
flowchart LR
    Platform["Platform Identifier"] --> Key["Platform Cookie Key"]
    Walkthrough["Walkthrough Video ID"] --> Value["Dismissal Cookie Value"]
    Key --> Record["Platform and ID Dismissal Record"]
    Value --> Record
    Record --> Decision["Suppress Walkthrough"]
```

The module's comments describe its ID matching as consistent with the announcement-bar dismissal implementation. That shared behavior should remain the source of truth; callers should not duplicate matching logic or parse cookie values themselves.

## Usage Pattern

A consuming surface should construct the key once for the relevant platform and reuse it for reads, writes, and resets.

```typescript
const key = walkthroughDismissCookieName(platform);

// Run this check in a client-side effect or equivalent client-only phase.
const dismissed = isWalkthroughDismissed(key, walkthroughId);

if (userDismissed) {
  dismissWalkthrough(key, walkthroughId);
}

// Useful for tests or an explicit reset flow.
clearWalkthroughDismissal(key);
```

The example illustrates the API relationship. A real UI should also account for loading state, ensure that `walkthroughId` is stable, and avoid calling browser-backed reads during server rendering.

## Integration Boundaries

### Upstream Shared Primitive

The module imports four primitives from `utils/dismiss-cookie.ts`:

- `isDismissedCookieValue` for ID comparison.
- `readDismissCookie` for browser-side reads.
- `writeDismissCookie` for persistence.
- `clearDismissCookie` for reset behavior.

Utils Dismissal Storage adds naming and walkthrough terminology but does not replace these shared responsibilities.

### Downstream Walkthrough UI

A walkthrough surface typically owns visibility decisions, user interaction, and rendering. It should use this module as follows:

- Derive the key from the active platform.
- Check dismissal only after the client environment is available.
- Use the current walkthrough ID when reading and writing.
- Avoid direct cookie access and inline key construction.

## Runtime And Rendering Considerations

The module is browser-storage aware. `isWalkthroughDismissed` reads browser storage indirectly, so it is not safe to assume that it can run during server rendering. The source specifically recommends calling it from an effect rather than during render.

A consumer should therefore separate initial rendering from client-side dismissal hydration. Until the client-side check completes, the UI should use the application's normal loading or hydration strategy to avoid rendering a walkthrough briefly and then hiding it, or hiding it incorrectly on the server.

The write and clear functions likewise depend on the shared cookie primitives and should be invoked only in response to client-side actions, tests, or other browser-capable code paths.

## Testing Guidance

Tests for Utils Dismissal Storage should focus on the contract exposed by this module:

1. Verify that a platform produces the expected hyphenated cookie name.
2. Verify that a stored matching walkthrough ID returns `true`.
3. Verify that a different walkthrough ID does not inherit the stored dismissal.
4. Verify that `dismissWalkthrough` delegates a key and ID to the shared writer.
5. Verify that `clearWalkthroughDismissal` clears the platform key.
6. Verify behavior when the walkthrough ID supplied to the read function is `undefined`.
7. Verify that consumers do not perform the read during server rendering or render-time execution.

The shared dismissal-cookie implementation should own tests for cookie parsing, cookie attributes, and low-level storage errors. Keeping those concerns out of this module's tests preserves the module's role as a naming and domain adapter.

## Operational Considerations

- **Key consistency:** Always use `walkthroughDismissCookieName` for construction. Inline reconstruction can cause reads and writes to target different cookies.
- **Platform isolation:** A platform string is part of the storage key, so platform changes intentionally create separate dismissal state.
- **Migration behavior:** The current hyphenated naming convention does not read the older colon-separated form. Existing users of the old form may see a walkthrough again once after the naming change.
- **Stable IDs:** A walkthrough ID is the value used for identity matching. Changing an ID causes the walkthrough to appear as a new item.
- **Client-only reads:** Do not invoke `isWalkthroughDismissed` during server rendering or directly in render logic.
- **Reset behavior:** Clearing operates on the entire platform key through the shared primitive; use it carefully in production flows.

## Summary

Utils Dismissal Storage is a focused persistence adapter for walkthrough-video dismissals. It standardizes platform-scoped cookie names, delegates ID matching and cookie operations to shared dismissal primitives, and gives walkthrough surfaces a small API for checking, recording, and clearing dismissal state. Its most important integration rules are to use the canonical key builder, preserve stable walkthrough IDs, and perform browser-backed reads only on the client.

# Announcement Storage

The Announcement Storage module provides the browser-side persistence boundary for announcement dismissals. It stores the most recently dismissed announcement identifier per platform, checks whether a particular announcement matches that identifier, clears dismissal state for tests and stories, and removes an obsolete pre-refactor cache.

The module is supplied by the OpenFrame Frontend Core library and is used by applications in the OpenFrame OSS Frontend repository. Its implementation is available in [`announcement-storage.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/announcement-storage.ts).

## Purpose and Design

Announcement Storage solves four related problems:

- **Per-platform persistence:** each platform receives an independent dismissal record.
- **Announcement-specific matching:** dismissal is valid only when the stored identifier equals the announcement identifier being checked.
- **Cookie and shell compatibility:** the shared dismissal primitive uses a cookie when cookies are available and falls back to local storage in cookie-averse environments.
- **Migration and reset support:** the module reads the legacy per-announcement key only as a migration signal, removes old cache data, and exposes a complete reset helper.

The current store is intentionally a single platform-level record:

```text
<platform>-announcement-dismissed = <last dismissed announcement id>
```

This means dismissing one announcement does not suppress a later announcement with a different identifier. Re-activating an older identifier also causes it to display again if it no longer matches the current stored value.

## Module Architecture

Announcement Storage is a thin domain layer over the shared dismissal-cookie utilities. It owns announcement-specific key construction and legacy-key handling, while the lower-level utility owns cookie capability detection, local-storage fallback, encoding, expiry, and cookie removal.

```mermaid
flowchart TD
    Consumer["Announcement Bar or Test Harness"] --> Storage["Announcement Storage"]
    Storage --> Key["Platform Key Construction"]
    Storage --> DismissCookie["Dismissal Cookie Utilities"]
    DismissCookie --> Cookie["Cookie Store"]
    DismissCookie --> LocalStore["Local Storage Fallback"]
    Storage --> Legacy["Legacy Per-ID Read Path"]
    Legacy --> LocalStore
```

The module deliberately has no client directive. Pure key construction can be imported by server-rendered code, while browser-only operations are protected by `document` or `window` checks.

## Public API

### `announcementDismissCookieName`

```typescript
function announcementDismissCookieName(platform: string): string
```

Returns the canonical dismissal key for a platform:

```typescript
announcementDismissCookieName("openframe")
// "openframe-announcement-dismissed"
```

This function is the single source of truth for the key encoding. Both the client-side writer and the server-side reader should use the same naming function so server-rendered announcement state agrees with client state.

### `dismissAnnouncement`

```typescript
function dismissAnnouncement(platform: string, id: string): void
```

Persists the dismissed announcement identifier for the supplied platform. In a browser, it delegates to the shared dismissal utility with a one-year lifetime. In a server environment, it returns without performing any operation.

The function does not write the legacy per-ID local-storage key. New writes always target the canonical platform-level store.

### `isAnnouncementDismissed`

```typescript
function isAnnouncementDismissed(platform: string, id: string): boolean
```

Checks whether the requested announcement is dismissed:

1. Return `false` when no browser document exists.
2. Read the canonical platform dismissal value.
3. If a canonical value exists, return whether it exactly equals `id`.
4. If the canonical value is absent, check the legacy per-ID local-storage key.
5. Return `false` when local-storage access fails.

This is an exact identifier comparison, not a presence check. A cookie containing a different announcement identifier does not dismiss the requested announcement.

Because the function reads browser storage, callers should invoke it from an effect or another client-only lifecycle point rather than during render. A render-time read could cause the client result to diverge from server-rendered HTML during hydration.

### `clearAnnouncementDismissals`

```typescript
function clearAnnouncementDismissals(platform: string): void
```

Removes all dismissal state for a platform. It clears the canonical dismissal value and then scans local storage for keys that:

- start with `<platform>-announcement-`, and
- end with `-dismissed`.

The prefix sweep removes both the canonical local-storage fallback and any remaining legacy per-ID dismissal entries. Storage errors are ignored so cleanup remains safe in restricted browser environments.

This helper is intended for test and story reset flows. It centralizes key knowledge so callers do not need to duplicate storage-key construction.

### `clearLegacyAnnouncementCache`

```typescript
function clearLegacyAnnouncementCache(platform: string): void
```

Removes the obsolete instant-paint cache key:

```text
<platform>-announcement-cache
```

The function runs only when `window` exists and ignores local-storage failures. It is intended to be called from the announcement bar's mount effect as a one-time cleanup after the storage model changed.

## Storage Model

### Canonical Store

The canonical record is one value per platform:

```text
<platform>-announcement-dismissed = <announcement id>
```

When regular cookies are available, the shared dismissal utility writes this value as a URL-encoded cookie with the following behavior:

- path: `/`
- lifetime: one year
- `SameSite`: `Lax`

The server-rendered hub layout can read this cookie on a subsequent request and avoid seeding an announcement bar that the user already dismissed.

### Cookie-Averse Environments

Some native shells or embedded documents cannot use cookies. In that case, the lower-level dismissal utility stores the same canonical key in local storage. This fallback is not legacy data; it is the active persistence mechanism for those environments and must not be removed as part of migration cleanup.

### Legacy Store

Older versions used one local-storage key per announcement:

```text
<platform>-announcement-<announcement id>-dismissed
```

The current module treats this key as read-only compatibility data. It is consulted only when the canonical platform-level value is missing. No current API writes it. The announcement bar can use the legacy match as a migration trigger and backfill the canonical cookie through its normal dismissal flow.

### Removed Cache

The older instant-paint implementation used a separate cache key:

```text
<platform>-announcement-cache
```

This key is unrelated to the current dismissal record. `clearLegacyAnnouncementCache` deletes it once from the browser during mount-time cleanup.

## Dismissal Decision Flow

```mermaid
flowchart TD
    Start["Check Announcement"] --> Browser{{"Browser Document Available?"}}
    Browser -->|"No"| NotDismissed["Return false"]
    Browser -->|"Yes"| Primary["Read Canonical Platform Value"]
    Primary --> Value{{"Canonical Value Exists?"}}
    Value -->|"Yes"| Match{{"Value Equals Announcement ID?"}}
    Match -->|"Yes"| Dismissed["Return true"]
    Match -->|"No"| NotDismissed
    Value -->|"No"| Legacy["Read Legacy Per-ID Local-Storage Key"]
    Legacy --> LegacyFound{{"Legacy Key Exists?"}}
    LegacyFound -->|"Yes"| Dismissed
    LegacyFound -->|"No or Storage Error"| NotDismissed
```

The important behavior is the precedence rule: the canonical platform value wins whenever it exists. A legacy key is never consulted to override a canonical value, even if the legacy key says the same announcement was dismissed.

## Write and Read Interaction

```mermaid
sequenceDiagram
    participant Bar as Announcement Bar
    participant Storage as Announcement Storage
    participant Primitive as Dismissal Cookie Utility
    participant Browser as Browser Storage
    participant Server as Server Layout
    Bar->>Storage: dismissAnnouncement(platform, id)
    Storage->>Primitive: write canonical key and id
    Primitive->>Browser: cookie or local-storage fallback
    Bar->>Storage: isAnnouncementDismissed(platform, id)
    Storage->>Primitive: read canonical key
    Primitive-->>Storage: stored id or no value
    alt canonical value is absent
        Storage->>Browser: read legacy per-id key
        Browser-->>Storage: key presence or storage error
    end
    Storage-->>Bar: dismissal result
    Server->>Browser: read canonical cookie on next request
    Browser-->>Server: last dismissed announcement id
```

## Lifecycle and Data Ownership

```mermaid
flowchart LR
    Dismiss["User Dismisses Announcement"] --> Persist["Persist Platform-Level ID"]
    Persist --> NextRequest["Next Server Request"]
    NextRequest --> Seed["Avoid SSR Announcement Seed When IDs Match"]
    Mount["Announcement Bar Mounts"] --> LegacyRead["Legacy Key May Be Read"]
    LegacyRead --> Backfill["Migration Flow Can Backfill Canonical Store"]
    Mount --> CacheCleanup["Remove Obsolete Cache"]
    Reset["Test or Story Reset"] --> FullCleanup["Clear Canonical and Legacy Dismissals"]
```

The responsibilities are intentionally separated:

- **Announcement Storage** defines announcement-specific semantics and keys.
- **Dismissal-cookie utilities** decide whether cookies can be used and implement cookie or local-storage persistence.
- **The announcement bar** chooses when to call these functions, performs mount-time migration, and controls rendering.
- **The server layout** consumes the canonical cookie for SSR seeding decisions.

## Environment Guards

The module is safe to import from isomorphic code because browser globals are guarded:

- `dismissAnnouncement`, `isAnnouncementDismissed`, and `clearAnnouncementDismissals` check `typeof document`.
- `clearLegacyAnnouncementCache` checks `typeof window`.
- `announcementDismissCookieName` has no browser dependency and can run on the server.

These guards do not make storage reads appropriate during server rendering. The check helper still represents browser state and should be called at a client lifecycle boundary when used by a rendered component.

## Error Handling

Storage access is best-effort:

- A missing browser document produces a no-op write or cleanup and a `false` read result.
- Local-storage exceptions are caught in the legacy read, full cleanup, and cache cleanup paths.
- A malformed or unreadable cookie is treated as absent by the shared dismissal utility.
- Cleanup never propagates a storage exception to the caller.

The API has no error return channel. Consumers should therefore treat a failed persistence operation as a non-persistent dismissal and allow the announcement to appear again when appropriate.

## Operational Scenarios

### A New Announcement After a Previous Dismissal

If platform `openframe` stores announcement ID `release-1`, checking `release-2` returns `false`. The new announcement is shown without requiring a reset.

### Re-Activating an Older Announcement

If the stored ID is `release-2`, checking `release-1` returns `false`. If `release-1` is later made current and the user dismisses it again, the canonical value becomes `release-1`.

### Migration From Legacy Storage

When no canonical value exists, a legacy per-ID key can make `isAnnouncementDismissed` return `true`. The surrounding announcement-bar mount flow is responsible for using that signal to migrate the state. Current writes do not continue the legacy storage format.

### Native or Embedded Shell

When cookies are unavailable, the shared primitive writes the canonical platform key to local storage. The announcement remains persistent within that shell even though there is no server-side request that can observe the value.

### Resetting a Test or Story

Call `clearAnnouncementDismissals(platform)` to remove the canonical cookie, canonical local-storage fallback, and matching legacy dismissal keys. Call `clearLegacyAnnouncementCache(platform)` separately when a test also needs to start without the obsolete cache.

## Maintenance Guidance

- Keep `announcementDismissCookieName` as the only canonical key encoder.
- Do not restore writes to the legacy per-ID key.
- Do not delete the canonical local-storage fallback; it is required where cookies cannot be used.
- Preserve exact identifier matching so dismissal does not leak across announcements.
- Keep browser-global access behind environment guards.
- Use the full reset helper instead of duplicating key-prefix logic in tests or stories.
- Keep server-side consumers dependent only on the pure key function and cookie contract.

## Source Reference

- [Announcement Storage implementation in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/announcement-storage.ts)
- [Dismissal Cookie implementation in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/dismiss-cookie.ts)

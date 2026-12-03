# Utils Announcement Storage

The Utils Announcement Storage module provides the persistence boundary for announcement dismissals in OpenFrame. It gives the announcement bar and server-rendered layouts one shared cookie name, stores the most recently dismissed announcement identifier, supports migration from an older per-announcement local-storage format, and provides reset helpers for tests and story environments.

The module is implemented in the shared `@flamingo-stack/openframe-frontend-core` package and is consumed by this repository's web application. [View the source implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/announcement-storage.ts).

## Purpose and Scope

Utils Announcement Storage is intentionally a small, platform-scoped storage adapter. Its responsibilities are to:

- Define the canonical dismissal cookie name for a platform.
- Persist the dismissed announcement identifier for one year through the shared dismissal-cookie primitive.
- Check whether a specific announcement is dismissed by comparing identifiers.
- Read the legacy per-announcement local-storage key only as a migration fallback.
- Clear current and legacy dismissal entries for a platform.
- Remove the obsolete announcement-cache entry left by the former instant-paint implementation.
- Remain safe to import from both browser and server-rendered code.

The module does not select which announcement is active, render the announcement bar, define announcement content, or own the platform inventory. Those concerns belong to the announcement surface and announcement UI layers.

## Architectural Role

The shared announcement-storage file sits between announcement consumers and the lower-level dismissal-cookie implementation. The cookie primitive is the source of truth wherever cookies are available. In a cookie-averse document, that primitive falls back to local storage using the canonical platform key.

```mermaid
flowchart TD
    Layout["Server-rendered hub layout"] --> Name["announcementDismissCookieName"]
    Bar["Announcement bar"] --> Store["Utils Announcement Storage"]
    Store --> Cookie["Dismissal-cookie primitive"]
    Cookie --> BrowserCookie["Platform dismissal cookie"]
    Cookie --> Fallback["Cookie-averse local-storage key"]
    Store --> Legacy["Legacy per-announcement local-storage key"]
    Store --> Cache["Legacy announcement-cache key"]
    Types["Announcement types and UI contracts"] -.-> Bar
```

### Runtime Boundaries

The module has no `use client` directive. This is deliberate:

- `announcementDismissCookieName` is pure and can be used by a server layout.
- The dismissal-cookie validation helper is also suitable for isomorphic use.
- Browser-only operations are guarded with `typeof document` or `typeof window`.
- Callers must not invoke browser-storage checks during render. The check belongs in an effect or another client-only lifecycle point to avoid hydration divergence from server-rendered HTML.

## Storage Model

There are three relevant storage formats. Only the first two are active paths; the third is read-only migration state.

| Storage | Key pattern | Read | Write | Role |
| --- | --- | --- | --- | --- |
| Dismissal cookie | `<platform>-announcement-dismissed` | Yes | Yes, through the dismissal-cookie primitive | Canonical store when cookies work; contains the last dismissed announcement ID |
| Cookie-averse local storage | `<platform>-announcement-dismissed` | Indirectly through the dismissal-cookie primitive | Indirectly through the dismissal-cookie primitive | Required persistence path in a native or cookie-averse shell |
| Legacy per-ID local storage | `<platform>-announcement-<id>-dismissed` | Only when the canonical store is empty | Never | Migration trigger for older installations |
| Legacy announcement cache | `<platform>-announcement-cache` | No | No | Removed by one-time cleanup |

The canonical store is identifier-based rather than presence-based. A dismissal is true only when the stored identifier matches the identifier being checked. Consequently, dismissing announcement `A` does not hide a new announcement `B`, and reactivating `A` can show it again after the stored value has changed.

## Component Relationships

```mermaid
flowchart LR
    Consumer["Announcement consumer"] --> Check["isAnnouncementDismissed"]
    Consumer --> Dismiss["dismissAnnouncement"]
    Test["Test or story reset"] --> Clear["clearAnnouncementDismissals"]
    Mount["Announcement bar mount effect"] --> Cleanup["clearLegacyAnnouncementCache"]
    Check --> Read["readDismissCookie"]
    Read --> Compare["isDismissedCookieValue"]
    Check --> LegacyRead["Legacy local-storage read"]
    Dismiss --> Write["writeDismissCookie"]
    Clear --> ClearCookie["clearDismissCookie"]
    Clear --> Prefix["Platform prefix sweep"]
    Cleanup --> CacheKey["Remove cache key"]
```

## Public API

### `announcementDismissCookieName`

```typescript
announcementDismissCookieName(platform: string): string
```

Returns the canonical cookie name for a platform:

```text
<platform>-announcement-dismissed
```

Keeping this encoding in one function prevents the server-side reader and client-side writer from drifting apart. It is pure and does not access browser APIs.

### `dismissAnnouncement`

```typescript
dismissAnnouncement(platform: string, id: string): void
```

Persists the supplied announcement identifier by calling `writeDismissCookie` with the canonical platform cookie name. The shared primitive applies the one-year persistence policy and chooses its cookie-averse fallback when necessary.

When executed in a server environment, the function returns immediately because `document` is unavailable. It does not write the legacy per-ID local-storage key.

### `isAnnouncementDismissed`

```typescript
isAnnouncementDismissed(platform: string, id: string): boolean
```

Checks whether a particular announcement is dismissed:

1. Return `false` when no browser document exists.
2. Read the canonical platform dismissal value.
3. If a value exists, compare it with `id` through `isDismissedCookieValue`.
4. If the canonical store is empty, check whether the legacy per-ID local-storage key exists.
5. Return `false` if local-storage access fails.

Cookie state takes precedence over legacy state. This prevents stale legacy entries from overriding an explicit canonical value, including a canonical value for a different announcement.

### `clearAnnouncementDismissals`

```typescript
clearAnnouncementDismissals(platform: string): void
```

Removes all dismissal state belonging to a platform. It clears the canonical dismissal cookie and then scans local storage for keys that:

- Start with `<platform>-announcement-`.
- End with `-dismissed`.

This prefix sweep intentionally catches both the cookie-averse canonical key and older per-ID keys. Storage errors are ignored so cleanup remains best-effort and cannot interrupt the caller.

The function returns without doing anything when no browser document exists.

### `clearLegacyAnnouncementCache`

```typescript
clearLegacyAnnouncementCache(platform: string): void
```

Removes the obsolete `<platform>-announcement-cache` local-storage entry. It is intended to run once from the announcement bar's mount effect after the old instant-paint cache was retired.

The helper checks for `window` rather than `document`, and ignores local-storage errors. It does not affect the current dismissal cookie or the current cookie-averse dismissal key.

## Dismissal Lifecycle

```mermaid
sequenceDiagram
    participant Layout as Server Layout
    participant Bar as Announcement Bar
    participant Store as Storage Module
    participant Primitive as Dismissal Cookie Primitive
    participant Browser as Browser Storage
    Layout->>Store: Build canonical cookie name
    Layout->>Browser: Read cookie during request
    Layout-->>Bar: SSR-seed bar only when needed
    Bar->>Store: Check announcement ID after mount
    Store->>Primitive: Read canonical dismissal value
    Primitive->>Browser: Read cookie or fallback storage
    alt Canonical value exists
        Store-->>Bar: Return identifier match
    else Canonical value is empty
        Store->>Browser: Read legacy per-ID key
        Store-->>Bar: Return legacy presence result
    end
    Bar->>Store: Dismiss announcement
    Store->>Primitive: Write canonical ID
    Primitive->>Browser: Persist for one year or use fallback
```

### First Render and Hydration

The server layout can derive the canonical cookie name without importing a client-only module. It uses the cookie to decide whether to seed the announcement bar in server-rendered output, avoiding a flash for users who already dismissed the current announcement.

The client-side `isAnnouncementDismissed` function reads browser storage and therefore must be called after hydration, normally from an effect. Calling it during render can make the client tree disagree with the server HTML.

### Dismissal and New Announcements

A platform has one canonical stored identifier, not a set of dismissed identifiers. The comparison behavior is therefore:

```mermaid
flowchart TD
    Start["Read stored announcement ID"] --> HasValue{{"Stored value exists?"}}
    HasValue -->|"No"| Legacy["Check legacy per-ID key"]
    HasValue -->|"Yes"| Match{{"Stored ID matches current ID?"}}
    Match -->|"Yes"| Hidden["Announcement is dismissed"]
    Match -->|"No"| Visible["Announcement remains visible"]
    Legacy --> LegacyMatch{{"Legacy key exists?"}}
    LegacyMatch -->|"Yes"| Hidden
    LegacyMatch -->|"No"| Visible
```

This means a newly published announcement naturally appears after an older dismissal. If an old announcement is activated again and its identifier matches the stored value, it is considered dismissed; changing or clearing the stored value makes it eligible to display.

## Migration and Reset Behavior

### Legacy Dismissal Migration

Older versions stored one local-storage entry per announcement. The current implementation never writes those keys. It reads a legacy key only when the canonical platform store returns no value. The announcement bar's mount effect can use that result as a migration trigger and backfill the canonical cookie through the normal dismissal path.

This read-only approach lets existing users transition without extending the lifetime of the old storage format.

### Legacy Cache Cleanup

The former announcement cache used a separate `<platform>-announcement-cache` key. `clearLegacyAnnouncementCache` removes it independently from dismissal state. This distinction is important: removing the old cache must not remove the current fallback dismissal key or the canonical cookie.

### Full Reset

`clearAnnouncementDismissals` is the supported reset operation. It clears the cookie and removes all matching local-storage dismissal keys, including the canonical fallback key and legacy per-ID keys. Test and story code should call this helper instead of reproducing storage key formats.

## Error Handling and Environment Safety

- Server calls to browser-dependent helpers are no-ops rather than exceptions.
- Local-storage reads and writes are wrapped in `try/catch` blocks.
- Storage failures make a dismissal check return `false` or make cleanup incomplete, but do not break announcement rendering.
- The cookie primitive owns cookie-versus-local-storage selection; this module should not duplicate that policy.
- The legacy key is intentionally not written. Adding writes would prevent the legacy format from naturally disappearing.

## Integration Guidance

Use the module through its public functions rather than constructing keys directly.

- Use `announcementDismissCookieName` wherever server and client code need the canonical name.
- Use `dismissAnnouncement` for user dismissal actions.
- Use `isAnnouncementDismissed` from client effects or mount-time logic, not during render.
- Use `clearAnnouncementDismissals` for complete platform-scoped test or story cleanup.
- Use `clearLegacyAnnouncementCache` during the announcement bar's one-time mount cleanup.

Do not treat cookie presence as equivalent to dismissal. Always compare the stored identifier with the current announcement identifier. Do not delete the cookie-averse local-storage write: it is the persistence mechanism for shells where cookies are unavailable.

## Testing Considerations

Tests should cover the following behavior boundaries:

1. Cookie-name construction for multiple platform values.
2. Server-side no-op behavior when `document` or `window` is unavailable.
3. Dismissal writes using the canonical platform key.
4. Matching and non-matching canonical identifiers.
5. Legacy fallback only when the canonical value is absent.
6. Canonical values taking precedence over legacy per-ID entries.
7. Full cleanup of canonical fallback and legacy dismissal keys.
8. Removal of the obsolete announcement-cache key without affecting dismissal state.
9. Local-storage failures being safely ignored.

The source module belongs to the shared library artifact `@flamingo-stack/openframe-frontend-core`, consumed by OpenFrame OSS Frontend at the pinned package URL recorded for this repository's dependency graph.

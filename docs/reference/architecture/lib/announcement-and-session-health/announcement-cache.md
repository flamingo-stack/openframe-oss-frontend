# Announcement Cache

The Announcement Cache module preserves the most recent announcement response in browser storage so the application can reserve announcement-bar space before the first paint. It coordinates the client-side announcement query with the server-rendered root layout: the query stores the latest answer, while a small head script evaluates that answer early and marks the document when the bar should be displayed.

The module is implemented in [`apps/web/src/lib/announcement-cache.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/announcement-cache.ts). It is part of the announcement-and-session-health area of the web application and consumes the `Announcement` and `AnnouncementSurface` types from the published [`@flamingo-stack/openframe-frontend-core` announcement types](https://github.com/flamingo-stack/openframe-oss-lib/blob/main/openframe-frontend-core/src/types/announcement.ts).

## Responsibilities

- Persist the latest announcement answer, including an explicit `null` answer when no announcement is active.
- Reject malformed, unreadable, future-dated, and expired cache entries.
- Keep the cache format versioned so incompatible bundles can ignore old data safely.
- Generate a server-safe inline script that can run in the document head before paint.
- Reproduce the announcement bar's surface, path, and dismissal rules early enough to prevent layout shift.
- Fail open when browser storage is unavailable; the normal announcement flow can still render after its response arrives.

## Module Architecture

The module has three layers: a versioned storage record, client-side read and write helpers, and a pre-paint seed-script generator.

```mermaid
flowchart TD
    Query["useActiveAnnouncement"] --> Store["storeAnnouncement"]
    Store --> Storage["Browser localStorage"]
    Storage --> Read["readStoredAnnouncement"]
    Storage --> Seed["announcementSeedScript"]
    Seed --> Document["Document head and html element"]
    Document --> Shell["Announcement bar seed"]
    Query --> Bar["Announcement bar runtime"]
    Bar --> Store
```

`useActiveAnnouncement` writes each fetched answer through `storeAnnouncement`. The root layout calls `announcementSeedScript` while producing the document head. On the client, the generated script reads the same record and applies the seed attribute and optional background color before the interactive announcement bar mounts.

## Data Model

### Stored Announcement

`StoredAnnouncement` is the persisted envelope. Its schema is intentionally small and additive:

| Field | Type | Purpose |
| --- | --- | --- |
| `v` | `1` | Storage-format version. The current reader accepts only version `1`. |
| `announcement` | `Announcement \| null` | The latest active announcement, or `null` when the hub answered that no announcement is active. |
| `surface` | `AnnouncementSurface` | The application surface that received the answer. The pre-paint script cannot query the shell for this value, so it is stored with the answer. |
| `storedAt` | `number` | The fetch-answer timestamp in milliseconds. |

The full announcement shape is defined by the upstream `@flamingo-stack/openframe-frontend-core` package. This module relies on the following properties while deciding whether to seed the bar:

- `id`, which identifies the announcement and is required by the early script.
- `surfaces`, when present and non-empty, which limits an announcement to selected surfaces.
- `excluded_paths`, which contains regular-expression fragments for paths where the bar must not appear.
- `background_color`, when it is a string, which supplies the shell's placeholder background.

### Storage Constants

| Constant | Value or role |
| --- | --- |
| `ANNOUNCEMENT_STORAGE_KEY` | `of.announcement.last`, the localStorage key for the versioned record. |
| `ANNOUNCEMENT_SEED_ATTRIBUTE` | `data-announcement`, set on the document root when a bar should reserve space. |
| `ANNOUNCEMENT_SEED_BACKGROUND_VAR` | `--announcement-seed-bg`, the CSS custom property used for the placeholder background. |
| `ANNOUNCEMENT_STORE_TTL_MS` | Seven days, the maximum age of a usable cached answer. |

## Read And Write Lifecycle

```mermaid
sequenceDiagram
    participant Hook as Active announcement hook
    participant Cache as Announcement Cache
    participant Store as Browser storage
    participant Layout as Root layout
    participant Head as Document head
    participant Bar as Announcement bar
    Hook->>Cache: Store fetched announcement answer
    Cache->>Store: Serialize versioned record
    Layout->>Cache: Generate pre-paint seed script
    Head->>Store: Read cached record before paint
    Head->>Head: Check freshness, surface, path, and dismissal
    Head->>Head: Set seed attribute and background variable when eligible
    Bar->>Cache: Read fresh cached answer during client startup
    Bar->>Cache: Store the current answer after the query resolves
    Bar->>Head: Mount over the reserved shell space
```

A first load without a usable record does not prevent the bar from appearing. It only means that the bar is inserted after its answer arrives, as in the ordinary client-side flow.

## `readStoredAnnouncement`

`readStoredAnnouncement(now = Date.now())` is the client-side reader. It returns one of three meaningful states:

- A `StoredAnnouncement` object when the record is valid and fresh. Its `announcement` field may still be `null`.
- `undefined` when no usable record exists.
- An object with `announcement: null` when the most recent server answer explicitly said that no announcement was active.

The reader performs the following checks:

1. Reads `ANNOUNCEMENT_STORAGE_KEY` from `window.localStorage`.
2. Returns `undefined` for an absent or empty value.
3. Parses JSON and validates the envelope with the private `isStoredAnnouncement` guard.
4. Requires version `1`, a numeric timestamp, a string surface, and either `null` or an object-valued announcement.
5. Computes `now - storedAt`.
6. Accepts only records whose age is non-negative and less than seven days.
7. Converts JSON errors, storage access errors, and blocked-storage errors into `undefined`.

The injectable `now` argument makes freshness behavior deterministic for callers and tests without changing the production clock.

## `storeAnnouncement`

`storeAnnouncement(announcement, surface, storedAt)` creates a `StoredAnnouncement` envelope and serializes it under `ANNOUNCEMENT_STORAGE_KEY`. It stores both positive and negative answers: an inactive announcement is represented by `null`, rather than by deleting the record.

The write is wrapped in `try/catch`. Private browsing modes, browser policies, quota failures, and disabled storage therefore do not break announcement rendering. In that case, the next page load has no seed record and the bar appears when the normal announcement request completes.

The `useActiveAnnouncement` hook is the principal writer. The hook first reads the cache for initial state and then calls `storeAnnouncement` when its announcement query receives an answer. This makes the cache a startup optimization rather than the authoritative announcement source.

## `announcementSeedScript`

`announcementSeedScript(platform)` returns a self-contained JavaScript string intended for the document head. The root layout inserts the generated script before paint. The script deliberately duplicates the library bar's eligibility rules because it must run before React and before the application can mount its normal announcement component.

### Eligibility Checks

The generated script exits without changing the document when any of these conditions is true:

1. The cached record is missing, malformed, not version `1`, or has no numeric `storedAt` value.
2. The record is older than seven days or has a timestamp in the future.
3. The cached answer is `null`, or the announcement has no string `id`.
4. The announcement has a non-empty `surfaces` list that does not contain the stored surface.
5. The current pathname matches an item in `excluded_paths`.
6. The announcement has been dismissed according to the platform's dismissal entry.

For path matching, the script tests both the pathname as delivered by the browser and a copy with one trailing slash removed. Each configured path is wrapped as a complete regular expression, so a match must cover the whole pathname. Invalid regular-expression entries are ignored individually rather than aborting the complete seed calculation.

### Dismissal Resolution

The dismissal lookup follows the storage mode available to the page:

- On an HTTP or HTTPS page, it first checks the platform-specific cookie named `<platform>-announcement-dismissed`. If that is absent, it remembers the first cookie whose name ends in `-announcement-dismissed` and uses it as a platform fallback.
- On a non-HTTP page, it checks the platform-specific localStorage entry first. If it is absent, it scans for a localStorage key ending in `-announcement-dismissed`.
- If no platform dismissal entry exists, it checks the legacy per-announcement localStorage suffix `-announcement-<id>-dismissed`.
- A dismissal whose value equals the current announcement `id` suppresses the seed.

This fallback is important when a host serves an announcement from one platform while the loaded library was built with a different platform identifier.

### Document Effects

When the announcement is eligible, the script:

1. Sets `data-announcement` on the document root.
2. Copies `background_color` to `--announcement-seed-bg` when that field is a string.

The root shell uses these values to hold the bar's vertical space and paint a compatible background before the real bar mounts. The script does not render announcement content and does not change the authoritative server answer.

## End-To-End Process Flow

```mermaid
flowchart TD
    Start["Page navigation"] --> ReadRecord["Read cached envelope"]
    ReadRecord --> Valid{"Fresh and valid?"}
    Valid -->|"No"| NormalLoad["Load application normally"]
    Valid -->|"Yes"| HasAnnouncement{"Announcement has an id?"}
    HasAnnouncement -->|"No"| NormalLoad
    HasAnnouncement -->|"Yes"| SurfaceCheck{"Surface is eligible?"}
    SurfaceCheck -->|"No"| NormalLoad
    SurfaceCheck -->|"Yes"| PathCheck{"Path is excluded?"}
    PathCheck -->|"Yes"| NormalLoad
    PathCheck -->|"No"| DismissedCheck{"Announcement dismissed?"}
    DismissedCheck -->|"Yes"| NormalLoad
    DismissedCheck -->|"No"| Seed["Set root seed attribute"]
    Seed --> Reserve["Shell reserves bar space"]
    NormalLoad --> Query["Announcement query resolves"]
    Reserve --> Query
    Query --> Persist["Persist latest answer"]
    Persist --> Mount["Mount current announcement bar"]
```

The pre-paint path is intentionally conservative. Any uncertainty—bad JSON, inaccessible storage, an invalid pattern, or an unrecognized record—causes the script to do nothing rather than display stale announcement space.

## Integration Points

### Active Announcement Hook

The active announcement hook integrates the cache with the runtime data path. It reads cached state early, fetches the current answer through the application query layer, and writes every answer back to the cache. The hook's source is [`apps/web/src/app/hooks/use-active-announcement.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/hooks/use-active-announcement.ts).

### Root Layout

`RootLayout` is the server component that consumes `announcementSeedScript` from [`apps/web/src/app/layout.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/layout.tsx). Supplying the script from the root layout is what allows the check to happen in the document head instead of waiting for client hydration.

### Announcement Bar Library

The bar implementation and announcement model come from `@flamingo-stack/openframe-frontend-core`. The cache mirrors the library's surface filtering, excluded-path, and dismissal conventions; it does not replace the library's rendering or data-fetching behavior.

## Consistency And Compatibility

The persisted key is deliberately new and the record carries `v: 1`. A bundle that predates this module ignores the key, while a future reader can reject an incompatible version without attempting to interpret it. The current implementation should evolve the record additively: changing the meaning of an existing field or accepting a new shape requires a versioning decision.

The cache is device-local and has no cross-device synchronization. A stale answer is never treated as authoritative, and a disabled campaign can remain eligible only until the seven-day TTL expires or a newer answer replaces it. A fresh `announcement: null` answer is also useful because it prevents a previously active announcement from being seeded while the current answer is known to be empty.

## Failure Modes And Operational Behavior

| Condition | Behavior |
| --- | --- |
| No localStorage record | No pre-paint seed; the normal announcement query controls the bar. |
| Invalid JSON or invalid envelope | Ignore the record and continue without seeding. |
| Future timestamp | Treat the record as unusable. |
| Record at or beyond the seven-day TTL | Treat the record as unusable. |
| Storage blocked during read or write | Swallow the browser error and use the normal runtime path. |
| Invalid excluded-path expression | Ignore that expression and continue evaluating the remaining rules. |
| No matching dismissal entry | Continue with the legacy per-announcement fallback, then allow seeding if it is also absent. |
| Matching dismissal for the current announcement | Do not set the seed attribute. |
| Eligible announcement with a background color | Set both the seed attribute and CSS background variable. |

## Maintenance Guidance

When changing this module, keep the early script and the mounted announcement bar behavior aligned. In particular, changes to surface eligibility, excluded-path matching, dismissal storage names, or announcement fields should be reviewed against the library implementation as well as the active announcement hook.

Preserve the following invariants:

- Never execute storage access at module-evaluation time; the helpers are intended for browser use, while the generated script is emitted by a server component as text.
- Keep all pre-paint checks guarded so storage, JSON, cookies, and regular expressions cannot prevent the rest of the page from loading.
- Keep the TTL and timestamp direction checks identical in the reader and generated script.
- Keep the persisted envelope versioned and reject unknown versions.
- Do not treat the cache as a source of truth; the current announcement response must eventually replace it.

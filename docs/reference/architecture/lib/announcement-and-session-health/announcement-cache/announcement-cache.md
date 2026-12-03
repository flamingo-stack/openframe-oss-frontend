# Announcement Cache

The Announcement Cache preserves the latest hub announcement answer in browser storage so the application can reserve announcement-bar space before the first paint. It is a startup optimization, not the authoritative announcement source.

Source: [`apps/web/src/lib/announcement-cache.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/announcement-cache.ts)

## Data Model

`StoredAnnouncement` is a versioned envelope:

| Field | Meaning |
| --- | --- |
| `v` | Storage schema version, currently `1`. |
| `announcement` | An upstream `Announcement`, or `null` when the hub answered that none is active. |
| `surface` | The `AnnouncementSurface` that received the answer. |
| `storedAt` | Fetch-answer time in milliseconds. |

The record is stored under `of.announcement.last` and is usable for seven days. Future timestamps, malformed JSON, unknown versions, invalid envelopes, and blocked storage are treated as cache misses.

## Architecture

```mermaid
flowchart LR
    Hook["Active Announcement Hook"] --> Store["storeAnnouncement"]
    Store --> Storage["Browser localStorage"]
    Storage --> Read["readStoredAnnouncement"]
    Storage --> Seed["announcementSeedScript"]
    Seed --> Root["Document Root Seed"]
    Root --> Bar["Announcement Bar Layout"]
```

## Runtime Helpers

### `readStoredAnnouncement`

Reads and validates the persisted envelope. It returns a fresh `StoredAnnouncement`, including a meaningful `announcement: null`, or `undefined` when nothing usable is stored. The optional `now` argument makes TTL checks deterministic in tests.

### `storeAnnouncement`

Serializes the latest answer, surface, and timestamp. It stores negative answers as `null` rather than deleting the record, preventing an older campaign from being seeded while the current answer is known to be empty. Storage exceptions are swallowed so private mode or quota restrictions do not break rendering.

### `announcementSeedScript`

Returns a self-contained script for the document head. Before paint it checks freshness, announcement identity, surface eligibility, excluded paths, and dismissal state. Path patterns are tested against both the original pathname and a trailing-slash-normalized pathname. Invalid patterns are ignored individually.

When eligible, the script sets `data-announcement` on the document root and copies `background_color` to `--announcement-seed-bg`. The shell can then reserve the bar's height before the interactive bar mounts.

## Dismissal And Compatibility Rules

The script checks the platform-specific dismissal cookie or localStorage entry, falls back to another platform suffix when necessary, and finally checks the legacy per-announcement key. A matching announcement ID suppresses the seed. The cache's checks intentionally mirror the upstream announcement-bar library.

The persisted key is additive and versioned: older bundles ignore it, and future readers can reject incompatible records safely. The cache has no cross-device synchronization.

## Flow

```mermaid
flowchart TD
    Start["Page Load"] --> Valid{"Fresh Valid Record?"}
    Valid -->|"No"| Query["Wait for Normal Query"]
    Valid -->|"Yes"| Eligible{"Announcement Eligible?"}
    Eligible -->|"No"| Query
    Eligible -->|"Yes"| Reserve["Set Root Seed and Reserve Space"]
    Query --> Answer["Query Returns Answer"]
    Reserve --> Answer
    Answer --> Persist["Persist Latest Answer"]
    Persist --> Mount["Mount Current Bar"]
```

## Integration And Testing

The root layout emits the generated script, while the active announcement hook reads and writes the cache. Tests should cover absent, malformed, future, expired, `null`, surface-mismatched, excluded-path, dismissed, and storage-blocked cases. Keep the pre-paint rules synchronized with the mounted bar implementation.

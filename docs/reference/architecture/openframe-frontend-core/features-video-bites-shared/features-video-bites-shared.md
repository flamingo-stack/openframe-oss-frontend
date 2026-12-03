# Features Video Bites Shared

The Features Video Bites Shared module is a server-safe data and ordering layer for video-bite surfaces. It defines the canonical public title, the normalized author profile used by bite overlays, adapters for program-item hosts, and null-safe comparators for recent and featured content.

The module is published by the `@flamingo-stack/openframe-frontend-core` artifact and is implemented in the [video-bites-shared source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/video-bites-shared.ts). It intentionally has no React imports and no client directive, allowing server-side data access code to use the same mapping and sorting rules as client-side video-bite components.

## Purpose And Scope

Features Video Bites Shared provides the single source of truth for data transformations that must remain consistent across several video surfaces:

- It exposes `DEFAULT_VIDEO_BITES_TITLE`, whose value is `Key Moments`.
- It converts profile rows and hydrated author records into `VideoBiteStripProfile` values.
- It selects an internal program author before falling back to a provider-synced host.
- It sorts `VideoTeaser` values by creation time or featured-recency time.
- It keeps public author payloads limited to identity fields and excludes email data.
- It can be imported without loading the client-only strip or video-player dependency graph.

This module does not render cards, play media, fetch records, or manage React state. Rendering belongs to the video-bite display and strip components; this module supplies their shared data contract and deterministic helpers.

## Architectural Position

The module is a leaf in the frontend-core package. It depends on the `VideoTeaser` type from the video-processing types, while consumers such as the video-bite strip, featured-content data access layer, and administrative editor can share its transformations without duplicating them.

```mermaid
flowchart LR
    Types["Video Processing Types"] --> Shared["Features Video Bites Shared"]
    Shared --> Strip["Video Bites Strip"]
    Shared --> Display["Video Bites Display"]
    Shared --> Featured["Featured Video Bites Data Layer"]
    Shared --> Admin["Hub Admin Editor"]
    Strip --> Client["Client Video Surface"]
    Featured --> Server["Server Data Surface"]
```

The important boundary is between shared data logic and client-only presentation:

- Server consumers can import the shared subpath without pulling client-only media code into a server bundle.
- Client consumers reuse the same profile adapter and comparators instead of defining parallel versions.
- `VideoBiteStripProfile` is deliberately compatible with the profile shape expected by the overlay's user display.

## Exported Contract

### Default Video Bites Title

`DEFAULT_VIDEO_BITES_TITLE` is the canonical title for the unified video-bites section. Its current value is `Key Moments`. Consumers should use this export rather than defining a local section title, so the strip and other surfaces remain consistent.

### Video Bite Strip Profile

`VideoBiteStripProfile` is the normalized overlay profile:

| Field | Type | Meaning |
| --- | --- | --- |
| `name` | `string` | Required display name. |
| `avatarUrl` | `string \| null` | Optional avatar URL. |
| `subtitle` | `string \| null` | Optional job title or fallback subtitle. |

A profile is only valid when a non-empty name exists. The adapter returns `null` rather than a profile with an empty name, allowing callers to apply an explicit fallback.

### Program Author Reference

`ProgramAuthorRef` is the client-safe subset of an author record that can be hydrated onto podcast episodes and webinars:

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string \| null` | Author or profile identifier. |
| `full_name` | `string \| null` | Author display name. |
| `avatar_url` | `string \| null` | Author avatar URL. |
| `job_title` | `string \| null` | Author job title. |

The shape intentionally excludes `email`, because program items can be serialized into public payloads.

## Profile Normalization

### `toStripProfile`

`toStripProfile` is the canonical profile adapter. It accepts a profile-like object with database-oriented field names and returns the display-oriented `VideoBiteStripProfile` shape.

The mapping rules are:

1. If the input is absent, null, or has no truthy `full_name`, return `null`.
2. Copy `full_name` to `name`.
3. Copy `avatar_url` to `avatarUrl`, preserving an explicit null when no avatar exists.
4. Use `job_title` for `subtitle`.
5. If `job_title` is absent, use the optional `fallbackSubtitle`.
6. If neither subtitle is available, return `subtitle: null`.

```typescript
const profile = toStripProfile(author, 'Guest speaker')

if (profile) {
  // profile.name is always non-empty
  // profile.avatarUrl and profile.subtitle may be null
}
```

The function does not trim or otherwise rewrite the name. Its responsibility is presence validation and field-name normalization, not content cleanup.

### `programItemToStripProfile`

`programItemToStripProfile` adapts a program item whose author information may come from two sources. It applies this precedence order:

1. Use the internal author from the `author_id` to `profiles` relationship.
2. If that author has no name, use the first provider-synced host.
3. If neither source has a name, return `null`.

The first host is treated as the primary provider host. Host roles are not used as display subtitles because provider role values are raw enums rather than user-facing copy.

```mermaid
flowchart TD
    Item["Program Item"] --> Author["Internal Author"]
    Author --> HasName{"Has Name?"}
    HasName -->|"Yes"| AuthorProfile["Return Author Profile"]
    HasName -->|"No"| FirstHost["Read First Provider Host"]
    Item --> FirstHost
    FirstHost --> HostName{"Has Host Name?"}
    HostName -->|"Yes"| HostProfile["Return Host Profile"]
    HostName -->|"No"| Missing["Return Null"]
```

This precedence makes the internal profile the authoritative identity when it is available, while still allowing provider-only program records to display a host.

## Ordering Helpers

### `sortBitesByCreatedAtDesc`

`sortBitesByCreatedAtDesc` orders `VideoTeaser` values from newest to oldest using `created_at`.

- A bite with a date precedes a bite without a date.
- Two bites without dates compare equally.
- When both dates exist, the later timestamp precedes the earlier timestamp.
- The comparator does not mutate the input collection by itself; callers should sort a copy when preserving the original order matters.

```typescript
const newestFirst = [...bites].sort(sortBitesByCreatedAtDesc)
```

Missing dates sort last so incomplete records do not displace dated records in recent-content surfaces.

### `sortBitesByFeaturedAtDesc`

`sortBitesByFeaturedAtDesc` orders featured bites from most recently featured to least recently featured using `featured_at`.

- A bite with a feature timestamp precedes a bite without one.
- Two missing timestamps compare equally.
- The later feature timestamp precedes the earlier one.
- The comparator does not fall back to `created_at`.

The lack of a creation-date fallback is intentional. Featured surfaces use the administrative feature action as their ranking signal. Falling back to creation time could make an older bite disappear behind newer content after the surface cap is reached, making a later feature action appear ineffective.

```mermaid
flowchart LR
    Bites["Video Teasers"] --> FeaturedSort["Sort By Featured At Descending"]
    FeaturedSort --> MissingLast["Missing Feature Stamps Last"]
    MissingLast --> Cap["Apply Featured Surface Cap"]
    Cap --> Surface["Featured Strip Or Aggregation"]
```

Pre-existing featured records were backfilled with feature timestamps, so normal featured ranking does not need a creation-date fallback. A missing stamp is treated as stale or incomplete data and is placed last.

## Data Flow Across Surfaces

The shared helpers are used at different stages of the video-bite lifecycle:

```mermaid
sequenceDiagram
    participant Source as "Program Or Video Source"
    participant Mapper as "Features Video Bites Shared"
    participant Sorter as "Surface Data Layer"
    participant View as "Video Bite Surface"
    Source->>Mapper: "Provide author and host fields"
    Mapper-->>Sorter: "Return normalized profile or null"
    Source->>Sorter: "Provide VideoTeaser records"
    Sorter->>Mapper: "Select created or featured comparator"
    Mapper-->>Sorter: "Return deterministic ordering"
    Sorter->>View: "Render ordered bite data"
```

The module does not decide which surface is being built. The caller selects the comparator appropriate to the product intent:

- Use `sortBitesByCreatedAtDesc` for recent or chronological bite lists.
- Use `sortBitesByFeaturedAtDesc` for explicitly featured aggregations and strips.

## Server-Safety And Packaging

The source file is designed as a server-safe leaf:

- It has no React imports.
- It has no `use client` directive.
- Its only runtime-independent dependency is the imported `VideoTeaser` type.
- It is published as its own package subpath.
- Client-side modules can re-export its definitions, but they should not redefine them.

This packaging prevents server-side consumers from importing the client-only video strip and Mux player graph merely to access a title, adapter, or comparator.

## Usage Guidance

### Choosing A Profile Adapter

Use `toStripProfile` when the caller already has a profile-shaped object. Use `programItemToStripProfile` when the caller has a program item with an internal author and provider hosts.

Do not hand-roll mappings such as `full_name` to `name` or choose a host independently. Centralizing those decisions preserves author precedence, null behavior, and public-payload constraints.

### Choosing An Ordering Comparator

Choose the comparator based on the meaning of the surface rather than the age of the underlying record:

| Surface intent | Comparator |
| --- | --- |
| Recent bites | `sortBitesByCreatedAtDesc` |
| Featured bites | `sortBitesByFeaturedAtDesc` |

Always use a copied array when the source array is shared:

```typescript
const ordered = [...inputBites].sort(sortBitesByFeaturedAtDesc)
```

### Handling Null Results

A null profile is a supported result, not an error. Callers should provide a fallback display path, omit the overlay, or use another available identity source. They should not convert null into an empty-name profile.

## Invariants And Maintenance Rules

The following invariants are part of the module's contract:

1. `toStripProfile` is the single source of truth for profile conversion.
2. Missing author names produce `null`, never `{ name: '' }`.
3. Internal authors take precedence over provider hosts.
4. Only the first provider host is considered by `programItemToStripProfile`.
5. Provider host roles are not rendered as subtitles.
6. Public author references do not include email addresses.
7. Missing dates sort after dated records.
8. Featured ordering uses `featured_at` only and never silently falls back to `created_at`.
9. Shared definitions must not be duplicated in strip, display, or server data-access modules.
10. Changes to exported shapes or comparator semantics should be reviewed together with all video-bite surfaces.

## Troubleshooting

### A Profile Overlay Is Missing

Check whether `full_name` or the provider host's `name` is absent. The adapters intentionally return `null` in that case. Also verify that the program item includes the expected internal author or a non-empty first host.

### A Provider Host Appears Instead Of The Internal Author

The internal author is used only when its `full_name` is truthy. A null or empty internal name causes the adapter to fall back to the first host by design.

### A Featured Bite Is Ranked Unexpectedly

Inspect `featured_at`, not `created_at`. Featured surfaces use the feature timestamp, and missing feature stamps sort last. A missing value may indicate a stale producer or incomplete migration data.

### A Server Bundle Includes Client Video Code

Import the dedicated server-safe video-bites-shared subpath rather than importing a client strip, player, or broad client-oriented barrel solely for shared helpers.

## Summary

Features Video Bites Shared keeps video-bite identity, title, and ordering behavior consistent across server and client surfaces. Its small API is deliberately policy-heavy: profile absence is explicit, internal authors win over provider hosts, public payloads avoid email data, and featured content is ranked by the moment it was featured rather than when it was created.

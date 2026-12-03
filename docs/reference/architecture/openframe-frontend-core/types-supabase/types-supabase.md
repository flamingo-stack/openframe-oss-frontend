# Types Supabase

The Types Supabase module provides the TypeScript contract for the Supabase-backed data used by OpenFrame frontend applications. It describes the public database schema, row shapes, insert and update payloads, JSON values, and relationship metadata for announcement assets, announcements, Slack data, media and event content, contributor statistics, vendor GitHub statistics, and walkthrough videos.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` library consumed by this repository's web application. The authoritative source is [`openframe-frontend-core/src/types/supabase.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/supabase.ts).

## Purpose And Scope

Types Supabase is a generated-schema-style type layer rather than a database client or repository. It does not open connections, execute queries, validate runtime data, or implement authorization. Its responsibilities are to:

- Represent the `public` Supabase schema in TypeScript.
- Distinguish persisted rows from create and partial-update payloads.
- Preserve nullable database fields and database-managed defaults.
- Expose relationship metadata for consumers that need typed relation information.
- Provide reusable `Tables`, `TablesInsert`, and `TablesUpdate` helpers.
- Keep JSON columns typed as recursive JSON instead of falling back to `unknown`.

The current schema declares twelve tables and no views, functions, enums, or composite types.

## Architecture Overview

The module sits at the boundary between application features and the shared frontend library. Feature code supplies query parameters or maps returned records into presentation models; a Supabase adapter or API layer performs the actual I/O.

```mermaid
flowchart LR
    App["OpenFrame Web Application"] --> Core["OpenFrame Frontend Core"]
    Core --> Types["Types Supabase"]
    Types --> Schema["Database public Schema"]
    App --> Adapter["Supabase or API Adapter"]
    Adapter --> Schema
    Types -.->|"Compile-time contracts"| Adapter
```

### Module Boundaries

| Boundary | Responsibility |
| --- | --- |
| `Database` | Describes the complete `public` schema and each table's row, insert, update, and relationship metadata. |
| `Tables` | Extracts a row type for a table or view. |
| `TablesInsert` | Extracts the insert payload type for a table. |
| `TablesUpdate` | Extracts the update payload type for a table. |
| `Json` | Models JSON-compatible scalar, object, array, and null values. |
| Supabase or API adapter | Executes reads and writes using the contracts; this module does not perform I/O. |
| Feature presentation models | Convert database-oriented records into UI-specific shapes where needed. |

## Schema Organization

The schema is nested as `Database.public.Tables`. The `public` schema also reserves explicit empty maps for views, functions, enums, and composite types. This makes the type compatible with consumers that expect the conventional Supabase generated schema shape while accurately communicating that those object categories are currently absent.

```mermaid
flowchart TD
    Database["Database"] --> Public["public schema"]
    Public --> Tables["Tables"]
    Public --> Views["Views: none"]
    Public --> Functions["Functions: none"]
    Public --> Enums["Enums: none"]
    Public --> Composite["Composite types: none"]
    Tables --> Content["Announcements and assets"]
    Tables --> Slack["Slack channels, messages, and users"]
    Tables --> Media["Podcasts, webinars, and events"]
    Tables --> Video["Walkthrough videos"]
    Tables --> Analytics["Contributor and vendor statistics"]
```

## Table Catalog

### Announcement Tables

#### `announcements`

Stores announcement content and publication state.

- Required row values include `id`, `title`, and `description`.
- `background_color`, `icon_url`, `icon_name`, `created_by`, timestamps, and `is_active` are nullable.
- Insert payloads require `title` and `description`; the remaining fields are optional.
- Updates are fully partial, so each field may be omitted.

#### `announcement_assets`

Stores files associated with announcements.

- Required row values include `id`, `file_name`, `file_size`, `file_url`, `mime_type`, and `upload_path`.
- `announcement_id` is nullable and has a many-to-one relationship to `announcements.id`.
- `created_at` is nullable and optional on insert and update.
- Insert payloads allow the database to supply `id`; update payloads make every field optional.

The relationship is represented by `announcement_assets_announcement_id_fkey`. The type metadata marks it as not one-to-one.

### Slack Tables

#### `slack_channels`

Represents synchronized Slack channels.

- `channel_id` and `name` are required for rows and inserts.
- `display_name`, archive and privacy flags, member count, purpose, topic, and timestamps are nullable.
- `id` is optional for inserts and updates, allowing database-generated identifiers.

#### `slack_messages`

Represents synchronized Slack messages and thread metadata.

- Required identity fields are `channel_id`, `message_id`, and `user_id`.
- Message content, subtype, permalink, timestamps, deletion state, star state, reply count, and parent or thread identifiers are nullable.
- `edited_timestamp` and `timestamp` use numeric values, while persistence timestamps use strings.
- `channel_id` references `slack_channels.channel_id`.
- `user_id` references `slack_users.user_id`.

Both relationships are marked as many-to-one in the schema metadata.

#### `slack_users`

Represents synchronized Slack users.

- Required identity fields are `user_id` and `username`.
- Profile, status, role, deletion, timezone, and timestamp fields are nullable.
- `id` is optional for inserts and updates.
- The model distinguishes administrative, owner, bot, and deleted states through nullable booleans rather than a single enum.

### Media And Event Tables

#### `podcast_episodes`

Represents synchronized Podbean podcast episodes.

- Required fields are `podbean_episode_id`, `podbean_podcast_id`, and `title`.
- Descriptions, media URLs, media type, duration, status, publication and synchronization timestamps, deletion state, and hosts are optional or nullable.
- `hosts` is a `Json` value, allowing the upstream provider's structured host data to evolve without changing this module's scalar model.

#### `webinars`

Represents synchronized Livestorm webinars.

- Required fields are `livestorm_event_id`, `title`, and `start_at`.
- `end_at`, `timezone`, registration and video URLs, hosts, deletion state, synchronization timestamps, and persistence timestamps are nullable or optional in writes.
- `hosts` is modeled as `Json`.

#### `luma_events`

Represents synchronized Luma events.

- Required fields are `luma_api_id` and `name`.
- Event timing, URLs, visibility, location, attendance, synchronization state, and timestamps are nullable.
- `geo_address` and `registration_questions` use `Json`.
- `tags` is a nullable array of strings.
- Geographic coordinates use numeric values.

### Walkthrough And Analytics Tables

#### `walkthrough_videos`

Stores walkthrough-video content and derived media.

- Required row fields include `id`, `platform_id`, `title`, `status`, `video_bites`, `position`, `created_at`, and `updated_at`.
- `id` is explicitly `never` in both insert and update payloads. Consumers must not provide or modify it through these payload types.
- `position` is constrained to the string union `'left' | 'right'`.
- `video_bites`, `config`, and transcript word data use `Json`.
- The record includes source video, thumbnail, transcript, subtitle, highlight-video, and author metadata.
- `platform_id` has a one-to-one relationship to `platforms.id`, represented by `walkthrough_videos_platform_id_fkey`.

The relationship metadata is useful to typed query builders and schema-aware tooling, even though the referenced `platforms` table is not declared in this file's `public.Tables` map.

#### `mlg_contributors`

Stores contributor statistics synchronized for a language or repository configuration.

- Required fields include `commits`, `forks_given`, `forks_received`, `language_id`, `language_repos`, `last_synced_at`, `login`, `social_links`, `stars_given`, `stars_received`, and `synced_config_id`.
- Profile, location, city, and activity fields may be nullable.
- `social_links` is required at the row level and uses `Json`.
- Insert defaults make counters and synchronization timestamps optional, while identity and configuration fields remain required.

#### `vendor_github_stats`

Stores GitHub-derived statistics for a vendor.

- Required fields are `id` and numeric `vendor_id`.
- Stars, forks, commits, license, last-commit timestamp, and persistence timestamps are nullable.
- Insert and update payloads allow all fields to be omitted except `vendor_id` on insert.

## Type Extraction Helpers

### `Database`

`Database` is the root schema contract. Its `public.Tables` member contains table definitions, and each table definition has four standard members:

- `Row`: the shape returned from a read.
- `Insert`: the shape accepted when creating a record.
- `Update`: the partial shape accepted when updating a record.
- `Relationships`: foreign-key metadata when relationships are known.

### `Tables`

`Tables` extracts a row type from the default schema or from an explicitly selected schema-shaped option. The default form is intended for common application code:

```typescript
type Announcement = Tables<'announcements'>
type SlackMessage = Tables<'slack_messages'>
```

The helper also supports the schema option form, which preserves a path for multi-schema consumers:

```typescript
type PublicAnnouncement = Tables<{ schema: 'public' }, 'announcements'>
```

The conditional type includes both tables and views in its lookup. Since this schema declares no views, the current useful values resolve from `public.Tables`.

### `TablesInsert`

`TablesInsert` extracts the table-specific insert contract:

```typescript
type NewAnnouncement = TablesInsert<'announcements'>
type NewPodcastEpisode = TablesInsert<'podcast_episodes'>
```

This keeps database-generated or defaultable fields optional while retaining required business fields such as announcement title and description.

### `TablesUpdate`

`TablesUpdate` extracts the table-specific update contract:

```typescript
type AnnouncementPatch = TablesUpdate<'announcements'>
type SlackUserPatch = TablesUpdate<'slack_users'>
```

Update fields are optional, which supports patch-style mutations. The exception is intentional schema behavior: `walkthrough_videos.id` is `never`, preventing callers from changing that identifier.

## JSON And Nullability Model

The recursive `Json` type accepts:

- Strings, numbers, booleans, and `null`.
- Objects whose values are JSON values or `undefined`.
- Arrays of JSON values.

This type is used for provider-defined or structured fields such as hosts, geographic addresses, registration questions, social links, video configuration, transcript word data, and video bites. It is compile-time guidance only; runtime validation remains the responsibility of the API or application boundary.

Nullable fields use an explicit union such as `string | null`. Optional insert and update properties use `?`, and may themselves include `null`. These distinctions are important:

| Type shape | Meaning |
| --- | --- |
| `field: string` | A returned row must contain a string. |
| `field: string | null` | A returned row contains the field, but its database value may be null. |
| `field?: string` | A write payload may omit the field. |
| `field?: string | null` | A write payload may omit the field or explicitly write null. |
| `id?: never` | The write contract forbids callers from supplying the field. |

## Read, Insert, And Update Flow

```mermaid
sequenceDiagram
    participant Feature as Feature Code
    participant Adapter as Data Adapter
    participant Supabase as Supabase API
    Feature->>Adapter: Build typed query or payload
    Adapter->>Supabase: Read or write public table
    Supabase-->>Adapter: Row or mutation result
    Adapter-->>Feature: Database row typed with Tables
```

A typical usage pattern is:

1. Select the row type with `Tables<'table_name'>`.
2. Use `TablesInsert<'table_name'>` for create operations.
3. Use `TablesUpdate<'table_name'>` for patch operations.
4. Treat nullable response fields explicitly.
5. Convert provider-specific `Json` values at the application boundary when a feature needs a narrower shape.

## Relationship Model

The declared relationships are concentrated in the announcement, Slack, and walkthrough domains.

```mermaid
flowchart TD
    Announcement["announcements"] -->|"id"| Asset["announcement_assets.announcement_id"]
    Channel["slack_channels"] -->|"channel_id"| MessageChannel["slack_messages.channel_id"]
    User["slack_users"] -->|"user_id"| MessageUser["slack_messages.user_id"]
    Platform["platforms"] -->|"id"| Walkthrough["walkthrough_videos.platform_id"]
```

The relationship arrays are metadata, not runtime joins. A query must still request the required relation, and an adapter must still handle missing or filtered related records.

## Integration With Feature Domains

Types Supabase is shared by several conceptual areas represented elsewhere in the frontend core library:

- Announcement presentation and management can use `announcements` and `announcement_assets`.
- Slack community and message views can use the Slack table contracts.
- Program and event experiences can use podcast, webinar, and Luma event records.
- Walkthrough and video experiences can use `walkthrough_videos` and its JSON media fields.
- Contributor and vendor views can use `mlg_contributors` and `vendor_github_stats`.

Those feature modules may define richer view models, labels, filtering behavior, or API response types. Types Supabase should remain focused on the persisted schema contract and should not absorb presentation-only fields.

## Design Constraints And Maintenance Guidance

### Preserve Generated-Schema Conventions

Keep the `Row`, `Insert`, `Update`, and `Relationships` structure consistent across tables. Consumers and Supabase-oriented tooling commonly depend on these names.

### Keep Database Nullability Accurate

Do not replace nullable fields with non-nullable fields for convenience. Instead, normalize values in a feature adapter or presentation model. A schema change should update all three relevant shapes when it affects reads and writes.

### Treat JSON As an Explicit Boundary

Use `Json` for provider-controlled structured data unless the database contract guarantees a stable narrower structure. Narrow the value after retrieval with a feature-specific type guard or parser rather than changing the shared schema type speculatively.

### Review Relationship Metadata With Migrations

When a foreign key is added, removed, renamed, or changes cardinality, update its `Relationships` entry. Relationship metadata should match the database migration, including the referenced table and columns.

### Respect Database-Managed Identifiers

Do not work around `never` fields in write payloads. For `walkthrough_videos`, the type intentionally prevents callers from supplying or changing `id`.

## Limitations

- The module contains compile-time types only; it does not provide a Supabase client.
- The module does not encode row-level security, authentication, authorization, or migration history.
- Empty `Views`, `Functions`, `Enums`, and `CompositeTypes` maps mean no such objects are represented in this snapshot; they do not document every object that may exist in an external database instance.
- JSON fields are structurally permissive and require runtime checks before feature-specific use.
- Relationship metadata does not guarantee that a related row is present in every query result.

## Source Reference

The source file for this module is maintained in the OpenFrame frontend core library:

- [`supabase.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/supabase.ts)

The OpenFrame OSS Frontend application consumes this library's published frontend-core artifact. Types Supabase therefore belongs to the shared library contract even when its types are used by application features in this repository.

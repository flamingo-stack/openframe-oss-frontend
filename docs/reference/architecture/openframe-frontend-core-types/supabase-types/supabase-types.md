# Supabase Types

The Supabase Types module is the TypeScript contract for the `public` schema used by OpenFrame's frontend core library. It models the database tables that support announcements, Slack data, media and event content, contributor synchronization, and vendor GitHub statistics. The module is schema-only: it does not create a Supabase client, execute queries, validate runtime input, or define database functions.

The implementation is supplied by the OpenFrame OSS Library package `@flamingo-stack/openframe-frontend-core` and is consumed by applications in this repository through that library. The source of truth for the definitions documented here is [`supabase.ts` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/supabase.ts).

## Purpose and Scope

Supabase Types provides four layers of type information:

- `Database` describes the complete typed Supabase schema.
- `Database['public']['Tables']` contains table-specific `Row`, `Insert`, `Update`, and relationship metadata.
- `Tables<TableName>` extracts the persisted row shape for a table.
- `TablesInsert<TableName>` and `TablesUpdate<TableName>` extract write payload shapes for inserts and updates.

The schema currently defines eleven public tables, no views, no database functions, no enums, and no composite types. The shared `Json` type represents JSON values stored in metadata and content fields.

## Architecture Overview

Supabase Types sits between the generated database schema and application features. Feature code consumes extracted row and write types rather than duplicating column definitions.

```mermaid
flowchart LR
    SupabaseSchema["Supabase public schema"] --> GeneratedContract["Database contract"]
    GeneratedContract --> TableExtractors["Tables, TablesInsert, TablesUpdate"]
    TableExtractors --> FrontendLibrary["OpenFrame frontend core"]
    FrontendLibrary --> WebApplication["OpenFrame web application"]
    FrontendLibrary --> FeatureTypes["Feature and API types"]
    FeatureTypes --> UIAndServices["UI components and data services"]
```

The module is part of the `openframe-frontend-core` types surface rather than an application-specific service. That placement lets shared hooks, components, and API adapters agree on database-shaped data while keeping query implementation outside this module.

## Type Model

### Shared JSON Values

The internal `Json` type supports the values that can be stored in JSON-capable columns:

- Primitive strings, numbers, booleans, and `null`.
- Nested objects whose values are JSON values or `undefined`.
- Arrays of JSON values.

It is used by fields such as podcast hosts, webinar hosts, Luma event locations and registration questions, contributor social links, and video processing metadata.

### Database Root

`Database` exposes one schema, `public`, with the following shape:

```typescript
Database = {
  public: {
    Tables: /* eleven table contracts */
    Views: {}
    Functions: {}
    Enums: {}
    CompositeTypes: {}
  }
}
```

Each table contract separates three operations:

- `Row`: values returned from a select operation. Required database columns remain required, while nullable columns are represented with `null`.
- `Insert`: values accepted when creating a record. Generated identifiers and timestamps are commonly optional.
- `Update`: partial values accepted when changing a record. Columns are generally optional, while their nullability is preserved.
- `Relationships`: foreign-key metadata used by typed query tooling and schema introspection.

### Generic Extractors

The module defines a `DefaultSchema` alias for the `public` schema and uses conditional types to extract table shapes.

`Tables<TableName>` accepts a table name from the default schema and returns that table's `Row` type. It also accepts an options object with a `schema` property, allowing the same pattern to address another schema if one is later added to `Database`.

`TablesInsert<TableName>` and `TablesUpdate<TableName>` follow the same default-schema and explicit-schema pattern, but extract `Insert` and `Update` respectively. These helpers return `never` when the selected database member does not expose the requested shape.

```typescript
type Announcement = Tables<'announcements'>
type NewAnnouncement = TablesInsert<'announcements'>
type AnnouncementPatch = TablesUpdate<'announcements'>
```

The helpers are compile-time utilities only. They do not transform values, apply defaults, or check whether a record exists.

## Table Catalog

### Announcement Tables

#### `announcements`

Represents an announcement displayed to users. Its required row fields are `id`, `title`, and `description`. Optional or nullable fields include `background_color`, `created_at`, `created_by`, `icon_url`, `icon_name`, `is_active`, and `updated_at`.

Insert behavior makes `title` and `description` required while allowing the identifier and other fields to be omitted. Update behavior makes every field optional, enabling partial edits.

#### `announcement_assets`

Stores files associated with an announcement. The row requires `id`, `file_name`, `file_size`, `file_url`, `mime_type`, and `upload_path`; `announcement_id` and `created_at` may be null. Its relationship points from `announcement_id` to `announcements.id` and is not one-to-one.

The insert type makes `id`, `announcement_id`, and `created_at` optional. The update type makes all fields optional.

### Slack Tables

#### `slack_channels`

Represents a synchronized Slack channel. The row requires `channel_id`, `id`, and `name`. It also carries optional channel metadata: creation and update timestamps, display name, archive and privacy flags, member count, purpose, and topic.

`channel_id` and `name` are required for inserts. All update fields are optional.

#### `slack_users`

Represents a synchronized Slack user. The row requires `id`, `user_id`, and `username`. Profile, status, role, activity, and avatar fields are nullable, including `display_name`, `email`, `real_name`, `timezone`, `title`, `status_emoji`, and `status_text`. Administrative and lifecycle flags include `is_admin`, `is_bot`, `is_deleted`, and `is_owner`.

`user_id` and `username` are required for inserts. Updates are partial.

#### `slack_messages`

Represents a synchronized Slack message. The row requires `channel_id`, `id`, `message_id`, and `user_id`; message content and thread metadata are nullable. Numeric timestamps and reply counts are represented as numbers, and deletion, starring, and edit state are nullable fields.

The table declares two relationships:

- `channel_id` references `slack_channels.channel_id`.
- `user_id` references `slack_users.user_id`.

Both relationships are many-to-one from messages to their related channel or user. Inserts require `channel_id`, `message_id`, and `user_id`; updates are partial.

### Media And Event Tables

#### `podcast_episodes`

Stores synchronized Podbean episode metadata. The row requires `id`, `podbean_episode_id`, `podbean_podcast_id`, and `title`. Descriptions, media URLs, media type, duration, publication state, synchronization timestamps, deletion state, and `hosts` are optional or nullable. `hosts` uses `Json`.

The external Podbean identifiers and title are required on insert. The local `id` and synchronization metadata may be omitted. Updates allow partial changes to every field.

#### `webinars`

Stores synchronized Livestorm webinar metadata. The row requires `id`, `livestorm_event_id`, `title`, and `start_at`. End time, timezone, registration and video URLs, description, hosts, deletion state, synchronization timestamps, and audit timestamps are nullable or optional.

Inserts require the Livestorm event identifier, title, and start time. Updates are partial.

#### `luma_events`

Stores synchronized Luma event metadata. The row requires `id`, `luma_api_id`, and `name`. Optional event timing, URLs, location data, visibility, registration questions, tags, guest count, deletion state, and synchronization timestamps are represented explicitly. `geo_address` and `registration_questions` use `Json`, `tags` is a nullable array of strings, and latitude and longitude use numbers.

Inserts require the Luma API identifier and name. All other fields can be omitted or supplied as nullable values. Updates are partial.

#### `walkthrough_videos`

Stores walkthrough video content and generated media associated with a platform. The row requires a numeric `id`, `platform_id`, `title`, `status`, `video_bites`, `position`, `created_at`, and `updated_at`. `position` is restricted to the literal values `'left'` and `'right'`; generated media, transcripts, captions, thumbnails, instructions, and author information are optional or nullable.

The insert type prevents callers from supplying `id` by typing it as `never`. It requires `platform_id` and `title`, defaults `status` and `video_bites` at the type level by making them optional, and permits the remaining fields according to their declared nullability. Updates also prevent `id` changes and make all other fields optional.

Its one-to-one relationship maps `platform_id` to `platforms.id`.

### Synchronization And Analytics Tables

#### `mlg_contributors`

Represents synchronized contributor statistics. The row requires counters and identity fields including `commits`, `created_at`, `forks_given`, `forks_received`, `language_id`, `language_repos`, `last_synced_at`, `login`, `social_links`, `stars_given`, `stars_received`, and `synced_config_id`. Profile and activity fields such as avatar, biography, city, location, name, profile URL, and last activity can be nullable.

Insert fields for counters and synchronization timestamps are optional, while `language_id`, `login`, and `synced_config_id` remain required. `social_links` uses `Json`. Updates make all fields optional.

#### `vendor_github_stats`

Stores GitHub statistics associated with a vendor. The row requires `id` and numeric `vendor_id`. Stars, forks, commits, license, last commit, and audit timestamps are nullable.

Inserts require `vendor_id` and permit the local identifier and statistics to be omitted. Updates are partial.

## Relationship Map

Only three tables declare relationship metadata. The remaining tables have empty relationship arrays.

```mermaid
erDiagram
    ANNOUNCEMENTS ||--o{ ANNOUNCEMENT_ASSETS : "announcement_id references id"
    SLACK_CHANNELS ||--o{ SLACK_MESSAGES : "channel_id references channel_id"
    SLACK_USERS ||--o{ SLACK_MESSAGES : "user_id references user_id"
    PLATFORMS ||--|| WALKTHROUGH_VIDEOS : "platform_id references id"
```

`PLATFORMS` appears in the relationship metadata as the referenced relation for `walkthrough_videos`, but it is not declared as a table in this file. The contract therefore documents the foreign-key target without providing a local `Tables<'platforms'>` extraction in this module.

## Read And Write Flow

The intended use is to select an extracted row type for reads and an extracted insert or update type for writes. Query execution, authentication, and error handling remain responsibilities of the caller.

```mermaid
sequenceDiagram
    participant Feature as "Frontend feature"
    participant Types as "Supabase Types"
    participant Client as "Supabase client"
    participant Store as "Supabase public schema"
    Feature->>Types: Select Tables<'slack_messages'>
    Types-->>Feature: Compile-time Row shape
    Feature->>Client: Build typed select or write request
    Client->>Store: Execute database operation
    Store-->>Client: Row data or database error
    Client-->>Feature: Runtime result
```

For writes, the corresponding extraction is `TablesInsert<TableName>` for creation and `TablesUpdate<TableName>` for partial modification. Optional properties in those types describe what the database contract permits; they do not guarantee that omitted values will receive a particular server-side default.

## Insert And Update Semantics

The generated shapes distinguish database reads from write payloads:

| Operation | Type helper | Typical use | Requiredness behavior |
| --- | --- | --- | --- |
| Read | `Tables<'table'>` | Rendering or transforming a selected row | Mirrors the row contract, including nullable fields |
| Insert | `TablesInsert<'table'>` | Creating a record | Generated fields are often optional; business fields remain required |
| Update | `TablesUpdate<'table'>` | Partial modification | All fields are optional, with nullability preserved |

A nullable property such as `description: string | null` means the database can return `null`. An optional insert property such as `description?: string | null` means a caller may omit it or explicitly provide `null`. These are different concerns and should not be conflated when building forms or API payloads.

## Dependency And Consumer Boundaries

### Upstream Provider

The definitions come from the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core`. The frontend application consumes that artifact at the pinned package preview version recorded for this repository: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

### Local Consumers

The module is most useful to shared frontend code that works with:

- Announcement and asset records.
- Slack channels, users, and messages.
- Podcast episodes, webinars, Luma events, and walkthrough videos.
- Contributor synchronization records and vendor GitHub statistics.

Feature-specific display and API contracts may add presentation fields or reshape these rows. Supabase Types should remain the database boundary; application-specific transformations belong in services, hooks, or feature modules.

## Maintenance And Extension Guidelines

When the database schema changes, update the contract in the OpenFrame OSS Library source and regenerate or review the corresponding types before consuming the change in the frontend application.

When adding a table:

1. Add its `Row`, `Insert`, `Update`, and `Relationships` entries under `Database.public.Tables`.
2. Preserve the distinction between nullable values and optional write properties.
3. Add relationship metadata only for actual foreign keys and preserve one-to-one status.
4. Verify that the table is exposed through the appropriate package export.
5. Update consumers that use `Tables`, `TablesInsert`, or `TablesUpdate` if required fields changed.

When adding another schema, extend `Database` and use the existing `{ schema: ... }` extractor form. The generic helpers are already structured to support schema-qualified table access, but the schema must exist in `Database` before it can be selected by TypeScript.

## Limitations

- The module provides static compile-time contracts, not runtime validation.
- It does not define a Supabase client or connection configuration.
- It does not encode row-level security policies, permissions, triggers, defaults, or database constraints beyond the represented types and relationships.
- JSON fields intentionally retain broad `Json` typing; consumers needing a narrower shape must validate or narrow the value at the application boundary.
- Empty `Views`, `Functions`, `Enums`, and `CompositeTypes` sections indicate that no such members are represented by this contract, not necessarily that the deployed database can never contain them.

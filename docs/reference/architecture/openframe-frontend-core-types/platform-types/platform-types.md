# Platform Types

The Platform Types module defines the shared TypeScript contracts used to identify OpenFrame platform variants, represent platform records from the database, configure platform-aware APIs, populate platform selectors, and report platform-level content statistics. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and consumed by applications in this repository.

Source: [platform.ts in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/platform.ts)

## Purpose and Scope

Platform Types provides a single vocabulary for platform identity and platform-scoped behavior across several frontend concerns:

- **Platform identity:** A closed union of supported platform names.
- **Deployment identity:** A derived union for deployable application types.
- **Database representation:** A record shape for rows in the `platforms` table.
- **API presentation:** A normalized configuration shape for platform-facing API responses.
- **Selection controls:** A compact option shape for dropdowns and filters.
- **Filtering:** A shared type for a specific platform or an all-platforms view.
- **Compatibility:** A legacy union retained for older callers.
- **Reporting:** A statistics shape for platform content counts and availability.

The module contains types and interfaces only. It does not perform validation, persistence, transformation, rendering, or network requests.

## Module Architecture

Platform Types separates platform data into layers. The database layer retains operational and integration fields, the API layer exposes display-oriented values, and the UI layer reduces the shape to what selectors require.

```mermaid
flowchart TD
    PlatformName["Platform Name"] --> PlatformAppType["Platform App Type"]
    PlatformName --> PlatformRecord["Platform Record"]
    PlatformName --> PlatformFilter["Platform Filter"]
    PlatformName --> LegacyPlatform["Legacy Platform"]
    PlatformName --> PlatformStats["Platform Stats"]
    PlatformRecord --> PlatformConfig["Platform Config"]
    PlatformName --> PlatformOption["Platform Option"]
    PlatformConfig --> ApiConsumers["Platform Aware API Consumers"]
    PlatformOption --> FilterControls["Dropdowns and Filters"]
    PlatformStats --> ContentReporting["Content Reporting"]
```

## Type Inventory

| Type | Kind | Primary Role |
| --- | --- | --- |
| `PlatformName` | String union | Canonical identity for every supported platform or content scope |
| `PlatformAppType` | Derived string union | Deployable application types, excluding `universal` |
| `PlatformRecord` | Interface | Database platform row and platform runtime metadata |
| `PlatformConfig` | Interface | API-facing platform configuration |
| `PlatformOption` | Interface | Dropdown and filter option |
| `PlatformFilter` | String union | A platform selection or the all-platforms sentinel |
| `LegacyPlatform` | String union | Backward-compatible subset of older platform names |
| `PlatformStats` | Interface | Platform content counts and active status |

## Platform Identity

### Platform Name

`PlatformName` is the canonical platform identifier. It includes both product platforms and hub or content-scope names:

```typescript
type PlatformName =
  | 'openmsp'
  | 'opensec'
  | 'tmcg'
  | 'flamingo'
  | 'universal'
  | 'marketing-hub'
  | 'product-hub'
  | 'revenue-hub'
  | 'people-hub'
  | 'coding-hub'
  | 'security-hub'
  | 'investment-hub'
  | 'openframe'
  | 'company-hub'
  | 'mlg';
```

The union provides compile-time protection against arbitrary platform strings. Consumers should use these exact lowercase values when assigning platform identity, building requests, or comparing platform scope.

### Platform App Type

`PlatformAppType` is derived from `PlatformName` with `universal` removed:

```typescript
type PlatformAppType = Exclude<PlatformName, 'universal'>;
```

`universal` represents a content scope rather than a deployable application. The distinction is important for application configuration and platform-access seed data: deployable app maps can use `PlatformAppType` without accidentally treating the universal content scope as an application.

When a new platform is added to `PlatformName`, application configuration and platform-access wiring must also be updated. The type is intentionally designed to expose those omissions as compile-time failures where the alias is used.

## Database Platform Model

`PlatformRecord` represents a row from the database `platforms` table. It combines identity, display metadata, lifecycle flags, content-serving behavior, activity policy, chat configuration, and timestamps.

### Identity and Display Fields

| Field | Type | Description |
| --- | --- | --- |
| `id` | `string` | Required database identifier for the platform row |
| `name` | `PlatformName` | Canonical platform name |
| `display_name` | `string` | Human-readable platform name |
| `description` | `string \| undefined` | Optional platform description |

`name` is constrained to the canonical union, while `display_name` remains free-form so presentation text can evolve without changing identity values.

### Lifecycle and Content Scope

| Field | Type | Description |
| --- | --- | --- |
| `is_active` | `boolean` | Whether the platform is active |
| `is_internal` | `boolean` | Whether the platform is an internal administrative platform rather than public-facing |
| `serves_all_content` | `boolean` | Whether content data access should return rows for all platforms |
| `content_of_platform_id` | `string \| null \| undefined` | The platform whose content is served, or null when the platform serves its own content |
| `tracks_activity` | `boolean` | Whether activity tracking and HubSpot synchronization apply to principals on the platform |

`serves_all_content` and `is_internal` represent separate concepts. A universal-viewer behavior is controlled by `serves_all_content`; it is not inferred from internal status. Likewise, activity tracking is controlled by `tracks_activity`, rather than being inferred from `is_internal`.

### Chat Configuration

The chat fields are optional because only platforms that host a chat surface need to populate them:

| Field | Type | Description |
| --- | --- | --- |
| `chat_source_id` | `string \| null \| undefined` | Documentation source binding for the chat surface |
| `chat_source_rag_tables_version` | `number \| null \| undefined` | Per-platform RAG table version used for cross-process cache invalidation |
| `chat_enabled` | `boolean \| null \| undefined` | Platform-wide chat kill switch |

The nullable and optional forms allow the type to represent records from different schema states and platforms without requiring chat metadata on every row. `chat_enabled` is documented by the source model as database-backed with a default of `true`, but callers should still account for an absent or null value at the TypeScript boundary.

### Audit Fields

| Field | Type | Description |
| --- | --- | --- |
| `created_at` | `string` | Creation timestamp as represented by the data source |
| `updated_at` | `string` | Last-update timestamp as represented by the data source |

The module does not impose a date parser or a specific timestamp format. Consumers should use the format guaranteed by their data-access layer.

## API Configuration

`PlatformConfig` is the API-oriented representation of a platform. It normalizes identity and display values into fields suitable for API responses and platform configuration consumers.

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Required UUID from the database |
| `value` | `string` | Platform value, documented as the same value as `name` |
| `label` | `string` | Display label, documented as the same value as `display_name` |
| `name` | `string` | Platform name |
| `display_name` | `string` | Human-readable platform name |
| `default_color` | `string` | Default visual color for platform presentation |
| `description` | `string` | Platform description |

Unlike `PlatformRecord`, `PlatformConfig` uses general strings for `value`, `name`, and `display_name`. The source comments establish the expected correspondence between these fields and the database model, but the interface itself does not enforce those equalities. Mapping code is therefore responsible for preserving the relationships.

## UI Selection Options

`PlatformOption` is the smallest platform shape intended for dropdowns and filter controls:

```typescript
interface PlatformOption {
  value: string;
  label: string;
  icon?: ReactNode;
}
```

- `value` is the submitted or selected platform value.
- `label` is the human-readable text shown to the user.
- `icon` is optional and can hold the small platform icon rendered before the label in a filter pill.

The source specifically notes that the all-platforms option has no icon. Because `icon` is a `ReactNode`, the type is presentation-aware and is intended for React UI boundaries rather than persistence or transport payloads.

## Filtering and Compatibility

### Platform Filter

`PlatformFilter` accepts either a canonical platform name or the special `all` sentinel:

```typescript
type PlatformFilter = PlatformName | 'all';
```

This allows filter state to represent both a scoped query and an aggregate view without using an untyped string. The sentinel `all` is a filter instruction, not a platform identity and is therefore not part of `PlatformName`.

### Legacy Platform

`LegacyPlatform` preserves the older three-platform subset:

```typescript
type LegacyPlatform = 'tmcg' | 'openmsp' | 'flamingo';
```

It should be used only where an existing compatibility boundary requires the historical values. New platform-aware code should generally use `PlatformName`, `PlatformAppType`, or `PlatformFilter` according to its purpose.

## Platform Statistics

`PlatformStats` represents aggregate content statistics for one platform:

| Field | Type | Description |
| --- | --- | --- |
| `platform` | `PlatformName` | Canonical platform identity |
| `display_name` | `string` | Human-readable platform name |
| `announcement_count` | `number` | Number of announcements associated with the platform |
| `blog_post_count` | `number` | Number of blog posts associated with the platform |
| `is_active` | `boolean` | Whether the platform is currently active |

The counts are numeric aggregates and are not nullable. A consumer displaying an empty platform should represent no content with zero rather than an absent count.

## Data Relationships

The following flow shows the expected conceptual movement of platform information through the system. The module defines the contracts at each boundary but does not implement the mappings.

```mermaid
flowchart LR
    Database["Platforms Table"] --> Record["Platform Record"]
    Record --> Mapping["Application Mapping"]
    Mapping --> Config["Platform Config"]
    Mapping --> Option["Platform Option"]
    Record --> Scope["Content and Activity Scope"]
    Scope --> Statistics["Platform Stats"]
    Config --> Client["API Consumers"]
    Option --> Controls["Dropdown and Filter Controls"]
    Statistics --> Content["Announcement and Blog Reporting"]
```

## Usage Guidance

### Choosing the Right Type

- Use `PlatformName` when storing or passing a canonical platform identity.
- Use `PlatformAppType` for deployable application configuration and app-type maps.
- Use `PlatformRecord` when working with a database-shaped platform row or runtime platform metadata.
- Use `PlatformConfig` for API configuration objects that include display color and normalized labels.
- Use `PlatformOption` for dropdowns, filter pills, and other selection controls.
- Use `PlatformFilter` for filter state that supports an all-platforms view.
- Use `LegacyPlatform` only at compatibility boundaries with older three-platform integrations.
- Use `PlatformStats` for aggregate content summaries.

### Preserving Scope Semantics

Do not derive content scope from `is_internal`. Use `serves_all_content` to determine whether a platform acts as a universal viewer, and use `content_of_platform_id` to identify a platform whose content is served by another platform. Similarly, use `tracks_activity` to determine activity and HubSpot behavior instead of assuming that all internal platforms should be excluded.

### Handling Optional and Nullable Fields

The chat and content relationship fields on `PlatformRecord` may be missing or null. Consumers should distinguish these states from explicit false or empty values where the behavior matters, especially for `chat_enabled` and `content_of_platform_id`.

### Adding a Platform

Adding a new platform requires more than extending the union. At minimum, review:

1. The `PlatformName` union.
2. Deployable application configuration if the platform is an app type.
3. Platform-access seed data.
4. Database and API mapping logic.
5. UI option and display metadata.
6. Content, activity, and chat behavior.
7. Statistics and filtering paths.

The type-level distinction between `PlatformName` and `PlatformAppType` helps prevent a content-only scope from being treated as a deployable application, but it does not replace runtime configuration or data migrations.

## Design Characteristics and Limitations

- **Compile-time identity safety:** Canonical names are closed unions.
- **Layer-specific shapes:** Database, API, UI, and reporting concerns have separate contracts.
- **React-aware presentation:** `PlatformOption.icon` depends on `ReactNode`.
- **Explicit policy flags:** Content scope, activity tracking, and chat availability are represented independently.
- **Backward compatibility:** The legacy subset remains available without constraining newer platform-aware code.
- **No runtime validation:** Interfaces and unions disappear at runtime. External API and database data still require validation or trusted adapters before being treated as these types.
- **No transformation logic:** The module does not map `PlatformRecord` to `PlatformConfig`, create options, or calculate statistics.

## Source and Ownership

The Platform Types definitions are implemented in the OpenFrame OSS Library rather than in this frontend repository. This repository consumes them through the pinned `@flamingo-stack/openframe-frontend-core` dependency. Changes to the source definitions should therefore be coordinated with all consumers of that shared artifact and with the application configuration and platform-access data that depend on the platform unions.

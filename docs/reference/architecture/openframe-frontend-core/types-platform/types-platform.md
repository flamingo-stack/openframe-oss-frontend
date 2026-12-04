# Types Platform

The Types Platform module defines the shared TypeScript vocabulary for representing OpenFrame platform identities, persisted platform records, API configuration, selector options, and platform-level statistics. It is part of the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by applications that need to present or filter content by platform.

The module is intentionally type-focused. It does not fetch data, validate database rows at runtime, render controls, or own platform branding. Instead, it establishes the contracts that those layers can share.

## Source And Ownership

The module is implemented in the OpenFrame OSS Library at [`openframe-frontend-core/src/types/platform.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/platform.ts).

OpenFrame OSS Frontend consumes the library through the pinned `@flamingo-stack/openframe-frontend-core` package. The source file is therefore the authority for the definitions described here.

## Responsibilities

Types Platform provides five primary contracts and two compatibility aliases:

- `PlatformName` defines the supported platform identity vocabulary.
- `PlatformRecord` models a row from the platforms database table.
- `PlatformConfig` models the normalized platform configuration exposed to an API consumer.
- `PlatformOption` provides the minimal shape needed by dropdowns and filters.
- `PlatformStats` describes platform-scoped content counts and availability.
- `PlatformAppType` narrows platform names to deployable application types.
- `LegacyPlatform` preserves compatibility with the original three-platform vocabulary.

It also documents several important distinctions that consumers must preserve:

- A platform name is not automatically a deployable app type because `universal` is a content scope rather than an application deployment.
- `is_internal` describes administrative or public-facing status; it does not determine whether a platform serves all content.
- `serves_all_content` controls universal content scope independently of internal status.
- `tracks_activity` controls activity tracking and HubSpot synchronization independently of internal status.
- Chat configuration is optional because only platforms hosting a chat surface need chat-specific wiring.

## Architecture Overview

Types Platform sits between persisted platform data and the presentation or API layers that consume normalized platform values.

```mermaid
flowchart LR
    Database["Platforms Table"] --> Record["PlatformRecord"]
    Record --> Config["PlatformConfig"]
    Record --> Stats["PlatformStats"]
    Config --> Selectors["PlatformOption"]
    Names["PlatformName"] --> Record
    Names --> Config
    Names --> Stats
    Names --> AppTypes["PlatformAppType"]
    Legacy["LegacyPlatform"] -.-> Names
```

The arrows represent type relationships and common transformation boundaries, not runtime calls. The module itself contains no transformation functions.

## Platform Identity Model

### PlatformName

`PlatformName` is a string-literal union representing the recognized platform identities:

- `openmsp`
- `tmcg`
- `flamingo`
- `universal`
- `marketing-hub`
- `product-hub`
- `revenue-hub`
- `people-hub`
- `coding-hub`
- `security-hub`
- `openframe`
- `company-hub`
- `mlg`

Using a union instead of an unconstrained string gives consumers compile-time protection against misspelled or unsupported platform keys. The values are suitable for persisted names, routing or configuration keys, and platform-scoped filtering, provided those consumers use the same canonical spelling.

### PlatformAppType

`PlatformAppType` is defined as every `PlatformName` except `universal`:

```typescript
export type PlatformAppType = Exclude<PlatformName, 'universal'>
```

This distinction is important for application configuration. A deployment-oriented map can use `PlatformAppType` and consequently cannot accidentally treat `universal` as an installable application. Adding a new platform name also requires wiring the corresponding application configuration and platform-access seed data, as documented by the source type.

### LegacyPlatform

`LegacyPlatform` contains the original platform set: `tmcg`, `openmsp`, and `flamingo`. It exists for backward compatibility and should not be used as the canonical model for new features. New code should generally use `PlatformName` or, for deployment configuration, `PlatformAppType`.

## Database Contract

### PlatformRecord

`PlatformRecord` models a database platform row. It combines identity, lifecycle, visibility, content scope, activity behavior, chat configuration, and timestamps.

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Database identifier. The source does not constrain the runtime string format beyond its string type. |
| `name` | `PlatformName` | Canonical platform key. |
| `display_name` | `string` | Human-readable platform name. |
| `description` | `string \| undefined` | Optional platform description. |
| `is_active` | `boolean` | Whether the platform is active. |
| `is_internal` | `boolean` | Whether the platform is an internal administrative platform rather than a public-facing platform. |
| `serves_all_content` | `boolean` | Whether content queries should expose rows for all platforms. This is independent of `is_internal`. |
| `tracks_activity` | `boolean` | Whether activity tracking and HubSpot synchronization should run for principals associated with the platform. |
| `chat_source_id` | `string \| null \| undefined` | Optional document-source binding for the platform chat surface. |
| `chat_source_rag_tables_version` | `number \| null \| undefined` | Optional per-platform RAG table version used for cache invalidation. |
| `chat_enabled` | `boolean \| null \| undefined` | Optional platform-wide chat switch. The source comment notes a database default of `true`. |
| `created_at` | `string` | Creation timestamp. |
| `updated_at` | `string` | Last-update timestamp. |

The optional and nullable chat fields reflect the fact that chat is not necessarily configured for every platform. Consumers should distinguish an absent value from a database `null` when their serialization or patch semantics require it.

### Platform Record Flow

```mermaid
flowchart TD
    Row["Platform Database Row"] --> Identity["name and display_name"]
    Row --> Lifecycle["is_active and is_internal"]
    Row --> Scope["serves_all_content"]
    Row --> Activity["tracks_activity"]
    Row --> Chat["Optional Chat Wiring"]
    Identity --> Consumers["API and UI Consumers"]
    Lifecycle --> Consumers
    Scope --> Content["Content Scope Decisions"]
    Activity --> Tracking["Activity and HubSpot Decisions"]
    Chat --> ChatSurface["Chat Surface Configuration"]
```

## API Configuration Contract

### PlatformConfig

`PlatformConfig` is a normalized configuration shape intended for API-facing consumers and configuration-driven UI code. It carries both canonical values and display-oriented values:

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Required database identifier. The source comment identifies it as a UUID from the database. |
| `value` | `string` | Selector or configuration value, documented as matching `name`. |
| `label` | `string` | Selector label, documented as matching `display_name`. |
| `name` | `string` | Canonical platform name as a string. |
| `display_name` | `string` | Human-readable platform name. |
| `default_color` | `string` | Default presentation color. |
| `description` | `string` | Platform description. Unlike `PlatformRecord.description`, this field is required. |

The type deliberately keeps `value` and `name` as `string` rather than `PlatformName`. This makes the contract tolerant of API serialization boundaries, but it also means that a consumer requiring compile-time canonical platform identity should narrow or validate the value before using it as a `PlatformName`.

### PlatformOption

`PlatformOption` is the smallest selection shape in the module:

```typescript
export interface PlatformOption {
  value: string
  label: string
}
```

It is appropriate for dropdowns, filter controls, and other option-based components that do not need database metadata, colors, activity behavior, or chat settings.

A typical relationship is:

```mermaid
flowchart LR
    Record["PlatformRecord"] --> Normalized["PlatformConfig"]
    Normalized --> Option["PlatformOption"]
    Option --> Dropdown["Dropdown or Filter"]
```

The diagram shows a conceptual projection. The module exports no mapper, so each application or library utility owns the actual conversion.

## Statistics Contract

### PlatformStats

`PlatformStats` represents an aggregate view of platform activity and content availability:

| Field | Type | Meaning |
| --- | --- | --- |
| `platform` | `PlatformName` | Platform to which the counts belong. |
| `display_name` | `string` | Human-readable platform name for presentation. |
| `announcement_count` | `number` | Number of announcements associated with the platform. |
| `blog_post_count` | `number` | Number of blog posts associated with the platform. |
| `is_active` | `boolean` | Whether the platform is active. |

`PlatformStats` is intentionally smaller than `PlatformRecord`. It does not expose identifiers, timestamps, internal status, content-scope behavior, activity tracking, or chat configuration. This makes it suitable for dashboards, summaries, and platform-management views where aggregate counts are the relevant data.

## Component Interaction

The following sequence describes how a platform-aware page can use the contracts without coupling the page to database-specific fields:

```mermaid
sequenceDiagram
    participant Data as Data Source
    participant API as API Boundary
    participant Page as Platform Page
    participant Filter as Filter Control
    Data->>API: Return platform record or aggregate
    API-->>Page: Provide PlatformConfig or PlatformStats
    Page->>Filter: Project config into PlatformOption
    Filter-->>Page: Return selected string value
    Page->>Page: Resolve platform-scoped presentation and content behavior
```

The sequence is conceptual. The types define the shapes passed between these layers; they do not prescribe a transport, framework, or state-management implementation.

## Content Scope And Activity Semantics

Two boolean fields on `PlatformRecord` deserve special treatment because they are easy to conflate:

### Universal Content Scope

`serves_all_content` indicates whether content data-access layers should return rows across all platforms. It is the universal-viewer behavior and is explicitly decoupled from `is_internal`.

A platform can therefore be public-facing yet have a content scope that differs from ordinary platform filtering. Consumers should read this flag when deciding whether to apply a platform filter rather than inferring behavior from administrative status.

### Activity Tracking

`tracks_activity` indicates whether activity tracking and HubSpot synchronization should run for principals associated with the platform. The source comments identify it as the replacement for older behavior that was keyed to `is_internal`.

Consumers should use `tracks_activity` for tracking decisions and `is_internal` for administrative classification. Treating one as a proxy for the other can cause either missing activity records or unintended synchronization.

## Chat Configuration Semantics

The optional chat fields support platforms that expose an Ask AI or related chat surface:

- `chat_source_id` binds the platform to a document source.
- `chat_source_rag_tables_version` identifies the platform-specific RAG table version and supports cross-process cache invalidation.
- `chat_enabled` acts as the platform-wide chat kill switch.

These fields are optional and nullable because a platform may not host chat or may have incomplete chat configuration. A consumer should not assume that the presence of a `PlatformRecord` implies a usable chat surface.

```mermaid
flowchart TD
    Record["PlatformRecord"] --> Enabled{{"Chat Enabled?"}}
    Enabled -->|"No"| Disabled["Do Not Mount Chat Surface"]
    Enabled -->|"Yes"| Source["Read chat_source_id"]
    Source --> Version["Read RAG Tables Version"]
    Version --> Cache["Coordinate Cache Invalidation"]
    Version --> Surface["Configure Chat Surface"]
```

## Type Selection Guidance

Choose the narrowest contract that matches the boundary:

| Situation | Preferred type |
| --- | --- |
| Canonical platform key in application logic | `PlatformName` |
| Deployable application configuration | `PlatformAppType` |
| Backward-compatible code limited to the original platforms | `LegacyPlatform` |
| Full database platform row | `PlatformRecord` |
| API configuration with display and color metadata | `PlatformConfig` |
| Dropdown or filter item | `PlatformOption` |
| Aggregate announcement and blog counts | `PlatformStats` |

Avoid passing `PlatformRecord` through every layer when a smaller contract is sufficient. Smaller projections reduce accidental coupling to administrative flags, timestamps, and chat configuration.

## Invariants And Consumer Expectations

The source comments establish several cross-field expectations:

1. `PlatformConfig.value` matches `PlatformConfig.name`.
2. `PlatformConfig.label` matches `PlatformConfig.display_name`.
3. `PlatformRecord.name` is a canonical `PlatformName`.
4. `PlatformAppType` excludes `universal`.
5. `PlatformStats.platform` is a canonical `PlatformName`.
6. `PlatformRecord.description` may be absent, while `PlatformConfig.description` is required.
7. Chat configuration may be absent or explicitly `null`.
8. `serves_all_content`, `tracks_activity`, and `is_internal` represent separate policies.

These are primarily type and data-contract expectations. The module does not provide runtime assertion functions, schema parsing, or normalization helpers.

## Extension And Maintenance Workflow

When adding a platform:

1. Add its canonical key to `PlatformName`.
2. Confirm whether it is deployable. If it is not, update the exclusion logic used by `PlatformAppType` rather than treating it as an application type.
3. Wire the platform into the application configuration map and platform-access seed data required by the source comments.
4. Update platform presentation and configuration utilities that derive labels, colors, icons, or descriptions.
5. Review database, API, filter, statistics, and chat consumers for assumptions about the platform union.
6. Preserve `LegacyPlatform` unless a deliberate compatibility change is being made.
7. Add or update tests at the consuming boundaries, since this module only declares types.

When changing a field on `PlatformRecord`, consider database serialization, API responses, content-scope decisions, activity tracking, chat configuration, and cache invalidation. When changing `PlatformConfig` or `PlatformOption`, check every selector and API adapter that relies on their value-label conventions.

## Limitations

Types Platform does not define:

- Runtime validation for API or database input.
- Platform-to-color, icon, brand, or slogan mappings.
- Database queries or API clients.
- Content filtering or activity-tracking algorithms.
- Chat transport, RAG retrieval, or cache invalidation behavior.
- UI components for selecting or displaying platforms.

Those responsibilities belong to consuming utilities, feature modules, application configuration, or backend services. Types Platform remains the shared contract layer that lets those systems agree on names and shapes.

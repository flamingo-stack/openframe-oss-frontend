# Chat Types Entities

The Chat Types Entities module defines the strongly typed wire shapes used by chat entity cards and related content APIs. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and consumed by the OpenFrame OSS Frontend application.

The module does not fetch data, enforce authorization, or render cards. Instead, it provides a stable boundary between server-side projections, chat transport payloads, API responses, and presentation components. Its types cover operational records, collaboration activity, content records, programs, and roadmap data.

## Module Role

Chat responses can contain heterogeneous records from systems such as GitHub, HubSpot, Slack, ClickUp, data-room storage, and content-management APIs. Chat Types Entities standardizes those records into explicit TypeScript shapes so that:

- card components can render predictable fields;
- server-side mappers can redact or omit fields without changing the overall entity contract;
- API list and detail responses can share reusable generic types;
- date, visibility, media, and navigation metadata remain explicit;
- callers can depend on the library types without importing implementation-heavy card components.

The module is part of the shared library rather than application-specific code. Its source is in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/tree/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/types/entities), which the frontend consumes through the pinned preview package version recorded by the repository ecosystem metadata.

## Architecture Overview

```mermaid
flowchart LR
    SourceSystems["Source Systems"] --> ServerProjections["Server Projections"]
    ServerProjections --> EntityTypes["Chat Types Entities"]
    EntityTypes --> ChatCards["Chat Entity Cards"]
    EntityTypes --> ContentApis["Content APIs"]
    EntityTypes --> Navigation["Links and Navigation"]

    subgraph sources["Source Systems"]
        GitHub["GitHub"]
        HubSpot["HubSpot"]
        Slack["Slack"]
        ClickUp["ClickUp"]
        DataRoom["Data Room"]
        Programs["Events, Podcasts, Webinars"]
    end

    GitHub --> SourceSystems
    HubSpot --> SourceSystems
    Slack --> SourceSystems
    ClickUp --> SourceSystems
    DataRoom --> SourceSystems
    Programs --> SourceSystems
```

The module's primary design boundary is a one-way projection flow: external or database records are reduced to shapes appropriate for chat and API consumers, then rendered or navigated by higher-level modules. The type definitions intentionally do not include database access or UI behavior.

## File Organization

The module contains eight focused type files. Each file owns one entity family or a closely related generic model:

| File | Main Responsibility |
| --- | --- |
| `data-room-doc.ts` | Data-room and documentation search-card records |
| `github-activity.ts` | Commits, pull requests, and pull-request reviews |
| `hubspot-ticket.ts` | HubSpot ticket card records and visibility variants |
| `investor-update.ts` | Investor-update content, metrics, highlights, and period formatting |
| `onboarding-guide.ts` | Onboarding-guide content, filters, and list responses |
| `program-types.ts` | Shared event, podcast, and webinar models plus generic program queries |
| `roadmap-item.ts` | Roadmap cards and synchronization staleness |
| `slack-message.ts` | Reduced Slack message projections for chat cards |

## Entity Data Flow

```mermaid
sequenceDiagram
    participant Source as "Source or Database"
    participant Mapper as "Server Mapper"
    participant Wire as "Chat or API Payload"
    participant Card as "Entity Card"

    Source->>Mapper: Read source row
    Mapper->>Mapper: Select fields and apply visibility rules
    Mapper->>Wire: Produce typed entity projection
    Wire->>Card: Render card data
    Card->>Wire: Use URL, date, status, or media metadata
```

The types describe the payload after projection. They should not be interpreted as a guarantee that every optional field is present. Optional and nullable properties are used where a source integration, query projection, privacy variant, or older synchronized row may omit data.

## Data-Room Documents

Source: [data-room-doc.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/types/entities/data-room-doc.ts)

`DataRoomDocCardItem` is the compact wire shape for data-room document cards. It supports both data-room document rows and OpenFrame documentation rows.

| Property | Type | Purpose |
| --- | --- | --- |
| `id` | `string` | Document UUID or external identifier |
| `title` | `string` | Display name |
| `path` | `string \| null`, optional | Path within the data room |
| `preview` | `string \| null`, optional | Short content preview |
| `url` | `string \| null`, optional | Resolved destination, when available |
| `sourceRepo` | `string \| null`, optional | Source table or repository identifier used for source labeling |

`sourceRepo` is presentation metadata as well as provenance. Consumers can distinguish an OpenFrame documentation source from a data-room source and fall back to a generic Data Room label when it is absent.

## GitHub Activity

Source: [github-activity.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/types/entities/github-activity.ts)

`GitHubActivityItem` represents three activity kinds through the `GitHubActivityKind` discriminator:

- `commit`
- `pull_request`
- `pr_review`

The `PrReviewState` type enumerates review states such as `APPROVED`, `CHANGES_REQUESTED`, `COMMENTED`, `DISMISSED`, and `PENDING`.

| Property | Type | Purpose |
| --- | --- | --- |
| `id` | `string` | Commit SHA, pull-request number, or review identifier |
| `title` | `string` | Commit message, pull-request title, or review state |
| `repo` | `string`, optional | Owner/repository display value |
| `dateUpdated` | `string \| number \| null`, optional | ISO timestamp or epoch value |
| `url` | `string \| null`, optional | GitHub destination |
| `kind` | `GitHubActivityKind`, optional | Activity discriminator, defaulting conceptually to a commit when omitted |

The shape is deliberately card-oriented. It avoids carrying complete GitHub API responses and leaves visual state decisions, such as review badge coloring, to the card layer.

## HubSpot Tickets

Source: [hubspot-ticket.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/types/entities/hubspot-ticket.ts)

`HubspotTicketItem` is a common shape for full, anonymous, and self-service ticket cards. The server can redact restricted values to `null` while preserving one client-side contract.

| Property | Type | Purpose |
| --- | --- | --- |
| `id` | `string` | HubSpot external ticket identifier |
| `title` | `string` | Ticket subject |
| `preview` | `string`, optional | Sanitized body preview |
| `status` | `string \| null`, optional | Canonical status such as `NEW` or `CLOSED` |
| `statusLabel` | `string \| null`, optional | Human-readable pipeline-stage label |
| `priority` | `string \| null`, optional | Severity such as `LOW`, `MEDIUM`, or `URGENT` |
| `customerCompany` | `string \| null`, optional | Company value for full viewers |
| `customerEmail` | `string \| null`, optional | Email associated with the ticket |
| `dateUpdated` | `string \| number \| null`, optional | ISO timestamp or epoch value |
| `url` | `string \| null`, optional | HubSpot UI URL for permitted viewers |

The distinction between `status` and `statusLabel` is important. `status` supplies canonical sorting and color semantics, while `statusLabel` supplies the human-readable pipeline stage. Older synchronized rows may not have a stage label, so consumers should fall back to the canonical status.

## Investor Updates

Source: [investor-update.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/types/entities/investor-update.ts)

Investor updates combine editorial content, media, metrics, visibility, author data, and audit fields.

### Supporting Types

- `MetricEntry` stores current and optional previous values, an optional percentage change, and a `public` or `internal` visibility marker.
- `HighlightEntry` stores a title, optional description, and visibility marker.
- `InvestorUpdateHighlights` groups highlights into key highlights, product milestones, community updates, upcoming priorities, and financial notes.

### Investor Update Shape

`InvestorUpdate` includes:

- identity and routing fields: `id`, `title`, and `slug`;
- reporting-period fields: `period_start`, `period_end`, and `update_number`;
- body fields: `content`, `strategic_update`, and `transcript`;
- media fields: main and highlight video URLs, thumbnails, subtitles, and `video_bites`;
- structured metrics: `financials` and `metrics_snapshot` as maps of `MetricEntry`;
- visibility and publishing fields: `section_visibility`, `status`, and `published_at`;
- related content through `content_refs`;
- optional author identity and SEO metadata;
- creation and update audit fields.

The type uses `ContentRef` for related records and keeps server-side data access and visibility filtering outside the shared library. This makes the type reusable for both chat cards and investor-update API reads without coupling it to a persistence layer.

### Period Formatting

`formatInvestorUpdatePeriod(start, end, options)` is the module's only non-type utility. It formats a period as a month-year range, for example `Mar 2025 - May 2025`.

Its behavior is deterministic:

1. If both endpoints are missing, it returns an empty string.
2. A missing endpoint is represented by `?`.
3. An unreadable endpoint is also represented by `?`.
4. `monthFormat: 'short'` uses abbreviated month names.
5. `monthFormat: 'long'` uses full month names.
6. Dates are formatted through the shared timezone-aware formatter with a UTC-pinned content-date policy.

## Onboarding Guides

Source: [onboarding-guide.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/types/entities/onboarding-guide.ts)

`OnboardingGuide` models a structured guide and its associated API data. It covers ordering, text, video processing, publication, authorship, tags, platform associations, and audit metadata.

Important groups include:

- **Ordering:** `section`, `step_order`, and `section_order` support ordered guide navigation.
- **Body and processing:** `content`, `video_summary`, `transcript`, subtitle content, transcript word data, and formatted AI transcript data.
- **Video:** independent main-video and YouTube sources, highlight media, duration, source, thumbnails, and `VideoTeaser[]` bites.
- **Navigation:** optional absolute `url` supplied by the server.
- **Publication:** `status`, `published_at`, and `author` or `author_id`.
- **Taxonomy:** optional `onboarding_guide_tags` and multi-platform `onboarding_guide_platforms`.
- **Configuration:** arbitrary `config` data and an optional AI effort score.
- **Audit:** creation and update timestamps and actor identifiers.

`OnboardingGuideFilters` supports status, search, section, platform, pagination, and an ID list. `OnboardingGuideListResponse` pairs guide data with a total count, while `OnboardingGuideSectionSummary` provides section ordering and counts for navigation or filtering UIs.

The server-side data-access layer remains outside this module. These interfaces describe the shared result contract, not the operations used to create or update guides.

## Unified Program Types

Source: [program-types.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/types/entities/program-types.ts)

The program model unifies events, podcast episodes, and webinars while preserving source-specific fields. Its central abstraction is `BaseProgramItem`, which enables generic cards, lists, and query handling.

### Program Records

- `ProgramHost` represents a host, speaker, or guest with optional identity, contact, avatar, biography, and role fields.
- `LumaEventRow` represents a raw event row, including dates, timezone, location, meeting URL, guest count, and Luma identifiers.
- `PodcastEpisodeRow` represents a raw podcast row, including Podbean identifiers, audio or video media, duration, status, and override fields.
- `WebinarRow` represents a raw webinar row, including Livestorm identifiers, registration, recording, and display overrides.

`EventItem`, `PodcastItem`, and `WebinarItem` extend `BaseProgramItem` with source-specific fields. Podcast and webinar items additionally support transcript, subtitle, video-summary, video-bite, highlight, SEO, and AI-confidence fields.

### Configuration-Driven Rendering

`ProgramConfig<T>` describes how a program type behaves without requiring separate generic component implementations. It contains:

- the `ProgramType` discriminator: `event`, `podcast`, or `webinar`;
- `ProgramLabels` for singular, plural, upcoming, archive, and empty states;
- the date field and source table;
- the API endpoint and detail route;
- visual and external-link metadata;
- optional ordering, navigation, platform, aspect-ratio, host, and gallery flags.

This configuration-driven design lets shared program components render different content families while retaining type safety through the generic parameter.

### Generic Responses And Filters

- `ProgramListResponse<T>` contains `items`, `count`, and optional `hasMore`.
- `ProgramItemResponse<T>` contains one item and optional `ProgramMedia[]`.
- `ProgramMedia` describes ordered image, video, or audio attachments.
- `ProgramFilter` supports `upcoming`, `past`, and `all`, plus pagination and search.
- `AdminProgramFilter` extends the public filter with deleted-row inclusion and sorting controls.

The file intentionally does not include row-to-item transformation helpers. Date resolution and source-specific transformation remain in the host application, allowing the shared package to remain a pure type and configuration boundary.

## Roadmap Items

Source: [roadmap-item.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/types/entities/roadmap-item.ts)

`RoadmapItem` is the compact shape for roadmap cards and public roadmap reads. It includes:

- identity and presentation: `id`, `title`, `description`, `status`, `statusColor`, and `icon`;
- planning metadata: `targetVersion`, `quarter`, and optional `team`;
- design and evidence: `figmaUrl` and `screenshots`;
- engagement: `upvotes` and `downvotes`;
- navigation: `clickupUrl`;
- ownership: optional assignee display identities without email addresses;
- visibility: optional `isPublic` for readers that serve both public and team-only tasks;
- taxonomy: `customItemId` for task-type-specific icons.

`RoadmapStaleness` accompanies roadmap data when freshness matters. `lastSyncedAt` identifies the latest synchronization point, and `staleSinceMs` expresses the staleness duration in milliseconds.

The optional `isPublic` field is intentionally contextual. A public-only reader may omit it, while an internal reader can state whether an item is public or team-only to prevent accidental interpretation of an internal plan as an announced roadmap item.

## Slack Messages

Source: [slack-message.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/types/entities/slack-message.ts)

`SlackMessageItem` is a deliberately reduced post-RAG projection. It is distinct from the broader Slack community message type elsewhere in the library.

| Property | Type | Purpose |
| --- | --- | --- |
| `id` | `string` | Slack timestamp or URL-derived identifier |
| `title` | `string` | Author, channel, or message subject display value |
| `preview` | `string`, optional | PII-sanitized message preview |
| `channel` | `string`, optional | Parsed or stored channel name |
| `dateUpdated` | `string \| number \| null`, optional | ISO timestamp or epoch value |
| `url` | `string \| null`, optional | Slack permalink |

The reduced shape avoids exposing reactions, thread structures, and full user objects to a card that only needs a summary and destination.

## Cross-Cutting Design Rules

### Optional Versus Nullable Fields

An optional field may be absent because a query did not select it, a source integration did not provide it, or a card variant does not need it. A nullable field communicates that the field is part of the contract but has no value for the current record. Consumers should handle both cases.

### Visibility And Redaction

Several entities carry visibility-sensitive data. HubSpot ticket variants, investor-update sections, and roadmap audience flags demonstrate the pattern: the server determines what the reader may receive, while the shared type preserves a stable shape for the client.

### Source-Specific Identifiers

External identifiers are retained where they support navigation, deduplication, or display. Examples include Luma, Podbean, Livestorm, ClickUp, HubSpot, and GitHub identifiers. They should not be treated as interchangeable with the local `id` field.

### Media Is Metadata, Not Playback Logic

Video URLs, thumbnails, transcripts, subtitles, and video bites describe available media. Playback, source selection, loading, and fallback behavior belong to higher-level media and card components.

### Dates Are Transport Values

Entity dates are represented as ISO strings or, for compact card projections, ISO strings or millisecond epochs. Formatting belongs at the presentation boundary. The investor-update period helper is the exception because it is a pure, shared content-date formatter.

## Runtime Integration

OpenFrame OSS Frontend consumes these definitions from the published `@flamingo-stack/openframe-frontend-core` dependency. At runtime, the surrounding chat stack typically follows this path:

```mermaid
flowchart TD
    Input["External or indexed record"] --> Projection["Server-side projection"]
    Projection --> Contract["Entity type contract"]
    Contract --> Message["Chat message or API response"]
    Message --> Resolver["Card and navigation resolver"]
    Resolver --> Display["Rendered entity card"]
    Resolver --> Destination["Source destination"]
```

The module therefore acts as a compatibility layer between independently evolving source systems and a shared chat presentation surface. Changes to a field should be evaluated for wire compatibility, privacy implications, card expectations, and source-specific consumers before they are released.

## Maintenance Guidance

When adding an entity:

1. Keep the type in its own focused file under `components/chat/types/entities`.
2. Document whether it is a card projection, an API result, or both.
3. Separate local identifiers from external provider identifiers.
4. Mark fields optional or nullable according to actual query and redaction behavior.
5. Keep authorization, database access, and row transformation outside the shared type module unless the helper is pure and broadly reusable.
6. Add explicit discriminators for unions that render different card states.
7. Preserve source links and explain fields whose meaning depends on a particular integration.

When changing an existing entity, check the corresponding card mapper and any API response consumers. In particular, changes to URLs, visibility fields, status labels, date representations, and media source fields can alter navigation or expose data beyond the intended audience.

## Source Files

- [Data Room Document Types](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/types/entities/data-room-doc.ts)
- [GitHub Activity Types](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/types/entities/github-activity.ts)
- [HubSpot Ticket Types](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/types/entities/hubspot-ticket.ts)
- [Investor Update Types](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/types/entities/investor-update.ts)
- [Onboarding Guide Types](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/types/entities/onboarding-guide.ts)
- [Program Types](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/types/entities/program-types.ts)
- [Roadmap Item Types](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/types/entities/roadmap-item.ts)
- [Slack Message Types](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/types/entities/slack-message.ts)

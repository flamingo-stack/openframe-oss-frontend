# Entity Wire Shapes

## Overview

The Entity Wire Shapes module defines the TypeScript contracts exchanged by chat entity cards and the related read APIs. It is a type-only boundary in the OpenFrame frontend core library: it describes the reduced, client-facing projections for data-room documents, GitHub activity, HubSpot tickets, investor updates, onboarding guides, programs, roadmap items, and Slack messages.

The OpenFrame OSS Frontend consumes these definitions from the published `@flamingo-stack/openframe-frontend-core` artifact. The implementation remains in the upstream OpenFrame OSS Library, while the consuming application supplies transport, server-side filtering, card rendering, navigation, and feature-specific transforms.

## Module Scope

The module is located under the chat entity type hierarchy and contains the following wire shapes:

| Source | Primary Contracts | Main Consumer Concern |
| --- | --- | --- |
| `data-room-doc.ts` | `DataRoomDocCardItem` | Data-room document identity, preview, source, and navigation |
| `github-activity.ts` | `GitHubActivityItem`, `GitHubActivityKind`, `PrReviewState` | Commit, pull request, and review activity |
| `hubspot-ticket.ts` | `HubspotTicketItem` | Ticket status, priority, customer context, and redacted URLs |
| `investor-update.ts` | `MetricEntry`, `HighlightEntry`, `InvestorUpdateHighlights`, `InvestorUpdate`, `formatInvestorUpdatePeriod` | Investor content, visibility, metrics, and reporting periods |
| `onboarding-guide.ts` | `OnboardingGuide`, `OnboardingGuideFilters`, `OnboardingGuideListResponse`, `OnboardingGuideSectionSummary` | Ordered guides, media, filters, and list responses |
| `program-types.ts` | `BaseProgramItem`, `ProgramConfig`, `ProgramListResponse`, `ProgramFilter`, `AdminProgramFilter`, plus program-specific types | Shared events, podcasts, and webinars model |
| `roadmap-item.ts` | `RoadmapStaleness` and the associated `RoadmapItem` shape | Roadmap task display and synchronization freshness |
| `slack-message.ts` | `SlackMessageItem` | Reduced Slack search result projection |

The module intentionally contains contracts rather than data access code. Server-side data loaders, permissions, visibility filters, database queries, and synchronization jobs stay in their owning services.

## Architecture Overview

```mermaid
flowchart LR
    Upstream["OpenFrame OSS Library"] -->|"Published frontend core artifact"| WireShapes["Entity Wire Shapes"]
    WireShapes --> ChatTypes["Chat Entity Types"]
    ChatTypes --> Cards["Chat Entity Cards"]
    WireShapes --> ReadApis["Entity Read APIs"]
    ReadApis --> App["OpenFrame OSS Frontend"]
    App --> Cards
    App --> Navigation["Navigation And Actions"]
```

The module sits between upstream domain projections and frontend presentation. Its contracts are deliberately narrower than many database rows. For example, Slack messages expose the fields needed by a chat card rather than reactions, threads, and user objects; GitHub activity uses one discriminated activity kind rather than separate card-specific structures.

## Dependency Relationships

```mermaid
flowchart TD
    WireShapes["Entity Wire Shapes"] --> ContentRefs["Content References"]
    WireShapes --> AuthorTypes["Author Types"]
    WireShapes --> BlogTypes["Blog And Tag Types"]
    WireShapes --> VideoTypes["Video Processing Types"]
    WireShapes --> DateUtils["Date Formatting Utilities"]
    WireShapes --> ChatCards["Chat Entity Cards"]
    ChatCards --> ChatEngine["Chat Engine And Transport"]
    ChatEngine --> Frontend["OpenFrame OSS Frontend"]
```

The explicitly imported shared contracts are used as follows:

- `InvestorUpdate` uses `ContentRef` for references embedded in investor content.
- `OnboardingGuide` uses `TagAssoc`, `EntityAuthor`, and `VideoTeaser` for tags, authors, and published clips.
- Program contracts use `VideoTeaser` for processed podcast and webinar media.
- `formatInvestorUpdatePeriod` delegates date rendering to `formatDateWithTimezone`, keeping period formatting consistent with the shared date system.

## Common Wire Shape Conventions

### Identity And Titles

Most card-facing entities require `id` and `title`. The identifier is the source-system identifier or a stable derived identifier, while `title` is already suitable for display. The wire shapes do not require the card to understand database column names.

### Optionality And Nullability

The contracts distinguish between omitted properties and explicit `null` values:

- Optional properties generally represent projections that may not be selected or may not apply to a variant.
- Nullable properties represent a known field whose value is unavailable, intentionally redacted, or not applicable.
- Required properties represent the minimum data needed for a valid entity item or API response.

Callers should preserve this distinction when mapping API data. In particular, redacted HubSpot fields should remain `null` rather than being replaced with another user's value or an invented URL.

### Dates

GitHub activity, HubSpot tickets, and Slack messages accept either an ISO string or a millisecond epoch for their update timestamp. Investor update periods use date-only strings and are formatted through the pure `formatInvestorUpdatePeriod` helper. Program items use an ISO `date` field and may carry an IANA `timezone`.

### URLs

URLs are optional or nullable when navigation is not available in the current surface. A card should render a non-navigable state when the URL is absent instead of constructing a route from incomplete data.

## Entity Contracts

### Data Room Documents

`DataRoomDocCardItem` is the reduced projection for a data-room document card. It supports both `data_room_documents` rows and `openframe-docs` markdown rows.

- `id` identifies the document.
- `title` is the display name.
- `path` identifies the location inside the data room when available.
- `preview` contains an optional short content excerpt.
- `url` is the resolved destination and may be unavailable.
- `sourceRepo` identifies the originating RAG table and drives the source badge.

The source value is presentation-relevant: it differentiates document repositories and allows the shared source-row action resolver to choose the correct click behavior.

Source: [Data Room Document Wire Shape](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/types/entities/data-room-doc.ts)

### GitHub Activity

`GitHubActivityItem` represents three activity kinds through `GitHubActivityKind`:

- `commit`
- `pull_request`
- `pr_review`

`PrReviewState` provides the recognized review states: `APPROVED`, `CHANGES_REQUESTED`, `COMMENTED`, `DISMISSED`, and `PENDING`.

The same item shape supports commits, pull requests, and reviews. The `kind` discriminator lets a card select labels and visual treatment, while `repo`, `dateUpdated`, and `url` provide context and navigation. When `kind` is omitted, consumers should treat the item as a commit according to the contract's default.

Source: [GitHub Activity Wire Shape](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/types/entities/github-activity.ts)

### HubSpot Tickets

`HubspotTicketItem` supports full, anonymous, and self-ticket variants without changing the structural contract. The server-side mapper redacts variant-restricted fields before delivery.

- `status` is the canonical workflow value.
- `statusLabel` is the human-readable pipeline stage and takes precedence for badge text when present.
- `priority` carries severity such as `LOW`, `MEDIUM`, `HIGH`, or `URGENT`.
- `customerCompany` and `url` are available only where the viewer is authorized to receive them.
- `customerEmail` identifies the ticket context for the chat user and may be useful in proxy-authenticated surfaces.
- `preview` is already sanitized for presentation.

The contract does not encode authorization. Consumers must treat absent or null restricted fields as intentional redaction.

Source: [HubSpot Ticket Wire Shape](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/types/entities/hubspot-ticket.ts)

### Investor Updates

`InvestorUpdate` is the richest content entity in this module. It combines publishing metadata, body and video content, metrics, highlights, visibility controls, author information, SEO data, and audit timestamps.

Supporting contracts provide structure:

- `MetricEntry` stores current and optional previous values, an optional percentage change, and a `public` or `internal` visibility marker.
- `HighlightEntry` stores a title, optional description, and visibility marker.
- `InvestorUpdateHighlights` groups highlights into named sections such as key highlights, product milestones, community updates, upcoming priorities, and financial notes.
- `financials` and `metrics_snapshot` map metric names to `MetricEntry` values.
- `section_visibility` provides visibility at the section level.
- `content_refs` connects the update to shared content references.

`formatInvestorUpdatePeriod(start, end, options)` is a pure formatter. It returns an empty string when both endpoints are absent, uses `?` for a missing or unreadable endpoint, and renders a range such as `Mar 2025 - May 2025`. The optional `monthFormat` selects short or long month-year formatting.

The formatter pins reporting-period rendering through the shared date utility and does not access a database, application state, or browser APIs.

Source: [Investor Update Wire Shape](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/types/entities/investor-update.ts)

### Onboarding Guides

`OnboardingGuide` models a guide returned to a chat card or onboarding read API. It combines:

- Stable identity and slug fields.
- Section and step ordering through `section`, `step_order`, and `section_order`.
- Text and transcript fields.
- Main and highlight video sources, thumbnails, subtitles, and video bites.
- Optional absolute navigation URL.
- Images and SEO metadata.
- Publication workflow, author, configuration, and audit fields.
- Optional tag and multi-platform junction hydration.
- Optional related guides.

The related query contracts are:

- `OnboardingGuideFilters` for status, search, section, platform, pagination, and ID selection.
- `OnboardingGuideListResponse` for guide rows and a total count.
- `OnboardingGuideSectionSummary` for section ordering and counts.

The wire shape includes both `main_video_url` and `youtube_url` because they are independent sources. A consumer should not infer that one is a fallback for the other without applying the owning product's source-selection rules.

Source: [Onboarding Guide Wire Shape](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/types/entities/onboarding-guide.ts)

### Programs

The program contracts unify events, podcasts, and webinars behind `BaseProgramItem` and `ProgramConfig`.

`BaseProgramItem` contains the shared card fields: identity, title, description, cover image, date, optional timezone, external URL, and hosts. Specialized item types add source-specific fields:

- `EventItem` represents Luma events, including location, meeting, guest, visibility, and deletion data.
- `PodcastItem` represents Podbean episodes, including audio or video media, duration, publication status, transcripts, processed video fields, and configuration.
- `WebinarItem` represents Livestorm webinars, including registration, scheduling, recording, and processed video fields.

`ProgramConfig` makes the generic program UI configuration-driven. It identifies the program type, labels, sort field, backing table, API endpoint, icons, external link text, detail route, and optional card behavior such as hosts or galleries.

`ProgramFilter` represents upcoming, past, or all records with optional pagination and search. `AdminProgramFilter` adds deleted-row inclusion and sorting. `ProgramListResponse<T>` carries typed items, a count, and optional continuation information. `ProgramItemResponse<T>` carries one typed item and optional media. `ProgramMedia` represents associated image, video, or audio records.

The module intentionally does not retain the former row-to-item transform helpers. Host applications remain responsible for resolving dates and mapping source rows into the shared item contracts.

Source: [Program Type Contracts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/types/entities/program-types.ts)

### Roadmap Items And Freshness

The roadmap entity exposes task presentation data such as status, colors, screenshots, target version, votes, quarter, ClickUp URL, team, public visibility, assignees, and custom item type. `RoadmapStaleness` separately records the last synchronization time and the elapsed stale duration.

Keeping freshness separate allows a card or list to communicate synchronization health without changing the task's identity or content fields.

Source: [Roadmap Item Wire Shape](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/types/entities/roadmap-item.ts)

### Slack Messages

`SlackMessageItem` is intentionally smaller than the broader Slack feature model. It contains the post-RAG projection required by the chat card:

- `id` and `title` for identity and display.
- `preview` for sanitized message content.
- `channel` when available.
- `dateUpdated` for ordering or metadata.
- `url` for the Slack permalink.

Reactions, threads, and Slack user objects are outside this contract and should not be added merely because the source message has them.

Source: [Slack Message Wire Shape](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/types/entities/slack-message.ts)

## Data Flow

```mermaid
flowchart TD
    Source["Source System Or Content Store"] --> Mapper["Server Or Host Mapper"]
    Mapper --> Redaction["Visibility And Variant Redaction"]
    Redaction --> Wire["Entity Wire Shape"]
    Wire --> Transport["Chat Or Read API Transport"]
    Transport --> Card["Entity Card"]
    Card --> Action["Navigation Or Card Action"]
```

The normal flow is:

1. A source system produces a row or content object.
2. A server-side or host-side mapper reduces it to the appropriate entity contract.
3. Authorization and surface-specific redaction are applied before the object reaches the client.
4. Chat transport or a read API delivers the typed object.
5. A card renders the stable fields and handles missing optional values.
6. Navigation uses a supplied URL or a shared action resolver rather than reconstructing an unsafe destination.

## Formatting And Presentation Flow

```mermaid
sequenceDiagram
    participant Source as Source Data
    participant Mapper as Mapper
    participant Types as Wire Shapes
    participant Card as Chat Card
    Source->>Mapper: Provide source row
    Mapper->>Mapper: Select fields and apply visibility
    Mapper->>Types: Produce typed entity item
    Types->>Card: Deliver stable display contract
    Card->>Card: Render labels, dates, badges, and links
```

The types do not perform rendering. The one helper in this module, `formatInvestorUpdatePeriod`, is pure and exists because reporting-period formatting is shared by multiple consumers. Other display concerns, including status colors, source labels, route resolution, and card layout, remain in card or utility modules.

## Integration Guidance

### Mapping Source Rows

Map source-specific columns into the canonical display fields at the boundary. Preserve required identifiers, keep unavailable values null or omitted according to the contract, and avoid passing complete database rows when a reduced projection is sufficient.

### Handling Visibility

Apply access control before serialization. This is especially important for HubSpot tickets and investor updates, where the same structural shape supports multiple visibility levels. A client card should never decide whether a restricted field is allowed to be revealed.

### Handling Dates And Media

Use the supplied date conventions instead of parsing timestamps ad hoc. For programs, respect the optional timezone when resolving the item date. For investor periods, call `formatInvestorUpdatePeriod`. For media, preserve independent source fields such as `main_video_url`, `youtube_url`, and processed highlight fields.

### Preserving Generic Types

When using program responses, provide the concrete item type to `ProgramListResponse<T>` or `ProgramItemResponse<T>`. This keeps event, podcast, and webinar-specific fields available without weakening the shared card contract.

## Process Flow For Adding A New Entity Shape

```mermaid
flowchart TD
    Need["Identify New Card Or Read API"] --> Projection["Define Minimal Client Projection"]
    Projection --> Shared["Reuse Existing Shared Contracts"]
    Shared --> Security["Document Redaction And Visibility"]
    Security --> Discriminator["Add Discriminator If Variants Exist"]
    Discriminator --> Consumer["Update Mapper And Card Consumer"]
    Consumer --> Tests["Test Complete, Partial, Null, And Redacted Data"]
```

A new shape should be added here only when it is a reusable boundary contract. Source-system persistence models, server-only query options, and card-local presentation state belong in their owning modules.

## Compatibility Considerations

- Treat optional and nullable fields as part of the public contract; do not assume they are always populated.
- Preserve existing literal unions when adding activity or media variants. New variants should be introduced deliberately with corresponding card behavior.
- Keep source URLs in documentation tied to the upstream OpenFrame OSS Library because that repository owns these definitions.
- Avoid broadening a reduced card projection with unrelated source fields. Such changes increase coupling and can unintentionally expose data.
- When changing a required field or a literal union, update both the producing mapper and every card or API consumer that relies on the shape.

## Summary

Entity Wire Shapes is the typed interchange layer for OpenFrame chat entity cards and selected content APIs. It standardizes identity, display fields, optional metadata, visibility-aware projections, media, filtering, and response envelopes across heterogeneous systems. Its value comes from keeping transport contracts stable and intentionally small while leaving authorization, persistence, navigation policy, and visual presentation to the appropriate layers.

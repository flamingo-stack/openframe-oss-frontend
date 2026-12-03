# Entity Cards

The Entity Cards module is the shared presentation and dispatch layer for entity-rich chat results in OpenFrame. It is supplied at runtime by the `@flamingo-stack/openframe-frontend-core` artifact consumed by the frontend application. The module turns typed chat references into compact, navigable cards, loading placeholders, disclosure panels, and media presentations while keeping routing and host-specific URL composition outside individual card components.

## Purpose and Scope

Entity Cards provides three related capabilities:

- **Presentation:** reusable cards for content, tickets, documents, campaigns, programs, roadmap work, people-hub entries, and media-bearing entities.
- **Dispatch:** a registry-driven path from a `ChatRef` document type to the correct card renderer, fetch mode, skeleton, action menu, and optional disclosure.
- **Layout stability:** loading scopes, fixed card zones, reserved grid slots, and skeletons that match loaded dimensions.

The implementation is primarily in the OpenFrame OSS Library source tree under `src/components/chat/entity-cards/`. The consuming application runs the library artifact rather than duplicating these components locally.

## Architecture Overview

```mermaid
flowchart LR
    ChatMessage["Chat message renderer"] --> InlineDispatch["renderChatInlineEntityCard"]
    InlineDispatch --> Loader["ChatCardLoader"]
    Loader --> Registry["CHAT_CARD_REGISTRY"]
    Registry --> Hydration["useChatCardItem"]
    Registry --> Card["Entity card presentation"]
    Loader --> Destination["Record destination resolver"]
    Destination --> Runtime["Chat runtime navigation"]
    Card --> Skeleton["Card-specific skeleton"]
    Loader --> Disclosure["Optional disclosure panel"]
    Disclosure --> Video["ChatVideoEntityCard"]
    Video --> VideoSection["EntityVideoSection"]
```

### Runtime Boundaries

Entity Cards deliberately separates concerns:

1. The host or server supplies a `ChatRef`, record identity, and any host-specific destination information.
2. `useRecordDestination` resolves the canonical URL, target platform, document path, host-route status, and new-tab decision.
3. `ChatCardLoader` fetches a full row only when the registry entry declares a `contentRefType`.
4. The registry renderer maps the fetched row to a presentation card.
5. `RecordNavWrap` intercepts primary anchor clicks and delegates navigation to the chat runtime while allowing modifier clicks and native link behavior to pass through.
6. A declared disclosure keeps optional media collapsed until the user requests it.

This arrangement prevents a card and a source chip from resolving different destinations and keeps pure presentation components portable across hosts.

## Component Families

### Shared Card Foundations

`ContentCardFrame` defines the common rounded border, transparent surface, hover accent, and stacking context used by full content cards. `AdminContentCard` adds a fixed cover, title, subtitle, summary, badges, metadata, and action-row anatomy. `AdminContentCardGrid` renders a paginated grid whose loading, empty, and short-page states reserve the same height.

`EntityPortraitCard` is the common rail and strip anatomy. It provides a media zone, fixed title zone, optional content-type badge, and fixed person or metadata footer. Blog posts, case studies, customer interviews, programs, investor updates, and onboarding guides map their data into this shared shell instead of creating separate rail layouts.

### Content and Editorial Cards

- `BlogCard` supports default, compact, and portrait densities, with author, date, views, category, embedded-video indication, and cover fallback behavior.
- `CaseStudyCard` supports default, compact, portrait, menu, and result densities. It can expose a headline customer metric and can preview a featured highlight video in menu mode.
- `CustomerInterviewCard` presents interview cover media, video indication, summary, customer, and MSP information.
- `InvestorUpdateCard` presents reporting periods, update numbers, summaries, and cover media.
- `OnboardingGuideCard` supports catalog, default, compact, and portrait layouts, including section, step, duration, author, and cleaned Markdown previews.
- `ProgramCard` covers podcasts, webinars, and events. Its shared metadata formatter keeps date, duration, audience, location, and timezone presentation consistent across densities.
- `DesignDocCard` presents title, DRI, update date, readiness or lifecycle status, completion, and participating people.

### Compact Entity and Integration Cards

The compact family gives chat results a consistent three-row footprint:

- `GenericEntityCard` handles arbitrary title, preview, subtitle, facts, badges, and update dates.
- `GitHubActivityCard` handles commits, pull requests, and reviews, including review-state parsing and repository identity.
- `SlackMessageCard` handles channel, author/title, preview, and timestamp.
- `HubspotTicketCard` handles ticket status, priority, customer email, company, preview, and update date.
- `DataRoomDocCard` handles provenance-sensitive document badges, paths, previews, and external-link affordances.
- `CampaignCardAdmin` presents compact marketing campaign records.
- `ChatTicketItem` is a fixed-height interactive ticket row with canonical status rendering, unread emphasis, and linked-work status.
- `RoadmapCard` handles roadmap items, delivery items, and internal tasks. `TaskTypeIcon` maps ClickUp custom item identifiers to semantic glyphs, while `RoadmapVoteButton` supplies pure vote controls for the full card.

### People-Hub Entry Cards

`EmployeeEntryCard` is the shared engine for employee-authored entries. It maps the cover, placeholder, title, bounded summary, lifecycle badge, author metadata, and action row into `AdminContentCard`.

- `WhatIShippedCard` maps `entry_month` to a UTC-safe display date.
- `HowIWorkCard` maps `session_date` and adds a normalized discipline badge.
- `AiPromptCard` maps `published_at`, department, and step count.

These bindings keep dashboard cards and related-content cards visually and semantically aligned.

### Media and Disclosure Components

`BlockCard` is a renderer sentinel. It does not produce markup itself; the chat message renderer recognizes its element identity and hoists block-level children out of paragraph content.

`ChatCardDisclosureButton`, `useChatCardDisclosure`, and `ChatCardDisclosureRow` implement lazy expandable content. The current registered disclosure kind is video. The disclosure source mapper accepts metadata and canonical content-row video fields, producing a `ChatRef` for `ChatVideoEntityCard`.

`ChatVideoEntityCard` delegates playback to `EntityVideoSection`, preserving the same player, poster, captions, fullscreen, and full-video/highlight behavior used by detail pages. The player is mounted only when the disclosure is opened.

### Dispatch and Navigation

`CHAT_CARD_REGISTRY` is the module's single type-to-renderer table. Each entry can define a label, fetch type, skeleton, disclosure kind, bare-inline behavior, display action, and renderer. Registry families reduce repeated setup for GitHub, financial records, programs, roadmap records, reference glyph cards, and employee entries.

`ChatCardLoader` performs the common lifecycle:

- look up the registry entry;
- resolve the destination once;
- fetch the row when required;
- show the card-specific loading form;
- render a source-backed chip for a known cross-platform record that cannot hydrate;
- show a visible failure card for fetch, missing-registration, or not-found states;
- render the compact card and optional disclosure.

`recordMenuGroups` keeps “Ask Mingo” or “Display”, details, new-tab, and integration deep-link actions consistent between cards and inline record chips. `RecordAnchor`, `RecordChip`, and `RecordNavWrap` share the same destination and runtime navigation rules.

## Data and Loading Model

### Reference-Only and Fetch-Backed Records

Most records are fetch-backed: the registry supplies a `contentRefType`, and `useChatCardItem` retrieves the full row by ID. `deleted_data` and self-describing `video` records are reference-only. Deleted records render a visible tombstone; video markers decode into safe YouTube, Mux, or HTTPS MP4 metadata without a backing table row.

Reference-hydrated records such as GitHub, Slack, tenants, vendors, and other internal objects use the fetched object as the display-data source. The original reference contributes the resolved URL and target platform rather than competing title or preview values.

### Loading and Error States

Cards switch to their own skeleton when `loading` is set or a loading scope is active. Skeletons preserve the same meaningful geometry as loaded cards, including optional badges, action rows, media slots, metadata cells, and fixed portrait zones.

The dispatch intentionally fails loudly. A transient fetch failure, a record that cannot be loaded, and a successful request with no matching item produce distinguishable visible failure cards rather than silently removing content from the conversation.

## Media Fallbacks

`useCoverImageFallback` centralizes the chain **real cover → branded placeholder → no media**. It also handles a placeholder that fails, preventing cards from getting stuck on a broken image. `useEntityCardPlaceholder` resolves a runtime OG placeholder unless the caller explicitly supplies a URL or explicit `null`.

Portrait cards additionally inspect the natural image ratio. Wide covers fill the media slot; narrow or square artwork is contained over an edge-sampled background so artwork is not unnecessarily cropped. Compact cards generally use a fixed image slot and hide a failed image while preserving the slot's layout.

## Interaction and Accessibility

- Full cards use semantic anchors where the card itself is navigable.
- Compact cards expose external-link affordances only when a safe destination exists.
- Card footer actions prevent the surrounding card anchor from navigating.
- Disclosure controls expose expanded state and keep their action slot stable during loading.
- Loading cards use inert or aria-hidden content where controls are only visual placeholders.
- Ticket rows preserve button semantics when loaded and use inert loading rows while data is unavailable.
- Provenance labels are explicit for data-room and document cards; unknown provenance falls back to a neutral document label rather than implying private data.

## Extension Workflow

To add a chat-inline entity type:

1. Define the minimum row or reference shape needed by the card.
2. Implement the compact presentation and a matching skeleton.
3. Reuse `ContentCardFrame`, `EntityPortraitCard`, `AdminContentCard`, or the compact-card utilities where the anatomy matches an existing family.
4. Add one registry entry, including a fetch type and skeleton when the record is fetch-backed.
5. Resolve URLs through the shared destination path rather than composing a route inside the card.
6. Declare a disclosure only when media or other secondary content should be user-initiated.
7. Verify loading, empty, not-found, transient-error, modifier-click, and new-tab behavior.

## Detailed Sub-Module Documentation

The implementation is split into focused documentation pages:

- [Card Foundations](card-foundations.md) — shared frames, administrative grids, portrait anatomy, image fallback, placeholders, and link attributes.
- [Content Cards](content-cards.md) — editorial, program, people-hub, and media-rich content card variants.
- [Compact Integrations](compact-integrations.md) — compact records for GitHub, Slack, HubSpot, documents, tickets, roadmap work, and generic entities.
- [Dispatch and Navigation](dispatch-and-navigation.md) — registry lookup, hydration, destination resolution, action menus, chips, and click routing.
- [Media and Disclosure](media-and-disclosure.md) — block-card hoisting, expandable media, video rendering, placeholders, and deletion tombstones.

## Source Artifact

The documented implementation is supplied by the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core`. The source files used for this module are available in the pinned library revision at:

- [Entity Cards source directory](https://github.com/flamingo-stack/openframe-oss-lib/tree/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/entity-cards)
- [Dispatch implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/entity-cards/dispatch.tsx)
- [Shared portrait card](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/entity-cards/entity-portrait-card.tsx)
- [Disclosure implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/entity-cards/chat-card-disclosure.tsx)

## Operational Summary

Entity Cards is best understood as a boundary between chat transport and UI presentation. The registry and loader own identity, hydration, destination resolution, failure handling, and cross-card behavior. Individual cards own visual mapping, entity-specific labels, media treatment, and density-specific layout. Shared frames, skeletons, fallback hooks, and disclosure primitives keep those responsibilities consistent as the number of supported entity types grows.

# Chat Entity Cards

## Overview

The Chat Entity Cards module renders records referenced inside Mingo conversations as compact, actionable cards. It is implemented primarily by the `@flamingo-stack/openframe-frontend-core` artifact and consumed by the web application in this repository.

The module has three responsibilities:

- Dispatch a `ChatRef` to the correct card type through a single registry.
- Hydrate records when the reference contains only an identifier, while preserving a stable loading and failure state.
- Present records consistently across compact chat cards, full content cards, portrait rails, metadata panels, and expandable video disclosures.

The module is intentionally split between **pure presentation** and **runtime orchestration**. Individual cards render supplied data and link props. `dispatch.tsx` resolves destinations, fetches records, adds menu actions, selects the card, and coordinates loading, errors, and disclosures.

## Ownership and Dependencies

The card implementations come from the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core`, consumed by this repository at the pinned preview version recorded in the repository ecosystem metadata. The web application supplies runtime navigation, destination rules, API-backed hydration, and host-specific builders through dispatch options.

The module also relies on shared library capabilities for:

- Chat references and record-link protocol values.
- Loading scopes and skeleton primitives.
- Navigation and host-runtime adapters.
- Image placeholders, image sizing, and media fallback behavior.
- Status badges, tags, icons, cards, and typography.
- Entity video playback and caption identity resolution.

The principal implementation source is the library's `openframe-frontend-core/src/components/chat/entity-cards` directory. Source links below point to the verified library files supplied with the component inventory.

## Architecture Overview

```mermaid
flowchart TD
    Message["Chat message with record reference"] --> Dispatch["renderChatInlineEntityCard"]
    Dispatch --> Registry["CHAT_CARD_REGISTRY"]
    Registry --> Loader["ChatCardLoader"]
    Loader --> Destination["Resolve destination and target"]
    Loader --> Hydration["Fetch record by type and id"]
    Hydration --> State{{"Loading, loaded, or failure?"}}
    State -->|Loading| Skeleton["Type-specific skeleton"]
    State -->|Failure| Failure["Visible failure card or fallback chip"]
    State -->|Loaded| Card["Type-specific entity card"]
    Card --> Actions["Record menu and discussion action"]
    Card --> Disclosure["Optional video disclosure"]
    Disclosure --> Player["ChatVideoEntityCard"]
```

## Rendering Model

### Record References

A `ChatRef` identifies the record type and record id, and may already contain a title, preview, metadata, or destination. A reference can be fully renderable, or it can require hydration because the transport only supplied `record://<type>/<id>` information.

`renderChatInlineEntityCard` is the public entry point for inline record links. It performs the special handling for self-describing video markers and otherwise delegates to `ChatCardLoader`.

### Registry-Driven Dispatch

`CHAT_CARD_REGISTRY` is the module's single source of truth. Each entry defines a human label, optional hydration type, a loading skeleton, optional video disclosure kind, and a render function. The registry covers several families:

- Ref-shaped records such as GitHub activity, Slack messages, tickets, documents, financial records, vendors, website pages, and internal product-hub objects.
- Content records such as blog posts, case studies, customer interviews, product releases, investor updates, onboarding guides, design documents, security stories, and marketing campaigns.
- Program records for podcasts, webinars, and events.
- Roadmap, delivery, and internal task records.
- Ref-only tombstones and embedded videos.

This arrangement keeps card selection centralized. Adding a new inline card requires a presentation component or render branch, a registry entry, and the relevant hydration or destination configuration.

### Destination Resolution

`useRecordDestination` resolves the record URL once for both the card and the corresponding record chip. It combines the known `ChatRef`, the hydrated row where available, and the active chat runtime. The result includes:

- The canonical URL.
- The target platform.
- Whether the destination is a host route.
- Whether navigation should open a new tab.
- An optional document path for in-app navigation.

`RecordNavWrap` then applies runtime navigation behavior around the rendered card. The visible anchor remains useful for hover previews, copying, and modified clicks, while primary navigation follows the runtime's routing rules.

```mermaid
sequenceDiagram
    participant Message as "Chat message"
    participant Loader as "ChatCardLoader"
    participant Runtime as "Chat runtime"
    participant API as "Card data API"
    participant Card as "Entity card"

    Message->>Loader: ChatRef type and id
    Loader->>Runtime: Resolve destination rules
    Runtime-->>Loader: URL, platform, host route, tab decision
    Loader->>API: Fetch full item when registry requires hydration
    API-->>Loader: Item or failure
    Loader->>Card: Render item, destination, and actions
    Card-->>Runtime: Navigate through RecordNavWrap
```

## Loading, Layout Stability, and Errors

### Type-Specific Skeletons

Cards own their loading forms. A card switches to its skeleton when either its `loading` prop is true or an enclosing loading scope is active. This keeps the loaded card and skeleton aligned by reusing the same box dimensions, rows, media slots, and optional content rules.

Examples include:

- `BlogCard`, `CaseStudyCard`, `CustomerInterviewCard`, `InvestorUpdateCard`, and `OnboardingGuideCard` provide density-specific skeletons.
- `AdminContentCard` reserves title, subtitle, summary, badge, metadata, and action rows when requested.
- `EntityPortraitCard` preserves its media, title, and person zones.
- Compact cards use the shared compact-card skeleton primitives.
- `ChatCardLoading` adds the registry's skeleton and reserves disclosure actions where applicable.

### Failure Semantics

Hydration failures are visible rather than silently omitted. `ChatCardLoader` distinguishes a transient request error, a request that never ran, and a successful request with no matching record. Each produces a `CardLoadFailure` state with the card label and reference id.

If a record is not found but a source citation is available, the loader falls back to a `RecordChipBox` so the user can still follow the source destination. This preserves the distinction between an unavailable record and an invented or unresolvable record.

## Shared Card Surfaces

### Content Card Frame

`ContentCardFrame` and its exported classes define the shared surface for full cards. The frame uses a rounded border, transparent card background, accent border on hover, and a soft accent shadow. The isolated stacking context keeps scaled cover images clipped to the rounded corners.

`CONTENT_CARD_SKELETON_FRAME_CLASS` removes the interactive hover treatment for loading and non-interactive states.

### Admin Content Card

`AdminContentCard` is the flexible full-card layout used by employee entries, investor updates, and other administrative content. It provides:

- A cover image with placeholder and edge-color support.
- A clamped title, optional subtitle, summary, badges, metadata row, and actions.
- `reserveRows` to keep cards in a grid equal in height.
- A skeleton drawn in the same structural boxes.
- Image loading state tracking by URL, preventing a newly swapped image from flashing before its skeleton returns.

`AdminContentCardGrid` complements it by reserving a complete page of cells during loading, on short pages, and on empty pages. This prevents pagination and grid content from shifting between states.

### Compact Cards

Compact cards are horizontal, chat-friendly renderings. They commonly include an icon or thumbnail, a title, a secondary metadata row, a clamped preview, and an external-link affordance. They are used for records such as:

- Campaigns.
- Data-room and Markdown documents.
- GitHub activity.
- HubSpot tickets.
- Employee entries.
- Investor updates.
- Blog posts, guides, case studies, and customer interviews.

The compact layout uses inline-content-safe elements when it is placed inside a message paragraph. `BlockCard` exists for the opposite case: block-level content that must be hoisted out of paragraph content.

### Portrait Cards

`EntityPortraitCard` is the shared rail and strip anatomy. It fixes the three major zones across entity types:

1. A wide media slot with a content-type badge positioned in the title area rather than over the image.
2. A fixed title zone with consistent line clamping.
3. A fixed person or metadata footer zone.

Real images take precedence over generated placeholders. Wide images fill the slot, while narrow images use an edge-sampled background and contained rendering. This makes square podcast artwork and wide editorial covers coexist without a flat filler background.

## Card Families

### Editorial and Story Cards

`BlogCard` supports default, compact, and portrait densities. It renders title, summary, author, publication date, view count, categories, and an optional video badge. It delegates link resolution to the caller and uses the shared cover fallback chain.

`CaseStudyCard` adds person attribution, MSP identity, and several specialized densities. The result density highlights the first complete metric, while the menu density can preview a featured highlight video on hover or focus. The default, compact, and portrait forms remain focused on the story itself.

`CustomerInterviewCard` follows the same presentation contract and adds video signaling. Its person row combines customer identity, job title, and MSP branding.

`InvestorUpdateCard` uses a calendar cue, period metadata, update number, and strategic update content. Its default density is based on `AdminContentCard`, while compact and portrait densities are optimized for chat and related-content rails.

`OnboardingGuideCard` supports catalog, default, compact, and portrait layouts. It formats step, section, author, duration, and cleaned Markdown previews. Video thumbnails and generated covers participate in the same fallback chain.

### Administrative and Operational Cards

`CampaignCardAdmin` presents a compact campaign with start date, goal count, and description. It is pure presentation and accepts a pre-composed anchor bundle.

`DesignDocCard` displays the document title, DRI, update date, readiness or lifecycle status, completion state, summary, and contributing people. Its helper functions centralize the metadata line and avatar-stack mapping.

`ChatTicketItem` is a fixed-height interactive ticket row rather than a content card. It maps canonical ticket status to a status tag, supports an unread notice, and can show the status of linked delivery work. Its loading form is inert and preserves the same row geometry.

`DeletedDataCard` is a tombstone. It intentionally keeps a visible muted record in the thread, shows what kind of item was removed, and can state whether recovery may be possible. It does not fetch or navigate.

### Source and Integration Cards

`GitHubActivityCard` unifies commits, pull requests, and pull-request reviews. It normalizes display titles, review state, repository names, identifiers, and dates for both row and compact variants.

`HubspotTicketCard` presents priority, status, customer email, description, company, and update date. It supports both compact and row variants.

`DataRoomDocCard` requires an explicit provenance badge. The caller must resolve the source label, preventing a failed source lookup from being misrepresented as a private data-room document.

`GenericEntityCard` provides a safe compact fallback for entities that need a title, preview, optional badge, facts, and date but do not justify a bespoke card.

## Video Disclosures

### Disclosure Registry

`CHAT_CARD_DISCLOSURE` currently defines the `VIDEO` kind. `CHAT_CARD_DISCLOSURES` owns the action labels, icon, extraction function, and renderer for each kind. This makes adding another disclosure kind a registry change rather than a card-specific convention.

`useChatCardDisclosure` returns two pieces:

- An action for the card footer.
- A collapsible panel rendered below the card.

The action is reserved in loading and no-content states when the record type can carry a video. The panel mounts on first open and unmounts after the closing transition, ensuring a closed player does not continue playing out of sight.

### Video Extraction and Playback

`chatCardDisclosureOf` and `videoFromItem` normalize video fields from both ChatRef metadata and hydrated content rows. They recognize direct video URLs, YouTube URLs, highlight URLs, and poster fields.

`ChatVideoEntityCard` reuses `EntityVideoSection`, the same player section used by detail pages. It preserves full-video and highlight tabs, YouTube and Mux routing, posters, captions, and fullscreen behavior while omitting duplicated title and action chrome inside the chat panel.

Embedded video references are self-describing. `dispatch.tsx` decodes safe markers for YouTube ids, Mux playback ids, and encoded HTTPS MP4 URLs. Undecodable markers fall back to ordinary loader behavior instead of creating a player from untrusted or incomplete data.

## Image and Media Fallbacks

The module consistently follows a cover fallback chain:

1. Use the record's real image.
2. Use the caller-provided or generated placeholder.
3. Render a clean background or glyph if neither is available.

`BlogImagePlaceholder` renders a generated cover in an inline-content-safe span and hides broken images so the background remains clean. `CoverImageTile` derives the branded placeholder from a title, site name, and domain.

`useCoverImageFallback` centralizes error recovery for entity cards. `useEntityCardPlaceholder` lets the host provide a pre-resolved generated cover without forcing the presentation component to know the host's image endpoint.

## Actions and Navigation Menus

The loader computes record actions once and shares them between the card and the record chip. The menu may include:

- Ask Mingo or Display.
- Open Details in the current route.
- Open Details in a new tab when the runtime allows tabs.
- Open an external integration destination, such as ClickUp.

`recordMenuTerms` supplies type-specific wording and icons. This prevents a card and its inline chip from exposing different actions for the same record.

The primary card link is wrapped in `RecordNavWrap`. This allows the runtime to close panels, select host routes, or open external destinations consistently while retaining standard anchor semantics.

## Context and Mention Integration

The surrounding Mingo context system supplies the record references that eventually become cards. The application-side context components fetch tickets, policies, and queries, map them to `ChatContextItem` values, and render shared context lists. Selected items become record references in the chat protocol.

Mention chips use a related but distinct path. `RecordChipBoundary`, `RetryingRecordChip`, and the failure registry keep an inline chip readable when a record lookup fails. Failed reads back off at 5 seconds, 30 seconds, and 5 minutes, then stop retrying until the page reloads. This avoids repeatedly suspending a sentence for a permanently missing record.

Chat references to earlier conversations are also rendered as record chips. The application resolves a conversation title through the chat GraphQL endpoint, distinguishes an unavailable conversation from a temporary lookup failure, and always preserves a link when the conversation can still be opened.

## Important Contracts

### Pure Presentation

Cards such as `BlogCard`, `CaseStudyCard`, `CustomerInterviewCard`, `GitHubActivityCard`, `HubspotTicketCard`, `DataRoomDocCard`, and `GenericEntityCard` do not invent routes. Callers provide `href`, `target`, `rel`, or a complete anchor prop bundle.

### Single Destination Decision

Destination resolution must happen through the loader or the host's canonical resolver. Card implementations should not independently decide whether a record opens in the hub, an external application, or a new tab.

### Stable Loading Geometry

The loading form must use the same structural boxes as the loaded form. Optional rows should be explicitly marked or excluded from reserved skeleton geometry so a record resolving with less data does not shift neighboring cards.

### Safe Media Handling

Only validated or known media destinations should reach playback. Embedded marker decoding accepts fixed hosts or HTTPS URLs, and player-level URL routing remains the source of truth for video safety.

### Loud Failures

A missing or failed card should not silently disappear. Use the visible failure state or a source chip fallback so users can distinguish unavailable data from an empty answer.

## File Reference

The following verified source files define the core of the module:

- [`dispatch.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/entity-cards/dispatch.tsx) — registry, hydration, destination resolution, actions, and public dispatch.
- [`content-card-frame.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/entity-cards/content-card-frame.tsx) — shared full-card frame.
- [`admin-content-card.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/entity-cards/admin-content-card.tsx) — full administrative card and skeleton.
- [`admin-content-card-grid.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/entity-cards/admin-content-card-grid.tsx) — page-stable card grid.
- [`entity-portrait-card.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/entity-cards/entity-portrait-card.tsx) — shared rail and strip card.
- [`chat-card-disclosure.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/entity-cards/chat-card-disclosure.tsx) — expandable content registry and state.
- [`chat-video-entity-card.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/entity-cards/chat-video-entity-card.tsx) — inline video player composition.
- [`blog-card.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/entity-cards/blog-card.tsx), [`case-study-card.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/entity-cards/case-study-card.tsx), and [`customer-interview-card.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/entity-cards/customer-interview-card.tsx) — editorial and story cards.
- [`chat-ticket-item.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/entity-cards/chat-ticket-item.tsx) — ticket row presentation.
- [`github-activity-card.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/entity-cards/github-activity-card.tsx) and [`hubspot-ticket-card.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/entity-cards/hubspot-ticket-card.tsx) — integration-specific compact cards.
- [`record-chip-boundary.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/context/mention-chips/record-chip-boundary.tsx) and [`retrying-record-chip.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/context/mention-chips/retrying-record-chip.tsx) — application-side chip recovery around record references.

## Summary

Chat Entity Cards provide the presentation and orchestration layer that turns Mingo's record references into stable, navigable, and explainable UI. The registry centralizes supported record types, the loader centralizes hydration and destination decisions, shared card primitives keep visual geometry consistent, and disclosure infrastructure makes rich media opt-in rather than an automatic layout shift. Together these contracts allow new entity types to be added without duplicating navigation, loading, failure, or media behavior.

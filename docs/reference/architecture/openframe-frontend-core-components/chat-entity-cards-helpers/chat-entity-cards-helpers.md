# Chat Entity Cards Helpers

## Purpose

The Chat Entity Cards Helpers module is the shared presentation and integration layer for records surfaced inside chat. It is supplied by the `@flamingo-stack/openframe-frontend-core` library and run by the OpenFrame OSS Frontend web application.

The module provides four related capabilities:

- Compact and full-density cards for programs, roadmap items, Slack messages, and shipped-work entries.
- Consistent links for records and content across host navigation, embedded chat, cross-platform destinations, and new-tab behavior.
- Resilient cover and placeholder-image handling.
- Inline record chips that reuse the same destination and action rules as entity cards.

The module is intentionally split between pure presentation components and runtime-aware helpers. Cards render data and controls, while link hooks, navigation wrappers, and the chat runtime decide how a destination is opened.

## Module Boundary and Ownership

Most components in this module come from the OpenFrame OSS Library source tree. The application consumes them through the pinned frontend-core package:

- Package: `@flamingo-stack/openframe-frontend-core`
- Consumed version: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`
- Library repository: [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib)
- Application repository: [OpenFrame OSS Frontend](https://github.com/flamingo-stack/openframe-oss-frontend)

The application-specific mention-chip adapter is implemented in `apps/web` and uses the library's `RecordChip` component. It resolves REST and GraphQL records before handing them to the shared chip surface.

## Architecture Overview

```mermaid
flowchart LR
    ChatMessage["Chat message or context item"] --> MentionResolver["Application mention resolver"]
    ChatMessage --> CardDispatch["Chat card dispatch"]
    MentionResolver --> RecordChip["RecordChip"]
    CardDispatch --> ProgramCard["ProgramCard"]
    CardDispatch --> RoadmapCard["RoadmapCard"]
    CardDispatch --> SlackCard["SlackMessageCard"]
    CardDispatch --> ContentCard["Content card helpers"]
    RecordChip --> Destination["Resolved record destination"]
    ProgramCard --> LinkResolver["useEntityCardLink"]
    RoadmapCard --> LinkResolver
    SlackCard --> LinkResolver
    ContentCard --> ContentLink["useContentCardLink"]
    LinkResolver --> Navigation["RecordNavWrap and executeNavigation"]
    ContentLink --> Navigation
    Navigation --> Runtime["Chat runtime and panel"]
    Navigation --> Browser["Host route, external URL, or new tab"]
```

The central invariant is that the rendered anchor and the click handler must agree about the destination and whether navigation opens in the current tab. `useEntityCardLink`, `RecordAnchor`, and `RecordNavWrap` preserve that invariant for entity records. `useContentCardLink` provides the equivalent behavior for content records such as releases and stories.

## Component Groups

### Program Card Defaults

The program-card defaults file supplies the minimum configuration needed to render compact podcast, webinar, and event cards without requiring a host-specific catalog configuration.

- `DEFAULT_PROGRAM_CONFIGS` contains minimal configurations for `podcast`, `webinar`, and `event`.
- `config.type` selects presentation behavior.
- `config.labels.singular` supplies the compact subtitle, such as `Episode`, `Webinar`, or `Event`.
- Catalog-only fields remain safe placeholders so compact chat rendering does not depend on hub-only routes, icons, or API endpoints.
- Hosts can override an entry through `extras.programConfigs` when a richer catalog configuration is required.

This defaulting behavior prevents a missing embedder configuration from degrading a program card into a bare text chip.

Source: [`program-card-defaults.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/entity-cards/program-card-defaults.ts)

### Product Release Prop Builders

The product-release defaults file defines two levels of derived card data:

- `defaultBuildProductReleaseCardProps` supplies the compact-card contract: `coverImage`, `hasVideoCover`, and a timezone-safe `formattedDate`.
- `buildProductReleaseCardProps` supplies the richer catalog contract: release type and status, badge color, view count, author metadata, and changelog counts.
- `ProductReleaseCardDerivedProps` documents the complete rich result.

The compact builder deliberately uses a small heuristic. When a video URL exists, it prefers the main or highlight video thumbnail. Otherwise, it falls back to the featured image and then the Open Graph image. The rich builder delegates cover selection to `resolveReleaseCover`, validates release types against the supported enum, and counts each changelog collection defensively.

Both builders use `formatReleaseDate`, avoiding the date-only UTC conversion issue that can shift a release date to the previous day in some time zones.

Source: [`product-release-card-defaults.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/entity-cards/product-release-card-defaults.ts)

### Program Presentation

`ProgramCard` is a pure presentation component for podcasts, webinars, and events. It supports five densities:

- `default`: full detail card with cover, description, metadata, tags, hosts, media gallery, and an action.
- `sm`: compact horizontal card for inline chat results.
- `portrait`: shared vertical rail anatomy for mixed-content strips.
- `feature`: editorial card with a large cover and descriptive body.
- `row`: compact editorial row with a square cover.

The component does not resolve navigation itself. Callers provide the detail URL, and the card applies `useEntityCardLink` so the rendered link follows runtime and cross-platform rules. It also owns its loading representation through `ProgramCardSkeleton`, which keeps skeleton geometry aligned with the loaded card.

Important presentation behaviors include:

- Published podcasts expose a play affordance; scheduled podcasts do not.
- Compact metadata is built through the shared `programMetaLine` dispatch, preventing podcast, webinar, and event surfaces from disagreeing.
- Event date ranges use the end date when available.
- Host data accepts either structured arrays or serialized JSON and degrades safely when malformed.
- Gallery clicks are captured before an enclosing whole-card anchor can navigate, allowing the image modal to open instead.
- A generated placeholder is selected through `useEntityCardPlaceholder` when no cover is available.

Source: [`program-card.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/entity-cards/program-card.tsx)

### Record Navigation And Anchors

The record navigation group makes record links consistent across citations, source rows, search results, inline cards, and chips.

`RecordAnchor` is the shared anchor wrapper. It receives a resolved `RecordLinkTarget`, passes the URL and navigation metadata to `RecordNavWrap`, and renders the actual library link with matching `target` and `rel` attributes.

`RecordNavWrap` intercepts primary clicks during capture and routes them through `executeNavigation`. It intentionally leaves modifier clicks, middle clicks, and non-anchor controls to the browser or to the control itself. It also:

- Avoids claiming clicks outside the card subtree, including portal-rendered menus.
- Ignores buttons such as vote controls and image-gallery controls.
- Closes the chat panel after handled same-tab navigation.
- Keeps the panel open for new-tab navigation.
- Carries an optional documentation path for in-app documentation destinations.

This design separates the card's semantic anchor from the runtime's navigation policy while keeping both decisions synchronized.

Sources:

- [`record-anchor.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/entity-cards/record-anchor.tsx)
- [`record-nav-wrap.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/entity-cards/record-nav-wrap.tsx)

### Record Chips

`RecordChip` is the public entry point for an inline record reference. It chooses among three states:

- Loading: renders an inline chip skeleton.
- No chat runtime: renders a non-link label.
- Runtime present: delegates to a host-route chip or a resolved record chip.

`ResolvedRecordChip` derives the record's source information from the current message, resolves the same destination used by the record card, and passes the result to `RecordChipBox`. This means a chip adjacent to a card does not invent a second URL or navigation policy.

`RecordChipBox` combines the label, link, and optional trailing action in one inline box. In a message it can expose the record's action menu. Outside a message, it can expose an explicit new-tab control when the runtime permits tabs.

Sources:

- [`record-chip.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/entity-cards/record-chip.tsx)
- [`record-chip-box.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/entity-cards/record-chip-box.tsx)
- [`resolved-record-chip.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/entity-cards/resolved-record-chip.tsx)

### Roadmap Cards And Voting

`RoadmapCard` supports both the rich roadmap-page card and the compact chat card.

The rich density presents:

- A task or product icon.
- Title, quarter, item ID, status, and description.
- Visibility state such as `Public` or `Team only`.
- Assignees, target version, Figma link, and screenshot gallery when present.
- Optional upvote and downvote controls.

The compact density is link-oriented and reports task context, status, votes, design and screenshot indicators, and assignees. If no safe link exists, it renders a static card rather than an invalid anchor.

`TaskTypeIcon` maps ClickUp `custom_item_id` values to recognizable icons such as bug, request, feature, story, epic, milestone, and task. It provides a type-aware fallback when a roadmap item has no usable logo.

`RoadmapVoteButton` is deliberately presentation-only. The parent supplies the click handler, active state, count, and disabled state. In a loading scope it preserves the button shape while replacing only the count with a skeleton.

Sources:

- [`roadmap-card.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/entity-cards/roadmap-card.tsx)
- [`roadmap-vote-button.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/entity-cards/roadmap-vote-button.tsx)
- [`task-type-icon.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/entity-cards/task-type-icon.tsx)

### Slack Message Cards

`SlackMessageCard` provides compact and row presentations for Slack message records. It is pure presentation and accepts an optional `anchorProps` bundle from the caller.

The component extracts a channel from the structured item first and then from a Slack archive URL. It validates that a parsed URL belongs to a Slack domain before reading its archive channel segment. Dates are formatted in the local timezone, and malformed or absent URLs produce a safe static card rather than a broken link.

The compact card shows Slack identity, title, preview, channel, update date, and an external-link affordance. The row variant is optimized for dense activity or search lists. Both variants have loading forms that preserve their final geometry.

Source: [`slack-message-card.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/entity-cards/slack-message-card.tsx)

### Content Links

`useContentCardLink` is the content-record equivalent of the entity-card link helper. It composes a content URL through the runtime when available, resolves target and referrer attributes through `useEntityCardLink`, and invokes `executeNavigation` for primary clicks.

It is intended for cards that open content records such as releases, stories, or other host-managed content. The hook keeps URL composition, new-tab behavior, and click execution in one path so list cards and related-content rails do not drift.

Source: [`use-content-card-link.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/entity-cards/use-content-card-link.ts)

### Shared Link Resolution

`useEntityCardLink` resolves the anchor attributes used by pure presentation cards. Explicit `target` and `rel` props take precedence, which allows a chat dispatcher to precompute one decision and pass it to both rendering and navigation. Without explicit overrides, the hook consults the chat runtime and the shared `navLinkTarget` policy.

When a new-tab target is supplied without a relation, the hook supplies a safe relation automatically. When no runtime is mounted, it preserves same-tab behavior and leaves the target and relation undefined.

Source: [`use-entity-card-link.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/entity-cards/use-entity-card-link.ts)

### Cover Images And Placeholders

The image helpers provide two complementary policies:

- `useEntityCardPlaceholder` chooses a generated cover URL, while allowing an explicit URL or explicit `null` to override the runtime-derived placeholder. It supports wide and square output for catalog and compact chat cards.
- `useCoverImageFallback` exposes a common real-cover to branded-placeholder to empty-slot chain. The hook centralizes image-error state so cards do not implement subtly different fallback logic.
- `hideOnError` remains available for compact slots whose legacy behavior is to hide a broken image and retain the slot background.

Sources:

- [`use-entity-card-placeholder.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/entity-cards/use-entity-card-placeholder.ts)
- [`use-cover-image-fallback.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/entity-cards/use-cover-image-fallback.ts)

### What I Shipped Cards

`WhatIShippedCard` is a thin adapter over the shared `EmployeeEntryCard`. It maps `entry_month` through `formatEntryMonthUTC` and supports both dashboard and related-content usage:

- Dashboard usage can provide owner actions.
- Related-content usage can provide whole-card anchor properties.
- Loading behavior is delegated to the shared employee-entry card.

The adapter keeps the visual card identical in both surfaces while allowing each surface to provide its own interaction model.

Source: [`what-i-shipped-card.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/entity-cards/what-i-shipped-card.tsx)

## Application Mention Resolution

The web application adds a self-fetching adapter for REST and AI-agent GraphQL mention types in `rest-mention-chips.tsx`. It resolves:

- Policies through the Fleet API and the monitoring policy route.
- Queries through the Fleet API and the monitoring query route.
- Tickets through the AI-agent GraphQL endpoint and the ticket dialog route.

The resolver layer is intentionally non-throwing at the presentation boundary. A failed or missing lookup falls back to the record ID, or to a caller-provided fallback label. Suspense renders a loading `RecordChip`, and an error boundary renders a non-linked fallback chip.

Fleet records also respect the role gate. When access is denied, the application does not issue the lookup and renders the known label without a link. This prevents the chip from implying that a page is available when the corresponding backend route is closed.

Source: [`rest-mention-chips.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/mingo/context/mention-chips/rest-mention-chips.tsx)

## Runtime Flow

```mermaid
sequenceDiagram
    participant Message as "Chat message"
    participant App as "Web mention resolver"
    participant API as "REST or GraphQL API"
    participant Chip as "RecordChip"
    participant Destination as "Destination resolver"
    participant Runtime as "Chat runtime"
    participant Browser as "Browser"

    Message->>App: Read marker and record ID
    App->>API: Resolve display label and URL
    API-->>App: Return record data or a failed lookup
    App->>Chip: Render label, ID, and optional href
    Chip->>Destination: Resolve record destination when needed
    Destination-->>Chip: Return URL, host route, path, and tab decision
    Chip->>Runtime: Route a primary anchor click
    Runtime->>Browser: Navigate in place or open a new tab
```

## State And Failure Behavior

| Situation | Result |
|---|---|
| A card is loading | The card renders its own geometry-matched skeleton. |
| A program config is absent | Compact podcast, webinar, and event cards use `DEFAULT_PROGRAM_CONFIGS`. |
| A release builder is absent | Compact cards use the small default builder; rich views use the full builder. |
| A cover is missing | The card uses a generated placeholder when configured, then an empty media state. |
| A placeholder also fails | The shared fallback hook removes the failed image from the rendered media path. |
| A record has no destination | The chip or compact card renders without a link. |
| A record destination is cross-platform | The link target and click router use the same new-tab decision. |
| A user clicks a button inside a card | The card navigation wrapper does not redirect; the button keeps control. |
| A user uses a modifier or middle click | Native browser link behavior is preserved. |
| A Fleet mention is unauthorized | The application skips the lookup and renders a non-linked fallback chip. |
| A mention lookup fails | The chip remains visible with the fallback label or ID. |

## Integration Guidance

When adding a new chat entity card:

1. Keep the card presentational. Accept `href`, `target`, `rel`, and event handlers from the caller rather than embedding host routing.
2. Use `useEntityCardLink` for record-like cards and `useContentCardLink` for content URLs.
3. Resolve the destination once and pass the same result to both the anchor attributes and the runtime navigation wrapper.
4. Provide a loading form that matches the loaded card's dimensions.
5. Use `useEntityCardPlaceholder` and `useCoverImageFallback` instead of creating a local image-error chain.
6. Render a static state when a URL is absent; do not manufacture a route.
7. Keep nested buttons, galleries, and menus outside the card navigation path by honoring the existing button and anchor guards.
8. Reuse the same record destination for an inline chip and its corresponding card.

## Dependency And Delivery Context

OpenFrame OSS Frontend consumes this module from `@flamingo-stack/openframe-frontend-core`. The repository also consumes `async_nats` version `0.53.1` and `openframe_common` version `v0.0.77`, but those dependencies are outside the presentation responsibilities documented here.

The application publishes the `openframe_console` Cargo artifact at version `0.1.0`. The available repository graph records no downstream consumers for the application, and its coverage is partial, so an empty consumer list is not evidence that no external system uses it.

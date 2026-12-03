# Compact Integrations

The Compact Integrations module is the entity-card layer for presenting records from external systems and OpenFrame product surfaces inside chat and related activity views. It is implemented in the `@flamingo-stack/openframe-frontend-core` package and consumed by this repository's web application.

The module favors pure presentation: callers resolve records, compose destinations, and provide typed link props; cards render the supplied data without fetching or owning navigation policy. The result is a consistent compact-card experience across GitHub, HubSpot, Slack, data-room documents, roadmap items, and generic records.

## Module Scope

The module contains ten core components:

| Component | Primary Role |
| --- | --- |
| `GenericEntityCard` | Fallback card for arbitrary entities and documents. |
| `GitHubActivityCard` | Compact or row presentation for commits, pull requests, and pull-request reviews. |
| `HubspotTicketCard` | Compact or row presentation for HubSpot tickets. |
| `SlackMessageCard` | Compact or row presentation for Slack messages. |
| `DataRoomDocCard` | Compact presentation for data-room and OpenFrame documentation records. |
| `ChatTicketItem` | Interactive customer-facing ticket row with status, unread, and linked-work signals. |
| `RoadmapCard` | Rich roadmap card or compact chat-inline roadmap/delivery/task card. |
| `RoadmapVoteButton` | Presentation and interaction control for roadmap votes. |
| `TaskTypeIcon` | Maps ClickUp custom item types to recognizable icons. |

All components are client components. They share compact-card classes, loading primitives, status treatments, icons, and typed entity models from the same frontend-core package.

## Architectural Position

The host application and chat dispatcher remain responsible for data access, record-link parsing, route selection, and cross-application navigation. Compact Integrations supplies reusable views at the final presentation boundary.

```mermaid
flowchart LR
    Host["Host Application"] --> Dispatcher["Chat Record Dispatcher"]
    Dispatcher --> Data["Typed Entity Data"]
    Dispatcher --> Links["Resolved Link Props"]
    Data --> Cards["Compact Integrations"]
    Links --> Cards
    Cards --> UI["Chat or Activity UI"]
    Cards --> Loading["Loading Scope and Skeletons"]
    Cards --> Shared["Shared Status, Icon, and Card Utilities"]
```

The published package is consumed by OpenFrame OSS Frontend at the pinned preview version `@flamingo-stack/openframe-frontend-core@0.0.977`. The package source for this module is maintained in [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/tree/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core).

## Common Rendering Contract

Most cards implement the same rendering pipeline:

1. Read the shared loading scope.
2. Render a component-specific skeleton when loading.
3. Normalize optional values such as dates, URLs, labels, and provider metadata.
4. Build a compact body from the entity's typed item shape.
5. Render the body as a supplied anchor, a safe item URL, or a non-interactive static surface.

```mermaid
flowchart TD
    Start["Receive Typed Item"] --> Scope{{"Loading Scope?"}}
    Scope -->|"Yes"| Skeleton["Render Matching Skeleton"]
    Scope -->|"No"| Normalize["Normalize Optional Fields"]
    Normalize --> Body["Compose Card Body"]
    Body --> Anchor{{"Anchor Props Supplied?"}}
    Anchor -->|"Yes"| RuntimeLink["Render Host-Composed Link"]
    Anchor -->|"No"| SafeUrl{{"Safe URL Available?"}}
    SafeUrl -->|"Yes"| UrlLink["Render Safe External Link"]
    SafeUrl -->|"No"| Static["Render Static Card"]
```

### Presentation And Navigation Separation

`anchorProps` is a deliberate boundary. A host can supply `href`, an optional new-tab target, a safe `rel` value, and an optional click handler without making the card know which runtime, router, or application owns the destination. This supports internal routes, external provider URLs, and cross-application record viewers using the same visual component.

When no anchor bundle is provided, cards that have a safe item URL may create an external link. If neither a caller-provided anchor nor a safe URL exists, the card remains static and exposes an `aria-label` explaining that no link is available.

The source implementations use `safeHref` before turning item URLs into links. Provider-specific parsers also reject malformed URLs or unexpected hosts before displaying derived repository or channel metadata.

## Generic Entity Card

`GenericEntityCard` is the extensibility fallback. It accepts a small, provider-neutral item shape:

- `id` and required `title` identify the entity.
- `preview`, `subtitle`, and `dateUpdated` provide optional context.
- `badge` adds a status badge using the shared success, error, warning, cyan, or default schemes.
- `facts` renders labeled metadata pairs.
- `url` is used only after safe URL normalization.

The card is intentionally presentation-only. It does not infer provider semantics or fetch additional information. It displays a trailing external-link icon when a safe URL exists and uses a skeleton with title, badge, content, and metadata rows while loading.

Source: [generic-entity-card.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/entity-cards/generic-entity-card.tsx)

## GitHub Activity Card

`GitHubActivityCard` unifies three GitHub activity kinds under `GitHubActivityItem`:

- `commit`
- `pull_request`
- `pr_review`

It has two layouts:

- `compact` is an inline chat card with a provider icon, normalized title, activity kind, identifier, repository, date, and optional review-state badge.
- `row` is a denser activity-list row with the activity identifier, title, repository, and date.

### GitHub Normalization

The component contains small, deterministic presentation helpers:

- `parseRepoFromUrl` accepts only `github.com` URLs and extracts `owner/repository`.
- `kindLabel` maps activity kinds to `Commit`, `PR`, or `Review`.
- `formatActivityId` formats PR and review IDs as numbered references and shortens full commit SHAs.
- `parseGithubTitle` removes recognized `[commit]`, `[PR #123]`, and `[review: APPROVED]` prefixes without a large backtracking expression.
- `reviewStateLabel` maps review states to short labels such as `Approved`, `Changes`, and `Pending`.

Review state affects the compact card's badge color but does not change the supplied destination. The component also supports a shared loading shape for both variants.

Source: [github-activity-card.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/entity-cards/github-activity-card.tsx)

## HubSpot Ticket Card

`HubspotTicketCard` presents a `HubspotTicketItem` in `compact` or `row` form.

The compact form displays the title, priority badge, status badge, customer email, description preview, customer company, and update date. The row form prioritizes scanability: title, preview, status, and date share one horizontal line.

Two mappings keep provider values readable and visually consistent:

- `formatToken` converts values such as `WAITING_ON_CONTACT` into title case.
- `priorityScheme` maps urgent, high, and medium priorities to error, warning, and cyan treatments.
- `statusScheme` maps closed tickets to success and open tickets to warning.

A missing description is rendered as the explicit placeholder `No description provided.` rather than leaving an ambiguous empty area. Skeletons preserve the expected title, badge, email, description, and metadata proportions.

Source: [hubspot-ticket-card.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/entity-cards/hubspot-ticket-card.tsx)

## Slack Message Card

`SlackMessageCard` presents a Slack message with Slack branding, author or record title, message preview, channel, and local update date.

The channel can come directly from `item.channel` or be derived from a Slack archive URL. `parseChannelFromUrl` accepts only hosts ending in `.slack.com` and extracts the segment after `archives`. This prevents unrelated URLs from being presented as Slack channels.

The compact view uses a provider icon and channel metadata. The row view uses a fixed-width title and channel column for activity-list alignment. When no preview or metadata exists, shared filler content maintains the compact card's stable geometry. Both variants have matching loading treatments.

Source: [slack-message-card.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/entity-cards/slack-message-card.tsx)

## Data-Room Document Card

`DataRoomDocCard` renders records identified as data-room or OpenFrame documentation items. It shows:

- The document title.
- A required provenance badge.
- An optional document path.
- An optional preview.

The required `badgeText` is an important data-integrity contract. The consumer must resolve the source repository through its own source-label registry before rendering the card. The card intentionally has no default badge because silently labeling an unresolved document as `Data Room` could misrepresent provenance and access expectations.

Unlike the provider cards, this component only becomes a link when `anchorProps` is supplied. That keeps record URL composition and cross-application routing entirely in the runtime layer. Without link props it renders a static card.

Source: [data-room-doc-card.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/entity-cards/data-room-doc-card.tsx)

## Chat Ticket Item

`ChatTicketItem` is a customer-facing ticket list row rather than an external-record compact card. It is a forwarded button when loaded and interactive, and an inert loading `div` while loading.

The row supports:

- Canonical or custom ticket statuses through `resolveStatusTagProps` and `resolveTicketStatus`.
- A caller-provided `statusLabel`, useful for provider-specific lifecycle labels.
- A custom `statusKind` and `statusColor` for non-canonical statuses.
- A caller-provided subtitle, or a default composition from ticket number, category, and relative time.
- An unread state that replaces the subtitle with `You have a new unread message` and changes the secondary text and chevron to the open-yellow treatment.
- An optional linked-work chip with a wrench icon and the linked task's current label.

Loading is one explicit switch: the shared loading scope or the `loading` prop causes the same row geometry to be rendered with text bars, a status-tag skeleton, and a static chevron. This prevents layout shifts and avoids exposing a loading row as an interactive control.

The loaded row calls `onClick` with only the ticket ID. Navigation and ticket retrieval remain host responsibilities.

Source: [chat-ticket-item.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/entity-cards/chat-ticket-item.tsx)

## Roadmap Card

`RoadmapCard` supports two substantially different densities:

- `default` is a rich roadmap-page card with title, quarter and ID, status, description, visibility, assignees, target version, screenshots, Figma access, and vote controls.
- `sm` is a compact chat-inline card for roadmap items, delivery items, and internal tasks.

The component is pure with respect to navigation and voting. The compact branch receives an optional `href`, target, and relation. The default branch receives vote state and an `onVote` callback; it does not decide how votes are persisted.

### Compact Roadmap Behavior

The compact branch selects its icon slot in this order:

1. A type icon for internal tasks or records with a ClickUp custom item ID and no usable image.
2. A proxied external logo image when one is available.
3. A two-letter title fallback.

It can also display status, quarter, target version, vote counts, Figma and screenshot indicators, assignees, and a description. Delivery and internal-task cards receive a semantic fallback label when quarter and version are absent.

### Default Roadmap Behavior

The default branch renders a stable framed card with responsive status placement. Users can vote up or down, open screenshots in an image gallery, open a Figma URL in a new tab, and inspect target-version and visibility badges. A DOM `id` can be supplied so the host can deep-link and scroll to a roadmap item.

Roadmap loading is controlled by either the shared loading scope or the explicit `loading` prop. The skeleton mirrors the selected density and, for the default branch, includes the vote area when the caller supplied an `onVote` handler.

Source: [roadmap-card.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/entity-cards/roadmap-card.tsx)

## Roadmap Voting

`RoadmapVoteButton` is the controlled vote control used by the default `RoadmapCard`. Its caller supplies:

- The vote type, `up` or `down`.
- The current count.
- Whether the vote is active.
- The click handler.
- Optional disabled, count visibility, color, and class-name settings.

It uses the shared button component and icon set. In a loading scope it keeps the button shape and icon but replaces the count with a text skeleton, removes focusability, and hides the control from assistive technology. This allows the surrounding roadmap skeleton to preserve dimensions without presenting unavailable actions.

Source: [roadmap-vote-button.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/entity-cards/roadmap-vote-button.tsx)

## Task Type Icons

`TaskTypeIcon` is a small deterministic adapter from ClickUp `custom_item_id` values to Lucide icons. The mapping covers bug, request, feature, story, epic, component, initiative, milestone, subtask, form, recurring, plan, strategy, and the default task type.

`RoadmapCard` uses it to communicate task type when the record is an internal task or when a task has a custom item ID but no usable logo. Unknown and ordinary task values safely fall back to a checklist icon. The icon is marked `aria-hidden` because the surrounding card supplies the textual task context.

Source: [task-type-icon.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/entity-cards/task-type-icon.tsx)

## Interaction And Data Flow

The normal provider-card flow starts with a chat record or activity item and ends with a provider-aware visual that can navigate through a host-composed destination.

```mermaid
sequenceDiagram
    participant Host as Host Runtime
    participant Dispatch as Record Dispatcher
    participant Card as Compact Card
    participant User as User
    Host->>Dispatch: Resolve record and destination
    Dispatch->>Card: Pass typed item and anchor props
    Card->>Card: Normalize URL, labels, dates, and metadata
    Card-->>User: Render compact or row presentation
    User->>Card: Select card
    Card->>Host: Invoke supplied navigation handler
    Host->>Host: Open internal or provider destination
```

For roadmap voting, the card remains a controlled view while persistence stays outside the module.

```mermaid
flowchart TD
    Record["Roadmap Record"] --> Card["Roadmap Card"]
    Card --> Vote["Roadmap Vote Button"]
    Vote --> Handler["Caller Vote Handler"]
    Handler --> Store["Host Mutation or API"]
    Store --> State["Updated Vote State"]
    State --> Card
```

## Loading And Layout Stability

Loading behavior is part of each component's contract rather than a wrapper concern. The module uses shared skeleton primitives such as `CompactCardSkeleton`, `ActivityRowSkeleton`, `UnifiedSkeleton`, and text-line skeletons.

Important guarantees include:

- Skeleton rows use the same broad slots as their loaded counterparts.
- Provider icons and trailing link affordances remain dimensionally represented.
- Ticket loading rows are inert and cannot receive accidental focus.
- Roadmap vote buttons retain their visual footprint while their counts load.
- Optional metadata is omitted rather than replaced with misleading values.

This approach makes cards safe to render during streamed chat updates and avoids content jumping as provider data becomes available.

## Accessibility And Safety

The module applies several consistent safeguards:

- Interactive surfaces use links or buttons only when an actionable destination or callback exists.
- Static fallbacks include an accessible `aria-label` describing the missing link.
- Decorative provider and task-type icons are hidden from assistive technology where surrounding text already supplies meaning.
- Loading controls are removed from the focus order and accessibility tree when they are only visual skeletons.
- External links use `noopener` or `noopener noreferrer` through the typed anchor contract.
- URL-derived metadata is accepted only from expected provider hosts, and item URLs pass through `safeHref`.
- GitHub title parsing uses a linear prefix scan instead of a broad backtracking expression.
- Data-room provenance is explicit and required rather than inferred by the card.

## Extension Guidelines

When adding another integration card:

1. Define a typed item shape in the shared entity types area.
2. Keep data fetching, record-link resolution, and provider authentication in the host or runtime layer.
3. Accept `anchorProps` when the destination can be internal, cross-application, or provider-specific.
4. Normalize provider fields with small, bounded helpers.
5. Reuse compact-card classes, status badges, icons, and skeleton primitives.
6. Provide both loaded and loading geometry for every optional display mode.
7. Reject malformed or unexpected provider URLs before deriving metadata.
8. Make provenance and security-sensitive labels explicit inputs instead of silently guessing.
9. Preserve keyboard and screen-reader behavior for static, loading, and interactive states.
10. Add a row variant only when the integration is also used in an activity or list surface; otherwise keep the API focused.

## Dependency Summary

The module is assembled from the OpenFrame frontend-core artifact and relies on shared package infrastructure for:

- Entity item types and provider-specific schemas.
- Compact-card styling and URL safety.
- Loading scopes and skeleton primitives.
- Status badges, ticket status resolution, tags, buttons, and avatars.
- Provider and domain icons.
- Date formatting and image proxying.
- Link, image, and navigation shims.

The module itself publishes no backend endpoint and owns no provider API client. Its runtime behavior is therefore determined by the typed item data and link or event callbacks supplied by the consuming application.

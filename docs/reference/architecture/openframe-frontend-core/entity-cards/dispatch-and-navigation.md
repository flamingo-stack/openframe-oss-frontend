# Dispatch And Navigation

The Dispatch And Navigation module is the entity-card dispatch layer for OpenFrame chat. It converts a typed `ChatRef` into a compact inline card, a record chip, or a media disclosure; hydrates records when necessary; and applies one navigation policy across cards, chips, and record actions.

The module is implemented in the shared `@flamingo-stack/openframe-frontend-core` artifact and is consumed by the OpenFrame web application. The source file is [`dispatch.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/entity-cards/dispatch.tsx).

## Purpose And Scope

Dispatch And Navigation provides four closely related capabilities:

1. **Type dispatch** — maps canonical chat document types to card renderers through `CHAT_CARD_REGISTRY`.
2. **Record hydration** — loads full entity rows for fetch-backed records and supplies type-specific skeletons and failure states.
3. **Destination resolution** — computes the canonical URL, target platform, document path, host-route status, and new-tab behavior once per record.
4. **Interaction consistency** — makes cards, chips, menus, source actions, and media disclosures use the same navigation and action rules.

The module is deliberately a composition layer rather than a data-owning feature. Host applications provide runtime navigation, optional builders, and record action handlers through the chat runtime and dispatch options.

## Architecture Overview

```mermaid
flowchart TD
    Ref["ChatRef record descriptor"] --> Destination["useRecordDestination"]
    Destination --> Registry["CHAT_CARD_REGISTRY"]
    Destination --> Fetch["useChatCardItem"]
    Registry --> Loader["ChatCardLoader"]
    Fetch --> Loader
    Loader --> Card["Compact entity card"]
    Loader --> Disclosure["Optional media disclosure"]
    Loader --> Failure["Visible load failure"]
    Card --> NavWrap["RecordNavWrap"]
    NavWrap --> Execute["executeNavigation"]
    Ref --> Chip["RecordChip"]
    Chip --> Anchor["RecordAnchor"]
    Anchor --> NavWrap
    Runtime["Chat runtime"] --> Destination
    Runtime --> Execute
    Actions["Record action handlers"] --> Menu["Record menus"]
    Menu --> Card
    Menu --> Chip
```

The shared destination is the central contract. A card and its corresponding chip receive the same resolved URL and platform information, while `RecordNavWrap` applies runtime navigation to primary clicks.

## Core Components

### `CHAT_CARD_REGISTRY`

`CHAT_CARD_REGISTRY` is the module's single source of truth for supported chat record types. Each entry can define:

- A human-readable `label` used in loading and failure states.
- Whether the card is `bareInline`, meaning it omits the Ask Mingo and provenance footer.
- A `contentRefType`, which identifies the API-backed hydration route.
- A type-specific `skeleton`.
- An optional media `disclosure` kind.
- A `render` function receiving the hydrated item, final `ChatRef`, and render options.

The registry is built from configuration maps where possible. This keeps related families consistent and makes adding a card type a configuration change plus its renderer and data route.

### `ChatCardLoader`

`ChatCardLoader` coordinates the lifecycle of fetch-backed cards:

1. Looks up the registry entry.
2. Calls `useRecordDestination` to resolve the record and destination.
3. Builds menu actions from the runtime and host handlers.
4. Renders the type-specific skeleton while data is loading.
5. Renders a source-linked `RecordChip` when the record is unavailable but the message has a usable source part.
6. Renders a visible failure card for fetch errors, unregistered load paths, and missing records.
7. Renders the compact card and, when applicable, a collapsed media disclosure.

The loader always wraps rendered card content in `RecordNavWrap`, ensuring that the visible anchor and runtime click behavior agree.

### `useRecordDestination`

`useRecordDestination` is the destination-resolution boundary. It combines the original `ChatRef`, the fetched row when available, and the chat runtime to produce:

- `finalChatRef` with canonical `url` and `targetPlatform` values.
- `hostRoute`, identifying a route owned by the host application.
- `isNewTab`, derived from the same navigation policy used by the runtime.
- `path`, used for in-app documentation navigation.
- Hydration state such as `isLoading`, `isError`, `isFetched`, and `notFound`.

It also enriches synthetic record references with fetched titles and preserves the resolved document path in metadata for the navigation wrapper.

### `RecordNavWrap`

`RecordNavWrap` is a capture-phase click interceptor around cards and record links. For a primary click on an inner anchor, it delegates to `executeNavigation` with the already-resolved destination. Modifier clicks and non-primary interactions are allowed to use normal browser behavior.

The wrapper avoids claiming clicks on buttons embedded inside cards, such as voting controls or gallery controls. It also accounts for menu events rendered through a React portal. Same-tab navigation closes the chat panel; new-tab navigation leaves the panel open.

### `RecordAnchor`

`RecordAnchor` renders the visible link for a record. It receives a `RecordLinkTarget`, applies the resolved `href`, `target`, and `rel` attributes, and places the anchor inside `RecordNavWrap`. This makes the anchor useful for hover previews, copying a link, and modifier-click behavior even when the runtime intercepts the primary click.

### `RecordChip`

`RecordChip` renders a record name inline in chat. It supports three modes:

- A loading chip while the record name is being resolved.
- An unlinked chip when no chat runtime is present.
- A linked chip that either uses a host-provided `href` or resolves the record destination from the message source and card data.

When a chip appears inside a message record link, its action menu uses the same `recordMenuGroups` as the card. When it is used as an attached context item, it can expose a new-tab affordance instead.

## Supported Card Families

The registry covers both ref-shaped and content-row entities. The principal families are:

| Family | Examples | Rendering approach |
| --- | --- | --- |
| Ref-hydrated activity | GitHub commits, pull requests, reviews, Slack messages | Hydrate a `ChatRef`-shaped row and render a glyph or activity card |
| Support and documentation | HubSpot tickets, FAQs, data-room documents, policies, markdown pages | Render status, source, and preview information from the resolved row |
| Product-hub records | Tenants, features, market proofs, calls, code graph objects, vendors, site pages, prices | Use generic glyph cards, with custom vendor or site-page icons where needed |
| Marketing content | Blog posts, case studies, customer interviews, investor updates, onboarding guides | Use compact image cards with fallbacks and type-specific metadata |
| Programs | Podcasts, webinars, events | Use program configuration and shared metadata formatting |
| Planning and delivery | Roadmap items, delivery items, internal tasks | Use status pills and task or integration icons |
| Financial records | Financial KPIs, cap-table entries, P&L, balance sheets, cash flow | Use source-specific glyphs and generic financial cards |
| Releases and campaigns | Product releases, marketing campaigns | Use release builders or campaign metadata |
| Media and tombstones | Videos and deleted records | Render directly from the ref without a backing-row fetch |

The registry includes specialized rendering for GitHub review states, HubSpot ticket statuses, FAQ sections, trust-center framework badges, design-document readiness, program metadata, roadmap status, and entity cover images.

## Registry And Hydration Flow

```mermaid
sequenceDiagram
    participant Message as Chat message
    participant Loader as ChatCardLoader
    participant Destination as useRecordDestination
    participant Registry as CHAT_CARD_REGISTRY
    participant API as Entity API
    participant Card as Card renderer
    Message->>Loader: Provide ChatRef
    Loader->>Registry: Find entry by type
    Loader->>Destination: Resolve URL and navigation policy
    Destination->>API: Fetch row when contentRefType exists
    API-->>Destination: Return item or failure state
    Destination-->>Loader: Return final ref and status
    alt Loading
        Loader->>Card: Render type skeleton
    else Record available
        Loader->>Card: Render compact card
    else Source available but row unavailable
        Loader->>Card: Render RecordChip fallback
    else Fetch failed or record missing
        Loader->>Card: Render visible failure card
    end
```

### Ref-Only Records

`deleted_data` and `video` do not require a list endpoint:

- `deleted_data` renders a tombstone using the descriptor's optional entity label and recovery note.
- `video` can render a self-describing inline video when its identifier is a supported marker.

Other ref-shaped types use generic entity-reference hydration. Their fetched row is treated as the display-data authority, while the original reference contributes the resolved destination and platform values.

### Content-Backed Records

Content-backed entries provide `contentRefType` and a skeleton. The loader fetches the row by ID and passes it to a type-specific renderer. Examples include blog posts, case studies, programs, releases, investor updates, onboarding guides, campaigns, and planning items.

Host-side data that cannot be derived in the library is passed through `ChatCardDispatchExtras`:

- `programConfigs` supplies the canonical program configuration.
- `buildProductReleaseCardProps` derives release-card properties.
- `buildOgPlaceholderUrl` supplies branded image fallbacks.

If a required host builder is unavailable, the affected entry can degrade to a fallback rather than inventing display data.

## Navigation And Action Model

```mermaid
flowchart LR
    Record["Record reference"] --> Resolve["Resolve destination"]
    Resolve --> Href["Canonical href"]
    Resolve --> Platform["Target platform"]
    Resolve --> Tab["New-tab decision"]
    Resolve --> Path["Document path"]
    Href --> Visible["Visible anchor"]
    Platform --> Visible
    Tab --> Visible
    Path --> RuntimeNav["Runtime navigation"]
    Visible --> Capture["RecordNavWrap"]
    Capture --> RuntimeNav
    Actions["Discuss or display handler"] --> Menu["Record menu"]
    Href --> Menu
    Menu --> Same["Open details"]
    Menu --> External["Open external app"]
```

### Destination Resolution

`resolveRecordDestination` uses the record row and runtime to determine where the record opens. The result can represent:

- A host-owned relative route.
- An external URL with a target platform.
- An in-app documentation path.
- No destination when the host cannot expose a page for the record.

The same destination feeds the card anchor, chip anchor, menu rows, and runtime click handler.

### Menu Construction

`recordMenuGroups` creates the menu shared by cards and chips. It may contain:

1. An Ask Mingo or Display action supplied by the host.
2. An Open Details row for the resolved record URL.
3. A trailing Open in new tab action when the runtime supports tabs.
4. An external application row, such as Open in ClickUp, when a deep link is available.

Record-specific wording and icons come from `recordMenuTerms`, so HubSpot tickets, trust-center records, internal tasks, and mirrored ClickUp tasks use their own vocabulary.

### Discuss And Display Actions

`recordDiscussAction` selects Display for registry entries marked with `displayAction`, such as onboarding guides, when the host provides an `onDisplay` handler. Otherwise it selects Ask Mingo when `onDiscuss` is available. A held action can preserve the menu row while disabling execution until the host is ready.

## Media Disclosure Flow

Cards with associated video content declare a `disclosure` kind or allow the loader to infer one from the fetched item. `CardWithDisclosure` reserves the action slot so the card's height remains stable while content is loading or absent.

```mermaid
flowchart TD
    Item["Fetched entity row"] --> Detect["Detect video metadata"]
    Detect --> Card["Render compact entity card"]
    Card --> Action["Render Watch video action"]
    Action --> Open["User opens disclosure"]
    Open --> Player["Render media panel"]
    Detect --> None["No playable content"]
    None --> Reserved["Keep reserved layout slot"]
```

Embedded video markers are decoded defensively:

- `mux-<playbackId>` becomes a fixed Mux stream URL.
- `mp4-<base64url>` is decoded only when it yields an HTTPS URL.
- A bare 11-character identifier is treated as a YouTube ID.
- Invalid markers fall back to ordinary loader behavior instead of creating a player.

External MP4 media is passed through `ExternalMediaNotice` before playback. This prevents arbitrary model-emitted media URLs from being treated as trusted application media.

## Failure And Fallback Behavior

The module intentionally fails visibly. A missing or broken card does not silently disappear from an otherwise valid assistant response.

| Condition | Result |
| --- | --- |
| Registry entry is absent | No card is rendered by the loader |
| Entry is loading | Type-specific skeleton is rendered |
| Source exists but the host cannot hydrate the row | A `RecordChip` preserves the record link |
| Fetch fails | `CardLoadFailure` shows a failed status |
| Query cannot run or has no registered route | `CardLoadFailure` shows a not-loadable status |
| Query succeeds but the ID is absent | `CardLoadFailure` shows a not-found status |
| Video marker is invalid | Normal loader or text fallback is used |
| Record has no destination | The card or chip remains non-navigable where appropriate |

This distinction is important for diagnosing authentication errors, unsupported record types, stale IDs, and model-generated IDs.

## Data And Display Contracts

### `ChatCardItem`

`ChatCardItem` is the broad row shape consumed by fetch-mode renderers. It includes common fields such as `id`, `title`, `summary`, `url`, `status`, and `metadata`, plus optional fields for images, programs, releases, campaigns, customer content, and planning records. The index signature allows host-specific columns to pass through to builders.

### `ChatCardRenderOptions`

Every registry renderer receives:

- `extras`, containing optional host builders.
- `isNewTab`, computed once by the loader.
- `actions`, containing the shared record menu action state.

Renderers must use the supplied `isNewTab` rather than recomputing navigation policy. This prevents the visible anchor and click interceptor from disagreeing.

### `ChatRef`

`ChatRef` is the transport-level record descriptor. It provides the type, ID, title, preview, source, metadata, and server- or host-composed URL. For fetched records, display fields come from the fetched API item; the reference remains authoritative for the resolved destination information supplied by the host.

## Adding A New Card Type

The source module documents the following extension sequence:

1. Implement the compact `size='sm'` presentation branch and skeleton in the card component.
2. Add one registry entry to `CHAT_CARD_REGISTRY` or to the appropriate family configuration map.
3. Supply a `contentRefType` when the record has a backing API route.
4. Add the list URL or entity-reference route required by `useChatCardItem`.
5. Add source labeling and icon configuration when the card should align with source chips.
6. Declare a disclosure kind when the entity can expose a media panel.
7. Keep destination composition in the shared resolver rather than constructing a second card-specific URL.
8. Add or update destination and registry tests so every registered type has a coherent navigation result.

A new renderer should remain presentational: it receives the item, final reference, and render options, and should not independently fetch records or decide whether links open in a new tab.

## Testing Considerations

The exported registry and helper functions support focused tests for:

- Registry coverage and human-readable labels through `chatCardLabel`.
- Every registered type's destination behavior.
- Shared menu rows for cards and chips through `recordMenuGroups`.
- Ask Mingo versus Display selection through `recordDiscussAction`.
- New-tab behavior through `recordMenuActions` and the resolved runtime policy.
- Video marker decoding and HTTPS-only MP4 handling.
- Visible failure behavior for error, not-loadable, and not-found states.
- Stable loading layouts for disclosure-backed cards.

When modifying navigation, test the card and chip surfaces together. Their intended invariant is that the same record opens the same destination with the same target-platform and new-tab rules.

## Runtime Dependencies

Dispatch And Navigation uses the following shared capabilities from the frontend-core artifact:

- Chat runtime context for navigation and panel state.
- Chat card item hooks for per-record hydration.
- Source-row and card-destination utilities for canonical URL composition.
- Inline-chip and record-action components for in-message links and menus.
- Compact entity cards and domain-specific card components for presentation.
- Disclosure hooks for deferred media content.
- Media-origin safety helpers for external video handling.

The consuming application supplies host-specific URL composition, optional card-property builders, and record action handlers through the documented seams rather than through imports from the application itself.

## Source Reference

The complete implementation, including the registry, loaders, navigation wrappers, card renderers, and video handling, is available in [`dispatch.tsx` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/entity-cards/dispatch.tsx).

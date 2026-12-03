# Related Content Card Registry

The Related Content Card Registry is the typed runtime dispatch layer for the related-content rail. It converts untrusted rows returned by public list APIs into the concrete row shape expected by each card, selects the appropriate skeleton while data is loading, and renders the matching card with shared navigation and presentation context.

The module is implemented in the OpenFrame Frontend Core library and consumed by this repository's web application through `@flamingo-stack/openframe-frontend-core`. Its source is [`card-registry.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/related-content/card-registry.tsx).

## Purpose And Scope

The rail receives one row for each content reference. Because the response is fetched as `unknown`, the row's shape cannot safely be shared across all content types. The Related Content Card Registry solves that boundary problem by combining:

- A registry entry for each supported content type.
- A runtime decoder that validates the fields a card actually reads.
- Type-annotated defaults for required fields that are not present in list projections.
- A card renderer that receives a concrete, type-specific row.
- A size-aware loading skeleton that matches the eventual card.
- Shared link, image, platform, placeholder, priority, and host-configuration context.

The module is intentionally presentation-focused. It does not fetch related content, construct list URLs, or determine which references belong in the rail. Those responsibilities remain with the surrounding related-content flow.

## Architecture Overview

The registry sits between runtime API data and heterogeneous card components. The surrounding rail computes `RelatedCardContext`, looks up an entry by content type, and invokes either its skeleton or renderer.

```mermaid
flowchart LR
    RefType["Content Reference Type"] --> Registry["RELATED_CARD_REGISTRY"]
    UnknownRow["Unknown API Row"] --> Decoder["Per-Type Decoder"]
    Registry --> Decoder
    Decoder --> TypedRow["Typed Card Row"]
    TypedRow --> Card["Entity Card"]
    Context["Related Card Context"] --> Card
    Registry --> Skeleton["Sized Skeleton"]
    Card --> Rail["Related Content Rail"]
    Skeleton --> Rail
```

## Module Components

### `CardLinkAnchorProps`

`CardLinkAnchorProps` defines the anchor surface shared by cards that can navigate to related content:

- `href` is the resolved destination.
- `target` optionally opens a new tab.
- `rel` distinguishes first-party platform links from third-party links.
- `onClick` allows the host navigation layer to participate in the click.

A `null` link context means that the host did not provide a URL. Card entries preserve that distinction so they do not create dead anchors.

### `RelatedCardContext`

`RelatedCardContext` contains values calculated once by the rail and reused by every registry entry:

| Field | Role |
| --- | --- |
| `size` | Resolved card density: `lg`, `default`, or `sm`. |
| `legacySize` | Compatibility form where `lg` is collapsed to `default`. |
| `href` | Resolved destination string. |
| `targetPlatform` | Destination platform, when known. |
| `linkProps` | Complete anchor props, or `null` when the card is not linked. |
| `anchorAttrs` | `target` and `rel` for cards that accept them separately. |
| `placeholderUrl` | Branded image fallback for cards without a featured image. |
| `priority` | Marks the first card's image for eager or high-priority fetching. |
| `extras` | Host-provided configuration, including program configuration and product-release prop construction. |

The separation between `linkProps` and `anchorAttrs` supports cards with different APIs. Product-release and employee-entry cards accept a complete anchor object, while many entity cards accept `href`, `targetPlatform`, `target`, and `rel` as separate props.

### `RelatedCardRegistryEntry`

Each stored entry exposes two operations:

- `skeleton(size, extras)`: creates the loading state for the content type.
- `render(row, context)`: decodes the runtime row and renders the card.

The stored `row` parameter is `unknown` by design. The generic helper described below binds the real row type inside the entry before erasing it from the homogeneous registry.

### `RELATED_CARD_REGISTRY`

`RELATED_CARD_REGISTRY` is a `Record<string, RelatedCardRegistryEntry>`. Its keys are the content-reference types recognized by the rail:

| Registry Key | Card And Behavior |
| --- | --- |
| `blog_post_existing` | `BlogCard`, using a decoded `BlogPostSummary`. |
| `case_study` | `CaseStudyCard`, including optional MSP and customer joins. |
| `customer_interview` | `CustomerInterviewCard`, including optional MSP and customer joins. |
| `product_release` | `ProductReleaseCard`, using the host seam for the rest of its prop bundle. |
| `podcast` | `ProgramCard` with the podcast configuration. |
| `webinar` | `ProgramCard` with the webinar configuration. |
| `event` | `ProgramCard` with the event configuration and optional media gallery. |
| `investor_update` | `InvestorUpdateCard`. |
| `onboarding_guide` | The catalog variant of `OnboardingGuideCard`. |
| `what_i_shipped` | Read-only `WhatIShippedCard` click-through. |
| `how_i_work` | Read-only `HowIWorkCard` click-through. |
| `ai_prompt` | Read-only `AiPromptCard` click-through. |
| `roadmap_item` | `RoadmapCard` with `roadmap_item` card type. |
| `delivery_item` | `RoadmapCard` with `delivery_item` card type. |
| `internal_task` | `RoadmapCard` with `internal_task` card type. |

Unknown keys have no entry and therefore cannot be rendered by this module. Adding a content type requires a corresponding registry entry and coordination with the related-content list URL and chat-side card dispatch paths.

## Typed Runtime Boundary

### Why The Row Is `unknown`

The rail obtains rows from public list APIs through an untyped fetch boundary. A row's runtime shape is selected by its content-reference type, not by a common entity interface. Treating that row as `any` allowed missing fields to reach cards that declared those fields as required.

Typical failures included empty headings and version labels such as `vundefined`. The registry keeps the boundary explicit and makes every card branch responsible for decoding its own input.

### `rowString`

`rowString(row, key)` is the exported primitive for safely reading a string field. It first reduces non-object values to an empty record and returns `undefined` for missing or incorrectly typed fields. The internal helpers build on the same policy:

- `str` returns an empty string for a missing or invalid string.
- `strOrNull` returns `null` for a missing or invalid string.
- `numOrNull` returns `null` for a missing or invalid number.
- `arrayOf` converts non-arrays to an empty `unknown[]`.
- `stringList` retains only string array members.

This means malformed rows degrade to card-safe defaults instead of throwing during rendering.

### The `cardEntry` Generic

`cardEntry<Row>` accepts a decoder and a renderer whose callback receives `Row`. It returns a `RelatedCardRegistryEntry` whose public renderer accepts `unknown`:

```typescript
function cardEntry<Row>(definition: {
  skeleton: (size: CardSize, extras?: ChatCardDispatchExtras) => React.ReactNode;
  decode: (row: unknown) => Row;
  render: (row: Row, ctx: RelatedCardContext) => React.ReactNode;
}): RelatedCardRegistryEntry;
```

The generic type is bound inside the definition. As a result, the registry can store heterogeneous row types without inventing a weak shared supertype and without using `any` or unchecked assertions at the card boundary.

```mermaid
flowchart TD
    Raw["Unknown Row"] --> Decode["Entry Decoder"]
    Decode --> Row["Concrete Row Type"]
    Row --> Render["Type-Specific Renderer"]
    Render --> Output["React Node"]
    Registry["Homogeneous Registry Entry"] --> Decode
    Registry --> Render
```

## Decoder Design

### Entity Projections And Defaults

List endpoints commonly return projections rather than complete entity records. The module therefore reads the fields used by each card and fills unrelated required fields from an entity-specific defaults literal.

The defaults are deliberately typed as the full entity. If an entity gains a new required field, TypeScript reports the missing field in the decoder's defaults rather than allowing `undefined` to reach a card silently. Defaults are inert because the row is sent only to its own card, which reads only its documented presentation fields.

The principal full-entity defaults are:

- `CASE_STUDY_ROW_DEFAULTS` for `CaseStudy`.
- `CUSTOMER_INTERVIEW_ROW_DEFAULTS` for `CustomerInterview`.
- `INVESTOR_UPDATE_ROW_DEFAULTS` for `InvestorUpdate`.
- `ONBOARDING_GUIDE_ROW_DEFAULTS` for `OnboardingGuide`.
- `USER_PROFILE_DEFAULTS` for customer and author joins.
- `MSP_DEFAULTS` for MSP joins.

### Nested Joins

Several decoders normalize nested values:

- `namedSlugList` keeps valid `{ name, slug }` category and tag entries.
- `decodeUserProfile` reads the customer or author fields shown by case-study and interview cards.
- `decodeMsp` reads the MSP name and icon URL.
- `decodeEntityAuthor` normalizes the shared author shape.
- `decodeProgramHosts` drops nameless hosts rather than rendering empty avatars.
- `decodeProgramMedia` keeps only gallery records with both an identifier and media URL, and constrains media type to image, audio, or video.

Nested joins are optional. Missing joins become `undefined`, `null`, or an empty collection according to the card contract, allowing the card's existing fallback behavior to remain in control.

### Per-Type Decoders

| Decoder | Runtime Fields Emphasized |
| --- | --- |
| `decodeBlogRow` | Identity, title, slug, summary, imagery, publication metadata, author fields, tags, categories, and view count. |
| `decodeCaseStudyRow` | Identity, title, summary, featured image, MSP join, and customer join. |
| `decodeCustomerInterviewRow` | Identity, title, video summary, video URL, featured image, MSP join, and customer join. |
| `decodeInvestorUpdateRow` | Identity, title, update number, period bounds, content, strategic update, and featured image. |
| `decodeOnboardingGuideRow` | Identity, title, section ordering, content, video metadata, imagery, duration, and author join. |
| `decodeRoadmapRow` | Full card-visible roadmap data, vote counts, destination URLs, and assignees. |
| `decodeProgramRow` | Base program fields plus unrecognized program-specific columns. |
| `decodeEmployeeEntryRow` | Shared fields for What I Shipped, How I Work, and AI Prompt cards. |

Roadmap rows are decoded field by field because the card reads the complete row. Missing vote counts explicitly become zero and missing quarter or status strings become empty strings, matching the card's direct rendering behavior.

Program rows are different: the raw record is spread first so podcast, webinar, and event-specific columns remain available. `ProgramCard` uses those columns to distinguish runtime, venue, and start-time behavior. Removing them would produce an apparently valid base item while losing program-specific presentation.

## Rendering And Skeleton Flow

The rail resolves a content type and computes shared context before invoking the registry. During loading, the entry returns the same card family with a loading flag. Once the row is available, the entry decodes it and renders the populated card.

```mermaid
sequenceDiagram
    participant Rail as Related Content Rail
    participant Registry as Registry
    participant Decoder as Type Decoder
    participant Card as Card Component
    Rail->>Registry: Look up entry by content type
    Rail->>Registry: Request sized skeleton while loading
    Registry-->>Rail: Matching card skeleton
    Rail->>Registry: Render unknown row with shared context
    Registry->>Decoder: Decode runtime row
    Decoder-->>Registry: Concrete row shape
    Registry->>Card: Render row and navigation context
    Card-->>Rail: Populated card node
```

### Size Handling

The registry supports `lg`, `default`, and `sm` sizes. Older card variants accept only `default` and `sm`, so `RelatedCardContext.legacySize` maps `lg` to `default`. Cards that support the richer size model receive `ctx.size` directly.

The mapping is intentional:

- Blog, case-study, interview, investor-update, and roadmap cards use `sm` or `default`.
- Product releases use `sm` or `lg`.
- Onboarding guides use `sm` or the `catalog` variant.
- Program cards use `sm` or `default`.
- Employee-entry cards use their own fixed loading and presentation layout.

Skeletons follow the same mapping as populated cards to minimize layout shift.

### Navigation Safety

The renderers preserve the difference between a valid destination and no destination:

- Product releases receive `anchorProps={ctx.linkProps ?? undefined}`.
- Employee-entry cards receive the host link props when available, or construct them only when `ctx.href` is truthy.
- Other cards receive the resolved href and anchor attributes according to their component contract.

This avoids passing an object with an undefined `href`, which could still be truthy and cause a dead anchor to be rendered.

## Shared Entry Factories

### `programEntry`

`programEntry` creates the podcast, webinar, and event entries. All three use `ProgramCard`, but each selects a different host-supplied `ProgramConfig`. If that configuration is absent, the populated renderer returns `null`; the loading skeleton can still reserve the expected space while configuration resolution is pending.

The factory also decodes the row's optional media gallery and passes program-specific extras through the base program item.

### `roadmapEntry`

`roadmapEntry` creates the three ClickUp-backed entries. They share the same decoder, skeleton, and `RoadmapCard`, while `cardType` controls the compact icon and semantic presentation for roadmap items, delivery items, and internal tasks.

The related rail is read-only, so the registry supplies `userVote={null}` and a no-op `onVote` callback rather than enabling vote mutations.

## Dependency Relationships

The module is part of the `openframe-frontend-core` artifact rather than a local application module. It imports entity types, card components, product-release helpers, and the type-only chat dispatch extras contract from that library. The consuming application supplies runtime configuration through `RelatedCardContext.extras`.

```mermaid
flowchart TD
    App["Web Application"] --> Core["OpenFrame Frontend Core"]
    Core --> Registry["Related Content Card Registry"]
    Registry --> EntityCards["Chat Entity Cards"]
    Registry --> ReleaseCard["Product Release Card"]
    Registry --> Types["Entity And Program Types"]
    App --> Context["Host Runtime Context"]
    Context --> Registry
```

The deep card imports are deliberate. The registry avoids the chat barrel because that barrel can statically reach `@tanstack/react-query`; deep imports keep this module's source graph free of that runtime dependency. `ChatCardDispatchExtras` is imported as a type, so it is erased from the built output.

## Extension Guide

To add a supported related-content type:

1. Identify the exact row fields the card renders.
2. Add a decoder that accepts `unknown` and validates every field it reads.
3. Add a type-annotated defaults literal if the card prop type is a complete entity.
4. Add a registry entry with a matching skeleton and renderer.
5. Preserve optional link behavior by passing either real anchor props or no anchor props.
6. Preserve extra columns when the card branches on content-specific fields.
7. Coordinate the new key with the list-URL builder and the chat-side card registry, as required by the lockstep contract.
8. Keep card imports deep rather than routing them through the chat barrel.
9. Confirm the card's size contract and map `lg` through `legacySize` when necessary.

A new entity field should generally be added to the relevant defaults literal and decoder at the same time. This makes schema drift visible at compile time and keeps runtime rows safe at the API boundary.

## Operational Considerations

### Missing Or Malformed Data

Malformed top-level rows do not throw. They are reduced to empty records and rendered with safe defaults. Invalid nested entries are filtered or omitted. This behavior protects the rail from one incomplete public list projection taking down the entire related-content surface.

### Layout Stability

The skeleton is selected from the same registry entry as the populated card and receives the resolved size. This keeps loading geometry aligned with the final card and reduces cumulative layout movement.

### Image Loading

The first card may receive `priority=true`, allowing cards that support image priority to fetch the likely largest paint earlier. Cards can also receive a branded placeholder URL when no featured image is available.

### Host Customization

`extras` is the controlled host seam. It can provide program configurations and a custom product-release prop builder while keeping the registry's row decoding and link safety rules centralized.

## Source And Ownership

The implementation documented here is maintained in the OpenFrame Frontend Core library:

- Source file: [`card-registry.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/related-content/card-registry.tsx)
- Consumed artifact: `@flamingo-stack/openframe-frontend-core`
- Consuming surface: this repository's `apps/web` application

The registry should be changed with its surrounding related-content and chat dispatch contracts in mind. Its main invariant is that each runtime content type is decoded exactly once at the boundary and then rendered only by the card whose row contract it satisfies.

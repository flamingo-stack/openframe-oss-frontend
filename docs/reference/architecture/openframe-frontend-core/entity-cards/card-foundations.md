# Card Foundations

## Introduction

The Card Foundations module provides the shared presentation primitives and hooks for entity cards in OpenFrame's chat experience. It is implemented in the `@flamingo-stack/openframe-frontend-core` library and consumed by this repository's web applications through the pinned frontend-core artifact.

The module centralizes four concerns that otherwise tend to diverge between card types:

- Consistent card surfaces, spacing, borders, hover treatment, and loading geometry.
- Reusable administrative cards and height-stable paginated card grids.
- Reusable portrait cards for content rails and strips.
- Shared image fallback and navigation-attribute resolution.

The module contains seven core components: two visual foundations, two card implementations, and three hooks. Higher-level entity cards can map their domain data onto these primitives instead of rebuilding layout, image-error, loading, and link behavior independently.

## Module Scope

| Area | Core component | Responsibility |
| --- | --- | --- |
| Surface | `ContentCardFrame` | Shared semantic card wrapper and visual frame. |
| Administrative cards | `AdminContentCard` | Cover, metadata, badges, summary, and actions card with an intrinsic skeleton. |
| Administrative layout | `AdminContentCardGrid` | Responsive, paginated grid with stable loading, empty, and short-page heights. |
| Portrait cards | `EntityPortraitCard` | Fixed-anatomy media, title, type-label, and person-footer card for rails and strips. |
| Media fallback | `useCoverImageFallback` | Resolves a real cover, branded placeholder, or hidden media state. |
| Navigation | `useEntityCardLink` | Resolves safe `target` and `rel` attributes from explicit props or chat runtime. |
| Placeholder generation | `useEntityCardPlaceholder` | Resolves an explicit or runtime-derived OG placeholder URL. |

All seven components come from the OpenFrame OSS Library source tree under `openframe-frontend-core/src/components/chat/entity-cards`.

## Architecture Overview

Card Foundations is a library-level layer. Feature-specific cards supply content and domain semantics, while the foundations supply the shared visual contract and cross-cutting behavior.

```mermaid
flowchart TD
    App["OpenFrame web application"] --> Library["OpenFrame Frontend Core library"]
    Library --> Foundations["Card Foundations"]
    Foundations --> Frame["ContentCardFrame"]
    Foundations --> Admin["AdminContentCard"]
    Foundations --> Grid["AdminContentCardGrid"]
    Foundations --> Portrait["EntityPortraitCard"]
    Foundations --> Media["Cover image fallback"]
    Foundations --> Links["Entity card navigation"]
    Foundations --> Placeholders["Entity card placeholders"]
    Admin --> Frame
    Portrait --> Frame
    Grid --> Admin
```

### Source Artifact

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package from the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib). This repository consumes the package at the generated pinned preview version `0.0.977`.

The source files are:

- [`ContentCardFrame`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/entity-cards/content-card-frame.tsx)
- [`AdminContentCard`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/entity-cards/admin-content-card.tsx)
- [`AdminContentCardGrid`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/entity-cards/admin-content-card-grid.tsx)
- [`EntityPortraitCard`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/entity-cards/entity-portrait-card.tsx)
- [`useCoverImageFallback`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/entity-cards/use-cover-image-fallback.ts)
- [`useEntityCardLink`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/entity-cards/use-entity-card-link.ts)
- [`useEntityCardPlaceholder`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/entity-cards/use-entity-card-placeholder.ts)

## Shared Card Surface

`ContentCardFrame` is the visual base for standalone cards, list-item cards, and cards that are themselves links. Its `as` prop supports `article`, `div`, `li`, and `a`, allowing callers to preserve semantic structure without duplicating styling.

The shared frame provides:

- A rounded, clipped surface with an isolated stacking context.
- A border using the ODS border token and a transparent page-background treatment.
- An accent border and soft accent shadow on hover.
- A transition for border color and shadow without a lift animation.
- A no-underline adjustment when the frame is rendered as an anchor.

The frame is deliberately shared by both live cards and the separate skeleton frame. The skeleton variant keeps the same rounded border and dimensions but removes hover affordances because it is not interactive.

```mermaid
flowchart LR
    Caller["Entity card caller"] --> Semantic["Semantic element selection"]
    Semantic --> Frame["ContentCardFrame"]
    Frame --> Surface["Rounded border and clipped surface"]
    Frame --> Hover["Accent border and soft hover glow"]
    Frame --> Child["Card-specific content"]
```

## Administrative Cards

### `AdminContentCard`

`AdminContentCard` is a flexible cover card for administrative and catalog-style surfaces. It renders a fixed vertical structure:

1. A full-width 3:2 media slot.
2. A title with optional reserved two-line height.
3. An optional subtitle row.
4. An optional two-line summary.
5. Platform and caller-provided badges.
6. Optional metadata.
7. An optional action row pushed to the bottom of the card.

The component accepts `PlatformInfo` entries in either `platform_id` or `id` form and normalizes them for `PlatformBadge`. This lets callers pass data from APIs that use either identifier naming convention.

#### Media behavior

The card chooses its display URL in this order:

1. `imageUrl` when it has not failed.
2. `placeholderUrl` after the primary image fails or is absent.
3. A plain ODS background when neither URL exists.

The image is rendered with an edge-color background from `useImageEdgeColor`. Until the selected URL has loaded, a full-slot skeleton is shown and the image remains transparent. The loaded state is keyed by the actual URL, so changing from a real image to a fallback immediately returns the card to its loading presentation for the new URL.

#### Stable card height

The `reserveRows` option reserves the space for title, subtitle, summary, badges, and metadata rows even when a particular record lacks content. `subtitleRow` allows card types that never have subtitles to omit that reserved line. This is important when several card types share a grid: their content remains aligned without each card inventing its own height rules.

#### Loading behavior

The card uses its own box model for loading rather than placing a generic skeleton around a differently sized live card. Loading includes:

- A 3:2 media skeleton.
- Title and text-line skeletons.
- Loading platform badges.
- A metadata skeleton.
- Optional action controls or caller-supplied action controls rendered inert.

A surrounding loading scope also causes the card to render its skeleton, so parent layouts can coordinate loading without manually passing `loading` through every card.

### `AdminContentCardGrid`

`AdminContentCardGrid` provides a responsive one-page grid with one stable height across loading, populated, short-page, and empty states. Its default columns are one column on small screens, two on medium screens, and three on large screens.

The grid's contract is:

- `items` supplies the records for the current page.
- `pageSize` is the full number of slots reserved for that page.
- `itemKey` supplies stable React keys.
- `renderCard` creates each live card.
- `empty` is placed over the reserved empty grid.
- `loadingCard` supplies the card's own loading form.
- `loadingRegion` controls whether this grid announces a loading region to assistive technology.

The deprecated `Skeleton` prop remains supported for compatibility, but `loadingCard` is the preferred API because the host card owns the loading geometry.

```mermaid
stateDiagram-v2
    [*] --> Loading
    Loading --> Items: page loaded with records
    Loading --> Empty: page loaded with no records
    Items --> ShortPage: records fewer than page size
    Items --> FullPage: records fill page size
    ShortPage --> [*]
    FullPage --> [*]
    Empty --> [*]
```

In the loading state, the grid renders exactly `pageSize` loading cards. On a short page, invisible loading-card slots fill the remaining cells. On an empty page, those slots remain in the document flow and the `empty` content is positioned over them. This prevents page content and pagination controls from shifting between states.

## Portrait Cards

### `EntityPortraitCard`

`EntityPortraitCard` is the shared anatomy for content rails and strips. It keeps every portrait card aligned through three fixed zones:

- **Media zone:** a 1200:630 aspect-ratio slot.
- **Title zone:** a fixed 72-pixel area with a type-label eyebrow and a two- or three-line title clamp.
- **Footer zone:** a fixed 60-pixel person area with an avatar, name, subtitle, and optional icon overlay.

A `typeLabel` is intended for mixed rails, where a content-type badge helps distinguish records. Single-type rails can omit it. Omitting the label changes the title clamp from two lines to three while preserving the same title-zone height.

The card accepts a `titleClassName` override for entity-specific typography without allowing that override to change the anatomy. The `href`, optional `target`, and `rel` values define the card's link behavior. The component uses the shared frame and wraps it in the library's link shim.

### Portrait media rules

The real cover always takes precedence. The card measures the loaded image and treats sources with an aspect ratio of at least `1.3` as wide:

- Wide images use `object-cover`.
- Non-wide images use `object-contain` over an edge-sampled background.
- A placeholder goes through the same measurement and display rules.
- If the fallback chain is exhausted, the media element is omitted while the media slot remains.

The image source is part of the measurement state. When the source changes, the card does not reuse the previous source's aspect decision for a render, avoiding a transient incorrect layout during fallback or prop changes.

```mermaid
flowchart TD
    Portrait["EntityPortraitCard"] --> Source["Cover or placeholder source"]
    Source --> Measure["Read natural image dimensions"]
    Measure --> Wide{"Wide ratio at least 1.3?"}
    Wide -->|"Yes"| Cover["Object-cover media"]
    Wide -->|"No"| Contain["Object-contain with edge-color fill"]
    Source --> Missing["No source after fallback"]
    Missing --> Slot["Keep media slot without image"]
```

### Portrait loading state

The loading form preserves the same three zones as the live card. It renders a media skeleton, the real type label when one exists, title-line skeletons, and a person-footer skeleton. This allows rails to maintain their geometry while data is loading instead of collapsing or changing card baselines.

## Shared Hooks

### `useCoverImageFallback`

`useCoverImageFallback` is the standard entity-card image chain:

```text
real cover -> branded placeholder -> no media element
```

It is a thin, typed wrapper around the shared `useImageFallback` hook. Consumers receive a `src` and an error handler, then decide how their specific card should render the no-source state. This keeps the fallback state machine in one place and prevents different card types from disagreeing about whether a failing placeholder should be retried or displayed.

The module also exports `hideOnError` for legacy compact image slots that hide a broken image directly. New card implementations should prefer the hook so a source change can recover cleanly.

### `useEntityCardPlaceholder`

`useEntityCardPlaceholder` resolves the OG-style placeholder used by entity cards. It delegates URL construction to `useOgPlaceholderUrl` and adds the entity-card override rule:

- An explicitly supplied `placeholderUrl` wins, including an explicit `null`.
- An `undefined` `placeholderUrl` uses the runtime-derived placeholder.
- `aspect` defaults to `wide` and can be set to `square` for compact inline cards.
- `title` supplies the placeholder label; `siteName` is optional supporting text.

This permits chat dispatchers and tests to pre-resolve a placeholder while allowing regular runtime callers to use the standard generated URL.

### `useEntityCardLink`

`useEntityCardLink` resolves link attributes using the chat runtime's navigation decision. It accepts an `href`, an optional target platform, and optional explicit `target` and `rel` overrides.

The resolution rules are:

1. Explicit `target` or `rel` values always win.
2. If `_blank` is explicit without `rel`, the hook supplies `noopener noreferrer` through `newTabRel`.
3. Without explicit attributes, the hook calls the runtime navigation resolver and derives matching anchor attributes.
4. With no mounted runtime, it returns same-tab behavior with undefined attributes.

Keeping the rendered anchor attributes aligned with the runtime's click decision prevents a card from displaying one navigation behavior while its click handler performs another. The automatic `rel` pairing also closes the reverse-tab access risk associated with an unprotected new-tab link.

```mermaid
sequenceDiagram
    participant Card as Entity card
    participant Hook as useEntityCardLink
    participant Runtime as Chat runtime
    participant Nav as Navigation utilities
    Card->>Hook: Provide href and optional overrides
    alt Explicit target or rel exists
        Hook->>Nav: Pair target with safe rel when needed
        Nav-->>Hook: Resolved explicit attributes
    else No explicit attributes
        Hook->>Runtime: Read navigation runtime
        Hook->>Nav: Decide same-tab or new-tab
        Nav-->>Hook: Target and referrer attributes
    end
    Hook-->>Card: Rendered anchor attributes
```

## End-to-End Rendering Flow

The following flow describes a typical paginated administrative surface. The same foundational decisions apply when a higher-level entity card uses the portrait primitive instead.

```mermaid
flowchart TD
    Request["Feature requests card page"] --> Grid["AdminContentCardGrid"]
    Grid --> Scope["Loading scope and page state"]
    Scope --> Loading{"Loading?"}
    Loading -->|"Yes"| LoadingCards["Render page-sized card skeletons"]
    Loading -->|"No"| Records{"Records available?"}
    Records -->|"No"| Empty["Reserve slots and overlay empty state"]
    Records -->|"Yes"| Map["Map each record with itemKey and renderCard"]
    Map --> Card["AdminContentCard"]
    Card --> Image["Resolve image or placeholder"]
    Card --> Rows["Render reserved content rows"]
    Card --> Actions["Render optional actions"]
    Image --> Frame["Shared content card frame"]
    Rows --> Frame
    Actions --> Frame
```

## Integration Guidance

### Choosing a primitive

- Use `ContentCardFrame` when a feature needs a custom card interior but must follow the shared surface contract.
- Use `AdminContentCard` for cover-led catalog or administrative cards with badges, metadata, summaries, or actions.
- Use `AdminContentCardGrid` when a page displays a paginated card collection and must preserve layout height across states.
- Use `EntityPortraitCard` for rail and strip presentations where all cards need identical media, title, and person-footer zones.
- Use `useCoverImageFallback` whenever a card has a primary cover and a branded fallback.
- Use `useEntityCardPlaceholder` when the placeholder should follow the shared OG placeholder configuration.
- Use `useEntityCardLink` when navigation depends on the current platform or chat runtime.

### Loading and sizing rules

A card's loading structure should be owned by the card itself. Pass the same card anatomy in `loadingCard` that the live grid renders, and use `reserveRows` when cards in a collection can have uneven content. Avoid wrapping a live card in an unrelated skeleton because that can change its dimensions and cause layout shift.

For grids, pass the actual page size as `pageSize`. The grid reserves one complete page, not merely the number of records currently returned. Pair it with pagination controls that retain their own space so the page remains stable while data changes.

### Image rules

Prefer the shared fallback hook over local `onError` state. Pass a meaningful `imageAlt` or title-derived alt text. For portrait cards, allow the component to measure the source before choosing `object-cover` or `object-contain`; do not classify a source from its filename or URL.

### Navigation rules

Let `useEntityCardLink` derive attributes when the card is rendered inside the chat runtime. Pass explicit attributes only when a caller has a deliberate override or has already resolved navigation for compatibility. When setting `_blank` manually, always provide a safe `rel`, or allow the hook to pair it automatically.

## Failure Modes and Diagnostics

| Symptom | Likely cause | Diagnostic direction |
| --- | --- | --- |
| Cards change height while loading | A generic skeleton does not share the live card boxes | Render the card's intrinsic loading form and use `reserveRows`. |
| A short page collapses above pagination | The grid was not given the full `pageSize` | Pass the host page size to `AdminContentCardGrid`. |
| Empty state moves surrounding content | Empty content is rendered without reserved grid slots | Use the grid's `empty` prop so it overlays the reserved page. |
| Placeholder never appears | A caller bypassed the shared fallback chain or supplied no placeholder | Use `useCoverImageFallback` and resolve a placeholder with `useEntityCardPlaceholder`. |
| Square artwork is cropped | A portrait card forced `object-cover` | Let the card measure the image and use its non-wide branch. |
| New-tab links lack opener protection | An explicit `_blank` was rendered without `rel` outside the hook | Resolve attributes through `useEntityCardLink` or provide `noopener noreferrer`. |
| Mixed rails have inconsistent title baselines | A card bypassed `EntityPortraitCard` or changed its zone sizing | Keep the shared title zone and use only `titleClassName` for typography. |

## Maintenance Notes

Card Foundations is an upstream library module rather than application-local code. Changes to the source artifact should preserve the contracts described here, especially:

- Live and loading card boxes must remain synchronized.
- Grid loading and reserved slots must use the same card geometry.
- A changed image source must not reuse stale load or aspect-ratio state.
- Explicit placeholder and link overrides must continue to take precedence.
- Navigation attributes must remain consistent with runtime navigation decisions.
- Shared surface styling should continue to be defined in `ContentCardFrame` rather than copied into individual cards.

When extending the module, add behavior to the appropriate foundation or hook so new entity cards inherit the same behavior instead of introducing another card-specific variant.

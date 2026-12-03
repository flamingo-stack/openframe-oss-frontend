# Card Presentation

## Overview

The Card Presentation module provides the shared product-release card used by OpenFrame and other consuming applications. It is implemented in the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this repository through the shared product-release component library.

The module has two presentation densities:

- **Large (`lg`)** — a rich catalog card with a cover, release information, changelog summary, metadata grid, author, and optional view count.
- **Compact (`sm`)** — an inline horizontal card designed for chat messages and other space-constrained surfaces.

The same component also owns loading presentation. The loaded card and its skeleton deliberately share layout constants and fixed-height regions so resolving data does not cause visible layout shift.

## Source Files

The implementation is supplied by the OpenFrame OSS Library. The source files are:

- [Product Release Card](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/product-release/product-release-card.tsx) — public props, loaded rendering, interaction modes, and size variants.
- [Product Release Card Skeleton](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b/openframe-frontend-core/src/components/shared/product-release/product-release-card-skeleton.tsx) — loading UI for both card densities.
- [Product Release Card Classes](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b/openframe-frontend-core/src/components/shared/product-release/product-release-card-classes.ts) — shared layout and typography class constants.

## Module Architecture

The module follows a small presentation boundary:

1. `ProductReleaseCard` decides whether to render a skeleton or loaded content.
2. `LoadedProductReleaseCard` selects the large or compact layout from the `size` prop.
3. The large layout composes a hero, changelog strip, metadata grid, and optional view-count line.
4. The compact layout composes a cover slot and three fixed-height text rows.
5. Anchor props, legacy click handling, or no interaction determine the outer element.
6. The skeleton consumes the same layout constants as the large card and mirrors the compact card's dimensions.

```mermaid
flowchart TD
    Input["Product Release Card Props"] --> Loading{"Loading Scope Or Loading Prop?"}
    Loading -->|"Yes"| Skeleton["Product Release Card Skeleton"]
    Loading -->|"No"| Loaded["Loaded Product Release Card"]
    Loaded --> Size{"Card Size"}
    Size -->|"lg"| Large["Large Catalog Layout"]
    Size -->|"sm"| Compact["Compact Inline Layout"]
    Large --> Interaction["Anchor, Click, Or Static Frame"]
    Compact --> Interaction
    Skeleton --> SharedClasses["Shared Release Card Classes"]
    Large --> SharedClasses
```

## Public Components And Types

### Product Release Card

`ProductReleaseCard` is the public entry point. Its props are a discriminated loading union:

- A loaded card supplies release data and may set `loading` to `false` or omit it.
- A loading card may provide only a subset of loaded props while setting `loading` to `true`.
- A surrounding loading scope also forces skeleton rendering through `useLoadingScope`.

The component selects the skeleton before reading any loaded-only presentation data. The skeleton receives the requested `size`, defaulting to `lg`, so the loading variant uses the same density as the eventual card.

### Product Release Card Props

The principal loaded fields are:

| Field | Purpose |
| --- | --- |
| `title` | Release title shown in the hero or compact title row. |
| `summary` | Optional description, clamped in both layouts. |
| `version` | Version identifier; the large layout prefixes it with `v`. |
| `formattedDate` | Display-ready release date. |
| `size` | Either `lg` or `sm`; defaults to `lg`. |
| `coverImage` | Optional image URL. A package icon is used when absent. |
| `hasVideoCover` | Enables the play overlay when a cover image exists. |
| `author` | Hydrated author name, avatar, and job title for the large metadata grid. |
| `viewCount` | Optional positive view count displayed below the metadata grid. |
| `changelogCounts` | Counts for features, fixes, improvements, and breaking changes. |

The large catalog metadata additionally accepts `releaseType`, `releaseStatus`, and `releaseTypeBadgeColor`. The card does not map release types to colors; the consumer supplies the already selected badge color scheme.

### Product Release Card Anchor Props

`anchorProps` is a structural link-prop bundle containing `href`, optional `_blank` target, optional `rel`, and an optional click handler. When present, it takes precedence over the legacy `onClick` prop.

This keeps routing decisions in the consuming application or navigation hook. The card renders a real link, allowing browser behaviors such as modifier-click and middle-click without duplicating routing logic.

### Product Release Card Skeleton Props

`ProductReleaseCardSkeleton` accepts:

- `className` for additional styling.
- `size`, which must match the loaded card's density and defaults to `lg`.

The implementation explicitly handles `lg` and `sm`. A defensive error is thrown if a future size is added to the type without adding a rendering branch.

## Large Card Presentation

The `lg` layout is intended for release catalogs and related-content surfaces. It has three primary zones and an optional fourth line:

1. **Hero** — a 16:9 cover image or package placeholder on the left, with version, title, and summary on the right.
2. **Changelog strip** — icons and counts for features, fixes, improvements, and breaking changes.
3. **Metadata grid** — fixed cells for Type, Status, Released, and Author.
4. **View-count line** — shown only when `viewCount` is a positive number.

The title reserves two lines and the summary reserves three lines. Both use clamping so cards remain aligned when content lengths differ. The metadata grid always retains its four-cell shape. Missing values become em-dashes, and missing authors use a placeholder-shaped author cell.

```mermaid
flowchart LR
    Hero["Hero: Cover, Version, Title, Summary"] --> Changelog["Changelog Strip"]
    Changelog --> Metadata["Metadata Grid: Type, Status, Released, Author"]
    Metadata --> Views["Optional View Count"]
```

### Cover And Video Treatment

When `coverImage` is present, the large card uses a fill image with an Open Graph aspect ratio and an accessible title-derived alternative text. When no image is present, it displays a neutral `Package` icon.

`CardHoverPlay` is rendered only when both `hasVideoCover` and `coverImage` are truthy. This prevents a play affordance from appearing over the package placeholder.

### Changelog Counts

The card computes the total from all four count fields. When the total is greater than zero, only categories with positive counts are rendered:

- Features use `Sparkles`.
- Fixes use `Wrench`.
- Improvements use `TrendingUp`.
- Breaking changes use `AlertTriangle` and warning text.

Singular and plural labels are selected per count. When the total is zero, the strip remains present and displays `No changelog entries yet`. Keeping the strip in the DOM preserves the loaded card's height and matches the skeleton.

### Metadata Grid

The three value cells are always created in the order defined by `RELEASE_CARD_CELL_LABELS`: `Type`, `Status`, and `Released`. The author is always the fourth visual cell.

- Type uses `StatusBadge` only when both `releaseType` and `releaseTypeBadgeColor` are available.
- Status is uppercased when present and otherwise displays an em dash.
- Released displays the supplied formatted date or an em dash.
- Author data falls back to a placeholder name and job title while preserving the author-cell geometry.

The fixed grid is important for parity with the loading card. Conditional cells would change the number of columns or the card height when data resolves.

## Compact Card Presentation

The `sm` layout is intended for chat messages and tight inline surfaces. It uses phrasing-content-compatible outer elements so the card can appear inside markdown paragraph content without inserting block elements.

The compact structure is:

- A 56-by-56 cover slot using `object-contain`, or a package icon when no image exists.
- A fixed-height title row containing the title and optional version chip.
- A fixed-height metadata row containing the formatted date or `Product release`.
- A fixed-height summary row containing the summary or a non-breaking-space filler.

The summary is truncated and uses the filler when empty so the row still occupies the same baseline space as the skeleton.

```mermaid
flowchart TD
    CompactOuter["Compact Link Or Span"] --> Cover["56px Cover Slot"]
    CompactOuter --> TextColumn["Fixed-Height Text Column"]
    TextColumn --> TitleRow["Title And Version Row"]
    TextColumn --> DateRow["Date Row"]
    TextColumn --> SummaryRow["Summary Row"]
```

## Interaction And Routing

The outer element is selected independently for each density.

### Large Layout Precedence

The large card uses this precedence:

1. `anchorProps` — render a `Link` with the supplied structural props.
2. `onClick` — render an `InteractiveCard` for legacy callers.
3. Neither — render a static `div`.

The interactive frame adds focus-visible styling and uses the shared content-card frame. The static frame uses the skeleton frame styling so a non-interactive card does not imply clickability.

### Compact Layout Precedence

The compact card uses:

1. `anchorProps` — render a real `Link`.
2. `onClick` — render a `span` with button semantics, keyboard handling for Enter and Space, and a click handler.
3. Neither — render a static `span`.

The compact branch avoids `InteractiveCard` because its block-level structure is not suitable inside markdown paragraph content. The legacy span branch remains for callers that still route through `onClick`.

```mermaid
flowchart TD
    Start["Loaded Card"] --> Anchor{"Anchor Props Present?"}
    Anchor -->|"Yes"| Link["Render Link"]
    Anchor -->|"No"| Click{"Click Handler Present?"}
    Click -->|"Yes"| Clickable["Render Interactive Or Button-Like Element"]
    Click -->|"No"| Static["Render Static Element"]
```

## Loading And Layout Stability

Loading behavior is a first-class part of the module rather than a separate consumer concern.

For the large density, the skeleton mirrors the loaded card's:

- Outer frame and padding.
- Hero arrangement and cover ratio.
- Version, title, and summary line boxes.
- Changelog strip height.
- Four-cell metadata grid.
- Author-cell placeholder shape.

For the compact density, the skeleton mirrors the loaded card's border, padding, 56-pixel cover, and three fixed text-row heights. This prevents chat message height changes while data resolves.

```mermaid
sequenceDiagram
    participant Host as Host Application
    participant Card as Product Release Card
    participant Scope as Loading Scope
    participant Skeleton as Product Release Card Skeleton
    participant Loaded as Loaded Layout
    Host->>Scope: Begin release read
    Scope-->>Card: Loading state
    Card->>Skeleton: Render matching size
    Host->>Card: Supply release data
    Card->>Loaded: Render large or compact card
    Loaded-->>Host: Preserve established layout dimensions
```

## Shared Styling Contract

`product-release-card-classes.ts` is the visual contract between loaded and loading states. It centralizes the large card's frame, hero, cover column, text column, version row, title and summary boxes, changelog strip, and metadata grid.

The constants also define the static labels used by both implementations:

- `RELEASE_CARD_CELL_LABELS` — `Type`, `Status`, and `Released`.
- `RELEASE_CARD_CELL_DIVIDER_CLASS` — responsive cell separators.
- `RELEASE_CARD_CELL_STACK_CLASS` — a one-column value-over-label stack.

When changing dimensions, line counts, padding, or responsive breakpoints, update both the loaded card and skeleton contract together. The implementation intentionally duplicates a few visual structures from related entity cards because the library must remain independent of the consuming hub.

## Data And Rendering Flow

The card is presentation-only. It does not fetch release data, calculate release-type color mappings, or own application routing. A host supplies hydrated and display-ready values, and the card converts those values into responsive visual regions.

```mermaid
flowchart TD
    Host["Consuming Application"] --> ReleaseData["Hydrated Release Data"]
    ReleaseData --> CardProps["Product Release Card Props"]
    CardProps --> LoadingDecision["Loading Decision"]
    LoadingDecision --> SkeletonView["Density-Matched Skeleton"]
    LoadingDecision --> Presentation["Density-Specific Presentation"]
    Presentation --> Visuals["Images, Badges, Icons, Text, And Metadata"]
    Presentation --> Navigation["Consumer-Owned Navigation"]
```

## Accessibility And Semantics

The component supports accessible interaction and stable semantics through several choices:

- Cover images use the release title as alternative text.
- Interactive large cards receive focus-visible rings.
- Compact legacy click cards expose button role and keyboard activation for Enter and Space.
- Compact cards use inline-compatible elements to avoid invalid block nesting in markdown content.
- Loading content is hidden from assistive technology with `aria-hidden` in the large skeleton.
- Static cards do not receive interactive cursor treatment.

## Integration Guidance

When integrating the Card Presentation module:

1. Pass `size="lg"` for catalog or focal release surfaces.
2. Pass `size="sm"` for chat and inline content.
3. Prefer `anchorProps` so navigation remains owned by the host's routing abstraction.
4. Use `onClick` only for legacy callers that already own imperative navigation.
5. Keep `size` identical between loading and loaded renders.
6. Provide `releaseTypeBadgeColor` with `releaseType`; otherwise the Type cell intentionally falls back to plain text.
7. Set `hasVideoCover` only when the supplied cover is actually a video thumbnail.
8. Supply positive changelog counts only for categories that should be visible.
9. Preserve fixed-region styling when modifying card content, because the skeleton relies on the same geometry.

## Maintenance Considerations

The most important maintenance invariant is loaded-to-skeleton parity. Changes to the following require corresponding updates in both implementations:

- Card padding and gaps.
- Cover dimensions and aspect ratios.
- Title and summary line counts.
- Changelog strip presence or height.
- Metadata cell count and labels.
- Compact row heights and filler behavior.
- Interactive frame classes.

The source implementation also documents deliberate duplication with related entity-card and compact-card styles. If those upstream visual contracts change, the equivalent release-card constants and branches must be updated in the OpenFrame OSS Library as well.

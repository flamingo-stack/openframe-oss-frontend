# Product Release Card Classes

The Product Release Card Classes module centralizes the Tailwind CSS class strings and static labels used to render product release cards. It is a styling contract shared by the loaded `ProductReleaseCard` and its `ProductReleaseCardSkeleton`, keeping the loading state aligned with the resolved card at each supported size.

The module is implemented in the OpenFrame Frontend Core library and consumed by this repository's web application through the pinned `@flamingo-stack/openframe-frontend-core` artifact.

## Purpose and Scope

This module does not render a component, fetch release data, or manage state. Instead, it provides reusable layout primitives for the large release-card presentation:

- Outer card spacing and vertical rhythm.
- Responsive hero layout and cover-image sizing.
- Version, title, and summary typography.
- Changelog-row presentation.
- Four-column release metadata layout and responsive dividers.
- Static metadata labels for type, status, and release date.

The shared constants prevent the loaded card and skeleton from drifting apart. The skeleton can therefore reserve the same major regions and line boxes while release data is loading.

## Architecture Overview

```mermaid
flowchart TD
    ProductReleaseCard["Product Release Card"] -->|"loaded or loading state"| SharedClasses["Product Release Card Classes"]
    ProductReleaseCardSkeleton["Product Release Card Skeleton"] --> SharedClasses
    SharedClasses -->|"layout and typography classes"| LargeCard["Large Card Layout"]
    SharedClasses -->|"static metadata labels"| MetadataGrid["Metadata Grid"]
    LargeCard --> Hero["Hero Region"]
    LargeCard --> Changelog["Changelog Strip"]
    MetadataGrid --> MetadataCells["Type, Status, Released"]
```

`ProductReleaseCard` selects the skeleton while loading and the loaded card otherwise. Both paths read the same large-card class constants. This relationship is the module's primary architectural responsibility.

## Source And Ownership

The definitions come from the OpenFrame OSS Library rather than from this repository's application source:

- Library file: [`product-release-card-classes.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/product-release/product-release-card-classes.ts)
- Artifact: `@flamingo-stack/openframe-frontend-core`
- Consuming application: `apps/web` in this repository

The source imports `MEDIA_ASPECT` from the library's component-size styles and uses its OpenFrame Design System tokens for borders, text colors, and typography.

## Exported Constants

### Card Frame And Hero

| Constant | Value or role | Purpose |
| --- | --- | --- |
| `RELEASE_CARD_LG_FRAME_CLASS` | `flex flex-col gap-4 p-6` | Establishes the large card's vertical layout, spacing, and padding. |
| `RELEASE_CARD_HERO_CLASS` | Responsive flex layout | Arranges the cover and text vertically by default, then horizontally at the `content-md` breakpoint. |
| `RELEASE_CARD_COVER_COLUMN_CLASS` | Full-width, fixed-width responsive column | Gives the cover the full width on narrow layouts and a `256px` column from `content-md` upward. |
| `RELEASE_CARD_COVER_BOX_CLASS` | OpenGraph aspect ratio with overflow and rounded corners | Provides the cover box's positioning, aspect ratio, clipping, and corner treatment. |
| `RELEASE_CARD_TEXT_COLUMN_CLASS` | Flexible, shrink-safe column | Allows text to occupy remaining hero width without causing horizontal overflow. |

`RELEASE_CARD_COVER_BOX_CLASS` is composed with the library's `MEDIA_ASPECT.og` value. The aspect-ratio definition therefore remains owned by the shared sizing system instead of being duplicated in this module.

### Version, Title, And Summary

| Constant | Value or role | Purpose |
| --- | --- | --- |
| `RELEASE_CARD_VERSION_ROW_CLASS` | Inline flex row with spacing | Positions the version value and any adjacent content. |
| `RELEASE_CARD_VERSION_CLASS` | Truncated semibold code-style text | Displays a long release version without expanding the card. |
| `RELEASE_CARD_TITLE_BOX_CLASS` | Two-line minimum title box | Reserves the title's own two line heights so cards maintain consistent vertical alignment. |
| `RELEASE_CARD_TITLE_CLASS` | Two-line clamp with primary text styling | Limits long release titles to two lines. |
| `RELEASE_CARD_SUMMARY_BOX_CLASS` | Three-line minimum summary box | Reserves three summary line heights. |
| `RELEASE_CARD_SUMMARY_CLASS` | Three-line clamp with secondary text styling | Limits long summaries to three lines while preserving the secondary-text treatment. |

The title and summary each have a sizing wrapper and a text class. The wrapper reserves space; the text class controls clamping and visual typography. This distinction is important when matching the loaded card with skeleton placeholders.

### Changelog And Metadata Grid

| Constant | Value or role | Purpose |
| --- | --- | --- |
| `RELEASE_CARD_CHANGELOG_CLASS` | Wrapping row with a top border | Separates changelog information from the hero and allows items to wrap across available width. |
| `RELEASE_CARD_GRID_CLASS` | One-column-to-four-column responsive grid | Presents metadata cells vertically on narrow layouts and in four columns at `content-md` and above. |
| `RELEASE_CARD_CELL_DIVIDER_CLASS` | Responsive border utility | Uses bottom borders in the one-column layout and right borders in the multi-column layout. |
| `RELEASE_CARD_CELL_CLASS` | Vertical cell layout with padding | Defines the cell's internal spacing. |
| `RELEASE_CARD_CELL_STACK_CLASS` | Single-column value-and-label stack | Places a metadata value above its label without introducing a second flex column. |
| `RELEASE_CARD_CELL_LABEL_CLASS` | Secondary small label typography | Styles labels such as Type, Status, and Released. |
| `RELEASE_CARD_CELL_LABELS` | `['Type', 'Status', 'Released'] as const` | Supplies stable label text for metadata rendering, including the skeleton grid. |

The grid has four columns, while `RELEASE_CARD_CELL_LABELS` contains three labels. The fourth rendered metadata area is reserved for the shared author metadata cell in the card and skeleton implementations. The labels therefore describe the three static release fields rather than every grid position.

## Layout And Rendering Flow

```mermaid
flowchart LR
    LoadingDecision["Loading Decision"] -->|"loading"| Skeleton["Product Release Card Skeleton"]
    LoadingDecision -->|"resolved"| Loaded["Loaded Product Release Card"]
    Skeleton --> SharedFrame["Shared Large Card Classes"]
    Loaded --> SharedFrame
    SharedFrame --> HeroLayout["Cover And Text Hero"]
    HeroLayout --> Cover["OpenGraph Cover Box"]
    HeroLayout --> ReleaseText["Version, Title, Summary"]
    SharedFrame --> ChangelogRow["Changelog Row"]
    SharedFrame --> Grid["Four-Cell Metadata Grid"]
```

The class module participates in layout only. The loading decision, release data, badges, skeleton bars, and author metadata are supplied by the consuming components.

## Responsive Behavior

The class set is intentionally responsive at the `content-md` breakpoint:

1. On narrow screens, the hero is a vertical column and the cover occupies the available width.
2. At `content-md`, the hero becomes a row with a `256px` cover column and a flexible text column.
3. The metadata grid begins as one column, with bottom borders separating cells.
4. At `content-md`, the metadata grid becomes four columns, and cell separators change to right borders.
5. The changelog row wraps horizontally and maintains a top border regardless of width.

```mermaid
flowchart TD
    Narrow["Narrow Viewport"] --> NarrowHero["Vertical Hero"]
    Narrow --> NarrowGrid["One-Column Metadata Grid"]
    NarrowGrid --> BottomBorders["Bottom Cell Dividers"]
    Wide["Content-MD Viewport"] --> WideHero["Horizontal Hero"]
    Wide --> WideGrid["Four-Column Metadata Grid"]
    WideGrid --> RightBorders["Right Cell Dividers"]
```

## Skeleton Consistency Contract

The module's most important invariant is geometric parity between the large loaded card and the large skeleton:

- Both use `RELEASE_CARD_LG_FRAME_CLASS` for outer padding and vertical gaps.
- Both use the same hero, cover, and text-column classes.
- Both reserve two title lines and three summary lines.
- Both render the changelog region before the metadata grid.
- Both use the same four-column grid and cell divider classes.
- Both use `RELEASE_CARD_CELL_LABELS` to keep metadata labels stable during loading.

This parity reduces layout shift when release data resolves. A change to one shared class can affect both states, so changes should be evaluated against the loaded card and skeleton together.

## Dependency And Data Flow

```mermaid
flowchart TD
    SizeTokens["MEDIA_ASPECT.og"] --> CoverClass["Cover Box Class"]
    DesignTokens["OpenFrame Design System Tokens"] --> SharedClasses["Shared Class Constants"]
    SharedClasses --> CardComponent["Product Release Card"]
    SharedClasses --> SkeletonComponent["Product Release Card Skeleton"]
    ReleaseData["Release Data"] --> CardComponent
    LoadingState["Loading State"] --> SkeletonComponent
    CardComponent --> RenderedCard["Rendered Release Card"]
    SkeletonComponent --> PlaceholderCard["Rendered Placeholder Card"]
```

The only direct code dependency visible in this module is `MEDIA_ASPECT`. The remaining values are class strings and static labels. Release data and loading state flow into the consuming components rather than into this module.

## Usage Guidance

When extending the large release-card layout:

1. Prefer adding or adjusting a shared constant when both loaded and loading states need the same geometry.
2. Keep sizing wrappers separate from text classes when line reservation and text clamping serve different purposes.
3. Preserve the `content-md` breakpoint behavior unless the loaded card and skeleton are updated together.
4. Keep metadata labels in `RELEASE_CARD_CELL_LABELS` when they are static and shared by both render paths.
5. Reuse OpenFrame Design System tokens and shared aspect-ratio values instead of introducing local equivalents.
6. Check overflow behavior for versions, titles, and summaries after changing typography or width constraints.

## Change Impact

Changes to this module can affect:

- Large product release cards in loaded state.
- Large product release card skeletons during loading.
- Responsive card height and width.
- Layout stability in release lists.
- Metadata grid alignment and separator direction.
- Visual consistency with OpenFrame Design System tokens.

The compact card path uses separate classes in the skeleton implementation, so changes here primarily concern the large-card contract described above. Any change to the exported constants should nevertheless be reviewed with the consuming product release components, especially when it changes line heights, padding, breakpoints, or grid dimensions.

## Summary

Product Release Card Classes is a small presentation module with a broad layout responsibility. It turns the product release card's visual contract into named, reusable constants so the loaded card and its large skeleton share the same geometry. Its responsive hero, clamped text regions, changelog strip, and metadata grid provide the stable structure used to present release information across viewport sizes.

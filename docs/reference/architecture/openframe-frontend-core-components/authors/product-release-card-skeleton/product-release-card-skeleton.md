# Product Release Card Skeleton

The Product Release Card Skeleton is a loading-state component for product release cards. It preserves the visual geometry of the resolved release card while release data is loading, reducing layout shift in release lists and chat surfaces.

The component is provided by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library and is consumed by applications such as `apps/web` in OpenFrame OSS Frontend. Its implementation is maintained in the [OpenFrame OSS Library source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/product-release/product-release-card-skeleton.tsx).

## Purpose And Responsibilities

Product Release Card Skeleton has four primary responsibilities:

- Render a non-interactive placeholder while release content is unresolved.
- Support the large card and compact card geometries used by the loaded Product Release Card.
- Reuse the release-card layout classes so the placeholder and resolved card occupy equivalent space.
- Represent loading metadata with skeleton bars, a loading status badge, and an author-cell placeholder.

The component does not fetch release data, choose which releases to display, or transform API responses. Those concerns remain with the parent release-list or release-card composition. Product Release Card Skeleton only models the presentation state before the loaded card can be rendered.

## Module Position

The module is part of the shared product-release component family in OpenFrame Frontend Core. The surrounding family includes the loaded release card, release-card class constants, the release collection view, and the release detail page. Product Release Card Skeleton is the presentation counterpart to the loaded card: it should be selected with the same density that the eventual card will receive.

```mermaid
flowchart TD
    ReleaseView["Product Releases View"] -->|"loading state"| Skeleton["Product Release Card Skeleton"]
    ReleaseView -->|"resolved state"| Card["Product Release Card"]
    Skeleton --> Classes["Product Release Card Classes"]
    Card --> Classes
    Skeleton --> Loading["Unified Skeleton Primitives"]
    Skeleton --> Metadata["Author Metadata Cell"]
    Skeleton --> Badge["Loading Status Badge"]
    Card --> ReleaseData["Product Release Data"]
```

## Public API

### Product Release Card Skeleton Props

`ProductReleaseCardSkeletonProps` exposes the following inputs:

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `className` | `string` | None | Additional CSS classes merged onto the component's outer frame. |
| `size` | `'lg' \| 'sm'` | `'lg'` | Selects the placeholder geometry. It must match the loaded card's `size` prop. |

The `size` prop is the key layout contract. A parent rendering a compact loaded card should render `size="sm"`; a parent rendering a large loaded card should use `size="lg"` or omit the prop.

### Exported Symbols

- `ProductReleaseCardSkeleton`: the client-side React component.
- `ProductReleaseCardSkeletonProps`: the public TypeScript props interface.

The source file is marked as a client module because the component participates in the client-rendered component tree, even though the skeleton itself has no state, effects, event handlers, or data-fetching logic.

## Architecture

The component uses a small set of shared primitives and release-card-specific class constants. The release-card constants define the geometry, spacing, typography, and grid structure. The loading primitives fill those regions without introducing a second layout system.

```mermaid
flowchart LR
    Props["Skeleton Props"] --> Branch["Size Branch"]
    Branch --> Large["Large Card Layout"]
    Branch --> Small["Compact Card Layout"]
    Large --> Frame["Shared Card Frame"]
    Large --> Hero["Hero Placeholder"]
    Large --> Changelog["Changelog Placeholder"]
    Large --> Grid["Metadata Grid Placeholder"]
    Small --> CompactFrame["Compact Card Frame"]
    Small --> CompactMedia["Square Media Placeholder"]
    Small --> CompactText["Three Row Text Placeholder"]
    Frame --> ReleaseClasses["Release Card Class Constants"]
    Hero --> LoadingPrimitives["Unified Skeleton"]
    Changelog --> LoadingPrimitives
    Grid --> LoadingPrimitives
    CompactMedia --> LoadingPrimitives
    CompactText --> LoadingPrimitives
```

### Dependency Roles

| Dependency | Role in Product Release Card Skeleton |
| --- | --- |
| `cn` | Combines shared layout classes with an optional caller-provided class name. |
| `CONTENT_CARD_SKELETON_FRAME_CLASS` | Supplies the common content-card skeleton frame used by the large variant. |
| `EntityMetadataAuthorCell` | Renders the loading form of the metadata author cell. |
| `TextLineSkeleton` | Represents text lines while preserving the intended line count and approximate width. |
| `UnifiedSkeleton` | Renders rectangular loading regions such as the cover image and compact thumbnail. |
| `StatusBadge` | Renders the loading form of the release type badge in the large metadata grid. |
| Product release card class constants | Keep the large placeholder aligned with the loaded release-card structure. |
| `RELEASE_CARD_CELL_LABELS` | Supplies the same metadata labels used by the large card's footer grid. |

## Rendering Modes

### Large Card Mode

Large mode is selected when `size` is `lg`, including when `size` is omitted. It mirrors the loaded card's multi-region layout:

1. The outer frame combines the common content-card skeleton frame with the large release-card frame.
2. The hero region contains a cover placeholder and a text column.
3. The text column contains a version row, a two-line title placeholder, and a three-line summary placeholder.
4. The changelog strip contains a representative loading line.
5. The metadata footer uses the shared release-card grid and iterates through `RELEASE_CARD_CELL_LABELS`.
6. The first metadata value uses a loading `StatusBadge`; remaining values use text-line placeholders.
7. The final author cell uses `EntityMetadataAuthorCell` in loading mode.

The large layout intentionally includes the changelog strip and the complete metadata grid even when release values are not yet available. This makes its height match the resolved card, including cases where the loaded card displays em-dash placeholders for missing values.

```mermaid
flowchart TD
    LargeStart["Large Size"] --> LargeFrame["Card Frame"]
    LargeFrame --> LargeHero["Hero Region"]
    LargeHero --> Cover["Sixteen By Nine Cover"]
    LargeHero --> Version["Version Placeholder"]
    LargeHero --> Title["Two Line Title Placeholder"]
    LargeHero --> Summary["Three Line Summary Placeholder"]
    LargeFrame --> Change["Changelog Strip Placeholder"]
    LargeFrame --> Footer["Metadata Footer Grid"]
    Footer --> Type["Loading Type Badge"]
    Footer --> Values["Text Value Placeholders"]
    Footer --> Author["Loading Author Cell"]
```

### Compact Card Mode

Compact mode is selected with `size="sm"`. It returns a full-width inline card with a square thumbnail and a three-row text column:

1. The outer row uses vertical margin, a border, rounded corners, the card background, padding, and a three-unit gap.
2. The media placeholder is a fixed square with a 14-unit height and width.
3. The first text row reserves space for the title and version pill.
4. The second row reserves space for metadata such as the date.
5. The third row reserves space for the summary line.

The row containers have fixed heights, while the skeleton bars are centered inside them. This preserves the position of the eventual text rather than merely approximating the card's total height.

```mermaid
flowchart TD
    SmallStart["Compact Size"] --> SmallFrame["Inline Card Frame"]
    SmallFrame --> SmallMedia["Square Thumbnail"]
    SmallFrame --> SmallRows["Text Column"]
    SmallRows --> RowOne["Title And Version Row"]
    SmallRows --> RowTwo["Date Row"]
    SmallRows --> RowThree["Summary Row"]
```

## Loading And Resolution Flow

The component is intended to be rendered in the same slot that will later contain the loaded card. The parent owns the loading decision and supplies the matching size in both states.

```mermaid
sequenceDiagram
    participant Parent as Release List Or Parent
    participant Skeleton as Product Release Card Skeleton
    participant Data as Release Data Source
    participant Card as Product Release Card
    Parent->>Data: Request release data
    Data-->>Parent: Loading state
    Parent->>Skeleton: Render matching size
    Skeleton-->>Parent: Reserve card geometry
    Data-->>Parent: Release data resolved
    Parent->>Card: Render matching size and data
    Card-->>Parent: Replace placeholder without layout jump
```

A typical parent-level selection has the following shape:

```tsx
{isLoading ? (
  <ProductReleaseCardSkeleton size={cardSize} />
) : (
  <ProductReleaseCard size={cardSize} release={release} />
)}
```

The exact parent props and release-data contract belong to the consuming release-card composition. The important invariant is that `cardSize` remains the same across the loading and resolved branches.

## Layout Stability Contract

Layout stability is the component's central design constraint. The implementation deliberately mirrors the loaded card rather than rendering generic gray rectangles.

### Large Card Invariants

- The outer frame uses the same card-level spacing and border treatment as the loaded large card.
- The hero preserves the cover-to-text relationship and the cover's aspect ratio.
- The title and summary placeholders reserve the loaded line counts.
- The changelog strip remains present even before changelog values are known.
- The footer grid retains all release metadata cells.
- The first footer value reserves the status-badge geometry.
- The author cell uses the shared author skeleton instead of a text approximation.

### Compact Card Invariants

- The thumbnail is a fixed square and does not collapse while text loads.
- The outer row uses the resolved card's border, background, padding, and gap.
- The text column has a minimum height matching the compact card.
- Each text row has an explicit height corresponding to its resolved line height.
- The title and version placeholders share the first row, matching the loaded arrangement.

Breaking these invariants can cause a visible jump when the placeholder resolves. Changes to the loaded Product Release Card should therefore be evaluated together with the skeleton geometry.

## Accessibility And Semantics

The large placeholder frame is marked with `aria-hidden`, making the visual loading scaffold invisible to assistive technology. The compact branch does not add a second accessibility label because its skeleton children are presentational loading content and the parent loading experience is expected to provide the relevant status context.

The component does not expose interactive controls, links, focus targets, or user actions. It should not be used as a clickable substitute for a loaded release card. If a consuming surface needs an explicit loading announcement, that announcement should be owned by the surrounding page or list rather than added to each individual card.

## Error Handling And Defensive Behavior

The TypeScript union permits only `lg` and `sm`. Both supported branches return immediately. A final defensive error is retained for future maintenance: if a new size is added to the type but its rendering branch is not implemented, the component fails loudly rather than returning `undefined`.

The error message includes the unsupported size value, which helps identify an incomplete variant addition during development.

## Extension Guidelines

When adding a new card size or changing the loaded Product Release Card layout:

1. Add the new size to both the loaded card and skeleton prop contracts.
2. Define the resolved card's geometry before implementing the placeholder geometry.
3. Reserve the same major regions, line counts, and fixed-height rows in both states.
4. Reuse existing loading primitives where possible.
5. Keep shared release-card class constants in the product-release class module rather than duplicating them in the skeleton.
6. Update the loading and resolved parent branches together.
7. Check the transition at different viewport widths, including long titles and missing metadata.
8. Preserve the loading accessibility behavior unless the surrounding loading model changes.

## Related Product Release Components

The module tree identifies these sibling responsibilities within the same product-release area:

- Product Release Card provides the resolved release-card presentation that this component mirrors.
- Product Release Card Classes centralizes shared layout class constants.
- Product Releases View composes release cards into a collection or list surface.
- Release Detail Page presents the expanded release experience after navigation.
- Product Release Types defines the release-oriented data types used by the broader feature.

These components are named here as architectural neighbors without creating links to documentation files that have not been generated or verified.

## Source And Ownership

- Implementation: `openframe-frontend-core/src/components/shared/product-release/product-release-card-skeleton.tsx`
- Artifact: `@flamingo-stack/openframe-frontend-core`
- Source repository: [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib)
- Consuming application context: OpenFrame OSS Frontend `apps/web`

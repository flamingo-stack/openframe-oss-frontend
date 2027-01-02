# Product Release Card

The Product Release Card module renders a product release in either a rich catalog format or a compact inline format. It is supplied by the OpenFrame frontend core library and consumed by applications such as the OpenFrame frontend. The component combines release identity, version and date information, optional cover media, changelog statistics, release metadata, author attribution, view counts, navigation, and loading states.

Source implementation: [Product Release Card in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/product-release/product-release-card.tsx).

## Purpose And Scope

Product Release Card provides one reusable presentation boundary for release content across two substantially different surfaces:

- **Large (`lg`)**: A catalog or related-content card with a cover hero, version, title, summary, changelog strip, metadata grid, author cell, and optional view count.
- **Small (`sm`)**: A compact, phrasing-content-safe card for chat messages and other constrained layouts. It uses a 56-pixel square media slot and three fixed text rows.

The component is deliberately presentation-focused. The consumer supplies already formatted values, release classification, hydrated author data, changelog totals, and either navigation props or a legacy click handler. Routing decisions remain with the consumer when `anchorProps` is used.

## Module Architecture

The module is part of the shared product-release component family in the OpenFrame frontend core artifact. The main card delegates loading visuals to `ProductReleaseCardSkeleton` and delegates layout tokens to the product-release card class constants.

```mermaid
flowchart TD
    Consumer["Release Catalog Or Chat Consumer"] --> Card["Product Release Card"]
    Card --> LoadingScope["Loading Scope"]
    LoadingScope --> Skeleton["Product Release Card Skeleton"]
    Card --> LargeBranch["Large Card Branch"]
    Card --> CompactBranch["Compact Card Branch"]
    LargeBranch --> LayoutClasses["Release Card Class Constants"]
    CompactBranch --> LayoutClasses
    LargeBranch --> Media["Image And Video Overlay"]
    LargeBranch --> Metadata["Status Badge And Author Cell"]
    CompactBranch --> Navigation["Anchor Or Keyboard Click Fallback"]
```

### Runtime Dependencies

At runtime, the card uses the following shared library capabilities:

| Dependency | Responsibility |
| --- | --- |
| Next image and link shims | Keeps media rendering and navigation compatible with host applications. |
| Image sizing helpers | Supplies responsive image slot hints for large and compact media. |
| Class-name utility | Combines shared frame classes, variant classes, focus styles, and caller classes. |
| Content card frame classes | Provides the interactive and skeleton frame treatments. |
| Card hover play | Displays a video affordance when the cover originated from a video thumbnail. |
| Interactive card | Provides the legacy clickable large-card surface. |
| Loading scope | Allows a surrounding read operation to force the card into its loading state. |
| Square avatar | Renders the hydrated author or the placeholder author shape. |
| Status badge | Displays the release type when a badge color is supplied. |
| Product Release Card Skeleton | Preserves the loaded card geometry while release data is unavailable. |

The application consumes the frontend core package at the pinned preview version `@flamingo-stack/openframe-frontend-core@0.0.1124`. The card itself does not fetch release data and does not own application routing.

## Public API

### Product Release Card Props

`ProductReleaseCardProps` is a discriminated union that supports both loaded and loading calls:

- A loaded call accepts the fields in `LoadedProductReleaseCardProps` and may set `loading` to `true` or leave it unset.
- A loading call may provide partial loaded props, but must set `loading: true`.

When either the explicit `loading` prop or the surrounding loading scope is active, the component returns the skeleton instead of attempting to render release content.

### Required Loaded Values

| Prop | Type | Purpose |
| --- | --- | --- |
| `title` | `string` | Release title. |
| `version` | `string` | Version displayed with the release. The large variant prefixes it with `v`. |
| `formattedDate` | `string` | Date string already formatted by the consumer. |

`summary` is optional and may be null. The large variant renders an empty summary region when it is absent; the small variant uses a non-breaking-space fallback to preserve its fixed row geometry.

### Navigation Props

`anchorProps` has the shape `ProductReleaseCardAnchorProps`:

| Prop | Type | Purpose |
| --- | --- | --- |
| `href` | `string` | Destination for the release. |
| `target` | `'_blank'` | Optional new-tab target. |
| `rel` | `'noopener' \| 'noopener noreferrer'` | Optional external-link relationship. |
| `onClick` | Mouse event handler | Optional consumer-level anchor handler. |

When `anchorProps` is present, it takes precedence over the legacy `onClick` prop and the card renders through the shared link shim. This lets the host navigation hook preserve browser behavior such as modifier-click and middle-click while applying application-specific same-origin or cross-origin routing.

If `anchorProps` is absent and `onClick` is supplied, the large variant uses `InteractiveCard`. The small variant uses a keyboard-accessible span with button semantics. If neither is supplied, the card is static and does not advertise clickability.

### Large Variant Data

The `lg` variant supports catalog-oriented fields:

| Prop | Type | Behavior |
| --- | --- | --- |
| `coverImage` | `string \| null` | Cover image URL. A package icon is used when absent. |
| `hasVideoCover` | `boolean` | Enables the play overlay only when a cover image is also present. |
| `releaseType` | `major \| minor \| patch \| beta \| alpha` | First metadata cell. |
| `releaseStatus` | `alpha \| beta \| stable \| deprecated` | Second metadata cell. |
| `releaseTypeBadgeColor` | `error \| cyan \| success \| warning` | Badge color supplied by the consumer for the release type. |
| `viewCount` | `number` | Adds a localized view-count line only when greater than zero. |
| `author` | Author object | Supplies name, avatar URL, and job title for the fourth metadata cell. |
| `changelogCounts` | Count object | Supplies feature, fix, improvement, and breaking-change totals. |

`releaseTypeBadgeColor` is intentionally separate from `releaseType`. The host maps domain values to design-system colors, while the shared card remains unaware of that mapping policy.

### Size Selection

`size` accepts `lg` or `sm` and defaults to `lg`.

- Use `lg` when the release is a primary catalog item or a substantial related-content item.
- Use `sm` inside chat content or any context where the card must remain phrasing-content-safe and approximately 80 pixels tall.

Unsupported future values fail loudly with an error rather than silently returning an empty render.

## Large Card Rendering

The large card has three primary visual zones and an optional view-count line.

```mermaid
flowchart LR
    LargeCard["Large Product Release Card"] --> Hero["Hero Zone"]
    LargeCard --> Changelog["Changelog Strip"]
    LargeCard --> Grid["Metadata Grid"]
    LargeCard --> Views["Optional View Count"]
    Hero --> Cover["Cover Or Package Placeholder"]
    Hero --> Identity["Version, Title, Summary"]
    Changelog --> Counts["Features, Fixes, Improvements, Breaking"]
    Grid --> TypeCell["Type"]
    Grid --> StatusCell["Status"]
    Grid --> ReleasedCell["Released"]
    Grid --> AuthorCell["Author"]
```

### Hero Zone

The hero places the cover on the left and release identity on the right:

1. A responsive cover image uses the aside image slot and `object-cover` behavior.
2. A missing cover displays the `Package` icon on a neutral background.
3. A video-derived cover can display the medium hover-play overlay.
4. The version appears in an accent pill with a `v` prefix.
5. The title reserves a two-line area to prevent card height changes when content resolves.
6. The summary reserves a three-line area and clamps long text to three lines.

These reserved areas are part of the load-to-resolve layout contract. They keep rows aligned when cards have different title and summary lengths.

### Changelog Strip

The card calculates the total changelog count from features, fixes, improvements, and breaking changes. The strip is always rendered so the loaded card and skeleton occupy the same vertical space.

When the total is greater than zero, only positive categories are shown:

- Features use the `Sparkles` icon.
- Fixes use the `Wrench` icon.
- Improvements use the `TrendingUp` icon.
- Breaking changes use the warning-colored `AlertTriangle` icon.

Singular and plural labels are selected for features, fixes, and improvements. When all counts are zero or the count object is absent, the strip displays `No changelog entries yet`.

### Metadata Grid

The metadata footer is a fixed four-cell grid containing Type, Status, Released, and Author. The first three cells are always present, even when their values are unavailable. Missing values render an em dash rather than an empty badge.

The author cell always has a stable shape. When no hydrated author is available, the card uses a placeholder name and job-title shape so resolving author data does not shift the grid.

The type cell uses `StatusBadge` only when both `releaseType` and `releaseTypeBadgeColor` are available. Status and date values render as text. The release type and status are uppercased for display.

### View Count

A view-count row is rendered only when `viewCount` is a number greater than zero. The value is localized with `toLocaleString()` and paired with the `Eye` icon.

## Compact Card Rendering

The compact branch is designed for embedding inside chat or markdown-derived content. Its outer element is a link or span rather than a block card, avoiding invalid block-content nesting in paragraph-like surfaces.

```mermaid
flowchart TD
    CompactCard["Compact Product Release Card"] --> MediaSlot["56 By 56 Media Slot"]
    CompactCard --> TextColumn["Fixed Text Column"]
    TextColumn --> TitleRow["Title And Version"]
    TextColumn --> DateRow["Formatted Date"]
    TextColumn --> SummaryRow["One-Line Summary"]
    MediaSlot --> CoverImage["Contain-Fit Cover"]
    MediaSlot --> PackageIcon["Package Placeholder"]
    CompactCard --> OuterElement{{"Anchor Props Present?"}}
    OuterElement -->|"Yes"| Link["Shared Link Element"]
    OuterElement -->|"No"| ClickFallback["Span With Optional Keyboard Click"]
```

The compact layout has these characteristics:

- A 56-by-56 square media slot displays the cover with contain-fit behavior.
- A missing cover uses the `Package` icon.
- The small video overlay appears only when both `hasVideoCover` and `coverImage` are present.
- The title row has a fixed height and includes an optional version pill.
- The date row falls back to `Product release` when `formattedDate` is empty.
- The summary row is single-line and truncates long content.
- Fixed row heights and the non-breaking-space fallback preserve skeleton parity.

When `onClick` is used without `anchorProps`, keyboard activation on Enter or Space invokes the handler. When no handler is supplied, the span remains a static presentation element.

## Loading And Layout Stability

Loading is handled at the card boundary rather than by a parent that must know the card's internal structure. The decision is:

```mermaid
flowchart TD
    Start["Product Release Card Receives Props"] --> Scope{{"Loading Scope Active?"}}
    Scope -->|"Yes"| Skeleton["Render Skeleton"]
    Scope -->|"No"| Explicit{{"Explicit Loading True?"}}
    Explicit -->|"Yes"| Skeleton
    Explicit -->|"No"| Loaded["Render Loaded Card"]
    Skeleton --> Size["Use Requested Size Or Large Default"]
    Loaded --> Variant{{"Requested Size"}}
    Variant -->|"lg"| Large["Render Catalog Layout"]
    Variant -->|"sm"| Compact["Render Compact Layout"]
```

The skeleton mirrors both size branches:

- Large mode reserves a 16:9 cover area, version row, two title lines, three summary lines, changelog row, and four metadata cells.
- Small mode reserves the 56-pixel media slot and three fixed text rows.
- The loaded large card always renders the changelog strip and all metadata cells, including placeholders.
- Read data is marked as loading items where the loading system needs a stable representative element.

This design minimizes reflow when data resolves, which is especially important in release catalogs with multiple cards per row and in chat messages whose height affects scroll position.

## Navigation And Interaction Model

The component intentionally separates display from routing.

```mermaid
flowchart TD
    Consumer["Host Consumer"] --> RouteHook["Navigation Hook Or Equivalent"]
    RouteHook --> AnchorProps["Href, Target, Rel, Click Handler"]
    AnchorProps --> Card["Product Release Card"]
    Card --> RealAnchor["Shared Link Element"]
    Card --> LegacyClick["Legacy OnClick Path"]
    RealAnchor --> Browser["Modifier And Middle Click Behavior"]
    RealAnchor --> SameOrigin["Host Same-Origin Navigation"]
    RealAnchor --> CrossOrigin["Host Cross-Origin New Tab"]
    LegacyClick --> InteractiveSurface["Interactive Card Or Keyboard Span"]
```

`anchorProps` has precedence because it allows the host's navigation policy to remain the single source of truth. The legacy `onClick` path remains for compatibility with the public releases page and should not be extended with independent routing rules in the shared card.

Focus-visible rings are applied to interactive large and compact surfaces. The non-interactive large surface uses the static frame and does not imply clickability with a pointer cursor.

## Data And Display Flow

The card expects the host to perform domain work before rendering. A typical flow is:

1. The host loads a release record.
2. The host formats the date and determines the release type and status.
3. The host maps release type to a design-system badge color.
4. The host hydrates author information when available.
5. The host derives changelog category totals and view count.
6. The host builds navigation props or retains the legacy click callback.
7. The card selects the loading, large, or compact branch.
8. The card renders stable geometry and presentation details.

```mermaid
sequenceDiagram
    participant Host as Host Consumer
    participant Card as Product Release Card
    participant Load as Loading Scope
    participant Skeleton as Card Skeleton
    participant NavLink as Link Shim
    Host->>Card: Provide release display data
    Card->>Load: Read loading scope
    alt Loading is active
        Load-->>Card: Loading state
        Card->>Skeleton: Render requested size
        Skeleton-->>Host: Stable placeholder geometry
    else Data is ready
        Load-->>Card: Ready state
        alt Anchor props are supplied
            Card->>NavLink: Render href and navigation props
            NavLink-->>Host: Release card link
        else Legacy click path or static card
            Card-->>Host: Interactive or static release card
        end
    end
```

## Accessibility And Semantics

The component uses semantic choices that vary by layout constraints:

- Large titles use a heading element because the large card is a block-level catalog surface.
- Compact titles use spans so the card can safely appear within paragraph-like content.
- Anchor mode uses a real link, preserving native browser navigation and keyboard behavior.
- The legacy compact click mode adds button role, tab index, and Enter or Space handling.
- Images receive the release title as alternative text.
- Placeholder media uses an icon without pretending that a missing cover is meaningful content.
- Interactive large cards receive visible focus rings.
- The loading skeleton is marked as hidden from assistive technology because it is a visual placeholder rather than release content.

Consumers should provide meaningful release titles and should prefer `anchorProps` for new navigable uses.

## Styling And Visual Contracts

The class constants in the product-release card class module define the shared visual vocabulary for the large card, including the hero, cover, title, summary, changelog, metadata grid, cells, labels, and version row. The component also intentionally keeps some compact and metadata-cell class strings aligned with host application cards.

Important contracts include:

- The large card's metadata grid remains four cells wide at its content breakpoint.
- Empty values preserve cell shape with em dashes.
- Author placeholders preserve avatar and text geometry.
- Large title and summary regions reserve fixed vertical space.
- Compact rows use fixed heights for title, date, and summary.
- The skeleton and loaded card must be updated together when dimensions or class tokens change.

The large branch also mirrors the visual treatment of the host's entity-author card without importing that host-specific component. This avoids coupling the OSS library to an application while requiring coordinated updates if the shared visual treatment changes.

## Extension And Maintenance Guidance

When changing this module:

1. Update both `lg` and `sm` behavior when changing shared props such as media, navigation, or loading.
2. Update `ProductReleaseCardSkeleton` whenever a loaded layout changes.
3. Preserve the four-cell large metadata shape unless the skeleton and all catalog consumers are changed together.
4. Keep `anchorProps` precedence over `onClick`.
5. Keep routing policy in the host navigation hook rather than adding routing logic to the card.
6. Preserve phrasing-content-safe elements in the compact branch.
7. Keep video overlays conditional on an actual cover image.
8. Treat placeholder dimensions and fixed line boxes as layout contracts, not incidental styling.
9. If changing duplicated class strings that mirror host cards, update both sides in the same change.
10. Add or update tests at the consumer level for navigation, loading resolution, missing metadata, and changelog visibility.

## Failure Modes And Edge Cases

| Condition | Result |
| --- | --- |
| Loading scope is active | Skeleton renders even if loaded props are present. |
| `loading` is true | Skeleton renders using the requested size or `lg`. |
| No cover image | Package icon placeholder renders. |
| `hasVideoCover` without a cover image | No play overlay renders. |
| Changelog counts are absent or all zero | Empty changelog message occupies the strip. |
| Missing type or badge color | Type cell shows an em dash instead of an empty badge. |
| Missing status or date | Corresponding metadata cell shows an em dash. |
| Missing author | Placeholder author cell preserves the grid shape. |
| Zero or negative view count | View-count row is hidden. |
| `anchorProps` and `onClick` both supplied | Anchor props win. |
| Neither navigation option supplied | Card is static. |
| Unsupported size reaches runtime | Component throws an explicit unsupported-size error. |

## Repository And Delivery Context

Product Release Card is not a separately published artifact. It is part of the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend. The frontend application is an app repository and publishes the `openframe_console` Cargo artifact; this card remains a shared frontend library component assembled into the application at runtime.

The card's release data, routing policy, and host-specific domain mapping remain outside this module. That separation allows the same visual component to serve the releases catalog, related-content surfaces, and compact chat content without coupling the library to one page or application router.

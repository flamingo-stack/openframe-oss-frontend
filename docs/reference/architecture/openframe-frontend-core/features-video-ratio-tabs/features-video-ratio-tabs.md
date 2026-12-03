# Features Video Ratio Tabs

The Features Video Ratio Tabs module provides the canonical aspect-ratio primitives used by video surfaces in `@flamingo-stack/openframe-frontend-core`. It recognizes the three supported Vizard clip formats, converts them into layout categories, groups video items, and renders grouped content through optional tabs.

The module is implemented in the shared OpenFrame frontend library and is consumed by this repository's web application through the pinned `@flamingo-stack/openframe-frontend-core` package.

## Module Scope

The module has two closely related responsibilities:

- **Classification and aggregation:** `detectAspectRatio`, `ratioToCategory`, and `groupByAspectRatio` normalize video metadata for downstream layout code.
- **Presentation:** `RatioTabs`, `RATIO_GRID_CLASS`, and `RATIO_TO_CSS_ASPECT` provide tab behavior and consistent sizing rules for grouped video content.

The library source of truth is [`video-ratio-tabs.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/video-ratio-tabs.tsx).

## Architecture Overview

The module deliberately keeps metadata interpretation separate from rendering. Consumers can use the classification functions without adopting the tabbed interface, while administrative editors can use `RatioTabs` and the ratio-specific grid classes.

```mermaid
flowchart LR
    Input["Video teaser items"] --> Detect["detectAspectRatio"]
    Detect --> Ratio["Vizard aspect ratio"]
    Ratio --> Category["ratioToCategory"]
    Category --> Group["groupByAspectRatio"]
    Group --> Tabs["RatioTabs"]
    Group --> Grid["Ratio grid classes"]
    Ratio --> Aspect["CSS aspect values"]
    Aspect --> Grid
    Tabs --> Surface["Video surface"]
    Grid --> Surface
```

### Runtime Ownership

The source file identifies the shared library as the single source of truth for ratio primitives. The same primitives support administrative video editors and public video strips, but the public grid does not use the administrative tab wrapper.

```mermaid
flowchart TD
    Library["OpenFrame frontend core"] --> Admin["Administrative video editors"]
    Library --> Strip["Video bites strip"]
    Admin --> Tabs["RatioTabs and RATIO_GRID_CLASS"]
    Strip --> Detection["detectAspectRatio and RATIO_TO_CSS_ASPECT"]
```

## Data Model

### Supported Vizard Ratios

`VizardAspectRatio` is a narrow union containing only the formats currently supported by the module:

| Vizard value | Ratio category | CSS aspect value | Typical orientation |
| --- | --- | --- | --- |
| `9:16` | `portrait` | `9 / 16` | Vertical video |
| `1:1` | `square` | `1 / 1` | Square video |
| `16:9` | `landscape` | `16 / 9` | Horizontal video |

`VideoTeaserWithRatio` extends the shared `VideoTeaser` model with an optional `aspect_ratio` field. The extension intentionally adds only ratio metadata; timing, confidence, and other persisted teaser fields remain owned by `VideoTeaser`.

### Ratio Categories

`RatioCategory` is the layout-oriented representation of a Vizard ratio:

- `portrait` represents `9:16`.
- `square` represents `1:1`.
- `landscape` represents `16:9`.

The category is the key used by both the grid configuration and the grouped item result.

## Aspect-Ratio Detection

`detectAspectRatio(ratioString?, width?, height?)` resolves a supported `VizardAspectRatio` in two stages.

1. It accepts a known ratio string when the value is exactly `16:9`, `1:1`, or `9:16`.
2. If the ratio string is missing or unknown, it infers the value from dimensions when both `width` and `height` are truthy.

Dimension inference treats a video as square when the absolute width-to-height difference is less than ten percent of the smaller dimension. Otherwise, a wider video becomes `16:9`. All remaining cases, including missing dimensions, default to `9:16`.

```mermaid
flowchart TD
    Start["Receive ratio metadata"] --> Known{{"Known ratio string?"}}
    Known -->|"Yes"| ReturnKnown["Return the matching Vizard ratio"]
    Known -->|"No"| Dimensions{{"Width and height available?"}}
    Dimensions -->|"No"| Portrait["Return 9:16"]
    Dimensions -->|"Yes"| NearSquare{{"Dimensions within ten percent?"}}
    NearSquare -->|"Yes"| Square["Return 1:1"]
    NearSquare -->|"No"| Wider{{"Width greater than height?"}}
    Wider -->|"Yes"| Landscape["Return 16:9"]
    Wider -->|"No"| Portrait
```

### Detection Precedence

A recognized ratio string takes precedence over dimensions. This means a valid metadata value is not reinterpreted from potentially inconsistent dimensions. Dimensions are a fallback for incomplete or unfamiliar metadata.

The default is intentionally portrait-oriented because the module treats vertical short-form video as the safest fallback for unknown clip data.

## Category Mapping

`ratioToCategory` converts the normalized ratio into a layout category:

```mermaid
flowchart LR
    PortraitRatio["9:16"] --> PortraitCategory["portrait"]
    SquareRatio["1:1"] --> SquareCategory["square"]
    LandscapeRatio["16:9"] --> LandscapeCategory["landscape"]
```

The mapping is total for `VizardAspectRatio`. Unknown strings should be normalized with `detectAspectRatio` before they reach `ratioToCategory`.

## Grouping Items

`groupByAspectRatio<T>` accepts an item list and a caller-provided `getAspectRatio` function. It preserves the original item objects and appends each item to exactly one bucket:

```typescript
const grouped = groupByAspectRatio(teasers, teaser =>
  detectAspectRatio(teaser.aspect_ratio, teaser.width, teaser.height),
);
```

The returned object contains:

| Result field | Meaning |
| --- | --- |
| `portrait` | Items classified as `9:16` |
| `square` | Items classified as `1:1` |
| `landscape` | Items classified as `16:9` |
| `hasMultiple` | `true` when at least two buckets contain items |

Grouping does not sort, deduplicate, mutate, or otherwise transform items. Their order within each bucket follows their order in the input array.

```mermaid
flowchart TD
    Items["Input item list"] --> Resolver["getAspectRatio(item)"]
    Resolver --> Mapping["ratioToCategory"]
    Mapping --> PortraitBucket["portrait bucket"]
    Mapping --> SquareBucket["square bucket"]
    Mapping --> LandscapeBucket["landscape bucket"]
    PortraitBucket --> Count["Count non-empty buckets"]
    SquareBucket --> Count
    LandscapeBucket --> Count
    Count --> Multiple["hasMultiple"]
```

## Tab Rendering

`RatioTabs` receives a record for each ratio category. Each record supplies:

- `count`, which determines whether the category is visible as a tab.
- `render`, a deferred function that returns the category's content.

The component filters out empty categories. Its rendering behavior is:

- **No populated categories:** returns `null`.
- **One populated category:** renders that category directly without tab controls.
- **Two or three populated categories:** renders tabs and a content panel for each populated category.

The optional `defaultTab` is used only when its category contains content. Otherwise, the first populated category becomes active.

```mermaid
stateDiagram-v2
    [*] --> InspectGroups
    InspectGroups --> Empty: No populated groups
    InspectGroups --> FlatContent: One populated group
    InspectGroups --> TabbedContent: Multiple populated groups
    Empty --> [*]
    FlatContent --> [*]
    TabbedContent --> SwitchTab
    SwitchTab --> TabbedContent
```

### Preserving Inactive Content

Each populated `TabsContent` uses `forceMount` and hides inactive content with `data-[state=inactive]:hidden`. This keeps inactive panels mounted while changing visibility. The intended result is that returning to a previously selected ratio does not cause unnecessary remounting or a scroll jump.

### Trigger Presentation

The shared trigger class follows the visual pattern used by the entity video section:

- Transparent bottom border by default.
- Accent bottom border for the active tab.
- Transparent active background and shadow.
- Secondary text when inactive and primary text when active.
- Consistent horizontal and vertical padding.

The rendered tab label includes both the human-readable orientation and the item count, such as `Portrait 9:16 (3)`.

## Layout Constants

### `RATIO_GRID_CLASS`

`RATIO_GRID_CLASS` defines the grid used by administrative editors:

| Category | Small content width | Medium content width | Gap |
| --- | --- | --- | --- |
| `portrait` | Two columns | Three columns | `gap-4` |
| `square` | Two columns | Three columns | `gap-4` |
| `landscape` | One column | Two columns | `gap-4` |

Landscape cards receive wider columns because their `16:9` geometry needs more horizontal space. Portrait and square cards can use denser two- or three-column layouts.

### `RATIO_TO_CSS_ASPECT`

`RATIO_TO_CSS_ASPECT` provides the CSS `aspect-ratio` value for cards and placeholders. Consumers should use this mapping instead of duplicating literal aspect-ratio strings so that video cards and loading states remain consistent.

## Integration Flow

A typical consumer normalizes each teaser, groups the results, and selects either a flat rendering or the tab wrapper based on `hasMultiple`.

```mermaid
sequenceDiagram
    participant Surface as Video surface
    participant Detect as Ratio detection
    participant Group as Grouping helper
    participant Tabs as Ratio tabs
    Surface->>Detect: Read ratio and dimensions
    Detect-->>Surface: Return normalized ratio
    Surface->>Group: Group teasers by normalized ratio
    Group-->>Surface: Return buckets and hasMultiple
    alt Multiple categories
        Surface->>Tabs: Render populated groups
        Tabs-->>Surface: Render count-labeled tabs and panels
    else One category
        Surface-->>Surface: Render one category without tabs
    end
```

## Public Versus Administrative Use

The source comments distinguish the consumers of the primitives:

- `RatioTabs` and `RATIO_GRID_CLASS` are intended for administrative editors such as `VideoBitesEditor` and `VideoLibraryGrid`.
- Public video strips consume `detectAspectRatio` and `RATIO_TO_CSS_ASPECT` without adopting the administrative tab wrapper.

This separation prevents public presentation surfaces from inheriting editor-specific grid behavior while still keeping ratio detection and sizing consistent across the application.

## Extension Guidelines

When adding a new Vizard aspect ratio:

1. Extend `VizardAspectRatio`.
2. Update `detectAspectRatio` so the exact metadata value is recognized.
3. Decide whether the new value maps to an existing category or requires a new `RatioCategory`.
4. Update `ratioToCategory`, `RATIO_GRID_CLASS`, `RATIO_TO_CSS_ASPECT`, and `RATIO_TAB_CONFIG` as appropriate.
5. Mirror the change in the hub's corresponding aspect-ratio type, as required by the source file's contract.
6. Add coverage for explicit metadata, dimensional fallback, grouping, tab visibility, and default-tab behavior.

Do not broaden the union implicitly by accepting arbitrary strings. Unknown values should continue through the documented fallback path until the supported model and layout rules are intentionally changed.

## Operational Considerations

- **Missing metadata:** The module remains usable when ratio metadata is absent because dimensions and then the portrait default provide fallback behavior.
- **Inconsistent metadata:** A recognized ratio string wins over dimensions. Callers should treat the upstream metadata as authoritative when it is valid.
- **Empty input:** Grouping returns three empty buckets with `hasMultiple: false`; `RatioTabs` consequently renders nothing.
- **Stable rendering:** `forceMount` preserves inactive tab content in the DOM, which supports stable switching behavior but may retain more mounted content than a conditional renderer.
- **Ordering:** Grouping preserves input order within each orientation bucket. Any chronological or editorial sorting belongs to the caller.

## Component Reference

| Component or symbol | Responsibility |
| --- | --- |
| `VideoTeaserWithRatio` | Compile-time teaser shape with optional Vizard ratio metadata |
| `RATIO_GRID_CLASS` | Administrative grid classes by ratio category |
| `RATIO_TO_CSS_ASPECT` | CSS aspect-ratio values by category |
| `RatioTabs` | Optional tabbed rendering for populated ratio groups |
| `detectAspectRatio` | Exact metadata recognition and dimension-based fallback |
| `ratioToCategory` | Ratio-to-layout-category conversion |
| `groupByAspectRatio` | Stable partitioning into portrait, square, and landscape buckets |

## Source And Dependency Context

The module is supplied by the `@flamingo-stack/openframe-frontend-core` library consumed by OpenFrame OSS Frontend. It imports the shared `VideoTeaser` type from the library's video-processing types and uses the library's tab primitives for presentation.

The application dependency is pinned to the package preview version recorded for this repository: `0.0.977`.
